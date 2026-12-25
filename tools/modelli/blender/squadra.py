"""I sette mech della squadra, originali e modellati in codice: un pezzo per giunto, origine nel giunto.
Anche, ginocchia e perni sono quelli di src/data/skinRigs.json: qui si disegna solo la forma attorno.
blender -b --factory-startup -P squadra.py -- <cartella> <id> [foto]   (foto: sola anteprima, senza cottura)"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dettagli, studio, tempra
from tempra import Piece, P, P2, M, D, R, G, H, K, W, L
RIGS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../src/data/skinRigs.json'), encoding='utf8'))
SIDES = (-1, 1)
H = P2  # niente strisce gialle e nere: su un mezzo da guerra non ce ne sono

def octagon(w, d, c): return [(w, d - c), (w - c, d), (c - w, d), (-w, d - c), (-w, c - d), (c - w, -d), (w - c, -d), (w, c - d)]
def stack(p, levels, mat, **k):
    """Sezioni orizzontali ottagonali: (y, mezza larghezza, mezza profondità, smusso, z)."""
    p.rings([[(x, y, z + z0) for x, z in octagon(w, d, c)] for y, w, d, c, z0 in levels], mat, **k)
def tube(p, stations, mat, x0=0, **k):
    """Sezioni frontali ottagonali lungo z: (z, y, mezza larghezza, mezza altezza, smusso)."""
    p.rings([[(x0 + x, y + v, z) for x, v in octagon(w, h, c)] for z, y, w, h, c in stations], mat, **k)
def limb(p, a, b, r0, r1, mat, seg=8): p.turn(a, b, [(0, r0 * .85), (.08, r0), (.92, r1), (1, r1 * .85)], mat, seg, bevel=.01)

# ---------------------------------------------------------------- parti comuni
def pelvis(h, y, hx, top, r=.4, kind='block'):
    """Bacino con l'asse delle anche e la ralla fino al fondo dello scafo."""
    w = hx - .3
    if kind == 'drum': h.turn((0, y - .3, 0), (0, y + .28, 0), [(0, w * .55), (.2, w * .95), (.75, w), (1, w * .7)], P2, 16, bevel=.015)
    elif kind == 'keel': stack(h, [(y - .42, w * .3, .2, .06, .05), (y - .1, w * .9, .46, .14, 0), (y + .26, w, .42, .14, 0)], P2, groove=.08)
    else: stack(h, [(y - .28, w * .7, .32, .1, 0), (y - .05, w, .5, .14, 0), (y + .26, w * .85, .44, .14, 0)], P2, groove=.08)
    h.cyl((-hx + .18, y, 0), (hx - .18, y, 0), .2, D, 24)
    for x in SIDES: h.cyl((x * (hx - .32), y, 0), (x * (hx - .24), y, 0), .27, M, 24)
    a = y + .2; n = top - a
    h.turn((0, a, 0), (0, top + .04, 0), [(0, r), (.2, r), (.24, r * .84), (.45, r * .84), (.48, r * 1.06), (.7, r * 1.06), (.74, r * .9), (.9, r * .9), (.92, r * 1.2), (1, r * 1.2)], D, 32)
    h.circle_bolts((0, top - .02, 0), (0, -1, 0), r * 1.1, 14)
    for x in SIDES:
        h.hose([(x * .24, y + .05, -.4), (x * .4, y + .2, -.4 - r), (x * r * .8, top + .1, -r)], .042)
        h.piston((x * r * .7, y + .15, .36), (x * r * .8, top + .06, r + .12), .045)

def sleeve(h, x0, rig, r=.32):
    """Manicotto della spalla, dallo scafo al perno."""
    x1, y, z = rig['shoulder']
    for s in SIDES:
        h.turn((s * x0, y, z), (s * (x1 + .04), y, z), [(0, r * 1.1), (.4, r * 1.1), (.42, r * .86), (.66, r * .86), (.68, r), (1, r * .92)], D, 28)
        h.circle_bolts((s * (x0 + (x1 - x0) * .42), y, z), (s, 0, 0), r * .98, 12, r=.017)

def pylon(h, rig, base, w=.3, d=.5):
    """Colonnina dal ponte (quota base) fin sotto il perno dell'arma dorsale."""
    x, y, z = rig['pod']; c = (base + y - .14) / 2
    for s in SIDES:
        h.box((s * x, c, z), (w, y - .14 - base, d), D, bevel=.016); h.box((s * x, base + .03, z), (w + .12, .06, d + .12), P2, bevel=.01)
        h.cyl((s * x - .17, y, z), (s * x + .17, y, z), .11, M, 20); h.bolts([(s * (x + w / 2), c, z + q) for q in (-.15, 0, .15)], (s, 0, 0), r=.018)

def antenna(h, x, y, z, ln, lean=-.2): h.turn((x, y, z), (x * 1.1, y + ln, z + lean), [(0, .034), (.07, .03), (.09, .011), (.99, .005), (1, .005)], D, 8)
def lamp(h, c, r=.06, d=.12, mat=G):
    """Faro incassato: corpo, vetro scuro con una lampada piccola in fondo, griglia di protezione."""
    x, y, z = c; r *= .78; h.turn((x, y, z - d), (x, y, z + .03), [(0, r * .8), (.3, r * 1.3), (1, r * 1.3), (1, r * 1.08), (.86, r * 1.05)], D, 16); h.cyl((x, y, z - .01), (x, y, z + .006), r, mat, 16, .002)
    if mat == G: h.cyl((x, y, z + .004), (x, y, z + .009), r * .3, L, 8, .001)
    for i in (-1, 0, 1): h.box((x + i * r * .6, y, z + .036), (.007, r * 2.2, .007), M, bevel=0)
def exhaust(h, a, b, r): h.turn(a, b, [(0, r), (.08, r * 1.15), (.16, r * 1.15), (.18, r * .92), (.7, r * .92), (.73, r * 1.12), (1, r * 1.12), (1, r * .85), (.82, r * .8)], M, 20)
def vent(h, c, w, ht, n, s=1): h.box(c, (w + .08, ht + .08, .05), D, bevel=.01); h.louvers((c[0], c[1], c[2] + s * .04), w, ht, n, M, .6 * s)

THIGH = {'slab': [(.9, .14), (1, -.3), (.85, -.78), (.3, -.92), (-.5, -.88), (-.92, -.35), (-.75, .14), (0, .3)],
         'bird': [(.85, .13), (1, -.12), (.62, -.55), (.4, -.9), (-.35, -.9), (-.55, -.5), (-1, -.12), (-.5, .16)],
         'box': [(.8, .16), (.9, .02), (.9, -.66), (.55, -.84), (-.6, -.84), (-.8, -.6), (-.8, .08), (-.5, .2)],
         'round': [(.7, .16), (.97, -.1), (1, -.4), (.8, -.7), (.35, -.88), (-.35, -.88), (-.8, -.65), (-.97, -.3), (-.7, .1), (0, .24)]}
