"""Build every fish: paint maps, mesh, skeleton, GLB.
Run: blender -b --factory-startup -P tools/build_fish.py -- [species ...] [--preview out_dir]"""
import bpy, sys, os, json
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fishgen as G
from species import SPECIES, MORPHS

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
preview = args[args.index('--preview') + 1] if '--preview' in args else None
names = [a for a in args if a in SPECIES] or list(SPECIES)
OUT = os.path.join(HERE, '.cache', 'fish')
os.makedirs(OUT, exist_ok=True)


def image(name, arr, color=True):
    h, w = arr.shape[:2]
    px = np.ones((h, w, 4), np.float32)
    px[..., :arr.shape[2]] = arr[::-1]
    old = bpy.data.images.get(name)
    if old: bpy.data.images.remove(old)
    im = bpy.data.images.new(name, w, h, alpha=True)
    im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw = os.path.join(OUT, name + '.png')
    im.file_format = 'PNG'
    im.save()
    return im


def material(name, col, nrm, orm, blend, coat):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    def tex(im):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; return t
    c, n, o = tex(col), tex(nrm), tex(orm)
    nt.links.new(c.outputs['Color'], b.inputs['Base Color'])
    if blend: nt.links.new(c.outputs['Alpha'], b.inputs['Alpha'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(o.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], b.inputs['Roughness']); nt.links.new(sp.outputs['Blue'], b.inputs['Metallic'])
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = .08
    m.use_backface_culling = not blend
    return m


def build(name):
    sp = SPECIES[name]
    first = next(iter(MORPHS[name]))
    ims = {}
    for morph, fn in MORPHS[name].items():
        rgba, nrm, orm = G.bake(sp, fn)
        ims[morph] = image('%s-%s' % (name, morph), rgba)
        if morph == first:
            n, o = image(name + '-normal', nrm, False), image(name + '-orm', orm, False)
    V, F, UV, MAT, W, FLEX, J = G.mesh(sp, .7 if name in ('neon-tetra',) else 1.0)
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in V], [], F)
    uv = me.uv_layers.new(name='UVMap')
    li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li)
    uv.data.foreach_set('uv', np.array(UV, np.float32)[li].ravel())
    me.polygons.foreach_set('material_index', MAT)
    me.polygons.foreach_set('use_smooth', [True] * len(F))
    at = me.attributes.new('_FLEX', 'FLOAT', 'POINT'); at.data.foreach_set('value', np.array(FLEX, np.float32))
    for args_ in (('body', False, .25), ('fins', True, 0), ('eye', False, 1)):
        me.materials.append(material(args_[0], ims[first], n, o, args_[1], args_[2]))
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    arm = bpy.data.armatures.new(name + '-rig')
    rig = bpy.data.objects.new(name + '-rig', arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for b, (h, t, p) in J.items():
        e = arm.edit_bones.new(b); e.head, e.tail = h, t
    for b, (h, t, p) in J.items():
        if p: arm.edit_bones[b].parent = arm.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT')
    groups = {b: ob.vertex_groups.new(name=b) for b in J}
    for i, w in enumerate(W):
        for b, k in w.items():
            if k > .002: groups[b].add([i], float(k), 'REPLACE')
    ob.parent = rig
    ob.modifiers.new('rig', 'ARMATURE').object = rig
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True); rig.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), use_selection=True, export_format='GLB',
                              export_attributes=True, export_animations=False, export_yup=True, export_image_format='AUTO')
    print('built', name, len(V), 'verts', len(F), 'quads')
    return ob, rig, ims


def stage():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices: d.use = True
    sc.cycles.device = 'GPU'; sc.cycles.samples = 24; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 900, 620
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (.05, .11, .14, 1); bg.inputs[1].default_value = 1.2
    for loc, e, s in (((.5, 1, 2.4), 55, 1.2), ((1.8, 2, .3), 14, 1.5), ((-1.5, -1.5, 1), 25, 1)):
        l = bpy.data.lights.new('a', 'AREA'); l.energy = e; l.size = s
        o = bpy.data.objects.new('a', l); o.location = loc
        import mathutils
        o.rotation_euler = (-mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)
    c = bpy.data.cameras.new('c'); c.lens = 85
    co = bpy.data.objects.new('c', c); sc.collection.objects.link(co); sc.camera = co
    return co


def shoot(cam, loc, target, path, lens=85):
    import mathutils
    cam.location = loc; cam.data.lens = lens
    cam.rotation_euler = (mathutils.Vector(target) - mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
cam = stage() if preview or '--portraits' in args else None
for n in names:
    ob, rig, ims = build(n)
    if preview:
        os.makedirs(preview, exist_ok=True)
        ob.modifiers['rig'].show_render = True
        shoot(cam, (-.12, 4.6, .15), (-.12, 0, 0), os.path.join(preview, n + '-side.png'), 95 if n not in ('angelfish',) else 62)
        shoot(cam, (1.25, 1.3, .28), (.28, 0, -.01), os.path.join(preview, n + '-face.png'), 95)
    if '--portraits' in args:
        sc = bpy.context.scene; sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y = 1200, 900
        cam.data.type = 'ORTHO'
        P = np.array([v.co for v in ob.data.vertices]); lo, hi = P.min(0), P.max(0)
        cam.data.ortho_scale = max(hi[0] - lo[0], (hi[2] - lo[2]) * 4 / 3) * 1.04
        for morph, im in ims.items():
            for m in ob.data.materials:
                next(x for x in m.node_tree.nodes if x.type == 'TEX_IMAGE' and x.image.name.startswith(n + '-') and x.image.colorspace_settings.name == 'sRGB').image = im
            c = (lo + hi) / 2; shoot(cam, (c[0], 4.6, c[2]), (c[0], 0, c[2]), os.path.join(OUT, '%s-%s-portrait.png' % (n, morph)))
    ob.hide_render = True; ob.hide_viewport = True
json.dump({n: list(MORPHS[n]) for n in SPECIES}, open(os.path.join(OUT, 'morphs.json'), 'w'))
