"""Banco di riparazione: tavolo, coperchio della centralina, pezzi della scheda e attrezzi. Colore nei vertici con l'occlusione, unità della scena.
blender -b --factory-startup -P banco.py -- <cartella>. I pezzi stanno col centro sulla scheda e l'altezza verso z; gli attrezzi con la punta nell'origine e il manico in alto."""
import bpy, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, vertici
from tempra import Piece
TAU = 2 * math.pi; T = 1.9; STAND = 1.35; HW, HH = 2.2, 1.4  # TABLE_Y, STAND_HEIGHT e BOARD_HALF di BenchScene.tsx e bench.ts
COL = dict(STEEL=(.13, .15, .165), DARK=(.035, .039, .044), LIGHT=(.5, .52, .54), WHITE=(.68, .72, .74), MAT=(.016, .034, .03), OLIVE=(.115, .125, .075), OLIVE2=(.07, .078, .045), YELLOW=(.48, .29, .035), BLACK=(.012, .012, .013), RED=(.42, .035, .022), BLUE=(.03, .09, .27),
           BRASS=(.55, .33, .1), GLASS=(.62, .5, .27), CREAM=(.62, .56, .43), SOLDER=(.7, .74, .78), AMBER=(.8, .3, .04), LCD=(.3, .42, .28), WOOD=(.3, .17, .07), COPPER=(.68, .36, .13), GREEN=(.02, .1, .05), RUBBER=(.02, .02, .022))
globals().update({k: i for i, k in enumerate(COL)})

def screw(p, x, y, z, r, mat=LIGHT, ax='z'):
    a = {'z': (0, 0, 1), 'y': (0, 1, 0)}[ax]; at = lambda k: (x + a[0] * k, y + a[1] * k, z + a[2] * k); p.turn(at(0), at(r * .7), [(0, r), (.6, r), (1, r * .8)], mat, 12); p.box(at(r * .7), (r * 1.3, r * .22, r * .1) if ax == 'z' else (r * 1.3, r * .1, r * .22), DARK, bevel=0)

