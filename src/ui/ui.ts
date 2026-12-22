/** DOM の HUD・タイトル・リザルト */
import { STAGES, type Stage } from '../core/stages.ts';
import type { Review, RunResult } from '../core/scoring.ts';
import { totalScore, type SaveData } from '../core/storage.ts';
import { getLang, onLangChange, stageText, toggleLang, type Lang } from '../core/i18n.ts';

export interface UiHandlers {
  start(stageId: number): void;
  retry(): void;
  next(): void;
  home(): void;
  toggleMute(): void;
  toggleRec(): void;
}

export interface HudState {
  remaining: number;
  progress: number;
  speed: number;
  boxes: number;
  boost: number;
  phase: 'riding' | 'flying' | 'settled' | 'arrested' | 'fired';
  bailHot: boolean;
}

export interface ResultView {
  result: RunResult;
  review: Review;
  stage: Stage;
  time: number;
  /** 発射地点から配達員が落ちた所まで(m) */
  flightDistance: number;
  tricks: string[];
  newBest: boolean;
  bestScore: number;
}

const TRICK_JA: Record<string, string> = {
  'PARASOL BOUNCE!': 'パラソル跳ね！',
  'SODA ROCKET!': '炭酸ロケット暴発！',
  'FOUNTAIN SPLASH!': '噴水ダイブ！',
  'TERRACE SMASH!': 'テラス席ぶち抜き！',
  'ROOFTOP RIDER!': '屋根に着地！',
  'AIRMAIL PIZZA!': '超ロング空中配達！',
  'BIG AIR!': '特大ジャンプ！',
  'SKY CANNON!': '空中発射！',
  'MEGA BOOM!': '大爆発！',
  'HIGH VOLTAGE!': '電線に直撃！',
  'SHOCK DELIVERY!': '感電しながらお届け！',
  'CAR HOP!': '車の屋根ジャンプ！',
  'OVER THE CAR!': '車飛び越え！',
  'BULLSEYE DOORSTEP!': '玄関ど真ん中！',
  'CHAOS DELIVERY!': '大破してもお届け！',
  'DELIVERED!': 'お届け完了！',
  'CLOSE CALL!': 'あと少し！',
  'DELIVERY FAILED': '配達失敗',
  'BUSTED!': '即逮捕！',
  'ARRESTED!': '警察に連行された',
  'FIRED!': '即クビ！',
  'CRASH!': '大クラッシュ！',
  'OOPS!': 'ピザ落下！',
};

const TRICK_EN: Record<string, string> = {
  'PARASOL BOUNCE!': 'Parasol bounce!',
  'SODA ROCKET!': 'Soda rocket blast!',
  'FOUNTAIN SPLASH!': 'Fountain dive!',
  'TERRACE SMASH!': 'Terrace smashed!',
  'ROOFTOP RIDER!': 'Rooftop landing!',
  'AIRMAIL PIZZA!': 'Super long airmail!',
  'BIG AIR!': 'Huge jump!',
  'SKY CANNON!': 'Mid-air launch!',
  'MEGA BOOM!': 'Giant explosion!',
  'HIGH VOLTAGE!': 'Power line hit!',
  'SHOCK DELIVERY!': 'Zapped but delivered!',
  'CAR HOP!': 'Car-roof hop!',
  'OVER THE CAR!': 'Cleared the car!',
  'BULLSEYE DOORSTEP!': 'Dead center!',
  'CHAOS DELIVERY!': 'Wrecked but delivered!',
  'DELIVERED!': 'Delivery complete!',
  'CLOSE CALL!': 'So close!',
  'DELIVERY FAILED': 'Delivery failed',
  'BUSTED!': 'INSTANT ARREST!',
  'ARRESTED!': 'Hauled off by the cops',
  'FIRED!': "YOU'RE FIRED!",
  'CRASH!': 'WIPEOUT!',
  'OOPS!': 'PIZZA DROPPED!',
};

const TRICK_TEXT: Record<Lang, Record<string, string>> = { ja: TRICK_JA, en: TRICK_EN };

