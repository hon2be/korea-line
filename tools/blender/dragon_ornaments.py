# 근정전 지붕 장식 용두·취두 모델링. 용 머리는 lib/dragon.py 한 벌을 쓴다는 뜻
# 근거는 build-log/research/01-heritage-ornaments.md (AG-H2). 크기는 미터 그대로 구워서 지붕에서 배율 없이 쓴다
#  · 취두: 근정전은 3유형. 마루를 물지 않고 마루 끝에 서며, 하단 받침 위 중심부에 용머리, 위로 몸통·꼬리·여의주, 옆면에 용문
#  · 용두: 근정전 수습품은 1유형(입 벌려 이빨, 이마 뿔 없음). 높이 345 · 너비 490 · 두께 127mm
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
    o = {'seed': 11, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True, 'voxel': None, 'only': None}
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


def carve_and_build(B, thin, rng, opts, name, voxel, k=1.0, scale_fn=None, grooves=None, facets=(150, 30), noise=0.0016):
    """조각 모음 → 보셀 리메시 → 깎기. thin 은 리메시에서 빼 두었다가 마지막에 붙일 얇은 조각(수염).
    k 는 칼자국·요철 크기에 곱하는 배율(모델이 작을수록 작게 친다는 뜻)"""
    raw, face_tags = B.build(name + '_raw')
    M.voxel_remesh(raw, opts['voxel'] or voxel)
    M.clean_loose(raw, 40)
    src, _ = B.build(name + '_src')
    V = M.verts(raw)
    tag = M.nearest_tag(src, face_tags, V)
    bpy.data.objects.remove(src, do_unlink=True)
    wbody = np.where(tag == 0, 1.0, 0.0)
    M.smooth_verts(raw, 1, 0.5)
    V = M.verts(raw); N = M.normals(raw)
    V = C.facet_cuts(V, N, rng, facets[0], (0.03 * k, 0.09 * k), (0.002 * k, 0.006 * k), wbody)
    V = C.facet_cuts(V, N, rng, facets[1], (0.09 * k, 0.2 * k), (0.004 * k, 0.011 * k), wbody)
    M.set_verts(raw, V)
    M.smooth_verts(raw, 1, 0.22)
    V = M.verts(raw); N = M.normals(raw)
    if scale_fn:
        V = scale_fn(V, N, wbody)
        M.set_verts(raw, V); N = M.normals(raw)
    if grooves:
        for pts, w, d in grooves:
            V = C.groove(V, N, pts, w, d, weight=wbody, lip=0.1)
    V = C.noise_displace(V, N, opts['seed'], noise * k, 38.0 / k, 3, weight=0.4 + 0.6 * wbody)
    V = C.chisel_marks(V, N, (0.3, 0.5, 1.0), opts['seed'] + 3, noise * 0.5 * k, 0.03 * k, weight=wbody)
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


# 용두 크기: 머리 틀(길이 2.1쯤)을 근정전 수습 용두(높이 345 · 너비 490 · 두께 127mm)에 맞춰 줄이는 배율이라는 뜻.
# 갈기까지 길이 0.5m, 머리 높이 0.3m 가 되는 값이고 두께는 볼 때문에 자료보다 두툼하다(약 0.2m)
YONGDU_K = 0.26
# 취두 크기: 숭례문 서측 취두 높이 1.135~1.47m · 태안 1.03m 가 자료라서 근정전(더 큰 건물)은 위쪽인 1.5m 로 둔 추정치다
CHIDU_K = 0.34
HEAD_K = 0.5   # 취두 머리 틀 배율. 머리가 받침 위 중심부에서 가장 큰 덩어리가 되게 한다는 뜻


