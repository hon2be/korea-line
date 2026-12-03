# 용마루·내림마루·추녀마루 적새 한 마디(길이 0.32m): 착고 · 흰 양성바름 세 단 · 덮개 기와를 단면 스윕으로 빚어 길이 방향 이음 홈까지 만든다는 뜻
# three 쪽은 이 한 마디를 마루 곡선(경로)을 따라 휘어 이어 붙인다(굽힘 모디파이어와 같은 일). 그래서 원점은 단면 가운데 · 기와 면 위, 길이는 +z 0~0.32
# 실행: blender -b --python tools/blender/ridgecap.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy
import numpy as np

from lib import mesh_ops as M
from lib import relief as RL
from lib.paint import srgb_to_linear, write_color
from lib.export_glb import export_glb_multi, update_manifest
from lib.preview import render_views

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
L = 0.32   # 덮개 기와 한 장 길이(= 한 마디). roof-mat 의 옛 이음 홈 주기와 같다는 뜻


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


def loft(rings, closed=True):
    """링(점열) 목록을 이어 관을 만든다는 뜻. 링마다 점 수가 같아야 하고 closed 면 마지막 점이 첫 점으로 돌아온다. 면 감기는 나중에 orient 로 맞춘다"""
    V = np.vstack(rings)
    n = len(rings[0])
    F = []
    for r in range(len(rings) - 1):
        for i in range(n if closed else n - 1):
            i2 = (i + 1) % n
            F.append((r * n + i, r * n + i2, (r + 1) * n + i2, (r + 1) * n + i))
    return V, F


def super_ring(a, b, yc, e, n, z, k=1.0, wob=0.0, ph=0.0, seed=0):
    """가로 반폭 a · 세로 반높이 b 의 둥근 네모(초타원) 단면. k 는 크기 배율, wob 은 흙손 자국 같은 출렁임이라는 뜻"""
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    c, s = np.cos(t), np.sin(t)
    p = 2.0 / e
    x = a * np.sign(c) * np.abs(c) ** p
    y = b * np.sign(s) * np.abs(s) ** p
    # 양성바름은 손으로 바르는 거라 길이 방향으로 부풀었다 꺼진다(주기가 한 마디라 이웃 마디와 이어진다는 뜻)
    w = 1.0 + wob * np.cos(2 * math.pi * z / L + ph + 2 * t) + 0.5 * wob * np.cos(4 * math.pi * z / L + 3 * t + seed)
    return np.stack([x * k * w, yc + y * k * w, np.full(n, z)], 1)


def pieces(seed):
    """적새 한 마디를 조각(착고 · 흰 단 셋 · 덮개 기와)으로 만든다는 뜻. 반환: {이름: (정점, 면, 중심 y)}"""
    out = {}
    zs_body = [0.0, 0.012, 0.05, 0.16, 0.27, 0.308, L]
    ks_body = [0.984, 0.984, 1.0, 1.012, 1.0, 0.984, 0.984]   # 마디 끝은 한 단 들어가 이음 홈이 된다는 뜻
    # 착고: 맨 아래 어두운 기와 단
    rings = [super_ring(0.54, 0.12, 0.0, 3.4, 22, z, k, wob=0.004, ph=0.7, seed=seed) for z, k in zip(zs_body, ks_body)]
    out['base'] = (*loft(rings), 0.0)
    # 흰 양성바름 세 단: 위로 갈수록 좁아지고 단마다 불룩하다
    for i, (yc, a, b) in enumerate(((0.155, 0.495, 0.088), (0.305, 0.445, 0.088), (0.455, 0.395, 0.088))):
        rings = [super_ring(a, b, yc, 3.0, 20, z, k, wob=0.011, ph=0.9 * i, seed=seed + i) for z, k in zip(zs_body, ks_body)]
        out[f'white{i}'] = (*loft(rings), yc)
    # 덮개 기와: 반타원 단면, 뒤쪽이 가늘고 앞쪽 끝에 두툼한 테(미구)가 둘러 다음 장 가는 쪽이 들어간다는 뜻
    zs = [0.0, 0.1, 0.22, 0.285, 0.31, L, L + 0.0004]
    ks = [0.93, 0.945, 0.97, 0.99, 1.03, 1.03, 0.93]
    t = np.linspace(0, math.pi, 17)
    rings = []
    for z, k in zip(zs, ks):
        rings.append(np.stack([0.31 * k * np.cos(t), 0.50 + 0.30 * k * np.sin(t) ** 0.92, np.full(len(t), z)], 1))
    out['cap'] = (*loft(rings, closed=False), 0.50)
    return out


