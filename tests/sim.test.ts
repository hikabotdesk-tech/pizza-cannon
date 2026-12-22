import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, STEER_LIMIT, baseHeight, groundHeight, wireHeight, type Gimmick, type Stage } from '../src/core/stages.ts';
import { REVIEWS, judge, pickReview } from '../src/core/scoring.ts';
import { autopilot, bailAt, bailOnHot, hotDistances, runToEnd } from './helpers.ts';
import { FIRED_TIME, FiredFx } from '../src/render/fired.ts';
import { CameraRig } from '../src/render/camera.ts';
import type { Particles } from '../src/render/particles.ts';
import * as THREE from 'three';
import { Sim, type SimEvent } from '../src/sim/sim.ts';
import { steerAround } from '../src/sim/autopilot.ts';

/** リングが緑/赤の区間全体から均等に CANNON した結果 */
const hotRuns = STAGES.flatMap((stage) =>
  [false, true].map((boost) => {
    const hot = hotDistances(stage, boost);
    const runs = Array.from({ length: 24 }, (_, i) => {
      const before = hot[Math.floor((i / 24) * hot.length)]!;
      return runToEnd(stage, i + 1, bailOnHot(before, boost));
    });
    return { stage, boost, hot, runs };
  }),
);

for (const { stage, boost, hot, runs } of hotRuns) {
  const label = `Stage ${stage.id}${boost ? ' (ブースト)' : ''}`;
  test(`${label}: 緑/赤リングで CANNON すれば高確率で届く`, () => {
    assert.ok(hot.length > 30, `狙える時間が短すぎる (${hot.length}フレーム)`);
    const manual = runs.filter((r) => !r.sim.crashed);
    assert.ok(manual.length >= 22, `CANNONできていない (${manual.length}/24)`);
    const ok = manual.filter((r) => r.result.success);
    const failed = manual.filter((r) => !r.result.success).map((r) => r.summary);
    assert.ok(ok.length / manual.length >= 0.95, `${ok.length}/${manual.length} ${failed.join(' | ')}`);
  });
}

test('Stage 3: メガジャンプ後に緑/赤で狙える区間がある', () => {
  const stage = STAGES[2]!;
  const ramp = stage.gimmicks.filter((g) => g.type === 'ramp').at(-1)!;
  const jumpRemaining = stage.matS - (ramp.s + ramp.len!);
  for (const boost of [false, true]) {
    const after = hotDistances(stage, boost).filter((d) => d < jumpRemaining);
    assert.ok(after.length > 0);
    assert.ok(Math.max(...after) - Math.min(...after) >= 15, `boost=${boost} ${Math.min(...after)}〜${Math.max(...after)}m`);
  }
});

test('Stage 3: 家を飛び越える高さからの CANNON はリングが白になる', () => {
  const stage = STAGES[2]!;
  const sim = new Sim(stage, 1);
  while (sim.remaining > 15) sim.step(1 / 60, { steer: steerAround(sim), boost: sim.remaining < 120, bail: false });
  assert.equal(sim.predictLanding().over, true);
  assert.equal(sim.predictLanding().zone, 'miss');
  const run = runToEnd(stage, 1, (s) => ({ steer: steerAround(s), boost: s.remaining < 120, bail: s.remaining <= 15 }));
  assert.equal(run.result.success, false, run.summary);
});

test('ROOFTOP RIDER は出たり出なかったりする', () => {
  const all = hotRuns.flatMap((h) => h.runs).filter((r) => !r.sim.crashed);
  const rate = all.filter((r) => r.sim.riderOnRoof).length / all.length;
  assert.ok(rate > 0.12 && rate < 0.45, `屋根乗り率 ${(rate * 100).toFixed(0)}%`);
});

