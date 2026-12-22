/** クビの3D演出: 急停車したスクーターの横で orz になる配達員と、怒鳴り込んでくるピザ屋の店長 */
import * as THREE from 'three';
import { groundHeight } from '../core/stages.ts';
import type { Sim } from '../sim/sim.ts';
import { HIP, Model, SHOULDER, createPersonBody, createPersonLeg, place, solveJoint, type PersonStyle } from './models.ts';
import type { Particles } from './particles.ts';

/** クビを言い渡されてからリザルトを出すまでの秒数 */
export const FIRED_TIME = 2.4;
/** 店長が怒鳴り終わって、がっかりの音を鳴らす時刻 */
export const FIRED_FAIL_AT = 1.65;
/** 店長が歩き寄り終わる時刻 */
const ARRIVE = 0.7;
/** 停めたスクーターから、道の中央側へ: 配達員 / 店長 / 店長が歩き出す位置(m) */
const RIDER_AT = 1.15;
const BOSS_AT = 2.35;
const BOSS_FROM = 4.6;

const BOSS: PersonStyle = { shirt: '#f4f1ea', pants: '#2b2b33', hair: '#1b110b', skin: '#e08a66', shoes: '#17171b', cut: 'short', extra: 'apron', accent: '#d31d1d' };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (t: number, from: number, to: number) => THREE.MathUtils.smoothstep(t, from, to);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _pole = new THREE.Vector3();

/**
 * 膝と両手を地面につくうなだれた姿勢(orz)。足元が原点で前は -z。
 * k 0 は立ちつくし、1 で四つん這い。t は震えに使う。
 */
export function orzPose(parts: ReadonlyArray<THREE.Object3D>, t: number, k: number): void {
  const [torso, head, armUL, armLL, armUR, armLR, legUL, legLL, legUR, legLR, pelvis] = parts as THREE.Object3D[];
  const shiver = Math.sin(t * 41) * 0.012 * k;
  // 怒鳴られるたびに肩が落ちる
  const cower = Math.max(0, Math.sin(t * 8.5)) * 0.045 * k;
  const pitch = mix(0.08, 1.3, k) + shiver;
  const hipY = mix(0.89, 0.5, k);
  const hipZ = mix(0, 0.08, k);
  pelvis!.position.set(shiver, hipY + 0.08, hipZ);
  pelvis!.rotation.set(-pitch * 0.45, 0, 0);
  const upY = Math.cos(pitch);
  const upZ = -Math.sin(pitch);
  torso!.position.set(shiver, pelvis!.position.y + upY * 0.3 - cower, pelvis!.position.z + upZ * 0.3);
  torso!.rotation.set(-pitch, 0, 0);
  const neckY = torso!.position.y + upY * 0.27;
  const neckZ = torso!.position.z + upZ * 0.27;
  head!.position.set(shiver * 2, neckY + mix(0.15, -0.09, k) - cower, neckZ + mix(-0.03, -0.15, k));
  head!.rotation.set(mix(-0.12, -1.55, k), Math.sin(t * 23) * 0.06 * k, shiver * 3);

  for (const [side, upper, lower] of [[-1, armUL!, armLL!], [1, armUR!, armLR!]] as const) {
    const shoulder = _a.set(side * 0.25, torso!.position.y + upY * 0.18, torso!.position.z + upZ * 0.18);
    const wrist = _b.set(side * mix(0.31, 0.3, k), mix(shoulder.y - 0.6, 0.09, k), mix(shoulder.z - 0.04, shoulder.z - 0.12, k));
    solveJoint(shoulder, wrist, 0.31, 0.33, _pole.set(side, 0, 0.4), _c);
    place(upper, shoulder, _c, 0.155);
    place(lower, _c, wrist, 0.165);
  }
  for (const [side, upper, lower] of [[-1, legUL!, legLL!], [1, legUR!, legLR!]] as const) {
    const hip = _a.set(side * 0.11, hipY, hipZ);
    const knee = _b.set(side * mix(0.1, 0.15, k), mix(0.47, 0.09, k), mix(-0.03, -0.04, k));
    const foot = _c.set(side * mix(0.11, 0.16, k), mix(0.05, 0.1, k), mix(0.02, 0.4, k));
    place(upper, hip, knee, 0.21);
    place(lower, knee, foot, 0.23);
  }
}

/** 「クビ / FIRED!」の紙。テスト環境(document なし)では無地 */
function noticeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 368;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fffdf6';
  c.fillRect(0, 0, 512, 368);
  c.strokeStyle = '#e01818';
  c.lineWidth = 22;
  c.strokeRect(14, 14, 484, 340);
  c.fillStyle = '#e01818';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = "900 190px 'Hiragino Kaku Gothic ProN', 'Yu Gothic UI', 'Meiryo', sans-serif";
  c.fillText('クビ', 256, 140, 440);
  c.font = "900 104px Impact, 'Arial Black', sans-serif";
  c.fillText('FIRED!', 256, 290, 440);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

interface Arm {
  upper: THREE.Group;
  lower: THREE.Group;
}

