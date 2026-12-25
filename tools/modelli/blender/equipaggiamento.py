"""Armi e dotazione del pilota a piedi. Si modella in decimetri (così smussi, viti e usura del kit hanno la misura giusta) e si esporta in metri.
Origine nell'impugnatura, canna verso z, y in alto, x a sinistra; i caricatori a parte, origine in MAGAZINE_SLOT di `pilotRig.ts`.
blender -b --factory-startup -P equipaggiamento.py -- <cartella> [foto]   (foto: le immagini dell'inventario, su fondo trasparente)"""
import bpy, bmesh, math, os, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio, tempra
from tempra import Piece, C, P, P2, M, D, R, G, H, K, W
TAU = math.tau; SIDES = (-1, 1)
SLOT = {'carabina': (0, -.5, 1.6), 'pistola': (0, -.85, .1)}

def flat(p, prof, w, mat, edge=.02, **k):
    """Sagoma (z, y) larga 2w, con i fianchi appena rastremati."""
    p.loft(prof, [(-w, .97), (-w+edge, 1), (w-edge, 1), (w, .97)], mat, **{'bevel': .012, **k})
def pipe(p, a, b, ro, ri, mat, seg=24):
    """Tubo aperto ai due capi."""
    a, b = C(*a), C(*b); q = (b-a).to_track_quat('Z', 'Y').to_matrix(); ln = (b-a).length; bm = bmesh.new(); e = .02
    rs = [[bm.verts.new(a+q@Vector((r*math.cos(TAU*i/seg), r*math.sin(TAU*i/seg), t))) for i in range(seg)] for t, r in ((0, ri), (0, ro-e), (e, ro), (ln-e, ro), (ln, ro-e), (ln, ri))]
    for u, v in zip(rs, rs[1:]+rs[:1]):
        for i in range(seg): bm.faces.new((u[i], u[(i+1) % seg], v[(i+1) % seg], v[i]))
    p.add(bm, mat, bevel=0)
def octagon(p, y, z0, z1, w, h, mat, **k):
    c = .42; ring = [(w, h*c), (w*c, h), (-w*c, h), (-w, h*c), (-w, -h*c), (-w*c, -h), (w*c, -h), (w, -h*c)]
    p.rings([[(x*s, y+q*s, z) for x, q in ring] for z, s in ((z0, .96), (z0+.03, 1), (z1-.03, 1), (z1, .96))], mat, **k)
def rail(p, y, z0, z1, x=0, side=0):
    """Slitta a tacche, 10 mm di passo."""
    f = (lambda u, v: (x+v*side, y+u)) if side else (lambda u, v: (x+u, y+v)); s = (lambda a, b: (b, a)) if side else (lambda a, b: (a, b))
    p.box((*f(0, .02), (z0+z1)/2), (*s(.15, .05), z1-z0), P, bevel=0)
    for i in range(int((z1-z0)/.1)): p.box((*f(0, .06), z0+.05+i*.1), (*s(.21, .045), .054), P, bevel=0)
def pin(p, y, z, r=.03, w=.145): p.cyl((-w, y, z), (w, y, z), r, D, 12, .006)
def guard(p, z0, z1, y, low): p.hose([(0, y, z0), (0, low-.1, z0+.02), (0, low-.12, (z0+z1)/2), (0, low-.1, z1), (0, y, z1+.04)], .026, D, 12, 8, False)
def grip(p, w=.15, top=.14, mat=R):
    flat(p, [(.24, top), (-.3, top), (-.42, -.02), (-.4, -.2), (-.66, -1.02), (-.12, -1.1), (.04, -.62), (.0, -.3)], w, mat, .05, bevel=.02, seg=2)
    for i in range(7):  # rigature antiscivolo
        for s in SIDES: p.box((s*w, -.3-i*.09, -.22-i*.024), (.014, .034, .34), D, rx=0, bevel=0)

