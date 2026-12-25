"""I sei mech d'assalto: Araldo, Medusa, Demolitore, Falcata, Scorpione e Grifone. Originali, con i mattoni della squadra:
sagome ampie, armi in vista su attacchi larghi, corazze a strati. blender -b --factory-startup -P assalto.py -- <cartella> <id> [foto]"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra
from tempra import Piece, P, P2, M, D, R, G, K, W, L
from squadra import RIGS, SIDES, H, stack, tube, limb, pelvis, sleeve, pylon, antenna, lamp, exhaust, vent, legs, arm, pad_slab, produce
TAU = math.tau

def shell(p, levels, mat, n=14, **k):
    """Guscio tondeggiante a lastre: (y, raggio x, raggio z, z)."""
    p.rings([[(rx * math.sin(TAU * (i + .5) / n), y, z0 + rz * math.cos(TAU * (i + .5) / n)) for i in range(n)] for y, rx, rz, z0 in levels], mat, **k)
def blade(p, stations, mat, **k):
    """Ala o lama che si allontana di lato: (x, y, z, mezza corda, mezzo spessore)."""
    prof = ((1, 0), (.62, 1), (-.7, 1), (-1, .3), (-.8, -1), (.55, -1))
    p.rings([[(x, y + v * t, z + u * c) for u, v in prof] for x, y, z, c, t in stations], mat, **k)
def merge(f, q, m):
    q.bm.transform(m); me = bpy.data.meshes.new('q'); q.bm.to_mesh(me); f.bm.from_mesh(me); bpy.data.meshes.remove(me); tempra.parts.pop(q.name, None)
def slot(h, c, w, n=3, r=.03):
    """Feritoia dei sensori: labbro scuro, vetro, occhi in fila; con n = 0 una riga di luce sola."""
    x, y, z = c; h.box((x, y, z - .05), (w + .1, .16, .16), D, bevel=.016); h.box((x, y, z + .03), (w, .07, .03), G, bevel=.004)
    if not n: h.box((x, y, z + .05), (w * .86, r, .012), L, bevel=0)
    for i in range(n): u = x + (i - (n - 1) / 2) * w / n; h.cyl((u, y, z + .035), (u, y, z + .055), r, L, 12, .003)

# ---------------------------------------------------------------- Araldo
def pad_wing(a, x, st):
    """Spallaccio con tre lamelle corazzate che scendono lungo il fianco: lo scudo ad ala."""
    a.turn((x - .3, .08, 0), (x + .3, .08, 0), [(0, .36), (.15, .46), (.6, .46), (1, .3)], P, 20, bevel=.012); a.circle_bolts((x + .302, .08, 0), (1, 0, 0), .22, 8, r=.02)
    a.box((x + .02, .52, -.02), (.42, .1, .6), P2, bevel=.018, groove=.06)
    for i, (top, low, z0, d) in enumerate(((.5, -1.3, .14, .56), (.16, -1.95, -.08, .5), (-.2, -2.5, -.28, .4))):
        u = x + .34 + .07 * (2 - i)
        a.loft([(z0 + d * .7, top), (z0 + d, top - .3), (z0 + d * .8, low + .5), (z0 + d * .1, low), (z0 - d * .5, low + .3), (z0 - d, top - .5), (z0 - d * .7, top)], [(u - .04, .97), (u - .015, 1), (u + .02, 1), (u + .05, .92)], P if i != 1 else P2, groove=.09, bevel=.014)
        a.bolts([(u + .05, top - .2, z0 + q * d) for q in (-.4, .1, .5)], (1, 0, 0), r=.022)
    for y in (-.35, -.85): a.box((x + .3, y, .0), (.2, .1, .5), D, bevel=.014); a.piston((x + .16, y + .3, -.24), (x + .36, y - .12, -.3), .036)

def araldo():
    """Portabandiera: torace a chiglia, gorgiera alta, testa stretta con la feritoia, ali di lamelle sulle braccia."""
    g = RIGS['araldo']; h = Piece('hull'); y = g['bottomY'] - .2; pelvis(h, y, g['legs']['hipX'], 3.06, .3, 'keel'); sleeve(h, .82, g, .3)
    for i in range(4): h.turn((0, 3.04 + .1 * i, .0), (0, 3.12 + .1 * i, .0), [(0, .3), (.2, .36 + .02 * i), (.8, .36 + .02 * i), (1, .3)], D if i % 2 else P2, 24)
    stack(h, [(3.4, .5, .42, .16, .02), (3.66, .84, .58, .24, .06), (4.05, 1.0, .64, .28, .02), (4.38, .88, .54, .24, -.04), (4.52, .6, .4, .16, -.08)], P, groove=.09, bevel=.024, seg=2)
    h.loft([(.56, 3.36), (.98, 3.8), (.92, 4.12), (.6, 4.42), (.4, 4.0)], [(-.3, .7), (-.05, 1), (.05, 1), (.3, .7)], P2, c=(.5, 3.9), bevel=.018, groove=.08); h.box((0, 3.86, .97), (.07, .34, .05), D, rx=-.12, bevel=.01)
    for x in SIDES:
        h.loft([(.56, 3.62), (.8, 3.86), (.74, 4.2), (.48, 4.4), (.4, 3.9)], [(x * .34, .94), (x * .42, 1), (x * .8, .96), (x * .92, .72)], P, bevel=.018, groove=.07)
        lamp(h, (x * .5, 3.74, .8), .05); vent(h, (x * .62, 4.06, .8), .22, .16, 4)
        for i in range(3): h.box((x * (.2 + .19 * i), y - .04 - .05 * i, .47 - .1 * i), (.24, .62 - .08 * i, .05), P if i != 1 else P2, rx=-.14, ry=x * .3 * i, bevel=.012)
        h.box((x * .98, 4.53, -.18), (.84, .16, .6), P2, bevel=.02, groove=.06); h.loft([(.1, 4.46), (-.02, 4.46), (-.3, 4.0), (-.1, 4.0)], [(x * .6, .9), (x * .66, 1), (x * 1.0, 1), (x * 1.06, .7)], D, bevel=.014); h.piston((x * .55, 4.1, -.5), (x * 1.08, 4.5, -.36), .045)
        exhaust(h, (x * .3, 4.1, -.74), (x * .4, 4.95, -1.06), .1); h.hose([(x * .5, 3.5, -.4), (x * .86, 3.3, -.62), (x * .6, 3.9, -.72)], .042); h.hose([(x * .16, 3.0, -.3), (x * .3, 3.2, -.6), (x * .2, 3.6, -.5)], .036)
        h.bolts([(x * .985, 3.9 + .11 * i, .12) for i in range(4)], (x, 0, .1), r=.02)
    # gorgiera e testa
    h.turn((0, 4.48, .04), (0, 4.62, .06), [(0, .36), (.6, .33), (1, .24)], D, 20, bevel=.008)
    h.loft([(.46, 4.52), (.56, 4.74), (.4, 4.98), (.02, 5.06), (-.3, 4.92), (-.26, 4.6), (.1, 4.5)], [(-.2, .8), (-.13, 1), (.13, 1), (.2, .8)], P, bevel=.016, groove=.04, seg=2)
    slot(h, (0, 4.78, .52), .3, 0, .024); h.loft([(.5, 4.52), (.6, 4.66), (.46, 4.7), (.3, 4.52)], [(-.12, .7), (0, 1), (.12, .7)], P2, bevel=.01); h.loft([(.2, 5.02), (-.1, 5.22), (-.5, 5.12), (-.28, 4.92)], [(-.03, .9), (0, 1), (.03, .9)], P2, bevel=.006)
    for x in SIDES: h.cyl((x * .18, 4.76, .08), (x * .25, 4.76, .08), .08, M, 16); h.turn((x * .24, 4.76, .04), (x * .3, 5.24, -.18), [(0, .02), (1, .006)], D, 6)
    stack(h, [(3.6, .5, .22, .08, -.68), (4.36, .56, .28, .1, -.7)], P2, groove=.08, bevel=.018); vent(h, (0, 3.98, -.99), .6, .5, 7, -1); pylon(h, g, 4.56, .28, .42)
    arm(g, pad_wing, r=.19); legs(g['legs'], 'round', .26, .38, 3, .4, shield=True, tag='A6')
    t = tempra.parts['shin-p']; t.loft([(.42, .34), (.56, .16), (.5, -.14), (.36, -.1)], [(-.1, .7), (.03, 1), (.16, .7)], P, bevel=.014)

# ---------------------------------------------------------------- Medusa
def medusa():
    """Cupola corazzata su quattro zampe affusolate, raccolte sotto lo scafo; quattro torrette su bracci corti."""
    g = RIGS['medusa']; h = Piece('hull'); y = g['bottomY'] - .2; hx, hz = g['quad'][3]['hip']
    shell(h, [(y - .32, .42, .42, 0), (y - .12, .92, .94, 0), (y + .32, 1.0, 1.06, 0)], D, bevel=.02, groove=.1)
    shell(h, [(2.98, .96, 1.08, .02), (3.12, 1.36, 1.52, .04), (3.3, 1.46, 1.66, .05), (3.34, 1.42, 1.62, .05)], P2, groove=.08, bevel=.02)
    shell(h, [(3.33, 1.36, 1.55, .04), (3.42, 1.36, 1.55, .04)], D, bevel=.006)
    shell(h, [(3.41, 1.45, 1.66, .05), (3.52, 1.47, 1.68, .05), (3.86, 1.18, 1.34, -.02), (4.12, .76, .88, -.1), (4.24, .4, .46, -.12)], P, groove=.07, bevel=.024, seg=2)
    h.turn((0, 4.2, -.12), (0, 4.44, -.12), [(0, .34), (.3, .36), (.5, .28), (.8, .28), (1, .16)], P2, 20, bevel=.01); h.circle_bolts((0, 4.25, -.12), (0, 1, 0), .32, 12, r=.014)
    # costole sulla cupola
    for i in range(7):
        a = (i - 3) * .5; s, c = math.sin(a), math.cos(a)
        h.turn((s * 1.2, 3.86, -.02 + c * 1.36), (s * .42, 4.27, -.12 + c * .48), [(0, .05), (.1, .075), (.9, .055), (1, .03)], P2 if i % 2 else D, 6)
    # muso: occhi nella fessura, rostro
    for i in range(7):
        a = (i - 3) * .17; h.cyl((1.4 * math.sin(a), 3.375, .04 + 1.56 * math.cos(a)), (1.45 * math.sin(a), 3.375, .04 + 1.62 * math.cos(a)), .034 if i % 2 else .045, L if i % 2 else G, 12, .003)
    h.loft([(1.62, 3.32), (1.86, 3.14), (1.7, 2.98), (1.2, 2.96), (1.3, 3.3)], [(-.42, .8), (-.2, 1), (.2, 1), (.42, .8)], P, bevel=.018, groove=.06); lamp(h, (0, 3.14, 1.84), .06); h.barrel((-.24, 3.08, 1.7), (-.24, 3.06, 2.05), .028, M)
    for x in SIDES:
        for f in SIDES: h.cyl((x * hx, y - .34, f * hz), (x * hx, y + .28, f * hz), .33, D, 24); h.cyl((x * hx, y - .02, f * hz), (x * hx, y + .1, f * hz), .38, P2, 24); h.circle_bolts((x * hx, y - .34, f * hz), (0, -1, 0), .24, 8, r=.018)
        # branchie, tubi, scarichi
        for i in range(4): h.box((x * (1.38 - .035 * i), 3.6, -.05 - .17 * i), (.16, .26, .05), D, ry=x * (.1 + .13 * i), rz=x * .55, bevel=.006)
        h.hose([(x * .5, 2.9, -.8), (x * .9, 2.5, -1.0), (x * .7, 2.45, -.3)], .05); h.hose([(x * .3, 2.8, .85), (x * .5, 2.4, .8), (x * .3, 2.4, .3)], .038); exhaust(h, (x * .4, 3.5, -1.36), (x * .52, 4.06, -1.72), .11)
        # braccio della torretta alta
        a, b = Vector((x * .92, 3.86, -.5)), Vector((x * g['pod'][0], g['pod'][1] - .34, g['pod'][2])); h.turn(a, b, [(0, .3), (.2, .3), (.24, .22), (.76, .2), (.8, .26), (1, .26)], P2, 14, bevel=.012); h.cyl(b, b + Vector((0, .2, 0)), .24, D, 24); h.cyl(b + Vector((0, .14, 0)), b + Vector((0, .2, 0)), .29, M, 24); h.piston(a + Vector((-x * .1, .1, -.24)), b + Vector((x * .02, 0, -.2)), .045)
    sleeve(h, 1.2, g, .28); vent(h, (0, 3.3, -1.62), .7, .3, 6, -1); h.text('M8', (0, 3.72, 1.46), .22, rx=-.72); antenna(h, .3, 4.2, -.5, .9); antenna(h, -.36, 4.2, -.4, .6)
    a = Piece('arm-p'); gx, gy, gz = g['gun']; a.cyl((-.06, 0, 0), (.2, 0, 0), .27, D, 24); a.turn((.12, 0, 0), (gx, -.2, gz - .06), [(0, .22), (.2, .24), (.8, .2), (1, .16)], P2, 12, bevel=.012)
    a.loft([(.34, .22), (.42, -.1), (.2, -.36), (-.3, -.32), (-.4, .04), (-.2, .28)], [(.14, .85), (.2, 1), (.3, 1), (.36, .85)], P, bevel=.018, groove=.05, seg=2); a.box((gx, -.24, gz + .06), (.34, .14, .5), D, bevel=.018); a.cyl((gx, -.24, gz + .1), (gx, -.17, gz + .1), .2, M, 20); a.hose([(.1, .2, -.12), (.3, .34, 0), (gx, .1, gz - .3)], .03); a.piston((.1, -.2, .1), (gx - .04, -.3, gz), .04)
    # zampa: +z verso fuori; quasi un artiglio solo, a segmenti sempre più sottili
    k = g['quad'][0]['kinematics']; T, S, A = k['thigh'], k['shin'], k['ankleHeight']; t = Piece('thigh-q0'); t.cyl((-.24, 0, 0), (.24, 0, 0), .24, D, 24); [t.cyl((s * .24, 0, 0), (s * .3, 0, 0), .17, M, 20) for s in SIDES]; limb(t, (0, -.1, 0), (0, -T, 0), .17, .13, D)
    for y0, y1, d, w, m in ((.14, -.62, .3, .25, P), (-.5, -1.16, .25, .2, P2)): t.loft([(d * .9, y0), (d * 1.25, y0 - .26), (d * .85, y1), (-d * .5, y1 + .08), (-d * .8, y0 - .24), (-d * .4, y0)], [(-w, .84), (-w * .66, 1), (w * .66, 1), (w, .84)], m, groove=.07, bevel=.018, seg=2)
    [t.piston((s * .15, -.3, -.24), (s * .12, -T + .08, -.16), .045) for s in SIDES]; t.cyl((-.22, -T, 0), (.22, -T, 0), .17, D, 24); [t.cyl((s * .22, -T, 0), (s * .26, -T, 0), .12, M, 20) for s in SIDES]; [t.circle_bolts((s * .26, -T, 0), (s, 0, 0), .08, 6, r=.015) for s in SIDES]
    q = Piece('shin-q0'); limb(q, (0, 0, 0), (0, -S, 0), .13, .09, D)
    for y0, y1, d, w, m in ((.16, -.42, .25, .2, P), (-.3, -.82, .21, .165, P2), (-.72, -1.14, .17, .13, P)): q.loft([(d * .8, y0), (d * 1.2, y0 - .16), (d * .8, y1), (-d * .45, y1 + .05), (-d * .75, y0 - .2), (-d * .4, y0)], [(-w, .84), (-w * .66, 1), (w * .66, 1), (w, .84)], m, groove=.05, bevel=.014)
    q.cyl((-.14, -S, 0), (.14, -S, 0), .11, D, 20); [q.piston((s * .13, -.14, -.12), (s * .1, -S + .08, -.08), .03) for s in SIDES]
    f = Piece('foot-q0'); f.turn((0, .06, 0), (0, -A, 0), [(0, .08), (.12, .13), (.55, .1), (1, .03)], M, 10, bevel=.008); f.loft([(.12, .06), (.2, -.2), (.08, -.46), (-.08, -.44), (-.14, -.1), (-.06, .06)], [(-.12, .8), (-.07, 1), (.07, 1), (.12, .8)], P2, bevel=.012)
    for i in range(3): c = Piece('_'); c.loft([(.06, -.2), (.3, -.34), (.42, -A), (.32, -A), (.2, -.42), (.05, -.36)], [(-.05, .8), (0, 1), (.05, .8)], M, bevel=.008); merge(f, c, Matrix.Rotation(TAU / 3 * i, 4, 'Z'))

# ---------------------------------------------------------------- Demolitore
def pad_ram(a, x, st):
    """Braccio da sfondamento: l'arma esce dal centro di un tamburo corazzato."""
    pad_slab(a, x, None); gx, gy, gz = RIGS['demolitore']['gun']; c = (gx, gy, gz)
    a.turn((gx, gy, gz + .02), (gx, gy, gz + .74), [(0, .42), (.0, .62), (.1, .72), (.52, .74), (.56, .68), (.66, .68), (.7, .73), (.92, .7), (1, .6), (1, .4), (.1, .38)], P, 26, bevel=.012)
    for z in (.2, .5): a.turn((gx, gy, gz + z), (gx, gy, gz + z + .07), [(0, .73), (.2, .765), (.8, .765), (1, .73)], D, 26)
    a.circle_bolts((gx, gy, gz + .73), (0, 0, 1), .5, 14, r=.026, h=.03)
    for i in range(8): t = TAU * (i + .5) / 8; a.box((gx + .7 * math.cos(t), gy + .7 * math.sin(t), gz + .74), (.16, .14, .2), M, rz=t, taper=.55, bevel=.014); a.box((gx + .56 * math.cos(t), gy + .56 * math.sin(t), gz - .02), (.12, .2, .14), D, rz=t, bevel=.01)
    a.hose([(gx - .2, -.2, -.4), (gx - .5, gy - .1, -.3), (gx - .46, gy, gz + .04)], .05); a.hose([(gx + .2, -.2, -.4), (gx + .5, gy + .1, -.3), (gx + .46, gy + .1, gz + .04)], .05)
