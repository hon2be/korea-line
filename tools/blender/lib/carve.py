# 돌 깎는 흉내: 평면 깎임, 칼 홈, 움푹 파임, 잔 요철. 정점을 법선 방향으로 밀고 당긴다는 뜻
import numpy as np
from .rng import value_noise


def _smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def facet_cuts(V, N, rng, count, radius, depth, weight, jitter=0.35, fit=None):
    """정으로 쳐낸 평평한 면을 count 번 만든다는 뜻.
    고른 정점 근처에서 법선에 수직인 평면을 depth 만큼 안쪽에 대고, 그 위로 튀어나온 정점을 평면으로 눌러 편다.
    weight: 정점마다 깎임 세기(가는 부위는 0 에 가깝게)"""
    V = V.copy()
    pool = np.where(weight > 0.5)[0]
    if len(pool) == 0:
        return V
    for _ in range(count):
        i = rng.choice(pool)
        n = N[i] + rng.normal(size=3) * jitter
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
