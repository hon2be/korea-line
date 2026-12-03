# 모델 스크립트들이 같이 쓰는 마무리 순서: 좌표 변환, 합치기, LOD 복제, 마감(스무스·UV·정점 AO), LOD 별 내보내기
import math
import os
import bpy
import numpy as np
from . import mesh_ops as M
from .export_glb import export_glb


def xform(vf, rot=(0, 0, 0), scale=1.0, loc=(0, 0, 0)):
    """(정점, 면) 조각을 회전(라디안, XYZ 순) · 크기 · 이동한다는 뜻"""
    V, F = vf
    V = np.asarray(V, float) * scale
    rx, ry, rz = rot
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    V = V @ (Rz @ Ry @ Rx).T + np.asarray(loc, float)
    return V, F


def rotate_about(P, pivot, angle):
    """(앞, 위) 평면에서 pivot 을 축으로 아래쪽으로 angle 만큼 돌린 좌표(턱 벌리기 같은 곳)라는 뜻. P 는 (f, z)"""
    pf, pz = pivot
    f, z = P
    c, s = math.cos(angle), math.sin(angle)
    return pf + (f - pf) * c + (z - pz) * s, pz + (z - pz) * c - (f - pf) * s


def lod_copy(src, name, target):
    ob = src.copy()
    ob.data = src.data.copy()
    ob.name = name
    ob.data.name = name
    bpy.context.scene.collection.objects.link(ob)
    M.decimate(ob, target)
    return ob


def join(objs, name):
    """여러 오브젝트를 한 메시로 합친다는 뜻(얇은 수염처럼 리메시에서 빼 둔 조각을 나중에 붙일 때)"""
    M.activate(objs[0])
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def finish(ob, seed, tone=None, ao_dist=0.12, ao_rays=24, smooth_deg=40.0, ao_floor=0.0):
    M.shade(ob, smooth_deg)
    M.box_uv(ob, 1.0)
    return M.vertex_ao(ob, rays=ao_rays, dist=ao_dist, seed=seed, tone=tone, floor=ao_floor)


def export_lods(obs, outdir, stem):
    """LOD 이름(detail·mid·far)별로 stem-LOD.glb 를 내보내고 (파일목록, 크기, 삼각형) 을 돌려준다는 뜻"""
    files, sizes, tri = [], {}, {}
    for name, ob in obs.items():
        fn = f'{stem}-{name}.glb'
        sizes[name] = export_glb(ob, os.path.join(outdir, fn))
        tri[name] = M.tris(ob)
        files.append(fn)
    return files, sizes, tri
