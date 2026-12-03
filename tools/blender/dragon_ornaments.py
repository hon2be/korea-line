# 근정전 지붕 장식 용두·취두 모델링. 용 머리는 lib/dragon.py 한 벌을 쓰고, 취두는 비늘 몸통(스윕 + 비늘 요철)을 얹는다는 뜻
# 실행: blender -b --python tools/blender/dragon_ornaments.py -- --seed 11 --out assets/models
# 좌표: 블렌더 Z 위. 용두는 정면(코끝)이 -Y → 내보내면 +Z. 취두는 바깥이 +X, 머리가 -X(안쪽)를 본다. 원점은 부재 바닥 쪽
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy
import numpy as np

from lib import rng as R
from lib import mesh_ops as M
from lib import carve as C
from lib.sweep import sweep
from lib.pipeline import xform, lod_copy, join, finish, export_lods
from lib.dragon import dragon_head
from lib.export_glb import update_manifest
from lib.preview import render_views

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
# LOD 별 목표 삼각형(R25 계산은 build-log/parts/09-blender-roof-ornaments.md)
LOD = {'yongdu': {'detail': 5000, 'mid': 1500, 'far': 340}, 'chidu': {'detail': 6000, 'mid': 1800, 'far': 400}}


def parse():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'seed': 11, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True, 'voxel': 0.011, 'only': None}
    i = 0
    while i < len(a):
        k = a[i]
        if k == '--seed': o['seed'] = int(a[i + 1]); i += 1
        elif k == '--out': o['out'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--preview': o['preview'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--voxel': o['voxel'] = float(a[i + 1]); i += 1
        elif k == '--only': o['only'] = a[i + 1]; i += 1
        elif k == '--views':
            o['views'] = [(f'v{n}', float(v.split(',')[0]), float(v.split(',')[1])) for n, v in enumerate(a[i + 1].split(';'))]; i += 1
        elif k == '--no-manifest': o['manifest'] = False
        i += 1
    return o


def carve_and_build(B, thin, rng, opts, name, scale_fn=None, grooves=None, facets=(150, 30), noise=0.0016):
    """조각 모음 → 보셀 리메시 → 깎기. thin 은 리메시에서 빼 두었다가 마지막에 붙일 얇은 조각(수염)"""
    raw, face_tags = B.build(name + '_raw')
    M.voxel_remesh(raw, opts['voxel'])
    M.clean_loose(raw, 40)
    src, _ = B.build(name + '_src')
    V = M.verts(raw)
    tag = M.nearest_tag(src, face_tags, V)
    bpy.data.objects.remove(src, do_unlink=True)
    wbody = np.where(tag == 0, 1.0, 0.0)
    M.smooth_verts(raw, 1, 0.5)
    V = M.verts(raw); N = M.normals(raw)
    V = C.facet_cuts(V, N, rng, facets[0], (0.03, 0.09), (0.002, 0.006), wbody)
    V = C.facet_cuts(V, N, rng, facets[1], (0.09, 0.2), (0.004, 0.011), wbody)
    M.set_verts(raw, V)
    M.smooth_verts(raw, 1, 0.22)
    V = M.verts(raw); N = M.normals(raw)
    if scale_fn:
        V = scale_fn(V, N, wbody)
        M.set_verts(raw, V); N = M.normals(raw)
    if grooves:
        for pts, w, d in grooves:
            V = C.groove(V, N, pts, w, d, weight=wbody, lip=0.1)
    V = C.noise_displace(V, N, opts['seed'], noise, 38.0, 3, weight=0.4 + 0.6 * wbody)
    V = C.chisel_marks(V, N, (0.3, 0.5, 1.0), opts['seed'] + 3, noise * 0.5, 0.03, weight=wbody)
    M.set_verts(raw, V)
    M.clean_loose(raw, 40)
    M.weld(raw, 2e-5)
    return raw


def thin_object(thin_vfs, name):
    from lib.mesh_ops import Builder
    b = Builder()
    for vf in thin_vfs:
        b.add(vf, 3)
    ob, _ = b.build(name)
    return ob


def make_yongdu(opts):
    rng = R.make(opts['seed'])
    B, thin = M.Builder(), []

    def add(vf, tag):
        vf = xform(vf, scale=1.15, loc=(0, 0.05, -0.3))   # 코끝 +1.1, 목 뒤 -0.8 쯤이 옛 모델 범위라는 뜻
        (thin.append(vf) if tag == 3 else B.add(vf, tag))

    dragon_head(add, rng, open_ang=0.36)
    # 눈과 입 둘레 칼 홈. 좌표는 같은 머리 틀 좌표를 같은 변환으로 옮겨 쓴다
    T = lambda f, x, z: np.array(xform((np.array([[x, -f, z]]), None), scale=1.15, loc=(0, 0.05, -0.3))[0][0])
    gr = []
    for s in (-1, 1):
        c = T(0.55, s * 0.31, 0.6)
        e1 = np.array([1.0, 0, 0]) * s; e2 = np.array([0, 0, 1.0])
        eye_ring = np.array([c + 0.13 * (math.cos(t) * np.array([s * 0.7, -0.7, 0]) + math.sin(t) * e2) for t in np.linspace(0, 2 * math.pi, 26)])
        gr.append((eye_ring, 0.02, 0.028))
        gr.append((np.array([T(1.0, s * 0.1, 0.5), T(0.8, s * 0.2, 0.52), T(0.62, s * 0.2, 0.46)]), 0.022, 0.02))   # 콧등 옆 주름
    gr.append((np.array([T(0.2, 0, 0.9), T(0.5, 0, 0.78), T(0.85, 0, 0.62), T(1.08, 0, 0.55)]), 0.02, -0.014))   # 코 등성이
    raw = carve_and_build(B, thin, rng, opts, 'yongdu', grooves=gr)
    return raw, thin


def make_chidu(opts):
    rng = R.make(opts['seed'] + 5)
    B, thin = M.Builder(), []
    # 몸통: 아래가 넓고 위로 갈수록 좁아지며 S 자로 휘는 비늘 기둥(x 바깥 +). 폭은 z
    path = [(0.05, 0, 0.0), (0.12, 0, 0.45), (0.0, 0, 0.9), (0.1, 0, 1.2), (0.16, 0, 1.4)]
    B.add(sweep(path, [0.44, 0.42, 0.38, 0.33, 0.3], [0.6, 0.56, 0.5, 0.4, 0.32], up=(1, 0, 0), sides=26, exp=2.6, per=10), 0)
    # 아래 받침(용마루 위에 앉는 넓은 기와 바닥)
    B.add(sweep([(-0.62, 0, 0.1), (0.0, 0, 0.1), (0.72, 0, 0.1)], [0.4, 0.42, 0.38], [0.12, 0.14, 0.12], up=(0, 0, 1), sides=16, exp=3.6, per=6), 0)
    # 등지느러미: 바깥 등줄기에서 뒤로 휘며 솟는 불꽃 뿔 여섯 개
    for i in range(6):
        z0 = 0.25 + i * 0.19
        x0 = 0.55 - 0.05 * i + (0.06 if i % 2 else 0)
        L = 0.4 - 0.025 * i
        q = [(x0 - 0.06, 0, z0), (x0 + 0.04 * L / 0.3, 0, z0 + 0.4 * L), (x0 + 0.5 * L, 0, z0 + 0.8 * L), (x0 + 0.62 * L, 0, z0 + 1.2 * L)]
        B.add(sweep(q, [0.1, 0.085, 0.055, 0.015], [0.1 - 0.05, 0.09 - 0.04, 0.05, 0.015], up=(1, 0, 0), sides=10, exp=2.8, per=6), 1)
    # 옆구리 지느러미(양쪽 위로 휘는 날개 돌기 두 쌍)
    for s in (-1, 1):
        for z0 in (0.55, 1.0):
            q = [(0.05, s * 0.25, z0), (0.0, s * 0.42, z0 + 0.1), (-0.06, s * 0.56, z0 + 0.26)]
            B.add(sweep(q, [0.05, 0.04, 0.012], [0.12, 0.11, 0.02], up=(1, 0, 0), sides=10, exp=2.6, per=6), 1)

    # 머리: 안쪽(-x)을 보게 돌려 목 위에 얹는다
    def add(vf, tag):
        vf = xform(vf, rot=(0, 0, math.radians(-90)), scale=1.0, loc=(0.1, 0, 1.55))
        vf = xform(vf, rot=(0, 0.2, 0), scale=1.0, loc=(0, 0, 0))   # 코끝이 살짝 숙게 기운다는 뜻
        (thin.append(vf) if tag == 3 else B.add(vf, tag))

    dragon_head(add, rng, open_ang=0.28, neck=False)

    def scale_fn(V, N, w):
        return C.scales(V, N, (0.1, 0), 0.15, 15, 0.018, (0.12, 1.3), weight=w)

    raw = carve_and_build(B, thin, rng, opts, 'chidu', scale_fn=scale_fn)
    return raw, thin


def tone_yongdu(P):
    """정점 기본색(선형): 회청 기와 톤에 위쪽 갈기는 조금 밝게, 입 안쪽은 붉게. 위치만으로 정한다는 뜻"""
    P = np.asarray(P)
    base = np.array([0.08, 0.092, 0.118])
    n = R.value_noise(P, 31, 5.0)[:, None]
    c = base[None, :] * (0.8 + 0.5 * n)
    return c


def tone_chidu(P):
    """비늘 줄마다 청회·갈회·녹회·회보라가 번갈아 바뀌는 기본색(선형)이라는 뜻"""
    P = np.asarray(P)
    TONES = np.array([[0.065, 0.088, 0.135], [0.125, 0.1, 0.09], [0.08, 0.125, 0.11], [0.115, 0.11, 0.14]])
    row = np.floor(P[:, 2] / 0.15).astype(int) % 4
    c = TONES[row] * (0.85 + 0.35 * R.value_noise(P, 7, 6.0)[:, None])
    head = (P[:, 2] > 1.4)[:, None]
    return np.where(head, np.array([0.08, 0.092, 0.118])[None, :] * (0.8 + 0.5 * R.value_noise(P, 31, 5.0)[:, None]), c)


def build_model(name, raw, thin_vfs, opts, tone, ao_dist):
    obs = {}
    for lod, target in LOD[name].items():
        ob = lod_copy(raw, f'{name}_{lod}', target)
        if thin_vfs and lod != 'far':
            th = thin_object(thin_vfs, f'{name}_thin_{lod}')
            M.decimate(th, 700 if lod == 'detail' else 220) if M.tris(th) > 700 else None
            ob = join([ob, th], f'{name}_{lod}')
        finish(ob, opts['seed'], tone=tone, ao_dist=ao_dist, ao_floor=0.4)
        obs[lod] = ob
    return obs


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    results = {}
    for name, maker, tone, aod in (('yongdu', make_yongdu, tone_yongdu, 0.3), ('chidu', make_chidu, tone_chidu, 0.3)):
        if opts['only'] and opts['only'] != name:
            continue
        raw, thin = maker(opts)
        print(f'[{name}] 고해상 삼각형 {M.tris(raw)}')
        obs = build_model(name, raw, thin, opts, tone, aod)
        bpy.data.objects.remove(raw, do_unlink=True)
        files, sizes, tris = export_lods(obs, opts['out'], name)
        print(f'[{name}] 삼각형 {tris} 크기 {sizes}')
        results[name] = (files, tris, obs)
        if opts['preview']:
            render_views([obs['detail']], opts['preview'].replace('.png', f'-{name}.png'), views=opts.get('views'), size=640, dist=(5.2 if name == 'yongdu' else 7.0), lens=60)
            for ob in obs.values():   # 다음 모델 미리보기에 겹치지 않게 치운다는 뜻
                bpy.data.objects.remove(ob, do_unlink=True)
    if opts['manifest']:
        for name, (files, tris, _) in results.items():
            update_manifest(os.path.join(opts['out'], 'manifest.json'), {
                'id': name, 'files': files, 'generator': 'tools/blender/dragon_ornaments.py', 'seed': opts['seed'] + (5 if name == 'chidu' else 0),
                'blender': bpy.app.version_string, 'tris': tris, 'units': 'm',
                'axes': ('+Y 위 · 정면(코끝) +Z · 원점은 머리 틀 목 쪽(마루 끝에 박히는 자리)' if name == 'yongdu' else '+Y 위 · 바깥 +X(머리는 -X, 즉 용마루 안쪽을 봄) · 원점은 몸통 바닥 가운데'),
                'uv': '상자 투영 미터 좌표', 'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(기본색 × 정점 AO, 선형 RGB)',
                'use': ('추녀마루 끝 용두 (근정전 8 · 근정문 4 · 행각 등 합쳐 장면 24 안팎)' if name == 'yongdu' else '용마루 양끝 취두 (장면 8 안팎)'),
                'note': '재질은 three 쪽(library ornament-clay). 형태는 일반 규범과 로드뷰 실루엣 기반 추정 — 눈·이빨·수염·갈기·비늘 세부는 근거 없음',
            })


main()
