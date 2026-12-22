import './style.css';
import { Game } from './game/game.ts';
import { yt } from './sdk/ytPlayables.ts';
import { followPlayablesLanguage, getLang } from './core/i18n.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const uiRoot = document.querySelector<HTMLElement>('#ui')!;

function boot(): void {
  let game: Game;
  try {
    game = new Game(canvas, uiRoot);
  } catch (error) {
    console.error(error);
    uiRoot.innerHTML =
      getLang() === 'en'
        ? '<div class="fatal">Could not start 3D rendering (WebGL).<br />Please reload the page or try a different browser.</div>'
        : '<div class="fatal">3D描画(WebGL)を開始できませんでした。<br />ブラウザを更新するか、別のブラウザでお試しください。</div>';
    return;
  }

  // 手動指定が無ければ Playables 環境の言語に追従
  void followPlayablesLanguage();

  const resize = () => game.resize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight));
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let frames = 0;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    game.frame((now - last) / 1000);
    last = now;
    // 最初の描画とタイトルの操作受付を YouTube Playables に通知
    frames++;
    if (frames === 1) yt.firstFrameReady();
    else if (frames === 2) yt.gameReady();
  };
  requestAnimationFrame(loop);

  if (import.meta.env.DEV) (window as unknown as { pizza: Game }).pizza = game;
}

boot();