interface Boss {
  root: THREE.Group;
  legs: THREE.Group[];
  /** 0 は左手(-x)、1 は右手 */
  arms: Arm[];
  mouth: THREE.Mesh;
}

/** 白いコック帽・赤いエプロン・濃い口ひげ・怒り眉のピザ屋の店長 */
function createBoss(): Boss {
  const root = new THREE.Group();
  root.add(createPersonBody(BOSS, false));
  const m = new Model();
  // コック帽
  m.add(new THREE.CylinderGeometry(0.128, 0.126, 0.09, 20), '#e9e6dc', 'cloth', 0, 1.77, 0.01);
  m.add(new THREE.CylinderGeometry(0.155, 0.128, 0.17, 20), '#ffffff', 'cloth', 0, 1.89, 0.012);
  m.add(new THREE.SphereGeometry(0.16, 18, 12), '#ffffff', 'cloth', 0, 1.98, 0.012, 0, 0, 0, 1, 0.55, 1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    m.add(new THREE.SphereGeometry(0.075, 12, 9), '#ffffff', 'cloth', Math.cos(a) * 0.105, 1.985, 0.012 + Math.sin(a) * 0.105);
  }
  // 胸当てまである赤いエプロン
  m.add(new THREE.BoxGeometry(0.33, 0.52, 0.02), BOSS.accent, 'cloth', 0, 0.86, -0.155);
  m.add(new THREE.BoxGeometry(0.21, 0.24, 0.02), BOSS.accent, 'cloth', 0, 1.22, -0.142);
  m.add(new THREE.TorusGeometry(0.155, 0.018, 6, 24), '#8f1010', 'cloth', 0, 1.06, 0, Math.PI / 2, 0, 0, 1.08, 0.76, 1);
  // 濃い口ひげとつり上がった太い眉
  for (const x of [-1, 1]) {
    m.add(new THREE.CapsuleGeometry(0.021, 0.055, 4, 8), BOSS.hair, 'cloth', x * 0.038, 1.601, -0.117, 0, 0, Math.PI / 2 + x * 0.38);
    m.add(new THREE.BoxGeometry(0.066, 0.022, 0.018), BOSS.hair, 'cloth', x * 0.043, 1.694, -0.112, 0, 0, x * 0.5);
  }
  root.add(m.build());

  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 8), new THREE.MeshStandardMaterial({ color: '#4a0d0d', roughness: 0.9 }));
  mouth.position.set(0, 1.562, -0.1);
  root.add(mouth);

  const legs = [-1, 1].map((side) => {
    const leg = createPersonLeg(BOSS);
    leg.position.set(side * HIP.x, HIP.y, 0);
    root.add(leg);
    return leg;
  });
  const arms = [-1, 1].map(() => {
    const u = new Model();
    u.add(new THREE.CapsuleGeometry(0.062, 0.2, 4, 8), BOSS.shirt, 'cloth');
    const l = new Model();
    l.add(new THREE.CapsuleGeometry(0.05, 0.2, 4, 8), BOSS.skin, 'skin');
    l.add(new THREE.SphereGeometry(0.058, 10, 8), BOSS.skin, 'skin', 0, -0.17, 0);
    // 突き出した人さし指
    l.add(new THREE.CapsuleGeometry(0.017, 0.08, 4, 6), BOSS.skin, 'skin', 0, -0.25, 0);
    const upper = u.build();
    const lower = l.build();
    root.add(upper, lower);
    return { upper, lower };
  });
  return { root, legs, arms, mouth };
}

/** 頭の上の怒りマーク */
function createAngerMark(): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: '#ff2020', toneMapped: false });
  const arc = new THREE.TorusGeometry(0.085, 0.022, 6, 12, Math.PI / 2);
  for (const [x, y, turn] of [[1, 1, Math.PI], [-1, 1, -Math.PI / 2], [-1, -1, 0], [1, -1, Math.PI / 2]] as const) {
    const piece = new THREE.Mesh(arc, material);
    piece.position.set(x * 0.11, y * 0.11, 0);
    piece.rotation.z = turn;
    group.add(piece);
  }
  return group;
}

export class FiredFx {
  readonly group = new THREE.Group();
  /** 配達員のパーツを預かる台 */
  readonly kneeler = new THREE.Group();
  readonly boss = createBoss();
  readonly notice = new THREE.Group();
  private readonly anger = createAngerMark();
  private rider: ReadonlyArray<THREE.Object3D> = [];
  private stompClock = 0;