def tavolo():
    p = Piece('banco'); r = random.Random(2)
    p.box((0, T - .08, -1.3), (8, .16, 5.8), STEEL, bevel=.03, seg=2); p.box((0, T - .2, 1.55), (7.9, .1, .06), DARK); p.box((0, T + .012, .4), (6.6, .03, 2.3), MAT, bevel=.01)
    for i in range(14): p.box((-3.12 + i * .48, T + .029, .4), (.008, .002, 2.2), OLIVE2, bevel=0)
    for i in range(5): p.box((0, T + .029, -.55 + i * .48), (6.5, .002, .008), OLIVE2, bevel=0)
    for x in (-1, 1):
        for z in (0, 2.6): p.box((x * 3.7, T / 2, -3.9 + z * 2), (.2, T, .2), DARK, bevel=.015); p.cyl((x * 3.7, 0, -3.9 + z * 2), (x * 3.7, .06, -3.9 + z * 2), .2, RUBBER, 16)
        p.box((x * 3.7, .5, -1.3), (.12, .12, 5.1), DARK); [p.box((x * 3.7, T - .4, z), (.1, .5, .08), STEEL, rx=q) for z, q in ((-3.6, .6), (1, -.6))]
    for z in (1.3, -3.9): p.box((0, .5, z), (7.4, .12, .12), DARK)
    p.box((0, .56, -1.3), (7.3, .05, 5), STEEL)
    for x in (-2.6, -1.2): p.box((x, .95, .3), (1.2, .7, 1.4), OLIVE, bevel=.03); p.box((x, .95, 1.01), (.5, .08, .06), LIGHT); p.box((x, 1.18, 1.01), (1.1, .02, .03), DARK)
    # Cassettiera sotto il piano, lato destro.
    p.box((2.7, 1.1, .3), (1.5, 1.35, 1.9), RED, bevel=.02)
    for i in range(4): p.box((2.7, .62 + i * .32, 1.27), (1.4, .28, .05), RED, bevel=.012); p.box((2.7, .7 + i * .32, 1.31), (1.1, .035, .05), LIGHT, bevel=.008)
    # Leggio che tiene inclinata la centralina.
    p.box((0, T + .3, .75), (3.6, .12, .12), DARK, bevel=.015)
    for x in (-1.7, 1.7): p.box((x, T + .8, -.65), (.14, 1.75, .14), STEEL, bevel=.015); p.box((x, T + .06, -.65), (.4, .08, .5), DARK, bevel=.015); p.cyl((x - .12, T + 1.2, -.62), (x + .12, T + 1.2, -.62), .09, LIGHT, 16)
    # Strumento di misura.
    p.box((3, T + .2, .35), (.95, .34, 1.35), YELLOW, bevel=.05, seg=2); p.box((3, T + .375, .35), (.82, .03, 1.2), DARK, bevel=.01); p.box((3, T + .392, -.02), (.72, .03, .4), LCD, bevel=.008)
    for i, x in enumerate((-.2, -.05, .1, .22)): p.box((3 + x, T + .409, 0), (.075, .004, .02), BLACK, bevel=0); p.box((3 + x - .035, T + .409, .05), (.016, .004, .1), BLACK, bevel=0); p.box((3 + x + .035, T + .409, -.05), (.016, .004, .1), BLACK, bevel=0)
    p.turn((3, T + .39, .55), (3, T + .48, .55), [(0, .22), (.5, .21), (1, .17)], BLACK, 28); p.box((3, T + .482, .48), (.035, .01, .2), WHITE, bevel=0)
    for i in range(12): a = TAU * i / 12; p.box((3 + .27 * math.sin(a), T + .392, .55 + .27 * math.cos(a)), (.015, .008, .05), WHITE, ry=a, bevel=0)
    for x, c in ((2.8, RED), (3.2, BLACK)): p.turn((x, T + .38, .9), (x, T + .45, .9), [(0, .065), (.8, .065), (.8, .035), (1, .035)], c, 14); p.hose([(x, T + .43, .9), (x, T + .8, 1.3), (x + .5, T + .05, 1.6), (x - 1.2, T + .04, 1.35), (x - 1.4, T + .05, 1.1)], .022, c, 22, 6, rib=False)
    # Vaschetta con i ricambi.
    p.box((-3, T + .045, .55), (1.2, .05, .9), DARK); [p.box((-3, T + .14, z), (1.24, .2, .04), STEEL, bevel=.01) for z in (.08, 1.02)]; [p.box((x, T + .14, .55), (.04, .2, .94), STEEL, bevel=.01) for x in (-3.62, -3.02, -2.38)]
    p.turn((-3.4, T + .08, .35), (-3.4, T + .38, .35), [(0, .12), (.04, .125), (.14, .125), (.18, .11), (.22, .125), (.96, .125), (1, .11)], BLUE, 20); p.turn((-3.45, T + .19, .75), (-3.17, T + .19, .75), [(0, .11), (.05, .115), (.95, .115), (1, .1)], BLUE, 20)
    p.box((-2.72, T + .13, .4), (.36, .09, .28), BLACK, ry=.4); [p.box((-2.72 + .14 * math.sin(.4) * s + d * math.cos(.4), T + .1, .4 + .14 * math.cos(.4) * s * 1.2 - d * math.sin(.4)), (.02, .04, .06), LIGHT, ry=.4, bevel=0) for s in (-1, 1) for d in (-.12, -.04, .04, .12)]; p.turn((-2.86, T + .13, .84), (-2.56, T + .13, .78), [(0, .06), (.22, .06), (.22, .05), (.78, .05), (.78, .06), (1, .06)], GLASS, 14)
    for i in range(9): x, z = r.uniform(-2.9, -2.5), r.uniform(.6, .95); p.turn((x, T + .07, z), (x, T + .1, z), [(0, .03), (1, .025)], LIGHT, 8)
    # Saldatore a riposo, rocchetto di stagno, tazza.
    p.box((2.95, T + .1, -1.6), (.9, .22, .8), BLUE, bevel=.03); p.box((2.95, T + .12, -1.19), (.5, .12, .02), LCD, bevel=0); p.turn((2.6, T + .2, -1.95), (2.35, T + .75, -2.05), [(k / 8, .13 + .012 * (k % 2)) for k in range(9)], LIGHT, 16)
    p.turn((-2.9, T + .01, -1), (-2.9, T + .3, -1), [(0, .2), (.08, .2), (.1, .1), (.12, .16), (.88, .16), (.9, .1), (.92, .2), (1, .2)], SOLDER, 20); p.turn((-3.4, T, -1.9), (-3.4, T + .36, -1.9), [(0, .13), (.05, .15), (1, .155), (1, .135), (.2, .13)], RED, 20)
    # Lampada a braccio, dietro.
    p.cyl((-3.3, T, -3.5), (-3.3, T + .12, -3.5), .24, DARK, 20); p.cyl((-3.3, T + .1, -3.5), (-3.7, T + 1.9, -3.2), .035, LIGHT, 8); p.cyl((-3.7, T + 1.9, -3.2), (-2.6, T + 2.9, -2.4), .035, LIGHT, 8); p.cyl((-3.78, T + 1.9, -3.2), (-3.62, T + 1.9, -3.2), .08, DARK, 12); p.turn((-2.55, T + 2.98, -2.38), (-2.3, T + 2.6, -2.1), [(0, .08), (.25, .1), (.8, .3), (1, .32), (.97, .28), (.5, .12)], RED, 20)
    p.hose([(2.1, T + 1.3, -.2), (2.7, T + .6, -1), (2.3, T + .12, -2.2), (.4, T + .7, -2.8)], .07, RUBBER, 30, 10)  # dalla centralina al pezzo
    # Cavalletto del pezzo.
    z = -3; p.box((0, T + .1, z), (3.2, .14, 1.8), DARK, bevel=.03); p.turn((0, T + .16, z), (0, T + STAND - .06, z), [(0, .6), (.08, .56), (.14, .4), (.85, .36), (.92, .5), (1, .5)], STEEL, 32); p.turn((0, T + STAND - .06, z), (0, T + STAND + .06, z), [(0, .74), (.15, .8), (.85, .8), (1, .76)], DARK, 40)
    p.circle_bolts((0, T + STAND + .055, z), (0, 1, 0), .68, 12, r=.035, h=.02); p.circle_bolts((0, T + .17, z), (0, 1, 0), .75, 8, r=.05, h=.03)
    for i in range(4): a = TAU * (i + .5) / 4; p.box((.52 * math.cos(a), T + .5, z + .52 * math.sin(a)), (.36, .6, .05), YELLOW, ry=-a, taper=1)

