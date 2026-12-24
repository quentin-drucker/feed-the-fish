"""Tank props from Poly Haven, normalized: base at 0, centered, largest side = 1, one named node each.
Run: blender -b --factory-startup -P tools/build_props.py"""
import bpy, os
import numpy as np
from mathutils import Matrix
C = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache')
SETS = {   # file: [(asset, [part indices or None], triangle budget)]
    'stone': [('boulder_01', None, 9000), ('rock_09', None, 7000), ('rock_07', None, 7000), ('namaqualand_boulder_04', None, 7000), ('namaqualand_boulder_05', None, 7000), ('stone_01', None, 6000)],
    'slate': [('moon_rock_01', None, 6000), ('moon_rock_03', None, 7000), ('moon_rock_05', None, 6000)],
    'wood': [('dry_branches_medium_01', 'each', 9000), ('dead_quiver_branch_01', None, 9000), ('dead_quiver_branch_02', None, 9000), ('dead_tree_trunk_02', None, 12000)],
    'ruin': [('ship_pinnace', None, 40000), ('treasure_chest', None, 5000), ('antique_ceramic_vase_01', None, 5000), ('marble_bust_01', None, 9000), ('planter_pot_clay', None, 4000), ('lambis_shell', None, 7000)],
    'leaf': [('anthurium_botany_01', 'each', 5000), ('fern_02', 'each', 6000), ('calathea_orbifolia_01', 'each', 5000), ('moss_01', None, 26000)],
}
os.makedirs(C + '/props', exist_ok=True)
for fname, items in SETS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    done = []
    for name, parts, tris in items:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=f'{C}/models/{name}/{name}.gltf')
        new = [o for o in bpy.data.objects if o not in before]
        ms = sorted([o for o in new if o.type == 'MESH'], key=lambda o: o.name)
        for o in ms:
            mw = o.matrix_world.copy(); o.parent = None; o.animation_data_clear(); o.data = o.data.copy(); o.data.transform(mw); o.matrix_world = Matrix()
        for o in new:
            if o not in ms: bpy.data.objects.remove(o)
        if parts != 'each' and len(ms) > 1:
            bpy.ops.object.select_all(action='DESELECT')
            for o in ms: o.select_set(True)
            bpy.context.view_layer.objects.active = ms[0]; bpy.ops.object.join(); ms = [bpy.context.view_layer.objects.active]
        for i, o in enumerate(ms):
            bpy.context.view_layer.objects.active = o
            n = sum(len(p.vertices) - 2 for p in o.data.polygons)
            if n > tris:
                m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; bpy.ops.object.modifier_apply(modifier='d')
            P = np.array([v.co for v in o.data.vertices]); lo, hi = P.min(0), P.max(0); k = 1 / max(hi - lo)
            o.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
            o.name = name + (f'_{i}' if parts == 'each' else ''); done.append(o)
            print('prop', fname, o.name, n, np.round((hi - lo) * k, 2))
    bpy.ops.object.select_all(action='DESELECT')
    for o in done: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{C}/props/{fname}.glb', use_selection=True, export_format='GLB', export_animations=False, export_yup=True)