def pad_heavy(a, x, st):
    pad_slab(a, x, None); a.loft([(.5, .5), (.62, .72), (.2, .98), (-.5, .9), (-.72, .56), (-.4, .46)], [(x - .2, .8), (x - .06, 1), (x + .16, 1), (x + .32, .8)], P2, bevel=.018, groove=.07)
    a.box((x + .34, -.62, .12), (.08, .5, .7), P2, bevel=.016, groove=.06); a.bolts([(x + .385, -.62 + y, .12 + z) for y in (-.16, .16) for z in (-.24, .24)], (1, 0, 0), r=.022)

def demolitore():
    """Gobbo da sfondamento: testa incassata fra le spalle, un braccio a tamburo e uno da cannone."""
    g = RIGS['demolitore']; h = Piece('hull'); y = g['bottomY'] - .2; pelvis(h, y, g['legs']['hipX'], 2.96, .5); sleeve(h, 1.0, g, .38)
    tube(h, [(-1.15, 3.7, .6, .5, .2), (-.75, 3.84, .96, .74, .3), (-.1, 3.88, 1.1, .82, .34), (.55, 3.7, 1.0, .7, .3), (1.0, 3.5, .74, .5, .22)], P, groove=.1, bevel=.026, seg=2)
    tube(h, [(-.6, 3.06, .62, .16, .08), (.5, 3.04, .7, .16, .08), (1.08, 3.12, .46, .12, .06)], P2, bevel=.016, groove=.06)
    # testa bassa sotto una visiera spessa
    h.loft([(1.0, 3.3), (1.44, 3.38), (1.5, 3.62), (1.2, 3.84), (.8, 3.8)], [(-.4, .78), (-.26, 1), (.26, 1), (.4, .78)], P2, bevel=.018, groove=.05); slot(h, (0, 3.56, 1.49), .4, 4, .026)
    h.loft([(.7, 3.98), (1.52, 3.78), (1.6, 3.68), (1.3, 3.7), (.7, 3.84)], [(-.52, .86), (-.36, 1), (.36, 1), (.52, .86)], P, bevel=.016, groove=.08); h.loft([(1.12, 3.32), (1.5, 3.3), (1.4, 3.06), (1.1, 3.02)], [(-.26, .7), (-.1, 1), (.1, 1), (.26, .7)], D, bevel=.014)
    for x in SIDES:
        h.loft([(.84, 3.3), (1.1, 3.6), (.94, 4.1), (.5, 4.34), (.3, 3.9), (.4, 3.3)], [(x * .56, .86), (x * .66, 1), (x * .92, 1), (x * 1.06, .8)], P2, bevel=.02, groove=.07); lamp(h, (x * .74, 3.46, 1.02), .07); lamp(h, (x * .74, 3.68, 1.08), .045)
        h.box((x * .5, 4.68, -.36), (.72, .16, .9), P2, bevel=.02, groove=.08); h.box((x * .5, 4.56, -.36), (.5, .16, .6), D, bevel=.014); h.turn((x * .28, 4.0, -.96), (x * .28, 4.98, -1.3), [(0, .13), (.08, .16), (.2, .16), (.22, .12), (.75, .12), (.78, .16), (1, .16), (1, .12), (.8, .11)], M, 18)
        h.hose([(x * .7, 3.1, -.5), (x * 1.1, 2.8, -.7), (x * .5, 2.7, -.5)], .055); h.hose([(x * .84, 4.36, .1), (x * 1.0, 4.6, -.1), (x * .8, 4.6, -.4)], .036); h.piston((x * .5, 2.9, .5), (x * .62, 3.2, .92), .055)
        h.box((x * 1.1, 3.78, -.55), (.12, .5, .5), D, bevel=.014); h.louvers((x * 1.12, 3.78, -.55), .16, .42, 6, M, .5, .4); h.bolts([(x * (1.0 - .03 * i), 4.28 + .03 * i, .3 - .16 * i) for i in range(4)], (x, 1, 0), r=.026)
        for i in range(3): h.hose([(x * .9, 3.3 + .2 * i, -.98), (x * .98, 3.3 + .2 * i, -1.16), (x * .7, 3.3 + .2 * i, -1.18)], .016, M, 6, 6, False)
    stack(h, [(3.3, .62, .22, .08, -1.14), (4.1, .56, .26, .1, -1.08)], P2, bevel=.018, groove=.09); vent(h, (0, 3.7, -1.42), .8, .6, 8, -1); h.cyl((0, 4.66, .1), (0, 4.78, .1), .27, P2, 24); h.circle_bolts((0, 4.78, .1), (0, 1, 0), .22, 10, r=.016); h.text('D9', (.9, 4.22, .62), .2, ry=.5, rx=-.6)
    pylon(h, g, 4.76, .3, .5); antenna(h, -.5, 4.72, -.7, 1.0)
    arm(g, pad_ram, r=.26); n = tempra.parts.pop('arm-p'); [setattr(v.co, 'x', -v.co.x) for v in n.bm.verts]; bmesh.ops.reverse_faces(n.bm, faces=n.bm.faces); n.name = 'arm-n'; tempra.parts['arm-n'] = n
    arm(g, pad_heavy, r=.26); legs(g['legs'], 'box', .42, .54, 3, .66, shield=True)
    t = tempra.parts['thigh-p']; t.box((.5, -.44, .0), (.06, .5, .6), P2, bevel=.016, groove=.05)

