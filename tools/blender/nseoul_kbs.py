# KBS 남산 송신탑(약 113m, 적백 격자, 풋프린트 약 21×23m): 정사각 격자 트러스가 아래에서 위로 좁아지고 맨 위에 가는 침이 선다.
# 높이 113m(확인·2차 SkyscraperPage)·풋프린트 21×23m(OSM)·적백 격자(로드뷰)는 근거가 있고, 몸통 단면·마디 나눔·가새 짜임·플랫폼 높이는 로드뷰 한 장(plaza-A pan180)을 보고 어림한 추정이라는 뜻
# 좌표: 원점 = 송신탑 밑 가운데, y=0 이 광장 바닥 (three 기준). 메시 둘: red · white (+ base 콘크리트 밑돌)
# 실행: blender -b --python tools/blender/nseoul_kbs.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np
import bpy

from lib import solids as S
from lib import nseoul_kit as K

HX0, HZ0 = 10.0, 11.0      # 밑 반폭(다리 가운데선, 풋프린트 21×23m 에서 밑돌 폭을 뺀 값)
H_TOP = 1.7                # 위 기둥 반폭
Y_TAPER = 74.0             # 여기까지 좁아지고 그 위는 같은 굵기
Y_TOP = 100.0              # 격자 끝, 그 위는 침
Y_TIP = 113.0
LEVELS = [0, 6, 12, 18, 24, 31, 38, 46, 54, 63, 72, 82, 92, 100]   # 가로대 높이
BAND = 14.0                # 적백 띠 높이
PLATFORMS = [31, 63, 82]   # 작업 플랫폼 높이 (추정)

LODS = {
    'detail': dict(leg=6, brace=3, ties=True, solid=False),
    'far': dict(leg=4, brace=3, ties=False, solid=True),
}


def half(y):
    """높이 y 에서 (x 반폭, z 반폭). 아래는 넓고 위로 갈수록 곡선으로 좁아진다는 뜻"""
    t = min(1.0, y / Y_TAPER) ** 1.25
    return HX0 + (H_TOP - HX0) * t, HZ0 + (H_TOP - HZ0) * t


def corner(y):
    hx, hz = half(y)
    return np.array([[hx, y, hz], [-hx, y, hz], [-hx, y, -hz], [hx, y, -hz]], float)


