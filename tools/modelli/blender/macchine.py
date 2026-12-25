"""Macchine dell'hangar, originali, con il colore nei vertici: bracci robot di saldatura e banco, carrello del carroponte
con gancio e carico, ventilatore da soffitto, lampeggiante. Metri veri.
Ogni pezzo che si muove ha l'origine nel suo perno; il braccio e l'avambraccio salgono lungo y per 5 m.
blender -b --factory-startup -P macchine.py -- <cartella>"""
import bpy, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, vertici
from tempra import P, P2, M, D, R, G, H, K, W, L
from veicoli import Lean, colors
tempra.EDGES = True
TAU = math.tau
#: lunghezza di braccio e avambraccio, la stessa di `LINK` in HangarMachines.tsx
LINK = 5.0

def robot():
    b = dict(bevel=.03)
    p = Lean('robot-base'); p.box((0, .12, 0), (3.0, .24, 3.0), D, **b); p.turn((0, .24, 0), (0, 1.15, 0), [(0,1.25),(.12,1.25),(.16,1.05),(.8,.95),(.84,1.1),(1,1.1)], P2, 28); p.circle_bolts((0, .33, 0), (0,1,0), 1.16, 16, r=.045)
    for s in (-1, 1):
        for t in (-1, 1): p.cyl((s*1.3, .2, t*1.3), (s*1.3, .36, t*1.3), .09, M, 6)
    p.box((-1.15, .7, -1.0), (.7, 1.1, .6), P2, groove=.12, **b); p.box((-1.15, .95, -.69), (.4, .28, .02), D, bevel=0); p.hose([(-1.0,.6,-.7),(-.8,.4,.2),(-1.0,.3,1.2),(-1.6,.12,1.7)], .07, D, 14, 8)
    for k in range(7): p.box((-1.35+k*.45, .245, 1.42), (.2, .012, .12), K, ry=.6, bevel=0)
    p = Lean('robot-torso'); p.turn((0, 0, 0), (0, .3, 0), [(0,1.05),(.7,1.05),(1,.95)], P, 28); p.loft([(-1.0,.25),(.75,.25),(.6,1.1),(.38,1.75),(-.38,1.75),(-.85,1.1)], [(-.62,.94),(-.52,1),(.52,1),(.62,.94)], P, **b)
    for s in (-1, 1): p.cyl((s*.55, 1.3, 0), (s*.95, 1.3, 0), .56, P2, 24); p.circle_bolts((s*.95, 1.3, 0), (s,0,0), .42, 10, r=.035); p.cyl((s*.93, 1.3, 0), (s*1.02, 1.3, 0), .24, M, 18)
    p.turn((-.35, .95, -.8), (-.35, .95, -1.75), [(0,.34),(.7,.34),(.72,.38),(.95,.36),(1,.26)], D, 20); p.turn((.4, .8, -.8), (.4, .8, -1.5), [(0,.28),(.75,.28),(.78,.32),(1,.24)], D, 20)
    p.box((0, .7, .7), (.7, .4, .03), W, bevel=0); p.hose([(.2,1.0,-1.0),(.75,1.6,-1.1),(.98,1.9,-.5),(.98,1.3,-.1)], .06, D, 14, 8)
    p = Lean('robot-braccio'); p.loft([(-.44,-.45),(.44,-.45),(.52,.3),(.34,LINK-.4),(.3,LINK+.32),(-.3,LINK+.32),(-.34,LINK-.4),(-.52,.3)], [(-.4,.9),(-.3,1),(.3,1),(.4,.9)], P, **b)
    for s in (-1, 1): p.box((s*.4, 2.5, 0), (.04, 3.2, .34), P2, bevel=.012); p.cyl((s*.36, LINK, 0), (s*.62, LINK, 0), .4, P2, 22); p.circle_bolts((s*.62, LINK, 0), (s,0,0), .3, 8, r=.03)
    p.cyl((0, .5, -.75), (0, 3.4, -.62), .13, D, 16); p.cyl((0, 3.3, -.62), (0, 4.6, -.42), .07, M, 14); p.box((0, .4, -.62), (.3, .3, .4), P2, **b); p.box((0, 4.6, -.4), (.26, .3, .3), P2, **b)
    p.hose([(.62,.0,.0),(.66,1.2,.3),(.58,2.6,.34),(.62,4.2,.25),(.7,5.1,-.1)], .07, D, 18, 8); [p.box((.55, y, .3), (.2, .1, .22), M, bevel=0) for y in (1.4, 2.6, 3.8)]
    p.box((-.43, 1.5, 0), (.01, .5, .26), W, bevel=0)
    p = Lean('robot-avambraccio'); p.loft([(-.62,-.38),(.4,-.42),(.42,.4),(.26,1.1),(.2,LINK-.85),(-.2,LINK-.85),(-.26,1.1),(-.62,.4)], [(-.34,.9),(-.25,1),(.25,1),(.34,.9)], P, **b)
    p.turn((0, LINK-.95, 0), (0, LINK-.35, 0), [(0,.26),(.2,.3),(.75,.27),(1,.2)], P2, 20)
    for x in (-.17, .17): p.turn((x, .1, -.55), (x, .1, -1.35), [(0,.15),(.75,.15),(.78,.18),(1,.13)], D, 14)
    p.hose([(.4,.3,-.2),(.46,1.4,.2),(.36,2.8,.26),(.3,3.8,.24),(.1,4.6,.26)], .055, D, 16, 8); [p.box((.3, y, .22), (.16, .08, .18), M, bevel=0) for y in (1.3, 2.4, 3.4)]
    # Torcia: collo piegato, ugello di rame, avvisatore
    p.cyl((0, LINK-.4, 0), (0, LINK-.3, 0), .2, M, 16); p.turn((0, LINK-.3, 0), (0, LINK, 0), [(0,.1),(.5,.09),(.55,.06),(.9,.05),(1,.03)], L, 14); p.box((0, LINK-.32, .24), (.16, .18, .2), D, bevel=.012); p.cyl((0, LINK-.3, .34), (0, LINK-.24, .4), .05, G, 10)

