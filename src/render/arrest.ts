/** 逮捕の3D演出: 急停車するパトカー、警察官2人、両脇を抱えられて足をばたつかせる配達員 */
import * as THREE from 'three';
import { baseHeight, groundHeight } from '../core/stages.ts';
import type { Sim } from '../sim/sim.ts';
import { Batch } from './batch.ts';
import { HIP, Model, SHOULDER, createPersonBody, createPersonLeg, place, solveJoint, type PersonStyle } from './models.ts';
import type { Particles } from './particles.ts';
import { parkedCar } from './props.ts';

/** 逮捕からリザルトを出すまでの秒数 */
export const ARREST_TIME = 2.6;
export const ARREST_HITSTOP = 0.08;
/** この時刻まではまだ一人称でよろけているので、配達員を映さない */
export const ARREST_LURCH = 0.34;
/** パトカーが止まる時刻 / 警察官が両脇をつかむ時刻 */
const CAR_STOP = 0.66;
const GRAB = 1.05;
/** 後部ドアのパトカー中心からの位置(進行方向の手前側) */
const DOOR_BACK = 0.55;

const UNIFORM: PersonStyle = { shirt: '#22356e', pants: '#141d3c', hair: '#1a120c', skin: '#d69a74', shoes: '#0e0e12', cut: 'short', extra: 'none', accent: '#22356e' };
const GOLD = '#f0c34a';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (t: number, from: number, to: number) => THREE.MathUtils.smoothstep(t, from, to);

function policeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#f4f5f7';
  c.fillRect(0, 0, 512, 144);
  c.fillStyle = '#0c1020';
  c.font = "900 112px Impact, 'Arial Black', sans-serif";
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('POLICE', 256, 70, 480);
  c.fillStyle = '#d9a21b';
  c.fillRect(20, 128, 472, 10);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

interface PoliceCar {
  root: THREE.Group;
  /** 後部ドア。0 が左(-x)、1 が右 */
  doors: THREE.Group[];
  domes: THREE.MeshBasicMaterial[];
  beams: THREE.Object3D[];
}