for (const stage of STAGES) {
  test(`Stage ${stage.id}: タイミング良くCANNONすれば玄関に届く`, () => {
    for (const seed of [1, 2, 3, 4]) {
      const run = runToEnd(stage, seed, autopilot(-0.5));
      assert.equal(run.sim.phase, 'settled');
      assert.equal(run.sim.crashed, false, `seed${seed} 走行中に激突 ${run.summary}`);
      assert.ok(run.result.success, `seed${seed} ${run.result.zone} ${run.summary}`);
      assert.ok(run.sim.time > 11 && run.sim.time < 23, `走行時間 ${run.sim.time.toFixed(1)}s`);
    }
  });

  test(`Stage ${stage.id}: 早すぎるCANNONは失敗する`, () => {
    const run = runToEnd(stage, 5, bailAt(90));
    assert.equal(run.result.success, false, run.summary);
  });

  test(`Stage ${stage.id}: CANNONせず家に突っ込んでも決着し、数値が壊れない`, () => {
    const run = runToEnd(stage, 7, autopilot(null));
    assert.equal(run.sim.phase, 'settled');
    assert.equal(run.sim.crashed, true);
    for (const body of run.sim.world.bodies) {
      assert.ok(Number.isFinite(body.position.x + body.position.y + body.position.z));
    }
    assert.ok(run.result.stars <= 3, `CANNONなしは★3まで (${run.result.stars})`);
    const doll = run.sim.doll!;
    for (const part of doll.slice(1)) {
      assert.ok(part.position.distanceTo(doll[0]!.position) < 2.5, 'ラグドールが分解していない');
    }
  });
}

test('無操作でも必ず終了する', () => {
  for (const stage of STAGES) {
    const run = runToEnd(stage, 3, () => ({ steer: 0, boost: false, bail: false }));
    assert.equal(run.sim.phase, 'settled');
  }
});

const NONE = { steer: 0, boost: false, bail: false };

/** 危険物の少し手前の路上に、まっすぐ突っ込む向きで置く */
function aimAtBarrel(stage: Stage, barrel: Gimmick): Sim {
  const sim = new Sim(stage, 1);
  // 横断中の通行人は時間で動くので、ここでは危険物だけを調べる
  sim.pedestrians.length = 0;
  sim.s = barrel.s - 5;
  sim.x = barrel.x;
  sim.y = baseHeight(stage, sim.s);
  sim.speed = stage.maxSpeed;
  return sim;
}

/** 電線の手前で、ライダーの高さが電線に合う空中に置く */
function aimAtWire(stage: Stage, index: number): Sim {
  const sim = new Sim(stage, 1);
  const wire = stage.wires[index]!;
  sim.s = wire.s - 1.5;
  sim.y = wireHeight(stage, wire, 0) - 1.7;
  sim.speed = stage.maxSpeed;
  sim.onGround = false;
  sim.vy = 1.2;
  return sim;
}

/** condition が真になるまで 1/120 秒ずつ進め、出たイベントを返す */
function stepUntil(sim: Sim, condition: () => boolean, seconds = 3): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds * 120 && !condition(); i++) {
    sim.step(1 / 120, NONE);
    events.push(...sim.drainEvents());
  }
  assert.ok(condition(), '時間内に条件を満たさない');
  return events;
}

const fxOf = (events: SimEvent[], kind: string) => events.filter((e) => e.type === 'fx' && e.kind === kind);

