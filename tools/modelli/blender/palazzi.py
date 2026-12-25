"""Moduli dei palazzi visti da vicino e armi appostate, originali, con il colore nei vertici. Metri veri.
Infissi: x lungo il muro, y in alto, z verso la strada; origine al centro del davanzale, sul filo esterno del muro.
blender -b --factory-startup -P palazzi.py -- <cartella>"""
import bpy, math, os, random, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, vertici
from tempra import P, P2, M, D, R, G, H, K, W, L
from veicoli import Lean, colors
tempra.EDGES = True
TAU = math.tau
#: il vano della finestra (mezzo modulo di facciata per 0,461), e quanto l'infisso sta in dentro
WW, WH, IN = 1.65, 1.52, -.2

def bar(p, a, b, w, d, mat):
    """Listello dritto fra due punti dello stesso piano x-y."""
    a, b = Vector(a), Vector(b); v = b - a; p.box((a + b) / 2, (v.length, w, d), mat, rz=math.atan2(v.y, v.x), bevel=0)

def sill(p):
    p.box((0, -.03, .02), (WW + .26, .06, .3), P, bevel=0); p.box((0, -.075, .15), (WW + .26, .03, .03), P, bevel=0)

def frame(p, mat=K, z=IN, mullion=True):
    for x in (-1, 1): p.box((x*(WW/2-.035), WH/2, z), (.07, WH, .07), mat, bevel=0)
    for y in (.035, WH-.035): p.box((0, y, z), (WW-.14, .07, .07), mat, bevel=0)
    if mullion: p.box((0, WH/2, z), (.08, WH-.14, .06), mat, bevel=0)

def sash(p, x, z, mat=K, w=.72, glass=True, ry=0, hinge=None):
    """Anta: telaietto e vetro; `ry` la apre attorno al montante."""
    hx = hinge if hinge is not None else x; c, s = math.cos(ry), math.sin(ry)
    def at(dx, y): q = x - hx + dx; return (hx + q*c, y, z + -q*s)
    h = WH - .16
    for d in (-1, 1): p.box(at(d*(w/2-.025), WH/2), (.05, h, .045), mat, ry=ry, bevel=0)
    for y in (.1, WH-.1): p.box(at(0, y), (w-.1, .05, .045), mat, ry=ry, bevel=0)
    if glass: p.box(at(0, WH/2), (w-.08, h-.08, .012), G, ry=ry, bevel=0)

def shutter(p, drop):
    """Cassonetto e tapparella calata di `drop` metri: stecche una per una."""
    p.box((0, WH-.09, IN+.09), (WW, .18, .1), K, bevel=0); n = int(drop/.075)
    for i in range(n): p.box((0, WH-.2-.075*i, IN+.09), (WW-.06, .062, .02), H, rx=.25, bevel=0)
    for x in (-1, 1): p.box((x*(WW/2-.015), WH/2, IN+.09), (.03, WH, .05), M, bevel=0)

