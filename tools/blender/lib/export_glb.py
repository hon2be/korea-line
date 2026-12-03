# glb 내보내기 래퍼와 매니페스트 갱신. 미터 단위, +Y 위(three 기준), 법선·UV·정점색 포함, 재질 없음, Draco 안 씀
import json
import os
import bpy
from .mesh_ops import activate, tris


def export_glb(ob, path):
    """오브젝트 하나를 glb 로 내보낸다는 뜻. 재질은 비워 두고 three 쪽에서 입힌다"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    activate(ob)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,                       # 블렌더 Z 위 → three Y 위
        export_apply=False,
        export_normals=True,
        export_texcoords=True,
        export_tangents=False,
        export_materials='NONE',               # 재질은 three 에서 입힌다는 뜻
        export_vertex_color='ACTIVE',          # 정점 AO 가 COLOR_0 로 나간다는 뜻
        export_active_vertex_color_when_no_material=True,
        export_draco_mesh_compression_enable=False,   # 디코더 없이 읽게 압축 안 함
        export_cameras=False, export_lights=False, export_animations=False,
        export_extras=False,
    )
    return os.path.getsize(path)


def update_manifest(manifest_path, entry):
    """assets/models/manifest.json 에 id 가 같은 항목을 갈아 끼우거나 덧붙인다는 뜻"""
    data = {'models': []}
    if os.path.exists(manifest_path):
        with open(manifest_path, encoding='utf-8') as f:
            data = json.load(f)
    data['models'] = [m for m in data.get('models', []) if m.get('id') != entry['id']] + [entry]
    with open(manifest_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')


def export_glb_multi(obs, path):
    """오브젝트 여러 개를 한 glb 에 담는다는 뜻(마디마다 이름을 붙여 three 에서 이름으로 꺼낸다. 예: 적새 어두운 덮개 · 흰 양성바름)"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_normals=True, export_texcoords=True, export_tangents=False, export_materials='NONE',
        export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True,
        export_draco_mesh_compression_enable=False, export_cameras=False, export_lights=False,
        export_animations=False, export_extras=False,
    )
    return os.path.getsize(path)