def coperchio():
    p = Piece('coperchio'); w, h = HW * 2 + .16, HH * 2 + .16; p.box((0, 0, .64), (w, h, .05), OLIVE, bevel=.02, seg=2)
    for s in (-1, 1): p.box((s * (HW + .07), 0, .34), (.05, h, .6), OLIVE2, bevel=.01); p.box((0, s * (HH + .07), .34), (w, .05, .6), OLIVE2, bevel=.01); p.box((s * 1.6, .1, .68), (.09, HH * 1.5, .05), OLIVE2, bevel=.015); p.turn((s * (HW + .09), .5, .34), (s * (HW + .16), .5, .34), [(0, .09), (1, .08)], LIGHT, 12)
    for k in range(11): p.box((-1.25 + k * .25, .2, .672), (.1, 1.12, .012), BLACK, bevel=0); p.box((-1.2 + k * .25, .2, .69), (.05, 1.12, .035), OLIVE, bevel=.008, ry=.5)
    p.box((0, -.92, .668), (2.8, .27, .01), YELLOW, bevel=0)
    for k in range(12): p.rings([[(-1.36 + k * .235 + d, -.92 + e, .67 + q) for d, e in ((0, -.135), (.11, -.135), (.21, .135), (.1, .135))] for q in (0, .006)], BLACK, bevel=0)
    p.text('FCU-3  28 V', (0, 1.08, .668), .17, mat=WHITE)

