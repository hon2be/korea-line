# 양각 문양 도구: 격자 한 장의 높이를 문양 함수로 깎고 올려서 돌·흙을 빚은 판을 만든다는 뜻 (막새·마구리·사래 머리가 같이 씀)
# 좌표는 "three 기준"(x 옆, y 위, z 바깥)으로 적고, 블렌더로 넘길 때 t2b 로 바꾼다는 뜻 (내보내면 다시 three 좌표)
import math
import numpy as np


def t2b(P):
    """three 좌표(x 옆, y 위, z 바깥) → 블렌더 좌표(Z 위, 정면 -Y). 점 배열이든 한 점이든 된다는 뜻"""
    P = np.asarray(P, float)
    return np.stack([P[..., 0], -P[..., 2], P[..., 1]], -1)


def sstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def bump(d, w, p=1.6):
    """거리 d 에서 폭 w 안쪽이 볼록한 둥근 산(0~1). 문양 선·구슬의 단면이라는 뜻"""
    return np.clip(1.0 - np.abs(d) / w, 0, 1) ** p


def grid_faces(nu, nv, wrap_u=False):
    """(nu x nv) 격자 정점 번호를 사각 면으로 잇는다는 뜻. 정점은 u 가 빠르게 도는 순서"""
    F = []
    for j in range(nv - 1):
        for i in range(nu if wrap_u else nu - 1):
            i2 = (i + 1) % nu
            F.append((j * nu + i, j * nu + i2, (j + 1) * nu + i2, (j + 1) * nu + i))
    return F


def polar_sheet(R, nr, ns, height):
    """중심에서 바깥으로 도는 원판 한 장. height(rho, theta)->z 가 양각 높이(rho 는 0~1)라는 뜻.
    반환: (정점 three 좌표, 면). 가운데는 정점 하나(부채꼴), 가장자리 정점열 번호는 맨 끝 ns 개"""
    V = [(0.0, 0.0, float(height(np.array([0.0]), np.array([0.0]))[0]))]
    rho = np.linspace(0, 1, nr + 1)[1:]
    th = np.linspace(0, 2 * math.pi, ns, endpoint=False)
    RR, TT = np.meshgrid(rho, th, indexing='ij')
    Z = height(RR, TT)
    P = np.stack([RR * R * np.cos(TT), RR * R * np.sin(TT), Z], -1).reshape(-1, 3)
    V = np.vstack([np.array(V), P])
    F = []
    for i in range(ns):
        F.append((0, 1 + (i + 1) % ns, 1 + i))   # 가운데 부채꼴 (바깥에서 봐서 반시계)
    for j in range(nr - 1):
        for i in range(ns):
            i2 = (i + 1) % ns
            a, b = 1 + j * ns + i, 1 + j * ns + i2
            c, d = 1 + (j + 1) * ns + i2, 1 + (j + 1) * ns + i
            F.append((a, d, c, b))
    return V, F


def side_wall(V, rim_ids, depth, z_axis=2):
    """가장자리 정점열 아래로 두께 벽을 내린다는 뜻(바닥 뚜껑은 안 덮음, 뒤가 늘 가려지는 부품용).
    반환: 새 정점 배열과 면 목록 (정점 번호는 V 뒤에 이어진다)"""
    n = len(V)
    low = V[rim_ids].copy()
    low[:, z_axis] = depth
    k = len(rim_ids)
    F = []
    for i in range(k):
        i2 = (i + 1) % k
        F.append((rim_ids[i], rim_ids[i2], n + i2, n + i))
    return np.vstack([V, low]), F


def orient_faces(V, F, want):
    """면 법선이 want(중심, 법선)->True 쪽을 보게 감는 순서를 맞춘다는 뜻(열린 판이라 자동 법선이 못 정하는 자리)"""
    V = np.asarray(V, float)
    out = []
    for f in F:
        P = V[list(f)]
        n = np.cross(P[1] - P[0], P[2] - P[0])
        if len(f) > 3:
            n = n + np.cross(P[2] - P[0], P[3] - P[0])
        out.append(tuple(f) if want(P.mean(0), n) else tuple(f[::-1]))
    return out


def rect_shell(Pf, Pb):
    """앞판 격자 Pf 와 뒷판 격자 Pb (둘 다 (nu,nv,3), 같은 격자 순서)를 가장자리 벽으로 이어 닫힌 두께 판으로 만든다는 뜻.
    앞면 법선이 +z 쪽이면 바깥, 뒷판은 뒤집힌다. 반환: (정점, 면)"""
    nu, nv, _ = Pf.shape
    V = np.vstack([Pf.reshape(-1, 3), Pb.reshape(-1, 3)])
    off = nu * nv
    idx = lambda j, i: j * nu + i
    F = []
    for j in range(nv - 1):
        for i in range(nu - 1):
            a, b, c, d = idx(j, i), idx(j, i + 1), idx(j + 1, i + 1), idx(j + 1, i)
            F.append((a, b, c, d))
            F.append((off + a, off + d, off + c, off + b))
    for i in range(nu - 1):   # 아래 변 · 위 변
        F.append((idx(0, i), off + idx(0, i), off + idx(0, i + 1), idx(0, i + 1)))
        F.append((idx(nv - 1, i), idx(nv - 1, i + 1), off + idx(nv - 1, i + 1), off + idx(nv - 1, i)))
    for j in range(nv - 1):   # 왼쪽 변 · 오른쪽 변
        F.append((idx(j, 0), idx(j + 1, 0), off + idx(j + 1, 0), off + idx(j, 0)))
        F.append((idx(j, nu - 1), off + idx(j, nu - 1), off + idx(j + 1, nu - 1), idx(j + 1, nu - 1)))
    return V, F


