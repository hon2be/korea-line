// 처마·용마루 블렌더 모델(tools/blender/makse.py · ridgecap.py · maguri.py · saraehead.py → assets/models)을 읽는 자리라는 뜻.
// 다른 모델 묶음(model-assets.js)과 따로 둔 건 서로 같은 파일을 동시에 고치지 않으려는 것이고, 실패하면 undefined 로 두어 옛 코드 모델로 돌아간다
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const urls = import.meta.glob('../../assets/models/*.glb', { eager: true, query: '?url', import: 'default' });
const loader = new GLTFLoader();
const flag = (k) => new URLSearchParams(location.search).get(k) === 'old';   // ?makse=old 처럼 옛 코드 모델과 비교·측정하는 스위치라는 뜻

/** glb 하나의 메시를 이름별 지오메트리로 돌려준다는 뜻 (월드 변환은 지오메트리에 굽는다). 메시가 하나뿐이면 이름은 'all' */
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
    out[o.name.replace(/\.?\d{3}$/, '') || 'all'] = g;   // 블렌더가 붙인 .001 꼬리표(three 가 점을 지워 001 로 남긴 것 포함)는 뗀다는 뜻
  });
  if (!Object.keys(out).length) throw new Error(`메시가 없어요: ${file}`);
  return out;
}

/** stem-detail · mid · far 세 파일을 읽는다는 뜻. 지오메트리가 하나뿐이면 geo 를 그대로, 여럿이면 이름별 객체를 돌려준다 */
async function loadSet(stem, switchName, levels = ['detail', 'mid', 'far']) {
  if (flag(switchName)) return undefined;
  try {
    const sets = await Promise.all(levels.map((k) => geometriesOf(`${stem}-${k}.glb`)));
    const out = {};
    levels.forEach((k, i) => { const keys = Object.keys(sets[i]); out[k] = keys.length === 1 ? sets[i][keys[0]] : sets[i]; });
    return out;
  } catch (e) {
    console.warn(`[model-assets-roof] ${stem} glb 를 못 읽어서 옛 코드 모델을 씁니다:`, e.message);
    return undefined;
  }
}

/** 처마·용마루 모델을 한 번에 읽는다는 뜻. 새 모델은 여기에 줄을 늘린다 */
export async function loadRoofModels() {
  const [makse, ridgecap, maguri, saraehead, chunyeohead] = await Promise.all([
    loadSet('makse', 'makse'), loadSet('ridgecap', 'ridgecap', ['detail']), loadSet('maguri', 'maguri', ['detail', 'mid']), loadSet('saraehead', 'saraehead', ['detail', 'mid']),
    loadSet('chunyeohead', 'chunyeohead', ['detail', 'mid']),
  ]);
  return { makse, ridgecap, maguri, saraehead, chunyeohead };
}