SHIN = {'slab': [(1, .16), (1.25, -.1), (1.15, -.66), (.75, -.86), (.2, -.8), (.0, -.2), (.3, .14)],
        'bird': [(.8, .06), (.75, -.2), (.42, -.75), (.3, -.9), (-.35, -.9), (-.5, -.6), (-.95, -.25), (-.7, .06)],
        'box': [(1, .1), (1.05, -.6), (.8, -.86), (-.6, -.86), (-.8, -.55), (-.8, -.1), (-.3, .1)],
        'round': [(.7, .14), (1.05, -.02), (1.15, -.35), (.95, -.68), (.55, -.86), (-.4, -.84), (-.8, -.55), (-.85, -.2), (-.4, .08)]}

def armour(p, prof, ln, d, w, mat, mid=.03, k=.86, **o): p.loft([(z * d, y * ln) for z, y in prof], [(mid - w, k), (mid - w * .72, 1), (mid + w * .72, 1), (mid + w, k)], mat, **o)

def legs(rig, style, w=.25, d=.4, toes=3, foot=.42, shield=False, stripe=H, tag=''):
    """Coscia, stinco, garretto se c'è, e piede. w, d: mezza larghezza e mezza profondità delle corazze."""
    k = rig['kinematics']; T, S, N = k['thigh'], k['shin'], k['meta']; j = min(.24, d * .55); fwd = k.get('bend', 1)
    t = Piece('thigh-p')
    t.cyl((-w * .85, 0, 0), (w + .05, 0, 0), d * .66, D, 28); t.cyl((w + .05, 0, 0), (w + .11, 0, 0), d * .5, M, 24); t.circle_bolts((w + .105, 0, 0), (1, 0, 0), d * .36, 8, r=.02)
    limb(t, (0, -.1, 0), (0, -T, 0), d * .5, j * .85, D)
    armour(t, THIGH[style], T, d, w, P, groove=.07, bevel=.02, seg=2)
    t.loft([(d * .55, -T * .16), (d * .62, -T * .42), (d * .38, -T * .66), (-d * .38, -T * .64), (-d * .5, -T * .34), (-d * .3, -T * .13)], [(w * .9, 1), (w + .05, 1), (w + .08, .86)], P2, bevel=.012)
    t.bolts([(w + .08, -T * y, z * d) for y, z in ((.24, .3), (.24, -.2), (.54, .24), (.54, -.2))], (1, 0, 0), r=.02)
    t.cyl((-w * .95, -T, 0), (w + .03, -T, 0), j, D, 28); t.cyl((w + .03, -T, 0), (w + .08, -T, 0), j * .72, M, 24); t.circle_bolts((w + .08, -T, 0), (1, 0, 0), j * .5, 6, r=.017)
    for x in (-.45, .5): t.piston((x * w, -T * .3, -fwd * d * .85), (x * w, -T * .95, -fwd * j * 1.05), .05)
    t.hose([(-w * .8, -T * .1, -fwd * d * .5), (-w * 1.25, -T * .5, -fwd * d * .9), (-w * .9, -T * .92, -fwd * j * .7)], .03)
    if stripe is not None: t.box((.03, -T * .3, d * .985), (w * .9, T * .22, .03), stripe, rx=.04, bevel=.006)
    if tag: t.text(tag, (w + .105, -T * .4, 0), .2, ry=math.pi / 2)
    s = Piece('shin-p'); q = d * .78
    limb(s, (0, 0, 0), (0, -S, 0), j * .8, j * .62, D)
    armour(s, SHIN[style], S, q, w * .95, P, groove=.06, bevel=.018, seg=2)
    if shield: s.loft([(q * 1.15, S * .3), (q * 1.45, S * .1), (q * 1.4, -S * .5), (q * 1.05, -S * .92), (q * .9, -S * .85), (q * 1.05, -S * .4), (q * 1.0, S * .2)], [(.03 - w * 1.3, .9), (.03 - w * .6, 1), (.03 + w * .6, 1), (.03 + w * 1.3, .9)], P2, groove=.08, bevel=.016)
    else: s.loft([(q * .85, S * .2), (q * 1.25, S * .04), (q * 1.2, -S * .16), (q * .85, -S * .12)], [(.03 - w * .62, .85), (.03 - w * .4, 1), (.03 + w * .4, 1), (.03 + w * .62, .85)], P2, bevel=.012)
    s.loft([(-q * .3, -S * .2), (-q * .45, -S * .66), (-q * 1.05, -S * .6), (-q * 1.2, -S * .36), (-q * .9, -S * .18)], [(.03 - w * .7, .86), (.03 - w * .5, 1), (.03 + w * .5, 1), (.03 + w * .7, .86)], P2, bevel=.012)
    for x in (-.62, .72): s.piston((x * w, -S * .2, -q * .55), (x * w, -S * .93, -j * .85), .042)
    s.box((w * .98, -S * .42, .02), (.04, S * .3, q * .8), D, bevel=.01); s.bolts([(w + .02, -S * y, z * q) for y in (.3, .54) for z in (-.3, .3)], (1, 0, 0), r=.016)
    if N > .01:
        s.cyl((-w * .8, -S, 0), (w, -S, 0), j * .85, D, 24); s.cyl((w, -S, 0), (w + .04, -S, 0), j * .6, M, 20)
        m = Piece('meta-p'); limb(m, (0, 0, 0), (0, -N, 0), j * .7, j * .6, D)
        armour(m, SHIN['round'], N, d * .5, w * .75, P2, bevel=.014, groove=.05); m.loft([(d * .5, 0), (d * .75, -N * .3), (d * .6, -N * .8), (d * .4, -N * .8), (d * .4, -.02)], [(-w * .5, .9), (-w * .3, 1), (w * .4, 1), (w * .6, .9)], P, bevel=.012)
        m.piston((.02, -.04, -d * .55), (.02, -N * .92, -d * .5), .05)
    A = k['ankleHeight']; toe, heel = rig['toeZ'] - rig['ankleZ'], rig['heelZ'] - rig['ankleZ']; f = Piece('foot-p')
    f.cyl((-w * .9, 0, 0), (w * .95, 0, 0), j * .82, D, 24); f.cyl((w * .95, 0, 0), (w + .05, 0, 0), j * .6, M, 20)
    b = A - .1; F = foot
    if toes == 0:  # suola unica, a scarpone
        f.loft([(toe, -b), (toe * .97, -b * .72), (toe * .45, -b * .2), (.16, .04), (-.16, .04), (heel * .7, -b * .45), (heel, -b)], [(-F, .88), (-F * .72, 1), (F * .72, 1), (F, .88)], P, c=(toe * .3, -b), groove=.06, bevel=.018, seg=2)
        f.box((0, -A + .05, (toe + heel) / 2), (F * 1.9, .1, toe - heel), R, bevel=.014)
        for i in range(5): f.box((0, -A + .035, heel + (toe - heel) * (i + .5) / 5), (F * 2.02, .07, .09), D, bevel=.01)
        f.box((0, -b * .5, toe * .8), (F * 1.3, .04, .16), H, rx=.6, bevel=.006); f.piston((0, -.02, .14), (0, -b * .55, toe * .52), .045)
        return
    f.loft([(.24, .03), (.34, -b * .6), (.32, -b), (-.3, -b), (-.32, -b * .55), (-.18, .05)], [(-F * .62, .84), (-F * .45, 1), (F * .45, 1), (F * .62, .84)], P, groove=.05, bevel=.018, seg=2)
    f.box((0, -A + .05, .0), (F * 1.15, .1, .66), R, bevel=.014)
    ln = toe - .2
    for i in range(toes):
        u = (i / (toes - 1) - .5) * 2; q = Piece('_'); z = ln * (1 - .12 * abs(u))
        q.loft([(.06, -b * .25), (z * .5, -b * .45), (z * .88, -b * .85), (z * .92, -A), (0, -A), (-.05, -b * .5)], [(-F * .34, .85), (-F * .24, 1), (F * .24, 1), (F * .34, .85)], P2, groove=.06, bevel=.014)
        q.loft([(z * .66, -b * .5), (z * .95, -b * .8), (z, -A), (z * .62, -A)], [(-F * .22, .85), (-F * .15, 1), (F * .15, 1), (F * .22, .85)], M, bevel=.01)
        q.cyl((-F * .36, -b * .55, .1), (F * .36, -b * .55, .1), .075, D, 16); q.piston((0, -.03, .02), (0, -b * .48, z * .48), .032)
        q.bm.transform(Matrix.Translation(tempra.C(u * F * .55, 0, .2)) @ Matrix.Rotation(u * .26, 4, 'Z')); me = bpy.data.meshes.new('q'); q.bm.to_mesh(me); f.bm.from_mesh(me); del tempra.parts['_']
    f.loft([(-.16, -b * .3), (-.2, -A), (heel, -A), (heel * .95, -b * .85), (heel * .55, -b * .3)], [(-F * .3, .85), (-F * .2, 1), (F * .2, 1), (F * .3, .85)], P2, bevel=.014)

