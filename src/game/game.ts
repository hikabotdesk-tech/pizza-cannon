/** ゲーム全体の進行と、シミュレーション結果の描画への反映 */
import * as THREE from 'three';
import { GameAudio, type SfxName } from '../audio/audio.ts';
import { judge, pickReview } from '../core/scoring.ts';
import { HOUSE_FRONT, STAGES, STEER_LIMIT, baseHeight, getStage, groundHeight, type Stage, type Theme } from '../core/stages.ts';
import { browserStore, loadSave, mergeRecord, mergeSaves, parseSave, totalScore, writeSave, type SaveData } from '../core/storage.ts';
import { ARREST_HITSTOP, ARREST_TIME, ArrestFx } from '../render/arrest.ts';
import { CameraRig, FPS_EYE, isPartVisible } from '../render/camera.ts';
import { FIRED_FAIL_AT, FIRED_TIME, FiredFx } from '../render/fired.ts';
import { buildLevel, type LevelView } from '../render/level.ts';
import { createPizzaBoxes, createRiderParts, createScooter, ridingPose } from '../render/models.ts';
import { Particles } from '../render/particles.ts';
import { ShockFx } from '../render/shock.ts';
import { skyTexture } from '../render/textures.ts';
import { yt } from '../sdk/ytPlayables.ts';
import { steerAround } from '../sim/autopilot.ts';
import { DOLL_PARTS, Sim, type Input, type SimEvent } from '../sim/sim.ts';
import { BOX_COUNT, BOX_H, BOX_W, RACK_Y, RACK_Z, towerOffset } from '../sim/tower.ts';
import { Controls } from '../ui/input.ts';
import { UI } from '../ui/ui.ts';
import { RideCues } from './cues.ts';

/** リザルトが出てから Space / Enter のリトライを受け付けるまでの秒数(連打の誤爆防止) */
const RETRY_COOLDOWN = 0.35;

const TRICK_SOUND: Record<string, SfxName> = {
  'PARASOL BOUNCE!': 'bounce',
  'SODA ROCKET!': 'fizz',
  'FOUNTAIN SPLASH!': 'splash',
  'TERRACE SMASH!': 'smash',
  'CAR HOP!': 'bounce',
};

/** 世界観ごとの霞の色と濃さ */
const FOG: Record<Theme, [number, number]> = { city: [0xc9c6bd, 0.0058], shrine: [0xc6d6cc, 0.0062], castle: [0xd8c8ae, 0.0048] };

