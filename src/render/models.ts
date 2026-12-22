/** プロシージャルな人物・スクーター・小物の造形(前方は -z) */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Theme } from '../core/stages.ts';
import { DOLL_PARTS, type DollPartSpec, type PartKind } from '../sim/sim.ts';
import { BOX_H, BOX_W, RACK_Y, RACK_Z } from '../sim/tower.ts';
import { Batch } from './batch.ts';
import { kind, type KindName } from './materials.ts';
import { faceTexture, pizzaDiscTexture, pizzaSideTexture, pizzaTopTexture, plateTexture } from './textures.ts';

const TAU = Math.PI * 2;
const SKIN = '#d99c75';

const ball = (r: number, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
const cyl = (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
const capsule = (r: number, length: number, radial = 10) => new THREE.CapsuleGeometry(r, length, 4, radial);
const torus = (r: number, tube: number, seg = 16, radial = 6, arc = TAU) => new THREE.TorusGeometry(r, tube, radial, seg, arc);
const rounded = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);
/** [半径, 高さ] の輪郭を回転させた立体 */
const lathe = (profile: ReadonlyArray<readonly [number, number]>, seg = 16) =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    seg,
  );

function scaleUv<T extends THREE.BufferGeometry>(g: T, sx: number, sy: number): T {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  return g;
}

/** 一時ジオメトリを配置して、そのまま破棄するビルダー */
export class Model {
  private readonly batch = new Batch(Infinity);

  add(
    g: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    name: KindName,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
  ): this {
    this.batch.put(g, color, name, { x, y, z, rx, ry, rz, sx, sy, sz });
    g.dispose();
    return this;
  }

  tube(
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    radius: number,
    color: THREE.ColorRepresentation,
    name: KindName = 'chrome',
    radiusEnd = radius,
  ): this {
    this.batch.tube(from, to, radius, color, name, 8, radiusEnd);
    return this;
  }

  build(name = ''): THREE.Group {
    const g = this.batch.build();
    for (const child of g.children) child.receiveShadow = false;
    g.name = name;
    return g;
  }
}

// ---- 宅配員 ----

let faceMaterial: THREE.MeshStandardMaterial | null = null;