def windows():
    p = Lean('vetro'); sill(p); frame(p); sash(p, -.385, IN+.02); sash(p, .385, IN+.02); p.box((.05, .72, IN+.07), (.025, .13, .04), M, bevel=0); shutter(p, .3)
    p = Lean('rotto'); rnd = random.Random(3); sill(p); frame(p); sash(p, -.385, IN+.02, glass=False); sash(p, .385, IN+.02, glass=False, ry=-.9, hinge=.76); z = IN+.02
    for k in range(9):  # schegge nel telaio
        x = -.68+.075*k; h = rnd.uniform(.08, .42); up = k % 2; y = .13 if up else WH-.13; s = 1 if up else -1
        p.rings([[(x-.05,y,z-.004),(x+.05,y,z-.004),(x+.05,y,z+.004),(x-.05,y,z+.004)],[(x+rnd.uniform(-.05,.05),y+s*h,z-.004)]*0 or [(x-.008,y+s*h,z-.004),(x+.008,y+s*h,z-.004),(x+.008,y+s*h,z+.004),(x-.008,y+s*h,z+.004)]], G, bevel=0)
    for k in range(5): p.box((rnd.uniform(-.7,.7), .008, rnd.uniform(-.1,.12)), (.09, .008, .06), G, ry=rnd.uniform(0,3), bevel=0)
    p.box((.2, WH-.09, IN+.09), (WW-.4, .18, .1), K, rz=-.12, bevel=0)
    p = Lean('bruciato'); rnd = random.Random(5); sill(p)
    for x in (-1, 1): p.box((x*(WW/2-.03), WH/2, IN), (.06, WH, .06), R, bevel=0)
    bar(p, (-.8, WH-.05, IN), (.1, WH-.16, IN), .06, .06, R); bar(p, (0, .05, IN), (.13, .95, IN), .06, .05, R); bar(p, (-.35, .02, IN+.1), (.45, .42, IN+.02), .05, .05, D)
    for k in range(6): p.box((rnd.uniform(-.6,.6), .03, rnd.uniform(-.25,.05)), (rnd.uniform(.08,.25), .05, .08), R, ry=rnd.uniform(0,3), rz=rnd.uniform(-.3,.3), bevel=0)
    for k in range(4): x = -.6+.4*k; p.box((x, WH+.02, .012), (.36, .05, .02), R, bevel=0)
    p = Lean('assi'); rnd = random.Random(7); sill(p); frame(p, D, mullion=False)
    for k in range(6):
        y = .14+.25*k; a = rnd.uniform(-.05, .05); p.box((rnd.uniform(-.04,.04), y, .03), (WW+rnd.uniform(.12,.3), rnd.uniform(.17,.23), .028), W, rz=a, bevel=0)
        for x in (-1, 1): p.box((x*(WW/2+.03), y+x*a*.8, .05), (.022, .022, .012), M, bevel=0)
    p.box((.1, WH/2, .06), (.13, WH+.2, .025), W, rz=.35, bevel=0)
    p = Lean('tenda'); sill(p); frame(p); sash(p, -.385, IN+.02, glass=False, ry=1.1, hinge=-.76); sash(p, .385, IN+.02); shutter(p, .1)
    for k in range(9):  # tenda strappata: pieghe verticali di lunghezza diversa
        x = -.76+.095*k; l = (1.28, 1.25, 1.31, 1.2, .95, 1.02, .8, .55, .4)[k]; p.box((x, WH-.16-l/2, IN-.1+(.03 if k % 2 else -.03)), (.1, l, .012), H, ry=.5 if k % 2 else -.5, bevel=0)
    p = Lean('grata'); p.box((0, WH/2, .01), (WW, WH, .02), G, bevel=0); sill(p)  # finestra bassa con l'inferriata
    for x in (-1, 1): p.box((x*(WW/2+.02), WH/2, .03), (.09, WH+.1, .06), P, bevel=0)
    p.box((0, WH+.04, .03), (WW+.13, .09, .06), P, bevel=0); p.box((0, WH/2, .03), (.06, WH, .04), K, bevel=0)
    for k in range(9): p.box((-WW/2+.1+k*(WW-.2)/8, WH/2, .1), (.018, WH+.02, .018), D, bevel=0)
    for y in (.12, WH/2, WH-.12): p.box((0, y, .1), (WW+.02, .035, .012), D, bevel=0)

