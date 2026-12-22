import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { GameAudio, OUTPUT_CEILING, type SfxName } from '../src/audio/audio.ts';
import { RideCues } from '../src/game/cues.ts';
import { STAGES, type Stage } from '../src/core/stages.ts';
import { Sim, type Input } from '../src/sim/sim.ts';
import { autopilot, bailOnHot, hotDistances, ringIsHot } from './helpers.ts';
import { steerAround } from '../src/sim/autopilot.ts';

// ---- 本物の Web Audio が例外を投げる操作を、同じように失敗させる簡易モック ----

const finite = (...v: number[]) => v.forEach((x) => assert.ok(Number.isFinite(x), `有限でない値 ${x}`));

class Param {
  value = 0;
  /** setTargetAtTime の [目標値, 開始時刻] の履歴(ダッキングの確認用) */
  targets: [number, number][] = [];
  setValueAtTime(v: number, t: number) {
    finite(v, t);
    this.value = v;
    return this;
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    finite(v, t);
    assert.ok(v > 0 && t >= 0, `指数カーブに使えない値 ${v} @ ${t}`);
    return this;
  }
  setTargetAtTime(v: number, t: number, c: number) {
    finite(v, t, c);
    this.targets.push([v, t]);
    return this;
  }
  cancelScheduledValues(t: number) {
    finite(t);
    return this;
  }
}

/** decodeAudioData の結果。どのファイルから作ったかを name で追える */
interface FakeBuffer {
  name?: string;
  getChannelData(i: number): Float32Array;
}

class Node {
  outputs: unknown[] = [];
  type = '';
  buffer: FakeBuffer | null = null;
  curve: Float32Array | null = null;
  loop = false;
  started: number | null = null;
  stopped: number | null = null;
  gain = new Param();
  frequency = new Param();
  playbackRate = new Param();
  threshold = new Param();
  knee = new Param();
  ratio = new Param();
  attack = new Param();
  release = new Param();
  kind: string;
  constructor(kind: string) {
    this.kind = kind;
    this.playbackRate.value = 1;
  }
  connect<T>(to: T): T {
    assert.ok(to instanceof Node, '接続先が不正');
    this.outputs.push(to);
    return to;
  }
  disconnect() {
    this.outputs = [];
  }
  start(t = 0) {
    finite(t);
    assert.equal(this.started, null, 'start の二重呼び出し');
    this.started = t;
  }
  stop(t = this.started ?? 0) {
    finite(t);
    assert.ok(this.started !== null && t >= this.started, 'stop が start より前');
    this.stopped = t;
  }
}

class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state: 'running' | 'suspended' | 'closed' = 'running';
  destination = new Node('destination');
  nodes: Node[] = [];
  private make(kind: string) {
    const n = new Node(kind);
    this.nodes.push(n);
    return n;
  }
  createGain = () => this.make('gain');
  createOscillator = () => this.make('oscillator');
  createBufferSource = () => this.make('source');
  createBiquadFilter = () => this.make('filter');
  createDynamicsCompressor = () => this.make('compressor');
  createWaveShaper = () => this.make('shaper');
  createBuffer(channels: number, length: number): FakeBuffer {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { getChannelData: (i: number) => data[i]! };
  }
  async decodeAudioData(data: ArrayBuffer): Promise<FakeBuffer> {
    const name = new TextDecoder().decode(data);
    assert.ok(name, '空のデータをデコードした');
    return { name, getChannelData: () => new Float32Array(1) };
  }
  async suspend() {
    this.state = 'suspended';
  }
  async resume() {
    this.state = 'running';
  }
  async close() {
    this.state = 'closed';
  }
  /** name のファイルを鳴らしたソース */
  voices(name?: string) {
    return this.nodes.filter((n) => n.kind === 'source' && n.started !== null && (!name || n.buffer?.name === name));
  }
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

/** ファイル名をそのまま中身にして返す fetch */
const okFetch = async (url: string) => ({
  ok: true,
  arrayBuffer: async () => new TextEncoder().encode(url.replace(/^.*\/|\.mp3$/g, '')).buffer,
});

function create(fetcher: (url: string) => Promise<unknown> = okFetch) {
  const urls: string[] = [];
  const contexts: FakeContext[] = [];
  (globalThis as { fetch: unknown }).fetch = (url: string) => (urls.push(url), fetcher(url));
  (globalThis as { window?: unknown }).window = {
    AudioContext: class {
      constructor() {
        const ctx = new FakeContext();
        contexts.push(ctx);
        return ctx;
      }
    },
  };
  return { audio: new GameAudio(), urls, contexts };
}

