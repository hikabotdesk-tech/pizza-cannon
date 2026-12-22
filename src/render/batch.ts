/** 静的な色付きジオメトリを「区画 × 質感」ごとに1メッシュへ結合してドローコールを抑える */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { kind, type KindName } from './materials.ts';

const unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const scratch = new THREE.Object3D();
const color = new THREE.Color();
const FLAT: ReadonlySet<KindName> = new Set(['glass', 'shop', 'sign', 'lamp', 'tail']);

export interface Transform {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/** 面の向きに応じてワールド座標を平面投影し、テクスチャの大きさを揃える */
function projectUv(g: THREE.BufferGeometry, tile: number): void {
  const p = g.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const ax = p.getX(i + 1) - p.getX(i);
    const ay = p.getY(i + 1) - p.getY(i);
    const az = p.getZ(i + 1) - p.getZ(i);
    const bx = p.getX(i + 2) - p.getX(i);
    const by = p.getY(i + 2) - p.getY(i);
    const bz = p.getZ(i + 2) - p.getZ(i);
    const nx = Math.abs(ay * bz - az * by);
    const ny = Math.abs(az * bx - ax * bz);
    const nz = Math.abs(ax * by - ay * bx);
    for (let k = i; k < i + 3; k++) {
      const u = nx >= ny && nx >= nz ? p.getZ(k) : p.getX(k);
      const v = ny > nx && ny >= nz ? p.getZ(k) : p.getY(k);
      uv[k * 2] = u / tile;
      uv[k * 2 + 1] = v / tile;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export class Batch {
  private readonly chunks = new Map<string, { name: KindName; list: THREE.BufferGeometry[] }>();
  private readonly chunk: number;

  /** chunk は区画の奥行き(m)。モデル用には Infinity を渡して質感ごとに1つにする */
  constructor(chunk = 85) {
    this.chunk = chunk;
  }

  /** geometry はコピーされる(呼び出し側で使い回してよい) */
  add(geometry: THREE.BufferGeometry, tint: THREE.ColorRepresentation, name: KindName = 'paint', matrix?: THREE.Matrix4): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.clearGroups();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const count = g.getAttribute('position').count;
    const tile = kind(name).tile;
    if (tile) projectUv(g, tile);
    else if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    color.set(tint);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([color.r, color.g, color.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    let section = 0;
    if (Number.isFinite(this.chunk)) {
      g.computeBoundingBox();
      section = Math.floor(-(g.boundingBox!.min.z + g.boundingBox!.max.z) / 2 / this.chunk);
    }
    const key = `${section}:${name}`;
    let entry = this.chunks.get(key);
    if (!entry) this.chunks.set(key, (entry = { name, list: [] }));
    entry.list.push(g);
  }

  /** 位置・回転・拡大を指定してジオメトリを追加 */
  put(geometry: THREE.BufferGeometry, tint: THREE.ColorRepresentation, name: KindName, t: Transform = {}): void {
    scratch.position.set(t.x ?? 0, t.y ?? 0, t.z ?? 0);
    scratch.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    scratch.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    scratch.updateMatrix();
    this.add(geometry, tint, name, scratch.matrix);
  }

  /** 中心座標と大きさを指定して直方体を追加 */
  box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    tint: THREE.ColorRepresentation,
    name: KindName = 'paint',
    rx = 0,
    ry = 0,
    rz = 0,
  ): void {
    this.put(unitBox, tint, name, { x, y, z, rx, ry, rz, sx: w, sy: h, sz: d });
  }

  /** 角を丸めた直方体 */
  round(
    w: number,
    h: number,
    d: number,
    r: number,
    x: number,
    y: number,
    z: number,
    tint: THREE.ColorRepresentation,
    name: KindName = 'paint',
    rx = 0,
    ry = 0,
    rz = 0,
  ): void {
    const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
    this.put(g, tint, name, { x, y, z, rx, ry, rz });
    g.dispose();
  }

  /** 2点を結ぶ円柱(パイプ・電線・支柱) */
  tube(
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    radius: number,
    tint: THREE.ColorRepresentation,
    name: KindName = 'metal',
    seg = 6,
    radiusEnd = radius,
  ): void {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = b.clone().sub(a);
    const length = dir.length();
    if (length < 1e-4) return;
    const g = new THREE.CylinderGeometry(radiusEnd, radius, length, seg);
    scratch.position.copy(a).addScaledVector(dir, 0.5);
    scratch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    scratch.scale.set(1, 1, 1);
    scratch.updateMatrix();
    this.add(g, tint, name, scratch.matrix);
    g.dispose();
  }

  build(castShadow = true): THREE.Group {
    const group = new THREE.Group();
    for (const { name, list } of this.chunks.values()) {
      const merged = mergeGeometries(list);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, kind(name).material);
      // 平らに貼る面は影を落とさず、影の描画回数を減らす
      mesh.castShadow = castShadow && !FLAT.has(name);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.chunks.clear();
    return group;
  }
}