def is_red(y):
    return int(y // BAND) % 2 == 0


def leg_r(y):
    return 0.14 + 0.5 * (1.0 - min(1.0, y / Y_TAPER)) ** 1.3 * 0.9


def build(cfg):
    red, white, base = [], [], []
    if cfg['solid']:
        # 멀리서는 띠마다 속 찬 각뿔대로 단순화한다는 뜻
        for k in range(0, int(Y_TOP // BAND) + 1):
            ya, yb = k * BAND, min(Y_TOP, (k + 1) * BAND)
            if yb <= ya:
                continue
            (hxa, hza), (hxb, hzb) = half(ya), half(yb)
            sc = 0.8
            bot = np.array([[hxa * sc, ya, hza * sc], [-hxa * sc, ya, hza * sc], [-hxa * sc, ya, -hza * sc], [hxa * sc, ya, -hza * sc]])
            top = np.array([[hxb * sc, yb, hzb * sc], [-hxb * sc, yb, hzb * sc], [-hxb * sc, yb, -hzb * sc], [hxb * sc, yb, -hzb * sc]])
            V = np.vstack([bot, top])
            F = [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]
            F = S._orient(V, F, lambda c, n: float(np.dot(n, c - np.array([0, c[1], 0]))) > 0)
            (red if is_red(ya + 1) else white).append((V, F))
        red.append(S.beam([0, Y_TOP, 0], [0, Y_TIP, 0], 0.22, sides=4, r1=0.05))
        return S.merge(red), S.merge(white), S.merge(base)
    for a, b in zip(LEVELS[:-1], LEVELS[1:]):
        ym = (a + b) / 2
        bucket = red if is_red(ym) else white
        ca, cb = corner(a), corner(b)
        for i in range(4):
            bucket.append(S.beam(ca[i], cb[i], leg_r(a), sides=cfg['leg'], r1=leg_r(b), twist=math.pi / 4))
        br = leg_r(b) * 0.42
        for i in range(4):
            j = (i + 1) % 4
            bucket.append(S.beam(ca[i], cb[j], br, sides=cfg['brace'], caps=False))
            bucket.append(S.beam(ca[j], cb[i], br, sides=cfg['brace'], caps=False))
            if cfg['ties'] and a > 0:
                bucket.append(S.beam(ca[i], ca[j], br * 0.9, sides=4, caps=False, twist=math.pi / 4))
    # 플랫폼: 사각 판 + 가장자리 난간 띠
    for y in PLATFORMS:
        hx, hz = half(y)
        hx += 0.9; hz += 0.9
        poly = [(hx, hz), (-hx, hz), (-hx, -hz), (hx, -hz)]
        bucket = red if is_red(y) else white
        bucket.append(S.prism(poly, y - 0.15, y + 0.15))
        bucket.append(S.ring_prism(poly, y + 0.15, y + 1.15, 0.06))
    # 맨 위 침과 그 아래 마지막 가로대
    top = corner(Y_TOP)
    for i in range(4):
        j = (i + 1) % 4
        red.append(S.beam(top[i], top[j], 0.1, sides=4, caps=False, twist=math.pi / 4))
    red.append(S.beam([0, Y_TOP - 1.0, 0], [0, Y_TIP, 0], 0.22, sides=cfg['leg'], r1=0.05))
    # 밑돌: 다리 아래 콘크리트 네 개 + 옆에 놓인 작은 기계실(어림)이 아니라 밑돌만
    c0 = corner(0)
    for p in c0:
        base.append(S.box(p[0] * 1.0, 0.45, p[2] * 1.0, 1.9, 1.3, 1.9, open_bottom=True))
    return S.merge(red), S.merge(white), S.merge(base)


def main():
    opts = K.parse(7)
    K.reset()
    colors = {'red': K.lin(0xcf2f22), 'white': K.lin(0xefefec), 'base': K.lin(0x8b8b86)}
    files, tris = [], {}
    for lod, cfg in LODS.items():
        r, w, b = build(cfg)
        obs = {'red': K.make('red', r), 'white': K.make('white', w), 'base': K.make('base', b)}
        t = K.bake(obs, colors, opts['seed'], rays=10 if lod == 'detail' else 4, dist=1.0, floor=0.55, smooth=60.0)
        fn = f'nseoul-kbs-{lod}.glb'
        size, per = K.export_lod(obs, opts['out'], fn)
        files.append(fn); tris[lod] = sum(per.values())
        print(f'[nseoul-kbs] {lod} 삼각형 {tris[lod]} {per} 파일 {size}B')
        if lod == 'detail' and opts['preview']:
            K.preview(opts, [o for o in obs.values() if o], dist=95, focus=(0, 0, 55), lens=45, vcol=True,
                      views=[('side', 15, 4), ('side2', 105, 8), ('low', 40, -25), ('top', 20, 55)])
        for o in list(obs.values()):
            if o and (lod != 'detail' or not opts['preview']):
                bpy.data.objects.remove(o, do_unlink=True)
    K.manifest(opts, {
        'id': 'nseoul-kbs',
        'files': files,
        'generator': 'tools/blender/nseoul_kbs.py',
        'seed': opts['seed'],
        'blender': bpy.app.version_string,
        'tris': tris,
        'units': 'm',
        'axes': '+Y 위 · 원점은 송신탑 밑 가운데, y=0 이 광장 바닥 · 높이 113m. 메시 셋: red · white(14m 띠마다 번갈아) · base(밑돌)',
        'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색을 읽음)',
        'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(기본색 × 정점 AO, 선형 RGB)',
        'use': 'KBS 남산 송신탑. 탑신 서쪽 263° 75m (src/stages/nseoul-tower-body.js). 상세 · 단순 두 단계',
        'note': '높이 113m · 풋프린트 21×23m · 적백 격자는 근거 있음(확인·2차, 지도, 로드뷰). 몸통 곡선 · 띠 높이 14m · 가새 · 플랫폼 3개는 로드뷰 한 장에서 어림한 추정',
    })


main()
