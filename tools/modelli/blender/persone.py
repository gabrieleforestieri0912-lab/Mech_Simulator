"""Persone originali, metri: operaio in otto pose, pilota in due, soldato con scheletro e camminata.
Il corpo nasce da volumi fusi e rifatti a maglia unica, poi si mette in posa con ossa vere e cinematica inversa.
blender -b --factory-startup -P persone.py -- <cartella> [figure|pilot|soldier]"""
import bpy, bmesh, math, os, sys, numpy as np
from mathutils import Vector, Matrix, Quaternion, noise
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, vertici
from tempra import C
from veicoli import Lean
tempra.EDGES = True
V = Vector; TAU = math.tau
BOOT, SUIT, BAND, SKIN, HOOD, HELMET, GLOVE, EYE = range(8)

# Posa di riposo: braccia aperte, così la maglia non le salda al busto. Sinistra della persona = +x.
J = {'pelvis':V((0,.95,0)),'spine':V((0,1.12,-.01)),'chest':V((0,1.3,-.01)),'neck':V((0,1.5,-.005)),'head':V((0,1.77,.01))}
for n, s in (('L',1),('R',-1)):
    d = V((s*.86,-.5,.03)).normalized(); J['shoulder'+n] = V((s*.185,1.44,-.005)); J['elbow'+n] = J['shoulder'+n]+d*.285; J['wrist'+n] = J['elbow'+n]+(d+V((0,0,.12))).normalized()*.255; J['hand'+n] = J['wrist'+n]+(d+V((0,0,.12))).normalized()*.17
    J['hip'+n] = V((s*.095,.92,0)); J['knee'+n] = V((s*.11,.5,.02)); J['ankle'+n] = V((s*.115,.1,-.02)); J['toe'+n] = V((s*.13,.04,.17))
BONES = {'pelvis':('pelvis','spine',None),'spine':('spine','chest','pelvis'),'chest':('chest','neck','spine'),'head':('neck','head','chest')}
for n in 'LR': BONES.update({'upper'+n:('shoulder'+n,'elbow'+n,'chest'),'fore'+n:('elbow'+n,'wrist'+n,'upper'+n),'hand'+n:('wrist'+n,'hand'+n,'fore'+n),'thigh'+n:('hip'+n,'knee'+n,'pelvis'),'shin'+n:('knee'+n,'ankle'+n,'thigh'+n),'foot'+n:('ankle'+n,'toe'+n,'shin'+n)})
NAMES = list(BONES)

