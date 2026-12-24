"""Assemble a room, bake its light layers and export it.
Run: blender -b --factory-startup -P tools/build_rooms.py -- <room> [--preview file.png] [--bake size samples]
Blender axes: Z up, the tank stands at the origin, its front faces -Y. Units are meters."""
import bpy, bmesh, sys, os, json, math, random
import numpy as np
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.cache')
args = sys.argv[sys.argv.index('--') + 1:]
ROOM = args[0]
OUT = os.path.join(CACHE, 'rooms'); os.makedirs(OUT, exist_ok=True)
DIM = {k: v.get('dimensions', [2000, 2000]) for k, v in json.load(open(f'{CACHE}/meta/_textures.json', encoding='utf-8')).items()}
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
random.seed(4)
HX, HY, HZ = 4.0, 3.6, 3.1                      # half width, half depth, ceiling height
lights = {'window': [], 'lamps': [], 'tank': []}
noshadow = []
MATS = {}


def principled(m):
    m.use_nodes = True
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def tex_mat(tex, tint=(1, 1, 1), rough=1.0, size=1024, scale=1.0, key=None, wash=None, amount=0):
    """tint multiplies the photo; wash paints over it (sRGB) by `amount`."""
    key = key or f'{tex}-{tint}-{scale}-{wash}'
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new(key); b = principled(m); nt = m.node_tree
    def im(kind, color):
        p = f'{CACHE}/textures/{tex}_{kind}.jpg'
        if not os.path.exists(p): return None
        i = bpy.data.images.load(p); i = i.copy(); i.name = f'{key}_{kind}'
        i.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
        if i.size[0] > size: i.scale(size, size)
        px = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(px); px = px.reshape(-1, 4)
        if kind == 'diff': px[:, :3] = np.clip(px[:, :3] * np.array(tint), 0, 1)
        if kind == 'diff' and wash: px[:, :3] = px[:, :3] * (1 - amount) + np.array(wash) * amount
        if kind == 'arm': px[:, 1] = np.clip(px[:, 1] * rough, .05, 1)
        i.pixels.foreach_set(px.ravel()); i.update(); i.pack()
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = i
        return t
    d, n, a = im('diff', True), im('nor', False), im('arm', False)
    nt.links.new(d.outputs[0], b.inputs['Base Color'])
    if n:
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    if a:
        s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(a.outputs[0], s.inputs[0])
        nt.links.new(s.outputs[1], b.inputs['Roughness']); nt.links.new(s.outputs[2], b.inputs['Metallic'])
    m['meters'] = DIM.get(tex, [2000])[0] / 1000 * scale
    MATS[key] = m
    return m


def flat_mat(name, color, rough=.6, metal=0, emit=None):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); b = principled(m)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 1
    m['meters'] = 1.0
    MATS[name] = m
    return m


def add_mesh(name, bm, mat):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    return o


def box(mat, a, b, bevel=.0, turn=False, loc=None, rot=0, name='box'):
    """Axis-aligned box with real-world texture scale. turn swaps the grain direction."""
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector([mix(a[i], b[i], v.co[i] + .5) for i in range(3)])
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, profile=.6, affect='EDGES')
    uv = bm.loops.layers.uv.new('UVMap'); k = mat['meters']
    off = (.37, .61) if name in ('wall', 'floor', 'ceiling') else (random.random(), random.random())
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co
            u, v = ((c.y, c.z), (c.x, c.z), (c.x, c.y))[ax]
            if turn: u, v = v, u
            l[uv].uv = (u / k + off[0], v / k + off[1])
        f.smooth = False
    o = add_mesh(name, bm, mat)
    if loc is not None or rot:
        o.matrix_world = Matrix.Translation(loc or (0, 0, 0)) @ Matrix.Rotation(rot, 4, 'Z')
    return o


def mix(a, b, t): return a + (b - a) * t


def wall(mat, side, z0, z1, holes=(), thick=.2, inset=0, turn=False, span=None):
    """One wall as slabs around rectangular openings. holes: (center, width, bottom, top)."""
    L = HX if side in 'NS' else HY
    lo, hi = span or (-L, L)
    d0 = (HY if side in 'NS' else HX) - inset
    cuts = sorted((c - w / 2, c + w / 2, b, t) for c, w, b, t in holes)
    segs, x = [], lo
    for l, r, b, t in cuts:
        segs.append((x, l, z0, z1))
        if b > z0: segs.append((l, r, z0, min(b, z1)))
        if t < z1: segs.append((l, r, max(t, z0), z1))
        x = r
    segs.append((x, hi, z0, z1))
    for l, r, b, t in segs:
        if r - l < .005 or t - b < .005: continue
        sgn = 1 if side in 'NE' else -1
        p, q = sorted((sgn * d0, sgn * (d0 + thick)))
        o = box(mat, (l, p, b), (r, q, t), turn=turn, name='wall') if side in 'NS' else box(mat, (p, l, b), (q, r, t), turn=turn, name='wall')


