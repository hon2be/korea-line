# 서울타워플라자: 불규칙 다각형 평면(약 72m 동서 × 75m 남북)의 계단식 흰 건물(띠창·난간) + 탑신 둘레 원형 유리 로비(지름 약 30m) +
# 로드뷰에 보이는 것만: 코르텐 적갈색 매표동(지붕에 N 로고 조형), 동쪽 사선 홈 콘크리트 램프 블록.
# 근거: research/02-materials.md §4(외곽 규모 · 층수는 지도·확인·1차, 외장 재질 상세는 미확인) · 로드뷰 2014-03 plaza-A pan180 / 2008-09 east.
# 지하 · 남쪽 사면 아래로 묻힌 아래층은 광장 바닥 판에 가려져서 만들지 않았고, 위쪽 3단(높이 3·6·9m)의 모양은 리플릿 표지 사진에서 어림한 추정이라는 뜻
# 좌표: 원점 = 탑신 축, y=0 = 광장 바닥, 북쪽 +z, 서쪽 +x (three 기준, 장면 좌표와 같다). 메시: glass · white · corten · dark · accent
# 실행: blender -b --python tools/blender/nseoul_plaza.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np
import bpy

from lib import solids as S
from lib import nseoul_kit as K

LOBBY_R = 15.0       # 탑신 둘레 원형 유리 로비 지름 약 30m (추정, ±8m)
LOBBY_H = 9.0        # 유리 벽 높이(약 2개 층)
# 계단식 본관 밑 윤곽(동서 -31~+41 = 72m, 남북 -33~+2): 모서리가 계단식으로 접히는 불규칙 다각형이라는 뜻(OSM 외곽에서 어림)
B1 = [(41, 2), (41, -18), (35, -18), (35, -31), (12, -31), (12, -33), (-10, -33), (-10, -26), (-31, -26), (-31, 2)]
TIERS = [(0.0, 3.0), (4.5, 6.0), (9.0, 9.0)]   # (윤곽 안쪽으로 줄이는 폭, 윗면 높이)

LODS = {
    'detail': dict(n=60, mull=60, trim=True, strips=True, logo=True, slits=True),
    'mid': dict(n=32, mull=0, trim=False, strips=True, logo=True, slits=True),
    'far': dict(n=16, mull=0, trim=False, strips=False, logo=False, slits=False),
}


def edge_strip(poly, y0, y1, out=0.06, t=0.1, trim=0.7):
    """다각형 변마다 바깥으로 살짝 붙는 가는 띠(띠창 유리). 모서리는 trim 만큼 남긴다는 뜻"""
    P = S.ccw(poly)
    parts = []
    for i in range(len(P)):
        a, b = np.array(P[i], float), np.array(P[(i + 1) % len(P)], float)
        e = b - a
        L = np.linalg.norm(e)
        if L < 2 * trim + 0.5:
            continue
        e /= L
        nout = np.array([e[1], -e[0]])
        c = (a + b) / 2 + nout * (out + t / 2)
        yaw = math.atan2(-e[1], e[0])   # 상자의 x 축을 변 방향에 맞춘다
        parts.append(S.box(c[0], (y0 + y1) / 2, c[1], L - 2 * trim, y1 - y0, t, yaw=yaw, no_caps=False))
    return S.merge(parts)


def mullions(count, r, y0, y1, w, depth):
    parts = []
    for i in range(count):
        t = 2 * math.pi * (i + 0.5) / count
        parts.append(S.box(r * math.cos(t), (y0 + y1) / 2, r * math.sin(t), w, y1 - y0, depth, yaw=math.pi / 2 - t, no_caps=True))
    return S.merge(parts)


