import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxZone, judge, pickReview, REVIEWS, type BoxLanding, type RunFacts } from '../src/core/scoring.ts';
import { loadSave, mergeRecord, mergeSaves, parseSave, totalScore, writeSave } from '../src/core/storage.ts';
import { yt } from '../src/sdk/ytPlayables.ts';
import { STAGES, baseHeight, getStage, groundHeight } from '../src/core/stages.ts';
import { createTower, detachIndex, kickTower, stepTower, towerOffset } from '../src/sim/tower.ts';

const at = (dist: number, height = 0.1): BoxLanding => ({ dist, height });
const facts = (boxes: BoxLanding[], extra: Partial<RunFacts> = {}): RunFacts => ({
  boxes,
  tricks: [],
  crashed: false,
  riderOnRoof: false,
  time: 17,
  parTime: 18,
  ...extra,
});

test('着地ゾーン判定', () => {
  assert.equal(boxZone(at(0.5)), 'bullseye');
  assert.equal(boxZone(at(3)), 'delivered');
  assert.equal(boxZone(at(6)), 'close');
  assert.equal(boxZone(at(20)), 'miss');
  assert.equal(boxZone(at(0.5, 4)), 'miss', '屋根の上は届いていない');
  assert.equal(boxZone(at(Infinity)), 'miss');
});

test('★と見出し', () => {
  assert.equal(judge(facts([at(40)])).stars, 1);
  assert.equal(judge(facts([at(6)])).stars, 2);
  assert.equal(judge(facts([at(3)])).stars, 3);
  assert.equal(judge(facts([at(0.4)])).stars, 4);
  assert.equal(judge(facts(Array.from({ length: 6 }, () => at(0.4)))).stars, 5);
  assert.equal(judge(facts([at(0.4)])).headline, 'BULLSEYE DOORSTEP!');
});

test('CANNONせず激突だけで届いた奇跡は★3止まり(カオス演出とボーナスは付く)', () => {
  const r = judge(facts([at(3), at(50), at(50)], { crashed: true, riderOnRoof: true }));
  assert.equal(r.success, true);
  assert.equal(r.stars, 3);
  assert.equal(r.headline, 'CHAOS DELIVERY!');
  assert.equal(r.deliveredBoxes, 1);
  assert.equal(r.score - judge(facts([at(3), at(50), at(50)])).score, 1500);
  assert.ok(REVIEWS.chaos.includes(pickReview(r, () => 0)));
  const perfect = Array.from({ length: 10 }, () => at(0.4));
  assert.equal(judge(facts(perfect, { crashed: true, tricks: ['ROOFTOP RIDER!'] })).stars, 3);
  assert.equal(judge(facts([at(50)], { crashed: true })).success, false);
  assert.equal(judge(facts([at(50)], { crashed: true })).stars, 1);
  assert.equal(judge(facts([at(6)], { crashed: true })).stars, 2);
});

test('CANNONして届いた場合の★は腕前で決まる', () => {
  const boxes = (bull: number, delivered: number) => [
    ...Array.from({ length: bull }, () => at(0.4)),
    ...Array.from({ length: delivered }, () => at(3)),
  ];
  const stars = (b: number, d: number, tricks: string[] = []) => judge(facts(boxes(b, d), { tricks })).stars;
  assert.equal(stars(0, 1), 3);
  assert.equal(stars(0, 3), 3);
  assert.equal(stars(0, 4), 4);
  assert.equal(stars(1, 0), 4);
  assert.equal(stars(1, 9), 4);
  assert.equal(stars(2, 3), 4);
  assert.equal(stars(2, 4), 5);
  for (const trick of ['SKY CANNON!', 'AIRMAIL PIZZA!', 'ROOFTOP RIDER!']) {
    assert.equal(stars(1, 0, [trick]), 5, trick);
    assert.equal(stars(0, 9, [trick]), 4, `${trick} はど真ん中なしでは★5にならない`);
  }
  assert.equal(stars(1, 0, ['BIG AIR!']), 4);
});

test('TOTAL BEST は全ステージのベスト合計', () => {
  const rec = (score: number) => ({ score, stars: 3, time: null });
  assert.equal(totalScore({}), 0);
  assert.equal(totalScore({ 1: rec(100), 3: rec(50), 99: rec(9999) }), 150);
});