async function setup(fetcher?: (url: string) => Promise<unknown>) {
  const { audio, urls, contexts } = create(fetcher);
  audio.unlock();
  await settle();
  const ctx = contexts[0]!;
  // 生成順: master, music, musicDuck, sfx
  const [master, music, musicDuck, sfx] = ctx.nodes as [Node, Node, Node, Node];
  return { audio, ctx, urls, master, music, musicDuck, sfx };
}

const ALL: SfxName[] = [
  'click', 'bounce', 'splash', 'crash', 'smash', 'fizz', 'bail', 'cannonHot', 'eject', 'boost',
  'jump', 'lockon', 'impact', 'stamp', 'success', 'fail', 'lose', 'explode', 'shock', 'curb',
  'voiceCheer', 'voiceSmell', 'voiceWatchout', 'voiceOuch', 'voiceFired', 'voiceScream',
];

test('参照する28本の MP3 は相対パスで、すべて public/audio/ に実在する', () => {
  const { urls } = create();
  assert.equal(new Set(urls).size, 28);
  for (const name of ['cheer', 'smell', 'watchout', 'ouch1', 'ouch2', 'fired', 'scream1', 'scream2']) assert.ok(urls.includes(`./audio/voice_${name}.mp3`), name);
  // Windows や macOS でも大文字小文字の違いを見逃さないように、一覧と突き合わせる
  const files = readdirSync(new URL('../public/audio/', import.meta.url));
  for (const url of urls) {
    assert.match(url, /^\.\/audio\/[a-z0-9_]+\.mp3$/);
    assert.ok(files.includes(url.slice('./audio/'.length)), `${url} がない`);
  }
});

test('BGM は1本だけループし、全効果音とサイレンが対応する MP3 で鳴る', async () => {
  const { audio, ctx, music, musicDuck, master } = await setup();
  audio.unlock();
  audio.unlock();
  await settle();
  const bgm = ctx.voices('bgm');
  assert.equal(bgm.length, 1);
  assert.ok(bgm[0]!.loop);
  assert.deepEqual(bgm[0]!.outputs, [music]);
  assert.deepEqual(music.outputs, [musicDuck]);
  assert.deepEqual(musicDuck.outputs, [master]);

  const file: Partial<Record<SfxName, string>> = {
    bail: 'cannon', cannonHot: 'cannon_hot', lose: 'impact',
    voiceCheer: 'voice_cheer', voiceSmell: 'voice_smell', voiceWatchout: 'voice_watchout', voiceOuch: 'voice_ouch1', voiceFired: 'voice_fired', voiceScream: 'voice_scream2',
  };
  for (const name of ALL) {
    ctx.currentTime += 1;
    const before = ctx.voices().length;
    audio.play(name);
    const added = ctx.voices().slice(before);
    assert.equal(added.length, 1, name);
    // eject だけは MP3 ではなく短いノイズ
    assert.equal(added[0]!.buffer!.name, name === 'eject' ? undefined : (file[name] ?? name), name);
    assert.ok(!added[0]!.loop);
    const rate = added[0]!.playbackRate.value;
    assert.ok(rate >= 0.85 && rate <= 1.12, `${name} ${rate}`);
  }
  audio.siren();
  assert.equal(ctx.voices('siren').length, 1);
  audio.engine(20, true);
});

test('大きな効果音の間だけ BGM を下げて、あとで戻す', async () => {
  const { audio, musicDuck } = await setup();
  audio.play('click');
  assert.deepEqual(musicDuck.gain.targets, []);
  audio.play('cannonHot');
  assert.deepEqual(musicDuck.gain.targets, [[0.18, 0], [1, 1.6]]);
});

test('通行人の声は1秒のクールダウンで重ならない(痛がる声とクビの声は止めない)', async () => {
  const { audio, ctx, musicDuck } = await setup();
  const spoken = () => ctx.voices().filter((n) => n.buffer?.name?.startsWith('voice_')).map((n) => n.buffer!.name);
  audio.play('voiceCheer');
  assert.deepEqual(musicDuck.gain.targets, [[0.58, 0], [1, 0.75]]);
  ctx.currentTime = 0.5;
  audio.play('voiceSmell');
  audio.play('voiceWatchout');
  audio.play('voiceCheer');
  assert.deepEqual(spoken(), ['voice_cheer']);
  assert.equal(musicDuck.gain.targets.length, 2, '間引いた声で BGM を下げない');
  ctx.currentTime = 1.0;
  audio.play('voiceSmell');
  assert.deepEqual(spoken(), ['voice_cheer', 'voice_smell']);
  // 痛がる声は2本を交互に
  audio.play('voiceOuch');
  audio.play('voiceOuch');
  audio.play('voiceOuch');
  assert.deepEqual(spoken().slice(2), ['voice_ouch1', 'voice_ouch2', 'voice_ouch1']);
  ctx.currentTime = 1.2;
  audio.play('voiceFired');
  assert.equal(spoken().at(-1), 'voice_fired');
  assert.deepEqual(musicDuck.gain.targets.slice(-2), [[0.15, 1.2], [1, 1.2 + 2.2]]);
});