def blob(balls, voxel, tris, wrinkle=0):
    """Volumi (centro, semiassi) o tratti (a, b, ra, rb) fusi in una pelle sola, lisciata e ridotta."""
    bm = bmesh.new()
    for q in balls:
        if len(q) == 2: m = Matrix.Translation(C(*q[0])) @ Matrix.Diagonal((q[1][0], q[1][2], q[1][1], 1)); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1, matrix=m)
        else:
            a, b, ra, rb = q; a, b = V(a), V(b); n = max(2, int((b-a).length/(min(ra,rb)*.35)))
            for i in range(n+1): t = i/n; bmesh.ops.create_icosphere(bm, subdivisions=2, radius=ra+(rb-ra)*t, matrix=Matrix.Translation(C(*a.lerp(b,t))))
    me = bpy.data.meshes.new('b'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('b', me); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    r = o.modifiers.new('r','REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; s = o.modifiers.new('s','SMOOTH'); s.factor = .5; s.iterations = 6
    me2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me2
    if wrinkle:
        for v in me2.vertices:
            p = v.co; q = V((p.x, p.z, -p.y)); fold = 0
            for k in ('kneeL','kneeR','elbowL','elbowR','wristL','wristR','ankleL','ankleR','spine'):
                e = q-J[k]; near = math.exp(-(e.length/.12)**2); fold += near*math.sin(q.y*95+noise.noise(p*9)*4)
            v.co = p+v.normal*wrinkle*(fold*.9+noise.noise(V((p.x*9,p.y*9,p.z*5)))*1.1)
    me2.calc_loop_triangles(); d = o.modifiers.new('d','DECIMATE'); d.ratio = min(1, tris/len(me2.loop_triangles)); d.use_symmetry = True; d.symmetry_axis = 'X'
    me3 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); return me3

def seg_dist(p, a, b): d = b-a; t = max(0, min(1, (p-a).dot(d)/d.length_squared)); return (a+d*t-p).length

class Body:
    """Vertici, facce, parte del corpo per faccia e pesi delle ossa."""
    def __init__(s): s.v, s.f, s.part, s.w, s.hard = [], [], [], [], []
    def add(s, me, part, bone=None, weigh=None):
        """`bone`: pezzo rigido. `weigh(p)`: dizionario osso -> peso. `part`: numero o funzione del centro di faccia."""
        at = len(s.v); ps = [V((v.co.x, v.co.z, -v.co.y)) for v in me.vertices]; s.v += ps; ws = [{bone:1.} if bone else weigh(p) for p in ps]
        if not bone:  # pesi ammorbiditi lungo la maglia: niente strappi dove due ossa si incontrano
            near = [[] for _ in ps]; [(near[e.vertices[0]].append(e.vertices[1]), near[e.vertices[1]].append(e.vertices[0])) for e in me.edges]
            for _ in range(3): ws = [{b: .5*w.get(b,0)+.5*sum(ws[k].get(b,0) for k in n)/len(n) for b in {x for k in n for x in ws[k]} | set(w)} if n else w for w, n in zip(ws, near)]
            ws = [{b:v for b, v in sorted(w.items(), key=lambda q: -q[1])[:4] if v > .01} for w in ws]
        s.w += ws
        for q in me.polygons: c = V((q.center.x, q.center.z, -q.center.y)); s.f.append(tuple(at+i for i in q.vertices)); s.part.append(part(c) if callable(part) else (part[q.material_index] if isinstance(part, dict) else part)); s.hard.append(bone is not None)
    def hard_piece(s, p, table, bone): me = bpy.data.meshes.new('h'); p.bm.to_mesh(me); s.add(me, table, bone); tempra.parts.pop(p.name, None)

def smooth(a, b, x): t = max(0, min(1, (x-a)/(b-a))); return t*t*(3-2*t)
def weigh(p):
    n = 'L' if p.x >= 0 else 'R'; sh, el, wr = J['shoulder'+n], J['elbow'+n], J['wrist'+n]
    # Il fianco sotto l'ascella resta al busto: decide la distanza dal centro, non quella dalla spalla.
    arm = smooth(.14, .225, abs(p.x)) if p.y > 1.1 else 0
    out = {}
    if arm > 0: e = smooth(-.035, .035, (p-el).dot((wr-el).normalized())); h = smooth(-.01, .03, (p-wr).dot((wr-el).normalized())); out['upper'+n] = arm*(1-e); out['fore'+n] = arm*e*(1-h); out['hand'+n] = arm*e*h
    r = 1-arm
    if r > 0:
        if p.y > 1.45: k = smooth(1.47, 1.53, p.y); out['chest'] = r*(1-k); out['head'] = r*k
        elif p.y > 1.17: k = smooth(1.17, 1.28, p.y); out['spine'] = r*(1-k); out['chest'] = r*k
        elif p.y > .99: k = smooth(.99, 1.1, p.y); out['pelvis'] = r*(1-k); out['spine'] = r*k
        else:
            k = smooth(.8, .95, p.y); kn, an = J['knee'+n].y, J['ankle'+n].y
            if p.y > .8: out['pelvis'] = r*k; out['thigh'+n] = r*(1-k)
            elif p.y > kn-.06: k = smooth(kn-.05, kn+.05, p.y); out['thigh'+n] = r*k; out['shin'+n] = r*(1-k)
            else: k = smooth(an-.01, an+.05, p.y); out['shin'+n] = r*k; out['foot'+n] = r*(1-k)
    return {a:b for a, b in out.items() if b > .004}

def suit(body, tris, bulk=1., bands=()):
    """Tuta: busto, gambe e braccia in una maglia sola, con pieghe a gomiti e ginocchia; `bands`: (a, b, da, a) fasce colorate."""
    b = bulk; q = [((0,1.36,-.005),(.165*b,.12,.105*b)),((0,1.22,.0),(.15*b,.13,.1*b)),((0,1.07,-.003),(.145*b,.12,.098*b)),((0,.96,-.01),(.16*b,.095,.112*b)),((0,1.44,-.015),(.15*b,.055,.07)),((0,1.44,-.01),(0,1.5,-.005),.06,.055),((0,1.475,-.018),(.13*b,1.452,-.012),.05,.052),((0,1.475,-.018),(-.13*b,1.452,-.012),.05,.052)]
    for n, s in (('L',1),('R',-1)):
        hip, kn, an, sh, el, wr = (J[k+n] for k in ('hip','knee','ankle','shoulder','elbow','wrist')); m = lambda a, c, t: a.lerp(c, t)
        q += [(sh+V((s*.0,-.005,0)),(.057*b,.056,.06*b)),((s*.09,.93,-.035),(.085*b,.09,.085*b)),(hip+V((0,-.03,0)),m(hip,kn,.55),.088*b,.074*b),(m(hip,kn,.5),kn,.074*b,.06*b),(kn,m(kn,an,.4),.06*b,.063*b),(m(kn,an,.4),an+V((0,.06,0)),.062*b,.052*b),(sh,m(sh,el,.5),.055*b,.053*b),(m(sh,el,.5),el,.054*b,.046*b),(el,m(el,wr,.4),.046*b,.047*b),(m(el,wr,.4),wr-(wr-el)*.05,.046*b,.036*b)]
    me = blob(q, .0115, tris, .0032); bm = bmesh.new(); bm.from_mesh(me)
    for a, c, t0, t1 in bands:
        a, c = V(a), V(c); d = (c-a).normalized()
        for t in (t0, t1):
            o = a.lerp(c, t); fs = [f for f in bm.faces if seg_dist(V((f.calc_center_median().x, f.calc_center_median().z, -f.calc_center_median().y)), a, c) < .2 and (abs(a.x) < .01 or f.calc_center_median().x*a.x > 0)]
            g = set(fs) | {e for f in fs for e in f.edges} | {v for f in fs for v in f.verts}; bmesh.ops.bisect_plane(bm, geom=list(g), plane_co=C(*o), plane_no=C(*d), dist=1e-4)
    bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me)
    def part(c):
        for a, e, t0, t1 in bands:
            a, e = V(a), V(e); d = e-a; t = (c-a).dot(d)/d.length_squared
            if t0 < t < t1 and seg_dist(c, a, e) < (.2 if abs(a.x) < .01 else .1) and (abs(a.x) < .01 and abs(c.x) < .19 or a.x*c.x > 0): return BAND
        return SUIT
    body.add(me, part, weigh=weigh)

