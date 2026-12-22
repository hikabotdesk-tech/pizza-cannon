/** 固定長プールの InstancedMesh パーティクルと爆発演出(生成後はメモリ確保なし) */
import * as THREE from 'three';
import { createPizzaDiscs } from './models.ts';

const MAX = 900;
const UP = new THREE.Vector3(0, 1, 0);
const DUST = new THREE.Color('#b9b2a6');

/** 縁が柔らかく表面がうねる球。透明度と色はインスタンスごと */
function puffMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float time;
      attribute float alpha;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vRim;
      varying float vNoise;
      void main() {
        float seed = float(gl_InstanceID) * 1.7;
        vec3 p = position;
        float n = sin(p.x * 5.1 + seed + time * 3.0) * sin(p.y * 4.3 - time * 2.0 + seed) * sin(p.z * 4.7 + seed * 2.0);
        p *= 1.0 + n * 0.34;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        vec3 nv = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vRim = abs(dot(nv, normalize(-mv.xyz)));
        vNoise = n;
        vColor = instanceColor;
        // カメラに被る球は薄くして視界を塞がない
        vAlpha = alpha * smoothstep(1.2, 5.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vRim;
      varying float vNoise;
      void main() {
        float a = vAlpha * smoothstep(0.02, 0.6, vRim);
        gl_FragColor = vec4(vColor * (1.0 + vNoise * 0.6), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

interface Puff {
  life: number;
  max: number;
  delay: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  /** タイヤや着地の薄い土ぼこり */
  dust: boolean;
}

/** 火球または黒煙の球のプール */
class Puffs {
  readonly mesh: THREE.InstancedMesh;
  private readonly items: Puff[];
  private readonly alpha: THREE.InstancedBufferAttribute;
  private readonly material: THREE.ShaderMaterial;
  private readonly fire: boolean;
  private next = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly stops: THREE.Color[];

  constructor(count: number, fire: boolean) {
    this.fire = fire;
    const geometry = new THREE.IcosahedronGeometry(1, 3);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('alpha', this.alpha);
    // 加算合成は重なると白飛びするので、火球も通常合成で色を残す
    this.material = puffMaterial();
    this.mesh = new THREE.InstancedMesh(geometry, this.material, count);
    this.mesh.frustumCulled = false;
    // 黒煙は火球の上にかぶさって見えるように後で描く
    this.mesh.renderOrder = fire ? 2 : 3;
    this.items = Array.from({ length: count }, () => ({ life: 0, max: 1, delay: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, dust: false }));
    this.stops = (fire ? ['#ffbf2e', '#ff7a06', '#c92f04', '#3c0a02'] : ['#2a170d', '#0e0c0b', '#1a1817', '#3c3936']).map((c) => new THREE.Color(c));
    for (let i = 0; i < count; i++) this.mesh.setColorAt(i, this.color.set(0x000000));
    this.clear();
  }

  clear(): void {
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    this.items.forEach((p, i) => {
      p.life = 0;
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, delay = 0, dust = false): void {
    const p = this.items[this.next]!;
    this.next = (this.next + 1) % this.items.length;
    Object.assign(p, { x, y, z, vx, vy, vz, size, life, max: life, delay, dust });
  }

  update(dt: number, time: number): void {
    this.material.uniforms.time!.value = time;
    let alive = false;
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i]!;
      if (p.life <= 0) continue;
      alive = true;
      if (p.delay > 0) {
        p.delay -= dt;
        this.alpha.setX(i, 0);
        continue;
      }
      p.life -= dt;
      const age = Math.min(1, 1 - p.life / p.max);
      const drag = Math.exp(-(this.fire ? 4 : 1.6) * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag + (this.fire ? 2.5 : 2.2) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      // 急膨張してから、ゆっくり大きくなる
      const grow = 1 - Math.exp(-age * (this.fire ? 11 : 7));
      const s = p.life <= 0 ? 0 : p.size * (0.25 + grow * 0.75 + age * (this.fire ? 0.15 : 0.75));
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(i, i * 2.1 + age * 1.4, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      const t = age * (this.stops.length - 1);
      const k = Math.min(this.stops.length - 2, Math.floor(t));
      this.color.copy(this.stops[k]!).lerp(this.stops[k + 1]!, t - k);
      if (this.fire) this.color.multiplyScalar(1.15 - age * 0.25);
      if (p.dust) this.color.copy(DUST);
      this.mesh.setColorAt(i, this.color);
      this.alpha.setX(i, this.fire ? 0.94 * (1 - age * age) : (p.dust ? 0.4 : 0.94) * Math.min(1, age * 7) * (1 - age ** 3));
    }
    this.mesh.visible = alive;
    if (!alive) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }
}

/** 速度の向きに伸びる金属の火花 */
class Sparks {
  private static readonly COUNT = 260;
  readonly mesh: THREE.InstancedMesh;
  private readonly data = new Float32Array(Sparks.COUNT * 8);
  private next = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly dir = new THREE.Vector3();

  constructor(tint = 0xff9a2e) {
    const material = new THREE.MeshBasicMaterial({ color: tint, toneMapped: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.022, 1, 0.022), material, Sparks.COUNT);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.clear();
  }

  clear(): void {
    this.data.fill(0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < Sparks.COUNT; i++) this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }

  burst(n: number, x: number, y: number, z: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = (0.4 + Math.random()) * speed;
      const k = this.next * 8;
      this.next = (this.next + 1) % Sparks.COUNT;
      this.data.set([x, y, z, Math.cos(a) * r, (Math.random() - 0.2) * speed, Math.sin(a) * r, 0.35 + Math.random() * 0.55, 0], k);
    }
  }

  update(dt: number): void {
    const d = this.data;
    let alive = false;
    for (let i = 0; i < Sparks.COUNT; i++) {
      const k = i * 8;
      if (d[k + 6]! <= 0) continue;
      alive = true;
      d[k + 6]! -= dt;
      d[k + 4]! -= 17 * dt;
      d[k]! += d[k + 3]! * dt;
      d[k + 1]! += d[k + 4]! * dt;
      d[k + 2]! += d[k + 5]! * dt;
      this.dir.set(d[k + 3]!, d[k + 4]!, d[k + 5]!);
      const len = d[k + 6]! <= 0 ? 0 : Math.min(0.7, this.dir.length() * 0.045);
      this.dummy.position.set(d[k]!, d[k + 1]!, d[k + 2]!);
      this.dummy.quaternion.setFromUnitVectors(UP, this.dir.normalize());
      this.dummy.scale.set(len > 0 ? 1 : 0, len, len > 0 ? 1 : 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.visible = alive;
    if (alive) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

interface Disc {
  mesh: THREE.Object3D;
  velocity: THREE.Vector3;
  spin: number;
  tilt: number;
}

export class Particles {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly vel = new Float32Array(MAX * 3);
  private readonly life = new Float32Array(MAX);
  private readonly maxLife = new Float32Array(MAX);
  private readonly size = new Float32Array(MAX);
  private readonly gravity = new Float32Array(MAX);
  private readonly spin = new Float32Array(MAX);
  private next = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly fire = new Puffs(128, true);
  private readonly smokeBalls = new Puffs(180, false);
  private readonly sparks = new Sparks();
  /** 感電の青白い火花 */
  private readonly zaps = new Sparks(0x9fe8ff);
  /** 常にシーンに置き、強さだけ変える(ライト数が変わるとシェーダーが作り直される) */
  private readonly flash = new THREE.PointLight(0xff8a2a, 0, 28, 1.6);
  private readonly discs: Disc[];
  private nextDisc = 0;
  private flashDecay = 7;
  private time = 0;
  /** ワールド z に対する路面の高さ(ピザ円盤の着地用) */
  floorAt: (z: number) => number = () => 0;

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.6 }), MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, this.color.set(0xffffff));
    this.discs = createPizzaDiscs(8).map((mesh) => ({ mesh, velocity: new THREE.Vector3(), spin: 0, tilt: 0 }));
    this.group.add(this.mesh, this.smokeBalls.mesh, this.fire.mesh, this.sparks.mesh, this.zaps.mesh, this.flash, ...this.discs.map((d) => d.mesh));
    this.clear();
  }

  clear(): void {
    this.life.fill(0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fire.clear();
    this.smokeBalls.clear();
    this.sparks.clear();
    this.zaps.clear();
    this.flash.intensity = 0;
    for (const d of this.discs) d.mesh.visible = false;
  }

  /** 火球＋黒煙＋閃光＋火花 */
  explode(x: number, y: number, z: number, scale = 1): void {
    const r = () => Math.random() - 0.5;
    for (let i = 0; i < 11; i++) {
      this.fire.spawn(x + r() * scale, y + r() * scale, z + r() * scale, r() * 9 * scale, (Math.random() * 4 + 0.5) * scale, r() * 9 * scale, (0.55 + Math.random() * 0.75) * scale, 0.4 + Math.random() * 0.45, i * 0.012);
    }
    for (let i = 0; i < 16; i++) {
      this.smokeBalls.spawn(x + r() * 1.6 * scale, y + (0.5 + Math.random()) * scale, z + r() * 1.6 * scale, r() * 4 * scale, 2.2 + Math.random() * 3.4, r() * 4 * scale, (0.6 + Math.random() * 0.75) * scale, 1.6 + Math.random() * 1.4, 0.1 + i * 0.025);
    }
    this.sparks.burst(Math.round(45 * scale), x, y + 0.2, z, 11 * scale);
    // より強い閃光が光っている間は、後から来た小さい爆発で上書きしない
    if (this.flash.intensity > 90 * scale) return;
    this.flash.position.set(x, y + 1.2, z);
    this.flash.intensity = 90 * scale;
    this.flash.distance = 28;
    this.flashDecay = 7;
  }

  /** 大爆発: 赤・橙・黄の火球を幾重にも膨らませ、黒煙の柱と金属片を噴き上げる */
  megaExplode(x: number, y: number, z: number): void {
    const r = () => Math.random() - 0.5;
    this.explode(x, y, z, 2);
    // 外へ広がる火球の輪
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const v = 9 + Math.random() * 9;
      this.fire.spawn(x + Math.cos(a) * 0.6, y + Math.random() * 1.6, z + Math.sin(a) * 0.6, Math.cos(a) * v, 1 + Math.random() * 7, Math.sin(a) * v, 1.1 + Math.random() * 1.2, 0.55 + Math.random() * 0.45, (i % 3) * 0.06);
    }
    // 立ち昇るきのこ雲と黒煙の柱
    for (let i = 0; i < 10; i++) this.fire.spawn(x + r() * 1.4, y + 1.2 + i * 0.35, z + r() * 1.4, r() * 3, 4 + i * 0.6, r() * 3, 1.3 + Math.random(), 0.8 + Math.random() * 0.4, 0.08 + i * 0.03);
    for (let i = 0; i < 34; i++) {
      this.smokeBalls.spawn(x + r() * 2.2, y + 0.5 + (i / 34) * 4, z + r() * 2.2, r() * 3, 2.5 + (i / 34) * 6, r() * 3, 1.1 + Math.random() * 1.3, 2 + Math.random() * 1.6, 0.18 + i * 0.022);
    }
    this.sparks.burst(130, x, y + 0.5, z, 20);
    this.burst(70, x, y, z, [0x8a8f96, 0x2a2c31, 0xe11b12, 0xffd60a], 13, 13, 0.2, 1.7, 20);
    this.flash.intensity = 420;
    this.flash.distance = 46;
    this.flashDecay = 3.2;
  }

  /** 感電の瞬間と最中に散る青白い火花 */
  zap(x: number, y: number, z: number, n: number): void {
    this.zaps.burst(n, x, y, z, 7);
  }

  /** 黒焦げの煙 */
  charSmoke(x: number, y: number, z: number): void {
    this.smokeBalls.spawn(x + (Math.random() - 0.5) * 0.4, y + 0.2, z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.8, 0.8, (Math.random() - 0.5) * 0.8, 0.24 + Math.random() * 0.18, 0.9);
  }

  /** ペパロニピザがフリスビーのように舞う */
  flyPizzas(n: number, x: number, y: number, z: number, vz: number): void {
    for (let i = 0; i < n; i++) {
      const d = this.discs[this.nextDisc]!;
      this.nextDisc = (this.nextDisc + 1) % this.discs.length;
      d.mesh.visible = true;
      d.mesh.position.set(x, y, z);
      d.velocity.set((Math.random() - 0.5) * 9, 6 + Math.random() * 5, vz * (0.6 + Math.random() * 0.45) + (Math.random() - 0.5) * 3);
      d.spin = 9 + Math.random() * 10;
      d.tilt = (Math.random() - 0.5) * 0.9;
    }
  }

  private spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: number,
    size: number,
    life: number,
    gravity: number,
  ): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.gravity[i] = gravity;
    this.spin[i] = Math.random() * 12;
    this.mesh.setColorAt(i, this.color.set(color));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  private burst(
    n: number,
    x: number,
    y: number,
    z: number,
    colors: number[],
    speed: number,
    up: number,
    size: number,
    life: number,
    gravity: number,
  ): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * speed;
      this.spawn(
        x, y, z,
        Math.cos(a) * r, up * (0.4 + Math.random()), Math.sin(a) * r,
        colors[i % colors.length]!, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), gravity,
      );
    }
  }

  splash(x: number, y: number, z: number, power: number): void {
    this.burst(Math.round(90 * power), x, y, z, [0x90e0ef, 0x48cae4, 0xffffff], 6, 9, 0.11, 1.1, 18);
  }

  confetti(x: number, y: number, z: number, n = 120): void {
    this.burst(n, x, y, z, [0xe62020, 0xffd60a, 0x2fa8e0, 0x4fd36a, 0xffffff], 7, 9, 0.12, 1.8, 7);
  }

  /** トマトソースとチーズ */
  sauce(x: number, y: number, z: number): void {
    this.burst(30, x, y, z, [0xa81212, 0x8c0f14], 7, 6, 0.075, 0.9, 18);
    this.burst(26, x, y, z, [0xf2c14e, 0xe8a317], 6, 7, 0.075, 1.0, 18);
    this.burst(8, x, y, z, [0x2d6a4f], 4, 7, 0.07, 1.0, 14);
  }

  splinters(x: number, y: number, z: number): void {
    this.burst(34, x, y, z, [0x6f4327, 0xb98d5f, 0x8a8f96, 0xb3201f], 8, 7, 0.15, 0.9, 20);
    this.sparks.burst(14, x, y, z, 8);
  }

  smoke(x: number, y: number, z: number, size = 0.22): void {
    this.smokeBalls.spawn(x, y, z, (Math.random() - 0.5) * 1.2, 0.4 + Math.random() * 0.6, 1 + Math.random() * 1.6, size * 0.75, 0.45, 0, true);
  }

  /** 壊れたスクーターから上がり続ける煙 */
  smolder(x: number, y: number, z: number): void {
    this.smokeBalls.spawn(x, y + 0.3, z, (Math.random() - 0.5) * 0.6, 0.9, (Math.random() - 0.5) * 0.6, 0.3 + Math.random() * 0.18, 1.2);
    if (Math.random() < 0.5) this.fire.spawn(x, y + 0.15, z, 0, 0.8, 0, 0.22 + Math.random() * 0.16, 0.3);
  }

  fizz(x: number, y: number, z: number): void {
    this.spawn(x, y, z, (Math.random() - 0.5) * 3, -2 - Math.random() * 3, (Math.random() - 0.5) * 3, 0xe0fbfc, 0.09, 0.5, 8);
  }

  flame(x: number, y: number, z: number, speed: number): void {
    this.fire.spawn(x, y, z, (Math.random() - 0.5) * 0.8, Math.random() * 0.5, -speed * 0.75 + Math.random() * 3, 0.2 + Math.random() * 0.1, 0.16);
  }

  drop(x: number, y: number, z: number): void {
    const a = Math.random() * Math.PI * 2;
    const r = 0.8 + Math.random();
    this.spawn(x, y, z, Math.cos(a) * r, 3.5 + Math.random() * 2, Math.sin(a) * r, Math.random() < 0.5 ? 0x9fd8ea : 0xffffff, 0.07, 0.75, 16);
  }

  update(dt: number): void {
    this.time += dt;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i]! -= dt;
      const k = i * 3;
      this.vel[k + 1]! -= this.gravity[i]! * dt;
      this.pos[k]! += this.vel[k]! * dt;
      this.pos[k + 1]! += this.vel[k + 1]! * dt;
      this.pos[k + 2]! += this.vel[k + 2]! * dt;
      const t = Math.max(0, this.life[i]! / this.maxLife[i]!);
      const s = this.size[i]! * Math.min(1, t * 2.5);
      this.dummy.position.set(this.pos[k]!, this.pos[k + 1]!, this.pos[k + 2]!);
      this.dummy.rotation.set(this.spin[i]! * this.life[i]!, this.spin[i]! * this.life[i]! * 0.7, 0);
      // 薄い破片にして、積み木のように見えないようにする
      this.dummy.scale.set(s, s * 0.28, s * 0.75);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fire.update(dt, this.time);
    this.smokeBalls.update(dt, this.time);
    this.sparks.update(dt);
    this.zaps.update(dt);
    this.flash.intensity *= Math.exp(-this.flashDecay * dt);
    if (this.flash.intensity < 0.05) this.flash.intensity = 0;
    for (const d of this.discs) {
      if (!d.mesh.visible) continue;
      d.velocity.y -= 11 * dt;
      d.mesh.position.addScaledVector(d.velocity, dt);
      const floor = this.floorAt(d.mesh.position.z) + 0.04;
      if (d.mesh.position.y < floor) {
        d.mesh.position.y = floor;
        d.velocity.y = Math.abs(d.velocity.y) > 2 ? -d.velocity.y * 0.3 : 0;
        const drag = Math.exp(-9 * dt);
        d.velocity.x *= drag;
        d.velocity.z *= drag;
        d.spin *= drag;
        d.tilt *= drag;
      }
      d.mesh.rotation.set(d.tilt, d.mesh.rotation.y + d.spin * dt, d.tilt * 0.6);
    }
  }
}