def bench():
    # Banco con un pezzo di corazza da saldare: il cordone corre lungo x a y = 1,75, dove arriva la torcia
    b = dict(bevel=.025); p = Lean('banco')
    for x in (-1.5, 1.5):
        for z in (-.75, .75): p.box((x, .45, z), (.16, .9, .16), P2, **b); p.box((x, .03, z), (.36, .06, .36), D, bevel=.01)
        p.box((x, .25, 0), (.1, .1, 1.4), P2, bevel=0)
    p.box((0, .95, 0), (3.5, .14, 1.9), D, groove=.05, **b); p.box((0, .2, 0), (3.0, .05, 1.4), P2, bevel=0)
    for x in (-1.0, .1, .9): p.box((x, .36, .1), (.5, .28, .7), P2 if x < 1 else K, **b)
    sh = [(-.8,1.04),(-.72,1.3),(-.3,1.7),(-.06,1.74),(.06,1.74),(.3,1.7),(.72,1.3),(.8,1.04),(.7,1.04),(0,1.4),(-.7,1.04)]
    p.loft([(z, y) for z, y in sh], [(-1.45,.86),(-1.2,1),(1.2,1),(1.45,.86)], M, **b)
    for k in range(34): p.cyl((-1.3+k*.078, 1.745, 0), (-1.24+k*.078, 1.752, 0), .035, D if k < 20 else M, 6)
    for x in (-.8, 0, .8): p.box((x, 1.5, .52), (.5, .04, .34), M, rx=.78, bevel=.012); p.bolts([(x+dx, 1.53, .55) for dx in (-.18, .18)], (0,.7,.7), r=.02)
    for s in (-1, 1):
        for x in (-1.25, 1.25): p.box((x, 1.1, s*.82), (.14, .2, .16), W, bevel=.012); p.cyl((x, 1.0, s*.88), (x, 1.34, s*.88), .03, M, 8)

