# 타워·건물처럼 반듯한 형태를 numpy 로 빚는 도구: 회전체 · 상자 · 막대 · 다각형 기둥 (닫힌 면, 법선은 바깥)
# 좌표는 three 기준(x 옆, y 위, z 바깥)이고, 블렌더로 넘기는 건 relief.sheet_object 가 한다는 뜻
import math
import numpy as np


def _orient(V, F, want):
    """면 하나하나가 want(중심, 법선)->True 쪽을 보게 감는 순서를 맞춘다는 뜻"""
    V = np.asarray(V, float)
    out = []
    for f in F:
        P = V[list(f)]
        n = np.cross(P[1] - P[0], P[2] - P[0])
        if len(f) > 3:
            n = n + np.cross(P[2] - P[0], P[3] - P[0])
        out.append(tuple(f) if want(P.mean(0), n) else tuple(f[::-1]))
    return out


def _dedupe(f):
    """같은 번호가 이웃해 겹친 면(꼭짓점에서 모인 사각형)을 삼각형으로 줄인다는 뜻"""
    g = [f[0]]
    for i in f[1:]:
        if i != g[-1]:
            g.append(i)
    if len(g) > 1 and g[0] == g[-1]:
        g.pop()
    return tuple(g) if len(g) >= 3 else None


def merge(parts):
    """(정점, 면) 조각 여럿을 하나로 합친다는 뜻"""
    Vs, F, off = [], [], 0
    for V, f in parts:
        if len(V) == 0:
            continue
        Vs.append(np.asarray(V, float))
        F.extend(tuple(i + off for i in face) for face in f)
        off += len(V)
    return (np.vstack(Vs) if Vs else np.zeros((0, 3))), F


def lathe(profile, n, inward=False, phase=0.0, y_axis=True):
    """(반지름, 높이) 점열을 y 축으로 돌린 면. 점열은 아래에서 위로 가고, 바깥쪽이 법선이라는 뜻(inward 면 안쪽).
    반지름 0 인 점은 꼭짓점이라 삼각형으로 접힌다"""
    prof = np.asarray(profile, float)
    t = phase + np.linspace(0, 2 * math.pi, n, endpoint=False)
    c, s = np.cos(t), np.sin(t)
    V = np.vstack([np.stack([r * c, np.full(n, y), r * s], 1) for r, y in prof])
    F = []
    for k in range(len(prof) - 1):
        (r0, y0), (r1, y1) = prof[k], prof[k + 1]
        dr, dy = r1 - r0, y1 - y0
        L = math.hypot(dr, dy) or 1.0
        nr, ny = dy / L, -dr / L
        if inward:
            nr, ny = -nr, -ny
        for i in range(n):
            i2 = (i + 1) % n
            f = _dedupe((k * n + i, k * n + i2, (k + 1) * n + i2, (k + 1) * n + i))
            if f is None:
                continue
            th = t[i] + math.pi / n
            ex = np.array([nr * math.cos(th), ny, nr * math.sin(th)])
            F.append(f if _facing(V, f, ex) else f[::-1])
    return V, F


def _facing(V, f, ex):
    P = V[list(f)]
    nn = np.cross(P[1] - P[0], P[2] - P[0])
    if len(f) > 3:
        nn = nn + np.cross(P[2] - P[0], P[3] - P[0])
    return float(np.dot(nn, ex)) >= 0