for (const stage of STAGES) {
  test(`Stage ${stage.id}: 危険物に突っ込むと大爆発して上と前へ吹っ飛ぶ`, () => {
    for (const barrel of stage.gimmicks.filter((g) => g.type === 'barrel')) {
      const sim = aimAtBarrel(stage, barrel);
      const events = stepUntil(sim, () => sim.phase !== 'riding');
      const [boom] = fxOf(events, 'explode');
      assert.ok(boom?.type === 'fx' && boom.power === 1.6, `${barrel.s}m の爆発`);
      assert.equal(sim.crashed, true);
      assert.ok(sim.tricks.includes('MEGA BOOM!'));
      // 通常のクラッシュ(上 13.5・後ろ向き)より強く、前へ飛ぶ
      assert.ok(sim.doll![0]!.velocity.y > 14.5, `配達員の上向き ${sim.doll![0]!.velocity.y}`);
      assert.ok(sim.doll![0]!.velocity.z < -stage.maxSpeed * 0.5, `配達員の前向き ${sim.doll![0]!.velocity.z}`);
      assert.ok(sim.wreck!.velocity.y > 12 && sim.wreck!.velocity.z < 0);
      for (const p of sim.pizzas) assert.ok(p && p.velocity.y > 9 && p.velocity.z < 0, '箱も上と前へ');
      const parts = sim.props.find((p) => p.gimmick === barrel)!.parts;
      assert.ok(parts.every((p) => p.body && p.body.velocity.y > 8), 'ドラム缶が飛び散る');
      stepUntil(sim, () => sim.phase === 'settled', 7);
      for (const body of sim.world.bodies) assert.ok(Number.isFinite(body.position.x + body.position.y + body.position.z));
    }
  });
}

test('飛翔中のピザ箱が危険物に当たっても大爆発して周りを吹き飛ばす', () => {
  const stage = STAGES[0]!;
  const barrel = stage.gimmicks.find((g) => g.type === 'barrel')!;
  const sim = aimAtBarrel(stage, barrel);
  sim.x = 0;
  sim.time = 1;
  sim.step(1 / 120, { steer: 0, boost: false, bail: true });
  sim.drainEvents();
  const box = sim.pizzas[0]!;
  box.position.set(barrel.x, baseHeight(stage, barrel.s) + 1, -barrel.s);
  box.velocity.set(0, 0, 0);
  const torso = sim.doll![0]!;
  torso.position.set(barrel.x - 3, baseHeight(stage, barrel.s) + 2.5, -barrel.s);
  const before = torso.velocity.y;
  sim.step(1 / 120, NONE);
  assert.equal(fxOf(sim.drainEvents(), 'explode').length, 1);
  assert.equal(sim.crashed, false, '自分で撃った後の爆発はクラッシュ扱いにしない');
  assert.ok(torso.velocity.y > before + 6, '配達員も爆風で打ち上がる');
  assert.ok(box.velocity.y > 9);
});

for (const stage of STAGES) {
  test(`Stage ${stage.id}: 普通に走るだけなら感電しない`, () => {
    const run = runToEnd(stage, 1, autopilot(null));
    assert.equal(run.sim.shocked, false, run.summary);
    assert.equal(runToEnd(stage, 1, autopilot(-0.5)).sim.shocked, false);
  });

  test(`Stage ${stage.id}: 空中で電線に触れると配達員だけ感電し、拘束後に落ちる`, () => {
    stage.wires.forEach((wire, index) => {
      const sim = aimAtWire(stage, index);
      const events = stepUntil(sim, () => sim.shocked);
      assert.equal(sim.phase, 'flying');
      assert.equal(sim.crashed, false);
      assert.equal(fxOf(events, 'shock').length, 1);
      assert.ok(sim.tricks.includes('HIGH VOLTAGE!'));
      assert.ok(!sim.tricks.includes('SKY CANNON!'), '引っかかっただけでは発射扱いにしない');
      assert.ok(sim.wreck!.velocity.z < -stage.maxSpeed * 0.7, 'スクーターは前へ飛び続ける');
      for (const p of sim.pizzas) assert.ok(p && p.velocity.z < 0, 'ピザ箱も前へ飛び続ける');

      const torso = sim.doll![0]!;
      const top = wireHeight(stage, wire, 0);
      for (let i = 0; i < 60; i++) sim.step(1 / 120, NONE);
      assert.ok(sim.shockTimer > 0);
      assert.ok(Math.abs(torso.position.y - top) < 1, `電線の高さに拘束 ${torso.position.y - top}`);
      assert.ok(Math.abs(-torso.position.z - wire.s) < 1.2, `電線の位置に拘束 ${-torso.position.z - wire.s}`);
      stepUntil(sim, () => sim.shockTimer === 0);
      assert.ok(torso.velocity.z > 0 && torso.velocity.y < 0, '後ろ下へ落ちる');
      for (let i = 0; i < 72; i++) sim.step(1 / 120, NONE);
      assert.ok(torso.position.y < top - 1.5);
      assert.equal(fxOf(sim.drainEvents(), 'shock').length, 0, '感電は1ランに1回');
      for (const part of sim.doll!.slice(1)) assert.ok(part.position.distanceTo(torso.position) < 2.5, 'ラグドールが分解していない');
    });
  });
}

