"""Species: proportions (in standard lengths), fin outlines, eyes and color morphs."""
import numpy as np
from fishgen import sstep, mix, paint, curve, fbm, noise

W, K = (.95, .95, .93), (.018, .018, .024)


def base(P, color, belly=None, back=None, vary=.12):
    rgb = np.ones(P['x'].shape + (3,)) * np.array(color, float)
    if back is not None:
        rgb = paint(rgb, back, sstep(.15, .95, P['zr']) * .85)
    if belly is not None:
        rgb = paint(rgb, belly, 1 - sstep(-.95, -.1, P['zr']))
    return rgb * (1 - vary + 2 * vary * P['f1'])[..., None]


def band(P, s0, w, bulge=0, soft=.006, z0=0, lean=0):
    c = s0 + bulge * np.exp(-((P['z'] - z0) / .07) ** 2) + lean * P['z'] + (P['f1'] - .5) * .012
    return 1 - sstep(w / 2 - soft, w / 2 + soft, np.abs(P['s'] - c)), np.abs(P['s'] - c) - w / 2


# ---------- clownfish ----------
def clown(orange, dark_edge=1.0, ground=None):
    def f(P, part):
        P['alpha'] = .93
        body = part == 'body'
        rgb = base(P, orange, belly=mix(np.array(orange), np.array((1, .72, .25)), .4) if ground is None else orange, vary=.09)
        for s0, w, bl in ((.265, .090, -.012), (.57, .110, -.075), (.985, .085, 0)):
            if part in ('caudal', 'pectoral', 'pelvic') and s0 != .985:
                continue
            m, d = band(P, s0, w, bl, .004, z0=.0)
            edge = np.exp(-(np.clip(d - .004, 0, 1) / .010) ** 2) * (1 - m) * dark_edge
            if part in ('pectoral', 'pelvic'):
                break
            rgb = paint(rgb, K, edge * .97)
            rgb = paint(rgb, W, m)
        if not body:
            rim = sstep(.86, .91, P['r'] + (P['f1'] - .5) * .05)
            rgb = paint(rgb, K, rim * .96)
            rgb = paint(rgb, orange, sstep(.965, .985, P['r']) * .3)
        return rgb, np.full(P['x'].shape, .02)
    return f


# ---------- tangs ----------
def yellow_tang(col=(1.0, .80, .03), deep=(.95, .62, .0)):
    def f(P, part):
        P['alpha'] = .9
        rgb = base(P, col, vary=.07)
        if part == 'body':
            rgb = paint(rgb, deep, .35 * sstep(.2, 1, np.abs(P['zr'])))
            spine = np.exp(-((P['s'] - .955) / .022) ** 2 - ((P['z'] + .0) / .0055) ** 2)
            rgb = paint(rgb, W, np.clip(spine * 1.7, 0, 1))
            stripe = np.exp(-(P['zr'] / .05) ** 2) * sstep(.32, .4, P['s']) * (1 - sstep(.8, .9, P['s']))
            rgb = paint(rgb, W, stripe * .16)
        else:
            rgb = paint(rgb, deep, P['ray'] * .35)
        return rgb, np.full(P['x'].shape, .03)
    return f


def blue_tang(blue=(.02, .13, .80), tail=(1, .80, .02), belly=None):
    top = curve([(.10, .14), (.25, .165), (.45, .175), (.7, .13), (.92, .045), (1, .04)])
    low = curve([(.10, .075), (.20, .07), (.32, .045), (.44, -.045), (.58, -.07), (.76, -.035), (.92, -.03), (1, -.035)])

    def f(P, part):
        P['alpha'] = .92
        s, z = P['s'], P['z']
        rgb = base(P, blue, vary=.10)
        if part == 'body':
            wob = (P['f1'] - .5) * .02
            inside = sstep(-.006, .006, top(s) - z + wob) * sstep(-.006, .006, z - low(s) + wob) * sstep(.10, .125, s)
            isl = ((s - .47) / .135) ** 2 + ((z - .055 + (s - .47) * .18) / .05) ** 2
            inside = inside * sstep(.9, 1.15, isl)
            rgb = paint(rgb, (.006, .008, .05), inside * .97)
            wedge = (1 - sstep(-.004, .004, np.abs(z - .003) - (s - .80) * .24)) * sstep(.80, .81, s)
            rgb = paint(rgb, tail, wedge)
            if belly is not None:
                rgb = paint(rgb, belly, (1 - sstep(-.15, -.02, z - low(s))) * .9)
        elif part == 'caudal':
            u = np.abs(P['t'] - .5) * 2
            rgb = paint(rgb, tail, 1 - sstep(.70, .78, u + (P['r'] - .5) * .12))
            rgb = paint(rgb, (.006, .008, .05), sstep(.72, .8, u) * .9)
        elif part in ('dorsal', 'anal'):
            rgb = paint(rgb, (.006, .008, .05), sstep(.80, .92, P['r']))
        elif part == 'pectoral':
            rgb = paint(rgb, tail, sstep(.45, .8, P['r']) * .85)
        return rgb, np.full(P['x'].shape, .05)
    return f