def hands(body, tris=230):
    for n, s in (('L',1),('R',-1)):
        e, w = J['elbow'+n], J['wrist'+n]; p = Lean('_q'); p.turn(e.lerp(w,.86), e.lerp(w,1.06), [(0,.041),(.1,.047),(.9,.046),(1,.036)], 0, 10); body.hard_piece(p, {0:GLOVE}, 'fore'+n)
        w, h = J['wrist'+n], J['hand'+n]; d = (h-w).normalized(); fwd = V((0,0,1)); fwd = (fwd-d*fwd.dot(d)).normalized(); inw = d.cross(fwd)*s; at = lambda a, f, i: w+d*a+fwd*f+inw*i
        inw = -inw if inw.x*s > 0 else inw
        q = [(at(-.035,0,0),at(.02,0,0),.041,.036),(at(.02,-.018,0),at(.075,-.026,.004),.022,.02),(at(.02,.018,0),at(.075,.026,.004),.022,.02)]
        for k in range(4): f = -.03+k*.02; q += [(at(.08,f,.004),at(.112,f,.014),.0115,.011),(at(.112,f,.014),at(.13,f*.95,.036),.011,.01),(at(.13,f*.95,.036),at(.118,f*.95,.054),.01,.009)]
        q += [(at(.02,.03,.008),at(.06,.05,.022),.014,.013),(at(.06,.05,.022),at(.092,.046,.036),.0125,.011)]
        body.add(blob(q, .0052, tris), GLOVE, 'hand'+n)

def boots(body, tris=210, sole=True):
    for n, s in (('L',1),('R',-1)):
        a = J['ankle'+n]; x = a.x; f = lambda y, z, dx=0: (x+s*dx,y,z)
        q = [(f(.19,-.03),f(.1,-.03),.058,.056),(f(.075,-.045),f(.06,.08,.006),.05,.046),(f(.06,.08,.006),f(.052,.14,.01),.047,.042),(f(.05,-.06),f(.045,-.05),.045,.045)]
        body.add(blob(q, .009, tris), BOOT, 'foot'+n)
        p = Lean('_b'); p.loft([(-.108,.0),(-.11,.028),(.19,.03),(.198,.018),(.18,.0)],[(x+s*.007-.05,.8),(x+s*.007-.036,1),(x+s*.007+.036,1),(x+s*.007+.05,.8)],0,c=(.04,.015),bevel=0)
        for i in range(4): p.box((x+s*.004,.115+i*.025,.028-i*.012),(.05,.007,.012),1,rx=-.6,bevel=0)
        body.hard_piece(p, {0:BOOT,1:HOOD}, 'foot'+n)

def face(body, tris=620):
    """Testa con lineamenti: cranio, zigomi, mascella, naso, labbra, orecchie."""
    q = [((0,1.665,-.012),(.074,.092,.09)),((0,1.6,.022),(.056,.052,.056)),((0,1.566,.05),(.03,.02,.024)),((0,1.5,-.01),(0,1.58,-.012),.054,.052),((0,1.655,.068),(0,1.622,.092),.009,.013),((0,1.683,.062),(.05,.012,.018)),((0,1.594,.074),(.022,.007,.012)),((0,1.583,.073),(.019,.007,.011))]
    for s in (-1,1): q += [((s*.044,1.63,.05),(.022,.02,.024)),((s*.076,1.64,-.01),(.01,.028,.017)),((s*.05,1.585,.02),(.016,.026,.032)),((s*.011,1.617,.082),(.008,.007,.009))]
    body.add(blob(q, .0062, tris), SKIN, 'head')
    p = Lean('_e')
    for s in (-1,1): p.turn((s*.03,1.655,.058),(s*.031,1.655,.0745),[(0,.017),(.6,.014),(1,.006)],0,8); p.box((s*.031,1.676,.0765),(.032,.006,.008),1,ry=s*.3,rz=-s*.1,bevel=0)
    body.hard_piece(p, {0:EYE,1:HOOD}, 'head')

