# N서울타워 전망대 드럼(지름 약 30m): 탑신에 닿는 역원뿔대 밑면 + 세로 창틀 둘레 유리 원통 + 옥외 데크(T6) + 한 단 작은 회전 식당 원통(T7) + 지붕.
# 치수는 build-log/research/02-materials.md §0 (지름 30m 확인·2차, 높이 약 30m ±5m 와 층 나눔은 추정). 좌표는 탑신 축 = 원점, 광장 바닥 y=0 (three 기준)이라는 뜻
# 메시 넷(재질 슬롯 역할): glass(어두운 반사 유리) · frame(흰 창틀·슬래브·난간) · under(어두운 밑면 판) · roof(지붕 판)
# 실행: blender -b --python tools/blender/nseoul_drum.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np
import bpy

from lib import solids as S
from lib import nseoul_kit as K

Y_BOT = 106.5       # 밑면이 탑신에 닿는 높이. 노출 탑신 84m + 로비·플라자 지붕 약 20m 에서 역산한 104m 와 사진 비례(높이 ≈ 지름의 0.9배) 사이 타협이라는 추정
R_SHAFT = 5.0       # 탑신 위쪽 지름 약 10m (확인·2차)
R_MAX = 15.0        # 드럼 최대 지름 약 30m (확인·2차)
BOWL = 6.4          # 밑면 사발 높이
Y_TOP = 135.7       # 탑신 꼭대기 = 마스트 밑 (확인·1차)

# LOD 별 둘레 분할과 부재 개수. 8k/2k/300 삼각형이 목표라는 뜻
LODS = {
    'detail': dict(n=64, mull_lo=64, mull_up=64, posts=64, ribs=36, rib_seg=3, bands=True, caps=True),
    'mid': dict(n=30, mull_lo=30, mull_up=30, posts=0, ribs=0, rib_seg=1, bands=True, caps=False),
    'far': dict(n=14, mull_lo=0, mull_up=0, posts=0, ribs=0, rib_seg=1, bands=False, caps=False, simple=True),
}


def bowl_profile(steps):
    """밑면 단면(반지름, 높이): 탑신에서 바깥으로 갈수록 가파르게 올라가는 사발이라는 뜻"""
    out = []
    for k in range(steps + 1):
        t = k / steps
        out.append(((R_SHAFT - 0.3) + (R_MAX + 0.15 - R_SHAFT + 0.3) * t, Y_BOT + BOWL * t ** 1.3))
    return out


def mullions(count, r, y0, y1, w=0.26, depth=0.44):
    """세로 창틀: 둘레에 count 개, 가운데 반지름 r, 높이 y0~y1 (위 끝 아래 끝에서 땅에 닿지 않고 슬래브 사이에 낀다)"""
    parts = []
    for i in range(count):
        t = 2 * math.pi * (i + 0.5) / count
        parts.append(S.box(r * math.cos(t), (y0 + y1) / 2, r * math.sin(t), w, y1 - y0, depth, yaw=math.pi / 2 - t, no_caps=True))
    return S.merge(parts)


def build_far(cfg):
    """멀리서 보는 실루엣: 유리 줄 둘 + 슬래브 바깥벽 셋 + 사발 + 지붕만 남긴다는 뜻"""
    n = cfg['n']
    y_lo0 = Y_BOT + BOWL
    y_lo_top = y_lo0 + 0.05 + 2.8 * 4 + 0.5 * 2 + 1.0
    y_deck = y_lo_top + 0.75
    y_up_top = y_deck + 2.4 * 2 + 0.5
    glass = [S.lathe([(R_MAX - 0.08, y_lo0 + 0.3), (R_MAX - 0.08, y_lo_top)], n), S.lathe([(12.14, y_deck), (12.14, y_up_top)], n)]
    frame = [S.lathe([(R_MAX + 0.35, y_lo_top - 0.5), (R_MAX + 0.35, y_lo_top + 0.75)], n),
             S.lathe([(R_MAX + 0.4, y_lo0 - 0.1), (R_MAX + 0.4, y_lo0 + 0.5)], n),
             S.lathe([(R_MAX + 0.1, y_lo_top - 6.4), (R_MAX + 0.1, y_lo_top - 5.5)], n),
             S.lathe([(12.9, y_up_top), (12.9, y_up_top + 0.6)], n)]
    under = [S.lathe(bowl_profile(2), n)]
    roof = [S.lathe([(12.55, y_up_top + 0.6), (6.2, y_up_top + 3.1), (4.2, Y_TOP)], n)]
    return {'glass': S.merge(glass), 'frame': S.merge(frame), 'under': S.merge(under), 'roof': S.merge(roof)}, y_up_top + 3.1


