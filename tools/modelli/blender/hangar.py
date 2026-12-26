"""Capannone, piattaforme, ponteggi e sala del mech: modello, colore e luce globale cotta da Cycles. Tutto nelle unità della scena (3,3 m), y in alto.
I pezzi portano nel colore dei vertici «vernice x luce» (radice quadrata, metà scala: vedi `bakedMaterial` in `HangarEnvironment.tsx`);
pavimento e pareti hanno la luce in `hangar-luce.webp`, sulla seconda UV. Misure da `src/data/bays.ts` e `hangarShell.ts`.
blender -b --factory-startup -P hangar.py -- <cartella del glb> <cartella delle trame> [campioni]"""
import bpy, bmesh, json, math, os, random, re, sys, time, numpy as np
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tempra, trame
from tempra import Piece, C
TAU = 2 * math.pi; pi = math.pi
source = lambda path: open(os.path.join(HERE, '../../../src', path), encoding='utf8').read()
shell = {k: float(v) for k, v in re.findall(r'export const (\w+) = (-?[\d.]+)', source('components/3d/hangarShell.ts'))}
HW, BACK, FRONT, TOP, DOOR, DOOR_H, CRANE_Y = (shell[k] for k in ('HALF_WIDTH', 'BACK', 'FRONT', 'HEIGHT', 'DOOR_HALF', 'DOOR_HEIGHT', 'CRANE_Y'))
BAYS = [dict(id=int(i), x=float(x), z=float(z), yaw=float(y), titan=c == 'titan', r=float(r), target=float(t)) for i, x, z, y, c, r, t in
        re.findall(r"id: (\d), .*?position: \[(-?[\d.]+), 0, (-?[\d.]+)\], yaw: (-?[\d.]+), mechClass: '(\w+)', platformRadius: ([\d.]+), targetDistance: ([\d.]+)", source('data/bays.ts'))]
DECK_Y = float(re.search(r'PLATFORM_TOP = ([\d.]+)', source('data/bays.ts')).group(1)); assert len(BAYS) == 6 and DECK_Y == .36
LOWER = TOP - 2.6; TRUSSES = [-20 + 8 * i for i in range(10)]; ROWS = [-28 + 8 * i for i in range(8)]; LAMP_Y = 13.75

# Colori lineari. Da LIT in poi la superficie fa luce da sé.
COL = dict(STEEL=(.062, .075, .086), DARK=(.022, .026, .03), GREY=(.2, .215, .225), LIGHT=(.42, .43, .42), YELLOW=(.5, .3, .035), BLACK=(.012, .012, .013), RED=(.32, .035, .02), WHITE=(.62, .6, .55), CEIL=(.035, .042, .05), CONCRETE=(.23, .225, .21),
           GRATE=(.1, .11, .118), WOOD=(.24, .15, .075), BLUE=(.03, .09, .2), GREEN=(.07, .11, .05), OCHRE=(.33, .19, .04), BRICK=(.26, .06, .03), SLATE=(.1, .13, .15), TEAL=(.03, .13, .14), RUST=(.13, .055, .025), RUBBER=(.018, .018, .02), GLASS=(.02, .035, .045), FLOOR=(.05, .053, .057),
           LIT=(1.15, .92, .6), AMBER=(1.5, .55, .08), REDLIT=(1.4, .12, .05), COLD=(.75, 1.0, 1.2))
NAMES = list(COL); globals().update({k: i for i, k in enumerate(NAMES)}); GLOW = LIT