interface Copy {
  zone: Record<RunResult['zone'] | 'arrested' | 'fired', string>;
  distance: (m: number) => string;
  arrived: string;
  stats: { delivered: string; bullseye: string; time: string; flight: string };
  again: string;
  next: string;
  backToFirst: string;
  title: string;
  subtitle: string;
  start: string;
  howto: string;
  keys: string;
  bailNow: string;
  steerLabel: string;
  muteLabel: string;
  recLabel: string;
  retryLabel: string;
  homeLabel: string;
  langLabel: string;
  /** 切替先の言語を示すボタン表記 */
  langButton: string;
}

const COPY: Record<Lang, Copy> = {
  ja: {
    zone: {
      bullseye: '🎯 玄関ど真ん中',
      delivered: '✅ 玄関に到着',
      close: '😅 庭先ギリギリ',
      miss: '💥 届かなかった',
      arrested: '🚔 警察に連行された',
      fired: '🔥 店長にクビにされた',
    },
    distance: (m) => `玄関まで ${m}m`,
    arrived: '到着！',
    stats: { delivered: '届いたピザ', bullseye: 'ど真ん中', time: 'タイム', flight: '飛距離' },
    again: '↻ もう1回！',
    next: '次のコース →',
    backToFirst: 'STAGE 1 へ →',
    title: 'タイトル',
    subtitle: '爆走カオス宅配',
    start: '▶ 配達スタート',
    howto: 'ブレーキなし。下のスライダーで左右にかわして、玄関の手前で <b>CANNON!</b>（発射！）',
    keys: 'ドラッグ / A・D・←/→ 左右　W・Shift ブースト　Space 発射　R やり直し',
    bailNow: '今だ！ 発射！',
    steerLabel: '左右の移動',
    muteLabel: 'ミュート切替',
    recLabel: '録画フレーム切替',
    retryLabel: 'リトライ',
    homeLabel: 'タイトルへ',
    langLabel: 'Switch to English',
    langButton: 'EN',
  },
  en: {
    zone: {
      bullseye: '🎯 BULLSEYE DOORSTEP',
      delivered: '✅ DELIVERED',
      close: '😅 SO CLOSE',
      miss: '💥 MISSED',
      arrested: '🚔 ARRESTED BY POLICE',
      fired: '🔥 FIRED BY THE BOSS',
    },
    distance: (m) => `${m}m to door`,
    arrived: 'ARRIVED!',
    stats: { delivered: 'Delivered', bullseye: 'Bullseye', time: 'Time', flight: 'Flight' },
    again: '↻ PLAY AGAIN',
    next: 'NEXT STAGE →',
    backToFirst: 'BACK TO STAGE 1 →',
    title: 'TITLE',
    subtitle: 'NO-BRAKES CHAOS DELIVERY',
    start: '▶ START DELIVERY',
    howto: 'No brakes! Slide to dodge and hit <b>CANNON!</b> before the doorstep!',
    keys: 'Drag or A/D / ←→ Steer · W / Shift Boost · Space Cannon · R Retry',
    bailNow: 'NOW! FIRE!',
    steerLabel: 'Steer left and right',
    muteLabel: 'Toggle sound',
    recLabel: 'Toggle recording frame',
    retryLabel: 'Retry',
    homeLabel: 'Back to title',
    langLabel: '日本語に切り替え',
    langButton: 'JA',
  },
};

const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

