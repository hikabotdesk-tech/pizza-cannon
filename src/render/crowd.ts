/** 沿道のギャラリー(通過や爆発に反応して跳ねる)と歩く通行人。服の型ごとの InstancedMesh で描く */
import * as THREE from 'three';
import { CURB_HEIGHT, baseHeight, curbHeight, type Stage, type Theme } from '../core/stages.ts';
import type { Sim } from '../sim/sim.ts';
import { HIP, SHOULDER, createPersonArm, createPersonBody, createPersonLeg, mergedGeometry, type PersonStyle } from './models.ts';

export const STYLES: ReadonlyArray<PersonStyle> = [
  { shirt: '#e8e2d4', pants: '#2f466b', hair: '#3a2316', skin: '#d99c75', shoes: '#1c1c20', cut: 'short', extra: 'jacket', accent: '#4a5a3a' },
  { shirt: '#c43c2f', pants: '#26272c', hair: '#14100e', skin: '#8d5a3b', shoes: '#d8d4ca', cut: 'bun', extra: 'bag', accent: '#d9a21b' },
  { shirt: '#2f6f8f', pants: '#8a7a5c', hair: '#b08340', skin: '#e8b492', shoes: '#5a3825', cut: 'long', extra: 'none', accent: '#222222' },
  { shirt: '#f0b62a', pants: '#3d5a85', hair: '#2a1b12', skin: '#b97a52', shoes: '#b3261f', cut: 'cap', extra: 'none', accent: '#1f3f6e' },
  { shirt: '#3b3d44', pants: '#4a4038', hair: '#c9c6c0', skin: '#dca584', shoes: '#141416', cut: 'bald', extra: 'apron', accent: '#e9e4d8' },
];

/** 参道は和装の色、城下町は中世の上着の色にする */
const THEME_STYLES: Record<Theme, ReadonlyArray<PersonStyle>> = {
  city: STYLES,
  shrine: ['#2b3f6e', '#b8323a', '#5a7a4a', '#6a4a7a', '#8a8478'].map((color, i) => ({ ...STYLES[i]!, shirt: color, pants: color, shoes: '#e8e4d8', accent: ['#e8c46a', '#f0e8d8', '#c8323a', '#e8a0b0', '#3a2a20'][i]! })),
  castle: ['#8a5a30', '#a02c28', '#3d6a40', '#c89a30', '#4a5080'].map((color, i) => ({ ...STYLES[i]!, shirt: color, pants: '#4a3524', shoes: '#2a1a0e', extra: i % 2 ? 'apron' : 'jacket', accent: ['#5a3a20', '#efe4c8', '#25482a', '#efe4c8', '#2c3060'][i]! })),
};

interface Spectator {
  variant: number;
  /** その型の InstancedMesh 内の番号 */
  slot: number;
  s: number;
  x: number;
  y: number;
  ry: number;
  scale: number;
  phase: number;
  excite: number;
}

export interface Crowd {
  group: THREE.Group;
  update(sim: Sim, time: number, dt: number, celebrate: boolean): void;
  startle(x: number, z: number, radius: number): void;
  dispose(): void;
}