def balcony(name, panel):
    """Balcone largo un modulo e mezzo davanti alla finestra, con soletta, frontalino, ringhiera e ciò che ci è rimasto."""
    p = Lean(name); w, d, y0 = 2.7, 1.15, -.42; p.box((0, y0-.08, d/2), (w, .16, d), P, bevel=.02); p.box((0, y0-.17, d-.06), (w, .05, .06), P, bevel=0); p.cyl((w/2-.2, y0-.3, d-.02), (w/2-.2, y0-.06, d-.02), .025, D, 6)
    for x in (-1, 1): p.box((x*(w/2-.25), y0-.3, .2), (.14, .3, .4), P, taper=.6, bevel=0)
    top = y0+1.02; p.box((0, top, d-.05), (w, .045, .07), D, bevel=0)
    for x in (-1, 1): p.box((x*(w/2-.03), top, d/2), (.05, .045, d), D, bevel=0); p.box((x*(w/2-.03), y0+.5, d-.05), (.05, 1.02, .05), D, bevel=0)
    if panel:
        for k in range(3): p.box((-w/3+k*w/3, y0+.52, d-.04), (w/3-.06, .78, .025), H, bevel=0, rz=.03 if k == 2 else 0)
        for x in (-1, 1): p.box((x*(w/2-.03), y0+.52, d/2-.02), (.025, .78, d-.16), H, bevel=0)
        p.box((.75, y0+.24, .35), (.5, .46, .5), W, bevel=0); p.box((.75, y0+.49, .35), (.54, .04, .54), W, bevel=0)  # cassa
        p.turn((-.9, y0, .75), (-.9, y0+.32, .75), [(0,.12),(1,.18),(1,.15),(.8,.14)], L, 10)
    else:
        p.box((0, y0+.1, d-.05), (w, .03, .03), D, bevel=0)
        for k in range(18): p.box((-w/2+.1+k*(w-.2)/17, y0+.55, d-.05), (.018, .92, .018), D, bevel=0)
        for x in (-1, 1):
            for k in range(6): p.box((x*(w/2-.03), y0+.55, .15+k*.17), (.018, .92, .018), D, bevel=0)
        for z in (.45, .7): p.cyl((-w/2+.05, top+.42, z), (w/2-.05, top+.42, z), .006, M, 4)  # stendino con i panni
        for x in (-1, 1): p.box((x*(w/2-.03), top+.2, .58), (.03, .45, .34), D, bevel=0)
        for k, (x, l, m) in enumerate(((-.85,.7,K),(-.35,.55,H),(.2,.8,W),(.75,.5,K))): p.box((x, top+.42-l/2, .7 if k % 2 else .45), (.42, l, .012), m, rz=.03*(k-1.5), bevel=0)
    for z in (0,):  # portafinestra che dà sul balcone, sotto il davanzale
        p.box((0, y0/2, .015), (.8, abs(y0), .03), D, bevel=0)

def fittings():
    p = Lean('condizionatore'); p.box((0, 0, .32), (.86, .62, .32), K, bevel=.02)
    p.turn((-.14, 0, .47), (-.14, 0, .5), [(0,.26),(.6,.26),(1,.24)], D, 18); [p.turn((-.14, 0, .5), (-.14, 0, .506), [(0,r),(.5,r),(1,r-.012)], M, 14) for r in (.23,.16,.09)]
    for k in range(4): p.box((-.14, 0, .512), (.46, .012, .006), M, rz=k*TAU/8, bevel=0)
    p.box((.3, .05, .485), (.18, .42, .01), D, bevel=0); [p.box((x*.34, -.36, .22), (.04, .06, .44), M, bevel=0) for x in (-1, 1)]; p.hose([(.4,-.2,.3),(.62,-.2,.25),(.6,.1,.05),(.6,.6,.04)], .025, K, 8, 6, False); p.hose([(.38,-.28,.3),(.5,-.6,.1),(.46,-1.1,.04)], .015, D, 6, 5, False)
    p = Lean('portone')  # portone a due ante con cornice, gradini, pensilina, citofono, lampada
    w, h = 1.9, 2.5; p.box((0, h/2, .02), (w, h, .04), D, bevel=0)
    for x in (-1, 1):
        p.box((x*(w/2+.12), h/2+.1, .07), (.24, h+.2, .16), P, bevel=.02); p.box((x*.47, h/2, .07), (.9, h-.08, .05), W, bevel=0)
        for y, t in ((.45,.62),(1.62,1.35)): p.box((x*.47, y, .1), (.66, t, .02), D if t < 1 else G, bevel=0)
        for k in range(4): p.box((x*.47-.24+k*.16, 1.62, .12), (.016, 1.35, .016), D, bevel=0)
        p.box((x*.09, 1.1, .13), (.03, .4, .04), M, bevel=0)
    p.box((0, h+.12, .07), (w+.5, .26, .18), P, bevel=.02); p.box((0, .06, .75), (3.2, .12, 1.5), P, bevel=.02); p.box((0, .16, .5), (2.7, .1, 1.0), P, bevel=.02)
    p.box((0, h+.5, .85), (3.4, .1, 1.7), P, bevel=.02); p.box((0, h+.47, 1.68), (3.4, .22, .05), H, bevel=0); p.box((0, h+.56, .85), (3.3, .02, 1.6), D, bevel=0)
    for x in (-1, 1): p.cyl((x*1.5, .1, 1.5), (x*1.5, h+.46, 1.5), .045, D, 8)
    p.box((1.3, 1.45, .06), (.2, .42, .08), M, bevel=0); [p.box((1.3, 1.3+.05*k, .105), (.12, .025, .012), K, bevel=0) for k in range(6)]
    p.box((0, h+.4, .4), (.3, .06, .3), L, bevel=0); p.box((-1.35, 1.5, .05), (.34, .5, .03), K, bevel=0)
    p = Lean('pluviale')  # un piano di tubo, 3,3 m
    p.cyl((0, 0, .1), (0, 3.3, .1), .055, D, 8, .002); [p.box((0, y, .06), (.17, .05, .12), M, bevel=0) for y in (.4, 2.4)]; p.cyl((0, 3.12, .1), (0, 3.28, .1), .07, D, 8, .002)
    p = Lean('moncone')  # cima di muro spezzata, un modulo: denti di cemento e ferri
    rnd = random.Random(11)
    for k in range(7):
        x = -1.5+.5*k; t = rnd.uniform(.12, .75); p.rings([[(x-.27,-.1,.0),(x+.27,-.1,.0),(x+.27,-.1,-1.12),(x-.27,-.1,-1.12)],[(x-rnd.uniform(.08,.24),t*rnd.uniform(.5,1),-.05),(x+rnd.uniform(.05,.24),t,-.1),(x+rnd.uniform(.05,.2),t*rnd.uniform(.4,1),-1.0),(x-rnd.uniform(.05,.2),t*.8,-1.02)]], P, bevel=0)
    for k in range(9): x = rnd.uniform(-1.5,1.5); z = rnd.choice((-.2,-.9)); p.hose([(x,0,z),(x+rnd.uniform(-.05,.05),.6,z),(x+rnd.uniform(-.5,.5),rnd.uniform(.7,1.3),z+rnd.uniform(-.3,.5))], .012, W, 4, 4, False)