def make_yongdu(opts):
    rng = R.make(opts['seed'])
    B, thin = M.Builder(), []
    k = YONGDU_K
    loc = (0, 0.05 * k / 1.15, -0.3 * k / 1.15)

    def add(vf, tag):
        vf = xform(vf, scale=k, loc=loc)   # 코끝이 앞(+1.1k), 목 뒤가 원점 근처
        (thin.append(vf) if tag == 3 else B.add(vf, tag))

    # 1유형: 이마 뿔 없음, 수염은 자료가 없어 뺀다(입 · 이빨 · 갈기만)
    dragon_head(add, rng, open_ang=0.36, horns=False, beard=False, whiskers=False)
    T = lambda f, x, z: np.array(xform((np.array([[x, -f, z]]), None), scale=k, loc=loc)[0][0])
    gr = []
    for s in (-1, 1):
        c = T(0.55, s * 0.31, 0.6)
        e2 = np.array([0, 0, 1.0])
        eye_ring = np.array([c + 0.13 * k * (math.cos(t) * np.array([s * 0.7, -0.7, 0]) + math.sin(t) * e2) for t in np.linspace(0, 2 * math.pi, 26)])
        gr.append((eye_ring, 0.02 * k, 0.028 * k))
        gr.append((np.array([T(1.0, s * 0.1, 0.5), T(0.8, s * 0.2, 0.52), T(0.62, s * 0.2, 0.46)]), 0.022 * k, 0.02 * k))   # 콧등 옆 주름
    gr.append((np.array([T(0.2, 0, 0.9), T(0.5, 0, 0.78), T(0.85, 0, 0.62), T(1.08, 0, 0.55)]), 0.02 * k, -0.014 * k))   # 코 등성이
    raw = carve_and_build(B, thin, rng, opts, 'yongdu', voxel=0.0042, k=k, grooves=gr, noise=0.0016 / 1.15)
    return raw, thin