class Part(Piece):
    """Come `Piece`, ma senza smussi se non chiesti e con i lati lunghi divisi: la luce cotta sta nei vertici e deve poter variare."""
    span = 3.2
    def add(s, bm, mat, bevel=0, **k):
        groups = {}
        for e in bm.edges:
            n = int(e.calc_length() / s.span)
            if n: groups.setdefault(n, []).append(e)
        for n, edges in groups.items(): bmesh.ops.subdivide_edges(bm, edges=[e for e in edges if e.is_valid], cuts=n, use_grid_fill=True)
        super().add(bm, mat, bevel=bevel, **k)
    def cyl(s, a, b, r, mat, seg=8, lip=0): s.turn(a, b, [(0, r), (1, r)], mat, seg)
    def beam(s, a, b, w, h, mat):
        """Barra rettangolare fra due punti: w di traverso, h in alto."""
        a, b = Vector(a), Vector(b); d = (b - a).normalized(); side = d.cross(Vector((0, 1, 0))); side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0)); up = side.cross(d)
        o = [side * (i * w / 2) + up * (j * h / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; s.rings([[a + q for q in o], [b + q for q in o]], mat)
    def quad(s, pts, mat): bm = bmesh.new(); bm.faces.new([bm.verts.new(C(*p)) for p in pts]); Piece.add(s, bm, mat, bevel=0)
    def words(s, t, m, size, mat, spacing=1.):
        """Scritta piatta: `m` porta il piano della scritta (x, y) nel mondo."""
        cu = bpy.data.curves.new('x', 'FONT'); cu.body = t; cu.size = size; cu.align_x = cu.align_y = 'CENTER'; cu.resolution_u = 2; cu.space_character = spacing; o = bpy.data.objects.new('x', cu); bpy.context.collection.objects.link(o); bpy.context.view_layer.update()
        bm = bmesh.new(); bm.from_mesh(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()); bpy.data.objects.remove(o)
        for v in bm.verts: v.co = C(*m(v.co.x, v.co.y))
        for f in bm.faces: f.material_index = mat
        me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); s.bm.from_mesh(me)
    def column(s, x, z, h, along, mat=None, bolts=True):
        mat = STEEL if mat is None else mat; X = along == 'x'
        s.box((x, h / 2, z), (.06, h, .4) if X else (.4, h, .06), mat)
        for d in (-.21, .21): s.box((x, h / 2, z + d) if X else (x + d, h / 2, z), (.5, h, .06) if X else (.06, h, .5), mat)
        s.box((x, .05, z), (.8, .1, .8), DARK); bolts and [s.box((x + i * .3, .13, z + j * .3), (.07, .06, .07), GREY) for i in (-1, 1) for j in (-1, 1)]
    def rail(s, a, b, h=.36, mat=None, every=1.2, foot=True):
        """Parapetto: corrimano, corrente di mezzo, fermapiede e montanti."""
        mat = YELLOW if mat is None else mat; a, b = Vector(a), Vector(b); up = Vector((0, 1, 0)); n = max(1, round((b - a).length / every))
        for k, w in ((1, .035), (.52, .022)): s.beam(a + up * h * k, b + up * h * k, w, w, mat)
        if foot: s.beam(a + up * .03, b + up * .03, .012, .06, mat)
        for i in range(n + 1): p = a.lerp(b, i / n); s.beam(p, p + up * h, .03, .03, mat)

def world(bay, x, z, y=0.):
    c, s = math.cos(bay['yaw']), math.sin(bay['yaw']); return (bay['x'] + x * c + z * s, y, bay['z'] - x * s + z * c)

# ---------------------------------------------------------------- guscio
def tetto():
    p = Part('tetto'); p.span = 4.2
    # Lamiera grecata del soffitto e arcarecci.
    for i in range(16):
        for j in range(20): x, z = -HW + 4 * i, BACK + 4 * j; p.quad([(x, TOP, z), (x + 4, TOP, z), (x + 4, TOP, z + 4), (x, TOP, z + 4)], CEIL)
    for i in range(-15, 16): p.beam((i * 2 + .5, TOP - .1, BACK), (i * 2 + .5, TOP - .1, FRONT), .1, .18, STEEL)
    for z in TRUSSES:
        for y in (TOP - .32, LOWER): p.beam((-HW, y, z), (HW, y, z), .3, .1, STEEL); p.beam((-HW, y + (.1 if y < 15 else -.1), z), (HW, y + (.1 if y < 15 else -.1), z), .08, .16, STEEL)
        for k in range(16):
            x = -HW + 4 * k; a, b = (x, LOWER, z), (x + 2, TOP - .32, z)
            p.beam(a, b, .09, .13, STEEL); p.beam(b, (x + 4, LOWER, z), .09, .13, STEEL); p.beam((x + 2, LOWER, z), b, .08, .08, STEEL)
            for g, h in ((a, .24), (b, -.24)): p.box((g[0], g[1] + h * .5, z), (.7, .42, .15), DARK)
    for x in (-24, -8, 8, 24): p.beam((x, LOWER, BACK), (x, LOWER, FRONT), .1, .14, STEEL)
    for i in range(9):  # controventi di falda ai due lati
        for s in (-1, 1): z = TRUSSES[i]; p.beam((s * 24, LOWER, z), (s * 32, LOWER, z + 8), .05, .05, DARK); p.beam((s * 32, LOWER, z), (s * 24, LOWER, z + 8), .05, .05, DARK)
    for s in (-1, 1):
        x = s * (HW - .3)
        for k in range(1, 10):
            z = BACK + 8 * k; p.column(x, z, TOP, 'z', bolts=False); p.box((x - s * .55, 11.95, z), (.95, .16, .42), STEEL); p.beam((x - s * .2, 11.1, z), (x - s * .95, 11.88, z), .1, .14, STEEL)
            p.box((x - s * .27, 1.1, z), (.03, 2.2, .52), YELLOW); [p.box((x - s * .275, .28 + q * .44, z), (.035, .2, .53), BLACK) for q in range(5)]
        r = s * (HW - .9)
        for y, w, h in ((12.32, .5, .1), (13.02, .5, .1), (12.67, .1, .62)): p.beam((r, y, BACK), (r, y, FRONT), w, h, YELLOW if y < 13 and w > .2 else STEEL)
        p.beam((r, 13.13, BACK), (r, 13.13, FRONT), .1, .13, GREY); [p.box((r, 12.67, BACK + 2 * q + 1), (.42, .6, .05), STEEL) for q in range(40)]
        # Passerella, tubi e canaline lungo la parete.
        w = s * (HW - .55); p.beam((w, 7.5, BACK), (w, 7.5, FRONT), .85, .06, GRATE); [p.rail((w - s * .42, 7.53, BACK + 8 * q), (w - s * .42, 7.53, BACK + 8 * q + 8), every=2) for q in range(10)]
        for q in range(20): z = BACK + 4 * q + 2; p.beam((s * HW, 6.9, z), (w - s * .4, 7.44, z), .05, .07, STEEL)
        for y, rr, c in ((5.1, .13, RED), (4.6, .09, GREY), (4.25, .06, BLUE)):
            p.cyl((s * (HW - .22), y, BACK), (s * (HW - .22), y, FRONT), rr, c, 8)
            for q in range(1, 10): p.box((s * (HW - .22), y, BACK + 8 * q - 2), (.4, rr * 2.6, .08), DARK)
        # Condotte a spirale con le bocchette, appese alle capriate; e la canalina dei cavi.
        d = s * 13; dy = LOWER - .72; end = 30
        p.turn((d, dy, BACK + 1), (d, dy, end), [(t / 12, .5) for t in range(13)], GREY, 16); p.turn((d, dy, end), (d, dy, end + .5), [(0, .56), (.25, .56), (.3, .5), (1, .3)], STEEL, 16)
        for q in range(14): z = BACK + 3 + 4 * q - 1; z < end and p.turn((d, dy, z - .07), (d, dy, z + .07), [(0, .56), (1, .56)], STEEL, 16)
        for q in range(7): z = BACK + 6 + 8 * q; z < end and (p.box((d, dy - .6, z), (.5, .3, .9), GREY), p.box((d, dy - .765, z), (.44, .03, .84), BLACK), [p.beam((d + e, dy, z - 2), (d + e, LOWER, z - 2), .03, .03, DARK) for e in (-.53, .53)])
        t = s * 6; p.beam((t, LOWER - .42, BACK), (t, LOWER - .42, FRONT), .5, .04, STEEL); [p.beam((t + e, LOWER - .34, BACK), (t + e, LOWER - .34, FRONT), .03, .16, STEEL) for e in (-.25, .25)]; [p.cyl((t + e, LOWER - .35, BACK), (t + e, LOWER - .35, FRONT), .05, c, 5) for e, c in ((-.13, BLACK), (0, RUBBER), (.13, RED))]

def lampade():
    p = Part('lampade'); q = Part('corpi')
    for x in ROWS:
        for k in range(19):
            z = BACK + 2 + 4 * k; p.quad([(x - .15, LAMP_Y, z - 1.55), (x - .15, LAMP_Y, z + 1.55), (x + .15, LAMP_Y, z + 1.55), (x + .15, LAMP_Y, z - 1.55)][::-1], LIT)
            q.rings([[(x + i, y, z + e) for i, y in ((-.24, LAMP_Y - .05), (-.1, LAMP_Y + .2), (.1, LAMP_Y + .2), (.24, LAMP_Y - .05), (.2, LAMP_Y - .05), (0, LAMP_Y + .1), (-.2, LAMP_Y - .05))] for e in (-1.65, 1.65)], GREY)
            q.beam((x, LAMP_Y + .2, z), (x, LOWER + .2, z), .03, .03, DARK)
    tempra.parts['tetto'].bm.from_mesh(mesh_of(q)); del tempra.parts['corpi']

def fondo():
    p = Part('fondo'); z = BACK
    for x in (-24, -16, -8.75, 8.75, 16, 24): p.column(x, z + .55, TOP, 'x')
    p.beam((-HW, 13.4, z + .5), (HW, 13.4, z + .5), .16, .3, STEEL); p.beam((-HW, 9.9, z + .3), (-DOOR - 1, 9.9, z + .3), .12, .2, STEEL); p.beam((DOOR + 1, 9.9, z + .3), (HW, 9.9, z + .3), .12, .2, STEEL)
    # Portone: cassone con l'anta arrotolata, guide, architrave a strisce, semafori e lampeggianti.
    p.box((0, DOOR_H + 1.05, z + .75), (DOOR * 2 + 2, 1.7, 1.4), STEEL); [p.box((-DOOR + 1 + 2 * i, DOOR_H + 1.05, z + 1.47), (1.86, 1.5, .05), SLATE) for i in range(8)]; [p.box((-DOOR + 2 * i, DOOR_H + 1.05, z + 1.5), (.08, 1.7, .08), DARK) for i in range(9)]
    for i in range(5): p.box((0, DOOR_H + .1 - i * .13, z + .5 + .02 * (i % 2)), (DOOR * 2, .115, .12), GREY)
    p.box((0, DOOR_H - .58, z + .52), (DOOR * 2, .14, .2), YELLOW)
    for i in range(23): x = -DOOR + .2 + i * .71; p.rings([[(x + d, DOOR_H + h, z + 1.5 + e) for d, h in ((0, .02), (.32, .02), (.5, .24), (.18, .24))] for e in (0, .03)], YELLOW if i % 2 else BLACK)
    for s in (-1, 1):
        x = s * (DOOR + .22); p.box((x, DOOR_H / 2, z + .35), (.4, DOOR_H, .6), DARK); p.box((x - s * .12, DOOR_H / 2, z + .35), (.2, DOOR_H, .3), GREY)
        for i in range(9): p.rings([[(x + s * .28 + d, .1 + .36 * i + h, z + .9 + e) for d, h in ((-.26, 0), (.26, .3), (.26, .62), (-.26, .32))] for e in (0, .03)], YELLOW if i % 2 else BLACK)
        p.box((s * (DOOR + 1.5), 5.2, z + .5), (.5, 1.5, .3), DARK); [p.turn((s * (DOOR + 1.5), 5.65 - .45 * i, z + .64), (s * (DOOR + 1.5), 5.65 - .45 * i, z + .72), [(0, .17), (1, .15)], c, 12) for i, c in enumerate((BRICK, OCHRE, COLD))]
        p.turn((s * (DOOR + .3), DOOR_H + 1.9, z + .9), (s * (DOOR + .3), DOOR_H + 2.3, z + .9), [(0, .2), (.7, .2), (1, .08)], AMBER, 12)
        p.box((s * (DOOR + 1.5), 1.6, z + .45), (.6, .9, .25), YELLOW); p.box((s * (DOOR + 1.5), 1.6, z + .585), (.5, .8, .02), DARK); [p.turn((s * (DOOR + 1.5), 1.35 + .25 * i, z + .59), (s * (DOOR + 1.5), 1.35 + .25 * i, z + .65), [(0, .07), (1, .06)], (REDLIT, GREY, COLD)[i], 8) for i in range(3)]
        # Antincendio, aria e idraulica, con le calate e le flange.
        a, b = s * (DOOR + 1.1), s * (HW - .6)
        for y, r, c in ((9.2, .13, RED), (8.75, .08, GREY), (8.45, .08, BLUE)):
            p.cyl((a, y, z + .4), (b, y, z + .4), r, c, 8)
            for i in range(8): x = a + (b - a) * (i + .5) / 8; p.cyl((x - .05, y, z + .4), (x + .05, y, z + .4), r * 1.5, DARK, 8)
        for i in range(8): x = a + (b - a) * i / 7.5; p.box((x, 8.8, z + .2), (.07, 1.2, .07), DARK); p.box((x, 8.8, z + .3), (.07, .07, .3), DARK)
        for x, y, c, r in ((13, 9.2, RED, .11), (12.4, 8.75, GREY, .06), (12.1, 8.45, BLUE, .06)): p.cyl((s * x, y, z + .4), (s * x, 1.3, z + .4), r, c, 8)
        p.box((s * 13, 1.1, z + .4), (.6, .8, .34), RED); p.box((s * 13, 1.1, z + .58), (.5, .66, .03), GLASS); p.box((s * 12.25, 1.15, z + .35), (.5, .5, .24), GREY)
        # Ventilatori a parete, dentro la loro cornice.
        x = s * 20; p.box((x, 14.8, z + .25), (3.6, 1.9, .3), DARK)
        for d in (-.9, .9):
            p.turn((x + d, 14.8, z + .36), (x + d, 14.8, z + .6), [(0, .84), (.9, .84), (.9, .74), (0, .74)], GREY, 20)
            for k in range(6): t = TAU * k / 6 + .3 * d; p.beam((x + d + .1 * math.cos(t), 14.8 + .1 * math.sin(t), z + .46), (x + d + .7 * math.cos(t), 14.8 + .7 * math.sin(t), z + .5), .2, .03, STEEL)
            p.turn((x + d, 14.8, z + .42), (x + d, 14.8, z + .6), [(0, .15), (1, .1)], YELLOW, 10)
        # Quadri elettrici ai piedi della parete, con le spie.
        for i in range(4):
            x = s * (25.2 + .95 * i)
            if s < 0: p.box((x, 1.35, z + .75), (.88, 2.3, .6), GREY, bevel=.015); p.box((x, 1.35, z + 1.06), (.76, 2.1, .02), SLATE); p.box((x + .3, 1.4, z + 1.09), (.04, .3, .04), DARK); p.box((x, .1, z + .75), (.9, .2, .62), DARK); [p.box((x - .25 + .13 * k, 2.15, z + 1.08), (.05, .05, .02), (AMBER, COLD, COLD)[k]) for k in range(3)]; p.cyl((x, 2.5, z + .6), (x, 4.2, z + .4), .05, RUBBER, 6)
    # Numeri delle baie, alti sulla parete, nella campata di ognuna.
    for b in BAYS:
        if not b['titan'] and b['x']: x = math.copysign(20 if abs(b['x']) > 12 else 12.3, b['x']); p.words(f"0{b['id']}", lambda u, v, x=x: (x + u, 11.7 + v, z + .1), 2.1, WHITE)
    # Cabina di controllo: sala vetrata accesa, a sbalzo, con la scala.
    x0, x1, y0, y1, d = 22.4, 29.4, 5.2, 7.9, 2.1; zz = z + d
    p.box(((x0 + x1) / 2, y0 - .12, z + d / 2 + .1), (x1 - x0 + .5, .24, d + .7), STEEL); p.box(((x0 + x1) / 2, y1 + .12, z + d / 2), (x1 - x0 + .3, .24, d + .3), SLATE); p.box(((x0 + x1) / 2, y0 + .4, zz), (x1 - x0, .8, .1), SLATE)
    p.box((x0, y0 + 1.35, z + d / 2), (.1, 2.7, d), SLATE); p.box((x1, y0 + 1.35, z + d / 2), (.1, 2.7, d), SLATE); p.box(((x0 + x1) / 2, y0 + 1.75, z + .4), (x1 - x0 - .2, 1.8, .04), LIT)
    for i in range(7): x = x0 + .5 + i; p.box((x, y0 + 1.75, z + .46), (.72, .5, .04), COLD if i % 3 else GLASS); p.box((x, y0 + .95, z + 1.3), (.8, .3, .7), DARK)
    for i in range(8): p.box((x0 + i, y0 + 1.75, zz), (.07, 1.9, .1), DARK)
    p.box(((x0 + x1) / 2, y1 - .15, zz), (x1 - x0, .3, .1), SLATE); p.rail((x0 - .1, y0, zz + .32), (x1 + .1, y0, zz + .32)); [p.beam((x, y0 - .2, zz), (x, y0 - 1.9, z + .1), .14, .2, STEEL) for x in (x0 + .3, (x0 + x1) / 2, x1 - .3)]
    for i in range(18): f = i / 18; p.box((x0 - .5 - 3.4 * (1 - f), .25 + (y0 - .2) * f, z + 1.6), (.3, .05, .9), GRATE)
    for e in (1.15, 2.05): p.beam((x0 - 4, .1, z + e), (x0 - .3, y0 - .1, z + e), .05, .22, YELLOW); p.beam((x0 - 4, .8, z + e), (x0 - .3, y0 + .6, z + e), .04, .04, YELLOW); [p.beam((x0 - 4 + 3.7 * i / 5, .1 + (y0 - .2) * i / 5, z + e), (x0 - 4 + 3.7 * i / 5, .8 + (y0 - .2) * i / 5, z + e), .03, .03, YELLOW) for i in range(6)]

def insegna():
    """La lastra col nome dell'hangar, appesa davanti all'anta arrotolata. La scritta ce la mette il programma: il nome cambia."""
    p = Part('insegna'); y, z = 11.35, BACK + .95; p.box((0, y, z), (8, 1.9, .1), DARK)
    for s in (-1, 1): p.box((0, y + s * .93, z + .03), (8.1, .1, .18), STEEL); p.box((s * 4, y, z + .03), (.1, 1.96, .18), STEEL); [p.beam((s * x, y + .95, z), (s * x, 13, z - .1), .04, .04, GREY) for x in (1.4, 3.6)]
    for x in (-3, -1, 1, 3): p.beam((x, y + .95, z), (x, y + 1.15, z + .55), .04, .04, DARK); p.box((x, y + 1.13, z + .55), (.7, .07, .16), DARK); p.box((x, y + 1.09, z + .55), (.6, .02, .11), LIT)

def mesh_of(p): me = bpy.data.meshes.new('m'); p.bm.to_mesh(me); return me

# ---------------------------------------------------------------- arredi
def container(p, x, y, z, face, paint, rnd, label=None):
    """Da dodici metri, lungo z: greca vera sul lato che guarda la corsia, blocchi d'angolo, porte con le aste."""
    L, H, W = 3.7, .78, .74; f = face; xs = x + f * W / 2; n = 15; prof = []
    for i in range(n): a = z - L / 2 + .06 + (L - .12) * i / n; w = (L - .12) / n; prof += [(a, 0), (a + w * .3, 0), (a + w * .5, 1), (a + w * .8, 1)]
    prof.append((z + L / 2 - .06, 0)); bm = bmesh.new(); r = [[bm.verts.new(C(xs - f * (.012 + .03 * d), yy, zz)) for zz, d in prof] for yy in (y + .06, y + H - .05)]
    for i in range(len(prof) - 1): bm.faces.new((r[0][i], r[0][i + 1], r[1][i + 1], r[1][i])[::f])
    for q in bm.faces: q.material_index = paint
    me = bpy.data.meshes.new('c'); bm.to_mesh(me); bm.free(); p.bm.from_mesh(me)
    p.box((x - f * .06, y + H / 2, z), (W - .16, H - .04, L - .06), paint)
    for yy, h in ((y + .035, .07), (y + H - .03, .06)): p.box((xs - f * .025, yy, z), (.05, h, L), paint)
    for e in (-1, 1):  # montanti e blocchi d'angolo: solo quelli che si vedono dalla corsia
        p.box((x + f * (W / 2 - .03), y + H / 2, z + e * (L / 2 - .03)), (.06, H, .06), paint); [p.box((x + f * (W / 2 - .032), yy, z + e * (L / 2 - .035)), (.075, .055, .09), GREY) for yy in (y + .028, y + H - .028)]
    e = z + L / 2
    for i in (-.18, .18): p.box((x + i, y + H / 2, e - .02), (.34, H - .1, .03), paint); [p.box((x + i + k, y + H / 2, e + .01), (.018, H - .08, .018), GREY) for k in (-.09, .07)]; p.box((x + i - .05, y + .3, e + .02), (.12, .02, .015), GREY)
    if label: p.words(label, lambda u, v: (xs + f * .004, y + H * .53 + v, z - f * u), .4, WHITE, 1.1)

def drum(p, x, z, c, y=0., lie=False):
    if lie: p.turn((x - .14, y + .09, z), (x + .14, y + .09, z), [(0, .085), (.05, .09), (.33, .09), (.35, .096), (.37, .09), (.64, .09), (.66, .096), (.68, .09), (.95, .09), (1, .085)], c, 12)
    else: p.turn((x, y, z), (x, y + .28, z), [(0, .085), (.05, .09), (.33, .09), (.35, .096), (.37, .09), (.64, .09), (.66, .096), (.68, .09), (.95, .09), (1, .085), (1, .075), (.97, .07)], c, 12); p.cyl((x + .04, y + .27, z), (x + .04, y + .285, z), .015, GREY, 6)
def pallet(p, x, z, ry=0.):
    c, s = math.cos(ry), math.sin(ry); at = lambda i, j: (x + i * c + j * s, z - i * s + j * c)
    for i in range(5): a = at(0, -.15 + .075 * i); p.box((a[0], .042, a[1]), (.36, .008, .05), WOOD, ry=ry)
    for i in (-.15, 0, .15): a = at(i, 0); p.box((a[0], .02, a[1]), (.04, .036, .36), WOOD, ry=ry)
def crate(p, x, z, w, h, d, c, y=0., ry=0.):
    p.box((x, y + h / 2, z), (w, h, d), c, ry=ry); cs, sn = math.cos(ry), math.sin(ry)
    for i in (-1, 1):
        for j in (-1, 1): p.box((x + i * w / 2 * cs + j * d / 2 * sn, y + h / 2, z - i * w / 2 * sn + j * d / 2 * cs), (.035, h + .01, .035), DARK, ry=ry)
    for yy in (.06, h - .06): p.box((x, y + yy, z), (w + .02, .03, d + .02), DARK, ry=ry)
def reel(p, x, z):
    for d in (-.2, .2): p.turn((x + d - .02, .42, z), (x + d + .02, .42, z), [(0, .42), (1, .42)], WOOD, 18)
    p.turn((x - .18, .42, z), (x + .18, .42, z), [(k / 8, .3 + .012 * (k % 2)) for k in range(9)], RUBBER, 18); p.cyl((x - .24, .42, z), (x + .24, .42, z), .05, GREY, 8)
def cabinet(p, x, z, face, c):
    p.box((x, .29, z), (.34, .46, .62), c, bevel=.01); p.box((x, .535, z), (.36, .03, .64), DARK)
    for i in range(5): p.box((x + face * .175, .12 + .085 * i, z), (.012, .072, .56), c); p.box((x + face * .19, .145 + .085 * i, z), (.015, .012, .4), GREY)
    for i in (-1, 1): [p.cyl((x + i * .12, .035, z + j * .24), (x + i * .12 + .03, .035, z + j * .24), .035, RUBBER, 8) for j in (-1, 1)]
    p.box((x, .59, z - .12), (.18, .08, .24), RED); p.cyl((x, .58, z + .18), (x + .1, .58, z + .12), .02, GREY, 6)
def shelf(p, x, z, face, rnd):
    """Scaffale di ricambi, tre piani, lungo z."""
    for i in (-1, 1): [p.box((x + j * .3, 1.1, z + i * 1.45), (.06, 2.2, .06), BLUE) for j in (-1, 1)]; p.beam((x - .3, .2, z + i * 1.45), (x + .3, 1.1, z + i * 1.45), .03, .03, BLUE); p.beam((x + .3, 1.1, z + i * 1.45), (x - .3, 2.0, z + i * 1.45), .03, .03, BLUE)
    for y in (.35, 1.05, 1.75):
        for j in (-1, 1): p.box((x + j * .3, y, z), (.05, .09, 2.9), YELLOW)
        p.box((x, y + .05, z), (.6, .02, 2.86), GRATE); a = -1.3
        while a < 1.1:
            w = rnd.uniform(.25, .55); h = rnd.uniform(.18, .48); c = rnd.choice((GREEN, SLATE, WOOD, GREY, BRICK, OCHRE))
            if rnd.random() < .75: crate(p, x, z + a + w / 2, .45, h, w * .9, c, y + .06) if rnd.random() < .7 else p.turn((x, y + .06, z + a + w / 2), (x, y + .06 + h, z + a + w / 2), [(0, w * .4), (.2, w * .42), (.25, w * .3), (.8, w * .3), (.85, w * .38), (1, w * .3)], GREY, 12)
            a += w + .05

def arredi():
    p = Part('arredi'); rnd = random.Random(3); paints = (BRICK, BLUE, GREEN, OCHRE, SLATE, TEAL, GREY); labels = iter(('AEGIS', 'NORDVIK', 'AEGIS', 'TERRA CARGO', 'AEGIS', 'NORDVIK'))
    for side, a, b in ((-1, -9, 3.5), (-1, 13, 21.5), (1, -12, -3.5), (1, 1, 9.5), (1, 13, 21.5), (-1, 30, 46), (1, 30, 46)):
        z = a + 1.85
        while z + 1.85 <= b:
            for row in (0, 1):
                for k in range(max(1, int(rnd.random() * (5 if row == 0 else 3.4)))): container(p, side * (HW - 1.55 - row * .8), .02 + k * .8, z + rnd.uniform(-.06, .06), -side, rnd.choice(paints), rnd, next(labels, None) if row == 1 and k == 0 and rnd.random() < .5 else None)
            z += 3.95
    for side, z in ((-1, 6.2), (-1, 9.8), (1, -14.6), (1, -1.3)): shelf(p, side * (HW - 1.4), z, -side, rnd)
    # Lungo la parete di fondo e ai piedi delle torri di servizio: fusti, casse, bobine, carrelli.
    for x, z in ((-11.2, -22.6), (-11.5, -22.35), (-11, -22.3), (-11.35, -22.8), (18.9, -22.4), (19.2, -22.5), (19.05, -22.15), (30.3, 11.2), (30.6, 11.4), (30.4, 11.6), (-30.4, -11), (-30.6, -10.7)): drum(p, x, z, rnd.choice((BLUE, RED, OCHRE, GREEN)))
    drum(p, 19.6, -22.1, BLUE, lie=True)
    for x, z in ((-14.6, -22.4), (-20.6, -22.5), (-21.2, -22.4), (14.4, -22.5), (-30.4, -13.4), (30.4, -17), (30.4, 25), (-30.3, 25.6)): pallet(p, x, z); crate(p, x, z, .34, rnd.uniform(.25, .5), .34, rnd.choice((WOOD, GREEN, SLATE)), .05)
    for x, z in ((-22.6, -22.3), (-30.5, 11.6), (30.4, -20)): reel(p, x, z)
    for x, z, f in ((-19.4, -21.9, 1), (-13.4, -21.9, 1), (13.6, -21.9, -1), (-30.6, -15.4, 1), (30.6, 23, -1), (30.6, 10.2, -1)): cabinet(p, x, z, f, rnd.choice((RED, BLUE, SLATE)))
    for x, z in ((-30.2, -18.5), (30.2, -18.6)): crate(p, x, z, .9, .7, 1.8, GREEN); crate(p, x, z - .3, .7, .4, .9, SLATE, .71)
    for x, z in ((-DOOR - 1.9, -21.6), (DOOR + 1.9, -21.6), (-10.4, -16), (10.4, -16)):  # coni e new jersey davanti al portone
        p.box((x, .012, z), (.16, .024, .16), BLACK); p.turn((x, .02, z), (x, .26, z), [(0, .06), (.35, .044), (.35, .046), (.6, .032), (.6, .03), (1, .012)], OCHRE, 10)

def servizio(name, x, z):
    """Torre a traliccio accanto al Titan: due ballatoi con parapetti e la scala a gabbia."""
    p = Part(name); h, H = 1.6, 12
    for a in (-h, h):
        for b in (-h, h): p.box((x + a, H / 2, z + b), (.24, H, .24), STEEL); p.box((x + a, .06, z + b), (.55, .12, .55), DARK)
    for y in range(3, 13, 3):
        for d in (-h, h):
            p.box((x, y, z + d), (h * 2, .16, .12), STEEL); p.box((x + d, y, z), (.12, .16, h * 2), STEEL)
            for a, b in ((-h, h), (h, -h)): p.beam((x + a, y - 3, z + d), (x + b, y, z + d), .07, .07, STEEL)
            p.beam((x + d, y - 3, z - h), (x + d, y, z + h), .07, .07, STEEL); p.box((x, y - 1.5, z + d), (.4, .4, .05), DARK)
    for y in (5, 10):
        w = h + .6; p.box((x, y + .06, z), (w * 2, .08, w * 2), GRATE)
        for a, b in (((-w, -w), (w, -w)), ((w, -w), (w, w)), ((w, w), (-w, w)), ((-w, w), (-w, -w))): p.rail((x + a[0], y + .1, z + a[1]), (x + b[0], y + .1, z + b[1]), .42)
        for i in range(-3, 4): p.box((x + i * .6, y, z), (.06, .1, w * 2), STEEL)
        crate(p, x - .9, z - 1, .5, .4, .4, OCHRE, y + .1); p.box((x + 1, y + .45, z - 1.7), (.7, .7, .3), SLATE); p.box((x + 1, y + .55, z - 1.54), (.5, .3, .02), COLD)
        for i in (-1, 1): p.box((x + i * (w - .15), y - .1, z + w - .1), (.3, .12, .16), DARK); p.box((x + i * (w - .15), y - .17, z + w - .1), (.24, .02, .12), LIT)
    lx = x + math.copysign(h + .28, x)
    for d in (-.18, .18): p.box((lx, 5.2, z + d), (.04, 10.4, .04), YELLOW)
    for i in range(46): p.box((lx, .25 + i * .22, z), (.03, .025, .34), YELLOW)
    for i in range(12): y = 1.5 + i * .72; s = math.copysign(1, x); p.rings([[(lx + s * r * math.sin(t), y + e, z + r * math.cos(t)) for r, t in [(.34, pi * k / 6) for k in range(7)] + [(.32, pi * k / 6) for k in range(6, -1, -1)]] for e in (0, .05)], YELLOW)
    p.words('MAX 40 t', lambda u, v: (x + u, 9.3 + v, z + h + .13), .5, YELLOW); p.box((x, H + .1, z), (h * 2 + .3, .1, h * 2 + .3), DARK)
    p.turn((x + h, H + .15, z + h), (x + h, H + .5, z + h), [(0, .12), (.7, .12), (1, .04)], REDLIT, 10)

def ombelicale(bay):
    """Torre ombelicale dietro una baia: traliccio, braccio a sbalzo con i fasci di cavi, faro di lavoro, quadro e avvolgitubo ai piedi."""
    p = Part(f"torre-{bay['id']}"); inner = 1 if bay['x'] < 0 else -1; x, z, H, h = inner * 3.7, -7., 8.6, .42; W = lambda a, y, b: world(bay, a, b, y); yaw = bay['yaw']
    for a in (-h, h):
        for b in (-h, h): p.beam(W(x + a, 0, z + b), W(x + a, H, z + b), .12, .12, STEEL)
    for y in range(1, 9):
        for a0, b0, a1, b1 in ((-h, h, h, h), (h, -h, -h, -h), (-h, -h, -h, h), (h, h, h, -h)): p.beam(W(x + a0, y - 1, z + b0), W(x + a1, y, z + b1), .045, .045, STEEL); p.beam(W(x + a0, y, z + b0), W(x + a1, y, z + b1), .06, .06, STEEL)
    p.box(W(x, .12, z), (1.3, .24, 1.3), CONCRETE, ry=yaw); p.box(W(x, H + .05, z), (1.1, .1, 1.1), DARK, ry=yaw); t = Vector((-x, 0, -z)).normalized(); L = 4.8; n = Vector((-t.z, 0, t.x))
    P = lambda k, y, o=0.: W(x + t.x * k + n.x * o, y, z + t.z * k + n.z * o); y0 = H - .6
    for o in (-.16, .16): p.beam(P(-.9, y0, o), P(L, y0, o), .09, .2, YELLOW)
    for i in range(9): p.beam(P(-.9 + i * .7, y0, -.16), P(-.9 + i * .7, y0, .16), .06, .1, YELLOW)
    p.beam(P(0, H + 1.1), P(0, H), .14, .14, YELLOW); p.beam(P(0, H + 1.05), P(L * .8, y0 + .1), .035, .035, DARK); p.beam(P(0, H + 1.05), P(-.85, y0 + .1), .035, .035, DARK); p.beam(P(0, H - 2.6), P(L * .5, y0 - .1), .08, .1, YELLOW); p.box(P(-.8, y0 - .2), (.5, .5, .5), DARK, ry=yaw)
    for o, c in ((-.14, RUBBER), (0, RED), (.14, RUBBER)):
        pts = [Vector(P(L * k / 10, y0 - .25 - .75 * math.sin(k / 10 * pi) - .1 * k / 10 - .12 * abs(o) * 5, o)) for k in range(11)]
        for a, b in zip(pts, pts[1:]): p.cyl(a, b, .05, c, 6)
        p.cyl(pts[-1], pts[-1] - Vector((0, 1.1, 0)), .05, c, 6); p.cyl(pts[-1] - Vector((0, 1.1, 0)), pts[-1] - Vector((0, 1.32, 0)), .075, GREY, 8)
    p.box(P(L, y0 - .22), (.5, .2, .4), DARK, ry=yaw); p.box(P(L, y0 - .33), (.4, .03, .3), LIT, ry=yaw)
    p.box(W(x + .95, .75, z), (.5, 1.3, .7), GREY, ry=yaw, bevel=.012); p.box(W(x + .95, 1.1, z + .36), (.36, .3, .02), COLD, ry=yaw)
    p.turn(W(x - 1.05, .5, z - .16), W(x - 1.05, .5, z + .16), [(0, .42), (.08, .42), (.1, .32), (.9, .32), (.92, .42), (1, .42)], RED, 16); p.box(W(x - 1.05, .1, z), (.7, .2, .4), DARK, ry=yaw)
    for i in range(24): p.box(W(x, .4 + i * .33, z + h + .07), (.3, .025, .025), YELLOW, ry=yaw)

def carroponte():
    """La trave del carroponte, centrata su z = 0: la muove `HangarMachines`, con il paranco e il gancio di `macchine.glb`."""
    p = Part('carroponte'); span = HW * 2 - 1.8; y = CRANE_Y
    for d in (-.65, .65):
        p.box((0, y, d), (span, 1.0, .4), YELLOW); [p.box((0, y + e, d), (span, .07, .56), YELLOW) for e in (-.52, .52)]; p.box((0, y + .58, d), (span, .07, .12), GREY)
        for i in range(21): p.box((-span / 2 + 1.5 + i * 2.96, y, d + math.copysign(.215, d)), (.06, .96, .04), OCHRE)
    p.box((0, y + .48, 1.35), (span, .05, .7), GRATE); [p.rail((-span / 2 + 6.22 * i, y + .5, 1.68), (-span / 2 + 6.22 * (i + 1), y + .5, 1.68), .4, every=1.6) for i in range(10)]
    for s in (-1, 1):
        x = s * (HW - 1.1); p.box((x, y - .12, 0), (.7, .74, 3.6), YELLOW); [p.box((x, y - .1, e * 1.86), (.5, .5, .14), BLACK) for e in (-1, 1)]
        for d in (-1.35, 1.35): p.turn((s * (HW - .72), y - .02, d), (s * (HW - 1.02), y - .02, d), [(0, .26), (.2, .26), (.25, .2), (.75, .2), (.8, .26), (1, .26)], DARK, 14)
        p.box((s * (HW - 2), y + .75, 1.35), (1.4, .5, .5), SLATE)
        for i in range(8): a = s * (HW - 3.2 - i * .35); p.rings([[(a + q, y + e, .86 + w) for q, e in ((0, -.45), (.18, -.45), (.38, .45), (.2, .45))] for w in (0, .02)], BLACK)
        p.box((s * 14, y - .6, 0), (.5, .12, .4), DARK)
    for d, m in ((.87, 1), (-.87, -1)):
        for x in (-11, 11): p.words('AEGIS   40 t', lambda u, v, x=x, d=d, m=m: (x + u * m, y + v, d), .62, BLACK)

# ---------------------------------------------------------------- baie
def piattaforma(tag, R):
    """Fianco e corona della piattaforma girevole (il piano è il disco `piano`, con la sua trama)."""
    p = Part('bordo-' + tag); body = DECK_Y - .03; n = 96 if R < 6 else 132; ring = lambda r, y, k=0.: [(r * math.cos(TAU * (i + k) / n), y, r * math.sin(TAU * (i + k) / n)) for i in range(n)]
    def band(a, b, mat):
        bm = bmesh.new(); u, w = ([bm.verts.new(C(*q)) for q in r] for r in (a, b))
        for i in range(n): f = bm.faces.new((u[i], w[i], w[(i + 1) % n], u[(i + 1) % n])); f.material_index = mat(i) if callable(mat) else mat
        me = bpy.data.meshes.new('b'); bm.to_mesh(me); bm.free(); p.bm.from_mesh(me)
    band(ring(R - .02, 0), ring(R - .02, .07), DARK); band(ring(R - .02, .07), ring(R - .05, .09), DARK); band(ring(R - .05, .09), ring(R - .05, .13), lambda i: AMBER if i % 4 < 2 else BLACK); band(ring(R - .05, .13), ring(R, .15), STEEL); band(ring(R, .15), ring(R, body - .02), lambda i: STEEL if i % 8 else DARK); band(ring(R, body - .02), ring(R - .02, body), GREY)
    # Corona: strisce di pericolo inclinate, tante quante ne vuole la circonferenza.
    band(ring(R - .02, body), ring(R - .07, body), GREY); n = round(TAU * R / .17) // 2 * 2; band(ring(R - .07, body + .001), ring(R - .15, body + .001, 1.1), lambda i: YELLOW if i % 2 else BLACK); band(ring(R - .15, body + .001, 1.1), ring(R - .22, body + .001, 1.1), DARK); band(ring(R - .22, body, 0), ring(R - .22, DECK_Y, 0), GREY)

def ponteggi(tag, k):
    """Due ponteggi accanto al mech. Le quote dei piani sono quelle di `gantryLayout`: la squadra ci sta in piedi."""
    p = Part('ponteggi-' + tag); x, z, h, H = 3.2 * k, -1.5 * k, .5, 3.7 * k; decks = round(5 * H / 3.7); step = H / decks; R = .34; Y = lambda i: DECK_Y + i * step
    for s in (-1, 1):
        cx = s * x
        for a in (-h, h):
            for b in (-h, h): p.box((cx + a, DECK_Y + (H + R) / 2, z + b), (.045, H + R, .045), YELLOW); p.box((cx + a, DECK_Y + .015, z + b), (.13, .03, .13), DARK)
        for i in range(1, decks + 1):
            y = Y(i); p.box((cx, y, z), (h * 2 + .1, .03, h * 2 + .1), GRATE); p.box((cx, y - .03, z + h), (h * 2, .05, .03), YELLOW); p.box((cx, y - .03, z - h), (h * 2, .05, .03), YELLOW)
            for a, b in (((-h, -h), (h, -h)), ((-h, h), (h, h)), ((-h, -h), (-h, h)), ((h, -h), (h, h))):
                for e, w in ((R, .024), (R * .5, .016)): p.beam((cx + a[0], y + e, z + a[1]), (cx + b[0], y + e, z + b[1]), w, w, YELLOW)
                p.beam((cx + a[0], y + .035, z + a[1]), (cx + b[0], y + .035, z + b[1]), .01, .05, YELLOW)
            p.beam((cx - h, y - step, z - h), (cx + h, y, z - h), .022, .022, GREY); p.beam((cx + h * (i % 2 * 2 - 1), y - step, z - h), (cx + h * (i % 2 * 2 - 1), y, z + h), .022, .022, GREY)
            p.box((cx, y - .05, z + h + .03), (.16, .04, .05), DARK); p.box((cx, y - .075, z + h + .03), (.13, .012, .035), AMBER if i == decks else LIT)
            for r in range(1, 7): p.box((cx + s * (h + .04), y - step + r * step / 7, z), (.018, .014, .17), GREY)
        for d in (-.09, .09): p.box((cx + s * (h + .04), DECK_Y + H / 2, z + d), (.024, H, .024), GREY)
        for lv in (round(decks * .5), decks - 1):
            r = x * .3; y = Y(lv); m = cx - s * (h + r / 2); zz = z + h * .5; p.box((m, y, zz), (r, .03, .3), GRATE); a, b = cx - s * h, cx - s * (h + r)
            for d in (-.15, .15): p.box((m, y - .03, zz + d), (r, .05, .02), YELLOW); [p.beam((a, y + e, zz + d), (b, y + e, zz + d), .02, .02, YELLOW) for e in (R, R * .5)]; p.box((b, y + R / 2, zz + d), (.024, R, .024), YELLOW)
            p.beam((a, y - .32, zz), (b + s * .1, y - .03, zz), .03, .04, YELLOW); p.box((b, y + R + .03, zz + .15), (.045, .045, .045), LIT)
        crate(p, cx + s * .28, z - .3, .26, .14, .2, RED, Y(2) + .015); crate(p, cx + s * .25, z + .1, .24, .2, .3, SLATE, Y(decks - 1) + .015)

def sala():
    """Pavimento della sala del mech, per una piattaforma di raggio 4,6: lastre scure a settori, cerchi incassati."""
    p = Part('sala'); R = 4.6; n = 96; rr = [0, .8, 1.02, 1.34, 1.36, 1.88, 1.9, 2.68, 2.7, 4, 6, 9]
    for j, (a, b) in enumerate(zip(rr, rr[1:])):
        mat = SLATE if j in (3, 5, 7) else FLOOR
        for i in range(n):
            q = [(a, i), (b, i), (b, i + 1), (a, i + 1)] if a else [(b, i), (b, i + 1), (0, 0)]; p.quad([(R * r * math.cos(TAU * k / n), 0, R * r * math.sin(TAU * k / n)) for r, k in q], mat)

# ---------------------------------------------------------------- vernice a terra
def vernice():
    p = Piece('vernice'); p.quad = lambda pts, m: Part.quad(p, pts, m); Y = .012
    def patch(x, z, w, d, m, yaw=0.): c, s = math.cos(yaw), math.sin(yaw); p.quad([(x + a * c + b * s, Y, z - a * s + b * c) for a, b in ((-w / 2, -d / 2), (-w / 2, d / 2), (w / 2, d / 2), (w / 2, -d / 2))], m)
    def words(t, x, z, size, m, yaw=0.): Part.words(p, t, lambda u, v: (x + u * math.cos(yaw) - v * math.sin(yaw), Y, z - u * math.sin(yaw) - v * math.cos(yaw)), size, m)
    def free(x, z, own): return all(b is own or math.hypot(x - b['x'], z - b['z']) > b['r'] + 1.3 for b in BAYS)
    for b in BAYS:
        r = b['r'] + .55; n = 48
        for i in range(n):  # cerchio di rispetto tratteggiato, giallo e nero
            t0, t1 = TAU * i / n, TAU * (i + .62) / n; q = [(b['x'] + e * math.cos(t), Y, b['z'] + e * math.sin(t)) for e, t in ((r, t0), (r, t1), (r + .13, t1), (r + .13, t0))]
            if free(q[0][0], q[0][2], b): p.quad(q, YELLOW)
        z = b['r'] + 3.8
        while z < b['target'] - 1:
            for s in (-1, 1): a = world(b, s * 2.6, z); free(a[0], a[2], b) and patch(a[0], a[2], .9, .06, WHITE, b['yaw'])
            z += 2.5
        a = world(b, 0, b['target'] + 2); patch(a[0], a[2], 5.6, .08, WHITE, b['yaw'])
        if not b['titan']: a = world(b, 0, b['r'] + 2.1); words(f"0{b['id']}", a[0], a[2], 1.9, WHITE, b['yaw']); [patch(*[(w := world(b, s * 1.6, b['r'] + 2.1))[0], w[2]], .08, 1.5, YELLOW, b['yaw']) for s in (-1, 1)]
    for z in (19.5, 25): patch(0, z, HW * 2 - 5, .09, YELLOW)
    x = -HW + 5
    while x < HW - 4: patch(x, 22.25, .9, .07, WHITE); x += 1.7
    for x in (-18, -6, 6, 18):  # frecce di marcia nelle due corsie
        for z, s in ((20.9, 1), (23.6, -1)): patch(x - s * .3, z, 1.1, .12, WHITE); p.quad([(x + s * .9, Y, z), (x + s * .2, Y, z - .32), (x + s * .2, Y, z + .32)][::s], WHITE)
    for s in (-1, 1): patch(s * (HW - 2.75), -.5, .07, 46, YELLOW); [patch(s * (HW - 2.4), -22 + 2 * i, .5, .07, YELLOW, .8) for i in range(23)]; words('PASSAGGIO', s * (HW - 3.1), 11.4, .5, WHITE, s * pi / 2)
    i = 0; x = -DOOR + .3
    while x < DOOR - .2: q = [(x, Y, BACK + .9), (x + .42, Y, BACK + .9), (x + 1.0, Y, BACK + 2.1), (x + .58, Y, BACK + 2.1)]; p.quad(q[::-1], YELLOW if i % 2 == 0 else BLACK); x += .42; i += 1
    for z in (BACK + .82, BACK + 2.18): patch(0, z, DOOR * 2, .08, YELLOW)
    words('TITAN', 0, BACK + 3.1, 1.1, WHITE)
    for s in (-1, 1): patch(s * 1.9, 13, .09, 11, YELLOW); [patch(s * 9.8 + e[0], -19.6 + e[1], *e[2], YELLOW) for e in ((-1.5, 0, (.09, 3)), (1.5, 0, (.09, 3)), (0, -1.5, (3.09, .09)), (0, 1.5, (3.09, .09)))]; words('CARICO', s * 9.8, -17.7, .55, WHITE)
    for i in range(9): patch(-1.6 + .4 * i, 17.4, .2, 1.6, WHITE)
    words('LIMITE 10 km/h', -10, 26.1, .8, WHITE); words('AEGIS', 14, 27.2, 2.2, WHITE)

# ---------------------------------------------------------------- luce
def objects():
    """Da pezzi a oggetti, con la vernice nell'attributo `Vernice`."""
    pal = np.array([COL[k] for k in NAMES], np.float32); got = {}
    for name, p in tempra.parts.items():
        bmesh.ops.triangulate(p.bm, faces=[f for f in p.bm.faces if len(f.verts) > 4]); me = bpy.data.meshes.new(name); p.bm.to_mesh(me); idx = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', idx)
        size = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', size); of = np.repeat(idx, size); rnd = random.Random(name); tone = np.repeat(np.array([rnd.uniform(.97, 1.03) for _ in idx], np.float32), size)
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        c = np.ones((len(of), 4), np.float32); c[:, :3] = np.clip(pal[of] * np.where(of < GLOW, tone, 1)[:, None], 0, 2); me.color_attributes.new('Vernice', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', c.ravel()); me['glow'] = 1
        me.polygons.foreach_set('material_index', (idx >= GLOW).astype(np.int32)); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(38)); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); got[name] = o; me.calc_loop_triangles(); print('TRI', name, len(me.loop_triangles))
    return got