# ---------- royal gramma ----------
def gramma(front=(.56, .05, .66), rear=(1, .74, .06)):
    def f(P, part):
        P['alpha'] = .85
        edge = P['s'] + (P['ident'] - .5) * .16 if 'ident' in P else P['s'] + (P['f2'] - .5) * .12
        t = sstep(.44, .62, edge + (P['f1'] - .5) * .1 + P['z'] * .25)
        if part in ('pelvic', 'pectoral'):
            t = t * 0 + (.0 if part == 'pelvic' else .25)
        rgb = base(P, front, vary=.10)
        rgb = paint(rgb, rear, t)
        if part == 'body':
            for off in (.0, .034):
                line = np.exp(-((P['z'] - .032 + off - (P['s'] - .13) * .28) / .0042) ** 2) * (1 - sstep(.24, .29, P['s'])) * sstep(.015, .04, P['s'])
                rgb = paint(rgb, (.98, .80, .25) if off else (.10, .03, .12), line * .85)
        if part == 'dorsal':
            rgb = paint(rgb, K, 1 - sstep(.7, 1.1, np.hypot((P['t'] - .14) / .07, (P['r'] - .62) / .2)))
        return rgb, np.full(P['x'].shape, .06)
    return f


# ---------- tetra ----------
def tetra(line=(.02, .80, .95), red=(.88, .04, .03), full=False):
    def f(P, part):
        s, z = P['s'], P['z']
        P['alpha'] = .16
        if part != 'body':
            rgb = base(P, (.80, .82, .78), vary=.05)
            if part == 'caudal':
                rgb = paint(rgb, red, (1 - sstep(.1, .5, P['r'])) * .7)
            if part in ('dorsal', 'anal', 'pelvic'):
                rgb = paint(rgb, W, 1 - sstep(.05, .12, P['t']))
            return rgb, np.zeros(P['x'].shape)
        rgb = base(P, (.50, .50, .42), belly=(.90, .91, .90), back=(.17, .17, .10), vary=.08)
        axis = .035 - (s - .1) * .012 - .03 * sstep(.7, 1, s)
        stripe = np.exp(-(np.abs(z - axis) / (.026 * (1 - .55 * sstep(.6, .92, s)))) ** 4) * sstep(.05, .11, s) * (1 - sstep(.86, .95, s))
        redm = 1 - sstep(-.036, -.022, z - axis)
        redm = redm * (sstep(.40, .52, s + (P['f1'] - .5) * .08) if not full else sstep(.14, .2, s))
        rgb = paint(rgb, red, redm * .96)
        rgb = paint(rgb, line, stripe)
        metal = np.clip(stripe * .55 + (1 - sstep(-.7, 0, P['zr'])) * (1 - redm) * .45, 0, 1)
        P['glow'] = stripe
        return rgb, metal
    return f


# ---------- angelfish ----------
def angel(ground=(.80, .79, .72), bars=1.0, back=(.52, .47, .30), koi=False):
    def f(P, part):
        P['alpha'] = .5
        rgb = base(P, ground, belly=(.93, .93, .91), back=back, vary=.07)
        met = np.full(P['x'].shape, .38 if part == 'body' else .05)
        if koi:
            n = fbm(P['x'] + 3, P['z'], 5.5, 41)
            o = fbm(P['x'], P['z'] + 7, 5, 77)
            rgb = paint(rgb, (.98, .42, .05), sstep(.54, .60, o) if part == 'body' else sstep(.56, .62, o) * .5)
            if part == 'body':
                rgb = paint(rgb, (1, .5, .06), (1 - sstep(.06, .24, P['s'])) * sstep(-.1, .5, P['zr']) * .8)
            rgb = paint(rgb, K, sstep(.60, .635, n))
            met = met * .4
        elif part in ('body', 'dorsal', 'anal'):
            # bars lean back with the fins once they leave the body
            lean = 0 if part == 'body' else np.clip(np.abs(P['z']) - .33, 0, 2) * .62
            for s0, w, a in ((.135, .028, .75), (.42, .055, .9), (.68, .05, .55), (.90, .075, 1)):
                d = np.abs(P['s'] - lean - s0 - (P['f1'] - .5) * .014) - w / 2
                rgb = paint(rgb, (.05, .045, .04), (1 - sstep(-.010, .012, d)) * bars * a * .93)
        elif part == 'caudal':
            rgb = paint(rgb, (.15, .14, .12), (.5 + .5 * np.cos(P['r'] * 42)) * .25 * bars)
        if part not in ('body',) and bars > 1.5:
            rgb = paint(rgb, K, np.ones(P['x'].shape))
        return rgb, met
    return f