const TEMPLATE = `
<div class="title screen">
  <div class="tape tape-a" aria-hidden="true">PIZZA CANNON · NO BRAKES · PIZZA CANNON · NO BRAKES · PIZZA CANNON · NO BRAKES</div>
  <div class="logo">
    <div class="logo-main"><span>PIZZA</span><span class="bang">CANNON!</span></div>
    <div class="logo-sub" data-t="subtitle"></div>
  </div>
  <div class="title-bottom">
    <div class="total-best"></div>
    <div class="stages"></div>
    <button class="start" data-act="start" data-t="start"></button>
    <div class="howto" data-t="howto"></div>
    <div class="keys" data-t="keys"></div>
  </div>
</div>
<div class="hud">
  <div class="hud-info">
    <div class="hud-stage"></div>
    <div class="progress"><i></i><span class="house">🏠</span></div>
    <div class="hud-row"><span class="dist"></span><span class="speed"></span></div>
    <div class="boxes"></div>
  </div>
  <div class="bail-now" data-t="bailNow"></div>
  <div class="controls">
    <div class="slider" role="slider" data-aria="steerLabel" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">
      <span aria-hidden="true">◀</span>
      <div class="rail"><i class="knob"></i></div>
      <span aria-hidden="true">▶</span>
    </div>
    <div class="pad right-pad">
      <button class="ctl boost" data-hold="boost"><i></i><span>BOOST</span><small>W / Shift</small></button>
      <button class="ctl bail" data-press="bail"><span>CANNON!</span><small>Space</small></button>
    </div>
  </div>
</div>
<div class="toolbar">
  <button data-act="mute" class="mute" data-aria="muteLabel">🔊</button>
  <button data-act="rec" class="rec-btn" data-aria="recLabel">REC</button>
  <button data-act="lang" class="lang-btn" data-aria="langLabel" data-t="langButton"></button>
  <button data-act="retry" class="play-only" data-aria="retryLabel">↻</button>
  <button data-act="home" class="play-only" data-aria="homeLabel">⌂</button>
</div>
<div class="pov-fx" aria-hidden="true"></div>
<div class="siren" aria-hidden="true"></div>
<div class="flash" aria-hidden="true"></div>
<div class="stamps" aria-live="polite"></div>
<div class="result"></div>
<div class="rec-fx" aria-hidden="true"></div>
<div class="rec-frame">
  <b class="c tl"></b><b class="c tr"></b><b class="c bl"></b><b class="c br"></b>
  <div class="rec-label"><i></i> REC <span class="rec-time">SP 00:00:00:00</span></div>
  <div class="rec-mark">🍕 PIZZA CANNON!</div>
</div>
<div class="paused">PAUSED</div>
`;

export class UI {
  readonly root: HTMLElement;
  selected = 1;
  private readonly el: Record<string, HTMLElement> = {};
  private stampSlot = 0;
  private lastBoxes = -1;
  private lastKnob = NaN;
  private readonly save: () => SaveData;
  private lang: Lang = getLang();
  private stage: Stage | null = null;
  private lastResult: ResultView | null = null;

