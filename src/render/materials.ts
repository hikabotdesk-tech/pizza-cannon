/** PBR マテリアルの一覧。色は頂点カラーで付け、質感ごとに1つだけ作る */
import * as THREE from 'three';
import {
  barkSurface,
  brickSurface,
  dangerTexture,
  denimTexture,
  fabricTexture,
  flannelTexture,
  hazardTexture,
  plasterSurface,
  roofSurface,
  scratchTexture,
  shopInteriorTexture,
  sidewalkSurface,
  signAtlasTexture,
  stoneSurface,
  woodSurface,
  type Surface,
} from './textures.ts';

export interface Kind {
  material: THREE.MeshStandardMaterial;
  /** ワールド座標から UV を作るときの1枚分の大きさ(m)。未指定はジオメトリの UV を使う */
  tile?: number;
}

type Params = THREE.MeshStandardMaterialParameters;

const std = (params: Params, tile?: number): Kind => ({
  material: new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...params }),
  tile,
});

const textured = (s: Surface, bumpScale: number, params: Params, tile?: number): Kind =>
  std({ map: s.map, bumpMap: s.bump, bumpScale, ...params }, tile);

const repeated = (map: THREE.Texture, x: number, y: number): THREE.Texture => {
  map.repeat.set(x, y);
  return map;
};

const builders = {
  paint: () => std({ roughness: 0.68, metalness: 0.05 }),
  /** 車の塗装 */
  gloss: () => std({ roughness: 0.25, metalness: 0.65, envMapIntensity: 1.25 }),
  /** 傷の入ったスクーターやヘルメットの塗装 */
  scuffed: () => std({ map: scratchTexture(), roughness: 0.3, metalness: 0.5 }, 0.9),
  chrome: () => std({ roughness: 0.2, metalness: 1, envMapIntensity: 1.3 }),
  metal: () => std({ roughness: 0.5, metalness: 0.75 }),
  rubber: () => std({ roughness: 0.95, metalness: 0 }),
  glass: () => std({ roughness: 0.04, metalness: 0.9, envMapIntensity: 1.6 }),
  shop: () => std({ map: shopInteriorTexture(), roughness: 0.08, metalness: 0.35, emissive: 0x151008, envMapIntensity: 1.4 }),
  lamp: () => std({ roughness: 0.3, metalness: 0, emissive: 0xffd890, emissiveIntensity: 0.9 }),
  tail: () => std({ roughness: 0.3, metalness: 0, emissive: 0xc00a04, emissiveIntensity: 0.55 }),
  brick: () => textured(brickSurface(), 2.2, { roughness: 0.9 }, 2),
  stone: () => textured(stoneSurface(), 2.6, { roughness: 0.86 }, 2),
  plaster: () => textured(plasterSurface(), 1.2, { roughness: 0.94 }, 4),
  concrete: () => textured(sidewalkSurface(), 1.5, { roughness: 0.92 }, 2),
  wood: () => textured(woodSurface(), 1.2, { roughness: 0.7 }, 1.6),
  roof: () => textured(roofSurface(), 2, { roughness: 0.78 }, 2.2),
  bark: () => textured(barkSurface(), 2, { roughness: 1 }),
  fabric: () => std({ map: fabricTexture(), roughness: 0.9 }, 1.2),
  hazard: () => std({ map: hazardTexture(), roughness: 0.6 }, 1),
  /** 危険物ドラム缶(暗がりでも赤が沈まないように少し自発光) */
  danger: () => {
    const map = dangerTexture();
    return std({ map, roughness: 0.34, metalness: 0.45, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16 });
  },
  sign: () => std({ map: signAtlasTexture(), roughness: 0.55, metalness: 0.1 }),
  flannel: () => std({ map: repeated(flannelTexture(), 2, 1.4), roughness: 0.95 }),
  denim: () => std({ map: repeated(denimTexture(), 1, 1), roughness: 0.92 }),
  skin: () => std({ roughness: 0.62 }),
  cloth: () => std({ roughness: 0.88 }),
  leather: () => std({ roughness: 0.48, metalness: 0.05 }),
} satisfies Record<string, () => Kind>;

export type KindName = keyof typeof builders;

const cache = new Map<KindName, Kind>();

/** 初回だけ生成する(テクスチャは全ステージで共有するので破棄しない) */
export function kind(name: KindName): Kind {
  let k = cache.get(name);
  if (!k) cache.set(name, (k = builders[name]()));
  return k;
}
