/** 1回分の配達をシミュレーションする(描画に依存しないのでNode上でもテスト可能) */
import * as CANNON from 'cannon-es';
import {
  CURB_HEIGHT, HOUSE_FRONT, STEER_LIMIT, WIRE_HALF, baseHeight, curbHeight, groundHeight, pedestrianAt, sidewalkObstacles, wireHeight,
  type Gimmick, type Pedestrian, type Stage, type Wire,
} from '../core/stages.ts';
import { boxZone, type BoxLanding, type Zone } from '../core/scoring.ts';
import { BOX_COUNT, BOX_H, BOX_W, RACK_Y, RACK_Z, createTower, detachIndex, kickTower, stepTower, swayTower, towerOffset, type Tower } from './tower.ts';

export const GRAVITY = 16;
const SUBSTEP = 1 / 120;
const GROUP = { static: 1, pizza: 2, doll: 4, debris: 8 } as const;
/** ゴールの家の壁の高さ(この上は屋根) */
const HOUSE_HEIGHT = 3.6;
/** 着地後に滑る距離の係数(秒)。実際の物理シミュレーションの着地点から合わせた値 */
const SLIDE = 0.23;
/** 下り坂ほど長く滑る分 */
const SLOPE_SLIDE = 1.5;
/** 予測の基準にする段(10段の中ほど) */
const MID_BOX = 4;
/** MID_BOX が打ち出される高さ(スクーター基準) */
const MID_BOX_Y = RACK_Y + MID_BOX * (BOX_H + 0.07);
/** 空中 CANNON で前への勢いを抑える下限(走行速度比) */
const SKY_MIN_FWD = 0.65;
/** ライダーがこの秒数だけ屋根に乗り続けたら ROOFTOP RIDER */
const ROOF_RIDE_TIME = 0.4;
/** 感電して電線に貼り付く時間 */
export const SHOCK_TIME = 0.65;
/** 走行中のライダーの胴体〜頭の高さ(スクーター基準) */
const RIDER_Y = 1.7;
/** スクーターで通行人に触れたとみなす水平距離 */
export const PEDESTRIAN_HIT = 1.15;
/** この高さより上を飛び越せば通行人に当たらない */
export const PEDESTRIAN_CLEAR = 1.8;
/** 歩道の小物に当たる車体の半幅と前後の長さ */
const HALF_X = 0.28;
const HALF_S = 0.6;
/** 重なりがこれより浅ければ、正面衝突ではなく横へ弾かれる */
const GLANCE = 0.12;
/** 飛び出すピザ箱が建物の壁にめり込まない横位置の上限 */
const BOX_LIMIT = 8.2;
/** スライダー操作: 目標との距離 → 横速度の係数と、横速度の上限 */
const TARGET_GAIN = 13;
const TARGET_MAX_VX = 18;
/** この距離まで近づいた通行人が声をかけてくる。WATCHOUT より近いと「あぶねっ！」 */
const GREET_RANGE = 5.5;
const WATCHOUT_RANGE = 2.9;
/** 声が届くスクーターの高さ(路面から) */
const GREET_HEIGHT = 4.5;

export interface Input {
  steer: number;
  boost: boolean;
  bail: boolean;
  /** 指で指定する横位置。あれば steer より優先してそこへ寄せる */
  targetX?: number | null;
}

export type FxKind = 'splash' | 'smash' | 'fizz' | 'impact' | 'bounce' | 'sauce' | 'crash' | 'explode' | 'shock';

export type SimEvent =
  | { type: 'trick'; name: string }
  | { type: 'bail'; crash: boolean }
  | { type: 'boxLost' }
  /** 縁石や歩道の小物にガタンと乗り上げた(擦った) */
  | { type: 'curb' }
  | { type: 'arrest'; id: number; x: number; y: number; z: number }
  | { type: 'fired'; x: number; y: number; z: number }
  | { type: 'pedVoice'; kind: 'cheer' | 'smell' | 'watchout'; id: number }
  | { type: 'fx'; kind: FxKind; x: number; y: number; z: number; power: number };

export type PartKind = 'table' | 'chair' | 'crate' | 'bottle' | 'cart' | 'drum' | 'gas';

export interface PropPart {
  kind: PartKind;
  home: { x: number; y: number; z: number };
  body: CANNON.Body | null;
  /** 炭酸ボトルのロケット噴射残り秒 */
  thrust: number;
}

export interface Prop {
  gimmick: Gimmick;
  used: boolean;
  /** 直近に反応してからの秒数(描画のぽよん演出用) */
  since: number;
  parts: PropPart[];
}

export interface PedestrianState {
  readonly id: number;
  readonly spec: Pedestrian;
  x: number;
  s: number;
  /** 向き(x, s) */
  dx: number;
  ds: number;
  /** 撥ねられてからの秒数。無事なら -1 */
  hit: number;
  /** もう声をかけたか(1人1回) */
  greeted: boolean;
}

/** クビを言い渡された現場。side は店長が来る側(道の中央側。右が +) */
export interface FireSpot {
  x: number;
  s: number;
  side: 1 | -1;
}

/** 逮捕の現場。side はパトカーが来る側(右が +) */
export interface Arrest {
  id: number;
  x: number;
  s: number;
  side: 1 | -1;
  carX: number;
  carS: number;
}

export interface DollPartSpec {
  name: 'torso' | 'head' | 'armUL' | 'armLL' | 'armUR' | 'armLR' | 'legUL' | 'legLL' | 'legUR' | 'legLR' | 'pelvis';
  /** 胴体(胸)中心からの相対位置 */
  offset: [number, number, number];
  half: [number, number, number];
  mass: number;
}

/** 身長約1.8mの11パーツ。0番の胴体がカメラ追従や屋根乗り判定の代表 */
export const DOLL_PARTS: ReadonlyArray<DollPartSpec> = [
  { name: 'torso', offset: [0, 0, 0], half: [0.2, 0.23, 0.13], mass: 2.8 },
  { name: 'head', offset: [0, 0.42, 0], half: [0.14, 0.14, 0.14], mass: 0.8 },
  { name: 'armUL', offset: [-0.27, 0.03, 0], half: [0.06, 0.155, 0.06], mass: 0.35 },
  { name: 'armLL', offset: [-0.27, -0.29, 0], half: [0.055, 0.17, 0.055], mass: 0.3 },
  { name: 'armUR', offset: [0.27, 0.03, 0], half: [0.06, 0.155, 0.06], mass: 0.35 },
  { name: 'armLR', offset: [0.27, -0.29, 0], half: [0.055, 0.17, 0.055], mass: 0.3 },
  { name: 'legUL', offset: [-0.1, -0.61, 0], half: [0.085, 0.21, 0.085], mass: 0.75 },
  { name: 'legLL', offset: [-0.1, -1.05, 0], half: [0.07, 0.23, 0.07], mass: 0.55 },
  { name: 'legUR', offset: [0.1, -0.61, 0], half: [0.085, 0.21, 0.085], mass: 0.75 },
  { name: 'legLR', offset: [0.1, -1.05, 0], half: [0.07, 0.23, 0.07], mass: 0.55 },
  { name: 'pelvis', offset: [0, -0.3, 0], half: [0.17, 0.1, 0.12], mass: 1.4 },
];