def make_chidu(opts):
    """3유형 취두. 옆에서 보면 하단 받침 → 안쪽(-x)을 보는 용머리 → 뒤쪽에서 솟는 몸통과 말린 꼬리 → 꼭대기 여의주.
    두께(y)는 0.3m 쯤의 얇은 판이고, 두 옆면에 용문(돋을새김 몸통 + 구름)을 올린다는 뜻"""
    rng = R.make(opts['seed'] + 5)
    B, thin = M.Builder(), []
    k = CHIDU_K
    T_UP = (0, 1, 0)   # 경로가 xz 평면이라 단면의 rz 는 두께(y), rx 는 평면 안 폭이라는 뜻
    # 받침: 용마루 끝에 앉는 넓은 기와 바닥. 위에 얇은 턱 하나
    B.add(sweep([(-0.62, 0, 0.065), (0.0, 0, 0.065), (0.54, 0, 0.065)], [0.065, 0.07, 0.065], [0.165, 0.17, 0.16], up=T_UP, sides=18, exp=3.8, per=6), 0)
    B.add(sweep([(-0.58, 0, 0.14), (0.0, 0, 0.14), (0.5, 0, 0.14)], [0.02, 0.022, 0.02], [0.145, 0.15, 0.14], up=T_UP, sides=14, exp=3.0, per=6), 0)
    # 몸통: 엉치에서 올라와 꼭대기에서 안쪽(머리 위)으로 말리는 S 자 기둥(꼬리). 엉치는 두툼하고 끝은 가늘다
    body = [(0.2, 0, 0.18), (0.31, 0, 0.45), (0.32, 0, 0.78), (0.2, 0, 1.06), (0.0, 0, 1.2), (-0.17, 0, 1.15)]
    rxb = [0.15, 0.2, 0.14, 0.095, 0.06, 0.028]
    rzb = [0.15, 0.15, 0.125, 0.1, 0.07, 0.03]
    B.add(sweep(body, rxb, rzb, up=T_UP, sides=22, exp=2.6, per=10), 0)
    # 뒷다리: 엉치·허벅지(둥근 덩이) · 종아리(받침으로 내려옴) · 무릎털(작은 불꽃). 양쪽
    for s in (-1, 1):
        B.add(sweep([(0.2, s * 0.125, 0.34), (0.38, s * 0.125, 0.34)], [0.11, 0.09], [0.08, 0.07], up=(0, 0, 1), sides=16, exp=2.2, per=4), 0)
        B.add(sweep([(0.38, s * 0.125, 0.32), (0.48, s * 0.125, 0.19), (0.52, s * 0.125, 0.1)], [0.06, 0.05, 0.045], [0.05, 0.045, 0.04], up=(0, 0, 1), sides=12, exp=2.4, per=6), 0)
        for z0 in (0.28, 0.4):
            B.add(sweep([(0.42, s * 0.14, z0), (0.52, s * 0.15, z0 + 0.06), (0.56, s * 0.14, z0 + 0.15)], [0.035, 0.025, 0.008], [0.025, 0.02, 0.008], up=(0, 0, 1), sides=8, exp=2.4, per=5), 1)
    # 등 갈기: 바깥 등줄기에서 위로 휘는 불꽃 돌기(추정)
    for i in range(4):
        z0 = 0.5 + i * 0.17
        x0 = 0.33 - 0.04 * i
        L = 0.16 - 0.012 * i
        q = [(x0 - 0.04, 0, z0), (x0 + 0.1 * L / 0.16, 0, z0 + 0.4 * L), (x0 + 0.5 * L, 0, z0 + 0.8 * L), (x0 + 0.62 * L, 0, z0 + 1.2 * L)]
        B.add(sweep(q, [0.04, 0.03, 0.02, 0.007], [0.045, 0.035, 0.025, 0.007], up=T_UP, sides=10, exp=2.6, per=5), 1)
    # 여의주: 말린 꼬리 위의 둥근 구슬. 둘레에 불꽃 두 갈래
    pc = np.array([-0.17, 0, 1.3])
    ball = [tuple(pc + np.array([0, 0, 0.1 * math.sin(a)])) for a in np.linspace(-1.45, 1.45, 9)]
    B.add(sweep(ball, [0.1 * math.cos(a) for a in np.linspace(-1.45, 1.45, 9)], [0.1 * math.cos(a) for a in np.linspace(-1.45, 1.45, 9)], up=T_UP, sides=20, exp=2.0, per=2), 0)
    for ang in (0.2, 1.3, 2.4, 3.5):
        d = np.array([math.cos(ang), 0, math.sin(ang)])
        B.add(sweep([tuple(pc + d * 0.09), tuple(pc + d * 0.13 + np.array([0, 0, 0.01])), tuple(pc + d * 0.17 + np.array([0.02, 0, 0.03]))], [0.03, 0.02, 0.006], [0.03, 0.022, 0.006], up=T_UP, sides=8, exp=2.2, per=5), 1)
    # 옆면 용문: 몸통 중심선을 따라 굽이치는 돋을새김 선을 양면에 올린다. 선 가운데가 몸통 표면에 오게 두께를 따라간다(문양은 추정)
    zs = np.array([0.18, 0.45, 0.78, 1.06, 1.2, 1.15])
    xc = np.array([p[0] for p in body])
    for s in (-1, 1):
        pts = []
        for t in np.linspace(0.0, 4.2, 14):
            z = np.interp(t, np.arange(6), zs)
            x = np.interp(t, np.arange(6), xc) + 0.07 * math.sin(t * 2.6) * np.interp(t, np.arange(6), rxb) / 0.15
            pts.append((x, s * np.interp(t, np.arange(6), rzb), z))
        B.add(sweep(pts, [0.032] * 14, [0.032] * 14, up=T_UP, sides=10, exp=2.0, per=4, mod=lambda t: 1 - 0.45 * t + 0.1 * math.sin(t * 2 * math.pi * 8)), 1)
        for t0 in (0.8, 2.6):
            cx = np.interp(t0, np.arange(6), xc) - 0.07
            cz = np.interp(t0, np.arange(6), zs)
            r = 0.045
            cl = [(cx + r * math.cos(a) * (1 - 0.08 * a), s * np.interp(t0, np.arange(6), rzb), cz + r * math.sin(a) * (1 - 0.08 * a)) for a in np.linspace(0.3, 5.4, 12)]
            B.add(sweep(cl, [0.014] * 12, [0.014] * 12, up=T_UP, sides=8, exp=2.0, per=2), 1)

    # 머리: 원점에서 안쪽(-x)을 보게 돌리고 코를 살짝 들어 받침 위 가운데쪽에 앉힌다. 이마 뿔 · 턱수염이 부위표에 있어 둔다
    def add(vf, tag):
        vf = xform(vf, rot=(-0.12, 0, math.radians(-90)), scale=HEAD_K, loc=(-0.06, 0, 0.27))
        (thin.append(vf) if tag == 3 else B.add(vf, tag))

    dragon_head(add, rng, open_ang=0.3, neck=False, whiskers=False, mane=False)   # 긴 수염 · 목덜미 갈기는 얇은 판 윤곽을 벗어나거나 몸통과 겹쳐서 뺐다

    def scale_fn(V, N, w):
        w2 = w * (V[:, 0] > 0.1)   # 머리가 아니라 몸통에만 비늘
        return C.scales(V, N, (0.22, 0), 0.07, 20, 0.006, (0.3, 1.15), weight=w2)

    raw = carve_and_build(B, thin, rng, opts, 'chidu', voxel=0.0065, k=k, scale_fn=scale_fn, noise=0.0016)
    return raw, thin


def tone_yongdu(P):
    """정점 기본색(선형): 지붕 기와와 같은 회청 계열. 조사 5절 기준 L* 30~50 안쪽이라는 뜻"""
    P = np.asarray(P)
    base = np.array([0.108, 0.118, 0.134])
    n = R.value_noise(P, 31, 14.0)[:, None]
    return base[None, :] * (0.8 + 0.5 * n)


