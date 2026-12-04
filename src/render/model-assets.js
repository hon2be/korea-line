// 블렌더로 만들어 내보낸 glb(assets/models)를 부팅 때 한 번 읽는 자리. 생성 스크립트는 tools/blender 라는 뜻
// 읽기 실패해도 장면이 멈추면 안 돼서, 모델마다 실패하면 undefined 로 두고 호출한 쪽이 옛 코드 모델로 돌아간다는 뜻
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadRoofModels } from './model-assets-roof.js';   // 처마·용마루 모델은 따로 읽는다는 뜻

// 빌드하면 해시 붙은 경로로 풀리고, 개발 서버에서는 원래 경로 그대로 나온다는 뜻
const urls = import.meta.glob('../../assets/models/*.glb', { eager: true, query: '?url', import: 'default' });
const loader = new GLTFLoader();

/** glb 하나에서 메시 지오메트리를 모아 돌려준다는 뜻(월드 변환은 지오메트리에 굽는다) */
async function geometryOf(file) {
  const url = urls[`../../assets/models/${file}`];
  if (!url) throw new Error(`모델 파일이 없어요: ${file}`);
  const gltf = await loader.loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  let geo = null;
  gltf.scene.traverse((o) => { if (o.isMesh && !geo) { geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); } });
  if (!geo) throw new Error(`메시가 없어요: ${file}`);
  return geo;
}

/** LOD 셋(상세·중간·단순)을 읽는다는 뜻. 하나라도 실패하면 통째로 undefined 이고 호출한 쪽이 옛 코드 모델로 돌아간다 */
async function loadLods(stem, flag) {
  if (new URLSearchParams(location.search).get(flag) === 'old') return undefined;   // 옛 코드 모델 강제 스위치
  try {
    const [detail, mid, far] = await Promise.all(['detail', 'mid', 'far'].map((k) => geometryOf(`${stem}-${k}.glb`)));
    return { detail, mid, far };
  } catch (e) {
    console.warn(`[model-assets] ${stem} glb 를 못 읽어서 옛 코드 모델을 씁니다:`, e.message);
    return undefined;
  }
}

const JAPSANG_KINDS = ['daedang', 'sonhaeng', 'jeopal', 'sahwa', 'igwibak', 'igurong', 'mahwa'];   // 대당사부 · 손행자 · 저팔계 · 사화상 · 이귀박 · 이구룡 · 마화상 (tools/blender/japsang.py 와 같은 순서)

/** 서수상 LOD 셋을 읽는다는 뜻. 기본 해치는 필수(실패하면 통째로 undefined), 말·이리는 없으면 undefined 로 두고 해치로 대신한다 */
async function loadSeosu() {
  if (new URLSearchParams(location.search).get('seosu') === 'old') return undefined;   // 옛 코드 모델과 비교·측정하려는 스위치라는 뜻
  const base = await loadLods('seosu', 'seosu-base-none');
  if (!base) return undefined;
  const [horse, wolf] = await Promise.all([loadLods('seosu-horse', 'seosu-horse-none'), loadLods('seosu-wolf', 'seosu-wolf-none')]);
  return { ...base, horse, wolf };
}

/** 잡상 일곱 종을 읽는다는 뜻. 하나라도 실패하면 통째로 undefined */
async function loadJapsang() {
  if (new URLSearchParams(location.search).get('japsang') === 'old') return undefined;
  const sets = await Promise.all(JAPSANG_KINDS.map((k) => loadLods(`japsang-${k}`, 'japsang-none')));
  return sets.every(Boolean) ? sets : undefined;
}

/** 모델 묶음을 한 번에 읽는다는 뜻. 새 모델은 여기에 줄을 늘린다 */
export async function loadModelAssets() {
  const [seosu, yongdu, chidu, japsang] = await Promise.all([loadSeosu(), loadLods('yongdu', 'yongdu'), loadLods('chidu', 'chidu'), loadJapsang()]);
  return { seosu, yongdu, chidu, japsang, ...(await loadRoofModels()) };
}