def window(side, c, w, b, t, frame, panes=(2, 3), depth=.2, bar=.035, curtain=None):
    d = HY if side in 'NS' else HX
    sgn = 1 if side in 'NE' else -1
    def bx(u0, u1, z0, z1, p0, p1, m=frame, bev=.004):
        p0, p1 = sorted((sgn * (d + p0), sgn * (d + p1)))
        if side in 'NS': box(m, (u0, p0, z0), (u1, p1, z1), bev, turn=(z1 - z0) < (u1 - u0), name='win')
        else: box(m, (p0, u0, z0), (p1, u1, z1), bev, turn=(z1 - z0) < (u1 - u0), name='win')
    l, r, fr = c - w / 2, c + w / 2, .06
    for a0, a1, z0, z1 in ((l, l + fr, b, t), (r - fr, r, b, t), (l, r, b, b + fr), (l, r, t - fr, t)):
        bx(a0, a1, z0, z1, .06, .13)
    for i in range(1, panes[0]):
        x = l + w * i / panes[0]; bx(x - bar / 2, x + bar / 2, b, t, .08, .11)
    for i in range(1, panes[1]):
        z = b + (t - b) * i / panes[1]; bx(l, r, z - bar / 2, z + bar / 2, .08, .11)
    # casing and sill
    for a0, a1, z0, z1 in ((l - .1, l, b - .02, t + .1), (r, r + .1, b - .02, t + .1), (l - .1, r + .1, t, t + .12)):
        bx(a0, a1, z0, z1, -.025, .03)
    bx(l - .14, r + .14, b - .05, b, -.08, .1)
    if curtain:
        for e, s in ((l - .22, 1), (r + .22, -1)):
            drape(curtain, side, e, s, .02, t + .22)
        bx(l - .55, r + .55, t + .2, t + .225, -.13, -.105, flat_mat('brass', (.55, .38, .16), .3, 1))


def drape(mat, side, x, s, z0, z1, w=.42):
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); n = 60; rows = 14
    d = HY if side in 'NS' else HX; sgn = 1 if side in 'NE' else -1
    grid = []
    for j in range(rows + 1):
        h = j / rows; row = []
        for i in range(n + 1):
            u = i / n
            fold = .035 * math.sin(u * 2 * math.pi * 6 + math.sin(h * 3) * .5) * (.75 + .25 * math.sin(h * 5 + u * 9))
            px = x + (u - .5) * w * (1 + .1 * math.sin(h * 3)); py = sgn * (d - .12 + fold)
            row.append(bm.verts.new((px, py, mix(z0, z1, h)) if side in 'NS' else (py, px, mix(z0, z1, h))))
        grid.append(row)
    k = mat['meters']
    for j in range(rows):
        for i in range(n):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])); f.smooth = True
            for l, (a, b_) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                l[uv].uv = (a / n * w * 2.2 / k, b_ / rows * (z1 - z0) / k)
    o = add_mesh('drape', bm, mat)
    o.modifiers.new('s', 'SOLIDIFY').thickness = .006


def rug(mat, x, y, w, d, rot=0):
    box(mat, (-w / 2, -d / 2, .001), (w / 2, d / 2, .014), .004, loc=(x, y, 0), rot=rot, name='rug')