def arm(rig, pad, stripe=H, tag='', r=.22):
    """Spalla con lo spallaccio (pad: come si disegna), braccio, avambraccio e l'attacco dell'arma sul perno."""
    a = Piece('arm-p'); gx, gy, gz = rig['gun']; el = (gx, gy, gz - .38)
    a.cyl((0, 0, 0), (gx + .1, 0, 0), r, D, 24); limb(a, (gx, .02, 0), el, r * .95, r * .75, P2)
    a.cyl((gx - .24, gy, el[2]), (gx + .24, gy, el[2]), r * .82, D, 24); a.cyl((gx + .24, gy, el[2]), (gx + .29, gy, el[2]), r * .58, M, 20); a.circle_bolts((gx + .288, gy, el[2]), (1, 0, 0), r * .4, 6, r=.016)
    a.box((gx, gy, gz - .16), (.3, .3, .34), D, bevel=.018); a.box((gx, gy, gz - .02), (.36, .36, .06), M, bevel=.01)
    a.piston((gx - .1, -.06, -.2), (gx - .1, gy + .02, el[2] - .13), .042); a.hose([(.12, -.05, -.18), (gx - .3, gy * .6, el[2] - .3), (gx - .12, gy, gz - .2)], .032)
    pad(a, gx, stripe)
    if tag: a.text(tag, (gx + .345, .06, 0), .24, ry=math.pi / 2)

def pad_slab(a, x, st):
    a.loft([(.62, .3), (.66, -.2), (.45, -.42), (-.5, -.42), (-.66, -.15), (-.62, .34), (-.4, .5), (.42, .5)], [(x - .26, .92), (x - .2, 1), (x + .2, 1), (x + .34, .84)], P, groove=.07, bevel=.022, seg=2)
    a.box((x + .02, .5, 0), (.3, .06, .7), P2, bevel=.012); a.bolts([(x + .3, y, z) for y in (.3, -.24) for z in (-.38, -.13, .13, .38)], (1, 0, 0), r=.022)
    if st is not None: a.box((x + .02, .06, .645), (.3, .3, .04), st, bevel=.008)
def pad_round(a, x, st):
    a.turn((x - .24, .06, 0), (x + .34, .06, 0), [(0, .5), (.12, .56), (.5, .54), (.82, .42), (1, .2)], P, 28, bevel=.012); a.turn((x + .2, .06, 0), (x + .37, .06, 0), [(0, .3), (.6, .3), (1, .22)], P2, 24)
    a.circle_bolts((x + .12, .06, 0), (1, 0, 0), .5, 14, r=.022, h=.05); a.loft([(.42, -.2), (.5, -.52), (-.5, -.52), (-.42, -.2)], [(x + .06, 1), (x + .16, 1), (x + .22, .9)], P2, bevel=.014, groove=.08)
def pad_fin(a, x, st):
    a.loft([(.5, .1), (.34, -.2), (-.5, -.24), (-.85, .1), (-.8, .24), (.1, .3)], [(x - .2, .9), (x - .12, 1), (x + .14, 1), (x + .24, .8)], P, groove=.06, bevel=.016, seg=2); a.box((x + .02, .27, -.25), (.2, .04, .6), P2, rx=-.06, bevel=.01)
def pad_box(a, x, st):
    a.box((x + .02, .1, -.02), (.5, .62, .78), P, groove=.07, bevel=.03, seg=2); a.box((x + .29, .1, -.02), (.05, .44, .56), P2, bevel=.012); a.bolts([(x + .315, .1 + y, -.02 + z) for y in (-.17, .17) for z in (-.22, .22)], (1, 0, 0), r=.02)
    a.box((x + .02, .43, -.02), (.34, .05, .5), D, bevel=.01); a.cyl((x - .16, .5, -.02), (x + .2, .5, -.02), .07, P2, 14)