def closest_on_poly(P2, poly):
    """2차원 점들 P2(N,2)에서 폴리라인 poly 까지의 가장 짧은 거리와 선분 위 위치 비율(0~1, 폴리라인 전체 기준)이라는 뜻"""
    poly = np.asarray(poly, float)
    best = np.full(len(P2), 1e9)
    pos = np.zeros(len(P2))
    seg = np.linalg.norm(np.diff(poly, axis=0), axis=1)
    tot = seg.sum()
    acc = 0.0
    for a, b, L in zip(poly[:-1], poly[1:], seg):
        ab = b - a
        t = np.clip(((P2 - a) @ ab) / (ab @ ab + 1e-12), 0, 1)
        d = np.linalg.norm(P2 - (a + t[:, None] * ab), axis=1)
        m = d < best
        best = np.where(m, d, best)
        pos = np.where(m, (acc + t * L) / tot, pos)
        acc += L
    return best, pos


def sheet_object(name, V3, F):
    """three 좌표 정점과 면으로 블렌더 오브젝트 한 장을 만든다는 뜻(감기는 이미 맞춰 둔 것). 정점은 블렌더 좌표로 바꿔 넣는다"""
    import bpy
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in t2b(np.asarray(V3, float))], [], [tuple(f) for f in F])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def close_sheet(ob, back_z):
    """열린 양각 판의 가장자리 고리를 back_z(three 좌표 z)까지 내려 벽을 세우고 뒷면을 덮어 닫는다는 뜻.
    감량한 뒤의 가장자리를 그대로 쓰니까 틈이 안 생긴다. 법선은 마지막에 바깥으로 맞춘다"""
    import bpy
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.edges.ensure_lookup_table()
    edges = [e for e in bm.edges if e.is_boundary]
    res = bmesh.ops.extrude_edge_only(bm, edges=edges)
    new_v = [g for g in res['geom'] if isinstance(g, bmesh.types.BMVert)]
    new_e = [g for g in res['geom'] if isinstance(g, bmesh.types.BMEdge) and all(v in new_v for v in g.verts)]
    for v in new_v:
        v.co.y = -back_z   # 블렌더 y = -three z
    bmesh.ops.edgeloop_fill(bm, edges=new_e)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def join_objects(obs, name):
    """오브젝트들을 한 메시로 합친다는 뜻(겹친 채로, 리메시 안 함)"""
    import bpy
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def rect_sheet(hw, hh, nu, nv, height, xs=None, ys=None):
    """가로 2hw · 세로 2hh 네모 판 한 장. height(x, y)->z 양각 높이라는 뜻. 반환: (정점, 면), 격자 순서는 y 가 느리고 x 가 빠르다.
    xs · ys 를 주면 격자선을 그 자리에 둔다(계단 · 모서리가 선 위에 놓이게 하는 설계용)"""
    xs = np.linspace(-hw, hw, nu) if xs is None else np.asarray(xs, float)
    ys = np.linspace(-hh, hh, nv) if ys is None else np.asarray(ys, float)
    nu, nv = len(xs), len(ys)
    X, Y = np.meshgrid(xs, ys, indexing='xy')
    Z = height(X, Y)
    V = np.stack([X, Y, Z], -1).reshape(-1, 3)
    F = grid_faces(nu, nv)
    return V, F


def boundary_group(ob, name='keep'):
    """열린 판의 가장자리 정점을 버텍스 그룹에 담는다는 뜻. 감량(collapse)이 모서리를 깎아먹지 않게 M.decimate(keep=name) 으로 보호한다"""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    ids = sorted({v.index for e in bm.edges if e.is_boundary for v in e.verts})
    bm.free()
    vg = ob.vertex_groups.new(name=name)
    vg.add(ids, 1.0, 'REPLACE')
    return name


def decimate_keep_boundary(ob, target):
    """가장자리 정점을 지키며 삼각형을 target 근처로 줄인다는 뜻(열린 양각 판용). 감량 그룹을 뒤집어 가장자리만 빼 둔다"""
    import bpy
    from .mesh_ops import activate, tris
    activate(ob)
    t = ob.modifiers.new('tri', 'TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier=t.name)
    cur = tris(ob)
    if cur <= target:
        return
    name = boundary_group(ob)
    m = ob.modifiers.new('dec', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    # 가장자리는 그룹 밖 취급이라 비율을 그만큼 보정한다는 뜻
    m.ratio = min(1.0, target / cur)
    m.vertex_group = name
    m.invert_vertex_group = True
    m.vertex_group_factor = 1.0
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=m.name)


def dissolve_planar(ob, angle_deg=2.0):
    """거의 평평한 면과 일직선 모서리의 군더더기 정점을 녹인다는 뜻(직선 윤곽 · 계단식 양각 판 감량의 첫 단계)"""
    import bpy
    from .mesh_ops import activate
    import math
    activate(ob)
    m = ob.modifiers.new('dis', 'DECIMATE')
    m.decimate_type = 'DISSOLVE'
    m.angle_limit = math.radians(angle_deg)
    m.delimit = {'NORMAL'}   # 면 경계 뒤섞임 방지: 법선이 갈리는 곳은 그대로 둔다는 뜻
    bpy.ops.object.modifier_apply(modifier=m.name)
