# 처마 끝 막새 한 쌍: 수막새(연화문 원판 + 수키와 몸통) + 암막새(당초문 앞치마 판)를 양각 격자로 깎고 감량해 LOD 로 내보낸다는 뜻
# 실행: blender -b --python tools/blender/makse.py -- --seed 7 --out assets/models [--preview refs/probe/x.png]
# 좌표는 three 기준으로 적고(x 옆 · y 위 · z 바깥, 원점 = 수막새 몸통 가운데 · 기와 면 위), 블렌더로 넘길 때 t2b 로 바꾼다는 뜻
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy
import numpy as np

from lib import rng as R
from lib import mesh_ops as M
from lib import relief as RL
from lib.relief import sstep, bump
from lib.paint import paint_with_ao
from lib.export_glb import export_glb, update_manifest
from lib.preview import render_views

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
LOD_TRIS = {'detail': 3300, 'mid': 650, 'far': 160}   # 쌍(수막새 + 암막새) 한 벌의 목표 삼각형 수. far 보다 더 먼 곳(45m 밖)은 코드 단순형 20삼각형을 그대로 쓴다는 뜻
PW = 0.34   # 암키와 한 장 폭(= 수키와 줄 간격). roof-tiles.js 의 PW 와 같다는 뜻
R_DISC, CY = 0.088, 0.058   # 수막새 원판 반지름과 중심 높이 (옛 코드와 같은 자리)