# ---------------------------------------------------------------- Falcata
def falcata():
    """Becco lungo su zampe inverse: due cannoni in gondola ai lati e una rastrelliera di canne al centro del dorso."""
    g = RIGS['falcata']; h = Piece('hull'); y = g['bottomY'] - .2; pelvis(h, y, g['legs']['hipX'], 3.36, .36, 'drum')
    tube(h, [(-1.45, 3.98, .26, .22, .08), (-1.0, 3.94, .56, .42, .16), (-.3, 3.86, .76, .5, .2), (.5, 3.8, .74, .46, .2), (1.15, 3.7, .52, .34, .14), (1.8, 3.54, .28, .2, .08), (2.3, 3.36, .1, .08, .03)], P, groove=.08, bevel=.022, seg=2)
    tube(h, [(-.6, 3.36, .4, .12, .05), (.5, 3.32, .46, .13, .06), (1.3, 3.28, .32, .11, .05), (1.95, 3.24, .12, .06, .03)], P2, bevel=.014, groove=.06)
    h.loft([(2.36, 3.38), (2.2, 3.52), (1.3, 3.98), (.5, 4.24), (.3, 4.18), (1.2, 3.86), (2.1, 3.44)], [(-.09, .97), (-.04, 1), (.04, 1), (.09, .97)], P2, bevel=.01)  # carena
    slot(h, (0, 3.46, 1.94), .16, 1, .03)
    for x in SIDES:
        h.box((x * .36, 3.74, 1.42), (.05, .1, .5), G, ry=x * .36, rx=.24, bevel=.006); [h.cyl((x * (.42 - .1 * i), 3.76 - .05 * i, 1.28 + .24 * i), (x * (.45 - .1 * i), 3.77 - .05 * i, 1.31 + .24 * i), .03, L, 10, .003) for i in range(2)]
        # gondola del cannone, con la semiala che la regge
        px, py, pz = g['pod']; blade(h, [(x * .55, 3.98, -.15, .62, .16), (x * .95, 4.12, -.1, .56, .15), (x * px, py - .34, pz + .02, .5, .13), (x * (px + .32), py - .36, pz + .02, .34, .07)], P, groove=.08, bevel=.018)
        h.cyl((x * px, py - .3, pz), (x * px, py - .16, pz), .26, D, 24); h.cyl((x * px, py - .2, pz), (x * px, py - .15, pz), .3, M, 24); h.piston((x * .62, 3.62, -.1), (x * (px - .18), py - .5, pz), .05); h.box((x * (px + .06), py - .56, pz - .1), (.3, .16, .7), P2, bevel=.018, groove=.05)
        tube(h, [(-1.2, 3.72, .1, .16, .05), (-.5, 3.66, .2, .24, .08), (.4, 3.62, .2, .22, .08), (.72, 3.62, .15, .16, .05)], P2, x0=x * .78, bevel=.014, groove=.05); vent(h, (x * .78, 3.62, .74), .16, .16, 4)
        exhaust(h, (x * .74, 3.74, -1.1), (x * .8, 3.86, -1.62), .13); blade(h, [(x * .2, 4.1, -1.3, .3, .05), (x * .62, 4.5, -1.5, .22, .03)], P2, bevel=.008)
        h.hose([(x * .4, 3.36, -.5), (x * .7, 3.14, -.6), (x * .3, 3.1, -.3)], .042); h.hose([(x * .5, 4.24, .2), (x * .9, 4.4, .1), (x * 1.1, 4.2, .1)], .03); h.bolts([(x * .5, 4.27, -.6 + .16 * i) for i in range(6)], (x * .3, 1, 0), r=.018)
        h.text('F7', (x * .775, 3.92, .1), .24, ry=x * math.pi / 2)
    h.box((0, 4.32, -.4), (1.1, .14, .9), D, bevel=.018); h.box((0, 4.4, -.4), (1.2, .07, 1.0), P2, bevel=.014, groove=.1); h.turn((0, 3.3, 1.0), (0, 3.02, 1.05), [(0, .12), (.5, .12), (.6, .15), (1, .1)], D, 18); lamp(h, (0, 3.06, 1.2), .06, .06)
    vent(h, (0, 3.98, -1.48), .3, .22, 4, -1); antenna(h, .3, 4.3, -1.0, 1.0)
    # le «braccia» sono le due metà della rastrelliera
    a = Piece('arm-p'); gx, gy, gz = g['gun']; a.box((.0, .2, .0), (.34, .4, .5), P2, bevel=.018, groove=.05); a.box((.2, .26, .02), (.07, .5, .62), P, bevel=.016, groove=.05); a.bolts([(.24, .26 + u, v) for u in (-.15, .15) for v in (-.2, 0, .2)], (1, 0, 0), r=.02)
    a.box((0, gy - .19, gz + .04), (.38, .08, .74), D, bevel=.014); a.cyl((-.18, gy - .12, .0), (.24, gy - .12, .0), .09, M, 18); a.piston((.1, .06, .34), (.1, gy - .2, gz + .26), .042); a.hose([(.14, .1, -.26), (.3, .4, -.42), (.14, gy, -.3)], .034)
    legs(g['legs'], 'bird', .3, .46, 3, .54)
    t = tempra.parts['thigh-p']; t.loft([(.3, .42), (.66, .3), (.92, -.1), (.84, -.8), (.5, -1.36), (.14, -1.5), (.2, -1.2), (.5, -.7), (.52, -.1), (.2, .24)], [(-.36, .84), (-.2, 1), (.3, 1), (.5, .84)], P, bevel=.022, groove=.08, seg=2)
    t.loft([(.7, .16), (.98, -.14), (.9, -.7), (.82, -.68), (.84, -.14)], [(-.16, .86), (-.06, 1), (.16, 1), (.28, .86)], P2, bevel=.014, groove=.05); t.box((.49, -.5, .28), (.06, .86, .5), P, rx=-.12, bevel=.016, groove=.06); t.bolts([(.525, -.2 - .2 * i, .12 + .16 * j) for i in range(4) for j in range(2)], (1, 0, 0), r=.022); t.piston((.2, -.3, -.3), (.18, -1.2, -.2), .05)
    t = tempra.parts['shin-p']; t.loft([(-.24, .1), (-.42, -.06), (-.5, -.42), (-.3, -.9), (-.2, -.5)], [(-.14, .8), (0, 1), (.08, 1), (.2, .8)], P, bevel=.014, groove=.05)

