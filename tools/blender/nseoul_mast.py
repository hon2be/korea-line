# N서울타워 안테나 마스트(높이 101m): 격자 트러스 마디 5개(아래부터 적·백·적·백·적) + 맨 위 적색 침.
# 마디 높이 비 26:20:15:12:10:침 18 은 리플릿 인포그래픽(비축척) 참고값이라 ±30% 로 본다는 뜻(research/02-materials.md §0). 폭·다리 굵기·가새 짜임은 추정.
# 좌표: 탑신 축 = 원점, 마스트 밑 = 탑신 꼭대기 y=135.7 (three 기준). 메시는 bay0~bay4 · needle, 마디마다 이름이 달라서 three 쪽에서 마디별 LOD 를 건다는 뜻
# 실행: blender -b --python tools/blender/nseoul_mast.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np
import bpy

from lib import solids as S
from lib import nseoul_kit as K

Y0 = 135.7
# (이름, 아래 높이, 위 높이, 아래 반폭, 위 반폭, 칸 수, 색 'r'|'w'). 반폭은 다리 가운데선 기준 정사각 한 변의 절반이라는 뜻
BAYS = [
    ('bay0', 135.7, 161.7, 2.8, 2.3, 7, 'r'),
    ('bay1', 161.7, 181.7, 2.2, 1.8, 5, 'w'),
    ('bay2', 181.7, 196.7, 1.7, 1.4, 4, 'r'),
    ('bay3', 196.7, 208.7, 1.3, 1.05, 3, 'w'),
    ('bay4', 208.7, 218.7, 1.0, 0.8, 3, 'r'),
]
NEEDLE = (218.7, 236.7)

# LOD: 다리 단면 · 가새 단면 · 가로대 · 가새 짜임(x 이면 칸마다 면당 엇갈린 두 줄, one 이면 한 줄) · 솔리드(멀리서는 속이 찬 각뿔대)
LODS = {
    'detail': dict(leg=6, brace=3, ties=True, braces='x', solid=False, needle=8, thick=1.0),
    'mid': dict(leg=4, brace=3, ties=False, braces='x', solid=False, needle=6, thick=2.4),   # 멀수록 가는 선이 한 픽셀 아래로 사라지니 굵게 키워 거리 감을 맞춘다는 뜻
    'far': dict(leg=4, brace=3, ties=False, braces=None, solid=True, needle=4, thick=1.0),
}


def corners(h, y):
    return np.array([[h, y, h], [-h, y, h], [-h, y, -h], [h, y, -h]], float)


def lerp(a, b, t):
    return a + (b - a) * t


def bay_mesh(spec, cfg):
    name, ya, yb, ha, hb, panels, _ = spec
    parts = []
    if cfg['solid']:
        # 멀리서는 속 찬 각뿔대(적/백 띠가 마디 단위라 색 구분은 유지). 격자는 안 보이는 거리
        top = corners(hb * 0.9, yb); bot = corners(ha * 0.9, ya)
        V = np.vstack([bot, top])
        F = [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]
        ctr = np.array([0, (ya + yb) / 2, 0.0])
        F = S._orient(V, F, lambda c, n: float(np.dot(n, c - np.array([0, c[1], 0]))) > 0)
        return S.merge([(V, F)])
    leg_r = lambda h: (0.07 + 0.045 * h) * cfg['thick']
    for i in range(4):
        p0 = corners(ha, ya)[i]; p1 = corners(hb, yb)[i]
        parts.append(S.beam(p0, p1, leg_r(ha), sides=cfg['leg'], r1=leg_r(hb), twist=math.pi / 4))
    for k in range(panels):
        t0, t1 = k / panels, (k + 1) / panels
        y0, y1 = lerp(ya, yb, t0), lerp(ya, yb, t1)
        h0, h1 = lerp(ha, hb, t0), lerp(ha, hb, t1)
        c0, c1 = corners(h0, y0), corners(h1, y1)
        br = leg_r(h0) * 0.5
        for i in range(4):
            j = (i + 1) % 4
            if cfg['braces'] == 'x':
                parts.append(S.beam(c0[i], c1[j], br, sides=cfg['brace'], caps=False))
                parts.append(S.beam(c0[j], c1[i], br, sides=cfg['brace'], caps=False))
            elif cfg['braces'] == 'one':
                a, b = (i, j) if (k + i) % 2 == 0 else (j, i)
                parts.append(S.beam(c0[a], c1[b], br, sides=cfg['brace'], caps=False))
            if cfg['ties'] and k > 0:
                parts.append(S.beam(c0[i], c0[j], br * 0.9, sides=4, caps=False, twist=math.pi / 4))
    # 마디 위 끝 판: 다리를 묶고 다음 마디가 올라서는 사각 판(두께 0.25m)
    hp = hb + 0.45
    plate = [(hp, hp), (-hp, hp), (-hp, -hp), (hp, -hp)]
    parts.append(S.prism(plate, yb - 0.12, yb + 0.13))
    if ya == Y0:   # 맨 아래 마디는 탑신 위 목(지붕)과 만나는 밑판도 둔다는 뜻
        hp0 = ha + 0.5
        parts.append(S.prism([(hp0, hp0), (-hp0, hp0), (-hp0, -hp0), (hp0, -hp0)], ya - 0.05, ya + 0.2))
    return S.merge(parts)


