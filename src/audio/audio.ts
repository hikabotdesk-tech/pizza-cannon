/** public/audio/ の MP3 を AudioBuffer にして鳴らす(合成するのはエンジン音と風切り音だけ) */

export type SfxName =
  | 'click' | 'bounce' | 'splash' | 'crash' | 'smash' | 'fizz' | 'bail' | 'cannonHot' | 'eject' | 'boost'
  | 'jump' | 'lockon' | 'impact' | 'stamp' | 'success' | 'fail' | 'lose' | 'explode' | 'shock' | 'curb'
  | 'voiceCheer' | 'voiceSmell' | 'voiceWatchout' | 'voiceOuch' | 'voiceFired' | 'voiceScream';

const FILES = [
  'bgm', 'success', 'jump', 'bounce', 'lockon', 'cannon', 'cannon_hot', 'explode', 'shock', 'stamp',
  'boost', 'crash', 'siren', 'fail', 'impact', 'curb', 'smash', 'splash', 'fizz', 'click',
  'voice_cheer', 'voice_smell', 'voice_watchout', 'voice_ouch1', 'voice_ouch2', 'voice_fired',
  'voice_scream1', 'voice_scream2',
] as const;
type SoundFile = (typeof FILES)[number];

interface Cue {
  /** 複数あれば鳴らすたびに順番に切り替える */
  file: SoundFile | readonly SoundFile[];
  gain: number;
  /** 再生速度の幅。毎回この中から選んで、同じ音の繰り返しに聞こえないようにする */
  rate?: readonly [number, number];
  /** BGM を [この音量まで, この秒数] 下げる */
  duck?: readonly [number, number];
}

const CUES: Record<Exclude<SfxName, 'eject'>, Cue> = {
  click: { file: 'click', gain: 0.55 },
  jump: { file: 'jump', gain: 0.92, rate: [0.98, 1.03] },
  bounce: { file: 'bounce', gain: 0.95, rate: [0.98, 1.04] },
  lockon: { file: 'lockon', gain: 0.82 },
  bail: { file: 'cannon', gain: 1, duck: [0.45, 0.8] },
  cannonHot: { file: 'cannon_hot', gain: 1.05, duck: [0.18, 1.6] },
  explode: { file: 'explode', gain: 1.05, duck: [0.35, 1] },
  shock: { file: 'shock', gain: 0.98, duck: [0.35, 1] },
  stamp: { file: 'stamp', gain: 0.78, rate: [0.97, 1.05] },
  boost: { file: 'boost', gain: 0.85 },
  crash: { file: 'crash', gain: 0.95 },
  smash: { file: 'smash', gain: 0.8, rate: [0.94, 1.06] },
  splash: { file: 'splash', gain: 0.85 },
  fizz: { file: 'fizz', gain: 0.8 },
  impact: { file: 'impact', gain: 0.65, rate: [0.88, 1.12] },
  curb: { file: 'curb', gain: 0.62, rate: [0.92, 1.08] },
  success: { file: 'success', gain: 1, duck: [0.12, 3.2] },
  fail: { file: 'fail', gain: 0.88, duck: [0.35, 1.1] },
  lose: { file: 'impact', gain: 0.55, rate: [0.85, 0.85] },
  voiceCheer: { file: 'voice_cheer', gain: 1.05, duck: [0.58, 0.75] },
  voiceSmell: { file: 'voice_smell', gain: 1.05, duck: [0.58, 0.75] },
  voiceWatchout: { file: 'voice_watchout', gain: 1.05, duck: [0.58, 0.75] },
  voiceOuch: { file: ['voice_ouch1', 'voice_ouch2'], gain: 1.15 },
  voiceFired: { file: 'voice_fired', gain: 1.18, duck: [0.15, 2.2] },
  voiceScream: { file: ['voice_scream1', 'voice_scream2'], gain: 1.12, duck: [0.28, 1.5] },
};

/** すれ違いざまの通行人の声。重ならないように、まとめて間引く */
const PEDESTRIAN_VOICES: ReadonlySet<SfxName> = new Set(['voiceCheer', 'voiceSmell', 'voiceWatchout']);
const VOICE_COOLDOWN = 1.0;

