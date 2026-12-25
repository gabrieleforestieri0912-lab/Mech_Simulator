"""TEMPRA T-1: mech originale, modellato in codice (nessun modello di terzi). Un pezzo per giunto, origine nel giunto.
Coordinate di progetto: x a destra, y in alto, z avanti. blender -b --factory-startup -P tempra.py -- <cartella> [bake]"""
import bpy, bmesh, math, os, sys, json
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio
C = studio.C
HIP = 2.5
RIG = {"bottomY": 2.75, "legs": {"hipX": .84, "kinematics": {"thigh": 1.08, "shin": .98, "meta": .72, "metaPitch": 1.02, "ankleHeight": .42}, "ankleZ": .12, "toeZ": 1.05, "heelZ": -.6},
       "shoulder": [1.22, 3.78, -.05], "gun": [.42, -.78, .42], "pod": [.66, 4.42, -.42]}
MATS = ['paint', 'paint2', 'metal', 'dark', 'rubber', 'glass', 'hazard', 'mark', 'red', 'glow']
P, P2, M, D, R, G, H, K, W, L = range(10)
parts = {}
SEAM = (.62, .41, .8)  # lamiere: larghezza, altezza, quanto si vede la fuga
EDGES = False  # vero: segna gli spigoli smussati nel colore dei vertici (armi e veicoli, che non hanno texture)

