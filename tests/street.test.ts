/** 歩道の自由走行、通行人との接触(即逮捕)、連行演出 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CURB_HEIGHT, ROAD_HALF, STAGES, STEER_LIMIT, baseHeight, groundHeight, sidewalkObstacles, type Stage } from '../src/core/stages.ts';
import { REVIEWS, judge, pickReview } from '../src/core/scoring.ts';
import { ARREST_LURCH, ARREST_TIME, ArrestFx } from '../src/render/arrest.ts';
import { CameraRig } from '../src/render/camera.ts';
import type { Particles } from '../src/render/particles.ts';
import { PEDESTRIAN_CLEAR, Sim, type Input, type SimEvent } from '../src/sim/sim.ts';
import { autopilot } from './helpers.ts';

const NONE: Input = { steer: 0, boost: false, bail: false };
const STAGE = STAGES[0]!;

function run(sim: Sim, seconds: number, input: Input = NONE): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds * 120; i++) {
    sim.step(1 / 120, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

/** 路上の任意の位置から走らせる */
function placed(stage: Stage, s: number, x: number, speed = 12): Sim {
  const sim = new Sim(stage, 1);
  sim.s = s;
  sim.x = x;
  sim.y = groundHeight(stage, s, x);
  sim.speed = speed;
  return sim;
}

/** n 番目の通行人をスクーターで撥ねる */
function busted(stage: Stage, id: number): { sim: Sim; events: SimEvent[] } {
  const probe = new Sim(stage, 1);
  const ped = probe.pedestrians[id]!;
  const sim = placed(stage, ped.s - 0.6, ped.x);
  sim.step(1 / 120, NONE);
  return { sim, events: sim.drainEvents() };
}

// ---- 歩道 ----

/** 右の歩道に小物が無く、仕掛けも通行人も近くにない区間の始まり */
function openStretch(stage: Stage, length: number): number {
  const obstacles = sidewalkObstacles(stage).filter((o) => o.x > 0);
  for (let s = 20; s < stage.matS - 60; s++) {
    const clear = obstacles.every((o) => o.s < s - 2 || o.s > s + length);
    // 仕掛けは車道の中(|x| <= 5)なので、ここでは邪魔にならない
    const calm = stage.pedestrians.every((p) => p.s < s - 9 || p.s > s + length + 9);
    if (clear && calm) return s;
  }
  throw new Error('空いた区間が無い');
}

test('歩道の端まで自由に走れて、縁石で一段ガタンと上がる', () => {
  assert.equal(STEER_LIMIT, 8.1);
  const sim = placed(STAGE, openStretch(STAGE, 12), 5.4);
  let events: SimEvent[] = [];
  let airborne = false;
  const steer = (value: number, seconds: number) => {
    for (let i = 0; i < seconds * 120; i++) {
      sim.step(1 / 120, { ...NONE, steer: value });
      events.push(...sim.drainEvents());
      airborne ||= !sim.onGround;
      assert.ok(Math.abs(sim.x) <= STEER_LIMIT);
    }
  };
  steer(1, 0.4);
  assert.ok(sim.x > ROAD_HALF + 1.5, `歩道へ乗り上げる ${sim.x}`);
  assert.ok(Math.abs(sim.y - baseHeight(STAGE, sim.s) - CURB_HEIGHT) < 0.03, `歩道は車道より高い ${sim.y - baseHeight(STAGE, sim.s)}`);
  assert.equal(events.filter((e) => e.type === 'curb').length, 1);
  events = [];
  steer(-1, 0.35);
  assert.ok(sim.x < ROAD_HALF);
  assert.ok(Math.abs(sim.y - baseHeight(STAGE, sim.s)) < 0.03);
  assert.equal(events.filter((e) => e.type === 'curb').length, 1);
  assert.equal(airborne, false, '縁石で空へ打ち上がらない');
  assert.equal(sim.phase, 'riding');
});