def worker():
    b = Body(); L = {}
    bands = [((0,.9,0),(0,1.5,0),.5,.56),((0,.9,0),(0,1.5,0),.28,.34)]
    for n in 'LR': bands += [(J['shoulder'+n],J['elbow'+n],.62,.78),(J['knee'+n],J['ankle'+n],.38,.5)]
    suit(b, 1650, 1.05, bands); hands(b, 160); boots(b, 170); face(b, 430)
    p = Lean('_c')  # cintura, tasche degli attrezzi, radio, colletto, taschini, bretelle ad alta visibilità
    p.turn((0,.985,-.004),(0,1.03,-.004),[(0,.172),(1,.17),(1,.12)],0,16); 
    for v in p.bm.verts: v.co.y *= .72
    p.box((0,1.007,.122),(.05,.04,.012),1,bevel=0)
    for s in (-1,1): p.box((s*.165,.93,.03),(.05,.13,.1),0,rz=s*.12,bevel=.008); p.cyl((s*.175,.96,.05),(s*.18,1.06,.055),.012,1); p.cyl((s*.168,.96,.01),(s*.172,1.04,.01),.009,2)
    b.hard_piece(p, {0:BOOT,1:HOOD,2:HELMET}, 'pelvis')
    p = Lean('_c')
    for s in (-1,1): p.box((s*.078,1.29,.103),(.07,.075,.014),1,ry=s*.22,bevel=.004); p.box((s*.078,1.325,.112),(.074,.02,.01),1,ry=s*.22,bevel=0)
    p.box((.075,1.42,.075),(.035,.075,.028),0,rx=-.45,bevel=.004); p.turn((.085,1.45,.06),(.09,1.53,.04),[(0,.005),(1,.003)],0,5); p.hose([(-.066,1.505,.0),(-.05,1.49,.045),(0,1.475,.066),(.05,1.49,.045),(.066,1.505,.0)],.012,2,8,6,False)
    b.hard_piece(p, {0:BOOT,1:BAND,2:SUIT}, 'chest')
    p = Lean('_h')  # elmetto con visiera, nervature, fascia, cuffie, lampada
    p.turn((0,1.695,-.012),(0,1.8,-.012),[(0,.104),(.12,.105),(.45,.096),(.75,.068),(.95,.03),(1,.008)],0,18); p.turn((0,1.69,-.004),(0,1.7,-.004),[(0,.116),(1,.118),(1,.09)],0,18)
    for v in p.bm.verts:
        if -v.co.y > .07 and v.co.z < 1.705: v.co.y -= .022; v.co.z -= .006
    for x in (-.03,0,.03): p.hose([(x,1.715,.09),(x,1.83-abs(x)*.3,.05),(x,1.83-abs(x)*.3,-.07),(x,1.715,-.112)],.006,0,8,5,False)
    p.box((0,1.742,.092),(.034,.024,.02),1,rx=-.4,bevel=.003); p.cyl((0,1.742,.1),(0,1.746,.112),.01,2)
    for s in (-1,1): p.turn((s*.078,1.645,-.012),(s*.113,1.645,-.012),[(0,.034),(.4,.036),(1,.026)],0,10); p.hose([(s*.1,1.66,-.012),(s*.112,1.7,-.012),(s*.1,1.725,-.012)],.007,1,5,5,False); p.hose([(s*.07,1.6,.0),(s*.05,1.55,.03),(0,1.548,.052)],.004,1,5,4,False)
    b.hard_piece(p, {0:HELMET,1:HOOD,2:BAND}, 'head')
    for n in 'LR':
        p = Lean('_k'); k = J['knee'+n]; p.box((k.x,k.y,k.z+.062),(.085,.12,.022),0,bevel=.008); b.hard_piece(p, {0:HOOD}, 'shin'+n)
    return b

