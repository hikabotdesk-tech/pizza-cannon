/** キーボード・画面ボタン・スライダー・ドラッグ操作をまとめる */
import { STEER_LIMIT } from '../core/stages.ts';

export interface InputCommands {
  confirm(): void;
  retry(): void;
  mute(): void;
  rec(): void;
  home(): void;
  select(stageId: number): void;
  gesture(): void;
  /** バイクのいまの横位置(m)。画面ドラッグはここから動かし始める */
  position(): number;
}

const STEER_KEYS = ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'];
/** 指を離した後、目標へ寄せ続ける最長時間(ms) */
const SETTLE_MS = 500;

export class Controls {
  private readonly keys = new Set<string>();
  private readonly holds = new Map<number, string>();
  private sliderId: number | null = null;
  private dragId: number | null = null;
  private dragX = 0;
  private dragFrom = 0;
  /** 指で指定している横位置(m)。指を使っていなければ null */
  private target: number | null = null;
  private releasedAt = 0;
  private bailQueued = false;
  private readonly ui: HTMLElement;

  constructor(canvas: HTMLElement, ui: HTMLElement, commands: InputCommands) {
    this.ui = ui;
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      // Tab で選んだボタンの Enter はブラウザ標準の動作に任せる
      if (e.code === 'Enter' && e.target instanceof HTMLButtonElement) return;
      commands.gesture();
      this.keys.add(e.code);
      // キーで操舵し始めたら指の目標は忘れる
      if (STEER_KEYS.includes(e.code)) this.target = null;
      if (e.repeat) return;
      if (e.code === 'Space') {
        this.bailQueued = true;
        commands.confirm();
      } else if (e.code === 'Enter') commands.confirm();
      else if (e.code === 'KeyR') commands.retry();
      else if (e.code === 'KeyM') commands.mute();
      else if (e.code === 'KeyC') commands.rec();
      else if (e.code === 'Escape') commands.home();
      else if (/^Digit[123]$/.test(e.code)) commands.select(Number(e.code.slice(5)));
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.release());

    window.addEventListener('pointerdown', () => commands.gesture(), { capture: true });
    // iOS は pointerup でないと音が解禁されないことがある
    window.addEventListener('pointerup', () => commands.gesture(), { capture: true });

    const slider = ui.querySelector<HTMLElement>('.slider')!;
    const knob = slider.querySelector<HTMLElement>('.knob')!;
    /** レール上の指の位置がそのままツマミ(=道路上の横位置)になる */
    const slide = (clientX: number) => {
      const rail = knob.parentElement!.getBoundingClientRect();
      const travel = Math.max(1, rail.width - knob.offsetWidth);
      const norm = Math.max(-1, Math.min(1, ((clientX - rail.left - rail.width / 2) * 2) / travel));
      this.target = norm * STEER_LIMIT;
    };
    slider.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.sliderId !== null) return;
      this.sliderId = e.pointerId;
      slider.classList.add('down');
      slide(e.clientX);
    });

    ui.addEventListener('pointerdown', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLElement>('[data-hold],[data-press]');
      if (!button) return;
      e.preventDefault();
      if (button.dataset.press === 'bail') this.bailQueued = true;
      if (button.dataset.hold) {
        this.holds.set(e.pointerId, button.dataset.hold);
        button.classList.add('down');
      }
    });
    const release = (e: PointerEvent) => {
      const hold = this.holds.get(e.pointerId);
      if (hold) {
        this.holds.delete(e.pointerId);
        ui.querySelector(`[data-hold="${hold}"]`)?.classList.remove('down');
      }
      if (e.pointerId === this.sliderId) {
        this.sliderId = null;
        slider.classList.remove('down');
        this.releasedAt = performance.now();
      }
      if (e.pointerId === this.dragId) {
        this.dragId = null;
        this.releasedAt = performance.now();
      }
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    canvas.addEventListener('pointerdown', (e) => {
      if (this.dragId !== null) return;
      this.dragId = e.pointerId;
      this.dragX = e.clientX;
      this.dragFrom = commands.position();
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.sliderId) slide(e.clientX);
      else if (e.pointerId === this.dragId && this.sliderId === null) {
        const delta = e.clientX - this.dragX;
        // 触れただけ(クリック)では動かさない
        if (this.target === null && Math.abs(delta) < 4) return;
        // この距離を滑らせると道の中央から端まで動く
        const range = Math.max(90, Math.min(window.innerWidth * 0.3, 240));
        const wanted = this.dragFrom + (delta / range) * STEER_LIMIT;
        this.target = Math.max(-STEER_LIMIT, Math.min(STEER_LIMIT, wanted));
        // 端まで行った後は、指を戻したらすぐ反対へ動くように基準を追従させる
        if (wanted !== this.target) {
          this.dragX = e.clientX;
          this.dragFrom = this.target;
        }
      }
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private holding(name: string): boolean {
    for (const value of this.holds.values()) if (value === name) return true;
    return false;
  }

  /** キーボードの操舵(-1〜+1) */
  get steer(): number {
    let v = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) v -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) v += 1;
    return v;
  }

  /**
   * 指で指定している横位置。x はバイクのいまの横位置で、
   * 指を離した後はそこへ着いた(か時間が経った)ら null に戻る
   */
  targetX(x: number): number | null {
    if (this.target !== null && this.sliderId === null && this.dragId === null) {
      if (Math.abs(this.target - x) < 0.15 || performance.now() - this.releasedAt > SETTLE_MS) this.target = null;
    }
    return this.target;
  }

  get boost(): boolean {
    return this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.holding('boost');
  }

  takeBail(): boolean {
    const queued = this.bailQueued;
    this.bailQueued = false;
    return queued;
  }

  release(): void {
    this.keys.clear();
    this.holds.clear();
    this.sliderId = null;
    this.dragId = null;
    this.target = null;
    this.bailQueued = false;
    for (const button of this.ui.querySelectorAll('.down')) button.classList.remove('down');
  }
}