def parse():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'seed': 7, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True}
    i = 0
    while i < len(a):
        k = a[i]
        if k == '--seed': o['seed'] = int(a[i + 1]); i += 1
        elif k == '--out': o['out'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--preview': o['preview'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--views':
            o['views'] = [(f'v{n}', float(v.split(',')[0]), float(v.split(',')[1])) for n, v in enumerate(a[i + 1].split(';'))]; i += 1
        elif k == '--size': o['size'] = int(a[i + 1]); i += 1
        elif k == '--no-manifest': o['manifest'] = False
        elif k == '--hi': o['hi'] = True   # 감량 전 고해상을 미리보기만 한다는 뜻
        i += 1
    return o


# ---------- 수막새 원판: 연주문 고리 · 연꽃잎 여덟 장 · 간엽 · 자방과 연자 ----------
def su_height(rho, th, seed):
    r = rho * R_DISC
    h = np.full_like(rho, 0.007)
    # 주연부: 가장자리 두툼한 띠. 안쪽은 계단으로 내려서고 바깥 모서리는 둥글게 눕는다
    rim = sstep(0.775, 0.805, rho)
    h = h + rim * 0.0125
    h = h - sstep(0.94, 1.0, rho) * 0.0085 * rim
    # 연주문: 띠 위에 구슬 스무 개
    NB = 20
    a = ((th * NB / (2 * math.pi)) % 1.0) - 0.5
    d = np.hypot(r - 0.0745, a * 2 * math.pi / NB * r)
    h = h + 0.0042 * (0.5 + 0.5 * np.cos(np.pi * np.clip(d / 0.0060, 0, 1)))
    # 연판: 뾰족한 잎 여덟 장. 가운데 줄(잎맥)이 오목하다
    inner = 1.0 - rim
    ang = ((th * 8 / (2 * math.pi)) % 1.0) - 0.5
    dper = ang * 2 * math.pi / 8 * r
    s = np.clip((r - 0.0285) / (0.0405), -0.5, 1.5)
    ok = (s > 0) & (s < 1)
    W = 0.0215 * np.where(ok, np.sin(np.pi * np.clip(s, 0, 1) ** 0.78) ** 0.85, 0)
    u = np.where(W > 1e-5, dper / np.maximum(W, 1e-5), 9.0)
    petal = np.clip(1 - u * u, 0, 1) ** 1.4 * ok * sstep(0.0, 0.14, s) * (1 - 0.55 * sstep(0.86, 1.0, s))
    h = h + inner * (0.0105 * petal * (1.0 - 0.3 * np.clip(s, 0, 1)))
    h = h - inner * (0.0026 * np.exp(-(dper / 0.0017) ** 2) * ok * sstep(0.1, 0.3, s))
    h = h - inner * (0.0030 * (1 - petal) * sstep(0.3, 0.34, rho) * (1 - sstep(0.74, 0.78, rho)))   # 잎 사이는 한 단 낮다
    # 간엽: 연판 사이 작은 뾰족잎
    a2 = (((th * 8 / (2 * math.pi)) + 0.5) % 1.0) - 0.5
    d2 = a2 * 2 * math.pi / 8 * r
    s2 = np.clip((r - 0.040) / 0.028, -0.5, 1.5)
    ok2 = (s2 > 0) & (s2 < 1)
    W2 = 0.0075 * np.where(ok2, np.sin(np.pi * np.clip(s2, 0, 1) ** 0.8), 0)
    u2 = np.where(W2 > 1e-5, d2 / np.maximum(W2, 1e-5), 9.0)
    h = h + inner * 0.0058 * np.clip(1 - u2 * u2, 0, 1) ** 1.4 * ok2 * sstep(0.0, 0.2, s2)
    # 자방: 둘레 벽 + 안쪽 우묵한 바닥 + 연자(가운데 1 + 둘레 6)
    wall = bump(r - 0.0235, 0.0045, 1.6)
    h = h + inner * 0.0095 * wall * (rho < 0.34)
    h = h - inner * 0.0035 * (r < 0.0200)
    sd = np.minimum(np.hypot(r * np.cos(th), r * np.sin(th)), 9)
    seeds = 0.0066 * (0.5 + 0.5 * np.cos(np.pi * np.clip(sd / 0.0062, 0, 1)))
    for k in range(6):
        ca = k * math.pi / 3 + 0.2
        dd = np.hypot(r * np.cos(th) - 0.0128 * math.cos(ca), r * np.sin(th) - 0.0128 * math.sin(ca))
        seeds = np.maximum(seeds, 0.0058 * (0.5 + 0.5 * np.cos(np.pi * np.clip(dd / 0.0050, 0, 1))))
    h = h + inner * seeds * (r < 0.0225)
    # 손으로 빚은 흔들림(흙 표면의 잔 요철)
    h = h + (np.sin(r * 410 + seed) * np.sin(th * 7 + r * 90) * 0.00025 + np.sin(th * 31 + seed * 1.7) * np.sin(r * 233) * 0.00018)
    return h


def su_disc_sheet(seed, nr=70, ns=192):
    """수막새 원판 앞면 한 장(열린 판)과 가장자리 정점 번호. 앞면이 +z 라는 뜻"""
    V, F = RL.polar_sheet(R_DISC, nr, ns, lambda rho, th: su_height(rho, th, seed))
    V = np.array(V)
    V[:, 1] += CY
    F = RL.orient_faces(V, F, lambda c, n: n[2] > 0)
    return V, F


def su_body(n=10, rings=((-0.22, 0.86), (-0.01, 1.0))):
    """엎어 놓은 반타원 관(수키와 몸통). 뒤쪽이 가늘어 윗줄 수키와 속으로 들어간다는 뜻. 닫힌 덩이"""
    a = np.linspace(0, math.pi, n + 1)
    prof = np.stack([np.cos(a), np.sin(a)], 1)
    Vb = np.array([(c * 0.088 * k_, 0.004 + s_ * 0.118 * k_, z) for z, k_ in rings for c, s_ in prof])
    m = n + 1
    Fb = []
    for r_ in range(len(rings) - 1):
        for i in range(m):
            i2 = (i + 1) % m
            Fb.append((r_ * m + i, r_ * m + i2, (r_ + 1) * m + i2, (r_ + 1) * m + i))
    for r_, flip in ((0, True), (len(rings) - 1, False)):
        c = len(Vb)
        Vb = np.vstack([Vb, np.mean(Vb[r_ * m:(r_ + 1) * m], axis=0)])
        for i in range(m):
            i2 = (i + 1) % m
            Fb.append((c, r_ * m + i2, r_ * m + i) if flip else (c, r_ * m + i, r_ * m + i2))
    return Vb, Fb


# ---------- 암막새: 곡면 판 + 앞치마(당초문 양각) ----------
def am_drop(u):
    return 0.075 * (1 - np.abs(u) ** 1.5) + 0.02


def vine_polys():
    """한쪽(오른쪽) 당초 덩굴 폴리라인 목록 (X 옆, D 위 가장자리에서 내려간 깊이) 이라는 뜻. 줄기 하나 + 말린 덩굴 셋"""
    t = np.linspace(0, 1, 60)
    X = 0.016 + 0.125 * t
    D = 0.5 * am_drop(X / 0.162) + 0.011 * np.sin(2 * math.pi * 1.5 * t + 0.4)
    stem = np.stack([X, D], 1)
    polys = [stem]
    for tc, sg in ((0.24, -1), (0.55, 1), (0.84, -1)):
        i = int(tc * 59)
        cx, cd = X[i], D[i]
        rr = 0.0145
        ph = np.linspace(0, 1, 36)
        ang = (math.pi / 2 if sg < 0 else -math.pi / 2) + sg * ph * 2 * math.pi * 1.25 * -1
        rad = rr * (1 - 0.8 * ph)
        spiral = np.stack([cx + 0.002 + np.cos(ang) * rad, cd + sg * 0.013 + np.sin(ang) * rad], 1)
        polys.append(np.vstack([[cx, cd], spiral]))
    return polys


def am_plate(x0, nu=15, nz=3):
    """암막새 윗판: 가장자리가 올라온 얕은 홈통 판(두께 12mm, 닫힌 덩이)"""
    w = PW - 0.016
    uu = np.linspace(-1, 1, nu)
    zz = np.linspace(-0.22, 0.0, nz)
    G = np.zeros((len(uu), len(zz), 3))
    for j, z in enumerate(zz):
        G[:, j, 0] = x0 + uu * w / 2
        G[:, j, 1] = 0.026 * uu ** 2 + 0.012
        G[:, j, 2] = z
    Gb = G.copy(); Gb[:, :, 1] -= 0.012
    return RL.rect_shell(G, Gb)


def am_apron_sheet(seed, x0, nu=220, nv=70):
    """암막새 앞치마 앞면 한 장(열린 판). 가운데가 가장 길게 늘어진 삼각 끝이고, 가장자리 띠 · 당초 덩굴 · 가운데 꽃봉오리가 양각이라는 뜻"""
    w = PW - 0.016
    u = np.linspace(-1, 1, nu)
    v = np.linspace(0, 1, nv)
    UU, VV = np.meshgrid(u, v, indexing='ij')
    drop = am_drop(UU)
    X = UU * w / 2
    D = VV * drop
    ytop = 0.026 * UU ** 2 + 0.012
    P2 = np.stack([np.abs(X).ravel(), D.ravel()], 1)
    h = np.zeros(UU.shape)
    # 가장자리 띠(아래 변과 옆 변)
    dmin = np.minimum((1 - VV) * drop * 0.85, (1 - np.abs(UU)) * w / 2)
    h += 0.0052 * sstep(0.0, 0.0035, dmin) * (1 - sstep(0.0085, 0.0125, dmin))
    # 덩굴: 줄기 + 말린 덩굴 셋. 줄기 끝으로 갈수록 가늘다
    vine = np.zeros(UU.size)
    for poly in vine_polys():
        d, pos = RL.closest_on_poly(P2, poly)
        wv = 0.0052 * (1 - 0.5 * pos)
        vine = np.maximum(vine, 0.0042 * bump(d, wv, 1.5))
    h += vine.reshape(UU.shape) * sstep(0.005, 0.012, dmin)
    # 가운데 꽃봉오리: 세 잎 (가운데 곧은 잎 + 비스듬한 두 잎)
    for ang, sc in ((0.0, 1.0), (0.62, 0.78), (-0.62, 0.78)):
        dx, dd = X, D - 0.040
        ca, sa = math.cos(ang), math.sin(ang)
        pa = dx * sa + dd * ca
        pb = dx * ca - dd * sa
        q = (pb / (0.0072 * sc)) ** 2 + (pa / (0.020 * sc)) ** 2
        h += 0.0050 * np.clip(1 - q, 0, 1) ** 1.4
    h += 0.00022 * np.sin(X * 330 + seed) * np.sin(D * 280)
    V = np.stack([x0 + X, ytop - D, 0.006 * VV + h], -1).reshape(-1, 3)
    F = RL.grid_faces(nv, nu)   # 정점은 (u, v) 순서라 v 가 빠르게 도는 격자
    F = RL.orient_faces(V, F, lambda c, n: n[2] > 0)
    return V, F


def piece(name, vf, target=None, back_z=None):
    ob = RL.sheet_object(name, *vf)
    if target:
        M.decimate(ob, target)
        M.smooth_verts(ob, 1, 0.3)   # 감량이 남긴 뾰족한 파편을 살짝 눕힌다는 뜻
    if back_z is not None:
        RL.close_sheet(ob, back_z)
    else:
        M.recalc(ob)
    return ob


def build_level(opts, level):
    """한 LOD 의 쌍(수막새 + 암막새)을 조각별로 감량해 한 메시로 합친다는 뜻. 얇은 판은 한꺼번에 감량하면 찢어져서 조각마다 따로 한다"""
    if opts.get('hi'):
        t = dict(disc=None, apron=None, body=10, plate=(15, 3))
    else:
        t = {'detail': dict(disc=2300, apron=520, body=10, plate=(15, 3)), 'mid': dict(disc=200, apron=80, body=6, plate=(7, 2)), 'far': dict(disc=64, apron=26, body=4, plate=(5, 2))}[level]
    x0 = PW / 2
    closed = level != 'far'   # 가장 먼 단계는 벽·뒷면을 안 덮는다(안 보이는 면이라 삼각형만 먹는다는 뜻)
    obs = [
        piece(f'su_{level}', su_disc_sheet(opts['seed']), t['disc'], back_z=-0.02 if closed else None),
        piece(f'body_{level}', su_body(n=t['body'], rings=((-0.22, 0.86), (-0.01, 1.0)))),
        piece(f'plate_{level}', am_plate(x0, *t['plate'])),
        piece(f'apron_{level}', am_apron_sheet(opts['seed'], x0), t['apron'], back_z=-0.006 if closed else None),
    ]
    print(level, {o.name: M.tris(o) for o in obs})
    return RL.join_objects(obs, f'makse_{level}')


def finish(ob, seed):
    M.shade(ob, 32.0)
    M.box_uv(ob, 1.0)
    return paint_with_ao(ob, lambda V: np.ones((len(V), 3)), rays=36, dist=0.022, seed=seed, ao_floor=0.3)


def main():
    opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obs, tris = {}, {}
    for name in ('detail', 'mid', 'far'):
        ob = build_level(opts, name)
        finish(ob, opts['seed'])
        obs[name] = ob
        tris[name] = M.tris(ob)
    files, sizes = [], {}
    for name, ob in obs.items():
        fn = f'makse-{name}.glb'
        sizes[name] = export_glb(ob, os.path.join(opts['out'], fn))
        files.append(fn)
    print('[makse] 삼각형', tris, '파일 크기', sizes)
    if opts['preview']:
        render_views([obs['detail']], opts['preview'], views=opts.get('views') or [('front', 0, 6), ('q', 38, 18), ('side', 80, 10), ('top', 15, 55)], size=opts.get('size', 700), dist=0.42, lens=60, focus=(0.075, -0.01, 0.045))
    if opts['manifest']:
        update_manifest(os.path.join(opts['out'], 'manifest.json'), {
            'id': 'makse',
            'files': files,
            'generator': 'tools/blender/makse.py',
            'seed': opts['seed'],
            'blender': bpy.app.version_string,
            'tris': tris,
            'units': 'm',
            'axes': '+Y 위 · 정면(바깥) +Z · 원점은 수막새 몸통 가운데 · 기와 면 위. 암막새는 +X 로 0.17m',
            'uv': '상자 투영 미터 좌표(쓰지 않음, 재질이 정점색만 읽음)',
            'attributes': 'POSITION NORMAL TEXCOORD_0 COLOR_0(정점 AO 흑백)',
            'use': '처마 끝 막새 쌍 약 2700개 (InstancedMesh, 상세 6m 안 · 중간 18m 안 · 단순 45m 안 · 그 밖은 코드 단순형 20삼각형)',
            'note': '수막새 연주문 20 · 연판 8 · 자방 연자 7, 암막새 당초 덩굴은 일반 규범 기반 추정(근정전 막새 문양은 미확인). 재질은 three 에서 입힘',
        })


main()
