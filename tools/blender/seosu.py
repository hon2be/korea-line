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
    o = {'seed': None, 'only': None, 'scale': 0.72, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True, 'voxel': 0.0055}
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
        elif k == '--only': o['only'] = a[i + 1]; i += 1
        elif k == '--scale': o['scale'] = float(a[i + 1]); i += 1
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


# 종류별 머리 설정: 영건일기 근정전 서수 종류(해치·말·이리 등)에서 셋을 골랐다는 뜻.
# 눈·입 홈 좌표도 여기서 정한다 (앞, 오른쪽, 위)
SPECIES = {
    'haechi': {'file': 'seosu', 'seed': 7, 'mouth': [(0.352, 0, 0.576), (0.338, 0.035, 0.574), (0.31, 0.07, 0.571), (0.272, 0.088, 0.566), (0.24, 0.092, 0.55)],
               'eye': (0.282, 0.07, 0.668), 'brow': [(0.295, 0.034, 0.696), (0.282, 0.075, 0.702), (0.246, 0.112, 0.692)],
               'nose': (0.356, 0.023, 0.598), 'bridge': [(0.235, 0, 0.752), (0.27, 0, 0.73), (0.305, 0, 0.7), (0.335, 0, 0.65)], 'ear_cut': (0.181, 0.131, 0.752)},
    'horse': {'file': 'seosu-horse', 'seed': 12, 'mouth': [(0.488, 0, 0.552), (0.47, 0.03, 0.55), (0.43, 0.05, 0.548), (0.37, 0.058, 0.546)],
              'eye': (0.285, 0.072, 0.675), 'brow': [(0.3, 0.04, 0.71), (0.285, 0.08, 0.715), (0.25, 0.1, 0.705)],
              'nose': (0.49, 0.022, 0.57), 'bridge': [(0.22, 0, 0.745), (0.3, 0, 0.71), (0.4, 0, 0.66), (0.48, 0, 0.6)], 'ear_cut': None},
    'wolf': {'file': 'seosu-wolf', 'seed': 5, 'mouth': [(0.418, 0, 0.568), (0.4, 0.03, 0.566), (0.35, 0.052, 0.562), (0.3, 0.06, 0.558)],
             'eye': (0.268, 0.062, 0.668), 'brow': [(0.28, 0.035, 0.7), (0.27, 0.07, 0.706), (0.24, 0.095, 0.696)],
             'nose': (0.418, 0.02, 0.585), 'bridge': [(0.2, 0, 0.74), (0.27, 0, 0.715), (0.34, 0, 0.67), (0.41, 0, 0.605)], 'ear_cut': None},
}


