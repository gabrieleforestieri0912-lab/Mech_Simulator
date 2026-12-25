"""Camion, carri, carro a cuscino d'aria, droni, caccia ed elicottero originali, con il colore nei vertici.
x a destra, y in alto, z avanti (il muso). blender -b --factory-startup -P veicoli.py -- <cartella>"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, vertici
from tempra import Piece, C, P, P2, M, D, R, G, H, K, W, L
tempra.EDGES = True
TAU = math.tau

class Lean(Piece):
    """Visti da lontano e ripetuti: cilindri senza smusso, scatole piccole a spigolo vivo."""
    def cyl(s, a, b, r, mat, seg=20, lip=0): s.turn(a, b, [(0, r), (1, r)], mat, min(seg, 16 if r > .1 else 8))
    def box(s, c, d, mat, bevel=.018, **k): super().box(c, d, mat, bevel=bevel if min(d) > .045 and bevel > .005 else 0, **k)

def colors(paint, paint2, accent=(.55,.3,.04), mark=(.6,.58,.5), lens=(.75,.72,.55), red=(.4,.03,.02), glass=(.012,.02,.028)):
    return {P:paint, P2:paint2, M:(.23,.23,.225), D:(.035,.036,.04), R:(.013,.013,.014), G:glass, H:accent, K:mark, W:red, L:lens}

def fit(p, lo, hi):
    """Porta il modello alle misure che usa la simulazione (ingombri e collisioni le leggono dal file)."""
    lo, hi = Vector(lo), Vector(hi); vs = [Vector((v.co.x, v.co.z, -v.co.y)) for v in p.bm.verts]
    a = Vector(min(v[i] for v in vs) for i in range(3)); b = Vector(max(v[i] for v in vs) for i in range(3)); print('MISURE', p.name, [round((hi[i]-lo[i])/(b[i]-a[i]), 3) for i in range(3)])
    for v, q in zip(p.bm.verts, vs): v.co = C(*[lo[i] + (q[i] - a[i]) * (hi[i] - lo[i]) / (b[i] - a[i]) for i in range(3)])

def wheel(p, x, y, z, r, w, seg=14, hub=M):
    s = 1 if x > 0 else -1; a, b = (x - w/2, y, z), (x + w/2, y, z)
    p.turn(a, b, [(0,r*.62),(.08,r*.93),(.2,r),(.8,r),(.92,r*.93),(1,r*.62)], R, seg)
    o = x + s * w / 2; p.turn((o - s*w*.25, y, z), (o + s*.004, y, z), [(0,r*.62),(.7,r*.6),(.8,r*.32),(1,r*.24)], hub, 8)

def track(p, x, w, wheels, top, r, link=.1, th=.022, road=None, road_seg=14):
    """Cingolo attorno a `wheels` = [(z, y, r)] (prima e ultima = ruote motrici) con il ramo alto a quota `top`."""
    (z0, y0, r0), (z1, y1, r1) = wheels; path = []
    def arc(z, y, rr, a, b, n):
        for i in range(n + 1): t = a + (b - a) * i / n; path.append(Vector((z + rr * math.cos(t), y + rr * math.sin(t))))
    bz = [z for z, yy, rr in road] if road else [z0, z1]; gr = road[0][1] - road[0][2] if road else y0 - r0
    arc(z1, y1, r1, -math.pi*.36, math.pi/2, 8); arc(z0, y0, r0, math.pi/2, math.pi*1.36, 8); path += [Vector((min(bz), gr)), Vector((max(bz), gr))]
    ln = [(path[(i+1) % len(path)] - path[i]).length for i in range(len(path))]; tot = sum(ln); n = round(tot / link); pos = 0; i = 0
    for k in range(n):
        t = tot * k / n
        while t > pos + ln[i]: pos += ln[i]; i += 1
        a, b = path[i], path[(i+1) % len(path)]; q = a.lerp(b, (t - pos) / max(ln[i], 1e-6)); d = (b - a).normalized(); ang = math.atan2(d.y, d.x)
        p.box((x, q.y, q.x), (w, th, tot / n * .86), D, rx=-ang, bevel=0); nn = Vector((d.y, -d.x))
        p.box((x, q.y + nn.y*th*.8, q.x + nn.x*th*.8), (w*.92, th*.8, tot / n * .25), M, rx=-ang, bevel=0)
    s = 1 if x > 0 else -1
    for z, y, rr in (road or []): p.cyl((x - w*.3, y, z), (x + w*.3, y, z), rr - th*.6, R, road_seg, .006); p.turn((x + s*w*.2, y, z), (x + s*w*.42, y, z), [(0,rr*.72),(.6,rr*.72),(.7,rr*.4),(1,rr*.3)], P2, 12)
    for z, y, rr in wheels:
        p.cyl((x - w*.3, y, z), (x + w*.3, y, z), rr - th*.6, D, 16, .006); p.circle_bolts((x + s*w*.3, y, z), (s,0,0), rr*.5, 6, r=rr*.12, h=.01)

# ---------------------------------------------------------------- camion
def truck():
    p = Lean('truck'); b = dict(bevel=.008)
    # telaio e trattore (muso a +z)
    for x in (-.2, .2): p.box((x,.36,0),(.05,.09,4.6),D,bevel=.004)
    cab = [(2.36,.42),(2.38,.62),(2.3,.86),(2.12,1.2),(1.98,1.26),(1.3,1.26),(1.26,.42)]
    p.loft(cab,[(-.46,.96),(-.42,1),(.42,1),(.46,.96)],P,c=(1.8,.8),groove=.2,bevel=.016)
    p.loft([(2.315,.88),(2.16,1.17),(2.12,1.16),(2.25,.88)],[(-.38,1),(.38,1)],G,bevel=.004); p.box((0,1.0,2.25),(.012,.3,.012),D,rx=-.45,bevel=0)
    for x in (-1, 1):
        p.loft([(2.16,.86),(2.04,1.15),(1.66,1.15),(1.66,.86)],[(x*.44,.98),(x*.466,.96)],G,bevel=.003); p.box((x*.463,.62,1.88),(.008,.42,.5),P,groove=.05,bevel=.003); p.box((x*.472,.8,1.72),(.01,.02,.08),M,bevel=0)
        p.box((x*.56,1.0,2.12),(.05,.22,.08),D,**b); p.hose([(x*.44,1.12,2.1),(x*.52,1.16,2.14),(x*.56,1.1,2.12)],.01,M,6,6,False)
        p.box((x*.32,.56,2.375),(.16,.1,.03),D,bevel=.005); p.cyl((x*.35,.56,2.37),(x*.35,.56,2.4),.036,L,12,.003); p.cyl((x*.27,.56,2.37),(x*.27,.56,2.395),.028,L,10,.003)
        p.cyl((x*.4,.55,1.16),(x*.4,1.5,1.16),.032,M,10); p.cyl((x*.4,.75,1.16),(x*.4,1.15,1.16),.045,D,10)
        p.turn((x*.4,.34,1.0),(x*.4,.34,1.5),[(0,.06),(.06,.1),(.94,.1),(1,.06)],M,14); p.box((x*.44,.3,1.75),(.1,.03,.24),D,bevel=.004); p.box((x*.44,.2,1.75),(.1,.03,.2),D,bevel=.004)
        for z in (2.02,.95,.55): wheel(p,x*.4,.2,z,.2,.16)
        for z in (2.02,): p.loft([(z+.26,.24),(z+.2,.42),(z-.2,.42),(z-.26,.24),(z-.23,.24),(z-.17,.39),(z+.17,.39),(z+.23,.24)],[(x*.31,1),(x*.49,1)],D,bevel=.004)
        p.box((x*.4,.44,.75),(.18,.02,.66),D,bevel=.004)
    p.box((0,.35,2.38),(.9,.16,.06),P2,**b); p.box((0,.56,2.37),(.4,.16,.02),D,bevel=.003); p.louvers((0,.56,2.385),.38,.14,5,M,.4,.02)
    p.loft([(1.98,1.26),(1.7,1.42),(1.36,1.46),(1.36,1.26)],[(-.4,.9),(-.34,1),(.34,1),(.4,.9)],P,c=(1.6,1.26),bevel=.012); 
    for x in (-.24,-.08,.08,.24): p.box((x,1.275,2.0),(.07,.03,.04),H,bevel=.003)
    p.cyl((0,.42,.75),(0,.47,.75),.2,D,18); p.hose([(-.1,.8,1.2),(-.12,.62,1.02),(-.1,.7,.86)],.014,R,10,6); p.hose([(.1,.8,1.2),(.12,.6,1.02),(.1,.7,.86)],.014,H,10,6)
    # rimorchio con container
    p.box((0,.5,-.68),(.94,.07,3.42),D,**b)
    p.box((0,.94,-.68),(.96,.84,3.4),P2,bevel=.01)
    for x in (-1, 1):
        for i in range(17): p.box((x*.483,.94,-2.28+i*.2),(.02,.74,.09),P2,bevel=.004)
        p.box((x*.49,1.345,-.68),(.03,.04,3.42),D,bevel=.004); p.box((x*.49,.54,-.68),(.03,.04,3.42),D,bevel=.004)
        for z in (.97,-2.36): p.box((x*.475,.94,z),(.05,.86,.05),D,bevel=.004)
        for z in (-1.35,-1.78,-2.2): wheel(p,x*.4,.2,z,.2,.16)
        p.box((x*.44,.3,-.35),(.02,.14,1.3),P2,bevel=.004); p.box((x*.34,.24,.42),(.05,.36,.05),M,bevel=.004); p.box((x*.34,.06,.42),(.12,.02,.12),M,bevel=.003)
        for z in (.4,-.5,-1.0): p.box((x*.497,.5,z),(.012,.025,.05),H,bevel=0)
        p.cyl((x*.12,.56,-2.41),(x*.12,1.32,-2.41),.012,M,6,.003); p.cyl((x*.34,.56,-2.41),(x*.34,1.32,-2.41),.012,M,6,.003); p.box((x*.4,.44,-2.4),(.12,.05,.02),W,bevel=.003)
    p.box((0,.94,-2.392),(.012,.78,.012),D,bevel=0); p.box((0,.33,-2.38),(.86,.05,.05),D,bevel=.004)
    for i in range(12): p.box((0,1.362,-2.2+i*.28),(.86,.012,.1),P2,bevel=0)
    p.text('AEGIS',(.498,.98,-.7),.42,ry=math.pi/2); p.text('AEGIS',(-.498,.98,-.7),.42,ry=-math.pi/2)
    fit(p,(-.51,0,-2.41),(.51,1.37,2.41)); return colors((.42,.13,.03),(.2,.215,.22))

# ---------------------------------------------------------------- carri
def turret_kit(p, y, z, w, l, h, gun, r, mat=P, wedge=.3, gx=0, ant=.16):
    """Torretta a cuneo con cannone, mantello, portelli, mitragliatrice, lanciafumogeni, ceste e antenne."""
    pr = [(z+l*.5,y+h*.3),(z+l*.5-wedge*.4,y+h*.04),(z-l*.42,y),(z-l*.5,y+h*.25),(z-l*.46,y+h),(z+l*.12,y+h),(z+l*.34,y+h*.86)]
    p.loft(pr,[(-w/2,.78),(-w*.36,1),(w*.36,1),(w/2,.78)],mat,c=(z-l*.05,y+h*.5),groove=.03,bevel=.008)
    p.box((gx,y+h*.45,z+l*.44),(w*.3,h*.6,l*.16),P2,bevel=.01); yb=y+h*.45; za=z+l*.5
    p.turn((gx,yb,za),(gx,yb,za+gun),[(0,r*1.7),(.06,r*1.7),(.1,r*1.15),(.42,r*1.1),(.44,r*1.55),(.58,r*1.55),(.6,r),(.94,r*.9),(.95,r*1.2),(1,r*1.2),(1,r*.7),(.96,r*.68)],D if r<.03 else mat,14)
    for s,rr in ((-1,.1),(1,.085)):
        x=s*w*.2; p.cyl((x,y+h,z-l*.1),(x,y+h+.03,z-l*.1),rr,P2,16,.006); p.cyl((x,y+h+.03,z-l*.1),(x,y+h+.045,z-l*.1),rr*.75,mat,16,.004)
        for i in range(5): a=TAU*i/5; p.box((x+rr*.86*math.sin(a),y+h+.03,z-l*.1+rr*.86*math.cos(a)),(.035,.026,.02),G,ry=a,bevel=0)
        for i in range(3): p.cyl((s*w*.44,y+h*.55+i*.0,z+l*(.02+i*.07)),(s*w*.5,y+h*.75,z+l*(.05+i*.07)),.02,D,8,.004)
        p.box((s*w*.47,y+h*.5,z-l*.25),(.03,h*.5,l*.3),P2,bevel=.005)
        p.turn((s*w*.36,y+h,z-l*.42),(s*w*.4,y+h+ant,z-l*.5),[(0,.012),(.1,.01),(.12,.004),(1,.002)],D,6)
    p.box((-w*.2,y+h+.08,z-l*.02),(.03,.035,.2),D,bevel=.004); p.cyl((-w*.2,y+h+.08,z+.08*l),(-w*.2,y+h+.08,z+l*.08+.22),.008,D,6,.002)
    p.box((w*.2,y+h+.05,z+l*.12),(.1,.1,.09),D,bevel=.008); p.box((w*.2,y+h+.055,z+l*.12+.046),(.07,.055,.006),L,bevel=0)
    for i in range(4): p.hose([(-w*.36,y+h*.25+i*h*.17,z-l*.48),(-w*.36,y+h*.25+i*h*.17,z-l*.62),(w*.36,y+h*.25+i*h*.17,z-l*.62),(w*.36,y+h*.25+i*h*.17,z-l*.48)],.006,D,8,5,False)
    for i,c in enumerate((P2,D,H)): p.box((-w*.22+i*w*.2,y+h*.4,z-l*.54),(w*.17,h*.5,l*.09),c if c!=H else P2,bevel=.008)

def hull_details(p, y, z0, z1, w):
    """Ponte: griglie motore, cavi, attrezzi, fari, portello del pilota."""
    p.louvers((0,y+.006,z0+.2),w*.5,.02,1,D); 
    for i in range(6): p.box((0,y+.006,z0+.1+i*.05),(w*.56,.012,.026),D,rx=.5,bevel=0)
    for s in (-1, 1):
        p.cyl((s*w*.38,y+.012,z0+.2),(s*w*.38,y+.024,z0+.2),.07,P2,14,.004); p.hose([(s*w*.44,y+.015,z0+.5),(s*w*.48,y+.02,(z0+z1)/2),(s*w*.44,y+.015,z1-.3)],.009,M,10,5,False)
    p.cyl((w*.22,y,z1-.28),(w*.22,y+.02,z1-.28),.085,P2,16,.005)
    for i in (-1,0,1): p.box((w*.22+i*.05,y+.025,z1-.19),(.04,.02,.02),G,ry=i*.4,bevel=0)

def tanks():
    # tank-raam: carro moderno, minigonne modulari
    p = Lean('tank-raam'); 
    p.loft([(1.3,.36),(1.1,.24),(-1.1,.2),(-1.2,.32),(-1.16,.56),(.55,.58),(1.0,.5)],[(-.44,1),(.44,1)],P,groove=.1,bevel=.012)
    p.loft([(1.28,.42),(1.0,.52),(.5,.6),(-1.18,.58),(-1.2,.46),(1.1,.4)],[(-.64,1),(.64,1)],P,groove=.1,bevel=.01)
    for s in (-1, 1):
        track(p,s*.54,.2,((-1.0,.3,.15),(1.04,.32,.14)),.46,.13,road=[(-.76+i*.29,.17,.145) for i in range(6)])
        for i in range(7): p.box((s*.655,.4,-.95+i*.31),(.03,.26,.295),P if i%3 else P2,bevel=.008); p.bolts([(s*.671,.47,-.95+i*.31+d) for d in(-.1,.1)],(s,0,0),r=.012,h=.008)
        p.cyl((s*.5,.5,1.2),(s*.5,.5,1.25),.04,L,12,.004); p.box((s*.5,.5,1.19),(.12,.1,.05),D,bevel=.006); p.box((s*.42,.44,-1.2),(.14,.05,.02),W,bevel=.003); p.cyl((s*.3,.36,1.2),(s*.3,.36,1.27),.02,M,8,.004)
    hull_details(p,.59,-1.15,1.0,1.1); p.cyl((0,.58,-.05),(0,.63,-.05),.4,D,24); turret_kit(p,.63,-.1,.98,1.25,.25,.98,.032)
    for i in range(4): p.box((-.3+i*.2,.33,1.22),(.17,.1,.05),P2,rx=-.6,bevel=.006)
    fit(p,(-.66,0,-1.4),(.66,.98,1.4)); cols={'tank-raam':colors((.27,.235,.16),(.17,.155,.11))}
    # tank-panzer: carro medio d'altri tempi, corazza ad angoli vivi
    p = Lean('tank-panzer')
    p.loft([(.86,.22),(.72,.12),(-.78,.12),(-.86,.22),(-.84,.36),(.74,.36)],[(-.22,1),(.22,1)],P,bevel=.006); p.box((0,.4,-.05),(.6,.1,1.44),P,bevel=.008,groove=.06); p.box((0,.4,.66),(.56,.11,.06),P,rx=-.2,bevel=.006)
    for s in (-1, 1):
        track(p,s*.3,.13,((-.72,.2,.11),(.74,.22,.11)),.3,.08,link=.07,th=.015,road=[(-.52+i*.15,.085,.07) for i in range(8)],road_seg=10)
        for i in range(4): p.cyl((s*.26,.3,-.45+i*.3),(s*.33,.3,-.45+i*.3),.032,D,10,.004)
        p.box((s*.3,.355,0),(.16,.014,1.72),P2,bevel=.003); p.box((s*.3,.39,-.1),(.1,.05,.3),P2,bevel=.005); p.cyl((s*.32,.38,.35),(s*.32,.38,.62),.012,H,6,.002); p.cyl((s*.27,.4,.78),(s*.27,.4,.82),.028,L,10,.003); p.box((s*.27,.38,.78),(.02,.05,.02),D,bevel=0)
        for i in range(3): p.box((s*.26,.425,-.62+i*.07),(.08,.014,.04),D,bevel=0)
    p.cyl((.12,.4,.7),(.12,.4,.8),.014,D,8,.002); p.turn((.12,.4,.68),(.12,.4,.72),[(0,.04),(1,.025)],P2,10); p.box((-.12,.42,.695),(.12,.03,.02),G,bevel=0); p.cyl((0,.3,-.88),(0,.3,-.84),.05,D,12); p.cyl((-.16,.28,-.9),(.16,.28,-.9),.035,D,10)
    p.loft([(.3,.46),(.24,.6),(-.16,.62),(-.26,.6),(-.28,.46)],[(-.21,.86),(-.16,1),(.16,1),(.21,.86)],P,bevel=.008,groove=.04); p.cyl((0,.6,-.12),(0,.665,-.12),.075,P2,16,.006); p.cyl((0,.66,-.12),(0,.68,-.12),.06,D,14,.004); p.box((0,.53,-.34),(.34,.1,.12),P2,bevel=.008)
    for i in range(6): a=TAU*i/6; p.box((.076*math.sin(a),.635,-.12+.076*math.cos(a)),(.03,.014,.01),G,ry=a,bevel=0)
    p.box((0,.54,.3),(.2,.11,.06),P2,bevel=.01); p.turn((0,.54,.3),(0,.54,.9),[(0,.034),(.2,.03),(.24,.02),(.86,.017),(.87,.03),(.98,.03),(1,.02),(1,.011),(.9,.01)],D,12); p.cyl((.07,.54,.32),(.07,.54,.4),.01,D,6,.002)
    for s in (-1, 1): p.box((s*.225,.53,0),(.012,.1,.36),P,bevel=.003)
    p.text('214',(.232,.53,0),.1,ry=math.pi/2); p.text('214',(-.232,.53,0),.1,ry=-math.pi/2)
    fit(p,(-.38,0,-.9),(.38,.68,.9)); cols['tank-panzer']=colors((.135,.14,.135),(.09,.095,.095))
    # tank-mark: romboidale da trincea, cingoli attorno allo scafo
    p = Lean('tank-mark'); rh=[(1.12,.5),(.86,.12),(-.84,.1),(-1.12,.3),(-.86,.58),(.5,.68),(.94,.68)]
    p.loft([(.8,.5),(.7,.16),(-.8,.14),(-.95,.32),(-.7,.54),(.3,.6),(.7,.6)],[(-.34,1),(.34,1)],P,groove=.1,bevel=.008)
    for s in (-1, 1):
        p.loft(rh,[(s*.34,.94),(s*.36,.97),(s*.55,.97),(s*.57,.94)],P,groove=.2,bevel=.006); pts=[Vector(q) for q in rh]; per=[(pts[(i+1)%7]-pts[i]).length for i in range(7)]; tot=sum(per); n=44; i=0; pos=0
        for k in range(n):
            t=tot*k/n
            while t>pos+per[i]: pos+=per[i]; i+=1
            a,b=pts[i],pts[(i+1)%7]; q=a.lerp(b,(t-pos)/per[i]); d=(b-a).normalized(); ang=math.atan2(d.y,d.x); p.box((s*.455,q.y,q.x),(.2,.02,tot/n*.84),D,rx=-ang,bevel=0); nn=Vector((-d.y,d.x)); nn=nn if nn.dot(q-Vector((0,.38)))>0 else -nn; p.box((s*.455,q.y+nn.y*.014,q.x+nn.x*.014),(.2,.014,.012),M,rx=-ang,bevel=0)
        p.loft([(.34,.22),(.36,.5),(-.3,.5),(-.34,.22)],[(s*.57,1),(s*.7,.86),(s*.72,.8)],P2,bevel=.008,groove=.06); p.turn((s*.64,.38,.3),(s*.66,.38,.72),[(0,.045),(.2,.045),(.24,.026),(.95,.024),(1,.03),(1,.016),(.9,.015)],D,12); p.box((s*.735,.36,-.1),(.01,.2,.14),D,bevel=.002)
        for z in (-.7,-.5,.55,.75): p.bolts([(s*.575,y,z) for y in (.24,.34,.44)],(s,0,0),r=.012,h=.01)
        p.hose([(s*.2,.62,-.5),(s*.22,.7,-.62),(s*.2,.56,-.84)],.02,M,8,6,False)
    p.box((0,.68,.4),(.44,.16,.36),P2,bevel=.01,groove=.04); p.box((0,.7,.59),(.3,.03,.012),G,bevel=0); p.cyl((0,.76,.3),(0,.78,.3),.07,D,14); p.turn((0,.46,.72),(0,.46,1.02),[(0,.05),(.3,.05),(.34,.02),(1,.018)],D,10); p.box((0,.62,-.2),(.2,.04,.6),D,bevel=.006); p.cyl((0,.64,-.4),(0,.64,.0),.03,M,10)
    fit(p,(-.74,0,-1.2),(.74,.76,1.2)); cols['tank-mark']=colors((.16,.13,.075),(.125,.1,.06))
    # tank-cyber: quattro cingoli indipendenti, doppio cannone a rotaia
    p = Lean('tank-cyber')
    p.loft([(1.05,.42),(.8,.3),(-.9,.3),(-1.05,.46),(-.8,.68),(.4,.7),(.8,.58)],[(-.52,.86),(-.36,1),(.36,1),(.52,.86)],P,groove=.08,bevel=.014); p.box((0,.31,0),(.6,.12,1.5),D,bevel=.012)
    for s in (-1, 1):
        for z in (-.68,.68):
            track(p,s*.7,.24,((z-.36,.2,.12),(z+.36,.2,.12)),.3,.1,road=[(z-.2+i*.2,.12,.095) for i in range(3)],road_seg=12); p.loft([(z+.42,.3),(z+.3,.46),(z-.3,.46),(z-.42,.3),(z-.3,.38),(z+.3,.38)],[(s*.58,1),(s*.86,1),(s*.92,.9)],P,bevel=.01); p.box((s*.7,.2,z),(.16,.14,.5),P2,bevel=.01)
            p.cyl((s*.42,.36,z),(s*.62,.3,z),.07,D,14); p.box((s*.925,.4,z),(.012,.04,.3),L,bevel=0)
        p.loft([(.9,.46),(.6,.62),(.1,.64),(.1,.52)],[(s*.4,1),(s*.56,.94)],P2,bevel=.008); p.box((s*.3,.47,1.0),(.2,.03,.03),L,rx=.5,bevel=.003)
        p.turn((s*.34,.55,-.98),(s*.34,.55,-1.2),[(0,.07),(.4,.08),(1,.07),(1,.055),(.4,.05)],D,12)
    p.cyl((0,.68,-.1),(0,.76,-.1),.32,D,24); p.loft([(.5,.84),(.3,.76),(-.6,.76),(-.68,.9),(-.45,1.04),(.12,1.04)],[(-.4,.8),(-.26,1),(.26,1),(.4,.8)],P,groove=.05,bevel=.012)
    for s in (-1, 1):
        for y in (-.035,.035): p.box((s*.13,.89+y,.78),(.07,.028,.95),D,bevel=.005)
        p.box((s*.13,.89,.76),(.03,.03,.9),L,bevel=0)
        for i in range(5): p.box((s*.13,.89,.42+i*.18),(.1,.125,.04),P2,bevel=.006)
        p.box((s*.42,.9,-.2),(.1,.16,.36),P2,bevel=.012); 
        for i in range(3): p.cyl((s*.42,.86+i*.04,-.03),(s*.42,.86+i*.04,-.01),.016,W,8,.002)
    p.cyl((0,1.03,-.25),(0,1.09,-.25),.07,D,14); p.box((0,1.12,-.24),(.13,.07,.13),P2,bevel=.01); p.box((0,1.12,-.17),(.09,.03,.012),L,bevel=0)
    fit(p,(-.93,0,-1.24),(.93,1.15,1.24)); cols['tank-cyber']=colors((.13,.16,.175),(.07,.08,.09),lens=(.1,.55,.7)); return cols

def hovertank():
    p = Lean('hovertank')
    p.loft([(1.42,.5),(1.1,.34),(-1.2,.34),(-1.4,.56),(-1.15,.86),(.45,.9),(1.0,.74)],[(-.86,.84),(-.62,1),(.62,1),(.86,.84)],P,groove=.12,bevel=.018); p.box((0,.35,0),(1.3,.2,2.1),D,bevel=.02)
    for s in (-1, 1):
        for z in (-.8,.75):
            p.turn((s*1.06,.0,z),(s*1.06,.46,z),[(0,.34),(.12,.38),(.55,.38),(.7,.33),(1,.3),(1,.24),(.1,.26)],P2,24); p.cyl((s*1.06,.05,z),(s*1.06,.3,z),.07,D,12)
            for i in range(7): a=TAU*i/7; p.box((s*1.06+.16*math.cos(a),.2,z+.16*math.sin(a)),(.2,.015,.07),M,ry=-a,rx=.5,bevel=0)
            p.box((s*.8,.5,z),(.3,.18,.3),D,bevel=.02); p.circle_bolts((s*1.06,.46,z),(0,1,0),.27,8,r=.02,h=.014); p.hose([(s*.76,.7,z+.1),(s*.96,.76,z+.1),(s*1.02,.5,z)],.025,n=8,seg=6)
        p.loft([(.6,.5),(.44,.76),(-.44,.78),(-.6,.5)],[(s*.8,1),(s*1.18,.96),(s*1.24,.84)],P,bevel=.012,groove=.06); p.text('H4',(s*1.246,.62,0),.26,ry=s*math.pi/2)
        p.box((s*.5,.6,1.2),(.26,.08,.1),D,rx=.4,bevel=.01); p.cyl((s*.5,.61,1.22),(s*.5,.6,1.29),.04,L,12,.005); p.box((s*.5,.62,-1.31),(.3,.08,.04),W,bevel=.006); p.turn((s*.3,.66,-1.2),(s*.3,.7,-1.48),[(0,.1),(.3,.13),(1,.11),(1,.085),(.3,.08)],D,16)
    p.cyl((0,.86,-.1),(0,.96,-.1),.52,D,28); turret_kit(p,.96,-.15,1.24,1.5,.36,.95,.05)
    for i in range(6): p.box((0,.885,-.95+i*.07),(.7,.02,.035),D,rx=.5,bevel=0)
    p.box((0,.8,.95),(.5,.05,.26),H,rx=.27,bevel=.006)
    fit(p,(-1.43,0,-1.5),(1.43,1.63,1.5)); return colors((.115,.14,.085),(.075,.085,.065))

def drones():
    out = {}
    def rotor(p, x, y, z, r):
        p.turn((x,y-.018,z),(x,y+.018,z),[(0,r),(1,r),(1,r*.9),(0,r*.9),(0,r)],P2,18); p.cyl((x,y-.02,z),(x,y+.022,z),r*.2,D,10,.003)
        for i in range(3): a=TAU*i/3; p.box((x+r*.5*math.cos(a),y+.006,z+r*.5*math.sin(a)),(r*.8,.003,r*.16),D,ry=-a,rx=.3,bevel=0); p.box((x+r*.5*math.cos(a+1),y-.012,z+r*.5*math.sin(a+1)),(r*.82,.005,.007),M,ry=-a-1,bevel=0)
    p = Lean('drone-repair'); b=dict(bevel=.004)
    p.loft([(.13,.0),(.09,-.045),(-.1,-.05),(-.15,.0),(-.1,.055),(.06,.06)],[(-.09,.84),(-.06,1),(.06,1),(.09,.84)],P,groove=.008,bevel=.005)
    for s in (-1,1):
        for z in (-.11,.11): rotor(p,s*.19,.03,z,.075); p.box((s*.12,.02,z*.8),(.1,.016,.026),D,ry=s*(.35 if z<0 else -.35),**b)
        p.cyl((s*.05,-.045,.05),(s*.075,-.09,.1),.011,M,8,.002); p.cyl((s*.075,-.09,.1),(s*.04,-.12,.15),.009,D,8,.002); p.box((s*.04,-.122,.16),(.012,.018,.03),H,bevel=.002); p.cyl((s*.04,.01,.115),(s*.04,.008,.135),.02,L,10,.002)
    p.box((0,.062,-.04),(.06,.012,.11),H,bevel=.003); p.box((0,.064,-.04),(.02,.013,.06),K,bevel=0); p.box((0,.064,-.04),(.05,.0128,.02),K,bevel=0); p.cyl((0,-.05,-.04),(0,-.085,-.04),.03,D,12,.003); p.turn((.05,.05,-.1),(.06,.13,-.13),[(0,.004),(1,.002)],D,5)
    fit(p,(-.27,-.13,-.18),(.27,.13,.18)); out['drone-repair']=colors((.5,.5,.47),(.16,.17,.18),lens=(.1,.6,.35),mark=(.05,.4,.15))
    p = Lean('drone-gun')
    p.loft([(.2,.0),(.12,-.06),(-.14,-.05),(-.2,.02),(-.12,.08),(.08,.085)],[(-.07,.82),(-.045,1),(.045,1),(.07,.82)],P,groove=.01,bevel=.006); rotor(p,0,.14,-.02,.12); p.cyl((0,.07,-.02),(0,.14,-.02),.016,M,8,.002)
    for s in (-1,1): p.loft([(.02,.01),(-.12,.0),(-.16,.02),(-.12,.03)],[(s*.06,1),(s*.135,.7)],P2,bevel=.003); p.box((s*.06,-.1,.02),(.03,.035,.14),D,bevel=.004); p.barrel((s*.06,-.1,.08),(s*.06,-.1,.25),.01,M,8); p.box((s*.05,-.155,-.02),(.008,.07,.12),D,bevel=.002); p.box((s*.05,-.19,0),(.012,.008,.2),D,bevel=.002)
    p.cyl((0,.01,.17),(0,.0,.215),.03,D,12,.004); p.cyl((0,.002,.205),(0,-.002,.222),.02,L,12,.002); p.box((0,-.08,-.02),(.07,.05,.12),D,bevel=.005); p.turn((0,.03,-.18),(0,.035,-.25),[(0,.03),(1,.022),(1,.015)],D,10)
    fit(p,(-.14,-.19,-.25),(.14,.19,.25)); out['drone-gun']=colors((.12,.13,.12),(.075,.08,.08),lens=(.8,.12,.05))
    p = Lean('drone-shield'); p.turn((0,-.09,0),(0,.09,0),[(0,.05),(.2,.1),(.42,.13),(.58,.13),(.8,.1),(1,.05)],P,16); p.cyl((0,-.012,0),(0,.012,0),.142,D,20,.003)
    for i in range(3):
        a=TAU*i/3+math.pi/2; c,s=math.cos(a),math.sin(a); p.cyl((c*.12,0,s*.12),(c*.2,0,s*.2),.016,M,8,.002)
        p.loft([(-.03,-.2),(.0,-.26),(.03,-.2),(.034,.2),(.0,.26),(-.03,.2)],[(-.09,.8),(-.05,1),(.05,1),(.09,.8)],P2,bevel=.004) if 0 else p.box((c*.24,0,s*.24),(.03,.4,.17),P2,ry=-a,bevel=.01,groove=.02); p.box((c*.258,0,s*.258),(.006,.3,.02),L,ry=-a,bevel=0)
        for y in (-.17,.17): p.box((c*.245,y,s*.245),(.036,.03,.19),D,ry=-a,bevel=.005)
    p.turn((0,-.09,0),(0,-.2,0),[(0,.035),(.6,.03),(1,.05),(1,.035)],D,12); p.cyl((0,.09,0),(0,.13,0),.03,L,12,.004); p.cyl((0,.0,.12),(0,0,.142),.035,L,12,.004)
    fit(p,(-.3,-.27,-.28),(.3,.27,.28)); out['drone-shield']=colors((.2,.24,.27),(.1,.12,.14),lens=(.1,.5,.9)); return out

# ---------------------------------------------------------------- caccia e elicottero
def slab(p, pts, y, th, mat, dih=0, **k):
    """Ala o deriva: contorno (x, z) in pianta, spessa `th` alla radice e un quarto alla punta."""
    bm = bmesh.new(); xs=[a for a,_ in pts]; r0,r1=min(xs,key=abs),max(xs,key=abs); f=lambda x: 1-.78*abs(x-r0)/max(abs(r1-r0),1e-6)
    top=[bm.verts.new(C(x,y+dih*abs(x-r0)+th/2*f(x),z)) for x,z in pts]; bot=[bm.verts.new(C(x,y+dih*abs(x-r0)-th/2*f(x),z)) for x,z in pts]; n=len(pts)
    bm.faces.new(top); bm.faces.new(bot)
    for i in range(n): bm.faces.new((top[i],top[(i+1)%n],bot[(i+1)%n],bot[i]))
    p.add(bm, mat, **k)
def fin(p, pts, x, th, mat, cant=0, **k):
    """Deriva verticale: contorno (z, y), spostata in fuori di `cant` per metro d'altezza."""
    bm = bmesh.new(); y0=min(y for _,y in pts); y1=max(y for _,y in pts); f=lambda y:1-.7*(y-y0)/(y1-y0)
    a=[bm.verts.new(C(x+cant*(y-y0)+th/2*f(y),y,z)) for z,y in pts]; b=[bm.verts.new(C(x+cant*(y-y0)-th/2*f(y),y,z)) for z,y in pts]; n=len(pts)
    bm.faces.new(a); bm.faces.new(b)
    for i in range(n): bm.faces.new((a[i],a[(i+1)%n],b[(i+1)%n],b[i]))
    p.add(bm, mat, **k)
