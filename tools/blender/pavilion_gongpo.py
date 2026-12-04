# 정자 공포(주두 + 초익공 + 이익공 한 벌)와 화반(창방 위 장식 판)을 빚는다는 뜻. 남산 팔각정 로드뷰에서 보이는 익공식 짜임 기반(식별은 약한 추정)
# 실행: blender -b --python tools/blender/pavilion_gongpo.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
# 좌표는 three 기준으로 내보낸다: +Y 위 · 바깥 +Z · 원점은 기둥 윗면 가운데(공포), 화반은 아랫면 가운데
# (블렌더에서는 Z 위 · 바깥이 -Y 라서 아래 코드의 s 는 바깥으로 나간 거리를 -Y 로 옮긴 것이다)
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy
import numpy as np

from lib import mesh_ops as M
from lib.sweep import sweep as sweep_tube
from lib.paint import srgb_to_linear, write_color, paint_faces_with_ao
from lib.export_glb import export_glb, update_manifest
from lib.preview import render_views
from lib.relief import join_objects

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
C_TEAL, C_RED, C_PALE, C_BLUE, C_DK = 0x2f7d68, 0xa8402a, 0xd5d0bd, 0x24527a, 0x16302b


def parse():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'seed': 7, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True, 'size': 640}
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


def mk(name, V, F):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in np.asarray(V, float)], [], [tuple(f) for f in F])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    M.recalc(ob)
    return ob


def chaikin(P, iters=2):
    """닫힌 윤곽의 모서리를 둥글게 깎아 부드러운 곡선으로 만든다는 뜻"""
    P = np.asarray(P, float)
    for _ in range(iters):
        Q = []
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            Q.append(0.75 * a + 0.25 * b)
            Q.append(0.25 * a + 0.75 * b)
        P = np.array(Q)
    return P


def extrude(poly, thick, x0=0.0):
    """(s, z) 닫힌 윤곽을 x 방향으로 thick 만큼 밀어 닫힌 덩이로 만든다는 뜻. s 는 바깥 거리라 블렌더 -Y 로 옮긴다"""
    P = np.asarray(poly, float)
    n = len(P)
    h = thick / 2
    V = np.vstack([np.stack([np.full(n, x0 - h), -P[:, 0], P[:, 1]], 1), np.stack([np.full(n, x0 + h), -P[:, 0], P[:, 1]], 1)])
    F = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        F.append((i, j, n + j, n + i))
    return V, F


def rect_ring(a, b, z, e, n=24):
    """가로 반폭 a · 앞뒤 반깊이 b 의 둥근 네모 단면 한 줄이라는 뜻(e 가 클수록 각진다)"""
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    c, s = np.cos(t), np.sin(t)
    p = 2.0 / e
    return np.stack([a * np.sign(c) * np.abs(c) ** p, b * np.sign(s) * np.abs(s) ** p, np.full(n, z)], 1)


def loft_closed(rings):
    V = np.vstack(rings)
    n = len(rings[0])
    F = []
    for r in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            F.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    F.append(tuple(range(n - 1, -1, -1)))
    F.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return V, F


def dudu():
    """주두: 기둥 머리 위 굽받이(아래 굽 · 잘록한 허리 · 위로 벌어진 그릇) 한 덩이"""
    prof = [(0.150, 0.000), (0.168, 0.012), (0.176, 0.050), (0.150, 0.082), (0.158, 0.100), (0.198, 0.128), (0.218, 0.165), (0.214, 0.178)]
    rings = [rect_ring(a, a * 1.0, z, 3.4) for a, z in prof]
    return loft_closed(rings)


def arm(z0, reach, rise, thick, height, back=0.36):
    """익공 한 장: 안쪽(보 쪽)으로 back, 바깥으로 reach 까지 뻗고 끝이 봉황 머리처럼 치켜 올라가는 옆모습을 x 로 민다는 뜻.
    아랫면은 끝에서 완만하게 올라가 부리가 되고, 윗면은 부리 뒤에서 한 번 움푹 파였다가(목) 몸통 높이로 돌아온다"""
    H = height
    r = reach
    pts = [
        (-back, 0.0), (r * 0.50, 0.0), (r * 0.72, 0.004), (r * 0.86, 0.035), (r * 0.95, 0.10), (r * 1.0, 0.10 + rise * 0.55),
        (r * 0.995, 0.10 + rise * 0.92), (r * 0.955, 0.10 + rise * 1.0), (r * 0.915, 0.095 + rise * 0.88),   # 부리 윗면
        (r * 0.885, 0.07 + rise * 0.55), (r * 0.84, H * 0.62), (r * 0.75, H * 0.80), (r * 0.62, H * 0.97), (r * 0.5, H), (-back, H),
    ]
    P = chaikin(pts, 1)
    V, F = extrude(P, thick)
    V[:, 2] += z0
    return V, F