K = 17  # pixel di luce per unità
def shell_mesh():
    """Pavimento e pareti: `trama` è la UV della texture ripetuta, `luce` quella dell'atlante della luce (80 x 117 unità)."""
    D = FRONT - BACK; AW, AH = 80, 117; out = {}
    def make(name, faces):
        me = bpy.data.meshes.new(name); v, f, a, b = [], [], [], []
        for pts, t, l in faces: f.append(tuple(range(len(v), len(v) + 4))); v += [tuple(C(*p)) for p in pts]; a += t; b += l
        me.from_pydata(v, [], f); u = me.uv_layers.new(name='trama'); w = me.uv_layers.new(name='luce'); u.data.foreach_set('uv', [q for p in a for q in p]); w.data.foreach_set('uv', [q for p in b for q in (p[0] / AW, p[1] / AH)]); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); out[name] = o
    q = lambda x, z: (x, 0, z); w = HW + 1
    make('pavimento', [([q(-w, FRONT), q(w, FRONT), q(w, BACK), q(-w, BACK)], [(-w / 8, -FRONT / 8), (w / 8, -FRONT / 8), (w / 8, -BACK / 8), (-w / 8, -BACK / 8)], [(80, 0), (80, 66), (0, 66), (0, 0)])])
    def wall(x0, x1, y0, y1, at, lm): return ([at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], [(x0 / 16, y0 / 17), (x1 / 16, y0 / 17), (x1 / 16, y1 / 17), (x0 / 16, y1 / 17)], [(lm[0] + x0, lm[1] + y0), (lm[0] + x1, lm[1] + y0), (lm[0] + x1, lm[1] + y1), (lm[0] + x0, lm[1] + y1)])
    make('pareti', [wall(0, D, 0, TOP, lambda a, y: (-HW, y, FRONT - a), (0, 66)), wall(0, D, 0, TOP, lambda a, y: (HW, y, BACK + a), (0, 83))])
    make('parete-fondo', [wall(a, b, y, TOP, lambda t, h: (t, h, BACK), (32, 100)) for a, b, y in ((-HW, -DOOR, 0), (-DOOR, DOOR, DOOR_H), (DOOR, HW, 0))])
    return out, AW * K, AH * K