test('歩道の小物は縁石寄りで、中央のすり抜けレーンと車道は塞がない', () => {
  for (const stage of STAGES) {
    const list = sidewalkObstacles(stage);
    for (const kind of ['pole', 'lamp', 'dumpster', 'tree'] as const) assert.ok(list.some((o) => o.kind === kind), `${stage.name} ${kind}`);
    for (const o of list) {
      const inner = Math.abs(o.x) - o.halfX - 0.28;
      const outer = Math.abs(o.x) + o.halfX + 0.28;
      assert.ok(inner > 5.8, `車道を塞がない ${o.kind}@${o.s} ${inner}`);
      assert.ok(outer <= 7.55 || inner >= 7.9, `歩道の中央が空いている ${o.kind}@${o.s} ${inner}〜${outer}`);
      // 電柱と電線の支柱以外は横断歩道を避けて置く
      if (o.kind !== 'pole' && o.kind !== 'post') for (const p of stage.pedestrians) if (p.kind === 'cross') assert.ok(Math.abs(p.s - o.s) > 2, '横断歩道に物を置かない');
    }
  }
});

test('歩道の電柱・街灯・ダンプスターに正面からぶつかるとクラッシュ、かすれば弾かれる', () => {
  for (const stage of STAGES) {
    for (const kind of ['pole', 'lamp', 'dumpster'] as const) {
      const list = sidewalkObstacles(stage);
      // 手前に別の小物が無いもの
      const o = list.find((c) => c.kind === kind && c.s > 30 && list.every((d) => d === c || d.x * c.x < 0 || d.s < c.s - 6 || d.s > c.s))!;
      const sim = placed(stage, o.s - 3, o.x);
      sim.pedestrians.length = 0;
      const events = run(sim, 0.4);
      assert.equal(sim.phase, 'flying', `${stage.name} ${kind}`);
      assert.equal(sim.crashed, true);
      assert.ok(events.some((e) => e.type === 'fx' && e.kind === 'crash'));

      const side = -Math.sign(o.x);
      const graze = placed(stage, o.s - 3, o.x + side * (o.halfX + 0.28 - 0.05));
      graze.pedestrians.length = 0;
      run(graze, 0.4);
      assert.equal(graze.phase, 'riding', `${stage.name} ${kind} かすり`);
      assert.ok(Math.abs(graze.x - o.x) >= o.halfX + 0.27);
    }
  }
});

// ---- 通行人 ----

test('通行人は各ステージ6〜9人。スタート直後とゴール直前にはいない', () => {
  for (const stage of STAGES) {
    const list = stage.pedestrians;
    assert.ok(list.length >= 6 && list.length <= 9, `${stage.name} ${list.length}`);
    assert.ok(list.some((p) => p.kind === 'cross') && list.some((p) => p.kind === 'walk'));
    for (const p of list) assert.ok(p.speed >= 1.3 && p.speed <= 2);
    const sim = new Sim(stage, 1);
    for (let t = 0; t < 60; t += 0.25) {
      sim.pedClock = t;
      sim.step(1e-4, NONE);
      for (const p of sim.pedestrians) {
        assert.ok(p.s >= 28 && p.s <= stage.matS - 20, `${stage.name} s=${p.s}`);
        assert.ok(p.spec.kind === 'walk' ? Math.abs(p.x) > ROAD_HALF : Math.abs(p.x) <= 7.5);
      }
    }
  }
});

test('無操作の直進でも、避けて走っても、いきなり逮捕されない', () => {
  for (const stage of STAGES) {
    const idle = new Sim(stage, 3);
    run(idle, 30);
    assert.equal(idle.arrested, false, `${stage.name} 無操作`);
    // 歩くタイミングをずらしても、ハンドルを切れば避けられる
    for (let k = 0; k < 12; k++) {
      for (const boost of [false, true]) {
        const sim = new Sim(stage, k + 1);
        sim.pedClock = k * 1.9;
        const drive = autopilot(null);
        for (let i = 0; i < 60 * 40 && sim.phase === 'riding'; i++) sim.step(1 / 60, { ...drive(sim), boost });
        assert.equal(sim.arrested, false, `${stage.name} clock=${k * 1.9} boost=${boost} s=${sim.s.toFixed(0)}`);
      }
    }
  }
});