def roofs():
    p = Lean('torrino'); w, h, d = 5.0, 2.7, 4.0  # vano scala sul tetto
    p.box((0, h/2, 0), (w, h, d), P, bevel=.03); p.box((0, h+.1, 0), (w+.5, .2, d+.5), P, bevel=.02); p.box((0, h+.22, 0), (w+.3, .04, d+.3), D, bevel=0)
    p.box((-1.2, 1.05, d/2+.02), (1.0, 2.1, .06), W, bevel=0); p.box((-1.2, 2.16, d/2+.04), (1.2, .1, .12), P, bevel=0); p.box((-.8, 1.05, d/2+.07), (.05, .16, .05), M, bevel=0); p.box((-1.2, .08, d/2+.4), (1.3, .16, .8), P, bevel=0)
    p.box((1.2, 1.7, d/2+.01), (1.1, .7, .04), D, bevel=0); p.louvers((1.2, 1.7, d/2+.05), 1.1, .7, 7, M, .7, .06)
    for k in range(9): p.box((w/2+.12, .3+.32*k, .6), (.03, .03, .44), M, bevel=0)
    for z in (.38,.82): p.box((w/2+.12, 1.6, z), (.03, 3.2, .03), M, bevel=0)
    p.box((-1.2, 2.45, d/2+.1), (.16, .12, .2), L, bevel=0); p.box((-w/2-.12, 1.3, -.6), (.22, .9, .7), M, bevel=.015); p.hose([(-w/2-.12,.9,-.6),(-w/2-.3,.3,-.6),(-w/2-1.2,.05,-.4)], .03, D, 8, 6, False)
    p = Lean('sfiato'); p.box((0, .15, 0), (2.0, .3, 1.5), P, bevel=.02); p.box((0, .68, 0), (1.8, .8, 1.3), K, bevel=.02); p.louvers((0, .68, .67), 1.5, .6, 6, D, .7, .05)  # unità di ventilazione
    p.turn((-.4, 1.08, 0), (-.4, 1.2, 0), [(0,.42),(1,.42),(1,.36),(.2,.36)], D, 18); [p.box((-.4, 1.17, 0), (.74, .02, .06), M, ry=k*TAU/6, bevel=0) for k in range(3)]; p.box((.95, .55, 0), (.5, .4, .5), M, bevel=0); p.box((1.7, .3, 0), (1.2, .28, .4), M, bevel=0)
    p.turn((.5, 1.08, .3), (.5, 1.7, .3), [(0,.09),(.7,.09),(.7,.17),(.85,.17),(1,.03)], M, 10)
    p = Lean('cisterna'); [p.box((x*.8, .4, z*.8), (.1, .8, .1), D, bevel=0) for x in (-1,1) for z in (-1,1)]; p.box((0, .82, 0), (2.0, .1, 2.0), D, bevel=0)  # serbatoio dell'acqua
    p.turn((0, .87, 0), (0, 2.9, 0), [(0,1.05),(.02,1.1),(.3,1.1),(.31,1.13),(.33,1.1),(.62,1.1),(.63,1.13),(.65,1.1),(.88,1.1),(1,.3)], P2, 20); p.cyl((0, 2.86, 0), (0, 2.98, 0), .3, D, 12); p.hose([(1.0,1.1,0),(1.5,1.1,0),(1.45,.1,.1)], .045, M, 8, 6, False)
    [p.box((0, 1.0+.3*k, 1.18), (.36, .03, .03), M, bevel=0) for k in range(6)]; [p.box((x*.18, 1.75, 1.16), (.03, 1.9, .03), M, bevel=0) for x in (-1,1)]
    p = Lean('antenna'); p.box((0, .08, 0), (.5, .16, .5), P, bevel=0); p.cyl((0, .1, 0), (0, 4.6, 0), .035, M, 8, .002)
    for y, n, l in ((4.3, 9, 1.0), (3.5, 6, .7)):
        p.box((.2, y, 0), (1.7, .025, .025), M, bevel=0); [p.box((-.6+1.6*k/(n-1), y, 0), (.012, .012, l*(1-.05*k)), M, bevel=0) for k in range(n)]
    p.turn((.05, 2.3, .1), (.05, 2.42, .42), [(0,.05),(.3,.2),(1,.42),(1,.4),(.35,.17)], K, 16); p.cyl((.05, 2.2, .3), (.05, 2.44, .75), .012, D, 5); p.box((.05, 2.46, .77), (.06, .06, .1), D, bevel=0)
    for a in range(3): t = TAU*a/3; p.cyl((0, 3.0, 0), (1.6*math.cos(t), .05, 1.6*math.sin(t)), .006, D, 4)
    p = Lean('parabola'); p.box((0, .05, 0), (.6, .1, .6), P, bevel=0); p.cyl((0, .1, 0), (0, .8, 0), .03, M, 8); p.turn((0, .85, .02), (0, 1.02, .22), [(0,.05),(.3,.28),(1,.55),(1,.53),(.35,.25)], K, 20); p.cyl((0, .55, .2), (0, 1.1, .68), .012, M, 5); p.box((0, 1.12, .7), (.07, .08, .1), D, bevel=0)
    p = Lean('lamiera'); w = 6.0  # tetto a due falde di lamiera grecata: si adatta alla rimessa (6 x 6 m)
    for s in (-1, 1):
        p.box((0, .28, s*1.55), (w, .03, 3.2), M, rx=s*.17, bevel=0); [p.box((-w/2+.15+k*.3, .315, s*1.55), (.09, .04, 3.2), M, rx=s*.17, bevel=0) for k in range(20)]
        p.box((0, .0, s*3.16), (w, .12, .12), D, bevel=0); p.cyl((s*2.9, -.1, 3.16), (s*2.9, -2.6, 3.1), .045, D, 6)
    p.box((0, .57, 0), (w, .06, .36), D, bevel=0); p.turn((1.6, .4, .8), (1.6, 1.1, .8), [(0,.13),(.7,.13),(.7,.24),(.85,.24),(1,.04)], M, 10); p.box((-1.3, .36, -1.4), (1.0, .05, 1.2), G, rx=-.17, bevel=0)
    p = Lean('saracinesca'); w, h = 3.0, 2.6; p.box((0, h/2, .02), (w, h, .02), P2, bevel=0)
    for k in range(22): p.box((0, .08+k*.115, .045), (w-.08, .085, .03), P2, rx=.2, bevel=0)
    for x in (-1, 1): p.box((x*w/2, h/2, .06), (.12, h, .12), D, bevel=0); p.box((x*.9, .2, .08), (.16, .03, .05), M, bevel=0)
    p.box((0, h+.14, .12), (w+.3, .32, .26), P2, bevel=.02); p.box((0, .03, .1), (w, .06, .08), D, bevel=0); p.box((w/2+.4, 1.3, .06), (.22, .34, .1), M, bevel=0); p.box((0, h+.5, .2), (.3, .08, .3), L, bevel=0)

