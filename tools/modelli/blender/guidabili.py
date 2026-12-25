"""I mezzi che si guidano: fuoristrada blindato, carro da battaglia, caccia bimotore. In metri, a grandezza vera; un pezzo per ogni parte
che si muove, origine nel suo perno. x: sinistra di chi guida, y in alto, z avanti.
blender -b --factory-startup -P guidabili.py -- <cartella> <auto|carro|caccia> [foto]   (foto: sola anteprima, senza cottura)"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dettagli, studio, tempra
from tempra import Piece, C, P, P2, M, D, R, G, H, K, W, L
from veicoli import slab, fin
TAU = math.tau; SIDES = (-1, 1)

def plate(p, pts, th, mat, **k):
    """Lamiera: un poligono piano nello spazio, spesso `th` verso l'interno."""
    a, b, c = (Vector(q) for q in pts[:3]); n = (b - a).cross(c - a).normalized() * th; p.rings([pts, [tuple(Vector(q) - n) for q in pts]], mat, **k)
def beam(p, a, b, w, d, mat, **k):
    """Montante a sezione rettangolare: w lungo z, d lungo x."""
    p.rings([[(q[0] + i * d / 2, q[1], q[2] + j * w / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for q in (a, b)], mat, **k)
def rail(p, a, b, w, h, mat, **k):
    """Longherone: w lungo x, h lungo y (per tratti che vanno in z o in x)."""
    ax = 0 if abs(b[0] - a[0]) > abs(b[2] - a[2]) else 2; o = 2 - ax
    def at(q, i, j): v = list(q); v[o] += i * w / 2; v[1] += j * h / 2; return tuple(v)
    p.rings([[at(q, i, j) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for q in (a, b)], mat, **k)
def sections(p, zs, mat, **k): p.rings([[(x, y, z) for x, y in prof] for z, prof in zs], mat, **k)
def plan(p, levels, mat, **k): p.rings([[(x, y, z) for x, z in prof] for y, prof in levels], mat, **k)
def scaled(prof, k, dz=0): return [(x * k, z * k + dz) for x, z in prof]
def lamp(p, c, r, s=1, mat=L):
    x, y, z = c; p.turn((x, y, z - .07 * s), (x, y, z + .02 * s), [(0, r * .9), (.4, r * 1.25), (1, r * 1.25), (1, r * 1.05), (.7, r)], D, 18); p.cyl((x, y, z), (x, y, z + .008 * s), r, G, 18, .002); p.cyl((x, y, z + .006 * s), (x, y, z + .012 * s), r * .5, mat, 12, .001)
def strap(p, c, w, h, d): p.box(c, (w, h, d), R, bevel=0)

# ---------------------------------------------------------------- fuoristrada
def tyre(p, r, w, lugs=26):
    p.turn((-w/2, 0, 0), (w/2, 0, 0), [(0, r*.6), (.03, r*.74), (.12, r*.93), (.24, r*.965), (.76, r*.965), (.88, r*.93), (.97, r*.74), (1, r*.62), (.5, r*.6), (.5, .02)], R, 40)
    for i in range(lugs):
        for s in SIDES:
            a = TAU * (i + (.25 if s > 0 else -.25)) / lugs; p.box((s*w*.26, r*.975*math.sin(a), r*.975*math.cos(a)), (w*.42, r*.065, r*.12), R, rx=-a+math.pi/2+s*0, ry=0, bevel=.004)
            p.box((s*w*.47, r*.9*math.sin(a), r*.9*math.cos(a)), (w*.05, r*.11, r*.09), R, rx=-a+math.pi/2, bevel=0)
def wheel():
    p = Piece('auto-ruota'); r, w = .5, .34; tyre(p, r, w)
    p.turn((-.1, 0, 0), (w*.44, 0, 0), [(0, .3), (.55, .3), (.6, .27), (.9, .29), (1, .3), (1, .27), (.8, .25), (.72, .12), (.9, .1), (.9, .02)], P2, 32)
    p.circle_bolts((w*.32, 0, 0), (1, 0, 0), .165, 8, r=.017, h=.02, mat=M); p.circle_bolts((w*.43, 0, 0), (1, 0, 0), .283, 16, r=.008, h=.008, mat=M)
    p.cyl((w*.2, 0, 0), (w*.46, 0, 0), .07, D, 18); p.circle_bolts((w*.46, 0, 0), (1, 0, 0), .05, 6, r=.008, h=.008)
    p.cyl((-.2, 0, 0), (-.06, 0, 0), .2, D, 24)

def auto():
    b = Piece('auto')
    # telaio, ponti, trasmissione, ammortizzatori
    for s in SIDES:
        rail(b, (s*.44, .66, -2.42), (s*.44, .66, 2.4), .1, .16, D, bevel=.01)
        for z in (-1.62, 1.62):
            for d in (-.17, .17): b.piston((s*.62, .52, z+d), (s*.56, 1.0, z+d*.6), .045)
            b.rings([[(s*x, y, z+d) for x, y in ((.2, .56), (.78, .47), (.78, .41), (.2, .48))] for d in (-.05, .05)], D, bevel=.008); b.cyl((s*.5, .5, z), (s*.86, .5, z), .06, M, 12)
    for z in (-1.62, 1.62): b.turn((0, .5, z-.22), (0, .5, z+.2), [(0, .05), (.2, .15), (.5, .2), (.8, .15), (1, .05)], D, 18); b.cyl((-.55, .5, z), (.55, .5, z), .075, D, 14)
    b.cyl((0, .55, -1.45), (0, .62, 1.45), .045, M, 12); b.box((0, .66, .35), (.5, .26, .8), D, bevel=.03); b.box((.3, .55, -.6), (.42, .2, .9), D, bevel=.03); b.hose([(-.3, .5, .9), (-.34, .46, -.4), (-.7, .5, -.7), (-.86, .52, -1.05)], .04, M, 14, 8, False)
    b.box((0, .74, -.1), (1.92, .05, 2.5), D, bevel=.008); b.box((0, .5, 2.05), (1.0, .05, .6), D, rx=.35, bevel=.01)
    # cofano e frontale
    def nose(w, y0, y1, c): return [(-w, y0), (w, y0), (w, y1-c), (w-c*1.3, y1), (-w+c*1.3, y1), (-w, y1-c)]
    sections(b, [(1.0, nose(.86, .78, 1.42, .1)), (2.12, nose(.79, .8, 1.27, .1)), (2.36, nose(.74, .84, 1.16, .08))], P, bevel=.018, seg=2)
    b.box((0, 1.385, 1.52), (.74, .03, .82), P2, rx=.13, bevel=.014)
    for i in range(7): b.box((0, 1.402-.0+(.1-i*.034)*.13, 1.78-i*.085), (.56, .012, .05), D, rx=.5, bevel=0)
    for s in SIDES:
        b.box((s*.6, 1.335, 1.62), (.04, .05, .16), D, rx=.13, bevel=.006); b.box((s*.3, 1.31, 2.16), (.05, .03, .1), M, rx=.2, bevel=.004)
        b.hose([(s*.7, 1.29, 2.0), (s*.7, 1.35, 1.98), (s*.7, 1.36, 1.88), (s*.7, 1.31, 1.86)], .009, M, 7, 6, False)
    b.box((0, 1.0, 2.37), (.86, .27, .05), D, bevel=.008)
    for i in range(9): b.box((-.36+i*.09, 1.0, 2.4), (.03, .26, .035), P2, bevel=.004)
    b.box((0, 1.0, 2.425), (.8, .02, .012), P2, bevel=0)
    for s in SIDES:
        b.box((s*.6, 1.02, 2.36), (.24, .26, .06), P2, bevel=.012); lamp(b, (s*.6, 1.05, 2.4), .075); lamp(b, (s*.6, .935, 2.4), .03)
        for q in (-.055, .0, .055): b.box((s*.6+q, 1.05, 2.45), (.007, .19, .007), D, bevel=0)
    # paraurti, verricello, ganci, barra
    b.rings([[(x, y, z) for y, z in ((.62, 2.42), (.62, 2.6), (.84, 2.6), (.84, 2.42))] for x in (-.98, -.7, .7, .98)][0:0] or [[(-.7, .6, 2.38), (.7, .6, 2.38), (.98, .62, 2.26), (.98, .82, 2.26), (.7, .84, 2.38), (-.7, .84, 2.38), (-.98, .82, 2.26), (-.98, .62, 2.26)], [(-.7, .6, 2.6), (.7, .6, 2.6), (.98, .62, 2.44), (.98, .82, 2.44), (.7, .84, 2.6), (-.7, .84, 2.6), (-.98, .82, 2.44), (-.98, .62, 2.44)]], P2, bevel=.012)
    b.box((0, .73, 2.6), (.5, .16, .05), D, bevel=.008); b.cyl((-.19, .73, 2.62), (.19, .73, 2.62), .055, M, 16); b.box((0, .73, 2.655), (.2, .05, .02), D, bevel=.004)
    for s in SIDES: b.hose([(s*.46, .68, 2.6), (s*.46, .66, 2.74), (s*.46, .78, 2.74), (s*.46, .78, 2.6)], .018, M, 8, 8, False); b.box((s*.8, .73, 2.545), (.12, .08, .02), D, ry=s*.5, bevel=.003); b.hose([(s*.55, .84, 2.5), (s*.55, 1.2, 2.6), (s*.3, 1.22, 2.58), (0, 1.22, 2.58)], .022, D, 12, 8, False)
    b.hose([(-.46, 1.02, 2.56), (0, 1.03, 2.57), (.46, 1.02, 2.56)], .016, D, 8, 8, False)
    # parafanghi
    for s in SIDES:
        for z in (-1.62, 1.62):
            arc = [(z+.72, .86), (z+.6, 1.1), (z+.34, 1.2), (z-.34, 1.2), (z-.62, 1.08), (z-.7, .86)]; inn = [(a, c-.045) if 0 < i < 5 else (a+(-.045 if i == 0 else .045), c) for i, (a, c) in enumerate(arc)]
            b.loft(arc+inn[::-1], [(s*.72, 1), (s*1.06, 1)], P, c=(z, 1), bevel=.008); b.bolts([(s*1.062, 1.178, z+q) for q in (-.28, -.1, .1, .28)], (s, 0, 0), mat=D, r=.01, h=.006)
            b.box((s*.9, .66, z-.72), (.3, .34, .015), R, bevel=.002)
        b.box((s*1.0, .62, -.05), (.16, .05, 1.85), D, bevel=.008)
        for i in range(8): b.box((s*1.0, .648, -.85+i*.23), (.14, .012, .05), M, bevel=0)
    # cellula: porte corazzate, montanti, tetto
    X, T, YB, YT = 1.0, .85, 1.36, 2.03
    def q(s, y, z): return (s*(X if y <= YB else X+(T-X)*(y-YB)/(YT-YB)), y, z)
    whole, door = b, Piece('auto-porta')  # quella di guida si apre: cerniera in (1.02, y, .94)
    for s in SIDES:
        for z0, z1 in ((-.02, .94), (-1.12, -.08)):
            b = door if s > 0 and z0 > -.1 else whole
            pts = [q(s, .77, z0), q(s, .77, z1), q(s, YB, z1), q(s, YB, z0)]; plate(b, pts if s > 0 else pts[::-1], .09, P, bevel=.012, groove=.2)
            pts = [(s*1.004, .86, z0+.1), (s*1.004, .86, z1-.1), (s*1.004, 1.22, z1-.1), (s*1.004, 1.22, z0+.1)]; plate(b, [(x+s*.026, y, z) for x, y, z in (pts if s > 0 else pts[::-1])], .03, P2, bevel=.008); b.bolts([(s*1.03, y, z) for y in (.9, 1.18) for z in (z0+.15, (z0+z1)/2, z1-.15)], (s, 0, 0), mat=P, r=.013, h=.008)
            b.box((s*1.035, 1.29, z0+.14), (.03, .035, .16), D, bevel=.006); b.box((s*1.02, 1.29, z0+.14), (.02, .07, .2), D, bevel=.004)
            for y in (.88, 1.24): b.cyl((s*1.02, y-.05, z1+.0), (s*1.02, y+.05, z1+.0), .02, D, 10); b.box((s*1.012, y, z1-.05), (.02, .06, .1), D, bevel=.004)
            # telaio del finestrino
            for za, zb, ya, yb in ((z0, z1, 1.4, 1.4), (z0, z1 if z1 < .5 else .54, 1.98, 1.98)): b.rings([[tuple(Vector(q(s, y, z))+Vector((s*e, 0, 0))) for e, y in ((-.035, ya-.045), (.012, ya-.045), (.012, ya+.045), (-.035, ya+.045))] for z in (za, zb)], P, bevel=.006)
        b = whole
        beam(b, q(s, YB, .95), q(s, YT, .55), .09, .09, P, bevel=.01); beam(b, q(s, YB, -.05), q(s, YT, -.05), .1, .08, P, bevel=.01); beam(b, q(s, YB, -1.16), q(s, YT, -1.14), .12, .09, P, bevel=.01)
        b.hose([(s*.99, 1.44, .92), (s*1.2, 1.46, .9), (s*1.2, 1.5, .88)], .014, D, 6, 6, False); b.box((s*1.22, 1.62, .86), (.17, .3, .05), D, ry=-s*.15, bevel=.014); b.box((s*1.22, 1.62, .833), (.145, .27, .008), M, ry=-s*.15, bevel=0)
    plan(b, [(2.0, [(-.86, .58), (.86, .58), (.87, -1.2), (-.87, -1.2)]), (2.06, [(-.86, .58), (.86, .58), (.87, -1.2), (-.87, -1.2)]), (2.1, [(-.76, .46), (.76, .46), (.77, -1.1), (-.77, -1.1)])], P, bevel=.012, groove=.3)
    for x in (-.84, 0, .84): beam(b, (x*1.13, 1.38, 1.0), (x, 2.02, .57), .06, .07, P, bevel=.008)
    rail(b, (-.95, 1.385, 1.0), (.95, 1.385, 1.0), .08, .06, P, bevel=.008); rail(b, (-.86, 2.0, .58), (.86, 2.0, .58), .08, .07, P, bevel=.008)
    for s in SIDES: b.cyl((s*.12, 1.43, 1.02), (s*.42, 1.5, .975), .009, D, 6, .002); b.cyl((s*.2, 1.47, 1.0), (s*.72, 1.56, .94), .007, R, 6, .002); b.box((s*.93, 1.08, .99), (.2, .64, .12), P, bevel=.012); b.box((s*.96, 1.08, -1.17), (.1, .64, .1), P, bevel=.008)
    plate(b, [(.95, .77, -1.2), (-.95, .77, -1.2), (-.87, 2.02, -1.2), (.87, 2.02, -1.2)][::-1], .06, P, bevel=.012); b.box((0, 1.66, -1.26), (.5, .24, .03), D, bevel=.01); b.box((0, 1.66, -1.28), (.42, .17, .01), G, bevel=0)
    # tetto: ralla della mitragliatrice, luci d'ingombro, condizionatore, antenne
    b.turn((0, 2.09, -.35), (0, 2.2, -.35), [(0, .46), (.3, .46), (.35, .42), (.8, .42), (.85, .45), (1, .45), (1, .36), (0, .36)], D, 40); b.cyl((0, 2.09, -.35), (0, 2.13, -.35), .36, P2, 32); b.circle_bolts((0, 2.12, -.35), (0, 1, 0), .44, 18, r=.011, h=.01); b.cyl((0, 2.12, -.35), (0, 2.34, -.35), .06, D, 16)
    b.box((-.5, 2.17, -.9), (.5, .14, .36), P2, bevel=.02); b.louvers((-.5, 2.17, -.715), .42, .1, 4, D)
    for s in SIDES:
        b.box((s*.7, 2.12, .42), (.12, .05, .05), D, bevel=.008); b.turn((s*.8, 1.32, -2.36), (s*.86, 3.6, -2.62), [(0, .035), (.05, .035), (.06, .016), (.12, .014), (.13, .006), (1, .003)], D, 8); b.box((s*.8, 1.28, -2.36), (.1, .08, .1), D, bevel=.01)
        for z in (.2, -.2, -.6): b.hose([(s*.78, 2.08, z+.06), (s*.78, 2.15, z+.06), (s*.78, 2.15, z-.06), (s*.78, 2.08, z-.06)], .009, M, 7, 6, False)
    # presa d'aria rialzata
    b.hose([(-.9, 1.3, 1.25), (-1.04, 1.36, 1.1), (-1.06, 1.6, .94), (-.98, 2.05, .62)], .05, D, 14, 10, False); b.cyl((-.98, 2.02, .63), (-.97, 2.24, .55), .075, D, 16); b.cyl((-.97, 2.2, .565), (-.97, 2.27, .54), .095, D, 16)
    # cassone: sponde, sportello, carico legato, taniche, ruota di scorta
    b.box((0, .8, -1.86), (1.9, .06, 1.26), D, bevel=.01)
    for s in SIDES:
        pts = [(s*.98, .8, -2.48), (s*.98, .8, -1.24), (s*.98, 1.32, -1.24), (s*.98, 1.32, -2.48)]; plate(b, pts if s > 0 else pts[::-1], .05, P, bevel=.01, groove=.2); rail(b, (s*.965, 1.335, -2.48), (s*.965, 1.335, -1.24), .07, .05, P2, bevel=.008)
        for z in (-1.4, -1.85, -2.3): b.box((s*.99, 1.27, z), (.02, .06, .03), M, bevel=.003)
        for i, z in enumerate((-1.34, -1.56)): b.box((s*.7, 1.1, z), (.34, .47, .17), P2, bevel=.025); b.box((s*.7, 1.1, z), (.24, .3, .185), P2, bevel=.006); b.cyl((s*.8, 1.33, z), (s*.8, 1.38, z), .025, D, 10); b.hose([(s*.55, 1.33, z), (s*.6, 1.39, z), (s*.7, 1.39, z), (s*.74, 1.33, z)], .012, P2, 7, 6, False)
        strap(b, (s*.7, 1.12, -1.45), .35, .03, .4)
        b.box((s*.86, 1.02, -2.53), (.12, .2, .03), D, bevel=.006); b.cyl((s*.86, 1.07, -2.54), (s*.86, 1.07, -2.556), .032, W, 12, .002); b.cyl((s*.86, .98, -2.54), (s*.86, .98, -2.556), .026, L, 12, .002)
        b.box((s*.6, .68, -2.5), (.5, .12, .1), P2, bevel=.012); b.hose([(s*.5, .64, -2.55), (s*.5, .62, -2.66), (s*.5, .74, -2.66), (s*.5, .74, -2.55)], .018, M, 8, 8, False)
    plate(b, [(.96, .8, -2.48), (-.96, .8, -2.48), (-.96, 1.3, -2.48), (.96, 1.3, -2.48)][::-1], .05, P, bevel=.01, groove=.2); b.cyl((0, .64, -2.44), (0, .64, -2.62), .05, M, 12); b.box((0, .64, -2.6), (.14, .16, .05), D, bevel=.01)
    t = Piece('_scorta'); tyre(t, .46, .3, 22); t.turn((-.06, 0, 0), (.1, 0, 0), [(0, .28), (.6, .28), (.8, .2), (1, .08)], P2, 24); me = bpy.data.meshes.new('t'); t.bm.transform(Matrix.Translation(C(-.32, 1.12, -2.7)) @ Matrix.Rotation(math.pi/2, 4, 'Z')); t.bm.to_mesh(me); b.bm.from_mesh(me); del tempra.parts['_scorta']; b.box((-.32, 1.1, -2.56), (.3, .3, .12), D, bevel=.01)
    b.box((.0, 1.06, -2.08), (1.1, .5, .62), P2, bevel=.03); b.box((.0, 1.32, -2.08), (1.14, .05, .66), P2, bevel=.012)
    for x in (-.34, .34): strap(b, (x, 1.08, -2.08), .05, .56, .68); b.box((x, 1.36, -1.95), (.07, .02, .08), M, bevel=.003)
    b.cyl((-.62, 1.44, -2.2), (.62, 1.44, -2.2), .11, P2, 14, .02); b.cyl((-.55, 1.42, -1.96), (.55, 1.42, -1.96), .09, D, 12, .02)
    for x in (-.4, 0, .4): b.turn((x-.02, 1.44, -2.2), (x+.02, 1.44, -2.2), [(0, .118), (1, .118)], R, 14)
    # attrezzi sul fianco: pala e piccone
    b.cyl((1.035, .98, -2.3), (1.035, .98, -1.62), .016, M, 8); b.box((1.035, .98, -1.5), (.02, .17, .24), D, bevel=.004)
    b.text('EI 4172', (0, 1.13, 2.352), .0001) if 0 else None
    for s in SIDES: b.text('MS 417', (s*1.012 if s > 0 else -1.012, 1.24, -1.9), .1, ry=s*math.pi/2)
    # interno: plancia, strumenti, radio, sedili
    b.box((0, 1.2, .8), (1.8, .26, .34), D, bevel=.03); b.box((0, 1.33, .72), (1.8, .04, .3), R, bevel=.01); b.box((.46, 1.36, .66), (.5, .13, .2), D, bevel=.02)
    for x, r in ((.33, .055), (.46, .07), (.59, .055)): b.cyl((x, 1.35, .57), (x, 1.352, .552), r, M, 20, .003); b.cyl((x, 1.352, .553), (x, 1.353, .548), r*.86, R, 20, .001); b.box((x+r*.2, 1.353+r*.2, .546), (.006, r*.9, .002), K, rz=-.7, bevel=0); b.circle_bolts((x, 1.353, .549), (0, 0, -1), r*.72, 9, mat=K, r=.004, h=.002)
    b.box((.0, 1.24, .615), (.34, .2, .03), D, bevel=.008); b.box((.0, 1.25, .597), (.28, .15, .006), G, bevel=0)
    for i in range(6): b.box((-.13+i*.052, 1.115, .612), (.03, .03, .02), M if i % 2 else P2, bevel=.003); b.cyl((.76, 1.27-.03*(i//3), .62), (.76+.0, 1.27-.03*(i//3), .6), .01, M, 8)
    b.box((-.5, 1.22, .62), (.5, .16, .02), P2, bevel=.008); b.hose([(-.7, 1.27, .6), (-.7, 1.29, .54), (-.3, 1.29, .54), (-.3, 1.27, .6)], .012, D, 8, 6, False)
    b.box((0, .95, .1), (.34, .36, 1.3), D, bevel=.03); b.box((0, 1.17, .28), (.28, .1, .26), P2, bevel=.012); b.box((0, 1.225, .28), (.2, .01, .16), G, bevel=0); b.turn((.06, 1.13, .0), (.09, 1.36, .02), [(0, .012), (.8, .01), (.82, .026), (1, .02)], M, 10); b.turn((-.06, 1.13, -.06), (-.07, 1.28, -.05), [(0, .012), (.8, .01), (.82, .022), (1, .018)], M, 10)
    b.cyl((.46, 1.13, .74), (.46, 1.27, .5), .035, D, 12)
    for x in (.38, .46, .56): b.box((x, .86, .74), (.05, .09, .02), M, rx=-.6, bevel=.003)
    for x in (.46, -.46):
        for z in (-.24, -.72): b.box((x, .98, z), (.5, .16, .5), D, rx=.08, bevel=.05); b.box((x, 1.34, z-.27), (.48, .66, .13), D, rx=-.16, bevel=.05); b.box((x, 1.74, z-.35), (.26, .17, .1), D, rx=-.16, bevel=.035); b.box((x, .86, z), (.44, .1, .44), M, bevel=.01); [b.box((x+i*.13, 1.4, z-.19), (.045, .5, .012), R, rx=-.16, bevel=0) for i in SIDES]
    b.box((0, 1.985, -.3), (1.6, .02, 1.5), D, bevel=.006)
    # vetri corazzati, in un pezzo a parte (trasparente nel programma)
    g = whole_glass = Piece('auto-vetri'); door_glass = Piece('auto-porta-vetro')
    for s in SIDES:
        plate(whole_glass, [(s*.04, 1.42, .985), (s*.9, 1.42, .985), (s*.8, 1.98, .605), (s*.04, 1.98, .605)][::s], .03, G, bevel=0)
        for z0, z1, z2 in ((.03, .88, .5), (-1.08, -.12, -.12)): g = door_glass if s > 0 and z0 > 0 else whole_glass; pts = [q(s, 1.44, z0), q(s, 1.44, z1), q(s, 1.94, z2), q(s, 1.94, z0)]; plate(g, pts if s > 0 else pts[::-1], .03, G, bevel=0)
    g = whole_glass
    v = Piece('auto-volante'); ring = [(.185*math.cos(TAU*i/24), .185*math.sin(TAU*i/24)) for i in range(25)]
    for a, c in zip(ring, ring[1:]): v.cyl((a[0], a[1], 0), (c[0], c[1], 0), .016, R, 8, .0005)
    v.cyl((0, 0, .02), (0, 0, -.03), .05, D, 16); [v.box((.1*math.cos(a), .1*math.sin(a), 0), (.16, .03, .012), D, rz=a, bevel=.003) for a in (0, math.pi, -math.pi/2)]
    wheel()
    a = Piece('auto-arma')  # mitragliatrice pesante su affusto, origine nel perno
    a.box((0, .02, .0), (.1, .13, .62), D, bevel=.008); a.box((0, .095, -.05), (.08, .03, .4), D, bevel=.006); a.cyl((0, .03, .3), (0, .03, .62), .045, D, 16)
    for i in range(5): a.circle_bolts((0, .03, .35+i*.055), (0, 0, 1), .044, 8, mat=R, r=.007, h=.004)
    a.barrel((0, .03, .6), (0, .03, 1.42), .02, M); a.turn((0, .03, 1.38), (0, .03, 1.5), [(0, .022), (.1, .032), (.9, .032), (1, .022), (1, .012), (.6, .012)], D, 14)
    a.box((.17, .0, .06), (.18, .22, .3), P2, bevel=.012); a.box((.09, .06, .06), (.06, .03, .12), M, bevel=.004)
    for i in range(6): a.cyl((.06+i*.018, .075-i*.004, .03), (.06+i*.018, .075-i*.004, .13), .008, M, 6, .001)
    for s in SIDES: a.cyl((s*.06, -.05, -.38), (s*.06, .1, -.38), .016, R, 10); a.box((s*.06, .11, -.35), (.02, .02, .1), D, bevel=.003)
    a.box((0, -.1, 0), (.13, .12, .16), D, bevel=.01); a.cyl((-.1, -.03, 0), (.1, -.03, 0), .03, M, 14)
    for s in SIDES: plate(a, [(s*.09, -.2, .3), (s*.5, -.16, .16), (s*.5, .34, .1), (s*.09, .4, .24)][::s], .02, P, bevel=.006); a.bolts([(s*.44, y, .175-.0) for y in (-.08, .26)], (s*.3, 0, 1), mat=D, r=.01); rail(a, (s*.06, .0, .2), (s*.3, .0, .2), .03, .03, D, bevel=.003)

# ---------------------------------------------------------------- carro
TRACK = dict(x=1.42, w=.62, top=1.02, drive=(-3.02, .78, .34), idle=(3.02, .8, .32), road=[(-2.18+i*.735, .41, .35) for i in range(7)])
def link(p, m=None):
    """Una maglia, origine al centro, terreno verso -y."""
    w = TRACK['w']; p.box((0, 0, 0), (w, .035, .13), D, bevel=.004)
    for s in SIDES: p.box((s*w*.25, -.032, 0), (w*.42, .04, .1), R, bevel=.006); p.box((s*w*.485, .0, .0), (.04, .055, .17), M, bevel=.004)
    p.box((0, .055, 0), (.05, .09, .07), M, taper=.8, bevel=.006); p.cyl((-w*.47, 0, .075), (w*.47, 0, .075), .017, M, 8, .002)
def road_wheel(p, r=.35, w=.5):
    for s in SIDES: p.turn((s*w*.14, 0, 0), (s*w*.5, 0, 0), [(0, r*.9), (.02, r), (.9, r), (1, r*.96), (1, r*.8), (.82, r*.78), (.6, r*.42), (.72, r*.3), (.72, .01)], R, 32)
    p.turn((w*.3, 0, 0), (w*.51, 0, 0), [(0, r*.79), (.9, r*.79), (1, r*.74), (.7, r*.7), (.35, r*.44), (.95, r*.34), (1, r*.28), (1, .01)], P2, 28); p.circle_bolts((w*.42, 0, 0), (1, 0, 0), r*.56, 10, r=.014, h=.014); p.circle_bolts((w*.505, 0, 0), (1, 0, 0), r*.22, 6, r=.01, h=.01); p.cyl((-w*.5, 0, 0), (w*.4, 0, 0), .07, D, 14)
def sprocket(p, r=.34, w=.56, teeth=12):
    for s in SIDES:
        p.turn((s*w*.34, 0, 0), (s*w*.42, 0, 0), [(0, r*.92), (1, r*.92), (1, .1)], D, 24)
        for i in range(teeth): a = TAU*i/teeth; p.box((s*w*.38, r*.96*math.sin(a), r*.96*math.cos(a)), (w*.07, .06, .1), M, rx=-a, bevel=.006)
    p.cyl((-w*.4, 0, 0), (w*.4, 0, 0), r*.55, D, 20); p.turn((w*.4, 0, 0), (w*.52, 0, 0), [(0, r*.7), (.4, r*.66), (.6, r*.4), (1, r*.34)], P2, 24); p.circle_bolts((w*.45, 0, 0), (1, 0, 0), r*.55, 12, r=.012, h=.012)

def carro():
    h = Piece('carro')
    h.loft([(3.5, .98), (3.05, .5), (-3.15, .5), (-3.5, .82), (-3.5, 1.2), (3.3, 1.2)], [(-1.06, 1), (1.06, 1)], P2, groove=.5, bevel=.02)
    h.loft([(3.72, 1.14), (3.56, .98), (3.0, 1.08), (-3.42, 1.08), (-3.72, 1.2), (-3.72, 1.62), (-1.35, 1.68), (-1.3, 1.6), (1.62, 1.6)], [(-1.74, .985), (-1.7, 1), (1.7, 1), (1.74, .985)], P, c=(0, 1.3), groove=.6, bevel=.022, seg=2)
    # piastrone: corazza aggiuntiva, ganci, cavo di traino, fari, periscopi del pilota
    for x in (-1.12, -.37, .37, 1.12): h.box((x, 1.375, 2.72), (.7, .05, 1.2), P2 if abs(x) > 1 else P, rx=.215, bevel=.012, groove=.3); h.bolts([(x+a, 1.402-b*.218, 2.72+b) for a in (-.3, .3) for b in (-.5, .5)], (0, 1, .2), mat=P2, r=.02, h=.014)
    h.cyl((.72, 1.59, 1.32), (.72, 1.65, 1.32), .33, P, 28); h.cyl((.72, 1.64, 1.32), (.72, 1.67, 1.32), .26, P2, 28); h.box((.72, 1.68, 1.32), (.05, .03, .3), D, bevel=.006)
    for i in (-1, 0, 1): a = i*.55; h.box((.72+.37*math.sin(a), 1.66, 1.32+.37*math.cos(a)), (.19, .09, .1), D, ry=a, bevel=.012); h.box((.72+.415*math.sin(a), 1.67, 1.32+.415*math.cos(a)), (.15, .055, .02), G, ry=a, bevel=0)
    for s in SIDES:
        h.box((s*1.42, 1.3, 3.28), (.42, .2, .16), D, rx=.2, bevel=.012); lamp(h, (s*1.5, 1.3, 3.37), .06); lamp(h, (s*1.34, 1.3, 3.37), .045)
        for q in (-.2, -.07, .07, .2): h.hose([(s*1.42+q, 1.2, 3.36), (s*1.42+q, 1.24, 3.48), (s*1.42+q, 1.42, 3.4), (s*1.42+q, 1.42, 3.3)], .008, D, 8, 5, False)
        h.box((s*.72, .82, 3.36), (.09, .2, .12), P2, rx=.6, bevel=.012); h.hose([(s*.72, .76, 3.4), (s*.72, .7, 3.56), (s*.72, .86, 3.56), (s*.72, .88, 3.42)], .028, M, 9, 8, False); h.hose([(s*.72, .8, -3.5), (s*.72, .74, -3.64), (s*.72, .92, -3.64), (s*.72, .92, -3.5)], .028, M, 9, 8, False)
        # parafanghi, minigonne a moduli, casse, cavo, attrezzi
        h.box((s*1.42, 1.105, 0), (.68, .03, 7.1), P2, bevel=.006); h.box((s*1.42, 1.0, 3.5), (.62, .22, .02), R, rx=-.25, bevel=.003); h.box((s*1.42, .98, -3.62), (.62, .26, .02), R, rx=.15, bevel=.003)
        for i in range(8):
            z = 3.02-i*.83; f = i < 3; h.box((s*(1.79 if f else 1.765), .9, z), (.09 if f else .035, .56, .8), P if i % 3 != 1 else P2, bevel=.012, groove=.15); h.bolts([(s*(1.835 if f else 1.783), 1.12, z+d) for d in (-.3, 0, .3)], (s, 0, 0), mat=P2, r=.018, h=.012); h.box((s*1.77, 1.19, z+.3), (.05, .05, .09), D, bevel=.004)
            if f: h.hose([(s*1.83, .78, z-.1), (s*1.88, .78, z-.1), (s*1.88, .78, z+.1), (s*1.83, .78, z+.1)], .01, M, 7, 6, False)
        for z, l in ((.55, 1.0), (-.6, .95)): h.box((s*1.58, 1.74, z), (.3, .24, l), P2, bevel=.018, groove=.15); h.box((s*1.58, 1.87, z), (.32, .025, l+.02), P, bevel=.006); [h.box((s*1.735, 1.76, z+q), (.02, .08, .05), D, bevel=.003) for q in (-l*.3, l*.3)]
        h.hose([(s*1.5, 1.66, 2.0), (s*1.62, 1.68, 1.0), (s*1.35, 1.72, -1.6), (s*1.5, 1.72, -3.1)], .02, D, 20, 7, False)
        # gruppo motore: griglie, scarichi laterali, tappi
        h.box((s*.95, 1.69, -2.75), (.95, .03, 1.3), D, bevel=.006); h.box((s*.95, 1.7, -2.12), (1.0, .05, .05), P2, bevel=.006); h.box((s*.95, 1.7, -3.38), (1.0, .05, .05), P2, bevel=.006)
        for i in range(16): h.box((s*.95, 1.71, -3.32+i*.076), (.92, .012, .05), D, rx=.6, bevel=0)
        for x in (.47, 1.43): h.box((s*x, 1.7, -2.75), (.05, .05, 1.3), P2, bevel=.006)
        h.turn((s*1.0, 1.34, -3.68), (s*1.0, 1.34, -3.86), [(0, .22), (.7, .22), (1, .2), (1, .16), (.2, .15)], D, 20); [h.box((s*1.0, 1.26+i*.055, -3.82), (.32, .012, .06), M, rx=.5, bevel=0) for i in range(4)]
        h.box((s*1.55, 1.42, -3.74), (.2, .12, .05), D, bevel=.01); h.cyl((s*1.59, 1.42, -3.76), (s*1.59, 1.42, -3.785), .035, W, 12, .002); h.cyl((s*1.5, 1.42, -3.76), (s*1.5, 1.42, -3.78), .025, L, 10, .002)
        h.cyl((s*.36, 1.66, -1.6), (s*.36, 1.7, -1.6), .13, P2, 18); h.circle_bolts((s*.36, 1.69, -1.6), (0, 1, 0), .1, 8, r=.01)
        # bracci delle sospensioni e rulli
        for z, y, r in TRACK['road']: h.rings([[(s*x, y+.16, z+.42), (s*x, y+.04, z+.42), (s*x, y-.07, z-.02), (s*x, y+.07, z-.06)] for x in (1.04, 1.13)], D, bevel=.01); h.cyl((s*1.0, y+.12, z+.4), (s*1.16, y+.12, z+.4), .09, M, 14)
        for z in (-1.9, -.1, 1.7): h.cyl((s*1.1, .93, z), (s*1.55, .93, z), .07, D, 14)
        h.cyl((s*1.0, .78, -3.02), (s*1.18, .78, -3.02), .26, D, 22); h.cyl((s*1.0, .8, 3.02), (s*1.18, .8, 3.02), .16, D, 18)
    for i in range(3): h.box((-1.1+i*.17, 1.66, 1.75), (.12, .02, .5), D, rx=.0, bevel=0) if 0 else None
    h.box((-.95, 1.63, 1.3), (.5, .05, .4), P2, bevel=.012); h.louvers((-.95, 1.665, 1.3), .4, .02, 1, D); h.cyl((-.95, 1.65, 1.3), (-.95, 1.68, 1.3), .13, D, 18)
    h.turn((0, 1.58, -.1), (0, 1.66, -.1), [(0, 1.14), (.8, 1.14), (1, 1.1)], D, 48); h.circle_bolts((0, 1.6, -.1), (0, 1, 0), 1.12, 36, r=.016, h=.012)
    h.box((0, 1.0, -3.6), (.5, .4, .14), P2, bevel=.012); h.box((0, 1.38, -3.74), (1.2, .3, .05), P2, bevel=.01); h.louvers((0, 1.38, -3.775), 1.1, .25, 5, D, -.6)
    # torre: piastre inclinate a moduli, cesta posteriore
    t = Piece('torre')
    o = [(.42, 1.62), (1.28, .95), (1.44, .1), (1.44, -1.05), (1.16, -2.25), (-1.16, -2.25), (-1.44, -1.05), (-1.44, .1), (-1.28, .95), (-.42, 1.62)]
    plan(t, [(.06, scaled(o, .9)), (.2, o), (.6, scaled(o, .985)), (.8, scaled(o, .87, -.03)), (.83, scaled(o, .8, -.03))], P, groove=.5, bevel=.02, seg=2); t.cyl((0, -.02, 0), (0, .1, 0), 1.1, D, 44)
    for s in SIDES:
        # corazza a cuneo delle guance e moduli dei fianchi
        plan(t, [(.13, [(s*.5, 1.68), (s*1.38, 1.02), (s*1.3, .9), (s*.44, 1.5)]), (.4, [(s*.5, 1.98), (s*1.5, 1.16), (s*1.4, .95), (s*.44, 1.55)]), (.72, [(s*.5, 1.6), (s*1.38, .98), (s*1.26, .82), (s*.44, 1.4)])], P, bevel=.016, seg=2, groove=.25)
        for i in range(3): t.box((s*1.5, .4, .5-i*.52), (.12, .42, .48), P if i != 1 else P2, bevel=.016, groove=.12); t.bolts([(s*1.56, y, .5-i*.52+d) for y in (.25, .55) for d in (-.18, .18)], (s, 0, 0), mat=P2, r=.014, h=.01)
        # lanciafumogeni
        t.box((s*1.36, .52, -1.2), (.2, .06, .5), D, ry=-s*.24, bevel=.008)
        for i in range(4):
            for k in (0, 1): t.turn((s*(1.42-.0*i), .5+k*.15, -1.02-i*.12), (s*(1.6-.0*i), .62+k*.15, -.92-i*.1), [(0, .042), (.95, .042), (1, .038), (1, .03)], D, 12)
        t.text('32', (s*1.57, .4, -.02), .26, ry=s*math.pi/2)
        t.turn((s*1.0, .78, -2.0), (s*1.06, 3.1, -2.3), [(0, .05), (.05, .045), (.06, .02), (.13, .018), (.14, .007), (1, .004)], D, 8)
        for z in (.35, -.7): t.hose([(s*1.0, .82, z+.1), (s*1.0, .9, z+.1), (s*1.0, .9, z-.1), (s*1.0, .82, z-.1)], .014, M, 7, 6, False)
    # portelli, cupola del capocarro, ottiche
    turret, lid = t, Piece('carro-portello')  # si apre all'indietro: cerniera in (-.55, .95, -.64)
    for x, r, z in ((-.55, .34, -.35), (.52, .28, -.45)):
        t = lid if x < 0 else turret
        if x < 0: turret.cyl((x, .925, z), (x, .934, z), r*.78, R, 28, .001); t.cyl((x, .938, z), (x, .945, z), r*.7, D, 28, .001)
        turret.turn((x, .8, z), (x, .93, z), [(0, r), (.5, r), (.6, r*.94), (1, r*.94)], P2, 32); t.cyl((x, .942 if x < 0 else .92, z), (x, .97, z), r*.8, P, 28); turret.circle_bolts((x, .93, z), (0, 1, 0), r*.88, 12, r=.011, h=.01); t.box((x, .985, z-r*.5), (.24, .03, .07), D, bevel=.006); t.hose([(x-.08, .97, z+.08), (x-.08, 1.02, z+.08), (x+.08, 1.02, z+.08), (x+.08, .97, z+.08)], .01, M, 7, 6, False)
        t = turret
        for i in range(8 if x < 0 else 3): a = TAU*i/8-(.8 if x > 0 else 0); t.box((x+r*1.08*math.sin(a), .89, z+r*1.08*math.cos(a)), (.16, .1, .07), D, ry=a, bevel=.01); t.box((x+r*1.2*math.sin(a), .895, z+r*1.2*math.cos(a)), (.12, .06, .012), G, ry=a, bevel=0)
    t.cyl((-.62, .8, .45), (-.62, .98, .45), .17, D, 24); t.turn((-.62, .98, .45), (-.62, 1.4, .45), [(0, .2), (.1, .21), (.9, .2), (1, .15)], P2, 24); t.box((-.62, 1.2, .64), (.26, .26, .06), D, bevel=.012); t.box((-.67, 1.2, .675), (.1, .16, .01), G, bevel=0); t.box((-.55, 1.2, .675), (.08, .1, .01), G, bevel=0)
    t.box((.66, .92, .72), (.42, .24, .5), P2, bevel=.02, groove=.1); t.box((.66, .93, .975), (.32, .15, .02), D, bevel=.006); t.box((.6, .93, .988), (.14, .1, .008), G, bevel=0); t.box((.76, .93, .988), (.07, .07, .008), G, bevel=0)
    t.box((0, .85, -1.55), (.9, .06, .6), P2, bevel=.012); t.louvers((0, .885, -1.55), .8, .02, 1, D); t.cyl((.05, .83, -1.0), (.05, 1.05, -1.0), .035, D, 12); t.turn((.05, 1.05, -1.0), (.05, 1.13, -1.0), [(0, .07), (.6, .08), (1, .03)], D, 14)
    # cesta: rete, zaini, teloni, taniche
    for y in (.24, .42, .6): t.hose([(-1.12, y, -2.2), (-1.12, y, -2.76), (-1.0, y, -2.82), (1.0, y, -2.82), (1.12, y, -2.76), (1.12, y, -2.2)], .014, D, 18, 6, False)
    for x in (-1.0, -.6, -.2, .2, .6, 1.0): t.box((x, .42, -2.66), (.02, .4, .02), D, bevel=0); t.box((x, .24, -2.45), (.03, .012, .45), D, bevel=0)
    for x, w, y, m in ((-.76, .42, .43, P2), (-.28, .4, .4, D), (.22, .46, .44, P2), (.74, .4, .4, P)): t.box((x, y, -2.42), (w, .32, .3), m, bevel=.05); strap(t, (x, y, -2.42), .04, .335, .315)
    t.cyl((-.8, .68, -2.4), (.5, .68, -2.4), .1, P2, 14, .03); [t.turn((x-.02, .68, -2.4), (x+.02, .68, -2.4), [(0, .107), (1, .107)], R, 14) for x in (-.5, 0, .3)]
    # mitragliatrice del capocarro
    t.cyl((-.55, .95, .02), (-.55, 1.12, .02), .03, D, 10); t.box((-.55, 1.16, .1), (.07, .09, .5), D, bevel=.008); t.barrel((-.55, 1.17, .34), (-.55, 1.17, .95), .014, M); t.cyl((-.55, 1.17, .35), (-.55, 1.17, .55), .025, D, 12); t.box((-.43, 1.12, .12), (.13, .16, .22), P2, bevel=.01); t.box((-.55, 1.13, -.2), (.03, .09, .07), R, bevel=.004)
    # cannone: scudo, manicotto termico, estrattore, volata
    c = Piece('cannone'); c.box((0, 0, .12), (.72, .5, .5), P2, bevel=.03, groove=.1); c.loft([(.62, .16), (.62, -.16), (.3, -.24), (.3, .24)], [(-.34, 1), (.34, 1)], P, bevel=.02); c.cyl((-.42, 0, -.05), (.42, 0, -.05), .2, D, 24)
    c.turn((0, 0, .55), (0, 0, 5.35), [(0, .19), (.03, .19), (.04, .135), (.2, .132), (.21, .14), (.22, .132), (.4, .128), (.41, .136), (.42, .128), (.47, .128), (.48, .18), (.58, .18), (.59, .122), (.76, .118), (.77, .126), (.78, .118), (.965, .114), (.97, .125), (1, .125), (1, .075), (.93, .062)], P, 28)
    for z in (1.2, 2.0, 2.65, 3.6, 4.3): c.turn((0, 0, z-.02), (0, 0, z+.02), [(0, .143), (1, .143)], D, 24)
    c.barrel((-.26, .02, .3), (-.26, .02, .86), .018, M); c.box((0, .15, 5.22), (.05, .07, .1), D, bevel=.008)
    w = Piece('carro-ruota'); road_wheel(w); r = Piece('carro-motrice'); sprocket(r); link(Piece('carro-maglia'))

# ---------------------------------------------------------------- caccia
def tube(p, sec, mat, seg=32, skip=None, **k):
    bm = bmesh.new(); rings = []
    for z, w, h, y, q in sec:
        e = 2/q; rings.append([bm.verts.new(C(w/2*math.copysign(abs(math.cos(a))**e, math.cos(a)), y+h/2*math.copysign(abs(math.sin(a))**e, math.sin(a)), z)) for a in (TAU*i/seg for i in range(seg))])
    for (za, *_), a, (zb, *_), b in zip(sec, rings, sec[1:], rings[1:]):
        for i in range(seg):
            f = bm.faces.new((a[i], a[(i+1) % seg], b[(i+1) % seg], b[i])); m = f.calc_center_median()
            if skip and skip(m.x, m.z, (za+zb)/2): bm.faces.remove(f)
    if not skip: bm.faces.new(rings[-1])
    bm.faces.new(rings[0]); p.add(bm, mat, bevel=0, **k)
def missile(p, x, y, z, l, r):
    p.turn((x, y, z-l/2), (x, y, z+l/2), [(0, r*.7), (.02, r), (.82, r), (.9, r*.75), (.96, r*.4), (1, r*.08)], K, 16)
    for q, m in ((.2, P2), (-.1, D), (.32, D)): p.turn((x, y, z+l*q-.03), (x, y, z+l*q+.03), [(0, r*1.02), (1, r*1.02)], m, 16)
    for i in range(4):
        a = math.pi/4+i*math.pi/2
        for zz, ln, s in ((-.42, .13, 2.2), (.1, .09, 1.5)): p.box((x+r*s*.9*math.cos(a), y+r*s*.9*math.sin(a), z+l*zz), (r*s, .012, l*ln), P2, rz=a, bevel=0)

def caccia():
    p = Piece('caccia'); kx = .72; w = dict(bevel=.02, groove=1.2)  # apertura alare: 14,5 m
    body = [(9.73, .05, .05, -.25, 2), (9.2, .36, .34, -.22, 2), (8.6, .62, .58, -.17, 2), (7.9, .86, .84, -.11, 2), (6.9, 1.2, 1.2, 0, 2.2), (6.35, 1.33, 1.36, .02, 2.3), (5.2, 1.5, 1.6, .05, 2.4), (4.0, 1.66, 1.66, .035, 2.6), (3.2, 1.75, 1.7, .02, 2.8), (2.1, 2.05, 1.62, -.01, 3), (1, 2.4, 1.5, -.05, 3.4), (-1, 2.55, 1.36, -.08, 3.4), (-3, 2.6, 1.25, -.1, 3.4), (-6.6, 1.7, .8, -.05, 3), (-8.6, .5, .34, 0, 2.4)]
    tube(p, body, P, 32, skip=lambda x, y, z: 4.0 < z < 6.35 and abs(x) < .46 and y > .2)
    # abitacolo: vasca, sedile eiettabile, cruscotto, comandi
    for s in SIDES: plate(p, [(s*.46, .0, 4.0), (s*.46, .0, 6.35), (s*.46, .72, 6.35), (s*.46, .78, 4.0)][::-s], .02, D, bevel=0); p.box((s*.36, .5, 5.2), (.2, .24, 1.3), D, bevel=.02); p.box((s*.36, .625, 5.2), (.17, .01, 1.2), P2, bevel=0); [p.box((s*(.32+.04*(i % 3)), .635, 4.7+i*.1), (.022, .022, .03), M if i % 2 else K, bevel=0) for i in range(11)]; rail(p, (s*.52, .8, 4.0), (s*.5, .72, 6.4), .1, .08, D, bevel=.012)
    p.box((0, -.0, 5.2), (.92, .04, 2.4), D, bevel=0); p.box((0, .4, 3.98), (.92, .9, .04), D, bevel=0); p.box((0, .36, 6.36), (.92, .8, .04), D, bevel=0)
    p.box((0, .22, 4.72), (.5, .2, .56), P2, bevel=.04); p.box((0, .68, 4.36), (.48, .96, .16), D, rx=-.22, bevel=.05); p.box((0, 1.12, 4.24), (.3, .2, .14), D, rx=-.22, bevel=.04); [p.box((i*.14, .72, 4.46), (.05, .6, .014), P2, rx=-.22, bevel=0) for i in SIDES]; [p.hose([(i*.08, 1.24, 4.26), (i*.09, 1.31, 4.3), (0, 1.31, 4.3)], .012, K, 7, 6, False) for i in SIDES]
    p.box((0, .58, 6.02), (.9, .42, .3), D, bevel=.04); p.box((0, .82, 6.1), (.86, .06, .5), R, bevel=.02)
    for x in (-.27, 0, .27): p.box((x, .62, 5.862), (.23, .22, .016), D, bevel=.004); p.box((x, .62, 5.852), (.185, .18, .006), G, bevel=0); [p.box((x-.08+i*.04, .502, 5.852), (.022, .016, .012), M, bevel=0) for i in range(5)]
    p.box((0, .87, 5.98), (.2, .08, .2), D, bevel=.012); [p.box((i*.09, .98, 5.98), (.012, .2, .1), D, rx=.3, bevel=0) for i in SIDES]
    p.turn((.0, .3, 5.3), (0, .52, 5.32), [(0, .03), (.6, .016), (.62, .028), (1, .024)], D, 12); p.box((.34, .7, 5.35), (.05, .1, .13), D, bevel=.015); [p.box((i*.14, .16, 5.95), (.1, .14, .03), M, rx=-.5, bevel=.004) for i in SIDES]
    # raccordo dietro il tettuccio, presa per il rifornimento, sensori
    p.loft([(4.02, .72), (3.95, 1.14), (3.0, 1.06), (1.4, .92), (-4.5, .62), (-6.5, .4), (-6.5, .25), (1.4, .4), (4.02, .5)], [(-.5, .6), (-.26, 1), (.26, 1), (.5, .6)], P, c=(0, .5), bevel=.03, seg=2, groove=1.2); p.turn((0, 1.0, 2.2), (0, 1.12, 2.1), [(0, .12), (1, .02)], D, 12); p.box((0, .97, .6), (.04, .26, .5), D, rx=.0, taper=.6, bevel=.01)
    p.box((0, .74, 7.0), (.9, .03, .03), D, bevel=.004); p.turn((0, -.25, 9.6), (0, -.25, 10.25), [(0, .03), (.3, .018), (1, .006)], M, 8); p.cyl((.2, .5, 7.4), (.2, .66, 7.4), .1, D, 18); p.turn((.2, .6, 7.4), (.2, .76, 7.46), [(0, .1), (.6, .1), (1, .04)], G, 18)
    p.turn((-.62, .3, 6.0), (-.62, .3, 7.4), [(0, .09), (.9, .07), (1, .05), (1, .03), (.8, .03)], D, 14); p.box((-.66, .3, 5.7), (.12, .26, .7), D, bevel=.03)
    for x, z in ((.42, 8.2), (-.42, 8.2), (.5, 7.6), (-.5, 7.6)): p.turn((x, -.15, z), (x*1.24, -.15, z+.12), [(0, .02), (.6, .012), (1, .006)], M, 6)
    for s in SIDES:
        # presa d'aria con rampa, gondola del motore, ugello a petali
        p.loft([(3.7, .3), (2.9, -1.05), (-1, -1.35), (-6.6, -1.3), (-7.4, -.95), (-7.2, .12), (-1, .34)], [(s*.8, 1), (s*.95, 1), (s*1.95, 1), (s*2.1, .9)], P, c=(-1, -.5), groove=.9, bevel=.06, seg=2)
        p.loft([(3.74, .2), (3.0, -.95), (2.8, -.95), (3.5, .2)], [(s*1.05, 1), (s*1.88, 1)], R, bevel=0); p.loft([(3.79, .31), (2.98, -1.06), (2.9, -1.06), (3.68, .31)], [(s*.9, 1), (s*.98, 1)], D, bevel=.004); p.loft([(3.79, .31), (2.98, -1.06), (2.9, -1.06), (3.68, .31)], [(s*1.92, 1), (s*2.0, 1)], D, bevel=.004)
        for i in range(5): p.box((s*1.45, -.2-i*.13, 3.42-i*.075), (.84, .012, .1), D, rx=.5, bevel=0)
        p.turn((s*1.35, -.62, -7.0), (s*1.35, -.86, -9.35), [(0, .66), (.3, .7), (.34, .63), (.62, .645), (.66, .6), (1, .45), (1, .4), (.66, .5), (.4, .32), (.4, .02)], M, 32)
        for i in range(18): a = TAU*i/18; p.box((s*1.35+.545*math.cos(a), -.835+.545*math.sin(a), -8.88), (.1, .02, .9), D if i % 2 else M, rz=a+math.pi/2, rx=0, bevel=.004)
        p.circle_bolts((s*1.35, -.7, -7.72), (0, 0, -1), .69, 24, r=.018, h=.02, mat=D)
        # ala: cassone, alettone (pezzo a parte), ipersostentatore, rotaie, piloni
        X = lambda x: s*(1.9+(x-1.9)*kx) if x > 1.9 else s*x
        slab(p, [(X(1.9), 2.4), (X(2.6), .9), (X(9.6), -3.6), (X(10.08), -4.6), (X(9.9), -5.1), (X(1.9), -5.0)], .02, .34, P, -.02, **w); slab(p, [(X(2.1), -5.03), (X(6.2), -5.08), (X(6.1), -5.75), (X(2.1), -5.9)], .0, .16, P2, -.02, bevel=.012)
        slab(p, [(s*.9, 6.2), (s*1.15, 4.6), (s*2.3, 2.2), (s*1.6, 2.0), (s*.9, 3)], .1, .1, P, bevel=.015)
        # bordo d'attacco mobile, bande di giunzione e rivetti dell'ala
        slab(p, [(X(2.62), .98), (X(9.62), -3.52), (X(9.55), -3.78), (X(2.55), .7)], .02, .26, P2, -.02, bevel=.01)
        for f in (.25, .5, .75): x = 1.9+f*8; a0 = 2.4-(x-1.9)*.75; y = .2-.02*(x-1.9)*kx-.13*f; p.bolts([(X(x), y-.03, a0-.6-i*.28) for i in range(int((a0-.6+4.8)/.28))], (0, 1, 0), mat=D, r=.012, h=.008)
        p.turn((X(10.0), -.12, -2.9), (X(10.0), -.12, -5.9), [(0, .02), (.12, .06), (1, .06)], D, 10); missile(p, X(10.0), -.24, -4.3, 2.9, .065)
        for x, z in ((4.2, -2.2), (6.9, -3.2)): p.loft([(z+.95, -.16), (z+.7, -.5), (z-.8, -.5), (z-1.05, -.12)], [(X(x)-.05, .97), (X(x), 1), (X(x)+.05, .97)], P2, bevel=.008); missile(p, X(x), -.66, z+.15, 3.6, .09)
        # derive, con il timone in tinta scura
        f = [(-3.9, .2), (-6.3, 2.5), (-7.6, 2.62), (-7.95, 2.55), (-7.62, .1)]; fin(p, f, s*1.75, .18, P, .16*s, bevel=.015, groove=1.); fin(p, [(-7.66, .3), (-8.0, 2.4), (-8.5, 2.25), (-8.36, .35)], s*1.79, .09, P2, .16*s, bevel=.01); p.box((s*2.13, 2.62, -7.2), (.09, .14, 1.0), D, bevel=.02)
        p.text('07', (s*(1.95+.13), 1.25, -6.7), .55, ry=s*math.pi/2); p.box((X(10.02), -.05, -3.5), (.05, .05, .3), W if s > 0 else G, bevel=0); p.text('MS-31', (s*.86, .12, 4.9), .2, ry=s*math.pi/2) if 0 else None
        # portelli del vano carrello e pannelli d'ispezione
        for z, l in ((-2.2, 1.7), (.4, 1.2)): p.box((s*1.45, -1.345, z), (.8, .025, l), P2, bevel=.008); p.bolts([(s*1.45+a, -1.355, z+b) for a in (-.36, .36) for b in (-l*.42, 0, l*.42)], (0, -1, 0), mat=D, r=.014, h=.008)
        a = Piece('caccia-alettone-'+('p' if s > 0 else 'n')); slab(a, [(X(6.4), -.02), (X(9.6), -.06), (X(9.5), -.46), (X(6.35), -.66)], -.07, .12, P2, -.02, bevel=.01)
        e = Piece('caccia-piano-'+('p' if s > 0 else 'n')); slab(e, [(s*2.0, 1.5), (s*4.7, -.5), (s*4.8, -1.25), (s*4.45, -1.6), (s*1.95, -.95)], 0, .2, P, -.02, bevel=.02, groove=1.); e.cyl((s*1.5, 0, 0), (s*2.05, 0, 0), .11, D, 14)
    for z in (-1.8, -.4): p.box((0, -.86, z), (.7, .05, .6), P2, bevel=.01)
    t = Piece('tettuccio'); arc = [(6.72, .02, .5), (6.45, .34, .82), (6.0, .43, 1.08), (5.3, .47, 1.27), (4.6, .47, 1.3), (4.0, .42, 1.18)]
    def bow(z, w, y, k=1.): return [(w*k*math.cos(a), .74+(y-.74)*k*math.sin(a), z) if y > .74 else (w*k*math.cos(a), .72+.02*math.sin(a), z) for a in (math.pi*i/14 for i in range(15))]
    bm = bmesh.new(); rows = [[bm.verts.new(C(*q)) for q in bow(*a)] for a in arc]
    for a, c in zip(rows, rows[1:]):
        for i in range(14): bm.faces.new((a[i], a[i+1], c[i+1], c[i]))
    t.add(bm, G, bevel=0)
    for z, wd, y in ((6.0, .43, 1.08), (4.02, .42, 1.18)): b = bow(z, wd, y, 1.01); [p.cyl(q, r, .022, D, 8, .0005) for q, r in zip(b, b[1:])]
    g = Piece('caccia-scaletta')  # agganciata al bordo dell'abitacolo, sfilata solo per salire e scendere
    top, foot = (.82, .5), (1.12, -2.5)
    for z in (5.06, 5.44): g.cyl((*top, z), (*foot, z), .022, K, 10); g.hose([(.82, .5, z), (.8, .66, z), (.62, .68, z), (.58, .56, z)], .02, K, 8, 8, False); g.cyl((1.12, -2.5, z), (1.13, -2.55, z), .035, R, 10)
    for i in range(10): t_ = .06+i*.1; x, y = top[0]+(foot[0]-top[0])*t_, top[1]+(foot[1]-top[1])*t_; g.cyl((x, y, 5.06), (x, y, 5.44), .018, M, 10); g.box((x, y+.016, 5.25), (.05, .008, .34), D, bevel=0)
    for y, x in ((-.35, .9), (-1.6, 1.03)): g.cyl((x, y, 5.1), (.72 if y > -1 else x-.2, y-.02, 5.1), .014, M, 8); g.cyl((x, y, 5.4), (.72 if y > -1 else x-.2, y-.02, 5.4), .014, M, 8)
    g = Piece('caccia-carrello')  # abbassato; origine sulla pancia
    for x, z, r, y0 in ((0, 5.3, .33, -.8), (-1.45, -1.9, .45, -1.3), (1.45, -1.9, .45, -1.3)):
        s = 0 if x == 0 else (1 if x > 0 else -1); y = -2.55+r; X0 = x+s*.25; g.cyl((x, y0+.3, z), (X0, y+.45, z), .085, K, 16); g.cyl((X0, y+.5, z), (X0, y, z), .055, M, 14); g.cyl((X0-.16-s*.0, y, z), (X0+.16, y, z), .04, M, 12)
        g.hose([(x, y0+.1, z-.05), (X0, (y0+y)/2, z-.13), (X0, y+.1, z-.06)], .014, R, 8, 6, False); g.piston((x, y0+.2, z+.7), (X0, y+.55, z+.05), .035); g.box((X0, y+.36, z-.12), (.06, .22, .12), M, bevel=.01)
        for d in ((-.13, .13) if s == 0 else (s*.17,)): g.turn((X0+d-.09, y, z), (X0+d+.09, y, z), [(0, r*.62), (.1, r*.9), (.25, r), (.75, r), (.9, r*.9), (1, r*.62), (.85, r*.55), (.85, .02)], R, 28); g.turn((X0+d-.07, y, z), (X0+d+.075, y, z), [(0, r*.55), (1, r*.55), (.8, r*.3), (1, r*.2)], K, 20)
        if s: g.box((x+s*.42, y0-.32, z), (.03, .75, 1.2), P2, rz=s*.12, bevel=.01)
        else: g.box((.34, y0-.2, z), (.03, .5, 1.1), P2, rz=.1, bevel=.01); lamp(g, (0, y+.62, z+.14), .06)

SEAM = {'caccia': (1.55, .95, .3)}  # fughe dell'aereo: lamiere grandi, appena segnate
LOOK = {
    'auto': dict(over={'paint': ((.118, .112, .075), .72, 0, .7), 'paint2': ((.082, .08, .058), .74, 0, .7), 'mark': ((.5, .49, .44), .6, 0, .6), 'glass': ((.02, .028, .028), .06, .3, 0)}, camo=((.055, .062, .038), (.05, .038, .025))),
    'carro': dict(over={'paint': ((.095, .1, .062), .74, 0, .8), 'paint2': ((.066, .07, .046), .76, 0, .8), 'mark': ((.45, .44, .4), .6, 0, .7), 'glass': ((.01, .02, .02), .05, .5, 0)}, camo=((.045, .05, .03), (.05, .037, .024))),
    'caccia': dict(over={'paint': ((.205, .222, .238), .52, .1, .25), 'paint2': ((.145, .16, .174), .54, .1, .3), 'mark': ((.52, .53, .53), .5, 0, .4), 'metal': ((.23, .215, .2), .36, .95, .2), 'glass': ((.015, .022, .025), .04, .4, 0)}, camo=()),
}
#: pezzi da vestire con portelli e griglie: area minima della faccia, quota di facce
DRESS = {'carro': [('torre', .1, .5), ('carro', .16, .4)], 'auto': [], 'caccia': []}

def assemble(objs, what):
    """Il mezzo montato, per la foto e per il modello da lontano: [(oggetto, posizione, specchiato)]."""
    out = []
    if what == 'auto':
        out = [('auto', (0, 0, 0), 1), ('auto-vetri', (0, 0, 0), 1), ('auto-volante', (.46, 1.29, .47), 1), ('auto-porta', (0, 0, 0), 1), ('auto-porta-vetro', (0, 0, 0), 1), ('auto-arma', (0, 2.42, -.35), 1)] + [('auto-ruota', (s*.9, .5, z), s) for s in SIDES for z in (-1.62, 1.62)]
    elif what == 'carro':
        out = [('carro', (0, 0, 0), 1), ('torre', (0, 1.66, -.1), 1), ('carro-portello', (0, 1.66, -.1), 1), ('cannone', (0, 2.06, 1.55), 1)]
        for s in SIDES: out += [('carro-ruota', (s*TRACK['x'], y, z), s) for z, y, r in TRACK['road']] + [('carro-motrice', (s*TRACK['x'], TRACK[k][1], TRACK[k][0]), s) for k in ('drive', 'idle')]
    else: out = [(n, {'caccia-carrello': (0, 0, 0), 'caccia-alettone-p': (0, 0, -5.08), 'caccia-alettone-n': (0, 0, -5.08), 'caccia-piano-p': (0, -.45, -7.9), 'caccia-piano-n': (0, -.45, -7.9)}.get(n, (0, 0, 0)), 1) for n in objs]
    made = []
    for n, at, s in out:
        o = objs[n].copy(); o.data = objs[n].data.copy(); bpy.context.collection.objects.link(o); m = Matrix.Translation(C(*at)) @ (Matrix.Rotation(math.pi, 4, 'Z') if s < 0 else Matrix()); o.data.transform(m); o.location = (0, 0, 0); made.append(o)
    if what == 'carro':
        for at, ang in path(TRACK):
            for s in SIDES: o = objs['carro-maglia'].copy(); o.data = objs['carro-maglia'].data.copy(); bpy.context.collection.objects.link(o); o.data.transform(Matrix.Translation(C(s*TRACK['x'], at.y, at.x)) @ Matrix.Rotation(ang, 4, 'X')); made.append(o)
    return made
def path(t, step=.165):
    """Il cingolo: punti (z, y) e pendenza di ogni maglia. La stessa curva la ricalcola `carro.ts` per farlo scorrere."""
    (z0, y0, r0), (z1, y1, r1) = t['drive'], t['idle']; th = .05; a, b = [], t['road']; g = b[0][1]-b[0][2]-th; pts = []
    arc = lambda z, y, r, u, v: [Vector((z+r*math.cos(u+(v-u)*i/10), y+r*math.sin(u+(v-u)*i/10))) for i in range(11)]
    pts = [Vector((b[0][0], g)), Vector((b[-1][0], g))]+arc(z1, y1, r1+th, -math.pi*.32, math.pi/2)+arc(z0, y0, r0+th, math.pi/2, math.pi*1.32)
    ln = [(pts[(i+1) % len(pts)]-pts[i]).length for i in range(len(pts))]; n = round(sum(ln)/step); out = []; i = pos = 0
    for k in range(n):
        s = sum(ln)*k/n
        while s > pos+ln[i]: pos += ln[i]; i += 1
        u, v = pts[i], pts[(i+1) % len(pts)]; d = (v-u).normalized(); out.append((u.lerp(v, (s-pos)/max(ln[i], 1e-6)), math.atan2(d.y, d.x)))
    return out

if __name__ == '__main__':
    out, what, *rest = sys.argv[sys.argv.index('--')+1:]; os.makedirs(out, exist_ok=True); fn = {'auto': auto, 'carro': carro, 'caccia': caccia}[what]
    tempra.SEAM = SEAM.get(what, tempra.SEAM); objs = tempra.build([fn], LOOK[what]['over'], LOOK[what]['camo'], lambda q: [dettagli.dress(q[n], a, k) for n, a, k in DRESS[what]])
    tris = 0
    for o in objs.values(): o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles); print('TRI', o.name, len(o.data.loop_triangles))
    print('TRIANGOLI', tris)
    if rest and rest[0] == 'foto':
        made = assemble(objs, what)
        for o in objs.values(): o.hide_render = True
        d = {'auto': 7.5, 'carro': 13, 'caccia': 26}[what]; ty = {'auto': 1.1, 'carro': 1.2, 'caccia': 0}[what]
        for o in made: o.location.z = 2.55 if what == 'caccia' else 0
        studio.studio((1500, 950), 24)
        for l in [x for x in bpy.data.objects if x.type == 'LIGHT']: k = d/8; l.location *= k; l.data.energy *= k*k*1.6; l.data.size *= k
        bpy.data.objects['Plane'].scale = (9, 9, 1); views = [(35, 14), (215, 24), (90, 6)] if len(rest) < 2 else [tuple(float(v) for v in rest[1].split(','))]
        for i, v in enumerate(views): t = v[3:6] or (0, 0, ty+(2.3 if what == 'caccia' else 0)); studio.shot(os.path.join(out, f'{what}{i}.png'), v[0], v[1], (v[2:3] or [d])[0], t, 50)
        sys.exit()
    import cuoci
    cuoci.bake(list(objs.values()), out, what); extra = []
    if what != 'auto':  # da lontano: tutto in un pezzo, pochi triangoli, la stessa pelle
        made = [o for o in assemble(objs, what) if not o.name.startswith(('caccia-carrello', 'caccia-scaletta'))]; cuoci.select(made); bpy.ops.object.join(); far = bpy.context.view_layer.objects.active; far.name = what+'-lontano'; far.data.calc_loop_triangles()
        d = far.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, 14000/len(far.data.loop_triangles)); bpy.ops.object.modifier_apply(modifier='d'); far.data.calc_loop_triangles(); print('LONTANO', len(far.data.loop_triangles)); extra = [far]
    cuoci.export(list(objs.values())+extra, os.path.join(out, what+'.glb'))