test('YouTube SDK は Playables 環境でだけ使う', () => {
  const g = globalThis as unknown as { window?: unknown };
  const sent: number[] = [];
  const ytgame = {
    IN_PLAYABLES_ENV: false,
    system: { isAudioEnabled: () => false },
    engagement: { sendScore: (s: { value: number }) => void sent.push(s.value) },
  };
  g.window = { ytgame };
  try {
    assert.equal(yt.available, false);
    assert.equal(yt.isAudioEnabled(), true, '通常ブラウザは無音にならない');
    yt.sendScore(1);
    ytgame.IN_PLAYABLES_ENV = true;
    assert.equal(yt.isAudioEnabled(), false);
    yt.sendScore(2);
    assert.deepEqual(sent, [2]);
  } finally {
    delete g.window;
  }
});

test('スコアは精度が高いほど高い', () => {
  const miss = judge(facts([at(50)])).score;
  const close = judge(facts([at(6)])).score;
  const delivered = judge(facts([at(3)])).score;
  const bull = judge(facts([at(0.2)])).score;
  assert.ok(miss < close && close < delivered && delivered < bull);
});

test('レビューは結果に応じたプールから選ばれる', () => {
  for (const zone of ['bullseye', 'delivered', 'close', 'miss'] as const) {
    const r = pickReview({ zone, success: zone === 'bullseye' || zone === 'delivered', chaos: false }, () => 0.999);
    assert.ok(REVIEWS[zone].includes(r));
  }
  assert.ok(REVIEWS.chaos.includes(pickReview({ zone: 'delivered', success: true, chaos: true }, () => 0)));
});

test('ステージ定義の整合性', () => {
  assert.equal(STAGES.length, 3);
  assert.equal(getStage(2).id, 2);
  for (const st of STAGES) {
    for (let i = 1; i < st.profile.length; i++) assert.ok(st.profile[i]![0] > st.profile[i - 1]![0], `${st.name} の折れ線が昇順`);
    assert.ok(st.profile.at(-1)![0] >= st.matS + 20);
    assert.equal(baseHeight(st, st.matS - 8), baseHeight(st, st.matS + 8), '玄関周りは平ら');
    for (const g of st.gimmicks) {
      assert.ok(g.s > 0 && g.s < st.matS - 6, `${st.name} ${g.type}@${g.s}`);
      assert.ok(Math.abs(g.x) <= 5);
    }
  }
  const st = getStage(1);
  const ramp = st.gimmicks.find((g) => g.type === 'ramp')!;
  const end = ramp.s + ramp.len! - 0.001;
  assert.ok(groundHeight(st, end, ramp.x) - baseHeight(st, end) > ramp.h! * 0.99);
});

test('セーブデータ: ベスト更新と壊れた値への耐性', () => {
  assert.deepEqual(parseSave('{broken'), {});
  assert.deepEqual(parseSave(null), {});
  const a = mergeRecord({}, 1, { score: 100, stars: 3, time: 20, success: true });
  assert.equal(a.newBest, true);
  const b = mergeRecord(a.data, 1, { score: 50, stars: 5, time: 10, success: false });
  assert.deepEqual(b.data['1'], { score: 100, stars: 5, time: 20 });
  assert.equal(b.newBest, false);
  assert.deepEqual(mergeSaves(a.data, b.data)['1'], { score: 100, stars: 5, time: 20 });

  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  writeSave(store, b.data);
  assert.deepEqual(loadSave(store), b.data);
  const throwing = {
    getItem: (): string => {
      throw new Error('blocked');
    },
    setItem: (): void => {
      throw new Error('quota');
    },
  };
  assert.deepEqual(loadSave(throwing), {});
  writeSave(throwing, b.data);
});