function riderPart(spec: DollPartSpec): THREE.Group {
  const m = new Model();
  const side = spec.name === 'armLL' ? -1 : 1;
  switch (spec.name) {
    case 'torso': {
      // 胸郭: 腰が細く肩が広い回転体を前後に潰す
      m.add(
        scaleUv(lathe([[0, -0.245], [0.14, -0.24], [0.15, -0.13], [0.172, 0.02], [0.2, 0.12], [0.195, 0.18], [0.15, 0.225], [0.07, 0.25], [0, 0.255]]), 1, 1),
        0xffffff, 'flannel', 0, 0, 0, 0, 0, 0, 1.08, 1, 0.68,
      );
      for (const x of [-0.205, 0.205]) m.add(scaleUv(ball(0.078, 12, 9), 0.4, 0.3), 0xffffff, 'flannel', x, 0.165, 0);
      // 襟・前立て・ボタン・胸ポケット
      for (const x of [-0.052, 0.052]) m.add(rounded(0.085, 0.035, 0.05, 0.012), '#8e1a1c', 'cloth', x, 0.235, -0.105, 0.5, 0, x > 0 ? 0.5 : -0.5);
      m.add(rounded(0.034, 0.42, 0.018, 0.008), '#7d1618', 'cloth', 0, -0.01, -0.125, -0.02);
      for (let i = 0; i < 5; i++) m.add(ball(0.011, 6, 5), '#e8dcc4', 'leather', 0, 0.17 - i * 0.085, -0.14);
      m.add(rounded(0.085, 0.085, 0.02, 0.008), '#8e1a1c', 'cloth', -0.09, 0.07, -0.128, 0, 0.22);
      // 保温デリバリーバッグと肩ひも
      m.add(rounded(0.38, 0.4, 0.19, 0.045), '#c01b1f', 'leather', 0, -0.01, 0.225);
      m.add(rounded(0.385, 0.11, 0.2, 0.035), '#8f1216', 'leather', 0, 0.165, 0.23);
      m.add(rounded(0.26, 0.17, 0.03, 0.012), '#17171a', 'leather', 0, -0.065, 0.325);
      for (let i = -5; i <= 5; i++) {
        for (const y of [0.098, -0.185]) m.add(new THREE.BoxGeometry(0.018, 0.005, 0.004), '#f2d9a0', 'paint', i * 0.031, y, 0.322);
      }
      m.add(new THREE.BoxGeometry(0.2, 0.012, 0.006), '#ffd60a', 'paint', 0, 0.02, 0.322);
      for (let i = 0; i < 3; i++) m.add(new THREE.BoxGeometry(0.035, 0.05, 0.005), '#f4f1e8', 'paint', -0.055 + i * 0.055, -0.065, 0.343, 0, 0, 0.35);
      for (const x of [-0.13, 0.13]) m.add(torus(0.155, 0.017, 18, 5, Math.PI * 1.15), '#1b1b1e', 'leather', x, 0.085, 0.01, 0, Math.PI / 2, -0.25);
      break;
    }
    case 'pelvis':
      m.add(lathe([[0, -0.11], [0.1, -0.1], [0.148, -0.04], [0.15, 0.04], [0.14, 0.095], [0, 0.1]]), 0xffffff, 'denim', 0, 0, 0, 0, 0, 0, 1.06, 1, 0.74);
      m.add(torus(0.146, 0.018, 24, 6), '#2a1b12', 'leather', 0, 0.075, 0, Math.PI / 2, 0, 0, 1.06, 0.74, 1);
      m.add(rounded(0.06, 0.045, 0.02, 0.006), '#c9a35a', 'chrome', 0, 0.075, -0.118);
      for (const x of [-0.07, 0.07]) m.add(rounded(0.07, 0.075, 0.015, 0.006), '#3d5a85', 'cloth', x, 0, 0.108, 0.08);
      break;
    case 'head': {
      m.add(cyl(0.052, 0.062, 0.13, 10), SKIN, 'skin', 0, -0.13, 0.012);
      // 鼻・耳・眉・ひげ
      m.add(lathe([[0, -0.028], [0.022, -0.02], [0.014, 0.012], [0, 0.034]], 8), '#d18f6a', 'skin', 0, -0.022, -0.115, -0.25);
      for (const x of [-0.112, 0.112]) {
        m.add(torus(0.022, 0.01, 10, 5), '#cf8a66', 'skin', x, -0.012, 0.012, 0, Math.PI / 2, 0, 0.9, 1.25, 1);
      }
      for (const x of [-0.042, 0.042]) m.add(capsule(0.0075, 0.036, 5), '#2e1b10', 'cloth', x, 0.026, -0.111, 0, x * 3, Math.PI / 2 + x * 2.5);
      m.add(new THREE.SphereGeometry(0.117, 18, 8, Math.PI * 1.17, Math.PI * 0.66, Math.PI * 0.7, Math.PI * 0.2), '#3a2316', 'cloth', 0, 0, 0, 0, 0, 0, 1.01, 1.13, 1.04);
      for (const x of [-0.018, 0.018]) m.add(capsule(0.008, 0.026, 5), '#3a2316', 'cloth', x, -0.049, -0.114, 0, 0, Math.PI / 2 + x * 12);
      // 後ろ髪
      m.add(new THREE.SphereGeometry(0.12, 14, 8, -Math.PI * 0.08, Math.PI * 1.16, Math.PI * 0.35, Math.PI * 0.37), '#3a2316', 'cloth', 0, 0.005, 0.006, 0, 0, 0, 1, 1.12, 1);
      // ヴィンテージのオープンフェイスヘルメット
      m.add(new THREE.SphereGeometry(0.146, 22, 12, 0, TAU, 0, Math.PI * 0.46), '#e9e1cb', 'scuffed', 0, 0.022, 0.01, 0.16);
      m.add(new THREE.SphereGeometry(0.148, 18, 9, -Math.PI * 0.16, Math.PI * 1.32, Math.PI * 0.4, Math.PI * 0.27), '#e9e1cb', 'scuffed', 0, 0.02, 0.012);
      m.add(torus(0.1465, 0.008, 28, 5), '#3b2a1c', 'leather', 0, 0.038, 0.012, Math.PI / 2 + 0.16);
      m.add(torus(0.148, 0.011, 24, 5, Math.PI), '#b3201f', 'scuffed', 0, 0.022, 0.01, 0.16, Math.PI / 2);
      // ゴーグル
      m.add(torus(0.149, 0.012, 24, 5), '#1c1c1e', 'leather', 0, 0.08, 0.012, Math.PI / 2 + 0.2);
      for (const x of [-0.047, 0.047]) {
        m.add(torus(0.035, 0.009, 14, 6), '#c8ccd2', 'chrome', x, 0.098, -0.135, -0.35, x * 4);
        m.add(cyl(0.033, 0.033, 0.01, 14), '#8a6a2a', 'glass', x, 0.098, -0.134, Math.PI / 2 - 0.35, 0, x * 4);
      }
      // あごひも
      for (const x of [-0.1, 0.1]) m.tube([x * 1.12, 0, 0.005], [x * 0.45, -0.112, -0.062], 0.007, '#1c1c1e', 'leather');
      break;
    }
    case 'armUL':
    case 'armUR':
      m.add(scaleUv(capsule(0.062, 0.21), 0.55, 0.6), 0xffffff, 'flannel');
      break;
    case 'armLL':
    case 'armLR': {
      // まくった袖 + 前腕 + 握った手
      m.add(scaleUv(capsule(0.054, 0.08), 0.5, 0.35), 0xffffff, 'flannel', 0, 0.085, 0);
      m.add(torus(0.05, 0.014, 14, 6), '#8e1a1c', 'cloth', 0, 0.015, 0, Math.PI / 2);
      m.add(lathe([[0, -0.1], [0.029, -0.095], [0.045, 0.0], [0.043, 0.07], [0, 0.085]], 10), SKIN, 'skin', 0, -0.035, 0);
      m.add(torus(0.03, 0.008, 12, 5), '#2b2b30', 'leather', 0, -0.115, 0, Math.PI / 2);
      m.add(rounded(0.066, 0.07, 0.055, 0.02), '#2b1d14', 'leather', 0, -0.155, 0);
      for (let i = 0; i < 4; i++) m.add(capsule(0.011, 0.03, 5), SKIN, 'skin', -0.022 + i * 0.015, -0.178, -0.026, 0.9);
      m.add(capsule(0.013, 0.035, 5), '#2b1d14', 'leather', -side * 0.036, -0.14, -0.018, 0.6, 0, side * 0.5);
      break;
    }
    case 'legUL':
    case 'legUR':
      m.add(capsule(0.086, 0.3, 12), 0xffffff, 'denim', 0, 0, 0, 0, 0, 0, 0.98, 1, 1);
      break;
    case 'legLL':
    case 'legLR':
      m.add(capsule(0.066, 0.28, 12), 0xffffff, 'denim', 0, 0.055, 0);
      m.add(torus(0.062, 0.015, 14, 6), '#3d5a85', 'cloth', 0, -0.135, 0, Math.PI / 2);
      // ラバーソールのスニーカー
      m.add(rounded(0.118, 0.04, 0.27, 0.018), '#ece8dc', 'rubber', 0, -0.21, -0.055);
      m.add(rounded(0.106, 0.075, 0.17, 0.034), '#161619', 'leather', 0, -0.162, -0.022);
      m.add(capsule(0.05, 0.05, 10), '#161619', 'leather', 0, -0.175, -0.12, Math.PI / 2, 0, 0, 1.04, 1, 0.72);
      m.add(rounded(0.096, 0.03, 0.06, 0.012), '#ece8dc', 'rubber', 0, -0.182, -0.165);
      for (let i = 0; i < 3; i++) m.add(new THREE.BoxGeometry(0.07, 0.006, 0.012), '#f4f1e8', 'cloth', 0, -0.122 - i * 0.006, -0.055 - i * 0.028);
      for (const x of [-0.055, 0.055]) m.add(new THREE.BoxGeometry(0.004, 0.012, 0.12), '#d62828', 'leather', x, -0.165, -0.035);
      break;
  }
  const g = m.build(spec.name);
  if (spec.name === 'head') {
    faceMaterial ??= new THREE.MeshStandardMaterial({ map: faceTexture(SKIN), roughness: 0.62 });
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.113, 24, 18), faceMaterial);
    skull.scale.set(1, 1.14, 1.03);
    skull.castShadow = true;
    g.add(skull);
  }
  return g;
}