def soro(x, s, z0, w=0.12, h=0.075):
    """소로: 익공 사이에 끼는 작은 받침 네모"""
    rings = [rect_ring(w * 0.5, w * 0.5, 0.0, 4.0, 12), rect_ring(w * 0.55, w * 0.55, h * 0.4, 4.0, 12), rect_ring(w * 0.62, w * 0.62, h, 4.0, 12)]
    V, F = loft_closed(rings)
    V = V + np.array([x, -s, z0])
    return V, F


def gongpo(seed, lod):
    """공포 한 벌. lod 0 은 상세, 1 은 중간, 2 는 단순. 주두 위에 초익공 · 이익공이 겹쳐 앉는다"""
    parts = []
    Vd, Fd = dudu()
    parts.append(('dudu', mk('dudu', Vd, Fd)))
    z1 = 0.178
    Va, Fa = arm(z1, 0.72, 0.15, 0.12, 0.20)
    parts.append(('ik1', mk('ik1', Va, Fa)))
    z2 = z1 + 0.20
    Vb, Fb = arm(z2, 1.02, 0.19, 0.12, 0.24)
    parts.append(('ik2', mk('ik2', Vb, Fb)))
    # 소로 둘: 초익공 끝 위(이익공 밑을 받치는 자리) 좌우에 하나씩이라는 뜻
    if lod <= 1:
        Vs, Fs = soro(0.0, 0.60, z1 + 0.125, 0.09, 0.07)
        parts.append(('soro', mk('soro', Vs, Fs)))
    obs = join_objects([p[1] for p in parts], f'gongpo_{lod}')
    if lod == 0:
        M.bevel(obs, 0.006, 30.0, 2)
    else:
        M.bevel(obs, 0.01, 30.0, 1)
    return obs


def hwaban(seed, lod):
    """화반: 창방 위 두 기둥 사이에 서는 장식 판. 병 모양 윤곽에 연꽃 한 송이와 당초 두 줄기가 도드라진다는 뜻. s 대신 x 가 폭이라 (x, z) 윤곽을 y 로 민다"""
    w, hh, th = 0.5, 0.40, 0.085
    out = [(-0.25, 0.0), (0.25, 0.0), (0.255, 0.05), (0.2, 0.13), (0.14, 0.2), (0.15, 0.27), (0.23, 0.33), (0.25, 0.40), (-0.25, 0.40), (-0.23, 0.33), (-0.15, 0.27), (-0.14, 0.2), (-0.2, 0.13), (-0.255, 0.05)]
    P = chaikin(out, 2)
    n = len(P)
    h = th / 2
    V = np.vstack([np.stack([P[:, 0], np.full(n, h), P[:, 1]], 1), np.stack([P[:, 0], np.full(n, -h), P[:, 1]], 1)])
    F = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        F.append((i, n + i, n + j, j))
    parts = [mk('board', V, F)]
    if lod == 0:
        # 연꽃 한 송이: 가운데 꽃술과 여덟 장 꽃잎. 판 앞면(-y 쪽이 바깥)에 솟는다
        cx, cz = 0.0, 0.2
        for k in range(8):
            a = (k + 0.5) / 8 * 2 * math.pi
            d = np.array([math.cos(a), math.sin(a)])
            path = [(cx + d[0] * 0.02, -h - 0.002, cz + d[1] * 0.02), (cx + d[0] * 0.07, -h - 0.02, cz + d[1] * 0.07), (cx + d[0] * 0.115, -h - 0.014, cz + d[1] * 0.115)]
            V2, F2 = sweep_tube(path, [0.022, 0.03, 0.006], [0.012, 0.016, 0.004], up=(0, 1, 0), sides=7, per=3)
            parts.append(mk(f'petal{k}', V2, F2))
        V3, F3 = sweep_tube([(cx, -h, cz), (cx, -h - 0.035, cz)], [0.024, 0.02], [0.024, 0.02], up=(0, 0, 1), sides=10, per=2)
        parts.append(mk('bud', V3, F3))
        # 당초: 꽃에서 좌우로 말려 올라가는 줄기 두 가닥(윗끝은 소용돌이)
        for sx in (-1, 1):
            t = np.linspace(0, 1, 7)
            pth = []
            for u in t:
                r = 0.1 + 0.05 * u
                a = sx * (0.2 + 4.1 * u)
                pth.append((cx + sx * (0.1 + 0.05 * math.sin(u * 3.0)) + math.cos(a) * 0.045 * u, -h - 0.012, 0.075 + 0.36 * u * 0.55 + math.sin(a) * 0.04 * u))
            V4, F4 = sweep_tube(pth, 0.011, 0.011, up=(0, 1, 0), sides=6, per=3)
            parts.append(mk(f'scroll{sx}', V4, F4))
    ob = join_objects(parts, f'hwaban_{lod}') if len(parts) > 1 else parts[0]
    M.bevel(ob, 0.004 if lod == 0 else 0.008, 30.0, 1)
    return ob