test('impact は短時間に続けて呼ぶと間引かれる', async () => {
  const { audio, ctx } = await setup();
  for (let i = 0; i < 10; i++) {
    ctx.currentTime = i * 0.003;
    audio.play('impact');
  }
  assert.equal(ctx.voices('impact').length, 1);
  ctx.currentTime = 0.05;
  audio.play('impact');
  assert.equal(ctx.voices('impact').length, 2);
});

test('デコード前は黙って飛ばし、unlock の後に届いた BGM もすぐ鳴り始める', async () => {
  const arrive: (() => void)[] = [];
  const { audio, ctx } = await setup((url) => new Promise((resolve) => arrive.push(() => resolve(okFetch(url)))));
  for (const name of ALL) if (name !== 'eject') audio.play(name);
  audio.siren();
  assert.equal(ctx.voices().length, 0);
  arrive.forEach((done) => done());
  await settle();
  assert.equal(ctx.voices('bgm').length, 1);
});

test('fetch が失敗しても例外を投げず、エンジン音と風切り音だけで動く', async () => {
  for (const fetcher of [
    () => Promise.reject(new TypeError('offline')),
    async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) }),
  ]) {
    const { audio, ctx } = await setup(fetcher);
    for (const name of ALL) audio.play(name);
    audio.siren();
    audio.stopSiren();
    audio.engine(20, false);
    assert.equal(ctx.voices().length, 1, 'eject のノイズ以外は鳴らない');
    audio.dispose();
  }
});

test('出力の最後はリミッターと上限付きクリッパーを通る', async () => {
  const { audio, ctx } = await setup();
  for (const name of ALL) audio.play(name);
  audio.siren();
  const shaper = ctx.nodes.find((n) => n.kind === 'shaper')!;
  const limiter = ctx.nodes.find((n) => n.kind === 'compressor')!;
  assert.deepEqual(shaper.outputs, [ctx.destination]);
  assert.deepEqual(limiter.outputs, [shaper]);
  assert.equal(ctx.nodes.filter((n) => n.outputs.includes(ctx.destination)).length, 1, '迂回路がある');
  assert.deepEqual(ctx.nodes.filter((n) => n.outputs.includes(limiter)), [ctx.nodes[0]]);
  assert.ok(Math.max(...shaper.curve!.map(Math.abs)) < OUTPUT_CEILING + 1e-6);
});

test('ミュート・プラットフォーム音声オフ・一時停止が効き、停止中は何も鳴らさない', async () => {
  const { audio, ctx, master } = await setup();
  audio.setUserMuted(true);
  assert.ok(audio.muted);
  assert.equal(master.gain.value, 0);
  audio.setUserMuted(false);
  assert.ok(master.gain.value > 0);

  for (const [stop, resume] of [
    [() => audio.setPlatformEnabled(false), () => audio.setPlatformEnabled(true)],
    [() => audio.setPaused(true), () => audio.setPaused(false)],
  ] as const) {
    stop();
    assert.equal(ctx.state, 'suspended');
    const before = ctx.nodes.length;
    for (const name of ALL) audio.play(name);
    audio.siren();
    // suspend() が完了する前で state がまだ running でも積まない
    ctx.state = 'running';
    audio.play('cannonHot');
    audio.siren();
    assert.equal(ctx.nodes.length, before);
    resume();
    assert.equal(ctx.state, 'running');
  }
});

test('サイレンはリトライで即座に止まって切り離され、BGM の音量も戻る', async () => {
  const { audio, ctx, musicDuck, sfx } = await setup();
  audio.siren();
  const source = ctx.voices('siren')[0]!;
  const police = ctx.nodes.find((n) => n.outputs.includes(sfx) && source.outputs.some((o) => (o as Node).outputs.includes(n)))!;
  assert.deepEqual(musicDuck.gain.targets, [[0.25, 0], [1, 2.5]]);
  ctx.currentTime = 0.5;
  audio.stopSiren();
  assert.equal(source.stopped, 0);
  assert.deepEqual(police.outputs, []);
  assert.deepEqual(musicDuck.gain.targets.at(-1), [1, 0.5]);
  audio.stopSiren();
});