# ---------------------------------------------------------------- i mech
def battle():
    """Fortezza tozza: torre ottagonale, vetro a feritoia, lama da sfondamento sul muso."""
    g = RIGS['battle']; h = Piece('hull'); y = g['bottomY'] - .35; pelvis(h, y, g['legs']['hipX'], 2.42, .52); sleeve(h, 1.3, g, .4)
    stack(h, [(2.35, .85, .82, .3, 0), (2.68, 1.36, 1.2, .4, 0), (3.2, 1.5, 1.32, .45, 0), (3.86, 1.2, .82, .35, -.18)], P, groove=.1, bevel=.026, seg=2)
    stack(h, [(3.84, 1.0, .66, .25, -.2), (4.06, .86, .54, .2, -.22)], P2, groove=.1, bevel=.018); pylon(h, g, 3.86, .36, .56)
    h.box((0, 3.56, .97), (1.36, .2, .1), D, rx=-.77, bevel=.016)
    for x in (-.43, 0, .43): h.box((x, 3.57, 1.012), (.36, .085, .06), G, rx=-.77, bevel=.006)
    h.box((0, 3.76, .87), (1.5, .07, .32), P2, rx=.12, bevel=.014)
    # lama e paraurti
    h.loft([(1.62, 2.95), (1.72, 2.62), (1.6, 2.34), (1.48, 2.36), (1.58, 2.62), (1.5, 2.95)], [(-1.05, .94), (-.9, 1), (.9, 1), (1.05, .94)], P2, bevel=.014); h.box((0, 2.72, 1.7), (1.6, .14, .03), H, rx=-.28, bevel=.006)
    for x in SIDES:
        h.piston((x * .6, 2.62, 1.1), (x * .6, 2.62, 1.55), .07); lamp(h, (x * 1.08, 3.3, 1.38), .09); lamp(h, (x * .88, 3.3, 1.41), .06)
        h.box((x * 1.53, 2.98, .45), (.14, .46, .8), P2, bevel=.018, groove=.1); h.text('4', (x * 1.61, 2.98, .45), .32, ry=x * math.pi / 2)
        h.box((x * 1.2, 2.62, -.95), (.5, .34, .4), D, bevel=.02); exhaust(h, (x * .78, 3.5, -1.15), (x * .86, 4.42, -1.42), .13)
        h.hose([(x * 1.1, 3.8, .3), (x * 1.3, 4.0, .0), (x * 1.05, 4.0, -.25)], .035); h.hose([(x * .9, 2.5, -.9), (x * 1.2, 2.3, -.5), (x * .7, 2.35, -.2)], .05)
        for i in range(4): h.hose([(x * 1.3, 2.75 + .24 * i, -.98 + .02 * i), (x * 1.42, 2.75 + .24 * i, -1.2), (x * 1.05, 2.75 + .24 * i, -1.22 + .02 * i)], .015, M, 6, 6, False)
        h.bolts([(x * (1.42 - .1 * i), 3.2 + .22 * i, 1.0 - .14 * i) for i in range(3)], (x, .4, .8), r=.026)
    stack(h, [(2.7, .8, .34, .1, -1.24), (3.6, .74, .3, .1, -1.14)], P2, groove=.1, bevel=.018); vent(h, (0, 3.15, -1.56), 1.0, .6, 9, -1)
    h.cyl((0, 4.0, -.2), (0, 4.24, -.2), .34, P, 28); h.cyl((0, 4.24, -.2), (0, 4.29, -.2), .27, P2, 28); h.circle_bolts((0, 4.24, -.2), (0, 1, 0), .305, 12, r=.014)
    for i in range(7): a = (i - 3) * .42; h.box((.33 * math.sin(a), 4.13, -.2 + .33 * math.cos(a)), (.1, .08, .05), G, ry=a, bevel=.006)
    antenna(h, -.62, 4.0, -.55, 1.2); arm(g, pad_slab, tag='04'); legs(g['legs'], 'slab', .34, .5, 3, .62, shield=True)

def military():
    """Cavaliere: corazza a petto, elmo con la visiera, falde sui fianchi."""
    g = RIGS['military']; h = Piece('hull'); y = g['bottomY'] - .35; pelvis(h, y, g['legs']['hipX'], 2.5, .42, 'keel'); sleeve(h, .95, g, .34)
    stack(h, [(2.42, .5, .44, .16, 0), (2.72, .72, .6, .2, .04), (3.22, 1.12, .84, .3, .08), (3.72, 1.14, .72, .28, 0), (4.0, .86, .52, .2, -.1)], P, groove=.09, bevel=.024, seg=2)
    h.loft([(.72, 2.58), (1.12, 3.2), (1.02, 3.62), (.62, 3.95), (.5, 3.5), (.45, 2.8)], [(-.42, .72), (-.06, 1), (.06, 1), (.42, .72)], P2, c=(.55, 3.2), bevel=.02, groove=.1)
    h.loft([(.86, 2.8), (1.16, 3.2), (1.06, 3.6), (1.0, 3.55), (1.08, 3.2), (.8, 2.84)], [(-.03, 1), (.03, 1)], D, bevel=.004)
    # gorgiera, elmo, visiera, cresta
    h.turn((0, 3.9, .1), (0, 4.12, .12), [(0, .5), (.5, .46), (1, .34)], D, 24, bevel=.01)
    stack(h, [(4.04, .22, .26, .1, .16), (4.24, .3, .36, .12, .18), (4.52, .29, .34, .12, .14), (4.74, .14, .22, .06, .06)], P, bevel=.02, seg=2, groove=.05)
    h.loft([(.6, 4.3), (.62, 4.4), (.5, 4.5), (.3, 4.5), (.3, 4.3)], [(-.27, .8), (-.2, 1), (.2, 1), (.27, .8)], D, bevel=.01); h.box((0, 4.41, .6), (.4, .045, .05), L, bevel=.006)
    h.loft([(.64, 4.28), (.52, 4.06), (.3, 4.04), (.3, 4.28)], [(-.2, .7), (-.05, 1), (.05, 1), (.2, .7)], P2, bevel=.012); h.loft([(.36, 4.72), (.1, 4.96), (-.42, 4.86), (-.3, 4.5), (.1, 4.7)], [(-.025, 1), (.025, 1)], D, bevel=.008)
    for x in SIDES:
        h.cyl((x * .27, 4.38, .14), (x * .34, 4.38, .14), .1, M, 18); lamp(h, (x * .66, 3.52, .82), .055)
        # falde: tre lame sovrapposte per lato
        for i in range(3): h.box((x * (.3 + .2 * i), y + .02 - .03 * i, .5 - .11 * i), (.26, .56, .05), P if i % 2 == 0 else P2, rx=-.16, ry=x * .3 * i, bevel=.012)
        h.box((x * .3, y - .19, .57), (.18, .05, .03), H, rx=-.16, bevel=.004)
        for i in range(4): h.box((x * (.98 - .1 * i), 3.02 - .13 * i, .5 - .02 * i), (.3, .035, .5), D, rz=x * .7, bevel=.006)
        h.text('IV', (x * .5, 3.42, .99), .2, ry=x * .62, rx=-.05); exhaust(h, (x * .42, 3.2, -.95), (x * .5, 4.1, -1.25), .11)
        h.loft([(-.7, 3.95), (-1.0, 4.0), (-1.45, 3.2), (-1.2, 2.7), (-.75, 3.0)], [(x * .72, 1), (x * .78, 1), (x * .82, .92)], P2, bevel=.012, groove=.1); h.hose([(x * .6, 2.85, -.5), (x * .95, 2.75, -.7), (x * .7, 3.2, -.85)], .045)
        h.bolts([(x * 1.1, 3.3 + .13 * i, .3) for i in range(3)], (x, 0, .3), r=.022)
    stack(h, [(2.8, .55, .3, .1, -.72), (3.7, .66, .36, .12, -.74), (3.95, .5, .26, .1, -.66)], P2, groove=.09, bevel=.018); vent(h, (0, 3.3, -1.1), .62, .62, 8, -1); pylon(h, g, 3.92, .28, .42)
    antenna(h, .3, 3.95, -.8, 1.1); arm(g, pad_box); legs(g['legs'], 'round', .33, .46, 0, .36, shield=True, stripe=None, tag='IV')

