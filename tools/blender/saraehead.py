# 사래(추녀 위 모서리 서까래) 머리: 사래 끝을 막는 네모 마구리를 깎는다는 뜻. 붉은 테 · 청록 띠 · 연한 띠가 한 단씩 올라서고, 가운데 연화 원판에 꽃잎 여덟 장이 솟는다.
# 실행: blender -b --python tools/blender/saraehead.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
# 좌표는 three 기준(x 옆 · y 위 · z 바깥). 원점은 마구리 앞면 테두리(z=0), 몸통은 뒤로 0.2m(-z)
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy
import numpy as np

from lib import mesh_ops as M
from lib import relief as RL
from lib.relief import sstep
from lib.paint import paint_faces_with_ao, srgb_to_linear
from lib.export_glb import export_glb, update_manifest
from lib.preview import render_views

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
HX, HY = 0.115, 0.095      # 마구리 반폭 · 반높이 (옛 코드 사래 머리 plate 와 같은 크기). set_dims 로 갈아 끼운다는 뜻
SC = 1.0                   # 사래 머리 대비 문양 배율 (추녀 끝은 큰 보라서 키운다)
BODY = -0.20               # 몸통 뒤쪽 끝 z
VARIANTS = [('saraehead', 0.115, 0.095, 1.0), ('chunyeohead', 0.175, 0.175, 1.5)]   # 사래 머리 · 추녀 끝 마구리
C_OUT, C_TEAL, C_PALE, C_RED, C_LOT, C_DK = 0x4d1a12, 0x2f7d68, 0xb9d8c6, 0xa8402a, 0xdcc3a0, 0x6c261a
R_LOT0 = 0.034

# 바깥 모서리부터 거리 d(m) 와 높이 z: 깎인 모서리 → 붉은 테 → 한 단 올라 청록 띠 → 한 단 더 올라 연한 띠 → 안쪽 우묵한 바닥
DD0 = [0.0, 0.0045, 0.014, 0.016, 0.029, 0.031, 0.0425, 0.0445]
ZZ0 = [0.000, 0.006, 0.006, 0.010, 0.010, 0.014, 0.014, 0.009]
DD, ZZ, R_LOT = DD0, ZZ0, R_LOT0


def set_dims(hx, hy, sc):
    """마구리 크기와 문양 배율을 정한다는 뜻 (계단 거리 · 높이 · 연화 원판이 같이 커진다)"""
    global HX, HY, SC, DD, ZZ, R_LOT
    HX, HY, SC = hx, hy, sc
    DD = [d * sc for d in DD0]
    ZZ = [z * sc for z in ZZ0]
    R_LOT = R_LOT0 * sc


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
        elif k == '--no-manifest': o['manifest'] = False
        i += 1
    return o


def lotus(X, Y):
    """가운데 연화 원판: 꽃잎 여덟 장(뾰족) + 꽃술. 높이 0~1 과 마스크라는 뜻"""
    r = np.hypot(X, Y)
    th = np.arctan2(Y, X)
    ang = ((th * 8 / (2 * math.pi)) % 1.0) - 0.5
    dper = ang * 2 * math.pi / 8 * r
    s = np.clip((r - 0.007 * SC) / (R_LOT - 0.007 * SC), -0.5, 1.5)
    ok = (s > 0) & (s < 1)
    W = 0.0085 * SC * np.where(ok, np.sin(np.pi * np.clip(s, 0, 1) ** 0.8) ** 0.9, 0)
    u = np.where(W > 1e-5, dper / np.maximum(W, 1e-5), 9.0)
    petal = np.clip(1 - u * u, 0, 1) ** 1.3 * ok * sstep(0.0, 0.14, s) * (1 - 0.4 * sstep(0.86, 1.0, s))
    dot = 0.5 + 0.5 * np.cos(np.pi * np.clip(r / (0.0065 * SC), 0, 1))
    return petal, dot


def layers(X, Y):
    d = np.minimum(HX - np.abs(X), HY - np.abs(Y))
    return d


def height(X, Y):
    d = layers(X, Y)
    z = np.interp(d, DD, ZZ, right=ZZ[-1])
    petal, dot = lotus(X, Y)
    inner = d > DD[-1] - 1e-6
    return z + inner * SC * (0.0085 * petal + 0.0045 * dot)