/** 白黒ツートンの3Dパトカー(前は -z) */
function createPoliceCar(): PoliceCar {
  const black = '#15171f';
  const white = '#f1f2f4';
  const b = new Batch(Infinity);
  parkedCar(b, 0, 0, 0, black, 'sedan');
  // 白いドアと屋根
  b.box(1.7, 0.05, 1.22, 0, 1.52, 0.27, white, 'gloss');
  for (const x of [-1, 1]) {
    b.box(0.025, 0.56, 1.66, x * 0.995, 0.71, 0.12, white, 'gloss');
    for (const z of [-0.7, 0.18, 0.95]) b.box(0.012, 0.56, 0.018, x * 1.012, 0.71, z, black, 'rubber');
    for (const z of [0, 0.82]) b.box(0.03, 0.035, 0.18, x * 1.018, 0.9, z, '#d8dde3', 'chrome');
    // 開いたドアの奥に見える暗い車内
    b.box(0.01, 0.5, 0.7, x * 1.01, 0.7, DOOR_BACK, '#07080a', 'rubber');
  }
  // フロントグリルとバンパーガード
  b.box(1.1, 0.3, 0.05, 0, 0.66, -2.17, '#0b0c10', 'metal');
  for (let k = -2; k <= 2; k++) b.box(1.06, 0.022, 0.03, 0, 0.66 + k * 0.06, -2.2, '#e3e7ec', 'chrome');
  for (const x of [-0.62, 0.62]) b.tube([x, 0.34, -2.24], [x, 0.98, -2.24], 0.045, '#2a2d34', 'metal');
  for (const y of [0.45, 0.88]) b.tube([-0.62, y, -2.25], [0.62, y, -2.25], 0.035, '#2a2d34', 'metal');
  b.box(1.36, 0.08, 0.36, 0, 1.585, 0.2, '#2a2d34', 'metal');
  b.box(0.2, 0.13, 0.3, 0, 1.69, 0.2, '#d8dde3', 'chrome');
  const root = b.build();
  root.rotation.order = 'YXZ';

  const logo = policeTexture();
  const logoMat = new THREE.MeshStandardMaterial({ map: logo, color: logo ? 0xffffff : 0xf4f5f7, roughness: 0.35, metalness: 0.1, emissive: 0xffffff, emissiveMap: logo, emissiveIntensity: 0.12 });
  const logoGeo = new THREE.PlaneGeometry(1.34, 0.38);
  const doors = [-1, 1].map((x) => {
    // 前ドアのロゴ
    const sign = new THREE.Mesh(logoGeo, logoMat);
    sign.scale.setScalar(0.66);
    sign.position.set(x * 1.022, 0.68, -0.27);
    sign.rotation.y = (x * Math.PI) / 2;
    root.add(sign);
    // 前側を軸に外へ開く後部ドア
    const d = new Batch(Infinity);
    d.box(0.05, 0.58, 0.74, 0, 0.7, 0.37, white, 'gloss');
    d.box(0.045, 0.4, 0.66, 0, 1.19, 0.36, '#182636', 'glass');
    d.box(0.055, 0.045, 0.74, 0, 1.41, 0.37, black, 'gloss');
    d.box(0.055, 0.45, 0.045, 0, 1.2, 0.72, black, 'gloss');
    const door = d.build();
    door.position.set(x * 1.04, 0, 0.18);
    root.add(door);
    return door;
  });
  // ボンネットとトランクの文字
  for (const [z, ry] of [[-1.5, 0], [1.75, Math.PI]] as const) {
    const sign = new THREE.Mesh(logoGeo, logoMat);
    sign.scale.setScalar(0.62);
    sign.position.set(0, z < 0 ? 1.04 : 1.085, z);
    sign.rotation.set(-Math.PI / 2, 0, ry);
    root.add(sign);
  }
  // 丸いヘッドライト
  const head = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2c8).multiplyScalar(2.2) });
  for (const x of [-0.72, 0.72]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), head);
    lamp.position.set(x, 0.77, -2.16);
    lamp.scale.set(1.3, 0.8, 0.5);
    root.add(lamp);
  }
  // 赤と青の回転パトランプ
  const domes: THREE.MeshBasicMaterial[] = [];
  const beams: THREE.Object3D[] = [];
  for (const [x, color] of [[-0.38, 0xff1024], [0.38, 0x1458ff]] as const) {
    const dome = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const lamp = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.26, 4, 14), dome);
    lamp.rotation.z = Math.PI / 2;
    lamp.position.set(x, 1.7, 0.2);
    root.add(lamp);
    domes.push(dome);
    const beam = new THREE.Group();
    const cone = new THREE.ConeGeometry(0.34, 2.4, 18, 1, true).rotateZ(Math.PI / 2).translate(1.2, 0, 0);
    const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    for (const turn of [0, Math.PI]) {
      const ray = new THREE.Mesh(cone, glow);
      ray.rotation.y = turn;
      beam.add(ray);
    }
    beam.position.set(x, 1.72, 0.2);
    root.add(beam);
    beams.push(beam);
  }
  return { root, doors, domes, beams };
}

interface Officer {
  root: THREE.Group;
  legs: THREE.Group[];
  arms: Array<{ upper: THREE.Group; lower: THREE.Group }>;
}