test('ピザタワー: 通常の操舵では崩れず、強い衝撃で上段だけ外れる', () => {
  // 実際の操舵と同じ応答で、色々な周期の左右切り返しを続ける
  let max = 0;
  for (const half of [0.12, 0.18, 0.24, 0.3, 0.36, 0.45, 0.6]) {
    const t = createTower();
    let vx = 0;
    let ax = 0;
    const dt = 1 / 120;
    for (let i = 0; i < 960; i++) {
      const prev = vx;
      vx += ((Math.floor((i * dt) / half) % 2 ? -9.5 : 9.5) - vx) * Math.min(1, dt * 7.5);
      ax += (Math.max(-70, Math.min(70, (vx - prev) / dt)) - ax) * Math.min(1, dt * 14);
      stepTower(t, ax, 0, dt);
      max = Math.max(max, Math.abs(towerOffset(t, 9).x));
      assert.equal(detachIndex(t), -1, `周期${half}で崩れた`);
    }
  }
  assert.ok(max > 0.3, `しなりが見える (${max})`);

  const t = createTower();
  kickTower(t, 3, 0, 0);
  let detached = -1;
  for (let i = 0; i < 60 && detached < 0; i++) {
    stepTower(t, 0, 0, 1 / 120);
    detached = detachIndex(t);
  }
  assert.ok(detached >= 3, `上の段が外れる (${detached})`);
});

test('危険物と電線の配置', () => {
  for (const st of STAGES) {
    const barrels = st.gimmicks.filter((g) => g.type === 'barrel');
    assert.ok(barrels.length >= 2 && barrels.length <= 3, `${st.name} の危険物は2〜3箇所`);
    // 当たり判定の半幅は 1.35m なので、道の中央(x=0)からは十分に離れる
    for (const b of barrels) assert.ok(Math.abs(b.x) >= 2.5, `${st.name} の中央走行ラインは塞がない`);
    assert.ok(st.wires.length >= 2 && st.wires.length <= 4, `${st.name} の電線は2〜4本`);
    for (const w of st.wires) {
      assert.ok(w.s > 0 && w.s < st.matS - 6);
      assert.ok(w.h >= 5.8 && w.h <= 7.6, `${st.name} 電線の高さ ${w.h}`);
    }
  }
});

test('ピザを全部落とすとクビ: 0点の★1と専用レビュー', () => {
  const r = judge(facts([at(0.1)], { fired: true, tricks: ['BIG AIR!'] }));
  assert.deepEqual(r, {
    zone: 'miss', success: false, stars: 1, score: 0, headline: 'FIRED!', deliveredBoxes: 0, bullseyeBoxes: 0, closeBoxes: 0,
    chaos: false, shocked: false, arrested: false, fired: true,
  });
  assert.equal(judge(facts([], { fired: true, shocked: true })).shocked, true);
  assert.equal(judge(facts([at(3)])).fired, false);
  // 日本語とバッジは不変(英語 en は i18n.test.ts で検証)
  assert.deepEqual(REVIEWS.fired.map(({ ja, badge }) => ({ ja, badge })), [
    { ja: 'ピザ全部ばら撒いたって店長から電話きた。もう来なくていいってさ。', badge: 'FIRED' },
    { ja: 'ハンドル切りすぎだよ！道路にピザ10枚落ちてたぞ。', badge: "YOU'RE FIRED" },
    { ja: '届いたのは空の荷台とクビ通知だけだった。腹減った。', badge: 'NO PIZZA LEFT' },
    { ja: '横移動激しすぎ。店長ブチギレてたよ。', badge: 'TERMINATED' },
  ]);
  for (const k of [0, 0.3, 0.6, 0.999]) assert.ok(REVIEWS.fired.includes(pickReview(r, () => k)));
  // 感電していてもクビが優先
  assert.ok(REVIEWS.fired.includes(pickReview(judge(facts([], { fired: true, shocked: true })), () => 0)));
});

test('感電して届くと SHOCK DELIVERY と専用レビュー', () => {
  const win = judge(facts([at(3)], { shocked: true }));
  assert.equal(win.headline, 'SHOCK DELIVERY!');
  assert.equal(win.chaos, true);
  assert.equal(win.shocked, true);
  assert.equal(win.score - judge(facts([at(3)])).score, 1500);
  assert.ok(REVIEWS.shockedWin.includes(pickReview(win, () => 0.999)));
  const lost = judge(facts([at(50)], { shocked: true }));
  assert.equal(lost.headline, 'DELIVERY FAILED');
  assert.equal(lost.chaos, false);
  assert.ok(REVIEWS.shockedMiss.includes(pickReview(lost, () => 0.999)));
});