test('スクーターで撥ねた瞬間に即逮捕。イベントに相手と現場が付く', () => {
  for (const stage of STAGES) {
    stage.pedestrians.forEach((_, id) => {
      const { sim, events } = busted(stage, id);
      assert.equal(sim.phase, 'arrested', `${stage.name} #${id}`);
      assert.equal(sim.arrested, true);
      const event = events.find((e) => e.type === 'arrest')!;
      assert.ok(event.type === 'arrest' && event.id === id);
      assert.ok(Math.abs(event.x - sim.x) < 1e-6 && Math.abs(-event.z - sim.s) < 1e-6 && Number.isFinite(event.y));
      assert.ok(Math.abs(sim.arrest!.carX) + 1 <= ROAD_HALF, `パトカーは道路の中 ${sim.arrest!.carX}`);
    });
  }
});

test('撥ねた後: 相手は後ろで尻もち、箱は散らばり、スクーターは横倒し', () => {
  const { sim } = busted(STAGE, 0);
  const ped = sim.pedestrians[0]!;
  const from = ped.s;
  const s = sim.s;
  const events = run(sim, 2.5, { steer: 1, boost: true, bail: true });
  assert.equal(sim.phase, 'arrested', '操作しても逃げられない');
  assert.equal(sim.s, s);
  assert.ok(!events.some((e) => e.type === 'arrest' || e.type === 'bail'));
  assert.ok(ped.s - from > 1 && ped.s - from < 2, `後ろへポンッと下がるだけ ${ped.s - from}`);
  assert.ok(sim.pizzas.every((p) => p && Number.isFinite(p.position.x + p.position.y + p.position.z)));
  const q = sim.wreck!.quaternion;
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  assert.ok(Math.abs(up.y) < 0.5, `横倒し ${up.y}`);
  assert.equal(sim.doll, null, '血もラグドールも無し');
});

test('ジャンプで頭上を飛び越えればセーフ。飛んでいるピザ箱が当たっても逮捕にならない', () => {
  const probe = new Sim(STAGE, 1).pedestrians[0]!;
  const jump = placed(STAGE, probe.s - 1.2, probe.x, 20);
  jump.y = baseHeight(STAGE, jump.s) + PEDESTRIAN_CLEAR + 0.7;
  jump.vy = 4;
  jump.onGround = false;
  run(jump, 0.14);
  assert.ok(jump.s > probe.s + 1.2);
  assert.equal(jump.arrested, false);

  const shot = placed(STAGE, probe.s - 12, probe.x);
  shot.time = 1;
  shot.step(1 / 120, { ...NONE, bail: true });
  const box = shot.pizzas[0]!;
  box.position.set(shot.pedestrians[0]!.x, baseHeight(STAGE, probe.s) + 1, -probe.s);
  box.velocity.set(0, 0, 0);
  run(shot, 0.3);
  assert.equal(shot.arrested, false);
});

test('逮捕の結果と専用レビュー', () => {
  const r = judge({ boxes: [{ dist: 0.1, height: 0 }], tricks: ['BIG AIR!'], crashed: false, riderOnRoof: false, arrested: true, time: 9, parTime: 18 });
  assert.equal(r.arrested, true);
  assert.equal(r.success, false);
  assert.equal(r.stars, 1);
  assert.equal(r.score, 0);
  assert.equal(r.zone, 'miss');
  assert.equal(r.headline, 'ARRESTED!');
  assert.equal(REVIEWS.arrested.length, 4);
  for (const k of [0, 0.3, 0.6, 0.999]) assert.ok(REVIEWS.arrested.includes(pickReview(r, () => k)));
  assert.equal(judge({ boxes: [], tricks: [], crashed: false, riderOnRoof: false, time: 9, parTime: 18 }).arrested, false);
});

// ---- 連行演出 ----

const particles = { smoke() {} } as unknown as Particles;