def lights():
    """Le lampade in fila, un cono su ogni baia (dove li mette anche `Lighting.tsx`), il giorno dal portone e dalle fasce in alto."""
    def lamp(kind, at, aim, power, color, **k):
        l = bpy.data.lights.new('l', kind); l.energy = power; l.color = color
        for a, v in k.items(): setattr(l, a, v)
        o = bpy.data.objects.new('l', l); bpy.context.collection.objects.link(o); o.location = C(*at); d = C(*aim) - C(*at); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); return o
    for x in ROWS: lamp('AREA', (x, LAMP_Y - .08, 14), (x, 0, 14), 2300, (1, .9, .74), shape='RECTANGLE', size=.3, size_y=76)
    for b in BAYS: lamp('SPOT', (b['x'], 13.2, b['z']), (b['x'], 0, b['z']), 5200 if b['titan'] else 3600, (1, .87, .68), spot_size=2 * math.atan(b['r'] * 1.5 / 13), spot_blend=.75, shadow_soft_size=.6)
    lamp('AREA', (0, DOOR_H / 2, BACK - .4), (0, DOOR_H / 2 - 1.5, 0), 6500, (.66, .83, 1), shape='RECTANGLE', size=DOOR * 2 - .4, size_y=DOOR_H - .3)
    for s in (-1, 1): lamp('AREA', (s * (HW - .25), 15, 16), (0, 8, 16), 2600, (.7, .86, 1), shape='RECTANGLE', size=80, size_y=1.2)
    lamp('AREA', (25.9, 6.9, BACK + 2.4), (25, 0, BACK + 9), 260, (1, .82, .5), shape='RECTANGLE', size=6.6, size_y=1.6)

