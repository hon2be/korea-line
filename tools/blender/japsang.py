# 추녀마루 위 잡상(서유기 신상) 모델링. 어우야담 순서의 앞 일곱 상(대당사부·손행자·저팔계·사화상·이귀박·이구룡·마화상)을 따로 만든다는 뜻
# 순서는 『경복궁의 장식기와』(2023) p.075-076 기준이고 근정전 잡상 7개가 앞 7종이다(build-log/research/01-heritage-ornaments.md 3절)
# 실행: blender -b --python tools/blender/japsang.py -- --seed 21 --out assets/models
# 좌표: 블렌더 Z 위, 정면 -Y → 내보내면 +Z. 원점은 받침 바닥 가운데, 높이 약 0.6m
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
from lib.pipeline import lod_copy, finish, export_lods
from lib.export_glb import update_manifest
from lib.preview import render_views

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
LOD = {'detail': 2600, 'mid': 750, 'far': 180}
KINDS = ['daedang', 'sonhaeng', 'jeopal', 'sahwa', 'igwibak', 'igurong', 'mahwa']   # 대당사부 · 손행자 · 저팔계 · 사화상 · 이귀박 · 이구룡 · 마화상 (보고서 순서)


def P(f, x, z):
    return (x, -f, z)


def pts(lst):
    return [P(*p) for p in lst]


def ring_path(c, r, n=14, plane='xy'):
    """원 모양 경로(목걸이·머리띠 같은 고리)라는 뜻. plane 'xy' 는 수평 고리"""
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    if plane == 'xy':
        return [(c[0] + r * math.cos(t), c[1] + r * math.sin(t), c[2]) for t in a] + [(c[0] + r, c[1], c[2])]


# 허리를 굽히거나 고개를 숙인 종: 목 위쪽(z 0.36 위)을 앞으로 밀고 내린다는 뜻 (이귀박·마화상. 나머지는 0)
POSE = {'igwibak': (0.085, 0.03), 'mahwa': (0.05, 0.05)}