test('ブーストしてジャンプ台を飛ぶと電線に引っかかる', () => {
  for (const stage of [STAGES[0]!, STAGES[2]!]) {
    const run = runToEnd(stage, 1, (s) => ({ steer: steerAround(s), boost: true, bail: false }));
    assert.equal(run.sim.shocked, true, `Stage ${stage.id}`);
  }
});

test('高すぎる位置で CANNON した配達員は飛翔中に感電する', () => {
  // Stage 3 のジャンプ中、路面より2.5m以上高い位置で撃つ
  const run = runToEnd(STAGES[2]!, 1, (s) => ({ steer: steerAround(s), boost: false, bail: s.s >= 196 && s.y - baseHeight(s.stage, s.s) > 2.5 }));
  assert.equal(run.sim.shocked, true, run.summary);
  assert.equal(run.sim.wireEject, false, '撃った後、飛翔中に引っかかる');
  assert.ok(run.sim.tricks.includes('SKY CANNON!') && run.sim.tricks.includes('HIGH VOLTAGE!'));
});

test('感電してもピザが玄関に届けば SHOCK DELIVERY と専用レビュー', () => {
  const stage = STAGES[0]!;
  const sim = aimAtWire(stage, stage.wires.length - 1);
  sim.speed = stage.startSpeed + 8;
  stepUntil(sim, () => sim.phase === 'settled', 7);
  const result = judge({ boxes: sim.landings(), tricks: sim.tricks, crashed: sim.crashed, riderOnRoof: sim.riderOnRoof, shocked: sim.shocked, time: sim.time, parTime: stage.parTime });
  assert.equal(result.success, true, `${result.zone} ${sim.landings().map((l) => l.dist.toFixed(1))}`);
  assert.equal(result.headline, 'SHOCK DELIVERY!');
  assert.ok(REVIEWS.shockedWin.includes(pickReview(result)));
});

// ---- 危険物は狙って当てられる ----

test('すべての危険物は、手前の車やジャンプ台に同じ車線で塞がれていない', () => {
  for (const stage of STAGES) {
    for (const barrel of stage.gimmicks.filter((g) => g.type === 'barrel')) {
      for (const g of stage.gimmicks) {
        // パラソルは高く長く跳ねるので、ジャンプ台と同じく手前にあると飛び越える
        if (g.type === 'parasol') assert.ok(!(barrel.s - g.s > 0 && barrel.s - g.s < 35 && Math.abs(barrel.x - g.x) < 2.2), `Stage ${stage.id}: ${barrel.s}m の手前にパラソル`);
        const label = `Stage ${stage.id}: ${barrel.s}m の危険物が ${g.s}m の ${g.type} の陰`;
        if (g.type === 'car') assert.ok(!(barrel.s - g.s > 0 && barrel.s - g.s < 15 && Math.abs(barrel.x - g.x) < 2), label);
        // ジャンプ台は踏み切った先を飛び越えてしまう
        if (g.type === 'ramp') {
          const gap = barrel.s - (g.s + g.len!);
          assert.ok(!(gap > -g.len! && gap < 25 && Math.abs(barrel.x - g.x) < g.w! / 2 + 1.35), label);
        }
      }
    }
  }
});

