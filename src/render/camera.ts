/** 走行中はヘルメット視点の一人称、飛び出した後や逮捕は三人称のドラマチックなカメラ(縦画面では距離と FOV を広げる) */
import * as THREE from 'three';
import { CASTLE_GATE, HOUSE_FRONT, baseHeight, type Stage } from '../core/stages.ts';
import type { DollPartSpec, Sim } from '../sim/sim.ts';
import { ARREST_LURCH } from './arrest.ts';

export type CameraMode = 'title' | 'ride' | 'bail' | 'arrest' | 'fired' | 'result';

/** ヘルメットカメラの位置(スクーター基準)。縦画面は少し引いて両手とミラーを画角に入れる */
export const FPS_EYE = {
  landscape: new THREE.Vector3(0, 1.79, 0.16),
  portrait: new THREE.Vector3(0, 1.89, 0.45),
} as const;

/** CANNON した直後、一人称のまま前へ放り出される時間(秒) */
export const DIVE_TIME = 0.38;

/** 走行中にカメラへ被るので隠す自分の体 */
const FPS_HIDDEN_PARTS: ReadonlySet<DollPartSpec['name']> = new Set(['head', 'torso', 'pelvis', 'legUL', 'legLL', 'legUR', 'legLR']);

export function isPartVisible(phase: Sim['phase'], name: DollPartSpec['name']): boolean {
  return !(phase === 'riding' && FPS_HIDDEN_PARTS.has(name));
}

