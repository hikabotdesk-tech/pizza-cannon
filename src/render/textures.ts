/** すべて Canvas で生成するテクスチャ(外部画像ゼロ) */
import * as THREE from 'three';
import { ZONE_RADIUS } from '../core/scoring.ts';
import type { Theme } from '../core/stages.ts';

type Ctx = CanvasRenderingContext2D;

function makeCanvas(w: number, h: number, draw: (c: Ctx) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  return canvas;
}

function toTexture(canvas: HTMLCanvasElement, color = true, repeat = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function canvasTexture(w: number, h: number, draw: (c: Ctx) => void, repeat = false): THREE.CanvasTexture {
  return toTexture(makeCanvas(w, h, draw), true, repeat);
}

export interface Surface {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

/** 色と凹凸を同じ乱数列で同時に描く */
function surface(size: number, draw: (c: Ctx, b: Ctx, rnd: () => number) => void): Surface {
  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  color.width = color.height = bump.width = bump.height = size;
  const b = bump.getContext('2d')!;
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  draw(color.getContext('2d')!, b, seeded(size + 7));
  return { map: toTexture(color), bump: toTexture(bump, false) };
}

export function seeded(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** 細かい粒をまき散らす */
function speckle(c: Ctx, w: number, h: number, rnd: () => number, n: number, colors: string[], size = 2): void {
  for (let i = 0; i < n; i++) {
    c.fillStyle = colors[Math.floor(rnd() * colors.length)]!;
    const s = 0.6 + rnd() * size;
    c.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

/** ぼんやりした汚れ */
function blotch(c: Ctx, x: number, y: number, r: number, color: string): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** ギザギザのひび */
function crack(c: Ctx, rnd: () => number, x: number, y: number, len: number, width: number, style: string): void {
  c.strokeStyle = style;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x, y);
  let a = rnd() * Math.PI * 2;
  for (let i = 0; i < len; i++) {
    a += (rnd() - 0.5) * 1.3;
    x += Math.cos(a) * (6 + rnd() * 8);
    y += Math.sin(a) * (6 + rnd() * 8);
    c.lineTo(x, y);
  }
  c.stroke();
}

/**
 * 路面 12m × 12m。u は道幅全体、v は進行方向の繰り返し。
 * 両端が石畳の側溝、その内側が白線つきのアスファルト。
 */
export function roadSurface(): Surface {
  return surface(512, (c, b, rnd) => {
    c.fillStyle = '#4a4a4d';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 60; i++) blotch(c, rnd() * 512, rnd() * 512, 30 + rnd() * 80, rnd() < 0.5 ? 'rgba(20,20,22,0.22)' : 'rgba(140,135,128,0.12)');
    speckle(c, 512, 512, rnd, 14000, ['#2f2f33', '#66666a', '#7b776f', '#3a3a3e', '#57544f'], 2);
    speckle(b, 512, 512, rnd, 14000, ['#5a5a5a', '#a6a6a6', '#8f8f8f', '#6c6c6c'], 2.4);

    // 補修パッチ
    for (let i = 0; i < 4; i++) {
      const x = 70 + rnd() * 320;
      const y = 20 + rnd() * 400;
      const w = 34 + rnd() * 74;
      const h = 30 + rnd() * 70;
      c.fillStyle = i % 2 ? 'rgba(28,28,32,0.6)' : 'rgba(105,102,98,0.45)';
      c.fillRect(x, y, w, h);
      c.strokeStyle = 'rgba(15,15,17,0.8)';
      c.lineWidth = 3;
      c.strokeRect(x, y, w, h);
      b.strokeStyle = '#404040';
      b.lineWidth = 3;
      b.strokeRect(x, y, w, h);
    }
    // ひび割れ
    for (let i = 0; i < 10; i++) {
      const x = rnd() * 512;
      const y = rnd() * 512;
      const s = Math.floor(rnd() * 1e6) + 1;
      crack(c, seeded(s), x, y, 6 + (i % 7), 1.4, 'rgba(14,14,16,0.7)');
      crack(b, seeded(s), x, y, 6 + (i % 7), 2.4, '#303030');
    }
    // タイヤの通り道
    for (const x of [150, 362]) {
      const g = c.createLinearGradient(x - 34, 0, x + 34, 0);
      g.addColorStop(0, 'rgba(10,10,10,0)');
      g.addColorStop(0.5, 'rgba(10,10,10,0.2)');
      g.addColorStop(1, 'rgba(10,10,10,0)');
      c.fillStyle = g;
      c.fillRect(x - 34, 0, 68, 512);
    }
    // 白線(外側)とセンターの黄色破線
    const paint = (x: number, y: number, w: number, h: number, color: string) => {
      c.fillStyle = color;
      c.fillRect(x, y, w, h);
      b.fillStyle = '#9c9c9c';
      b.fillRect(x, y, w, h);
      // かすれ
      c.fillStyle = 'rgba(74,74,77,0.7)';
      for (let i = 0; i < (w * h) / 26; i++) c.fillRect(x + rnd() * w, y + rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
    };
    paint(48, 0, 7, 512, '#d8d5cc');
    paint(457, 0, 7, 512, '#d8d5cc');
    paint(248, 16, 6, 150, '#e0b42f');
    paint(248, 272, 6, 150, '#e0b42f');
    paint(259, 16, 6, 150, '#e0b42f');
    paint(259, 272, 6, 150, '#e0b42f');

    // 両端の石畳
    for (const x0 of [0, 472]) {
      c.fillStyle = '#35322f';
      c.fillRect(x0, 0, 40, 512);
      b.fillStyle = '#383838';
      b.fillRect(x0, 0, 40, 512);
      for (let row = 0; row < 32; row++) {
        const offset = row % 2 ? 10 : 0;
        for (let col = -1; col < 2; col++) {
          const tone = 92 + Math.floor(rnd() * 46);
          const x = Math.max(x0, x0 + col * 20 + offset);
          const w = Math.min(x0 + 40, x0 + col * 20 + offset + 18) - x;
          if (w <= 2) continue;
          c.fillStyle = `rgb(${tone},${tone - 6},${tone - 14})`;
          b.fillStyle = `rgb(${150 + (tone % 30)},${150 + (tone % 30)},${150 + (tone % 30)})`;
          for (const ctx of [c, b]) {
            ctx.beginPath();
            ctx.roundRect(x, row * 16 + 1, w, 14, 4);
            ctx.fill();
          }
        }
      }
    }
  });
}

/** 色と凹凸の両方へ角丸の石を1つ置く */
function stoneBlock(c: Ctx, b: Ctx, x: number, y: number, w: number, h: number, r: number, color: string, height: number): void {
  c.fillStyle = color;
  b.fillStyle = `rgb(${height},${height},${height})`;
  for (const ctx of [c, b]) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }
}

/** 神社の参道 12m × 12m。中央は灰色の御影石の敷石、両脇は玉砂利と苔 */
export function shrineRoadSurface(): Surface {
  return surface(512, (c, b, rnd) => {
    c.fillStyle = '#8f8c80';
    c.fillRect(0, 0, 512, 512);
    // 玉砂利
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * 512;
      const y = rnd() * 512;
      const r = 1.6 + rnd() * 3.2;
      const t = 112 + Math.floor(rnd() * 110);
      for (const [ctx, color] of [[c, `rgb(${t},${t - 3},${t - 12})`], [b, `rgb(${120 + (t % 100)},${120 + (t % 100)},${120 + (t % 100)})`]] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.75, rnd() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 苔は端と敷石の際に多く
    for (let i = 0; i < 70; i++) {
      const x = [20, 110, 402, 492][i % 4]! + (rnd() - 0.5) * 46;
      blotch(c, x, rnd() * 512, 10 + rnd() * 26, 'rgba(62,104,38,0.62)');
    }
    // 敷石参道(3列。目地は深く)
    c.fillStyle = '#4b5240';
    c.fillRect(124, 0, 264, 512);
    b.fillStyle = '#303030';
    b.fillRect(124, 0, 264, 512);
    const columns: Array<[number, number]> = [[128, 70], [200, 112], [314, 70]];
    for (const [x, w] of columns) {
      // 縦につながるように、長さの合計をちょうど 512 にする
      const lengths = w > 80 ? [132, 118, 140, 122] : [92, 108, 84, 116, 112];
      let y = w > 80 ? 0 : x % 90;
      for (const len of lengths) {
        const t = 128 + Math.floor(rnd() * 42);
        for (const dy of [0, -512]) stoneBlock(c, b, x + 1, y + dy + 1, w - 2, len - 3, 5, `rgb(${t},${t},${t - 4})`, 185 + (t % 30));
        y += len;
      }
    }
    speckle(c, 512, 512, rnd, 9000, ['rgba(45,45,48,0.45)', 'rgba(255,255,252,0.4)', 'rgba(120,96,80,0.3)'], 1.8);
    speckle(b, 512, 512, rnd, 3000, ['#909090', '#b0b0b0'], 2);
    for (let i = 0; i < 26; i++) blotch(c, 128 + rnd() * 256, rnd() * 512, 12 + rnd() * 34, rnd() < 0.5 ? 'rgba(70,96,46,0.22)' : 'rgba(60,56,48,0.2)');
    // 参道の縁石
    for (const x of [114, 388]) {
      for (let y = 0; y < 512; y += 64) stoneBlock(c, b, x, y + 1, 10, 61, 3, '#b9b7ae', 215);
    }
  });
}

/** 中世の石畳 12m × 12m。暖色グレーとベージュの切り石を互い違いに敷く */
export function castleRoadSurface(): Surface {
  return surface(512, (c, b, rnd) => {
    c.fillStyle = '#4e4438';
    c.fillRect(0, 0, 512, 512);
    b.fillStyle = '#2c2c2c';
    b.fillRect(0, 0, 512, 512);
    const tones = ['#a89a86', '#bba789', '#948979', '#c4b294', '#9d8b74', '#aaa296'];
    const h = 512 / 26;
    for (let row = 0; row < 26; row++) {
      let x = -rnd() * 24;
      const start = x;
      while (x < 512) {
        const w = 20 + rnd() * 18;
        const color = tones[Math.floor(rnd() * tones.length)]!;
        const height = 170 + Math.floor(rnd() * 60);
        stoneBlock(c, b, x + 1.4, row * h + 1.4 + (rnd() - 0.5) * 1.6, Math.min(w, 512 + start - x) - 2.8, h - 2.8, 6, color, height);
        x += w;
      }
    }
    speckle(c, 512, 512, rnd, 9000, ['rgba(60,46,30,0.35)', 'rgba(255,244,220,0.3)'], 2.2);
    for (let i = 0; i < 44; i++) blotch(c, rnd() * 512, rnd() * 512, 20 + rnd() * 70, rnd() < 0.55 ? 'rgba(46,34,22,0.24)' : 'rgba(255,232,190,0.16)');
    // 中央の車輪の跡
    for (const x of [190, 322]) {
      const g = c.createLinearGradient(x - 26, 0, x + 26, 0);
      g.addColorStop(0, 'rgba(40,28,16,0)');
      g.addColorStop(0.5, 'rgba(40,28,16,0.22)');
      g.addColorStop(1, 'rgba(40,28,16,0)');
      c.fillStyle = g;
      c.fillRect(x - 26, 0, 52, 512);
    }
  });
}

/** 歩道のコンクリート平板(2m 四方) */
export function sidewalkSurface(): Surface {
  return surface(256, (c, b, rnd) => {
    c.fillStyle = '#a7a29a';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 30; i++) blotch(c, rnd() * 256, rnd() * 256, 14 + rnd() * 46, rnd() < 0.6 ? 'rgba(60,52,40,0.2)' : 'rgba(240,235,225,0.18)');
    speckle(c, 256, 256, rnd, 3600, ['#8b867e', '#bfbab1', '#76726b'], 2);
    speckle(b, 256, 256, rnd, 3600, ['#707070', '#949494'], 2);
    for (const ctx of [c, b]) {
      ctx.strokeStyle = ctx === c ? '#55504a' : '#303030';
      ctx.lineWidth = 4;
      for (let v = 0; v <= 256; v += 128) {
        ctx.beginPath();
        ctx.moveTo(v, 0);
        ctx.lineTo(v, 256);
        ctx.moveTo(0, v);
        ctx.lineTo(256, v);
        ctx.stroke();
      }
    }
    // ガムの跡
    for (let i = 0; i < 18; i++) {
      c.fillStyle = 'rgba(40,36,34,0.55)';
      c.beginPath();
      c.arc(rnd() * 256, rnd() * 256, 1.5 + rnd() * 2.5, 0, Math.PI * 2);
      c.fill();
    }
    crack(c, rnd, 40, 50, 9, 1.4, 'rgba(50,44,38,0.8)');
    crack(c, rnd, 180, 190, 7, 1.2, 'rgba(50,44,38,0.7)');
  });
}

/** レンガ 2m 四方。色は頂点カラーで付けるので明度だけ持つ */
export function brickSurface(): Surface {
  return surface(256, (c, b, rnd) => {
    c.fillStyle = '#d9d2c6';
    c.fillRect(0, 0, 256, 256);
    b.fillStyle = '#404040';
    b.fillRect(0, 0, 256, 256);
    const h = 256 / 24;
    for (let row = 0; row < 24; row++) {
      const offset = row % 2 ? 16 : 0;
      for (let col = -1; col < 8; col++) {
        const t = 180 + Math.floor(rnd() * 75);
        c.fillStyle = rnd() < 0.08 ? `rgb(${t - 70},${t - 80},${t - 85})` : `rgb(${t},${t - 4},${t - 8})`;
        c.fillRect(col * 32 + offset + 1, row * h + 1, 30, h - 2);
        b.fillStyle = `rgb(${160 + (t % 40)},${160 + (t % 40)},${160 + (t % 40)})`;
        b.fillRect(col * 32 + offset + 1, row * h + 1, 30, h - 2);
      }
    }
    speckle(c, 256, 256, rnd, 2400, ['rgba(60,40,30,0.3)', 'rgba(255,250,240,0.35)'], 2.4);
    for (let i = 0; i < 12; i++) blotch(c, rnd() * 256, rnd() * 256, 20 + rnd() * 50, 'rgba(50,40,34,0.25)');
  });
}

/** 切り石積み 2m 四方 */
export function stoneSurface(): Surface {
  return surface(256, (c, b, rnd) => {
    c.fillStyle = '#8d877d';
    c.fillRect(0, 0, 256, 256);
    b.fillStyle = '#303030';
    b.fillRect(0, 0, 256, 256);
    let y = 0;
    const rows = [46, 36, 52, 40, 44, 38];
    for (const h of rows) {
      let x = -rnd() * 50;
      while (x < 256) {
        const w = 44 + rnd() * 56;
        const t = 186 + Math.floor(rnd() * 60);
        c.fillStyle = `rgb(${t},${t - 5},${t - 14})`;
        b.fillStyle = `rgb(${150 + (t % 50)},${150 + (t % 50)},${150 + (t % 50)})`;
        for (const ctx of [c, b]) {
          ctx.beginPath();
          ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 5);
          ctx.fill();
        }
        x += w;
      }
      y += h;
    }
    speckle(c, 256, 256, rnd, 3000, ['rgba(70,62,50,0.35)', 'rgba(255,255,248,0.3)'], 2.4);
    speckle(b, 256, 256, rnd, 2000, ['#8a8a8a', '#b8b8b8'], 3);
  });
}

/** 風化した漆喰 4m 四方 */
export function plasterSurface(): Surface {
  return surface(256, (c, b, rnd) => {
    c.fillStyle = '#ece7dd';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 40; i++) blotch(c, rnd() * 256, rnd() * 256, 16 + rnd() * 60, rnd() < 0.6 ? 'rgba(110,92,70,0.16)' : 'rgba(255,255,255,0.3)');
    // 雨だれ
    for (let i = 0; i < 26; i++) {
      const x = rnd() * 256;
      const y = rnd() * 256;
      const g = c.createLinearGradient(0, y, 0, y + 40 + rnd() * 90);
      g.addColorStop(0, 'rgba(90,78,62,0.22)');
      g.addColorStop(1, 'rgba(90,78,62,0)');
      c.fillStyle = g;
      c.fillRect(x, y, 2 + rnd() * 6, 130);
    }
    speckle(c, 256, 256, rnd, 2600, ['rgba(90,80,66,0.22)', 'rgba(255,255,255,0.4)'], 1.8);
    speckle(b, 256, 256, rnd, 4200, ['#6e6e6e', '#969696', '#7a7a7a'], 2.6);
    crack(c, rnd, 60, 30, 8, 1, 'rgba(80,68,55,0.6)');
    crack(c, rnd, 200, 150, 6, 1, 'rgba(80,68,55,0.5)');
  });
}

/** 木目の板 */
export function woodSurface(): Surface {
  return surface(256, (c, b, rnd) => {
    for (let i = 0; i < 6; i++) {
      const t = 190 + Math.floor(rnd() * 50);
      c.fillStyle = `rgb(${t},${t - 8},${t - 20})`;
      c.fillRect(0, i * 42.7, 256, 42.7);
      c.fillStyle = 'rgba(70,40,20,0.75)';
      c.fillRect(0, i * 42.7, 256, 2.5);
      b.fillStyle = '#303030';
      b.fillRect(0, i * 42.7, 256, 3);
      for (let k = 0; k < 14; k++) {
        c.strokeStyle = `rgba(90,55,30,${0.12 + rnd() * 0.3})`;
        c.lineWidth = 0.6 + rnd() * 1.4;
        const y = i * 42.7 + 4 + rnd() * 34;
        c.beginPath();
        c.moveTo(0, y);
        c.bezierCurveTo(70, y + (rnd() - 0.5) * 9, 170, y + (rnd() - 0.5) * 9, 256, y);
        c.stroke();
      }
      c.fillStyle = '#4a4038';
      for (const x of [10, 244]) {
        c.beginPath();
        c.arc(x, i * 42.7 + 21, 3, 0, Math.PI * 2);
        c.fill();
      }
    }
  });
}

/** 瓦屋根 */
export function roofSurface(): Surface {
  return surface(256, (c, b, rnd) => {
    c.fillStyle = '#6a5a52';
    c.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 12; row++) {
      for (let col = -1; col < 11; col++) {
        const x = col * 25.6 + (row % 2 ? 12.8 : 0);
        const t = 175 + Math.floor(rnd() * 75);
        c.fillStyle = `rgb(${t},${t - 6},${t - 10})`;
        b.fillStyle = `rgb(${110 + (t % 60)},${110 + (t % 60)},${110 + (t % 60)})`;
        for (const ctx of [c, b]) {
          ctx.beginPath();
          ctx.roundRect(x + 1, row * 21.33 - 3, 23.6, 23, [0, 0, 11, 11]);
          ctx.fill();
        }
      }
    }
  });
}