def angel_black(P, part):
    P['alpha'] = .93
    rgb = base(P, (.03, .03, .038), back=(.05, .045, .04), vary=.25)
    return rgb, np.full(P['x'].shape, .25)


# ---------- discus ----------
def discus(ground, lines, amount=1.0, bars=.35, face=None, freq=17):
    def f(P, part):
        P['alpha'] = .72
        x, z = P['x'], P['z']
        rgb = base(P, ground, vary=.12)
        wx, wz = fbm(x, z, 5, 21) - .5, fbm(x, z, 5, 63) - .5
        # wavering, broken horizontal lines, steeper on the face and fins
        flow = z + (fbm(x, z, 7, 5, 3) - .5) * .16 + wx * .05 + (x - .1) * np.abs(z) * .5 * (1 if part == 'body' else 2.2)
        gap = noise(x * 13 + 9, z * 34, 71)
        worm = sstep(-.10, .22, np.sin(flow * freq * 9.5) - sstep(.62, .80, gap) * 1.1)
        if part == 'body':
            zone = np.clip(sstep(.12, .55, np.abs(P['zr'])) + (1 - sstep(.24, .36, P['s'])) * .9, 0, 1)
            m = worm * mix(.55, 1, zone) * min(1, amount)
            rgb = paint(rgb, lines, m)
            for s0 in np.linspace(.13, .93, 8):
                rgb = paint(rgb, (.08, .04, .03), np.exp(-((P['s'] - s0) / .017) ** 2) * bars)
            if face is not None:
                rgb = paint(rgb, face, (1 - sstep(.16, .30, P['s'])) * .8)
            return rgb, .18 + .22 * worm
        if part in ('dorsal', 'anal'):
            r = P['r'] + (P['f1'] - .5) * .1
            rgb = paint(rgb, lines, worm * (1 - sstep(.5, .75, r)) * amount)
            rgb = paint(rgb, (.05, .03, .03), np.exp(-((r - .74) / .07) ** 2) * bars * 1.8)
            rgb = paint(rgb, lines, np.exp(-((r - .90) / .05) ** 2) * .85)
        elif part in ('caudal', 'pectoral'):
            P['alpha'] = .3
            rgb = paint(rgb, (.85, .83, .78), .55 * np.ones(x.shape))
        return rgb, np.full(x.shape, .1)
    return f


# ---------- goldfish ----------
def goldfish(main=(1, .36, .02), second=(1, .70, .28), white=0.0, black=0.0):
    def f(P, part):
        P['alpha'] = .55
        rgb = base(P, main, belly=second, back=tuple(np.array(main) * .9), vary=.10)
        met = np.full(P['x'].shape, .42 if part == 'body' else .05)
        if white:
            n = fbm(P['x'] + 1.7, P['z'] * .8, 3.6, 31)
            m = sstep(.50, .53, n + (.10 if part != 'body' else .06 * (P['zr'] < 0)) + (white - .5) * .3)
            rgb = paint(rgb, (.96, .94, .90), m)
        if black:
            rgb = paint(rgb, (.05, .045, .045), np.full(P['x'].shape, black))
            met = met * .6
        return rgb, met
    return f


# ---------- corydoras ----------
def cory(albino=False):
    def f(P, part):
        P['alpha'] = .35
        g = (.93, .72, .62) if albino else (.60, .53, .40)
        rgb = base(P, g, belly=(.93, .85, .76), back=(.90, .62, .52) if albino else (.30, .26, .18), vary=.10)
        x, z, s = P['x'], P['z'], P['s']
        n = fbm(x, z * 1.3, 17, 13, 3)
        if not albino:
            m = sstep(.52, .60, n + .05 * (part == 'body') * sstep(-.3, .4, P['zr']))
            rgb = paint(rgb, (.09, .10, .09), m * (.85 if part == 'body' else P['ray'] * .9))
        if part == 'body':                      # two rows of bony scutes
            seg = s * 24 + np.abs(z) * 9
            line = np.exp(-((seg - np.round(seg)) / .10) ** 2) * sstep(.30, .33, s)
            mid = np.exp(-((z - .01) / .004) ** 2) * sstep(.30, .33, s)
            rgb = rgb * (1 - .28 * np.maximum(line, mid))[..., None]
            rgb = paint(rgb, (.25, .60, .48), .22 * np.exp(-((s - .23) / .07) ** 2) * (not albino))
        return rgb, np.full(x.shape, .25 if part == 'body' else 0)
    return f