/** 城門の近くではアーチの下をくぐる高さに抑えて、石壁の中が映らないようにする */
export function underGate(stage: Stage, pos: THREE.Vector3): void {
  const { s0, s1, half, spring, rise } = CASTLE_GATE;
  const s = -pos.z;
  if (stage.theme !== 'castle' || s < s0 - 1.5 || s > s1 + 1.5) return;
  const arch = spring + rise * Math.sqrt(Math.max(0, 1 - (pos.x / half) ** 2));
  pos.y = Math.min(pos.y, baseHeight(stage, s1) + arch - 0.5);
}

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1200);
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly goalPos = new THREE.Vector3();
  private readonly goalLook = new THREE.Vector3();
  private readonly pizzaCenter = new THREE.Vector3();
  private fov = 62;
  private shake = 0;
  private side = 1;
  private snapNext = true;
  private width = 1;
  private height = 1;
  private shiftX = 0;
  private shiftY = 0;
  private roll = 0;
  private bailTime = 0;
  private cut = false;
  private arrestTime = 0;
  private arrestCut = true;
  private firedTime = 0;
  private firedCut = true;
  private readonly aim = new THREE.Vector3();

  /** 直前のフレームを一人称で描いたか */
  firstPerson = false;
  private diving = false;
  /** 一人称へ入った直後は補間せずに合わせる */
  private fpsFresh = true;
  private fpsPitch = 0;
  private fpsYaw = 0;
  private fpsRoll = 0;
  /** 着地や段差で頭が沈むバネ */
  private bob = 0;
  private bobV = 0;
  private prevVy = 0;
  private readonly forward = new THREE.Vector3();

  /** 着地の衝撃で一人称カメラをグッと沈める(power は 0〜1) */
  thump(power: number): void {
    this.bobV -= power * 1.3;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  snap(): void {
    this.snapNext = true;
    this.shake = 0;
    this.shiftX = 0;
    this.shiftY = 0;
    this.roll = 0;
    this.bailTime = 0;
    this.cut = false;
    this.diving = false;
    this.firstPerson = false;
    this.arrestTime = 0;
    this.arrestCut = true;
    this.firedTime = 0;
    this.firedCut = true;
    this.fpsFresh = true;
    this.bob = this.bobV = this.prevVy = 0;
  }

  addShake(amount: number): void {
    this.shake = Math.min(0.85, this.shake + amount);
  }

  startBail(x: number): void {
    this.side = x > 0.5 ? -1 : 1;
    this.bailTime = 0;
    // CANNON の瞬間は低い横位置へ切り替える
    this.cut = true;
    this.diving = this.firstPerson;
  }

  /** 通行人を撥ねた瞬間。一人称で一瞬つんのめってから、現場を映す三人称へ切り替える */
  startArrest(): void {
    this.arrestTime = 0;
    this.arrestCut = true;
    this.diving = false;
  }

  /** クビの瞬間。一人称から、店長と配達員を映す三人称へ切り替える */
  startFired(): void {
    this.firedTime = 0;
    this.firedCut = true;
    this.diving = false;
  }

  /** 画面内のピザ箱の重心(散らばり過ぎた箱は除く) */
  private focusPizzas(sim: Sim, anchorS: number): THREE.Vector3 | null {
    const c = this.pizzaCenter.set(0, 0, 0);
    let n = 0;
    for (const p of sim.pizzas) {
      if (!p || Math.abs(-p.position.z - anchorS) > 22) continue;
      c.x += p.position.x;
      c.y += p.position.y;
      c.z += p.position.z;
      n++;
    }
    return n ? c.multiplyScalar(1 / n) : null;
  }

  /** mount はスクーター本体。一人称の目線はここに固定する */
  update(mode: CameraMode, sim: Sim, dt: number, time: number, mount: THREE.Object3D): void {
    const cam = this.camera;
    const aspect = cam.aspect;
    const portrait = aspect < 0.9;
    const st = sim.stage;
    if (sim.arrest) {
      this.updateArrest(mode, sim, dt, portrait);
      return;
    }
    if (sim.fireSpot) {
      this.updateFired(mode, sim, dt, portrait);
      return;
    }
    // タイトルのデモは CANNON 後も 'title' のままなので、三人称のスタントカメラへ切り替える
    if (mode !== 'result' && sim.phase !== 'riding') mode = 'bail';

    if (this.diving) {
      if (mode === 'bail' && this.bailTime < DIVE_TIME) {
        this.updateDive(sim, dt, portrait);
        return;
      }
      // 三人称のスタントカメラへカット
      this.diving = false;
      this.snapNext = true;
      this.roll = this.side * 0.07;
    }
    if (sim.phase === 'riding' && mode !== 'result') {
      this.updateFps(sim, mount, dt, time, portrait);
      return;
    }
    this.firstPerson = false;
    const baseFov = portrait ? 76 : 60;
    let fov = baseFov;
    let stiffness = 9;
    let lookStiffness = 12;
    let roll = 0;

    {
      const torso = sim.doll?.[0]?.position;
      const riderS = torso ? -torso.z : sim.s;
      const pizzas = this.focusPizzas(sim, riderS) ?? this.focusPizzas(sim, sim.bailS);
      const focus = this.goalLook;
      if (pizzas) focus.copy(pizzas);
      else focus.set(sim.x, sim.y + 1, -sim.s);
      const houseS = st.matS + HOUSE_FRONT;
      // 家の裏へ飛んだ配達員は追いかけない
      // CANNON 直後のカットは配達員寄り
      // 感電中は配達員をしっかり映す
      const riderWeight = mode === 'result' ? 0 : sim.shockTimer > 0 ? 0.9 : riderS > houseS + 5 ? 0.12 : this.bailTime < 1.3 ? 0.66 : 0.42;
      let spread = 0;
      if (torso) {
        spread = Math.min(16, Math.hypot(torso.x - focus.x, torso.y - focus.y, torso.z - focus.z));
        focus.x += (torso.x - focus.x) * riderWeight;
        focus.y += (torso.y - focus.y) * riderWeight;
        focus.z += (torso.z - focus.z) * riderWeight;
      }
      const focusS = -focus.z;
      const floor = baseHeight(st, focusS);
      const nearHouse = focusS > st.matS - 14;
      /** 0: 低い横からのカット → 1: 引きの画 */
      let rise = 1;
      if (mode === 'bail') {
        this.bailTime += dt;
        rise = THREE.MathUtils.smoothstep(this.bailTime, 0.9, 2.3);
        const dist = (portrait ? 8 : 5.2) + rise * (portrait ? 1.5 : 2) + spread * (portrait ? 0.75 : 0.5);
        this.goalPos.set(focus.x * 0.3 + this.side * (portrait ? 3 : 5.4), focus.y + 0.35 + rise * 2 + spread * 0.1 * (1 + rise * 1.5), focus.z + dist);
        stiffness = 5;
        lookStiffness = 9;
        roll = this.side * 0.07 * (1 - rise);
      } else {
        const a = Math.sin(time * 0.25) * 0.55;
        const dist = portrait ? 11 : 9;
        // 玄関が見えるようにマット寄りを注視する
        if (nearHouse) focus.lerp(this.pizzaCenter.set(st.matX, floor, -st.matS), 0.4);
        this.goalPos.set(focus.x + Math.sin(a) * dist, floor + (portrait ? 8.5 : 6.2), focus.z + Math.cos(a) * dist);
        stiffness = 2.2;
        lookStiffness = 3;
      }
      this.goalPos.x = Math.max(-5.9, Math.min(5.9, this.goalPos.x));
      const camS = -this.goalPos.z;
      this.goalPos.y = Math.max(this.goalPos.y, baseHeight(st, camS) + 0.9 + rise * ((nearHouse ? 4.6 : 2.2) - 0.9));
      underGate(st, this.goalPos);
      fov += mode === 'bail' ? 3 : 0;
    }

    if (this.cut && mode === 'bail') {
      this.pos.copy(this.goalPos);
      this.look.copy(this.goalLook);
      this.cut = false;
    }
    if (this.snapNext) {
      this.pos.copy(this.goalPos);
      this.look.copy(this.goalLook);
      this.fov = fov;
      this.snapNext = false;
    } else {
      this.pos.lerp(this.goalPos, 1 - Math.exp(-stiffness * dt));
      this.look.lerp(this.goalLook, 1 - Math.exp(-lookStiffness * dt));
      this.fov += (fov - this.fov) * (1 - Math.exp(-6 * dt));
    }

    this.shake *= Math.exp(-6 * dt);
    underGate(st, this.pos);
    cam.position.copy(this.pos);
    cam.position.x += (Math.random() - 0.5) * this.shake;
    cam.position.y += (Math.random() - 0.5) * this.shake;
    cam.lookAt(this.look);
    this.roll += (roll - this.roll) * (1 - Math.exp(-6 * dt));
    cam.rotateZ(this.roll);
    cam.fov = this.fov;
    this.applyShift(mode, dt, portrait);
  }

  /** GoPro 風のヘルメット視点。スクーターに固定し、下り坂を見下ろしながら先を読む */
  private updateFps(sim: Sim, mount: THREE.Object3D, dt: number, time: number, portrait: boolean): void {
    const cam = this.camera;
    const st = sim.stage;
    this.firstPerson = true;

    // 段差の突き上げで頭が沈む
    const kick = sim.onGround ? sim.vy - this.prevVy : 0;
    this.prevVy = sim.vy;
    if (dt > 0 && kick > 0.8) this.bobV -= Math.min(kick, 8) * 0.07;
    const h = Math.min(dt, 1 / 30);
    this.bobV += (-170 * this.bob - 15 * this.bobV) * h;
    this.bob = THREE.MathUtils.clamp(this.bob + this.bobV * h, -0.13, 0.05);

    // 車体の傾き(勾配・ジャンプの仰角)に追従しつつ、少し先の坂を見下ろす
    const slope = Math.atan((baseHeight(st, sim.s + 14) - baseHeight(st, sim.s)) / 14);
    const pitch = THREE.MathUtils.clamp(mount.rotation.x * 0.7 + slope * 0.3 - (portrait ? 0.23 : 0.19), -0.62, -0.02);
    const kp = this.fpsFresh ? 1 : 1 - Math.exp(-9 * dt);
    const kr = this.fpsFresh ? 1 : 1 - Math.exp(-8 * dt);
    this.fpsPitch += (pitch - this.fpsPitch) * kp;
    this.fpsYaw += (mount.rotation.y * 0.7 - this.fpsYaw) * kr;
    this.fpsRoll += (-sim.vx * 0.018 - this.fpsRoll) * kr;
    this.fpsFresh = false;

    // 路面の微振動(ブースト中は強め)
    const rumble = sim.onGround ? Math.min(1, sim.speed / 20) * (sim.boosting ? 1.6 : 1) : 0;
    const buzz = Math.sin(time * 47) * 0.6 + Math.sin(time * 71) * 0.4;
    this.shake *= Math.exp(-6 * dt);
    const jitter = () => (Math.random() - 0.5) * this.shake;

    mount.updateWorldMatrix(true, false);
    cam.position.copy(portrait ? FPS_EYE.portrait : FPS_EYE.landscape).applyMatrix4(mount.matrixWorld);
    cam.position.x += jitter() * 0.08;
    cam.position.y += this.bob + rumble * buzz * 0.008 + jitter() * 0.08;
    cam.rotation.set(
      this.fpsPitch + this.bob * 0.3 + rumble * Math.sin(time * 59) * 0.0025 + jitter() * 0.05,
      this.fpsYaw,
      this.fpsRoll + rumble * Math.sin(time * 37) * 0.002 + jitter() * 0.05,
      'YXZ',
    );

    const speedK = THREE.MathUtils.clamp((sim.speed - 10) / 16, 0, 1);
    const fov = portrait ? 90 + speedK * 8 + (sim.boosting ? 8 : 0) : 78 + speedK * 9 + (sim.boosting ? 9 : 0);
    this.fov = this.snapNext ? fov : this.fov + (fov - this.fov) * (1 - Math.exp(-7 * dt));
    this.snapNext = false;
    cam.fov = this.fov;

    // 三人称へ切り替えるときの起点
    this.pos.copy(cam.position);
    this.look.copy(cam.position).addScaledVector(cam.getWorldDirection(this.forward), 12);
    this.roll = this.fpsRoll;
    this.applyShift('ride', dt, portrait);
  }

  /** CANNON 直後: 一人称のまま前方へ放り出される */
  private updateDive(sim: Sim, dt: number, portrait: boolean): void {
    const cam = this.camera;
    const st = sim.stage;
    this.firstPerson = true;
    this.bailTime += dt;
    const t = Math.min(1, this.bailTime / DIVE_TIME);
    const ease = 1 - (1 - t) * (1 - t);
    // 目線の位置は人形の胴体の中になるので、最初のコマから顔の前へ飛び出す
    const head = sim.doll?.[1]?.position ?? this.pos;
    cam.position.set(head.x, head.y + 0.06 + Math.sin(t * Math.PI) * 0.2, head.z - 0.45 - ease * 0.9);
    // 家の中や地面の下へは入らない
    cam.position.z = Math.max(cam.position.z, -(st.matS + HOUSE_FRONT - 0.9));
    cam.position.y = Math.max(cam.position.y, baseHeight(st, -cam.position.z) + 0.7);

    this.shake *= Math.exp(-6 * dt);
    cam.rotation.set(
      this.fpsPitch - ease * 0.3 + (Math.random() - 0.5) * this.shake * 0.08,
      this.fpsYaw * (1 - t),
      this.fpsRoll + this.side * 0.32 * ease + (Math.random() - 0.5) * this.shake * 0.08,
      'YXZ',
    );
    this.fov += ((portrait ? 106 : 96) - this.fov) * (1 - Math.exp(-8 * dt));
    cam.fov = this.fov;

    this.pos.copy(cam.position);
    this.look.copy(cam.position).addScaledVector(cam.getWorldDirection(this.forward), 8);
    this.applyShift('bail', dt, portrait);
  }

  /** 逮捕: パトカーと連行される配達員、倒れたスクーターと箱を斜め前から見る */
  private updateArrest(mode: CameraMode, sim: Sim, dt: number, portrait: boolean): void {
    const cam = this.camera;
    const st = sim.stage;
    const { id, x, s, side } = sim.arrest!;
    this.arrestTime += dt;
    this.shake *= Math.exp(-6 * dt);
    const jitter = () => (Math.random() - 0.5) * this.shake;

    if (this.firstPerson && this.arrestTime < ARREST_LURCH) {
      // ハンドルに突っ伏すようにつんのめって、撥ねた相手を見る
      const ped = sim.pedestrians[id]!;
      const t = this.arrestTime / ARREST_LURCH;
      const ease = 1 - (1 - t) * (1 - t);
      cam.position.copy(this.pos);
      cam.position.x += jitter() * 0.25;
      cam.position.y += jitter() * 0.25 - ease * 0.22;
      cam.position.z -= ease * 0.45;
      cam.lookAt(this.aim.copy(this.look).lerp(this.goalLook.set(ped.x, baseHeight(st, ped.s) + 0.8, -ped.s), ease));
      cam.rotateZ(side * ease * 0.16 + jitter() * 0.1);
      this.applyShift('bail', dt, portrait);
      return;
    }
    this.firstPerson = false;

    const camS = s + (portrait ? 11.2 : 8.4) - Math.min(3, this.arrestTime) * 0.3;
    // 下り坂では前方の地面が低いので、現場の高さも見て決める
    this.goalPos.set(Math.max(-5.8, Math.min(5.8, x - side * 2.4)), Math.max(baseHeight(st, camS) + 1.7, baseHeight(st, s) + (portrait ? 4 : 2.9)), -camS);
    this.goalLook.set(x + side * 1.7, baseHeight(st, s) + 0.95, -(s + 1.2));
    const fov = portrait ? 66 : 50;
    if (this.arrestCut) {
      this.pos.copy(this.goalPos);
      this.look.copy(this.goalLook);
      this.fov = fov;
      this.arrestCut = false;
    } else {
      const k = 1 - Math.exp(-5 * dt);
      this.pos.lerp(this.goalPos, k);
      this.look.lerp(this.goalLook, k);
      this.fov += (fov - this.fov) * k;
    }
    cam.position.copy(this.pos);
    cam.position.x += jitter();
    cam.position.y += jitter();
    cam.lookAt(this.look);
    cam.fov = this.fov;
    this.applyShift(mode === 'result' ? 'result' : 'bail', dt, portrait);
  }

  /** クビ: 停めたスクーター、orz の配達員、怒鳴る店長を正面斜め前から見る */
  private updateFired(mode: CameraMode, sim: Sim, dt: number, portrait: boolean): void {
    const cam = this.camera;
    const st = sim.stage;
    const { x, s, side } = sim.fireSpot!;
    this.firedTime += dt;
    this.shake *= Math.exp(-6 * dt);
    this.firstPerson = false;
    const jitter = () => (Math.random() - 0.5) * this.shake;

    // 縦画面のリザルトは下の伝票に隠れないように引いて、人物を上へ寄せる
    const small = portrait && mode === 'result';
    const cx = x + side * 1.7;
    const dist = small ? 9.4 : (portrait ? 7.3 : 5.6) - Math.min(1, this.firedTime / 2.4) * 0.6;
    const camS = s + dist;
    this.goalPos.set(Math.max(-5.8, Math.min(5.8, cx + side * 1.5)), Math.max(baseHeight(st, camS) + 1.6, baseHeight(st, s) + (small ? 2.9 : 2.3)), -camS);
    this.goalLook.set(cx, baseHeight(st, s) + (small ? 0.3 : 1.05), -(s + 0.4));
    const fov = portrait ? 60 : 44;
    if (this.firedCut) {
      this.pos.copy(this.goalPos);
      this.look.copy(this.goalLook);
      this.fov = fov;
      this.firedCut = false;
    } else {
      const k = 1 - Math.exp(-5 * dt);
      this.pos.lerp(this.goalPos, k);
      this.look.lerp(this.goalLook, k);
      this.fov += (fov - this.fov) * k;
    }
    cam.position.copy(this.pos);
    cam.position.x += jitter() * 0.5;
    cam.position.y += jitter() * 0.5;
    cam.lookAt(this.look);
    cam.fov = this.fov;
    this.applyShift(mode === 'result' ? 'result' : 'bail', dt, portrait);
  }

  private applyShift(mode: CameraMode, dt: number, portrait: boolean): void {
    const cam = this.camera;

    // リザルトパネルに隠れないよう、描画の中心をずらす
    const tx = mode === 'result' && !portrait ? 0.2 : 0;
    const ty = mode === 'result' && portrait ? 0.24 : 0;
    const k = 1 - Math.exp(-5 * dt);
    this.shiftX += (tx - this.shiftX) * k;
    this.shiftY += (ty - this.shiftY) * k;
    cam.setViewOffset(this.width, this.height, this.width * this.shiftX, this.height * this.shiftY, this.width, this.height);
  }
}