# ---------------------------------------------------------------- Scorpione
def scorpione():
    """Corpo ad arco su quattro zampe larghe: dorso a piastre embricate che sale fino alla testa, quattro torrette."""
    g = RIGS['scorpione']; h = Piece('hull'); y = g['bottomY'] - .2; hx, hz = g['quad'][3]['hip']
    stack(h, [(y - .34, .5, .5, .16, 0), (y - .14, .92, .92, .34, 0), (y + .22, 1.04, 1.04, .38, 0), (y + .42, .74, .74, .26, 0)], P2, bevel=.022, groove=.09, seg=2)
    h.turn((0, y + .38, 0), (0, y + .82, 0), [(0, .6), (.2, .6), (.22, .5), (.5, .5), (.52, .62), (.78, .62), (.8, .54), (1, .54)], D, 32); h.circle_bolts((0, y + .72, 0), (0, -1, 0), .56, 16)
    # arco del corpo: (z, y, mezza larghezza, mezza altezza)
    arc = [(-1.4, 3.02, .26, .2), (-1.05, 3.2, .56, .38), (-.4, 3.34, .82, .5), (.25, 3.6, .78, .5), (.75, 3.98, .6, .42), (1.05, 4.36, .4, .32), (1.2, 4.66, .2, .18)]
    tube(h, [(z, yy, w * .9, t * .9, t * .4) for z, yy, w, t in arc], D, bevel=.014)
    for i, (a, b) in enumerate(zip(arc, arc[1:])):  # piastre embricate: ognuna copre il bordo della seguente
        m = [(p + q) / 2 for p, q in zip(a, b)]; lip = .07
        tube(h, [(a[0] - lip, a[1] - .01, a[2] * 1.0, a[3], a[3] * .42), (m[0], m[1] + .03, m[2] * 1.08, m[3] * 1.08, m[3] * .44), (b[0] - .04, b[1], b[2] * 1.02, b[3] * 1.0, b[3] * .42)], P if i % 2 == 0 else P2, groove=.08, bevel=.02, seg=2)
        h.loft([(m[0] + .16, m[1] + m[3] * .98), (m[0] - .05, m[1] + m[3] * 1.38), (m[0] - .3, m[1] + m[3] * 1.2), (m[0] - .2, m[1] + m[3] * .9)], [(-.08, .7), (-.03, 1), (.03, 1), (.08, .7)], M, bevel=.01)
    # testa: una torretta con un occhio solo, sotto un cappuccio corazzato
    h.turn((0, 4.6, .84), (0, 4.6, 1.42), [(0, .2), (.1, .3), (.5, .34), (.56, .3), (.8, .3), (.84, .33), (1, .3), (1, .2), (.9, .19)], P2, 24, bevel=.01); h.cyl((0, 4.6, 1.36), (0, 4.6, 1.4), .2, G, 24, .004); h.turn((0, 4.6, 1.38), (0, 4.6, 1.425), [(0, .13), (.6, .12), (1, .07)], L, 20); h.circle_bolts((0, 4.6, 1.42), (0, 0, 1), .25, 10, r=.014, h=.012)
    h.loft([(.6, 4.72), (.7, 4.98), (1.2, 5.06), (1.62, 4.92), (1.56, 4.86), (1.1, 4.92), (.86, 4.7)], [(-.42, .8), (-.26, 1), (.26, 1), (.42, .8)], P, bevel=.016, groove=.08, seg=2)
    for x in SIDES:
        h.loft([(.7, 4.3), (.9, 4.76), (1.3, 4.78), (1.36, 4.6), (1.1, 4.34)], [(x * .33, .84), (x * .37, 1), (x * .42, 1), (x * .46, .8)], P, bevel=.014, groove=.05); lamp(h, (x * .3, 4.18, 1.12), .045); h.hose([(x * .3, 4.1, 1.0), (x * .5, 3.7, 1.02), (x * .4, 3.3, .5)], .036)
        for f in SIDES: h.cyl((x * hx, y - .28, f * hz), (x * hx, y + .32, f * hz), .36, D, 28); h.cyl((x * hx, y + .26, f * hz), (x * hx, y + .36, f * hz), .42, P, 28); h.circle_bolts((x * hx, y + .36, f * hz), (0, 1, 0), .32, 10, r=.02)
        h.box((x * 1.05, y + .06, 0), (.1, .3, .6), P, bevel=.018, groove=.05); vent(h, (x * .3, y - .02, 1.05), .3, .14, 3); lamp(h, (x * .62, y + .1, 1.08), .05)
        px, py, pz = g['pod']; h.box((x * .56, py - .42, pz + .06), (.5, .2, .56), P2, bevel=.018, groove=.05); h.piston((x * .62, 3.7, -.05), (x * .72, py - .4, pz - .14), .05); h.turn((x * .5, 3.86, .3), (x * px, py - .22, pz), [(0, .2), (.3, .2), (.34, .15), (.8, .15), (.84, .24), (1, .24)], D, 18)
        exhaust(h, (x * .34, 3.3, -1.1), (x * .5, 3.72, -1.6), .1); h.hose([(x * .4, 2.9, -.8), (x * .7, 2.4, -.9), (x * .4, 2.3, -.6)], .05); h.bolts([(x * .86, 3.3 + .02 * i, -.55 + .16 * i) for i in range(4)], (x, 0, 0), r=.022)
    sleeve(h, .62, g, .27); antenna(h, .3, 4.0, -.2, 1.0); h.text('S4', (0, 2.98, -1.42), .18, ry=math.pi)
    a = Piece('arm-p'); gx, gy, gz = g['gun']; a.cyl((-.08, 0, 0), (.2, 0, 0), .26, D, 24); a.turn((.1, 0, 0), (gx, gy - .24, gz), [(0, .22), (.25, .24), (.8, .2), (1, .2)], P2, 12, bevel=.012); a.loft([(.36, .2), (.44, -.12), (.2, -.38), (-.32, -.32), (-.42, .06), (-.2, .3)], [(.16, .85), (.22, 1), (.32, 1), (.38, .85)], P, bevel=.018, groove=.05, seg=2)
    a.box((gx, gy - .23, gz + .06), (.4, .12, .54), D, bevel=.016); a.cyl((gx, gy - .2, gz + .1), (gx, gy - .165, gz + .1), .23, M, 20); a.piston((.12, -.22, .14), (gx - .06, gy - .34, gz + .2), .04); a.hose([(.1, .2, -.14), (.34, .34, -.2), (gx, .1, gz - .34)], .03)
    k = g['quad'][0]['kinematics']; T, S, A = k['thigh'], k['shin'], k['ankleHeight']; t = Piece('thigh-q0'); t.cyl((-.28, 0, 0), (.28, 0, 0), .26, D, 28); [t.cyl((s * .28, 0, 0), (s * .34, 0, 0), .19, M, 24) for s in SIDES]; limb(t, (0, -.1, 0), (0, -T, 0), .19, .17, D)
    t.loft([(.26, .2), (.44, -.1), (.42, -.7), (.52, -1.12), (.34, -T - .16), (-.1, -T - .06), (-.22, -.8), (-.36, -.2), (-.2, .16)], [(-.3, .82), (-.2, 1), (.2, 1), (.3, .82)], P, groove=.07, bevel=.022, seg=2); t.loft([(.4, -.3), (.56, -.62), (.5, -.95), (.36, -.9)], [(-.16, .8), (-.08, 1), (.08, 1), (.16, .8)], P2, bevel=.014); t.loft([(.46, -T + .3), (.78, -T + .02), (.4, -T - .1)], [(-.07, .7), (0, 1), (.07, .7)], M, bevel=.01)  # sperone del ginocchio
    [t.piston((s * .2, -.24, -.3), (s * .17, -T + .1, -.2), .055) for s in SIDES]; t.cyl((-.32, -T, 0), (.32, -T, 0), .2, D, 28); [t.cyl((s * .32, -T, 0), (s * .37, -T, 0), .15, M, 24) for s in SIDES]; [t.circle_bolts((s * .37, -T, 0), (s, 0, 0), .1, 6, r=.018) for s in SIDES]; [t.bolts([(s * .305, -.3 - .22 * i, .05) for i in range(4)], (s, 0, 0), r=.018) for s in SIDES]
    q = Piece('shin-q0'); limb(q, (0, 0, 0), (0, -S, 0), .17, .12, D); q.loft([(.2, .24), (.4, .02), (.42, -.5), (.26, -1.2), (.12, -S + .1), (.02, -S + .14), (.06, -.6), (.02, .16)], [(-.26, .8), (-.17, 1), (.17, 1), (.26, .8)], P, groove=.06, bevel=.02, seg=2)
    q.loft([(-.06, -.24), (-.1, -1.2), (-.22, -1.0), (-.32, -.5), (-.22, -.2)], [(-.17, .84), (-.1, 1), (.1, 1), (.17, .84)], P2, bevel=.014, groove=.05); [q.piston((s * .2, -.14, -.06), (s * .15, -S + .12, -.02), .042) for s in SIDES]; q.cyl((-.19, -S, 0), (.19, -S, 0), .15, D, 24); [q.cyl((s * .19, -S, 0), (s * .23, -S, 0), .1, M, 20) for s in SIDES]
    f = Piece('foot-q0'); f.turn((0, .06, 0), (0, -A + .1, 0), [(0, .1), (.2, .17), (1, .22)], D, 14, bevel=.01); f.turn((0, -A + .14, 0), (0, -A, 0), [(0, .2), (.4, .3), (1, .28)], R, 16)
    for i in range(4): c = Piece('_'); c.loft([(.06, -.06), (.36, -.12), (.62, -A + .06), (.7, -A), (.42, -A), (.1, -.3)], [(-.12, .75), (-.06, 1), (.06, 1), (.12, .75)], P2 if i % 2 else P, bevel=.012, groove=.05); c.loft([(.5, -.2), (.68, -A + .08), (.76, -A), (.52, -A)], [(-.06, .7), (0, 1), (.06, .7)], M, bevel=.008); merge(f, c, Matrix.Rotation(TAU / 4 * (i + .5), 4, 'Z'))

