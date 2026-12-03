# 정점색 칠하기: 위치 함수로 색을 정해 정점 AO 와 곱해 COLOR_0 에 굽는다는 뜻 (재질이 정점색을 알베도로 쓰는 부품용)
import numpy as np
from .mesh_ops import verts, vertex_ao


def srgb_to_linear(c):
    """0xRRGGBB 정수나 (r,g,b) 0~1 sRGB 를 선형 값으로 바꾼다는 뜻 (three 쪽 rgb() 와 같은 값이 나온다)"""
    if isinstance(c, int):
        c = ((c >> 16 & 255) / 255.0, (c >> 8 & 255) / 255.0, (c & 255) / 255.0)
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def write_color(ob, rgb, name='Color'):
    """정점마다 선형 RGB(N,3)를 정점색으로 쓴다는 뜻"""
    me = ob.data
    if name in me.color_attributes:
        me.color_attributes.remove(me.color_attributes[name])
    ca = me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    col = np.concatenate([np.clip(rgb, 0, None), np.ones((len(rgb), 1))], 1)
    ca.data.foreach_set('color', col.ravel())
    me.color_attributes.active_color = ca


def paint_with_ao(ob, color_fn, rays=26, dist=0.05, seed=7, ao_floor=0.25):
    """color_fn(V)->(N,3) 선형색을 칠하고, 정점 AO 를 구해 곱해서 굽는다는 뜻. 반환은 AO 배열.
    vertex_ao 가 정점색에 흑백을 먼저 쓰므로 그 값을 읽어 곱한다"""
    V = verts(ob)
    base = np.asarray(color_fn(V), float)
    ao = vertex_ao(ob, rays=rays, dist=dist, seed=seed)
    k = ao_floor + (1.0 - ao_floor) * ao
    write_color(ob, base * k[:, None])
    return ao


def paint_faces_with_ao(ob, color_fn, rays=26, dist=0.05, seed=7, ao_floor=0.25, corners=False):
    """면 한 장 안은 같은 색(면 중심 위치로 정함)을 칠하고 정점 AO 를 곱한다는 뜻. 계단식 단청 판처럼 색 경계가 면 경계와 같아야 하는 부품용.
    정점색이 아니라 모서리(코너) 색이라 정점이 면마다 갈라져 나간다"""
    import bpy
    from .mesh_ops import activate
    activate(ob)
    t = ob.modifiers.new('tri', 'TRIANGULATE')   # 녹여 합친 큰 다각형은 중심이 엉뚱한 구역에 들어갈 수 있어서 삼각형으로 쪼갠 뒤 색을 정한다는 뜻
    bpy.ops.object.modifier_apply(modifier=t.name)
    me = ob.data
    ao = vertex_ao(ob, rays=rays, dist=dist, seed=seed)
    V = verts(ob)
    cen = np.array([V[list(p.vertices)].mean(0) for p in me.polygons])
    if corners:   # 계단식 판은 면 중심보다 꼭짓점 높이(어느 단 위에 있는 면인지)가 구역을 더 정확히 알려 준다는 뜻
        cor = np.array([V[list(p.vertices)] for p in me.polygons])
        base = np.asarray(color_fn(cen, cor), float)
    else:
        base = np.asarray(color_fn(cen), float)
    rgb = np.zeros((len(me.loops), 3))
    for pi, p in enumerate(me.polygons):
        for li in p.loop_indices:
            vi = me.loops[li].vertex_index
            rgb[li] = base[pi] * (ao_floor + (1.0 - ao_floor) * ao[vi])
    name = 'Color'
    if name in me.color_attributes:
        me.color_attributes.remove(me.color_attributes[name])
    ca = me.color_attributes.new(name, 'FLOAT_COLOR', 'CORNER')
    col = np.concatenate([rgb, np.ones((len(rgb), 1))], 1)
    ca.data.foreach_set('color', col.ravel())
    me.color_attributes.active_color = ca
    return ao