def build_parts(rng, sp='haechi'):
    """스윕 조각들을 모아 합치기 전 메시를 만든다는 뜻. 태그: 0 몸 · 1 가는 부위(뿔·갈기·귀·송곳니) · 2 연꽃 받침"""
    B = M.Builder()
    j = lambda a=0.004: rng.uniform(-a, a)   # 시드마다 조금씩 달라지는 자리라는 뜻

    # ---------- 연꽃 받침: 뒤집힌 연꽃(복련) 그릇 + 꽃잎 열네 장 ----------
    sq = (0.92, 1.18)
    B.add(revolve([(0, 0), (0.15, 0), (0.19, 0.012), (0.212, 0.03), (0.218, 0.05), (0.2, 0.066), (0.176, 0.075), (0.15, 0.1), (0, 0.1)], sides=44, squash=sq), 2)
    for k in range(14):
        a = 2 * math.pi * k / 14 + j(0.02)
        ca, sa = math.cos(a), math.sin(a)
        rp = [(0.14, 0.102), (0.188, 0.092), (0.224, 0.064), (0.23, 0.036), (0.214, 0.016)]
        path = [(r * ca * sq[0], r * sa * sq[1], z) for r, z in rp]
        B.add(sweep(path, [0.008, 0.012, 0.013, 0.011, 0.008], [0.024, 0.038, 0.042, 0.034, 0.02], up=(-sa, ca, 0), sides=10, exp=2.6, per=5), 2)

    # ---------- 몸통: 가슴이 넓은 돌짐승 비례 (목은 종류마다) ----------
    B.add(sweep(pts([(-0.17, 0, 0.25), (-0.06, 0, 0.30), (0.05, 0, 0.36), (0.115, 0, 0.44)]), [0.14, 0.145, 0.15, 0.12], [0.145, 0.16, 0.17, 0.13], sides=18, exp=2.7), 0)
    if sp == 'horse':
        B.add(sweep(pts([(0.11, 0, 0.43), (0.15, 0, 0.55), (0.2, 0, 0.63)]), [0.11, 0.095, 0.088], [0.11, 0.095, 0.088], sides=16, exp=2.5), 0)
    elif sp == 'wolf':
        B.add(sweep(pts([(0.115, 0, 0.43), (0.14, 0, 0.52), (0.16, 0, 0.58)]), [0.115, 0.105, 0.1], [0.115, 0.1, 0.092], sides=16, exp=2.5), 0)
    else:
        B.add(sweep(pts([(0.115, 0, 0.43), (0.14, 0, 0.52), (0.165, 0, 0.58)]), [0.11, 0.10, 0.10], [0.11, 0.095, 0.09], sides=16, exp=2.5), 0)

    # ---------- 머리 ----------
    if sp == 'haechi':
        B.add(sweep(pts([(0.14, 0, 0.63), (0.18, 0, 0.64), (0.225, 0, 0.65), (0.262, 0, 0.64)]), [0.07, 0.128, 0.125, 0.1], [0.07, 0.112, 0.108, 0.09], sides=18, exp=2.7), 0)
        B.add(sweep(pts([(0.245, 0, 0.625), (0.29, 0, 0.615), (0.33, 0, 0.605)]), [0.09, 0.085, 0.078], [0.065, 0.06, 0.055], sides=16, exp=3.2), 0)
        B.add(sweep(pts([(0.322, 0, 0.605), (0.342, 0, 0.6), (0.352, 0, 0.592)]), [0.064, 0.055, 0.036], [0.052, 0.048, 0.03], sides=14, exp=2.6), 0)   # 코 끝 살
        B.add(sweep(pts([(0.225, 0, 0.545), (0.285, 0, 0.54), (0.335, 0, 0.545)]), [0.078, 0.072, 0.064], [0.04, 0.036, 0.032], sides=14, exp=3.2), 0)   # 아래턱
    elif sp == 'horse':
        B.add(sweep(pts([(0.15, 0, 0.64), (0.2, 0, 0.665), (0.3, 0, 0.65), (0.4, 0, 0.61), (0.47, 0, 0.575)]), [0.065, 0.098, 0.088, 0.07, 0.058], [0.065, 0.092, 0.08, 0.066, 0.056], sides=18, exp=2.6, per=8), 0)
        B.add(sweep(pts([(0.44, 0, 0.58), (0.49, 0, 0.564)]), [0.064, 0.054], [0.052, 0.046], sides=14, exp=2.4, per=4), 0)   # 코끝
        B.add(sweep(pts([(0.25, 0, 0.568), (0.34, 0, 0.553), (0.44, 0, 0.538)]), [0.072, 0.064, 0.052], [0.036, 0.033, 0.03], sides=14, exp=3.0), 0)   # 아래턱
    else:
        B.add(sweep(pts([(0.14, 0, 0.63), (0.19, 0, 0.645), (0.25, 0, 0.64), (0.31, 0, 0.62)]), [0.06, 0.1, 0.09, 0.075], [0.06, 0.095, 0.085, 0.07], sides=18, exp=2.6), 0)
        B.add(sweep(pts([(0.28, 0, 0.61), (0.34, 0, 0.595), (0.4, 0, 0.585)]), [0.066, 0.056, 0.042], [0.05, 0.045, 0.038], sides=14, exp=2.8), 0)
        B.add(sweep(pts([(0.395, 0, 0.585), (0.418, 0, 0.58)]), [0.034, 0.028], [0.03, 0.026], sides=12, exp=2.0, per=3), 0)   # 코
        B.add(sweep(pts([(0.25, 0, 0.553), (0.32, 0, 0.55), (0.39, 0, 0.55)]), [0.062, 0.054, 0.042], [0.036, 0.031, 0.026], sides=14, exp=3.0), 0)   # 아래턱

    for s in (-1, 1):
        if sp == 'haechi':
            B.add(sweep(pts(mirror([(0.2, 0.1, 0.63), (0.235, 0.095, 0.615), (0.268, 0.082, 0.605)], s)), [0.05, 0.055, 0.042], [0.05, 0.052, 0.04], sides=12, exp=2.4), 0)   # 볼
            B.add(sweep(pts(mirror([(0.292, 0.03, 0.712), (0.275, 0.074, 0.72), (0.238, 0.112, 0.71)], s)), [0.0165, 0.02, 0.014], [0.015, 0.018, 0.013], sides=10, exp=2.6), 0)   # 눈썹뼈
            B.add(sweep(pts(mirror([(0.282, 0.07, 0.668), (0.293, 0.073, 0.668)], s)), [0.026, 0.026], [0.026, 0.026], sides=14, exp=2.0, per=3), 0)   # 눈알
            B.add(sweep(pts(mirror([(0.19, 0.105, 0.70), (0.175, 0.124, 0.745), (0.166, 0.136, 0.785)], s)), [0.01, 0.0095, 0.0065], [0.04, 0.038, 0.016], up=(0, -1, 0), sides=10, exp=2.4), 1)   # 귀
            B.add(sweep(pts(mirror([(0.222, 0.058, 0.735), (0.196, 0.074, 0.8), (0.15, 0.094, 0.852), (0.095, 0.108, 0.868), (0.052, 0.114, 0.842)], s)),
                        [0.032, 0.027, 0.02, 0.0135, 0.008], [0.032, 0.027, 0.02, 0.0135, 0.008], sides=10, exp=2.2, per=12, mod=lambda t: 1 + 0.15 * math.sin(t * 2 * math.pi * 5.0 + 0.6)), 1)   # 뿔
            B.add(sweep(pts(mirror([(0.322, 0.05, 0.575), (0.326, 0.052, 0.525)], s)), [0.0145, 0.0045], [0.0145, 0.0045], sides=8, exp=2.0, per=4), 1)   # 송곳니
        elif sp == 'horse':
            B.add(sweep(pts(mirror([(0.2, 0.09, 0.64), (0.25, 0.085, 0.625), (0.3, 0.07, 0.6)], s)), [0.046, 0.05, 0.036], [0.05, 0.05, 0.034], sides=12, exp=2.4), 0)   # 볼
            B.add(sweep(pts(mirror([(0.3, 0.04, 0.715), (0.285, 0.08, 0.72), (0.25, 0.1, 0.71)], s)), [0.015, 0.018, 0.013], [0.014, 0.016, 0.012], sides=10, exp=2.6), 0)
            B.add(sweep(pts(mirror([(0.285, 0.072, 0.675), (0.295, 0.075, 0.675)], s)), [0.022, 0.022], [0.022, 0.022], sides=12, exp=2.0, per=3), 0)
            B.add(sweep(pts(mirror([(0.18, 0.045, 0.71), (0.165, 0.06, 0.8), (0.16, 0.066, 0.87)], s)), [0.013, 0.012, 0.005], [0.032, 0.027, 0.006], up=(0, -1, 0), sides=10, exp=2.2, per=6), 1)   # 곧추선 귀
            B.add(sweep(pts(mirror([(0.46, 0.028, 0.585), (0.472, 0.032, 0.58)], s)), [0.014, 0.012], [0.014, 0.012], sides=8, exp=2.0, per=3), 0)   # 콧방울
        else:
            B.add(sweep(pts(mirror([(0.2, 0.08, 0.63), (0.25, 0.075, 0.615), (0.3, 0.062, 0.6)], s)), [0.044, 0.048, 0.036], [0.046, 0.048, 0.034], sides=12, exp=2.4), 0)   # 볼
            B.add(sweep(pts(mirror([(0.28, 0.035, 0.702), (0.27, 0.07, 0.707), (0.24, 0.095, 0.697)], s)), [0.014, 0.017, 0.012], [0.013, 0.015, 0.011], sides=10, exp=2.6), 0)
            B.add(sweep(pts(mirror([(0.268, 0.062, 0.668), (0.277, 0.065, 0.668)], s)), [0.02, 0.02], [0.02, 0.02], sides=12, exp=2.0, per=3), 0)
            B.add(sweep(pts(mirror([(0.18, 0.07, 0.7), (0.165, 0.09, 0.78), (0.16, 0.1, 0.84)], s)), [0.014, 0.012, 0.005], [0.042, 0.031, 0.008], up=(0, -1, 0), sides=10, exp=2.3, per=6), 1)   # 쫑긋한 귀
    if sp == 'haechi':
        for x in (-0.035, -0.012, 0.012, 0.035):
            B.add(sweep(pts([(0.343, x, 0.578), (0.346, x, 0.552)]), [0.0085, 0.004], [0.0085, 0.004], sides=6, exp=2.0, per=3), 1)   # 앞니

    # ---------- 앞다리 · 어깨 · 앞발 (굵게) ----------
    for s in (-1, 1):
        B.add(sweep(pts(mirror([(0.02, 0.125, 0.425), (0.085, 0.14, 0.36), (0.118, 0.135, 0.28)], s)), [0.04, 0.078, 0.05], [0.05, 0.085, 0.048], sides=14, exp=2.2, per=8), 0)   # 어깨
        B.add(sweep(pts(mirror([(0.1, 0.11, 0.38), (0.12, 0.112, 0.27), (0.145, 0.108, 0.17), (0.155, 0.108, 0.11)], s)), [0.062, 0.054, 0.05, 0.054], [0.064, 0.056, 0.05, 0.046], sides=12, exp=2.7), 0)
        B.add(sweep(pts(mirror([(0.15, 0.108, 0.112), (0.195, 0.108, 0.103), (0.24, 0.108, 0.1)], s)), [0.056, 0.058, 0.05], [0.04, 0.038, 0.032], sides=12, exp=3.0), 0)   # 발등
        for dx in (-0.036, 0.0, 0.036):
            B.add(sweep(pts(mirror([(0.225, 0.108 + dx, 0.1), (0.262, 0.108 + dx * 1.15, 0.094), (0.278, 0.108 + dx * 1.2, 0.087)], s)), [0.02, 0.0205, 0.015], [0.021, 0.02, 0.014], sides=9, exp=2.3, per=4), 0)   # 발가락
        # 뒷다리: 접어 앉은 허벅지 · 정강이 · 뒷발
        B.add(sweep(pts(mirror([(-0.165, 0.118, 0.30), (-0.07, 0.15, 0.21), (0.035, 0.143, 0.135)], s)), [0.058, 0.11, 0.06], [0.07, 0.118, 0.052], sides=16, exp=2.2, per=10), 0)
        B.add(sweep(pts(mirror([(-0.16, 0.14, 0.15), (-0.08, 0.142, 0.118), (0.0, 0.134, 0.106)], s)), [0.05, 0.048, 0.046], [0.052, 0.042, 0.034], sides=12, exp=2.6), 0)
        B.add(sweep(pts(mirror([(-0.02, 0.136, 0.108), (0.06, 0.132, 0.102), (0.115, 0.128, 0.099)], s)), [0.05, 0.05, 0.044], [0.034, 0.032, 0.028], sides=12, exp=3.0), 0)
        for dx in (-0.032, 0.0, 0.032):
            B.add(sweep(pts(mirror([(0.1, 0.13 + dx, 0.098), (0.132, 0.13 + dx * 1.1, 0.093), (0.146, 0.13 + dx * 1.15, 0.087)], s)), [0.018, 0.0185, 0.013], [0.019, 0.018, 0.012], sides=9, exp=2.3, per=4), 0)

    # ---------- 꼬리 ----------
    if sp == 'haechi':   # 엉덩이 뒤에서 말려 올라가고, 끝은 굵은 불꽃 세 갈래
        B.add(sweep(pts([(-0.17, 0.0, 0.215), (-0.24, 0.02, 0.2), (-0.275, 0.055, 0.275), (-0.262, 0.055, 0.385), (-0.22, 0.035, 0.46)]), [0.058, 0.05, 0.043, 0.035, 0.03], [0.06, 0.052, 0.044, 0.035, 0.03], sides=12, exp=2.4, per=9), 0)
        for ox, ang in ((-0.035, 0.5), (0.0, 0.0), (0.035, -0.5)):
            tip = (-0.22, 0.035, 0.46)
            B.add(sweep(pts([tip, (tip[0] - 0.02, tip[1] + ox, tip[2] + 0.04), (tip[0] - 0.055 - 0.02 * abs(ang), tip[1] + ox * 1.6, tip[2] + 0.075), (tip[0] - 0.09, tip[1] + ox * 1.8, tip[2] + 0.045 - 0.02 * abs(ang))]),
                        [0.03, 0.026, 0.018, 0.01], [0.032, 0.027, 0.019, 0.01], sides=9, exp=2.6, per=6), 1)
    elif sp == 'horse':   # 말 꼬리: 두툼하게 아래로 흘러 받침 위를 쓸고 올라간다
        B.add(sweep(pts([(-0.17, 0.0, 0.225), (-0.25, 0.015, 0.2), (-0.295, 0.05, 0.16), (-0.29, 0.085, 0.13), (-0.25, 0.1, 0.125)]), [0.06, 0.056, 0.058, 0.05, 0.036], [0.06, 0.056, 0.058, 0.05, 0.036], sides=12, exp=2.4, per=9), 0)
    else:   # 이리 꼬리: 늘어뜨린 풍성한 꼬리 (로드뷰 사진 설명: 꼬리를 늘어뜨림)
        B.add(sweep(pts([(-0.17, 0.0, 0.22), (-0.255, 0.01, 0.17), (-0.3, 0.035, 0.125), (-0.31, 0.07, 0.108)]), [0.06, 0.066, 0.058, 0.04], [0.06, 0.066, 0.058, 0.04], sides=12, exp=2.4, per=9), 0)

    # ---------- 갈기·목털: 가시가 아니라 굵은 능선과 둥근 곡선 돌기 ----------
    if sp == 'haechi':
        ridge_pts = [(0.17, 0, 0.745), (0.13, 0, 0.70), (0.105, 0, 0.645), (0.098, 0, 0.59), (0.088, 0, 0.54), (0.055, 0, 0.51), (0.0, 0, 0.475), (-0.06, 0, 0.44), (-0.12, 0, 0.405), (-0.17, 0, 0.365)]
        B.add(sweep(pts(ridge_pts), [0.046, 0.052, 0.052, 0.05, 0.048, 0.045, 0.04, 0.034, 0.028, 0.022], [0.04, 0.045, 0.046, 0.044, 0.04, 0.037, 0.034, 0.029, 0.024, 0.019], up=(1, 0, 0), sides=12, exp=2.5, per=8,
                    mod=lambda t: 1 + 0.2 * math.sin(t * 2 * math.pi * 5.0)), 1)
        spine = [(0.15, 0.735, 0.05), (0.125, 0.69, 0.058), (0.105, 0.64, 0.062), (0.097, 0.59, 0.062), (0.075, 0.54, 0.06), (0.03, 0.5, 0.056), (-0.03, 0.465, 0.052), (-0.09, 0.425, 0.046)]
        up = unit((0.15, 1.0)); back = np.array([-1.0, 0.0])
        for f0, z0, L in spine:   # 끝이 둥글게 말려 내려가는 두툼한 곡선 돌기
            L = L * (1 + rng.uniform(-0.08, 0.1))
            b = np.array([f0, z0])
            q = [b - 0.012 * up, b + 0.45 * L * up + 0.08 * L * back, b + 0.85 * L * up + 0.4 * L * back, b + 0.8 * L * up + 0.95 * L * back]
            B.add(sweep([P(p[0], 0.0, p[1]) for p in q], [0.05, 0.046, 0.036, 0.022], [0.06, 0.055, 0.044, 0.026], up=(1, 0, 0), sides=10, exp=2.8, per=7), 1)
        for s in (-1, 1):   # 볼 옆 갈기 세 갈래 (굵게, 끝을 뭉툭하게)
            for z0, L in ((0.64, 0.07), (0.6, 0.078), (0.56, 0.066)):
                q = [(0.205, s * 0.085, z0), (0.182, s * 0.11, z0 - 0.002), (0.15, s * (0.11 + 0.28 * L), z0 - 0.012), (0.11, s * (0.12 + 0.3 * L), z0 - 0.025)]
                B.add(sweep(pts(q), [0.026, 0.026, 0.02, 0.012], [0.028, 0.028, 0.021, 0.012], up=(0, 0, 1), sides=9, exp=2.8, per=6), 1)
    elif sp == 'horse':
        ridge_pts = [(0.22, 0, 0.73), (0.15, 0, 0.67), (0.1, 0, 0.59), (0.075, 0, 0.52), (0.02, 0, 0.48), (-0.06, 0, 0.44), (-0.14, 0, 0.4)]
        B.add(sweep(pts(ridge_pts), [0.04, 0.048, 0.05, 0.048, 0.04, 0.034, 0.028], [0.04, 0.05, 0.052, 0.05, 0.042, 0.034, 0.028], up=(1, 0, 0), sides=12, exp=2.4, per=8,
                    mod=lambda t: 1 + 0.25 * math.sin(t * 2 * math.pi * 7.0)), 1)
        B.add(sweep(pts([(0.215, 0, 0.74), (0.24, 0, 0.77), (0.27, 0, 0.77)]), [0.03, 0.03, 0.024], [0.034, 0.034, 0.026], up=(1, 0, 0), sides=10, exp=2.4, per=5), 1)   # 앞머리 갈기
    else:
        for s in (-1, 1):   # 이리: 목둘레 털 뭉치(두툼한 곡선 돌기 두 줄)
            for z0, L in ((0.56, 0.08), (0.5, 0.09), (0.44, 0.08)):
                q = [(0.14, s * 0.07, z0), (0.12, s * 0.12, z0 - 0.005), (0.09, s * (0.13 + 0.2 * L), z0 - 0.03), (0.06, s * 0.12, z0 - 0.06)]
                B.add(sweep(pts(q), [0.034, 0.034, 0.026, 0.014], [0.034, 0.034, 0.026, 0.014], up=(0, 0, 1), sides=9, exp=2.6, per=6), 1)
        B.add(sweep(pts([(0.16, 0, 0.7), (0.1, 0, 0.6), (0.06, 0, 0.52), (0.0, 0, 0.47), (-0.1, 0, 0.42)]), [0.034, 0.044, 0.044, 0.038, 0.03], [0.03, 0.04, 0.04, 0.034, 0.026], up=(1, 0, 0), sides=10, exp=2.4, per=8), 1)
    return B