class Piece:
    def __init__(s, name): s.bm = bmesh.new(); s.name = name; parts[name] = s
    def add(s, bm, mat, bevel=.018, seg=1, groove=0, only=None):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if groove:  # solco di giunzione attorno ai pannelli grandi
            for f in [f for f in bm.faces if f.calc_area() > groove and (only is None or only(f))]:
                size = math.sqrt(f.calc_area())
                bmesh.ops.inset_individual(bm, faces=[f], thickness=min(.05, size * .1), use_even_offset=True)
                bmesh.ops.inset_individual(bm, faces=[f], thickness=.007, depth=-.014, use_even_offset=True)
                bmesh.ops.inset_individual(bm, faces=[f], thickness=.007, depth=.014, use_even_offset=True)
        if bevel:
            e = [e for e in bm.edges if e.is_manifold and .6 < e.calc_face_angle(0) < 2.8 and e.calc_length() > bevel * 3]
            cut = bmesh.ops.bevel(bm, geom=e, offset=bevel, segments=seg, affect='EDGES', clamp_overlap=True, profile=.6)['faces']
        if EDGES:
            col = bm.loops.layers.float_color.new('Col'); cut = set(cut) if bevel else ()
            for f in bm.faces:
                for l in f.loops: l[col] = (1, 1, 1, 1) if f in cut else (0, 0, 0, 1)
        for f in bm.faces: f.material_index = mat
        me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); s.bm.from_mesh(me); bpy.data.meshes.remove(me)
    def loft(s, prof, xs, mat, c=None, **k):
        """Profilo (z, y) ripetuto lungo x: xs = [(x, scala)], scalato attorno a c."""
        bm = bmesh.new(); c = c or (sum(p[0] for p in prof) / len(prof), sum(p[1] for p in prof) / len(prof))
        rings = [[bm.verts.new(C(x, c[1] + (y - c[1]) * q, c[0] + (z - c[0]) * q)) for z, y in prof] for x, q in xs]
        n = len(prof)
        for a, b in zip(rings, rings[1:]):
            for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        bm.faces.new(rings[0]); bm.faces.new(rings[-1]); s.add(bm, mat, **k)
    def rings(s, rs, mat, **k):
        """Anelli di punti (x, y, z) con lo stesso numero di vertici, uniti in un solido chiuso."""
        bm = bmesh.new(); vs = [[bm.verts.new(C(*p)) for p in r] for r in rs]; n = len(rs[0])
        for a, b in zip(vs, vs[1:]):
            for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        bm.faces.new(vs[0]); bm.faces.new(vs[-1]); s.add(bm, mat, **k)
    def box(s, c, d, mat, rx=0, ry=0, rz=0, taper=1, **k):
        bm = bmesh.new(); m = Matrix.Rotation(rz, 3, 'Z') @ Matrix.Rotation(ry, 3, 'Y') @ Matrix.Rotation(rx, 3, 'X'); v = {}
        for i in (-1, 1):
            for j in (-1, 1):
                for l in (-1, 1):
                    q = taper if l > 0 else 1
                    p = m @ Vector((i * d[0] / 2 * q, j * d[1] / 2 * q, l * d[2] / 2)) + Vector(c); v[i, j, l] = bm.verts.new(C(*p))
        for f in (((-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1)), ((-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)), ((-1,-1,-1),(-1,-1,1),(-1,1,1),(-1,1,-1)),
                  ((1,-1,-1),(1,-1,1),(1,1,1),(1,1,-1)), ((-1,-1,-1),(1,-1,-1),(1,-1,1),(-1,-1,1)), ((-1,1,-1),(1,1,-1),(1,1,1),(-1,1,1))):
            bm.faces.new([v[i] for i in f])
        s.add(bm, mat, **k)
    def turn(s, a, b, rings, mat, seg=20, bevel=0, hollow=0):
        """Solido di rivoluzione da a a b: rings = [(t 0..1, raggio)]."""
        a, b = C(*a), C(*b); ax = (b - a); q = ax.to_track_quat('Z', 'Y').to_matrix(); bm = bmesh.new(); ln = ax.length
        rs = [[bm.verts.new(a + q @ Vector((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), t * ln))) for i in range(seg)] for t, r in rings]
        for u, w in zip(rs, rs[1:]):
            for i in range(seg): bm.faces.new((u[i], u[(i + 1) % seg], w[(i + 1) % seg], w[i]))
        bm.faces.new(rs[0]); bm.faces.new(rs[-1]); s.add(bm, mat, bevel=bevel)
    def cyl(s, a, b, r, mat, seg=20, lip=.012):
        l = (Vector(b) - Vector(a)).length; e = min(.4, lip / l); s.turn(a, b, [(0, r - lip), (e, r), (1 - e, r), (1, r - lip)], mat, seg)
    def barrel(s, a, b, r, mat, seg=14):
        s.turn(a, b, [(0, r), (.985, r), (1, r * .9), (1, r * .62), (.86, r * .58)], mat, seg)
    def bolts(s, pts, n, r=.022, mat=M, h=.016):
        n = Vector(n).normalized()
        for p in pts: p = Vector(p); s.turn(p - n * .006, p + n * h, [(0, r), (.7, r), (1, r * .75)], mat, 6)
    def circle_bolts(s, c, ax, R, count, **k):
        ax = Vector(ax).normalized(); u = ax.orthogonal().normalized(); w = ax.cross(u); c = Vector(c)
        s.bolts([c + R * (u * math.cos(2 * math.pi * i / count) + w * math.sin(2 * math.pi * i / count)) for i in range(count)], ax, **k)
    def hose(s, pts, r, mat=R, n=14, seg=8, rib=True):
        pts = [Vector(p) for p in pts]; bm = bmesh.new(); path = []
        for i in range(n + 1):
            q = list(pts); t = i / n
            while len(q) > 1: q = [a.lerp(b, t) for a, b in zip(q, q[1:])]
            path.append(C(*q[0]))
        prev = None
        for i, p in enumerate(path):
            d = (path[min(i + 1, n)] - path[max(i - 1, 0)]); q = d.to_track_quat('Z', 'Y').to_matrix(); rr = r * (1.12 if rib and i % 2 else 1)
            ring = [bm.verts.new(p + q @ Vector((rr * math.cos(2 * math.pi * k / seg), rr * math.sin(2 * math.pi * k / seg), 0))) for k in range(seg)]
            if prev:
                for k in range(seg): bm.faces.new((prev[k], prev[(k + 1) % seg], ring[(k + 1) % seg], ring[k]))
            prev = ring
        s.add(bm, mat, bevel=0)
    def piston(s, a, b, r):
        a, b = Vector(a), Vector(b); m = a.lerp(b, .55); s.cyl(a, m, r, D, 14); s.cyl(m, b, r * .6, M, 12, .004); s.cyl(m - (b - a).normalized() * .04, m + (b - a).normalized() * .02, r * 1.18, M, 14)
        for p in (a, b): s.cyl(p - Vector((r * 1.3, 0, 0)), p + Vector((r * 1.3, 0, 0)), r * 1.15, D, 12)
    def louvers(s, c, w, h, n, mat=D, tilt=.6, dz=.07):
        for i in range(n): s.box((c[0], c[1] + h * ((i + .5) / n - .5), c[2]), (w, h / n * .35, dz), mat, rx=tilt, bevel=.004)
    def text(s, t, c, size, ry=0, rx=0, mat=K):
        cu = bpy.data.curves.new('x', 'FONT'); cu.body = t; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.resolution_u = 2; cu.extrude = .003
        o = bpy.data.objects.new('x', cu); bpy.context.collection.objects.link(o); bpy.context.view_layer.update(); me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        bm = bmesh.new(); bm.from_mesh(me); m = Matrix.Rotation(ry, 3, 'Y') @ Matrix.Rotation(rx, 3, 'X')
        for v in bm.verts: v.co = C(*(m @ v.co + Vector(c)))
        s.add(bm, mat, bevel=0); bpy.data.objects.remove(o)

