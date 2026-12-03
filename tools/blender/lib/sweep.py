# 곡선 스윕: 경로를 따라 타원(또는 각진 타원) 단면을 밀어 관 모양 덩이를 만든다는 뜻
# 좌표는 블렌더 기준(Z 위, 정면 -Y). 반환은 (정점 배열, 면 목록)
import numpy as np


def catmull(pts, per=8):
    """제어점을 부드럽게 이은 촘촘한 점열과, 제어점 번호에 해당하는 매개값을 돌려준다는 뜻"""
    P = np.asarray(pts, float)
    K = len(P)
    if K == 2:
        t = np.linspace(0, 1, per + 1)[:, None]
        return P[0] * (1 - t) + P[1] * t, np.linspace(0, 1, per + 1) * 1.0
    ext = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out, par = [], []
    for k in range(K - 1):
        p0, p1, p2, p3 = ext[k], ext[k + 1], ext[k + 2], ext[k + 3]
        for s in range(per):
            t = s / per
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
            par.append(k + t)
    out.append(P[-1]); par.append(K - 1)
    return np.array(out), np.array(par)


def _frames(C, up):
    """경로를 따라 비틀림이 최소인 단면 틀(접선 T, 위 N, 옆 B)을 만든다는 뜻"""
    T = np.gradient(C, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None] + 1e-12
    up = np.asarray(up, float)
    n0 = up - T[0] * np.dot(up, T[0])
    if np.linalg.norm(n0) < 1e-6:
        n0 = np.cross(T[0], [1, 0, 0])
    n0 /= np.linalg.norm(n0)
    N = [n0]
    for i in range(1, len(C)):
        n = N[-1] - T[i] * np.dot(N[-1], T[i])   # 이전 위 방향을 새 접선에 수직으로 눌러 끌고 온다는 뜻
        if np.linalg.norm(n) < 1e-6:
            n = np.cross(T[i], [1, 0, 0])
        N.append(n / np.linalg.norm(n))
    N = np.array(N)
    B = np.cross(T, N)
    return T, N, B


def sweep(path, rx, rz, up=(0, 0, 1), sides=14, exp=2.0, per=8, caps=(True, True), mod=None, roll=0.0, offset=None):
    """경로(제어점) 따라 단면을 민다.
    rx: 옆 반지름(제어점마다), rz: 위 반지름, exp: 단면 각짐(2=타원, 3~4=둥근 네모), mod(t)->배율(마디·결 같은 변주)
    offset: 제어점마다 단면 중심을 (N, B) 방향으로 미는 양(선택)"""
    C, par = catmull(path, per)
    rxs = np.interp(par, np.arange(len(path)), np.asarray(rx, float) * np.ones(len(path)))
    rzs = np.interp(par, np.arange(len(path)), np.asarray(rz, float) * np.ones(len(path)))
    if mod is not None:
        m = np.array([mod(p / (len(path) - 1)) for p in par])
        rxs, rzs = rxs * m, rzs * m
    rxs, rzs = np.maximum(rxs, 0.0006), np.maximum(rzs, 0.0006)
    T, N, B = _frames(C, up)
    if roll:
        c, s = np.cos(roll), np.sin(roll)
        N, B = N * c + B * s, B * c - N * s
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    ca, sa = np.cos(a), np.sin(a)
    e = 2.0 / exp
    ux = np.sign(ca) * np.abs(ca) ** e
    uz = np.sign(sa) * np.abs(sa) ** e
    verts = []
    for i in range(len(C)):
        ring = C[i][None, :] + N[i][None, :] * (uz * rzs[i])[:, None] + B[i][None, :] * (ux * rxs[i])[:, None]
        verts.append(ring)
    V = np.vstack(verts)
    F = []
    L = len(C)
    for i in range(L - 1):
        for j in range(sides):
            j2 = (j + 1) % sides
            F.append((i * sides + j, i * sides + j2, (i + 1) * sides + j2, (i + 1) * sides + j))
    extra = []
    if caps[0]:
        extra.append(C[0] - T[0] * 0.0005)
        c0 = len(V) + len(extra) - 1
        for j in range(sides):
            F.append((c0, (j + 1) % sides, j))
    if caps[1]:
        extra.append(C[-1] + T[-1] * 0.0005)
        c1 = len(V) + len(extra) - 1
        base = (L - 1) * sides
        for j in range(sides):
            F.append((c1, base + j, base + (j + 1) % sides))
    if extra:
        V = np.vstack([V, np.array(extra)])
    return V, F


def revolve(profile, sides=40, cx=0.0, cy=0.0, squash=(1.0, 1.0)):
    """(반지름, 높이) 윤곽을 Z 축으로 돌려 연꽃 받침 같은 둥근 틀을 만든다는 뜻. squash 로 타원으로 눌러 쓴다"""
    pr = np.asarray(profile, float)
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    V = []
    for r, z in pr:
        V.append(np.stack([cx + np.cos(a) * r * squash[0], cy + np.sin(a) * r * squash[1], np.full(sides, z)], 1))
    V = np.vstack(V)
    F = []
    for i in range(len(pr) - 1):
        for j in range(sides):
            j2 = (j + 1) % sides
            F.append((i * sides + j, (i + 1) * sides + j, (i + 1) * sides + j2, i * sides + j2))
    # 윤곽 양 끝이 축 위가 아니면 뚜껑을 덮는다는 뜻
    for idx, flip in ((0, True), (len(pr) - 1, False)):
        if pr[idx][0] > 1e-6:
            c = len(V)
            V = np.vstack([V, [[cx, cy, pr[idx][1]]]])
            for j in range(sides):
                j2 = (j + 1) % sides
                a0, a1 = idx * sides + j, idx * sides + j2
                F.append((c, a0, a1) if flip else (c, a1, a0))
    return V, F