const PED_VOICE = { cheer: 'voiceCheer', smell: 'voiceSmell', watchout: 'voiceWatchout' } as const;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly rig = new CameraRig();
  private readonly sun = new THREE.DirectionalLight(0xffdfb4, 3.1);
  private readonly skies: Record<Theme, THREE.Texture> = { city: skyTexture('city'), shrine: skyTexture('shrine'), castle: skyTexture('castle') };
  /** 空から作る環境マップ(金属・塗装・ガラスの映り込み) */
  private readonly environments = {} as Record<Theme, THREE.Texture>;
  private readonly scooter = createScooter();
  private readonly rider = createRiderParts();
  private readonly boxes = createPizzaBoxes(BOX_COUNT);
  private readonly particles = new Particles();
  private readonly shockFx: ShockFx;
  private readonly arrestFx = new ArrestFx();
  private readonly firedFx = new FiredFx();
  private readonly marker = new THREE.Group();
  private readonly markerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false, toneMapped: false, fog: false });
  private readonly speedLines: THREE.LineSegments;
  private readonly speedMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
  private readonly audio = new GameAudio();
  private readonly cues = new RideCues();
  private readonly ui: UI;
  private readonly controls: Controls;
  private readonly store = browserStore();
  private save: SaveData;

  private stage: Stage = STAGES[0]!;
  private level: LevelView | null = null;
  private sim!: Sim;
  private mode: 'title' | 'play' | 'result' = 'title';
  private seed = 1;
  private time = 0;
  private bailClock = 0;
  /** 逮捕からの実時間 */
  private arrestClock = 0;
  /** クビになってからの実時間 */
  private firedClock = 0;
  private failPlayed = false;
  /** 直近の「ピザ落下！」の時刻(立て続けに落ちても連発しない) */
  private lastOops = 0;
  private settleClock = 0;
  private resultClock = 0;
  private hitStop = 0;
  private recTime = 0;
  private rec = false;
  private paused = false;
  private platformPaused = false;
  private wasBoosting = false;
  private celebrate = false;
  /** 体の傾きと沈み込み(描画だけの演出) */
  private riderRoll = 0;
  private riderBob = 0;
  private riderBobV = 0;
  private prevVy = 0;
  private wreckBlown = false;
  private wreckSmoke = 0;
  private screamed = false;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    // PCFSoftShadowMap は three r187 で廃止されたので、PCF + radius で縁をぼかす
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.save = loadSave(this.store);
    this.ui = new UI(
      uiRoot,
      {
        start: (id) => this.start(id),
        retry: () => this.retry(),
        next: () => this.start((this.stage.id % STAGES.length) + 1),
        home: () => this.home(),
        toggleMute: () => this.toggleMute(),
        toggleRec: () => this.toggleRec(),
      },
      () => this.save,
    );
    this.controls = new Controls(canvas, uiRoot, {
      confirm: () => {
        if (this.mode === 'title') this.start(this.ui.selected);
        else if (this.mode === 'result' && this.resultClock >= RETRY_COOLDOWN) this.retry();
      },
      retry: () => this.retry(),
      mute: () => this.toggleMute(),
      rec: () => this.toggleRec(),
      home: () => this.home(),
      select: (id) => {
        if (this.mode !== 'title') return;
        this.ui.selected = id;
        this.home();
      },
      gesture: () => this.audio.unlock(),
      position: () => this.sim.x,
    });
    canvas.addEventListener('click', () => {
      if (this.mode === 'title') this.start(this.ui.selected);
    });

    this.shockFx = new ShockFx(this.rider);
    this.setupScene();
    this.speedLines = this.createSpeedLines();
    this.home();

    yt.onAudioEnabledChange((enabled) => this.audio.setPlatformEnabled(enabled));
    this.audio.setPlatformEnabled(yt.isAudioEnabled());
    // SDK の一時停止とタブ非表示のどちらかが有効な間は止める
    yt.onPause(() => {
      this.platformPaused = true;
      this.updatePaused();
    });
    yt.onResume(() => {
      this.platformPaused = false;
      this.updatePaused();
    });
    document.addEventListener('visibilitychange', () => this.updatePaused());
    void yt.loadData().then((raw) => {
      if (!raw) return;
      this.save = mergeSaves(this.save, parseSave(raw));
      writeSave(this.store, this.save);
      if (this.mode === 'title') this.ui.showTitle();
    });
  }

  // ---- セットアップ ----

  private setupScene(): void {
    const scene = this.scene;
    scene.add(new THREE.HemisphereLight(0xc4d8f2, 0x6e5a46, 0.9));
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    for (const theme of Object.keys(this.skies) as Theme[]) this.environments[theme] = pmrem.fromEquirectangular(this.skies[theme]).texture;
    pmrem.dispose();
    scene.environmentIntensity = 0.75;
    const sun = this.sun;
    sun.castShadow = true;
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    sun.shadow.mapSize.setScalar(small || isTouchDevice() ? 1024 : 2048);
    const c = sun.shadow.camera;
    c.left = c.bottom = -28;
    c.right = c.top = 28;
    c.near = 1;
    c.far = 110;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2.5;
    scene.add(sun, sun.target);

    this.scooter.root.rotation.order = 'YXZ';
    scene.add(this.scooter.root, this.particles.group, this.shockFx.group, this.arrestFx.group, this.firedFx.group, this.rig.camera, ...this.boxes);

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.15, 32), this.markerMat);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.25, 16), this.markerMat);
    ring.rotation.x = dot.rotation.x = -Math.PI / 2;
    const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.6, 4), this.markerMat);
    chevron.rotation.x = Math.PI;
    chevron.position.y = 1.5;
    ring.renderOrder = dot.renderOrder = chevron.renderOrder = 10;
    this.marker.add(ring, dot, chevron);
    scene.add(this.marker);
  }

  private createSpeedLines(): THREE.LineSegments {
    const n = 46;
    const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const r = 2.2 + Math.random() * 2.4;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r * 0.8;
      const z = -3 - Math.random() * 6;
      pos.set([x, y, z, x * 1.04, y * 1.04, z + 1.2 + Math.random()], i * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(geometry, this.speedMat);
    lines.frustumCulled = false;
    this.rig.camera.add(lines);
    return lines;
  }

  resize(width: number, height: number): void {
    // タッチ端末は描画解像度を抑えて 60fps を保つ
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchDevice() ? 1.5 : 2));
    this.renderer.setSize(width, height, false);
    this.rig.resize(width, height);
  }

  // ---- 進行 ----

  private loadStage(stage: Stage): void {
    if (this.level && this.stage.id === stage.id) return;
    this.level?.dispose();
    this.stage = stage;
    this.level = buildLevel(stage);
    this.scene.add(this.level.group);
    this.scene.background = this.skies[stage.theme];
    this.scene.environment = this.environments[stage.theme];
    this.scene.fog = new THREE.FogExp2(...FOG[stage.theme]);
    this.particles.floorAt = (z) => baseHeight(stage, -z);
  }

  /** 物理ワールドを作り直すだけで即リスタート(メッシュは使い回す) */
  private newRun(): void {
    this.sim = new Sim(this.stage, this.seed++);
    this.particles.clear();
    this.shockFx.clear();
    this.arrestFx.clear();
    this.firedFx.clear();
    this.firedClock = 0;
    this.failPlayed = false;
    this.lastOops = -1;
    this.audio.stopSiren();
    this.cues.reset();
    this.arrestClock = 0;
    this.bailClock = 0;
    this.settleClock = 0;
    this.hitStop = 0;
    this.celebrate = false;
    this.riderRoll = this.riderBob = this.riderBobV = this.prevVy = 0;
    this.wreckBlown = false;
    this.wreckSmoke = 0;
    this.screamed = false;
    for (const part of this.rider) this.scooter.root.add(part);
    ridingPose(this.rider);
    this.scooter.front.rotation.y = 0;
    this.controls?.release();
    this.rig.snap();
  }

  private start(stageId: number): void {
    this.audio.unlock();
    this.audio.play('click');
    this.ui.selected = stageId;
    this.loadStage(getStage(stageId));
    this.mode = 'play';
    this.newRun();
    this.ui.showPlay(this.stage);
  }

  private retry(): void {
    if (this.mode === 'title') return;
    this.start(this.stage.id);
  }

  private home(): void {
    this.mode = 'title';
    this.loadStage(getStage(this.ui.selected));
    this.newRun();
    this.audio.engine(0, false);
    this.ui.showTitle();
  }

  private toggleMute(): void {
    this.audio.unlock();
    this.audio.setUserMuted(!this.audio.muted);
    this.ui.setMuted(this.audio.muted);
  }

  private toggleRec(): void {
    this.rec = !this.rec;
    this.recTime = 0;
    this.ui.setRec(this.rec);
  }

  /** 走行中はカメラに被る自分の体と箱を隠して運転席を見せる。それ以外は必ず全部戻す */
  private applyView(): void {
    const sim = this.sim;
    const riding = sim.phase === 'riding';
    for (let i = 0; i < this.rider.length; i++) this.rider[i]!.visible = isPartVisible(sim.phase, DOLL_PARTS[i]!.name);
    const eye = this.rig.camera.aspect < 0.9 ? FPS_EYE.portrait : FPS_EYE.landscape;
    for (let i = 0; i < BOX_COUNT; i++) {
      // 荷台の箱が揺れて目の前まで来たときだけ消す(後ろにある箱は影のために残す)
      const front = RACK_Z + towerOffset(sim.tower, i).z - BOX_W * 0.42;
      this.boxes[i]!.visible = !(riding && !sim.pizzas[i] && front < eye.z + 0.15);
    }
    this.scooter.cockpit.visible = riding;
    this.scooter.needle.rotation.y = 2.3 - Math.min(1, sim.speed / 33) * 4.6;
  }

  private updatePaused(): void {
    const paused = this.platformPaused || document.hidden;
    this.paused = paused;
    this.controls.release();
    this.audio.setPaused(paused);
    this.ui.setPaused(paused);
  }

  // ---- 毎フレーム ----

  frame(realDt: number): void {
    if (this.paused) return;
    const dt = Math.min(0.05, Math.max(0, realDt));
    this.time += dt;
    if (this.rec) this.ui.setRecTime((this.recTime += dt));

    const sim = this.sim;
    const playing = this.mode !== 'title';
    let scale = 1;
    if (sim.arrested) {
      this.arrestClock += dt;
      if (this.arrestClock < ARREST_HITSTOP) scale = 0.02;
    } else if (sim.fired) {
      this.firedClock += dt;
      if (this.firedClock < ARREST_HITSTOP) scale = 0.02;
      if (playing && !this.failPlayed && this.firedClock >= FIRED_FAIL_AT) {
        this.failPlayed = true;
        this.audio.play('fail');
      }
    } else if (playing && sim.phase !== 'riding') {
      this.bailClock += dt;
      // ヒットストップ → スローモーション → 少しずつ等速へ
      if (this.bailClock < 0.11) scale = 0.02;
      else if (this.bailClock < 1.3) scale = 0.3;
      else scale = Math.min(1, 0.3 + (this.bailClock - 1.3) * 0.9);
    }
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      scale = Math.min(scale, 0.12);
    }
    const simDt = dt * scale;

    if (this.mode === 'title') {
      // デモ走行(タイミングよく CANNON も披露)
      const landing = sim.phase === 'riding' && sim.remaining < 60 ? sim.predictLanding() : null;
      const bail = landing !== null && !landing.over && landing.s >= this.stage.matS - 0.5;
      sim.step(simDt, { steer: steerAround(sim), boost: false, bail });
    } else {
      sim.step(simDt, this.input());
    }
    for (const event of sim.drainEvents()) this.handleEvent(event, playing);

    this.syncMeshes(simDt);
    this.updateWreck(simDt, playing);
    this.shockFx.update(sim, simDt, this.particles);
    this.arrestFx.update(sim, this.arrestClock, simDt, this.particles);
    this.firedFx.update(sim, this.firedClock, simDt, this.particles);
    this.level!.update(sim, this.time, simDt, this.particles, this.celebrate);
    this.particles.update(simDt);

    const camMode = this.mode === 'title' ? 'title' : this.mode === 'result' ? 'result' : sim.phase === 'riding' ? 'ride' : sim.arrested ? 'arrest' : sim.fired ? 'fired' : 'bail';
    this.rig.update(camMode, sim, dt, this.time, this.scooter.root);
    this.applyView();
    this.updateEffects(playing);

    if (this.mode === 'result') this.resultClock += dt;
    if (this.mode === 'play' && sim.phase === 'settled') {
      this.settleClock += dt;
      if (this.settleClock > 0.55) this.finish();
    }
    // 連行し終えたらリザルト
    if (this.mode === 'play' && sim.arrested && this.arrestClock >= ARREST_TIME) this.finish();
    if (this.mode === 'play' && sim.fired && this.firedClock >= FIRED_TIME) this.finish();
    if (this.mode === 'title' && (this.arrestClock > ARREST_TIME + 1 || this.firedClock > FIRED_TIME + 1)) this.newRun();
    if (this.mode === 'title' && sim.phase === 'settled') {
      this.settleClock += dt;
      if (this.settleClock > 2) this.newRun();
    }

    this.renderer.render(this.scene, this.rig.camera);
  }

  /** 走行中の操作。指で位置を指定していればそれを優先する */
  private input(): Input {
    const bail = this.controls.takeBail();
    return { steer: this.controls.steer, boost: this.controls.boost, bail, targetX: this.controls.targetX(this.sim.x) };
  }

  private handleEvent(event: SimEvent, playing: boolean): void {
    switch (event.type) {
      case 'trick':
        if (!playing || this.sim.phase === 'arrested' || this.sim.phase === 'fired') return;
        this.ui.stamp(event.name);
        this.audio.play('stamp');
        if (TRICK_SOUND[event.name]) this.audio.play(TRICK_SOUND[event.name]!);
        if (TRICK_SOUND[event.name] === 'bounce') this.cues.holdJump(this.time);
        if (this.sim.phase === 'riding') this.hitStop = 0.07;
        break;
      case 'bail':
        this.rig.startBail(this.sim.x);
        for (const part of this.rider) this.scene.add(part);
        this.particles.flyPizzas(event.crash ? 5 : 3, this.sim.x, this.sim.y + 1.9, -this.sim.s + 0.6, event.crash ? this.sim.speed * 0.2 : -this.sim.speed);
        if (!playing) return;
        this.audio.engine(0, false);
        for (const name of this.cues.launch(event.crash, this.sim.wireEject)) this.audio.play(name);
        this.rig.addShake(event.crash ? 0.65 : 0.3);
        if (event.crash) this.ui.stamp('CRASH!');
        break;
      case 'curb':
        this.riderBobV += 0.7;
        this.rig.thump(0.45);
        if (!playing) return;
        this.rig.addShake(0.18);
        this.audio.play('curb');
        break;
      case 'arrest':
        this.rig.startArrest();
        this.arrestFx.begin(this.rider);
        this.particles.flyPizzas(5, event.x, event.y + 1.8, event.z + 0.4, -6);
        this.particles.sauce(event.x, event.y + 1, event.z - 0.5);
        if (!playing) return;
        this.ui.setBusted(true);
        this.ui.stamp('BUSTED!', undefined, true);
        this.audio.engine(0, false);
        this.audio.play('crash');
        this.audio.play('voiceOuch');
        this.audio.siren();
        this.rig.addShake(0.85);
        break;
      case 'fired':
        this.rig.startFired();
        this.firedFx.begin(this.rider);
        if (!playing) return;
        this.ui.setFired(true);
        this.ui.stamp('FIRED!', undefined, true);
        this.audio.engine(0, false);
        this.audio.play('voiceFired');
        this.rig.addShake(0.6);
        break;
      case 'pedVoice':
        if (playing) this.audio.play(PED_VOICE[event.kind]);
        break;
      case 'boxLost':
        this.particles.flyPizzas(1, this.sim.x, this.sim.y + 2, -this.sim.s + 0.9, -this.sim.speed * 0.8);
        if (!playing || this.time - this.lastOops < 0.5) return;
        this.lastOops = this.time;
        this.ui.stamp('OOPS!');
        this.audio.play('lose');
        break;
      case 'fx': {
        const { x, y, z, power } = event;
        const p = this.particles;
        if (event.kind === 'explode') {
          p.megaExplode(x, y, z);
          // 沿道の全員が飛び上がる
          this.level!.startle(x, z, 70);
          if (playing) {
            this.rig.addShake(0.85);
            this.hitStop = 0.12;
            this.audio.play('explode');
            this.playScream();
          }
        } else if (event.kind === 'shock') {
          p.zap(x, y, z, 60);
          this.level!.startle(x, z, 30);
          if (playing) {
            this.rig.addShake(0.4);
            this.hitStop = 0.1;
            this.audio.play('shock');
          }
        } else if (event.kind === 'splash') p.splash(x, y, z, power);
        else if (event.kind === 'sauce') {
          p.sauce(x, y, z);
        } else if (event.kind === 'smash' || event.kind === 'crash') {
          p.splinters(x, y, z);
          // 車への激突はこのあと壊れたスクーターが爆発する
          this.level!.startle(x, z, 16);
        } else if (event.kind === 'fizz') {
          p.splash(x, y, z, 0.6 * power);
          // 炭酸ケースは爆発。走り抜ける視界を塞がないよう少し先で小さめに
          this.explode(x, y + 0.4, z - 7, 0.8 * power, playing);
        } else {
          for (let i = 0; i < 12 * power; i++) p.smoke(x + (Math.random() - 0.5), y - 0.5, z, 0.3);
          if (event.kind === 'impact') {
            this.riderBobV += power * 1.5;
            this.rig.thump(power);
            if (power > 0.55) p.flyPizzas(2, x, y + 1.4, z + 0.9, -this.sim.speed);
          }
        }
        if (playing && (event.kind === 'impact' || event.kind === 'crash' || event.kind === 'smash')) {
          this.rig.addShake(0.35 * power);
          if (event.kind === 'impact') this.audio.play('impact');
        }
        break;
      }
    }
  }

  private playScream(): void {
    if (this.screamed) return;
    this.screamed = true;
    this.audio.play('voiceScream');
  }

  private explode(x: number, y: number, z: number, scale: number, playing: boolean): void {
    this.particles.explode(x, y, z, scale);
    this.level!.startle(x, z, 22);
    if (playing) this.rig.addShake(0.3 * scale);
  }

  /** 吹き飛んだスクーターは地面に叩きつけられた瞬間に爆発して燃える */
  private updateWreck(dt: number, playing: boolean): void {
    const { sim } = this;
    // 逮捕で倒れただけのスクーターは燃えない
    if (!sim.wreck || sim.arrested || dt <= 0) return;
    const p = sim.wreck.position;
    if (!this.wreckBlown) {
      const low = p.y - groundHeight(this.stage, -p.z, p.x) < 1.15;
      // 電線で配達員だけ降りた車体は、前へ飛び続けて地面に落ちてから爆発する
      if (sim.flyTime < (sim.crashed ? 0.06 : 0.2) || (!low && !sim.crashed && sim.flyTime < (sim.wireEject ? 1.6 : 0.5))) return;
      this.wreckBlown = true;
      this.explode(p.x, p.y + 0.3, p.z, sim.crashed ? 1.3 : 1, playing);
      if (playing) {
        if (!sim.crashed) this.audio.play('crash');
        this.playScream();
      }
      return;
    }
    this.wreckSmoke += dt;
    if (this.wreckSmoke > 0.09 && sim.flyTime < 6) {
      this.wreckSmoke = 0;
      this.particles.smolder(p.x, p.y, p.z);
    }
  }

  /** 走行中の体の動き: コーナーで内側へ傾き、段差で肩と頭が揺れる */
  private animateRider(dt: number): void {
    const { sim } = this;
    this.riderRoll += (-sim.vx * 0.022 - this.riderRoll) * Math.min(1, dt * 8);
    this.riderBobV += Math.max(0, Math.min(1.5, sim.vy - this.prevVy)) * 0.12;
    this.prevVy = sim.vy;
    this.riderBobV += (-190 * this.riderBob - 13 * this.riderBobV) * dt;
    this.riderBob = Math.max(-0.05, Math.min(0.11, this.riderBob + this.riderBobV * dt));
    const rumble = sim.onGround ? Math.sin(this.time * 31) * Math.sin(this.time * 17) * 0.006 * Math.min(1, sim.speed / 18) : 0;
    ridingPose(this.rider, { roll: this.riderRoll, bob: this.riderBob + rumble, steer: this.scooter.front.rotation.y });
  }

  private syncMeshes(dt: number): void {
    const sim = this.sim;
    const root = this.scooter.root;
    if (sim.wreck) {
      const q = sim.wreck.quaternion;
      root.quaternion.set(q.x, q.y, q.z, q.w);
      const p = sim.wreck.position;
      root.position.set(0, -0.55, 0).applyQuaternion(root.quaternion);
      root.position.x += p.x;
      root.position.y += p.y;
      root.position.z += p.z;
    } else {
      // スライダー操作中はキー入力が無いので、実際の横速度からハンドルの切れ角を出す
      const steer = this.mode === 'title' ? steerAround(sim) : this.controls.steer || Math.max(-1, Math.min(1, sim.vx / 9.5));
      root.position.set(sim.x, sim.y, -sim.s);
      const pitch = Math.atan2(sim.vy, Math.max(8, sim.speed)) * (sim.onGround ? 1 : 0.6);
      // クビで停めたスクーターは少し傾けて置く
      const lean = sim.fireSpot ? sim.fireSpot.side * 0.14 : -sim.vx * 0.032;
      root.rotation.set(pitch, -Math.atan2(sim.vx, Math.max(1e-6, sim.speed)) * 0.55, lean);
      // 一人称ではハンドルを大きめに切って、手元の動きを見せる
      this.scooter.front.rotation.y += (-steer * 0.38 - this.scooter.front.rotation.y) * 0.3;
      for (const wheel of this.scooter.wheels) wheel.rotation.x -= (sim.speed * dt) / 0.32;
      if (dt > 0) this.animateRider(dt);
      if (dt > 0 && this.mode !== 'title') {
        if (sim.boosting) this.particles.flame(sim.x + 0.31, sim.y + 0.38, -sim.s + 1.3, sim.speed);
        else if (sim.onGround && Math.abs(sim.vx) > 6 && Math.random() < 0.7) this.particles.smoke(sim.x, sim.y + 0.1, -sim.s + 0.75);
      }
    }
    root.updateMatrixWorld();

    if (sim.doll) {
      for (let i = 0; i < this.rider.length; i++) {
        const body = sim.doll[i]!;
        const part = this.rider[i]!;
        part.position.set(body.position.x, body.position.y, body.position.z);
        part.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
      }
    }

    const tower = sim.tower;
    for (let i = 0; i < BOX_COUNT; i++) {
      const mesh = this.boxes[i]!;
      const body = sim.pizzas[i];
      if (body) {
        mesh.position.set(body.position.x, body.position.y, body.position.z);
        mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
      } else {
        const off = towerOffset(tower, i);
        mesh.position.set(off.x, RACK_Y + i * (BOX_H + tower.gap), RACK_Z + off.z).applyMatrix4(root.matrixWorld);
        mesh.quaternion.setFromEuler(_euler.set(tower.dz[i]! * 1.2, Math.sin(i * 2.3) * 0.06, -tower.dx[i]! * 1.2));
        mesh.quaternion.premultiply(root.quaternion);
      }
    }
  }

  private updateEffects(playing: boolean): void {
    const sim = this.sim;
    const riding = playing && sim.phase === 'riding';

    // 太陽の影は主役の周りだけ
    const focus = sim.doll?.[0]?.position;
    const fx = focus ? focus.x : sim.x;
    const fy = focus ? focus.y : sim.y;
    const fz = focus ? focus.z - 4 : -sim.s - 10;
    this.sun.target.position.set(fx, fy, fz);
    this.sun.position.set(fx - 22, fy + 30, fz + 9);

    const fp = this.rig.firstPerson;
    this.ui.setFirstPerson(fp);
    const speedK = riding ? Math.max(0, (sim.speed - 12) / 13) : 0;
    this.speedMat.opacity = Math.min(0.7, speedK * (sim.boosting ? 0.8 : 0.34));
    // 画面の外周を長く流れる線にする
    this.speedLines.scale.set(this.rig.camera.aspect < 0.9 ? 0.85 : 1.5, 1.35, 1.5);
    this.speedLines.visible = this.speedMat.opacity > 0.02;
    this.speedLines.position.z = (this.time * 14) % 2.4;

    let hot = false;
    const showMarker = riding && sim.remaining < 75;
    this.marker.visible = showMarker;
    if (showMarker) {
      const land = sim.predictLanding();
      const zone = land.zone;
      hot = zone === 'bullseye' || zone === 'delivered';
      this.markerMat.color.set(zone === 'bullseye' ? 0xff2d55 : zone === 'delivered' ? 0x2ee66b : zone === 'close' ? 0xffd60a : 0xffffff);
      this.marker.position.set(land.x, land.y + 0.12, -land.s);
      // 目線が低いので、遠いほど大きくして着地予想を見失わないようにする
      const far = Math.min(1.3, Math.max(0, land.s - sim.s) / 30);
      this.marker.scale.setScalar(1 + far + Math.sin(this.time * 12) * 0.08);
    }

    if (playing) {
      this.ui.setKnob(sim.x / STEER_LIMIT);
      this.ui.updateHud({
        remaining: sim.remaining,
        progress: Math.max(0, Math.min(1, sim.s / (this.stage.matS + HOUSE_FRONT))),
        speed: riding ? sim.speed : 0,
        boxes: sim.tower.count,
        boost: sim.boostMeter,
        phase: sim.phase,
        bailHot: hot,
      });
      this.audio.engine(riding ? sim.speed : 0, sim.boosting);
      if (riding && sim.boosting && !this.wasBoosting) this.audio.play('boost');
      for (const name of this.cues.update(this.time, riding, sim.onGround, sim.vy, hot)) this.audio.play(name);
    }
    this.wasBoosting = riding && sim.boosting;
  }

  private finish(): void {
    const sim = this.sim;
    this.mode = 'result';
    this.resultClock = 0;
    const result = judge({
      boxes: sim.landings(),
      tricks: sim.tricks,
      crashed: sim.crashed,
      riderOnRoof: sim.riderOnRoof,
      shocked: sim.shocked,
      arrested: sim.arrested,
      fired: sim.fired,
      time: sim.time,
      parTime: this.stage.parTime,
    });
    const merged = mergeRecord(this.save, this.stage.id, { ...result, time: sim.time });
    this.save = merged.data;
    writeSave(this.store, this.save);
    yt.saveData(JSON.stringify(this.save));
    yt.sendScore(totalScore(this.save));

    this.celebrate = result.success;
    this.ui.showResult({
      result,
      review: pickReview(result),
      stage: this.stage,
      time: sim.time,
      flightDistance: sim.flightDistance,
      tricks: sim.tricks,
      newBest: merged.newBest,
      bestScore: this.save[this.stage.id]!.score,
    });
    this.ui.stamp(result.headline, undefined, true);
    // クビの 'fail' は演出の中で鳴らし済み
    if (!result.fired) this.audio.play(result.success ? 'success' : 'fail');
    if (result.success) {
      const y = baseHeight(this.stage, this.stage.matS);
      for (const x of [-3, 0, 3]) this.particles.confetti(x, y + 1.5, -this.stage.matS, 90);
    }
  }
}

const _euler = new THREE.Euler();

function isTouchDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches;
}
