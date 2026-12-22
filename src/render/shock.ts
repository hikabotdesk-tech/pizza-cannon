/** 感電の見た目: 青白い稲妻アーク・点滅ライト・配達員の高速フラッシュ */
import * as THREE from 'three';
import type { Sim } from '../sim/sim.ts';
import type { Particles } from './particles.ts';

/** 電線から配達員へ走るアークの本数と、体の周りを走るアークの本数 */
const FEED = 4;
const AROUND = 7;
const SEGMENTS = 9;
/** 点滅の1コマの秒数 */
const BLINK = 0.07;
/** 拘束が解けた後、黒煙を引いて落ちる秒数 */
const SMOKE_TIME = 1.4;

export class ShockFx {
  readonly group = new THREE.Group();
  private readonly lines: THREE.Line[] = [];
  /** 常にシーンに置き、強さだけ変える(ライト数が変わるとシェーダーが作り直される) */
  private readonly light = new THREE.PointLight(0x7fd8ff, 0, 18, 1.5);
  private readonly rider: ReadonlyArray<THREE.Object3D>;
  private readonly flashes = [0xffffff, 0x39e6ff, 0x08080c].map((color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  private originals: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> | null = null;
  private clock = 0;
  private smoke = 0;
  private puff = 0;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  constructor(rider: ReadonlyArray<THREE.Object3D>) {
    this.rider = rider;
    const colors = [0xffffff, 0x8fe9ff, 0x4aa8ff];
    const materials = colors.map((color) => new THREE.LineBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    // 線は1pxなので、1本のアークを少しずらした3色の線で太く見せる
    for (let i = 0; i < (FEED + AROUND) * materials.length; i++) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const line = new THREE.Line(geometry, materials[i % materials.length]);
      line.frustumCulled = false;
      line.visible = false;
      this.lines.push(line);
      this.group.add(line);
    }
    this.group.add(this.light);
  }

  clear(): void {
    this.stop();
    this.smoke = 0;
  }

  update(sim: Sim, dt: number, particles: Particles): void {
    const torso = sim.doll?.[0]?.position;
    if (sim.shockTimer <= 0 || !torso) {
      this.stop();
      if (torso && this.smoke > 0 && dt > 0) {
        this.smoke -= dt;
        this.puff += dt;
        if (this.puff > 0.05) {
          this.puff = 0;
          particles.charSmoke(torso.x, torso.y, torso.z);
        }
      }
      return;
    }
    this.smoke = SMOKE_TIME;
    this.clock += dt;
    this.arcs(sim.shockPoint, torso);
    this.blink(Math.floor(this.clock / BLINK) % this.flashes.length);
    this.light.position.set(torso.x, torso.y + 0.4, torso.z + 0.6);
    this.light.intensity = Math.floor(this.clock / (BLINK * 0.6)) % 2 ? 45 : 8;
    if (dt > 0) {
      particles.zap(torso.x, torso.y, torso.z, 3);
      // 点滅する配達員が隠れないよう、煙は少しだけ頭の上へ
      if (Math.random() < 0.1) particles.charSmoke(torso.x, torso.y + 0.7, torso.z - 0.4);
    }
  }

  private arcs(wire: { x: number; y: number; z: number }, torso: { x: number; y: number; z: number }): void {
    const r = () => Math.random() - 0.5;
    const copies = this.lines.length / (FEED + AROUND);
    for (let i = 0; i < FEED + AROUND; i++) {
      if (i < FEED) {
        this.a.set(wire.x + r() * 2.8, wire.y, wire.z);
        this.b.set(torso.x + r() * 0.5, torso.y + r() * 0.8, torso.z + r() * 0.4);
      } else {
        this.a.set(torso.x + r() * 0.5, torso.y + r() * 0.9, torso.z + r() * 0.5);
        this.b.set(torso.x + r() * 3, torso.y + r() * 3, torso.z + r() * 1.6);
      }
      const first = this.lines[i * copies]!.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k <= SEGMENTS; k++) {
        const t = k / SEGMENTS;
        // 両端は固定して、途中を大きく折る
        const jag = Math.sin(t * Math.PI) * 0.75;
        first.setXYZ(k, this.a.x + (this.b.x - this.a.x) * t + r() * jag, this.a.y + (this.b.y - this.a.y) * t + r() * jag, this.a.z + (this.b.z - this.a.z) * t + r() * jag);
      }
      for (let c = 0; c < copies; c++) {
        const line = this.lines[i * copies + c]!;
        const pos = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        if (c > 0) {
          for (let k = 0; k <= SEGMENTS; k++) pos.setXYZ(k, first.getX(k) + (c === 1 ? 0.025 : 0), first.getY(k) + (c === 1 ? 0 : 0.03), first.getZ(k));
        }
        pos.needsUpdate = true;
        line.visible = true;
      }
    }
  }

  /** 配達員の全メッシュを単色に差し替える(共有マテリアルは触らない) */
  private blink(frame: number): void {
    if (!this.originals) {
      const list: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
      for (const part of this.rider) part.traverse((o) => void (o instanceof THREE.Mesh && list.push([o, o.material])));
      this.originals = list;
    }
    for (const [mesh] of this.originals) mesh.material = this.flashes[frame]!;
  }

  private stop(): void {
    this.clock = 0;
    this.light.intensity = 0;
    for (const line of this.lines) line.visible = false;
    if (!this.originals) return;
    for (const [mesh, material] of this.originals) mesh.material = material;
    this.originals = null;
  }
}
