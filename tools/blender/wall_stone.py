# 낮은 석축(성곽·돌담)에 쌓는 성돌 블록 3종: 모서리가 닳은 직육면체에 앞면을 정으로 쪼갠 거친 요철을 낸다는 뜻.
# 한 줄로 이어 쌓는 건 자바스크립트(library/structure/wall-stone-dry.js)가 하고, 여기서는 돌 한 장의 모양만 만든다.
# 좌표: 원점 = 돌 밑면 가운데, x 가 벽 길이 방향, y 가 위, +z 가 바깥을 보는 앞면(three 기준). 기본 크기 0.48 x 0.30 x 0.40 m
# 실행: blender -b --python tools/blender/wall_stone.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np
import bpy

from lib import mesh_ops as M
from lib import carve as C
from lib import rng as R
from lib import relief as RL
from lib import nseoul_kit as K

SIZE = (0.48, 0.30, 0.40)   # 기본 크기(가로·높이·깊이)
# 화강암 회색 세 톤(sRGB): 같은 벽에 섞어 쌓았을 때 줄눈이 아니라 돌 하나하나가 읽히게 한다는 뜻
TONES = [0x8d8a84, 0x7f7c77, 0x9a968e]


def grid_box(sx, sy, sz, n):
    """면마다 n x n 칸으로 나눈 닫힌 상자(밑면 포함)라는 뜻. 정점은 합치지 않아서 weld 로 붙인다. 법선은 바깥"""
    V, F = [], []
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    # (축 u, 축 v, 법선 축, 법선 부호) 여섯 면
    faces = [(0, 1, 2, 1), (0, 1, 2, -1), (0, 2, 1, 1), (0, 2, 1, -1), (1, 2, 0, 1), (1, 2, 0, -1)]
    half = [hx, hy, hz]
    for (u, v, w, sg) in faces:
        base = len(V)
        for j in range(n + 1):
            for i in range(n + 1):
                p = [0.0, 0.0, 0.0]
                p[u] = -half[u] + 2 * half[u] * i / n
                p[v] = -half[v] + 2 * half[v] * j / n
                p[w] = sg * half[w]
                V.append(p)
        for j in range(n):
            for i in range(n):
                a = base + j * (n + 1) + i
                f = (a, a + 1, a + n + 2, a + n + 1)
                P = np.array([V[k] for k in f])
                nn = np.cross(P[1] - P[0], P[2] - P[0])
                want = np.zeros(3); want[w] = sg
                F.append(f if float(np.dot(nn, want)) > 0 else f[::-1])
    V = np.array(V)
    V[:, 1] += hy   # 밑면이 y=0 이 되게 올린다는 뜻
    return V, F


def make_block(name, seed, detail):
    rng = np.random.default_rng(seed)
    # 변마다 약간 다른 비율: 돌이 같은 도장으로 찍힌 듯 보이지 않게 한다는 뜻
    sx, sy, sz = SIZE[0] * rng.uniform(0.92, 1.1), SIZE[1] * rng.uniform(0.94, 1.06), SIZE[2] * rng.uniform(0.92, 1.08)
    V, F = grid_box(sx, sy, sz, 2 if detail else 1)
    ob = RL.sheet_object(name, V, F)
    M.weld(ob, 1e-5)
    M.recalc(ob)
    M.bevel(ob, width=0.014 if detail else 0.02, angle_deg=35.0, segments=1)
    M.shade(ob, 38.0)
    if detail:
        P, N = M.verts(ob), M.normals(ob)
        # 앞면(+z, three 좌표라 블렌더에서는 -y)이 가장 거칠고 옆면은 덜, 위면은 닳아 매끈하다는 뜻
        nz = -N[:, 1]
        weight = np.clip(0.25 + 0.75 * np.clip(nz, 0, 1) + 0.15 * (np.abs(N[:, 0]) > 0.6), 0, 1)
        P = C.facet_cuts(P, N, rng, count=9, radius=(0.07, 0.15), depth=(0.012, 0.03), weight=weight, jitter=0.45)
        P = C.noise_displace(P, N, seed + 3, amp=0.014, freq=11.0, octaves=2, weight=weight)
        P = C.noise_displace(P, N, seed + 9, amp=0.006, freq=40.0, octaves=1, weight=weight)
        M.set_verts(ob, P)
        M.shade(ob, 40.0)
    return ob


def main():
    opts = K.parse(7)
    K.reset()
    files, tris = [], {}
    base_seed = opts['seed']
    for lod, detail in (('detail', True), ('mid', False)):
        obs = {}
        for k in range(3):
            ob = make_block(f'blk{k}', base_seed * 31 + k, detail)
            tone = K.lin(TONES[k])
            # 위쪽이 약간 밝고 아래가 어둡다(빗물·이끼 때)는 뜻
            def tone_fn(V, tone=tone):
                t = np.clip(V[:, 2] / 0.3, 0, 1)   # 블렌더 z 가 위
                return tone[None, :] * (0.86 + 0.24 * t)[:, None]
            M.vertex_ao(ob, rays=18 if detail else 8, dist=0.09, seed=base_seed + k, tone=tone_fn, floor=0.45)
            M.box_uv(ob, 1.0)
            obs[f'blk{k}'] = ob
        fn = f'wall-stone-{lod}.glb'
        size, per = K.export_lod(obs, opts['out'], fn)
        files.append(fn)
        tris[lod] = max(per.values())
        print(f'[wall-stone] {lod} 블록 삼각형 {per} 파일 {size}B')
        if lod == 'detail' and opts['preview']:
            # 세 돌을 나란히 놓고 본다는 뜻(미리보기 전용 이동)
            for i, ob in enumerate(obs.values()):
                ob.location.x = (i - 1) * 0.6
            K.preview(opts, list(obs.values()), dist=1.6, focus=(0, 0, 0.15), lens=50, vcol=True,
                      views=[('front', 0, 12), ('right', 60, 25), ('top', 20, 60), ('low', 200, 15)])
        for o in list(obs.values()):
            if lod != 'detail' or not opts['preview']:
                bpy.data.objects.remove(o, do_unlink=True)
    K.manifest(opts, {
        'id': 'wall-stone',
        'files': files,
        'generator': 'tools/blender/wall_stone.py',
        'seed': base_seed,
        'blender': bpy.app.version_string,
        'tris': tris,
        'units': 'm',
        'axes': '+Y 위 · 원점은 돌 밑면 가운데 · x 가 벽 길이 방향 · +z 가 바깥 앞면 · 기본 0.48 x 0.30 x 0.40 m. 메시 셋: blk0 blk1 blk2(비율 · 요철 · 회색 톤이 다른 세 장)',
        'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색을 읽음)',
        'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(기본색 × 정점 AO, 선형 RGB)',
        'use': '낮은 석축·돌담 한 장 (library/structure/wall-stone-dry.js 가 줄 쌓기로 인스턴싱). 상세 · 중간 두 단계',
        'note': '크기와 돌 톤은 N서울타워 로드뷰(팔각정 뒤 한양도성 낮은 석축)에서 어림한 추정. 앞면 쪼갠 면은 정 자국 흉내(facet_cuts + 노이즈)',
    })


main()