/** 紺の制服・制帽・金バッジ・黒ベルトの警察官 */
function createOfficer(): Officer {
  const root = createPersonBody(UNIFORM, false);
  const m = new Model();
  // 制帽
  m.add(new THREE.CylinderGeometry(0.128, 0.124, 0.055, 20), '#0d1228', 'leather', 0, 1.742, 0.006);
  m.add(new THREE.CylinderGeometry(0.162, 0.132, 0.07, 20), '#22356e', 'cloth', 0, 1.8, 0.012);
  m.add(new THREE.CylinderGeometry(0.15, 0.162, 0.022, 20), '#22356e', 'cloth', 0, 1.845, 0.012);
  m.add(new THREE.BoxGeometry(0.17, 0.014, 0.085), '#07080c', 'leather', 0, 1.722, -0.14, 0.22);
  m.add(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 6), GOLD, 'chrome', 0, 1.775, -0.14, Math.PI / 2);
  // 胸の金バッジ・ネクタイ・肩章
  m.add(new THREE.CylinderGeometry(0.042, 0.042, 0.016, 5), GOLD, 'chrome', -0.088, 1.32, -0.138, Math.PI / 2, Math.PI);
  m.add(new THREE.BoxGeometry(0.038, 0.24, 0.012), '#0a0c14', 'cloth', 0, 1.3, -0.134, -0.04);
  for (const x of [-0.17, 0.17]) m.add(new THREE.BoxGeometry(0.09, 0.02, 0.07), GOLD, 'chrome', x, 1.455, 0, 0, 0, x > 0 ? -0.35 : 0.35);
  // 黒いベルトとポーチ
  m.add(new THREE.TorusGeometry(0.152, 0.026, 6, 28), '#08080a', 'leather', 0, 1.0, 0, Math.PI / 2, 0, 0, 1.06, 0.72, 1);
  m.add(new THREE.BoxGeometry(0.07, 0.05, 0.02), GOLD, 'chrome', 0, 1.0, -0.127);
  for (const x of [-0.165, 0.165]) m.add(new THREE.BoxGeometry(0.05, 0.11, 0.08), '#08080a', 'leather', x, 0.96, 0.02);
  root.add(m.build());

  const legs = [-1, 1].map((side) => {
    const leg = createPersonLeg(UNIFORM);
    leg.position.set(side * HIP.x, HIP.y, 0);
    root.add(leg);
    return leg;
  });
  const arms = [-1, 1].map(() => {
    const u = new Model();
    u.add(new THREE.CapsuleGeometry(0.058, 0.2, 4, 8), UNIFORM.shirt, 'cloth');
    const l = new Model();
    l.add(new THREE.CapsuleGeometry(0.048, 0.2, 4, 8), UNIFORM.shirt, 'cloth');
    l.add(new THREE.SphereGeometry(0.052, 10, 8), '#f4f5f7', 'cloth', 0, -0.165, 0, 0, 0, 0, 0.9, 1.2, 0.75);
    const upper = u.build();
    const lower = l.build();
    root.add(upper, lower);
    return { upper, lower };
  });
  return { root, legs, arms };
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _pole = new THREE.Vector3();

/** 2本の骨を付け根から target へ伸ばす */
function reach(upper: THREE.Object3D, lower: THREE.Object3D, shoulder: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3): void {
  solveJoint(shoulder, target, 0.29, 0.31, pole, _c);
  place(upper, shoulder, _c, 0.145);
  place(lower, _c, target, 0.155);
}

/**
 * 立たされた(吊られた)配達員の姿勢。足元が原点で前は -z。
 * held 0 は両手を上げて固まり、1 は両脇を抱えられた形。kick で足をばたつかせる。
 */
export function carriedPose(parts: ReadonlyArray<THREE.Object3D>, t: number, lift: number, held: number, kick: number): void {
  const [torso, head, armUL, armLL, armUR, armLR, legUL, legLL, legUR, legLR, pelvis] = parts as THREE.Object3D[];
  const y = 1.28 + lift;
  torso!.position.set(0, y, 0);
  torso!.rotation.set(0, 0, Math.sin(t * 11) * 0.07 * kick);
  head!.position.set(0, y + 0.43, 0);
  // いやいやと首を振る
  head!.rotation.set(-0.1, Math.sin(t * 13) * 0.5 * kick, Math.sin(t * 9) * 0.12);
  pelvis!.position.set(0, y - 0.3, 0);
  pelvis!.rotation.set(0, 0, 0);
  for (const [side, upper, lower] of [[-1, armUL!, armLL!], [1, armUR!, armLR!]] as const) {
    const shoulder = _a.set(side * 0.25, y + 0.18, 0);
    const tremble = Math.sin(t * 34 + side) * 0.05;
    const elbow = _b.set(side * (0.7 + held * 0.15), 0.6 - held * 1.05, 0).normalize().multiplyScalar(0.31).add(shoulder);
    const wrist = _c.set(side * (0.1 + held * 0.2) + tremble, 1 - held * 1.35, -0.1 - held * 0.7).normalize().multiplyScalar(0.33).add(elbow);
    place(upper, shoulder, elbow, 0.155);
    place(lower, elbow, wrist, 0.165);
  }
  for (const [side, upper, lower] of [[-1, legUL!, legLL!], [1, legUR!, legLR!]] as const) {
    const phase = t * 15 + (side > 0 ? Math.PI : 0);
    const thigh = kick * (0.35 + Math.sin(phase) * 0.95);
    const shin = thigh - kick * (0.6 + Math.sin(phase + 1.4) * 0.6);
    const hip = _a.set(side * 0.1, y - 0.39, 0);
    const knee = _b.set(side * 0.05, -Math.cos(thigh), -Math.sin(thigh)).normalize().multiplyScalar(0.44).add(hip);
    const foot = _c.set(0, -Math.cos(shin), -Math.sin(shin)).multiplyScalar(0.44).add(knee);
    place(upper, hip, knee, 0.22);
    place(lower, knee, foot, 0.22);
  }
}