def tone_chidu(P):
    """지붕 기와 계열 회청색에 비늘 줄마다 명도만 조금 달라진다는 뜻(갈색·구리색은 근거가 없어 뺐다)"""
    P = np.asarray(P)
    row = np.floor(P[:, 2] / 0.075).astype(int) % 3
    base = np.array([0.105, 0.115, 0.13])
    c = base[None, :] * (np.array([0.92, 1.0, 1.08])[row][:, None]) * (0.82 + 0.4 * R.value_noise(P, 7, 9.0)[:, None])
    return c


def build_model(name, raw, thin_vfs, opts, tone, ao_dist):
    obs = {}
    for lod, target in LOD[name].items():
        ob = lod_copy(raw, f'{name}_{lod}', target)
        if thin_vfs and lod != 'far':
            th = thin_object(thin_vfs, f'{name}_thin_{lod}')
            M.decimate(th, 700 if lod == 'detail' else 220) if M.tris(th) > 700 else None
            ob = join([ob, th], f'{name}_{lod}')
        finish(ob, opts['seed'], tone=tone, ao_dist=ao_dist, ao_floor=0.55)
        obs[lod] = ob
    return obs


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    results = {}
    for name, maker, tone, aod in (('yongdu', make_yongdu, tone_yongdu, 0.05), ('chidu', make_chidu, tone_chidu, 0.12)):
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
            render_views([obs['detail']], opts['preview'].replace('.png', f'-{name}.png'), views=opts.get('views'), size=640, dist=(1.4 if name == 'yongdu' else 3.6), lens=60, focus=(np.array([0, 0.05, 0.1]) if name == 'yongdu' else np.array([0, 0, 0.7])))
            for ob in obs.values():   # 다음 모델 미리보기에 겹치지 않게 치운다는 뜻
                bpy.data.objects.remove(ob, do_unlink=True)
    if opts['manifest']:
        for name, (files, tris, _) in results.items():
            update_manifest(os.path.join(opts['out'], 'manifest.json'), {
                'id': name, 'files': files, 'generator': 'tools/blender/dragon_ornaments.py', 'seed': opts['seed'] + (5 if name == 'chidu' else 0),
                'blender': bpy.app.version_string, 'tris': tris, 'units': 'm',
                'axes': ('+Y 위 · 정면(코끝) +Z · 원점은 머리 뒤쪽 아래(추녀마루 끝에 앉는 자리)' if name == 'yongdu' else '+Y 위 · 바깥 +X(머리는 -X, 즉 용마루 안쪽을 봄) · 원점은 받침 바닥 가운데 · 판 두께는 Z'),
                'uv': '상자 투영 미터 좌표', 'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(기본색 × 정점 AO, 선형 RGB)',
                'use': ('추녀마루 끝 용두 (근정전 상·하층 8로 추정 · 근정문 4 · 행각 등 합쳐 장면 24 안팎)' if name == 'yongdu' else '근정전 상층 용마루 양끝 취두 2개(하층은 없음)'),
                'note': ('1유형(입 벌려 이빨 · 이마 뿔 없음, 국립고궁박물관 근정전 수습 용두). 실측 높이 345 · 너비 490 · 두께 127mm 에 맞춰 길이 0.5m · 머리 높이 0.3m 로 구웠고(볼 때문에 두께는 약 0.2m) 배율 없이 쓴다. 수염은 자료가 없어 뺐다. 눈 · 비늘 · 갈기 세부와 근정전 용두의 실제 크기(수습품이 근정전 것인지 포함)는 추정'
                         if name == 'yongdu' else
                         '3유형(근정전): 마루를 물지 않고 끝에 서며 하단 받침 위 중심부에 용머리, 위로 몸통 · 꼬리 · 여의주, 옆면 용문. 높이 1.5m · 길이 1.2m · 두께 0.3m 는 숭례문(1.135~1.47m) · 태안(1.03m) 자료로 잡은 추정치이고 근정전 실측은 미확인. 얼굴이 안쪽(용마루 쪽)을 본다는 것은 일반형에서 온 추정(근정전 방향은 본문에 없음). 용문 · 등 갈기 · 여의주 불꽃 모양과 검파(칼자루, 태안 출토품이라 뺌)는 근거 없음. 재질은 three 쪽(library ornament-clay), 색은 지붕 기와 계열 회청색'),
            })


main()