def pezzi():
    p = Piece('screw'); p.turn((0, 0, .665), (0, 0, .765), [(0, .11), (.55, .11), (1, .08)], LIGHT, 20); p.box((0, 0, .766), (.13, .028, .006), BLACK, bevel=0); p.box((0, 0, .766), (.028, .13, .006), BLACK, bevel=0); p.turn((0, 0, .655), (0, 0, .67), [(0, .14), (1, .135)], DARK, 20)
    p = Piece('fuse'); p.turn((-.17, 0, .14), (.17, 0, .14), [(0, .072), (1, .072)], GLASS, 18); p.cyl((-.16, 0, .14), (.16, 0, .14), .012, COPPER, 6)
    for s in (-1, 1): p.turn((s * .15, 0, .14), (s * .25, 0, .14), [(0, .084), (.15, .088), (.85, .088), (1, .078)], LIGHT, 18)
    p.box((0, .062, .19), (.2, .02, .05), CREAM, rx=.6, bevel=0)
    p = Piece('capacitor'); p.turn((0, 0, .02), (0, 0, .45), [(0, .16), (.03, .172), (.1, .172), (.14, .15), (.18, .172), (.95, .172), (.985, .16), (1, .14)], BLUE, 28); p.turn((0, 0, .44), (0, 0, .4555), [(0, .145), (1, .14)], LIGHT, 28); [p.box((0, 0, .456), d, DARK, bevel=0) for d in ((.24, .018, .004), (.018, .24, .004))]
    p.box((0, -.168, .25), (.075, .014, .3), WHITE, bevel=0); [p.box((0, -.176, .15 + k * .1), (.04, .006, .012), BLACK, bevel=0) for k in range(3)]; [p.cyl((s * .07, 0, 0), (s * .07, 0, .03), .015, LIGHT, 8) for s in (-1, 1)]
    for name, w, h in (('chip', .52, .4), ('chip-grande', .62, .62)):
        p = Piece(name); p.box((0, 0, .105), (w, h, .11), BLACK, bevel=.014); p.box((0, 0, .1625), (w * .62, h * .46, .006), LIGHT if w > .6 else DARK, bevel=0); p.turn((-w / 2 + .07, h / 2 - .07, .158), (-w / 2 + .07, h / 2 - .07, .163), [(0, .025), (1, .025)], LIGHT, 12)
        for s in (-1, 1):
            for k in range(6): x = (k - 2.5) * (w / 6.4); p.box((x, s * (h / 2 + .02), .09), (.035, .06, .014), LIGHT, bevel=0); p.box((x, s * (h / 2 + .05), .05), (.035, .014, .09), LIGHT, bevel=0); p.box((x, s * (h / 2 + .075), .012), (.035, .06, .014), LIGHT, bevel=0)
        p.text('U1 CPU' if w > .6 else 'DRV', (0, 0, .166), .09, mat=BLACK if w > .6 else WHITE); q = Piece('stagno-' + name)
        for s in (-1, 1):
            for k in range(6): x, y = (k - 2.5) * (w / 6.4), s * (h / 2 + .09); q.turn((x, y, 0), (x, y, .038), [(0, .036), (.5, .03), (1, .012)], SOLDER, 8)
    q = Piece('stagno-capacitor'); [q.turn((s * .19, 0, 0), (s * .19, 0, .06), [(0, .056), (.45, .046), (1, .015)], SOLDER, 14) for s in (-1, 1)]
    p = Piece('cable'); p.box((0, 0, .18), (.26, .34, .2), CREAM, bevel=.02); p.box((0, .14, .3), (.2, .06, .05), CREAM, bevel=.012); [p.box((0, -.105 + k * .07, .282), (.1, .035, .01), BLACK, bevel=0) for k in range(4)]
    for k, c in enumerate((RED, AMBER, BLUE, WHITE)): p.hose([(0, -.105 + k * .07, .26), (0, -.11 + k * .075, .42), (.02, -.14 + k * .09, .58)], .024, c, 8, 8, rib=False)
    p = Piece('trace'); p.box((0, 0, .018), (.3, .055, .02), COPPER, bevel=.006); [p.turn((s * .12, 0, .02), (s * .12, 0, .045), [(0, .045), (1, .015)], SOLDER, 12) for s in (-1, 1)]
    # Zoccoli: quello che resta sotto quando il pezzo non c'è.
    p = Piece('posto-screw'); p.turn((0, 0, -.02), (0, 0, .62), [(0, .13), (.05, .1), (.95, .1), (.95, .05), (.7, .05)], LIGHT, 16)
    p = Piece('posto-fuse'); [(p.box((d, 0, .025), (.1, .22, .04), DARK, bevel=.008), [p.box((d, s * .09, .09), (.08, .02, .14), LIGHT, rx=s * .12, bevel=.004) for s in (-1, 1)]) for d in (-.2, .2)]
    p = Piece('posto-capacitor'); p.turn((0, 0, 0), (0, 0, .018), [(0, .205), (1, .2)], GREEN, 28); [p.turn((s * .07, 0, .01), (s * .07, 0, .03), [(0, .035), (1, .03)], COPPER, 12) for s in (-1, 1)]
    p = Piece('posto-cable'); p.box((0, 0, .05), (.34, .42, .1), DARK, bevel=.015); [p.box((0, -.105 + k * .07, .1), (.09, .035, .012), BRASS, bevel=0) for k in range(4)]
    p = Piece('vassoio'); p.box((0, 0, -.12), (HW * 2 + .3, HH * 2 + .3, .14), STEEL, bevel=.02); p.box((0, 0, -.026), (HW * 2, HH * 2, .048), GREEN, bevel=0)
    for s in (-1, 1): p.box((s * (HW + .1), 0, -.02), (.07, HH * 2 + .27, .1), STEEL, bevel=.01); p.box((0, s * (HH + .1), -.02), (HW * 2 + .27, .07, .1), STEEL, bevel=.01)