def tl22():
    """Elicottero su zampe: fusoliera lunga, due tettucci in fila, gondole dei motori, coda a V."""
    g = RIGS['tl22']; h = Piece('hull'); y = g['bottomY'] - .35; pelvis(h, y, g['legs']['hipX'], 3.38, .34, 'keel'); sleeve(h, .55, g, .27)
    tube(h, [(-1.85, 4.0, .1, .12, .04), (-1.2, 3.95, .27, .3, .1), (-.6, 3.88, .56, .54, .2), (.3, 3.82, .6, .54, .2), (.95, 3.74, .48, .44, .16), (1.55, 3.56, .3, .3, .1), (1.92, 3.46, .13, .14, .05)], P, groove=.08, bevel=.02, seg=2)
    tube(h, [(-.5, 3.36, .3, .1, .05), (.6, 3.3, .32, .12, .05), (1.3, 3.3, .2, .09, .04)], P2, bevel=.012)
    for prof in ([(1.62, 3.72), (1.3, 4.02), (.98, 4.16), (.82, 4.1), (.82, 3.8)], [(.86, 4.1), (.6, 4.38), (.25, 4.5), (-.1, 4.44), (-.12, 4.1)]):
        h.loft(prof, [(-.3, .84), (-.22, 1), (.22, 1), (.3, .84)], G, bevel=.012)
        for x in (-.24, 0, .24):
            for a, b in zip(prof[:-1], prof[1:-1]): h.turn((x, a[1], a[0]), (x, b[1], b[0]), [(0, .022), (1, .022)], P2, 6)
    h.box((0, 4.12, .85), (.6, .07, .08), P2, bevel=.012); h.cyl((0, 3.28, 1.35), (0, 3.08, 1.4), .11, D, 18); h.turn((0, 3.02, 1.28), (0, 3.02, 1.54), [(0, .06), (.25, .13), (.7, .13), (1, .07)], D, 18, bevel=.006); lamp(h, (0, 3.02, 1.55), .06, .03, G)
    h.barrel((0, 3.46, 1.9), (0, 3.45, 2.3), .024, M)
    for x in SIDES:
        q = x * .66
        h.turn((q, 4.24, .42), (q, 4.2, -1.12), [(0, .16), (0, .2), (.06, .24), (.5, .25), (.8, .2), (.82, .22), (1, .17), (1, .13), (.9, .12)], P2, 24, bevel=.008); h.turn((q, 4.24, .3), (q, 4.24, .47), [(0, .13), (.4, .1), (1, .015)], M, 16)
        for i in range(6): t = math.pi / 3 * i; h.box((q + .13 * math.cos(t), 4.24 + .13 * math.sin(t), .4), (.1, .012, .03), D, rz=t, bevel=0)
        h.box((x * .66, 4.0, -.3), (.2, .22, .8), D, bevel=.014)
        h.box((x * .42, 4.12, -1.62), (.72, .035, .36), P2, rz=x * .5, ry=0, bevel=.008)
        h.box((x * .7, 4.27, -1.63), (.14, .04, .37), H, rz=x * .5, bevel=.005); lamp(h, (x * .4, 3.56, 1.22), .045); h.text('22', (x * .607, 3.86, .1), .3, ry=x * math.pi / 2)
        h.hose([(x * .3, 3.4, -.4), (x * .5, 3.2, -.6), (x * .25, 3.15, -.3)], .035); h.bolts([(x * .605, 3.62, -.45 + .15 * i) for i in range(6)], (x, 0, 0), r=.014)
        h.turn((x * .2, 3.62, 1.75), (x * .22, 3.62, 2.1), [(0, .018), (1, .007)], M, 6)
    h.loft([(-1.25, 4.1), (-1.6, 4.72), (-1.95, 4.78), (-1.85, 4.06)], [(-.025, 1), (.025, 1)], P, bevel=.01)
    h.box((0, 4.4, -.45), (.62, .12, .8), P2, bevel=.018, groove=.08); vent(h, (0, 3.98, -1.86), .1, .1, 2, -1); pylon(h, g, 4.44, .22, .44); antenna(h, 0, 4.45, -.85, .7)
    arm(g, pad_fin, r=.18); legs(g['legs'], 'bird', .2, .38, 3, .46)

def camo():
    """Ricognitore: cabina a vetri tutt'attorno, gabbia tubolare, palo dei sensori e bagagli appesi."""
    g = RIGS['camo']; h = Piece('hull'); y = g['bottomY'] - .35; pelvis(h, y, g['legs']['hipX'], 2.9, .34); sleeve(h, .68, g, .25)
    stack(h, [(2.86, .46, .48, .16, .02), (3.05, .74, .74, .22, .06), (3.36, .78, .78, .22, .06)], P, groove=.07, bevel=.02, seg=2)
    stack(h, [(3.36, .73, .73, .2, .06), (3.66, .66, .62, .18, .02)], G, bevel=.012); stack(h, [(3.64, .74, .7, .22, .02), (3.76, .72, .66, .22, 0), (3.88, .52, .46, .16, -.04)], P, groove=.08, bevel=.018, seg=2)
    lo, up = octagon(.76, .76, .21), octagon(.69, .65, .185)
    for a, b in zip(lo, up): h.turn((a[0], 3.34, a[1] + .06), (b[0], 3.68, b[1] + .02), [(0, .036), (1, .034)], P2, 6)
    h.box((0, 3.5, .74), (.05, .34, .05), P2, rx=-.35, bevel=.008); h.box((0, 3.2, .86), (.74, .2, .06), P2, bevel=.014); vent(h, (0, 3.2, .89), .4, .1, 3)
    # gabbia tubolare anteriore, fari, verricello
    h.hose([(-.55, 2.98, .72), (-.62, 2.86, 1.12), (.62, 2.86, 1.12), (.55, 2.98, .72)], .03, M, 14, 8, False); h.cyl((-.2, 2.94, .86), (.2, 2.94, .86), .08, M, 18); h.box((0, 2.94, .8), (.5, .2, .12), D, bevel=.012)
    for x in SIDES:
        lamp(h, (x * .5, 3.2, .92), .075); h.box((x * .82, 3.12, -.2), (.14, .3, .5), P2, bevel=.02, groove=.05); h.box((x * .82, 3.3, -.2), (.06, .06, .3), D, bevel=.01)
        h.hose([(x * .72, 3.86, .4), (x * .8, 4.02, .1), (x * .72, 3.86, -.4)], .022, M, 10, 6, False); exhaust(h, (x * .4, 3.2, -.74), (x * .46, 3.95, -.95), .07)
        for i in range(3): h.box((x * .66, 2.62 + .14 * i, .3), (.02, .02, .2), M, bevel=.004)
        h.text('M1', (x * .785, 3.2, .3), .18, ry=x * math.pi / 2); h.bolts([(x * .72, 3.71, -.35 + .14 * i) for i in range(5)], (x, 0, 0), r=.014)
    h.cyl((-.6, 3.02, -.86), (.6, 3.02, -.86), .13, R, 18); [h.cyl((q, 3.02, -.86), (q + .05, 3.02, -.86), .142, D, 18) for q in (-.42, -.02, .38)]
    stack(h, [(3.14, .5, .18, .06, -.82), (3.62, .46, .16, .06, -.76)], P2, bevel=.016, groove=.06); vent(h, (0, 3.38, -.98), .5, .3, 6, -1)
    # palo dei sensori
    h.turn((0, 3.8, -.48), (0, 4.72, -.48), [(0, .13), (.1, .13), (.12, .08), (.5, .08), (.52, .06), (1, .06)], D, 18); h.box((0, 4.82, -.46), (.42, .24, .26), P, bevel=.022, seg=2)
    lamp(h, (-.1, 4.83, -.31), .075, .05, G); lamp(h, (.11, 4.86, -.31), .045, .05, W); h.cyl((-.32, 4.82, -.46), (-.2, 4.82, -.46), .08, M, 16); h.cyl((.2, 4.82, -.46), (.32, 4.82, -.46), .08, M, 16); h.hose([(.05, 4.7, -.5), (.24, 4.3, -.6), (.06, 3.86, -.6)], .022)
    antenna(h, -.5, 3.8, -.4, 1.4); pylon(h, g, 3.84, .22, .36); arm(g, pad_box, r=.18); legs(g['legs'], 'box', .24, .32, 2, .44, stripe=None)

