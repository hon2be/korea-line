# 근정전 월대 난간 위 서수(석조 법수) 모델링. 도형을 쌓지 않고 곡선 스윕 → 합집합 리메시 → 칼 홈·평면 깎임·불리언·잔 요철 순서로 만든다는 뜻
# 실행: blender -b --python tools/blender/seosu.py -- --seed 7 --out assets/models
# 좌표는 블렌더 기준(Z 위, 정면 -Y), 단위 미터. 원점은 연꽃 받침 바닥 가운데. 내보내면 three 에서 정면 +Z, Y 위가 된다는 뜻
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy
import numpy as np
from mathutils import Vector

from lib import rng as R
from lib import mesh_ops as M
from lib import carve as C
from lib.sweep import sweep, revolve
from lib.export_glb import export_glb, update_manifest
from lib.preview import render_views

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
LOD_TRIS = {'detail': 8500, 'mid': 2200, 'far': 340}   # LOD 별 목표 삼각형 수 (R25 계산은 기록 문서에)


def parse():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'seed': 7, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True, 'voxel': 0.0055}
    i = 0
    while i < len(a):
        k = a[i]
        if k == '--seed': o['seed'] = int(a[i + 1]); i += 1
        elif k == '--out': o['out'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--preview': o['preview'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--views':   # 예: 0,8;60,15 → 방위각,올려다봄 쌍 (확인용)
            o['views'] = [(f'v{n}', float(v.split(',')[0]), float(v.split(',')[1])) for n, v in enumerate(a[i + 1].split(';'))]; i += 1
        elif k == '--size': o['size'] = int(a[i + 1]); i += 1
        elif k == '--voxel': o['voxel'] = float(a[i + 1]); i += 1
        elif k == '--no-manifest': o['manifest'] = False
        i += 1
    return o


def P(f, x, z):
    """(앞, 오른쪽, 위) 로 적은 좌표를 블렌더 좌표로 바꾼다는 뜻. 앞이 -Y"""
    return (x, -f, z)


def pts(lst):
    return [P(*p) for p in lst]


def mirror(lst, s):
    return [(f, s * x, z) for f, x, z in lst]


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def build_parts(rng):
    """스윕 조각들을 모아 합치기 전 메시를 만든다는 뜻. 태그: 0 몸 · 1 가는 부위(뿔·갈기·귀·송곳니) · 2 연꽃 받침"""
    B = M.Builder()
    j = lambda a=0.004: rng.uniform(-a, a)   # 시드마다 조금씩 달라지는 자리라는 뜻

    # ---------- 연꽃 받침: 뒤집힌 연꽃(복련) 그릇 + 꽃잎 열네 장 ----------
    sq = (0.92, 1.18)
    B.add(revolve([(0, 0), (0.15, 0), (0.19, 0.012), (0.212, 0.03), (0.218, 0.05), (0.2, 0.066), (0.176, 0.075), (0.15, 0.1), (0, 0.1)], sides=44, squash=sq), 2)
    for k in range(14):
        a = 2 * math.pi * k / 14 + j(0.02)
        ca, sa = math.cos(a), math.sin(a)
        rp = [(0.14, 0.102), (0.188, 0.092), (0.226, 0.062), (0.232, 0.03), (0.218, 0.004)]
        path = [(r * ca * sq[0], r * sa * sq[1], z) for r, z in rp]
        B.add(sweep(path, [0.008, 0.012, 0.013, 0.009, 0.003], [0.024, 0.038, 0.042, 0.03, 0.006], up=(-sa, ca, 0), sides=10, exp=2.6, per=5), 2)

    # ---------- 몸통과 목: 가슴이 넓고 목이 짧은 돌짐승 비례 ----------
    B.add(sweep(pts([(-0.17, 0, 0.25), (-0.06, 0, 0.30), (0.05, 0, 0.36), (0.115, 0, 0.44)]), [0.14, 0.145, 0.15, 0.12], [0.145, 0.16, 0.17, 0.13], sides=18, exp=2.7), 0)
    B.add(sweep(pts([(0.115, 0, 0.43), (0.14, 0, 0.52), (0.165, 0, 0.58)]), [0.11, 0.10, 0.10], [0.11, 0.095, 0.09], sides=16, exp=2.5), 0)

    # ---------- 머리: 해치는 머리가 크다. 두개골 · 주둥이 · 코 · 턱 · 볼 ----------
    B.add(sweep(pts([(0.14, 0, 0.63), (0.18, 0, 0.64), (0.225, 0, 0.65), (0.262, 0, 0.64)]), [0.07, 0.128, 0.125, 0.1], [0.07, 0.112, 0.108, 0.09], sides=18, exp=2.7), 0)
    B.add(sweep(pts([(0.245, 0, 0.625), (0.29, 0, 0.615), (0.33, 0, 0.605)]), [0.09, 0.085, 0.078], [0.065, 0.06, 0.055], sides=16, exp=3.2), 0)
    B.add(sweep(pts([(0.322, 0, 0.605), (0.342, 0, 0.6), (0.352, 0, 0.592)]), [0.064, 0.055, 0.036], [0.052, 0.048, 0.03], sides=14, exp=2.6), 0)   # 코 끝 살
    B.add(sweep(pts([(0.225, 0, 0.545), (0.285, 0, 0.54), (0.335, 0, 0.545)]), [0.078, 0.072, 0.064], [0.04, 0.036, 0.032], sides=14, exp=3.2), 0)   # 아래턱
    for s in (-1, 1):
        B.add(sweep(pts(mirror([(0.2, 0.1, 0.63), (0.235, 0.095, 0.615), (0.268, 0.082, 0.605)], s)), [0.05, 0.055, 0.042], [0.05, 0.052, 0.04], sides=12, exp=2.4), 0)   # 볼
        # 눈두덩 위 눈썹 뼈와 눈알
        B.add(sweep(pts(mirror([(0.292, 0.03, 0.712), (0.275, 0.074, 0.72), (0.238, 0.112, 0.71)], s)), [0.0165, 0.02, 0.014], [0.015, 0.018, 0.013], sides=10, exp=2.6), 0)
        B.add(sweep(pts(mirror([(0.282, 0.07, 0.668), (0.293, 0.073, 0.668)], s)), [0.026, 0.026], [0.026, 0.026], sides=14, exp=2.0, per=3), 0)
        # 귀: 앞뒤로 납작한 잎, 안쪽은 불리언으로 판다
        B.add(sweep(pts(mirror([(0.19, 0.105, 0.70), (0.175, 0.124, 0.745), (0.166, 0.136, 0.785)], s)), [0.01, 0.0095, 0.0065], [0.04, 0.038, 0.016], up=(0, -1, 0), sides=10, exp=2.4), 1)
        # 뿔: 이마에서 솟아 뒤로 휘는 마디 진 뿔 (마디마다 굵기가 출렁인다)
        B.add(sweep(pts(mirror([(0.222, 0.058, 0.735), (0.196, 0.074, 0.8), (0.15, 0.094, 0.852), (0.095, 0.108, 0.868), (0.052, 0.114, 0.842)], s)),
                    [0.032, 0.027, 0.02, 0.0135, 0.006], [0.032, 0.027, 0.02, 0.0135, 0.006], sides=10, exp=2.2, per=12, mod=lambda t: 1 + 0.15 * math.sin(t * 2 * math.pi * 5.0 + 0.6)), 1)
        # 송곳니
        B.add(sweep(pts(mirror([(0.322, 0.05, 0.575), (0.326, 0.052, 0.525)], s)), [0.0145, 0.0035], [0.0145, 0.0035], sides=8, exp=2.0, per=4), 1)
    for x in (-0.035, -0.012, 0.012, 0.035):
        B.add(sweep(pts([(0.343, x, 0.578), (0.346, x, 0.552)]), [0.0075, 0.003], [0.0075, 0.003], sides=6, exp=2.0, per=3), 1)   # 앞니

    # ---------- 앞다리 · 어깨 · 앞발 (굵게) ----------
    for s in (-1, 1):
        B.add(sweep(pts(mirror([(0.02, 0.125, 0.425), (0.085, 0.14, 0.36), (0.118, 0.135, 0.28)], s)), [0.04, 0.078, 0.05], [0.05, 0.085, 0.048], sides=14, exp=2.2, per=8), 0)   # 어깨
        B.add(sweep(pts(mirror([(0.1, 0.11, 0.38), (0.12, 0.112, 0.27), (0.145, 0.108, 0.17), (0.155, 0.108, 0.11)], s)), [0.062, 0.054, 0.05, 0.054], [0.064, 0.056, 0.05, 0.046], sides=12, exp=2.7), 0)
        B.add(sweep(pts(mirror([(0.15, 0.108, 0.112), (0.195, 0.108, 0.103), (0.24, 0.108, 0.1)], s)), [0.056, 0.058, 0.05], [0.04, 0.038, 0.032], sides=12, exp=3.0), 0)   # 발등
        for dx in (-0.036, 0.0, 0.036):
            B.add(sweep(pts(mirror([(0.225, 0.108 + dx, 0.1), (0.262, 0.108 + dx * 1.15, 0.094), (0.278, 0.108 + dx * 1.2, 0.087)], s)), [0.02, 0.0205, 0.015], [0.021, 0.02, 0.014], sides=9, exp=2.3, per=4), 0)   # 발가락
        # ---------- 뒷다리: 접어 앉은 허벅지 · 정강이 · 뒷발 ----------
        B.add(sweep(pts(mirror([(-0.165, 0.118, 0.30), (-0.07, 0.15, 0.21), (0.035, 0.143, 0.135)], s)), [0.058, 0.11, 0.06], [0.07, 0.118, 0.052], sides=16, exp=2.2, per=10), 0)
        B.add(sweep(pts(mirror([(-0.16, 0.14, 0.15), (-0.08, 0.142, 0.118), (0.0, 0.134, 0.106)], s)), [0.05, 0.048, 0.046], [0.052, 0.042, 0.034], sides=12, exp=2.6), 0)
        B.add(sweep(pts(mirror([(-0.02, 0.136, 0.108), (0.06, 0.132, 0.102), (0.115, 0.128, 0.099)], s)), [0.05, 0.05, 0.044], [0.034, 0.032, 0.028], sides=12, exp=3.0), 0)
        for dx in (-0.032, 0.0, 0.032):
            B.add(sweep(pts(mirror([(0.1, 0.13 + dx, 0.098), (0.132, 0.13 + dx * 1.1, 0.093), (0.146, 0.13 + dx * 1.15, 0.087)], s)), [0.018, 0.0185, 0.013], [0.019, 0.018, 0.012], sides=9, exp=2.3, per=4), 0)

    # ---------- 꼬리: 엉덩이 뒤에서 말려 올라가고, 끝은 불꽃 세 갈래 ----------
    B.add(sweep(pts([(-0.17, 0.0, 0.215), (-0.24, 0.02, 0.2), (-0.275, 0.055, 0.275), (-0.262, 0.055, 0.385), (-0.22, 0.035, 0.46)]), [0.058, 0.05, 0.043, 0.035, 0.026], [0.06, 0.052, 0.044, 0.035, 0.026], sides=12, exp=2.4, per=9), 0)
    for k, (ox, ang) in enumerate(((-0.035, 0.5), (0.0, 0.0), (0.035, -0.5))):
        tip = (-0.22, 0.035, 0.46)
        B.add(sweep(pts([tip, (tip[0] - 0.02, tip[1] + ox, tip[2] + 0.04), (tip[0] - 0.055 - 0.02 * abs(ang), tip[1] + ox * 1.6, tip[2] + 0.075), (tip[0] - 0.09, tip[1] + ox * 1.8, tip[2] + 0.045 - 0.02 * abs(ang))]),
                    [0.026, 0.02, 0.012, 0.004], [0.028, 0.021, 0.013, 0.004], sides=9, exp=2.6, per=6), 1)

    # ---------- 갈기: 이마 뒤~등까지 이어진 물결 돌기 위에 불꽃 모양으로 말린 곡선 돌기 ----------
    ridge_pts = [(0.17, 0, 0.745), (0.13, 0, 0.70), (0.105, 0, 0.645), (0.098, 0, 0.59), (0.088, 0, 0.54), (0.055, 0, 0.51), (0.0, 0, 0.475), (-0.06, 0, 0.44), (-0.12, 0, 0.405), (-0.17, 0, 0.365)]
    B.add(sweep(pts(ridge_pts), [0.036, 0.04, 0.04, 0.038, 0.036, 0.034, 0.03, 0.026, 0.022, 0.016], [0.03, 0.034, 0.036, 0.034, 0.03, 0.028, 0.026, 0.022, 0.018, 0.014], up=(1, 0, 0), sides=10, exp=2.6, per=8,
                mod=lambda t: 1 + 0.22 * math.sin(t * 2 * math.pi * 7.0)), 1)
    spine = [(0.17, 0.75, 0.06), (0.145, 0.725, 0.062), (0.128, 0.7, 0.07), (0.112, 0.67, 0.07), (0.1, 0.635, 0.074), (0.097, 0.6, 0.074), (0.09, 0.565, 0.072), (0.07, 0.535, 0.07), (0.04, 0.51, 0.068),
             (0.0, 0.485, 0.066), (-0.04, 0.46, 0.062), (-0.085, 0.43, 0.058), (-0.13, 0.4, 0.052)]
    up = unit((0.15, 1.0))
    back = np.array([-1.0, 0.0])
    for f0, z0, L in spine:
        L = L * (1 + rng.uniform(-0.1, 0.12))
        b = np.array([f0, z0])
        q = [b - 0.014 * up, b + 0.4 * L * up + 0.06 * L * back, b + 0.8 * L * up + 0.34 * L * back, b + 0.85 * L * up + 0.8 * L * back, b + 0.55 * L * up + 1.05 * L * back]
        B.add(sweep([P(p[0], 0.0, p[1]) for p in q], [0.034, 0.032, 0.025, 0.014, 0.005], [0.048, 0.044, 0.034, 0.018, 0.006], up=(1, 0, 0), sides=10, exp=3.0, per=7), 1)
    for s in (-1, 1):   # 볼 옆 갈기 세 갈래
        for z0, L in ((0.64, 0.075), (0.6, 0.082), (0.56, 0.07)):
            q = [(0.205, s * 0.085, z0), (0.182, s * 0.11, z0 - 0.002), (0.15, s * (0.11 + 0.28 * L), z0 - 0.012), (0.11, s * (0.12 + 0.3 * L), z0 - 0.025), (0.082, s * 0.11, z0 - 0.045)]
            B.add(sweep(pts(q), [0.017, 0.018, 0.014, 0.009, 0.0035], [0.019, 0.02, 0.015, 0.009, 0.0035], up=(0, 0, 1), sides=9, exp=2.8, per=6), 1)
    return B


def make_detail(opts):
    rng = R.make(opts['seed'])
    B = build_parts(rng)
    raw, face_tags = B.build('seosu_raw')
    M.voxel_remesh(raw, opts['voxel'])
    M.clean_loose(raw, 30)
    # 리메시한 정점에 조각 태그를 옮긴다는 뜻(가는 부위는 평면 깎임을 약하게)
    src, _ = B.build('seosu_src')
    V = M.verts(raw)
    tag = M.nearest_tag(src, face_tags, V)
    bpy.data.objects.remove(src, do_unlink=True)
    thin = (tag == 1).astype(float)
    wbody = np.where(tag == 0, 1.0, np.where(tag == 2, 0.12, 0.0))
    M.smooth_verts(raw, 1, 0.5)   # 합집합 이음의 계단 잡티를 눕힌다는 뜻
    V = M.verts(raw)
    N = M.normals(raw)

    # ---------- 정으로 쳐낸 평평한 면 ----------
    V = C.facet_cuts(V, N, rng, 190, (0.016, 0.05), (0.001, 0.0034), wbody)
    V = C.facet_cuts(V, N, rng, 45, (0.03, 0.07), (0.0015, 0.0042), wbody * (tag == 0))
    V = C.facet_cuts(V, N, rng, 8, (0.05, 0.1), (0.001, 0.0026), wbody * (tag == 0))   # 큰 면은 몸통에만 (엉덩이·어깨·이마)
    M.set_verts(raw, V)
    M.smooth_verts(raw, 1, 0.22)   # 평면 가장자리에 남은 얇은 날 같은 조각을 살짝 눕힌다는 뜻
    V = M.verts(raw)
    N = M.normals(raw)

    # ---------- 칼 홈과 굴곡: 입 가름선, 눈꺼풀, 눈썹 아래, 다리 윤곽 ----------
    P_ = lambda l: np.array([P(*p) for p in l])
    mouth = [(0.352, 0, 0.576), (0.338, 0.035, 0.574), (0.31, 0.07, 0.571), (0.272, 0.088, 0.566), (0.24, 0.092, 0.55)]
    for s in (-1, 1):
        V = C.groove(V, N, P_(mirror(mouth, s)), 0.0055, 0.0065, weight=wbody, lip=0.12)
        # 눈꺼풀 둘레 홈: 눈알 둘레에 원을 그린다는 뜻
        c = np.array(P(0.282, s * 0.07, 0.668))
        dirn = unit([s * 0.4, -0.9, 0.0])
        e1 = unit(np.cross(dirn, [0, 0, 1]))
        ring = np.array([c + 0.034 * (math.cos(t) * e1 + math.sin(t) * np.array([0, 0, 1])) for t in np.linspace(0, 2 * math.pi, 24)])
        V = C.groove(V, N, ring, 0.0065, 0.011, weight=wbody, lip=0.1)
        V = C.groove(V, N, P_(mirror([(0.295, 0.034, 0.696), (0.282, 0.075, 0.702), (0.246, 0.112, 0.692)], s)), 0.0055, 0.0065, weight=wbody)   # 눈썹 아래 선
        V = C.groove(V, N, P_(mirror([(-0.1, 0.145, 0.34), (-0.025, 0.152, 0.28), (0.03, 0.142, 0.2), (0.04, 0.128, 0.145)], s)), 0.007, 0.0055, weight=wbody)   # 허벅지 윤곽
        V = C.groove(V, N, P_(mirror([(0.025, 0.133, 0.47), (0.09, 0.14, 0.43), (0.118, 0.125, 0.335)], s)), 0.007, 0.005, weight=wbody)   # 어깨 선
        V = C.groove(V, N, P_(mirror([(0.2, 0.1, 0.72), (0.222, 0.06, 0.74), (0.24, 0.012, 0.745)], s)), 0.005, 0.005, weight=wbody)   # 이마 주름 선
        # 이마 한가운데 접힌 선과 코등 선
    V = C.groove(V, N, P_([(0.235, 0, 0.752), (0.27, 0, 0.73), (0.305, 0, 0.7), (0.335, 0, 0.65)]), 0.006, -0.004, weight=wbody)   # 콧등 솟은 선
        # 가슴과 배의 갈비 홈: 몸 옆을 비스듬히 지나는 얕은 줄
    for k in range(3):
        for s in (-1, 1):
            V = C.groove(V, N, P_(mirror([(-0.1 + 0.03 * k, 0.12, 0.34 - 0.03 * k), (-0.04 + 0.03 * k, 0.126, 0.26 - 0.03 * k)], s)), 0.0055, 0.0035, weight=wbody)
    M.set_verts(raw, V)
    N = M.normals(raw)

    # ---------- 잔 요철: 돌 표면의 거침 ----------
    V = C.noise_displace(V, N, opts['seed'], 0.0011, 95.0, 3, weight=0.35 + 0.65 * wbody)
    V = C.chisel_marks(V, N, (0.0, 0.5, 1.0), opts['seed'] + 3, 0.0007, 0.0105, weight=wbody)
    M.set_verts(raw, V)

    # ---------- 불리언: 콧구멍 · 귀 안쪽 ----------
    for s in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.0068, depth=0.03, vertices=12, location=P(0.356, s * 0.023, 0.598), rotation=(math.radians(90), 0, 0))
        M.boolean(raw, bpy.context.active_object)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.02, segments=14, ring_count=8, location=P(0.157, s * 0.116, 0.806), scale=(0.55, 1.0, 1.0))
        cu = bpy.context.active_object
        cu.scale = (0.5, 0.6, 1.1)
        cu.location = Vector(P(0.181, s * 0.131, 0.752))
        M.boolean(raw, cu)
    M.clean_loose(raw, 30)
    M.weld(raw, 2e-5)
    raw.name = 'seosu_detail_hi'
    return raw