def prop(name, x, y, z=0, rot=0, size=None, tris=9000, tilt=(0, 0), pick=None, shadow=True, tint=None):
    """Import a Poly Haven model, stand it on z, optionally scale its largest side to `size`."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{CACHE}/models/{name}/{name}.gltf')
    new = [o for o in bpy.data.objects if o not in before]
    for o in new: o.animation_data_clear()
    meshes = [o for o in new if o.type == 'MESH']
    if pick is not None:
        meshes.sort(key=lambda o: o.name); keep = [meshes[i] for i in pick]
        for o in meshes:
            if o not in keep: bpy.data.objects.remove(o)
        meshes = keep
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.data = o.data.copy(); o.data.transform(mw); o.matrix_world = Matrix()
    for o in new:
        try:
            if o.type != 'MESH': bpy.data.objects.remove(o)
        except ReferenceError: pass
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    n = len(o.data.polygons)
    if n > tris:
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n
        bpy.ops.object.modifier_apply(modifier='d')
    P = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    lo, hi = P.min(0), P.max(0)
    k = size / max(hi - lo) if size else 1
    c = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]))
    o.matrix_world = (Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Rotation(math.radians(tilt[0]), 4, 'X')
                      @ Matrix.Rotation(math.radians(tilt[1]), 4, 'Y') @ Matrix.Scale(k, 4) @ Matrix.Translation(-c))
    o.name = name
    if not shadow: noshadow.append(o)
    print('  ', name, 'size', [round(float(v) * k, 2) for v in hi - lo], 'tris', len(o.data.polygons))
    return o


BOOKS = [(.22, .035, .03), (.05, .09, .07), (.045, .06, .12), (.30, .20, .09), (.10, .05, .03), (.42, .34, .22), (.16, .02, .04), (.03, .03, .035), (.25, .12, .04), (.07, .12, .12)]


def books(x0, x1, y, z, rot=0, origin=(0, 0), depth=.17, tall=.27, fill=.93, pal=None):
    """A shelf row of books, spines toward -Y before rotation."""
    pal = pal or BOOKS
    R = Matrix.Translation((*origin, 0)) @ Matrix.Rotation(rot, 4, 'Z')
    x = x0
    while x < x1 - .05:
        if random.random() > fill:
            x += random.uniform(.05, .2); continue
        run = random.randint(1, 6); c = random.choice(pal); w = random.uniform(.018, .048); h = tall * random.uniform(.68, .97)
        i_mat = flat_mat('book%d' % pal.index(c), c, .55)
        for _ in range(run):
            if x + w > x1: return
            hh, dd = h * random.uniform(.985, 1.0), depth * random.uniform(.85, 1)
            bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
            for v in bm.verts:
                v.co = Vector((x + (v.co.x + .5) * w, y + (v.co.y + .5) * dd, z + (v.co.z + .5) * hh))
            sp = [e for e in bm.edges if all(v.co.y < y + .001 for v in e.verts) and abs(e.verts[0].co.z - e.verts[1].co.z) > .05]
            bmesh.ops.bevel(bm, geom=sp, offset=w * .3, segments=2, affect='EDGES')
            bm.loops.layers.uv.new('UVMap')
            o = add_mesh('book', bm, i_mat); o.matrix_world = R
            if hh > .16 and random.random() < .6:      # gilt bands on the spine
                g = flat_mat('gilt', (.62, .44, .17), .35, .9)
                for q in (.14, .82):
                    b = box(g, (x + .002, y - .0012, z + hh * q), (x + w - .002, y + .004, z + hh * q + .006), name='gilt'); b.matrix_world = R
            x += w + .0012
        x += random.choice((0, 0, .004, .02))


def bookcase(mat, w, h, d, shelves, rot, x, y, tall=.27, pal=None, base=.42):
    """Built-in case, back against a wall. Origin is the middle of the back edge."""
    R = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(rot, 4, 'Z')
    def b(a, c, bev=.004, turn=False):
        o = box(mat, a, c, bev, turn=turn, name='case'); o.matrix_world = R
    n = max(1, round(w / .95)); pw = w / n
    b((-w / 2, -.03, 0), (w / 2, 0, h))
    b((-w / 2 - .02, -d - .06, 0), (w / 2 + .02, 0, .1), turn=True)
    b((-w / 2 - .02, -d - .07, base), (w / 2 + .02, 0, base + .035), turn=True)
    b((-w / 2 - .05, -d - .06, h - .09), (w / 2 + .05, 0, h), turn=True)
    b((-w / 2 - .08, -d - .10, h - .03), (w / 2 + .08, 0, h + .02), turn=True)
    for i in range(n + 1):
        X = -w / 2 + i * pw
        b((X - .025, -d - .015, 0), (X + .025, 0, h))
    for i in range(n):                                  # cupboard doors
        X = -w / 2 + i * pw
        for k in (0, 1):
            l = X + .035 + k * (pw - .07) / 2; r = l + (pw - .07) / 2 - .008
            b((l, -d - .02, .12), (r, -d + .01, base - .01))
            b((l + .06, -d - .027, .18), (r - .06, -d - .01, base - .07), .008)
    for j in range(shelves):
        z = base + .035 + j * (h - .1 - base - .035) / shelves
        if j: b((-w / 2, -d, z - .025), (w / 2, 0, z), .003, True)
        for i in range(n):
            X = -w / 2 + i * pw
            books(X + .04, X + pw - .04, -d + .03, z, rot, (x, y), tall=tall, pal=pal)


def plate(name, side, c, z, w, frame=None):
    """A framed natural history print of one of the fish."""
    p = f'{CACHE}/plates/{name}.jpg'; im = bpy.data.images.load(p); h = w * im.size[1] / im.size[0]
    m = bpy.data.materials.new('plate-' + name); b = principled(m); t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im
    m.node_tree.links.new(t.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .35
    d = HY if side in 'NS' else HX; sgn = 1 if side in 'NE' else -1; f = frame or flat_mat('steel', (.022, .023, .026), .45, .6)
    def bx(u0, u1, z0, z1, p1):
        a, q = sorted((sgn * (d - .032), sgn * (d - p1)))
        return box(f, (u0, a, z0), (u1, q, z1), .002, name='frame') if side in 'NS' else box(f, (a, u0, z0), (q, u1, z1), .002, name='frame')
    e = .018
    bx(c - w / 2 - e, c + w / 2 + e, z - e, z, .062); bx(c - w / 2 - e, c + w / 2 + e, z + h, z + h + e, .062)
    bx(c - w / 2 - e, c - w / 2, z, z + h, .062); bx(c + w / 2, c + w / 2 + e, z, z + h, .062)
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); y = sgn * (d - .045)
    # u runs left to right as seen from inside the room
    flip = {'N': 1, 'S': -1, 'E': -1, 'W': 1}[side]
    vs = [bm.verts.new((c + flip * a * w / 2, y, z + k * h) if side in 'NS' else (y, c + flip * a * w / 2, z + k * h)) for a, k in ((-1, 0), (1, 0), (1, 1), (-1, 1))]
    fc = bm.faces.new(vs)
    for l, q in zip(fc.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[uv].uv = q
    add_mesh('print', bm, m)


def lamp(kind, loc, energy, color, radius=.05, group='lamps', size=None, aim=None, spot=None):
    l = bpy.data.lights.new('lamp', kind); l.energy = energy; l.color = color
    if kind == 'AREA':
        l.shape = 'RECTANGLE'; l.size, l.size_y = size
    else: l.shadow_soft_size = radius
    if kind == 'SPOT': l.spot_size, l.spot_blend = math.radians(spot), .8
    o = bpy.data.objects.new('lamp', l); o.location = loc; sc.collection.objects.link(o)
    d = Vector(aim) - Vector(loc) if aim else Vector((0, 0, -1))
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    lights[group].append((l, energy))
    return o


def bulb(loc, r, color, name='bulb'):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r)
    for f in bm.faces: f.smooth = True
    bm.loops.layers.uv.new('UVMap')
    o = add_mesh('bulb', bm, flat_mat(name, (1, .9, .75), .4, 0, color)); o.location = loc
    noshadow.append(o)
    return o


def cylinder(mat, loc, r, h, seg=32, rot=(0, 0, 0), r2=None, shadow=True):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        f.smooth = len(f.verts) == 4
        for l in f.loops: l[uv].uv = (math.atan2(l.vert.co.y, l.vert.co.x) * r / mat['meters'], l.vert.co.z / mat['meters'])
    o = add_mesh('cyl', bm, mat); o.location = loc; o.rotation_euler = rot
    if not shadow: noshadow.append(o)
    return o


def shell(floor, ceiling, wall_mat, holes, floor_turn=False, wall_turn=False):
    box(floor, (-HX, -HY, -.1), (HX, HY, 0), turn=floor_turn, name='floor')
    box(ceiling, (-HX - .2, -HY - .2, HZ), (HX + .2, HY + .2, HZ + .12), name='ceiling')
    for s in 'NSEW':
        wall(wall_mat, s, 0, HZ, holes.get(s, ()), turn=wall_turn)


def skirting(mat, holes, h=.12, t=.02):
    for s in 'NSEW':
        wall(mat, s, 0, h, [q for q in holes.get(s, ()) if q[2] < h], thick=t, inset=t)


def door(side, c, mat, trim, w=.92, h=2.1):
    d = HY if side in 'NS' else HX; sgn = 1 if side in 'NE' else -1
    def bx(u0, u1, z0, z1, p0, p1, m):
        p0, p1 = sorted((sgn * (d - p0), sgn * (d - p1)))
        return box(m, (u0, p0, z0), (u1, p1, z1), .005, name='door') if side in 'NS' else box(m, (p0, u0, z0), (p1, u1, z1), .005, name='door')
    bx(c - w / 2, c + w / 2, .01, h, 0, .03, mat)
    for a, b, e, f in ((.12, .95, .1, .43), (.12, .95, .53, .86), (1.1, 1.95, .1, .43), (1.1, 1.95, .53, .86)):
        bx(c - w / 2 + e * w, c - w / 2 + f * w + .05, a, b, .03, .04, mat)
    bx(c - w / 2 - .1, c - w / 2, 0, h + .1, 0, .05, trim); bx(c + w / 2, c + w / 2 + .1, 0, h + .1, 0, .05, trim)
    bx(c - w / 2 - .1, c + w / 2 + .1, h, h + .1, 0, .05, trim)
    k = bulb((0, 0, 0), .028, (0, 0, 0), 'knob'); noshadow.remove(k)
    k.data.materials[0] = flat_mat('brass', (.55, .38, .16), .3, 1)
    p = sgn * (d - .09); k.location = (c + w * .4, p, 1.0) if side in 'NS' else (p, c + w * .4, 1.0)


# ---------- rooms ----------
def library():
    global HZ
    HZ = 3.3
    wood = tex_mat('rosewood_veneer1', (.62, .46, .36), .75)
    green = tex_mat('painted_plaster_wall', (.30, .42, .36), .9, wash=(.17, .27, .23), amount=.6)
    brass = flat_mat('brass', (.55, .38, .16), .3, 1)
    holes = {'N': [(0, 1.7, .55, 2.75)]}
    shell(tex_mat('herringbone_parquet', (.72, .58, .48), .7, 2048), tex_mat('painted_plaster_wall', wash=(.74, .68, .58), amount=.75), green, holes)
    velvet = tex_mat('poly_wool_herringbone', (.42, .07, .06), 1, 512)
    window('N', 0, 1.7, .55, 2.75, wood, (4, 5), curtain=velvet)
    for s in 'SEW': wall(wood, s, 0, 1.05, (), thick=.03, inset=.03)
    for s in 'SEW': wall(wood, s, 1.05, 1.1, (), thick=.05, inset=.05, turn=True)
    for s in 'NSEW': wall(wood, s, HZ - .14, HZ, (), thick=.09, inset=.09, turn=True)
    bookcase(wood, 2.6, HZ - .14, .32, 6, 0, -2.62, HY)
    bookcase(wood, 2.6, HZ - .14, .32, 6, 0, 2.62, HY)
    bookcase(wood, 2.85, HZ - .14, .32, 6, -math.pi / 2, HX, .95)
    prop('vintage_grandfather_clock_01', HX - .30, -1.25, 0, -90)
    prop('sofa_02', -HX + .62, .55, 0, 90, tris=16000)
    prop('fancy_picture_frame_01', -HX + .06, .55, 1.62, 90, 1.25)
    prop('fancy_picture_frame_02', -HX + .06, -1.2, 1.55, 90, .85)
    prop('side_table_tall_01', -HX + .42, 2.35, 0, 0)
    prop('marble_bust_01', -HX + .42, 2.35, .76, 60, .5)
    prop('round_wooden_table_01', -HX + .75, -1.55, 0, 0, 1.0)
    prop('vintage_oil_lamp', -HX + .75, -1.55, .72, 0, .55, shadow=False)
    prop('book_encyclopedia_set_01', -HX + 1.0, -1.35, .72, 40, .3, pick=None, tris=3000)
    prop('ArmChair_01', 1.9, -HY + .75, 0, 200)
    prop('ArmChair_01', -1.5, -HY + .75, 0, 165)
    prop('side_table_tall_01', .3, -HY + .5, 0, 0)
    prop('mantel_clock_01', .3, -HY + .5, .76, 180, .42)
    gilt = flat_mat('giltframe', (.42, .29, .12), .4, .8)
    plate('angelfish', 'S', .3, 1.45, .62, gilt); plate('yellow-tang', 'S', -1.5, 1.45, .55, gilt); plate('discus', 'S', 1.75, 1.45, .55, gilt)
    door('S', 3.0, wood, wood)
    rug(tex_mat('fabric_pattern_07', (.55, .42, .36), 1, 1024, .5), 0, -.1, 4.6, 3.6)
    c = prop('Chandelier_02', 0, -2.0, HZ - .95, 0, tris=16000, shadow=False)
    lamp('POINT', (-HX + .75, -1.55, 1.15), 45, (1, .56, .24), .07); bulb((-HX + .75, -1.55, 1.12), .02, (1, .62, .28))
    for i in range(6):
        a = i / 6 * 2 * math.pi
        lamp('POINT', (.3 * math.cos(a), -2.0 + .3 * math.sin(a), HZ - .62), 20, (1, .62, .32), .05)
    for X, Y, r in ((-2.62, HY - .50, 0), (2.62, HY - .50, 0)):
        lamp('AREA', (X, Y, HZ - .2), 34, (1, .64, .34), size=(2.3, .04), aim=(X, Y + .14, 0))
    lamp('AREA', (HX - .5, .95, HZ - .2), 34, (1, .64, .34), size=(.04, 2.6), aim=(HX - .36, .95, 0))
    lamp('SPOT', (-HX + .8, .55, 2.9), 70, (1, .72, .45), .03, aim=(-HX, .55, 1.9), spot=75)
    return dict(hdri='qwantani_dusk_2', strength=1.6, turn=150, sun=((.35, 1, .75), 2.2, (.45, .60, 1), .02))


def cabin():
    logs = tex_mat('wood_trunk_wall', (1.35, 1.12, .92), 1, 2048)
    beam = tex_mat('raw_plank_wall', (.74, .54, .38), 1, 1024)
    stone = tex_mat('plaster_stone_wall_01', (1.0, .94, .88), 1, 2048)
    holes = {'N': [(1.75, 1.9, .85, 2.35)], 'W': [(.2, 1.5, .85, 2.2)]}
    shell(tex_mat('weathered_brown_planks', (1.0, .78, .60), .9, 2048), tex_mat('raw_plank_wall', (.95, .76, .58)), logs, holes, True, True)
    window('N', 1.75, 1.9, .85, 2.35, beam, (3, 2)); window('W', .2, 1.5, .85, 2.2, beam, (2, 2))
    for y in (-2.7, -.9, .9, 2.7): box(beam, (-HX, y - .1, HZ - .24), (HX, y + .1, HZ), .01, turn=True, name='beam')
    box(beam, (-.11, -HY, HZ - .42), (.11, HY, HZ - .22), .01, turn=True)
    for x, y in ((-HX, -HY), (HX, -HY), (-HX, HY), (HX, HY)):
        sx, sy = -math.copysign(1, x), -math.copysign(1, y)
        box(beam, tuple(sorted((x, x + sx * .18))) [0:1] + tuple(sorted((y, y + sy * .18)))[0:1] + (0,), tuple(sorted((x, x + sx * .18)))[1:2] + tuple(sorted((y, y + sy * .18)))[1:2] + (HZ,), .01)
    # stone hearth on the back wall
    X = -1.75
    box(stone, (X - 1.0, HY - .62, 0), (X - .48, HY, 1.45), .03); box(stone, (X + .48, HY - .62, 0), (X + 1.0, HY, 1.45), .03)
    box(stone, (X - .5, HY - .62, .98), (X + .5, HY, 1.45), .02); box(stone, (X - .72, HY - .45, 1.4), (X + .72, HY, HZ), .03)
    box(stone, (X - 1.15, HY - 1.05, 0), (X + 1.15, HY - .5, .10), .02)
    soot = flat_mat('soot', (.018, .015, .013), .95)
    box(soot, (X - .5, HY - .06, 0), (X + .5, HY - .02, 1.0)); box(soot, (X - .49, HY - .6, .0), (X + .49, HY - .05, .03))
    box(beam, (X - 1.12, HY - .74, 1.45), (X + 1.12, HY, 1.56), .015, turn=True)
    bark = tex_mat('wood_trunk_wall', (.35, .25, .18), 1, 512, .4, 'bark')
    for i, (dx, dy, z, a) in enumerate(((-.12, -.36, .10, .12), (.12, -.24, .10, -.2), (.0, -.30, .22, .5), (.05, -.42, .11, -.05))):
        cylinder(bark, (X + dx, HY + dy, z + .02), .055, .62 - .06 * i, 14, (math.pi / 2, 0, math.pi / 2 + a), shadow=False)
    prop('Lantern_01', X + .8, HY - .36, 1.56, 20, .34, shadow=False)
    prop('mantel_clock_01', X, HY - .32, 1.56, 0, .44)
    prop('ceramic_vase_02', X - .75, HY - .34, 1.56, 0, .26)
    prop('Rockingchair_01', X + 1.35, HY - 1.35, 0, 35)
    prop('wicker_basket_01', X - 1.4, HY - .55, 0, 10, .62)
    for i in range(7):
        cylinder(bark, (X - 1.4 + (i % 4 - 1.5) * .11, HY - .55, .13 + (i // 4) * .10), .05, .48, 12, (math.pi / 2, 0, .1 * (i % 3 - 1)))
    prop('wooden_axe', X + 1.12, HY - .16, 0, 20, .78, tilt=(-12, 0))
    prop('wooden_table_02', HX - .6, .5, 0, 90)
    prop('Lantern_01', HX - .55, .9, .78, 70, .36, shadow=False); prop('wooden_bowl_01', HX - .6, .15, .78, 0, .3)
    prop('wooden_stool_01', HX - 1.25, .2, 0, 20); prop('wooden_stool_01', HX - 1.2, .95, 0, 70)
    prop('ArmChair_01', -HX + .8, -1.5, 0, 70); prop('tree_stump_01', -HX + .55, -.5, 0, 0, .55)
    prop('sofa_02', .6, -HY + .62, 0, 180, tris=16000); prop('throw_pillows_01', 1.1, -HY + .72, .46, 165, .75)
    prop('fancy_picture_frame_01', .6, -HY + .05, 1.6, 180, 1.0)
    door('E', -2.2, beam, beam)
    rug(tex_mat('fabric_pattern_07', (1.15, .62, .48), 1, 1024, .7), 0, 0, 4.2, 3.2)
    lamp('POINT', (X, HY - .42, .38), 190, (1, .36, .09), .16); lamp('POINT', (X, HY - .72, .30), 90, (1, .40, .12), .12)
    lamp('POINT', (X + .8, HY - .36, 1.70), 20, (1, .58, .25), .03); bulb((X + .8, HY - .36, 1.70), .016, (1, .6, .28))
    lamp('POINT', (HX - .55, .9, .93), 26, (1, .58, .25), .03); bulb((HX - .55, .9, .93), .016, (1, .6, .28))
    prop('lantern_chandelier_01', 1.9, -1.9, HZ - .95, 0, .7, tris=9000, shadow=False)
    lamp('POINT', (1.9, -1.9, HZ - .72), 110, (1, .60, .30), .07); bulb((1.9, -1.9, HZ - .72), .035, (1, .62, .32))
    return dict(hdri='snowy_forest', strength=4.5, turn=60, fire=(X, HY - .32, .16), tint=(.62, .78, 1.0))


def loft():
    global HZ
    HZ = 3.2
    white = tex_mat('white_plaster_02', wash=(.90, .89, .87), amount=.86); brick = tex_mat('whitewashed_brick', (1.25, 1.22, 1.18), 1, 2048)
    black = flat_mat('steel', (.022, .023, .026), .45, .6)
    oak = tex_mat('oak_wood_planks', (1.0, .92, .82), .8, 1024)
    holes = {'N': [(0, 5.6, .35, 3.0)], 'E': [(.4, 3.0, .35, 3.0)]}
    shell(tex_mat('laminate_floor_02', (1.25, 1.16, 1.04), .75, 2048), white, white, holes, True)
    wall(brick, 'W', 0, HZ, (), thick=.03, inset=.03)
    window('N', 0, 5.6, .35, 3.0, black, (5, 3), bar=.04); window('E', .4, 3.0, .35, 3.0, black, (3, 3), bar=.04)
    skirting(white, {}, .1)
    prop('modern_wooden_cabinet', -HX + .32, .6, 0, 90)
    prop('ceramic_vase_01', -HX + .3, 1.2, .66, 0, .36); prop('ceramic_vase_02', -HX + .32, .95, .66, 0, .24); prop('potted_plant_04', -HX + .32, -.1, .66, 0, .30)
    plate('blue-tang', 'W', -.15, 1.30, .56); plate('angelfish', 'W', .62, 1.30, .56); plate('discus', 'W', 1.39, 1.30, .56)
    prop('steel_frame_shelves_03', -HX + .28, -1.9, 0, 90)
    pal = [(.75, .72, .66), (.16, .22, .26), (.60, .33, .17), (.30, .35, .30), (.85, .83, .80), (.45, .12, .08)]
    prop('mid_century_lounge_chair', 2.75, 2.35, 0, -45); prop('modern_arm_chair_01', 3.1, -1.9, 0, -120); prop('modern_arm_chair_01', 1.7, -2.85, 0, -170)
    prop('modern_coffee_table_01', 2.55, -2.35, 0, 30); prop('side_table_01', 3.55, 1.6, 0, -90, .45); prop('potted_plant_04', 3.55, 1.6, .42, 0, .22)
    prop('potted_plant_02', -3.3, 2.95, 0, 40, 1.05, tris=14000); prop('potted_plant_01', -2.65, 3.15, 0, 0, .75, tris=12000); prop('potted_plant_01', 3.5, 3.1, 0, 90, 1.15, tris=12000)
    prop('industrial_pipe_lamp', -HX + .35, 1.75, .66, 100, .45, shadow=False)
    rug(tex_mat('poly_wool_herringbone', (1.5, 1.45, 1.36), 1, 1024), 0, -.2, 4.4, 3.4)
    plate('goldfish', 'E', -1.9, 1.3, .6)
    door('S', -2.6, white, white)
    box(oak, (-1.4, -HY + .02, 1.5), (1.2, -HY + .26, 1.54), .004, turn=True)
    books(-1.3, .1, -.20, 1.54, math.pi, (0, -HY + .02), pal=pal, tall=.26); prop('ceramic_vase_01', .7, -HY + .14, 1.54, 0, .28)
    for x, y in ((2.3, -2.2),):
        prop('modern_ceiling_lamp_01', x, y, HZ - 1.05, 0, 1.05, shadow=False); lamp('POINT', (x, y, HZ - .92), 130, (1, .76, .52), .13)
    lamp('POINT', (-HX + .45, 1.72, .96), 20, (1, .68, .38), .05)
    for y in (-1.2, .3, 1.8): lamp('SPOT', (-HX + 1.0, y, HZ - .05), 95, (1, .76, .52), .04, aim=(-HX, y, 1.2), spot=80)
    for y in (-1.2, .3, 1.8): cylinder(black, (-HX + 1.0, y, HZ - .06), .045, .12, 20, shadow=False)
    box(black, (-HX + .985, -1.6, HZ - .02), (-HX + 1.015, 2.2, HZ))
    return dict(hdri='hotel_rooftop_balcony', strength=3.4, turn=90)


def clinic():
    wallp = tex_mat('white_plaster_02', wash=(.91, .91, .88), amount=.9); sage = tex_mat('painted_plaster_wall', wash=(.55, .67, .61), amount=.85)
    oak = tex_mat('oak_wood_planks', (1.35, 1.26, 1.12), .8, 1024); white = flat_mat('laminate', (.80, .80, .78), .35)
    alu = flat_mat('alu', (.65, .66, .67), .35, .9)
    holes = {'W': [(0, 3.4, .95, 2.5)], 'N': [(-2.2, 1.7, .95, 2.5)]}
    shell(tex_mat('terrazzo_tiles', wash=(.80, .79, .76), amount=.62, rough=.6, size=2048), wallp, wallp, holes)
    for s in 'NSEW': wall(sage, s, 0, .92, (), thick=.012, inset=.012)
    for s in 'NSEW': wall(oak, s, .92, .97, (), thick=.025, inset=.025, turn=True)
    window('W', 0, 3.4, .95, 2.5, white, (3, 1)); window('N', -2.2, 1.7, .95, 2.5, white, (2, 1))
    blind = flat_mat('blind', (.86, .86, .83), .5)
    for i in range(11):
        z = 2.46 - i * .032
        box(blind, (-HX - .03, -1.64, z), (-HX + .02, 1.64, z + .003)); box(blind, (-3.0, HY - .02, z), (-1.4, HY + .03, z + .003))
    # reception desk
    box(oak, (1.35, HY - 1.25, 0), (3.5, HY - 1.17, 1.08), .004); box(white, (1.28, HY - 1.36, 1.08), (3.57, HY - .95, 1.12), .006)
    box(oak, (1.35, HY - 1.2, 0), (1.43, HY - .35, 1.08), .004); box(white, (1.43, HY - 1.17, .70), (3.5, HY - .55, .74), .004)
    prop('clipboard', 2.0, HY - 1.15, 1.12, 160, .32, tilt=(0, 0)); prop('potted_plant_04', 3.2, HY - 1.15, 1.12, 0, .24)
    box(oak, (1.4, HY - .3, 1.55), (3.6, HY - .02, 1.585), .003, turn=True); box(oak, (1.4, HY - .3, 1.98), (3.6, HY - .02, 2.015), .003, turn=True)
    pal = [(.80, .80, .78), (.22, .38, .40), (.55, .62, .58), (.72, .70, .64), (.16, .25, .32)]
    books(1.5, 2.6, -.27, 1.585, 0, (0, HY), tall=.30, pal=pal); books(2.3, 3.5, -.27, 2.015, 0, (0, HY), tall=.30, pal=pal)
    prop('ceramic_vase_01', 3.2, HY - .16, 1.585, 0, .3); prop('ceramic_vase_02', 1.7, HY - .16, 2.015, 0, .24)
    for y in (-.95, -.15, .65): prop('modern_arm_chair_01', HX - .55, y, 0, -90, tris=7000)
    prop('side_table_01', HX - .4, -1.65, 0, -90, .5); prop('office_notepads', HX - .4, -1.65, .47, 20, .42, tris=1500)
    for x in (-1.3, -.5): prop('modern_arm_chair_01', x, -HY + .55, 0, 180, tris=7000)
    prop('coffee_table_round_01', .6, -HY + .75, 0, 0, .95); prop('potted_plant_04', .6, -HY + .75, .40, 0, .2)
    plate('clownfish', 'E', -.62, 1.42, .55, white); plate('yellow-tang', 'E', .12, 1.42, .55, white); plate('goldfish', 'E', .86, 1.42, .55, white)
    plate('royal-gramma', 'S', -.9, 1.42, .62, white); prop('wall_clock', .45, HY - .05, 2.1, 0, .34)
    prop('potted_plant_02', -3.4, 3.0, 0, 0, 1.05, tris=14000); prop('potted_plant_01', -3.45, -3.05, 0, 0, 1.25, tris=12000); prop('potted_plant_01', 3.5, 2.0, 0, 50, 1.0, tris=12000)
    door('S', 2.6, oak, white)
    for x in (-2.2, 2.2):
        for y in (-1.8, 1.8):
            box(alu, (x - .62, y - .32, HZ - .02), (x + .62, y + .32, HZ - .001))
            box(flat_mat('panel', (.9, .9, .88), .6, 0, (1, .96, .90)), (x - .59, y - .29, HZ - .024), (x + .59, y + .29, HZ - .012))
            lamp('AREA', (x, y, HZ - .03), 75, (1, .95, .88), size=(1.18, .58))
    return dict(hdri='suburban_garden', strength=3.4, turn=20)


info = {'library': library, 'cabin': cabin, 'loft': loft, 'clinic': clinic}[ROOM]()

# ---------- light layers ----------
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
nt = w.node_tree; bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(f"{CACHE}/hdris/{info['hdri']}.hdr")
mp = nt.nodes.new('ShaderNodeMapping'); tc = nt.nodes.new('ShaderNodeTexCoord')
nt.links.new(tc.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], env.inputs[0])
nt.links.new(env.outputs[0], bg.inputs[0]); mp.inputs['Rotation'].default_value[2] = math.radians(info['turn'])
if 'tint' in info:
    mx = nt.nodes.new('ShaderNodeVectorMath'); mx.operation = 'MULTIPLY'; mx.inputs[1].default_value = info['tint']
    nt.links.new(env.outputs[0], mx.inputs[0]); nt.links.new(mx.outputs[0], bg.inputs[0])
if 'sun' in info:
    d, e, c, r = info['sun']; l = bpy.data.lights.new('sun', 'SUN'); l.energy, l.color, l.angle = e, c, r
    o = bpy.data.objects.new('sun', l); sc.collection.objects.link(o); o.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler(); lights['window'].append((l, e))
# the lit tank: glow out of four sides and up to the ceiling
for a in range(4):
    n = Vector((math.sin(a * math.pi / 2), -math.cos(a * math.pi / 2), 0)); ln = 1.4 if a % 2 == 0 else .55
    p = n * (.30 if a % 2 == 0 else .76) + Vector((0, 0, 1.18))
    lamp('AREA', p, 6.5 * ln, (.62, .86, 1), group='tank', size=(ln, .5), aim=p + n)
lamp('AREA', (0, 0, 1.52), 5, (.7, .9, 1), group='tank', size=(1.3, .5), aim=(0, 0, 3))
stand = box(flat_mat('stand', (.1, .1, .1)), (-.75, -.29, 0), (.75, .29, .82), name='stand')


def layer(name):
    for k, ls in lights.items():
        for l, e in ls: l.energy = e if k == name or name == 'all' else 0
    bg.inputs[1].default_value = info['strength'] if name in ('window', 'all') else 0
    stand.hide_render = name in ('window', 'lamps')


sc.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
for d in pr.devices: d.use = True
sc.cycles.device = 'GPU'
for o in noshadow: o.visible_shadow = False
if '--preview' in args:
    sc.cycles.samples = 48; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.lens = 21; sc.collection.objects.link(cam); sc.camera = cam
    base = args[args.index('--preview') + 1]; layer('all')
    for i, (p, t) in enumerate((((.6, -3.1, 1.6), (-.1, 1, 1.2)), ((-1.0, 3.0, 1.7), (.4, -1.5, 1.0)))):
        cam.location = p; cam.rotation_euler = (Vector(t) - Vector(p)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{base}-{i}.png'; bpy.ops.render.render(write_still=True)

if '--bake' in args:
    i = args.index('--bake'); size, samples = int(args[i + 1]), int(args[i + 2])
    obs = [o for o in sc.objects if o.type == 'MESH' and o is not stand]
    deps = bpy.context.evaluated_depsgraph_get()
    for o in obs:
        if o.modifiers:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(deps)); o.modifiers.clear(); o.data = me
        if not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
        o.data.uv_layers[0].name = 'UVMap'
        while len(o.data.uv_layers) > 1: o.data.uv_layers.remove(o.data.uv_layers[-1])
        o.data.uv_layers.new(name='LM')
        for a in [a.name for a in o.data.color_attributes]: o.data.color_attributes.remove(o.data.color_attributes[a])
    def join(group, name):
        bpy.ops.object.select_all(action='DESELECT')
        for o in group: o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        if len(group) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active; o.name = name
        o.data.uv_layers.active = o.data.uv_layers['LM']
        return o
    for o in obs: o.data = o.data.copy() if o.data.users > 1 else o.data
    parts = [join([o for o in obs if o not in noshadow], 'room')]
    if noshadow: parts.append(join(noshadow, 'fixtures')); parts[1].visible_shadow = False
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.0006, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    print('unwrapped', sum(len(o.data.polygons) for o in parts))
    target = bpy.data.images.new('LM', size, size, float_buffer=True, alpha=True); target.colorspace_settings.name = 'Non-Color'
    for m in {s.material for o in parts for s in o.material_slots}:
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = target; n.name = 'BAKE'
        u = m.node_tree.nodes.new('ShaderNodeUVMap'); u.uv_map = 'LM'; u.name = 'BAKEUV'; m.node_tree.links.new(u.outputs[0], n.inputs[0])
        for t in m.node_tree.nodes: t.select = False
        n.select = True; m.node_tree.nodes.active = n
        b = next((x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None)
        if b: b.inputs['Emission Strength'].default_value = 0
    for o in parts: o.data.uv_layers['UVMap'].active_render = True
    sc.cycles.samples = samples; sc.cycles.max_bounces = 6; sc.cycles.sample_clamp_indirect = 4
    sc.render.bake.margin = 6; sc.render.bake.use_clear = True
    for name in lights:
        layer(name)
        target.pixels.foreach_set(np.zeros(size * size * 4, np.float32))
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, use_clear=True, margin=6)
        px = np.empty(size * size * 4, np.float32); target.pixels.foreach_get(px)
        np.save(f'{OUT}/{ROOM}-{name}.npy', px.reshape(size, size, 4)[::-1, :, :3].astype(np.float16))
        print('baked', name, float(px.reshape(-1, 4)[:, :3].max()))
    for m in {s.material for o in parts for s in o.material_slots}:
        for k in ('BAKE', 'BAKEUV'): m.node_tree.nodes.remove(m.node_tree.nodes[k])
        b = next((x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None)
        if b and m.name.split('.')[0] in ('bulb', 'panel'): b.inputs['Emission Strength'].default_value = 1
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{ROOM}.glb', use_selection=True, export_format='GLB', export_animations=False, export_yup=True, export_image_format='AUTO')
    json.dump({'hdri': info['hdri'], 'turn': info['turn'], 'tint': info.get('tint', (1, 1, 1)), 'strength': info['strength'], 'fire': info.get('fire'), 'half': [HX, HY, HZ]}, open(f'{OUT}/{ROOM}.json', 'w'))
    print('done', ROOM)