def bracket_color(P, ob_kind):
    """위치로 단청 색을 정한다는 뜻(선형 RGB). 공포는 청록 몸통에 끝(봉황 머리)을 붉게, 주두는 짙은 청색, 판 가장자리는 연한 띠"""
    lin = srgb_to_linear
    col = np.tile(lin(C_TEAL), (len(P), 1))
    if ob_kind == 'gongpo':
        s = -P[:, 1]
        z = P[:, 2]
        col[z < 0.178] = lin(C_BLUE)
        tip = (s > 0.52) & (z >= 0.178)
        col[tip] = lin(C_RED)
        # 소로 · 익공 윗·아랫면 가장자리를 연한 띠로(z 가 층 경계 근처인 곳)
        edge = (np.abs(z - 0.178) < 0.012) | (np.abs(z - 0.378) < 0.012) | (np.abs(z - 0.618) < 0.012)
        col[edge & ~tip] = lin(C_PALE)
    else:
        col[:] = lin(C_RED)
        col[P[:, 1] < -0.04] = lin(C_TEAL)   # 앞면에 솟은 꽃과 줄기는 청록, 판 바탕은 붉게
    return col


def finish(ob, seed, kind, dist, rays):
    M.shade(ob, 38.0)
    M.box_uv(ob, 1.0)
    paint_faces_with_ao(ob, lambda P: bracket_color(P, kind), rays=rays, dist=dist, seed=seed, ao_floor=0.35)


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    seed = opts['seed']
    G = {'detail': gongpo(seed, 0)}
    Hh = {'detail': hwaban(seed, 0)}
    G['mid'] = gongpo(seed, 1)
    G['far'] = gongpo(seed, 2)
    Hh['mid'] = hwaban(seed, 1)
    for tag, ob in list(G.items()):
        if tag == 'mid':
            M.decimate(ob, 900)
        elif tag == 'far':
            M.decimate(ob, 200)
        finish(ob, seed, 'gongpo', 0.07, 28 if tag == 'detail' else 16)
    for tag, ob in list(Hh.items()):
        finish(ob, seed, 'hwaban', 0.04, 28 if tag == 'detail' else 14)
    tris = {'gongpo': {k: M.tris(o) for k, o in G.items()}, 'hwaban': {k: M.tris(o) for k, o in Hh.items()}}
    print('[pavilion-gongpo] 삼각형', tris)
    files = {'gongpo': [], 'hwaban': []}
    for stem, D in (('gongpo', G), ('hwaban', Hh)):
        for k, ob in D.items():
            fn = f'pavilion-{stem}-{k}.glb'
            print(fn, export_glb(ob, os.path.join(opts['out'], fn)))
            files[stem].append(fn)
    if opts['preview']:
        G['detail'].location = (-0.5, 0, 0)
        Hh['detail'].location = (0.5, -0.0, 0.05)
        render_views([G['detail'], Hh['detail']], opts['preview'], views=[('side', 90, 2), ('q', 52, 22), ('front', 0, 6), ('under', 70, -25)], size=opts['size'], dist=3.2, lens=60, vcol=True, focus=(0.0, -0.1, 0.3))
    if opts['manifest']:
        base = {
            'generator': 'tools/blender/pavilion_gongpo.py', 'seed': seed, 'blender': bpy.app.version_string, 'units': 'm',
            'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색만 읽음)',
            'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(칠한 색 × 정점 AO, 선형 RGB)',
        }
        update_manifest(os.path.join(opts['out'], 'manifest.json'), {
            **base, 'id': 'pavilion-gongpo', 'files': files['gongpo'], 'tris': tris['gongpo'],
            'axes': '+Y 위 · 바깥 +Z · 원점은 기둥 윗면 가운데. 주두 폭 0.44 · 초익공 바깥 0.70 · 이익공 바깥 1.00 · 높이 약 0.70m (m)',
            'use': '정자 기둥 위 공포 8벌(InstancedMesh, 상세 12m 안 · 중간 35m 안 · 그 밖 단순)',
            'note': '익공식(이익공) 짜임은 남산 팔각정 로드뷰(2014)의 눈대중 해석이고 실측·도면 아님. 봉황 머리 곡선 · 소로 위치 · 단청 색 구획은 추정. 재질은 three 에서 입힘',
        })
        update_manifest(os.path.join(opts['out'], 'manifest.json'), {
            **base, 'id': 'pavilion-hwaban', 'files': files['hwaban'], 'tris': tris['hwaban'],
            'axes': '+Y 위 · 앞(바깥) +Z · 원점은 아랫면 가운데 · 폭 0.5 높이 0.4 두께 0.085 (m)',
            'use': '정자 창방 위 칸마다 한 장씩, 8장(상세 12m 안 · 그 밖 중간 판)',
            'note': '병 모양 윤곽 · 연꽃 한 송이 · 당초 두 줄기는 로드뷰에서 읽힌 구성을 단순화한 추정이다',
        })


main()