def pilot():
    """Tuta di volo imbottita con imbracatura; il casco chiuso con visiera lo completa `pilotGear.ts`."""
    b = Body(); bands = []
    for n in 'LR': bands += [(J['shoulder'+n],J['elbow'+n],.3,.42),(J['hip'+n],J['knee'+n],.52,.6),(J['knee'+n],J['ankle'+n],.3,.36)]
    suit(b, 2900, 1.02, bands); hands(b, 330); boots(b, 260)
    q = [((0,1.665,-.006),(.112,.112,.122)),((0,1.6,.02),(.088,.05,.088))]; b.add(blob(q, .0095, 620), HELMET, 'head')
    q = [((0,1.655,.04),(.093,.047,.094))]; b.add(blob(q, .009, 300), EYE, 'head'); q = [((0,1.5,-.005),(0,1.575,-.0),.066,.07)]; b.add(blob(q, .011, 120), HOOD, 'head')
    p = Lean('_v'); p.box((0,1.585,.098),(.075,.04,.04),1,rx=.2,bevel=.008); p.box((0,1.785,-.02),(.022,.02,.17),0,bevel=.006)
    for s in (-1,1): p.turn((s*.1,1.65,-.005),(s*.128,1.65,-.005),[(0,.036),(.6,.034),(1,.022)],1,12); p.cyl((s*.03,1.578,.1),(s*.045,1.572,.128),.017,1)
    b.hard_piece(p, {0:HELMET,1:HOOD}, 'head')
    p = Lean('_i')  # imbracatura: spallacci, fibbia centrale, cosciali
    for s in (-1,1): p.hose([(s*.08,1.24,.1),(s*.095,1.4,.112),(s*.105,1.535,.02),(s*.095,1.42,-.1),(s*.06,1.25,-.108)],.015,0,12,6,False); p.box((s*.085,1.33,.108),(.045,.03,.014),1,bevel=0); p.box((s*.095,1.21,.1),(.075,.085,.028),2,ry=s*.25,bevel=.006)
    p.turn((0,1.235,.1),(0,1.235,.122),[(0,.034),(.7,.032),(1,.02)],1,12); p.hose([(-.09,1.24,.098),(0,1.235,.112),(.09,1.24,.098)],.014,0,6,6,False); p.box((0,1.33,-.13),(.2,.26,.06),2,bevel=.014); b.hard_piece(p, {0:BAND,1:HOOD,2:SUIT}, 'chest')
    for n, s in (('L',1),('R',-1)):
        h = J['hip'+n]; p = Lean('_g'); y = .8; ring = [(h.x+.088*math.cos(TAU*i/10),y+.02*math.cos(TAU*i/10)*s,h.z+.09*math.sin(TAU*i/10)) for i in range(11)]
        for u, v in zip(ring, ring[1:]): p.cyl(u, v, .013, 0)
        p.box((h.x+s*.085,.72,.01),(.03,.13,.09),1,bevel=.006); b.hard_piece(p, {0:BAND,1:SUIT}, 'thigh'+n)
    return b

# ---------------------------------------------------------------- pose
def ik(a, target, l0, l1, pole):
    """Due ossa da `a` a `target`, con il gomito o il ginocchio verso `pole`."""
    d = target-a; r = min(d.length, (l0+l1)*.999); d.normalize(); c = (l0*l0+r*r-l1*l1)/(2*l0*r); h = l0*math.sqrt(max(0, 1-c*c)); up = (pole-d*pole.dot(d)).normalized(); m = a+d*l0*c+up*h; return m, a+d*r

def pose(k):
    """Dizionario osso -> matrice (dalla posa di riposo)."""
    T = lambda p: Matrix.Translation(p); out = {}; drop = V(k.get('root',(0,0,0))); turn = lambda e: (Matrix.Rotation(e[1],4,'Y')@Matrix.Rotation(e[0],4,'X')@Matrix.Rotation(e[2],4,'Z'))
    def rot(name, parent, joint, e): m = out[parent] if parent else T(drop); j = J[joint]; out[name] = m@T(j)@turn(e)@T(-j)
    rot('pelvis',None,'pelvis',k.get('pelvis',(0,0,0))); rot('spine','pelvis','spine',k.get('spine',(0,0,0))); rot('chest','spine','chest',k.get('chest',(0,0,0))); rot('head','chest','neck',k.get('head',(0,0,0)))
    def swing(name, a0, b0, a1, b1, roll=0): q = (b0-a0).rotation_difference(b1-a1); q = Quaternion((b1-a1).normalized(), roll)@q; out[name] = T(a1)@q.to_matrix().to_4x4()@T(-a0)
    for n, s in (('L',1),('R',-1)):
        sh, el, wr, hd = (J[x+n] for x in ('shoulder','elbow','wrist','hand')); a = out['chest']@sh; t = V(k['hands'][0 if s > 0 else 1]); t = out['chest']@t if k.get('chest_hands') else t+drop*0
        m, e = ik(a, t, (el-sh).length, (wr-el).length, V(k.get('elbow',(s*.5,-.6,-1))) if 'elbow' not in k else V((k['elbow'][0]*s,)+k['elbow'][1:])); swing('upper'+n, sh, el, a, m); swing('fore'+n, el, wr, m, e)
        g = V(k['grip'][0 if s > 0 else 1]) if 'grip' in k else (e-m); swing('hand'+n, wr, hd, e, e+g, s*k.get('roll',0))
        hp, kn, an, to = (J[x+n] for x in ('hip','knee','ankle','toe')); a = out['pelvis']@hp; f = k.get('feet',{}).get(n, (an.x,an.y,an.z,0)); m, e = ik(a, V(f[:3]), (kn-hp).length, (an-kn).length, V((s*.12,0,1))); swing('thigh'+n, hp, kn, a, m); swing('shin'+n, kn, an, m, e)
        out['foot'+n] = T(e)@Matrix.Rotation(s*.12,4,'Y')@Matrix.Rotation(f[3],4,'X')@T(-an)
    return out