/** 布地の織り目とシワ陰影 */
function weave(c: Ctx, size: number, rnd: () => number, alpha: number): void {
  for (let y = 0; y < size; y += 2) {
    c.fillStyle = `rgba(0,0,0,${alpha * rnd()})`;
    c.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 2) {
    c.fillStyle = `rgba(255,255,255,${alpha * 0.6 * rnd()})`;
    c.fillRect(x, 0, 1, size);
  }
}

function wrinkles(c: Ctx, size: number, rnd: () => number, n: number): void {
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const dx = 20 + rnd() * 60;
    const dy = (rnd() - 0.5) * 24;
    for (const [off, style, w] of [[0, 'rgba(0,0,0,0.2)', 6], [5, 'rgba(255,255,255,0.11)', 4]] as const) {
      c.strokeStyle = style;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(x, y + off);
      c.quadraticCurveTo(x + dx / 2, y + dy + off, x + dx, y + off);
      c.stroke();
    }
  }
}

/** 赤黒のフランネルチェック */
export function flannelTexture(): THREE.CanvasTexture {
  return canvasTexture(
    512,
    512,
    (c) => {
      const rnd = seeded(41);
      c.fillStyle = '#b3201f';
      c.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4; i++) {
        const p = i * 128;
        c.fillStyle = 'rgba(12,10,12,0.55)';
        c.fillRect(p, 0, 52, 512);
        c.fillRect(0, p, 512, 52);
        c.fillStyle = 'rgba(12,10,12,0.4)';
        c.fillRect(p + 82, 0, 10, 512);
        c.fillRect(0, p + 82, 512, 10);
        c.fillStyle = 'rgba(240,226,200,0.35)';
        c.fillRect(p + 104, 0, 3, 512);
        c.fillRect(0, p + 104, 512, 3);
      }
      weave(c, 512, rnd, 0.3);
      wrinkles(c, 512, rnd, 46);
    },
    true,
  );
}