def needle_mesh(cfg):
    ya, yb = NEEDLE
    n = cfg['needle']
    prof = [(0.34, ya), (0.3, ya + 3), (0.22, ya + 8), (0.15, ya + 13), (0.09, ya + 17), (0.04, yb)]
    parts = [S.lathe(prof, n)]
    # 침 중간 가는 고리 둘(항공 장애등 자리). 확인된 건 아니고 모양 변화를 주는 추정이라는 뜻
    for yy, rr in ((ya + 9.0, 0.28), (ya + 15.0, 0.17)):
        parts.append(S.lathe([(rr, yy), (rr, yy + 0.35)], n))
        parts.append(S.disc(rr, yy + 0.35, n, up=True))
        parts.append(S.disc(rr, yy, n, up=False))
    hp = 0.9
    parts.append(S.prism([(hp, hp), (-hp, hp), (-hp, -hp), (hp, -hp)], ya - 0.05, ya + 0.2) if cfg['needle'] >= 6 else (np.zeros((0, 3)), []))
    return S.merge(parts)


def main():
    opts = K.parse(7)
    K.reset()
    colors = {'r': K.lin(0xcf2f22), 'w': K.lin(0xf0f0ee)}
    files, tris = [], {}
    for lod, cfg in LODS.items():
        obs, cols = {}, {}
        for spec in BAYS:
            obs[spec[0]] = K.make(spec[0], bay_mesh(spec, cfg))
            cols[spec[0]] = colors[spec[6]]
        obs['needle'] = K.make('needle', needle_mesh(cfg))
        cols['needle'] = colors['r']
        t = K.bake(obs, cols, opts['seed'], rays=12 if lod == 'detail' else 6, dist=0.9, floor=0.55, smooth=60.0)
        fn = f'nseoul-mast-{lod}.glb'
        size, per = K.export_lod(obs, opts['out'], fn)
        files.append(fn); tris[lod] = sum(per.values())
        print(f'[nseoul-mast] {lod} 삼각형 {tris[lod]} {per} 파일 {size}B')
        if lod == 'detail' and opts['preview']:
            K.preview(opts, list(obs.values()), dist=110, focus=(0, 0, 186), lens=45, vcol=True,
                      views=[('side', 20, 4), ('side2', 110, 10), ('low', 40, -30), ('top', 20, 60)])
        for o in list(obs.values()):
            if lod != 'detail' or not opts['preview']:
                bpy.data.objects.remove(o, do_unlink=True)
    K.manifest(opts, {
        'id': 'nseoul-mast',
        'files': files,
        'generator': 'tools/blender/nseoul_mast.py',
        'seed': opts['seed'],
        'blender': bpy.app.version_string,
        'tris': tris,
        'units': 'm',
        'axes': '+Y 위 · 원점은 탑신 축과 광장 바닥(y=0) · 마스트는 y 135.7~236.7. 메시 여섯: bay0~bay4(마디, 짝수 적색 · 홀수 백색) · needle(적색 침)',
        'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색을 읽음)',
        'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(기본색 × 정점 AO, 선형 RGB)',
        'use': 'N서울타워 안테나 마스트. 마디마다 LOD 를 걸어 카메라 거리로 상세·중간·단순을 바꾼다 (src/library/structure/tower-broadcast.js)',
        'note': '높이 101m · 마디 5개 · 적백 순서는 확인(도식), 마디 높이 비는 도식 픽셀 비율(±30%), 폭 · 다리 굵기 · 가새 짜임 · 침 고리는 추정. 멀리서는 속 찬 각뿔대(far)',
    })


main()