def hull():
    h = Piece('hull')
    # bacino e ralla
    h.loft([(.42,2.72),(.5,2.5),(.3,2.24),(-.3,2.24),(-.48,2.5),(-.4,2.72)], [(-.52,.8),(-.4,1),(.4,1),(.52,.8)], P2, groove=.1)
    h.loft([(.56,2.66),(.62,2.46),(.4,2.12),(.3,2.2),(.44,2.5)], [(-.2,.8),(-.14,1),(.14,1),(.2,.8)], P, bevel=.012)
    h.cyl((-.66,HIP,0),(.66,HIP,0),.21,D,24); h.cyl((-.6,HIP,0),(-.52,HIP,0),.27,M,24); h.cyl((.52,HIP,0),(.6,HIP,0),.27,M,24)
    h.turn((0,2.7,0),(0,3.04,0),[(0,.4),(.12,.4),(.14,.34),(.34,.34),(.36,.42),(.56,.42),(.58,.36),(.8,.36),(.82,.5),(1,.5)],D,32)
    h.circle_bolts((0,3.0,0),(0,-1,0),.46,16)
    for x in (-1, 1):
        h.hose([(x*.3,2.55,-.42),(x*.46,2.7,-.72),(x*.4,3.0,-.7)],.045); h.hose([(x*.16,2.5,-.46),(x*.22,2.7,-.82),(x*.2,3.05,-.8)],.035)
        h.piston((x*.3,2.62,.4),(x*.36,3.08,.62),.05)
    # fusoliera
    body = [(1.62,3.42),(1.42,3.2),(.7,2.98),(-.72,2.98),(-1.02,3.22),(-1.08,3.86),(-.78,4.24),(.02,4.36),(.72,4.16),(1.5,3.66)]
    h.loft(body, [(-.74,.8),(-.5,1),(.5,1),(.74,.8)], P, c=(.05,3.62), groove=.09, bevel=.022, seg=2)
    h.loft([(1.7,3.4),(1.48,3.14),(.75,2.92),(.75,3.04),(1.4,3.26),(1.56,3.46)], [(-.42,.94),(-.34,1),(.34,1),(.42,.94)], P2, bevel=.012)
    # abitacolo: vetro, montanti, visiera
    h.loft([(1.4,3.78),(.74,4.24),(.2,4.47),(.0,4.4),(.0,4.2),(.7,4.05),(1.34,3.68)], [(-.34,.93),(-.24,1),(.24,1),(.34,.93)], G, c=(.6,4.0), bevel=.012)
    for x in (-.35, 0, .35): h.loft([(1.47,3.78),(.77,4.29),(.2,4.53),(-.1,4.48),(-.1,4.36),(.18,4.42),(.72,4.19),(1.4,3.7)], [(x-.032,1),(x+.032,1)], P2, bevel=.008)
    h.box((0,4.29,.75),(.74,.06,.06),P2,rx=.6,bevel=.01); h.box((0,3.73,1.43),(.8,.09,.12),D,rx=.7,bevel=.012)
    # muso: sensori, fari, sottomento
    h.cyl((0,3.3,1.42),(0,3.3,1.74),.12,D,20); h.turn((0,3.3,1.7),(0,3.3,1.79),[(0,.1),(.4,.1),(.8,.06),(1,.02)],L,20)
    for x in (-1, 1):
        h.box((x*.29,3.4,1.56),(.2,.15,.16),D,rx=.25,bevel=.014); h.cyl((x*.29,3.4,1.6),(x*.29,3.39,1.665),.05,L,14,.006)
        h.box((x*.2,3.13,1.38),(.12,.1,.3),D,bevel=.012); h.barrel((x*.2,3.12,1.45),(x*.2,3.11,1.84),.032,M)
        # prese d'aria laterali
        inl = [(.78,3.98),(.86,3.3),(.4,3.1),(-.75,3.12),(-.95,3.5),(-.8,4.02)]
        h.loft(inl, [(x*.7,1),(x*.98,1),(x*1.08,.86)], P2 , c=(0,3.55), groove=.08, bevel=.016)
        h.box((x*.88,3.62,.83),(.24,.5,.06),D,rx=-.12,bevel=.01); h.louvers((x*.88,3.62,.875),.22,.46,7,M)
        h.loft([(.7,4.08),(.74,3.94),(-.7,3.98),(-.78,4.12),(-.5,4.2),(.4,4.2)], [(x*.62,1),(x*1.02,1),(x*1.12,.88)], P, bevel=.014, groove=.12)
        h.bolts([(x*1.085,3.3+.0*i,-.55+.22*i) for i in range(5)],(x,0,0),r=.02)
        # attacco spalla
        h.turn((x*.98,3.78,-.05),(x*1.26,3.78,-.05),[(0,.34),(.35,.34),(.36,.27),(.6,.27),(.62,.31),(1,.29)],D,28); h.circle_bolts((x*1.08,3.78,-.05),(x,0,0),.305,12,r=.018)
        # pilone dorsale
        h.box((x*.66,4.3,-.42),(.3,.26,.5),D,bevel=.016); h.cyl((x*.48,4.42,-.42),(x*.84,4.42,-.42),.1,M,20)
        # scarichi
        h.turn((x*.34,3.86,-1.0),(x*.42,4.42,-1.42),[(0,.13),(.1,.15),(.16,.15),(.18,.12),(.7,.12),(.72,.145),(1,.145),(1,.11),(.8,.1)],M,20)
        h.box((x*.37,4.05,-1.17),(.34,.05,.2),D,rx=.6,bevel=.008)
        h.hose([(x*.78,3.3,-.9),(x*.95,3.05,-1.1),(x*.6,2.98,-1.05),(x*.42,3.2,-1.12)],.05)
        h.hose([(x*.6,4.22,.1),(x*.7,4.42,-.05),(x*.66,4.36,-.2)],.028)
        # maniglie e gradini
        for y in (3.36, 3.56): h.hose([(x*1.0,y,.55),(x*1.2,y,.55),(x*1.2,y,.28),(x*1.0,y,.28)],.013,M,8,6,False)
        h.text('07',(x*1.087,3.56,-.36),.3,ry=x*math.pi/2); h.box((x*.52,4.13,.62),(.1,.035,.3),H,rx=.29,bevel=.006)
    # vano motore e radiatore
    h.loft([(-.95,4.05),(-1.28,3.92),(-1.34,3.36),(-1.0,3.14)], [(-.5,.88),(-.42,1),(.42,1),(.5,.88)], P2, bevel=.016)
    h.box((0,3.62,-1.33),(.6,.5,.05),D,rx=.1,bevel=.01); h.louvers((0,3.62,-1.375),.56,.46,8,M,-.6)
    h.circle_bolts((0,3.62,-1.34),(0,0,-1),.36,4)
    # tetto: portello, antenne, periscopio
    h.cyl((0,4.32,-.38),(0,4.4,-.38),.25,P2,28); h.cyl((0,4.4,-.38),(0,4.43,-.38),.19,P,28); h.circle_bolts((0,4.4,-.38),(0,1,0),.222,10,r=.014)
    h.box((0,4.5,-.72),(.2,.24,.2),D,bevel=.016); h.box((0,4.55,-.6),(.13,.1,.05),G,bevel=.008)
    h.turn((-.3,4.2,-.8),(-.36,5.45,-1.05),[(0,.035),(.08,.03),(.1,.012),(.99,.005),(1,.005)],D,8); h.turn((.3,4.2,-.8),(.33,4.95,-.95),[(0,.03),(.12,.026),(.14,.012),(.86,.01),(.87,.024),(1,.024)],D,8)