# ---------- betta ----------
def betta(main=(.02, .10, .62), fin=(.60, .02, .06), body=(.03, .05, .22), tip=None):
    def f(P, part):
        P['alpha'] = .80
        if part == 'body':
            rgb = base(P, body, vary=.15)
            rgb = paint(rgb, main, sstep(.24, .36, P['s']) * (.35 + .65 * P['ident']) * .9)
            return rgb, .30 + .3 * sstep(.24, .36, P['s'])
        rgb = base(P, main, vary=.2)
        t = sstep(.12, .75, P['r'] + (P['f1'] - .5) * .5)
        rgb = paint(rgb, fin, t * (1 - .55 * P['ray'] * (1 - P['r'])))
        if tip is not None:
            rgb = paint(rgb, tip, sstep(.74, .95, P['r']))
        if part == 'pectoral':
            P['alpha'] = .25
        return rgb, np.full(P['x'].shape, .25)
    return f


SPECIES = {
    'clownfish': dict(
        top=[(0, .004), (.012, .052), (.05, .112), (.12, .163), (.22, .202), (.36, .222), (.5, .216), (.68, .170), (.85, .102), (1, .084)],
        bot=[(0, -.008), (.012, -.052), (.05, -.102), (.12, -.145), (.22, -.182), (.36, -.206), (.5, -.204), (.68, -.162), (.85, -.098), (1, -.082)],
        wid=[(0, .034), (.03, .062), (.12, .098), (.25, .116), (.4, .110), (.6, .082), (.8, .044), (.95, .020), (1, .004)],
        eye=(.140, .052, .037), gill=.29, scales=50, scale_tone=.10, iris=((.75, .28, .06), (.95, .55, .15)), keel=1.05,
        fins=dict(
            dorsal=dict(base=(.24, .87), rays=26, spiny=.52, ripple=.010, tips=[(0, .02, .03), (.1, .045, .085), (.3, .055, .092), (.5, .065, .068), (.62, .085, .10), (.8, .115, .135), (.93, .115, .11), (1, .075, .045)]),
            anal=dict(base=(.62, .87), rays=15, tips=[(0, .02, .03), (.18, .07, .09), (.5, .105, .125), (.8, .115, .11), (1, .07, .04)]),
            caudal=dict(rays=17, tips=[(0, .10, -.085), (.12, .20, -.125), (.3, .265, -.085), (.5, .285, 0), (.7, .265, .085), (.88, .20, .125), (1, .10, .085)]),
            pectoral=dict(base=(.315, -.045, .075, .55), rays=16, tips=[(0, .08, -.055), (.2, .165, -.085), (.5, .215, -.02), (.8, .19, .065), (1, .11, .07)]),
            pelvic=dict(base=(.32, -.155, .035, .22), rays=6, slant=1.3, tips=[(0, .15, -.055), (.4, .16, -.095), (.8, .09, -.115), (1, .04, -.07)]))),
    'yellow-tang': dict(
        top=[(0, -.030), (.02, -.012), (.08, .035), (.16, .125), (.26, .225), (.38, .275), (.52, .272), (.7, .20), (.86, .092), (.95, .056), (1, .056)],
        bot=[(0, -.046), (.02, -.064), (.08, -.095), (.16, -.150), (.26, -.215), (.38, -.262), (.52, -.258), (.7, -.185), (.86, -.082), (.95, -.050), (1, -.052)],
        wid=[(0, .016), (.04, .030), (.14, .058), (.28, .078), (.42, .078), (.62, .058), (.82, .030), (.95, .016), (1, .004)],
        eye=(.175, .075, .030), gill=.30, scales=120, scale_tone=.05, scale_amt=.5, gape=.016, iris=((.75, .60, .05), (1, .85, .2)), keel=1.25,
        fins=dict(
            dorsal=dict(base=(.23, .93), rays=30, spiny=.16, notch=.5, rag=.015, tips=[(0, .05, .06), (.12, .11, .16), (.35, .16, .205), (.6, .175, .22), (.82, .17, .20), (.94, .13, .13), (1, .06, .03)]),
            anal=dict(base=(.43, .93), rays=24, spiny=.1, notch=.5, rag=.015, tips=[(0, .05, .05), (.15, .10, .125), (.45, .145, .175), (.75, .15, .17), (.93, .11, .11), (1, .06, .03)]),
            caudal=dict(rays=18, notch=.4, tips=[(0, .21, -.155), (.1, .215, -.142), (.3, .19, -.075), (.5, .182, 0), (.7, .19, .075), (.9, .215, .142), (1, .21, .155)]),
            pectoral=dict(base=(.315, -.03, .055, .40), rays=16, slant=.35, tips=[(0, .06, -.07), (.25, .11, -.085), (.6, .17, -.02), (.88, .22, .075), (1, .20, .085)]),
            pelvic=dict(base=(.33, -.215, .03, .10), rays=6, slant=1.4, tips=[(0, .16, -.06), (.4, .14, -.08), (1, .05, -.06)]))),
    'blue-tang': dict(
        top=[(0, .002), (.015, .026), (.06, .072), (.14, .135), (.26, .190), (.4, .213), (.55, .202), (.72, .145), (.87, .07), (.96, .044), (1, .046)],
        bot=[(0, -.012), (.015, -.034), (.06, -.072), (.14, -.128), (.26, -.182), (.4, -.208), (.55, -.196), (.72, -.138), (.87, -.066), (.96, -.042), (1, -.044)],
        wid=[(0, .018), (.04, .036), (.14, .062), (.28, .080), (.42, .078), (.62, .058), (.82, .031), (.95, .016), (1, .004)],
        eye=(.150, .062, .027), gill=.27, scales=130, scale_tone=.05, scale_amt=.5, gape=.014, iris=((.10, .08, .06), (.55, .45, .25)), keel=1.2,
        fins=dict(
            dorsal=dict(base=(.18, .92), rays=30, spiny=.25, notch=.5, rag=.015, tips=[(0, .03, .025), (.12, .055, .068), (.4, .075, .086), (.75, .095, .098), (.92, .11, .085), (1, .07, .025)]),
            anal=dict(base=(.42, .92), rays=25, spiny=.1, notch=.5, rag=.015, tips=[(0, .03, .025), (.15, .055, .065), (.5, .08, .086), (.88, .105, .082), (1, .07, .025)]),
            caudal=dict(rays=18, notch=.4, tips=[(0, .27, -.185), (.09, .265, -.168), (.3, .20, -.085), (.5, .185, 0), (.7, .20, .085), (.91, .265, .168), (1, .27, .185)]),
            pectoral=dict(base=(.30, -.035, .055, .42), rays=16, slant=.35, tips=[(0, .06, -.07), (.25, .11, -.085), (.6, .17, -.02), (.88, .215, .065), (1, .195, .078)]),
            pelvic=dict(base=(.31, -.168, .025, .10), rays=4, slant=1.4, tips=[(0, .13, -.045), (.4, .12, -.06), (1, .04, -.045)]))),
    'royal-gramma': dict(
        top=[(0, .000), (.012, .034), (.05, .076), (.12, .116), (.24, .150), (.38, .164), (.52, .158), (.7, .127), (.87, .090), (1, .080)],
        bot=[(0, -.014), (.012, -.044), (.05, -.079), (.12, -.112), (.24, -.150), (.38, -.168), (.52, -.160), (.7, -.122), (.87, -.084), (1, -.077)],
        wid=[(0, .026), (.03, .046), (.12, .070), (.25, .082), (.4, .080), (.6, .061), (.8, .036), (.95, .019), (1, .004)],
        eye=(.128, .030, .041), gill=.29, scales=46, scale_tone=.16, gape=.045, iris=((.35, .10, .45), (.90, .75, .35)), keel=1.05,
        fins=dict(
            dorsal=dict(base=(.25, .88), rays=22, spiny=.55, ripple=.010, tips=[(0, .02, .03), (.15, .05, .075), (.5, .075, .088), (.7, .11, .11), (.88, .16, .125), (.96, .16, .09), (1, .08, .03)]),
            anal=dict(base=(.55, .87), rays=13, spiny=.2, tips=[(0, .02, .03), (.2, .06, .075), (.6, .115, .105), (.88, .165, .115), (1, .08, .03)]),
            caudal=dict(rays=17, tips=[(0, .16, -.10), (.1, .25, -.125), (.3, .235, -.075), (.5, .225, 0), (.7, .235, .075), (.9, .25, .125), (1, .16, .10)]),
            pectoral=dict(base=(.305, -.03, .055, .5), rays=15, tips=[(0, .07, -.045), (.25, .15, -.06), (.55, .185, -.01), (.85, .16, .05), (1, .09, .05)]),
            pelvic=dict(base=(.30, -.13, .03, .12), rays=5, slant=1.4, tips=[(0, .28, -.07), (.25, .22, -.09), (.7, .12, -.09), (1, .05, -.06)]))),
    'neon-tetra': dict(
        top=[(0, .000), (.015, .026), (.06, .056), (.14, .084), (.28, .112), (.42, .124), (.58, .108), (.75, .078), (.9, .050), (1, .048)],
        bot=[(0, -.012), (.015, -.034), (.06, -.060), (.14, -.090), (.28, -.122), (.42, -.130), (.58, -.106), (.75, -.066), (.9, -.044), (1, -.044)],
        wid=[(0, .020), (.03, .038), (.12, .058), (.25, .066), (.4, .062), (.6, .045), (.8, .027), (.95, .014), (1, .004)],
        eye=(.115, .018, .045), gill=.27, scales=34, scale_tone=.12, iris=((.35, .62, .60), (.75, .95, .90)), keel=1.05,
        fins=dict(
            dorsal=dict(base=(.46, .59), rays=11, tips=[(0, .06, .125), (.25, .115, .135), (.6, .13, .085), (1, .105, .025)]),
            adipose=dict(base=(.80, .835), rays=4, tips=[(0, .02, .018), (.5, .045, .024), (1, .05, .008)]),
            anal=dict(base=(.58, .86), rays=18, tips=[(0, .045, .085), (.15, .07, .085), (.5, .06, .045), (1, .055, .018)]),
            caudal=dict(rays=19, tips=[(0, .21, -.135), (.1, .235, -.12), (.3, .16, -.058), (.5, .10, 0), (.7, .16, .058), (.9, .235, .12), (1, .21, .135)]),
            pectoral=dict(base=(.285, -.06, .03, .4), rays=10, tips=[(0, .08, -.04), (.4, .14, -.025), (1, .11, .02)]),
            pelvic=dict(base=(.44, -.118, .025, .2), rays=7, slant=1.3, tips=[(0, .10, -.05), (.5, .09, -.07), (1, .03, -.05)]))),
    'angelfish': dict(
        top=[(0, .000), (.015, .028), (.06, .075), (.14, .150), (.27, .262), (.42, .340), (.56, .345), (.72, .250), (.87, .118), (.95, .088), (1, .088)],
        bot=[(0, -.014), (.015, -.036), (.06, -.080), (.14, -.158), (.27, -.275), (.42, -.352), (.56, -.350), (.72, -.248), (.87, -.112), (.95, -.082), (1, -.082)],
        wid=[(0, .018), (.03, .038), (.12, .068), (.26, .088), (.42, .083), (.62, .058), (.82, .030), (.95, .016), (1, .004)],
        eye=(.158, .042, .046), gill=.30, scales=46, scale_tone=.10, iris=((.72, .22, .10), (.95, .70, .25)), eye_bar=(.10, .02, .02), keel=1.35,
        fins=dict(
            dorsal=dict(base=(.34, .87), rays=30, spiny=.4, notch=.5, rag=.015, tips=[(0, .03, .04), (.2, .12, .13), (.42, .28, .30), (.58, .55, .56), (.66, .60, .52), (.78, .32, .27), (.9, .17, .12), (1, .08, .03)]),
            anal=dict(base=(.42, .87), rays=30, spiny=.25, notch=.5, rag=.015, tips=[(0, .03, .04), (.2, .16, .20), (.38, .36, .42), (.50, .66, .68), (.60, .66, .56), (.75, .32, .26), (.9, .17, .12), (1, .08, .03)]),
            caudal=dict(rays=17, notch=.6, tips=[(0, .46, -.235), (.07, .42, -.205), (.25, .32, -.115), (.5, .30, 0), (.75, .32, .115), (.93, .42, .205), (1, .46, .235)]),
            pectoral=dict(base=(.325, -.06, .055, .45), rays=12, slant=.2, tips=[(0, .07, -.07), (.4, .19, -.05), (.8, .22, .04), (1, .13, .06)]),
            pelvic=dict(base=(.35, -.315, .03, .10), rays=5, slant=1.4, bow=.10, tips=[(0, .52, -.62), (.12, .50, -.60), (.35, .22, -.30), (.7, .08, -.14), (1, .02, -.05)]))),
    'discus': dict(
        top=[(0, -.010), (.015, .040), (.05, .125), (.11, .222), (.21, .328), (.36, .410), (.52, .422), (.7, .350), (.86, .198), (.95, .112), (1, .104)],
        bot=[(0, -.026), (.015, -.062), (.05, -.130), (.11, -.215), (.21, -.318), (.36, -.402), (.52, -.414), (.7, -.340), (.86, -.188), (.95, -.106), (1, -.100)],
        wid=[(0, .022), (.03, .044), (.10, .068), (.25, .090), (.42, .088), (.62, .064), (.82, .034), (.95, .018), (1, .004)],
        eye=(.175, .055, .044), gill=.30, scales=62, scale_tone=.08, gape=.018, iris=((.80, .05, .03), (1, .35, .10)), keel=1.35,
        fins=dict(
            dorsal=dict(base=(.24, .93), rays=38, spiny=.28, notch=.4, rag=.012, tips=[(0, .03, .03), (.15, .06, .072), (.45, .095, .11), (.75, .15, .155), (.9, .19, .15), (1, .10, .03)]),
            anal=dict(base=(.33, .93), rays=36, spiny=.25, notch=.4, rag=.012, tips=[(0, .03, .03), (.15, .06, .075), (.45, .095, .11), (.75, .15, .155), (.9, .19, .15), (1, .10, .03)]),
            caudal=dict(rays=17, notch=.5, tips=[(0, .20, -.165), (.12, .235, -.145), (.3, .23, -.08), (.5, .225, 0), (.7, .23, .08), (.88, .235, .145), (1, .20, .165)]),
            pectoral=dict(base=(.325, -.04, .06, .45), rays=13, slant=.25, tips=[(0, .07, -.07), (.4, .18, -.05), (.8, .21, .04), (1, .13, .06)]),
            pelvic=dict(base=(.34, -.355, .03, .08), rays=6, slant=1.4, tips=[(0, .27, -.13), (.3, .20, -.13), (1, .04, -.06)]))),
    'goldfish': dict(
        top=[(0, .000), (.015, .030), (.05, .062), (.12, .105), (.22, .155), (.36, .195), (.5, .188), (.68, .132), (.85, .080), (.95, .068), (1, .070)],
        bot=[(0, -.014), (.015, -.042), (.05, -.075), (.12, -.118), (.22, -.165), (.38, -.200), (.54, -.180), (.7, -.122), (.86, -.074), (.95, -.062), (1, -.064)],
        wid=[(0, .026), (.03, .054), (.12, .096), (.24, .122), (.4, .118), (.6, .086), (.8, .048), (.95, .024), (1, .004)],
        eye=(.128, .030, .029), gill=.275, scales=30, scale_tone=.22, iris=((.85, .55, .15), (1, .85, .45)), keel=1.0,
        fins=dict(
            dorsal=dict(base=(.36, .70), rays=20, notch=.6, tips=[(0, .10, .13), (.08, .125, .148), (.35, .14, .112), (.7, .13, .085), (1, .13, .05)]),
            anal=dict(base=(.70, .80), rays=9, tips=[(0, .10, .11), (.3, .16, .12), (.7, .16, .07), (1, .11, .02)]),
            caudal=dict(rays=22, notch=.6, tips=[(0, .52, -.26), (.08, .54, -.225), (.25, .37, -.105), (.42, .235, -.03), (.5, .21, 0), (.58, .235, .03), (.75, .37, .105), (.92, .54, .225), (1, .52, .26)]),
            pectoral=dict(base=(.295, -.105, .05, .5), rays=15, slant=.5, tips=[(0, .10, -.08), (.35, .19, -.075), (.7, .20, -.01), (1, .12, .035)]),
            pelvic=dict(base=(.43, -.180, .035, .28), rays=9, slant=1.35, tips=[(0, .17, -.07), (.4, .165, -.10), (1, .05, -.08)]))),
    'corydoras': dict(
        top=[(0, -.062), (.015, -.040), (.05, .000), (.12, .065), (.22, .130), (.34, .168), (.46, .152), (.64, .108), (.84, .062), (.95, .054), (1, .056)],
        bot=[(0, -.076), (.015, -.090), (.05, -.102), (.12, -.114), (.24, -.124), (.36, -.124), (.5, -.112), (.68, -.080), (.86, -.050), (.95, -.044), (1, -.046)],
        wid=[(0, .030), (.03, .056), (.10, .090), (.22, .114), (.36, .108), (.55, .078), (.78, .042), (.95, .020), (1, .004)],
        barbels=[((.478, .030, -.088), (-.02, .035, -.050), .005), ((.488, .018, -.088), (.018, .022, -.050), .0045)],
        eye=(.165, .054, .032), gill=.27, scales=30, scale_amt=0, scale_tone=0, gape=.018, iris=((.75, .62, .35), (.95, .80, .45)), keel=.85, mid=.36,
        fins=dict(
            dorsal=dict(base=(.34, .50), rays=9, spiny=.12, tips=[(0, .05, .17), (.15, .10, .175), (.55, .13, .10), (1, .10, .03)]),
            adipose=dict(base=(.77, .83), rays=4, spiny=.3, tips=[(0, .03, .045), (.4, .06, .04), (1, .06, .008)]),
            anal=dict(base=(.68, .77), rays=7, tips=[(0, .06, .075), (.4, .10, .075), (1, .08, .02)]),
            caudal=dict(rays=16, tips=[(0, .23, -.135), (.12, .245, -.115), (.32, .17, -.052), (.5, .135, 0), (.68, .17, .052), (.88, .245, .115), (1, .23, .135)]),
            pectoral=dict(base=(.27, -.085, .04, .75), rays=9, slant=1.1, tips=[(0, .17, -.02), (.3, .20, -.035), (.7, .13, -.045), (1, .05, -.03)]),
            pelvic=dict(base=(.44, -.110, .03, .65), rays=7, slant=1.3, tips=[(0, .10, -.03), (.5, .11, -.045), (1, .04, -.03)]))),
    'betta': dict(
        top=[(0, .008), (.015, .026), (.05, .046), (.12, .072), (.24, .102), (.38, .116), (.55, .115), (.75, .098), (.9, .082), (1, .078)],
        bot=[(0, -.004), (.015, -.028), (.05, -.056), (.12, -.088), (.24, -.118), (.38, -.128), (.55, -.118), (.75, -.096), (.9, -.080), (1, -.076)],
        wid=[(0, .026), (.03, .046), (.12, .068), (.25, .078), (.42, .075), (.62, .058), (.82, .036), (.95, .020), (1, .004)],
        eye=(.115, .024, .026), gill=.27, scales=34, scale_tone=.35, iris=((.10, .22, .30), (.35, .65, .70)), keel=1.0,
        fins=dict(
            dorsal=dict(base=(.56, .80), rays=15, notch=1.6, rag=.10, ripple=.04, tips=[(0, .12, .12), (.2, .26, .26), (.5, .42, .32), (.8, .50, .24), (1, .36, .10)]),
            anal=dict(base=(.34, .93), rays=28, notch=1.6, rag=.10, ripple=.045, tips=[(0, .04, .12), (.2, .14, .26), (.5, .28, .36), (.8, .44, .42), (.95, .50, .38), (1, .40, .25)]),
            caudal=dict(rays=22, notch=1.6, rag=.10, ripple=.04, tips=[(0, .28, -.36), (.12, .52, -.40), (.3, .72, -.24), (.5, .78, 0), (.7, .72, .22), (.88, .50, .36), (1, .26, .32)]),
            pectoral=dict(base=(.285, -.03, .045, .5), rays=12, tips=[(0, .07, -.05), (.4, .15, -.035), (.8, .15, .03), (1, .09, .04)]),
            pelvic=dict(base=(.29, -.118, .022, .10), rays=5, slant=1.4, tips=[(0, .34, -.22), (.3, .28, -.24), (.7, .10, -.14), (1, .03, -.06)]))),
}