def disc(r, y, n, up=True, r_in=0.0, phase=0.0):
    """평평한 원판(r_in 이 있으면 고리). up 이면 법선이 위라는 뜻"""
    t = phase + np.linspace(0, 2 * math.pi, n, endpoint=False)
    c, s = np.cos(t), np.sin(t)
    ex = np.array([0.0, 1.0 if up else -1.0, 0.0])
    if r_in <= 0:
        V = np.vstack([[0, y, 0], np.stack([r * c, np.full(n, y), r * s], 1)])
        F = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    else:
        V = np.vstack([np.stack([r_in * c, np.full(n, y), r_in * s], 1), np.stack([r * c, np.full(n, y), r * s], 1)])
        F = [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    return V, [f if _facing(V, f, ex) else f[::-1] for f in F]


def solid_lathe(profile, n, phase=0.0):
    """닫힌 회전체: 점열(아래에서 위로 도는 바깥 윤곽) + 아래·위 뚜껑이라는 뜻. 첫 점과 끝 점의 반지름이 0 이 아니면 뚜껑을 덮는다"""
    parts = [lathe(profile, n, phase=phase)]
    if profile[0][0] > 1e-6:
        parts.append(disc(profile[0][0], profile[0][1], n, up=False, phase=phase))
    if profile[-1][0] > 1e-6:
        parts.append(disc(profile[-1][0], profile[-1][1], n, up=True, phase=phase))
    return merge(parts)


def box(cx, cy, cz, sx, sy, sz, yaw=0.0, open_bottom=False, no_caps=False):
    """상자(가운데, 크기). yaw 는 y 축 둘레 회전(라디안). open_bottom 이면 바닥을 안 만든다(땅에 묻히는 것)는 뜻"""
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    P = np.array([[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz], [-hx, hy, hz]])
    c, s = math.cos(yaw), math.sin(yaw)
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    V = P @ R.T + np.array([cx, cy, cz])
    F = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    if open_bottom:
        F = F[1:]
    if no_caps:   # 위·아래 뚜껑을 뺀다는 뜻(다른 슬래브 사이에 끼는 창틀처럼 안 보이는 면)
        F = F[2:]
    ctr = np.array([cx, cy, cz])
    return V, _orient(V, F, lambda c0, n: float(np.dot(n, c0 - ctr)) > 0)


def beam(p0, p1, r, sides=4, r1=None, twist=0.0, caps=True):
    """두 점을 잇는 막대(각기둥). r 은 외접 반지름, r1 이 있으면 끝으로 갈수록 가늘다는 뜻"""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    a = p1 - p0
    L = np.linalg.norm(a)
    if L < 1e-9:
        return np.zeros((0, 3)), []
    a /= L
    ref = np.array([0.0, 1.0, 0.0]) if abs(a[1]) < 0.95 else np.array([1.0, 0.0, 0.0])
    u = np.cross(a, ref); u /= np.linalg.norm(u)
    w = np.cross(a, u)
    t = twist + np.linspace(0, 2 * math.pi, sides, endpoint=False)
    ring = np.stack([np.cos(t), np.sin(t)], 1)
    r1 = r if r1 is None else r1
    V0 = p0 + r * (ring[:, :1] * u + ring[:, 1:] * w)
    V1 = p1 + r1 * (ring[:, :1] * u + ring[:, 1:] * w)
    V = np.vstack([V0, V1])
    F = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)]
    mid = (p0 + p1) / 2

    def want(c0, n):
        d = c0 - mid
        d = d - np.dot(d, a) * a
        return float(np.dot(n, d)) > 0

    F = _orient(V, F, want)
    if caps:
        k = len(V)
        V = np.vstack([V, p0, p1])
        for i in range(sides):
            j = (i + 1) % sides
            f0, f1 = (k, i, j), (k + 1, sides + i, sides + j)
            F.append(f0 if _facing(V, f0, -a) else f0[::-1])
            F.append(f1 if _facing(V, f1, a) else f1[::-1])
    return V, F


def signed_area(poly):
    P = np.asarray(poly, float)
    x, z = P[:, 0], P[:, 1]
    return 0.5 * float(np.sum(x * np.roll(z, -1) - np.roll(x, -1) * z))


def ccw(poly):
    """위에서 봤을 때(x 오른쪽, z 아래쪽 = three 의 위에서 내려다본 평면) 한 방향으로 도는 점열로 맞춘다는 뜻"""
    P = [tuple(p) for p in poly]
    return P if signed_area(P) > 0 else P[::-1]