def pvo():
    """Contraerea: tamburo corazzato con gli oblò, cupola e il piatto del radar sul palo."""
    g = RIGS['pvo']; h = Piece('hull'); y = g['bottomY'] - .35; pelvis(h, y, g['legs']['hipX'], 3.0, .4, 'drum'); sleeve(h, .74, g, .28)
    h.turn((0, 2.96, 0), (0, 4.14, 0), [(0, .52), (.1, .74), (.14, .84), (.42, .86), (.43, .82), (.47, .82), (.48, .86), (.8, .84), (.9, .74), (1, .7)], P, 28, bevel=.014)
    h.turn((0, 4.12, 0), (0, 4.46, 0), [(0, .74), (.2, .72), (.55, .56), (.85, .3), (1, .12)], P2, 28, bevel=.01); h.circle_bolts((0, 4.14, 0), (0, 1, 0), .715, 24, r=.016)
    for i in range(16):
        a = math.pi / 8 * (i + .5); s, c = math.sin(a), math.cos(a)
        if c < .8: h.cyl((.8 * s, 3.8, .8 * c), (.875 * s, 3.8, .875 * c), .085, D, 14); h.cyl((.87 * s, 3.8, .87 * c), (.885 * s, 3.8, .885 * c), .058, G, 14, .004)
        if abs(s) < .8 and c < .6: h.box((.875 * s, 3.27, .875 * c), (.24, .3, .05), P2, ry=a, bevel=.012)
    # cabina sporgente
    tube(h, [(.5, 3.56, .46, .46, .14), (1.05, 3.52, .42, .42, .14), (1.42, 3.4, .3, .24, .1)], P, groove=.06, bevel=.02, seg=2)
    h.loft([(1.4, 3.56), (1.08, 3.93), (.86, 3.98), (.86, 3.7), (1.3, 3.46)], [(-.35, .8), (-.25, 1), (.25, 1), (.35, .8)], G, bevel=.01)
    for x in (-.26, 0, .26): h.turn((x, 3.57, 1.42), (x, 3.96, 1.06), [(0, .024), (1, .024)], P2, 6)
    h.box((0, 4.0, 1.02), (.7, .06, .3), P2, rx=.1, bevel=.012); lamp(h, (0, 3.32, 1.47), .07); h.box((0, 3.12, 1.16), (.5, .1, .3), H, rx=.3, bevel=.01)
    # radar: palo, piatto, ricevitore
    h.turn((0, 4.2, -.56), (0, 4.92, -.7), [(0, .16), (.2, .16), (.22, .1), (.8, .1), (.82, .15), (1, .15)], D, 20); c = Vector((0, 5.12, -.6)); n = Vector((0, .3, 1)).normalized()
    h.turn(c - n * .12, c + n * .16, [(0, .1), (.12, .3), (.5, .5), (1, .62), (1, .59), (.56, .46), (.3, .24), (.26, .03)], P2, 28)
    h.turn(c - n * .2, c - n * .06, [(0, .1), (1, .16)], D, 16); h.turn(c + n * .4, c + n * .52, [(0, .03), (.4, .06), (1, .05)], M, 12)
    for i in range(3): a = math.tau / 3 * i + .5; u = Vector((math.cos(a), math.sin(a) * n.z, -math.sin(a) * n.y)); h.turn(c + n * .13 + u * .56, c + n * .46 + u * .04, [(0, .012), (1, .012)], M, 6)
    for x in SIDES:
        h.box((x * .52, 3.5, -.76), (.36, .7, .34), P2, ry=x * .55, bevel=.02, groove=.08); exhaust(h, (x * .34, 3.6, -.92), (x * .4, 4.24, -1.12), .085); lamp(h, (x * .34, 3.3, 1.36), .045)
        h.hose([(x * .1, 4.86, -.72), (x * .3, 4.6, -.9), (x * .2, 4.2, -.66)], .024); h.text('73', (x * .437, 3.52, .95), .2, ry=x * math.pi / 2); h.hose([(x * .6, 3.1, -.5), (x * .8, 2.9, -.6), (x * .3, 2.8, -.36)], .04)
    vent(h, (0, 3.5, -.89), .34, .5, 7, -1); pylon(h, g, 4.26, .24, .4); antenna(h, -.44, 4.3, .3, .9); arm(g, pad_box, r=.19); legs(g['legs'], 'bird', .23, .38, 2, .5)

