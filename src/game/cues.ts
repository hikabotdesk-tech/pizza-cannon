/** 走行中の状態の変化から、鳴らす効果音を決める(描画に依存しないのでNode上でもテスト可能) */
import type { SfxName } from '../audio/audio.ts';

/** これより勢いよく地面を離れたらジャンプ扱い(段差のガタつきは除く) */
const JUMP_VY = 3.5;
const JUMP_COOLDOWN = 0.6;
/** リングの境目で緑と白を行き来しても連発しないようにする */
const LOCKON_COOLDOWN = 0.6;

export class RideCues {
  private grounded = true;
  private hot = false;
  private jumpReadyAt = 0;
  private lockonReadyAt = 0;

  reset(): void {
    this.grounded = true;
    this.hot = false;
    this.jumpReadyAt = this.lockonReadyAt = 0;
  }

  /** パラソル跳ねのように専用のキュインが鳴るときは、ジャンプ音を重ねない */
  holdJump(now: number): void {
    this.jumpReadyAt = now + JUMP_COOLDOWN;
  }

  /** 毎フレーム、イベント処理の後に呼ぶ。hot はリングが緑/赤かどうか */
  update(now: number, riding: boolean, onGround: boolean, vy: number, hot: boolean): SfxName[] {
    const out: SfxName[] = [];
    if (riding) {
      if (this.grounded && !onGround && vy > JUMP_VY && now >= this.jumpReadyAt) {
        this.jumpReadyAt = now + JUMP_COOLDOWN;
        out.push('jump');
      }
      if (hot && !this.hot && now >= this.lockonReadyAt) {
        this.lockonReadyAt = now + LOCKON_COOLDOWN;
        out.push('lockon');
      }
    }
    this.grounded = onGround;
    this.hot = riding && hot;
    return out;
  }

  /** 配達員がスクーターを離れた瞬間の音。直前のフレームでリングが緑/赤なら激アツ版 */
  launch(crash: boolean, wireEject: boolean): SfxName[] {
    if (crash) return ['crash', 'eject'];
    // 電線に引っかかって降ろされたのは CANNON ではない
    if (wireEject) return ['eject'];
    return [this.hot ? 'cannonHot' : 'bail'];
  }
}