def tube(p, sections, mat, seg=20, **k):
    """Fusoliera: sezioni (z, larghezza, altezza, centro y, squadratura)."""
    bm = bmesh.new(); rings=[]
    for z,w,h,y,q in sections:
        ring=[]
        for i in range(seg):
            a=TAU*i/seg; c,s=math.cos(a),math.sin(a); e=2/q; ring.append(bm.verts.new(C(w/2*math.copysign(abs(c)**e,c),y+h/2*math.copysign(abs(s)**e,s),z)))
        rings.append(ring)
    for a,b in zip(rings,rings[1:]):
        for i in range(seg): bm.faces.new((a[i],a[(i+1)%seg],b[(i+1)%seg],b[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1]); p.add(bm, mat, bevel=0, **k)

def jet():
    p = Lean('caccia'); w=dict(bevel=.03, groove=1.6)
    tube(p,[(9.73,.06,.06,-.25,2),(9.2,.34,.32,-.22,2),(8.2,.78,.74,-.14,2),(6.9,1.2,1.2,0,2.2),(5.2,1.5,1.6,.05,2.4),(3.2,1.75,1.7,.02,2.8),(1,2.4,1.5,-.05,3.4),(-3,2.6,1.25,-.1,3.4),(-6.6,1.7,.8,-.05,3),(-8.6,.5,.34,0,2.4)],P,24)
    tube(p,[(7.3,.1,.1,.52,2),(6.7,.72,.62,.62,2),(5.6,.98,1.1,.7,2),(4.3,.96,1.1,.74,2),(3.0,.6,.7,.72,2),(1.6,.2,.3,.68,2)],G,16)
    for z in (6.3,4.6,3.4): p.box((0,1.0+(.18 if z<6 else .0),z),(1.02 if z<6 else .8,.05,.09),D,bevel=.01)
    for s in (-1,1):
        # presa d'aria a cuneo, gondola del motore e ugello a petali
        p.loft([(3.7,.3),(2.9,-1.05),(-1,-1.35),(-6.6,-1.3),(-7.4,-.95),(-7.2,.12),(-1,.34)],[(s*.8,1),(s*.95,1),(s*1.95,1),(s*2.1,.9)],P,c=(-1,-.5),groove=1.2,bevel=.06,seg=2)
        p.loft([(3.74,.2),(3.0,-.95),(2.8,-.95),(3.5,.2)],[(s*1.05,1),(s*1.88,1)],R,bevel=0)
        p.turn((s*1.35,-.62,-7.0),(s*1.35,-.9+.02,-9.3),[(0,.66),(.3,.7),(.34,.62),(.62,.64),(.66,.58),(1,.44),(1,.38),(.6,.46),(.4,.3)],D,20)
        for i in range(12): a=TAU*i/12; p.box((s*1.35+.53*math.cos(a),-.84+.53*math.sin(a),-8.75),(.05,.05,.95),M,rz=a,bevel=0)
        # ala a delta tagliata con bordo d'attacco, flap e pilone
        wing=[(s*1.9,2.4),(s*2.6,.9),(s*9.6,-3.6),(s*10.08,-4.6),(s*9.9,-5.1),(s*1.9,-5.0)]; slab(p,wing,.02,.32,P,-.02,**w); slab(p,[(s*2.1,-5.02),(s*6.2,-5.07),(s*6.1,-5.75),(s*2.1,-5.9)],.0,.14,P2,-.02,bevel=.015); slab(p,[(s*6.4,-5.08),(s*9.6,-5.12),(s*9.5,-5.5),(s*6.35,-5.72)],-.08,.1,P2,-.02,bevel=.015)
        slab(p,[(s*.9,6.2),(s*1.15,4.6),(s*2.3,2.2),(s*1.6,2.0),(s*.9,3)],.1,.1,P,bevel=.015)
        p.turn((s*9.98,-.17,-3.0),(s*9.98,-.17,-6.2),[(0,.02),(.12,.07),(1,.07)],P2,8); 
        for x,z in ((4.2,-2.2),(6.6,-3.2)): p.box((s*x,-.35,z),(.1,.5,1.7),P2,bevel=.02); missile(p,s*x,-.72,z+.2,3.4,.13)
        # impennaggi
        slab(p,[(s*2.0,-6.3),(s*5.4,-8.5),(s*5.5,-9.3),(s*5.1,-9.73),(s*1.95,-8.9)],-.45,.2,P,-.02,**w)
        f=[(-3.9,.2),(-6.3,2.2),(-7.7,2.33),(-8.3,2.25),(-7.9,.1)]; fin(p,f,s*1.75,.2,P,.22*s,bevel=.02,groove=1.2); fin(p,[(-7.96,.3),(-8.32,2.1),(-8.7,1.95),(-8.6,.35)],s*1.79,.08,P2,.22*s,bevel=.01)
        p.box((s*2.24,2.2,-7.6),(.1,.12,.9),H,bevel=.01); p.text('07',(s*1.95+s*.12,1.05,-6.9),.8,ry=s*math.pi/2); p.box((s*9.99,-.05,-3.5),(.05,.05,.3),W if s>0 else L,bevel=0)
        p.cyl((s*.5,.52,6.9),(s*.62,.56,7.4),.03,D,6)
    p.turn((0,-.25,9.6),(0,-.25,10.1),[(0,.03),(1,.008)],M,6); p.loft([(1.4,.72),(.6,.95),(-4.5,.62),(-6.5,.4),(-6.5,.3),(1.4,.4)],[(-.42,.6),(-.2,1),(.2,1),(.42,.6)],P2,c=(0,.4),bevel=.03)
    p.box((.62,-.45,6.4),(.2,.16,1.0),D,bevel=.02); p.box((0,.66,8.2),(.03,.3,.3),D,bevel=.006)
    for z in (-1.8,-.8,.2): p.box((0,-.86,z),(.7,.05,.6),P2,bevel=.01)
    fit(p,(-10.08,-2.33,-9.73),(10.08,2.33,9.73)); return colors((.24,.26,.28),(.17,.185,.2),accent=(.5,.26,.03),mark=(.09,.1,.11))
def missile(p, x, y, z, l, r):
    p.turn((x,y,z-l/2),(x,y,z+l/2),[(0,r*.7),(.02,r),(.82,r),(.92,r*.7),(1,r*.1)],K,10); p.cyl((x,y,z+l*.18),(x,y,z+l*.22),r*1.05,H,10)
    for i in range(4): a=math.pi/4+i*math.pi/2; p.box((x+r*1.7*math.cos(a),y+r*1.7*math.sin(a),z-l*.42),(r*2,.02,l*.12),P2,rz=a,bevel=0)

def helicopter():
    """Elicottero da carico a due rotori, metri: fusoliera a cassone, piloni ai due capi, rampa. Rotori in nodi propri, origine nel mozzo."""
    p = Lean('body')
    tube(p,[(8.1,.5,.4,1.35,2.2),(7.8,1.5,1.2,1.5,2.4),(7.1,2.3,2.0,1.65,2.8),(6.2,2.7,2.5,1.8,3.4),(5.2,2.9,2.7,1.85,4.5),(-4.6,2.9,2.7,1.85,4.5),(-6.4,2.8,2.3,2.05,4),(-7.9,2.4,1.5,2.5,3)],P,28)
    # vetrata, vetri laterali, muso
    for s in (-1,1):
        p.box((s*.56,2.36,7.18),(.95,.86,.05),G,rx=-.72,ry=s*.25,bevel=.02); p.box((s*1.24,2.15,6.5),(.05,.7,.9),G,rz=s*.12,ry=s*.22,bevel=.02); p.box((s*.5,1.3,7.82),(.55,.4,.05),G,rx=.35,ry=s*.4,bevel=.02)
        for i in range(5): p.cyl((s*1.42,2.35,3.6-i*1.75),(s*1.475,2.35,3.6-i*1.75),.24,D,16); p.cyl((s*1.44,2.35,3.6-i*1.75),(s*1.485,2.35,3.6-i*1.75),.19,G,16)
        # serbatoi a fianco dello scafo e carrello
        p.loft([(4.4,.7),(3.9,.45),(-4.1,.45),(-4.8,.8),(-4.2,1.35),(3.9,1.35)],[(s*1.3,1),(s*1.75,1),(s*1.9,.86)],P,groove=.5,bevel=.04,seg=2)
        for z in (3.1,-3.9):
            p.cyl((s*1.6,.75,z),(s*1.6,.36,z),.08,M,10); p.cyl((s*1.6,.36,z),(s*1.95,.36,z),.05,M,8)
            for d in ((-.0,) if z<0 else (.0,)): wheel(p,s*1.78,.36,z,.36,.22)
        # motori accanto al pilone di coda
        p.turn((s*1.35,3.3,-4.4),(s*1.4,3.25,-7.3),[(0,.3),(.04,.4),(.12,.44),(.6,.44),(.72,.36),(1,.3),(1,.24),(.8,.22)],P2,18); p.turn((s*1.35,3.3,-4.35),(s*1.35,3.3,-4.6),[(0,.33),(1,.12)],R,16); p.box((s*1.0,3.15,-5.8),(.6,.4,1.3),P2,bevel=.03)
        p.box((s*1.47,1.6,5.0),(.05,1.6,.9),P2,bevel=.02) if s>0 else None; p.text('AEGIS 21',(s*1.462,1.75,-2.0),.6,ry=s*math.pi/2); p.box((s*1.5,2.9,1),(.02,.12,8.6),H,bevel=0)
        p.cyl((s*1.2,3.0,-7.6),(s*1.2,3.0,-7.72),.1,W if s>0 else L,10); p.box((s*.75,.62,7.0),(.3,.12,.3),D,bevel=.02); p.cyl((s*.75,.6,7.1),(s*.75,.56,7.24),.1,L,12)
    # piloni dei rotori
    p.loft([(7.0,3.0),(6.6,3.5),(5.9,3.95),(5.1,3.95),(3.4,3.35),(2.6,3.05)],[(-.75,.72),(-.45,1),(.45,1),(.75,.72)],P,c=(5,3.0),groove=.5,bevel=.04,seg=2)
    p.loft([(-3.6,3.0),(-4.4,3.9),(-5.2,5.0),(-6.4,5.05),(-7.9,3.9),(-8.2,3.0),(-7.6,2.7)],[(-.62,.8),(-.4,1),(.4,1),(.62,.8)],P,c=(-6,3.2),groove=.6,bevel=.04,seg=2)
    p.loft([(3.4,3.1),(3.2,3.34),(-4.2,3.34),(-4.2,3.1)],[(-.34,.9),(-.26,1),(.26,1),(.34,.9)],P2,groove=.4,bevel=.02)
    for i in range(4): p.box((0,4.35,-7.38+i*.11),(.5,.05,.3),D,rx=-.7,bevel=0)
    p.cyl((0,3.9,5.5),(0,4.35,5.5),.2,M,14); p.cyl((0,5.0,-5.75),(0,5.4,-5.75),.2,M,14)
    # rampa, ganci, antenne, ventre
    p.box((0,1.35,-7.0),(2.2,.12,2.6),P2,rx=.46,bevel=.02); p.box((0,.46,0),(1.0,.08,5.5),D,bevel=.02); p.cyl((0,.44,0),(0,.1,0),.09,M,10); p.hose([(0,.1,-.12),(0,-.1,0),(0,.1,.12)],.05,M,8,6,False)
    p.hose([(-.6,3.25,2.4),(-.9,3.7,-.5),(-.6,3.3,-3)],.015,D,10,4,False); p.box((.4,3.45,1.6),(.03,.4,.3),D,bevel=.01); p.cyl((0,.62,6.6),(0,.4,6.6),.16,D,14); p.cyl((0,.45,6.72),(0,.43,6.78),.08,L,10)
    for name, up in (('rotor-front',1),('rotor-rear',-1)):
        r = Lean(name); r.cyl((0,-.18,0),(0,.16,0),.3,D,16,.02); r.turn((0,.16,0),(0,.32,0),[(0,.2),(1,.08)],M,14)
        for i in range(3):
            a=TAU*i/3; u=Vector((math.cos(a),0,math.sin(a))); q=lambda d,y=0: tuple(u*d+Vector((0,y,0)))
            r.cyl(q(.2),q(1.1),.085,M,10); r.box(q(.75),(.4,.22,.3),D,ry=-a,bevel=.03); r.cyl(q(.45,-.14),q(1.0,-.05),.03,M,8)
            # la pala s'incurva verso il basso per il suo peso
            bm = bmesh.new(); v = Vector((-u.z, 0, u.x)); rows = []
            for k in range(7):
                d = 1.0 + k * 1.33; c = u * d - Vector((0, .0066 * d * d, 0)); rows.append([bm.verts.new(C(*(c + v * e * .31 + Vector((0, (up * e * .06) + t, 0))))) for e, t in ((-1, 0), (.4, .03), (1, 0), (.4, -.03))])
            for g, f in zip(rows, rows[1:]):
                for e in range(4): bm.faces.new((g[e], g[(e + 1) % 4], f[(e + 1) % 4], f[e]))
            bm.faces.new(rows[0]); bm.faces.new(rows[-1]); r.add(bm, D, bevel=0); r.box(q(8.75, -.0066 * 8.75 ** 2), (.35, .075, .63), H, ry=-a, bevel=0)
    return colors((.095,.105,.07),(.07,.077,.055),mark=(.42,.4,.3))

if __name__ == '__main__':
    out = sys.argv[sys.argv.index('--') + 1]; only = sys.argv[sys.argv.index('--') + 2:]
    for fn, name, reach in ((truck,'truck',.2),(tanks,'tanks',.16),(hovertank,'hovertank',.3),(drones,'drones',.05),(jet,'jet',1.),(helicopter,'helicopter',1.)):
        if only and name not in only: continue
        bpy.ops.wm.read_factory_settings(use_empty=True); tempra.parts.clear(); c = fn()
        many = isinstance(next(iter(c.values())), dict)
        paint = (lambda n, *a: vertici.painter(c[n])(n, *a)) if many else vertici.painter(c)
        vertici.export(vertici.build(tempra.parts, None, paint, reach=reach), os.path.join(out, name + '.glb'))