/** ラグドールと同じ順番・同じ原点の11パーツ */
export function createRiderParts(): THREE.Group[] {
  return DOLL_PARTS.map(riderPart);
}

export interface RideMotion {
  /** 体の傾き(rad)。負で右へ */
  roll: number;
  /** 段差や着地の沈み込み(m) */
  bob: number;
  /** ハンドルの切れ角(rad) */
  steer: number;
}

const DOWN = new THREE.Vector3(0, -1, 0);
/** ハンドル軸の位置(スクーター基準) */
const STEER_Z = -0.55;
const GRIP = { x: 0.31, y: 1.26, z: 0.15 };

const _torsoUp = new THREE.Vector3();
const _root = new THREE.Vector3();
const _target = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _joint = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _side = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);

/** 2本の骨の付け根と先端から、間の関節位置を求める */
export function solveJoint(root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  _dir.copy(target).sub(root);
  const d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(l1 + l2 - 1e-3, _dir.length()));
  _dir.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _side.copy(pole).addScaledVector(_dir, -pole.dot(_dir)).normalize();
  return out.copy(root).addScaledVector(_dir, a).addScaledVector(_side, h);
}

export function place(part: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, half: number): void {
  _dir.copy(to).sub(from).normalize();
  part.quaternion.setFromUnitVectors(DOWN, _dir);
  part.position.copy(from).addScaledVector(_dir, half);
}

/** 荷台の前に腰を浮かせて乗る姿勢(スクーター基準)。手はハンドルを握ったまま追従する */
export function ridingPose(parts: THREE.Group[], motion: RideMotion = { roll: 0, bob: 0, steer: 0 }): void {
  const [torso, head, armUL, armLL, armUR, armLR, legUL, legLL, legUR, legLR, pelvis] = parts as THREE.Group[];
  const { roll, bob, steer } = motion;
  // 後ろのピザの塔から頭が出るように、腰を浮かせた立ち乗り
  const pitch = 0.6 + bob * 1.1;

  pelvis!.position.set(-roll * 0.2, 1.29 - bob * 0.6, 0.23);
  pelvis!.rotation.set(-0.16, 0, roll * 0.5, 'ZYX');
  _torsoUp.set(-Math.sin(roll), Math.cos(roll) * Math.cos(pitch), -Math.cos(roll) * Math.sin(pitch));
  torso!.position.copy(pelvis!.position).addScaledVector(_torsoUp, 0.29);
  torso!.rotation.set(-pitch, 0, roll, 'ZYX');
  head!.position.copy(torso!.position).addScaledVector(_torsoUp, 0.27);
  head!.position.y += 0.15 - bob * 0.25;
  head!.position.z -= 0.035;
  head!.rotation.set(-0.08 - bob * 1.4, -steer * 0.6, roll * 0.55, 'ZYX');

  const arms = [[-1, armUL!, armLL!], [1, armUR!, armLR!]] as const;
  for (const [side, upper, lower] of arms) {
    // 一人称の画面の下の端から自然に腕が伸びる位置を肩にする
    _root.set(side * 0.43 - roll * 0.1, 1.5 - bob * 0.5, 0.02).applyAxisAngle(_yAxis, steer * 0.35);
    _target.set(side * GRIP.x, GRIP.y, GRIP.z).applyAxisAngle(_yAxis, steer);
    _target.z += STEER_Z;
    solveJoint(_root, _target, 0.31, 0.29, _pole.set(side, -0.2, 0.25), _joint);
    place(upper, _root, _joint, 0.155);
    place(lower, _joint, _target, 0.165);
  }
  const legs = [[-1, legUL!, legLL!], [1, legUR!, legLR!]] as const;
  for (const [side, upper, lower] of legs) {
    _root.set(side * 0.1, -0.07, 0).add(pelvis!.position);
    _target.set(side * 0.19, 0.44, -0.1);
    solveJoint(_root, _target, 0.44, 0.42, _pole.set(side * 0.4, 0.1, -1), _joint);
    place(upper, _root, _joint, 0.22);
    place(lower, _joint, _target, 0.23);
  }
}

// ---- スクーター ----

export interface ScooterModel {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  front: THREE.Group;
  /** 一人称でだけ見せる運転席まわり(カウルの内側・速度計) */
  cockpit: THREE.Group;
  /** 速度計の針。rotation.y で回す */
  needle: THREE.Object3D;
}

const RED = '#c31820';
const CHROME = '#d8dde3';
const BLACK = '#151518';

function createWheel(): THREE.Group {
  const m = new Model();
  // 溝入りタイヤ
  m.add(torus(0.232, 0.088, 28, 12), BLACK, 'rubber', 0, 0, 0, 0, Math.PI / 2);
  for (const x of [-0.04, 0, 0.04]) m.add(torus(0.314 - Math.abs(x) * 0.12, 0.009, 36, 4), '#050506', 'rubber', x, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU;
    m.add(new THREE.BoxGeometry(0.11, 0.008, 0.03), '#1d1d21', 'rubber', 0, Math.sin(a) * 0.318, Math.cos(a) * 0.318, Math.PI / 2 - a);
  }
  // アルミホイールとディスクブレーキ
  m.add(torus(0.158, 0.026, 28, 8), CHROME, 'chrome', 0, 0, 0, 0, Math.PI / 2);
  m.add(cyl(0.052, 0.052, 0.17, 12), CHROME, 'chrome', 0, 0, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    m.add(rounded(0.05, 0.13, 0.042, 0.012), '#aeb4bc', 'chrome', 0, Math.cos(a) * 0.092, Math.sin(a) * 0.092, a);
  }
  m.add(torus(0.108, 0.026, 28, 3), '#8d9299', 'metal', 0.082, 0, 0, 0, Math.PI / 2, 0, 1, 1, 0.25);
  return m.build();
}