const MUSIC_GAIN = 0.42;
const SFX_GAIN = 0.95;
const MASTER_GAIN = 0.88;
/** 最終出力はこの値を絶対に超えない */
export const OUTPUT_CEILING = 0.95;
/** 箱がまとめて着地しても爆音にならないように、この秒数以内の impact は間引く */
const IMPACT_GAP = 0.04;

/** 0.8 までは素通し、その上だけを丸めて OUTPUT_CEILING 未満に収めるカーブ */
function safetyCurve(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2049);
  const knee = 0.8;
  const room = OUTPUT_CEILING - knee;
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = a <= knee ? x : Math.sign(x) * (knee + room * Math.tanh((a - knee) / room));
  }
  return curve;
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  /** 大当たり級の効果音の間だけ BGM を下げる */
  private musicDuck!: GainNode;
  private sfx!: GainNode;
  private noise!: AudioBuffer;
  private engineOsc: OscillatorNode | null = null;
  private engineGain!: GainNode;
  /** 先読み中・先読み済みの MP3(失敗したものは null) */
  private readonly files = new Map<SoundFile, Promise<ArrayBuffer | null>>();
  private readonly buffers = new Map<SoundFile, AudioBuffer>();
  private bgm: AudioBufferSourceNode | null = null;
  /** サイレンはリトライで途中でも止められるように専用の出口を持つ */
  private police: GainNode | null = null;
  private sirenSource: AudioBufferSourceNode | null = null;
  private lastImpact = -Infinity;
  private voiceReadyAt = -Infinity;
  /** 複数の MP3 を持つ音が、次に何番目を鳴らすか */
  private turn = 0;
  private userMuted = false;
  private platformEnabled = true;
  private paused = false;
  private disposed = false;

  constructor() {
    if (typeof fetch !== 'function') return;
    // 最初のタップですぐ鳴らせるように、AudioContext ができる前から取りに行く
    for (const file of FILES) {
      this.files.set(
        file,
        // 相対パス必須(Vite の base: './' と YouTube Playables のため)
        fetch(`./audio/${file}.mp3`)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null),
      );
    }
  }

  get muted(): boolean {
    return this.userMuted;
  }

  /** ユーザー操作の中で呼ぶ(自動再生制限の解除) */
  unlock(): void {
    if (this.disposed) return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.build(this.ctx);
      this.applyGain();
      this.decode(this.ctx);
    }
    this.syncState();
  }

  private build(ctx: AudioContext): void {
    this.master = ctx.createGain();
    this.music = ctx.createGain();
    this.musicDuck = ctx.createGain();
    this.sfx = ctx.createGain();
    this.music.gain.value = MUSIC_GAIN;
    this.sfx.gain.value = SFX_GAIN;
    this.music.connect(this.musicDuck).connect(this.master);
    this.sfx.connect(this.master);

    // 効果音が重なっても音割れしないように: リミッター → 安全クリッパー
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.18;
    const clipper = ctx.createWaveShaper();
    clipper.curve = safetyCurve();
    this.master.connect(limiter).connect(clipper).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.2), ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'triangle';
    this.engineOsc.connect(filter).connect(this.engineGain).connect(this.sfx);
    this.engineOsc.start();
  }

  /** 届いた MP3 から順にデコードする。まだ届いていないものは届きしだい */
  private decode(ctx: AudioContext): void {
    for (const [file, raw] of this.files) {
      void raw
        .then(async (data) => {
          if (!data || this.ctx !== ctx) return;
          this.buffers.set(file, await ctx.decodeAudioData(data.slice(0)));
          if (file === 'bgm') this.startMusic();
        })
        .catch(() => {});
    }
  }

  private startMusic(): void {
    const buffer = this.buffers.get('bgm');
    if (!this.ctx || !buffer || this.bgm) return;
    this.bgm = this.ctx.createBufferSource();
    this.bgm.buffer = buffer;
    this.bgm.loop = true;
    this.bgm.connect(this.music);
    this.bgm.start();
  }

  setUserMuted(muted: boolean): void {
    this.userMuted = muted;
    this.applyGain();
  }

  setPlatformEnabled(enabled: boolean): void {
    this.platformEnabled = enabled;
    this.applyGain();
    this.syncState();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncState();
  }

  /** 一時停止中とプラットフォームが音声オフの間は AudioContext ごと止める */
  private syncState(): void {
    if (!this.ctx) return;
    const stop = this.paused || !this.platformEnabled;
    void (stop ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  private applyGain(): void {
    if (!this.ctx) return;
    this.master.gain.value = this.userMuted || !this.platformEnabled ? 0 : MASTER_GAIN;
  }

  /** 走行中のエンジン音。speed=0 で停止 */
  engine(speed: number, boost: boolean): void {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(48 + speed * 4.2 + (boost ? 40 : 0), t, 0.05);
    this.engineGain.gain.setTargetAtTime(speed > 0 ? (boost ? 0.06 : 0.035) : 0, t, 0.08);
  }

  /**
   * 今鳴らせる AudioContext。suspend() は非同期なので状態だけでなくフラグも見る
   * (停止中に積むと、再開した瞬間にまとめて鳴ってしまう)
   */
  private live(): AudioContext | null {
    if (this.paused || !this.platformEnabled) return null;
    return this.ctx?.state === 'running' ? this.ctx : null;
  }

  /** BGM をいったん下げて、hold 秒後に戻す */
  private duck(level: number, hold: number): void {
    const t = this.ctx!.currentTime;
    const g = this.musicDuck.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(level, t, 0.015);
    g.setTargetAtTime(1, t + hold, 0.25);
  }

  /** デコード済みの音を out へ鳴らす */
  private sample(ctx: AudioContext, buffer: AudioBuffer, out: AudioNode, gain: number, rate = 1): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    g.gain.value = gain;
    src.connect(g).connect(out);
    src.start();
    return src;
  }

  /** デコードがまだ終わっていない音は、代わりの音を出さずに黙って飛ばす */
  play(name: SfxName): void {
    const ctx = this.live();
    if (!ctx) return;
    if (name === 'eject') {
      this.whoosh(ctx);
      return;
    }
    const { file: choices, gain, rate, duck } = CUES[name];
    const file = typeof choices === 'string' ? choices : choices[this.turn++ % choices.length]!;
    const buffer = this.buffers.get(file);
    if (!buffer) return;
    if (name === 'impact') {
      if (ctx.currentTime - this.lastImpact < IMPACT_GAP) return;
      this.lastImpact = ctx.currentTime;
    }
    if (PEDESTRIAN_VOICES.has(name)) {
      if (ctx.currentTime < this.voiceReadyAt) return;
      this.voiceReadyAt = ctx.currentTime + VOICE_COOLDOWN;
    }
    if (duck) this.duck(...duck);
    this.sample(ctx, buffer, this.sfx, gain, rate ? rate[0] + Math.random() * (rate[1] - rate[0]) : 1);
  }

  /** 配達員がすっぽ抜ける短い風切り音 */
  private whoosh(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    src.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + 0.2);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    src.connect(filter).connect(g).connect(this.sfx);
    src.start(t);
    src.stop(t + 0.2);
  }

  /** パトカーのサイレン(master のリミッター経由) */
  siren(): void {
    this.stopSiren();
    const ctx = this.live();
    const buffer = this.buffers.get('siren');
    if (!ctx || !buffer) return;
    this.police = ctx.createGain();
    this.police.connect(this.sfx);
    this.sirenSource = this.sample(ctx, buffer, this.police, 1);
    this.duck(0.25, 2.5);
  }

  stopSiren(): void {
    if (!this.police) return;
    try {
      this.sirenSource?.stop();
    } catch {
      // すでに止まっている
    }
    this.police.disconnect();
    this.police = this.sirenSource = null;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicDuck.gain.cancelScheduledValues(t);
    this.musicDuck.gain.setTargetAtTime(1, t, 0.08);
  }

  dispose(): void {
    this.disposed = true;
    this.stopSiren();
    try {
      this.bgm?.stop();
    } catch {
      // すでに止まっている
    }
    this.bgm = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
