/** ステージの街並みとギミックの見た目を組み立てる */
import * as THREE from 'three';
import { CURB_HEIGHT, HOUSE_FRONT, ROAD_HALF, UTILITY_POLE, WIRE_HALF, baseHeight, sidewalkObstacles, wireHeight, type Stage } from '../core/stages.ts';
import { Sim, mulberry32 } from '../sim/sim.ts';
import { Batch } from './batch.ts';
import { createCrowd } from './crowd.ts';
import type { KindName } from './materials.ts';
import { createCustomer, createPropPart, type PersonStyle } from './models.ts';
import type { Particles } from './particles.ts';
import {
  bollard,
  building,
  disc,
  dumpster,
  hydrant,
  newsBox,
  parkedCar,
  pickFrom,
  streetLamp,
  tree,
  utilityPoles,
} from './props.ts';
import {
  SHOP_NAMES,
  decalTexture,
  leafTexture,
  matTexture,
  roadSurface,
  signTexture,
  targetTexture,
  warningTexture,
  type DecalKind,
  type Surface,
} from './textures.ts';
import { quads, themeKit, type SceneryContext } from './themes.ts';

export interface LevelView {
  group: THREE.Group;
  /** 毎フレームの演出更新。celebrate は配達成功時に true */
  update(sim: Sim, time: number, dt: number, particles: Particles, celebrate: boolean): void;
  /** 爆発などでギャラリーを驚かせる */
  startle(x: number, z: number, radius: number): void;
  dispose(): void;
}

/** 街のステージの注文客(神主さんと王様は世界観側で作る) */
const CUSTOMERS: ReadonlyArray<PersonStyle> = [
  { shirt: '#efe9dc', pants: '#2f466b', hair: '#1c130c', skin: '#d99c75', shoes: '#3a2316', cut: 'short', extra: 'jacket', accent: '#7a2a22' },
];

let road: Surface | null = null;
let leaf: THREE.Texture | null = null;
const decals: Partial<Record<DecalKind, THREE.Texture>> = {};

