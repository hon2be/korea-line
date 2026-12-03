# 블렌더 메시 다루는 공통 도구: 만들기, 합치기, 리메시, 불리언, 베벨, 감량, 법선, UV, 정점 AO
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


class Builder:
    """스윕 같은 조각들을 모아 한 메시로 만드는 틀이라는 뜻. 조각마다 태그(0 몸·1 가는 부위)를 붙인다"""

    def __init__(self):
        self.V, self.F, self.tag_v, self.tag_f = [], [], [], []
        self.n = 0

    def add(self, vf, tag=0.0):
        V, F = vf
        self.V.append(np.asarray(V, float))
        self.F.extend([tuple(i + self.n for i in f) for f in F])
        self.tag_v.append(np.full(len(V), tag))
        self.tag_f.extend([tag] * len(F))
        self.n += len(V)

    def build(self, name):
        V = np.vstack(self.V)
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in V], [], self.F)
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        recalc(ob)
        return ob, np.array(self.tag_f)


def activate(ob):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def recalc(ob):
    """면 법선이 바깥을 보게 맞춘다는 뜻(R09 와 같은 취지)"""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def verts(ob):
    n = len(ob.data.vertices)
    a = np.empty(n * 3)
    ob.data.vertices.foreach_get('co', a)
    return a.reshape(n, 3)


def set_verts(ob, V):
    ob.data.vertices.foreach_set('co', np.asarray(V, float).ravel())
    ob.data.update()


def normals(ob):
    ob.data.update()
    n = len(ob.data.vertices)
    a = np.empty(n * 3)
    ob.data.vertex_normals.foreach_get('vector', a)
    return a.reshape(n, 3)


def faces(ob):
    """삼각형·사각형이 섞여 있어도 쓰게 면마다 정점 번호 목록을 준다는 뜻"""
    return [tuple(p.vertices) for p in ob.data.polygons]


def tris(ob):
    return sum(max(0, len(p.vertices) - 2) for p in ob.data.polygons)


def edges_arr(ob):
    n = len(ob.data.edges)
    a = np.empty(n * 2, dtype=np.int64)
    ob.data.edges.foreach_get('vertices', a)
    return a.reshape(n, 2)


def voxel_remesh(ob, size):
    """겹친 조각들을 한 덩이로 합치며 모서리를 부드럽게 아우른다는 뜻(합집합). size 가 작을수록 촘촘"""
    activate(ob)
    ob.data.remesh_voxel_size = size
    ob.data.remesh_voxel_adaptivity = 0.0
    bpy.ops.object.voxel_remesh()


def smooth_verts(ob, iters=1, lam=0.5):
    """이웃 평균 쪽으로 살짝 당겨 뾰족한 잡티를 눕힌다는 뜻"""
    V = verts(ob)
    E = edges_arr(ob)
    for _ in range(iters):
        acc = np.zeros_like(V)
        cnt = np.zeros(len(V))
        np.add.at(acc, E[:, 0], V[E[:, 1]]); np.add.at(cnt, E[:, 0], 1)
        np.add.at(acc, E[:, 1], V[E[:, 0]]); np.add.at(cnt, E[:, 1], 1)
        avg = acc / np.maximum(cnt, 1)[:, None]
        V = V + (avg - V) * lam
    set_verts(ob, V)


def boolean(ob, cutter, op='DIFFERENCE'):
    """불리언으로 깎는다는 뜻(콧구멍·눈구멍처럼 파낼 때). 깎는 도형은 쓰고 지운다"""
    activate(ob)
    m = ob.modifiers.new('bool', 'BOOLEAN')
    m.operation = op
    m.object = cutter
    m.solver = 'MANIFOLD'
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def bevel(ob, width=0.0015, angle_deg=35.0, segments=1):
    """각진 모서리만 살짝 깎는다는 뜻(돌 모서리가 닳은 느낌)"""
    activate(ob)
    m = ob.modifiers.new('bev', 'BEVEL')
    m.width = width
    m.segments = segments
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle_deg)
    bpy.ops.object.modifier_apply(modifier=m.name)


