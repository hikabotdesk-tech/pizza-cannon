import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { STAGES, getStage } from '../src/core/stages.ts';
import * as storage from '../src/core/storage.ts';
import { CameraRig, DIVE_TIME, FPS_EYE, isPartVisible } from '../src/render/camera.ts';
import { DOLL_PARTS, Sim } from '../src/sim/sim.ts';

/** 走行中のスクーターの位置と向きを game.ts と同じ形で作る */
function mountFor(sim: Sim): THREE.Group {
  const mount = new THREE.Group();
  mount.rotation.order = 'YXZ';
  mount.position.set(sim.x, sim.y, -sim.s);
  mount.updateMatrixWorld();
  return mount;
}

const coast = { steer: 0, boost: false, bail: false };

function ride(seconds: number, stage = getStage(1)): Sim {
  const sim = new Sim(stage, 1);
  for (let i = 0; i < seconds * 60; i++) sim.step(1 / 60, coast);
  return sim;
}

function rigFor(width: number, height: number): CameraRig {
  const rig = new CameraRig();
  rig.resize(width, height);
  return rig;
}

const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('視点は一人称に固定: 切替ボタン・Vキー・保存が残っていない', () => {
  assert.equal('loadPov' in storage, false);
  assert.equal('POV_KEY' in storage, false);
  const ui = source('ui/ui.ts');
  assert.ok(!/data-act="pov"|TPS|視点切替/.test(ui));
  assert.ok(ui.includes("keys: 'ドラッグ / A・D・←/→ 左右　W・Shift ブースト　Space 発射　R やり直し',"));
  assert.ok(!source('ui/input.ts').includes('KeyV'));
  assert.ok(!/togglePov|loadPov/.test(source('game/game.ts')));
});

test('体を隠すのは走行中だけ。両腕は残り、飛び出した後や逮捕では全部戻る', () => {
  const hidden = DOLL_PARTS.filter((p) => !isPartVisible('riding', p.name)).map((p) => p.name);
  assert.deepEqual(hidden.sort(), ['head', 'legLL', 'legLR', 'legUL', 'legUR', 'pelvis', 'torso']);
  for (const part of DOLL_PARTS) {
    for (const phase of ['flying', 'settled', 'arrested', 'fired'] as const) assert.equal(isPartVisible(phase, part.name), true);
  }
});

test('走行中もタイトルのデモも、目線はスクーターに固定された一人称', () => {
  for (const [w, h, eye] of [
    [1280, 720, FPS_EYE.landscape],
    [375, 667, FPS_EYE.portrait],
  ] as const) {
    for (const mode of ['ride', 'title'] as const) {
      const sim = ride(2);
      const mount = mountFor(sim);
      const rig = rigFor(w, h);
      for (let i = 0; i < 30; i++) rig.update(mode, sim, 1 / 60, 1, mount);
      assert.equal(rig.firstPerson, true);
      assert.ok(rig.camera.position.distanceTo(eye.clone().applyMatrix4(mount.matrixWorld)) < 0.05);
      const dir = rig.camera.getWorldDirection(new THREE.Vector3());
      assert.ok(dir.z < -0.8 && dir.y < -0.1 && dir.y > -0.65, `下り坂を前に見下ろす: ${dir.y}`);
    }
  }
});

test('FOV は横画面 78〜96、縦画面 90〜106', () => {
  for (const [w, h, base, max] of [
    [1280, 720, 78, 96],
    [375, 667, 90, 106],
  ] as const) {
    const sim = ride(1);
    const rig = rigFor(w, h);
    sim.speed = 0;
    rig.update('ride', sim, 1 / 60, 1, mountFor(sim));
    assert.equal(rig.camera.fov, base);
    sim.speed = 40;
    sim.boosting = true;
    for (let i = 0; i < 120; i++) rig.update('ride', sim, 1 / 60, 1, mountFor(sim));
    assert.ok(Math.abs(rig.camera.fov - max) < 0.05, `${rig.camera.fov}`);
  }
});

test('CANNON すると一人称で放り出された後、三人称のスタントカメラになる(タイトルのデモも)', () => {
  for (const mode of ['bail', 'title'] as const) {
    for (const stage of STAGES) {
      const sim = ride(2, stage);
      const mount = mountFor(sim);
      const rig = rigFor(1280, 720);
      rig.update(mode === 'title' ? 'title' : 'ride', sim, 1 / 60, 1, mount);
      sim.step(1 / 60, { ...coast, bail: true });
      assert.equal(sim.phase, 'flying');
      rig.startBail(sim.x);
      rig.update(mode, sim, 1 / 60, 1, mount);
      assert.equal(rig.firstPerson, true, '直後は一人称');
      for (let t = 0; t < DIVE_TIME + 0.1; t += 1 / 60) {
        sim.step(0.3 / 60, coast);
        rig.update(mode, sim, 1 / 60, 1, mount);
      }
      assert.equal(rig.firstPerson, false, 'その後は三人称');
      const torso = sim.doll![0]!.position;
      assert.ok(rig.camera.position.distanceTo(new THREE.Vector3(torso.x, torso.y, torso.z)) > 3, '配達員から引いた画');
    }
  }
});