export function createCrowd(stage: Stage, rnd: () => number): Crowd {
  const styles = THEME_STYLES[stage.theme];
  const group = new THREE.Group();
  const end = stage.matS;
  // [進行距離, 左右]。スタート・沿道・カフェ・ゴール周辺。走れる歩道の外の壁際に立つ
  const spots: Array<[number, number]> = [
    [10, -1], [13, 1], [31, 1], [35, -1],
    [end * 0.34, -1], [end * 0.36, -1], [end * 0.55, 1], [end * 0.72, -1],
    [end - 16, -1], [end - 9, 1], [end - 5, -1], [end - 2, -1], [end - 1, 1], [end - 13, 1], [end + 1, -1],
  ];
  const counts = STYLES.map(() => 0);
  const people: Spectator[] = spots.map(([s, side], i) => {
    const variant = i % STYLES.length;
    return {
      variant,
      slot: counts[variant]!++,
      s,
      x: side * (8.58 + rnd() * 0.08),
      y: baseHeight(stage, s) + CURB_HEIGHT,
      ry: side * (Math.PI / 2 + 0.3 + rnd() * 0.5),
      scale: 0.95 + rnd() * 0.1,
      phase: rnd() * 6,
      excite: 0,
    };
  });

  const geometries: THREE.BufferGeometry[] = [];
  const instanced = (source: THREE.Group, count: number) => {
    const { geometry, material } = mergedGeometry(source);
    geometries.push(geometry);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  const bodies = styles.map((style, i) => instanced(createPersonBody(style), counts[i]!));
  const arms = styles.map((style, i) => instanced(createPersonArm(style), counts[i]! * 2));

  // ---- 歩く通行人 ----
  const walkerCounts = STYLES.map(() => 0);
  const walkers = stage.pedestrians.map((_, i) => {
    const variant = (i + stage.id) % STYLES.length;
    return { variant, slot: walkerCounts[variant]!++ };
  });
  const walkerMeshes = styles.map((style, i) => {
    const count = walkerCounts[i]!;
    return count ? { body: instanced(createPersonBody(style, false), count), arms: instanced(createPersonArm(style), count * 2), legs: instanced(createPersonLeg(style), count * 2) } : null;
  });

  const body = new THREE.Object3D();
  const arm = new THREE.Object3D();
  const leg = new THREE.Object3D();
  const matrix = new THREE.Matrix4();

  /** 手足を交互に振って歩く。撥ねられた人は尻もちをついて両手を振り上げる */
  const updateWalkers = (sim: Sim, time: number) => {
    sim.pedestrians.forEach((p, i) => {
      const { variant, slot } = walkers[i]!;
      const meshes = walkerMeshes[variant]!;
      const down = p.hit < 0 ? 0 : Math.min(1, p.hit / 0.4);
      const walking = p.hit < 0 && !sim.arrested && !sim.fired;
      const stride = walking ? Math.sin(sim.pedClock * p.spec.speed * 4.2 + i * 2) : 0;
      const hop = down > 0 && down < 1 ? Math.sin(down * Math.PI) * 0.45 : 0;
      const y = baseHeight(stage, p.s) + curbHeight(p.x);
      body.position.set(p.x, y + Math.abs(stride) * 0.035 + hop - down * 0.72, -p.s);
      // 尻もちの後は、来た側(スクーター)を向いて怒る
      body.rotation.set(down * 0.28, down > 0 ? Math.PI : Math.atan2(-p.dx, p.ds), 0, 'YXZ');
      body.updateMatrix();
      meshes.body.setMatrixAt(slot, body.matrix);
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        leg.position.set(side * HIP.x, HIP.y, 0);
        leg.rotation.set(down > 0 ? down * (1.25 + side * 0.08) : stride * side * 0.55, 0, side * down * 0.12);
        leg.updateMatrix();
        meshes.legs.setMatrixAt(slot * 2 + k, matrix.multiplyMatrices(body.matrix, leg.matrix));
        arm.position.set(side * SHOULDER.x, SHOULDER.y, 0);
        arm.rotation.set(down > 0 ? Math.sin(time * 15 + k * 3) * 0.5 : -stride * side * 0.45, 0, side * (0.1 + down * (2.45 + Math.sin(time * 12 + k * 2) * 0.35)));
        arm.updateMatrix();
        meshes.arms.setMatrixAt(slot * 2 + k, matrix.multiplyMatrices(body.matrix, arm.matrix));
      }
    });
    for (const m of walkerMeshes) if (m) for (const mesh of [m.body, m.arms, m.legs]) mesh.instanceMatrix.needsUpdate = true;
  };
  const allMeshes = [...bodies, ...arms, ...walkerMeshes.flatMap((m) => (m ? [m.body, m.arms, m.legs] : []))];

  return {
    group,
    update(sim, time, dt, celebrate) {
      for (const p of people) {
        const ahead = p.s - sim.s;
        const passing = sim.phase === 'riding' && ahead > -3 && ahead < 11;
        const goal = celebrate && Math.abs(p.s - end) < 20;
        p.excite = passing || goal ? Math.min(1, p.excite + dt * 6) : p.excite * Math.exp(-1.1 * dt);
        const k = p.excite;
        const hop = Math.abs(Math.sin(time * 8.5 + p.phase)) * 0.32 * k;
        body.position.set(p.x, p.y + hop, -p.s);
        body.rotation.set(Math.sin(time * 1.3 + p.phase) * 0.02 + k * 0.12, p.ry, Math.sin(time * 0.9 + p.phase) * 0.025, 'YXZ');
        body.scale.setScalar(p.scale);
        body.updateMatrix();
        bodies[p.variant]!.setMatrixAt(p.slot, body.matrix);
        for (let i = 0; i < 2; i++) {
          const side = i ? 1 : -1;
          arm.position.set(side * SHOULDER.x, SHOULDER.y, 0);
          arm.rotation.set(Math.sin(time * 1.1 + p.phase + i) * 0.05, 0, side * (0.11 + k * (2.3 + Math.sin(time * 13 + p.phase + i * 2.4) * 0.5)));
          arm.updateMatrix();
          arms[p.variant]!.setMatrixAt(p.slot * 2 + i, matrix.multiplyMatrices(body.matrix, arm.matrix));
        }
      }
      for (const mesh of [...bodies, ...arms]) mesh.instanceMatrix.needsUpdate = true;
      updateWalkers(sim, time);
    },
    startle(x, z, radius) {
      for (const p of people) if (Math.hypot(p.x - x, -p.s - z) < radius) p.excite = 1;
    },
    dispose() {
      for (const mesh of allMeshes) mesh.dispose();
      for (const g of geometries) g.dispose();
    },
  };
}