/** デニム。中央に膝の色落ち */
export function denimTexture(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    256,
    (c) => {
      const rnd = seeded(77);
      c.fillStyle = '#2f466b';
      c.fillRect(0, 0, 256, 256);
      c.lineWidth = 1;
      for (let i = -256; i < 256; i += 3) {
        c.strokeStyle = `rgba(190,205,230,${0.06 + rnd() * 0.14})`;
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i + 256, 256);
        c.stroke();
      }
      speckle(c, 256, 256, rnd, 3000, ['rgba(220,230,245,0.25)', 'rgba(10,20,45,0.4)'], 1.6);
      // 膝の色落ちと白いひげ
      for (const x of [0, 64, 128, 192, 256]) blotch(c, x, 128, 52, 'rgba(176,196,224,0.42)');
      wrinkles(c, 256, rnd, 18);
      // ステッチ
      c.strokeStyle = 'rgba(214,160,70,0.85)';
      c.setLineDash([5, 4]);
      for (const x of [32, 160]) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, 256);
        c.stroke();
      }
      c.setLineDash([]);
    },
    true,
  );
}

/** 頭の球に貼る顔。u=0.75 が正面 */
export function faceTexture(skin: string): THREE.CanvasTexture {
  return canvasTexture(512, 256, (c) => {
    const rnd = seeded(19);
    c.fillStyle = skin;
    c.fillRect(0, 0, 512, 256);
    speckle(c, 512, 256, rnd, 2200, ['rgba(150,70,50,0.14)', 'rgba(255,220,200,0.18)'], 2);
    const cx = 384;
    for (const side of [-1, 1]) {
      blotch(c, cx + side * 42, 148, 26, 'rgba(200,70,60,0.28)');
      const ex = cx + side * 22;
      blotch(c, ex, 118, 20, 'rgba(110,55,40,0.3)');
      c.fillStyle = '#f4efe8';
      c.beginPath();
      c.ellipse(ex, 119, 9, 5.5, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#3b2416';
      c.beginPath();
      c.arc(ex, 119, 4.6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff';
      c.fillRect(ex + 1, 116, 2, 2);
      c.strokeStyle = '#5a3020';
      c.lineWidth = 2.4;
      c.beginPath();
      c.ellipse(ex, 118, 10, 6.5, 0, Math.PI, Math.PI * 2);
      c.stroke();
      c.strokeStyle = '#3a2214';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(cx + side * 10, 107);
      c.quadraticCurveTo(cx + side * 24, 100, cx + side * 36, 106);
      c.stroke();
    }
    // 鼻筋
    c.strokeStyle = 'rgba(130,60,40,0.4)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(cx - 5, 116);
    c.lineTo(cx - 8, 145);
    c.quadraticCurveTo(cx, 152, cx + 8, 145);
    c.stroke();
    // 口
    c.fillStyle = '#7d2f2a';
    c.beginPath();
    c.ellipse(cx, 169, 15, 6, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f1e9dc';
    c.fillRect(cx - 10, 165, 20, 3.5);
    // 無精ひげ
    for (let i = 0; i < 1500; i++) {
      const x = cx + (rnd() - 0.5) * 120;
      const y = 152 + rnd() * 62;
      if (Math.hypot((x - cx) / 15, (y - 169) / 7) < 1) continue;
      c.fillStyle = `rgba(52,30,18,${0.2 + rnd() * 0.5})`;
      c.fillRect(x, y, 1.6, 1.6);
    }
  });
}

/** 傷だらけの塗装(白地。色は頂点カラー) */
export function scratchTexture(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    256,
    (c) => {
      const rnd = seeded(5);
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 22; i++) blotch(c, rnd() * 256, rnd() * 256, 10 + rnd() * 40, 'rgba(90,70,55,0.22)');
      for (let i = 0; i < 90; i++) {
        c.strokeStyle = rnd() < 0.5 ? 'rgba(60,50,45,0.45)' : 'rgba(255,255,255,0.9)';
        c.lineWidth = 0.5 + rnd();
        const x = rnd() * 256;
        const y = rnd() * 256;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + (rnd() - 0.5) * 34, y + (rnd() - 0.5) * 10);
        c.stroke();
      }
      speckle(c, 256, 256, rnd, 500, ['rgba(70,48,32,0.5)', 'rgba(120,80,40,0.4)'], 2.6);
    },
    true,
  );
}