def ironclad():
    """Corazzata a vapore: casamatta a pareti inclinate, sperone, torre di comando, due fumaioli, rivetti ovunque."""
    g = RIGS['ironclad']; h = Piece('hull'); y = g['bottomY'] - .35; pelvis(h, y, g['legs']['hipX'], 2.62, .42); sleeve(h, .8, g, .3)
    stack(h, [(2.56, .66, 1.0, .4, .05), (2.78, 1.02, 1.42, .56, .1), (3.0, 1.06, 1.48, .58, .1)], P2, groove=.1, bevel=.02); stack(h, [(2.98, .98, 1.36, .54, .08), (3.72, .68, .92, .36, -.04)], P, groove=.09, bevel=.024, seg=2)
    stack(h, [(3.0, 1.12, 1.54, .6, .1), (3.05, 1.12, 1.54, .6, .1)], M, bevel=.008); stack(h, [(3.7, .74, .98, .38, -.04), (3.78, .72, .96, .38, -.04)], P2, bevel=.012)
    h.loft([(1.4, 3.0), (1.96, 2.78), (1.86, 2.66), (1.3, 2.62)], [(-.4, .55), (-.07, 1), (.07, 1), (.4, .55)], M, c=(1.4, 2.8), bevel=.014)
    # rivetti lungo le cinture della casamatta
    for yy, w, d, c, z0 in ((2.9, 1.045, 1.455, .57, .1), (3.12, .945, 1.31, .52, .066), (3.62, .74, 1.0, .39, -.02)):
        o = octagon(w, d, c)
        for a, b in zip(o, o[1:] + o[:1]):
            n = Vector((b[1] - a[1], 0, a[0] - b[0])); n = n if n.dot(Vector((a[0] + b[0], 0, a[1] + b[1]))) > 0 else -n; m = max(2, int(n.length / .17))
            h.bolts([(a[0] + (b[0] - a[0]) * (i + .5) / m, yy, z0 + a[1] + (b[1] - a[1]) * (i + .5) / m) for i in range(m)], n, r=.018)
    # feritoie della plancia
    h.box((0, 3.4, 1.12), (.84, .24, .1), D, rx=-.56, bevel=.014)
    for x in (-.26, 0, .26): h.box((x, 3.41, 1.165), (.22, .13, .05), G, rx=-.56, bevel=.008)
    h.box((0, 3.57, 1.08), (.96, .06, .2), P2, rx=.05, bevel=.012)
    h.turn((0, 3.74, .28), (0, 4.24, .28), [(0, .36), (.1, .33), (.78, .33), (.8, .38), (.92, .38), (1, .24)], P, 24, bevel=.012); h.circle_bolts((0, 3.8, .28), (0, 1, 0), .345, 14, r=.014)
    for i in range(5): a = (i - 2) * .5; h.box((.325 * math.sin(a), 4.04, .28 + .325 * math.cos(a)), (.13, .06, .05), G, ry=a, bevel=.005)
    for z, t in ((-.32, 4.72), (-.74, 4.6)):
        h.turn((0, 3.72, z), (0, t, z - .1), [(0, .24), (.06, .24), (.08, .19), (.7, .18), (.71, .205), (.76, .205), (.77, .18), (.93, .18), (.94, .215), (1, .215), (1, .16), (.85, .15)], P2 if z > -.5 else P, 24); h.cyl((0, t - .26, z - .075), (0, t - .16, z - .085), .186, D, 24, .003)
        for x in SIDES: h.turn((x * .56, 3.76, z + .2), (x * .17, t - .12, z - .07), [(0, .008), (1, .008)], M, 5)
    for x in SIDES:
        for z in (.72, .1, -.52): h.turn((x * .88, 3.34, z), (x * .95, 3.32, z), [(0, .13), (.6, .13), (1, .1)], M, 18); h.turn((x * .94, 3.32, z), (x * .956, 3.316, z), [(0, .08), (1, .075)], G, 16)
        px, py, pz = g['pod']; h.box((x * (px - .04), 3.68, pz), (.44, .1, .62), P2, bevel=.016); h.box((x * .82, 3.6, pz), (.4, .2, .4), D, bevel=.016)
        # ancora e catena
        h.hose([(x * .5, 3.02, 1.36), (x * .72, 2.98, 1.5), (x * .7, 2.62, 1.34)], .026, M, 12, 6); h.box((x * .7, 2.52, 1.32), (.05, .3, .05), M, bevel=.008); h.box((x * .7, 2.4, 1.32), (.26, .06, .06), M, bevel=.01)
        h.turn((x * .5, 3.76, -.95), (x * .62, 4.12, -1.12), [(0, .05), (.6, .05), (.7, .11), (1, .13), (1, .1), (.8, .07)], M, 16); lamp(h, (x * .5, 3.86, .72), .065)
        h.hose([(x * .7, 3.78, .8), (x * .78, 3.98, .0), (x * .7, 3.78, -.85)], .012, M, 12, 6, False)
    vent(h, (0, 3.3, -1.18), .56, .44, 7, -1); pylon(h, g, 3.7, .24, .4); antenna(h, .5, 3.78, -.6, 1.0); arm(g, pad_slab); legs(g['legs'], 'round', .28, .44, 0, .4)