/** 三人称では見えないカウルの上側と内側、ハンドル中央の速度計 */
function createCockpit(): { cockpit: THREE.Group; needle: THREE.Object3D } {
  const cockpit = new THREE.Group();

  // カウルの内側(裏面だけを描く)
  const liner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.328, 0.268, 0.7, 24, 4, true, Math.PI - 1.15, 2.3),
    new THREE.MeshStandardMaterial({ color: '#6d0f14', roughness: 0.6, side: THREE.BackSide }),
  );
  liner.position.set(0, 0.8, 0.21);
  liner.rotation.x = 0.24;
  cockpit.add(liner);

  // 膝の前の内張り(フォークや前輪が透けて見えないように)と小物入れ
  const inner = new Model();
  inner.add(rounded(0.4, 0.66, 0.03, 0.012), '#8d1117', 'scuffed');
  inner.add(rounded(0.24, 0.16, 0.02, 0.01), '#1b1b1e', 'leather', 0, 0.12, 0.022);
  inner.add(rounded(0.05, 0.014, 0.012, 0.004), CHROME, 'chrome', 0, 0.17, 0.038);
  inner.add(new THREE.BoxGeometry(0.4, 0.03, 0.004), '#efe9dc', 'gloss', 0, -0.03, 0.018);
  const panel = inner.build();
  panel.position.set(0, 0.76, 0.03);
  panel.rotation.x = 0.24;
  cockpit.add(panel);

  // ミラーは空を映す鏡面にする
  const mirror = new THREE.MeshStandardMaterial({ color: '#dbe9f5', roughness: 0.04, metalness: 1 });
  for (const s of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.063, 24), mirror);
    face.position.set(s * 0.42, 1.5, GRIP.z + 0.016);
    face.scale.set(1.15, 0.85, 1);
    // 乗り手の目へ少し向けて、地平線が映るようにする
    face.rotation.set(-0.18, -s * 0.3, 0);
    cockpit.add(face);
  }

  // カウル上端のひさし: 赤い天板、クリームのセンターライン、クロームの縁
  const deck = new Model();
  const arc = (inner: number, outer: number, from: number, length: number) => new THREE.RingGeometry(inner, outer, 24, 1, from, length).rotateX(-Math.PI / 2);
  deck.add(arc(0.2, 0.335, Math.PI / 2 - 1.15, 2.3), RED, 'scuffed');
  deck.add(arc(0.2, 0.336, Math.PI / 2 - 0.13, 0.26), '#efe9dc', 'gloss', 0, 0.002, 0);
  deck.add(torus(0.2, 0.012, 20, 6, 2.3).rotateZ(Math.PI / 2 - 1.15).rotateX(-Math.PI / 2), CHROME, 'chrome');
  const top = deck.build();
  top.position.set(0, 1.138, 0.293);
  top.rotation.x = 0.24;
  cockpit.add(top);

  // 速度計(乗り手の方へ傾ける)
  const gauge = new THREE.Group();
  gauge.position.set(0, 1.352, 0.075);
  gauge.rotation.x = 0.8;
  const g = new Model();
  g.add(cyl(0.082, 0.07, 0.07, 24), '#22242a', 'metal', 0, -0.036, 0);
  g.add(cyl(0.074, 0.074, 0.006, 28), '#f4efe0', 'gloss', 0, 0.001, 0);
  g.add(torus(0.078, 0.011, 28, 8), CHROME, 'chrome', 0, 0.004, 0, Math.PI / 2);
  for (let i = 0; i <= 8; i++) {
    const a = -2.3 + (i / 8) * 4.6;
    g.add(new THREE.BoxGeometry(0.006, 0.002, 0.016), i > 5 ? '#d62828' : '#1c1c1e', 'paint', Math.sin(a) * 0.056, 0.006, -Math.cos(a) * 0.056, 0, -a);
  }
  gauge.add(g.build());
  const needle = new THREE.Group();
  const hand = new Model();
  hand.add(new THREE.BoxGeometry(0.008, 0.004, 0.064), '#e0201c', 'gloss', 0, 0.011, -0.024);
  hand.add(cyl(0.011, 0.011, 0.01, 12), '#1c1c1e', 'metal', 0, 0.01, 0);
  needle.add(hand.build());
  gauge.add(needle);
  cockpit.add(gauge);

  cockpit.visible = false;
  return { cockpit, needle };
}