/** 段ボールの紙目と油染み */
function cardboard(c: Ctx, w: number, h: number, rnd: () => number): void {
  c.fillStyle = '#c79a63';
  c.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 4) {
    c.fillStyle = `rgba(90,58,28,${0.05 + rnd() * 0.1})`;
    c.fillRect(x, 0, 2, h);
  }
  speckle(c, w, h, rnd, (w * h) / 22, ['rgba(90,55,25,0.35)', 'rgba(255,235,200,0.35)'], 1.6);
  for (let i = 0; i < 7; i++) blotch(c, rnd() * w, rnd() * h, 8 + rnd() * h * 0.2, 'rgba(120,66,12,0.35)');
}

export function pizzaTopTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (c) => {
    cardboard(c, 256, 256, seeded(11));
    c.strokeStyle = '#a3161a';
    c.lineWidth = 9;
    c.strokeRect(14, 14, 228, 228);
    c.lineWidth = 2.5;
    c.strokeRect(28, 28, 200, 200);
    c.fillStyle = '#a3161a';
    c.beginPath();
    c.arc(128, 86, 42, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#e9c48b';
    c.beginPath();
    c.moveTo(100, 66);
    c.lineTo(162, 72);
    c.lineTo(122, 122);
    c.closePath();
    c.fill();
    c.fillStyle = '#a3161a';
    for (const [x, y] of [[117, 78], [141, 82], [124, 100]]) {
      c.beginPath();
      c.arc(x!, y!, 7, 0, Math.PI * 2);
      c.fill();
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 56px Impact, "Arial Black", sans-serif';
    c.fillText("TONY'S", 128, 162, 190);
    c.fillStyle = '#1c130c';
    c.font = 'bold 19px Arial, sans-serif';
    c.fillText('PIZZA • HOT & FAST', 128, 202, 188);
  });
}