def ragno3():
    """Granchio: gusci sovrapposti, grappolo d'occhi, quattro zampe ad arco con la punta d'acciaio."""
    g = RIGS['ragno3']; h = Piece('hull'); y = g['bottomY'] - .35; sleeve(h, .9, g, .27)
    stack(h, [(y - .32, .5, .5, .16, 0), (y - .1, .84, .84, .3, 0), (y + .3, .95, 1.0, .34, 0)], D, bevel=.02, groove=.1)
    stack(h, [(2.62, 1.0, 1.16, .42, 0), (2.8, 1.26, 1.42, .5, 0), (3.02, 1.3, 1.46, .52, 0), (3.34, 1.02, 1.16, .42, -.06)], P, groove=.09, bevel=.026, seg=2)
    stack(h, [(3.3, .9, 1.02, .38, -.08), (3.48, .88, .98, .36, -.1), (3.74, .56, .64, .24, -.16)], P2, groove=.08, bevel=.02); stack(h, [(3.72, .42, .5, .18, -.18), (3.88, .28, .36, .12, -.2)], P, bevel=.018)
    for i in range(5): z = .72 - .34 * i; t = 3.5 + .2 * (1 - abs(i - 2) / 2); h.loft([(z + .12, t - .06), (z - .02, t + .22), (z - .2, t + .16), (z - .16, t - .06)], [(-.09, .7), (-.04, 1), (.04, 1), (.09, .7)], M, bevel=.01)
    # muso: occhi, mandibole
    tube(h, [(1.1, 2.92, .5, .26, .12), (1.5, 2.88, .42, .22, .1), (1.72, 2.84, .28, .13, .06)], P2, bevel=.018, groove=.06)
    for x, yy, r in ((.1, 2.96, .06), (.27, 2.99, .045), (.2, 2.84, .035), (.38, 2.87, .03)):
        for s in SIDES: lamp(h, (s * x, yy, 1.7 - x * .3), r, .14)
    h.box((0, 3.12, 1.42), (.62, .05, .3), G, rx=.12, bevel=.01)
    for s in SIDES:
        h.cyl((s * .34, 2.62, 1.2), (s * .52, 2.62, 1.2), .11, D, 18); limb(h, (s * .43, 2.62, 1.2), (s * .5, 2.42, 1.62), .09, .07, P); h.loft([(1.6, 2.48), (1.98, 2.4), (1.72, 2.32), (1.56, 2.36)], [(s * .5 - .05, .8), (s * .5, 1), (s * .5 + .05, .8)], M, bevel=.008); h.piston((s * .4, 2.72, 1.3), (s * .47, 2.5, 1.56), .028)
        for f in SIDES:
            c = (s * .62, f * .62); h.cyl((c[0], y - .3, c[1]), (c[0], y + .36, c[1]), .37, D, 28); h.cyl((c[0], y + .3, c[1]), (c[0], y + .4, c[1]), .42, P2, 28); h.circle_bolts((c[0], y - .3, c[1]), (0, -1, 0), .28, 10, r=.02)
            h.box((s * 1.02, 3.2, f * 1.0 - .03), (.3, .05, .4), H if f > 0 else P2, rz=-s * .75, ry=s * f * .5, bevel=.01)
        h.box((s * 1.29, 2.92, -.42), (.08, .22, .6), D, bevel=.012)
        h.bolts([(s * 1.29, 2.92, .1 + .14 * i) for i in range(4)], (s, 0, 0), r=.022); exhaust(h, (s * .4, 3.1, -1.2), (s * .52, 3.7, -1.6), .12); h.hose([(s * .7, 2.7, -.95), (s * .95, 2.4, -1.05), (s * .5, 2.3, -.7)], .05); h.hose([(s * .2, 2.55, 1.0), (s * .3, 2.2, .8), (s * .2, 2.15, .4)], .04)
    stack(h, [(2.7, .6, .26, .1, -1.38), (3.2, .52, .22, .08, -1.28)], P2, bevel=.016, groove=.08); vent(h, (0, 2.96, -1.62), .66, .34, 6, -1); pylon(h, g, 3.4, .3, .5); antenna(h, .2, 3.8, -.5, .9)
    a = Piece('arm-p'); gx, gy, gz = g['gun']; a.cyl((-.1, 0, 0), (.24, 0, 0), .24, D, 24); a.cyl((.24, 0, 0), (.3, 0, 0), .17, M, 20); a.circle_bolts((.295, 0, 0), (1, 0, 0), .12, 6, r=.018)
    a.loft([(.2, .3), (.26, -.26), (-.34, -.3), (-.44, .1), (-.24, .34)], [(-.06, .9), (0, 1), (.16, 1), (.22, .9)], P, bevel=.018, groove=.06, seg=2); a.box((gx, gy, gz - .14), (.32, .32, .3), D, bevel=.018); a.box((gx, gy, gz - .01), (.38, .38, .05), M, bevel=.01)
    # zampa: +z verso fuori
    k = g['quad'][0]['kinematics']; T, S, A = k['thigh'], k['shin'], k['ankleHeight']; t = Piece('thigh-q0')
    t.cyl((-.3, 0, 0), (.3, 0, 0), .27, D, 28); [t.cyl((s * .3, 0, 0), (s * .36, 0, 0), .2, M, 24) for s in SIDES]; limb(t, (0, -.1, 0), (0, -T, 0), .2, .16, D)
    for y0, y1, d, w in ((.1, -.8, .36, .27), (-.66, -1.35, .33, .24), (-1.22, -1.86, .29, .21)):
        t.loft([(d * .8, y0), (d * 1.12, y0 - .18), (d * .8, y1), (-d * .5, y1 + .06), (-d * .72, y0 - .22), (-d * .5, y0)], [(-w, .86), (-w * .7, 1), (w * .7, 1), (w, .86)], P if y0 != -.66 else P2, groove=.1, bevel=.02)
    [t.piston((s * .16, -.42, -.3), (s * .14, -T + .12, -.2), .06) for s in SIDES]; t.box((0, -.4, .385), (.3, .3, .04), H, rx=.05, bevel=.008); t.hose([(.24, -.2, -.2), (.36, -1.0, -.36), (.2, -T + .1, -.12)], .035)
    t.cyl((-.26, -T, 0), (.26, -T, 0), .21, D, 28); [t.cyl((s * .26, -T, 0), (s * .31, -T, 0), .15, M, 24) for s in SIDES]; [t.circle_bolts((s * .308, -T, 0), (s, 0, 0), .1, 6, r=.018) for s in SIDES]
    q = Piece('shin-q0'); limb(q, (0, 0, 0), (0, -S, 0), .17, .13, D); q.loft([(.2, .3), (.36, .12), (.36, -.5), (.2, -1.08), (.06, -1.06), (.1, .16)], [(-.25, .84), (-.17, 1), (.17, 1), (.25, .84)], P, groove=.06, bevel=.02, seg=2)
    q.loft([(-.08, -.2), (-.12, -.9), (-.26, -.8), (-.32, -.4), (-.24, -.18)], [(-.17, .86), (-.11, 1), (.11, 1), (.17, .86)], P2, bevel=.014); [q.piston((s * .19, -.16, -.08), (s * .17, -S + .06, -.04), .045) for s in SIDES]; q.cyl((-.2, -S, 0), (.2, -S, 0), .17, D, 24); [q.cyl((s * .2, -S, 0), (s * .24, -S, 0), .12, M, 20) for s in SIDES]
    f = Piece('foot-q0'); f.turn((0, .04, 0), (0, -A + .2, 0), [(0, .12), (.15, .2), (.5, .17), (1, .13)], P2, 12, bevel=.012); f.turn((0, -A + .24, 0), (0, -A, 0), [(0, .17), (.35, .3), (.8, .34), (1, .32)], D, 20, bevel=.01)
    for i in range(4):
        c = Piece('_'); c.loft([(.1, -.3), (.34, -.4), (.56, -A + .02), (.5, -A), (.2, -A), (.08, -.5)], [(-.1, .8), (-.06, 1), (.06, 1), (.1, .8)], M if i % 2 else P, bevel=.012); c.piston((0, -.1, .14), (0, -.44, .32), .026)
        c.bm.transform(Matrix.Rotation(math.pi / 2 * i + math.pi / 4, 4, 'Z')); me = bpy.data.meshes.new('q'); c.bm.to_mesh(me); f.bm.from_mesh(me); del tempra.parts['_']

LOOK = {  # vernici opache da mezzo militare: vernice, seconda vernice, macchie
    'battle': (((.215, .165, .10), .66, 0, 1), ((.10, .088, .062), .64, 0, 1), ()), 'military': (((.052, .062, .072), .6, 0, 1), ((.105, .115, .12), .6, 0, 1), ()),
    'tl22': (((.15, .165, .175), .58, 0, .9), ((.078, .088, .095), .6, 0, .9), ()), 'camo': (((.062, .072, .038), .68, 0, .9), ((.045, .05, .032), .66, 0, .9), ((.022, .023, .02), (.105, .07, .04))),
    'pvo': (((.06, .068, .038), .66, 0, 1), ((.038, .042, .028), .66, 0, 1), ()), 'ironclad': (((.115, .128, .135), .6, 0, 1), ((.05, .053, .056), .62, 0, 1), ()),
    'ragno3': (((.12, .098, .068), .64, 0, 1), ((.05, .048, .042), .62, 0, 1), ())}
def fit(parts):
    for n, p in parts.items(): dettagli.dress(p, .03 if n == 'hull' else .02)

def produce(shapes, looks):
    args = sys.argv[sys.argv.index('--') + 1:]; out, name = args[:2]; os.makedirs(out, exist_ok=True); rig = RIGS[name]
    paint, second, blobs = looks[name]; objs = tempra.build([shapes[name]], {'paint': paint, 'paint2': second}, blobs, fit); preview = len(args) > 2
    if not preview: import cuoci; cuoci.bake(list(objs.values()), out, name)
    tempra.mirror(objs)
    for n in ('thigh', 'shin', 'foot'):
        if n + '-q0' in objs:
            for i in (1, 2, 3): o = bpy.data.objects.new(f'{n}-q{i}', objs[n + '-q0'].data); bpy.context.collection.objects.link(o); objs[o.name] = o
    tris = 0
    for o in objs.values(): o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
    print('TRIANGOLI', name, tris)
    if preview:  # armi finte sui perni, per vedere gli ingombri
        for s, x in (('p', 1), ('n', -1)):
            for n in ('gun', 'pod'): bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.data.transform(Matrix.Translation((0, -.45, 0)) @ Matrix.Diagonal((.4, 1.6, .45, 1))); o.name = f'{n}-{s}'; objs[o.name] = o; o.data.materials.append(bpy.data.materials['dark'])
        studio.pose(rig, rig['bottomY'] - .35, objs); studio.studio(size=(640, 640), samples=6)
        for i, az in enumerate((35, 200)): studio.shot(os.path.join(out, f'{name}_{i}.png'), az=az, el=12, dist=12.5, tgt=(0, 0, 2.6))
    else: cuoci.export(list(objs.values()), os.path.join(out, name + '.glb'))

if __name__ == '__main__': produce(globals(), LOOK)