def bake(got, walls, W, H, samples, tex):
    s = bpy.context.scene; trame.device(samples); s.cycles.max_bounces = 6; s.cycles.diffuse_bounces = 5; s.cycles.sample_clamp_indirect = 4; s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
    paint = bpy.data.materials.new('vernice'); paint.use_nodes = True; v = paint.node_tree.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Vernice'; b = paint.node_tree.nodes['Principled BSDF']; b.inputs['Specular IOR Level'].default_value = 0; paint.node_tree.links.new(v.outputs[0], b.inputs['Base Color'])
    for o in got.values(): o.data.materials.append(paint); o.data.materials.append(paint)
    img = bpy.data.images.new('luce', W, H, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    for n, c in (('pavimento', (.21, .205, .195)), ('pareti', (.22, .23, .235)), ('parete-fondo', (.22, .23, .235))):
        m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Specular IOR Level'].default_value = 0; t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; m.node_tree.nodes.active = t; walls[n].data.materials.append(m)
    # Piattaforme e ponteggi stanno in scena sei volte; si cuociono solo quelli delle baie 03 e Titan, che è dove stanno i modelli.
    decks = []
    for b in BAYS:
        tag = 'titan' if b['titan'] else 'standard'; first = b['id'] in (3, 6)
        for n in ('piano-', 'bordo-', 'ponteggi-'):
            o = got[n + tag] if first else bpy.data.objects.new('copia', got[n + tag].data); first or bpy.context.collection.objects.link(o); o.location = C(b['x'], 0, b['z']); o.rotation_euler = (0, 0, b['yaw']); decks.append(o)
    hide = [got[n] for n in ('sala', 'vernice', 'lampade') if n in got]
    for o in hide: o.hide_render = True
    lights(); t0 = time.time()
    def run(objs, **k): bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, **k)
    got['carroponte'].hide_render = True  # si muove: niente ombra sua cotta a terra
    for n in walls: walls[n].data.uv_layers.active = walls[n].data.uv_layers['luce']
    for i, n in enumerate(walls): run([walls[n]], margin=4, use_clear=i == 0, uv_layer='luce'); print('LUCE', n, round(time.time() - t0, 1))
    got['carroponte'].hide_render = False; a = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(H, W, 4)[..., :3].copy()
    s.cycles.samples = samples
    for n, o in got.items():
        if o in hide: continue
        c = o.data.color_attributes.new('Luce', 'FLOAT_COLOR', 'CORNER'); o.data.color_attributes.active_color = c; run([o], target='VERTEX_COLORS'); print('LUCE', n, round(time.time() - t0, 1))
    return a