  constructor(root: HTMLElement, handlers: UiHandlers, save: () => SaveData) {
    this.root = root;
    this.save = save;
    root.innerHTML = TEMPLATE;
    this.applyStaticText();
    for (const name of ['title', 'total-best', 'stages', 'hud', 'hud-stage', 'progress', 'dist', 'speed', 'boxes', 'bail-now', 'bail', 'boost', 'slider', 'knob', 'mute', 'rec-btn', 'stamps', 'result', 'rec-time', 'paused']) {
      this.el[name] = root.querySelector<HTMLElement>('.' + name)!;
    }
    root.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!button) {
        // タイトルはどこを押してもスタート
        if ((event.target as HTMLElement).closest('.title')) handlers.start(this.selected);
        return;
      }
      button.blur();
      switch (button.dataset.act) {
        case 'start':
          handlers.start(Number(button.dataset.stage) || this.selected);
          break;
        case 'retry':
          handlers.retry();
          break;
        case 'next':
          handlers.next();
          break;
        case 'home':
          handlers.home();
          break;
        case 'mute':
          handlers.toggleMute();
          break;
        case 'rec':
          handlers.toggleRec();
          break;
        case 'lang':
          toggleLang();
          break;
      }
    });
    onLangChange((lang) => this.changeLang(lang));
  }

  private get copy(): Copy {
    return COPY[this.lang];
  }

  /** テンプレート内の固定文言(data-t / data-aria)を現在の言語に差し替える */
  private applyStaticText(): void {
    const copy = this.copy;
    for (const node of this.root.querySelectorAll<HTMLElement>('[data-t]')) {
      node.innerHTML = String(copy[node.dataset.t as keyof Copy]);
    }
    for (const node of this.root.querySelectorAll<HTMLElement>('[data-aria]')) {
      node.setAttribute('aria-label', String(copy[node.dataset.aria as keyof Copy]));
    }
  }

  /** 言語切替: 画面に出ている文言をその場で描き直す */
  private changeLang(lang: Lang): void {
    this.lang = lang;
    this.applyStaticText();
    const mode = this.root.dataset.mode;
    if (mode === 'title') {
      this.showTitle();
    } else if (this.stage) {
      this.el['hud-stage']!.textContent = this.stageLabel(this.stage);
      if (mode === 'result' && this.lastResult) this.renderResult(this.lastResult);
    }
  }

  private stageLabel(stage: Stage): string {
    return `STAGE ${stage.id}　${stageText(stage, this.lang).name}`;
  }

  showTitle(): void {
    const save = this.save();
    this.el.stages!.innerHTML = STAGES.map((st) => {
      const rec = save[st.id];
      const text = stageText(st, this.lang);
      return `<button class="card s${st.id}${st.id === this.selected ? ' selected' : ''}" data-act="start" data-stage="${st.id}">
        <small>STAGE ${st.id}</small>
        <strong>${text.name}</strong>
        <em>${text.subtitle}</em>
        <span class="stars">${starText(rec?.stars ?? 0)}</span>
        <span class="best">BEST ${rec ? rec.score.toLocaleString() : '---'}${rec?.time != null ? ` ・ ${rec.time.toFixed(1)}s` : ''}</span>
      </button>`;
    }).join('');
    this.el['total-best']!.textContent = `TOTAL BEST ${totalScore(save).toLocaleString()}`;
    this.root.dataset.mode = 'title';
    this.stage = null;
    this.lastResult = null;
    this.setBusted(false);
    this.setFired(false);
    this.hideResult();
    this.el.stamps!.innerHTML = '';
  }

  showPlay(stage: Stage): void {
    this.root.dataset.mode = 'play';
    this.stage = stage;
    this.lastResult = null;
    this.setBusted(false);
    this.setFired(false);
    this.el['hud-stage']!.textContent = this.stageLabel(stage);
    this.el.stamps!.innerHTML = '';
    this.stampSlot = 0;
    this.lastBoxes = -1;
    this.hideResult();
  }

  updateHud(state: HudState): void {
    this.el.dist!.textContent = state.remaining > 0 ? this.copy.distance(Math.ceil(state.remaining)) : this.copy.arrived;
    this.el.speed!.textContent = `${Math.round(state.speed * 3.6)} km/h`;
    (this.el.progress!.firstElementChild as HTMLElement).style.width = `${Math.round(state.progress * 100)}%`;
    if (state.boxes !== this.lastBoxes) {
      this.lastBoxes = state.boxes;
      this.el.boxes!.innerHTML = `${'<i></i>'.repeat(state.boxes)}${'<i class="lost"></i>'.repeat(10 - state.boxes)}<b>×${state.boxes}</b>`;
      this.el.boxes!.classList.toggle('danger', state.boxes <= 3);
    }
    this.el.boxes!.style.visibility = state.phase === 'riding' ? 'visible' : 'hidden';
    this.el.boost!.style.setProperty('--meter', `${Math.round(state.boost * 100)}%`);
    this.el.bail!.classList.toggle('hot', state.bailHot);
    this.el['bail-now']!.classList.toggle('show', state.bailHot);
    this.root.dataset.phase = state.phase;
  }

  /** スライダーのツマミをバイクの横位置(-1〜+1)に合わせる */
  setKnob(value: number): void {
    const v = Math.round(Math.max(-1, Math.min(1, value)) * 1000) / 1000;
    if (v === this.lastKnob) return;
    this.lastKnob = v;
    this.el.knob!.style.setProperty('--pos', String(v));
    this.el.slider!.setAttribute('aria-valuenow', String(Math.round(v * 100)));
  }

  stamp(name: string, sub = TRICK_TEXT[this.lang][name] ?? '', big = false): void {
    const div = document.createElement('div');
    div.className = `stamp${big ? ' big' : ''}`;
    const slot = big ? 1 : this.stampSlot++ % 3;
    div.style.setProperty('--slot', String(slot));
    div.style.setProperty('--tilt', `${(Math.random() - 0.5) * 12}deg`);
    div.dataset.tone = ['yellow', 'red', 'black'][Math.floor(Math.random() * 3)]!;
    div.innerHTML = `<b></b><small></small>`;
    div.querySelector('b')!.textContent = name;
    div.querySelector('small')!.textContent = sub;
    this.el.stamps!.append(div);
    div.addEventListener('animationend', () => div.remove());
  }

  showResult(view: ResultView): void {
    this.stage = view.stage;
    this.lastResult = view;
    this.renderResult(view);
  }

  private renderResult(view: ResultView): void {
    const { result, review, stage } = view;
    const copy = this.copy;
    const customer = stageText(stage, this.lang).customer;
    const tricks = [...new Set(view.tricks)];
    const panel = this.el.result!;
    panel.innerHTML = `
      <div class="panel ${result.success ? 'win' : 'lose'}">
        <div class="slip-head" aria-hidden="true"><span>DELIVERY SLIP</span><span>NO. ${String(result.score % 100000).padStart(5, '0')}</span></div>
        <h2>${result.headline}</h2>
        <div class="big-stars">${Array.from({ length: 5 }, (_, i) => `<span class="${i < result.stars ? 'on' : ''}" style="--i:${i}">★</span>`).join('')}</div>
        <div class="zone">${copy.zone[result.arrested ? 'arrested' : result.fired ? 'fired' : result.zone]}</div>
        <div class="score"><b>${result.score.toLocaleString()}</b><small>pts</small>${view.newBest ? '<em>NEW RECORD!</em>' : `<span>BEST ${view.bestScore.toLocaleString()}</span>`}</div>
        <div class="stats">
          <span>${copy.stats.delivered} <b>${result.deliveredBoxes}/10</b></span>
          <span>${copy.stats.bullseye} <b>${result.bullseyeBoxes}</b></span>
          <span>${copy.stats.time} <b>${view.time.toFixed(1)}s</b></span>
          <span>${copy.stats.flight} <b>${view.flightDistance.toFixed(1)}m</b></span>
        </div>
        <div class="chips">${tricks.map((t) => `<span>${t}</span>`).join('')}</div>
        <blockquote>
          <span class="badge">${review.badge}</span>
          <p></p>
          <cite>— ${customer}　${starText(result.stars)}</cite>
        </blockquote>
        <div class="barcode" aria-hidden="true"></div>
        <div class="actions">
          <button class="primary" data-act="retry">${copy.again} <small>R / Space</small></button>
          <button data-act="next">${stage.id < 3 ? copy.next : copy.backToFirst}</button>
          <button data-act="home">${copy.title}</button>
        </div>
      </div>`;
    panel.querySelector('blockquote p')!.textContent = review[this.lang];
    this.root.dataset.mode = 'result';
    panel.scrollTop = 0;
  }

  hideResult(): void {
    this.el.result!.innerHTML = '';
    this.lastResult = null;
  }

  setMuted(muted: boolean): void {
    this.el.mute!.textContent = muted ? '🔇' : '🔊';
  }

  setRec(on: boolean): void {
    this.root.classList.toggle('rec', on);
    this.el['rec-btn']!.classList.toggle('on', on);
  }

  /** 逮捕中はパトランプの赤青を画面の縁にも差し込む */
  setBusted(on: boolean): void {
    this.root.classList.toggle('busted', on);
    // 直前の技名スタンプが BUSTED! に重ならないように消す
    if (on) this.el.stamps!.innerHTML = '';
  }

  /** クビ: 画面の枠を赤く光らせる */
  setFired(on: boolean): void {
    this.root.classList.toggle('fired', on);
    // 直前の OOPS! が FIRED! に重ならないように消す
    if (on) this.el.stamps!.innerHTML = '';
  }

  /** いま一人称で映しているか(レンズ周辺の減光を出す) */
  setFirstPerson(on: boolean): void {
    this.root.classList.toggle('first-person', on);
  }

  setRecTime(seconds: number): void {
    // ホームビデオ風の 時:分:秒:コマ(30fps)
    const frames = Math.floor(seconds * 30);
    const s = Math.floor(frames / 30);
    const two = (n: number) => String(n).padStart(2, '0');
    const text = `SP ${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}:${two(frames % 30)}`;
    if (this.el['rec-time']!.textContent !== text) this.el['rec-time']!.textContent = text;
  }

  setPaused(paused: boolean): void {
    this.el.paused!.classList.toggle('show', paused);
  }
}