def bag(p, x, y, z, ry, l=.62, s=0):
    """Sacco di sabbia: gonfio, schiacciato da quello sopra."""
    c, n = math.cos(ry), math.sin(ry); f = lambda u, v, t: (x + u*c + t*n, y + v, z - u*n + t*c); r = []
    for u, k in ((-l/2, .35), (-l/2+.07, .85), (-.12, 1.03+s), (.14, 1.0), (l/2-.07, .86), (l/2, .3)): r.append([f(u, .095*k*math.sin(a)*(1 if math.sin(a) > 0 else .8), .17*k*math.cos(a)) for a in [TAU*i/8+.39 for i in range(8)]])
    p.rings(r, H, bevel=0)

def nest(p, r, rows, arc, gap=None):
    for row in range(rows):
        n = int(arc*r/.6)
        for k in range(n):
            a = -arc/2+arc*(k+.5+.5*(row % 2))/n
            if gap and abs(a) < gap and row >= rows-1: continue
            bag(p, r*math.sin(a), .09+.165*row, r*math.cos(a), a, s=.05*((k*7+row*3) % 3-1))

def guns():
    # Mitragliatrice pesante 12,7 su treppiede: base, poi l'arma che ruota attorno al perno (0, 1.05, 0)
    p = Lean('mitragliatrice-base'); nest(p, 1.25, 4, 3.6, .45); p.cyl((0, .55, 0), (0, .98, 0), .055, D, 12); p.cyl((0, .9, 0), (0, 1.0, 0), .09, P2, 14)
    for a, l in ((.0,.95),(2.3,1.0),(-2.3,1.0)): e = (l*math.sin(a), .03, l*math.cos(a)); p.cyl((0, .72, 0), e, .028, P2, 8); p.box(e, (.12, .04, .12), D, ry=a, bevel=0); p.cyl((0, .6, 0), (e[0]*.6, .3, e[2]*.6), .014, M, 6)
    p.box((-.75, .13, .1), (.2, .26, .4), P2, bevel=.012); p.box((-.75, .27, .1), (.21, .03, .41), P2, bevel=0); p.box((-.8, .13, -.45), (.2, .26, .4), P2, ry=.3, bevel=.012)
    rnd = random.Random(2)
    for k in range(26): a = rnd.uniform(0, 6); q = rnd.uniform(.25, .8); p.cyl((q*math.cos(a), .012, q*math.sin(a)-.2), (q*math.cos(a)+rnd.uniform(-.09,.09), .012, q*math.sin(a)-.2+rnd.uniform(-.09,.09)), .009, L, 5, .001)
    p = Lean('mitragliatrice'); b = dict(bevel=.006)  # origine nel perno
    p.box((0, .13, -.12), (.13, .17, .72), D, **b); p.box((0, .225, -.1), (.115, .03, .6), D, **b); p.box((0, .13, .3), (.1, .13, .16), D, **b); p.box((0, .02, .0), (.09, .08, .34), P2, **b); p.cyl((-.08, .0, 0), (.08, .0, 0), .035, M, 12)
    p.cyl((0, .14, .36), (0, .14, .82), .05, D, 14, .004)
    for k in range(6): [p.cyl((s*.03, .14+.03*q, .42+.06*k), (s*.052, .14+.045*q, .42+.06*k), .011, R, 6, .001) for s in (-1,1) for q in (-1,1)]
    p.barrel((0, .14, .8), (0, .14, 1.62), .024, D, 12); p.turn((0, .14, 1.6), (0, .14, 1.76), [(0,.03),(.1,.045),(.6,.045),(1,.034),(1,.018),(.7,.016)], D, 12); p.hose([(-.05,.2,.5),(-.02,.3,.56),(.05,.2,.62)], .011, D, 6, 6, False)
    p.box((0, .275, -.02), (.03, .07, .05), M, bevel=0); p.box((0, .22, 1.5), (.012, .12, .02), M, bevel=0); p.box((0, .19, 1.5), (.05, .03, .05), D, bevel=0)
    for s in (-1, 1): p.cyl((s*.1, .04, -.6), (s*.1, .2, -.6), .018, R, 8, .002); p.box((s*.07, .2, -.54), (.03, .03, .13), D, bevel=0); p.box((s*.07, .05, -.54), (.03, .03, .13), D, bevel=0)
    p.box((0, .12, -.55), (.05, .05, .03), M, bevel=0); p.cyl((.065, .15, -.12), (.15, .15, -.12), .015, M, 8, .002)
    p.box((-.24, .02, .02), (.16, .22, .34), P2, **b); p.box((-.24, .14, .02), (.17, .02, .35), P2, bevel=0)  # cassetta e nastro
    for k in range(9): t = k/8; x = -.2+.14*t; y = .15+.05*math.sin(t*math.pi); p.cyl((x, y, -.06), (x, y, .08), .012, L, 6, .002)
    p.loft([(.34,-.22),(.36,-.22),(.36,.42),(.34,.42)], [(-.5,.86),(-.14,1)], P2, bevel=0); p.loft([(.34,-.22),(.36,-.22),(.36,.42),(.34,.42)], [(.14,1),(.5,.86)], P2, bevel=0); p.box((0, .36, .35), (.28, .12, .02), P2, bevel=0); p.box((0, -.13, .35), (.28, .18, .02), P2, bevel=0)
    # Cannone automatico da 40 mm con scudo: affusto a crociera, poi la massa che ruota attorno a (0, 1.15, 0)
    p = Lean('cannone-base'); nest(p, 2.15, 4, 4.0, .4); p.turn((0, .12, 0), (0, .8, 0), [(0,.62),(.15,.62),(.2,.42),(.75,.34),(.8,.5),(1,.5)], P2, 20); p.circle_bolts((0, .22, 0), (0,1,0), .55, 10, r=.022)
    for a in range(4): t = TAU*a/4+TAU/8; c, n = math.sin(t), math.cos(t); p.box((c*.85, .16, n*.85), (.16, .14, 1.1), P2, ry=t, taper=.8, bevel=.012); p.cyl((c*1.38, .02, n*1.38), (c*1.38, .42, n*1.38), .035, M, 10); p.cyl((c*1.38, .0, n*1.38), (c*1.38, .05, n*1.38), .16, D, 12); p.box((c*1.38, .43, n*1.38), (.26, .025, .03), M, ry=t, bevel=0)
    for k, (x, z, r) in enumerate(((-1.35,-.6,.2),(-1.3,-1.1,-.3),(1.35,-.7,.1))): p.box((x, .2, z), (.42, .4, .8), P2, ry=r, bevel=.012); p.box((x, .41, z), (.44, .04, .82), P2, ry=r, bevel=0); [p.box((x, .2, z+s*.25), (.45, .42, .04), D, ry=r, bevel=0) for s in (-1,1)]
    rnd = random.Random(8)
    for k in range(12): x, z = rnd.uniform(-.8,.8), rnd.uniform(-1.5,-.7); a = rnd.uniform(0,6); p.turn((x,.035,z), (x+.3*math.cos(a),.035,z+.3*math.sin(a)), [(0,.034),(.1,.034),(.75,.032),(.85,.022),(1,.022)], L, 8)
    p = Lean('cannone'); b = dict(bevel=.01)  # origine negli orecchioni
    p.turn((0, -.4, 0), (0, -.3, 0), [(0,.46),(1,.46)], D, 20)
    for s in (-1, 1): p.loft([(-.45,-.3),(.4,-.3),(.22,.16),(-.18,.16)], [(s*.3,1),(s*.36,1)], P2, **b); p.cyl((s*.2, 0, 0), (s*.42, 0, 0), .085, M, 14); p.cyl((s*.44, -.12, -.2), (s*.5, -.12, -.2), .16, D, 16); p.cyl((s*.5, -.02, -.2), (s*.58, -.02, -.2), .018, M, 6)
    p.box((0, .02, -.25), (.3, .3, 1.05), P2, groove=.08, **b); p.box((0, .02, -.85), (.24, .24, .2), D, **b); p.box((0, -.16, .3), (.14, .09, 1.0), D, **b); p.cyl((0, .16, -.1), (0, .16, .75), .05, M, 12)
    p.turn((0, .02, .26), (0, .02, 1.0), [(0,.13),(.1,.13),(.12,.1),(.3,.1),(.31,.115),(.34,.1),(.55,.1),(.56,.115),(.59,.1),(1,.08)], D, 18)
    for k in range(16): p.turn((0, .02, .36+k*.036), (0, .02, .375+k*.036), [(0,.1),(.3,.13),(.7,.13),(1,.1)], D, 12)
    p.barrel((0, .02, .98), (0, .02, 2.9), .045, D, 14); p.turn((0, .02, 2.86), (0, .02, 3.18), [(0,.05),(.1,.075),(.8,.105),(1,.11),(1,.07),(.3,.03)], D, 16)
    p.box((.05, .34, -.2), (.16, .34, .2), P2, **b)
    for k in range(4): p.turn((.05, .5+.075*k, -.33), (.05, .5+.075*k, .12), [(0,.034),(.6,.034),(.72,.022),(1,.006)], L, 8)
    for x in (-1, 1): p.box((.05+x*.05, .62, -.2), (.012, .36, .12), M, bevel=0)
    sh = [(.46,-.42),(.5,-.42),(.36,.62),(.2,.95),(.17,.93),(.32,.6)]  # scudo inclinato in due metà con feritoia
    for s in (-1, 1): p.loft(sh, [(s*.2,1),(s*1.05,1)], P2, bevel=0); p.box((s*.62, .2, .4), (.05, 1.0, .06), D, rx=-.14, bevel=0); p.bolts([(s*(.3+.17*i), -.3, .5) for i in range(5)], (0,0,1), r=.014); p.cyl((s*.3, .1, .4), (s*.36, .0, .0), .02, M, 6)
    p.box((0, .74, .3), (.42, .34, .025), P2, rx=-.35, bevel=0); p.box((0, -.32, .47), (.42, .2, .03), P2, bevel=0)
    for s in (-1, 1): p.box((s*.62, -.3, -.75), (.36, .05, .32), D, bevel=.01); p.box((s*.62, -.08, -.93), (.34, .34, .04), D, rx=.15, bevel=.01); p.box((s*.5, -.42, -.55), (.05, .05, .7), D, bevel=0)
    p.cyl((-.62, .42, .05), (-.62, .42, .2), .05, D, 12); p.box((-.62, .3, .05), (.04, .22, .04), D, bevel=0); [p.turn((-.45, .5, .62), (-.45, .5, .63), [(0,r),(.5,r),(1,r-.01)], M, 14) for r in (.13,.07)]; p.box((-.45, .4, .58), (.02, .24, .02), M, bevel=0)

if __name__ == '__main__':
    out = sys.argv[sys.argv.index('--') + 1]; objs = []
    wall = colors((.4,.385,.35), (.085,.095,.075), accent=(.25,.215,.16), mark=(.47,.46,.42), lens=(.42,.29,.09), red=(.16,.105,.062))
    war = colors((.11,.115,.075), (.075,.083,.055), accent=(.2,.165,.105), mark=(.4,.38,.33), lens=(.36,.24,.08), red=(.3,.03,.02))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for fns, c in (((windows, lambda: balcony('balcone', False), lambda: balcony('balcone-pannelli', True), fittings, roofs), wall), ((guns,), war)):
        tempra.parts.clear(); [f() for f in fns]; objs += vertici.build(tempra.parts, None, vertici.painter(c), reach=.4)
    print('TRIANGOLI', sum(len(o.data.loop_triangles) for o in objs)); vertici.export(objs, os.path.join(out, 'palazzi.glb'))