def make_species(opts, sp):
    cfg = SPECIES[sp]
    rng = R.make(cfg['seed'] if opts['seed'] is None else opts['seed'] + hash_sp(sp))
    B = build_parts(rng, sp)
    raw, face_tags = B.build('seosu_raw')
    M.voxel_remesh(raw, opts['voxel'])
    M.clean_loose(raw, 30)
    src, _ = B.build('seosu_src')
    V = M.verts(raw)
    tag = M.nearest_tag(src, face_tags, V)
    bpy.data.objects.remove(src, do_unlink=True)
    wbody = np.where(tag == 0, 1.0, np.where(tag == 2, 0.12, 0.0))
    M.smooth_verts(raw, 1, 0.5)   # 합집합 이음의 계단 잡티를 눕힌다는 뜻
    E = M.edges_arr(raw)

    def wear(iters, lam, weight=None):
        """오랜 풍화: 튀어나온 모서리·날 조각은 둥글리고 홈은 남긴다는 뜻"""
        for _ in range(iters):
            V_ = M.verts(raw)
            M.set_verts(raw, C.convex_smooth(V_, M.normals(raw), E, lam, weight))

    # 정 방향 몇 가지(위·앞·옆·비스듬): 같은 각으로 친 면들이 한 가족으로 보이게 한다
    snap = np.array([[0, 0, 1], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0.7, 0.7], [0.7, -0.7, 0], [-0.7, -0.7, 0], [0.5, -0.5, 0.7], [-0.5, -0.5, 0.7]], float)
    snap /= np.linalg.norm(snap, axis=1)[:, None]

    # ---------- 큰 덩어리 먼저, 그다음 작은 정 자국. 매번 둥글리기 ----------
    V = M.verts(raw); N = M.normals(raw)
    V = C.facet_cuts(V, N, rng, 7, (0.06, 0.12), (0.003, 0.0065), wbody * (tag == 0), jitter=0.12, snap=snap)
    M.set_verts(raw, V); wear(2, 0.5)
    V = M.verts(raw); N = M.normals(raw)
    V = C.facet_cuts(V, N, rng, 70, (0.025, 0.05), (0.0007, 0.0019), wbody, jitter=0.15, snap=snap)
    M.set_verts(raw, V); wear(3, 0.5)

    # ---------- 칼 홈: 입 가름선, 눈꺼풀, 눈썹 아래, 다리 윤곽 ----------
    V = M.verts(raw); N = M.normals(raw)
    P_ = lambda l: np.array([P(*p) for p in l])
    for s in (-1, 1):
        V = C.groove(V, N, P_(mirror(cfg['mouth'], s)), 0.0055, 0.0062, weight=wbody, lip=0.12)
        c = np.array(P(cfg['eye'][0], s * cfg['eye'][1], cfg['eye'][2]))
        dirn = unit([s * 0.4, -0.9, 0.0])
        e1 = unit(np.cross(dirn, [0, 0, 1]))
        ring = np.array([c + 0.032 * (math.cos(t) * e1 + math.sin(t) * np.array([0, 0, 1])) for t in np.linspace(0, 2 * math.pi, 24)])
        V = C.groove(V, N, ring, 0.0065, 0.0095, weight=wbody, lip=0.1)
        V = C.groove(V, N, P_(mirror(cfg['brow'], s)), 0.0055, 0.006, weight=wbody)
        V = C.groove(V, N, P_(mirror([(-0.1, 0.145, 0.34), (-0.025, 0.152, 0.28), (0.03, 0.142, 0.2), (0.04, 0.128, 0.145)], s)), 0.007, 0.0052, weight=wbody)   # 허벅지 윤곽
        V = C.groove(V, N, P_(mirror([(0.025, 0.133, 0.47), (0.09, 0.14, 0.43), (0.118, 0.125, 0.335)], s)), 0.007, 0.0048, weight=wbody)   # 어깨 선
    V = C.groove(V, N, P_(cfg['bridge']), 0.006, -0.0035, weight=wbody)   # 콧등 솟은 선
    for k in range(3):
        for s in (-1, 1):
            V = C.groove(V, N, P_(mirror([(-0.1 + 0.03 * k, 0.12, 0.34 - 0.03 * k), (-0.04 + 0.03 * k, 0.126, 0.26 - 0.03 * k)], s)), 0.0055, 0.0033, weight=wbody)
    M.set_verts(raw, V)
    wear(1, 0.35)   # 홈 가장자리도 닳아 둥글어진다는 뜻

    # ---------- 잔 요철: 한 방향으로 줄지은 정 자국 + 거침 ----------
    V = M.verts(raw); N = M.normals(raw)
    V = C.noise_displace(V, N, cfg['seed'], 0.0009, 95.0, 3, weight=0.35 + 0.65 * wbody)
    V = C.chisel_marks(V, N, (0.0, 0.5, 1.0), cfg['seed'] + 3, 0.0007, 0.0105, weight=wbody)
    M.set_verts(raw, V)
    wear(4, 0.6)   # 마지막으로 남은 날 끝(갈기 가장자리·꽃잎 끝)을 한 번 더 둥글린다는 뜻

    # ---------- 불리언: 콧구멍 · (해치) 귀 안쪽 ----------
    for s in (-1, 1):
        n = cfg['nose']
        bpy.ops.mesh.primitive_cylinder_add(radius=0.0066, depth=0.03, vertices=12, location=P(n[0], s * n[1], n[2]), rotation=(math.radians(90), 0, 0))
        M.boolean(raw, bpy.context.active_object)
        if cfg['ear_cut']:
            e = cfg['ear_cut']
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.02, segments=14, ring_count=8, location=P(e[0], s * e[1], e[2]), scale=(0.5, 0.6, 1.1))
            M.boolean(raw, bpy.context.active_object)
    M.clean_loose(raw, 30)
    M.weld(raw, 2e-5)
    # 실제 크기로 줄이기: 로드뷰 사진에서 엄지기둥(1.44m 로 가정한 난간 비례) 대비 서수 높이 약 0.45~0.68m 로 잼 → 받침 포함 0.65m
    V = M.verts(raw) * opts['scale']
    M.set_verts(raw, V)
    raw.name = f'{cfg["file"]}_hi'
    return raw