def color(P, C, detail=True):
    """면 중심 P 와 세 꼭짓점 C 로 구역 색을 정한다. 계단식이라 꼭짓점 최고 높이가 어느 단인지 알려 준다는 뜻.
    좌표는 블렌더 좌표(Z 위 · 앞이 -Y)라서 three 좌표 (x, y, z)=(x, z, -y) 로 되돌려 읽는다"""
    X, Y = P[:, 0], P[:, 2]
    zmax = (-C[:, :, 1]).max(1) / SC
    d = layers(X, Y) / SC
    c = {k: srgb_to_linear(v) for k, v in dict(out=C_OUT, teal=C_TEAL, pale=C_PALE, red=C_RED, lot=C_LOT, dk=C_DK).items()}
    col = np.tile(c['red'], (len(P), 1))
    col[zmax < 0.0075] = c['out']
    col[(zmax >= 0.0075) & (zmax < 0.0115) & (d < 0.0435)] = c['teal']
    col[(zmax >= 0.0115) & (zmax < 0.0148) & (d < 0.0435)] = c['pale']
    if detail:
        inner = d >= 0.0435
        col[inner & (zmax > 0.0105)] = c['lot']
        col[inner & (zmax > 0.0125) & (np.hypot(X, Y) < 0.0075 * SC)] = c['dk']
    return col


def lines(detail):
    pos = [HX - d for d in DD]
    posy = [HY - d for d in DD]
    fine = np.linspace(0, R_LOT + 0.003 * SC, 14) if detail else []   # 가운데 연화 원판 쪽은 촘촘히 나눈다는 뜻
    xs = {round(p, 5) for p in pos if p > 0} | {round(float(f), 5) for f in fine}
    ys = {round(p, 5) for p in posy if p > 0} | {round(float(f), 5) for f in fine}
    sym = lambda S: np.array(sorted({-v for v in S} | {0.0} | set(S)))
    return sym(xs), sym(ys)


def build(opts, detail, tag):
    xs, ys = lines(detail)
    V, F = RL.rect_sheet(HX, HY, 0, 0, lambda X, Y: height(X, Y) * (1.0 if detail else 1.0), xs=xs, ys=ys)
    if not detail:
        V[:, 2] = np.where(np.hypot(V[:, 0], V[:, 1]) < 1e-9, V[:, 2], V[:, 2])   # 단순형은 꽃잎 없이 계단만이라는 뜻(꽃잎은 격자가 성겨 의미 없음)
    F = RL.orient_faces(V, F, lambda c, n: n[2] > 0)
    ob = RL.sheet_object(f'{tag}_detail' if detail else f'{tag}_mid', V, F)
    RL.dissolve_planar(ob, 1.0)
    RL.close_sheet(ob, BODY)
    M.shade(ob, 40.0)
    M.box_uv(ob, 1.0)
    paint_faces_with_ao(ob, lambda P, C: color(P, C, detail), rays=34, dist=0.03 * SC, seed=opts['seed'], ao_floor=0.35, corners=True)
    return ob


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    all_tris, previews = {}, []
    for stem, hx, hy, sc in VARIANTS:
        set_dims(hx, hy, sc)
        obs = {'detail': build(opts, True, stem), 'mid': build(opts, False, stem)}
        tris = {k: M.tris(o) for k, o in obs.items()}
        files, sizes = [], {}
        for k, o in obs.items():
            fn = f'{stem}-{k}.glb'
            sizes[k] = export_glb(o, os.path.join(opts['out'], fn))
            files.append(fn)
        print(f'[{stem}]', '삼각형', tris, '파일 크기', sizes)
        all_tris[stem] = (tris, files, hx, hy, sc)
        bpy.data.objects.remove(obs['mid'], do_unlink=True)
        if opts['preview']:
            o = obs['detail']
            o.location = (0.35 * len(previews), 0, 0)
            previews.append(o)
    if opts['preview']:
        render_views(previews, opts['preview'], views=[('front', 0, 4), ('q', 38, 18), ('side', 80, 10), ('top', 12, 55)], size=opts.get('size', 700), dist=1.1, lens=60, vcol=True, focus=(0.18, 0, 0))
    if opts['manifest']:
        for stem, (tris, files, hx, hy, sc) in all_tris.items():
            what = '사래 머리 (장면 32개 안팎)' if stem == 'saraehead' else '추녀 끝 마구리 (지붕마다 네 개)'
            update_manifest(os.path.join(opts['out'], 'manifest.json'), {
                'id': stem,
                'files': files,
                'generator': 'tools/blender/saraehead.py',
                'seed': opts['seed'],
                'blender': bpy.app.version_string,
                'tris': tris,
                'units': 'm',
                'axes': f'+Y 위 · 바깥 +Z · 원점은 앞면 테두리 가운데(z=0), 몸통은 뒤로 0.2m. 반폭 {hx} · 반높이 {hy} (m)',
                'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색만 읽음)',
                'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(칠한 색 × 정점 AO, 선형 RGB)',
                'use': f'{what}, 상세 14m 안 · 그 밖은 중간(계단만)',
                'note': '붉은 테·청록 띠·연한 띠·연화 원판 구성은 research/01-materials.md 의 사진 해석 기반 추정이고 근정전 사래·추녀 마구리 문양은 미확인. 용두가 위에 얹혀 일부를 가린다',
            })


main()