export class ArrestFx {
  readonly group = new THREE.Group();
  readonly car = createPoliceCar();
  /** 配達員のパーツを預かる台(向きと位置をまとめて動かす) */
  readonly escort = new THREE.Group();
  readonly officers = [createOfficer(), createOfficer()];
  /** 常にシーンに置き、強さだけ変える(ライト数が変わるとシェーダーが作り直される) */
  private readonly red = new THREE.PointLight(0xff1830, 0, 24, 1.4);
  private readonly blue = new THREE.PointLight(0x2464ff, 0, 24, 1.4);
  private rider: ReadonlyArray<THREE.Object3D> = [];

  constructor() {
    this.group.add(this.car.root, this.escort, ...this.officers.map((o) => o.root), this.red, this.blue);
    this.clear();
  }

  clear(): void {
    this.rider = [];
    this.car.root.visible = this.escort.visible = false;
    for (const o of this.officers) o.root.visible = false;
    this.red.intensity = this.blue.intensity = 0;
  }

  /** 逮捕の瞬間に配達員を預かる */
  begin(rider: ReadonlyArray<THREE.Object3D>): void {
    this.rider = rider;
    for (const part of rider) this.escort.add(part);
  }

  /** t は逮捕からの実時間(ヒットストップやスローの影響を受けない) */
  update(sim: Sim, t: number, dt: number, particles: Particles): void {
    const arrest = sim.arrest;
    if (!arrest || !this.rider.length) return;
    const st = sim.stage;
    const { side } = arrest;

    // ---- パトカー: 後ろから滑り込んで前のめりに急停車 ----
    const k = clamp01((t - 0.1) / (CAR_STOP - 0.1));
    const slide = (1 - k) ** 3;
    const carS = arrest.carS - slide * 17;
    const carX = arrest.carX + side * slide * 0.7;
    const car = this.car.root;
    car.visible = t > 0.1;
    car.position.set(carX, baseHeight(st, carS), -carS);
    const since = Math.max(0, t - CAR_STOP);
    const dive = t > CAR_STOP ? -0.075 * Math.exp(-since * 7) * Math.cos(since * 20) : 0;
    car.rotation.set(Math.atan((baseHeight(st, carS + 1.5) - baseHeight(st, carS - 1.5)) / 3) + dive, side * Math.sin(k * Math.PI) * 0.3, 0);
    if (dt > 0 && t > 0.25 && t < CAR_STOP + 0.15) {
      for (const x of [-0.9, 0.9]) particles.smoke(carX + x, car.position.y + 0.1, -carS + 1.4, 0.55);
    }
    const open = smooth(t, 0.9, 1.2);
    // 配達員のいる側(-side)の後部ドアを開ける
    this.car.doors.forEach((door, i) => (door.rotation.y = (i ? 1 : -1) === -side ? -side * open * 1.15 : 0));

    // ---- パトランプ ----
    const flash = Math.floor(t * 7) % 2 === 0;
    const on = t > 0.12 ? 1 : 0;
    this.red.intensity = on * (flash ? 60 : 4);
    this.blue.intensity = on * (flash ? 4 : 70);
    this.red.position.set(carX - 0.9, car.position.y + 2.3, -carS + 0.2);
    this.blue.position.set(carX + 0.9, car.position.y + 2.3, -carS + 0.2);
    this.car.domes[0]!.color.setHex(0xff1024).multiplyScalar(flash ? 2.4 : 0.35);
    this.car.domes[1]!.color.setHex(0x1458ff).multiplyScalar(flash ? 0.35 : 2.8);
    this.car.beams.forEach((beam, i) => (beam.rotation.y = t * 11 + i * 1.6));

    // ---- 配達員: 投げ出されて固まり、両脇を抱えられて後部ドアへ ----
    const startX = arrest.x + side * 1.05;
    const doorX = arrest.carX - side * 1.55;
    const doorS = arrest.carS - DOOR_BACK;
    const walk = smooth(t, GRAB + 0.1, ARREST_TIME - 0.05);
    const fall = clamp01((t - ARREST_LURCH) / 0.22);
    const x = t < GRAB ? arrest.x + (startX - arrest.x) * fall : startX + (doorX - startX) * walk;
    const s = arrest.s + (doorS - arrest.s) * walk;
    const escort = this.escort;
    escort.visible = t >= ARREST_LURCH;
    escort.position.set(x, groundHeight(st, s, x) + Math.sin(fall * Math.PI) * 0.45, -s);
    // 立っている間はカメラ(進行方向側)を向き、抱えられたら斜めにドアへ向かう
    const walkYaw = Math.atan2(-(doorX - startX), doorS - arrest.s);
    escort.rotation.y = walkYaw * smooth(t, GRAB - 0.15, GRAB + 0.2);
    const grabbed = smooth(t, GRAB - 0.08, GRAB + 0.08);
    carriedPose(this.rider, t, grabbed * 0.2, grabbed, grabbed);

    // ---- 警察官2人 ----
    const run = smooth(t, CAR_STOP - 0.04, GRAB);
    escort.updateMatrixWorld();
    this.officers.forEach((officer, i) => {
      const flank = i ? 1 : -1;
      officer.root.visible = t > CAR_STOP - 0.04;
      // 抱える位置は配達員の真横。駆けつける間はパトカーの脇から
      _a.set(flank * 0.58, 0, 0.07).applyQuaternion(escort.quaternion).add(escort.position);
      _b.set(arrest.carX - side * 1.35, 0, -(arrest.carS + flank * 1.1));
      const px = _b.x + (_a.x - _b.x) * run;
      const pz = _b.z + (_a.z - _b.z) * run;
      officer.root.position.set(px, groundHeight(st, -pz, px), pz);
      officer.root.rotation.y = run < 0.85 ? Math.atan2(-(_a.x - _b.x), -(_a.z - _b.z)) : escort.rotation.y;
      const moving = run < 1 ? 1 : walk > 0 && walk < 1 ? 0.6 : 0;
      officer.legs.forEach((leg, n) => (leg.rotation.x = Math.sin(t * 17 + n * Math.PI + i) * 0.6 * moving));
      const holding = smooth(t, GRAB - 0.15, GRAB);
      officer.arms.forEach((arm, n) => {
        const hand = n ? 1 : -1;
        const shoulder = _a.set(hand * SHOULDER.x, SHOULDER.y, 0);
        // 内側の手は脇の下、外側の手は前腕をつかむ(警察官の座標で指定)
        const inner = hand === -flank;
        const grip = _b.set(flank * (inner ? 0.3 : 0.42) - flank * 0.58, (inner ? 1.36 : 1.24) + 0.2, inner ? -0.1 : -0.3);
        const rest = _c.set(hand * 0.3, 0.86, -0.02 - Math.sin(t * 17 + n * Math.PI) * 0.2 * moving);
        rest.lerp(grip, holding);
        _pole.set(hand * 0.6, -0.6, 0.8);
        reach(arm.upper, arm.lower, shoulder, rest.clone(), _pole);
      });
    });
  }
}
