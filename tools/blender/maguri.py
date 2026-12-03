# 처마 끝 마구리: 서까래(연목) 끝 원판의 연화문과 부연 끝 네모판의 머리초를 양각으로 깎아 내보낸다는 뜻.
# 색은 정점색에 칠해 구워 넣는다(붉은 바탕 · 연한 꽃잎 · 짙은 꽃술 / 청록 바탕 · 민트 머리 · 붉은 긋기). 단청은 평면 그림이 아니라 깎은 면 위에 칠한 색이라는 뜻
# 실행: blender -b --python tools/blender/maguri.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
# 좌표는 three 기준(x 옆 · y 위 · z 바깥). 원점은 판 뒷면 가운데, 앞면이 +z
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy
import numpy as np

from lib import mesh_ops as M
from lib import relief as RL
from lib.relief import sstep, bump
from lib.paint import paint_with_ao, paint_faces_with_ao, srgb_to_linear
from lib.export_glb import export_glb_multi, update_manifest
from lib.preview import render_views

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
R_RAF = 0.099   # 서까래 끝 원판 반지름 (roof-eave.js R_RAF 0.095 + 0.004)
B_H = 0.07      # 부연 끝 네모 반변 (B_W 0.14 의 절반)
BACK = -0.006   # 판 뒷면이 서까래 몸통 끝 안으로 살짝 들어가는 깊이

C_RED, C_PALE, C_MID, C_DK = 0x9a3a26, 0xdcc3a0, 0xb8532f, 0x6c261a      # 연목 끝 (옛 코드 maguriGeo 와 같은 색)
C_TEAL, C_MINT, C_RED2, C_DKT = 0x3e8a74, 0xa9d6bf, 0xa8402a, 0x1d4a3e   # 부연 끝 (옛 코드 buyeonTipGeo 와 같은 색)


