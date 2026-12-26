"""La base fuori dal capannone: edifici, navette, piazzale, valle e montagne, con la luce del sole cotta da Cycles.
Escono base.glb (nodi: edifici, guscio, tetto, radar, piazzale, terreno) e tre texture con colore e luce insieme.
blender -b --factory-startup -P base.py -- <cartella glb> <cartella texture> [modelli|dettaglio|piazzale|terreno|edifici|tutto] [scala 0-1 della qualità]"""
import bpy, bmesh, math, os, random, sys, time, numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, trame
from tempra import C
from veicoli import Lean

# Misure del capannone: le stesse di hangarShell.ts. Posizioni della base: le stesse di StationExterior.tsx.
HW, BACK, FRONT, HEIGHT, DOOR, DOOR_H = 32, -24, 56, 17, 8, 13
PAD, SIDES, TOWER, ARENA, PLANT, TWINS = (0, -78), ((-52, -112), (52, -112)), (-74, -150), (96, -176), (-168, -66), (-112, 112)
RAIL = dict(x=150, near=80, far=-240, y=9); RADIUS, MID = 300, -80
SUN = Vector((18, 34, 24)).normalized()
PIAZZALE = (-160, 160, -250, 70); VALLE = 800  # riquadro del piazzale (x, z) e metà lato della trama del terreno, centrata sulla base
PANEL, DARK, FRAME, TEAL, ORANGE, GLASS, STEEL, SOLAR, LAMP, CONC, ROOF, BLACK, RED = range(13)
TAU = math.tau
rnd = random.Random(7)