def build(cfg):
    if cfg.get('simple'):
        return build_far(cfg)
    n = cfg['n']
    rg = R_MAX - 0.08     # 유리 반지름. 창틀이 그 바깥으로 0.3m 나온다
    y_lo0 = Y_BOT + BOWL + 0.05     # 첫 유리 줄 아래(사발 끝)
    row = 2.8
    ys = []   # 아래 유리 두 줄 · 가운데 슬래브 · 위 유리 두 줄 (줄 높이 3.0m, 사이 띠 0.5m, 가운데 띠 1.1m)
    y = y_lo0
    layout = [('g', row), ('b', 0.5), ('g', row), ('s', 1.0), ('g', row), ('b', 0.5), ('g', row)]
    for kind, h in layout:
        ys.append((kind, y, y + h))
        y += h
    y_lo_top = y   # 아래 원통 꼭대기(약 124.8)

    glass, frame, under, roof = [], [], [], []
    # 밑면: 어두운 사발 + 가장자리 테
    steps = 7 if cfg['n'] >= 36 else 3
    under.append(S.lathe(bowl_profile(steps), n))
    frame.append(S.lathe([(R_SHAFT + 0.05, Y_BOT - 0.55), (R_SHAFT + 0.55, Y_BOT - 0.3), (R_SHAFT + 0.55, Y_BOT + 0.7), (R_SHAFT + 0.05, Y_BOT + 0.95)], n))   # 탑신과 사발이 만나는 이음 고리라는 뜻(둘레 분할 어긋남을 가린다)
    rim = [(R_MAX + 0.15, Y_BOT + BOWL), (R_MAX + 0.4, Y_BOT + BOWL), (R_MAX + 0.4, y_lo0 + 0.25), (R_MAX + 0.15, y_lo0 + 0.25)]
    frame.append(S.lathe(rim, n))
    # 사발 방사 리브(상세만): 사발 면을 따라 바깥으로 뻗는 가는 막대
    if cfg['ribs']:
        prof = bowl_profile(cfg['rib_seg'])
        for i in range(cfg['ribs']):
            t = 2 * math.pi * (i + 0.5) / cfg['ribs']
            c, s = math.cos(t), math.sin(t)
            for a, b in zip(prof[:-1], prof[1:]):
                p0 = np.array([a[0] * c, a[1] - 0.14, a[0] * s]); p1 = np.array([b[0] * c, b[1] - 0.14, b[0] * s])
                under.append(S.beam(p0, p1, 0.16, sides=3, twist=t, caps=False))
    # 아래 원통: 유리 줄과 띠
    for kind, a, b in ys:
        if kind == 'g':
            glass.append(S.lathe([(rg, a), (rg, b)], n))
        elif kind == 'b':
            frame.append(S.lathe([(rg - 0.05, a), (R_MAX + 0.2, a), (R_MAX + 0.2, b), (rg - 0.05, b)], n))
        else:
            frame.append(S.lathe([(rg - 0.05, a), (R_MAX + 0.35, a), (R_MAX + 0.35, b), (rg - 0.05, b)], n))
    if cfg['mull_lo']:
        frame.append(mullions(cfg['mull_lo'], R_MAX + 0.02, y_lo0 + 0.25, y_lo_top, w=0.26, depth=0.44))
    # 옥외 데크(T6) 슬래브와 난간
    slab = [(rg - 0.05, y_lo_top), (R_MAX + 0.8, y_lo_top), (R_MAX + 0.8, y_lo_top + 0.75), (11.9, y_lo_top + 0.75)]   # 데크 바닥은 위 원통 밑까지 이어진다는 뜻
    frame.append(S.lathe(slab, n))
    y_deck = y_lo_top + 0.75
    r_up = 12.2     # 위 원통(회전 식당 T7) 반지름: 데크가 둘레에 폭 약 2.6m 남는다
    rail_r = R_MAX + 0.45
    kick = [(rail_r - 0.1, y_deck), (rail_r + 0.1, y_deck), (rail_r + 0.1, y_deck + 0.45), (rail_r - 0.1, y_deck + 0.45)]
    frame.append(S.lathe(kick, n))
    if cfg['posts']:
        for i in range(cfg['posts']):
            t = 2 * math.pi * (i + 0.5) / cfg['posts']
            frame.append(S.box(rail_r * math.cos(t), y_deck + 0.45 + 0.4, rail_r * math.sin(t), 0.1, 0.8, 0.1, yaw=math.pi / 2 - t, no_caps=True))
        frame.append(S.lathe([(rail_r - 0.06, y_deck + 1.2), (rail_r + 0.08, y_deck + 1.2), (rail_r + 0.08, y_deck + 1.32), (rail_r - 0.06, y_deck + 1.32)], n))
    else:
        frame.append(S.lathe([(rail_r, y_deck + 0.45), (rail_r, y_deck + 1.25)], n))
    # 위 원통(T7): 유리 두 줄 + 가운데 띠 + 창틀
    y = y_deck
    for kind, h in (('g', 2.4), ('b', 0.5), ('g', 2.4)):
        if kind == 'g':
            glass.append(S.lathe([(r_up - 0.06, y), (r_up - 0.06, y + h)], n))
        else:
            frame.append(S.lathe([(r_up - 0.1, y), (r_up + 0.18, y), (r_up + 0.18, y + h), (r_up - 0.1, y + h)], n))
        y += h
    y_up_top = y
    if cfg['mull_up']:
        frame.append(mullions(cfg['mull_up'], r_up, y_deck, y_up_top, w=0.26, depth=0.36))
    # 윗 슬래브와 지붕(완만한 원뿔) + 마스트가 올라서는 목
    frame.append(S.lathe([(r_up - 0.1, y_up_top), (r_up + 0.7, y_up_top), (r_up + 0.7, y_up_top + 0.6), (r_up + 0.35, y_up_top + 0.6)], n))
    y_roof0 = y_up_top + 0.6
    roof.append(S.lathe([(r_up + 0.35, y_roof0), (r_up - 3.0, y_roof0 + 1.4), (6.2, y_roof0 + 2.5), (4.2, y_roof0 + 2.8), (4.2, Y_TOP + 0.001)], n))
    roof.append(S.disc(4.2, Y_TOP, n, up=True))
    return {'glass': S.merge(glass), 'frame': S.merge(frame), 'under': S.merge(under), 'roof': S.merge(roof)}, y_roof0 + 2.8


