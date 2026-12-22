import { defineConfig, type Plugin } from 'vite';

// `npm run build:playables` のときだけ YouTube Playables SDK を読み込むタグを差し込む。
// 通常ビルドは外部リクエストが一切ない完全自己完結の静的ファイルになる。
function playablesSdk(): Plugin {
  return {
    name: 'pizza-cannon-playables-sdk',
    transformIndexHtml: () => [
      { tag: 'script', attrs: { src: 'https://www.youtube.com/game_api/v1' }, injectTo: 'head-prepend' },
    ],
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'playables' ? [playablesSdk()] : [],
  preview: {
    allowedHosts: true,
  },
  build: {
    // Playables 版は別の場所へ出し、公開用の dist/ に YouTube SDK が混ざらないようにする
    outDir: mode === 'playables' ? 'dist-playables' : 'dist',
    target: 'es2022',
    assetsInlineLimit: 8192,
    chunkSizeWarningLimit: 900,
  },
}));