def build(kind, rng):
    B = M.Builder()
    lean, drop = POSE.get(kind, (0.0, 0.0))

    def hpts(lst):
        out = []
        for f, x, z in lst:
            k = min(1.0, max(0.0, (z - 0.36) / 0.24))
            out.append(P(f + lean * k, x, z - drop * k))
        return out

    s = lambda a=0.004: rng.uniform(-a, a)
    # 받침(기와 위에 앉는 판)과 앉은 무릎
    B.add(sweep([P(0, -0.15, 0.03), P(0, 0.15, 0.03)], [0.11, 0.11], [0.03, 0.03], up=(0, 0, 1), sides=14, exp=3.4, per=3), 2)
    B.add(sweep(pts([(-0.05, 0, 0.1), (0.1, 0, 0.1)]), [0.17, 0.17], [0.07, 0.07], up=(0, 0, 1), sides=16, exp=2.8, per=4), 0)
    belly = 0.17 if kind == 'jeopal' else 0.13
    B.add(sweep(pts([(0, 0, 0.1), (0, 0, 0.27), (0, 0, 0.41)]), [belly, belly - 0.01, 0.13], [belly - 0.03, belly - 0.04, 0.085], up=(0, -1, 0), sides=18, exp=2.3, per=6), 0)
    # 팔: 어깨 → 팔꿈치 → 손. 대당사부는 가슴 앞에서 합장
    for sx in (-1, 1):
        hand = (0.12, sx * 0.025, 0.3) if kind == 'daedang' else (0.11, sx * 0.1, 0.28)
        B.add(sweep(pts([(0, sx * 0.13, 0.39), (0.05, sx * 0.17, 0.28), hand]), [0.045, 0.04, 0.034], [0.045, 0.04, 0.034], sides=10, exp=2.2, per=6), 0)
        B.add(sweep([P(*hand), P(hand[0] + 0.03, hand[1], hand[2] + 0.01)], [0.036, 0.03], [0.036, 0.03], sides=10, exp=2.0, per=3), 0)
    # 목과 머리
    B.add(sweep(hpts([(0, 0, 0.34), (0, 0, 0.5)]), [0.075, 0.07], [0.075, 0.07], sides=12, exp=2.0, per=3), 0)
    B.add(sweep(hpts([(0.0, 0, 0.45), (0.005, 0, 0.51), (0.01, 0, 0.58)]), [0.085, 0.1, 0.085], [0.085, 0.1, 0.09], sides=16, exp=2.3, per=6), 0)
    # 얼굴 공통: 눈두덩·눈·코·귀
    for sx in ((-1, 1) if kind != 'igwibak' else ()):   # 이귀박은 눈이 없다
        B.add(sweep(hpts([(0.06, sx * 0.025, 0.545), (0.065, sx * 0.055, 0.55)]), [0.016, 0.013], [0.012, 0.011], sides=8, exp=2.4, per=3), 0)   # 눈썹뼈
        B.add(sweep(hpts([(0.06, sx * 0.04, 0.525), (0.068, sx * 0.042, 0.525)]), [0.014, 0.014], [0.014, 0.014], sides=10, exp=2.0, per=3), 0)   # 눈알
    if kind == 'daedang':
        B.add(sweep(hpts([(0.07, 0, 0.5), (0.085, 0, 0.495)]), [0.014, 0.012], [0.016, 0.014], sides=8, exp=2.0, per=3), 0)
        B.add(sweep(hpts([(0, 0, 0.57), (0, 0, 0.66), (0, 0, 0.76)]), [0.075, 0.05, 0.014], [0.075, 0.05, 0.014], sides=14, exp=2.2, per=7), 1)   # 뾰족한 승모
        for sx in (-1, 1):
            B.add(sweep(hpts([(0, sx * 0.075, 0.52), (-0.002, sx * 0.095, 0.5), (0, sx * 0.1, 0.46)]), [0.012, 0.014, 0.01], [0.022, 0.03, 0.02], up=(0, -1, 0), sides=8, exp=2.2, per=4), 1)   # 늘어진 귀
        B.add(sweep([(0.075 * math.cos(t), -0.02 - 0.075 * math.sin(t) * 0.8, 0.37) for t in np.linspace(0.3, math.pi - 0.3, 9)], [0.014] * 9, [0.014] * 9, sides=8, exp=2.0, per=2), 1)   # 염주
    elif kind == 'sonhaeng':
        B.add(sweep(hpts([(0.055, 0, 0.5), (0.085, 0, 0.495), (0.1, 0, 0.49)]), [0.036, 0.034, 0.03], [0.026, 0.026, 0.022], sides=12, exp=2.4, per=4), 0)   # 튀어나온 주둥이
        for sx in (-1, 1):
            B.add(sweep(hpts([(0.0, sx * 0.075, 0.53), (0.0, sx * 0.1, 0.535)]), [0.03, 0.028], [0.03, 0.028], sides=10, exp=2.0, per=3), 0)   # 큰 귀
        B.add(sweep(ring_path((0, 0, 0.57), 0.082, 14), [0.011] * 15, [0.011] * 15, sides=7, exp=2.0, per=1), 1) if False else None
        B.add(sweep(hpts([(0.07, -0.075, 0.575), (0.035, -0.08, 0.58), (0.0, -0.08, 0.58), (-0.04, -0.075, 0.575)]), [0.012] * 4, [0.012] * 4, sides=8, exp=2.0, per=4), 1)   # 금고아 머리띠
        B.add(sweep(hpts([(0.07, 0.075, 0.575), (0.035, 0.08, 0.58), (0.0, 0.08, 0.58), (-0.04, 0.075, 0.575)]), [0.012] * 4, [0.012] * 4, sides=8, exp=2.0, per=4), 1)
        # 여의봉: 오른손에서 위아래로 삐져나오는 막대
        B.add(sweep(hpts([(0.12, 0.1, -0.0), (0.12, 0.1, 0.4), (0.12, 0.1, 0.72)]), [0.016, 0.016, 0.016], [0.016, 0.016, 0.016], sides=8, exp=2.0, per=3), 1)
        for z in (0.05, 0.68):
            B.add(sweep(hpts([(0.12, 0.1, z - 0.012), (0.12, 0.1, z + 0.012)]), [0.026, 0.026], [0.026, 0.026], sides=8, exp=2.0, per=2), 1)
        B.add(sweep(hpts([(0, 0, 0.57), (0, 0, 0.62)]), [0.05, 0.03], [0.05, 0.03], sides=10, exp=2.0, per=3), 1)   # 상투
    elif kind == 'jeopal':
        B.add(sweep(hpts([(0.055, 0, 0.5), (0.095, 0, 0.495), (0.115, 0, 0.49)]), [0.04, 0.045, 0.048], [0.034, 0.038, 0.04], sides=14, exp=2.0, per=4), 0)   # 돼지 코
        for sx in (-1, 1):
            B.add(sweep(hpts([(0.0, sx * 0.07, 0.575), (-0.01, sx * 0.12, 0.54), (0.0, sx * 0.14, 0.47)]), [0.012, 0.014, 0.01], [0.04, 0.052, 0.04], up=(0, -1, 0), sides=10, exp=2.2, per=6), 1)   # 큰 귀
        # 쇠스랑: 긴 자루 + 가로대 + 세 발
        B.add(sweep(hpts([(0.11, 0.1, 0.0), (0.11, 0.1, 0.45), (0.11, 0.1, 0.62)]), [0.016] * 3, [0.016] * 3, sides=8, exp=2.0, per=3), 1)
        B.add(sweep([P(0.11, 0.05, 0.62), P(0.11, 0.15, 0.62)], [0.014, 0.014], [0.014, 0.014], sides=8, exp=2.0, per=3), 1)
        for dx in (-0.045, 0.0, 0.045):
            B.add(sweep(hpts([(0.11, 0.1 + dx, 0.62), (0.11, 0.1 + dx, 0.72)]), [0.011, 0.004], [0.011, 0.004], sides=6, exp=2.0, per=3), 1)
        B.add(sweep(hpts([(0, 0, 0.56), (0, 0, 0.6)]), [0.06, 0.04], [0.06, 0.04], sides=10, exp=2.0, per=3), 1)
    elif kind == 'sahwa':
        B.add(sweep(hpts([(0.07, 0, 0.5), (0.085, 0, 0.495)]), [0.016, 0.014], [0.018, 0.016], sides=8, exp=2.0, per=3), 0)
        B.add(sweep(hpts([(0.06, 0, 0.47), (0.055, 0, 0.4), (0.03, 0, 0.3), (0.015, 0, 0.25)]), [0.05, 0.045, 0.03, 0.012], [0.02, 0.025, 0.02, 0.008], up=(0, -1, 0), sides=8, exp=2.4, per=6), 1)   # 수염
        B.add(sweep(hpts([(0, 0, 0.57), (0, 0, 0.64)]), [0.065, 0.05], [0.065, 0.05], sides=10, exp=2.0, per=3), 1)   # 상투
        B.add(sweep([(0.09 * math.cos(t), -0.02 - 0.09 * math.sin(t) * 0.8, 0.37) for t in np.linspace(0.25, math.pi - 0.25, 9)], [0.017] * 9, [0.017] * 9, sides=8, exp=2.0, per=2), 1)   # 해골 목걸이(추정)
        # 월아산: 자루 + 반달 날
        B.add(sweep(hpts([(0.11, 0.1, 0.0), (0.11, 0.1, 0.5), (0.11, 0.1, 0.62)]), [0.016] * 3, [0.016] * 3, sides=8, exp=2.0, per=3), 1)
        arc = [(0.11, 0.1 + 0.07 * math.cos(t), 0.66 + 0.07 * math.sin(t)) for t in np.linspace(math.pi * 1.0, 0.0, 9)]
        B.add(sweep(hpts(arc), [0.014] * 9, [0.026] * 9, up=(0, -1, 0), sides=8, exp=2.4, per=2), 1)
    elif kind == 'igwibak':
        # 눈 없는 얼굴에 머리 위로 여러 갈래 뿔, 굽은 등
        for i, sx in enumerate((-2, -1, 0, 1, 2)):
            B.add(sweep(hpts([(0.0, sx * 0.022, 0.585), (-0.01 - 0.004 * abs(sx), sx * 0.04, 0.66 - 0.012 * abs(sx)), (-0.03, sx * 0.058, 0.72 - 0.03 * abs(sx))]), [0.016, 0.011, 0.003], [0.016, 0.011, 0.003], sides=8, exp=2.0, per=5), 1)
        B.add(sweep(pts([(0.07, 0, 0.5), (0.085, 0, 0.495)]), [0.014, 0.012], [0.014, 0.012], sides=8, exp=2.0, per=3), 0)   # 코
        B.add(sweep(pts([(-0.07, 0, 0.3), (-0.1, 0, 0.42), (-0.06, 0, 0.5)]), [0.1, 0.1, 0.07], [0.07, 0.075, 0.06], up=(0, -1, 0), sides=12, exp=2.2, per=5), 0)   # 굽은 등
    elif kind == 'igurong':
        # 튀어나온 눈, 이마 뿔 한 쌍, 등 돌기
        for sx in (-1, 1):
            B.add(sweep(hpts([(0.065, sx * 0.045, 0.545), (0.09, sx * 0.055, 0.55)]), [0.024, 0.02], [0.024, 0.02], sides=10, exp=2.0, per=3), 0)
            B.add(sweep(hpts([(0.02, sx * 0.04, 0.58), (-0.005, sx * 0.07, 0.65), (-0.04, sx * 0.09, 0.71)]), [0.02, 0.014, 0.004], [0.02, 0.014, 0.004], sides=8, exp=2.0, per=5), 1)
        for z0 in (0.3, 0.38, 0.46):
            B.add(sweep(pts([(-0.1, 0, z0), (-0.15, 0, z0 + 0.03), (-0.19, 0, z0 + 0.1)]), [0.022, 0.016, 0.004], [0.022, 0.016, 0.004], up=(0, -1, 0), sides=8, exp=2.2, per=4), 1)
        B.add(sweep(pts([(0.07, 0, 0.5), (0.1, 0, 0.495)]), [0.02, 0.017], [0.022, 0.018], sides=10, exp=2.0, per=3), 0)   # 큰 코
    else:   # 마화상: 고개를 숙이고 온몸에 화염
        for i, (f0, x0, z0, L) in enumerate(((0.04, -0.12, 0.34, 0.2), (0.04, 0.12, 0.34, 0.2), (-0.08, -0.07, 0.3, 0.22), (-0.08, 0.07, 0.3, 0.22), (0.0, 0.0, 0.5, 0.2), (0.0, -0.06, 0.5, 0.17), (0.0, 0.06, 0.5, 0.17), (0.1, -0.1, 0.2, 0.14), (0.1, 0.1, 0.2, 0.14))):
            B.add(sweep((hpts if z0 > 0.45 else pts)([(f0, x0, z0), (f0 - 0.01, x0 * 1.15, z0 + 0.45 * L), (f0 - 0.04, x0 * 1.1, z0 + 0.8 * L), (f0 - 0.07, x0 * 0.95, z0 + 1.1 * L)]), [0.026, 0.022, 0.014, 0.004], [0.022, 0.018, 0.012, 0.004], up=(0, -1, 0), sides=8, exp=2.4, per=5), 1)
        B.add(sweep(hpts([(0.07, 0, 0.5), (0.085, 0, 0.495)]), [0.016, 0.014], [0.018, 0.016], sides=8, exp=2.0, per=3), 0)
    return B