def make_obj(name, V, F, yc):
    """조각 하나를 오브젝트로 만들고 감기를 바깥으로 맞춘다는 뜻(단면 가운데 (0, yc) 에서 멀어지는 쪽이 바깥)"""
    F = RL.orient_faces(V, F, lambda c, n: n[0] * c[0] + n[1] * (c[1] - yc) > 0)
    return RL.sheet_object(name, V, F)


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    P = pieces(opts['seed'])
    obs = {k: make_obj(k, *v) for k, v in P.items()}
    for ob in obs.values():
        M.shade(ob, 50.0)
    # 한 마디를 둘로 나눠 담는다는 뜻: 어두운 기와(착고 + 덮개)와 흰 양성바름(세 단). 재질이 다르다
    counts = {k: len(o.data.vertices) for k, o in obs.items()}
    order = ['base', 'cap', 'white0', 'white1', 'white2']
    # AO 는 전부 합친 임시 복제본으로 잰다(단끼리 맞닿는 골이 어두워지게)
    dups = []
    for k in order:
        d = obs[k].copy(); d.data = obs[k].data.copy(); bpy.context.scene.collection.objects.link(d); dups.append(d)
    joined = RL.join_objects(dups, 'ao_tmp')
    M.shade(joined, 50.0)
    from lib.mesh_ops import vertex_ao
    ao = vertex_ao(joined, rays=40, dist=0.06, seed=opts['seed'])
    bpy.data.objects.remove(joined, do_unlink=True)
    pos = 0
    aoOf = {}
    for k in order:
        aoOf[k] = ao[pos:pos + counts[k]]
        pos += counts[k]
    dark_c, cap_c = srgb_to_linear(0x383c42), srgb_to_linear(0x40444a)
    for k in order:
        a = 0.3 + 0.7 * aoOf[k]
        base = {'base': dark_c, 'cap': cap_c}.get(k, np.array([1.0, 1.0, 1.0]))
        write_color(obs[k], base[None, :] * a[:, None])
    for ob in obs.values():
        M.box_uv(ob, 1.0)
    dark = RL.join_objects([obs['base'], obs['cap']], 'dark')
    white = RL.join_objects([obs['white0'], obs['white1'], obs['white2']], 'white')
    tris = {'detail': M.tris(dark) + M.tris(white)}
    print('[ridgecap] 삼각형', tris, {'dark': M.tris(dark), 'white': M.tris(white)})
    fn = 'ridgecap-detail.glb'
    size = export_glb_multi([dark, white], os.path.join(opts['out'], fn))
    print('[ridgecap] 파일 크기', size)
    if opts['preview']:
        # 이어 붙인 모습을 보려고 네 마디를 한 줄로 복제한다는 뜻(미리보기 전용)
        copies = []
        for i in range(4):
            for src in (dark, white):
                d = src.copy(); d.data = src.data.copy(); bpy.context.scene.collection.objects.link(d)
                d.location = (0, -i * L, 0)   # three z → 블렌더 -y
                copies.append(d)
        render_views(copies, opts['preview'], views=opts.get('views') or [('front', 20, 12), ('side', 70, 14), ('top', 35, 55), ('low', 150, -12)], size=opts.get('size', 700), dist=1.7, lens=45, cavity=True)
    if opts['manifest']:
        update_manifest(os.path.join(opts['out'], 'manifest.json'), {
            'id': 'ridgecap',
            'files': [fn],
            'generator': 'tools/blender/ridgecap.py',
            'seed': opts['seed'],
            'blender': bpy.app.version_string,
            'tris': tris,
            'units': 'm',
            'axes': '+Y 위 · 길이 +Z 0~0.32 (한 마디) · 원점은 단면 가운데 · 기와 면 위. 메시 둘: dark(착고 + 덮개 기와) · white(양성바름 세 단)',
            'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색만 읽음)',
            'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(기본색 × 정점 AO, 선형 RGB)',
            'use': '용마루·내림마루·추녀마루 적새를 마루 곡선을 따라 휘어 이은 것 (마루 8m 안 상세, 그 밖은 코드 스윕 단면). 한 마디를 JS 에서 경로에 맞춰 굽혀 이어 붙임',
            'note': '단면 치수는 옛 코드(roof-ridge.js courses)와 같다. 양성바름 출렁임 · 이음 홈 깊이 · 덮개 기와 미구는 추정(근정전 실측 아님). 재질은 three 에서 입힘',
        })


main()