  constructor() {
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.58, 0.035), new THREE.MeshStandardMaterial({ color: '#e9e4d6', roughness: 0.8 }));
    const map = noticeTexture();
    const face = new THREE.MeshBasicMaterial({ map, color: map ? 0xffffff : 0xe01818, toneMapped: false });
    for (const turn of [0, Math.PI]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.55), face);
      plane.rotation.y = turn;
      plane.position.z = Math.cos(turn) * 0.019;
      this.notice.add(plane);
    }
    this.notice.add(paper);
    this.boss.root.rotation.order = 'YXZ';
    this.group.add(this.kneeler, this.boss.root, this.notice, this.anger);
    this.clear();
  }

  clear(): void {
    this.rider = [];
    this.stompClock = 0;
    this.kneeler.visible = this.boss.root.visible = this.notice.visible = this.anger.visible = false;
  }

  /** クビの瞬間に配達員を預かる */
  begin(rider: ReadonlyArray<THREE.Object3D>): void {
    this.rider = rider;
    for (const part of rider) this.kneeler.add(part);
  }

  /** t はクビになってからの実時間 */
  update(sim: Sim, t: number, dt: number, particles: Particles): void {
    const spot = sim.fireSpot;
    if (!spot || !this.rider.length) return;
    const st = sim.stage;
    const { x, s, side } = spot;

    // ---- 配達員: 立ちつくしてから、ガックリと膝と手をつく ----
    const riderX = x + side * RIDER_AT;
    const riderS = s + 0.35;
    this.kneeler.visible = true;
    this.kneeler.position.set(riderX, groundHeight(st, riderS, riderX), -riderS);
    // 店長の方を向きつつ、少しカメラ側へ
    this.kneeler.rotation.y = Math.atan2(-side, 0.55);
    orzPose(this.rider, t, smooth(t, 0.22, 0.62));

    // ---- 店長: 横からズカズカ歩み寄って、指をさして怒鳴る ----
    const walk = clamp01(t / ARRIVE);
    const bossX = x + side * mix(BOSS_FROM, BOSS_AT, walk);
    const bossS = s + 0.45;
    const boss = this.boss.root;
    const moving = walk < 1;
    const rage = smooth(t, ARRIVE - 0.15, ARRIVE + 0.05);
    const stomp = moving ? Math.abs(Math.sin(t * 17)) * 0.07 : Math.max(0, Math.sin(t * 17)) * 0.035;
    const floor = groundHeight(st, bossS, bossX);
    boss.visible = true;
    boss.scale.setScalar(1.08);
    boss.position.set(bossX, floor + stomp, -bossS);
    const facing = Math.atan2(side, 1.3);
    const heading = Math.atan2(side, 0.05);
    boss.rotation.set(-0.1 - rage * (0.08 + Math.sin(t * 17) * 0.05), mix(heading, facing, rage), Math.sin(t * 23) * 0.035 * rage);
    this.boss.legs.forEach((leg, i) => (leg.rotation.x = moving ? Math.sin(t * 17 + i * Math.PI) * 0.75 : 0));
    this.boss.mouth.scale.set(1.25, 0.35 + rage * Math.abs(Math.sin(t * 19)) * 1.1, 0.6);
    boss.updateMatrixWorld();
    this.kneeler.updateMatrixWorld();

    // 紙を掲げる手は配達員と反対の外側、指さす手は配達員側
    const outer = side > 0 ? 1 : 0;
    this.boss.arms.forEach((arm, i) => {
      const hand = i ? 1 : -1;
      const shoulder = _a.set(hand * SHOULDER.x, SHOULDER.y, 0);
      let target: THREE.Vector3;
      if (i === outer) {
        target = _b.set(hand * (0.66 + Math.sin(t * 9) * 0.03), 1.52 + Math.sin(t * 13) * 0.07, -0.16);
        _pole.set(hand, -0.7, 0.3);
      } else {
        // 配達員の頭を指して、腕をブンブン振り回す
        const head = boss.worldToLocal(this.rider[1]!.getWorldPosition(_c)).sub(shoulder).normalize();
        target = _b.copy(shoulder).addScaledVector(head, 0.56);
        target.y += Math.sin(t * 18) * 0.24 * rage + (1 - rage) * -0.3;
        target.x += Math.cos(t * 18) * 0.07 * rage;
        _pole.set(hand, 0.2, 0.6);
      }
      solveJoint(shoulder, target, 0.29, 0.31, _pole, _c);
      place(arm.upper, shoulder, _c, 0.145);
      place(arm.lower, _c, target, 0.155);
    });
    boss.updateMatrixWorld();

    // 紙はカメラ(進行方向の先)へ向ける
    const grip = _a.set((outer ? 1 : -1) * 0.68, 1.55 + Math.sin(t * 13) * 0.07, -0.18);
    this.notice.visible = true;
    this.notice.position.copy(boss.localToWorld(grip));
    // 顔とコック帽に被らないように外側へ寄せて持ち上げる
    this.notice.position.x += side * 0.22;
    this.notice.position.y += 0.33;
    this.notice.rotation.set(0, Math.PI - side * 0.12, Math.sin(t * 13) * 0.07);

    this.anger.visible = rage > 0.5;
    this.anger.position.set(bossX - side * 0.3, floor + 2.42, -bossS - 0.1);
    this.anger.rotation.y = Math.PI;
    this.anger.scale.setScalar(1 + Math.max(0, Math.sin(t * 14)) * 0.3);

    this.stompClock += dt;
    if (dt > 0 && moving && this.stompClock > 0.18) {
      this.stompClock = 0;
      particles.smoke(bossX, floor + 0.08, -bossS, 0.3);
    }
  }
}