for (const stage of STAGES) {
  test(`Stage ${stage.id}: スタートから走って狙えば、どの危険物も爆発させられる`, () => {
    for (const barrel of stage.gimmicks.filter((g) => g.type === 'barrel')) {
      const sim = new Sim(stage, 1);
      const prop = sim.props.find((p) => p.gimmick === barrel)!;
      for (let i = 0; i < 60 * 40 && sim.phase === 'riding'; i++) {
        let targetX: number | null = null;
        if (barrel.s - sim.s < 30) {
          // 手前に同じ車線の車があれば、抜けるまで脇を走ってから寄せる
          const car = stage.gimmicks.find((g) => g.type === 'car' && g.s - sim.s > -3 && g.s < barrel.s && Math.abs(g.x - barrel.x) < 2.2);
          targetX = car ? car.x - Math.sign(car.x) * 2.4 : barrel.x;
        }
        sim.step(1 / 60, { steer: steerAround(sim), boost: false, bail: false, targetX });
      }
      assert.equal(prop.used, true, `${barrel.s}m に届かない (phase=${sim.phase} s=${sim.s.toFixed(1)} x=${sim.x.toFixed(1)})`);
      assert.ok(sim.tricks.includes('MEGA BOOM!') && sim.crashed);
    }
  });
}

// ---- 飛距離 ----

test('飛距離は発射地点から配達員まで。走行中・逮捕・クビは 0', () => {
  const stage = STAGES[0]!;
  const riding = new Sim(stage, 1);
  assert.equal(riding.flightDistance, 0);
  const run = runToEnd(stage, 1, autopilot(-0.5));
  const torso = run.sim.doll![0]!.position;
  assert.ok(run.sim.flightDistance > 5, `${run.sim.flightDistance}`);
  assert.equal(run.sim.flightDistance, Math.hypot(torso.x - run.sim.bailX, -torso.z - run.sim.bailS));

  const busted = new Sim(stage, 1);
  const ped = busted.pedestrians[0]!;
  busted.s = ped.s - 0.6;
  busted.x = ped.x;
  busted.y = groundHeight(stage, busted.s, busted.x);
  busted.step(1 / 120, NONE);
  assert.equal(busted.arrested, true);
  assert.equal(busted.flightDistance, 0);

  const fired = zigzag(stage).sim;
  assert.equal(fired.fired, true);
  assert.equal(fired.flightDistance, 0);
});

// ---- 通行人の声 ----

const voicesOf = (events: SimEvent[]) => events.flatMap((e) => (e.type === 'pedVoice' ? [e] : []));

test('通行人の近くを通ると声がかかる。1人につき1回で、かすめるときは「あぶねっ！」', () => {
  for (const stage of STAGES) {
    stage.pedestrians.forEach((spec, id) => {
      for (const offset of [2, 4]) {
        const sim = new Sim({ ...stage, gimmicks: [] }, 1);
        // 立ち止まった相手の横を offset m あけて通り過ぎる(他の通行人は退かす)
        const ped = sim.pedestrians[id]!;
        sim.pedestrians.length = 0;
        sim.pedestrians.push(ped);
        Object.assign(ped, { spec: { ...spec, speed: 0 } });
        sim.step(1e-4, NONE);
        sim.drainEvents();
        ped.greeted = false;
        const x = ped.x + (ped.x > 0 ? -offset : offset);
        sim.s = ped.s - 9;
        sim.x = x;
        sim.y = groundHeight(stage, sim.s, x);
        sim.speed = 12;
        const events: SimEvent[] = [];
        for (let i = 0; i < 120 * 1.5 && sim.phase === 'riding'; i++) {
          sim.step(1 / 120, { ...NONE, targetX: x });
          events.push(...sim.drainEvents());
        }
        const voices = voicesOf(events);
        assert.equal(voices.length, 1, `Stage ${stage.id} #${id} offset=${offset}`);
        assert.equal(voices[0]!.id, id);
        if (offset < 2.9) assert.equal(voices[0]!.kind, 'watchout');
        else assert.ok(['cheer', 'smell', 'watchout'].includes(voices[0]!.kind));
      }
    });
  }
});