def hash_sp(sp):
    return {'haechi': 0, 'horse': 101, 'wolf': 202}[sp]


def lod_copy(src, name, target):
    ob = src.copy()
    ob.data = src.data.copy()
    ob.name = name
    bpy.context.scene.collection.objects.link(ob)
    M.decimate(ob, target)
    return ob


def finish(ob, seed, scale):
    M.shade(ob, 50.0)   # 닳은 돌이라 모서리가 부드럽게 이어지게 각도 한계를 넓힌다는 뜻
    M.box_uv(ob, 1.0)
    return M.vertex_ao(ob, rays=26, dist=0.12 * scale / 0.72, seed=seed)


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    entries = []
    for sp, cfg in SPECIES.items():
        if opts['only'] and opts['only'] != sp:
            continue
        hi = make_species(opts, sp)
        print(f'[{sp}] 고해상 삼각형 {M.tris(hi)}')
        obs, out = {}, {}
        for name in ('detail', 'mid', 'far'):
            ob = lod_copy(hi, f'{cfg["file"]}_{name}', LOD_TRIS[name])
            if name == 'far':   # 먼 단계는 실루엣만 남도록 한 번 더 부드럽게
                M.smooth_verts(ob, 1, 0.3)
            finish(ob, cfg['seed'], opts['scale'])
            obs[name] = ob
            out[name] = M.tris(ob)
        bpy.data.objects.remove(hi, do_unlink=True)
        files, sizes = [], {}
        for name, ob in obs.items():
            fn = f'{cfg["file"]}-{name}.glb'
            sizes[name] = export_glb(ob, os.path.join(opts['out'], fn))
            files.append(fn)
        print(f'[{sp}] 삼각형', out, '파일 크기', sizes)
        if opts['preview']:
            render_views([obs['detail']], opts['preview'].replace('.png', f'-{sp}.png'), views=opts.get('views'), size=opts.get('size', 620), dist=1.4, lens=60)
            for ob in obs.values():   # 다음 종 미리보기에 겹치지 않게 치운다는 뜻
                bpy.data.objects.remove(ob, do_unlink=True)
        entries.append((sp, cfg, files, out))
    if opts['manifest']:
        names = {'haechi': '해치(뿔 달린 사자형)', 'horse': '말', 'wolf': '이리(늑대·승냥이 계열)'}
        for sp, cfg, files, out in entries:
            update_manifest(os.path.join(opts['out'], 'manifest.json'), {
                'id': cfg['file'],
                'files': files,
                'generator': 'tools/blender/seosu.py',
                'seed': cfg['seed'] if opts['seed'] is None else opts['seed'] + hash_sp(sp),
                'blender': bpy.app.version_string,
                'tris': out,
                'units': 'm',
                'axes': '+Y 위 · 정면 +Z · 원점은 연꽃 받침 바닥 가운데 (블렌더 Z 위 · 정면 -Y 에서 glTF 내보내기로 변환)',
                'uv': '상자 투영 미터 좌표(면이 향한 큰 축으로 펴서 알갱이 텍스처를 1m 당 1 로 입힌다는 뜻)',
                'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(정점 AO 흑백)',
                'use': f'근정전 월대 난간 엄지기둥 위 서수 ({names[sp]}). 3종을 난간 방향별로 섞어 96개 (InstancedMesh, 상세 · 중간 · 단순 LOD)',
                'note': '높이 약 0.66m(로드뷰 사진 비례 재측정, 추정). 종류(해치·말·이리)는 경복궁영건일기(1867.10.9) 서수 목록에 근거, 모양은 추정. 재질은 three 에서 입힌다. Draco 안 씀',
            })


main()
