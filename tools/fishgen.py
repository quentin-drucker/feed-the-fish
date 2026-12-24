"""Fish anatomy: body loft, fins and painted texture maps. Pure numpy; units are standard lengths
(snout to tail base = 1). Head points to +X, dorsal is +Z, the fish's left side is +Y."""
import numpy as np

SIZE = 2048
PI = np.pi


# ---------- small maths ----------
def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def paint(rgb, color, mask):
    return rgb + (np.array(color, float) - rgb) * mask[..., None]


def curve(points, power=1.0):
    """Monotone cubic through control points; power<1 warps x so noses come out round."""
    p = np.array(points, float)
    x, y = p[:, 0] ** power, p[:, 1]
    h = np.diff(x)
    d = np.diff(y) / h
    m = np.zeros_like(y)
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(y) - 1):
        if d[i - 1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])

    def f(q):
        q = np.clip(np.asarray(q, float) ** power, x[0], x[-1])
        i = np.clip(np.searchsorted(x, q, side='right') - 1, 0, len(h) - 1)
        t = (q - x[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h[i] * m[i]
                + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h[i] * m[i + 1])
    return f


def _hash(ix, iy, seed):
    n = (ix * 374761393 + iy * 668265263 + seed * 974711) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535.0


def noise(x, y, seed=0):
    ix, iy = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = x - ix, y - iy
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = _hash(ix, iy, seed), _hash(ix + 1, iy, seed)
    c, d = _hash(ix, iy + 1, seed), _hash(ix + 1, iy + 1, seed)
    return mix(mix(a, b, fx), mix(c, d, fx), fy)


def fbm(x, y, freq, seed=0, octaves=4):
    v, amp, tot = 0, .5, 0
    for o in range(octaves):
        v = v + amp * noise(x * freq, y * freq, seed + o * 17)
        tot += amp
        amp *= .5
        freq *= 2.03
    return v / tot


# ---------- body ----------
class Body:
    def __init__(self, sp):
        self.sp = sp
        zm = self.zm = (sp['top'][0][1] + sp['bot'][0][1]) / 2
        # lips meet in a thin line, then round over
        lip = lambda p: [(0, zm + np.sign(p[1][1] - zm) * .0015), (.0025, zm + (p[1][1] - zm) * .42)] + p[1:]
        self.top, self.bot = curve(lip(sp['top']), .5), curve(lip(sp['bot']), .5)
        self.wid = curve(sp['wid'], .5)
        self.gape = sp.get('gape', .028)
        self.keel = sp.get('keel', 1.15)

    def mid(self, s):
        """Height of the widest line: the mouth at the front, slightly above centre behind."""
        c = mix(self.bot(s), self.top(s), self.sp.get('mid', .5))
        return mix(self.zm, c, sstep(0, .16, s))

    def smooth(self, s, th):
        sn, cs = np.sin(th), np.cos(th)
        zt, zb, zc = self.top(s), self.bot(s), self.mid(s)
        z = np.where(sn > 0, zc + (zt - zc) * sn, zc + (zc - zb) * sn)
        y = self.wid(s) * np.abs(cs) ** self.keel
        back = self.gape * cs ** 2 * np.clip(1 - s / .12, 0, 1) ** 2
        return .5 - s - back, y, z

    def zr(self, s, z):
        zt, zb = self.top(s), self.bot(s)
        return (z - (zt + zb) / 2) / np.maximum((zt - zb) / 2, 1e-4)

    def gill(self, s, zr):
        """Signed distance behind the gill-cover edge (negative = on the cover)."""
        edge = self.sp.get('gill', .285) - .075 * (zr + .12) ** 2
        return s - edge, sstep(-.95, -.7, zr) * (1 - sstep(.28, .5, zr))

    def relief(self, s, th, z, fine):
        """Outward displacement. `fine` adds what only the normal map can carry."""
        zr = self.zr(s, z)
        g, gm = self.gill(s, zr)
        drop = .004 if fine else .016
        h = .011 * sstep(-.13, -.02, g) * (1 - sstep(-drop, drop, g)) * gm
        # preopercle crease
        h = h - .0025 * np.exp(-((g + .075) / .006) ** 2) * gm
        # lips
        h = h + .006 * np.exp(-((s - .008) / .008) ** 2) * (np.abs(np.sin(th)) ** .5)
        h = h - .0025 * np.exp(-((s - .03) / .007) ** 2)
        # brow ring around the eye
        ex, ez, er = self.sp['eye'][:3]
        d = np.hypot((s - ex), (z - ez)) / er
        h = h + er * .10 * np.exp(-((d - 1.13) / .16) ** 2)
        if not fine:
            h = h - er * .35 * (1 - sstep(.6, 1.05, d))
        return h

    def surface(self, s, th, fine=False):
        x, y, z = self.smooth(s, th)
        h = self.relief(s, th, z, fine)
        fade = np.abs(np.cos(th)) ** .5
        lip = np.exp(-(s / .02) ** 2)
        return x + h * lip * .5, y + h * fade, z + h * np.sin(th) * lip * sstep(.001, .01, s)

    def flank(self, s, z):
        """Point on the smooth left flank at a given height."""
        zt, zb, zc = self.top(s), self.bot(s), self.mid(s)
        sn = (z - zc) / (zt - zc if z > zc else zc - zb)
        return self.wid(s) * np.cos(np.arcsin(np.clip(sn, -1, 1))) ** self.keel


# ---------- fins ----------
class Fin:
    """A sheet of rays from a base line to an outline. t runs along the base, r along each ray."""

    def __init__(self, body, name, d):
        self.name, self.d, self.body = name, d, body
        k = np.array(d['tips'], float)          # t, back, up
        self.dx, self.dz = curve(k[:, [0, 1]]), curve(k[:, [0, 2]])
        self.rays = d['rays']

    def point(self, t, r):
        b, d = self.body, self.d
        if self.name in ('dorsal', 'anal', 'adipose'):
            s = mix(d['base'][0], d['base'][1], t)
            up = 1 if self.name != 'anal' else -1
            edge = b.top(s) if up > 0 else b.bot(s)
            bx, bz = .5 - s, edge - up * .018
            by = np.zeros_like(bx)
            tx, tz = bx - self.dx(t), edge + up * self.dz(t)
            ty = by
        elif self.name == 'caudal':
            s = .955
            zt, zb = b.top(s), b.bot(s)
            zc, hh = (zt + zb) / 2, (zt - zb) / 2 * .94
            bz = zc + hh * (2 * t - 1)
            bx = np.full_like(bz, .5 - s)
            by = np.zeros_like(bz)
            tx, tz, ty = .5 - 1 - self.dx(t), zc + self.dz(t), by
        else:                                   # paired fins, left side
            s0, z0, hh, out = d['base']
            y0 = b.flank(s0, z0)
            a = d.get('slant', 0)
            bz = z0 + hh * (t - .5) * np.cos(a)
            bx = .5 - s0 + hh * (t - .5) * np.sin(a) + .004
            by = np.full_like(bz, y0 - .006)
            l, u = self.dx(t), self.dz(t)
            tx, ty, tz = bx - l * np.cos(out), by + l * np.sin(out), bz + u
        bow = d.get('bow', .06) * np.sin(PI * r)
        x = mix(bx, tx, r)
        z = mix(bz, tz, r)
        y = mix(by, ty, r)
        ln = np.hypot(tx - bx, tz - bz)
        z = z + bow * ln * (1 if self.name not in ('anal', 'pelvic') else -1) * (0 if self.name == 'caudal' else 1)
        ripple = d.get('ripple', .012) * r * np.sin(t * 9 + r * 2.2) * ln / .25
        return x, y + ripple, z

    def shade(self, t, r):
        """Ray mask, membrane height, alpha, edge."""
        n = self.rays
        f = t * n
        i = np.floor(f)
        c = np.abs(f - i - .5) * 2               # 0 on the ray, 1 between rays
        spiny = 1 - sstep(self.d.get('spiny', 0) - .04, self.d.get('spiny', 0) + .02, t) if self.d.get('spiny') else np.zeros_like(t)
        fork = sstep(.35, .95, r) * (1 - spiny)
        c2 = np.abs(c - fork * .5) * (1 + fork * .4)
        w = mix(.30, .16, r) * mix(1, .8, spiny)
        ray = 1 - sstep(w * .45, w * 1.3, c2)
        seg = .5 + .5 * np.cos(r * 90 * self.d.get('seg', 1))
        jitter = (_hash(i.astype(np.int64), i.astype(np.int64) * 0 + 3, 5) - .5) * self.d.get('rag', .03)
        lim = .985 + jitter * .5 - .015 - c ** 2 * mix(.018, .14, spiny) * self.d.get('notch', 1)
        inside = 1 - sstep(lim - .012, lim, r)
        side = sstep(0, .006, t) * (1 - sstep(.994, 1, t))
        return ray, seg, spiny, inside * side, sstep(.80, .985, r / np.maximum(lim, .1))


CELLS = {   # u0, v0, u1, v1 in the atlas; the body takes the top half
    'body': (0, .5, 1, 1), 'dorsal': (0, .25, .36, .5), 'anal': (0, 0, .36, .25),
    'caudal': (.36, 0, .66, .5), 'pectoral': (.66, .25, 1, .5), 'pelvic': (.66, 0, .86, .25),
    'eye': (.86, .11, 1, .25), 'mouth': (.86, 0, 1, .055), 'adipose': (.86, .055, 1, .11),
}


def to_atlas(cell, u, v):
    a = CELLS[cell]
    p = 5 / SIZE
    return a[0] + p + u * (a[2] - a[0] - 2 * p), a[1] + p + v * (a[3] - a[1] - 2 * p)


def cell_grid(cell):
    """Pixel box (rows top-down) and local u,v at each texel, clamped so padding repeats the edge."""
    a = CELLS[cell]
    x0, x1 = round(a[0] * SIZE), round(a[2] * SIZE)
    y0, y1 = round((1 - a[3]) * SIZE), round((1 - a[1]) * SIZE)
    u = ((np.arange(x0, x1) + .5) / SIZE - a[0] - 5 / SIZE) / (a[2] - a[0] - 10 / SIZE)
    v = (1 - (np.arange(y0, y1) + .5) / SIZE - a[1] - 5 / SIZE) / (a[3] - a[1] - 10 / SIZE)
    U, V = np.meshgrid(np.clip(u, 0, 1), np.clip(v, 0, 1))
    return (slice(y0, y1), slice(x0, x1)), U, V


Q = 1.5                                         # ring spacing exponent: s = u**Q


def normals(x, y, z, h, strength=1.0):
    """Tangent-space normal of height h over the sampled surface (rows run from top v to bottom v)."""
    du = np.sqrt(np.gradient(x, axis=1) ** 2 + np.gradient(y, axis=1) ** 2 + np.gradient(z, axis=1) ** 2) + 1e-7
    dv = np.sqrt(np.gradient(x, axis=0) ** 2 + np.gradient(y, axis=0) ** 2 + np.gradient(z, axis=0) ** 2) + 1e-7
    gx = -np.gradient(h, axis=1) / np.maximum(du, 2e-5) * strength
    gy = np.gradient(h, axis=0) / np.maximum(dv, 2e-5) * strength
    gx, gy = np.clip(gx, -1.6, 1.6), np.clip(gy, -1.6, 1.6)
    n = np.stack([gx, gy, np.ones_like(gx)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5


def scales(sp, s, z, x):
    """Overlapping scales in a brick layout: per-scale id, height, and rim darkness."""
    n = sp.get('scales', 46)
    a, b = s * n, z * n * 1.05
    best_h, rim, ident = np.zeros_like(s), np.zeros_like(s), np.zeros_like(s)
    row0 = np.floor(a)
    # each scale is a disc whose centre lies ahead of its visible rear edge; front scales sit on top
    for k in range(0, 3):
        row = row0 - k
        off = (row % 2) * .5
        col = np.floor(b - off + .5)
        dy = b - off - col
        dx = a - row
        d = np.hypot(dx / 1.62, dy / .74)
        # the front-most scale covering this point wins, so walk from the front (k=2) last
        best_h = np.where(d < 1, (1 - .45 * d ** 2) * (.4 + .6 * dx / 1.62), best_h)
        rim = np.where(d < 1, sstep(.72, 1, d), rim)
        ident = np.where(d < 1, _hash(row.astype(np.int64), col.astype(np.int64), 11), ident)
    return best_h, rim, ident


def body_maps(sp, morph):
    body = Body(sp)
    box, U, V = cell_grid('body')
    s, th = U ** Q, (V - .5) * PI
    x, y, z = body.smooth(s, th)
    zr = body.zr(s, z)
    g, gm = body.gill(s, zr)
    sh, rim, ident = scales(sp, s, z, x)
    on = sstep(-.004, .02, g) if sp.get('naked_head', True) else np.ones_like(s)
    on = np.maximum(on, sstep(.05, .2, zr - .55) * sstep(.16, .26, s))
    amt = sp.get('scale_amt', 1.0) * on
    f1, f2 = fbm(x, z, 9, 3), fbm(x, z, 70, 8)
    P = dict(s=s, x=x, z=z, zr=zr, th=th, g=g, gm=gm, f1=f1, f2=f2, ident=ident, rim=rim, body=body, on=on)
    rgb, metal = morph(P, 'body')
    # shared anatomy: scale tone, gill shadow, lateral line, lip line, pores
    k = sp.get('scale_tone', .16)
    rgb = rgb * (1 + (amt * ((ident - .5) * k - rim * k * .9 + (sh - .5) * k * .5))[..., None])
    rgb = rgb * (1 - .46 * np.exp(-((g - .003) / .005) ** 2) * gm)[..., None]
    rgb = rgb * (1 - .16 * np.exp(-((g + .075) / .008) ** 2) * gm)[..., None]
    ll = .32 + .28 * np.exp(-((s - .38) / .22) ** 2)
    lat = np.exp(-((zr - ll) / .02) ** 2) * sstep(.27, .3, s)
    dots = lat * (np.cos(s * 2 * PI * sp.get('scales', 46)) > .1)
    rgb = rgb * (1 - .18 * dots)[..., None]
    rgb = rgb * (1 - .55 * np.exp(-(s / .006) ** 2))[..., None]
    nd = np.hypot(s - sp['eye'][0] * .56, z - mix(body.zm, sp['eye'][1], .72) - .012) / .0065
    rgb = rgb * (1 - .8 * (1 - sstep(.6, 1.1, nd)))[..., None]
    rgb = rgb * (.94 + .12 * f2)[..., None]
    h = body.relief(s, th, z, True) - body.relief(s, th, z, False) * (1 - np.exp(-((np.hypot(s - sp['eye'][0], z - sp['eye'][1]) / sp['eye'][2]) ** 2)))
    h = np.clip(h, -.008, .008) + amt * sh * .0016 * 46 / sp.get('scales', 46) + (1 - on) * f2 * .0007 - dots * .0004
    rough = np.clip(.40 - .12 * metal + rim * amt * .14 + (f2 - .5) * .12, .2, .9)
    return box, rgb, np.ones_like(s), normals(x, y, z, h, .85), rough, metal


def fin_maps(sp, morph, name):
    body = Body(sp)
    fin = Fin(body, name, sp['fins'][name])
    box, U, V = cell_grid(name)
    x, y, z = fin.point(U, V)
    ray, seg, spiny, inside, edge = fin.shade(U, V)
    P = dict(t=U, r=V, x=x, z=z, s=.5 - x, ray=ray, edge=edge, spiny=spiny, body=body,
             f1=fbm(x, z, 9, 3), f2=fbm(x, z, 70, 8), zr=np.zeros_like(x))
    rgb, metal = morph(P, name)
    a_mem = P.get('alpha', .8)
    rgb = rgb * mix(.88, 1.1, ray)[..., None] * mix(1, .93 + .1 * seg, ray * (1 - spiny))[..., None]
    fleshy = 1 - sstep(.04, .22, V)
    alpha = np.maximum(mix(a_mem, np.minimum(1, a_mem + .3), ray), fleshy) * inside
    h = ray * .0045 * (1 - V * .5) + ray * seg * .0006
    return box, rgb, alpha, normals(x, y, z, h, .8), np.full_like(x, .5), metal * .5


def eye_maps(sp):
    box, U, V = cell_grid('eye')
    x, y = U * 2 - 1, V * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    iris, ring = np.array(sp['iris'][0], float), np.array(sp['iris'][1], float)
    pr = .44 + .035 * np.cos(a)                 # pupil is drawn slightly forward
    fibre = noise(a * 24, r * 3, 4) * .5 + noise(a * 60, r * 6, 9) * .5
    rgb = np.ones(r.shape + (3,)) * iris * (.55 + .75 * fibre)[..., None]
    rgb = paint(rgb, ring, np.exp(-((r - pr - .035) / .035) ** 2) * .95)
    rgb = paint(rgb, iris * .35, sstep(.72, .92, r))
    if sp.get('eye_bar') is not None:
        rgb = paint(rgb, sp['eye_bar'], (1 - sstep(.3, .5, np.abs(x))) * .85)
    rgb = paint(rgb, (.008, .008, .01), 1 - sstep(pr - .02, pr + .012, r))
    rgb = paint(rgb, (.02, .02, .025), sstep(.9, 1.0, r))
    flat = np.stack([np.full_like(r, .5), np.full_like(r, .5), np.ones_like(r)], -1)
    return box, rgb, np.ones_like(r), flat, np.full_like(r, .3), .5 * sstep(.44, .52, r) * (1 - sstep(.75, .9, r))


def bake(sp, morph):
    """All maps for one species and color morph: rgba, normal, orm (occlusion, roughness, metal)."""
    rgba, nrm = np.zeros((SIZE, SIZE, 4)), np.zeros((SIZE, SIZE, 3)) + (.5, .5, 1)
    orm = np.zeros((SIZE, SIZE, 3)) + (1, .5, 0)
    parts = [body_maps(sp, morph), eye_maps(sp)] + [fin_maps(sp, morph, n) for n in sp['fins']]
    for box, rgb, a, n, ro, me in parts:
        rgba[box] = np.concatenate([np.clip(rgb, 0, 1), a[..., None]], -1)
        nrm[box], orm[box] = n, np.stack([np.ones_like(ro), ro, np.broadcast_to(me, ro.shape)], -1)
    box, U, V = cell_grid('mouth')
    rgba[box] = np.stack([mix(.30, .03, V), mix(.10, .01, V), mix(.09, .01, V), np.ones_like(U)], -1)
    return rgba, nrm, orm


# ---------- mesh ----------
SPINE = [.0, .30, .42, .52, .62, .71, .79, .87, .94, 1.0]   # joint positions behind the snout


def mesh(sp, detail=1.0):
    """Vertices, quads, uvs, material ids, bone weights and joint positions."""
    body = Body(sp)
    V, F, UV, MAT, W, FLEX = [], [], [], [], [], []
    tail_len = max(p[1] for p in sp['fins']['caudal']['tips'])
    joints = {'head': .30}
    chain = SPINE[1:] + [1 + tail_len * .33, 1 + tail_len * .68]
    names = ['spine%d' % i for i in range(len(chain))]

    def spine_weights(s):
        c = np.array(chain)
        if s <= c[0] - .06:
            return {'head': 1.0}
        if s < c[0] + .04:
            k = float(sstep(c[0] - .06, c[0] + .04, s))
            return {'head': 1 - k, 'spine0': k}
        mids = np.append((c[:-1] + c[1:]) / 2, c[-1] + .1)
        i = int(np.searchsorted(mids, s))
        if i == 0:
            return {'spine0': 1.0}
        if i >= len(mids):
            return {names[-1]: 1.0}
        k = (s - mids[i - 1]) / (mids[i] - mids[i - 1])
        return {names[i - 1]: 1 - k, names[i]: k}

    def add(points, uvs, mat, weights, flex, quads):
        o = len(V)
        V.extend(points); UV.extend(uvs); W.extend(weights); FLEX.extend(flex)
        F.extend([tuple(o + i for i in q) for q in quads]); MAT.extend([mat] * len(quads))

    # body: each side unrolls onto the same half of the atlas
    nr, nt = int(92 * detail), int(26 * detail)
    qs = np.linspace(0, 1, nr)
    ths = np.linspace(-PI / 2, PI / 2, nt)
    S, T = np.meshgrid(qs ** Q, ths, indexing='ij')
    X, Y, Z = body.surface(S, T)
    zr, (g, gm) = body.zr(S, Z), body.gill(S, body.zr(S, Z))
    Y[:, 0] = Y[:, -1] = 0
    ex, ez, er = sp['eye'][:3]
    for side in (1, -1):
        pts, uvs, ws = [], [], []
        for i in range(nr):
            for j in range(nt):
                pts.append((X[i, j], Y[i, j] * side, Z[i, j]))
                uvs.append(to_atlas('body', qs[i], j / (nt - 1)))
                w = spine_weights(S[i, j])
                jaw = float((1 - sstep(.02, .115, S[i, j])) * (1 - sstep(-.45, .0, np.sin(T[i, j]))))
                op = float(sstep(-.10, -.02, g[i, j]) * (1 - sstep(-.004, .012, g[i, j])) * gm[i, j]) * .8
                if jaw > 0 or op > 0:
                    w = {k: v * (1 - jaw) * (1 - op) for k, v in w.items()}
                    if jaw > 0: w['jaw'] = jaw * (1 - op)
                    if op > 0: w['gill_L' if side > 0 else 'gill_R'] = op
                ws.append(w)
        quads = [(i * nt + j, i * nt + j + 1, (i + 1) * nt + j + 1, (i + 1) * nt + j) for i in range(nr - 1) for j in range(nt - 1)]
        if side < 0:
            quads = [q[::-1] for q in quads]
        add(pts, uvs, 0, ws, [0] * len(pts), quads)
        # mouth lining, folded back from the lip ring
        pts, uvs, ws = [], [], []
        depths = [0, .012, .035, .06, .075]
        for k, dp in enumerate(depths):
            for j in range(nt):
                f = [1, .93, .8, .6, .02][k]
                pts.append((X[0, j] - dp * (1 - .3 * np.cos(T[0, j]) ** 2), Y[0, j] * side * f, body.zm + (Z[0, j] - body.zm) * f))
                uvs.append(to_atlas('mouth', j / (nt - 1), min(1, k / 2.2)))
                jw = (1 - k / 4) * float(1 - sstep(-.45, 0, np.sin(T[0, j])))
                ws.append({'head': 1 - jw, 'jaw': jw})
        quads = [(k * nt + j, (k + 1) * nt + j, (k + 1) * nt + j + 1, k * nt + j + 1) for k in range(len(depths) - 1) for j in range(nt - 1)]
        if side < 0:
            quads = [q[::-1] for q in quads]
        add(pts, uvs, 0, ws, [0] * len(pts), quads)
        # eye: a shallow dome turned slightly forward
        n1, n2 = 9, 26
        yaw = sp.get('eye_yaw', .16)
        cy = body.flank(ex, ez) - er * .42
        pts, uvs = [], []
        for a in range(n1):
            ph = a / (n1 - 1) * 1.45
            for b in range(n2):
                t = b / (n2 - 1) * 2 * PI
                lx, lz, ly = er * 1.04 * np.sin(ph) * np.cos(t), er * 1.04 * np.sin(ph) * np.sin(t), er * .86 * np.cos(ph)
                px, py = lx * np.cos(yaw) + ly * np.sin(yaw), ly * np.cos(yaw) - lx * np.sin(yaw)
                pts.append((.5 - ex - body.gape * 0 + px, (cy + py) * side, ez + lz))
                rr = ph / 1.45
                uvs.append(to_atlas('eye', .5 + .5 * rr * np.cos(t), .5 + .5 * rr * np.sin(t)))
        quads = [(a * n2 + b, a * n2 + b + 1, (a + 1) * n2 + b + 1, (a + 1) * n2 + b) for a in range(n1 - 1) for b in range(n2 - 1)]
        if side < 0:
            quads = [q[::-1] for q in quads]
        add(pts, uvs, 2, [{'head': 1.0}] * len(pts), [0] * len(pts), quads)

    for name, d in sp['fins'].items():
        fin = Fin(body, name, d)
        paired = name in ('pectoral', 'pelvic')
        na, nb = (int(34 * detail), int(14 * detail)) if not paired else (int(16 * detail), int(12 * detail))
        tt, rr = np.meshgrid(np.linspace(0, 1, na), np.linspace(0, 1, nb), indexing='ij')
        x, y, z = fin.point(tt, rr)
        for side in ((1, -1) if paired else (1,)):
            pts, uvs, ws, fl = [], [], [], []
            for i in range(na):
                for j in range(nb):
                    pts.append((x[i, j], y[i, j] * side, z[i, j]))
                    uvs.append(to_atlas(name, tt[i, j], rr[i, j]))
                    if paired:
                        ws.append({'%s_%s' % (name, 'L' if side > 0 else 'R'): 1.0})
                    elif name == 'caudal':
                        ws.append(spine_weights(.5 - x[i, j]))
                    else:                       # trailing tips lag behind their base
                        ws.append(spine_weights(.5 - mix(x[i, 0], x[i, j], .55)))
                    fl.append(float(rr[i, j]))
            quads = [(i * nb + j, i * nb + j + 1, (i + 1) * nb + j + 1, (i + 1) * nb + j) for i in range(na - 1) for j in range(nb - 1)]
            add(pts, uvs, 1, ws, fl, quads)

    # barbels: tapered feelers beside the mouth
    for (bx, by, bz), (ex_, ey_, ez_), rad in sp.get('barbels', []):
        for side in (1, -1):
            pts, uvs = [], []
            for i in range(9):
                t = i / 8
                c = np.array([bx + ex_ * t, by + ey_ * t, bz + ez_ * t - .018 * np.sin(PI * t) * -1])
                for j in range(7):
                    a = j / 6 * 2 * PI
                    q = c + rad * (1 - .8 * t) * np.array([.4 * np.cos(a), np.cos(a), np.sin(a)])
                    pts.append((q[0], q[1] * side, q[2]))
                    uvs.append(to_atlas('body', .18, .2 + .1 * t))
            quads = [(i * 7 + j, i * 7 + j + 1, (i + 1) * 7 + j + 1, (i + 1) * 7 + j) for i in range(8) for j in range(6)]
            add(pts, uvs, 0, [{'jaw': .5, 'head': .5}] * len(pts), [0] * len(pts), quads if side > 0 else [q[::-1] for q in quads])

    zmid = lambda s: float((body.top(min(s, 1)) + body.bot(min(s, 1))) / 2)
    J = {'head': ((.5 - chain[0], 0, zmid(chain[0])), (.5, 0, body.zm), 'root')}
    for i, s in enumerate(chain):
        e = chain[i + 1] if i + 1 < len(chain) else 1 + tail_len
        J[names[i]] = ((.5 - s, 0, zmid(s)), (.5 - e, 0, zmid(e)), names[i - 1] if i else 'root')
    J['jaw'] = ((.5 - .115, 0, body.zm - .004), (.5 - .01, 0, body.zm - .01), 'head')
    for sd, k in (('L', 1), ('R', -1)):
        gx = .5 - (sp.get('gill', .285) - .10)
        gy = float(body.flank(.5 - gx, zmid(.5 - gx))) * k
        J['gill_' + sd] = ((gx, gy, zmid(.5 - gx)), (gx - .1, gy, zmid(.5 - gx)), 'head')
        for name in ('pectoral', 'pelvic'):
            if name in sp['fins']:
                s0, z0, hh, out = sp['fins'][name]['base']
                y0 = float(body.flank(s0, z0)) * k
                J[name + '_' + sd] = ((.5 - s0, y0, z0), (.5 - s0 - .1, y0 * 1.3, z0), 'head' if s0 < .31 else 'spine0')
    J['root'] = ((.5 - chain[0], 0, zmid(chain[0])), (.5 - chain[0], 0, zmid(chain[0]) + .1), None)
    return V, F, UV, MAT, W, FLEX, J