def crane():
    b = dict(bevel=.04)
    p = Lean('carrello')  # origine a mezza altezza dei cavi, sotto le travi
    for s in (-1, 1): p.box((0, .5, s*2.2), (6.6, .7, .55), P, **b); [p.cyl((x, .35, s*1.75), (x, .35, s*2.65), .42, D, 20) for x in (-2.6, 2.6)]
    for x in (-2.9, 0, 2.9): p.box((x, .55, 0), (.4, .45, 4.2), P, **b)
    p.turn((-1.5, 1.25, 0), (1.5, 1.25, 0), [(0,1.0),(.04,1.0),(.05,.8),(.95,.8),(.96,1.0),(1,1.0)], D, 28); [p.turn((-1.3+k*.2, 1.25, 0), (-1.14+k*.2, 1.25, 0), [(0,.8),(.5,.88),(1,.8)], M, 22) for k in range(13)]
    p.box((2.3, 1.3, 0), (1.0, 1.3, 1.5), P2, groove=.15, **b); p.turn((2.75, 1.3, 0), (4.2, 1.3, 0), [(0,.5),(.75,.5),(.78,.56),(1,.42)], D, 22); p.box((-2.4, 1.2, 0), (.8, 1.2, 1.3), P2, **b); p.box((-1.2, .95, 1.9), (1.6, .8, .7), P2, groove=.1, **b)
    for s in (-1, 1): p.cyl((-3.2, .9, s*2.5), (-3.2, 2.0, s*2.5), .04, K, 8); p.cyl((3.2, .9, s*2.5), (3.2, 2.0, s*2.5), .04, K, 8); p.cyl((-3.2, 2.0, s*2.5), (3.2, 2.0, s*2.5), .035, K, 8)
    p = Lean('gancio')  # origine dove arrivano i cavi
    for s in (-1, 1): p.loft([(-.55,-.1),(-.35,.25),(.35,.25),(.55,-.1),(.55,-1.1),(.3,-1.5),(-.3,-1.5),(-.55,-1.1)], [(s*.42,1),(s*.54,1)], P, **b); [p.box((s*.55, -.45-.33*k, 0), (.012, .14, .9), D, rx=.5, bevel=0) for k in range(3)]
    for x in (-.2, .2): p.turn((x-.12, -.55, 0), (x+.12, -.55, 0), [(0,.5),(.25,.5),(.5,.42),(.75,.5),(1,.5)], M, 24)
    p.cyl((-.62, -.55, 0), (.62, -.55, 0), .11, M, 14); p.cyl((0, -1.4, 0), (0, -1.95, 0), .16, M, 16)
    q = [(0,-1.9,0),(0,-2.15,0),(.1,-2.35,0),(.34,-2.6,0),(.36,-2.95,0),(.1,-3.2,0),(-.22,-3.15,0),(-.42,-2.9,0),(-.42,-2.7,0)]; p.hose(q, .12, M, 26, 12, False)
    p = Lean('carico')  # turbina su culla, appesa a quattro funi: origine nel gancio
    y = -5.2
    for s in (-1, 1):
        for t in (-1, 1): p.cyl((0, -3.05, 0), (s*2.1, y+1.45, t*.95), .035, M, 6); p.cyl((s*2.1, y+1.4, t*.95), (s*2.1, y-1.55, t*.95), .08, K, 8)
        p.box((s*2.1, y-.95, 0), (.3, .5, 2.2), K, **b); p.box((s*2.1, y+1.42, 0), (.2, .2, 2.1), K, **b)
    for t in (-1, 1): p.box((0, y-1.55, t*.95), (5.4, .3, .3), K, **b)
    p.turn((-2.9, y, 0), (2.7, y, 0), [(0,.72),(.02,.86),(.1,.95),(.24,.95),(.25,1.02),(.28,1.02),(.29,.86),(.5,.74),(.51,.82),(.54,.82),(.55,.72),(.76,.78),(.78,.86),(.82,.86),(.83,.7),(1,.5)], M, 32); p.turn((-2.88, y, 0), (-2.5, y, 0), [(0,.02),(.1,.2),(1,.3)], D, 18)
    for k in range(18): a = TAU*k/18; p.box((-2.72, y+.52*math.sin(a), .52*math.cos(a)), (.05, .5, .1), D, rx=-a+math.pi/2, bevel=0)
    for k in range(6): a = TAU*k/6+.3; p.cyl((-1.2, y+.84*math.sin(a), .84*math.cos(a)), (1.4, y+.86*math.sin(a), .86*math.cos(a)), .045, R if k % 2 else D, 8)
    p.box((.3, y+.86, 0), (1.1, .34, .6), P2, groove=.08, **b); p.box((-.6, y-.9, 0), (.9, .3, .5), P2, **b); p.circle_bolts((-1.42, y, 0), (1,0,0), .98, 20, r=.03)

def ceiling():
    p = Lean('ventola-mozzo'); p.cyl((0, 0, 0), (0, 3.6, 0), .09, D, 12); p.turn((0, -.35, 0), (0, .5, 0), [(0,.2),(.1,.45),(.7,.5),(.75,.4),(1,.2)], P2, 22); [p.cyl((0, 1.6, 0), (1.5*math.sin(a), 3.6, 1.5*math.cos(a)), .025, M, 6) for a in (0, TAU/3, 2*TAU/3)]
    p = Lean('ventola'); p.turn((0, -.12, 0), (0, .12, 0), [(0,.6),(1,.6)], D, 24)
    for k in range(6):
        a = TAU*k/6; c, n = math.cos(a), math.sin(a); p.box((c*2.35, 0, -n*2.35), (3.6, .05, .42), M, ry=a, rx=.0, bevel=.012); p.box((c*4.2, .12, -n*4.2), (.06, .3, .46), K, ry=a, bevel=0); p.box((c*.7, .03, -n*.7), (.5, .09, .3), D, ry=a, bevel=0)
    p = Lean('lampeggiante'); p.cyl((0, 0, 0), (0, .12, 0), .2, D, 16); p.turn((0, .12, 0), (0, .5, 0), [(0,.16),(.7,.16),(.9,.12),(1,.02)], L, 16); [p.cyl((.19*math.sin(a), .1, .19*math.cos(a)), (.19*math.sin(a), .5, .19*math.cos(a)), .012, M, 6) for a in (0, TAU/4, TAU/2, 3*TAU/4)]

if __name__ == '__main__':
    out = sys.argv[sys.argv.index('--') + 1]
    paint = colors((.5,.185,.02), (.1,.105,.11), accent=(.4,.3,.07), mark=(.47,.46,.42), lens=(.5,.27,.05), red=(.3,.04,.02))
    yellow = colors((.36,.255,.06), (.085,.095,.1), accent=(.4,.3,.07), mark=(.47,.46,.42), lens=(.75,.3,.03), red=(.3,.04,.02))
    bpy.ops.wm.read_factory_settings(use_empty=True); objs = []
    for fns, c in (((robot, bench), paint), ((crane, ceiling), yellow)):
        tempra.parts.clear(); [f() for f in fns]; objs += vertici.build(tempra.parts, None, vertici.painter(c), reach=.6)
    print('TRIANGOLI', {o.name: len(o.data.loop_triangles) for o in objs}); vertici.export(objs, os.path.join(out, 'macchine.glb'))