def blur(a, k):
    g = np.exp(-np.arange(-3 * k, 3 * k + 1) ** 2 / (2 * k * k)); g /= g.sum(); r = len(g) // 2
    for ax in (0, 1): p = np.pad(a, [(r, r) if i == ax else (0, 0) for i in range(3)], 'edge'); a = sum(w * np.take(p, range(i, i + a.shape[ax]), ax) for i, w in enumerate(g))
    return a

def soil(H, W, seed):
    """Sporco largo, più grande della trama ripetuta: rompe la ripetizione."""
    r = np.random.default_rng(seed); out = np.zeros((H, W))
    for cells, w in ((5, .5), (13, .3), (34, .2)):
        g = r.random((round(cells * H / W) + 2, cells + 2)); y, x = np.linspace(0, g.shape[0] - 1.001, H), np.linspace(0, g.shape[1] - 1.001, W); i, j = y.astype(int), x.astype(int); f, k = (y - i)[:, None], (x - j)[None]; f, k = f * f * (3 - 2 * f), k * k * (3 - 2 * k)
        out += w * ((g[i][:, j] * (1 - k) + g[i][:, j + 1] * k) * (1 - f) + (g[i + 1][:, j] * (1 - k) + g[i + 1][:, j + 1] * k) * f)
    return out