STAND = ((.245,.93,.13),(-.245,.93,.13)); STRIDE = .3
def step(phase, arms=True):
    """Un istante della camminata, `phase` 0-1: piede a terra che scorre indietro, poi si solleva e torna avanti."""
    feet = {}; 
    for n, off in (('L',0),('R',.5)):
        t = (phase+off)%1; x = J['ankle'+n].x*.8
        if t < .55: u = t/.55; z = STRIDE*(1-2*u); lift = 0; pitch = -.3*max(0,1-u*5)+.55*max(0,(u-.7)/.3)
        else: u = (t-.55)/.45; z = STRIDE*(-1+2*smooth(0,1,u)); lift = .13*math.sin(math.pi*u); pitch = .55*(1-u)*(1-u)*2 if u < .5 else -.3*(u-.5)*2
        heel = .09*max(0, pitch-.0); feet[n] = (x, J['ankle'+n].y+lift+heel, z-.02, pitch)
    w = math.cos(TAU*phase); k = {'root':(0,-.035+.018*math.cos(2*TAU*phase+math.pi),0),'pelvis':(.04,-.1*w,0),'spine':(.03,.08*w,0),'chest':(.0,.1*w,0),'head':(-.04,-.08*w,0),'feet':feet}
    if arms: k['hands'] = ((.27,.97+.05*abs(w),.05-.24*w),(-.27,.97+.05*abs(w),.05+.24*w))
    return k
POSES = {'fermo':dict(hands=STAND,feet={'L':(.13,.1,.03,0),'R':(-.12,.1,-.05,0)}),
 'indica':dict(hands=((.25,.95,.1),(-.27,1.47,.5)),grip=((.05,-1,.25),(-.05,.15,1)),chest=(0,.18,0),head=(-.05,-.12,0)),
 'lavora':dict(hands=((.17,1.27,.42),(-.17,1.36,.42)),grip=((-.35,.3,1),(.35,.25,1)),spine=(.06,0,0),head=(.12,0,0),elbow=(.8,-.8,-.2)),
 'inalto':dict(hands=((.2,1.86,.12),(-.2,1.88,.12)),grip=((-.15,1,.15),(.15,1,.15)),spine=(-.06,0,0),head=(-.4,0,0),elbow=(1,0,.3)),
 'chino':dict(root=(0,-.13,-.12),pelvis=(.55,0,0),spine=(.25,0,0),chest=(.2,0,0),head=(-.35,0,0),hands=((.16,.62,.52),(-.14,.6,.54)),feet={'L':(.17,.1,.12,0),'R':(-.17,.1,-.16,.12)},elbow=(1,.2,-.3)),
 'passoA':step(0),'passoB':step(.5),
 'seduto':dict(root=(0,-.42,0),pelvis=(-.18,0,0),spine=(.05,0,0),chest=(.06,0,0),head=(.06,0,0),hands=((.24,.98,.33),(-.24,.98,.33)),grip=((-.05,-.1,1),(.05,-.1,1)),feet={'L':(.13,.1,.42,0),'R':(-.13,.1,.42,0)},elbow=(1,-.6,-.4))}

def posed(body, mats):
    return [sum(((mats[b]@p)*w for b, w in ws.items()), V((0,0,0)))/sum(ws.values()) for p, ws in zip(body.v, body.w)]

def mesh(name, body, pts, shift=V((0,0,0)), angle=50):
    me = bpy.data.meshes.new(name); me.from_pydata([C(*(p+shift)) for p in pts], [], body.f); me.update(); me.shade_smooth()
    # Il numero della parte sta nel vertice: dove due parti si toccano, i vertici si separano.
    bm = bmesh.new(); bm.from_mesh(me); bm.edges.ensure_lookup_table(); bm.faces.ensure_lookup_table(); arm = bm.verts.layers.float.new('_ARM'); src = [sum(w for b, w in ws.items() if b[:-1] in ('upper','fore','hand'))/sum(ws.values()) for ws in body.w]
    for v, a in zip(bm.verts, src): v[arm] = a
    pl = bm.verts.layers.float.new('_PART'); fl = bm.faces.layers.int.new('p')
    for f, q in zip(bm.faces, body.part): f[fl] = q
    bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if len({f[fl] for f in e.link_faces}) > 1])
    for f in bm.faces:
        for v in f.verts: v[pl] = f[fl]
    bm.to_mesh(me); bm.free(); me.set_sharp_from_angle(angle=math.radians(angle)); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); me.calc_loop_triangles(); print('TRI', name, len(me.loop_triangles)); return o

def people(body, names, path):
    objs = []
    for n in names:
        pts = posed(body, pose(POSES[n])); low = min(p.y for p in pts); shift = V((0,-low,0))
        if n == 'seduto': e = pose(POSES[n])['head']@V((0,1.655,.07)); shift = V((0,-e.y,-e.z))
        objs.append(mesh(n, body, pts, shift))
    m = bpy.data.materials.new('painted'); [o.data.materials.append(m) for o in objs]
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=False, export_attributes=True, export_texcoords=False, export_yup=True)