test('高く飛び越えている間は声がかからない', () => {
  const stage = STAGES[0]!;
  const sim = new Sim(stage, 1);
  const ped = sim.pedestrians[0]!;
  sim.s = ped.s - 3;
  sim.x = ped.x;
  sim.y = baseHeight(stage, sim.s) + 8;
  sim.speed = 20;
  sim.onGround = false;
  sim.vy = 5;
  sim.step(1 / 30, NONE);
  assert.equal(voicesOf(sim.drainEvents()).length, 0);
});

// ---- スライダー操作とクビ ----

/** 仕掛けも通行人も無い道(操舵だけを調べる) */
const openRoad = (stage: Stage): Stage => ({ ...stage, gimmicks: [], wires: [], pedestrians: [] });

test('targetX を指定すると素早く寄って、行き過ぎずに止まる。左右の端で打ち切る', () => {
  const sim = new Sim(openRoad(STAGES[0]!), 1);
  let peak = 0;
  for (let i = 0; i < 60; i++) {
    sim.step(1 / 120, { ...NONE, targetX: 4 });
    peak = Math.max(peak, sim.x);
  }
  assert.ok(Math.abs(sim.x - 4) < 0.1, `0.5秒で追いつく ${sim.x}`);
  assert.ok(peak < 4.15, `行き過ぎない ${peak}`);
  for (let i = 0; i < 120; i++) sim.step(1 / 120, { ...NONE, targetX: -100 });
  assert.ok(sim.x >= -STEER_LIMIT && sim.x < -7.5, `${sim.x}`);
  assert.equal(sim.tower.count, 10, '1往復の切り返しでは落ちない');
});

/** 0.2秒ごとにスライダーを左右へ振り回し続ける */
function zigzag(stage: Stage) {
  const sim = new Sim(openRoad(stage), 1);
  const events: SimEvent[] = [];
  let time = 0;
  for (let i = 0; i < 60 * 8 && sim.phase === 'riding'; i++) {
    time = i / 60;
    sim.step(1 / 60, { ...NONE, targetX: Math.floor(time / 0.2) % 2 ? -4 : 4 });
    events.push(...sim.drainEvents());
  }
  return { sim, events, time };
}

test('激しい左右の振り回しはピザが全部落ちて即クビになる', () => {
  for (const stage of STAGES) {
    const { sim, events, time } = zigzag(stage);
    assert.equal(sim.phase, 'fired', `Stage ${stage.id}`);
    assert.equal(sim.fired, true);
    assert.equal(sim.tower.count, 0);
    assert.ok(time > 1 && time < 4, `短時間で全部落ちる ${time}`);
    assert.ok(events.filter((e) => e.type === 'boxLost').length >= 3, '次々と飛んでいく');
    assert.equal(events.filter((e) => e.type === 'fired').length, 1);
    assert.ok(sim.pizzas.every((p) => p));
    assert.equal(sim.speed, 0);
    assert.equal(sim.boosting, false);
    assert.deepEqual(sim.fireSpot, { x: sim.x, s: sim.s, side: sim.x > 0 ? -1 : 1 });
    const { s, x } = sim;
    for (let i = 0; i < 120; i++) sim.step(1 / 60, { steer: 1, boost: true, bail: true });
    assert.equal(sim.phase, 'fired', '操作しても動けない');
    assert.ok(sim.s === s && sim.x === x && sim.doll === null);
  }
});

test('キーボードで左右に切り返し続けてもクビになる', () => {
  const sim = new Sim(openRoad(STAGES[2]!), 1);
  for (let i = 0; i < 60 * 14 && sim.phase === 'riding'; i++) sim.step(1 / 60, { ...NONE, steer: Math.floor(i / 12) % 2 ? -1 : 1 });
  assert.equal(sim.phase, 'fired', `残り ${sim.tower.count}`);
});