def lightmap(a, tex):
    """Sulla luce del pavimento va anche ciò che capita una volta sola: gomme nelle corsie, sporco, bordo scuro delle piattaforme."""
    fl = 66 * K; y, x = np.mgrid[0:fl, 0:a.shape[1]]; X, Z = (y + .5) / K - 33, BACK + (x + .5) / K  # atlante: u = z, v = x
    parts = [(0, fl), (fl, fl + 17 * K), (fl + 17 * K, fl + 34 * K), (fl + 34 * K, a.shape[0])]
    for p, q in parts: a[p:q] = blur(a[p:q], .9)
    m = .72 + .5 * soil(fl, a.shape[1], 3); n = soil(fl, a.shape[1], 8)
    for x0, z0, x1, z1 in ((-27.5, 10.5, 27.5, 24), (-24.5, 12, 24.5, 22.4), (-28.6, -20.5, -24, 24.6), (24, -20.5, 28.6, 24.6)):
        cx, cz, hx, hz = (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2; d = np.maximum(abs(X - cx) - hx, abs(Z - cz) - hz)
        for o in (-.32, .32): m *= 1 - .3 * np.exp(-((d - o) / .13) ** 2) * np.clip(n * 2.2 - .5, 0, 1)
    for b in BAYS: r = np.hypot(X - b['x'], Z - b['z']) - b['r']; m *= 1 - .4 * np.exp(-np.clip(r, 0, None) / .22) * (r > -.3) - .16 * np.exp(-np.clip(r, 0, None) / 1.6) * np.clip(n * 2 - .4, 0, 1)
    a[:fl] *= .74 * m[..., None]  # un filo sotto il vero: i mech devono staccare dal cemento
    for i, (p, q) in enumerate(parts[1:]):
        w = q - p; band = (np.arange(w) + .5) / K; lit = ((band > 14.4) & (band < 15.6)); a[p:q] *= (.8 + .4 * soil(w, a.shape[1], 20 + i))[..., None]
        if i < 2: a[p:q][lit] = np.maximum(a[p:q][lit], np.array((1.35, 1.65, 1.9)) * (.75 + .5 * soil(w, a.shape[1], 30 + i)[lit])[..., None])
    print('LUCE media pavimento', a[:fl].mean((0, 1)), 'max', a.max((0, 1)), 'pareti', a[fl:].mean((0, 1))); noise = np.random.default_rng(1).random(a.shape[:2])[..., None] / 255
    trame.write(os.path.join(tex, 'hangar-luce.webp'), np.clip(trame.srgb(a / 2) + noise - .5 / 255, 0, 1)[::-1], 90)

def finish(got, walls, out):
    """Vernice x luce nei vertici, poi il .glb. Un vertice affogato in un altro pezzo esce nero: prende la luce del resto della sua faccia."""
    for n, o in got.items():
        if not n.startswith('piano-'): [o.data.uv_layers.remove(u) for u in list(o.data.uv_layers)]  # le UV dei testi: la lamiera si proietta da sé
        me = o.data; k = len(me.loops); c = np.empty(k * 4, np.float32); me.color_attributes['Vernice'].data.foreach_get('color', c); c = c.reshape(k, 4)[:, :3]; o.location = (0, 0, 0); o.rotation_euler = (0, 0, 0); o.hide_render = False
        idx = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', idx); size = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', size); glow = np.repeat(idx, size) == 1; face = np.repeat(np.arange(len(size)), size)
        if 'Luce' in me.color_attributes:
            l = np.empty(k * 4, np.float32); me.color_attributes['Luce'].data.foreach_get('color', l); l = np.nan_to_num(l.reshape(k, 4)[:, :3]); lum = l.mean(1); top = np.zeros(len(size)); np.maximum.at(top, face, lum); bad = lum < .25 * top[face]
            mean = np.zeros((len(size), 3)); cnt = np.zeros(len(size)); np.add.at(mean, face[~bad], l[~bad]); np.add.at(cnt, face[~bad], 1); l = np.where(bad[:, None], (mean / np.maximum(cnt, 1)[:, None])[face], l); floor = np.array((.1, .115, .13)); l = np.maximum(l, floor); print('LUCE media', n, l.mean(0).round(2))
            c = np.where(glow[:, None], c, c * l)
        if n == 'sala': p = np.array([me.vertices[l.vertex_index].co[:2] for l in me.loops]); r = np.hypot(*p.T) / 4.6; c = c * (1.5 * np.exp(-np.clip(r - 1, 0, None) ** 2 / .9) + .12)[:, None]
        if n != 'vernice': c = np.sqrt(np.clip(c / 2, 0, 1))
        for a in [a.name for a in me.color_attributes]: me.color_attributes.remove(me.color_attributes[a])
        q = np.ones((k, 4), np.float32); q[:, :3] = c; col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); col.data.foreach_set('color', q.ravel()); me.color_attributes.active_color = col; me.color_attributes.render_color_index = 0; me.materials.clear(); me.polygons.foreach_set('material_index', idx * 0)
    for o in walls.values(): o.data.materials.clear()
    objs = [*got.values(), *walls.values()]; m = bpy.data.materials.new('cotto'); m.use_nodes = True; v = m.node_tree.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Col'; m.node_tree.links.new(v.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    for o in got.values(): o.data.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'hangar.glb'), export_format='GLB', use_selection=True, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_texcoords=True, export_tangents=False, export_normals=False, export_yup=True)