class Pezzo(Lean):
    """Spigoli vivi: sono edifici visti da cento metri."""
    def box(s, c, d, mat, bevel=0, **k): super().box(c, d, mat, bevel=bevel, **k)
    def rod(s, a, b, r, mat, seg=6): s.turn(a, b, [(0, r), (1, r)], mat, seg)
    def put(s, x, z, yaw=0, k=1, y=0): s.bm.transform(Matrix.Translation(C(x, y, z)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(k, 4)); return s
    def truss(s, a, b, w, mat=FRAME, step=2.5, r=.09, leg=.16):
        """Traliccio a sezione quadrata fra due punti, con le diagonali."""
        a, b = Vector(a), Vector(b); ax = (b - a).normalized(); u = ax.cross(Vector((0, 0, 1)) if abs(ax.z) < .9 else Vector((1, 0, 0))).normalized(); v = ax.cross(u); n = max(1, round((b - a).length / step)); q = [(u + v) * w / 2, (v - u) * w / 2, (-u - v) * w / 2, (u - v) * w / 2]
        for o in q: s.rod(a + o, b + o, leg, mat, 4)
        for i in range(n):
            p, t = a.lerp(b, i / n), a.lerp(b, (i + 1) / n)
            for k in range(4): s.rod(p + q[k], (t + q[(k + 1) % 4]) if (i + k) % 2 else (t + q[k - 1]), r, mat, 3)
    def rail(s, pts, h=1.1, mat=FRAME):
        for a, b in zip(pts, pts[1:]):
            a, b = Vector(a), Vector(b); n = max(1, round((b - a).length / 2.4))
            for y in (h, h * .55): s.rod(a + Vector((0, y, 0)), b + Vector((0, y, 0)), .05, mat, 3)
            for i in range(n + 1): p = a.lerp(b, i / n); s.rod(p, p + Vector((0, h, 0)), .05, mat, 3)
    def ladder(s, x, z, y0, y1, mat=FRAME, yaw=0):
        c, n = math.cos(yaw), math.sin(yaw)
        for k in (-.3, .3): s.rod((x + k * c, y0, z - k * n), (x + k * c, y1, z - k * n), .05, mat, 3)
        for i in range(int((y1 - y0) / .7)): y = y0 + .4 + i * .7; s.rod((x - .3 * c, y, z + .3 * n), (x + .3 * c, y, z - .3 * n), .035, mat, 3)

def section(z, w, lo, hi, cut=.3):
    """Sezione di fusoliera a otto lati, con gli spigoli smussati."""
    c = min(w, (hi - lo) / 2) * cut * 2 * .5; return [(w - c, lo, z), (w, lo + c, z), (w, hi - c, z), (w - c * 1.5, hi, z), (-w + c * 1.5, hi, z), (-w, hi - c, z), (-w, lo + c, z), (-w + c, lo, z)]

def dropship(p):
    p.rings([section(z, w, lo, hi, .42) for z, w, lo, hi in ((-8, 2.2, 3.4, 6.0), (-7.2, 2.7, 2.7, 6.4), (-2, 2.8, 2.5, 6.6), (5, 2.75, 2.5, 6.3), (8, 2.4, 2.6, 6.0), (10.4, 1.7, 2.9, 5.0), (11.7, .8, 3.4, 4.3))], PANEL, bevel=.05)
    p.rings([section(z, w, lo, hi, .3) for z, w, lo, hi in ((7.0, 1.7, 5.6, 6.35), (8.3, 1.75, 5.0, 6.15), (10.1, 1.35, 4.4, 5.12), (10.7, 1.0, 4.2, 4.75))], GLASS)
    p.rings([section(z, w, 2.2, 2.75, .3) for z, w in ((-6.6, 2.1), (6.4, 2.1))], DARK)
    for x in (-1, 1):
        p.box((x * 2.82, 5.2, -1), (.08, .45, 12), TEAL); p.box((x * 2.84, 4.1, 3), (.1, 1.7, 1.5), DARK); p.box((x * 2.86, 4.1, 3), (.1, 1.3, 1.1), PANEL); p.box((x * 2.84, 3.4, -3.6), (.1, .5, 3.4), ORANGE)
        for k in range(4): p.box((x * 2.83, 4.9, -5.2 + k * 1.6), (.08, .5, .7), GLASS)
        # Ala corta con le due gondole orientabili alle estremità.
        p.rings([[(x * q, 4.7 + t, z) for z, t in ((-4.6 + e, 0), (-3.4 + e, .32), (-1 + e, .26), (.4 - e * .5, .05), (-1 + e, -.18), (-3.4 + e, -.16))] for q, e in ((2.4, 0), (5.2, .5), (7.4, .9))], DARK, bevel=0)
        for z in (-3.6, .6):
            p.turn((x * 7.4, 6.4, z), (x * 7.4, 2.9, z), [(0, .95), (.03, 1.25), (.2, 1.38), (.62, 1.32), (.8, 1.05), (.98, .9), (1, .78), (.9, .7)], FRAME, 18); p.turn((x * 7.4, 6.5, z), (x * 7.4, 6.2, z), [(0, .35), (.5, .5), (1, .9)], BLACK, 12)
            p.turn((x * 7.4, 5.75, z), (x * 7.4, 5.45, z), [(0, 1.39), (.5, 1.42), (1, 1.39)], ORANGE, 18)
        p.box((x * 7.4, 4.8, -1.5), (.9, .8, 3), PANEL)
        p.rings([[(x * (1.5 + (y - 6) * .35), y, z) for z in zz] + [(x * (1.5 + (y - 6) * .35) + x * .22, y, z) for z in reversed(zz)] for y, zz in ((6, (-8, -4.6)), (9.4, (-9, -7.2)))], PANEL); p.box((x * 2.75, 9.35, -8.1), (.34, .5, 1.9), TEAL)
        for z in (-4.6, 5.2):
            p.rod((x * 1.9, 2.7, z), (x * 2.6, .4, z * 1.02), .2, FRAME, 8); p.rod((x * 1.2, 2.6, z), (x * 2.55, .7, z * 1.02), .1, STEEL, 6); p.box((x * 2.6, .2, z * 1.02), (1, .4, 1.5), DARK)
    p.box((0, 1.35, -9.9), (3.9, .22, 5.6), DARK, rx=-.42); p.box((0, 6.75, -1), (1.6, .35, 5), DARK); p.turn((0, 6.8, 3), (0, 7.5, 3), [(0, .5), (.4, .5), (1, .1)], PANEL, 10); p.rod((.6, 6.4, 5), (.6, 8.2, 4.6), .05, FRAME, 4)
    for k in range(5): p.box((0, 6.93, -3 + k), (1.3, .12, .3), BLACK)

def tower(p):
    p.turn((0, 0, 0), (0, 41, 0), [(0, 6.4), (.03, 6.2), (.05, 5), (.3, 3.9), (.75, 3.3), (1, 3.5)], PANEL, 28)
    for k in range(6): a = TAU * k / 6; p.rings([[(math.cos(a + d) * r, y, math.sin(a + d) * r) for d, r in ((-w, r0 - .3), (-w, r0 + .35), (w, r0 + .35), (w, r0 - .3))] for y, r0, w in ((1.5, 5.1, .06), (12.3, 3.95, .08), (30.7, 3.35, .09), (40.5, 3.5, .09))], DARK if k % 2 else TEAL)
    for y in (9, 16, 23, 30, 36): p.turn((0, y, 0), (0, y + .5, 0), [(0, 4.3 - y * .012), (1, 4.3 - y * .012)], FRAME, 28)
    for y in range(4, 38, 5): p.box((0, y + 1, 4.15 - y * .02), (1, 1.6, .7), GLASS)
    p.turn((0, 40.6, 0), (0, 44.2, 0), [(0, 3.6), (.5, 7.2), (.8, 9.6), (1, 9.9)], DARK, 32); p.turn((0, 44.2, 0), (0, 48.8, 0), [(0, 9.1), (1, 10.2)], GLASS, 32); p.turn((0, 48.8, 0), (0, 51.2, 0), [(0, 10.9), (.25, 11), (.5, 10), (1, 6)], PANEL, 32); p.turn((0, 51.2, 0), (0, 53.4, 0), [(0, 4.2), (.8, 4), (1, 3.2)], DARK, 20)
    ring = [(math.cos(TAU * k / 24) * 10.6, 44.2, math.sin(TAU * k / 24) * 10.6) for k in range(25)]; p.turn((0, 44, 0), (0, 44.25, 0), [(0, 10.8), (1, 10.8)], FRAME, 32); p.rail(ring, 1)
    for k in range(24): a = TAU * k / 24; p.rod((math.cos(a) * 9.2, 44.2, math.sin(a) * 9.2), (math.cos(a) * 10.3, 48.8, math.sin(a) * 10.3), .13, FRAME, 4)
    p.truss((2, 52.5, 0), (2, 59, 0), .7, STEEL, 1.4, .05, .07); p.rod((2, 58, 0), (2, 62, 0), .1, RED, 5); p.rod((-2, 53, 1), (-2, 58.1, 1), .32, STEEL, 8); p.turn((-1.6, 54.4, -2.4), (-3.4, 55.4, -4), [(0, .3), (.4, 1.2), (1, 1.6), (.8, 1.2)], PANEL, 16)
    # Edificio dei servizi ai piedi, con il corpo scale e gli impianti sul tetto.
    p.box((10, 3.5, 14), (26, 7, 14), PANEL); p.box((10, 7.3, 14), (26.8, .7, 14.8), DARK); p.box((3, 9.2, 13), (7, 3.4, 8), PANEL); p.box((3, 11.1, 13), (7.5, .4, 8.5), DARK)
    for y in (2.4, 5.2): p.box((10, y, 21.05), (23, 1.2, .16), GLASS); p.box((23.05, y, 14), (.16, 1.2, 11), GLASS); [p.box((-1 + k * 2.3, y, 21.12), (.16, 1.5, .14), FRAME) for k in range(11)]
    for k in range(4): p.box((11 + k * 3.2, 8.3, 11 + k % 2 * 4), (2.1, 1.3, 2.4), STEEL); p.turn((11 + k * 3.2, 8.95, 11 + k % 2 * 4), (11 + k * 3.2, 9.15, 11 + k % 2 * 4), [(0, .8), (1, .8)], BLACK, 12)
    p.box((10, 1.5, 21.4), (3, 3, .8), DARK); p.box((10, 3.2, 22.4), (4.4, .25, 3), TEAL)

def radar(p):
    """Antenna a graticcio curvo: gira attorno all'origine."""
    n = 14; pts = [(math.sin((k / n - .5) * 1.5) * 4.9, (1 - math.cos((k / n - .5) * 1.5)) * 4.9) for k in range(n + 1)]
    for y in (-1.1, -.55, 0, .55, 1.1):
        for (a, b), (c, d) in zip(pts, pts[1:]): p.box(((a + c) / 2, y, (b + d) / 2 - .5), (math.dist((a, b), (c, d)) + .05, .16, .12), PANEL, ry=-math.atan2(d - b, c - a))
    for a, b in pts[::2]: p.rod((a, -1.25, b - .5), (a, 1.25, b - .5), .07, DARK, 4)
    p.box((0, -.1, -.75), (1.2, 1.3, .7), DARK); p.rod((0, -.6, -.2), (0, -.2, 3), .08, FRAME, 5); p.box((0, -.1, 3.1), (1.5, .5, .4), ORANGE)

def solar(p, x0, x1, z0, z1, y, slope=lambda x: 0):
    for i in range(int((x1 - x0) / 4.4)):
        for j in range(int((z1 - z0) / 3.4)):
            x, z = x0 + 2.2 + i * 4.4, z0 + 1.7 + j * 3.4; p.box((x, y + slope(x) + .55, z), (4, .1, 2.5), SOLAR, rx=.25); p.box((x, y + slope(x) + .25, z - 1), (3.6, .5, .08), STEEL)

def vault(p, x, z0, z1, half, y, rise, mat=ROOF, seg=12):
    """Tetto a botte ribassata, con le nervature."""
    arc = [(x + half * math.sin((k / seg - .5) * 2 * 1.05) / math.sin(1.05), y + rise * (math.cos((k / seg - .5) * 2 * 1.05) - math.cos(1.05)) / (1 - math.cos(1.05))) for k in range(seg + 1)]
    p.rings([[(a, b, z) for a, b in arc] + [(x + half, y - .5, z), (x - half, y - .5, z)] for z in (z0, z1)], mat)
    n = max(2, round((z1 - z0) / 8))
    for i in range(n + 1):
        z = z0 + .3 + (z1 - z0 - .6) * i / n
        for (a, b), (c, d) in zip(arc, arc[1:]): p.box(((a + c) / 2, (b + d) / 2 + .06, z), (math.dist((a, b), (c, d)) + .1, .26, .5), DARK, rz=math.atan2(d - b, c - a))
    return lambda q: np.interp(q, [a for a, _ in arc], [b for _, b in arc]) - y

def twin(p, number):
    p.box((0, 8.5, 0), (52, 17, 60), PANEL); p.box((0, .7, 0), (52.8, 1.4, 60.8), CONC); f = vault(p, 0, -31, 31, 27, 17.4, 5.2)
    solar(p, -20, -4, -27, 27, 17.4, f); solar(p, 4, 20, -27, 27, 17.4, f)
    for z in range(-24, 25, 8): p.box((0, 17.4 + f(0) + .7, z), (3, 1.4, 4), STEEL); p.box((0, 17.4 + f(0) + 1.5, z), (3.4, .2, 4.4), DARK)
    for s in (-1, 1):
        for z in range(-28, 29, 8): p.box((s * 26.4, 8.6, z), (1, 17.2, .9), DARK); p.rings([[(s * 26, y, z - .45), (s * (26 + w), y, z - .45), (s * (26 + w), y, z + .45), (s * 26, y, z + .45)] for y, w in ((0, 2.6), (9, .9))], CONC)
        p.box((s * 26.12, 13.4, 0), (.2, 1.6, 54), GLASS); p.box((s * 26.2, 15.6, 0), (.3, 1.2, 60.4), TEAL); p.box((0, 15.6, s * 30.2), (52.4, 1.2, .3), TEAL)
        p.box((s * 12.4, 7.6, 30.6), (1.6, 15.2, 1.2), ORANGE); [p.box((s * 12.4, 1 + k * 2, 31.22), (1.64, .7, .06), BLACK, rz=.5) for k in range(7)]
        p.box((s * 20, 1.6, 30.2), (2, 3.2, .4), DARK); p.box((s * 20, 6, 30.12), (6, 1.8, .16), GLASS); p.box((s * 9, 12, 30.75), (1, .5, .5), LAMP)
        # Torri di servizio dei mech davanti al portone.
        p.truss((s * 18, 0, 38), (s * 18, 14, 38), 1.6, FRAME, 2, .07, .12)
        for y in (9, 13): p.box((s * 18, y, 38), (4.4, .2, 4.4), STEEL); p.rail([(s * 18 - 2.2, y, 35.8), (s * 18 + 2.2, y, 35.8), (s * 18 + 2.2, y, 40.2), (s * 18 - 2.2, y, 40.2), (s * 18 - 2.2, y, 35.8)], 1, ORANGE)
        p.hose([(s * 18, 13.6, 38), (s * 15.5, 13, 38), (s * 14, 10.6, 38)], .13, BLACK, 8, 5, False)
    p.box((0, 7.2, 30.1), (23.4, 14.4, .5), FRAME)
    for k in range(8): p.box((-10.2 + k * 2.91, 7, 30.45), (2.7, 13.8, .3), PANEL if k % 2 else ROOF); p.box((-10.2 + k * 2.91, 7, 30.62), (.18, 13.8, .1), STEEL); p.box((-10.2 + k * 2.91, 10.6, 30.62), (1.7, 1, .06), GLASS)
    p.box((0, 14.9, 30.8), (25, .9, 1.6), DARK); p.text(str(number), (-19, 11.2, 30.1), 5, mat=BLACK); p.text(str(number), (19, 11.2, 30.1), 5, mat=BLACK)
    p.box((8, 2.2, -31.5), (14, 4.4, 3), CONC); [p.turn((4 + k * 4, 4.4, -31.5), (4 + k * 4, 6.4, -31.5), [(0, .7), (.8, .7), (.8, 1), (1, .3)], STEEL, 12) for k in range(3)]

def gantry(p):
    for x in (-8, 8):
        for z in (-6, 6): p.truss((x, 0, z), (x, 21, z), 1.5, ORANGE, 2.2, .08, .15); p.box((x, .4, z), (2.8, .8, 2.8), CONC)
        p.truss((x, 21.6, -7.5), (x, 21.6, 7.5), 1.3, ORANGE, 1.6, .07, .13)
        for y in (7, 14): p.rod((x, y, -6), (x, y, 6), .18, ORANGE, 5); p.rod((x, y - 6, -5.3), (x, y, 5.3), .1, FRAME, 4)
    for z in (-1.2, 1.2): p.truss((-9.5, 23, z), (9.5, 23, z), 1.1, ORANGE, 1.6, .06, .12)
    p.box((-2, 22.9, 0), (2.8, 1.3, 3.6), DARK); p.box((-4.4, 22, 0), (1.8, 2, 1.8), GLASS); p.rod((-2, 22, .3), (-2, 13, .3), .06, BLACK, 4); p.rod((-2, 22, -.3), (-2, 13, -.3), .06, BLACK, 4); p.box((-2, 12.6, 0), (.8, 1, 1.2), ORANGE); p.ladder(8.95, 6, .8, 21, FRAME, TAU / 4)
    p.box((7, 1, 9.5), (3, 2, 2), TEAL); p.box((-7, .8, 9.6), (2.4, 1.6, 1.4), STEEL)

def arena(p):
    n = 28
    for k in range(2, n):
        a = TAU * k / n; q = (math.cos(a), math.sin(a)); at = lambda r, y=0, t=0: (q[0] * r - q[1] * t, y, q[1] * r + q[0] * t); yaw = -a + math.pi / 2
        p.box(at(46, 4), (10.5, 8, 1.6), CONC if k % 2 else PANEL, ry=yaw); p.box(at(46, 8.3), (10.7, .5, 2.6), ORANGE, ry=yaw); p.box(at(44.95, 2.4), (9.4, 3, .3), DARK, ry=yaw)
        for t in (-4.4, 0, 4.4): p.rings([[at(46.7, y, t - .35), at(46.7 + w, y, t - .35), at(46.7 + w, y, t + .35), at(46.7, y, t + .35)] for y, w in ((0, 2.6), (7.6, .4))], CONC)
        p.rail([at(47.2, 8.5, -5.2), at(47.2, 8.5, 5.2)], 1)
        if k % 4 == 0: p.rod(at(48.5), at(48.5, 17), .22, STEEL, 6); p.box(at(48.1, 17.2), (3.4, 1.2, .7), FRAME, ry=yaw); p.box(at(47.7, 17.1), (3, .9, .1), LAMP, ry=yaw)
    r = random.Random(4)
    for k in range(11):
        a, d, w, h, yaw = r.random() * TAU, 8 + r.random() * 30, 4 + r.random() * 4, 2.4 + r.random() * 2, r.random() * 3
        c = (math.cos(a) * d, math.sin(a) * d); p.box((c[0], h / 2, c[1]), (w, h, 1.4), CONC if k % 3 else FRAME, ry=yaw); p.box((c[0], .3, c[1]), (w + .8, .6, 2.6), CONC, ry=yaw)
        if k % 3 == 0: p.box((c[0], h + .6, c[1]), (.9, 1.6, .2), ORANGE, ry=yaw)
    p.box((-30, 2.8, 44), (18, 5.6, 8), CONC); p.box((-30, 5.9, 44), (19, .7, 9), DARK); p.box((-30, 4, 48.05), (15, 1, .2), GLASS); p.box((-36, 1.5, 48.1), (2, 3, .3), DARK)
    # Tribuna coperta a gradoni, verso la base.
    p.box((8, 2.5, 58), (40, 5, 10), CONC); [p.box((8, 5.4 + k * .9, 54.5 + k * 1.5), (39, .9, 1.5), PANEL if k % 2 else TEAL) for k in range(5)]; p.box((8, 7, 63), (40, 8, .5), PANEL); p.box((8, 11.4, 57.6), (43, .45, 13), ROOF, rx=.1)
    for x in range(-11, 28, 6): p.rod((x, 5, 53.4), (x, 11.9, 53), .16, FRAME, 6)
    p.box((8, 6.4, 52.95), (40, 1, .12), GLASS)

def hyperboloid(p, x, z, h, r, top, mat=CONC, seg=36):
    """Torre di raffreddamento cava, sulle gambe incrociate."""
    ys = [i / 12 for i in range(13)]; f = lambda t: r * math.sqrt(1 + ((t - .74) / .56) ** 2) * top; outer = [(t, f(t)) for t in ys]; leg = h * .07
    p.turn((x, leg, z), (x, h, z), outer + [(1, f(1) - r * .06)] + [(t, f(t) - r * .06) for t in reversed(ys[3:-1])], mat, seg); p.turn((x, h * .985, z), (x, h * 1.005, z), [(0, f(1) + r * .03), (1, f(1) + r * .03), (1, f(1) - r * .06)], mat, seg)
    for k in range(seg // 2):
        for d in (-1, 1): a, b = TAU * k / (seg // 2), TAU * (k + d * .5) / (seg // 2); p.rod((x + math.cos(a) * f(0) * 1.05, 0, z + math.sin(a) * f(0) * 1.05), (x + math.cos(b) * f(0) * .99, leg * 1.1, z + math.sin(b) * f(0) * .99), r * .035, mat, 4)

def plant(p):
    p.turn((0, 0, 0), (0, 6, 0), [(0, 21.4), (.2, 20.6), (1, 20.4)], CONC, 36); p.turn((0, 6, 0), (0, 26, 0), [(math.sin(a), 20 * math.cos(a)) for a in [TAU / 4 * k / 12 for k in range(12)]] + [(1, .6)], PANEL, 36); p.turn((0, 5.7, 0), (0, 7.1, 0), [(0, 20.7), (1, 20.7)], TEAL, 36)
    for k in range(12):
        a = TAU * k / 12; pts = [(math.cos(a) * 20.15 * math.cos(b), 6 + 20.15 * math.sin(b), math.sin(a) * 20.15 * math.cos(b)) for b in [TAU / 4 * j / 8 for j in range(8)]]
        for u, v in zip(pts, pts[1:]): p.rod(u, v, .28, DARK, 4)
        p.box((math.cos(a) * 21, 3, math.sin(a) * 21), (1.6, 6, 1.6), CONC, ry=-a)
    p.turn((0, 25.6, 0), (0, 28.4, 0), [(0, 2.4), (.7, 2.4), (1, 1.6)], DARK, 16); p.rod((0, 28, 0), (0, 33, 0), .16, RED, 5)
    for dz in (-38, 38):
        hyperboloid(p, -10, dz, 36, 8.6, 1)
        for o in (-1.4, 1.4): p.hose([(o, 4, dz * .42), (o - 1, 4, dz * .6), (-10 + o, 3, dz * .78)], .9, STEEL, 8, 10, False)
    p.box((30, 5, 0), (24, 10, 18), PANEL); vault(p, 30, -9.4, 9.4, 12.4, 10.2, 2.2); p.box((30, 6.5, 9.06), (21, 2, .16), GLASS); p.box((42.06, 3, 0), (.2, 5.6, 7), DARK); p.box((30, 9.4, 0), (24.4, .8, 18.4), TEAL)
    for k in range(3): p.turn((22 + k * 6, 11.6, -4), (22 + k * 6, 17, -4), [(0, .9), (.9, .8), (1, .95)], STEEL, 12); p.turn((22 + k * 6, 0, 14.5), (22 + k * 6, 5.6, 14.5), [(0, 2.3), (.9, 2.3), (1, 1.6)], PANEL, 16); p.rod((22 + k * 6, 4.4, 14.5), (22 + k * 6, 6.4, 9), .3, STEEL, 6)
    # Trasformatori e linea elettrica verso la base.
    for k in range(3): p.box((40 + k * 5, 1.6, 27), (3, 3.2, 4), STEEL); [p.rod((39.2 + k * 5 + j * .8, 3.2, 27), (39.2 + k * 5 + j * .8, 4.9, 27), .16, ORANGE, 6) for j in range(3)]
    tops = []
    for k in range(4):
        x = 48 + k * 22; p.truss((x, 0, 30), (x, 22, 30), 1.8, STEEL, 2.6, .07, .12)
        for y, w in ((21, 5), (17, 6.5)): p.truss((x, y, 30 - w), (x, y, 30 + w), .7, STEEL, 1.6, .05, .08); tops.append((k, x, y, w))
    for k, x, y, w in tops:
        if k < 3:
            for s in (-1, 1): p.hose([(x, y - .6, 30 + s * w), (x + 11, y - 3.4, 30 + s * w), (x + 22, y - .6, 30 + s * w)], .06, BLACK, 8, 3, False)

def monorail(p):
    x, a, b, y = RAIL['x'], RAIL['near'], RAIL['far'], RAIL['y']; q = [(-x, a), (x, a), (x, b), (-x, b)]
    for (x0, z0), (x1, z1) in zip(q, q[1:] + q[:1]):
        L = math.hypot(x1 - x0, z1 - z0); yaw = math.atan2(x1 - x0, z1 - z0); mid = ((x0 + x1) / 2, (z0 + z1) / 2); p.box((mid[0], y, mid[1]), (1.5, 1.4, L + 1.5), CONC, ry=yaw); p.box((mid[0], y + .85, mid[1]), (.5, .5, L + .5), STEEL, ry=yaw)
        n = int(L / 24)
        for i in range(n + 1):
            t = i / n; u, v = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t; c, s = math.cos(yaw), math.sin(yaw)
            p.rings([[(u + c * i_ * w - s * j * .55, h, v - s * i_ * w - c * j * .55) for i_, j in ((1, 1), (1, -1), (-1, -1), (-1, 1))] for h, w in ((0, .8), (5.6, .6), (7.4, 1.5), (8.3, 1.6))], CONC); p.box((u, .3, v), (2.8, .6, 2.8), CONC, ry=yaw)
    # Stazione coperta, e il treno fermo al binario.
    p.box((-x, y - 1.6, -60), (12, .8, 30), CONC); vault(p, -x, -76, -44, 6.6, y + 4.6, 1.6, seg=8)
    for z in (-73, -60, -47):
        for s in (-1, 1): p.rod((-x + s * 5.4, 0, z), (-x + s * 5.4, y + 4.4, z), .3, FRAME, 8)
    for s in (-1, 1): p.rail([(-x + s * 5.8, y - 1.2, -75), (-x + s * 5.8, y - 1.2, -45)], 1.2)
    for k in range(3):
        z = -69 + k * 9.2; p.rings([[(u - x, h, w) for u, h, w in q] for q in [section(z + d, w, y + .3, y + h, .5) for d, w, h in (((-4.4, 1.0, 2.4), (-3, 1.35, 3.2), (4.3, 1.35, 3.2)) if k == 0 else ((-4.3, 1.35, 3.2), (4.3, 1.35, 3.2)) if k == 1 else ((-4.3, 1.35, 3.2), (3, 1.35, 3.2), (4.4, 1.0, 2.4)))]], PANEL)
        for s in (-1, 1): p.box((-x + s * 1.36, y + 2.1, z), (.06, .9, 7), GLASS); p.box((-x + s * 1.36, y + 1.1, z), (.06, .4, 8), TEAL)


def wall(p):
    n = 64
    for k in range(n):
        a = TAU * k / n; q = (math.cos(a), math.sin(a)); at = lambda r, y=0, t=0: (q[0] * r - q[1] * t, y, MID + q[1] * r + q[0] * t); yaw = -a + math.pi / 2
        p.rings([[at(RADIUS + i * w, y, j * 14.72) for i, j in ((1, 1), (1, -1), (-1, -1), (-1, 1))] for y, w in ((0, 2.1), (1.6, 1), (7, .55), (7.2, .9), (7.7, .9))], CONC)
        for t in (-9.8, -4.9, 0, 4.9, 9.8): p.box(at(RADIUS - .8, 3.6, t), (.7, 7, .9), CONC, ry=yaw)
        if k % 8 == 0:
            p.rings([[at(RADIUS + i * w, y, j * w) for i, j in ((1, 1), (1, -1), (-1, -1), (-1, 1))] for y, w in ((0, 3.4), (3, 2.7), (11, 2.4))], CONC); p.box(at(RADIUS, 12.4), (6, 2.4, 6), GLASS, ry=yaw); p.box(at(RADIUS, 11.2), (6.6, .5, 6.6), DARK, ry=yaw); p.box(at(RADIUS, 13.9), (7.2, .6, 7.2), DARK, ry=yaw)
            p.rod(at(RADIUS, 14), at(RADIUS, 19), .08, RED, 4); p.box(at(RADIUS - 3.4, 14.8), (1.2, 1, 1), LAMP, ry=yaw)

def yard(p):
    """Torri faro, cisterne del carburante, container e mezzi fermi: il piazzale è un posto dove si lavora."""
    for x, z in ((-28, -40), (28, -40), (-28, -150), (28, -150), (-80, -20), (80, -20), (140, -110), (-140, -130)):
        p.turn((x, 0, z), (x, 23.6, z), [(0, .5), (1, .26)], STEEL, 8); p.box((x, .4, z), (2, .8, 2), CONC); p.box((x, 24.2, z), (4.6, .3, 1.4), FRAME)
        for d in (-1.6, 0, 1.6):
            for s in (-1, 1): p.box((x + d, 24.8, z + s * .6), (1.3, .9, .5), FRAME, rx=s * -.4); p.box((x + d, 24.72, z + s * .88), (1.1, .7, .06), LAMP, rx=s * -.4)
    for k in range(3):
        for j in range(2): x, z = -122 + k * 13, -118 - j * 13; p.turn((x, 0, z), (x, 7, z), [(0, 5), (.96, 5), (1, 4.4)], PANEL, 24); p.turn((x, 5.6, z), (x, 6.3, z), [(0, 5.05), (1, 5.05)], ORANGE if k else TEAL, 24); p.ladder(x + 5.2, z, 0, 7.4, FRAME, TAU / 4); p.rod((x, .8, z - 6.5), (x + 13, .8, z - 6.5), .22, STEEL, 6)
    r = random.Random(12)
    def container(x, y, z, yaw):
        m = r.choice((TEAL, ORANGE, PANEL, FRAME, RED, STEEL)); p.box((x, y + .39, z), (3.7, .78, .74), m, ry=yaw)
    for bx, bz in ((62, -74), (-68, -72), (128, -92), (74, 34), (-74, 36)):
        for i in range(5):
            for j in range(3):
                for h in range(r.choice((0, 1, 1, 2, 3))): container(bx + j * 4.1, h * .78, bz + i * .95 + (i // 2) * .5, r.uniform(-.02, .02))
    for x, z, yaw in ((-20, -60, .3), (17, -92, 1.7), (34, -118, 1.5), (-60, -30, 0), (-98, 4, 1.57), (96, 6, 1.6), (120, 3, 1.5), (60, -100, .4), (40, -20, 1.55), (-44, -96, 2.2), (-90, -120, .8), (12, -140, .1), (-8, -170, 3.1)):
        c, s = math.cos(yaw), math.sin(yaw); q = lambda a, b, y: (x + a * c + b * s, y, z - a * s + b * c); m = r.choice((ORANGE, PANEL, TEAL, FRAME))
        p.box(q(0, 0, .55), (.8, .7, 2), m if r.random() < .5 else PANEL, ry=yaw); p.box(q(0, 1.4, .5), (.78, .75, .7), m, ry=yaw); p.box(q(0, 1.7, .66), (.7, .3, .2), GLASS, ry=yaw)
        for a in (-.36, .36):
            for b in (-.6, 0, 1.4): w = q(a, b, .16); u = q(a * 1.25, b, .16); p.rod(w, u, .17, BLACK, 8)
    for k in range(40):
        x, z = r.choice(((-46, -58), (46, -58), (0, -78), (-52, -112), (52, -112), (-112, 6), (112, 6))); a = r.random() * TAU; d = r.uniform(11, 19); p.box((x + math.cos(a) * d, .22, z + math.sin(a) * d), (.5, .44, .5), r.choice((ORANGE, STEEL, TEAL, FRAME)), ry=a)

def shell(p):
    """Il capannone da fuori. Le misure sono quelle dell'interno: pareti a filo, spessore 0,4."""
    t, h, m, d = .4, HEIGHT + .6, (BACK + FRONT) / 2, FRONT - BACK; side = HW - DOOR; back = BACK - t / 2 - .05
    for s in (-1, 1):
        p.box((s * (DOOR + side / 2 + t / 2), h / 2, back), (side + t, h, t), PANEL); p.box((s * (HW + t / 2 + .05), h / 2, m), (t, h, d + t * 2), PANEL)
        p.box((s * (HW + t + .1), h - 2.4, m), (.14, 1.4, d + 1), TEAL); p.box((s * (HW + t + .15), .7, m), (.3, 1.4, d + 1), CONC); p.box((s * (HW + t + .08), h - 5, m), (.1, 1.3, d - 8), GLASS)
        for k in range(10): z = BACK + 4 + k * 8; p.box((s * (HW + t + .25), h / 2, z), (.5, h, .6), DARK); p.box((s * (HW + t + .5), h - .9, z), (1, .5, .5), DARK)
        for z in (4, 28): p.box((s * (HW + t + .12), 2, z), (.25, 4, 5), DARK); p.box((s * (HW + t + .2), 2, z), (.2, 3.6, 4.5), ROOF); p.box((s * (HW + t + 1), 4.4, z), (2, .2, 6), TEAL)
        p.hose([(s * (HW + 1.1), 1, 44), (s * (HW + 1.1), 9, 44), (s * (HW + 1.1), 16, 44)], .35, STEEL, 6, 8, False); p.box((s * (HW + 2), 1.2, 47), (2.4, 2.4, 3), STEEL)
        p.box((s * (DOOR + .35), (DOOR_H + 1) / 2, BACK - .6), (.7, DOOR_H + 1, .9), FRAME); p.box((s * (DOOR + .35), 1.4, BACK - .62), (.76, 2.8, .96), ORANGE); [p.box((s * (DOOR + .35), .5 + k * .8, BACK - 1.12), (.74, .32, .04), BLACK, rz=.5) for k in range(4)]
        p.box((s * 13, 11.5, BACK - .8), (1.4, .6, .7), LAMP); p.box((s * 20, 1.7, BACK - .55), (2, 3.4, .2), DARK); p.box((s * 25, 6.5, BACK - .5), (7, 1.4, .12), GLASS)
    p.box((0, DOOR_H + (h - DOOR_H) / 2, back), (DOOR * 2, h - DOOR_H, t), PANEL); p.box((0, h / 2, FRONT + t / 2 + .05), (HW * 2 + t * 2, h, t), PANEL)
    for z in (BACK - t - .12, FRONT + t + .12): p.box((0, h - 2.4, z), (HW * 2 + 1, 1.4, .14), TEAL)
    p.box((0, 6.5, FRONT + .6), (22, 13, .3), ROOF); [p.box((-9.6 + k * 2.74, 6.5, FRONT + .8), (.16, 13, .1), STEEL) for k in range(8)]; p.box((0, 13.4, FRONT + 1), (24, .8, 1.2), DARK)
    for x in range(-28, 29, 8): p.box((x, h / 2, FRONT + .62), (.6, h, .4), DARK)
    p.turn((-DOOR - .6, DOOR_H + 1.3, BACK - 1.1), (DOOR + .6, DOOR_H + 1.3, BACK - 1.1), [(0, 1.1), (1, 1.1)], ROOF, 18)
    for s in (-1, 1): p.box((s * (DOOR + .8), DOOR_H + 1.3, BACK - 1.1), (.5, 2.6, 2.6), DARK)

def roof(p):
    h, d = HEIGHT + .6, FRONT - BACK; f = vault(p, 0, BACK - 1, FRONT + 1, HW + 1, h + .5, 4.6, seg=16); y = h + .5
    for s in (-1, 1): solar(p, min(s * 8, s * 26), max(s * 8, s * 26), BACK + 4, FRONT - 4, y, f)
    for k in range(9): z = BACK + 6 + k * 8.4; p.box((0, y + f(0) + .5, z), (5, 1, 5.6), GLASS); p.box((0, y + f(0) + .45, z), (5.5, .8, 6.1), DARK)
    for s in (-1, 1):
        for k in range(4): z = BACK + 12 + k * 18; p.turn((s * 29, y + f(29), z), (s * 29, y + f(29) + 2, z), [(0, .8), (.7, .8), (.72, 1.2), (1, .3)], STEEL, 12)

# --- Materiali ---------------------------------------------------------------------------------------------------------
class Mano(trame.Rumore):
    """Pennello sulle superfici: rumore nello spazio, coordinate stese sulla faccia, lamiere e colature."""
    def __init__(s, name): m = bpy.data.materials.new(name); super().__init__(m, 1, 1); s.m = m; s.nx, s.ny, s.nz = s.split(s.node('ShaderNodeNewGeometry').outputs['Normal'])
    def ao(s, distance): q = super().ao(distance); q.node.samples = 1; return q  # la media la fanno già i campioni del pixel
    def split(s, v): n = s.node('ShaderNodeSeparateXYZ'); s.link(v, n.inputs[0]); return n.outputs
    def vec(s, *v):
        n = s.node('ShaderNodeCombineXYZ')
        for i, q in enumerate(v): s.put(q, n.inputs[i])
        return n.outputs[0]
    def spot(s, scale, detail=4, rough=.55, stretch=(1, 1, 1), seed=0.):
        t = s.node('ShaderNodeTexNoise'); s.link(s.vec(*[s.math('ADD', s.math('MULTIPLY', v, k), seed) for v, k in zip((s.x, s.y, s.z), stretch)]), t.inputs['Vector']); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = detail; t.inputs['Roughness'].default_value = rough; return t.outputs[0]
    def face(s):
        """(u, v) in metri sulla faccia: lungo il muro e in alto, o in pianta."""
        side = s.math('GREATER_THAN', s.math('ABSOLUTE', s.nx), .7); flat = s.math('GREATER_THAN', s.math('ABSOLUTE', s.nz), .7); pick = lambda f, a, b: s.math('ADD', s.math('MULTIPLY', a, s.math('SUBTRACT', 1., f)), s.math('MULTIPLY', b, f))
        return pick(side, s.x, s.y), pick(flat, s.z, s.y)
    def plates(s, w, h, seam, a, b, dark):
        u, v = s.face(); n = s.node('ShaderNodeTexBrick'); s.link(s.vec(u, v, 0.), n.inputs['Vector']); n.offset = 0; n.squash = 1
        for k, q in (('Color1', a), ('Color2', b), ('Mortar', dark)): n.inputs[k].default_value = (*q, 1)
        for k, q in (('Scale', 1.), ('Mortar Size', seam), ('Mortar Smooth', .2), ('Bias', 0.), ('Brick Width', w), ('Row Height', h)): n.inputs[k].default_value = q
        return n.outputs['Color'], n.outputs['Fac']
    def grime(s, c, amount=.5, streak=.5):
        """Colature lungo i muri, sporco nei giunti e in basso, macchie larghe."""
        st = s.math('MULTIPLY', s.step(s.spot(1., 5, .6, (1.6, 1.6, .09)), .5, .72), s.math('SUBTRACT', 1., s.math('ABSOLUTE', s.nz))); c = s.mix(s.math('MULTIPLY', st, streak), c, (.10, .085, .07)); c = s.mix(s.step(s.spot(.12, 5), .35, .75, 0., amount * .5), c, (.16, .15, .135))
        c = s.mix(s.math('MULTIPLY', s.step(s.z, 3.2, 0.), amount * .7), c, (.13, .115, .095)); return s.mix(s.math('MULTIPLY', s.math('SUBTRACT', 1., s.step(s.ao(1.6), .25, .95)), amount), c, (.05, .045, .04))
    def done(s, c, rough=.7, metal=0., bump=None, strength=.4, emit=0):
        b = s.n['Principled BSDF']; s.put((*c, 1) if isinstance(c, tuple) else c, b.inputs['Base Color']); s.put(rough, b.inputs['Roughness']); b.inputs['Metallic'].default_value = metal; b.inputs['Specular IOR Level'].default_value = .25
        if emit: b.inputs['Emission Color'].default_value = (1, .95, .85, 1); b.inputs['Emission Strength'].default_value = emit
        if bump is not None: k = s.node('ShaderNodeBump'); k.inputs['Strength'].default_value = strength; k.inputs['Distance'].default_value = .1; s.put(bump, k.inputs['Height']); s.link(k.outputs[0], b.inputs['Normal'])
        return s.m

def scale(c, k): return tuple(v * k for v in c)
def structures():
    def painted(name, c, w=3., h=2.2, grime=.55, streak=.4): r = Mano(name); q, seam = r.plates(w, h, .035, c, scale(c, .86), scale(c, .35)); return r.done(r.grime(q, grime, streak), .55, 0, r.math('SUBTRACT', 1., seam), .3)
    def flat(name, c, grime=.4, metal=0.): r = Mano(name); return r.done(r.grime(r.mix(r.spot(.6, 4), scale(c, .8), scale(c, 1.15)), grime, .3), .6, metal)
    def ribbed():
        r = Mano('tetto'); u, _ = r.face(); w = r.math('ABSOLUTE', r.math('SINE', r.math('MULTIPLY', u, math.pi / .6))); c = r.mix(r.step(w, .0, .35), (.10, .115, .125), (.27, .29, .30)); return r.done(r.grime(c, .5, .35), .5, 0, w, .5)
    def panels():
        r = Mano('solare'); q, s = r.plates(.5, .42, .03, (.012, .028, .075), (.02, .042, .10), (.16, .18, .2)); return r.done(q, .2)
    def concrete():
        r = Mano('cemento'); q, s = r.plates(5., 2.6, .03, (.37, .36, .33), (.31, .30, .28), (.12, .115, .105)); return r.done(r.grime(r.mix(r.spot(1.7, 6), q, (.42, .41, .38), 'MIX'), .65, .55), .9)
    def glass():
        r = Mano('vetro'); q, s = r.plates(1.6, 1.5, .05, (.025, .055, .075), (.05, .09, .115), (.05, .055, .06)); return r.done(q, .12)
    return [painted('lamiera', (.52, .55, .56)), painted('scura', (.105, .125, .14), 2.4, 1.8), flat('telaio', (.05, .06, .07), .3), painted('petrolio', (.03, .20, .27), 4., 3., .4), painted('arancio', (.58, .20, .03), 4., 3., .5, .45), glass(), flat('acciaio', (.22, .24, .26), .45), panels(), Mano('faro').done((.9, .9, .85), .3, emit=1.2), concrete(), ribbed(), flat('nero', (.016, .017, .019), .1), flat('rosso', (.38, .05, .03), .35)]

# --- Terreno: altezze ----------------------------------------------------------------------------------------------------
def fbm(x, z, octaves, seed, erode=1.):
    """Rumore a ottave con le derivate: dove il pendio è già ripido i dettagli si spengono, come fa l'acqua (metodo noto di Quilez)."""
    out = np.zeros_like(x); dx = np.zeros_like(x); dz = np.zeros_like(x); amp = .5; tab = np.random.default_rng(seed).random((256, 256)); px, pz = x.copy(), z.copy()
    for _ in range(octaves):
        i, j = np.floor(px).astype(int), np.floor(pz).astype(int); f, g = px - i, pz - j; u, v = f * f * f * (f * (f * 6 - 15) + 10), g * g * g * (g * (g * 6 - 15) + 10); du, dv = 30 * f * f * (f * (f - 2) + 1), 30 * g * g * (g * (g - 2) + 1)
        a, b, c, d = tab[i % 256, j % 256], tab[(i + 1) % 256, j % 256], tab[i % 256, (j + 1) % 256], tab[(i + 1) % 256, (j + 1) % 256]; k = a - b - c + d
        n = a + (b - a) * u + (c - a) * v + k * u * v; dx += du * ((b - a) + k * v); dz += dv * ((c - a) + k * u); out += amp * n / (1 + erode * (dx * dx + dz * dz)); amp *= .5; px, pz = 1.6 * px - 1.2 * pz + 7.3, 1.2 * px + 1.6 * pz + 3.1
    return out

def smooth(v, a, b): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def height(x, z):
    """Quota del terreno: piatto dentro il muro, colline basse, poi un anello di montagne erose che scende dietro la cresta."""
    zz = z - MID; r = np.hypot(x, zz); a = np.arctan2(zz, x); wob = r + 34 * np.sin(a * 3 + 1.1) + 22 * np.sin(a * 7 + .4)
    ring = smooth(wob, 395, 610) * (1 - smooth(r, 690, 800) * .9); big = fbm(x / 170 + 9, z / 170 + 4, 9, 5, 1.1); peaks = .55 + .45 * np.sin(a * 5 + 2.2) * np.sin(a * 2 + .7)
    ridge = 1 - np.abs(fbm(x / 210 + 31, z / 210 + 2, 4, 8, .2) * 2.1 - 1); h = ring ** 1.25 * (big * 215 + ridge * 78 * peaks); low = smooth(r, 312, 420) * (fbm(x / 60, z / 60, 5, 3, .6) * 9)
    return np.minimum(h + low, 198) - smooth(r, 760, 800) * 40

def valley(n=1024):
    """Terreno fitto per la foto dall'alto: colore, ombre e boschi vengono da qui."""
    q = np.linspace(-VALLE, VALLE, n, dtype=np.float64); X, Z = np.meshgrid(q, q + MID); H = height(X, Z); v = np.stack([X, -Z, H], -1).reshape(-1, 3).astype(np.float32); i = np.arange(n * n).reshape(n, n); f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('valle'); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel().astype(np.int32)); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32)); me.update(calc_edges=True); me.shade_smooth()
    o = bpy.data.objects.new('valle', me); bpy.context.collection.objects.link(o); return o

def wild():
    """Prato secco, terra battuta e ghiaia, bosco, roccia a strati e neve: decidono quota e pendenza."""
    r = Mano('selvatico'); big, mid, fine = r.spot(.012, 6), r.spot(.07, 6, .6), r.spot(.9, 5, .65); grass = r.mix(r.step(mid, .35, .68), (.155, .15, .062), (.255, .215, .105)); grass = r.mix(r.step(big, .42, .6), grass, (.115, .125, .05)); grass = r.mix(r.step(fine, .45, .75, 0., .45), grass, (.09, .085, .045))
    dirt = r.mix(r.step(fine, .3, .7), (.215, .18, .135), (.30, .26, .20)); c = r.mix(r.step(r.spot(.028, 7, .62, seed=5.), .52, .6), grass, dirt)
    band = r.math('ADD', r.math('MULTIPLY', r.spot(.05, 7, .7, (.4, .4, 3.2)), .7), r.math('MULTIPLY', fine, .3)); rock = r.mix(r.step(band, .32, .66), (.105, .10, .10), (.34, .325, .305)); steep = r.math('ADD', r.nz, r.math('MULTIPLY', r.math('SUBTRACT', mid, .5), .35)); c = r.mix(r.step(steep, .86, .74), c, rock)
    snow = r.math('MULTIPLY', r.step(r.math('ADD', r.z, r.math('MULTIPLY', r.math('SUBTRACT', big, .5), 90.)), 92., 112.), r.step(steep, .5, .66)); c = r.mix(snow, c, (.80, .83, .87)); return r.done(c, .95, 0, r.math('ADD', r.math('MULTIPLY', fine, .5), mid), .55)

def wooded(x, z, h, up):
    """Dove cresce il bosco: versanti non troppo ripidi, a chiazze, sotto la neve."""
    return (np.hypot(x, z - MID) > 325) & (h < 88) & (up > .74) & (fbm(x / 95 + 3, z / 95 + 11, 5, 21, 0.) > .5 - smooth(h, 4, 40) * .07)

def trees(count, seed):
    r = np.random.default_rng(seed); n = count * 5; x, z = r.uniform(-740, 740, n), r.uniform(-740, 740, n) + MID; h = height(x, z); e = 1.5; g = np.hypot(height(x + e, z) - h, height(x, z + e) - h) / e; ok = wooded(x, z, h, 1 / np.sqrt(1 + g * g)) & (np.hypot(x, z - MID) < 730); return np.stack([x, h, z, r.uniform(3.4, 7.2, n)], -1)[ok][:count]

def forest(count):
    """Conifere vere per la foto dall'alto, in quattro taglie istanziate sui punti."""
    r = Mano('conifera'); m = r.done(r.mix(r.spot(.5, 3), (.018, .042, .018), (.05, .085, .03)), .95); at = trees(count, 1)
    for k in range(4):
        p = Pezzo(f'conifera{k}'); s = 3.6 + k * 1.1; p.turn((0, 0, 0), (0, s, 0), [(0, s * .27), (.35, s * .17), (.36, s * .22), (.66, s * .1), (.67, s * .15), (1, .01)], 0, 9); me = bpy.data.meshes.new('c'); p.bm.to_mesh(me); me.materials.append(m); o = bpy.data.objects.new('c', me); q = at[k::4]
        pm = bpy.data.meshes.new('punti'); pm.from_pydata([(x, -z, h - .3) for x, h, z, _ in q], [], []); host = bpy.data.objects.new('punti', pm); bpy.context.collection.objects.link(host); bpy.context.collection.objects.link(o); o.parent = host; host.instance_type = 'VERTS'; tempra.parts.pop(p.name)
    print('CONIFERE', len(at))

# --- Piazzale: lastre, asfalto, piattaforme, vernice --------------------------------------------------------------------
def sheet(name, mat, shapes, y):
    """Fogli piatti sovrapposti: rettangoli (x, z, larghezza, profondità[, giro]) e anelli ('o', x, z, dentro, fuori)."""
    bm = bmesh.new(); y0 = y
    for k_, s in enumerate(shapes):
        y = y0 + min(k_, 4) * .001  # alla stessa quota le sovrapposizioni verrebbero nere
        if s[0] == 'o':
            _, x, z, a, b = s; n = 96; o = [bm.verts.new(C(x + math.cos(TAU * k / n) * b, y, z + math.sin(TAU * k / n) * b)) for k in range(n)]
            if not a: bm.faces.new(o); continue
            i = [bm.verts.new(C(x + math.cos(TAU * k / n) * a, y, z + math.sin(TAU * k / n) * a)) for k in range(n)]; [bm.faces.new((o[k], o[(k + 1) % n], i[(k + 1) % n], i[k])) for k in range(n)]
        else:
            x, z, w, d = s[:4]; t = s[4] if len(s) > 4 else 0; c, q = math.cos(t), math.sin(t); bm.faces.new([bm.verts.new(C(x + (i * w * c + j * d * q) / 2, y, z + (-i * w * q + j * d * c) / 2)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    me = bpy.data.meshes.new(name); bm.normal_update(); [f.normal_flip() for f in bm.faces if f.normal.z < 0]; bm.to_mesh(me); bm.free(); me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o

def paving():
    r = Mano('lastre'); q, s = r.plates(7, 7, .045, (.33, .325, .305), (.265, .262, .25), (.085, .08, .07)); c = r.mix(r.step(r.spot(.045, 7, .62), .42, .68, 0., .55), q, (.19, .18, .165)); c = r.mix(r.step(r.spot(.35, 7, .7, seed=9.), .58, .7, 0., .75), c, (.085, .08, .075)); c = r.mix(r.step(r.spot(3., 5), .3, .8, 0., .3), c, (.40, .39, .365)); wheels = r.step(r.spot(.9, 5, .6, (.03, 1., 1.), 3.), .6, .74, 0., .5); c = r.mix(wheels, c, (.07, .07, .07)); slab = r.done(c, .9)
    r = Mano('asfalto'); c = r.mix(r.step(r.spot(.06, 6), .35, .7), (.075, .077, .08), (.125, .125, .122)); c = r.mix(r.step(r.spot(4, 4), .35, .75, 0., .4), c, (.17, .17, .165)); c = r.mix(r.step(r.spot(.7, 6, .65, (1, .04, 1), 2.), .58, .72, 0., .7), c, (.03, .03, .032)); asphalt = r.done(c, .9)
    r = Mano('piattaforma'); c = r.mix(r.spot(.4, 6), (.13, .135, .14), (.21, .21, .205)); c = r.mix(r.step(r.spot(.16, 7, .65, seed=4.), .5, .66, 0., .8), c, (.045, .043, .042)); pad = r.done(c, .85)
    def worn(name, c): r = Mano(name); q = r.done(c, .8); k = r.node('ShaderNodeMixShader'); t = r.node('ShaderNodeBsdfTransparent'); r.link(r.step(r.spot(1.6, 7, .72, seed=6.), .56, .66, 0., .9), k.inputs[0]); r.link(r.n['Principled BSDF'].outputs[0], k.inputs[1]); r.link(t.outputs[0], k.inputs[2]); r.link(k.outputs[0], next(x for x in r.n if x.type == 'OUTPUT_MATERIAL').inputs[0]); return q
    white, yellow = worn('bianca', (.62, .62, .59)), worn('gialla', (.56, .36, .05)); r = Mano('sabbia'); sand = r.done(r.mix(r.spot(.12, 8, .65), (.27, .215, .135), (.42, .35, .235)), .95, 0, r.spot(.8, 6), .5)
    ax, az = ARENA; tx, tz = TOWER; px, pz = PLANT
    sheet('strade', asphalt, [('o', 0, MID, 282, 290), (0, 180, 9, 220), (0, 90, 310, 9), (-226, MID, 118, 8), (226, MID, 112, 8), (0, -305, 9, 130), (px - 4, pz + 62, 90, 8), (px + 44, pz + 20, 8, 90)], .015)
    sheet('lastre', slab, [(0, 6, 300, 124), (0, -86, 172, 62), (-122, -78, 56, 50), (122, -78, 56, 50), (tx + 8, tz + 4, 58, 54), (px + 22, pz, 78, 128), (-109, -124, 50, 36), (ax - 6, az + 58, 86, 26), (0, 66, 86, 22)], .02); sheet('asfalto', asphalt, [(0, -140, 46, 222), (0, -112, 260, 30), (0, -6, 292, 9), (-58, -132, 12, 30)], .03)
    pads = [(PAD, 18)] + [(q, 13) for q in SIDES]; sheet('piattaforme', pad, [('o', x, z, 0, k) for (x, z), k in pads] + [(-46, -58, 18, 14), (46, -58, 18, 14)], .04); sheet('sabbia', sand, [('o', ax, az, 0, 47)], .035)
    w, y = [], [(0, BACK - 4 - k * 7, .5, 4) for k in range(33)] + [(0, -112, 252, .4), (0, -6, 220, .4)]
    w += [(s * (DOOR + 2), BACK - 113, .4, 226) for s in (-1, 1)] + [(0, -112 + s * 14.4, 258, .35) for s in (-1, 1)]
    for (x, z), k in pads: h = k * .5; w += [('o', x, z, k - 1.1, k - .5), (x - h * .3, z, 1.2, h), (x + h * .3, z, 1.2, h), (x, z, h * .6, 1.2)]; y += [('o', x, z, k * .55, k * .55 + .4)]; w += [(x + math.cos(TAU * j / 8) * k * .78, z + math.sin(TAU * j / 8) * k * .78, 1.8, .4, -TAU * j / 8) for j in range(8)]
    for x in TWINS: w += [(x + k * 9, -1, .35, 15) for k in range(-2, 3)]; y += [(x + k * 1.6, -8.4, .5, 2.2, .7) for k in range(-7, 8)]
    w += [('o', ax, az, k, k + .4) for k in (12, 23, 34)]; y += [(s * 46 + k * 1.7, -58 + j * 7.6, .4, 1.6, .7) for s in (-1, 1) for j in (-1, 1) for k in range(-5, 6)]; y += [(k * 1.7, BACK - 2.6, .5, 2.4, .7) for k in range(-5, 6)]
    for k in range(18): w += [(-68 + k * 3.2, 24, .16, 6), (68 - k * 3.2 + 54, 24, .16, 6)] if k < 12 else []
    w += [(-130 + k * 9, -122, .3, 5) for k in range(5)] + [(0, 78 + k * 9, .3, 4) for k in range(20)]; sheet('bianca', white, w, .05); sheet('gialla', yellow, y, .055)
    p = Pezzo('testi')
    for t, x, z, size in (('07', -112, 10, 7), ('08', 112, 10, 7), ('01', 0, -100, 5), ('02', -52, -96.5, 4), ('03', 52, -96.5, 4)): p.text(t, (x, .045, z), size, rx=-math.pi / 2, mat=0)
    me = bpy.data.meshes.new('testi'); p.bm.to_mesh(me); me.materials.append(white); bpy.context.collection.objects.link(bpy.data.objects.new('testi', me)); tempra.parts.pop('testi')

# --- Scena, foto e cottura ------------------------------------------------------------------------------------------------
WEIGHT = {'navette': 2.2, 'torre': 1.2, 'gemelli': .8, 'portali': .8, 'arena': .75, 'centrale': .6, 'monorotaia': .55, 'muro': .3, 'cortile': 1.2, 'guscio': 1.25, 'tetto': .7, 'radar': 1.2}
def world():
    s = bpy.context.scene; s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True; b = s.world.node_tree.nodes['Background']; b.inputs[0].default_value = (.60, .74, .92, 1); b.inputs[1].default_value = .30
    l = bpy.data.lights.new('sole', 'SUN'); l.energy = 2.7; l.angle = .012; l.color = (1, .925, .80); o = bpy.data.objects.new('sole', l); o.rotation_euler = C(*SUN).to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(o)

def pieces():
    tempra.parts.clear(); p = Pezzo('navette')
    for (x, z), yaw, k in ((PAD, .35, 1), (SIDES[0], -.6, .8)):
        q = Pezzo('n'); dropship(q); q.put(x, z, yaw, k); me = bpy.data.meshes.new('n'); q.bm.to_mesh(me); p.bm.from_mesh(me)
    tempra.parts.pop('n'); t = Pezzo('torre'); tower(t); t.put(*TOWER)
    for name, fn, spots in (('gemelli', twin, [((x, -40), i + 7) for i, x in enumerate(TWINS)]), ('portali', lambda p, _: gantry(p), [((-46, -58), 0), ((46, -58), 0)])):
        p = Pezzo(name)
        for at, arg in spots: q = Pezzo('n'); fn(q, arg); q.put(*at); me = bpy.data.meshes.new('n'); q.bm.to_mesh(me); p.bm.from_mesh(me)
        tempra.parts.pop('n')
    for name, fn, at in (('arena', arena, ARENA), ('centrale', plant, PLANT), ('monorotaia', monorail, None), ('muro', wall, None), ('cortile', yard, None), ('guscio', shell, None), ('tetto', roof, None)):
        p = Pezzo(name); fn(p)
        if at: p.put(*at)
    p = Pezzo('radar'); radar(p); p.put(TOWER[0] - 2, TOWER[1] + 1, y=58.4); mats = structures(); out = {}
    for name, p in tempra.parts.items():
        bmesh.ops.triangulate(p.bm, faces=[f for f in p.bm.faces if len(f.verts) > 4]); me = bpy.data.meshes.new(name); p.bm.to_mesh(me)
        for m in mats: me.materials.append(m)
        me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(32)); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); out[name] = o; me.calc_loop_triangles(); print('TRI', name, len(me.loop_triangles))
    return out

def photo(cx, cz, half, px, samples, path, hide=()):
    """Foto dall'alto con la luce: gli edifici fanno ombra ma non si vedono."""
    trame.device(samples); s = bpy.context.scene; s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'; s.cycles.denoising_use_gpu = True; s.cycles.max_bounces = 4; s.cycles.transparent_max_bounces = 12
    for o in hide: o.visible_camera = False
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = half * 2; c.clip_end = 2000; o = bpy.data.objects.new('c', c); o.location = C(cx, 800, cz); s.collection.objects.link(o); s.camera = o; r = s.render; r.resolution_x = r.resolution_y = px; r.filter_size = 1.1; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '16'; e = os.path.join(bpy.app.tempdir, 'foto.exr'); r.filepath = e; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(e); a = np.empty(px * px * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(px, px, 4)[::-1, :, :3]; print('LUCE', os.path.basename(path), np.percentile(a, [5, 50, 95, 99.9]).round(3)); trame.write(path, trame.srgb(a), 84)

def unwrap(objs):
    """Ogni pezzo si srotola da solo, poi le isole si impacchettano insieme con la densità voluta."""
    import cuoci
    for name, o in objs.items():
        cuoci.select([o]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0, area_weight=0); bpy.ops.object.mode_set(mode='OBJECT')
        me = o.data; me.calc_loop_triangles(); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', t); a, b, c = uv[t.reshape(-1, 3)].transpose(1, 0, 2); flat = abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]).sum() / 2; solid = sum(q.area for q in me.loop_triangles)
        uv *= math.sqrt(solid / flat) * WEIGHT[name] / 400; me.uv_layers.active.data.foreach_set('uv', uv.ravel())
    for o in objs.values(): o.select_set(True)
    bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0006, rotate=True, scale=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')

def bake(objs, px, samples, path):
    """I pezzi fermi si uniscono prima: Cycles riprepara la scena per ogni oggetto."""
    import cuoci; still = [n for n in objs if n not in ('guscio', 'tetto', 'radar')]; cuoci.select([objs[n] for n in still]); bpy.ops.object.join(); objs['edifici'] = bpy.context.view_layer.objects.active; [objs.pop(n) for n in still]; trame.device(samples); s = bpy.context.scene; s.cycles.max_bounces = 2; im = bpy.data.images.new('bk', px, px, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
    for m in objs['tetto'].data.materials: t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im; m.node_tree.nodes.active = t
    cuoci.select(list(objs.values())); t0 = time.time(); s.render.bake.view_from = 'ABOVE_SURFACE'; bpy.ops.object.bake(type='COMBINED', margin=0, use_clear=True); a = np.empty(px * px * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(px, px, 4)[::-1, :, :3]; full = a.max(-1) > 1e-5; print('COTTO', round(time.time() - t0), 's, pieno', round(float(full.mean()), 2))
    a = a.copy()
    for _ in range(10):  # il margine attorno alle isole, largo per le riduzioni: quello di Blender triplica i tempi
        for d, k in ((1, 0), (-1, 0), (1, 1), (-1, 1)): b = np.roll(a, d, k); g = np.roll(full, d, k) & ~full; a[g] = b[g]; full |= g
    trame.write(path, trame.srgb(a), 84)

def land():
    """Terreno a bassa risoluzione: anelli attorno alla base, bucato dove c'è il piazzale, più le conifere vicine. Le UV sono la pianta."""
    rs = [0, 60, 110, 150, 190, 240, 290, 312] + list(np.linspace(335, 470, 8)) + list(np.linspace(485, 720, 24)) + [745, 772, 800]; n = 220; bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); rows = []
    for k, r in enumerate(rs):
        a = np.arange(n) / n * TAU; x, z = np.cos(a) * r, np.sin(a) * r + MID; h = height(x, z) - .1; rows.append([bm.verts.new(C(*q)) for q in zip(x, h, z)])
    x0, x1, z0, z1 = PIAZZALE
    for u, w in zip(rows, rows[1:]):
        for i in range(n):
            q = [u[i], u[(i + 1) % n], w[(i + 1) % n], w[i]]
            if all(x0 + 1 < v.co.x < x1 - 1 and z0 + 1 < -v.co.y < z1 - 1 for v in q): continue
            bm.faces.new(list(dict.fromkeys(reversed(q))))
    bmesh.ops.remove_doubles(bm, verts=rows[0], dist=.001); bm.normal_update(); [f.normal_flip() for f in bm.faces if f.normal.z < 0]
    for x, h, z, s in trees(2600, 2):
        t = bm.verts.new(C(x, h + s, z)); a0 = x; ring = [bm.verts.new(C(x + math.cos(a0 + TAU * k / 5) * s * .25, h - .4, z + math.sin(a0 + TAU * k / 5) * s * .25)) for k in range(5)]; [bm.faces.new((ring[(k + 1) % 5], ring[k], t)) for k in range(5)]
    for f in bm.faces:
        for l in f.loops: l[uv].uv = (l.vert.co.x / VALLE / 2 + .5, (l.vert.co.y + MID) / VALLE / 2 + .5)
    me = bpy.data.meshes.new('terreno'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('terreno', me); bpy.context.collection.objects.link(o); return o

def apron():
    x0, x1, z0, z1 = PIAZZALE; o = sheet('piazzale', bpy.data.materials.new('p'), [((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0)], -.03); u = o.data.uv_layers.new(name='UVMap')
    for l in o.data.loops: v = o.data.vertices[l.vertex_index].co; u.data[l.index].uv = ((v.x - x0) / (x1 - x0), (v.y + z1) / (z1 - z0))
    return o

def export(objs, path):
    import cuoci; joined = [o for n, o in objs.items() if n not in ('guscio', 'tetto', 'radar', 'piazzale', 'terreno')]; cuoci.select(joined); bpy.ops.object.join(); main = bpy.context.view_layer.objects.active; main.name = 'edifici'; objs['radar'].data.transform(Matrix.Translation(-C(TOWER[0] - 2, 58.4, TOWER[1] + 1))); out = [main] + [objs[n] for n in ('guscio', 'tetto', 'radar', 'piazzale', 'terreno')]
    for o in out: o.data.materials.clear(); o.data.calc_loop_triangles(); print('NODO', o.name, len(o.data.loop_triangles))
    cuoci.select(out); bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=False, export_tangents=False, export_yup=True, export_materials='NONE', export_normals=False, export_vertex_color='NONE')

def detail(out):
    """Grana del piazzale da vicino, grigia e ripetibile: crepe, ghiaino, chiazze."""
    bpy.ops.wm.read_factory_settings(use_empty=True); m, r = trame.material('grana', 4, 4); crack = r.step(r.math('ABSOLUTE', r.math('SUBTRACT', r.noise(5, 9, .62, 3.), .5)), .0, .012); v = r.math('ADD', r.math('MULTIPLY', r.noise(4, 8, .6), .55), r.math('MULTIPLY', r.noise(60, 4, .7, 5.), .45)); v = r.math('MULTIPLY', r.step(v, .3, .7, .25, .78), r.math('ADD', .62, r.math('MULTIPLY', crack, .38)))
    c = r.node('ShaderNodeCombineColor'); [r.link(v, q) for q in c.inputs[:3]]; r.surface(c.outputs[0]); bpy.ops.mesh.primitive_plane_add(size=12); bpy.context.object.data.materials.append(m); g = trame.shoot(4, 4, 512, samples=16)['colore']; print('GRANA', g.mean(), g.std()); trame.write(os.path.join(out, 'base-dettaglio.webp'), g / g.mean() * .5, 86)

if __name__ == '__main__':
    arg = sys.argv[sys.argv.index('--') + 1:]; models, textures, what, q = arg[0], arg[1], arg[2] if len(arg) > 2 else 'tutto', float(arg[3]) if len(arg) > 3 else 1.; do = lambda k: what in (k, 'tutto')
    if do('dettaglio'): detail(textures)
    if what == 'dettaglio': sys.exit()
    bpy.ops.wm.read_factory_settings(use_empty=True); world(); objs = pieces(); px = lambda n: round(n * q / 16) * 16
    if what != 'modelli':
        ground = valley(1024 if do('terreno') else 400); ground.data.materials.append(wild()); paving(); r = list(objs.values())
        if do('terreno'): forest(26000); photo(0, MID, VALLE, px(3072), 10, os.path.join(textures, 'base-terreno.webp'), r)
        if do('piazzale'): photo((PIAZZALE[0] + PIAZZALE[1]) / 2, (PIAZZALE[2] + PIAZZALE[3]) / 2, 160, px(3072), 16, os.path.join(textures, 'base-piazzale.webp'), r)
    if do('edifici') or do('modelli'):
        unwrap(objs)
        if do('edifici'): bake(objs, px(3072), 48, os.path.join(textures, 'base-edifici.webp'))
        objs['piazzale'], objs['terreno'] = apron(), land(); export(objs, os.path.join(models, 'base.glb'))