export function buildLevel(stage: Stage): LevelView {
  const group = new THREE.Group();
  const batch = new Batch();
  const rnd = mulberry32(100 + stage.id);
  const pick = <T>(list: readonly T[]): T => pickFrom(rnd, list);
  const owned: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];
  const own = <T extends THREE.BufferGeometry>(g: T): T => (owned.push(g), g);
  const material = <T extends THREE.Material>(m: T): T => (ownedMaterials.push(m), m);
  const addMesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, receive = false) => {
    const mesh = new THREE.Mesh(own(g), m);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = receive;
    group.add(mesh);
    return mesh;
  };

  const endS = stage.matS + 26;
  const endY = baseHeight(stage, stage.matS);

  // 世界観つきのステージ(街のステージは null)
  const kit = themeKit(stage.theme);
  /** ステージと一緒に破棄する */
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(resource: T): T => (disposables.push(resource), resource);
  const animated: Array<(sim: Sim, time: number, dt: number, particles: Particles) => void> = [];
  const leaves: THREE.Matrix4[] = [];
  const leafTints: THREE.Color[] = [];
  const ctx: SceneryContext = { stage, batch, rnd, group, endS, endY, leaves, leafTints, own: keep, animate: (fn) => animated.push(fn) };

  // ---- 路面 ----
  let surface: Surface;
  if (kit) {
    surface = kit.road();
    keep(surface.map);
    keep(surface.bump);
  } else surface = road ??= roadSurface();
  const roadMat = material(new THREE.MeshStandardMaterial({ map: surface.map, bumpMap: surface.bump, bumpScale: 2.4, roughness: 0.88, metalness: 0.02 }));
  {
    const pts: number[][] = [];
    const uvs: number[][] = [];
    for (let i = 1; i < stage.profile.length; i++) {
      const [s0, y0] = stage.profile[i - 1]!;
      const [s1, y1] = stage.profile[i]!;
      pts.push([-ROAD_HALF, y0, -s0], [ROAD_HALF, y0, -s0], [ROAD_HALF, y1, -s1], [-ROAD_HALF, y1, -s1]);
      uvs.push([0, s0 / 12], [1, s0 / 12], [1, s1 / 12], [0, s1 / 12]);
    }
    addMesh(quads(pts, uvs), roadMat, 0, 0, 0, true);
  }
  // 歩道と汚れた縁石
  for (let i = 1; i < stage.profile.length; i++) {
    const [s0, y0] = stage.profile[i - 1]!;
    const [s1, y1] = stage.profile[i]!;
    for (const [x0, x1] of [[-9.6, -ROAD_HALF - 0.28], [ROAD_HALF + 0.28, 9.6]] as const) {
      const g = quads([[x0, y0 + CURB_HEIGHT, -s0], [x1, y0 + CURB_HEIGHT, -s0], [x1, y1 + CURB_HEIGHT, -s1], [x0, y1 + CURB_HEIGHT, -s1]]);
      batch.add(g, kit ? kit.paving.walk : '#d6d0c6', kit ? kit.paving.kind : 'concrete');
      g.dispose();
    }
    const pieces = Math.max(1, Math.ceil((s1 - s0) / 2.4));
    for (let k = 0; k < pieces; k++) {
      const a = s0 + ((s1 - s0) * k) / pieces;
      const b = s0 + ((s1 - s0) * (k + 1)) / pieces;
      const ya = y0 + ((y1 - y0) * k) / pieces;
      const yb = y0 + ((y1 - y0) * (k + 1)) / pieces;
      for (const x of [-ROAD_HALF - 0.14, ROAD_HALF + 0.14]) {
        batch.box(0.28, 0.24, Math.hypot(b - a, yb - ya) - 0.04, x, (ya + yb) / 2 + CURB_HEIGHT - 0.115, -(a + b) / 2, pick(kit ? kit.paving.curb : ['#b9b3a8', '#a8a298', '#c4beb2']), kit ? kit.paving.kind : 'concrete', Math.atan2(yb - ya, b - a));
      }
    }
    // 段差の縁石
    if (s1 - s0 < 1 && y0 - y1 > 0.3) {
      if (kit) {
        kit.step(batch, s0, y0, y1, rnd);
        continue;
      }
      batch.box(ROAD_HALF * 2, 0.08, 0.35, 0, y0 + 0.01, -s0 + 0.1, '#cfc6b4', 'stone');
      batch.box(ROAD_HALF * 2, y0 - y1, 0.1, 0, (y0 + y1) / 2 - 0.05, -s0 - 0.28, '#8b7f6d', 'stone');
    }
  }

  // 路面の印(横断歩道・ブレーキ痕・マンホール・側溝)
  const decalParts: Record<DecalKind, number[][][]> = { crosswalk: [[], []], skid: [[], []], manhole: [[], []], drain: [[], []] };
  const decal = (name: DecalKind, x: number, s: number, w: number, len: number, lift: number) => {
    const [pts, uvs] = decalParts[name] as [number[][], number[][]];
    const n = Math.ceil(len / 0.5);
    for (let i = 0; i < n; i++) {
      const a = s - len / 2 + (len * i) / n;
      const b = s - len / 2 + (len * (i + 1)) / n;
      const ya = baseHeight(stage, a) + lift;
      const yb = baseHeight(stage, b) + lift;
      pts.push([x - w / 2, ya, -a], [x + w / 2, ya, -a], [x + w / 2, yb, -b], [x - w / 2, yb, -b]);
      uvs.push([0, i / n], [1, i / n], [1, (i + 1) / n], [0, (i + 1) / n]);
    }
  };
  // 横断歩道やマンホールは街のステージだけ。横断歩道はスタート地点と、通行人が渡る位置
  if (!kit) {
  for (const s of [16, ...stage.pedestrians.filter((p) => p.kind === 'cross').map((p) => p.s)]) decal('crosswalk', 0, s, 11.4, 3.2, 0.014);
  for (let s = 9; s < stage.matS - 10; s += 17 + rnd() * 9) decal('manhole', (rnd() - 0.5) * 7, s, 1.1, 1.1, 0.018);
  for (let s = 5; s < stage.matS; s += 24) for (const x of [-5.55, 5.55]) decal('drain', x, s + (x > 0 ? 11 : 0), 0.55, 1.1, 0.016);
  for (const g of stage.gimmicks) {
    if (g.type === 'car' || g.type === 'ramp' || g.type === 'table') decal('skid', g.x + (g.x > 0 ? -1.4 : 1.4) * (g.type === 'ramp' ? 0 : 1), g.s - 7, 1.9, 8, 0.012);
  }
  }
  for (const name of Object.keys(decalParts) as DecalKind[]) {
    const [pts, uvs] = decalParts[name] as [number[][], number[][]];
    if (!pts.length) continue;
    decals[name] ??= decalTexture(name);
    addMesh(
      quads(pts, uvs),
      material(new THREE.MeshStandardMaterial({ map: decals[name]!, transparent: true, depthWrite: false, roughness: name === 'manhole' || name === 'drain' ? 0.5 : 0.8, metalness: name === 'manhole' || name === 'drain' ? 0.5 : 0, polygonOffset: true, polygonOffsetFactor: -2 })),
      0, 0, 0, true,
    );
  }

  // ---- 建物 ----
  kit?.scenery(ctx);
  let shop = stage.id * 2;
  for (const side of kit ? [] : [-1, 1]) {
    let s = -28;
    while (s < endS - 2) {
      const s1 = Math.min(s + 5.5 + rnd() * 3.5, endS);
      building(batch, stage, { side, s0: s, s1 }, rnd, shop++ % SHOP_NAMES.length);
      s = s1 + 0.05;
    }
  }

  // ---- 街路樹と小物 ----
  for (const o of sidewalkObstacles(stage)) {
    const side = Math.sign(o.x);
    const y = baseHeight(stage, o.s) + CURB_HEIGHT;
    const z = -o.s;
    if (kit) kit.obstacle(ctx, o, y);
    else if (o.kind === 'tree') tree(batch, o.x, y, z, rnd, leaves, leafTints);
    else if (o.kind === 'lamp') streetLamp(batch, o.x, y, z, side);
    else if (o.kind === 'dumpster') dumpster(batch, o.x, y, z, side, rnd);
    else if (o.kind === 'hydrant') hydrant(batch, o.x, y, z);
    else if (o.kind === 'newsbox') newsBox(batch, o.x, y, z, side, pick(['#1d4f91', '#b3261f', '#d89a10']));
    else if (o.kind === 'bollard') bollard(batch, o.x, y, z);
    // 電柱と電線の支柱は、電線と一緒に別で作る
  }
  if (!kit) utilityPoles(batch, stage, UTILITY_POLE.x, UTILITY_POLE.from, stage.matS - UTILITY_POLE.end, UTILITY_POLE.gap);
  // 通りを横切る飾りの電線(当たり判定は無いので、危険な電線よりずっと高くする)
  for (let s = 38; !kit && s < stage.matS - 60; s += 47) {
    const y = baseHeight(stage, s) + 11.4;
    for (let i = 0; i < 16; i++) {
      const at = (k: number): [number, number, number] => {
        const x = -8.9 + (17.8 * k) / 16;
        return [x, y - 0.8 * (1 - (x / 8.9) ** 2), -s - (k / 16) * 3];
      };
      batch.tube(at(i), at(i + 1), 0.014, '#101114', 'rubber', 3);
    }
  }
  leaf ??= leafTexture();
  const leafMat = material(new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, emissive: 0x0d1a06 }));
  const foliage = new THREE.InstancedMesh(own(new THREE.PlaneGeometry(1.15, 1.15)), leafMat, leaves.length);
  leaves.forEach((m, i) => {
    foliage.setMatrixAt(i, m);
    foliage.setColorAt(i, leafTints[i]!);
  });
  foliage.castShadow = true;
  foliage.computeBoundingSphere();
  group.add(foliage);

  // 高く飛ぶと引っかかる高圧線: 両脇の柱から垂れる太いケーブルと黄色・赤の球
  for (const [index, wire] of stage.wires.entries()) {
    const at = (x: number): [number, number, number] => [x, wireHeight(stage, wire, x), -wire.s];
    for (let i = 0; i < 20; i++) batch.tube(at(-WIRE_HALF + (WIRE_HALF * i) / 10), at(-WIRE_HALF + (WIRE_HALF * (i + 1)) / 10), 0.055, '#0b0b0d', 'rubber', 6);
    for (const side of [-1, 1]) {
      const x = side * WIRE_HALF;
      const top = wireHeight(stage, wire, x);
      const [postColor, postKind] = kit ? kit.paving.post : (['#7a5a40', 'bark'] as const);
      batch.tube([x, baseHeight(stage, wire.s) - 0.2, -wire.s], [x, top + 0.5, -wire.s], 0.13, postColor, postKind, 8, 0.1);
      batch.box(0.55, 0.11, 0.11, x, top + 0.2, -wire.s, '#4b3526', 'wood');
      disc(batch, x, top + 0.04, -wire.s, 0.08, 0.24, '#3b6a70', 'gloss');
    }
    // 2個と3個を交互にして、色も入れ替える
    const spots = index % 2 ? [-2.4, 2.4] : [-3.3, 0, 3.3];
    spots.forEach((x, k) => {
      const color = (k + index) % 2 ? '#ff2d17' : '#ffd60a';
      const ball = new THREE.SphereGeometry(0.3, 18, 12);
      batch.put(ball, color, 'gloss', { x, y: wireHeight(stage, wire, x), z: -wire.s });
      ball.dispose();
      disc(batch, x, wireHeight(stage, wire, x), -wire.s, 0.31, 0.05, '#141416', 'rubber', 0, Math.PI / 2);
    });
  }

  // ---- 遠景: 地面・丘・町 ----
  const groundColor = { city: 0x55524a, shrine: 0x35482e, castle: 0x4f6238 }[stage.theme];
  addMesh(new THREE.PlaneGeometry(900, 900), material(new THREE.MeshStandardMaterial({ color: groundColor, roughness: 1 })), 0, endY - 6, -stage.matS - 200).rotation.x = -Math.PI / 2;
  if (!kit) {
    const hill = own(new THREE.IcosahedronGeometry(1, 3));
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1;
      const r = 30 + rnd() * 30;
      const s = (i / 12) * (stage.matS + 160) + 20;
      batch.put(hill, pick(['#4c5c3a', '#5b6844', '#465538']), 'cloth', { x: side * (70 + rnd() * 50), y: endY - 3, z: -s, sx: r, sy: r * 0.5, sz: r });
    }
    for (let i = 0; i < 70; i++) {
      const x = (rnd() - 0.5) * 120;
      const s = stage.matS + 36 + rnd() * 80;
      if (Math.abs(x) < 9 && s < stage.matS + 46) continue;
      const h = 3 + rnd() * 6;
      const facade = pick<[KindName, string]>([['brick', '#8d5040'], ['plaster', '#cfc0a0'], ['plaster', '#9aa8b0'], ['stone', '#b5ab9b']]);
      batch.box(4, h + 6, 4, x, endY + h / 2 - 3, -s, facade[1], facade[0]);
      batch.box(4.4, 0.4, 4.4, x, endY + h + 0.2, -s, pick(['#6d3a2c', '#55504a', '#7c4a35']), 'roof');
      for (let y = endY + 1; y < endY + h - 0.6; y += 1.6) batch.box(3.3, 0.8, 0.08, x, y, -s + 2.02, '#1d2a36', 'glass');
    }
  }

  // ---- ギミック ----
  const carStyles = ['sedan', 'wagon', 'van', 'hatch'] as const;
  const sim0 = new Sim(stage);
  const ownTexture = <T extends THREE.Texture>(t: T): T => (ownedTextures.push(t), t);
  let warning: THREE.SpriteMaterial | undefined;
  let cars = stage.id;
  stage.gimmicks.forEach((g, index) => {
    const y = baseHeight(stage, g.s);
    if (g.type === 'car' && kit) kit.cart(batch, g.x, y, -g.s, rnd);
    else if (g.type === 'car') parkedCar(batch, g.x, y, -g.s, `#${(g.color ?? 0x2a9d8f).toString(16).padStart(6, '0')}`, carStyles[cars++ % carStyles.length]!);
    if (g.type === 'ramp') {
      const w = g.w!;
      const len = g.len!;
      const h = g.h!;
      const x0 = g.x - w / 2;
      const x1 = g.x + w / 2;
      const s1 = g.s + len;
      const ya = y + 0.04;
      const yb = baseHeight(stage, s1) + h;
      const yb0 = baseHeight(stage, s1);
      const deck = quads([[x0, ya, -g.s], [x1, ya, -g.s], [x1, yb, -s1], [x0, yb, -s1]]);
      batch.add(deck, '#c79455', 'wood');
      deck.dispose();
      const sides = quads([
        [x0, ya, -g.s], [x0, yb, -s1], [x0, yb0, -s1], [x0, ya, -g.s],
        [x1, ya, -g.s], [x1, yb0, -s1], [x1, yb, -s1], [x1, ya, -g.s],
        [x0, yb, -s1], [x1, yb, -s1], [x1, yb0, -s1], [x0, yb0, -s1],
      ]);
      batch.add(sides, '#8a5b30', 'wood');
      sides.dispose();
      // 矢印の塗装
      const tilt = Math.atan2(yb - ya, len);
      for (let k = 1; k < 4; k++) {
        const t = k / 4;
        for (const side of [-1, 1]) {
          batch.box(w * 0.26, 0.03, 0.34, g.x + side * w * 0.11, ya + (yb - ya) * t + 0.035, -(g.s + len * t), '#e9e4d6', 'paint', tilt, side * -0.55);
        }
      }
      for (const x of [x0, x1]) {
        batch.box(0.2, 0.14, Math.hypot(len, yb - ya), x, (ya + yb) / 2 + 0.05, -(g.s + len / 2), '#ffffff', 'hazard', tilt);
        for (let k = 1; k <= 3; k++) {
          const t = k / 3;
          const top = ya + (yb - ya) * t;
          batch.tube([x + Math.sign(x - g.x) * 0.06, baseHeight(stage, g.s + len * t), -(g.s + len * t - 0.06)], [x + Math.sign(x - g.x) * 0.06, top, -(g.s + len * t - 0.06)], 0.05, '#5c636b', 'metal');
        }
      }
      batch.box(w, 0.1, 0.16, g.x, yb + 0.02, -s1 + 0.06, '#ffffff', 'hazard', tilt);
    }
    if (g.type === 'parasol') {
      const root = new THREE.Group();
      root.position.set(g.x, y, -g.s);
      const stand = new Batch(Infinity);
      stand.tube([0, 0, 0], [0, 2.5, 0], 0.055, '#cfd3d8', 'chrome', 10);
      disc(stand, 0, 0.07, 0, 0.5, 0.14, '#3a3c42', 'concrete');
      disc(stand, 0, 0.2, 0, 0.11, 0.16, '#2a2d33', 'metal');
      root.add(stand.build());
      const canvas = new Batch(Infinity);
      const color = ['#b3201f', '#e07a0e', '#1f4f8f'][index % 3]!;
      for (let k = 0; !kit && k < 8; k++) {
        const tint = k % 2 ? '#e8e1cf' : color;
        const slice = new THREE.ConeGeometry(1.75, 0.66, 3, 2, true, (k * Math.PI) / 4, Math.PI / 4);
        canvas.put(slice, tint, 'fabric', { y: 0.2 });
        slice.dispose();
        const skirt = new THREE.CylinderGeometry(1.75, 1.75, 0.17, 3, 1, true, (k * Math.PI) / 4, Math.PI / 4);
        canvas.put(skirt, tint, 'fabric', { y: -0.21 });
        skirt.dispose();
        const a = (k * Math.PI) / 4;
        canvas.tube([0, 0.5, 0], [Math.sin(a) * 1.72, -0.13, Math.cos(a) * 1.72], 0.018, '#8d9096', 'metal', 4);
      }
      if (kit) kit.parasol(canvas, index);
      else disc(canvas, 0, 0.58, 0, 0.07, 0.16, '#d9b25a', 'chrome');
      const canopy = canvas.build();
      canopy.position.y = 2.25;
      root.add(canopy);
      group.add(root);
      animated.push((sim) => {
        const since = sim.props[index]!.since;
        const k = since < 1.5 ? Math.exp(-since * 4) * Math.cos(since * 22) : 0;
        canopy.scale.set(1 + k * 0.3, 1 - k * 0.6, 1 + k * 0.3);
        canopy.position.y = 2.25 - k * 0.5;
      });
    }
    if (g.type === 'fountain') {
      const basin = new THREE.LatheGeometry(
        [[2.42, 0], [2.42, 0.14], [2.3, 0.22], [2.3, 0.46], [2.42, 0.52], [2.38, 0.6], [2.06, 0.6], [2.0, 0.5], [2.0, 0.1], [0, 0.1]].map(([r, h]) => new THREE.Vector2(r, h)),
        32,
      );
      batch.put(basin, '#c9bfab', 'stone', { x: g.x, y, z: -g.s });
      basin.dispose();
      const column = new THREE.LatheGeometry(
        [[0.5, 0.1], [0.42, 0.28], [0.22, 0.4], [0.18, 1.0], [0.3, 1.18], [0.95, 1.34], [0.98, 1.46], [0.86, 1.47], [0.2, 1.38], [0.13, 1.7], [0.22, 1.82], [0, 1.95]].map(([r, h]) => new THREE.Vector2(r, h)),
        24,
      );
      if (kit) kit.fountain(batch, g.x, y, -g.s);
      else batch.put(column, '#d8cfbc', 'stone', { x: g.x, y, z: -g.s });
      column.dispose();
      const water = material(new THREE.MeshStandardMaterial({ color: 0x2c8fa8, roughness: 0.04, metalness: 0.65, transparent: true, opacity: 0.85, envMapIntensity: 1.6 }));
      for (const [r, h] of [[2.02, 0.42], [0.9, 1.44]] as const) addMesh(new THREE.CircleGeometry(r, 32), water, g.x, y + h, -g.s, true).rotation.x = -Math.PI / 2;
      let acc = 0;
      animated.push((sim, _time, dt, particles) => {
        if (Math.abs(sim.s - g.s) > 90) return;
        acc += dt * 45;
        while (acc > 1) {
          acc -= 1;
          particles.drop(g.x, y + 1.9, -g.s);
        }
      });
    }
    if (g.type === 'table' || g.type === 'soda' || g.type === 'barrel') {
      // パーツの並びはシミュレーション側と同じ
      const meshes = sim0.props[index]!.parts.map((part) => {
        const m = createPropPart(part.kind, stage.theme);
        group.add(m);
        return m;
      });
      if (g.type === 'barrel') {
        // 遠くからでも危険物と分かる点滅する警告サインと、足元の警戒ストライプ
        warning ??= material(new THREE.SpriteMaterial({ map: ownTexture(warningTexture()), toneMapped: false }));
        const sign = new THREE.Sprite(warning);
        sign.position.set(g.x, y + 3.1, -g.s);
        group.add(sign);
        batch.box(2.7, 0.02, 1.9, g.x, y + 0.02, -g.s, '#ffffff', 'hazard', Math.atan2(baseHeight(stage, g.s + 0.9) - baseHeight(stage, g.s - 0.9), 1.8));
        animated.push((sim, time) => {
          sign.visible = !sim.props[index]!.used;
          const k = 1 + Math.sin(time * 7) * 0.12;
          sign.scale.set(1.25 * k, 1.1 * k, 1);
          sign.position.y = y + 3.1 + Math.sin(time * 3.5) * 0.14;
        });
      }
      if (g.type === 'soda') {
        const mark = addMesh(new THREE.OctahedronGeometry(0.3), material(new THREE.MeshStandardMaterial({ color: 0xffd60a, emissive: 0x8a5a00, metalness: 0.6, roughness: 0.3 })), g.x, y + 2.1, -g.s);
        animated.push((sim, time) => {
          mark.visible = !sim.props[index]!.used;
          mark.rotation.y = time * 3;
          mark.position.y = y + 2.1 + Math.sin(time * 4) * 0.18;
        });
      }
      animated.push((sim, _time, dt, particles) => {
        const parts = sim.props[index]!.parts;
        for (let i = 0; i < meshes.length; i++) {
          const part = parts[i]!;
          const m = meshes[i]!;
          if (part.body) {
            const p = part.body.position;
            const q = part.body.quaternion;
            m.position.set(p.x, p.y, p.z);
            m.quaternion.set(q.x, q.y, q.z, q.w);
            if (part.thrust > 0 && dt > 0 && Math.random() < 0.6) {
              if (part.kind === 'gas') particles.flame(p.x, p.y, p.z, 0);
              else particles.fizz(p.x, p.y, p.z);
            }
          } else {
            m.position.set(part.home.x, part.home.y, part.home.z);
            m.quaternion.identity();
          }
        }
      });
    }
  });

  // ---- ゴールの家 ----
  const hx = stage.matX;
  const front = stage.matS + HOUSE_FRONT;
  const cityHouse = () => {
  batch.box(10, 3.6, 6, hx, endY + 1.8, -(front + 3), '#e3cd9e', 'plaster');
  batch.box(10.14, 0.6, 6.14, hx, endY + 0.3, -(front + 3), '#9a9184', 'stone');
  const pitch = 0.38;
  const slope = 3.4 / Math.cos(pitch);
  for (const dir of [1, -1]) {
    batch.box(11, 0.3, slope, hx, endY + 3.6 + Math.tan(pitch) * 1.7, -(front + 3 - dir * 1.7), '#a8402c', 'roof', dir * pitch);
  }
  batch.box(11.1, 0.26, 0.42, hx, endY + 3.75 + Math.tan(pitch) * 3.4, -(front + 3), '#7e2e20', 'roof');
  batch.tube([hx - 5.5, endY + 3.55, -front + 0.42], [hx + 5.5, endY + 3.55, -front + 0.42], 0.08, '#6a7076', 'metal', 8);
  const gableH = Math.tan(pitch) * 3;
  for (const x of [hx - 4.98, hx + 4.98]) {
    const gable = quads([[x, endY + 3.6, -front], [x, endY + 3.6, -(front + 6)], [x, endY + 3.6 + gableH, -(front + 3)], [x, endY + 3.6 + gableH, -(front + 3)]]);
    batch.add(gable, '#e3cd9e', 'plaster');
    gable.dispose();
  }
  batch.box(0.9, 1.8, 0.9, hx + 3, endY + 5.2, -(front + 3.6), '#9c4a35', 'brick');
  batch.box(1.06, 0.14, 1.06, hx + 3, endY + 6.15, -(front + 3.6), '#8c857a', 'concrete');
  // 玄関扉とポーチ
  batch.box(1.7, 2.6, 0.14, hx, endY + 1.3, -front + 0.02, '#e8e0cf', 'paint');
  batch.box(1.32, 2.35, 0.16, hx, endY + 1.18, -front + 0.04, '#1f5a4d', 'wood');
  for (const dx of [-0.3, 0.3]) for (const y of [0.55, 1.35]) batch.box(0.44, 0.6, 0.02, hx + dx, endY + y, -front + 0.13, '#17463c', 'wood');
  batch.box(0.7, 0.36, 0.02, hx, endY + 2.02, -front + 0.13, '#ffffff', 'shop');
  disc(batch, hx + 0.48, endY + 1.12, -front + 0.17, 0.055, 0.1, '#d9b25a', 'chrome', Math.PI / 2);
  batch.box(2.4, 0.12, 0.9, hx, endY + 0.07, -front + 0.45, '#a49c8e', 'stone');
  for (const x of [-1.15, 1.15]) {
    batch.box(0.16, 0.34, 0.16, hx + x, endY + 2.1, -front + 0.14, '#24262b', 'metal');
    batch.box(0.11, 0.22, 0.11, hx + x, endY + 2.1, -front + 0.18, '#ffe0a0', 'lamp');
  }
  for (const x of [-3.1, 3.1]) {
    batch.box(2, 1.5, 0.1, hx + x, endY + 1.9, -front + 0.02, '#e8e0cf', 'paint');
    batch.box(1.72, 1.24, 0.12, hx + x, endY + 1.9, -front + 0.04, '#1b2a38', 'glass');
    for (const d of [-0.43, 0, 0.43]) batch.box(0.05, 1.24, 0.13, hx + x + d, endY + 1.9, -front + 0.05, '#e8e0cf');
    batch.box(1.72, 0.05, 0.13, hx + x, endY + 2.1, -front + 0.05, '#e8e0cf');
    for (const d of [-1.2, 1.2]) batch.box(0.36, 1.5, 0.08, hx + x + d, endY + 1.9, -front + 0.05, '#1f5a4d', 'wood');
    batch.box(2.1, 0.28, 0.4, hx + x, endY + 1.0, -front + 0.22, '#7a4a2a', 'wood');
    for (let k = 0; k < 9; k++) {
      batch.round(0.24, 0.2, 0.24, 0.09, hx + x - 0.88 + k * 0.22, endY + 1.2 + (k % 3) * 0.03, -front + 0.24, k % 2 ? '#2f5a2c' : '#3f7036', 'cloth');
      if (k % 2) batch.round(0.09, 0.09, 0.09, 0.04, hx + x - 0.88 + k * 0.22, endY + 1.34, -front + 0.3, '#c62f3c', 'cloth');
    }
  }
  const signTex = signTexture('PIZZA HERE!', '#fff8e7', '#b3201f');
  ownedTextures.push(signTex);
  addMesh(new THREE.PlaneGeometry(4.2, 1.05), material(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.25 })), hx, endY + 3.12, -front + 0.14);

  };
  if (kit) kit.goal(ctx);
  else cityHouse();

  // ターゲットと玄関マット
  const targetTex = targetTexture();
  const targetMat = material(new THREE.MeshBasicMaterial({ map: targetTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  const matTex = matTexture();
  const doorMat = material(new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -6 }));
  const beamMat = material(new THREE.MeshBasicMaterial({ color: 0xffc93a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  ownedTextures.push(targetTex, matTex);
  // 的の円は一段高い歩道にも乗せる
  const target = new THREE.PlaneGeometry(16, 16, 64, 1);
  const verts = target.getAttribute('position');
  for (let i = 0; i < verts.count; i++) if (Math.abs(hx + verts.getX(i)) > ROAD_HALF) verts.setZ(i, CURB_HEIGHT);
  addMesh(target, targetMat, hx, endY + 0.035, -stage.matS).rotation.x = -Math.PI / 2;
  addMesh(new THREE.PlaneGeometry(2.2, 1.4), doorMat, hx, endY + 0.055, -stage.matS, true).rotation.x = -Math.PI / 2;
  addMesh(new THREE.CylinderGeometry(1.35, 1.35, 9, 24, 1, true), beamMat, hx, endY + 4.5, -stage.matS);
  const arrowMat = material(new THREE.MeshStandardMaterial({ color: 0xffd60a, emissive: 0x9a6a00, metalness: 0.5, roughness: 0.3 }));
  const arrow = new THREE.Group();
  const head = new THREE.Mesh(own(new THREE.ConeGeometry(0.7, 1.05, 4)), arrowMat);
  head.rotation.x = Math.PI;
  const stem = new THREE.Mesh(own(new THREE.BoxGeometry(0.42, 0.85, 0.42)), arrowMat);
  stem.position.y = 0.92;
  arrow.add(head, stem);
  group.add(arrow);

  // 注文客
  const customer = kit ? kit.customer() : createCustomer(CUSTOMERS[0]!);
  customer.root.position.set(hx + (kit ? 3.2 : 4.2), endY, -(front - 0.9));
  // 顔は -z 向きに作っているので、来る配達員(+z)へ向ける
  customer.root.rotation.y = Math.PI - 0.35;
  group.add(customer.root);

  const crowd = createCrowd(stage, rnd);
  group.add(crowd.group);

  // ---- カモメ ----
  const gullMat = material(new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.8 }));
  const wing = own(new THREE.BoxGeometry(0.75, 0.03, 0.2));
  const torso = own(new THREE.IcosahedronGeometry(0.14, 1).scale(0.8, 0.8, 1.9));
  const gulls = Array.from({ length: 5 }, () => {
    const gull = new THREE.Group();
    gull.add(new THREE.Mesh(torso, gullMat));
    const wings = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      const m = new THREE.Mesh(wing, gullMat);
      m.position.x = side * 0.42;
      pivot.add(m);
      gull.add(pivot);
      return pivot;
    });
    group.add(gull);
    return { gull, wings, phase: rnd() * 6, s: rnd() * stage.matS, h: 11 + rnd() * 6 };
  });

  group.add(batch.build());

  return {
    group,
    update(sim, time, dt, particles, celebrate) {
      for (const fn of animated) fn(sim, time, dt, particles);
      crowd.update(sim, time, dt, celebrate);
      targetMat.opacity = 0.75 + Math.sin(time * 5) * 0.25;
      beamMat.opacity = sim.phase === 'riding' ? 0.14 + Math.sin(time * 4) * 0.06 : 0.04;
      arrow.position.set(hx, endY + 7 + Math.sin(time * 4) * 0.4, -stage.matS);
      arrow.rotation.y = time * 2;
      arrow.visible = sim.phase === 'riding';
      const near = sim.remaining < 70;
      customer.root.position.y = endY + (celebrate ? Math.abs(Math.sin(time * 9)) * (kit?.cheer ?? 0.5) : near ? Math.abs(Math.sin(time * 6)) * 0.08 : 0);
      customer.arms.forEach((arm, i) => {
        const side = i === 0 ? -1 : 1;
        arm.rotation.z = side * (celebrate ? 2.7 + Math.sin(time * 14) * 0.3 : near || i === 1 ? 2.4 + Math.sin(time * 8 + i * 2) * 0.45 : 0.12);
      });
      for (const g of gulls) {
        const a = time * 0.35 + g.phase;
        const s = g.s + Math.sin(a) * 18;
        g.gull.position.set(Math.cos(a) * 9, baseHeight(stage, s) + g.h + Math.sin(a * 2), -s);
        g.gull.rotation.y = -a;
        const flap = Math.sin(time * 7 + g.phase) * 0.5;
        g.wings[0]!.rotation.z = -flap;
        g.wings[1]!.rotation.z = flap;
      }
    },
    startle: (x, z, radius) => crowd.startle(x, z, radius),
    dispose() {
      group.removeFromParent();
      // マテリアルは全ステージ共有なので、このステージで作ったものだけ破棄する
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      foliage.dispose();
      crowd.dispose();
      for (const g of owned) g.dispose();
      for (const m of ownedMaterials) m.dispose();
      for (const t of ownedTextures) t.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