def make(kind, opts, idx):
    rng = R.make(opts['seed'] + idx * 13)
    B = build(kind, rng)
    raw, face_tags = B.build(f'{kind}_raw')
    M.voxel_remesh(raw, opts['voxel'])
    M.clean_loose(raw, 30)
    src, _ = B.build(f'{kind}_src')
    V = M.verts(raw)
    tag = M.nearest_tag(src, face_tags, V)
    bpy.data.objects.remove(src, do_unlink=True)
    w = np.where(tag == 0, 1.0, np.where(tag == 2, 0.5, 0.0))
    M.smooth_verts(raw, 1, 0.5)
    V = M.verts(raw); N = M.normals(raw)
    V = C.facet_cuts(V, N, rng, 90, (0.012, 0.035), (0.0007, 0.002), w)
    V = C.facet_cuts(V, N, rng, 14, (0.035, 0.07), (0.0015, 0.0035), w)
    M.set_verts(raw, V); M.smooth_verts(raw, 1, 0.2)
    V = M.verts(raw); N = M.normals(raw)
    Pm = lambda l: np.array([P(*p) for p in l])
    # 옷 주름 칼 홈: 가슴 앞에서 아래로 흐르는 선과 소매·무릎 선
    for x in (-0.05, 0.0, 0.05):
        V = C.groove(V, N, Pm([(0.1, x, 0.34), (0.115 + abs(x) * 0.2, x * 1.2, 0.22), (0.12, x * 1.5, 0.12)]), 0.0045, 0.0032, weight=w, lip=0.1)
    for sx in (-1, 1):
        V = C.groove(V, N, Pm([(0.02, sx * 0.12, 0.34), (0.06, sx * 0.15, 0.27), (0.1, sx * 0.1, 0.27)]), 0.004, 0.003, weight=w)
        V = C.groove(V, N, Pm([(0.07, sx * 0.04, 0.545), (0.073, sx * 0.0, 0.54)]), 0.003, 0.0025, weight=w)
    V = C.groove(V, N, Pm([(0.085, -0.03, 0.47), (0.088, 0.0, 0.468), (0.085, 0.03, 0.47)]), 0.0028, 0.0035, weight=w)   # 입 가름선
    V = C.noise_displace(V, N, opts['seed'] + idx, 0.0007, 160.0, 2, weight=0.4 + 0.6 * w)
    M.set_verts(raw, V)
    M.clean_loose(raw, 30)
    M.weld(raw, 1e-5)
    return raw