def piano(tag, R):
    """Il disco del piano, con la UV della sua fotografia."""
    me = bpy.data.meshes.new('piano-' + tag); n = 64; rs = (0, .25, .5, .75, 1); v = [(0, 0, DECK_Y)]; f = []
    for r in rs[1:]: v += [((R - .22) * r * math.cos(TAU * i / n), (R - .22) * r * math.sin(TAU * i / n), DECK_Y) for i in range(n)]
    f += [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]; f += [(1 + n * j + i, 1 + n * (j + 1) + i, 1 + n * (j + 1) + (i + 1) % n, 1 + n * j + (i + 1) % n) for j in range(3) for i in range(n)]; me.from_pydata(v, [], f)
    u = me.uv_layers.new(name='trama'); u.data.foreach_set('uv', [q for l in me.loops for q in (.5 + me.vertices[l.vertex_index].co.x / (R - .22) / 2, .5 + me.vertices[l.vertex_index].co.y / (R - .22) / 2)]); c = me.color_attributes.new('Vernice', 'FLOAT_COLOR', 'CORNER'); c.data.foreach_set('color', [1.] * 4 * len(me.loops))
    o = bpy.data.objects.new('piano-' + tag, me); bpy.context.collection.objects.link(o); return o

if __name__ == '__main__':
    out, tex, *rest = sys.argv[sys.argv.index('--') + 1:]; out, tex = os.path.abspath(out), os.path.abspath(tex); samples = int(rest[0]) if rest else 256
    bpy.ops.wm.read_factory_settings(use_empty=True); t = time.time(); tempra.parts.clear(); tetto(); lampade(); fondo(); arredi(); carroponte(); sala(); vernice(); insegna()
    for b in BAYS: b['titan'] or not b['x'] or ombelicale(b)
    servizio('torre-t1', -16.5, -19); servizio('torre-t2', 16.5, -19)
    for tag, k, R in (('standard', 1, 4.6), ('titan', 1.55, 7.2)): piattaforma(tag, R); ponteggi(tag, k)
    print('MODELLATO', round(time.time() - t, 1)); got = objects(); [got.__setitem__('piano-' + tag, piano(tag, R)) for tag, R in (('standard', 4.6), ('titan', 7.2))]
    walls, W, H = shell_mesh(); a = bake(got, walls, W, H, samples, tex); lightmap(a, tex); finish(got, walls, out)