export function pizzaSideTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 48, (c) => {
    cardboard(c, 256, 48, seeded(12));
    c.fillStyle = 'rgba(70,40,16,0.6)';
    c.fillRect(0, 22, 256, 2);
    c.fillStyle = '#a3161a';
    c.font = '900 22px Impact, "Arial Black", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText("★ TONY'S PIZZA ★", 128, 25);
  });
}

/** 円盤のピザ本体(チーズ＋ペパロニ) */
export function pizzaDiscTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (c) => {
    const rnd = seeded(23);
    c.fillStyle = '#c4702a';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#b52a12';
    c.beginPath();
    c.arc(128, 128, 112, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f2b83c';
    c.beginPath();
    c.arc(128, 128, 104, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 60; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 96;
      blotch(c, 128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 8 + rnd() * 20, rnd() < 0.5 ? 'rgba(255,238,170,0.8)' : 'rgba(214,110,20,0.55)');
    }
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const r = 14 + (i % 5) * 18;
      const x = 128 + Math.cos(a) * r;
      const y = 128 + Math.sin(a) * r;
      c.fillStyle = '#8e1a12';
      c.beginPath();
      c.arc(x, y, 16, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#c0321f';
      c.beginPath();
      c.arc(x, y, 12.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,200,150,0.55)';
      c.fillRect(x - 5, y - 6, 4, 3);
    }
  });
}

/** 店の看板アトラス: 2列×4行 */
export const SHOP_NAMES = ["TONY'S PIZZA", 'ESPRESSO', 'AUTO PARTS', 'CORNER MARKET', 'LAUNDRY', 'VIDEO VILLAGE', 'BARBER SHOP', 'RECORDS'] as const;

export function signAtlasTexture(): THREE.CanvasTexture {
  const styles: Array<[string, string, string]> = [
    ['#8f1519', '#ffe9c4', 'Impact'],
    ['#14302a', '#e8c46a', 'Georgia'],
    ['#f0b400', '#15120e', 'Impact'],
    ['#1d3f66', '#f4f1e8', 'Arial Black'],
    ['#e9e4d6', '#1f5d8a', 'Arial Black'],
    ['#241a3d', '#ffd23f', 'Impact'],
    ['#efe9dc', '#9d1c22', 'Georgia'],
    ['#101012', '#ff5d3b', 'Arial Black'],
  ];
  return canvasTexture(1024, 512, (c) => {
    const rnd = seeded(31);
    SHOP_NAMES.forEach((name, i) => {
      const x = (i % 2) * 512;
      const y = Math.floor(i / 2) * 128;
      const [bg, fg, font] = styles[i]!;
      c.fillStyle = bg;
      c.fillRect(x, y, 512, 128);
      c.strokeStyle = fg;
      c.lineWidth = 5;
      c.strokeRect(x + 10, y + 10, 492, 108);
      c.fillStyle = fg;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `900 68px "${font}", "Arial Black", sans-serif`;
      c.fillText(name, x + 256, y + 68, 450);
      for (let k = 0; k < 16; k++) blotch(c, x + rnd() * 512, y + rnd() * 128, 8 + rnd() * 34, 'rgba(40,30,20,0.22)');
    });
  });
}