def lobby(cfg, white, glass):
    n = cfg['n']
    r = LOBBY_R
    y_b = 0.5
    white.append(S.lathe([(r + 0.55, -0.4), (r + 0.55, y_b), (r + 0.2, y_b)], n))     # 밑 턱
    # 유리 두 줄 + 가운데 띠
    glass.append(S.lathe([(r, y_b), (r, 4.1)], n))
    glass.append(S.lathe([(r, 4.9), (r, LOBBY_H)], n))
    white.append(S.lathe([(r - 0.05, 4.1), (r + 0.4, 4.1), (r + 0.4, 4.9), (r - 0.05, 4.9)], n))
    if cfg['mull']:
        white.append(mullions(cfg['mull'], r + 0.02, y_b, LOBBY_H, 0.16, 0.34))
    # 지붕 슬래브(처마 0.9m)와 탑신 쪽으로 오르는 완만한 흰 지붕
    white.append(S.lathe([(r - 0.05, LOBBY_H), (r + 0.95, LOBBY_H), (r + 0.95, LOBBY_H + 0.9), (r + 0.4, LOBBY_H + 0.9)], n))
    white.append(S.lathe([(r + 0.4, LOBBY_H + 0.9), (9.0, LOBBY_H + 1.45), (5.7, LOBBY_H + 1.7), (5.7, LOBBY_H + 2.1)], n))


def tiers(cfg, white, dark):
    for inset, top in TIERS:
        poly = S.offset_poly(B1, inset) if inset > 0 else S.ccw(B1)
        white.append(S.prism(poly, -0.4, top, bottom=False))
        if cfg['trim']:
            white.append(S.ring_prism(poly, top, top + 0.95, 0.16))
        if cfg['strips']:
            dark.append(edge_strip(poly, top - 2.2, top - 0.9))


def ticket(cfg, corten, white, dark, accent):
    """매표동: 코르텐 적갈색 판 상자 + 앞 차양 + 지붕 난간 + 지붕 위 N 로고 조형(왼쪽 끝). 로드뷰에서 읽은 만큼만"""
    x0, x1, z0, z1, h = 15.5, 38.0, 2.0, 13.0, 5.2
    corten.append(S.box((x0 + x1) / 2, h / 2 - 0.1, (z0 + z1) / 2, x1 - x0, h + 0.2, z1 - z0))
    white.append(S.box((x0 + x1) / 2, 4.15, z1 + 1.4, x1 - x0 - 1.0, 0.28, 2.8))                # 앞 차양
    dark.append(S.box((x0 + x1) / 2 + 1.0, 1.7, z1 + 0.05, x1 - x0 - 5.5, 3.4, 0.1))            # 출입구 어두운 유리
    if cfg['trim']:
        roof_poly = [(x1 - 0.3, z1 - 0.3), (x0 + 0.3, z1 - 0.3), (x0 + 0.3, z0 + 0.3), (x1 - 0.3, z0 + 0.3)]
        white.append(S.ring_prism(roof_poly, h, h + 1.0, 0.07))
    if cfg['logo']:
        # N 로고 조형: 지붕 왼쪽 끝에 어두운 블록 + 앞면의 노란 N (세로 두 대와 사선 한 대)
        bx, bz = x0 + 4.2, z1 - 3.4
        dark.append(S.box(bx, h + 1.6, bz, 4.6, 3.2, 2.6))
        zf = bz + 1.3 + 0.08
        for dx in (-1.55, 1.55):
            accent.append(S.box(bx + dx, h + 1.6, zf, 0.7, 2.4, 0.12))
        accent.append(S.beam([bx - 1.4, h + 2.7, zf], [bx + 1.4, h + 0.5, zf], 0.36, sides=4, twist=math.pi / 4))