test('dispose は BGM とサイレンを止めて閉じ、デコード待ちの BGM も鳴らさない', async () => {
  const { audio, ctx } = await setup();
  audio.siren();
  audio.dispose();
  assert.ok(ctx.voices('bgm')[0]!.stopped !== null);
  assert.ok(ctx.voices('siren')[0]!.stopped !== null);
  assert.equal(ctx.state, 'closed');

  const late = create();
  late.audio.unlock();
  late.audio.dispose();
  await settle();
  late.audio.unlock();
  assert.equal(late.contexts.length, 1);
  assert.equal(late.contexts[0]!.voices().length, 0);
});

// ---- 合図(実際のシミュレーションを game.ts と同じ順番で回す) ----

function playRun(stage: Stage, control: (sim: Sim) => Input) {
  const sim = new Sim(stage, 1);
  const cues = new RideCues();
  const sounds: SfxName[] = [];
  let ramps = 0;
  let jumpsOnRamp = 0;
  for (let i = 0; i < 60 * 90 && sim.phase === 'riding'; i++) {
    const now = i / 60;
    sim.step(1 / 60, control(sim));
    let ramp = false;
    for (const e of sim.drainEvents()) {
      if (e.type === 'trick' && (e.name === 'PARASOL BOUNCE!' || e.name === 'CAR HOP!')) cues.holdJump(now);
      if (e.type === 'fx' && e.kind === 'bounce' && e.power === 0.6) ramp = true;
      if (e.type === 'bail') sounds.push(...cues.launch(e.crash, sim.wireEject));
    }
    const riding = sim.phase === 'riding';
    const hot = riding && sim.remaining < 75 && ringIsHot(sim);
    const out = cues.update(now, riding, sim.onGround, sim.vy, hot);
    if (ramp && riding) {
      ramps++;
      if (out.includes('jump')) jumpsOnRamp++;
    }
    sounds.push(...out);
  }
  return { sim, sounds, ramps, jumpsOnRamp };
}

test('ジャンプ台で離陸するたびにキュインが鳴る', () => {
  let total = 0;
  for (const stage of STAGES) {
    const run = playRun(stage, autopilot(null));
    assert.equal(run.jumpsOnRamp, run.ramps, `Stage ${stage.id}`);
    total += run.ramps;
  }
  assert.ok(total > 0, 'ジャンプ台を一度も飛んでいない');
});

test('緑/赤リングで撃つと lockon の後に激アツ版、白で撃つと通常版', () => {
  for (const stage of STAGES) {
    const hot = hotDistances(stage, false);
    const fired = playRun(stage, bailOnHot(hot[0]!)).sounds;
    assert.ok(fired.includes('cannonHot') && !fired.includes('bail'), `Stage ${stage.id} ${fired}`);
    assert.ok(fired.indexOf('lockon') >= 0 && fired.indexOf('lockon') < fired.indexOf('cannonHot'));

    const cold = playRun(stage, (sim) => ({ steer: steerAround(sim), boost: false, bail: sim.remaining < 110 && !ringIsHot(sim) })).sounds;
    assert.ok(cold.includes('bail') && !cold.includes('cannonHot'), `Stage ${stage.id} ${cold}`);
  }
});

test('クラッシュと電線の降車は CANNON の音を鳴らさず、リセットで激アツ状態も消える', () => {
  const cues = new RideCues();
  cues.update(0, true, true, 0, true);
  assert.deepEqual(cues.launch(true, false), ['crash', 'eject']);
  assert.deepEqual(cues.launch(false, true), ['eject']);
  assert.deepEqual(cues.launch(false, false), ['cannonHot']);
  cues.reset();
  assert.deepEqual(cues.launch(false, false), ['bail']);
});

test('lockon は境目のちらつきで連発せず、段差のガタつきはジャンプ扱いしない', () => {
  const cues = new RideCues();
  const out: SfxName[] = [];
  for (let i = 0; i < 30; i++) out.push(...cues.update(i / 60, true, i % 2 === 0, 1.2, i % 2 === 0));
  assert.deepEqual(out, ['lockon']);
  cues.holdJump(1);
  cues.update(1, true, true, 0, false);
  assert.deepEqual(cues.update(1.02, true, false, 12, false), []);
});
