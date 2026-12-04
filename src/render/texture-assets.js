// 구워 둔 PNG 텍스처(assets/textures)를 불러오는 자리. 생성 스크립트는 tools/texgen 이라는 뜻
import * as THREE from 'three/webgpu';

// 빌드하면 해시 붙은 상대 경로로 풀리고, 개발 서버에서는 원래 경로 그대로 나온다는 뜻
const urls = import.meta.glob('../../assets/textures/**/*.png', { eager: true, query: '?url', import: 'default' });
const loader = new THREE.TextureLoader();

const load = (rel, { srgb = false, wrapU = true, wrapV = true } = {}) => {
  const url = urls[`../../assets/textures/${rel}`];
  if (!url) throw new Error(`텍스처 파일이 없어요: ${rel}`);
  const t = loader.load(url);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;   // 색만 sRGB 고 나머지는 숫자 데이터라는 뜻
  t.wrapS = wrapU ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = wrapV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  return t;
};

const set = (cat, id, o = {}) => ({
  albedo: load(`${cat}/${id}_albedo.png`, { srgb: true, ...o }),
  normal: load(`${cat}/${id}_normal.png`, o),
  roughness: load(`${cat}/${id}_roughness.png`, o),
  ao: load(`${cat}/${id}_ao.png`, o),
});

/** 7종 28장을 한 번에 올린다는 뜻. 장면이 쓰는 건 필요한 것만 꺼내 가면 된다 */
export function loadTextureAssets() {
  return {
    bakseok: set('stone', 'granite-bakseok'),
    bakseokSlab: set('stone', 'granite-bakseok-tile', { wrapU: false, wrapV: false }),
    column: set('wood', 'wood-column', { wrapV: false }),         // 둘레(u)만 이어진다는 뜻
    roofTile: set('roof', 'roof-tile-gray'),
    plaster: set('plaster', 'plaster-wall'),
    paver: set('paving', 'paver-brick'),                           // 광장 포장벽돌 (3.2m 한 장)
    paverBand: set('paving', 'paver-brick-band', { wrapU: false }),   // 줄무늬 띠(폭 1.6m 안 이어짐, 길이로만 이어짐)
  };
}