def carabina():
    p = Piece('carabina')
    flat(p, [(-.55, .14), (-.55, .5), (2.3, .5), (2.3, -.22), (1.28, -.3), (1.22, .06), (.2, .1)], .135, P)
    flat(p, [(-.55, .46), (-.55, .84), (-.44, .94), (2.32, .94), (2.42, .84), (2.42, .46)], .14, P); p.box((0, -.02, 1.68), (.3, .62, .86), P, bevel=.02); p.box((0, -.3, 1.68), (.33, .08, .92), P, bevel=.02)
    for i in range(4): p.box((0, .12-i*.09, 2.12), (.31, .04, .02), D, bevel=0)
    rail(p, .94, -.5, 2.42); rail(p, .86, 2.46, 4.94)
    p.box((0, .88, -.6), (.38, .06, .12), D, bevel=.012); p.box((.2, .88, -.58), (.07, .08, .2), D, bevel=.012)
    # lato destro: finestra d'espulsione con lo sportello aperto, otturatore, spingi-otturatore
    p.box((-.138, .7, 1.4), (.012, .22, .74), D, bevel=0); p.box((-.143, .72, 1.36), (.012, .14, .6), M, bevel=0); p.box((-.17, .55, 1.4), (.07, .02, .7), P, bevel=0); p.cyl((-.12, .74, .72), (-.24, .74, .56), .07, D, 14); flat(p, [(.86, .62), (.86, .86), (1.02, .8), (1.02, .64)], .2, P)
    p.cyl((-.15, .3, 1.22), (-.18, .3, 1.22), .06, D, 14); p.box((.16, .3, 1.2), (.03, .2, .1), D, bevel=.008)
    for y, z in ((.4, -.35), (.4, 2.18), (.24, .55), (.22, .95)): pin(p, y, z)
    p.cyl((.14, .3, .22), (.19, .3, .22), .05, D, 12); p.box((.2, .3, .32), (.03, .05, .22), D, bevel=.008); p.text('AUTO', (.139, .42, .3), .07, ry=math.pi/2); p.text('MS-C5  CAL 5,56', (.139, .42, 1.3), .07, ry=math.pi/2)
    guard(p, .3, 1.16, .1, -.2); p.hose([(0, .1, .68), (0, -.02, .74), (0, -.14, .7)], .024, M, 6, 6, False); grip(p)
    # calcio telescopico sul tubo della molla
    p.cyl((0, .62, -.55), (0, .62, -2.5), .135, D, 20); p.cyl((0, .62, -.58), (0, .62, -.68), .18, M, 20)
    flat(p, [(-1.25, .84), (-1.15, .5), (-1.3, .34), (-1.95, .28), (-2.45, -.5), (-2.86, -.52), (-2.9, .86), (-2.7, .92)], .17, P2, .05, bevel=.02, seg=2); p.box((0, .2, -2.93), (.31, 1.42, .1), R, bevel=.02)
    for i in range(9): p.box((0, .82-i*.155, -2.985), (.29, .05, .02), R, bevel=0)
    for s in SIDES: p.box((s*.172, .58, -2.05), (.014, .16, .9), D, bevel=0); p.box((s*.17, .02, -2.62), (.014, .3, .14), D, bevel=0)
    p.box((0, .3, -1.42), (.12, .12, .3), D, bevel=.012)
    # astina con feritoie, canna, rompifiamma
    octagon(p, .58, 2.44, 4.96, .25, .28, P2, bevel=.012)
    for z in (2.75, 3.2, 3.65, 4.1, 4.55):
        for s in SIDES: p.box((s*.247, .58, z), (.016, .08, .32), D, bevel=0); p.box((s*.185, .42, z), (.02, .06, .32), D, rz=s*.8, bevel=0)
        p.box((0, .303, z), (.08, .016, .32), D, bevel=0)
    p.circle_bolts((0, .58, 2.52), (0, 0, 1), .262, 8, r=.018, h=.01, mat=D)
    p.cyl((0, .58, 4.9), (0, .58, 5.75), .085, M, 18); p.box((0, .62, 5.12), (.2, .26, .2), D, bevel=.02); p.turn((0, .58, 5.7), (0, .58, 6.32), [(0, .1), (.06, .115), (.2, .115), (.22, .1), (.26, .115), (.97, .115), (1, .1), (1, .055), (.7, .05)], D, 20)
    for a in range(5): p.box((.112*math.sin(a*1.05-2.1), .58+.112*math.cos(a*1.05-2.1), 6.08), (.03, .012, .32), M, rz=-(a*1.05-2.1), bevel=0)
    # mirino a punto rosso, tacche ripiegate, torcia, impugnatura anteriore
    p.box((0, 1.05, 1.7), (.24, .1, .5), D, bevel=.015); p.box((.15, 1.04, 1.7), (.06, .1, .3), M, bevel=.01); pipe(p, (0, 1.3, 1.36), (0, 1.3, 2.04), .225, .19, D); p.cyl((-.2, 1.34, 1.7), (-.3, 1.34, 1.7), .08, D, 16); p.cyl((0, 1.5, 1.7), (0, 1.57, 1.7), .07, D, 14); p.cyl((0, 1.3, 1.98), (0, 1.3, 1.985), .009, W, 8, .001)
    p.box((0, 1.03, -.2), (.2, .06, .3), D, bevel=.01); p.box((0, 1.0, 4.7), (.18, .08, .26), D, bevel=.01)
    p.box((.27, .6, 4.5), (.06, .14, .3), D, bevel=.01); p.turn((.37, .6, 3.95), (.37, .6, 4.95), [(0, .06), (.04, .085), (.6, .085), (.7, .125), (.98, .125), (1, .11), (.96, .1)], D, 20); p.cyl((.37, .6, 4.9), (.37, .6, 4.915), .1, G, 18, .002)
    flat(p, [(3.95, .3), (3.45, .3), (3.4, .16), (3.52, -.42), (3.86, -.42), (3.88, .1)], .12, R, .04, bevel=.02)
    pipe(p, (.13, .46, -.72), (.17, .46, -.72), .09, .06, M, 14)
    q = Piece('carabina-caricatore'); prof = [(.4, 0), (.05, .01), (-.35, .06), (-.72, .15), (-.98, .24)]
    q.rings([[(x*.115, y+(z*.12 if y < -.9 else 0), c+z*.33) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for y, c in prof], D, bevel=.02); q.rings([[(x*.14, y-z*.05, c+z*.36) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for y, c in ((-.95, .235), (-1.05, .26))], R, bevel=.015)
    for s in SIDES:
        for z in (-.18, .0, .18): q.rings([[(s*(.118+i*.008), y, c+z+j*.018) for i, j in ((0, -1), (1, -1), (1, 1), (0, 1))] for y, c in prof[1:]], D, bevel=0)

def fucile():
    p = Piece('fucile')
    flat(p, [(-.6, .1), (-.7, .4), (-.45, .8), (1.9, .8), (2.0, .7), (2.0, .16), (.2, .08)], .16, P, .03, bevel=.02); rail(p, .8, -.3, 1.9)
    p.box((-.158, .55, 1.2), (.014, .24, .82), D, bevel=0); p.box((-.163, .56, 1.12), (.014, .16, .62), M, bevel=0); p.box((0, .1, 1.35), (.22, .03, .9), D, bevel=0)
    for y, z in ((.26, .1), (.26, 1.72)): pin(p, y, z, .04, .165)
    p.text('MS-12  CAL 12', (.161, .66, .7), .09, ry=math.pi/2); guard(p, .3, 1.02, .1, -.18); p.hose([(0, .1, .6), (0, -.02, .66), (0, -.12, .62)], .024, M, 6, 6, False); grip(p, .15, .16)
    p.cyl((0, .6, 1.95), (0, .6, 6.95), .115, D, 20); p.turn((0, .6, 6.85), (0, .6, 7.05), [(0, .13), (.9, .13), (1, .12), (1, .09), (.2, .085)], M, 20); p.cyl((0, .33, 1.95), (0, .33, 6.1), .12, D, 20); p.cyl((0, .33, 6.05), (0, .33, 6.3), .135, M, 20); p.box((0, .47, 5.95), (.2, .42, .16), D, bevel=.02)
    for a in range(12): p.box((.13*math.cos(a*TAU/12), .33+.13*math.sin(a*TAU/12), 6.17), (.02, .02, .2), D, rz=a*TAU/12, bevel=0)
    octagon(p, .36, 2.75, 4.45, .2, .21, R, bevel=.02)
    for i in range(12): octagon(p, .36, 2.86+i*.125, 2.92+i*.125, .212, .222, P2, bevel=0)
    for s in SIDES: p.box((s*.11, .33, 2.4), (.02, .06, .85), M, bevel=0)
    # diottra e mirino, protetti dalle alette
    p.box((0, .92, -.1), (.22, .08, .24), D, bevel=.01); pipe(p, (0, 1.0, -.14), (0, 1.0, -.06), .07, .04, D, 16); p.box((0, .76, 6.72), (.1, .12, .24), D, bevel=.01); p.box((0, .9, 6.74), (.022, .2, .06), M, bevel=0); [p.box((s*.07, .9, 6.74), (.016, .24, .16), D, bevel=0) for s in SIDES]
    flat(p, [(-.5, .74), (-.62, .12), (-1.3, .02), (-2.9, -.6), (-3.1, -.6), (-3.16, .5), (-1.2, .62)], .17, P2, .06, bevel=.03, seg=2); flat(p, [(-3.08, -.62), (-3.14, .52), (-3.3, .5), (-3.26, -.6)], .165, R, .03, bevel=.02)
    for s in SIDES: p.box((s*.172, .2, -2.0), (.014, .1, .9), D, rx=-.18, bevel=0)
    # porta cartucce sul fianco sinistro
    p.box((.185, .44, 1.0), (.04, .3, 1.3), R, bevel=.012)
    for i in range(6): z = .46+i*.215; p.cyl((.27, .2, z), (.27, .66, z), .09, W, 14); p.cyl((.27, .1, z), (.27, .22, z), .095, M, 14); p.box((.33, .44, z), (.05, .16, .19), R, bevel=.01)

def pistola():
    p = Piece('pistola')
    flat(p, [(-.5, .4), (-.52, .66), (-.46, .74), (1.38, .74), (1.46, .66), (1.46, .4)], .128, P, .025, bevel=.015, seg=2); flat(p, [(-.6, .4), (-.62, .34), (-.4, .2), (.3, .16), (.62, .14), (1.36, .2), (1.4, .4)], .12, P2)
    for i in range(7):
        for s in SIDES: p.box((s*.128, .57, -.42+i*.062), (.01, .28, .026), D, rx=.12, bevel=0)
    for i in range(4):
        for s in SIDES: p.box((s*.128, .57, 1.12+i*.062), (.01, .28, .026), D, rx=.12, bevel=0)
    p.box((-.1, .69, .42), (.07, .11, .5), M, bevel=.008); p.turn((0, .56, 1.4), (0, .56, 1.53), [(0, .075), (.95, .075), (1, .068), (1, .045), (.2, .04)], M, 18); p.cyl((0, .42, 1.4), (0, .42, 1.475), .04, M, 12)
    for i in range(3): p.box((0, .2, .82+i*.16), (.2, .04, .07), D, bevel=0)
    p.box((0, .78, -.4), (.2, .07, .1), D, bevel=.008); [p.cyl((s*.055, .795, -.452), (s*.055, .795, -.456), .014, K, 8, .001) for s in SIDES]; p.box((0, .78, 1.3), (.06, .08, .12), D, bevel=.006); p.cyl((0, .795, 1.238), (0, .795, 1.234), .014, K, 8, .001)
    guard(p, .16, .74, .18, -.1); p.hose([(0, .2, .42), (0, .08, .48), (0, -.03, .42)], .022, D, 6, 6, False)
    flat(p, [(.17, .3), (-.42, .32), (-.5, .2), (-.42, .06), (-.62, -.86), (-.06, -.9), (.1, -.3), (.08, .0)], .13, P2, .04, bevel=.02, seg=2)
    for i in range(9):
        for s in SIDES: p.box((s*.13, -.02-i*.085, -.18-i*.02), (.012, .04, .36), R, bevel=0)
    p.box((.135, .3, .28), (.02, .05, .4), D, bevel=.006); p.cyl((.12, .12, .12), (.15, .12, .12), .05, D, 12); p.text('MS-9  9x19', (.13, .62, .55), .08, ry=math.pi/2)
    q = Piece('pistola-caricatore'); q.rings([[(x*.09, y, c+z*.2) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for y, c in ((1.05, -.16), (.0, -.42))], M, bevel=.015); q.rings([[(x*.135, y, c+z*.3) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for y, c in ((.0, -.44), (-.1, -.47))], D, bevel=.02)

def coltello():
    p = Piece('coltello'); top = lambda z: .14 if z < 1.75 else .14-(z-1.75)**2*.34; low = lambda z: -.15 if z < 1.8 else -.15+(z-1.8)**2*.36
    zs = [.62, 1.0, 1.4, 1.75, 1.95, 2.15, 2.3, 2.42]
    p.rings([[(.024, top(z)*.6, z), (.016, top(z), z), (-.016, top(z), z), (-.024, top(z)*.6, z), (-.022, low(z)*.25, z), (-.002, low(z), z), (.002, low(z), z), (.022, low(z)*.25, z)] for z in zs], M, bevel=0)
    for s in SIDES: p.box((s*.024, .07, 1.2), (.004, .035, 1.0), D, bevel=0)
    for i in range(7): p.box((0, .145, .72+i*.075), (.034, .025, .036), D, bevel=0)
    p.box((0, 0, .58), (.12, .5, .07), D, bevel=.02); p.turn((0, 0, -.62), (0, 0, .56), [(0, .1), (.05, .125), (.2, .115), (.5, .135), (.8, .115), (1, .12)], R, 14)
    for i in range(8): p.turn((0, 0, -.48+i*.125), (0, 0, -.43+i*.125), [(0, .12), (.5, .142), (1, .12)], R, 14)
    p.turn((0, 0, -.78), (0, 0, -.6), [(0, .06), (.2, .12), (.9, .13), (1, .1)], M, 14)

def oggetti():
    p = Piece('granata'); p.turn((0, -.33, 0), (0, .33, 0), [(0, .06)]+[(.5-.5*math.cos(math.pi*i/14), .33*math.sin(math.pi*i/14)) for i in range(2, 13)]+[(1, .12)], P2, 28); p.cyl((0, .28, 0), (0, .42, 0), .13, D, 18); p.box((0, .5, 0), (.16, .18, .2), M, bevel=.015)
    p.hose([(0, .58, .05), (0, .62, .3), (0, .3, .42), (0, -.12, .4)], .03, M, 12, 6, False); p.box((0, .15, .39), (.13, .5, .02), M, rx=-.06, bevel=.004); pipe(p, (-.16, .5, 0), (-.18, .5, 0), .16, .135, M, 24); p.cyl((-.2, .5, 0), (.12, .5, 0), .016, M, 8, .003); p.text('FRAG M-31', (.24, .06, .235), .07, ry=.8)
    p = Piece('kit'); p.box((0, .6, 0), (1.7, 1.15, .7), P2, bevel=.09, seg=3); p.box((0, .62, .36), (1.45, .85, .14), P2, bevel=.05, seg=2); p.box((0, .64, .435), (.62, .62, .014), R, bevel=.004); p.box((0, .64, .445), (.42, .14, .012), K, bevel=0); p.box((0, .64, .446), (.14, .42, .012), K, bevel=0)  # niente croce rossa: è un emblema protetto
    for x in (-.62, .62): p.box((x, .6, .0), (.14, 1.19, .74), R, bevel=.01); p.box((x, .74, .44), (.2, .16, .06), D, bevel=.015); p.box((x, .32, .43), (.12, .3, .03), R, bevel=0)
    p.hose([(-.3, 1.17, 0), (-.26, 1.38, 0), (.26, 1.38, 0), (.3, 1.17, 0)], .05, R, 12, 8, False); [p.box((0, y, -.36), (1.5, .09, .02), R, bevel=0) for y in (.35, .6, .85)]
    p = Piece('piastra'); prof = [(-1.2, 0), (1.2, 0), (1.25, .1), (1.25, 2.3), (.72, 3.0), (-.72, 3.0), (-1.25, 2.3), (-1.25, .1)]; bend = lambda x: -.11*x*x
    n = 9; grid = [(x, i) for i, x in enumerate([-1.25+2.5*k/(n-1) for k in range(n)])]; hi = lambda x: 3.0 if abs(x) < .72 else 3.0-(abs(x)-.72)*1.32
    p.rings([[(x, .0, bend(x)+.2), (x, hi(x), bend(x)+.2), (x, hi(x), bend(x)), (x, .0, bend(x))] for x, i in grid], P2, bevel=.02); p.rings([[(x*1.02, y, bend(x)+z) for y, z in ((-.03, .06), (-.03, .14), (hi(x)+.03, .14), (hi(x)+.03, .06))] for x, i in grid], D, bevel=0)
    p.text('PIASTRA III+', (0, 1.75, .2), .24); p.text('LATO ESTERNO', (0, 1.4, .2), .15); p.text('MS 2031', (0, 1.15, .2), .13)
    p = Piece('stimolante'); p.turn((0, 0, -.8), (0, 0, .8), [(0, .1), (.03, .14), (.16, .14), (.17, .125), (.7, .125), (.71, .145), (.95, .145), (1, .11)], K, 22); p.turn((0, 0, .62), (0, 0, .98), [(0, .15), (.8, .15), (1, .1)], W, 22); p.cyl((0, 0, -.98), (0, 0, -.76), .09, D, 16); p.box((0, .1, -.05), (.1, .06, .55), G, bevel=.01); p.box((.12, 0, -.05), (.02, .09, .8), D, bevel=0); [p.box((-.124, 0, -.35+i*.12), (.008, .1, .02), D, bevel=0) for i in range(6)]
    p = Piece('cassa'); p.box((0, 1.15, 0), (5.3, 2.1, 3.5), P2, bevel=.08, seg=2, groove=2.); p.box((0, 2.55, 0), (5.4, .66, 3.6), P2, bevel=.1, seg=2, groove=2.); p.box((0, 2.2, 0), (5.32, .07, 3.52), R, bevel=0)
    for x in (-1.9, 0, 1.9): p.box((x, 1.5, 0), (.34, 3.0, 3.72), P2, bevel=.05); p.bolts([(x, y, s*1.86) for y in (.4, 1.1, 1.8) for s in (1,)], (0, 0, 1), r=.05, h=.03, mat=D)
    for x in (-.95, .95): p.box((x, 2.2, 1.84), (.42, .62, .12), D, bevel=.03); p.box((x, 2.34, 1.93), (.3, .3, .08), M, bevel=.03); p.box((x, 2.2, -1.82), (.6, .3, .08), D, bevel=.02)
    for s in SIDES:
        p.box((s*2.72, 1.5, 0), (.12, .7, 1.5), D, bevel=.04); p.hose([(s*2.78, 1.62, -.55), (s*3.02, 1.5, -.45), (s*3.02, 1.5, .45), (s*2.78, 1.62, .55)], .09, R, 12, 8, False)
        for z in (-1.7, 1.7):
            for y in (.18, 2.8): p.box((s*2.6, y, z), (.44, .4, .44), D, bevel=.05)
        p.box((s*1.6, .06, 0), (.5, .12, 3.4), D, bevel=.02)
    p.text('MS-LOG', (-.95, 1.35, 1.752), .42); p.text('MUNIZIONI 5,56 / 12 / 9', (.95, 1.45, 1.752), .15); p.text('27 kg', (.95, 1.12, 1.752), .22); p.box((0, 2.89, 0), (1.6, .01, 1.0), K, bevel=0); p.text('+', (0, 2.9, 0), 1.1, rx=-math.pi/2, mat=W)

OVER = {'paint': ((.021, .022, .024), .46, .55, .55), 'paint2': ((.118, .093, .06), .72, 0, .45), 'metal': ((.3, .29, .275), .32, .95, .25), 'dark': ((.012, .012, .013), .55, .2, .4), 'rubber': ((.016, .016, .016), .82, 0, .3), 'mark': ((.5, .49, .45), .6, 0, .3), 'red': ((.3, .022, .016), .5, 0, .4), 'glass': ((.02, .03, .045), .05, .3, 0)}
#: foto dell'inventario: (pezzi, giro, altezza, distanza, punto guardato (x, z, y) in Blender)
PHOTOS = {'carbine': (('carabina', 'carabina-caricatore'), 68, 10, 15.5, (0, -1.7, .3)), 'shotgun': (('fucile',), 68, 10, 17.5, (0, -1.9, .3)), 'pistol': (('pistola', 'pistola-caricatore'), 62, 10, 5.4, (0, -.45, -.1)), 'knife': (('coltello',), 62, 24, 6.4, (0, -.8, 0)),
          'grenade': (('granata',), 62, 10, 3.6, (0, 0, .14)), 'medkit': (('kit',), 24, 16, 5, (0, 0, .65)), 'plate': (('piastra',), 30, 8, 10.5, (0, 0, 1.5)), 'stim': (('stimolante',), 52, 32, 4.2, (0, -.1, 0))}

if __name__ == '__main__':
    out, *rest = sys.argv[sys.argv.index('--')+1:]; os.makedirs(out, exist_ok=True); tempra.SEAM = (9, 9, 0)
    objs = tempra.build([carabina, fucile, pistola, coltello, oggetti], OVER); tris = 0
    for o in objs.values(): o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles); print('TRI', o.name, len(o.data.loop_triangles))
    print('TRIANGOLI', tris)
    if rest:
        for n, at in SLOT.items(): objs[n+'-caricatore'].location = C(*at)
        studio.studio((640, 360), 32); bpy.context.scene.render.film_transparent = True; bpy.data.objects['Plane'].hide_render = True
        for name, (show, az, el, dist, at) in PHOTOS.items():
            if len(rest) > 1 and name not in rest[1:]: continue
            for o in objs.values(): o.hide_render = o.name not in show
            studio.shot(os.path.join(out, name+'.png'), az, el, dist, at, 55)
        sys.exit()
    import cuoci
    cuoci.bake(list(objs.values()), out, 'equipaggiamento')
    for o in objs.values(): o.data.transform(__import__('mathutils').Matrix.Scale(.1, 4))
    cuoci.export(list(objs.values()), os.path.join(out, 'equipaggiamento.glb'))