def arm():
    a = Piece('arm-p')
    a.cyl((0,0,0),(.62,0,0),.23,D,24)
    pad = [(.62,.12),(.56,-.34),(.3,-.52),(-.36,-.52),(-.6,-.28),(-.62,.2),(-.34,.54),(.32,.52)]
    a.loft(pad, [(.2,.9),(.3,1),(.52,1),(.66,.8)], P, c=(0,.02), groove=.07, bevel=.022, seg=2)
    a.loft([(.5,.0),(.44,-.3),(.24,-.4),(-.28,-.4),(-.46,-.2),(-.46,.12),(-.24,.36),(.24,.36)], [(.62,.95),(.7,.95),(.74,.85)], P2, bevel=.012)
    a.text('T',(.746,.04,0),.3,ry=math.pi/2); a.box((.42,.55,-.02),(.24,.05,.6),H,bevel=.008)
    a.bolts([(.705,y,z) for y,z in((.26,.24),(.26,-.26),(-.3,.26),(-.3,-.28))],(1,0,0),r=.026)
    # braccio e gomito
    a.loft([(.2,-.3),(.24,-.8),(.1,-.92),(-.2,-.86),(-.24,-.3)], [(.2,.9),(.26,1),(.54,1),(.6,.9)], P2, groove=.06, bevel=.014)
    a.cyl((.14,-.78,.05),(.68,-.78,.05),.19,D,24); a.cyl((.68,-.78,.05),(.74,-.78,.05),.13,M,20); a.circle_bolts((.735,-.78,.05),(1,0,0),.09,6,r=.016)
    a.piston((.4,-.36,-.3),(.42,-.86,-.16),.055)
    a.box((.42,-.78,.27),(.3,.3,.3),D,bevel=.018); a.hose([(.2,-.2,-.2),(.02,-.5,-.36),(.2,-.85,-.05)],.035); a.hose([(.6,-.4,-.24),(.76,-.62,-.34),(.6,-.9,-.02)],.03)