interface JointSpec {
  parent: number;
  child: number;
  /** 関節の位置(胴体中心基準) */
  at: [number, number, number];
  /** 可動域の中心の傾き(rad)。正は子パーツが前(-z)へ曲がる向き */
  bend: number;
  angle: number;
  twist: number;
}

const JOINTS: ReadonlyArray<JointSpec> = [
  { parent: 0, child: 10, at: [0, -0.22, 0], bend: 0, angle: 0.45, twist: 0.4 }, // 腰
  { parent: 0, child: 1, at: [0, 0.27, 0], bend: 0, angle: 0.5, twist: 0.6 }, // 首
  { parent: 0, child: 2, at: [-0.25, 0.18, 0], bend: 0, angle: 1.9, twist: 0.8 }, // 肩
  { parent: 2, child: 3, at: [-0.27, -0.13, 0], bend: 1.1, angle: 1.15, twist: 0.3 }, // 肘(前にだけ曲がる)
  { parent: 0, child: 4, at: [0.25, 0.18, 0], bend: 0, angle: 1.9, twist: 0.8 },
  { parent: 4, child: 5, at: [0.27, -0.13, 0], bend: 1.1, angle: 1.15, twist: 0.3 },
  { parent: 10, child: 6, at: [-0.1, -0.39, 0], bend: 0.5, angle: 1.15, twist: 0.4 }, // 股関節
  { parent: 6, child: 7, at: [-0.1, -0.83, 0], bend: -1.1, angle: 1.15, twist: 0.2 }, // 膝(後ろにだけ曲がる)
  { parent: 10, child: 8, at: [0.1, -0.39, 0], bend: 0.5, angle: 1.15, twist: 0.4 },
  { parent: 8, child: 9, at: [0.1, -0.83, 0], bend: -1.1, angle: 1.15, twist: 0.2 },
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Sim {
  readonly stage: Stage;
  readonly world: CANNON.World;
  phase: 'riding' | 'flying' | 'settled' | 'arrested' | 'fired' = 'riding';
  fired = false;
  fireSpot: FireSpot | null = null;
  arrested = false;
  arrest: Arrest | null = null;
  readonly pedestrians: PedestrianState[];
  /** 通行人の歩く時計(逮捕されたら野次馬になって立ち止まる) */
  pedClock = 0;

  s = 0;
  x = 0;
  y: number;
  vx = 0;
  vy = 0;
  speed: number;
  onGround = true;
  airTime = 0;
  boostMeter = 1;
  boosting = false;
  time = 0;
  flyTime = 0;
  crashed = false;
  riderOnRoof = false;
  bailS = 0;
  bailX = 0;
  /** このランで感電したか(1ラン1回まで) */
  shocked = false;
  /** 感電して電線に拘束されている残り秒 */
  shockTimer = 0;
  /** 感電した電線上の位置 */
  readonly shockPoint = { x: 0, y: 0, z: 0 };
  /** 走行中に電線へ引っかかって、配達員だけが降ろされた */
  wireEject = false;

  readonly tower: Tower = createTower();
  readonly pizzas: Array<CANNON.Body | null> = new Array(BOX_COUNT).fill(null);
  doll: CANNON.Body[] | null = null;
  wreck: CANNON.Body | null = null;
  readonly props: Prop[];
  readonly tricks: string[] = [];

  private events: SimEvent[] = [];
  private readonly random: () => number;
  private readonly materials = {
    ground: new CANNON.Material('ground'),
    pizza: new CANNON.Material('pizza'),
    doll: new CANNON.Material('doll'),
  };
  private ax = 0;
  private az = 0;
  private staticCount = 0;
  private roofTime = 0;
  private curbCooldown = 0;
  /** 撥ねた通行人がよろける前の位置と、よろける横幅 */
  private knock = { x: 0, s: 0, dx: 0 };
  private readonly bounced = new Map<CANNON.Body, number>();

  constructor(stage: Stage, seed = 1) {
    this.stage = stage;
    this.random = mulberry32(seed);
    this.speed = stage.startSpeed;
    this.y = baseHeight(stage, 0);
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAVITY, 0), allowSleep: true });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    (this.world.solver as CANNON.GSSolver).iterations = 12;
    this.setupMaterials();
    this.buildStatic();
    this.props = stage.gimmicks.map((gimmick) => ({ gimmick, used: false, since: 99, parts: this.layoutParts(gimmick) }));
    this.pedestrians = stage.pedestrians.map((spec, id) => ({ id, spec, hit: -1, greeted: false, ...pedestrianAt(spec, 0) }));
  }

  /** 玄関マットまでの残り距離 */
  get remaining(): number {
    return this.stage.matS - this.s;
  }

  /** 発射地点から配達員が最後にいる所までの水平距離。逮捕・クビは 0 */
  get flightDistance(): number {
    if (this.arrested || this.fired || !this.doll) return 0;
    const torso = this.doll[0]!.position;
    return Math.hypot(torso.x - this.bailX, -torso.z - this.bailS);
  }

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  step(dt: number, input: Input): void {
    if (dt <= 1e-6) return;
    const n = Math.max(1, Math.ceil(dt / SUBSTEP - 1e-6));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      if (this.phase === 'riding') {
        if (input.bail && this.time > 0.6) this.bail(false);
        else this.stepRide(h, input);
      } else if (this.phase !== 'arrested' && this.phase !== 'fired') {
        this.stepFlight(h);
      }
      this.stepPedestrians(h);
      this.stepWorld(h);
    }
  }

  /** 荷台に残っている i 段目の中心位置 */
  stackedPosition(i: number): { x: number; y: number; z: number } {
    const off = towerOffset(this.tower, i);
    return {
      x: this.x + off.x,
      y: this.y + RACK_Y + i * (BOX_H + this.tower.gap),
      z: -this.s + RACK_Z + off.z,
    };
  }

  landings(): BoxLanding[] {
    return this.pizzas.map((body) => {
      if (!body) return { dist: Infinity, height: 0 };
      const s = -body.position.z;
      return {
        dist: Math.hypot(body.position.x - this.stage.matX, s - this.stage.matS),
        height: body.position.y - baseHeight(this.stage, s),
      };
    });
  }

  /**
   * いま CANNON した場合の、ピザ箱(中ほどの段)のおおよその着地点。
   * over は家を飛び越えて屋根や裏庭へ行く軌道で、その場合の位置は屋根の上を指す。
   */
  predictLanding(): { x: number; y: number; s: number; zone: Zone; over: boolean } {
    const st = this.stage;
    const v = this.launchVelocity(MID_BOX, false);
    const base = baseHeight(st, st.matS);
    const wall = st.matS + HOUSE_FRONT - 0.4;
    let x = this.x;
    let s = this.s - RACK_Z;
    let y = this.y + MID_BOX_Y;
    let vy = v.up;
    const dt = SUBSTEP;
    for (let i = 0; i < 600; i++) {
      x += v.lat * dt;
      s += v.fwd * dt;
      vy -= GRAVITY * dt;
      y += vy * dt;
      if (s >= wall) {
        if (y - base > HOUSE_HEIGHT) return { x, y: base + 5, s: st.matS + HOUSE_FRONT + 3, zone: 'miss', over: true };
        s = wall;
        break;
      }
      if (vy < 0 && y <= groundHeight(st, s, x) + 0.1) {
        const downhill = Math.max(0, (baseHeight(st, s - 2) - baseHeight(st, s + 2)) / 4);
        s = Math.min(wall, s + v.fwd * (SLIDE + SLOPE_SLIDE * downhill));
        break;
      }
    }
    x = Math.max(-8.6, Math.min(8.6, x));
    const zone = boxZone({ dist: Math.hypot(x - st.matX, s - st.matS), height: 0 });
    return { x, y: groundHeight(st, s, x), s, zone, over: false };
  }

  // ---- 走行 ----

  private stepRide(dt: number, input: Input): void {
    const st = this.stage;
    this.time += dt;

    this.boosting = input.boost && this.boostMeter > 0.02;
    this.boostMeter = Math.max(0, Math.min(1, this.boostMeter + (this.boosting ? -0.42 : 0.12) * dt));

    const prevSpeed = this.speed;
    const target = st.maxSpeed + (this.boosting ? 8 : 0);
    if (this.speed < target) this.speed = Math.min(target, this.speed + st.accel * (this.boosting ? 3 : 1) * dt);
    else this.speed = Math.max(target, this.speed - 4 * dt);

    const prevVx = this.vx;
    if (input.targetX != null) {
      // 指の位置へ素早く寄せる。地上は行き過ぎずにピタッと止まる応答にする
      const target = Math.max(-STEER_LIMIT, Math.min(STEER_LIMIT, input.targetX));
      const gain = this.onGround ? TARGET_GAIN : 2;
      const wanted = Math.max(-TARGET_MAX_VX, Math.min(TARGET_MAX_VX, (target - this.x) * gain));
      this.vx += (wanted - this.vx) * Math.min(1, dt * (this.onGround ? 45 : 8));
    } else {
      const steer = Math.max(-1, Math.min(1, input.steer));
      this.vx += (steer * 9.5 - this.vx) * Math.min(1, dt * (this.onGround ? 7.5 : 2.5));
    }
    const prevX = this.x;
    this.x += this.vx * dt;
    if (Math.abs(this.x) > STEER_LIMIT) {
      this.x = Math.sign(this.x) * STEER_LIMIT;
      if (Math.abs(this.vx) > 3) kickTower(this.tower, this.vx * 0.05, 0, 0.1);
      this.vx *= -0.3;
    }
    const prevS = this.s;
    this.s += this.speed * dt;

    let ground = groundHeight(st, this.s, this.x);
    // ジャンプ台の側面は壁
    if (ground - this.y > 0.55 && this.onGround) {
      this.x = prevX;
      this.vx *= -0.4;
      ground = groundHeight(st, this.s, this.x);
    }
    // 縁石は坂の勢い(vy)に混ぜず、その場でガタンと上げ下げする
    this.curbCooldown = Math.max(0, this.curbCooldown - dt);
    const curb = curbHeight(this.x) - curbHeight(prevX);
    if (this.onGround && curb !== 0) {
      this.y += curb;
      this.bump(Math.sign(this.vx) * 0.22);
    }

    if (this.onGround) {
      const ballistic = this.y + this.vy * dt - 0.5 * GRAVITY * dt * dt;
      if (ground < ballistic - 0.035) {
        this.onGround = false;
        this.airTime = 0;
        const ramp = this.rampBehind();
        if (ramp) {
          this.vy = Math.max(this.vy, 0) + ramp.h! * 2.6;
          this.emitFx('bounce', 0.6);
        }
        this.y += this.vy * dt;
      } else {
        this.vy = Math.max(-14, Math.min(14, (ground - this.y) / dt));
        this.y = ground;
      }
    } else {
      this.airTime += dt;
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= ground) {
        const groundVy = (ground - groundHeight(st, this.s - this.speed * dt, this.x)) / dt;
        const impact = Math.max(0, Math.min(20, groundVy - this.vy));
        this.y = ground;
        this.vy = Math.max(-8, Math.min(0, groundVy));
        this.onGround = true;
        if (impact > 3) {
          kickTower(this.tower, (this.random() - 0.5) * impact * 0.07, impact * 0.035, impact * 0.055);
          this.emitFx('impact', Math.min(1, impact / 14));
        }
        if (this.airTime > 0.85) this.trick('BIG AIR!');
      }
    }

    const ax = (this.vx - prevVx) / dt;
    const az = -(this.speed - prevSpeed) / dt;
    this.ax += (Math.max(-70, Math.min(70, ax)) - this.ax) * Math.min(1, dt * 14);
    this.az += (Math.max(-40, Math.min(40, az)) - this.az) * Math.min(1, dt * 10);
    stepTower(this.tower, this.ax, this.az, dt);
    this.shedBoxes();
    if (swayTower(this.tower, this.vx - prevVx, dt)) this.dropBoxes(this.tower.count - 1);
    if (this.tower.count === 0) {
      this.fire();
      return;
    }
    this.checkGimmicks();
    this.checkRiderWires();
    this.checkObstacles(prevS);
    this.checkPedestrians();

    if (this.phase === 'riding' && this.s >= st.matS + HOUSE_FRONT - 1.0) this.bail(true);
  }

  /** 店長が来る側。基本は道の中央側で、そこに駐車車両があって反対が空いていれば反対側 */
  private fireSide(): 1 | -1 {
    const inner = this.x > 0 ? -1 : 1;
    const blocked = (side: number) =>
      this.stage.gimmicks.some((g) => g.type === 'car' && g.s - this.s > -3 && g.s - this.s < 9 && (g.x - this.x) * side > -0.5 && (g.x - this.x) * side < 5);
    const outer = inner > 0 ? -1 : 1;
    return blocked(inner) && !blocked(outer) && Math.abs(this.x + outer * 3) <= STEER_LIMIT ? outer : inner;
  }

  private bump(lateral: number): void {
    if (this.curbCooldown > 0) return;
    this.curbCooldown = 0.25;
    kickTower(this.tower, lateral, 0.16, 0.18);
    this.events.push({ type: 'curb' });
  }

  /** 歩道の電柱やダンプスター: 正面からはクラッシュ、かすっただけなら横へ弾かれる */
  private checkObstacles(prevS: number): void {
    if (this.phase !== 'riding' || Math.abs(this.x) < 5.5) return;
    const height = this.y - baseHeight(this.stage, this.s);
    for (const o of sidewalkObstacles(this.stage)) {
      const along = o.halfS + HALF_S;
      if (Math.abs(this.s - o.s) >= along || height >= o.h) continue;
      const reach = o.halfX + HALF_X;
      const dx = this.x - o.x;
      if (Math.abs(dx) >= reach) continue;
      if (Math.abs(dx) < reach - GLANCE && prevS <= o.s - along) {
        this.emitFx('crash', 1);
        this.bail(true);
        return;
      }
      const away = Math.sign(dx) || -Math.sign(o.x);
      this.x = o.x + away * reach;
      this.vx = away * Math.max(1.5, Math.abs(this.vx) * 0.3);
      this.bump(away * 0.3);
    }
  }

  // ---- 通行人と逮捕 ----

  private checkPedestrians(): void {
    if (this.phase !== 'riding') return;
    const height = this.y - baseHeight(this.stage, this.s);
    if (height < PEDESTRIAN_CLEAR) {
      const hit = this.pedestrians.find((p) => Math.hypot(this.x - p.x, this.s - p.s) < PEDESTRIAN_HIT);
      if (hit) return this.bust(hit);
    }
    if (height >= GREET_HEIGHT) return;
    for (const p of this.pedestrians) {
      if (p.hit >= 0 || p.greeted) continue;
      const dist = Math.hypot(this.x - p.x, this.s - p.s);
      if (dist >= GREET_RANGE) continue;
      const close = dist < WATCHOUT_RANGE;
      // このまま行くとギリギリをかすめそうな相手は、すぐ横に来るまで声を取っておく
      if (!close && Math.abs(this.x - p.x) < WATCHOUT_RANGE && this.s < p.s) continue;
      p.greeted = true;
      const kind = close ? 'watchout' : (['cheer', 'smell', 'watchout'] as const)[Math.floor(this.random() * 3)]!;
      this.events.push({ type: 'pedVoice', kind, id: p.id });
    }
  }

  // ---- クビ ----

  /** ピザを全部落とした: その場で急停車して、店長にクビを言い渡される */
  private fire(): void {
    if (this.phase !== 'riding') return;
    this.phase = 'fired';
    this.fired = true;
    this.boosting = false;
    this.speed = 0;
    this.vx = this.vy = 0;
    this.onGround = true;
    this.y = groundHeight(this.stage, this.s, this.x);
    this.fireSpot = { x: this.x, s: this.s, side: this.fireSide() };
    // まだ宙を舞っている箱は勢いを殺して、停めたスクーターの周りに散らばらせる
    for (const body of this.pizzas) {
      if (!body) continue;
      body.velocity.x *= 0.6;
      body.velocity.z *= 0.35;
    }
    this.events.push({ type: 'fired', x: this.x, y: this.y, z: -this.s });
  }

  private stepPedestrians(dt: number): void {
    const watching = this.arrested || this.fired;
    if (!watching) this.pedClock += dt;
    for (const p of this.pedestrians) {
      if (p.hit >= 0) {
        // 後ろへポンッとよろけて尻もちをつくだけ
        p.hit += dt;
        const k = 1 - (1 - Math.min(1, p.hit / 0.4)) ** 2;
        p.x = this.knock.x + this.knock.dx * k;
        p.s = this.knock.s + 1.5 * k;
      } else if (!watching) Object.assign(p, pedestrianAt(p.spec, this.pedClock));
    }
  }

  /** 通行人を撥ねた: その場で即逮捕。スクーターは横倒しになり、箱が散らばる */
  private bust(ped: PedestrianState): void {
    const side = this.x > 0 ? -1 : 1;
    this.phase = 'arrested';
    this.arrested = true;
    this.boosting = false;
    this.arrest = { id: ped.id, x: this.x, s: this.s, side, carX: Math.max(-4.8, Math.min(4.8, this.x + side * 4.2)), carS: this.s + 2.6 };
    this.knock = { x: ped.x, s: ped.s, dx: Math.max(-8, Math.min(8, ped.x - side * 0.7)) - ped.x };
    ped.hit = 0;

    const r = () => this.random() - 0.5;
    for (let i = 0; i < this.tower.count; i++) {
      const body = this.makePizza(this.stackedPosition(i));
      body.velocity.set(-side * (0.6 + this.random() * 2.6) + r(), 1 + this.random() * 2.5, -(this.random() * 4));
      body.angularVelocity.set(r() * 7, r() * 7, r() * 7);
      this.pizzas[i] = body;
    }
    this.tower.count = 0;
    this.spawnWreck(false);
    this.wreck!.velocity.set(-side * 0.8, 1.4, -1.6);
    this.wreck!.angularVelocity.set(0, r() * 0.8, side * 4.2);
    this.speed = 0;
    this.vx = this.vy = 0;
    this.onGround = true;
    this.y = groundHeight(this.stage, this.s, this.x);
    this.events.push({ type: 'arrest', id: ped.id, x: this.arrest.x, y: this.y, z: -this.s });
  }

  private rampBehind(): Gimmick | undefined {
    return this.stage.gimmicks.find(
      (g) => g.type === 'ramp' && this.s >= g.s + g.len! && this.s <= g.s + g.len! + 1.2 && Math.abs(this.x - g.x) <= g.w! / 2,
    );
  }

  private shedBoxes(): void {
    const from = detachIndex(this.tower);
    if (from >= 0) this.dropBoxes(from);
  }

  /** from 段目から上を荷台の外へ飛ばす */
  private dropBoxes(from: number): void {
    for (let i = from; i < this.tower.count; i++) {
      const body = this.makePizza(this.stackedPosition(i));
      body.velocity.set(this.vx + this.tower.vx[i]! * 4 + (this.random() - 0.5) * 2, 3 + this.random() * 2, -this.speed * 0.8);
      body.angularVelocity.set((this.random() - 0.5) * 6, (this.random() - 0.5) * 4, (this.random() - 0.5) * 6);
      this.pizzas[i] = body;
    }
    this.tower.count = from;
    this.events.push({ type: 'boxLost' });
  }

  private checkGimmicks(): void {
    for (const prop of this.props) {
      const g = prop.gimmick;
      if (prop.used || this.phase !== 'riding' || g.type === 'ramp') continue;
      const dx = this.x - g.x;
      const ds = this.s - g.s;
      if (Math.abs(ds) > 3) continue;
      const height = this.y - baseHeight(this.stage, this.s);
      switch (g.type) {
        case 'table':
          if (Math.abs(dx) < 1.55 && Math.abs(ds) < 1 && height < 1.6) {
            this.speed *= 0.92;
            kickTower(this.tower, (this.random() - 0.5) * 1.1, 0.7, 0.45);
            this.activate(prop, this.speed);
            this.trick('TERRACE SMASH!');
            this.emitFx('smash', 1);
          }
          break;
        case 'parasol':
          if (Math.hypot(dx, ds) < 1.55 && height < 2.6) {
            prop.used = true;
            prop.since = 0;
            this.launch(12.5);
            this.trick('PARASOL BOUNCE!');
            this.emitFx('bounce', 1);
          }
          break;
        case 'soda':
          if (Math.abs(dx) < 1.25 && Math.abs(ds) < 0.9 && height < 1.2) {
            this.speed = this.stage.maxSpeed + 10;
            this.launch(9);
            this.activate(prop, this.speed);
            this.trick('SODA ROCKET!');
            this.emitFx('fizz', 1);
          }
          break;
        case 'fountain':
          if (Math.hypot(dx, ds) < 2.4 && height < 1.0) {
            prop.used = true;
            prop.since = 0;
            this.launch(10.5);
            this.speed *= 0.96;
            this.trick('FOUNTAIN SPLASH!');
            this.emitFx('splash', 1);
          }
          break;
        case 'barrel':
          if (Math.abs(dx) < 1.35 && Math.abs(ds) < 1.1 && height < 2.2) this.detonate(prop);
          break;
        case 'car':
          if (Math.abs(dx) < 1.35 && Math.abs(ds) < 2.4) {
            if (height < 1.1) {
              prop.used = true;
              this.emitFx('crash', 1);
              this.bail(true);
            } else if (this.vy <= 0 && height < 1.75) {
              prop.used = true;
              prop.since = 0;
              this.launch(8.5);
              this.trick('CAR HOP!');
              this.emitFx('bounce', 0.7);
            } else if (Math.abs(ds) < 0.5 && height >= 1.75) {
              prop.used = true;
              this.trick('OVER THE CAR!');
            }
          }
          break;
      }
    }
  }

  private launch(vy: number): void {
    this.vy = vy;
    this.onGround = false;
    this.airTime = 0;
    this.y += 0.05;
    kickTower(this.tower, (this.random() - 0.5) * 0.8, 0.4, 0.7);
  }

  private trick(name: string): void {
    this.tricks.push(name);
    this.events.push({ type: 'trick', name });
  }

  private trickOnce(name: string): void {
    if (!this.tricks.includes(name)) this.trick(name);
  }

  private emitFx(kind: FxKind, power: number, x = this.x, y = this.y + 0.6, z = -this.s): void {
    this.events.push({ type: 'fx', kind, x, y, z, power });
  }

  // ---- 電線 ----

  /** 空中でスクーターに乗ったまま電線へ突っ込むと、配達員だけが引っかかる */
  private checkRiderWires(): void {
    if (this.phase !== 'riding' || this.onGround || this.shocked) return;
    const wire = this.touchedWire(this.x, this.y + RIDER_Y, this.s);
    if (!wire) return;
    this.wireEject = true;
    this.bail(false);
    this.startShock(wire);
  }

  private touchedWire(x: number, y: number, s: number): Wire | undefined {
    if (Math.abs(x) > WIRE_HALF) return undefined;
    return this.stage.wires.find((w) => Math.abs(s - w.s) < 0.45 && Math.abs(y - wireHeight(this.stage, w, x)) < 0.55);
  }

  private startShock(wire: Wire): void {
    const x = this.doll![0]!.position.x;
    this.shocked = true;
    this.shockTimer = SHOCK_TIME;
    Object.assign(this.shockPoint, { x, y: wireHeight(this.stage, wire, x), z: -wire.s });
    this.trick('HIGH VOLTAGE!');
    this.emitFx('shock', 1, x, this.shockPoint.y, this.shockPoint.z);
  }

  /** 胴体を電線へ引き寄せてビリビリさせ、時間切れで後ろへ落とす */
  private stepShock(dt: number): void {
    if (this.shockTimer <= 0 || !this.doll) return;
    this.shockTimer -= dt;
    const torso = this.doll[0]!.position;
    const to = this.shockPoint;
    const damp = Math.exp(-14 * dt);
    const pull = 150 * dt;
    const px = (to.x - torso.x) * pull;
    const py = (to.y - 0.15 - torso.y) * pull;
    const pz = (to.z - torso.z) * pull;
    const r = () => this.random() - 0.5;
    for (const body of this.doll) {
      body.wakeUp();
      if (this.shockTimer > 0) {
        // 重力を打ち消しつつ、全パーツを同じだけ引き寄せて関節が伸びないようにする
        body.velocity.set(body.velocity.x * damp + px + r() * 1.8, body.velocity.y * damp + py + GRAVITY * dt + r() * 1.8, body.velocity.z * damp + pz + r() * 1.8);
        body.angularVelocity.set(body.angularVelocity.x * damp + r() * 9, body.angularVelocity.y * damp + r() * 9, body.angularVelocity.z * damp + r() * 9);
      } else {
        body.linearDamping = 0.02;
        body.velocity.set(r() * 1.2, -2.5, 3);
        body.angularVelocity.set(2 + r() * 3, r() * 3, r() * 3);
      }
    }
    if (this.shockTimer <= 0) this.shockTimer = 0;
  }

  // ---- 大爆発 ----

  private detonate(prop: Prop): void {
    const g = prop.gimmick;
    const center = new CANNON.Vec3(g.x, baseHeight(this.stage, g.s) + 0.6, -g.s);
    this.scatterBarrel(prop);
    if (this.phase === 'riding') this.blastRide();
    else this.blastFlight(center);
    this.trick('MEGA BOOM!');
    this.emitFx('explode', 1.6, center.x, center.y + 0.6, center.z);
  }

  /** 走行中の直撃: クラッシュ扱いで降ろし、全部を上と前へ盛大に吹き飛ばす */
  private blastRide(): void {
    const fwd = Math.max(this.speed, this.stage.startSpeed);
    this.bail(true);
    const r = () => this.random() - 0.5;
    for (const p of this.pizzas) {
      if (p) p.velocity.set(r() * 10, 12 + this.random() * 7, -fwd * (0.55 + this.random() * 0.45));
    }
    const doll = this.doll!;
    const from = doll[0]!.velocity;
    const dv = new CANNON.Vec3(r() * 4 - from.x, 16.5 - from.y, -fwd * 0.75 - from.z);
    for (const body of doll) body.velocity.vadd(dv, body.velocity);
    this.wreck!.velocity.set(r() * 8, 15, -fwd * 0.6);
    this.wreck!.angularVelocity.set(r() * 16, r() * 16, r() * 16);
  }

  /** 飛翔中の爆発: 周りの箱・配達員・車体を爆心から外へ吹き飛ばす */
  private blastFlight(center: CANNON.Vec3): void {
    const push = (from: CANNON.Vec3, vel: CANNON.Vec3): CANNON.Vec3 | null => {
      const dx = from.x - center.x;
      const dz = from.z - center.z;
      const d = Math.hypot(dx, from.y - center.y, dz);
      if (d > 14) return null;
      const k = 1 - d / 18;
      const h = Math.max(0.5, Math.hypot(dx, dz));
      return new CANNON.Vec3((dx / h) * 7 * k, 14 * k + Math.max(0, -vel.y), ((dz / h) * 6 - 4) * k);
    };
    const throwBody = (body: CANNON.Body, dv: CANNON.Vec3, damping: number) => {
      body.wakeUp();
      body.linearDamping = damping;
      body.velocity.vadd(dv, body.velocity);
    };
    for (const body of [...this.pizzas, this.wreck]) {
      if (!body) continue;
      const dv = push(body.position, body.velocity);
      if (dv) throwBody(body, dv, 0.01);
    }
    if (this.doll) {
      const dv = push(this.doll[0]!.position, this.doll[0]!.velocity);
      if (dv) for (const body of this.doll) throwBody(body, dv, 0.02);
    }
  }

  private scatterBarrel(prop: Prop): void {
    prop.used = true;
    prop.since = 0;
    for (const part of prop.parts) {
      const half: [number, number, number] = part.kind === 'cart' ? [1, 0.1, 0.6] : part.kind === 'drum' ? [0.38, 0.46, 0.38] : [0.24, 0.7, 0.24];
      const body = new CANNON.Body({
        mass: 1.2,
        material: this.materials.doll,
        shape: new CANNON.Box(new CANNON.Vec3(...half)),
        position: new CANNON.Vec3(part.home.x, part.home.y + 0.05, part.home.z),
        collisionFilterGroup: GROUP.debris,
        // 爆心で箱や人形と重なって暴れないように、地面と壁だけに当てる
        collisionFilterMask: GROUP.static,
        linearDamping: 0.08,
        angularDamping: 0.1,
      });
      const side = Math.sign(part.home.x - prop.gimmick.x) || (this.random() < 0.5 ? -1 : 1);
      body.velocity.set(side * (3 + this.random() * 6), 10 + this.random() * 9, (this.random() - 0.65) * 14);
      body.angularVelocity.set((this.random() - 0.5) * 14, (this.random() - 0.5) * 14, (this.random() - 0.5) * 14);
      // プロパンボンベはロケットのように飛び回る
      if (part.kind === 'gas') part.thrust = 0.7 + this.random() * 0.4;
      this.world.addBody(body);
      part.body = body;
    }
  }

  // ---- CANNON ----

  private launchVelocity(i: number, crash: boolean): { fwd: number; up: number; lat: number } {
    // 激突は前に飛べず、手前へ跳ね返る
    let fwd = crash ? -this.speed * 0.2 : this.speed;
    const up = (crash ? 10 : 6.5) + Math.max(0, this.vy) * 0.45 + i * 0.09;
    let lat = this.vx * 0.3;
    const dist = this.stage.matS - this.s;
    // 空中からの CANNON は玄関に合わせて前への勢いを少し抑える(加速はしない)
    const sky = Math.max(0, Math.min(1, (this.y - baseHeight(this.stage, this.s) - 1) / 2));
    if (!crash && sky > 0 && dist > 0) {
      const midUp = up + (MID_BOX - i) * 0.09;
      const drop = Math.max(0, this.y + MID_BOX_Y - baseHeight(this.stage, this.stage.matS));
      const air = (midUp + Math.sqrt(midUp * midUp + 2 * GRAVITY * drop)) / GRAVITY;
      const aimed = Math.max(this.speed * SKY_MIN_FWD, Math.min(this.speed, (dist + RACK_Z) / (air + SLIDE)));
      fwd += (aimed - fwd) * sky;
    }
    if (!crash && dist > 4 && dist < 60) {
      // ほんのり玄関に吸い寄せる
      const flight = Math.max(0.6, dist / Math.max(8, fwd));
      lat = lat * 0.5 + Math.max(-6, Math.min(6, (this.stage.matX - this.x) / flight)) * 0.75;
    }
    return { fwd, up, lat };
  }

  private bail(crash: boolean): void {
    if (this.phase !== 'riding') return;
    this.phase = 'flying';
    this.crashed = crash;
    this.bailS = this.s;
    this.bailX = this.x;
    this.boosting = false;
    const r = () => this.random() - 0.5;

    for (let i = 0; i < this.tower.count; i++) {
      const v = this.launchVelocity(i, crash);
      const body = this.makePizza(this.stackedPosition(i));
      // 上の段ほど高く遠くへ扇状にばらけさせ、塊のまま飛ばないようにする
      const tier = i - 4.5;
      body.position.y += i * 0.07;
      body.velocity.set(
        v.lat + r() * (crash ? 13 : 3.2) + (crash ? 0 : (i % 2 ? 1 : -1) * 0.5),
        v.up + tier * 0.2 + r() * (crash ? 6 : 1.4),
        -(v.fwd + (crash ? 0 : tier * 0.22) + r() * (crash ? 9 : 1.8)),
      );
      body.angularVelocity.set(r() * 9, r() * 12, r() * 9);
      this.pizzas[i] = body;
    }
    this.tower.count = 0;

    this.spawnDoll(crash);
    this.spawnWreck(crash);
    this.events.push({ type: 'bail', crash });
    this.emitFx('sauce', 1, this.x, this.y + 1.6, -this.s);
    // 電線で降ろされたのは自分で撃った発射ではない
    if (!this.wireEject && this.y - baseHeight(this.stage, this.s) > 2) this.trick('SKY CANNON!');
  }

  private spawnDoll(crash: boolean): void {
    const cx = this.x;
    const cy = this.y + 1.75;
    const cz = -this.s - 0.4;
    const v = this.launchVelocity(0, crash);
    // ライダーの前への飛び方は毎回ばらつかせる(屋根に乗ったり乗らなかったり)
    const toss = 0.86 + this.random() * 0.32;
    const vel = new CANNON.Vec3(v.lat + (this.random() - 0.5) * 2, v.up + (crash ? 3.5 : 5.4), -(crash ? this.speed * 0.5 : v.fwd * toss));
    this.doll = DOLL_PARTS.map((part) => {
      const body = new CANNON.Body({
        mass: part.mass,
        material: this.materials.doll,
        shape: part.name === 'head' ? new CANNON.Sphere(part.half[0]) : new CANNON.Box(new CANNON.Vec3(...part.half)),
        position: new CANNON.Vec3(cx + part.offset[0], cy + part.offset[1], cz + part.offset[2]),
        collisionFilterGroup: GROUP.doll,
        collisionFilterMask: GROUP.static | GROUP.debris,
        angularDamping: 0.25,
        linearDamping: 0.02,
      });
      body.velocity.copy(vel);
      body.addEventListener('collide', () => {
        body.linearDamping = 0.35;
        body.angularDamping = 0.55;
      });
      this.world.addBody(body);
      return body;
    });
    // 体全体が重心まわりにそろって回り、手足はそれぞれ少し暴れる
    const spin = new CANNON.Vec3(-7, (this.random() - 0.5) * 4, (this.random() - 0.5) * 5);
    const com = new CANNON.Vec3();
    let total = 0;
    for (const part of DOLL_PARTS) {
      com.vadd(new CANNON.Vec3(...part.offset).scale(part.mass), com);
      total += part.mass;
    }
    com.scale(1 / total, com);
    this.doll.forEach((body, i) => {
      const r = new CANNON.Vec3(...DOLL_PARTS[i]!.offset).vsub(com);
      body.velocity.vadd(spin.cross(r).scale(0.5), body.velocity);
      body.angularVelocity.copy(spin);
      if (i > 0) {
        body.angularVelocity.x += Math.sin(i * 2.1) * 4;
        body.angularVelocity.z += Math.cos(i * 1.7) * 3;
      }
    });
    for (const joint of JOINTS) {
      const a = DOLL_PARTS[joint.parent]!.offset;
      const b = DOLL_PARTS[joint.child]!.offset;
      const axisB = new CANNON.Vec3(b[0] - joint.at[0], b[1] - joint.at[1], b[2] - joint.at[2]);
      axisB.normalize();
      // 親側の可動域の中心を前後に傾けて、肘と膝が逆には折れにくいようにする
      const tilt = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(1, 0, 0), joint.bend);
      this.world.addConstraint(
        new CANNON.ConeTwistConstraint(this.doll[joint.parent]!, this.doll[joint.child]!, {
          pivotA: new CANNON.Vec3(joint.at[0] - a[0], joint.at[1] - a[1], joint.at[2] - a[2]),
          pivotB: new CANNON.Vec3(joint.at[0] - b[0], joint.at[1] - b[1], joint.at[2] - b[2]),
          axisA: tilt.vmult(axisB),
          axisB,
          angle: joint.angle,
          twistAngle: joint.twist,
          maxForce: 1e4,
        }),
      );
    }
  }

  private spawnWreck(crash: boolean): void {
    const body = new CANNON.Body({
      mass: 7,
      material: this.materials.doll,
      shape: new CANNON.Box(new CANNON.Vec3(0.3, 0.42, 0.85)),
      position: new CANNON.Vec3(this.x, this.y + 0.55, -this.s),
      collisionFilterGroup: GROUP.debris,
      collisionFilterMask: GROUP.static | GROUP.debris,
      linearDamping: 0.15,
      angularDamping: 0.2,
    });
    if (crash) body.velocity.set((this.random() - 0.5) * 5, 7, this.speed * 0.2);
    // 電線で配達員だけ降りた場合、車体はそのままの勢いで飛び続ける
    else if (this.wireEject) body.velocity.set(this.vx, Math.max(3, this.vy), -this.speed * 0.9);
    else body.velocity.set(this.vx, 3, -this.speed * 0.62);
    body.angularVelocity.set((this.random() - 0.5) * 7, (this.random() - 0.5) * 7, (this.random() - 0.5) * 7);
    this.world.addBody(body);
    this.wreck = body;
  }

  private stepFlight(dt: number): void {
    this.flyTime += dt;
    const st = this.stage;
    const flyers: CANNON.Body[] = [];
    for (const p of this.pizzas) if (p) flyers.push(p);
    if (this.doll) flyers.push(this.doll[0]!);

    if (this.doll && !this.shocked && this.phase === 'flying') {
      const at = this.doll[0]!.position;
      const wire = this.touchedWire(at.x, at.y, -at.z);
      if (wire) this.startShock(wire);
    }

    const hazards = this.wreck ? [...flyers, this.wreck] : flyers;
    for (const prop of this.props) {
      const g = prop.gimmick;
      if (g.type !== 'barrel' || prop.used) continue;
      const hit = hazards.some(
        (body) => Math.hypot(body.position.x - g.x, -body.position.z - g.s) < 1.35 && body.position.y - baseHeight(st, -body.position.z) < 2.2,
      );
      if (hit) this.detonate(prop);
    }

    for (const body of flyers) {
      const s = -body.position.z;
      const height = body.position.y - baseHeight(st, s);
      for (const prop of this.props) {
        const g = prop.gimmick;
        const ds = s - g.s;
        if (Math.abs(ds) > 2.5 || g.type === 'ramp' || g.type === 'car' || g.type === 'barrel') continue;
        const dist = Math.hypot(body.position.x - g.x, ds);
        const ready = this.flyTime - (this.bounced.get(body) ?? -1) > 0.3;
        if (g.type === 'parasol' && dist < 1.7 && height > 1.6 && height < 2.8 && body.velocity.y < 0 && ready) {
          this.bounceBody(body, 9.5);
          prop.since = 0;
          this.trickOnce('PARASOL BOUNCE!');
          this.emitFx('bounce', 0.8, body.position.x, body.position.y, body.position.z);
        } else if (g.type === 'fountain' && dist < 2.4 && height < 1.1 && body.velocity.y < 0 && ready) {
          this.bounceBody(body, 7.5);
          prop.since = 0;
          this.trickOnce('FOUNTAIN SPLASH!');
          this.emitFx('splash', 0.7, body.position.x, body.position.y, body.position.z);
        } else if ((g.type === 'table' || g.type === 'soda') && !prop.used && dist < 1.5 && height < 1.6) {
          this.activate(prop, Math.abs(body.velocity.z) * 0.7);
          this.trickOnce(g.type === 'soda' ? 'SODA ROCKET!' : 'TERRACE SMASH!');
          this.emitFx(g.type === 'soda' ? 'fizz' : 'smash', 0.8, body.position.x, body.position.y, body.position.z);
        }
      }
    }

    for (const p of this.pizzas) {
      if (p && -p.position.z - this.bailS > 34) {
        this.trickOnce('AIRMAIL PIZZA!');
        break;
      }
    }
    if (this.doll && !this.riderOnRoof) {
      this.roofTime = this.isOnRoof(this.doll[0]!) ? this.roofTime + dt : 0;
      if (this.roofTime >= ROOF_RIDE_TIME) {
        this.riderOnRoof = true;
        this.trickOnce('ROOFTOP RIDER!');
      }
    }

    if (this.phase === 'flying' && this.flyTime > 1.4) {
      const still = this.pizzas.every((p) => !p || p.velocity.length() < 0.7);
      const dollStill = !this.doll || this.doll[0]!.velocity.length() < 1.5;
      // 屋根に乗ったところなら、成立するかどうか見届ける
      const roofPending = !this.riderOnRoof && this.roofTime > 0;
      if (this.shockTimer <= 0 && ((still && dollStill && !roofPending) || this.flyTime > 5.5)) this.phase = 'settled';
    }
  }

  private isOnRoof(body: CANNON.Body): boolean {
    const st = this.stage;
    const s = -body.position.z;
    const front = st.matS + HOUSE_FRONT - 0.4;
    return (
      s > front &&
      s < front + 7 &&
      Math.abs(body.position.x - st.matX) < 5.4 &&
      body.position.y - baseHeight(st, s) > 3.4 &&
      body.velocity.length() < 4
    );
  }

  private bounceBody(body: CANNON.Body, vy: number): void {
    this.bounced.set(body, this.flyTime);
    body.wakeUp();
    body.velocity.y = vy;
    body.velocity.x *= 0.7;
    body.velocity.z *= 0.8;
  }

  // ---- 物理ワールド ----

  private stepWorld(h: number): void {
    for (const prop of this.props) {
      prop.since += h;
      for (const part of prop.parts) {
        if (part.thrust > 0 && part.body) {
          part.thrust -= h;
          const up = part.body.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
          part.body.velocity.x += up.x * 30 * h;
          part.body.velocity.y += (Math.abs(up.y) * 26 + 8) * h;
          part.body.velocity.z += up.z * 30 * h;
        }
      }
    }
    this.stepShock(h);
    // 静的な物体しか無い間は物理を回さない
    if (this.world.bodies.length === this.staticCount) return;
    this.world.step(h);
    // 地面をすり抜けた箱は拾い上げる
    for (const p of this.pizzas) {
      if (!p) continue;
      const floor = baseHeight(this.stage, -p.position.z);
      if (p.position.y < floor - 0.4) {
        p.position.y = floor + 0.2;
        p.velocity.y = 0;
      }
    }
  }

  private setupMaterials(): void {
    const m = this.materials;
    const add = (a: CANNON.Material, b: CANNON.Material, friction: number, restitution: number) =>
      this.world.addContactMaterial(new CANNON.ContactMaterial(a, b, { friction, restitution }));
    add(m.ground, m.pizza, 0.65, 0.18);
    add(m.pizza, m.pizza, 0.3, 0.05);
    add(m.ground, m.doll, 0.6, 0.25);
    add(m.doll, m.doll, 0.4, 0.3);
  }

  private addStatic(half: [number, number, number], pos: [number, number, number], pitch = 0): void {
    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      material: this.materials.ground,
      shape: new CANNON.Box(new CANNON.Vec3(...half)),
      position: new CANNON.Vec3(...pos),
      collisionFilterGroup: GROUP.static,
      collisionFilterMask: GROUP.pizza | GROUP.doll | GROUP.debris,
    });
    body.quaternion.setFromEuler(pitch, 0, 0);
    this.world.addBody(body);
  }

  private buildStatic(): void {
    const st = this.stage;
    const p = st.profile;
    for (let i = 1; i < p.length; i++) {
      const [s0, y0] = p[i - 1]!;
      const [s1, y1] = p[i]!;
      const angle = Math.atan2(y1 - y0, s1 - s0);
      const len = Math.hypot(s1 - s0, y1 - y0);
      const midS = (s0 + s1) / 2;
      const midY = (y0 + y1) / 2;
      // 上面が路面に一致するように法線方向へ 1m 沈める
      this.addStatic([14, 1, len / 2 + 0.02], [0, midY - Math.cos(angle), -(midS + Math.sin(angle))], angle);
      // 一段高い歩道
      for (const side of [-1, 1]) this.addStatic([1.8, 1, len / 2 + 0.02], [side * 7.8, midY + CURB_HEIGHT - Math.cos(angle), -(midS + Math.sin(angle))], angle);
    }
    // 両側の建物の壁
    const end = st.matS + 30;
    for (const side of [-1, 1]) this.addStatic([1, 45, (end + 30) / 2], [side * 9.6, 25, -(end - 30) / 2]);
    // 駐車車両
    for (const g of st.gimmicks) {
      if (g.type === 'car') this.addStatic([1.0, 0.7, 2.1], [g.x, baseHeight(st, g.s) + 0.7, -g.s]);
    }
    // ゴールの家と屋根
    const base = baseHeight(st, st.matS);
    const front = st.matS + HOUSE_FRONT;
    this.addStatic([5, HOUSE_HEIGHT / 2, 3], [st.matX, base + HOUSE_HEIGHT / 2, -(front + 3)]);
    const pitch = 0.38;
    const half = 3.4 / Math.cos(pitch);
    for (const dir of [1, -1]) {
      this.addStatic([5.4, 0.15, half / 2 + 0.05], [st.matX, base + HOUSE_HEIGHT + Math.tan(pitch) * 1.7, -(front + 3 - dir * 1.7)], dir * pitch);
    }
    this.staticCount = this.world.bodies.length;
  }

  private makePizza(pos: { x: number; y: number; z: number }): CANNON.Body {
    const body = new CANNON.Body({
      mass: 0.6,
      material: this.materials.pizza,
      shape: new CANNON.Box(new CANNON.Vec3(BOX_W / 2, BOX_H / 2 - 0.004, BOX_W / 2)),
      position: new CANNON.Vec3(Math.max(-BOX_LIMIT, Math.min(BOX_LIMIT, pos.x)), pos.y, pos.z),
      collisionFilterGroup: GROUP.pizza,
      collisionFilterMask: GROUP.static | GROUP.pizza | GROUP.debris,
      linearDamping: 0.01,
      angularDamping: 0.25,
      sleepSpeedLimit: 0.3,
      sleepTimeLimit: 0.4,
    });
    body.addEventListener('collide', (e: { body: CANNON.Body }) => {
      if (e.body.type === CANNON.Body.STATIC) body.linearDamping = 0.42;
    });
    this.world.addBody(body);
    return body;
  }

  private layoutParts(g: Gimmick): PropPart[] {
    const y = baseHeight(this.stage, g.s);
    const part = (kind: PartKind, dx: number, dy: number, ds: number): PropPart => ({
      kind,
      home: { x: g.x + dx, y: y + dy, z: -(g.s + ds) },
      body: null,
      thrust: 0,
    });
    if (g.type === 'table') return [part('table', 0, 0.45, 0), part('chair', -1.0, 0.42, 0.1), part('chair', 1.0, 0.42, -0.1)];
    if (g.type === 'soda') {
      const parts = [part('crate', 0, 0.28, 0)];
      for (let i = 0; i < 6; i++) parts.push(part('bottle', ((i % 3) - 1) * 0.42, 0.92, i < 3 ? -0.22 : 0.22));
      return parts;
    }
    // 台車の上のドラム缶3本とプロパンボンベ
    if (g.type === 'barrel') {
      return [part('cart', 0, 0.2, 0), part('drum', -0.6, 0.76, 0), part('drum', 0.18, 0.76, 0), part('drum', -0.21, 1.7, 0), part('gas', 0.74, 1.0, 0.05)];
    }
    return [];
  }

  private activate(prop: Prop, speed: number): void {
    prop.used = true;
    prop.since = 0;
    for (const part of prop.parts) {
      const half: [number, number, number] =
        part.kind === 'table' ? [0.55, 0.45, 0.55] : part.kind === 'chair' ? [0.28, 0.42, 0.28] : part.kind === 'crate' ? [0.65, 0.26, 0.45] : [0.13, 0.36, 0.13];
      const body = new CANNON.Body({
        mass: part.kind === 'bottle' ? 0.3 : 1.2,
        material: this.materials.doll,
        shape: new CANNON.Box(new CANNON.Vec3(...half)),
        position: new CANNON.Vec3(part.home.x, part.home.y + 0.05, part.home.z),
        collisionFilterGroup: GROUP.debris,
        collisionFilterMask: GROUP.static | GROUP.pizza | GROUP.doll,
        linearDamping: 0.08,
        angularDamping: 0.1,
      });
      const side = Math.sign(part.home.x - this.x) || (this.random() < 0.5 ? -1 : 1);
      body.velocity.set(side * (2 + this.random() * 5), 6 + this.random() * 6, -speed * (0.7 + this.random() * 0.6));
      body.angularVelocity.set((this.random() - 0.5) * 14, (this.random() - 0.5) * 14, (this.random() - 0.5) * 14);
      if (part.kind === 'bottle') {
        part.thrust = 0.5 + this.random() * 0.6;
        body.angularVelocity.scale(0.35, body.angularVelocity);
      }
      this.world.addBody(body);
      part.body = body;
    }
  }
}
