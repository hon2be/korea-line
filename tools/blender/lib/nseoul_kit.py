# N서울타워 모델 스크립트들이 같이 쓰는 마무리: 인자 읽기, 조각 → 오브젝트, 정점 AO + 기본색 굽기, LOD 별 내보내기, 4면 미리보기
import os
import sys
import numpy as np
import bpy

from . import mesh_ops as M
from . import relief as RL
from .paint import srgb_to_linear, write_color
from .export_glb import export_glb_multi, update_manifest
from .preview import render_views

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))


def parse(default_seed=7):
    """블렌더 스크립트 뒤 `--` 인자: --seed --out --preview --size --views --no-manifest --only"""
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'seed': default_seed, 'out': os.path.join(ROOT, 'assets', 'models'), 'preview': None, 'manifest': True, 'only': None, 'size': 700}
    i = 0
    while i < len(a):
        k = a[i]
        if k == '--seed': o['seed'] = int(a[i + 1]); i += 1
        elif k == '--out': o['out'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--preview': o['preview'] = os.path.abspath(a[i + 1]); i += 1
        elif k == '--size': o['size'] = int(a[i + 1]); i += 1
        elif k == '--only': o['only'] = a[i + 1].split(','); i += 1
        elif k == '--views':
            o['views'] = [(f'v{n}', float(v.split(',')[0]), float(v.split(',')[1])) for n, v in enumerate(a[i + 1].split(';'))]; i += 1
        elif k == '--no-manifest': o['manifest'] = False
        i += 1
    return o


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make(name, vf):
    """(정점, 면) 조각(three 좌표)을 블렌더 오브젝트로 만든다는 뜻. 비어 있으면 None"""
    V, F = vf
    if len(V) == 0 or not F:
        return None
    return RL.sheet_object(name, V, F)


def bake(obs, colors, seed, rays=22, dist=0.9, floor=0.38, smooth=35.0):
    """오브젝트 묶음({이름: ob})에 부드러운 법선 → 전체를 합친 복제본으로 정점 AO → 이름별 기본색 × AO 를 정점색에 굽는다는 뜻.
    colors[이름] 은 선형 RGB 세 값이다. 합친 복제본으로 재서 조각끼리 맞닿은 골(창틀·유리)도 어두워진다"""
    names = [k for k, v in obs.items() if v is not None]
    for k in names:
        M.shade(obs[k], smooth)
    dups = []
    for k in names:
        d = obs[k].copy(); d.data = obs[k].data.copy()
        bpy.context.scene.collection.objects.link(d)
        dups.append(d)
    joined = RL.join_objects(dups, 'ao_tmp') if len(dups) > 1 else dups[0]
    M.shade(joined, smooth)
    ao = M.vertex_ao(joined, rays=rays, dist=dist, seed=seed)
    bpy.data.objects.remove(joined, do_unlink=True)
    pos = 0
    for k in names:
        n = len(obs[k].data.vertices)
        a = floor + (1.0 - floor) * ao[pos:pos + n]
        pos += n
        write_color(obs[k], np.asarray(colors[k], float)[None, :] * a[:, None])
        M.box_uv(obs[k], 1.0)
    return {k: M.tris(obs[k]) for k in names}


def export_lod(obs, outdir, fname):
    """한 LOD 의 메시들을 한 glb 에 이름 붙여 담는다는 뜻. (파일 크기, 메시별 삼각형)"""
    live = [o for o in obs.values() if o is not None]
    size = export_glb_multi(live, os.path.join(outdir, fname))
    return size, {k: M.tris(v) for k, v in obs.items() if v is not None}


def lin(c):
    return srgb_to_linear(c)


def preview(opts, groups, dist, focus=None, lens=40, views=None, vcol=True):
    """groups: [ob...] 를 4면 미리보기로 저장한다는 뜻"""
    if not opts['preview']:
        return
    render_views(groups, opts['preview'], views=opts.get('views') or views, size=opts['size'], dist=dist, lens=lens, focus=focus, cavity=False, vcol=vcol)


def manifest(opts, entry):
    if opts['manifest']:
        update_manifest(os.path.join(opts['out'], 'manifest.json'), entry)