export function createScooter(): ScooterModel {
  const root = new THREE.Group();

  // 前まわり(ハンドル軸を中心に切れる)
  const front = new THREE.Group();
  front.position.z = STEER_Z;
  const f = new Model();
  const wz = -0.72 - STEER_Z;
  // フェンダー、フォーク、キャリパー
  f.add(new THREE.TorusGeometry(0.335, 0.075, 8, 22, Math.PI * 0.72), RED, 'scuffed', 0, 0.32, wz, 0, Math.PI / 2, 0.44, 1, 1, 1.5);
  for (const x of [-0.11, 0.11]) {
    f.tube([x, 0.32, wz], [x * 0.8, 0.72, wz + 0.08], 0.03, CHROME);
    f.tube([x * 0.8, 0.72, wz + 0.08], [x * 0.7, 1.0, wz + 0.17], 0.042, '#33363c', 'metal');
  }
  f.add(rounded(0.04, 0.12, 0.08, 0.015), '#d01f1f', 'gloss', 0.11, 0.38, wz + 0.11);
  f.tube([0, 0.9, -0.09], [0, 1.22, 0.02], 0.045, '#33363c', 'metal');
  // 曲面のフロントカウル
  f.add(new THREE.CylinderGeometry(0.33, 0.27, 0.7, 24, 4, true, Math.PI - 1.15, 2.3), RED, 'scuffed', 0, 0.8, 0.21, 0.24);
  for (const x of [-0.3, 0.3]) f.tube([x * 0.82, 0.45, 0.1], [x, 1.14, 0.18], 0.016, CHROME);
  f.add(new THREE.CylinderGeometry(0.336, 0.276, 0.7, 6, 4, true, Math.PI - 0.13, 0.26), '#efe9dc', 'gloss', 0, 0.8, 0.208, 0.24);
  f.add(torus(0.33, 0.014, 24, 5, 2.3), CHROME, 'chrome', 0, 1.14, 0.296, Math.PI / 2 + 0.24, 0, -Math.PI / 2 - 1.15);
  // 丸目ヘッドライト
  f.add(new THREE.SphereGeometry(0.135, 18, 12, 0, TAU, 0, Math.PI * 0.62), RED, 'scuffed', 0, 1.25, -0.04, Math.PI / 2);
  f.add(torus(0.112, 0.018, 24, 8), CHROME, 'chrome', 0, 1.25, -0.11);
  f.add(cyl(0.085, 0.085, 0.02, 20), '#fff1c4', 'lamp', 0, 1.25, -0.105, Math.PI / 2);
  f.add(new THREE.SphereGeometry(0.11, 18, 8, 0, TAU, 0, Math.PI * 0.3), '#dfefff', 'glass', 0, 1.25, -0.045, -Math.PI / 2);
  // ハンドル、グリップ、レバー、ミラー
  f.tube([-0.3, GRIP.y, GRIP.z], [0.3, GRIP.y, GRIP.z], 0.022, CHROME);
  f.add(rounded(0.16, 0.09, 0.1, 0.03), '#22242a', 'leather', 0, GRIP.y, GRIP.z - 0.02);
  for (const s of [-1, 1]) {
    f.add(capsule(0.034, 0.1, 10), BLACK, 'rubber', s * 0.33, GRIP.y, GRIP.z, 0, 0, Math.PI / 2);
    f.tube([s * 0.24, GRIP.y, GRIP.z - 0.04], [s * 0.39, GRIP.y - 0.02, GRIP.z - 0.085], 0.01, CHROME);
    f.tube([s * 0.22, GRIP.y, GRIP.z], [s * 0.4, 1.48, GRIP.z - 0.04], 0.012, CHROME);
    f.add(new THREE.SphereGeometry(0.075, 14, 10), CHROME, 'chrome', s * 0.42, 1.5, GRIP.z - 0.05, 0, 0, 0, 1.15, 0.85, 0.45);
    f.add(cyl(0.063, 0.063, 0.008, 16), '#b8d4ec', 'glass', s * 0.42, 1.5, GRIP.z - 0.014, Math.PI / 2, 0, 0, 1.15, 1, 0.85);
    // ウインカー
    f.add(ball(0.038, 10, 8), '#e8860c', 'gloss', s * 0.28, 1.05, 0.085);
  }
  front.add(f.build());
  const { cockpit, needle } = createCockpit();
  front.add(cockpit);

  const w1 = createWheel();
  w1.position.set(0, 0.32, wz);
  front.add(w1);
  root.add(front);

  const w2 = createWheel();
  w2.position.set(0, 0.32, 0.66);
  root.add(w2);

  const b = new Model();
  // 曲面の後部ボディ: 側面の輪郭を押し出して角を丸める
  const shape = new THREE.Shape();
  shape.moveTo(0.1, 0.36);
  shape.lineTo(0.3, 0.36);
  shape.absarc(0.66, 0.32, 0.37, Math.PI * 0.93, 0.12, true);
  shape.quadraticCurveTo(1.16, 0.6, 0.98, 0.74);
  shape.quadraticCurveTo(0.6, 0.83, 0.2, 0.74);
  shape.quadraticCurveTo(0.04, 0.55, 0.1, 0.36);
  for (const x of [-0.245, 0.16]) {
    const panel = new THREE.ExtrudeGeometry(shape, { depth: 0.085, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 3, curveSegments: 14 });
    // 輪郭の (x, y) をスクーターの (z, y) にする
    panel.rotateY(-Math.PI / 2);
    b.add(panel, RED, 'scuffed', x + 0.085, 0, 0);
    const outer = x < 0 ? -0.285 : 0.285;
    b.add(rounded(0.012, 0.035, 0.5, 0.005), '#efe9dc', 'gloss', outer, 0.58, 0.55);
    b.tube([outer, 0.67, 0.28], [outer, 0.66, 0.88], 0.011, CHROME);
  }
  b.add(rounded(0.32, 0.26, 0.56, 0.07), '#8d1117', 'scuffed', 0, 0.6, 0.5);
  b.add(rounded(0.36, 0.22, 0.28, 0.07), '#3a3d44', 'metal', 0, 0.36, 0.44);
  for (let i = 0; i < 6; i++) b.add(cyl(0.11, 0.11, 0.012, 14), '#70757d', 'metal', 0, 0.27 + i * 0.028, 0.34, 0, 0, Math.PI / 2);
  // ステップボードと滑り止め
  b.add(rounded(0.5, 0.07, 0.72, 0.028), '#25272d', 'metal', 0, 0.355, -0.1);
  for (let i = 0; i < 6; i++) b.add(rounded(0.4, 0.016, 0.035, 0.007), BLACK, 'rubber', 0, 0.396, -0.36 + i * 0.1);
  b.add(rounded(0.52, 0.045, 0.74, 0.02), RED, 'scuffed', 0, 0.318, -0.1);
  // 革シート
  b.add(rounded(0.36, 0.12, 0.62, 0.055), '#4a2a18', 'leather', 0, 0.855, 0.34, -0.03);
  for (const x of [-0.165, 0.165]) b.tube([x, 0.89, 0.07], [x, 0.875, 0.62], 0.008, '#c99a5c', 'leather');
  // マフラー
  b.tube([0.2, 0.34, 0.36], [0.29, 0.29, 0.66], 0.035, CHROME);
  b.tube([0.29, 0.29, 0.66], [0.31, 0.37, 1.16], 0.068, CHROME);
  b.tube([0.31, 0.37, 1.16], [0.312, 0.376, 1.22], 0.04, '#1b1b1d', 'metal');
  b.add(rounded(0.02, 0.09, 0.3, 0.008), '#4c5058', 'metal', 0.375, 0.34, 0.9, -0.16);
  // 後輪サス
  for (const x of [-0.2, 0.2]) {
    b.tube([x, 0.32, 0.66], [x, 0.62, 0.84], 0.024, CHROME);
    for (let i = 0; i < 5; i++) b.add(torus(0.038, 0.009, 10, 4), '#d9a514', 'gloss', x, 0.4 + i * 0.038, 0.71 + i * 0.023, Math.PI / 2 - 0.55);
  }
  // テールランプ
  b.add(rounded(0.17, 0.09, 0.05, 0.02), CHROME, 'chrome', 0, 0.7, 1.02);
  b.add(rounded(0.13, 0.062, 0.035, 0.014), '#ff3020', 'tail', 0, 0.7, 1.048);
  // クロームの荷台フレーム
  const rackY = RACK_Y - BOX_H / 2 - 0.028;
  const hw = BOX_W / 2 + 0.03;
  const z0 = RACK_Z - hw;
  const z1 = RACK_Z + hw;
  for (const x of [-hw, -0.12, 0.12, hw]) b.tube([x, rackY, z0], [x, rackY, z1], 0.018, CHROME);
  for (const z of [z0, z1]) b.tube([-hw, rackY, z], [hw, rackY, z], 0.022, CHROME);
  for (const x of [-hw, hw]) {
    b.tube([x, rackY, z1], [x * 0.62, 0.68, 0.86], 0.018, CHROME);
    b.tube([x, rackY, z0], [x * 0.62, 0.76, 0.62], 0.018, CHROME);
  }
  root.add(b.build());

  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.11),
    new THREE.MeshStandardMaterial({ map: plateTexture('CANNON'), roughness: 0.4, metalness: 0.3 }),
  );
  plate.position.set(0, 0.57, 1.082);
  plate.rotation.x = -0.1;
  root.add(plate);

  return { root, wheels: [w1, w2], front, cockpit, needle };
}