def offset_poly(poly, d):
    """다각형을 안쪽으로 d 만큼 줄인다(바깥은 음수). 이웃한 변의 평행선끼리 만나는 곳을 새 꼭짓점으로 쓰는 뾰족 이음이라는 뜻"""
    P = np.asarray(ccw(poly), float)
    n = len(P)
    lines = []
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]
        e = b - a
        e /= np.linalg.norm(e)
        nin = np.array([-e[1], e[0]])   # signed_area>0 인 점열의 안쪽 방향
        lines.append((a + nin * d, e))
    out = []
    for i in range(n):
        (p, e), (q, f) = lines[i - 1], lines[i]
        M = np.array([e, -f]).T
        if abs(np.linalg.det(M)) < 1e-9:
            out.append(tuple(q))
            continue
        s = np.linalg.solve(M, q - p)
        out.append(tuple(p + e * s[0]))
    return out


def _tri_poly(P):
    """귀 자르기로 다각형(점열, 한 방향)을 삼각형으로 나눈다는 뜻"""
    P = [np.asarray(p, float) for p in P]
    idx = list(range(len(P)))
    ori = 1.0 if signed_area([tuple(p) for p in P]) > 0 else -1.0
    out = []
    guard = 0
    while len(idx) > 3 and guard < 10000:
        guard += 1
        for k in range(len(idx)):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = P[i0], P[i1], P[i2]
            cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if cr * ori <= 1e-9:
                continue
            ok = True
            for j in idx:
                if j in (i0, i1, i2):
                    continue
                p = P[j]
                d1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
                d2 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0])
                d3 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0])
                if (d1 * ori >= -1e-9) and (d2 * ori >= -1e-9) and (d3 * ori >= -1e-9):
                    ok = False
                    break
            if ok:
                out.append((i0, i1, i2))
                idx.pop(k)
                break
        else:
            break
    if len(idx) == 3:
        out.append(tuple(idx))
    return out


def prism(poly, y0, y1, bottom=True):
    """다각형(x,z 점열) 기둥. 옆벽은 바깥쪽, 위는 위쪽 법선이고 bottom 이 거짓이면 바닥을 안 만든다는 뜻"""
    P = ccw(poly)
    n = len(P)
    V = np.array([[x, y0, z] for x, z in P] + [[x, y1, z] for x, z in P], float)
    ctr = np.array([np.mean([p[0] for p in P]), (y0 + y1) / 2, np.mean([p[1] for p in P])])
    F = []
    for i in range(n):
        j = (i + 1) % n
        f = (i, j, n + j, n + i)
        a, b = np.array(P[i]), np.array(P[j])
        e = b - a
        out2 = np.array([e[1], -e[0]])   # 변 오른쪽 법선(signed_area>0 점열의 바깥쪽)
        ex = np.array([out2[0], 0.0, out2[1]])
        F.append(f if _facing(V, f, ex) else f[::-1])
    top = _tri_poly(P)
    up, dn = np.array([0.0, 1.0, 0.0]), np.array([0.0, -1.0, 0.0])
    for a, b, c in top:
        f = (n + a, n + b, n + c)
        F.append(f if _facing(V, f, up) else f[::-1])
        if bottom:
            g = (a, b, c)
            F.append(g if _facing(V, g, dn) else g[::-1])
    return V, F


def ring_prism(poly, y0, y1, thick):
    """다각형 둘레를 따라 두께 thick 짜리 낮은 띠(난간 벽·턱 같은 것). 안쪽 벽까지 포함한 닫힌 고리라는 뜻"""
    outer = ccw(poly)
    inner = offset_poly(outer, thick)
    n = len(outer)
    V = np.array([[x, y0, z] for x, z in outer] + [[x, y1, z] for x, z in outer] + [[x, y0, z] for x, z in inner] + [[x, y1, z] for x, z in inner], float)
    F = []
    for i in range(n):
        j = (i + 1) % n
        a, b = np.array(outer[i]), np.array(outer[j])
        e = b - a
        o2 = np.array([e[1], -e[0]])
        exo = np.array([o2[0], 0.0, o2[1]])
        f = (i, j, n + j, n + i)
        F.append(f if _facing(V, f, exo) else f[::-1])
        g = (2 * n + i, 2 * n + j, 3 * n + j, 3 * n + i)
        F.append(g if _facing(V, g, -exo) else g[::-1])
        h = (n + i, n + j, 3 * n + j, 3 * n + i)   # 윗면
        F.append(h if _facing(V, h, np.array([0.0, 1.0, 0.0])) else h[::-1])
    return V, F
