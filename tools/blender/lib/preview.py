# 모델 확인용 4면 미리보기(Workbench 렌더). 앞·옆·뒤 비스듬·위에서 찍어 한 장으로 붙인다는 뜻
import math
import bpy
import numpy as np
from mathutils import Vector


def _look(cam, target, eye):
    d = Vector(target) - Vector(eye)
    cam.location = eye
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def render_views(obs, out_path, views=None, size=640, focus=None, dist=2.2, lens=70, cavity=True, vcol=False):
    """obs 를 네 방향에서 찍어 out_path 한 장(2x2)으로 저장한다.
    views: [(이름, 방위각도, 올려다봄 각도)] 정면은 -Y 쪽"""
    views = views or [('front', 0, 8), ('right', 90, 8), ('3q-back', 215, 20), ('top', 20, 62)]
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.film_transparent = False
    sc.world = bpy.data.worlds.new('w') if sc.world is None else sc.world
    sc.world.color = (0.55, 0.62, 0.72)
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'VERTEX' if vcol else 'SINGLE'   # vcol 이면 칠한 정점색을 그대로 본다는 뜻
    sh.single_color = (0.78, 0.72, 0.66)
    sh.show_cavity = cavity
    sh.cavity_type = 'BOTH'
    sh.cavity_ridge_factor = 1.2
    sh.cavity_valley_factor = 1.6
    sh.show_shadows = True
    sh.shadow_intensity = 0.4
    sc.view_settings.view_transform = 'Standard'
    cam_d = bpy.data.cameras.new('cam')
    cam_d.lens = lens
    cam = bpy.data.objects.new('cam', cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    if focus is None:
        pts = np.vstack([np.array([v.co[:] for v in o.data.vertices]) for o in obs])
        focus = (pts.min(0) + pts.max(0)) / 2
    imgs = []
    for name, az, el in views:
        a, e = math.radians(az), math.radians(el)
        # 방위 0 은 정면(-Y 쪽에서 +Y 를 봄), 90 은 오른쪽(+X 쪽)
        eye = (focus[0] + dist * math.sin(a) * math.cos(e), focus[1] - dist * math.cos(a) * math.cos(e), focus[2] + dist * math.sin(e))
        _look(cam, focus, eye)
        tmp = out_path.replace('.png', f'-{name}.png')
        sc.render.filepath = tmp
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(tmp)
        px = np.array(im.pixels[:]).reshape(size, size, 4)
        imgs.append(px)
        bpy.data.images.remove(im)
        import os
        os.remove(tmp)
    # 블렌더 이미지는 아래 줄이 먼저라서, 읽는 순서(왼쪽 위부터)가 되게 아래·위 줄을 바꿔 붙인다는 뜻
    first = np.concatenate(imgs[:2], axis=1)
    second = np.concatenate(imgs[2:4], axis=1)
    sheet = np.concatenate([second, first], axis=0)
    out = bpy.data.images.new('sheet', width=size * 2, height=size * 2, alpha=True)
    out.pixels = sheet.ravel().tolist()
    out.filepath_raw = out_path
    out.file_format = 'PNG'
    out.save()
    bpy.data.objects.remove(cam, do_unlink=True)
    return out_path