// ---- ピザ ----

export function createPizzaBoxes(count: number): THREE.Mesh[] {
  const top = new THREE.MeshStandardMaterial({ map: pizzaTopTexture(), roughness: 0.86 });
  top.bumpMap = top.map;
  top.bumpScale = 0.6;
  const side = new THREE.MeshStandardMaterial({ map: pizzaSideTexture(), roughness: 0.9 });
  side.bumpMap = side.map;
  side.bumpScale = 0.6;
  // 見た目は物理より一回り小さくして、塔の脇から配達員が見えるようにする
  const geometry = new THREE.BoxGeometry(BOX_W * 0.84, BOX_H - 0.012, BOX_W * 0.84);
  // 面をまとめて1箱あたりの描画を2回にする(上面だけ別テクスチャ)
  const index = Array.from(geometry.index!.array);
  geometry.setIndex([...index.slice(0, 12), ...index.slice(18), ...index.slice(12, 18)]);
  geometry.clearGroups();
  geometry.addGroup(0, 30, 0);
  geometry.addGroup(30, 6, 1);
  return Array.from({ length: count }, () => {
    const m = new THREE.Mesh(geometry, [side, top]);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  });
}

/** 箱から飛び出すペパロニピザ本体。共有ジオメトリを持つメッシュを count 枚作る */
export function createPizzaDiscs(count: number): THREE.Object3D[] {
  const map = pizzaDiscTexture();
  const cheese = new THREE.MeshStandardMaterial({ map, roughness: 0.55, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 });
  const crust = new THREE.MeshStandardMaterial({ color: 0xc47a32, roughness: 0.75 });
  const pepperoni = new THREE.MeshStandardMaterial({ color: 0xa82416, roughness: 0.5 });
  const base = new THREE.CylinderGeometry(0.31, 0.3, 0.035, 28);
  const rim = new THREE.TorusGeometry(0.305, 0.034, 8, 32).rotateX(Math.PI / 2);
  const slice = new THREE.CylinderGeometry(0.048, 0.048, 0.012, 12);
  return Array.from({ length: count }, () => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(base, [crust, cheese, crust]), new THREE.Mesh(rim, crust));
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const r = i === 0 ? 0 : 0.1 + (i % 3) * 0.055;
      const p = new THREE.Mesh(slice, pepperoni);
      p.position.set(Math.cos(a) * r, 0.022, Math.sin(a) * r);
      group.add(p);
    }
    for (const child of group.children) child.castShadow = true;
    return group;
  });
}

// ---- 吹き飛ぶ小物 ----

/** テラス席と炭酸ケースの色。形(当たり判定)は世界観で変えない */
const PROP_COLORS: Record<Theme, { top: string; rim: string; crate: string; post: string; label: string; bottle: string }> = {
  city: { top: '#d9d2c3', rim: CHROME, crate: '#c9222a', post: '#a3161d', label: '#f4f1e8', bottle: '#1f9a62' },
  // 赤い毛氈の茶席とラムネ箱
  shrine: { top: '#b8232a', rim: '#3a2114', crate: '#9a6a3c', post: '#6e4524', label: '#cfe6f2', bottle: '#7fc8e0' },
  // 酒場の木の卓とワイン箱
  castle: { top: '#8a5a30', rim: '#3a3d44', crate: '#7a4f2c', post: '#5a3820', label: '#e8d8a8', bottle: '#4a1c30' },
};

