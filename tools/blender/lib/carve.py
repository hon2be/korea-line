# 돌 깎는 흉내: 평면 깎임, 칼 홈, 움푹 파임, 잔 요철. 정점을 법선 방향으로 밀고 당긴다는 뜻
import numpy as np
from .rng import value_noise


def _smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def facet_cuts(V, N, rng, count, radius, depth, weight, jitter=0.35, fit=None, snap=None):
    """정으로 쳐낸 평평한 면을 count 번 만든다는 뜻.
    고른 정점 근처에서 법선에 수직인 평면을 depth 만큼 안쪽에 대고, 그 위로 튀어나온 정점을 평면으로 눌러 편다.
    weight: 정점마다 깎임 세기(가는 부위는 0 에 가깝게)"""
    V = V.copy()
    pool = np.where(weight > 0.5)[0]
    if len(pool) == 0:
        return V
    for _ in range(count):
        i = rng.choice(pool)
        n = N[i]
        if snap is not None:   # 정 방향을 몇 가지로 맞춘다는 뜻(석공이 같은 각으로 쳐서 면들이 한 가족으로 보이게)
            n = snap[np.argmax(snap @ n)]
        n = n + rng.normal(size=3) * jitter
        n /= np.linalg.norm(n)
        R = rng.uniform(*radius)
        d = rng.uniform(*depth)
        p0 = V[i] - n * d
        dist = np.linalg.norm(V - V[i], axis=1)
        s = (V - p0) @ n
        w = (1.0 - _smooth(R * 0.78, R, dist)) * weight
        mask = (s > 0) & (w > 0)
        V[mask] -= n[None, :] * (s[mask] * w[mask])[:, None]
    return V


def _seg_dist(V, A, B):
    AB = B - A
    t = np.clip(((V - A) @ AB) / (AB @ AB + 1e-12), 0, 1)
    return np.linalg.norm(V - (A + t[:, None] * AB), axis=1)


def polyline_dist(V, pts):
    pts = np.asarray(pts, float)
    d = np.full(len(V), 1e9)
    for a, b in zip(pts[:-1], pts[1:]):
        d = np.minimum(d, _seg_dist(V, a, b))
    return d


def groove(V, N, pts, width, depth, weight=None, lip=0.0):
    """폴리라인을 따라 V 자로 판 칼자국이라는 뜻. depth 가 음수면 튀어나온 선(턱·눈썹 뼈).
    lip: 홈 가장자리가 살짝 솟는 정도(돌 부스러기 가장자리)"""
    V = V.copy()
    d = polyline_dist(V, pts)
    prof = np.clip(1.0 - d / width, 0, 1)
    prof = prof ** 1.4
    if lip:
        prof = prof - lip * np.exp(-((d - width * 1.25) / (width * 0.5)) ** 2)
    if weight is not None:
        prof = prof * weight
    V -= N * (prof * depth)[:, None]
    return V


def dent(V, N, center, radius, depth, weight=None, power=2.0):
    """한 점을 둥글게 파는 자국(콧구멍 테·눈구멍 둘레)이라는 뜻"""
    V = V.copy()
    d = np.linalg.norm(V - np.asarray(center, float), axis=1)
    prof = np.clip(1.0 - d / radius, 0, 1) ** power
    if weight is not None:
        prof = prof * weight
    V -= N * (prof * depth)[:, None]
    return V


def noise_displace(V, N, seed, amp, freq, octaves=2, weight=None):
    """잔 요철(돌 표면 거침)을 법선 방향으로 얹는다는 뜻"""
    out = np.zeros(len(V))
    a, f = 1.0, freq
    norm = 0.0
    for o in range(octaves):
        out += (value_noise(V, seed + o * 17, f) - 0.5) * a
        norm += a
        a *= 0.5; f *= 2.1
    out = out / norm * 2.0 * amp
    if weight is not None:
        out = out * weight
    return V + N * out[:, None]


def chisel_marks(V, N, direction, seed, amp, pitch, weight=None, region=None):
    """한 방향으로 줄지은 정 자국(갈기·몸 결) 같은 잔 줄무늬를 낸다는 뜻"""
    d = np.asarray(direction, float)
    d = d / np.linalg.norm(d)
    ph = (V @ d) / pitch
    jit = (value_noise(V, seed, 38.0) - 0.5) * 1.4
    wave = np.abs(((ph + jit) % 1.0) - 0.5) * 2.0
    m = (np.clip(1.0 - wave * 2.0, 0, 1)) * 2.0 - 1.0
    k = np.ones(len(V)) if weight is None else weight
    if region is not None:
        k = k * region
    return V + N * (m * amp * k)[:, None]


def scales(V, N, center, rows_h, cols, depth, zrange, weight=None, taper=None):
    """물고기 비늘처럼 겹쳐 쌓인 요철을 낸다는 뜻. center=(cx,cy) 를 지나는 수직축 둘레로 cols 칸, 줄 높이 rows_h,
    아랫줄이 윗줄 밑으로 깔리고 한 줄씩 반 칸 어긋난다. zrange 밖과 weight 0 인 곳은 그대로.
    taper(z)->0~1 이면 위로 갈수록 비늘 칸 폭을 줄이는 배율(축이 좁아지니 같은 칸 수가 더 작아 보인다는 뜻)"""
    V = V.copy()
    x, y, z = V[:, 0] - center[0], V[:, 1] - center[1], V[:, 2]
    ang = np.arctan2(y, x) / (2 * np.pi) + 0.5
    row = np.floor(z / rows_h)
    u = ang * cols + 0.5 * (row % 2)
    fu = (u % 1.0) - 0.5
    fv = (z / rows_h) % 1.0
    # 비늘 한 장: 아래쪽 가장자리가 둥글게 내려오고, 위로 올라갈수록 윗줄 밑으로 들어간다
    edge = fv - 0.28 * (1.0 - 4.0 * fu * fu)
    ramp = np.clip(edge, 0, 1)
    ramp = np.where(edge < 0, 1.0 + edge * 2.2, ramp)   # 아랫줄에 덮이는 가장자리는 푹 꺼진다는 뜻
    ramp = np.clip(ramp, 0, 1)
    k = _smooth(zrange[0], zrange[0] + 0.05, z) * (1.0 - _smooth(zrange[1] - 0.05, zrange[1], z))
    if weight is not None:
        k = k * weight
    V -= N * ((1.0 - ramp) * depth * k)[:, None]
    return V


def convex_smooth(V, N, E, lam=0.5, weight=None):
    """볼록하게 튀어나온 정점만 이웃 평균 쪽으로 당긴다는 뜻. 뾰족한 날·모서리는 둥글어지고 오목한 홈은 그대로 남는다(오랜 풍화로 닳은 돌)"""
    acc = np.zeros_like(V)
    cnt = np.zeros(len(V))
    np.add.at(acc, E[:, 0], V[E[:, 1]]); np.add.at(cnt, E[:, 0], 1)
    np.add.at(acc, E[:, 1], V[E[:, 0]]); np.add.at(cnt, E[:, 1], 1)
    avg = acc / np.maximum(cnt, 1)[:, None]
    d = avg - V
    s = np.einsum('ij,ij->i', d, N)
    k = np.where(s < 0, 1.0, 0.0)   # 이웃이 표면 아래에 있으면 볼록
    if weight is not None:
        k = k * weight
    return V + d * (lam * k)[:, None]