def leg():
    t = Piece('thigh-p')
    t.cyl((-.2,0,0),(.3,0,0),.27,D,28); t.cyl((.3,0,0),(.36,0,0),.2,M,24); t.circle_bolts((.355,0,0),(1,0,0),.14,8,r=.02)
    t.loft([(.34,.12),(.42,-.36),(.3,-.86),(.1,-1.0),(-.16,-.92),(-.34,-.4),(-.28,.14),(.02,.3)], [(-.2,.88),(-.13,1),(.17,1),(.25,.88)], P, groove=.07, bevel=.02, seg=2)
    t.loft([(.24,-.12),(.3,-.42),(.18,-.72),(-.1,-.7),(-.2,-.36),(-.12,-.1)], [(.22,1),(.29,1),(.32,.86)], P2, bevel=.012)
    t.bolts([(.322,y,z) for y,z in((-.2,.14),(-.2,-.06),(-.58,.1),(-.58,-.06))],(1,0,0),r=.022)
    t.cyl((-.24,-1.08,0),(.28,-1.08,0),.2,D,28); t.cyl((.28,-1.08,0),(.33,-1.08,0),.145,M,24); t.circle_bolts((.33,-1.08,0),(1,0,0),.1,6,r=.018)
    t.piston((.02,-.2,-.38),(.02,-1.02,-.24),.065); t.hose([(-.2,-.1,-.2),(-.32,-.5,-.34),(-.24,-.95,-.14)],.032)
    t.box((.03,-.3,.43),(.2,.34,.04),H,rx=-.13,bevel=.008)
    s = Piece('shin-p')
    s.loft([(.2,.1),(.18,-.7),(.08,-.98),(-.12,-.98),(-.22,-.6),(-.18,.1)], [(-.13,.92),(-.08,1),(.12,1),(.17,.92)], D, bevel=.016)
    s.loft([(.3,.26),(.42,-.02),(.38,-.5),(.24,-.84),(.12,-.8),(.2,-.4),(.18,.1),(.16,.24)], [(-.23,.86),(-.14,1),(.18,1),(.27,.86)], P, groove=.05, bevel=.018, seg=2)
    s.loft([(.34,.2),(.48,.02),(.44,-.16),(.34,-.1)], [(-.13,.85),(-.08,1),(.12,1),(.17,.85)], P2, bevel=.012)
    s.loft([(-.1,-.16),(-.14,-.6),(-.3,-.66),(-.42,-.4),(-.34,-.12)], [(-.16,.86),(-.1,1),(.14,1),(.2,.86)], P2, groove=.05, bevel=.014)
    s.cyl((-.2,-.98,0),(.24,-.98,0),.165,D,24); s.cyl((.24,-.98,0),(.28,-.98,0),.11,M,20); s.circle_bolts((.28,-.98,0),(1,0,0),.075,6,r=.014)
    for x in (-.12, .16): s.piston((x,-.14,-.24),(x,-.88,-.2),.045)
    s.bolts([(sx,.02,.35) for sx in(-.16,.2)],(0,.3,1),r=.018)
    m = Piece('meta-p')
    m.loft([(.13,.06),(.15,-.4),(.1,-.72),(-.1,-.72),(-.17,-.36),(-.13,.06)], [(-.12,.9),(-.07,1),(.11,1),(.16,.9)], P2, bevel=.016, groove=.05)
    m.loft([(.18,-.02),(.24,-.22),(.2,-.58),(.12,-.6),(.12,-.04)], [(-.16,.86),(-.1,1),(.14,1),(.2,.86)], P, bevel=.014)
    m.piston((.02,-.04,-.24),(.02,-.66,-.2),.055); m.cyl((-.2,-.72,0),(.24,-.72,0),.15,D,24); m.cyl((.24,-.72,0),(.27,-.72,0),.1,M,20)
    m.hose([(.18,.0,-.1),(.28,-.3,-.18),(.2,-.62,-.08)],.026)
    f = Piece('foot-p')
    f.loft([(.26,.02),(.42,-.2),(.4,-.32),(-.34,-.32),(-.36,-.2),(-.2,.06)], [(-.26,.82),(-.18,1),(.22,1),(.3,.82)], P, groove=.05, bevel=.018, seg=2)
    f.cyl((-.17,0,0),(.21,0,0),.125,D,20)
    f.box((.02,-.37,.02),(.5,.1,.72),R,bevel=.014)
    toe = [(.1,-.12),(.5,-.2),(.82,-.33),(.86,-.42),(.0,-.42),(-.02,-.2)]
    for x, ry in ((-.17,-.2),(.21,.2)):
        q = Piece('_toe'); q.loft(toe, [(-.15,.85),(-.1,1),(.1,1),(.15,.85)], P2, bevel=.016, groove=.05); q.loft([(.62,-.2),(.9,-.33),(.98,-.42),(.6,-.42)], [(-.09,.85),(-.06,1),(.06,1),(.09,.85)], M, bevel=.01)
        q.cyl((-.17,-.24,.1),(.17,-.24,.1),.09,D,18); q.piston((0,-.02,.08),(0,-.2,.46),.034)
        rot = Matrix.Rotation(ry, 4, 'Z'); q.bm.transform(Matrix.Translation(C(x,0,.24)) @ rot); me = bpy.data.meshes.new('q'); q.bm.to_mesh(me); f.bm.from_mesh(me); del parts['_toe']
    f.loft([(-.2,-.1),(-.24,-.42),(-.62,-.42),(-.58,-.32),(-.36,-.12)], [(-.12,.85),(-.07,1),(.11,1),(.16,.85)], P2, bevel=.014); f.box((.02,-.2,.36),(.3,.03,.12),H,rx=.7,bevel=.005)