/** 原点は物理ボディの中心 */
export function createPropPart(part: PartKind, theme: Theme = 'city'): THREE.Group {
  const m = new Model();
  const tone = PROP_COLORS[theme];
  if (part === 'table') {
    m.add(cyl(0.6, 0.6, 0.05, 28), tone.top, theme === 'city' ? 'gloss' : 'cloth', 0, 0.39, 0);
    m.add(torus(0.6, 0.025, 32, 6), tone.rim, theme === 'city' ? 'chrome' : 'wood', 0, 0.39, 0, Math.PI / 2);
    m.add(cyl(0.04, 0.05, 0.8, 10), '#22242a', 'metal', 0, -0.02, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      m.tube([0, -0.34, 0], [Math.cos(a) * 0.36, -0.44, Math.sin(a) * 0.36], 0.026, '#22242a', 'metal');
    }
    m.add(cyl(0.2, 0.2, 0.02, 18), '#f4efe4', 'gloss', 0.14, 0.43, 0.08);
    m.add(cyl(0.16, 0.16, 0.02, 14), '#e0a23a', 'paint', 0.14, 0.445, 0.08);
    for (let i = 0; i < 4; i++) m.add(cyl(0.028, 0.028, 0.01, 8), '#a82416', 'paint', 0.09 + (i % 2) * 0.1, 0.46, 0.03 + Math.floor(i / 2) * 0.1);
    m.add(lathe([[0, 0], [0.045, 0], [0.06, 0.15]], 12), '#cfe6f2', 'glass', -0.24, 0.415, -0.12);
    m.add(cyl(0.045, 0.035, 0.09, 12), '#efe9dc', 'gloss', -0.1, 0.46, 0.25);
  } else if (part === 'chair' && theme === 'shrine') {
    // 赤い座布団の腰掛け
    const wood = '#5a3418';
    m.add(rounded(0.52, 0.07, 0.52, 0.015), wood, 'wood', 0, -0.01, 0);
    m.add(rounded(0.46, 0.08, 0.46, 0.035), '#c1272d', 'cloth', 0, 0.05, 0);
    for (const x of [-0.2, 0.2]) {
      for (const z of [-0.2, 0.2]) m.add(rounded(0.065, 0.39, 0.065, 0.012), wood, 'wood', x, -0.22, z);
      m.add(rounded(0.045, 0.05, 0.4, 0.01), wood, 'wood', x, -0.28, 0);
    }
  } else if (part === 'chair') {
    const wood = '#7a4a26';
    m.add(cyl(0.27, 0.27, 0.05, 20), '#a86f3c', 'wood', 0, 0, 0);
    m.add(torus(0.26, 0.022, 24, 6), wood, 'leather', 0, 0, 0, Math.PI / 2);
    for (const x of [-0.19, 0.19]) {
      for (const z of [-0.19, 0.19]) m.tube([x * 1.25, -0.41, z * 1.25], [x, 0, z], 0.024, wood, 'leather');
      m.tube([x, 0, 0.19], [x, 0.3, 0.24], 0.022, wood, 'leather');
    }
    m.add(torus(0.19, 0.022, 20, 6, Math.PI), wood, 'leather', 0, 0.3, 0.24);
    m.add(torus(0.1, 0.012, 16, 5, Math.PI), wood, 'leather', 0, 0.26, 0.235);
  } else if (part === 'crate') {
    const red = tone.crate;
    m.add(rounded(1.3, 0.07, 0.9, 0.025), red, 'gloss', 0, -0.22, 0);
    for (const y of [-0.06, 0.11]) {
      for (const z of [-0.43, 0.43]) m.add(rounded(1.3, 0.1, 0.05, 0.015), red, 'gloss', 0, y, z);
      for (const x of [-0.625, 0.625]) m.add(rounded(0.05, 0.1, 0.86, 0.015), red, 'gloss', x, y, 0);
    }
    for (const x of [-0.62, -0.21, 0.21, 0.62]) for (const z of [-0.43, 0.43]) m.add(rounded(0.07, 0.4, 0.07, 0.015), tone.post, 'gloss', x, -0.04, z);
    for (const z of [-0.462, 0.462]) m.add(rounded(0.46, 0.09, 0.01, 0.004), tone.label, 'gloss', 0, 0.11, z);
  } else if (part === 'cart') {
    // ドラム缶を積んだ手押し台車
    m.add(rounded(2, 0.1, 1.2, 0.03), '#2c2e33', 'metal', 0, 0.02, 0);
    for (const z of [-0.6, 0.6]) m.add(new THREE.BoxGeometry(2.02, 0.1, 0.03), '#ffffff', 'hazard', 0, 0.02, z);
    for (const x of [-0.82, 0.82]) {
      for (const z of [-0.46, 0.46]) m.add(cyl(0.12, 0.12, 0.09, 14), '#141416', 'rubber', x, -0.09, z, Math.PI / 2);
    }
    for (const z of [-0.4, 0.4]) m.tube([-1, 0.05, z], [-1.2, 0.72, z], 0.03, '#ffd60a', 'gloss');
    m.tube([-1.2, 0.72, -0.4], [-1.2, 0.72, 0.4], 0.03, '#ffd60a', 'gloss');
  } else if (part === 'drum') {
    m.add(new THREE.CylinderGeometry(0.38, 0.38, 0.92, 28, 1, true), 0xffffff, 'danger');
    for (const y of [-0.45, 0.45]) {
      m.add(cyl(0.37, 0.37, 0.02, 24), '#b3140e', 'gloss', 0, y, 0);
      m.add(torus(0.383, 0.024, 28, 6), '#2a2c31', 'metal', 0, y, 0, Math.PI / 2);
    }
    for (const y of [-0.19, 0.19]) m.add(torus(0.384, 0.012, 28, 5), '#8f1008', 'gloss', 0, y, 0, Math.PI / 2);
    m.add(cyl(0.07, 0.07, 0.05, 10), '#c8ccd2', 'chrome', 0.16, 0.475, 0.05);
  } else if (part === 'gas') {
    // プロパンボンベ
    m.add(lathe([[0, -0.7], [0.19, -0.69], [0.24, -0.6], [0.24, 0.38], [0.21, 0.5], [0.13, 0.57], [0.07, 0.6], [0, 0.6]], 20), '#ff8a00', 'gloss');
    m.add(new THREE.CylinderGeometry(0.243, 0.243, 0.16, 24, 1, true), 0xffffff, 'hazard', 0, 0.06, 0);
    m.add(torus(0.15, 0.022, 20, 6), '#2a2c31', 'metal', 0, 0.68, 0, Math.PI / 2);
    for (const x of [-0.13, 0.13]) m.tube([x, 0.52, 0], [x * 1.1, 0.68, 0], 0.018, '#2a2c31', 'metal');
    m.add(cyl(0.035, 0.05, 0.11, 10), '#d9b25a', 'chrome', 0, 0.64, 0);
  } else {
    m.add(lathe([[0, -0.36], [0.12, -0.355], [0.13, -0.32], [0.13, 0.07], [0.105, 0.14], [0.055, 0.22], [0.048, 0.31], [0, 0.31]], 16), tone.bottle, 'gloss');
    m.add(new THREE.CylinderGeometry(0.133, 0.133, 0.17, 16, 1, true), '#e8e2d2', 'paint', 0, -0.11, 0);
    m.add(new THREE.CylinderGeometry(0.135, 0.135, 0.05, 16, 1, true), '#d62828', 'paint', 0, -0.11, 0);
    m.add(cyl(0.056, 0.056, 0.055, 14), '#d62828', 'chrome', 0, 0.335, 0);
  }
  return m.build();
}

// ---- 町の人 ----

export interface PersonStyle {
  shirt: string;
  pants: string;
  hair: string;
  skin: string;
  shoes: string;
  cut: 'short' | 'long' | 'bun' | 'cap' | 'bald';
  extra: 'none' | 'jacket' | 'apron' | 'bag';
  accent: string;
}

/** 肩の位置(左右) */
export const SHOULDER = { x: 0.235, y: 1.41 };

/** 脚の付け根の高さ */
export const HIP = { x: 0.095, y: 0.93 };