def parse():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'seed': 7, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True}
    i = 0
    while i < len(a):
        k = a[i]
        if k == '--seed': o['seed'] = int(a[i + 1]); i += 1
        elif k == '--out': o['out'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--preview': o['preview'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--size': o['size'] = int(a[i + 1]); i += 1
        elif k == '--views':
            o['views'] = [(f'v{n}', float(v.split(',')[0]), float(v.split(',')[1])) for n, v in enumerate(a[i + 1].split(';'))]; i += 1
        elif k == '--no-manifest': o['manifest'] = False
        i += 1
    return o


# ---------- 서까래 끝 원판 (연화문) ----------
def raf_layers(rho, th):
    """원판의 부위별 마스크(0~1)와 높이. 색칠과 깎기가 같은 함수를 쓴다는 뜻"""
    r = rho * R_RAF
    rim = sstep(0.80, 0.86, rho)                       # 테두리 고리
    chamf = sstep(0.93, 1.0, rho)                      # 바깥 모서리는 둥글게 눕는다
    ang = ((th * 8 / (2 * math.pi)) % 1.0) - 0.5
    dper = ang * 2 * math.pi / 8 * r
    s = np.clip((r - 0.017) / 0.043, -0.5, 1.5)        # 꽃잎 길이 방향 0~1
    ok = (s > 0) & (s < 1)
    W = 0.0225 * np.where(ok, np.sin(np.pi * np.clip(s, 0, 1) ** 0.8) ** 0.9, 0)
    u = np.where(W > 1e-5, dper / np.maximum(W, 1e-5), 9.0)
    petal = np.clip(1 - u * u, 0, 1) ** 1.3 * ok * sstep(0.0, 0.14, s) * (1 - 0.45 * sstep(0.86, 1.0, s))
    seed_ = 1.0 - sstep(0.012, 0.022, r)               # 가운데 꽃술
    return dict(rim=rim, chamf=chamf, petal=petal, seed=seed_, dper=dper, s=s, ok=ok, r=r)


def raf_height(rho, th, seed):
    L = raf_layers(rho, th)
    h = np.full_like(rho, 0.010)
    h = h + 0.008 * L['rim'] - 0.0065 * L['chamf'] * L['rim']
    h = h + 0.0125 * L['petal'] * (1 - L['rim'])
    h = h - 0.0020 * np.exp(-(L['dper'] / 0.0016) ** 2) * L['ok'] * sstep(0.15, 0.4, L['s']) * (1 - L['rim'])   # 잎맥
    h = h + 0.0095 * (0.5 + 0.5 * np.cos(np.pi * np.clip(L['r'] / 0.0115, 0, 1))) * (1 - L['rim'])             # 꽃술 도톰
    h = h + 0.0004 * np.sin(L['r'] * 380 + seed) * np.sin(th * 5 + L['r'] * 70)
    return h


def raf_color(V):
    r = np.hypot(V[:, 0], V[:, 1]); rho = r / R_RAF
    th = np.arctan2(V[:, 1], V[:, 0])
    L = raf_layers(rho, th)
    c_red, c_pale, c_mid, c_dk = (srgb_to_linear(x) for x in (C_RED, C_PALE, C_MID, C_DK))
    col = np.tile(c_red, (len(V), 1))
    col = col * (1 - 0.55 * L['rim'])[:, None] + c_mid * (0.55 * L['rim'])[:, None]       # 테두리는 한 톤 밝은 주홍
    pm = np.clip(L['petal'] * 2.2, 0, 1) * (1 - L['rim'])
    col = col * (1 - pm)[:, None] + c_pale * pm[:, None]
    sd = L['seed'] * (1 - L['rim'])
    col = col * (1 - sd)[:, None] + c_dk * sd[:, None]
    return col


def raf_sheet(seed, nr, ns):
    V, F = RL.polar_sheet(R_RAF, nr, ns, lambda rho, th: raf_height(rho, th, seed))
    V = np.array(V)
    F = RL.orient_faces(V, F, lambda c, n: n[2] > 0)
    return V, F


# ---------- 부연 끝 네모판 (머리초) ----------
# 계단(턱)이 격자선 위에 오도록 선 위치를 설계해 두고, 조각마다 평평한 면이라 평면 녹이기로 줄인다는 뜻.
# 바깥 모서리부터 d(m): 0~0.0025 둥근 깎임 · ~0.0075 바깥 테 · ~0.0095 내려섬 · ~0.0235 청록 바탕 · ~0.0255 올라섬 · ~0.0395 민트 띠 · ~0.0415 내려섬 · 안쪽 청록 바탕에 십자 꽃잎과 붉은 점
BD = [0.0, 0.0025, 0.0075, 0.0095, 0.0235, 0.0255, 0.0395, 0.0415]
BZ = [0.0060, 0.0130, 0.0130, 0.0090, 0.0090, 0.0125, 0.0125, 0.0095]   # 위 지점들의 높이
ARM, ARM_END, DOT = 0.0095, 0.0235, 0.0045                                # 십자 꽃잎 반폭 · 끝 · 가운데 점 반폭


def buy_lines(detail=True):
    pos = [B_H - d for d in BD] if detail else [B_H - d for d in (0.0, 0.0075, 0.0095, 0.0255, 0.0395, 0.0415)]
    if detail:   # 십자 꽃잎 · 점의 옆 벽을 만들려고 바깥쪽에 한 칸(1.5mm) 더 선을 둔다는 뜻
        pos += [ARM, ARM + 0.0015, DOT, DOT + 0.0015, ARM_END, ARM_END + 0.0015]
    pos = sorted({round(p, 5) for p in pos if p > 0})
    return np.array(sorted([-p for p in pos] + [0.0] + pos))


def buy_layers(X, Y, detail=True):
    d = np.minimum(B_H - np.abs(X), B_H - np.abs(Y))
    cross = (((np.abs(X) < ARM + 1e-6) & (np.abs(Y) < ARM_END + 1e-6)) | ((np.abs(Y) < ARM + 1e-6) & (np.abs(X) < ARM_END + 1e-6)))
    dot = (np.abs(X) < DOT + 1e-6) & (np.abs(Y) < DOT + 1e-6)
    ok = d > BD[-1] - 1e-6
    return dict(d=d, cross=cross & ok & detail, dot=dot & ok & detail)


def buy_height(X, Y, seed, detail=True):
    Lr = buy_layers(X, Y, detail)
    z = np.interp(Lr['d'], BD, BZ, right=BZ[-1])
    z = np.where(Lr['cross'], 0.0160, z)
    z = np.where(Lr['dot'], 0.0190, z)
    return z


def buy_color(P, C, detail=True):
    """면 중심 P 와 꼭짓점 C 로 구역 색을 정한다는 뜻. 계단식이라 꼭짓점 최고 높이가 어느 단인지 알려 준다.
    좌표는 블렌더 좌표(Z 위 · 앞이 -Y)라 three 좌표 (x, y)=(x, z) 로 읽는다"""
    X, Y = P[:, 0], P[:, 2]
    zmax = (-C[:, :, 1]).max(1)
    d = np.minimum(B_H - np.abs(X), B_H - np.abs(Y))
    c_dk, c_teal, c_mint, c_red = (srgb_to_linear(x) for x in (C_DKT, C_TEAL, C_MINT, C_RED2))
    col = np.tile(c_teal, (len(P), 1))
    col[(zmax >= 0.0115) & (d < 0.0085)] = c_dk              # 바깥 테
    col[(zmax >= 0.0115) & (d >= 0.0085)] = c_mint           # 민트 띠
    col[d < 0.0035] = c_dk                                   # 깎인 모서리 벽
    if detail:
        col[zmax > 0.0145] = c_mint                          # 십자 꽃잎
        col[zmax > 0.0175] = c_red                           # 붉은 점
    return col


def buy_sheet(seed, detail=True):
    xs = buy_lines(detail)
    V, F = RL.rect_sheet(B_H, B_H, 0, 0, lambda X, Y: buy_height(X, Y, seed, detail), xs=xs, ys=xs)
    F = RL.orient_faces(V, F, lambda c, nn: nn[2] > 0)
    return V, F


def piece(name, vf, target, back_z, smooth=True, planar=0.0):
    ob = RL.sheet_object(name, *vf)
    if planar:
        RL.dissolve_planar(ob, planar)   # 계단식 직선 윤곽은 평평한 군더더기만 녹여 모서리를 그대로 지킨다는 뜻
    if target:
        M.decimate(ob, target)
        if smooth:
            M.smooth_verts(ob, 1, 0.25)
    RL.close_sheet(ob, back_z)
    return ob


PLANAR = float(os.environ.get('MAGURI_PLANAR', '1.0'))   # 평면 녹이기 각도(도). 0 이면 안 녹임(확인용)이라는 뜻
LEVELS = {'detail': dict(raf=380, buy=190), 'mid': dict(raf=110, buy=44)}


def build(opts, level):
    t = LEVELS[level]
    raf = piece('raf', raf_sheet(opts['seed'], 56, 160), t['raf'], BACK)
    buy = piece('buy', buy_sheet(opts['seed'], level == 'detail'), None, BACK, planar=PLANAR)
    for ob, cf, painter in ((raf, raf_color, paint_with_ao), (buy, lambda P, C: buy_color(P, C, level == 'detail'), paint_faces_with_ao)):
        M.shade(ob, 40.0)
        M.box_uv(ob, 1.0)
        extra = {'corners': True} if painter is paint_faces_with_ao else {}
        painter(ob, cf, rays=34, dist=0.02, seed=opts['seed'], ao_floor=0.35, **extra)
    return raf, buy


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tris, sizes, files = {}, {}, []
    first = None
    for level in ('detail', 'mid'):
        raf, buy = build(opts, level)
        tris[level] = {'raf': M.tris(raf), 'buy': M.tris(buy)}
        fn = f'maguri-{level}.glb'
        sizes[level] = export_glb_multi([raf, buy], os.path.join(opts['out'], fn))
        files.append(fn)
        if first is None:
            first = (raf, buy)
        else:   # 미리보기에 겹치지 않게 낮은 단계 판은 내보낸 뒤 치운다는 뜻
            bpy.data.objects.remove(raf, do_unlink=True)
            bpy.data.objects.remove(buy, do_unlink=True)
    print('[maguri] 삼각형', tris, '파일 크기', sizes)
    if opts['preview']:
        raf, buy = first
        buy.location = (0.0, 0.0, 0.0)   # 두 판을 나란히 놓는다는 뜻(블렌더 x 가 옆)
        raf.location = (-0.21, 0.0, 0.0)
        buy.location = (0.0, 0.0, 0.0)
        render_views([raf, buy], opts['preview'], views=opts.get('views') or [('front', 0, 5), ('q', 40, 20), ('side', 80, 10), ('top', 10, 55)], size=opts.get('size', 700), dist=0.55, lens=60, focus=(-0.105, 0.0, 0.0), vcol=True)
    if opts['manifest']:
        # 매니페스트의 tris 는 LOD 별 숫자(한 판 기준 합계가 아니라 raf · buy 각각의 합)라는 뜻
        update_manifest(os.path.join(opts['out'], 'manifest.json'), {
            'id': 'maguri',
            'files': files,
            'generator': 'tools/blender/maguri.py',
            'seed': opts['seed'],
            'blender': bpy.app.version_string,
            'tris': {k: v['raf'] + v['buy'] for k, v in tris.items()},
            'tris_each': tris,
            'units': 'm',
            'axes': '+Y 위 · 바깥 +Z · 원점은 판 뒷면 가운데. 메시 둘: raf(서까래 끝 원판 반지름 0.099) · buy(부연 끝 네모판 한 변 0.14)',
            'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색만 읽음)',
            'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(칠한 색 × 정점 AO, 선형 RGB)',
            'use': '처마 서까래·부연 끝 약 3000쌍 (서까래 줄과 따로 길이 배율 1 의 InstancedMesh, 상세 8m 안 · 중간 40m 안 · 그 밖은 코드 단순형)',
            'note': '문양(연화 8엽 · 부연 마름모와 붉은 긋기)은 research/01-materials.md 의 사진 해석을 따른 추정이고 개별 서까래 문양 배열은 미확인. 색은 옛 코드 팔레트 그대로',
        })


main()
