# 정자 지붕 꼭대기 장식 절병통(받침 · 연꽃잎 · 병 몸통 · 마디 고리 · 보주 · 침)을 빚는다는 뜻.
# 남산 팔각정 로드뷰(2014)에서 꼭대기에 층진 뾰족 장식이 보여서 그 윤곽을 읽어 회전체 + 꽃잎 스윕으로 만든 것(실측 아님, 높이 약 1.1m 는 추정)
# 실행: blender -b --python tools/blender/pavilion_finial.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
# 좌표는 three 기준: +Y 위 · 원점은 받침 아랫면 가운데
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy
import numpy as np

from lib import mesh_ops as M
from lib.sweep import sweep as sweep_tube, revolve
from lib.paint import srgb_to_linear, paint_faces_with_ao
from lib.export_glb import export_glb, update_manifest
from lib.preview import render_views
from lib.relief import join_objects
from lib import carve as CV

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
# 청동·기와 흙빛 사이의 짙은 회청색(지붕 장식과 같은 계열) 위에 연꽃잎만 연한 띠
C_BODY, C_PETAL, C_RING = 0x4a4f55, 0x6d7279, 0x2b2f34

# (반지름, 높이): 네모 받침 → 오목한 목 → 병 몸통 → 마디 고리 → 윗 보주 → 침
PROFILE = [
    (0.0, 0.0), (0.30, 0.0), (0.32, 0.02), (0.31, 0.07), (0.25, 0.10), (0.255, 0.13), (0.20, 0.16), (0.14, 0.215), (0.12, 0.26),
    (0.17, 0.31), (0.215, 0.40), (0.23, 0.48), (0.205, 0.57), (0.14, 0.64), (0.095, 0.675),
    (0.12, 0.69), (0.125, 0.715), (0.095, 0.73), (0.06, 0.745),
    (0.135, 0.79), (0.15, 0.85), (0.125, 0.92), (0.07, 0.97), (0.04, 0.995),
    (0.05, 1.01), (0.05, 1.03), (0.035, 1.05), (0.022, 1.12), (0.0, 1.22),
]


def parse():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'seed': 7, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True, 'size': 640}
    i = 0
    while i < len(a):
        k = a[i]
        if k == '--seed': o['seed'] = int(a[i + 1]); i += 1
        elif k == '--out': o['out'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--preview': o['preview'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--size': o['size'] = int(a[i + 1]); i += 1
        elif k == '--no-manifest': o['manifest'] = False
        i += 1
    return o


def mk(name, V, F):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in np.asarray(V, float)], [], [tuple(f) for f in F])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    M.recalc(ob)
    return ob


def build(seed, sides, petals, subdiv):
    prof = np.array(PROFILE)
    if subdiv:
        # 윤곽 점 사이를 한 번 더 나눠 곡선이 둥글게 보이게 한다는 뜻
        mid = (prof[:-1] + prof[1:]) / 2
        out = [prof[0]]
        for a, m in zip(prof[1:], mid):
            out += [m, a]
        prof = np.array(out)
    V, F = revolve(prof, sides=sides)
    parts = [mk('body', V, F)]
    # 병 몸통 아래에 둘러 선 연꽃잎(복련): 바깥으로 벌어져 위로 치켜 올라간다
    for k in range(petals):
        a = (k + 0.5) / petals * 2 * math.pi
        d = np.array([math.cos(a), math.sin(a)])
        path = [(d[0] * 0.17, d[1] * 0.17, 0.115), (d[0] * 0.235, d[1] * 0.235, 0.125), (d[0] * 0.29, d[1] * 0.29, 0.16), (d[0] * 0.30, d[1] * 0.30, 0.215)]
        Vp, Fp = sweep_tube(path, [0.04, 0.052, 0.04, 0.012], [0.012, 0.016, 0.014, 0.008], up=(0, 0, 1), sides=6, per=2)
        parts.append(mk(f'petal{k}', Vp, Fp))
    ob = join_objects(parts, 'finial')
    return ob


def color(P):
    lin = srgb_to_linear
    col = np.tile(lin(C_BODY), (len(P), 1))
    r = np.hypot(P[:, 0], P[:, 1])
    z = P[:, 2]
    col[(z < 0.25) & (r > 0.16)] = lin(C_PETAL)
    for z0 in (0.70, 0.76):   # 마디 고리
        col[np.abs(z - z0) < 0.03] = lin(C_RING)
    return col


def finish(ob, seed, rays, dist):
    M.shade(ob, 40.0)
    M.box_uv(ob, 1.0)
    paint_faces_with_ao(ob, color, rays=rays, dist=dist, seed=seed, ao_floor=0.4)


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    seed = opts['seed']
    obs = {'detail': build(seed, 36, 12, True), 'mid': build(seed, 18, 8, False), 'far': build(seed, 8, 0, False)}
    # 상세에는 돌 같은 잔 요철을 아주 얕게 준다(청동 주물이 아니라 구운 흙 장식 느낌)
    V = M.verts(obs['detail'])
    N = M.normals(obs['detail'])
    M.set_verts(obs['detail'], CV.noise_displace(V, N, seed, 0.0016, 22.0, octaves=2))
    M.bevel(obs['detail'], 0.003, 35.0, 1)
    M.decimate(obs['mid'], 700)
    M.decimate(obs['far'], 90)
    for k, ob in obs.items():
        finish(ob, seed, 26 if k == 'detail' else 14, 0.05)
    tris = {k: M.tris(o) for k, o in obs.items()}
    print('[pavilion-finial] 삼각형', tris)
    files = []
    for k, ob in obs.items():
        fn = f'pavilion-finial-{k}.glb'
        print(fn, export_glb(ob, os.path.join(opts['out'], fn)))
        files.append(fn)
    if opts['preview']:
        render_views([obs['detail']], opts['preview'], views=[('front', 0, 6), ('q', 50, 18), ('side', 90, 4), ('top', 20, 55)], size=opts['size'], dist=2.6, lens=60, vcol=True, focus=(0.0, 0.0, 0.6))
    if opts['manifest']:
        update_manifest(os.path.join(opts['out'], 'manifest.json'), {
            'id': 'pavilion-finial', 'files': files,
            'generator': 'tools/blender/pavilion_finial.py', 'seed': seed, 'blender': bpy.app.version_string, 'tris': tris, 'units': 'm',
            'axes': '+Y 위 · 원점은 받침 아랫면 가운데 · 높이 1.22 · 받침 지름 약 0.64 (m)',
            'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색만 읽음)',
            'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(칠한 색 × 정점 AO, 선형 RGB)',
            'use': '정자 지붕 꼭대기 절병통 한 개(상세 25m 안 · 중간 70m 안 · 그 밖 단순)',
            'note': '층진 병 윤곽은 로드뷰 2014 의 눈대중 해석이다. 치수 · 마디 수 · 연꽃잎 수는 추정이고 실측 아님. 재질은 three 에서 입힘',
        })


main()