def main():
    opts = K.parse(7)
    K.reset()
    colors = {
        'glass': K.lin(0x232a31), 'frame': K.lin(0xa9afb5), 'under': K.lin(0x3a3f45), 'roof': K.lin(0x9ea4a9),
    }
    out_files, tris, sizes, last = [], {}, {}, None
    for name, cfg in LODS.items():
        parts, y_neck = build(cfg)
        obs = {k: K.make(f'{k}', vf) for k, vf in parts.items()}
        t = K.bake(obs, colors, opts['seed'], rays=18 if name == 'detail' else 10, dist=0.8)
        fn = f'nseoul-drum-{name}.glb'
        if opts['only'] and name not in opts['only']:
            for o in obs.values():
                bpy.data.objects.remove(o, do_unlink=True)
            continue
        size, per = K.export_lod(obs, opts['out'], fn)
        out_files.append(fn); sizes[name] = size; tris[name] = sum(per.values())
        print(f'[nseoul-drum] {name} 삼각형 {tris[name]} {per} 파일 {size}B 목 높이 {y_neck:.2f}')
        if name == 'detail' and opts['preview']:
            K.preview(opts, list(obs.values()), dist=70, focus=(0, 0, 120), lens=45, vcol=True,
                      views=[('low', 30, -22), ('side', 90, 6), ('high', 200, 28), ('top', 20, 70)])
        if name != 'detail' or not opts['preview']:
            for o in obs.values():
                bpy.data.objects.remove(o, do_unlink=True)
    K.manifest(opts, {
        'id': 'nseoul-drum',
        'files': out_files,
        'generator': 'tools/blender/nseoul_drum.py',
        'seed': opts['seed'],
        'blender': bpy.app.version_string,
        'tris': tris,
        'units': 'm',
        'axes': '+Y 위 · 원점은 탑신 축과 광장 바닥(y=0) · 드럼은 y 104~135.7. 메시 넷: glass(유리 · LED 아님) · frame(창틀·슬래브·난간) · under(사발형 밑면 · 야간 조명 후보) · roof(지붕)',
        'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색과 월드 좌표를 읽음)',
        'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(기본색 × 정점 AO, 선형 RGB)',
        'use': 'N서울타워 전망대 드럼. 카메라 거리로 상세·중간·단순을 바꾼다 (src/library/structure/tower-broadcast.js)',
        'note': '지름 30m · 탑신 지름 10m 는 확인·2차(WFGT), 드럼 높이 약 31.7m · 밑면 높이 104m · 층 나눔(유리 2줄 + 데크 + 유리 2줄 + 지붕) 과 창틀 수는 추정. 내부·T3 층은 만들지 않음',
    })


main()