function personLeg(add: (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => unknown, s: PersonStyle, x: number, y: number): void {
  add(capsule(0.082, 0.31, 8), s.pants, x, y + 0.73, 0);
  add(capsule(0.064, 0.33, 8), s.pants, x, y + 0.31, 0);
  add(rounded(0.11, 0.085, 0.25, 0.035), s.shoes, x, y + 0.05, -0.045);
  add(rounded(0.115, 0.028, 0.265, 0.012), '#e8e4d8', x, y + 0.014, -0.047);
}

/** 付け根が原点の脚1本(歩く人用) */
export function createPersonLeg(s: PersonStyle): THREE.Group {
  const m = new Model();
  personLeg((g, color, x, y, z) => m.add(g, color, 'cloth', x, y, z), s, 0, -HIP.y);
  return m.build();
}

/** 腕(肩が原点で下向き)を除いた体。インスタンス描画できるよう質感は1つ。歩く人は脚も別にする */
export function createPersonBody(s: PersonStyle, legs = true): THREE.Group {
  const m = new Model();
  const add = (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    m.add(g, color, 'cloth', x, y, z, rx, ry, rz, sx, sy, sz);
  if (legs) for (const x of [-HIP.x, HIP.x]) personLeg(add, s, x, 0);
  add(lathe([[0, -0.1], [0.14, -0.08], [0.15, 0.05], [0.135, 0.1], [0, 0.1]], 14), s.pants, 0, 0.95, 0, 0, 0, 0, 1.04, 1, 0.72);
  add(lathe([[0, 0], [0.14, 0], [0.148, 0.1], [0.19, 0.33], [0.19, 0.39], [0.14, 0.45], [0.06, 0.475], [0, 0.48]], 14), s.shirt, 0, 1.0, 0, 0, 0, 0, 1.06, 1, 0.68);
  for (const x of [-0.195, 0.195]) add(ball(0.072, 10, 7), s.extra === 'jacket' ? s.accent : s.shirt, x, 1.385, 0);
  if (s.extra === 'jacket') {
    add(lathe([[0.152, 0], [0.156, 0.1], [0.197, 0.33], [0.197, 0.39], [0.147, 0.455], [0.075, 0.48]], 18), s.accent, 0, 0.995, 0.004, 0, 0, 0, 1.06, 1, 0.71);
    add(rounded(0.09, 0.4, 0.02, 0.008), s.shirt, 0, 1.22, -0.14);
  } else if (s.extra === 'apron') {
    add(rounded(0.24, 0.62, 0.025, 0.01), s.accent, 0, 0.95, -0.15);
    add(torus(0.085, 0.012, 14, 5, Math.PI), s.accent, 0, 1.3, -0.135);
  } else if (s.extra === 'bag') {
    add(rounded(0.26, 0.3, 0.13, 0.04), s.accent, 0, 1.2, 0.19);
    for (const x of [-0.11, 0.11]) add(rounded(0.03, 0.36, 0.02, 0.008), s.accent, x, 1.27, -0.135);
  }
  add(cyl(0.048, 0.056, 0.11, 8), s.skin, 0, 1.51, 0);
  add(ball(0.11, 16, 12), s.skin, 0, 1.64, 0, 0, 0, 0, 0.96, 1.12, 1);
  add(lathe([[0, -0.022], [0.019, -0.015], [0.01, 0.012], [0, 0.028]], 6), s.skin, 0, 1.63, -0.11, -0.25);
  for (const x of [-0.038, 0.038]) {
    add(ball(0.012, 6, 5), '#24160f', x, 1.655, -0.102);
    add(new THREE.BoxGeometry(0.036, 0.009, 0.01), s.hair, x, 1.685, -0.104);
  }
  add(new THREE.BoxGeometry(0.045, 0.012, 0.012), '#7d332c', 0, 1.585, -0.102);
  for (const x of [-0.106, 0.106]) add(ball(0.022, 6, 5), s.skin, x, 1.635, 0.008, 0, 0, 0, 0.6, 1.2, 1);
  if (s.cut !== 'bald') {
    add(new THREE.SphereGeometry(0.119, 16, 8, 0, TAU, 0, Math.PI * 0.37), s.hair, 0, 1.655, 0.008, 0.12, 0, 0, 1, 1.1, 1.03);
    add(new THREE.SphereGeometry(0.117, 14, 8, -Math.PI * 0.05, Math.PI * 1.1, Math.PI * 0.3, Math.PI * 0.35), s.hair, 0, 1.645, 0.008, 0, 0, 0, 1, 1.12, 1.03);
  }
  if (s.cut === 'long') add(capsule(0.085, 0.16, 10), s.hair, 0, 1.55, 0.085, 0.1, 0, 0, 1.2, 1, 0.6);
  if (s.cut === 'bun') add(ball(0.062, 10, 8), s.hair, 0, 1.755, 0.075);
  if (s.cut === 'cap') {
    add(new THREE.SphereGeometry(0.125, 16, 7, 0, TAU, 0, Math.PI * 0.4), s.accent, 0, 1.67, 0.005);
    add(rounded(0.13, 0.018, 0.11, 0.008), s.accent, 0, 1.71, -0.14, 0.15);
  }
  return m.build();
}

export function createPersonArm(s: PersonStyle): THREE.Group {
  const sleeve = s.extra === 'jacket' ? s.accent : s.shirt;
  const m = new Model();
  m.add(capsule(0.054, 0.2, 8), sleeve, 'cloth', 0, -0.14, 0);
  m.add(capsule(0.043, 0.2, 8), s.extra === 'jacket' ? sleeve : s.skin, 'cloth', 0, -0.41, 0);
  m.add(ball(0.045, 10, 8), s.skin, 'cloth', 0, -0.575, 0, 0, 0, 0, 0.85, 1.25, 0.65);
  return m.build();
}

export interface CustomerModel {
  root: THREE.Group;
  arms: THREE.Group[];
}

export function createCustomer(style: PersonStyle): CustomerModel {
  const root = createPersonBody(style);
  const arms = [-1, 1].map((side) => {
    const arm = createPersonArm(style);
    arm.position.set(side * SHOULDER.x, SHOULDER.y, 0);
    root.add(arm);
    return arm;
  });
  return { root, arms };
}

/** 結合済みのジオメトリ(1質感の人物パーツをインスタンス描画に使う) */
export function mergedGeometry(group: THREE.Group): { geometry: THREE.BufferGeometry; material: THREE.Material } {
  return { geometry: (group.children[0] as THREE.Mesh).geometry, material: kind('cloth').material };
}