MORPHS = {
    'clownfish': {'ocellaris': clown((1.0, .33, .015)), 'darwin': clown((.03, .025, .03), 0, True), 'naked': clown((1.0, .42, .04), .2)},
    'yellow-tang': {'yellow': yellow_tang(), 'violet': yellow_tang((.16, .07, .52), (.10, .04, .36))},
    'blue-tang': {'regal': blue_tang(), 'yellow-belly': blue_tang((.06, .26, .82), belly=(.95, .80, .30))},
    'royal-gramma': {'royal': gramma(), 'dusk': gramma((.30, .06, .55), (.98, .52, .16))},
    'neon-tetra': {'neon': tetra(), 'cardinal': tetra(full=True), 'green': tetra((.10, .92, .62), (.62, .20, .12))},
    'angelfish': {'silver': angel(), 'koi': angel((.95, .93, .90), 0, back=(.95, .90, .82), koi=True), 'black': angel_black},
    'discus': {'turquoise': discus((.60, .20, .06), (.10, .72, .78)), 'pigeon-blood': discus((.95, .30, .05), (.98, .80, .55), .8, 0, (.98, .62, .20)), 'cobalt': discus((.05, .36, .66), (.12, .66, .88), .5, .22)},
    'goldfish': {'gold': goldfish(), 'sarasa': goldfish((.95, .16, .03), (.98, .40, .20), white=.5), 'black': goldfish(black=.93)},
    'corydoras': {'peppered': cory(), 'albino': cory(True)},
    'betta': {'royal-blue': betta(), 'crimson': betta((.70, .02, .03), (.85, .04, .03), (.28, .01, .02)), 'pearl': betta((.86, .84, .88), (.93, .78, .84), (.90, .84, .82), (.55, .30, .72))},
}
