// 광장 소품 블렌더 모델(tools/blender/wall_stone.py → assets/models)을 읽는 자리라는 뜻.
// 다른 모델 묶음과 따로 둔 건 같은 파일을 동시에 고치지 않으려는 것이고, 실패하면 undefined 로 두어 부품이 상자 돌로 대신한다
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const urls = import.meta.glob('../../assets/models/wall-stone-*.glb', { eager: true, query: '?url', import: 'default' });
const loader = new GLTFLoader();

/** glb 하나의 메시를 이름별 지오메트리로 돌려준다는 뜻 (월드 변환은 지오메트리에 굽는다) */
async function geometriesOf(file) {
  const url = urls[`../../assets/models/${file}`];
  if (!url) throw new Error(`모델 파일이 없어요: ${file}`);
  const gltf = await loader.loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const out = {};
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    out[o.name.replace(/\.?\d{3}$/, '')] = g;
  });
  if (!Object.keys(out).length) throw new Error(`메시가 없어요: ${file}`);
  return out;
}

/** 석축 성돌 셋(blk0~2)을 상세·중간 두 단계로 읽는다는 뜻. ?wallstone=old 면 상자 돌로 대신 */
async function loadWallStone() {
  if (new URLSearchParams(location.search).get('wallstone') === 'old') return undefined;
  try {
    const [detail, mid] = await Promise.all(['detail', 'mid'].map((k) => geometriesOf(`wall-stone-${k}.glb`)));
    return { detail, mid };
  } catch (e) {
    console.warn('[model-assets-props] wall-stone glb 를 못 읽어서 상자 돌을 씁니다:', e.message);
    return undefined;
  }
}

/** 소품 모델을 한 번에 읽는다는 뜻. 새 모델은 여기에 줄을 늘린다 */
export async function loadPropModels() {
  return { wallStone: await loadWallStone() };
}