test('ふつうの車線変更と autopilot の走行ではクビにならない', () => {
  const sim = new Sim(openRoad(STAGES[0]!), 1);
  for (let i = 0; i < 60 * 30 && sim.phase === 'riding'; i++) {
    sim.step(1 / 60, { ...NONE, targetX: [0, 4.4, 0, -4.4][Math.floor(i / 72) % 4]! });
  }
  assert.equal(sim.fired, false);
  assert.equal(sim.tower.count, 0, '最後は CANNON(激突)で全部飛び出す');
  assert.equal(sim.phase, 'flying');
  for (const stage of STAGES) {
    for (let k = 0; k < 12; k++) {
      for (const boost of [false, true]) {
        const auto = new Sim(stage, k + 1);
        auto.pedClock = k * 1.9;
        for (let i = 0; i < 60 * 40 && auto.phase === 'riding'; i++) auto.step(1 / 60, { steer: steerAround(auto), boost, bail: false });
        assert.equal(auto.fired, false, `Stage ${stage.id} clock=${k * 1.9} boost=${boost}`);
      }
    }
  }
});

test('クビ演出: 配達員が膝と手をつき、店長と紙が画面に収まる(横・縦・道の端)', () => {
  const particles = { smoke() {} } as unknown as Particles;
  for (const stage of STAGES) {
    for (const [w, h] of [[1280, 720], [375, 667]] as const) {
      for (const x of [0, -7.8, 7.8]) {
        const sim = new Sim(openRoad(stage), 1);
        sim.s = 60;
        sim.x = x;
        sim.y = groundHeight(stage, sim.s, x);
        sim.tower.count = 1;
        sim.tower.sway = 1000;
        sim.step(1 / 120, NONE);
        assert.equal(sim.phase, 'fired');
        const fx = new FiredFx();
        const rider = Array.from({ length: 11 }, () => new THREE.Group());
        const rig = new CameraRig();
        rig.resize(w, h);
        rig.startFired();
        fx.begin(rider);
        const mount = new THREE.Group();
        const check = (mode: 'fired' | 'result') => {
          rig.camera.updateMatrixWorld();
          fx.group.updateMatrixWorld(true);
          const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
          for (const [label, p] of [['頭', at(rider[1]!)], ['手', at(rider[3]!)], ['店長', at(fx.boss.root).add(new THREE.Vector3(0, 1.9, 0))], ['紙', at(fx.notice)]] as const) {
            const v = p.project(rig.camera);
            assert.ok(Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.95 && v.z < 1, `Stage ${stage.id} ${w}x${h} x=${x} ${mode} ${label}: ${v.x.toFixed(2)},${v.y.toFixed(2)}`);
          }
        };
        for (let t = 1 / 60; t <= FIRED_TIME; t += 1 / 60) {
          sim.step(1 / 60, NONE);
          fx.update(sim, t, 1 / 60, particles);
          rig.update('fired', sim, 1 / 60, t, mount);
        }
        check('fired');
        const floor = groundHeight(stage, -fx.kneeler.position.z, fx.kneeler.position.x);
        assert.ok(rider[1]!.position.y < 0.8, `うなだれている ${rider[1]!.position.y}`);
        assert.ok(rider[3]!.position.y < 0.35 && rider[7]!.position.y < 0.2, '手と膝が地面');
        assert.ok(Math.abs(fx.kneeler.position.y - floor) < 1e-6);
        for (let i = 0; i < 90; i++) rig.update('result', sim, 1 / 60, FIRED_TIME, mount);
        check('result');
        fx.clear();
        assert.ok(!fx.kneeler.visible && !fx.boss.root.visible && !fx.notice.visible);
      }
    }
  }
});