# ---------------------------------------------------------------- Grifone
def grifone():
    """Rapace piegato in avanti: due semiali corazzate rialzate, con le armi sopra e sotto le punte."""
    g = RIGS['grifone']; h = Piece('hull'); y = g['bottomY'] - .2; pelvis(h, y, g['legs']['hipX'], 2.98, .36, 'keel')
    tube(h, [(-1.2, 3.72, .24, .24, .08), (-.8, 3.72, .52, .46, .16), (-.1, 3.68, .72, .58, .22), (.55, 3.56, .62, .48, .2), (1.05, 3.36, .4, .32, .12), (1.36, 3.24, .24, .2, .08)], P, groove=.07, bevel=.022, seg=2)
    h.loft([(1.1, 3.62), (1.56, 3.42), (1.86, 3.12), (1.8, 3.0), (1.5, 3.1), (1.1, 3.06)], [(-.26, .7), (-.1, 1), (.1, 1), (.26, .7)], P2, bevel=.016, groove=.05); h.loft([(1.44, 3.04), (1.7, 2.92), (1.5, 2.84), (1.1, 2.92)], [(-.12, .8), (0, 1), (.12, .8)], M, bevel=.01)
    for i in range(4): z = .5 - .4 * i; h.loft([(z + .26, 4.02 - .03 * abs(i - 1)), (z + .06, 4.3 - .04 * abs(i - 1)), (z - .3, 4.2 - .04 * abs(i - 1)), (z - .2, 3.98 - .03 * abs(i - 1))], [(-.3, .7), (-.12, 1), (.12, 1), (.3, .7)], P2 if i % 2 else P, bevel=.014, groove=.05)
    for x in SIDES:
        h.box((x * .235, 3.36, 1.46), (.05, .08, .34), G, ry=x * .36, rx=.5, bevel=.006); [h.cyl((x * (.26 - .05 * i), 3.4 - .07 * i, 1.38 + .13 * i), (x * (.29 - .05 * i), 3.41 - .07 * i, 1.4 + .13 * i), .026, L, 10, .003) for i in range(2)]
        px, py, pz = g['pod']
        # semiala: tre strati sfalsati, che salgono verso la punta
        blade(h, [(x * .4, 3.92, -.12, .6, .2), (x * .9, 4.2, -.12, .62, .2), (x * 1.4, 4.6, -.1, .56, .16), (x * 1.86, 4.72, -.08, .4, .08)], P, groove=.09, bevel=.02, seg=2)
        blade(h, [(x * .62, 4.24, .06, .5, .08), (x * 1.1, 4.56, .06, .5, .08), (x * 1.6, 4.86, .02, .4, .05)], P2, groove=.08, bevel=.014)
        blade(h, [(x * .7, 3.8, -.4, .4, .07), (x * 1.3, 4.24, -.46, .42, .07), (x * 1.98, 4.5, -.5, .26, .03)], P2, groove=.08, bevel=.012)
        h.cyl((x * px, py - .3, pz), (x * px, py - .16, pz), .25, D, 24); h.cyl((x * px, py - .2, pz), (x * px, py - .15, pz), .29, M, 24); h.piston((x * .6, 3.5, -.3), (x * 1.2, 4.2, -.3), .055); h.bolts([(x * (.8 + .16 * i), 4.44 + .115 * i, .3) for i in range(4)], (-x * .5, 1, 0), r=.02); [lamp(h, (x * (.8 + .42 * i), 4.18 + .27 * i, .5 - .05 * i), .036, .04) for i in range(3)]
        exhaust(h, (x * .3, 3.9, -.94), (x * .42, 4.4, -1.4), .1); h.hose([(x * .5, 3.24, -.3), (x * .8, 3.0, -.5), (x * .3, 2.94, -.4)], .042); h.hose([(x * .4, 3.2, .5), (x * .5, 2.94, .5), (x * .26, 2.86, .3)], .034); lamp(h, (x * .46, 3.4, 1.02), .05)
        h.box((x * .74, 3.6, .1), (.06, .4, .7), P2, bevel=.016, groove=.06); h.text('G8', (x * .775, 3.62, .1), .24, ry=x * math.pi / 2)
    vent(h, (0, 3.72, -1.24), .36, .34, 5, -1); antenna(h, 0, 4.2, -.7, 1.0)
    a = Piece('arm-p'); gx, gy, gz = g['gun']; a.cyl((0, .16, 0), (0, -.12, 0), .22, D, 20); a.turn((0, -.02, 0), (gx, gy + .28, gz - .2), [(0, .2), (.2, .22), (.8, .18), (1, .18)], P2, 12, bevel=.012); a.box((gx, gy + .0, gz - .42), (.42, .44, .16), P, bevel=.02, groove=.05); a.box((gx, gy + .29, gz + .02), (.4, .1, .8), P2, bevel=.018, groove=.05)
    a.box((gx, gy - .2, gz - .02), (.32, .07, .74), D, bevel=.014); a.box((gx + .24, gy + .1, gz - .2), (.06, .5, .34), P, bevel=.014); a.piston((.02, -.1, .16), (gx - .1, gy + .22, gz + .24), .04); a.hose([(.1, .02, -.2), (gx + .2, .0, -.4), (gx + .1, gy, gz - .5)], .034)
    legs(g['legs'], 'bird', .27, .44, 3, .48)
    t = tempra.parts['thigh-p']; t.loft([(.3, .2), (.6, -.08), (.62, -.4), (.36, -.86), (.3, -.4)], [(-.24, .8), (-.08, 1), (.16, 1), (.32, .8)], P2, bevel=.018, groove=.05)
    t = tempra.parts['shin-p']; t.loft([(.4, .3), (.52, .06), (.36, -.2), (.28, .1)], [(-.08, .6), (.03, 1), (.14, .6)], M, bevel=.012)

LOOK = {  # vernice, seconda vernice, macchie
    'araldo': (((.19, .195, .185), .6, 0, .95), ((.055, .075, .078), .6, 0, 1), ()), 'medusa': (((.05, .068, .085), .6, 0, 1), ((.105, .105, .098), .62, 0, 1), ()),
    'demolitore': (((.05, .052, .055), .62, 0, 1), ((.115, .045, .028), .64, 0, 1), ()), 'falcata': (((.19, .125, .052), .64, 0, 1), ((.042, .048, .055), .62, 0, 1), ()),
    'scorpione': (((.115, .085, .034), .62, 0, 1), ((.042, .04, .034), .62, 0, 1), ()), 'grifone': (((.07, .084, .066), .66, 0, 1), ((.034, .036, .038), .62, 0, 1), ((.12, .108, .078),))}

if __name__ == '__main__': produce(globals(), LOOK)