def lod_copy(src, name, target):
    ob = src.copy()
    ob.data = src.data.copy()
    ob.name = name
    bpy.context.scene.collection.objects.link(ob)
    M.decimate(ob, target)
    return ob


def finish(ob, seed):
    M.shade(ob, 40.0)
    M.box_uv(ob, 1.0)
    return M.vertex_ao(ob, rays=26, dist=0.12, seed=seed)


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    hi = make_detail(opts)
    out = {}
    hi_tris = M.tris(hi)
    print(f'[seosu] 고해상 삼각형 {hi_tris}')
    obs = {}
    for name in ('detail', 'mid', 'far'):
        ob = lod_copy(hi, f'seosu_{name}', LOD_TRIS[name])
        # 먼 단계는 시드 잡티가 아니라 실루엣만 남도록 한 번 더 부드럽게 한다는 뜻
        if name == 'far':
            M.smooth_verts(ob, 1, 0.3)
        finish(ob, opts['seed'])
        obs[name] = ob
        out[name] = M.tris(ob)
    bpy.data.objects.remove(hi, do_unlink=True)
    files, sizes = [], {}
    for name, ob in obs.items():
        fn = f'seosu-{name}.glb'
        sizes[name] = export_glb(ob, os.path.join(opts['out'], fn))
        files.append(fn)
    print('[seosu] 삼각형', out, '파일 크기', sizes)
    if opts['preview']:
        render_views([obs['detail']], opts['preview'], views=opts.get('views'), size=opts.get('size', 620), dist=1.9, lens=60)
    if opts['manifest']:
        update_manifest(os.path.join(opts['out'], 'manifest.json'), {
            'id': 'seosu',
            'files': files,
            'generator': 'tools/blender/seosu.py',
            'seed': opts['seed'],
            'blender': bpy.app.version_string,
            'tris': out,
            'units': 'm',
            'axes': '+Y 위 · 정면 +Z · 원점은 연꽃 받침 바닥 가운데 (블렌더 Z 위 · 정면 -Y 에서 glTF 내보내기로 변환)',
            'uv': '상자 투영 미터 좌표(면이 향한 큰 축으로 펴서 알갱이 텍스처를 1m 당 1 로 입힌다는 뜻)',
            'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(정점 AO 흑백)',
            'use': '근정전 월대 난간 엄지기둥 위 서수 96개 (InstancedMesh, 상세 30m 안 · 중간 · 단순 LOD)',
            'note': '재질은 비워 두고 three 에서 입힌다. Draco 안 씀. 조사 근거는 대략 형태(로드뷰에서 작게만 보임)이고 눈·입·송곳니·뿔·갈기 세부는 추정',
        })


main()