def attrezzi():
    p = Piece('driver'); p.turn((0, 0, 0), (0, .8, 0), [(0, .012), (.06, .034), (1, .034)], LIGHT, 12); p.turn((0, .78, 0), (0, 1.5, 0), [(0, .05), (.06, .1), (.16, .07), (.24, .115), (.85, .115), (.95, .09), (1, .05)], RED, 12); [p.box((.108 * math.cos(a), 1.2, .108 * math.sin(a)), (.03, .4, .03), BLACK, ry=-a, bevel=.008) for a in (0, TAU / 3, 2 * TAU / 3)]
    p = Piece('tester'); p.turn((0, 0, 0), (0, .26, 0), [(0, .003), (.3, .018), (1, .018)], LIGHT, 10); p.turn((0, .22, 0), (0, 1.05, 0), [(0, .035), (.06, .085), (.12, .085), (.16, .05), (.85, .058), (1, .035)], RED, 16); p.hose([(0, 1.02, 0), (0, 1.5, 0), (.25, 1.6, -.1), (.5, 1.9, -.3)], .026, RED, 16, 8, rib=False); [p.turn((0, .5 + k * .08, 0), (0, .53 + k * .08, 0), [(0, .058), (1, .058)], DARK, 14) for k in range(5)]
    p = Piece('pliers')
    for s in (-1, 1): p.box((s * .05, .2, 0), (.05, .42, .08), LIGHT, rz=s * .12, bevel=.01); p.hose([(-s * .02, .42, 0), (s * .16, .7, 0), (s * .3, 1.0, 0), (s * .2, 1.4, 0)], .055, YELLOW, 14, 10, rib=False)
    p.cyl((0, .42, -.07), (0, .42, .07), .1, DARK, 18); p.cyl((0, .42, .06), (0, .42, .085), .04, LIGHT, 12)
    p = Piece('iron'); p.turn((0, 0, 0), (0, .22, 0), [(0, .006), (.5, .03), (1, .036)], COPPER, 14); p.turn((0, .2, 0), (0, .72, 0), [(0, .046), (.9, .046), (1, .07)], LIGHT, 14); p.turn((0, .7, 0), (0, 1.42, 0), [(0, .13), (.05, .13), (.09, .075), (.2, .1), (.75, .1), (1, .05)], BLUE, 16); [p.turn((0, .92 + k * .07, 0), (0, .95 + k * .07, 0), [(0, .104), (1, .104)], RUBBER, 14) for k in range(5)]; p.hose([(0, 1.4, 0), (0, 1.8, 0), (.2, 1.9, -.2), (.45, 2.15, -.45)], .034, RUBBER, 14, 8)

if __name__ == '__main__':
    out = sys.argv[sys.argv.index('--') + 1]; tempra.EDGES = True; bpy.ops.wm.read_factory_settings(use_empty=True); tempra.parts.clear(); tavolo(); coperchio(); pezzi(); attrezzi()
    objs = vertici.build(tempra.parts, None, vertici.painter(dict(enumerate(COL.values())), dirt=.7, edge_gain=1.6), reach=.35); vertici.export(objs, os.path.join(out, 'banco.glb'))