def ramp_block(cfg, white, dark):
    """동쪽(왼쪽) 콘크리트 램프 블록: 지붕 난간 + 북쪽 면의 비스듬한 어두운 홈 줄. 로드뷰 pan180 왼쪽에서 읽은 만큼만"""
    x0, x1, z0, z1, h = -36.0, -15.5, 2.0, 10.0, 5.8
    white.append(S.box((x0 + x1) / 2, h / 2 - 0.2, (z0 + z1) / 2, x1 - x0, h + 0.4, z1 - z0))
    if cfg['trim']:
        poly = [(x1 - 0.3, z1 - 0.3), (x0 + 0.3, z1 - 0.3), (x0 + 0.3, z0 + 0.3), (x1 - 0.3, z0 + 0.3)]
        white.append(S.ring_prism(poly, h, h + 1.0, 0.07))
    if cfg['slits']:
        zf = z1 + 0.04
        for k in range(5):
            xa = x0 + 1.2 + k * 3.8
            dark.append(S.beam([xa, 4.6, zf], [xa + 3.4, 1.3, zf], 0.2, sides=4, twist=math.pi / 4))


def build(cfg):
    white, glass, corten, dark, accent = [], [], [], [], []
    lobby(cfg, white, glass)
    tiers(cfg, white, dark)
    ticket(cfg, corten, white, dark, accent)
    ramp_block(cfg, white, dark)
    return {'glass': S.merge(glass), 'white': S.merge(white), 'corten': S.merge(corten), 'dark': S.merge(dark), 'accent': S.merge(accent)}


def main():
    opts = K.parse(7)
    K.reset()
    colors = {'glass': K.lin(0x2f5d5f), 'white': K.lin(0xe6e5e0), 'corten': K.lin(0x6b3d2b), 'dark': K.lin(0x2a2d30), 'accent': K.lin(0xf0c000)}
    files, tris = [], {}
    for lod, cfg in LODS.items():
        parts = build(cfg)
        obs = {k: K.make(k, vf) for k, vf in parts.items()}
        K.bake(obs, colors, opts['seed'], rays=14 if lod == 'detail' else 6, dist=1.2, floor=0.5, smooth=40.0)
        fn = f'nseoul-plaza-{lod}.glb'
        live = {k: v for k, v in obs.items() if v is not None}
        size, per = K.export_lod(live, opts['out'], fn)
        files.append(fn); tris[lod] = sum(per.values())
        print(f'[nseoul-plaza] {lod} 삼각형 {tris[lod]} {per} 파일 {size}B')
        if lod == 'detail' and opts['preview']:
            K.preview(opts, list(live.values()), dist=110, focus=(8, 5, 0), lens=45, vcol=True,
                      views=[('n', 0, 28), ('w', 90, 28), ('s', 180, 28), ('top', 20, 65)])
        if lod != 'detail' or not opts['preview']:
            for o in live.values():
                bpy.data.objects.remove(o, do_unlink=True)
    K.manifest(opts, {
        'id': 'nseoul-plaza',
        'files': files,
        'generator': 'tools/blender/nseoul_plaza.py',
        'seed': opts['seed'],
        'blender': bpy.app.version_string,
        'tris': tris,
        'units': 'm',
        'axes': '+Y 위 · 원점은 탑신 축과 광장 바닥(y=0) · 북쪽 +Z · 서쪽 +X. 메시 다섯: glass(로비 유리) · white(흰 콘크리트) · corten(매표동) · dark(띠창·출입구·홈) · accent(N 로고)',
        'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색과 월드 좌표를 읽음)',
        'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(기본색 × 정점 AO, 선형 RGB)',
        'use': '서울타워플라자 외관(로비 + 3단 본관 + 매표동 + 램프 블록). src/stages/nseoul-tower-body.js 가 원점에 그대로 얹는다',
        'note': '외곽 72×75m 불규칙 다각형은 지도, 층 수(지하 1 + 지상 5)는 확인·1차. 평면 꼭짓점·3단 높이(3·6·9m)·매표동과 램프 블록 크기는 로드뷰에서 어림한 추정. 외장 재질 상세는 미확인이라 만들지 않음, 지하·사면 아래 층과 승강탑 2기는 만들지 않음',
    })


main()