def tone(Pm):
    """정점 기본색(선형): 청회 토기 톤. 얼굴·손은 조금 밝다는 뜻"""
    Pm = np.asarray(Pm)
    n = R.value_noise(Pm, 5, 18.0)[:, None]
    base = np.array([0.085, 0.095, 0.118])[None, :] * (0.8 + 0.45 * n)
    face = ((Pm[:, 2] > 0.46) & (Pm[:, 2] < 0.6))[:, None]
    return np.where(face, base * 1.5, base)


def parse():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'seed': 21, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True, 'voxel': 0.0035, 'kinds': KINDS}
    i = 0
    while i < len(a):
        k = a[i]
        if k == '--seed': o['seed'] = int(a[i + 1]); i += 1
        elif k == '--out': o['out'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--preview': o['preview'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--kinds': o['kinds'] = a[i + 1].split(','); i += 1
        elif k == '--no-manifest': o['manifest'] = False
        elif k == '--views':
            o['views'] = [(f'v{n}', float(v.split(',')[0]), float(v.split(',')[1])) for n, v in enumerate(a[i + 1].split(';'))]; i += 1
        i += 1
    return o


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    entries = []
    for idx, kind in enumerate(KINDS):
        if kind not in opts['kinds']:
            continue
        raw = make(kind, opts, idx)
        obs = {}
        for lod, target in LOD.items():
            ob = lod_copy(raw, f'japsang_{kind}_{lod}', target)
            finish(ob, opts['seed'] + idx, tone=tone, ao_dist=0.08, ao_rays=22, ao_floor=0.4)
            obs[lod] = ob
        bpy.data.objects.remove(raw, do_unlink=True)
        files, sizes, tris = export_lods(obs, opts['out'], f'japsang-{kind}')
        print(f'[japsang-{kind}] 삼각형 {tris} 크기 {sizes}')
        entries.append({'id': f'japsang-{kind}', 'files': files, 'tris': tris})
        if opts['preview']:
            render_views([obs['detail']], opts['preview'].replace('.png', f'-{kind}.png'), views=opts.get('views'), size=520, dist=1.6, lens=60, focus=np.array([0, 0, 0.33]))
        for ob in obs.values():   # 다음 종 미리보기에 겹쳐 보이지 않게 치운다는 뜻
            bpy.data.objects.remove(ob, do_unlink=True)
    if opts['manifest']:
        for e in entries:
            update_manifest(os.path.join(opts['out'], 'manifest.json'), {
                **e, 'generator': 'tools/blender/japsang.py', 'seed': opts['seed'], 'blender': bpy.app.version_string, 'units': 'm',
                'axes': '+Y 위 · 정면 +Z · 원점은 받침 바닥 가운데', 'uv': '상자 투영 미터 좌표',
                'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(기본색 × 정점 AO, 선형 RGB)',
                'use': '추녀마루 위 잡상 줄(근정전 상·하층 추녀마루 하나에 7, 장면 합계 96 안팎)',
                'note': '종류와 순서는 경복궁의 장식기와(2023) p.075-076 의 어우야담 정리: 대당사부·손행자·저팔계·사화상·이귀박·이구룡·마화상(근정전 7개). 이귀박은 눈 없음+여러 갈래 뿔, 이구룡은 튀어나온 눈+뿔+등 돌기, 마화상은 고개 숙임+화염(보고서 서술). 손에 든 물건은 보고서에 없어 서유기 도상 추정, 얼굴·옷 세부도 추정. 모델은 높이 0.6~0.76m 로 구웠고 실물(306~322mm, 손행자 약 400mm)에 맞추는 배율은 지붕 쪽에서 준다',
            })


main()