def decimate(ob, target, keep=None):
    """삼각형 수를 target 근처로 줄인다는 뜻(곡률 큰 곳을 남기는 collapse 방식)"""
    activate(ob)
    t = ob.modifiers.new('tri', 'TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier=t.name)
    cur = tris(ob)
    if cur <= target:
        return
    m = ob.modifiers.new('dec', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = target / cur
    if keep:
        m.vertex_group = keep
        m.vertex_group_factor = 3.0
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=m.name)


def shade(ob, angle_deg=38.0):
    """각 이상 꺾인 모서리는 그대로 각지게, 나머지는 매끈하게 법선을 정한다는 뜻"""
    activate(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle_deg))


def weld(ob, dist=1e-5):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bm.to_mesh(ob.data)
    bm.free()


def clean_loose(ob, min_faces=12):
    """떠다니는 작은 조각(리메시 찌꺼기)을 지운다는 뜻"""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    seen, drop = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, comp = [f], []
        seen.add(f.index)
        while stack:
            c = stack.pop(); comp.append(c)
            for e in c.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index); stack.append(g)
        if len(comp) < min_faces:
            drop.extend(comp)
    if drop:
        bmesh.ops.delete(bm, geom=drop, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()


def box_uv(ob, scale=1.0, name='UVMap'):
    """면이 향한 큰 축으로 미터 좌표를 펴 쓰는 상자 투영 UV 라는 뜻. 알갱이 텍스처를 미터 기준으로 입히는 자리"""
    me = ob.data
    if name in me.uv_layers:
        me.uv_layers.remove(me.uv_layers[name])
    layer = me.uv_layers.new(name=name)
    P = verts(ob)
    uv = np.zeros((len(me.loops), 2))
    for poly in me.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            p = P[me.loops[li].vertex_index]
            if ax >= ay and ax >= az:
                uv[li] = (p[1], p[2])
            elif ay >= az:
                uv[li] = (p[0], p[2])
            else:
                uv[li] = (p[0], p[1])
    layer.data.foreach_set('uv', (uv * scale).ravel())
    me.uv_layers.active = layer


def vertex_ao(ob, rays=28, dist=0.14, seed=7, name='Color', tone=None, floor=0.0):
    """정점마다 주변이 얼마나 막혔는지(0 어둡다~1 밝다)를 광선으로 재서 정점색에 넣는다는 뜻(접합부 AO, R23)"""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bvh = BVHTree.FromBMesh(bm)
    rng = np.random.default_rng(seed)
    dirs = rng.normal(size=(rays, 3))
    dirs /= np.linalg.norm(dirs, axis=1)[:, None]
    P, N = verts(ob), normals(ob)
    ao = np.ones(len(P))
    for i in range(len(P)):
        n = Vector(N[i])
        hit = 0.0
        for d in dirs:
            dv = Vector(d)
            if dv.dot(n) < 0:
                dv = -dv
            w = dv.dot(n)
            r = bvh.ray_cast(Vector(P[i]) + n * 0.0015, dv, dist)
            if r[0] is not None:
                hit += w * (1.0 - r[3] / dist * 0.6)
        ao[i] = 1.0 - hit / (rays * 0.5)
    bm.free()
    ao = np.clip(ao, 0.0, 1.0)
    ao = ao * ao * (3 - 2 * ao) * 0.7 + ao * 0.3
    ao = floor + (1.0 - floor) * ao   # 가장 어두운 곳도 floor 아래로는 안 간다는 뜻(작은 부재가 새까맣게 뭉치지 않게)
    if name in me.color_attributes:
        me.color_attributes.remove(me.color_attributes[name])
    ca = me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    col = np.stack([ao, ao, ao, np.ones_like(ao)], 1)
    if tone is not None:   # 정점마다 기본색(선형 RGB)을 곱해 구워 넣는다는 뜻. 재질이 정점색을 그대로 쓰는 경우
        t = np.asarray(tone(verts(ob)), float)
        col[:, :3] = col[:, :3] * t
    ca.data.foreach_set('color', col.ravel())
    me.color_attributes.active_color = ca
    return ao


def nearest_tag(ob_src, face_tags, V):
    """합치기 전 조각의 태그를 리메시한 정점에 옮긴다는 뜻(가장 가까운 면의 태그)"""
    bm = bmesh.new()
    bm.from_mesh(ob_src.data)
    bvh = BVHTree.FromBMesh(bm)
    out = np.zeros(len(V))
    for i, p in enumerate(V):
        r = bvh.find_nearest(Vector(p))
        out[i] = face_tags[r[2]] if r[2] is not None else 0.0
    bm.free()
    return out