# ---------------------------------------------------------------- soldato
def soldier(path):
    b = Body(); bands = [((0,.9,0),(0,1.5,0),.17,.21)]; suit(b, 1700, 1.04, bands); hands(b, 170); boots(b, 170); K0 = dict(enumerate(range(10,20)))
    # parti in più, oltre le otto del corpo: 10 corazza, 11 corazza scura, 12 metallo, 13 lente, 14 accento
    A, AD, MT, LN, AC = range(5)
    q = [((0,1.668,-.01),(.113,.108,.128)),((0,1.655,-.05),(.106,.08,.09))]; b.add(blob(q, .0095, 420), 10, 'head'); q = [((0,1.6,.02),(.075,.055,.085)),((0,1.5,-.005),(0,1.58,0),.062,.06)]; b.add(blob(q, .0105, 190), 11, 'head')
    p = Lean('_h'); p.loft([(.128,1.685),(.13,1.64),(.105,1.625),(.06,1.63),(.06,1.69)],[(-.088,.86),(-.055,1),(.055,1),(.088,.86)],LN,bevel=0); p.loft([(.142,1.7),(.12,1.72),(.05,1.72),(.05,1.695)],[(-.1,.8),(-.06,1),(.06,1),(.1,.8)],A,bevel=0); p.box((0,1.585,.1),(.07,.05,.04),AD,bevel=.008); p.box((0,1.78,-.02),(.05,.016,.13),AD,bevel=0); p.box((0,1.76,.085),(.035,.03,.03),MT,bevel=0)
    for s in (-1,1): p.turn((s*.1,1.655,-.01),(s*.132,1.655,-.01),[(0,.036),(.5,.036),(1,.024)],AD,10); p.cyl((s*.035,1.575,.105),(s*.05,1.57,.13),.016,MT); p.box((s*.108,1.72,-.02),(.012,.02,.1),AD,bevel=0)
    p.turn((.12,1.67,-.05),(.13,1.85,-.08),[(0,.005),(1,.002)],AD,5); b.hard_piece(p, K0, 'head')
    p = Lean('_c'); p.loft([(.13,1.42),(.155,1.3),(.135,1.16),(.1,1.14),(.1,1.44)],[(-.135,.86),(-.07,1),(.07,1),(.135,.86)],A,bevel=.006,groove=.012); p.loft([(-.12,1.46),(-.15,1.3),(-.13,1.12),(-.09,1.12),(-.09,1.46)],[(-.14,.9),(-.08,1),(.08,1),(.14,.9)],A,bevel=.006); p.box((0,1.31,-.2),(.24,.3,.11),AD,bevel=.02); p.box((0,1.2,-.262),(.16,.09,.03),A,bevel=.006); p.cyl((-.1,1.49,-.2),(.1,1.49,-.2),.04,MT)
    for s in (-1,1):
        p.box((s*.1,1.475,.0),(.055,.03,.2),AD,rz=-s*.2,bevel=.006); p.box((s*.158,1.22,.0),(.03,.16,.15),A,bevel=.006); p.turn((s*.08,1.4,-.25),(s*.1,1.62,-.27),[(0,.006),(1,.003)],AD,5) if s>0 else None
    for i in range(3): p.box((-.075+i*.075,1.13,.145),(.062,.09,.035),AD,bevel=.006); p.box((-.075+i*.075,1.165,.166),(.05,.02,.006),MT,bevel=0)
    p.box((.06,1.38,.15),(.05,.03,.008),AC,bevel=0)
    # carabina al petto, puntata avanti
    gx, gy = -.09, 1.245; g = lambda y, z: (gx,gy+y,z)
    p.box(g(0,.3),(.045,.075,.3),AD,bevel=.006); p.box(g(.005,.52),(.05,.055,.2),MT,bevel=.005); p.cyl(g(.012,.6),g(.012,.84),.011,MT); p.cyl(g(.012,.8),g(.012,.86),.018,AD); p.box(g(-.09,.33),(.028,.13,.055),AD,rx=-.2,bevel=.004); p.box(g(-.075,.2),(.03,.09,.04),AD,rx=.3,bevel=.004); p.box(g(-.01,.09),(.035,.08,.16),AD,bevel=.008); p.box(g(.06,.33),(.03,.035,.12),AD,bevel=.004); p.cyl(g(.062,.38),g(.062,.395),.014,LN); p.box(g(.042,.42),(.02,.01,.3),MT,bevel=0); b.hard_piece(p, K0, 'chest')
    p = Lean('_p'); 
    p.turn((0,.985,-.004),(0,1.035,-.004),[(0,.18),(1,.178),(1,.12)],AD,16)
    for v in p.bm.verts: v.co.y *= .72
    for s in (-1,1): p.box((s*.17,.96,.02),(.045,.11,.09),AD,bevel=.008); p.box((s*.08,.965,-.13),(.09,.08,.05),AD,bevel=.008)
    p.box((0,.93,.115),(.11,.11,.02),A,rx=.1,bevel=.006); b.hard_piece(p, K0, 'pelvis')
    for n, s in (('L',1),('R',-1)):
        sh, el, wr = J['shoulder'+n], J['elbow'+n], J['wrist'+n]; d = (el-sh).normalized()
        q = [(sh+d*.045+V((s*.018,.012,0)),(.07,.075,.078))]; b.add(blob(q, .011, 90), 10, 'upper'+n)
        p = Lean('_f'); m = el.lerp(wr,.5)+V((s*.03,.022,0)); p.turn(el.lerp(wr,.2),el.lerp(wr,.82),[(0,.05),(.1,.056),(.9,.05),(1,.042)],A,8); b.hard_piece(p, K0, 'fore'+n)
        k = J['knee'+n]; p = Lean('_k'); p.loft([(k.z+.09,k.y),(k.z+.075,k.y+.075),(k.z+.045,k.y+.08),(k.z+.045,k.y-.08),(k.z+.075,k.y-.07)],[(k.x-.055,.8),(k.x-.03,1),(k.x+.03,1),(k.x+.055,.8)],A,bevel=0); p.loft([(k.z+.07,.4),(k.z+.055,.2),(k.z+.02,.2),(k.z+.03,.4)],[(k.x-.05,.85),(k.x-.02,1),(k.x+.02,1),(k.x+.05,.85)],A,bevel=0); b.hard_piece(p, K0, 'shin'+n)
        h = J['hip'+n]; p = Lean('_t'); p.box((h.x+s*.08,.74,.01),(.03,.17,.11),A if s>0 else AD,bevel=.008); b.hard_piece(p, K0, 'thigh'+n)
    # colore: divisa, corazza, metallo, più l'occlusione nella posa di riposo
    col = {BOOT:(.03,.028,.026),SUIT:(.115,.12,.1),BAND:(.035,.035,.035),GLOVE:(.03,.03,.03),HOOD:(.03,.03,.03),10:(.27,.28,.27),11:(.05,.052,.055),12:(.13,.13,.135),13:(.55,.24,.04),14:(.6,.6,.55)}
    pts = [p.copy() for p in b.v]; me = bpy.data.meshes.new('soldier'); me.from_pydata([C(*p) for p in pts], [], b.f); me.update(); ao = vertici.occlusion(me, .16); size = [len(f) for f in b.f]; part = np.repeat(np.array(b.part), size)
    c = np.ones((len(me.loops),4),np.float32); c[:,:3] = np.array([col[k] for k in part])*(1-.75*np.clip(1.02-ao,0,1))[:,None]; at = me.color_attributes.new('Col','FLOAT_COLOR','CORNER'); at.data.foreach_set('color',c.ravel()); me.color_attributes.render_color_index = 0
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(45)); o = bpy.data.objects.new('soldier', me); bpy.context.collection.objects.link(o); m = bpy.data.materials.new('painted'); me.materials.append(m); me.calc_loop_triangles(); print('TRI soldier', len(me.loop_triangles))
    ad = bpy.data.armatures.new('scheletro'); rig = bpy.data.objects.new('scheletro', ad); bpy.context.collection.objects.link(rig); bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
    for n, (h, t, par) in BONES.items(): e = ad.edit_bones.new(n); e.head = C(*J[h]); e.tail = C(*J[t]); e.parent = ad.edit_bones[par] if par else None
    bpy.ops.object.mode_set(mode='POSE')
    for n in NAMES: g = o.vertex_groups.new(name=n); [g.add([i], w[n], 'REPLACE') for i, w in enumerate(b.w) if n in w]
    o.parent = rig; o.modifiers.new('a','ARMATURE').object = rig
    S = Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1))); sc = bpy.context.scene; sc.render.fps = 24; frames = 24; sc.frame_start = 0; sc.frame_end = frames
    for f in range(0, frames+1, 2):
        k = step(f/frames, False); k.update(chest_hands=True, hands=((-.055,1.2,.475),(-.1,1.155,.17)), grip=((-.55,.15,.6),(.05,-.2,1)), elbow=(.7,-.9,-.2)); k['chest'] = (.05,.03*math.cos(TAU*f/frames),0); mats = pose(k)
        for n in NAMES: pb = rig.pose.bones[n]; pb.rotation_mode = 'QUATERNION'; pb.matrix = S@mats[n]@S.inverted()@pb.bone.matrix_local; bpy.context.view_layer.update(); pb.keyframe_insert('rotation_quaternion',frame=f); pb.keyframe_insert('location',frame=f)
    rig.animation_data.action.name = 'cammina'; bpy.ops.object.mode_set(mode='OBJECT'); m.use_nodes = True; v = m.node_tree.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Col'; m.node_tree.links.new(v.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    o.select_set(True); rig.select_set(True); bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_texcoords=False, export_yup=True, export_force_sampling=True, export_optimize_animation_size=True)

if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; out = a[0]; which = a[1:] or ['figure','pilot','soldier']
    for w in which:
        bpy.ops.wm.read_factory_settings(use_empty=True); tempra.parts.clear(); path = os.path.join(out, w + '.glb')
        if w == 'figure': people(worker(), list(POSES), path)
        elif w == 'pilot': people(pilot(), ['fermo','seduto'], path)
        else: soldier(path)