/** 看板アトラス内の i 番目の UV 範囲 [u0, v0, u1, v1] */
export function signUv(i: number): [number, number, number, number] {
  const col = i % 2;
  const row = Math.floor(i / 2);
  return [col * 0.5, 1 - (row + 1) / 4, (col + 1) * 0.5, 1 - row / 4];
}

/** ショーウィンドウの奥に見える店内 */
export function shopInteriorTexture(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    256,
    (c) => {
      const rnd = seeded(61);
      const g = c.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#5d6d79');
      g.addColorStop(0.45, '#2c2e33');
      g.addColorStop(1, '#141416');
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 256);
      for (let row = 0; row < 3; row++) {
        const y = 92 + row * 52;
        c.fillStyle = '#6b4a2e';
        c.fillRect(0, y + 30, 256, 5);
        let x = 8;
        while (x < 244) {
          const w = 8 + rnd() * 22;
          const h = 10 + rnd() * 20;
          c.fillStyle = `hsl(${Math.floor(rnd() * 360)} 24% ${22 + rnd() * 30}%)`;
          c.fillRect(x, y + 30 - h, w, h);
          x += w + 3 + rnd() * 8;
        }
      }
      // 照明と映り込み
      for (const x of [52, 190]) blotch(c, x, 34, 52, 'rgba(255,214,140,0.85)');
      c.fillStyle = 'rgba(200,225,255,0.14)';
      c.beginPath();
      c.moveTo(20, 256);
      c.lineTo(120, 0);
      c.lineTo(170, 0);
      c.lineTo(70, 256);
      c.fill();
      c.fillRect(190, 0, 14, 256);
    },
    true,
  );
}

/** オーニングと傘の帆布ストライプ(白地に影) */
export function fabricTexture(): THREE.CanvasTexture {
  return canvasTexture(
    128,
    128,
    (c) => {
      const rnd = seeded(8);
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 128, 128);
      weave(c, 128, rnd, 0.22);
      for (let i = 0; i < 10; i++) blotch(c, rnd() * 128, rnd() * 128, 10 + rnd() * 30, 'rgba(70,55,40,0.2)');
    },
    true,
  );
}

/** 葉の房(透過)。街路樹のカードに貼る */
export function leafTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (c) => {
    const rnd = seeded(91);
    for (let i = 0; i < 260; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 112;
      const x = 128 + Math.cos(a) * r;
      const y = 128 + Math.sin(a) * r;
      const light = 16 + rnd() * 24 + (y < 110 ? 9 : 0);
      c.fillStyle = `hsl(${86 + rnd() * 38} ${42 + rnd() * 22}% ${light}%)`;
      c.save();
      c.translate(x, y);
      c.rotate(rnd() * Math.PI * 2);
      c.beginPath();
      c.ellipse(0, 0, 15, 7, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(210,235,150,0.35)';
      c.beginPath();
      c.moveTo(-13, 0);
      c.lineTo(13, 0);
      c.stroke();
      c.restore();
    }
  });
}

export function barkSurface(): Surface {
  return surface(128, (c, b, rnd) => {
    c.fillStyle = '#5b4636';
    c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 130; i++) {
      const x = rnd() * 128;
      const y = rnd() * 128;
      const h = 8 + rnd() * 30;
      const dark = rnd() < 0.55;
      c.fillStyle = dark ? '#33261d' : '#7b634d';
      c.fillRect(x, y, 2 + rnd() * 3, h);
      b.fillStyle = dark ? '#404040' : '#b0b0b0';
      b.fillRect(x, y, 2 + rnd() * 3, h);
    }
  });
}

export function plateTexture(text: string): THREE.CanvasTexture {
  return canvasTexture(128, 64, (c) => {
    c.fillStyle = '#efece2';
    c.fillRect(0, 0, 128, 64);
    c.strokeStyle = '#1a2a52';
    c.lineWidth = 5;
    c.strokeRect(3, 3, 122, 58);
    c.fillStyle = '#1a2a52';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 13px Arial, sans-serif';
    c.fillText('HILL CITY', 64, 15);
    c.font = '900 30px "Arial Black", Impact, sans-serif';
    c.fillText(text, 64, 41, 114);
  });
}

/** 黄黒の警戒ストライプ */
export function hazardTexture(): THREE.CanvasTexture {
  return canvasTexture(
    128,
    128,
    (c) => {
      c.fillStyle = '#ffd60a';
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = '#151515';
      for (let x = -128; x < 256; x += 64) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + 32, 0);
        c.lineTo(x - 96, 128);
        c.lineTo(x - 128, 128);
        c.fill();
      }
      speckle(c, 128, 128, seeded(3), 500, ['rgba(80,60,30,0.4)'], 3);
    },
    true,
  );
}

/** 炎のマーク。(x, y) が中心で r がおおよその半径 */
function flameIcon(c: Ctx, x: number, y: number, r: number): void {
  const flame = (k: number, color: string, dy: number) => {
    const s = r * k;
    const cy = y + dy;
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x + s * 0.12, cy - s);
    c.bezierCurveTo(x + s * 0.05, cy - s * 0.45, x + s * 0.85, cy - s * 0.25, x + s * 0.7, cy + s * 0.35);
    c.bezierCurveTo(x + s * 0.6, cy + s * 0.85, x + s * 0.2, cy + s, x, cy + s);
    c.bezierCurveTo(x - s * 0.55, cy + s, x - s * 0.8, cy + s * 0.55, x - s * 0.68, cy + s * 0.05);
    c.bezierCurveTo(x - s * 0.55, cy - s * 0.3, x - s * 0.3, cy - s * 0.2, x - s * 0.34, cy - s * 0.62);
    c.bezierCurveTo(x - s * 0.02, cy - s * 0.4, x - s * 0.18, cy - s * 0.75, x + s * 0.12, cy - s);
    c.fill();
  };
  flame(1, '#161616', 0);
  flame(0.78, '#ff5a0a', r * 0.14);
  flame(0.45, '#ffd60a', r * 0.42);
}

