/** ステージの世界観: データと、3Dの組み立て・破棄 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CASTLE_GATE, STAGES, STEER_LIMIT, baseHeight } from '../src/core/stages.ts';
import { FPS_EYE, underGate } from '../src/render/camera.ts';
import { buildLevel } from '../src/render/level.ts';
import type { Particles } from '../src/render/particles.ts';
import { TORII } from '../src/render/shrine.ts';
import { steerAround } from '../src/sim/autopilot.ts';
import { Sim } from '../src/sim/sim.ts';

/** テクスチャを描く Canvas の代わり(何を呼んでも何もしない) */
const noop: any = new Proxy(function () {}, { get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop, set: () => true });
(globalThis as any).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => noop }) };

test('各ステージの世界観・名前・注文客', () => {
  assert.deepEqual(
    STAGES.map((st) => [st.theme, st.name, st.subtitle, st.customer]),
    [
      ['city', 'ダウンタウン急坂', '急な坂道とテラス席を突っ切る王道コース', '坂の下のマルコ'],
      ['shrine', '神社の参道石段', '神社の境内からスタート！鳥居と石段を駆け下りろ', '参道下の神主さん'],
      ['castle', '王都城下町メガジャンプ', '城下町を爆走！城門を越えて王様へ届けろ', 'お城の王様'],
    ],
  );
});

for (const stage of STAGES) {
  test(`Stage ${stage.id}: 3D を組み立てて動かし、漏れなく破棄できる`, () => {
    const level = buildLevel(stage);
    const meshes: THREE.Mesh[] = [];
    level.group.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    // 静的な造形は Batch にまとまっているので、メッシュ数は増えすぎない
    // 静的な造形(最後に足す Batch)は区画×質感にまとまるので、増えすぎない
    const batched = level.group.children.at(-1)!.children.length;
    assert.ok(batched < 150, `${batched} meshes`);
    let triangles = 0;
    for (const m of meshes) {
      const g = m.geometry;
      const count = (g.index ?? g.getAttribute('position')).count / 3;
      triangles += count * (m instanceof THREE.InstancedMesh ? m.count : 1);
      for (const v of g.getAttribute('position').array) assert.ok(Number.isFinite(v));
    }
    assert.ok(triangles < 900_000, `${triangles} triangles`);

    const particles = new Proxy({}, { get: () => () => {} }) as Particles;
    const sim = new Sim(stage, 1);
    for (let i = 0; i < 30; i++) level.update(sim, i / 60, 1 / 60, particles, i > 15);

    let disposed = 0;
    for (const m of meshes) m.geometry.addEventListener('dispose', () => disposed++);
    level.dispose();
    assert.ok(disposed >= new Set(meshes.map((m) => m.geometry)).size, 'ジオメトリをすべて解放する');
  });
}

test('参道の鳥居は、仕掛けで跳ねても走行中の視点に当たらない', () => {
  const stage = STAGES[1]!;
  assert.ok(TORII.length >= 6 && TORII.length <= 10);
  // 仕掛けを1つずつ踏みに行く走りと、仕掛けを避ける走り
  for (const launcher of [null, ...stage.gimmicks]) {
    for (const boost of [false, true]) {
      const sim = new Sim(stage, 1);
      sim.pedestrians.length = 0;
      let next = 0;
      while (sim.phase === 'riding' && next < TORII.length) {
        const aim = launcher && sim.s > launcher.s - 30 && sim.s < launcher.s + 1 ? launcher.x : undefined;
        sim.step(1 / 120, { steer: aim === undefined ? steerAround(sim) : 0, targetX: aim, boost, bail: false });
        if (sim.s >= TORII[next]!) {
          const eye = sim.y - baseHeight(stage, sim.s) + FPS_EYE.portrait.y;
          assert.ok(eye < 5.9, `鳥居@${TORII[next]} 視点 ${eye.toFixed(1)}m (${launcher?.type ?? '回避'}@${launcher?.s ?? '-'} boost=${boost})`);
          next++;
        }
      }
    }
  }
});

test('城門の近くではカメラがアーチの下に収まる', () => {
  const stage = STAGES[2]!;
  const floor = baseHeight(stage, CASTLE_GATE.s1);
  for (let x = -5.9; x <= 5.9; x += 0.5) {
    const pos = new THREE.Vector3(x, 40, -(CASTLE_GATE.s0 + 5));
    underGate(stage, pos);
    assert.ok(pos.y < floor + CASTLE_GATE.spring + CASTLE_GATE.rise && pos.y > floor + 6, `x=${x} y=${pos.y}`);
  }
  const away = new THREE.Vector3(0, 40, -100);
  underGate(stage, away);
  assert.equal(away.y, 40);
  assert.ok(STEER_LIMIT > CASTLE_GATE.half);
});