test('連行演出: パトカーが急停車し、警察官2人が両脇を抱えてドアへ運び、三人称で全部映る', () => {
  for (const stage of STAGES) {
    for (const [w, h] of [[1280, 720], [375, 667]] as const) {
      for (const x of [0, -7.6, 7.6]) {
        const sim = new Sim(stage, 1);
        const ped = sim.pedestrians.find((p) => p.spec.kind === 'cross')!;
        // 横断者の代わりに、指定の横位置へ相手を置いて撥ねる
        sim.s = ped.s - 0.6;
        sim.x = x;
        sim.y = groundHeight(stage, sim.s, x);
        Object.assign(ped, { spec: { ...ped.spec, x: x / 1, speed: 0 }, x });
        const rig = new CameraRig();
        rig.resize(w, h);
        const mount = new THREE.Group();
        mount.position.set(x, sim.y, -sim.s);
        mount.updateMatrixWorld();
        rig.update('ride', sim, 1 / 60, 1, mount);
        sim.step(1 / 120, NONE);
        assert.equal(sim.arrested, true, `${stage.name} x=${x}`);

        const fx = new ArrestFx();
        const rider = Array.from({ length: 11 }, () => new THREE.Group());
        rig.startArrest();
        fx.begin(rider);
        const lit: string[] = [];
        for (let t = 1 / 60; t <= ARREST_TIME; t += 1 / 60) {
          sim.step(1 / 60, NONE);
          fx.update(sim, t, 1 / 60, particles);
          rig.update('arrest', sim, 1 / 60, t, mount);
          if (t < ARREST_LURCH - 0.02) assert.equal(rig.firstPerson, true, '撥ねた直後は一人称でつんのめる');
          const lights = fx.group.children.filter((c) => c instanceof THREE.PointLight) as THREE.PointLight[];
          lit.push(lights.map((l) => (l.intensity > 30 ? '1' : '0')).join(''));
        }
        assert.ok(lit.includes('10') && lit.includes('01'), '赤と青が交互に光る');
        assert.equal(rig.firstPerson, false);

        const { carX, carS, side } = sim.arrest!;
        const car = fx.car.root.position;
        assert.ok(Math.abs(car.x - carX) < 0.01 && Math.abs(-car.z - carS) < 0.01, 'パトカーは停車済み');
        const at = fx.escort.position;
        assert.ok(Math.abs(at.x - (carX - side * 1.55)) < 0.25 && Math.abs(-at.z - (carS - 0.55)) < 0.25, `後部ドアまで連行 ${at.x} ${-at.z}`);
        fx.group.updateMatrixWorld(true);
        const flanks = fx.officers.map((o) => fx.escort.worldToLocal(o.root.position.clone()).x);
        assert.ok(flanks[0]! < -0.4 && flanks[1]! > 0.4, `両脇 ${flanks}`);
        for (const o of fx.officers) assert.ok(o.root.visible && o.root.position.distanceTo(at) < 0.8);
        assert.ok(rider[0]!.position.y > 1.4, '足が浮いている');

        rig.camera.updateMatrixWorld();
        const eye = rig.camera.position;
        assert.ok(Math.abs(eye.x) <= 5.8 && eye.y > baseHeight(stage, -eye.z) + 1.5, '建物や地面にめり込まない');
        const inView = (p: THREE.Vector3, label: string) => {
          const v = p.clone().project(rig.camera);
          assert.ok(Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && v.z < 1, `${stage.name} ${w}x${h} x=${x} ${label}: ${v.x.toFixed(2)},${v.y.toFixed(2)}`);
        };
        inView(at.clone().add(new THREE.Vector3(0, 1.5, 0)), '配達員');
        inView(car.clone().add(new THREE.Vector3(0, 1.2, -0.8)), 'パトカー');
        const wreck = sim.wreck!.position;
        inView(new THREE.Vector3(wreck.x, wreck.y, wreck.z), 'スクーター');

        fx.clear();
        assert.ok(!fx.car.root.visible && !fx.escort.visible && fx.officers.every((o) => !o.root.visible));
      }
    }
  }
});