/** 危険物ドラム缶の胴: 赤地に黄黒ストライプと炎の菱形を3面 */
export function dangerTexture(): THREE.CanvasTexture {
  return canvasTexture(
    768,
    256,
    (c) => {
      c.fillStyle = '#e11b12';
      c.fillRect(0, 0, 768, 256);
      for (const top of [0, 208]) {
        c.fillStyle = '#ffd60a';
        c.fillRect(0, top, 768, 48);
        c.fillStyle = '#141414';
        for (let x = -64; x < 832; x += 64) {
          c.beginPath();
          c.moveTo(x, top);
          c.lineTo(x + 32, top);
          c.lineTo(x - 16, top + 48);
          c.lineTo(x - 48, top + 48);
          c.fill();
        }
      }
      // 円柱の u=0 が手前を向くので、継ぎ目をまたぐ分も含めて描く
      for (const x of [0, 256, 512, 768]) {
        c.save();
        c.translate(x, 128);
        c.rotate(Math.PI / 4);
        c.fillStyle = '#fff6d8';
        c.fillRect(-54, -54, 108, 108);
        c.strokeStyle = '#141414';
        c.lineWidth = 7;
        c.strokeRect(-47, -47, 94, 94);
        c.restore();
        flameIcon(c, x, 126, 48);
      }
      speckle(c, 768, 256, seeded(11), 500, ['rgba(60,20,10,0.45)'], 3);
    },
    true,
  );
}

/** 危険物の上に浮かべる三角の警告サイン */
export function warningTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 224, (c) => {
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(128, 14);
    c.lineTo(242, 208);
    c.lineTo(14, 208);
    c.closePath();
    c.fillStyle = '#ffd60a';
    c.fill();
    c.lineWidth = 18;
    c.strokeStyle = '#141414';
    c.stroke();
    flameIcon(c, 128, 140, 56);
  });
}

export type DecalKind = 'crosswalk' | 'skid' | 'manhole' | 'drain';

export function decalTexture(kind: DecalKind): THREE.CanvasTexture {
  return canvasTexture(256, 256, (c) => {
    const rnd = seeded(kind.length * 13);
    if (kind === 'crosswalk') {
      for (let x = 6; x < 256; x += 36) {
        c.fillStyle = 'rgba(226,222,210,0.9)';
        c.fillRect(x, 8, 20, 240);
        c.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 90; i++) c.fillRect(x + rnd() * 20, 8 + rnd() * 240, 1 + rnd() * 4, 1 + rnd() * 4);
        c.globalCompositeOperation = 'source-over';
      }
    } else if (kind === 'skid') {
      c.lineCap = 'round';
      for (const offset of [-34, 34]) {
        for (let k = 0; k < 3; k++) {
          c.strokeStyle = `rgba(8,8,10,${0.25 + k * 0.12})`;
          c.lineWidth = 16 - k * 5;
          c.beginPath();
          c.moveTo(118 + offset, 250);
          c.bezierCurveTo(118 + offset, 170, 150 + offset, 110, 132 + offset * 0.8, 8);
          c.stroke();
        }
      }
    } else if (kind === 'manhole') {
      const disc = (r: number, color: string) => {
        c.fillStyle = color;
        c.beginPath();
        c.arc(128, 128, r, 0, Math.PI * 2);
        c.fill();
      };
      disc(124, '#1c1c1e');
      disc(112, '#5d5850');
      disc(100, '#34312d');
      c.fillStyle = '#6b655b';
      for (let x = 44; x < 220; x += 24) for (let y = 44; y < 220; y += 24) if (Math.hypot(x - 128, y - 128) < 88) c.fillRect(x - 8, y - 4, 16, 8);
      disc(40, '#4a463f');
      c.fillStyle = '#b3aa99';
      c.font = '900 24px "Arial Black", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('SEWER', 128, 128);
      speckle(c, 256, 256, rnd, 240, ['rgba(120,70,30,0.35)'], 3);
    } else {
      c.fillStyle = '#3b3833';
      c.fillRect(0, 0, 256, 256);
      c.fillStyle = '#0c0c0e';
      for (let y = 18; y < 240; y += 32) c.fillRect(20, y, 216, 15);
      c.strokeStyle = '#6d665a';
      c.lineWidth = 12;
      c.strokeRect(6, 6, 244, 244);
    }
  });
}

/** 玄関前のターゲット(直径 = close 半径 × 2) */
export function targetTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (c) => {
    const k = 256 / ZONE_RADIUS.close;
    const ring = (r: number, fill: string, stroke: string) => {
      c.beginPath();
      c.arc(256, 256, r * k - 4, 0, Math.PI * 2);
      c.fillStyle = fill;
      c.fill();
      c.lineWidth = 7;
      c.strokeStyle = stroke;
      c.stroke();
    };
    ring(ZONE_RADIUS.close, 'rgba(255,214,10,0.14)', 'rgba(255,214,10,0.9)');
    ring(ZONE_RADIUS.delivered, 'rgba(46,204,113,0.32)', '#eafff1');
    ring(ZONE_RADIUS.bullseye, 'rgba(230,57,70,0.75)', '#ffffff');
  });
}