def materials(over={}, camo=()):
    """Vernici procedurali: usura sugli spigoli, sporco nelle cavità, colature. Ogni canale si cuoce da un'emissione."""
    spec = {'paint':((.082,.09,.078),.6,0,1),'paint2':((.05,.054,.05),.6,0,1),'metal':((.20,.195,.185),.44,.9,.25),'dark':((.045,.046,.05),.45,.85,.6),'rubber':((.018,.018,.019),.82,0,.1),
            'glass':((.008,.014,.016),.05,.6,0),'hazard':((.33,.21,.04),.6,0,1),'mark':((.42,.41,.37),.6,0,.8),'red':((.45,.03,.02),.4,0,.4)}
    spec.update(over); out = []
    for name in MATS:
        m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; out.append(m)
        if name == 'glow':
            b.inputs['Base Color'].default_value = (.02,.02,.02,1); b.inputs['Emission Color'].default_value = (1,.5,.16,1); b.inputs['Emission Strength'].default_value = 5; continue
        col, rough, metal, wear = spec[name]
        def N(t, **k):
            x = n.new(t)
            for a, v in k.items(): setattr(x, a, v)
            return x
        def math_(op, a, c, clamp=True):
            x = N('ShaderNodeMath', operation=op, use_clamp=clamp)
            for i, v in enumerate((a, c)):
                if isinstance(v, (int, float)): x.inputs[i].default_value = v
                else: l.new(v, x.inputs[i])
            return x.outputs[0]
        def mix(f, a, c):
            x = N('ShaderNodeMix', data_type='RGBA')
            for i, v in ((0, f), (6, a), (7, c)):
                if isinstance(v, (int, float)): x.inputs[i].default_value = v
                elif isinstance(v, tuple): x.inputs[i].default_value = (*v, 1)
                else: l.new(v, x.inputs[i])
            return x.outputs[2]
        def noise(scale, detail=6, stretch=None):
            x = N('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail; tc = N('ShaderNodeTexCoord'); v = tc.outputs['Object']
            if stretch: mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; l.new(v, mp.inputs[0]); v = mp.outputs[0]
            l.new(v, x.inputs['Vector']); return x.outputs[0]
        def step(v, a, c): x = N('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); l.new(v, x.inputs[0]); x.inputs[1].default_value = a; x.inputs[2].default_value = c; return x.outputs[0]
        geo = N('ShaderNodeNewGeometry'); bev = N('ShaderNodeBevel', samples=4); bev.inputs[0].default_value = .016
        dot = N('ShaderNodeVectorMath', operation='DOT_PRODUCT'); l.new(bev.outputs[0], dot.inputs[0]); l.new(geo.outputs['Normal'], dot.inputs[1])
        # fughe fra le lamiere: mattoni irregolari proiettati lungo l'asse dominante della faccia
        tc0 = N('ShaderNodeTexCoord'); xyz = N('ShaderNodeSeparateXYZ'); l.new(tc0.outputs['Object'], xyz.inputs[0]); na = N('ShaderNodeVectorMath', operation='ABSOLUTE'); l.new(geo.outputs['True Normal'], na.inputs[0]); nn = N('ShaderNodeSeparateXYZ'); l.new(na.outputs[0], nn.inputs[0])
        sx = math_('GREATER_THAN', nn.outputs[0], .6); sz = math_('GREATER_THAN', nn.outputs[2], .75); uv = N('ShaderNodeCombineXYZ')
        def pick(f, a, b): x = N('ShaderNodeMix', data_type='FLOAT'); l.new(f, x.inputs[0]); l.new(a, x.inputs[2]); l.new(b, x.inputs[3]); return x.outputs[0]
        l.new(pick(sx, xyz.outputs[0], xyz.outputs[1]), uv.inputs[0]); l.new(pick(sz, xyz.outputs[2], xyz.outputs[1]), uv.inputs[1])
        br = N('ShaderNodeTexBrick', offset=.37, offset_frequency=2, squash=1.7, squash_frequency=3); l.new(uv.outputs[0], br.inputs['Vector']); br.inputs['Scale'].default_value = 1
        for k, v in (('Mortar Size', .0032), ('Mortar Smooth', .3), ('Brick Width', SEAM[0]), ('Row Height', SEAM[1])): br.inputs[k].default_value = v
        seam = br.outputs[1]
        ao = N('ShaderNodeAmbientOcclusion', samples=5); ao.inputs['Distance'].default_value = .28
        edge = step(math_('ADD', math_('SUBTRACT', 1, dot.outputs['Value']), math_('MULTIPLY', noise(9), .16)), (.12), (.26))
        chips = step(noise(26, 10), .69, .71); worn = math_('MULTIPLY', math_('MAXIMUM', math_('MULTIPLY', edge, step(ao.outputs[1], .35, .7)), math_('MULTIPLY', chips, .7)), wear)
        base = tuple(col)
        if name == 'hazard':
            w = N('ShaderNodeTexWave', wave_type='BANDS', bands_direction='DIAGONAL'); w.inputs['Scale'].default_value = 3.2; tc = N('ShaderNodeTexCoord'); l.new(tc.outputs['Object'], w.inputs[0]); base = mix(step(w.outputs[1], .48, .52), base, (.02,.02,.02))
        if name == 'paint':  # macchie mimetiche: un colore per rumore
            for i, k in enumerate(camo): x = noise(1.5 + i * .55, 2, (1, 1, 1.5)); base = mix(step(x, .53, .545), base, k)
        c = mix(math_('MULTIPLY', step(noise(2.2), .3, .75), .45), base, tuple(v * .62 for v in col) if name != 'hazard' and not (camo and name == 'paint') else base)
        dirt = math_('MAXIMUM', math_('MULTIPLY', math_('SUBTRACT', 1, step(ao.outputs[1], .25, .85)), .75), math_('MULTIPLY', step(noise(7, 6, (1,1,.12)), .56, .74), .3))
        c = mix(dirt, c, (.022,.018,.014)) if name != 'glass' else c
        if name in ('paint', 'paint2', 'hazard'):  # lamiere accostate: fughe sottili scure, polvere sulle facce in alto, colature
            c = mix(math_('MULTIPLY', seam, SEAM[2]), c, (.012,.011,.01)); up = N('ShaderNodeSeparateXYZ'); l.new(geo.outputs['Normal'], up.inputs[0])
            c = mix(math_('MULTIPLY', step(up.outputs[2], .35, 1), math_('MULTIPLY', step(noise(3.4, 8), .35, .7), .5)), c, (.15,.125,.09))
            c = mix(math_('MULTIPLY', step(noise(11, 5, (1,1,.05)), .55, .72), .35), c, tuple(v * .35 for v in col))
        c = mix(worn, c, mix(step(noise(40, 4), .4, .6), (.17,.165,.155), (.10,.045,.025)) if name not in ('rubber',) else (.05,.05,.05))
        r = math_('ADD', math_('ADD', rough, math_('MULTIPLY', dirt, .3)), math_('MULTIPLY', math_('SUBTRACT', noise(24), .5, False), .3 if name != 'glass' else .02, False))
        mt = math_('MAXIMUM', metal, worn) if name != 'rubber' else metal
        l.new(c, b.inputs['Base Color']); l.new(r, b.inputs['Roughness']); b.inputs['Metallic'].default_value = metal
        if not isinstance(mt, (int, float)): l.new(mt, b.inputs['Metallic'])
        bump = N('ShaderNodeBump'); bump.inputs['Strength'].default_value = .2; bump.inputs['Distance'].default_value = .01; b2 = N('ShaderNodeBevel', samples=4); b2.inputs[0].default_value = .012
        l.new(b2.outputs[0], bump.inputs['Normal']); l.new(math_('SUBTRACT', noise(60, 4), math_('MULTIPLY', seam, 6 * SEAM[2]), False) if name in ('paint', 'paint2') else noise(60, 4), bump.inputs['Height']); l.new(bump.outputs[0], b.inputs['Normal'])
        # le prese da cui cuoci.py legge i canali: colore, e ruvidezza + metallo in un'immagine sola
        x = N('NodeReroute', name='color'); l.new(c, x.inputs[0]); q = N('ShaderNodeCombineColor')
        for i, v in enumerate((r, mt)):
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: l.new(v, q.inputs[i])
        x = N('NodeReroute', name='surface'); l.new(q.outputs[0], x.inputs[0])
    return out

def build(fns=None, over={}, camo=(), fit=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts.clear()
    for f in fns or (hull, arm, leg): f()
    if fit: fit(parts)
    ms = materials(over, camo); objs = {}
    for name, p in parts.items():
        me = bpy.data.meshes.new(name); p.bm.to_mesh(me)
        for m in ms: me.materials.append(m)
        me.shade_smooth() if hasattr(me, 'shade_smooth') else None
        o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); objs[name] = o
        bpy.context.view_layer.objects.active = o; o.select_set(True); me.set_sharp_from_angle(angle=math.radians(38)); o.select_set(False)
    return objs

def mirror(objs):
    for name in [n for n in objs if n.endswith('-p') and n[:-1] + 'n' not in objs]:  # un lato già disegnato a parte resta com'è
        me = objs[name].data.copy(); bm = bmesh.new(); bm.from_mesh(me)
        for v in bm.verts: v.co.x *= -1
        bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(me); o = bpy.data.objects.new(name[:-1] + 'n', me); bpy.context.collection.objects.link(o); objs[o.name] = o

if __name__ == '__main__':
    import cuoci
    out = sys.argv[sys.argv.index('--') + 1]; os.makedirs(out, exist_ok=True)
    objs = build(fit=lambda q: [__import__('dettagli').dress(v, .03 if k == 'hull' else .02) for k, v in q.items()]); cuoci.bake(list(objs.values()), out, 'tempra'); mirror(objs); tris = 0
    for o in objs.values(): o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
    print('TRIANGOLI', tris); cuoci.export(list(objs.values()), os.path.join(out, 'tempra.glb'))
    json.dump(RIG, open(os.path.join(out, 'rig.json'), 'w'), indent=2)