export function matTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 160, (c) => {
    c.fillStyle = '#6e3c1c';
    c.fillRect(0, 0, 256, 160);
    speckle(c, 256, 160, seeded(2), 3000, ['#4d2810', '#94602f'], 2.4);
    c.strokeStyle = '#ffd166';
    c.lineWidth = 8;
    c.strokeRect(12, 12, 232, 136);
    c.fillStyle = '#fff1c9';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 38px "Arial Black", Impact, sans-serif';
    c.fillText('WELCOME', 128, 66);
    c.font = '34px sans-serif';
    c.fillText('🍕 ♥ 🍕', 128, 114);
  });
}

export function signTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  return canvasTexture(512, 128, (c) => {
    c.fillStyle = bg;
    c.fillRect(4, 4, 504, 120);
    c.lineWidth = 8;
    c.strokeStyle = fg;
    c.strokeRect(12, 12, 488, 104);
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 64px Impact, "Arial Black", sans-serif';
    c.fillText(text, 256, 68, 460);
  });
}

/**
 * 午後の空(正距円筒)。u=0.25 が進行方向(-z)。
 * 背景と環境マップの両方に使う。
 */
export function skyTexture(theme: Theme): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  // 2倍の解像度で描いて雲の縁の粗さを抑える
  const tex = canvasTexture(W * 2, H * 2, (c) => {
    c.scale(2, 2);
    const rnd = seeded({ city: 29, shrine: 43, castle: 17 }[theme]);
    // [天頂, 中空, 低空, 地平の光, 地平の下, 地面, 足元]
    const tones = {
      city: ['#24579a', '#4f86c2', '#96bbd8', '#e6dccb', '#bfb6a6', '#76706a', '#3b3835'],
      shrine: ['#2568b0', '#5a9ad0', '#a9cfe0', '#eaf2e6', '#a9bfa9', '#5c6c50', '#2e3a2a'],
      castle: ['#28508f', '#5585bd', '#a6bdd6', '#f6dfb6', '#c9b595', '#75695a', '#3c352e'],
    }[theme];
    const g = c.createLinearGradient(0, 0, 0, H);
    [0, 0.3, 0.43, 0.495, 0.53, 0.62, 1].forEach((stop, i) => g.addColorStop(stop, tones[i]!));
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);

    // 雲層(端がつながるように左右へ重ね描き)
    const puff = (x: number, y: number, rx: number, ry: number, color: string) => {
      for (const dx of [-W, 0, W]) {
        c.save();
        c.translate(x + dx, y);
        c.scale(rx / ry, 1);
        blotch(c, 0, 0, ry, color);
        c.restore();
      }
    };
    for (let i = 0; i < 46; i++) {
      const cx = rnd() * W;
      const cy = H * (0.18 + rnd() * 0.27);
      const size = (1 - (cy / H - 0.18) * 2) * (18 + rnd() * 30);
      for (let k = 0; k < 14; k++) {
        const x = cx + (rnd() - 0.5) * size * 6;
        const y = cy + (rnd() - 0.6) * size * 0.9;
        puff(x, y + size * 0.28, size * 1.5, size * 0.45, 'rgba(112,128,158,0.09)');
        puff(x, y, size * 1.3, size * 0.55, 'rgba(255,248,236,0.26)');
      }
    }
    // 太陽のグレア(進行方向の左上)
    const sx = W * 0.15;
    const sy = H * (0.5 - 17 / 180);
    c.globalCompositeOperation = 'lighter';
    blotch(c, sx, sy, 230, 'rgba(255,170,80,0.34)');
    blotch(c, sx, sy, 90, 'rgba(255,214,140,0.8)');
    blotch(c, sx, sy, 26, 'rgba(255,255,240,1)');
    c.globalCompositeOperation = 'source-over';

    // 地平線の町並みシルエット(反射にも映り込む)
    if (theme === 'city') {
      for (let x = 0; x < W; x += 2 + rnd() * 4) {
        const h = 1 + rnd() * rnd() * 7;
        c.fillStyle = `rgba(${96 + rnd() * 30},${104 + rnd() * 30},${122 + rnd() * 30},0.4)`;
        c.fillRect(x, H * 0.507 - h, 2 + rnd() * 3, h + 3);
      }
    } else {
      // 重なる山並み。奥ほど空の色に溶ける
      const ridges =
        theme === 'shrine'
          ? [['rgba(108,142,156,0.75)', 42], ['#4f7a62', 27], ['#31553c', 15]]
          : [['rgba(118,134,172,0.8)', 54], ['#69798a', 30], ['#55654a', 14]];
      for (const [layer, [color, height]] of (ridges as Array<[string, number]>).entries()) {
        const phase = rnd() * 9;
        const top = (x: number) => {
          const a = (x / W) * Math.PI * 2;
          return H * 0.508 - height * (0.55 + 0.25 * Math.sin(a * 5 + phase) + 0.14 * Math.sin(a * 13 + phase * 2) + 0.06 * Math.sin(a * 37 + phase));
        };
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(0, H * 0.53);
        for (let x = 0; x <= W; x += 4) c.lineTo(x, top(x));
        c.lineTo(W, H * 0.53);
        c.fill();
        // 手前の尾根は針葉樹でギザギザにする
        if (theme === 'shrine' && layer > 0) {
          for (let x = 0; x < W; x += 3 + rnd() * 3) {
            const h = 2 + rnd() * 4 * layer;
            c.beginPath();
            c.moveTo(x - 2.2, top(x) + 1.5);
            c.lineTo(x, top(x) - h);
            c.lineTo(x + 2.2, top(x) + 1.5);
            c.fill();
          }
        }
        // 王都の一番奥の山には雪を乗せる(山の形で切り抜き、裾はギザギザに)
        if (theme === 'castle' && layer === 0) {
          c.save();
          c.clip();
          c.fillStyle = 'rgba(244,246,255,0.8)';
          c.beginPath();
          c.moveTo(0, 0);
          for (let x = 0; x <= W; x += 6) c.lineTo(x, H * 0.508 - height * 0.7 + (rnd() - 0.5) * 7);
          c.lineTo(W, 0);
          c.fill();
          c.restore();
        }
      }
    }
  });
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}
