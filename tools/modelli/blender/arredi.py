"""Tutto ciò che arreda le mappe di missione: macerie, chioschi, baracche, container, alberi, pali, postazioni, depositi. Originali, metri veri.
Ogni modello sta in piedi su y = 0 e porta in `misura` (larghezza, altezza, profondità) la scatola che sostituisce: la mappa lo scala su quella,
e ciò che sporge (rami, bracci, gronde) resta fuori dall'ingombro. Il materiale `tinta` prende il colore che gli dà la mappa, `fisso` tiene il suo.
Le auto stanno in `auto_civili.py`. blender -b --factory-startup -P arredi.py -- <cartella>"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, vertici
from tempra import P, P2, M, D, R, G, H, K, W, L
from studio import C
from veicoli import Lean, colors
TAU = math.tau; SIZE = {}

def part(name, w, h, d): SIZE[name] = (w, h, d); return Lean(name)
def rod(p, a, b, r, mat, seg=4, r2=None): p.turn(a, b, [(0, r), (1, r if r2 is None else r2)], mat, seg)
def flat(p, c, d, mat, **k): p.box(c, d, mat, bevel=0, **k)
def beam(p, a, b, w, h, mat):
    """Trave dritta fra due punti qualsiasi: larga `w` di traverso, alta `h`."""
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); s = d.cross(Vector((0, 1, 0))); s = (s if s.length > .01 else Vector((1, 0, 0))).normalized(); u = s.cross(d)
    p.rings([[q + s*i*w/2 + u*j*h/2 for i, j in ((-1,-1),(1,-1),(1,1),(-1,1))] for q in (a, b)], mat, bevel=0)
def hull(p, pts, mat):
    """Pezzo rotto: l'involucro di punti sparsi, a facce vive."""
    bm = bmesh.new(); vs = [bm.verts.new(C(*q)) for q in pts]; got = bmesh.ops.convex_hull(bm, input=vs)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); p.add(bm, mat, bevel=0)
def slab(rnd, c, d, n=6, tilt=(0, 0), chop=.3):
    """Punti di una lastra spezzata: due facce quasi piane, contorno irregolare."""
    out = []
    for y in (-1, 1):
        for k in range(n):
            a = TAU*(k + rnd.uniform(-.3, .3))/n; r = 1 - rnd.uniform(0, chop); x, z = d[0]/2*r*max(-1, min(1, 1.25*math.cos(a))), d[2]/2*r*max(-1, min(1, 1.25*math.sin(a)))
            out.append((c[0]+x, c[1] + y*d[1]/2*rnd.uniform(.75, 1) + x*tilt[0] + z*tilt[1], c[2]+z))
    return out
def ribs(p, a, b, h, y, deep, n, mat, out):
    """Lamiera grecata da a a b (pianta x, z), alta h: una fila di pieghe trapezie che sporgono verso `out`."""
    a, b = Vector(a), Vector(b); o = Vector(out); bm = bmesh.new(); rows = []
    for k in range(n):
        for t, e in ((0, 0), (.42, 0), (.55, 1), (.87, 1)): q = a.lerp(b, (k + t)/n) + o*e*deep; rows.append((q.x, q.y))
    rows.append((b.x, b.y)); v = [[bm.verts.new(C(x, yy, z)) for x, z in rows] for yy in (y, y + h)]
    for i in range(len(rows) - 1): bm.faces.new((v[0][i], v[0][i+1], v[1][i+1], v[1][i]))
    sheet(p, bm, mat, (o.x, 0, o.y))
def sheet(p, bm, mat, out):
    """Superficie aperta, girata verso `out`."""
    bm.normal_update(); o = C(*out)
    if sum(f.normal.dot(o)*f.calc_area() for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    if tempra.EDGES: bm.loops.layers.float_color.new('Col')
    for f in bm.faces: f.material_index = mat
    me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); p.bm.from_mesh(me); bpy.data.meshes.remove(me)

def card(p, c, w, h, mat, ry=0, rx=0):
    """Rettangolo solo davanti, posato su una parete: guarda a +z, girato di `ry`."""
    co, si = math.cos(ry), math.sin(ry); cx, sx = math.cos(rx), math.sin(rx); bm = bmesh.new(); v = []
    for x, y in ((-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2)): z = y*sx; y = y*cx; v.append(bm.verts.new(C(c[0]+x*co+z*si, c[1]+y, c[2]-x*si+z*co)))
    bm.faces.new(v); sheet(p, bm, mat, (si*cx, -sx, co*cx))
def shutter(p, x, z, w, h, n, mat=M):
    """Saracinesca a doghe nel suo vano scuro, verso z."""
    card(p, (x, h/2, z+.03), w+.12, h+.06, D); s = 1 if z > 0 else -1; bm = bmesh.new(); rows = []
    for k in range(n): rows += [(.02+h*k/n, .04), (.02+h*(k+.82)/n, .09)]
    v = [[bm.verts.new(C(q, y, z+s*o)) for q in (x-w/2, x+w/2)] for y, o in rows + [(h, .04)]]; [bm.faces.new((a[0], a[1], b[1], b[0])) for a, b in zip(v, v[1:])]; sheet(p, bm, mat, (0, 0, s))
def prune(p):
    """Via le facce che nessuno vede: appoggiate a terra, schiacciate contro un'altra parte o dentro un pezzo chiuso."""
    from mathutils.bvhtree import BVHTree
    bm = p.bm; bm.normal_update(); bm.faces.ensure_lookup_table(); tree = BVHTree.FromBMesh(bm); gone = []
    for f in bm.faces:
        n = f.normal; c = f.calc_center_median()
        if n.z < -.9 and c.z < .06: gone.append(f); continue
        turn = n.to_track_quat('Z', 'Y').to_matrix(); spots = [c] + [v.co.lerp(c, .12) for v in f.verts]
        def shut(q):
            for d in vertici.DIRS[::2]:
                ray = turn @ d; hit, hn, i, far = tree.ray_cast(q + n*.004, ray)
                if hit is None or not (far < .1 or hn.dot(ray) > 0): return False
            return True
        if all(shut(q) for q in spots): gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context='FACES')

# ---------------------------------------------------------------- macerie
def rubble():
    for i in range(3):  # schegge: sono migliaia
        r = random.Random(40+i); p = part(f'scheggia-{i+1}', 1.5, .75, 1.4); hull(p, slab(r, (0, .36, 0), (1.5, .62, 1.4), 5, (r.uniform(-.15,.15), r.uniform(-.15,.15)), .35), P)
    for i in range(6):
        r = random.Random(7+i); p = part(f'maceria-{i+1}', 3.4, 1.5, 3.1); s = (.18, -.2, .3, -.12, .05, .26)[i]
        hull(p, slab(r, (-.2, .72, 0), (2.9, .55, 2.6), 6, (s, r.uniform(-.15,.15))), P)
        hull(p, slab(r, (r.choice((-1,1))*.9, .42, r.uniform(-.7,.7)), (1.4, .8, 1.3), 5, (r.uniform(-.4,.4), .2)), P)
        for k in range(3):  # ferri d'armatura piegati, dal bordo della lastra
            z = -.8+.8*k+r.uniform(-.2,.2); e = 1 if s > 0 else -1; x = e*1.05; y = .72 + x*s; p.hose([(x, y, z), (x+e*.6, y+.05, z), (x+e*r.uniform(.5,1), y+r.uniform(.3,.8), z+r.uniform(-.4,.4))], .022, W, 2, 3, False)
        if i % 2: [flat(p, (r.uniform(-1.4,1.4), .1, r.choice((-1.25,1.3))), (.42, .2, .2), H, ry=r.uniform(0,3), rz=r.uniform(-.4,.4)) for _ in range(3)]  # mattoni
        else: hull(p, slab(r, (r.uniform(-1,1), .25, -1.3), (.7, .5, .6), 4), P2)
def craters():
    p = part('cratere', 2, .12, 2); n = 18; r = random.Random(5); bm = bmesh.new(); rows = []  # labbro di terra smossa attorno al fondo scuro
    for q, y in ((1.0, -.01), (.86, .06), (.72, .11), (.6, .05), (.4, .015)): rows.append([bm.verts.new(C(q*(1+r.uniform(-.06,.06))*math.cos(TAU*k/n), y*r.uniform(.6,1.15), q*(1+r.uniform(-.06,.06))*math.sin(TAU*k/n))) for k in range(n)])
    for a, b in zip(rows, rows[1:]):
        for k in range(n): bm.faces.new((a[k], a[(k+1) % n], b[(k+1) % n], b[k]))
    bmesh.ops.triangulate(bm, faces=bm.faces); sheet(p, bm, H, (0, 1, 0)); bm = bmesh.new(); bm.faces.new([bm.verts.new(C(.42*math.cos(TAU*k/n), .013, .42*math.sin(TAU*k/n))) for k in range(n)]); sheet(p, bm, D, (0, 1, 0))
    for k in range(7): a = r.uniform(0, TAU); hull(p, slab(r, (.8*math.cos(a), .07, .8*math.sin(a)), (.17, .1, .15), 4), P2)

# ---------------------------------------------------------------- casette
def gable(p, w, d, y, up, mat, over=.25):
    """Tetto a due falde con il colmo lungo x."""
    for s in (-1, 1): beam_roof(p, w + over*2, y, up, s*(d/2 + over), mat)
    for x in (-1, 1): bm = bmesh.new(); bm.faces.new([bm.verts.new(C(x*w/2, *q)) for q in ((y, -d/2), (y, d/2), (y+up, 0))]); sheet(p, bm, P, (x, 0, 0))
def beam_roof(p, w, y, up, edge, mat):
    t = .07; p.rings([[(x, y, edge), (x, y+t, edge), (x, y+up+t, 0), (x, y+up, 0)] for x in (-w/2, w/2)], mat, bevel=0)
    for k in range(1, 4): x = -w/2+w*k/4; flat(p, (x, y+up/2+t+.012, edge/2), (.06, .03, math.hypot(edge, up)*.97), D, rx=math.atan2(up, abs(edge))*(1 if edge > 0 else -1))
def window(p, x, y, z, w, h, out, mat=G):
    ry = math.atan2(out[0], out[2]); at = lambda q: (x+out[0]*q, y, z+out[2]*q)
    card(p, at(.03), w+.18, h+.18, K, ry); card(p, at(.05), w, h, mat, ry); card(p, at(.07), .06, h, K, ry); q = at(.08); flat(p, (q[0], y-h/2-.1, q[2]), (w+.3, .07, .2), P2, ry=ry)
def huts():
    w, d = 6., 6.
    p = part('baracca-bassa', w, 4, d); flat(p, (0, 2, 0), (w, 4, d), P); flat(p, (0, .16, 0), (w+.12, .32, d+.12), P2); gable(p, w, d, 4, .4, M)
    for x in (-1, 1):
        for z in (-1, 1): flat(p, (x*(w/2-.1), 2, z*(d/2-.1)), (.3, 4, .3), P2)
    shutter(p, 0, d/2, 2.9, 2.8, 6); flat(p, (0, 2.95, d/2+.1), (3.3, .28, .24), D)
    window(p, 0, 2.3, -d/2, 1.5, 1., (0,0,-1)); window(p, -w/2, 2.2, .6, 1.4, 1., (-1,0,0)); window(p, w/2, 2.2, -.6, 1.4, 1., (1,0,0), R)
    p = part('baracca-alta', w, 7.5, d); flat(p, (0, 3.75, 0), (w, 7.5, d), P); flat(p, (0, .16, 0), (w+.12, .32, d+.12), P2); flat(p, (0, 3.7, 0), (w+.14, .26, d+.14), P2); gable(p, w, d, 7.5, .4, M)
    shutter(p, 0, d/2, 2.9, 2.9, 6); flat(p, (0, 3.05, d/2+.1), (3.3, .3, .24), D)
    for x in (-1.5, 1.5): window(p, x, 5.4, d/2, 1.3, 1.2, (0,0,1), G if x > 0 else R); window(p, x, 5.4, -d/2, 1.3, 1.2, (0,0,-1))
    for s in (-1, 1): window(p, s*w/2, 5.4, 0, 1.4, 1.2, (s,0,0)); window(p, s*w/2, 1.9, .8, 1.4, 1., (s,0,0), R)
    rod(p, (w/2-.2, 0, d/2+.1), (w/2-.2, 7.4, d/2+.1), .06, D, 5)
    # chioschi: 6,6 x 3 x 6,6
    w = d = 6.6; p = part('chiosco-1', w, 3, d); flat(p, (0, 1.5, 0), (w, 3, d), P); flat(p, (0, .12, 0), (w+.1, .24, d+.1), P2)  # edicola con il bancone e la tenda
    flat(p, (0, 3.03, 0), (w+.5, .14, d+.5), M); flat(p, (0, 3.2, 0), (w-.4, .22, d-.4), D); flat(p, (0, 1.75, d/2+.02), (4.6, 1.2, .06), D); flat(p, (0, 1.12, d/2+.25), (4.9, .08, .55), K)
    for k in range(6): flat(p, (-2.05+k*.82, 2.52, d/2+.55), (.8, .05, 1.2), H if k % 2 else K, rx=.35)
    flat(p, (0, 3.25, d/2+.2), (3.6, .55, .1), H); flat(p, (0, 3.25, d/2+.26), (3.3, .35, .02), K); flat(p, (-w/2-.02, 1.1, -1), (.06, 2.2, 1), W); window(p, w/2, 1.8, .5, 1.6, .9, (1,0,0)); window(p, -w/2, 1.8, 1.4, 1.4, .9, (-1,0,0), R)
    flat(p, (1.6, 1.4, -d/2-.03), (1.5, 2.0, .05), K, rz=.03); flat(p, (-.6, 1.5, -d/2-.03), (1.1, 1.5, .05), H, rz=-.05)
    p = part('chiosco-2', w, 3, d); flat(p, (0, 1.5, 0), (w, 3, d), P); flat(p, (0, .12, 0), (w+.1, .24, d+.1), P2); gable(p, w, d, 3, .45, M)  # garage di blocchi
    for s in (-1, 1): shutter(p, s*1.65, d/2, 2.6, 2.4, 5, M if s > 0 else W)
    window(p, 0, 1.9, -d/2, 1.6, .7, (0,0,-1)); flat(p, (0, 2.75, d/2+.08), (6.3, .16, .2), P2)
    p = part('chiosco-3', w, 3, d); flat(p, (0, 1.5, 0), (w-.1, 3, d-.1), D); n = 5  # baracca di lamiera, rappezzata
    for s in (-1, 1): ribs(p, (-w/2, s*(d/2-.04)), (w/2, s*(d/2-.04)), 3, 0, .06, n, P, (0, s)); ribs(p, (s*(w/2-.04), -d/2), (s*(w/2-.04), d/2), 3, 0, .06, n, P, (s, 0))
    gable(p, w, d, 3, .4, W); flat(p, (-1.4, 1.1, d/2+.05), (1.1, 2.2, .06), W); flat(p, (1.5, 1.7, d/2+.05), (1.5, .9, .06), D); flat(p, (1.3, 1.6, d/2+.1), (1.9, .3, .03), W, rz=.2); flat(p, (w/2+.05, 1.2, 1), (.05, 1.5, 2.2), M, rx=.05)
    for x, z in ((-1.5,-1.2),(1.4,1.3),(.2,-2)): p.turn((x, 3.3, z), (x, 3.5, z), [(0,.32),(.5,.36),(1,.32)], R, 8)

# ---------------------------------------------------------------- container
def containers():
    for name, l, n in (('container-lungo', 12.2, 9), ('container-corto', 6.1, 5)):
        w, h = 2.61, 2.6; p = part(name, l, h, w); y0, y1 = .16, h-.14
        for s in (-1, 1): ribs(p, (-l/2+.12, s*(w/2-.08)), (l/2-.12, s*(w/2-.08)), y1-y0, y0, .05, n, P, (0, s)); flat(p, (0, .09, s*(w/2-.06)), (l, .18, .12), P); flat(p, (0, h-.07, s*(w/2-.05)), (l, .14, .1), P)
        ribs(p, (-l/2+.07, -w/2+.1), (-l/2+.07, w/2-.1), y1-y0, y0, .04, 2, P, (-1, 0)); bm = bmesh.new(); bm.faces.new([bm.verts.new(C(x*(l/2-.04), h-.03, z*(w/2-.04))) for x, z in ((-1,-1),(-1,1),(1,1),(1,-1))]); sheet(p, bm, P, (0, 1, 0))
        for x in (-1, 1):
            for z in (-1, 1): flat(p, (x*(l/2-.07), h/2, z*(w/2-.07)), (.15, h, .15), P); [flat(p, (x*(l/2-.09), y, z*(w/2-.08)), (.2, .13, .18), D) for y in (.065, h-.065)]
        for z in (-1, 1):  # porte con le aste di chiusura
            flat(p, (l/2-.05, h/2, z*.6), (.06, h-.3, 1.14), P)
            for q in (.28, .86): card(p, (l/2+.01, h/2, z*q), .06, h-.3, M, TAU/4)
            card(p, (l/2+.02, 1.1, z*.57), .5, .06, M, TAU/4)
        card(p, (l/2+.015, 1.75, -.62), .7, .3, K, TAU/4); card(p, (l*.28, 1.7, w/2-.01), 1.7, .55, K); card(p, (-l*.28, 1.7, -w/2+.01), 1.7, .55, K, TAU/2)

# ---------------------------------------------------------------- alberi
def trees():
    for i in range(4):
        r = random.Random(21+i); h = 7.; p = part(f'albero-{i+1}', .55, h, .55)
        def limb(root, d, ln, w, depth):
            """Ramo a due tratti, che piega verso l'alto; dove finisce si divide."""
            root = Vector(root); d = Vector(d).normalized(); mid = root + d*ln*.5; d2 = (d + Vector((r.uniform(-.3,.3), r.uniform(.05,.4), r.uniform(-.3,.3)))).normalized(); tip = mid + d2*ln*.5; sides = 3
            rings = []
            for q, dd, rr in ((root, d, w), (mid, d, w*.74), (tip, d2, w*.45)):
                a = dd.orthogonal().normalized(); b = dd.cross(a); rings.append([q + rr*(a*math.cos(TAU*k/sides) + b*math.sin(TAU*k/sides)) for k in range(sides)])
            p.rings(rings, W, bevel=0)
            if depth:
                for k in range(2 if depth < 2 else 3):
                    a = TAU*(k/(2 if depth < 2 else 3)) + r.uniform(-.5,.5); s = d2.orthogonal().normalized(); s2 = d2.cross(s); limb(mid.lerp(tip, .35+.32*k), d2*.75 + (s*math.cos(a) + s2*math.sin(a))*r.uniform(.6,.9), ln*r.uniform(.55,.72), w*.42, depth-1)
        lean = (r.uniform(-.25,.25), r.uniform(-.25,.25)); trunk = [((0,-.05,0), .3), ((0,.35,0), .2), ((0,1.9,0), .165), ((lean[0], h*.42, lean[1]), .13), ((lean[0]*2.4, h*.68, lean[1]*2.2), .08), ((lean[0]*2, h*.9, lean[1]*3.4), .02)]
        p.rings([[(c[0]+w*math.cos(TAU*k/6)*(1+(.25 if j == 0 and k % 2 else 0)), c[1], c[2]+w*math.sin(TAU*k/6)) for k in range(6)] for j, (c, w) in enumerate(trunk)], W, bevel=0)
        for k in range(4 + i % 2):
            t = .3 + .13*k; y = h*t; a = k*2.4 + i; c = (lean[0]*max(0, (t-.27))*4.2, y, lean[1]*max(0, (t-.27))*4.2); up = .55 + .25*k/4
            limb(c, (math.cos(a), up, math.sin(a)), h*(.34-.035*k), .085-.008*k, 1 if k < 3 else 0)
        if i == 2: hull(p, slab(r, (lean[0], .1, .1), (1.4, .2, 1.3), 6), H)

# ---------------------------------------------------------------- strada
def street():
    def head(p, x, y, z):  # testa del lampione, verso z
        p.rings([[(x+q*a, y+b, z-.12) for q, b in ((-1,-.05),(1,-.05),(.7,.09),(-.7,.09))] for a in (.1,)] + [[(x+q*.17, y+b, z+.7) for q, b in ((-1,-.05),(1,-.05),(.7,.07),(-.7,.07))]], K, bevel=0); flat(p, (x, y-.06, z+.3), (.2, .03, .5), L)
    for i, bend in enumerate((0, .9, -1.3)):
        p = part('lampione' if i == 0 else f'lampione-piegato-{i}', .53, 8.75, .53); flat(p, (0, .12, 0), (.5, .24, .5), P2); p.turn((0, .2, 0), (0, 2.3, 0), [(0,.13),(.45,.13),(.5,.1),(1,.095)], M, 7); flat(p, (0, 1.0, .125), (.16, .4, .04), D)
        top = (bend, 8.3-abs(bend)*.35, bend*.5); rod(p, (0, 2.3, 0), top, .09, M, 6, .06); x, y, z = top
        p.hose([(x, y-.05, z), (x, y+.45, z+.2), (x, y+.42, z+1.7)], .05, M, 4, 5, False); head(p, x, y+.38, z+1.7)
        if i: p.hose([(x, y+.3, z+2.3), (x+.1, y-.6, z+2.5), (x-.1, y-1.3, z+2.3)], .012, R, 4, 3, False)
    for i in range(2):  # palo della luce
        p = part(f'palo-{i+1}', .6, 9.57, .6); p.turn((0, 0, 0), (0, 9.57, 0), [(0,.18),(1,.11)], W, 6); flat(p, (0, 8.98, .1), (3.7, .16, .13), W)
        for s in (-1, 1): beam(p, (s*.95, 8.95, .1), (0, 8.2, .1), .04, .05, M)
        for x in (-1.58, 0, 1.58): p.turn((x, 9.05, .1), (x, 9.32, .1), [(0,.03),(.4,.08),(1,.03)], K, 4)
        for k in range(4): flat(p, (.17*(-1)**k, 2.4+k*.42, 0), (.18, .03, .03), M)
        flat(p, (0, 1.9, -.17), (.3, .42, .03), H)
        if i: p.turn((0, 6.4, -.48), (0, 7.5, -.48), [(0,.24),(.05,.3),(.9,.3),(1,.22)], M, 10); [flat(p, (x, 7.62, -.48), (.07, .25, .07), K) for x in (-.14,.14)]; flat(p, (0, 6.9, -.2), (.5, .1, .3), D)
    l = 46.2; p = part('cavi', 3.17, 1.32, l)  # tre fili che fanno la pancia; stesa lungo z, agli isolatori in cima
    for x in (-1.58, 0, 1.58):
        pts = [(x, 1.32*(2*t-1)**2, (t-.5)*l) for t in (0,.12,.3,.5,.7,.88,1)]; r = .02
        p.rings([[(a+r*math.cos(TAU*k/3), b+r*math.sin(TAU*k/3), c) for k in range(3)] for a, b, c in pts], R, bevel=0)
    p = part('jersey', 3.13, 1, .73); r = random.Random(3); prof = [(-.36,0),(.36,0),(.36,.18),(.16,.45),(.1,1),(-.1,1),(-.16,.45),(-.36,.18)]; bm = None
    p.rings([[(x, y, z) for z, y in prof] for x in (-1.56, 1.56)], P, bevel=0); [flat(p, (s*1.56, .6, 0), (.03, .5, .1), D) for s in (-1, 1)]; [flat(p, (x, .05, 0), (.4, .1, .74), D) for x in (-.9, .9)]
    for s in (-1, 1): [card(p, (x, .32, s*.275), .3, .12, H if k % 2 else K, 0 if s > 0 else TAU/2, -.62) for k, x in enumerate((-1.2,-.8,-.4,0,.4,.8,1.2))]
    p.hose([(-1.0, .98, 0), (-1.0, 1.16, 0), (-.7, 1.16, 0), (-.7, .98, 0)], .02, W, 4, 3, False)
    l = 151.8; n = 16; p = part('cordolo', l, .2, 1.); r = random.Random(9)  # pietre in fila, una ogni tanto spostata
    for k in range(n):
        x0, x1 = -l/2+l*k/n+.03, -l/2+l*(k+1)/n-.03; dy = r.uniform(-.03,.01); dz = r.uniform(-.04,.04) if r.random() > .12 else r.uniform(-.25,.25); m = P if r.random() > .3 else P2
        bm = bmesh.new(); v = [[bm.verts.new(C(x, y+(dy if y else 0), z+dz)) for z, y in ((-.5,0),(-.5,.15),(-.42,.2),(.42,.2),(.5,.15),(.5,0))] for x in (x0, x1)]
        for i in range(5): bm.faces.new((v[0][i], v[0][i+1], v[1][i+1], v[1][i]))
        sheet(p, bm, m, (0, 1, 0))
    w, d = 12, 10; p = part('rattoppo', w, .04, d); r = random.Random(12)  # asfalto rifatto, dal bordo irregolare
    for m, q, y in ((D, 1, .012), (P, .955, .03)):
        bm = bmesh.new(); pts = []
        for k in range(28):
            t = k/7; s = int(t); f = t-s; x, z = ((-1+2*f, -1), (1, -1+2*f), (1-2*f, 1), (-1, 1-2*f))[s]; pts.append((x*w/2*q*(1-r.uniform(0,.05)), z*d/2*q*(1-r.uniform(0,.05))))
        c = bm.verts.new(C(0, y, 0)); v = [bm.verts.new(C(x, y, z)) for x, z in pts]; [bm.faces.new((c, v[k], v[(k+1) % 28])) for k in range(28)]; sheet(p, bm, m, (0, 1, 0))
    for k in range(3): flat(p, (-3+3*k, .034, r.uniform(-3,3)), (.05, .006, r.uniform(2,5)), D, ry=r.uniform(-.5,.5))

# ---------------------------------------------------------------- postazioni
def bags():
    p = part('sacchi', 7.26, 1.19, .86); r = random.Random(6)
    for row in range(3):
        for k in range(5 - row % 2):
            x = -2.9 + k*1.45 + (row % 2)*.72 + r.uniform(-.04,.04); y = .02 + row*.38; a = r.uniform(-.1,.1); l, hh, dd = .8, .44, .45
            ring = lambda dx, q, sy: [(x+dx*math.cos(a)+zz*dd*q*math.sin(a), y+hh*(.5+(yy-.5)*sy), -dx*math.sin(a)+zz*dd*q*math.cos(a)) for zz, yy in ((-.95,.1),(-.7,.95),(.7,.95),(.95,.1))]
            p.rings([ring(-l, .72, .6), ring(-l*.1, 1, 1), ring(l, .72, .6)], H if (row*5+k) % 4 else K, bevel=0)

def defences():
    p = part('riccio', 1.45, 1.4, 1.45)  # cavallo di Frisia: tre travi a doppia T, bullonate al centro
    for k in range(3):
        a = TAU*k/3+.3; c, s = math.cos(a), math.sin(a); u = Vector((c*.62, .7, s*.62)); mid = Vector((0, .7, 0)); d = u.normalized(); side = Vector((-s, 0, c)); n = side.cross(d)
        for o in (-.075, .075): p.rings([[q + side*i*.075 + n*(o+j*.012) for i, j in ((-1,-1),(1,-1),(1,1),(-1,1))] for q in (mid-u, mid+u)], W, bevel=0)
        p.rings([[q + side*i*.012 + n*j*.07 for i, j in ((-1,-1),(1,-1),(1,1),(-1,1))] for q in (mid-u, mid+u)], M, bevel=0)
    p.turn((0, .52, 0), (0, .88, 0), [(0,.15),(1,.15)], D, 6)
    # traliccio della linea: 26,4 m, piede di 5,6
    h, f = 26.4, 2.64; p = part('traliccio', 5.61, h, 5.61); leg = lambda sx, sz, t: (sx*(f*(1-t)**1.0+.16), h*t*.98, sz*(f*(1-t)+.16)); lv = [0,.2,.38,.54,.68,.8,.9,1]
    for sx, sz in ((-1,-1),(1,-1),(1,1),(-1,1)): beam(p, leg(sx,sz,0), leg(sx,sz,1), .16, .16, M); flat(p, (sx*(f+.16), .2, sz*(f+.16)), (.6, .4, .6), P2)
    for a, b in zip(lv, lv[1:]):
        for (ax, az), (bx, bz) in (((-1,-1),(1,-1)),((1,-1),(1,1)),((1,1),(-1,1)),((-1,1),(-1,-1))): beam(p, leg(ax,az,a), leg(bx,bz,b), .07, .07, M); beam(p, leg(ax,az,b), leg(bx,bz,b), .06, .06, M)
    for t, w in ((.62, 3.3), (.76, 2.7), (.9, 2.1)):
        y = h*t
        for s in (-1, 1):
            for z in (-.35, .35): beam(p, (0, y, z), (s*w, y, 0), .09, .09, M)
            beam(p, (0, y+1.0, 0), (s*w, y, 0), .07, .07, M); p.turn((s*w, y-1.0, 0), (s*w, y-.05, 0), [(0,.05),(.12,.13),(.3,.06),(.45,.13),(.65,.06),(.8,.13),(1,.04)], K, 6)
    flat(p, (0, 2.6, f*.9), (.7, .5, .04), H)

# ---------------------------------------------------------------- deposito
def depot():
    p = part('casse', 3.63, 1.98, 2.31)  # casse di munizioni impilate su bancale, legate
    for x in (-1.5, 0, 1.5): flat(p, (x, .07, 0), (.16, .14, 2.2), W)
    flat(p, (0, .17, 0), (3.5, .06, 2.25), W); r = random.Random(4)
    for row in range(3):
        for k in range(2):
            x = -.88+k*1.76+r.uniform(-.03,.03); y = .5+row*.585; m = P; p.box((x, y, r.uniform(-.03,.03)), (1.68, .54, 2.1), m, bevel=.02)
            for q in (-.6, .6): flat(p, (x+q, y, 0), (.1, .57, 2.16), D)
            flat(p, (x, y+.02, 1.075), (.62, .2, .02), K if row != 1 else H); flat(p, (x-.45, y, 1.085), (.16, .06, .05), M); flat(p, (x+.45, y, 1.085), (.16, .06, .05), M)
    p = part('cisterna', 10.56, 3.63, 10.56); r0 = 5.1  # serbatoio del carburante nel suo bacino
    p.turn((0, 0, 0), (0, .5, 0), [(0,5.28),(.8,5.28),(1,5.15),(1,5.0)], P2, 28); p.turn((0, .4, 0), (0, 3.5, 0), [(0,r0*.94),(.33,r0*.94),(.34,r0*.96),(.36,r0*.94),(.66,r0*.94),(.67,r0*.96),(.69,r0*.94),(.9,r0*.94),(.91,r0*.965),(.93,r0*.94),(1,0.4)], P, 28)
    for s in (-.28, .28): rod(p, (s, .4, 5.02), (s, 3.6, 5.02), .035, M, 4)
    for k in range(8): flat(p, (0, .7+k*.38, 5.02), (.56, .04, .04), M)
    for k in range(14): a = TAU*k/14; rod(p, (4.55*math.sin(a), 3.2, 4.55*math.cos(a)), (4.55*math.sin(a), 4.1, 4.55*math.cos(a)), .03, H, 4); b = TAU*(k+1)/14; beam(p, (4.55*math.sin(a), 4.1, 4.55*math.cos(a)), (4.55*math.sin(b), 4.1, 4.55*math.cos(b)), .05, .05, H)
    p.turn((0, 3.45, 0), (0, 3.85, 0), [(0,.55),(.7,.55),(1,.2)], M, 12); p.hose([(-4.6,1.2,1.2),(-5.6,1.2,1.4),(-5.4,.2,1.4)], .14, H, 6, 7, False); p.turn((-5.2,1.05,1.3), (-5.2,1.6,1.3), [(0,.05),(.7,.05),(.75,.25),(1,.25)], W, 8); flat(p, (3.42, 2, 3.42), (1.6, 1.0, .04), H, ry=TAU/8)
    h = 29.7; p = part('antenna-torre', .99, h, .99); q = .45  # traliccio a tre canne con le ventole rosse e i tiranti
    at = lambda k, y: (q*math.sin(TAU*k/3), y, q*math.cos(TAU*k/3))
    for k in range(3): rod(p, at(k, 0), at(k, h-1.5), .05, M, 4)
    for j in range(12):
        y0, y1 = (h-1.6)*j/12, (h-1.6)*(j+1)/12
        for k in range(3): beam(p, at(k, y0), at((k+1) % 3, y1), .035, .035, M)
    rod(p, (0, h-1.6, 0), (0, h+1.6, 0), .04, K, 5); [p.turn((.62*math.sin(a), y, .62*math.cos(a)), (.62*math.sin(a), y+1.5, .62*math.cos(a)), [(0,.1),(1,.1)], K, 6) for y, a in ((22,.5),(22,2.6),(24.6,4.7))]
    p.turn((0, 19, .5), (0, 19.1, 1.0), [(0,.1),(.3,.6),(1,.75),(1,.7),(.4,.5)], K, 12); flat(p, (0, .25, 0), (1.5, .5, 1.5), P2); flat(p, (.9, 1.0, 0), (.5, 1.4, .8), P2); p.turn((0, h+1.6, 0), (0, h+1.85, 0), [(0,.1),(1,.05)], H, 6)
    for k in range(3): a = TAU*(k+.5)/3; rod(p, (0, 20, 0), (3.2*math.sin(a), 6, 3.2*math.cos(a)), .012, D, 3)
    bm = bmesh.new(); n = 7; v = [[bm.verts.new(C(.5+5.1*i/n, 27.2+y+.18*math.sin(i*1.3)*i/n, .35*math.sin(i*1.15)*i/n)) for i in range(n+1)] for y in (0, 2.9)]; [bm.faces.new((v[0][i], v[0][i+1], v[1][i+1], v[1][i])) for i in range(n)]; both(p, bm, L)
    # segni a terra: vernice consumata, a pezzi
    r = random.Random(8); p = part('piazzola-deposito', 33, .04, 33)
    def paint(x, z, w, d, m, k=9):
        long = w > d
        for i in range(k):
            f = (i+.5)/k-.5; l = (w if long else d)/k*r.uniform(.86,1.0); t = (d if long else w)*r.uniform(.82,1); c = (x+f*w, .02, z) if long else (x, .02, z+f*d)
            if r.random() > .07: tile(p, c, (l, t) if long else (t, l), m, r)
    for s in (-1, 1): paint(0, s*16.5, 33, 1, H, 16); paint(s*16.5, 0, 1, 33, H, 16)
    paint(0, 0, 13.2, 2, K); paint(0, -4.3, 2, 4.6, K, 4); paint(0, 4.3, 2, 4.6, K, 4)
    p = part('piazzola-sgancio', 61, .04, 61)
    for k in range(24): a = TAU*k/24; tile(p, (29.7*math.cos(a), .02, 29.7*math.sin(a)), (2.6, 1), H if k % 2 == 0 else R, r, -a+TAU/4)
    for s in (-1, 1): paint(s*6, 0, 1.8, 18, K, 7)
    paint(0, 0, 10, 1.8, K, 4)
def tile(p, c, d, mat, r, ry=0):
    """Una mano di vernice: quadrilatero dai bordi mangiati."""
    q = Vector(c); co, si = math.cos(ry), math.sin(ry); bm = bmesh.new(); v = []
    for x, z in ((-1,-1),(0,-1),(1,-1),(1,1),(0,1),(-1,1)): x, z = x*d[0]/2*r.uniform(.94,1), z*d[1]/2*r.uniform(.8,1); v.append(bm.verts.new(C(q.x+x*co+z*si, q.y, q.z-x*si+z*co)))
    bm.faces.new(v); sheet(p, bm, mat, (0, 1, 0))
def both(p, bm, mat):
    """Telo visto da tutt'e due le parti."""
    me = bpy.data.meshes.new('c'); bm.to_mesh(me); two = bmesh.new(); two.from_mesh(me); bmesh.ops.reverse_faces(two, faces=two.faces); a = tempra.EDGES
    for b in (bm, two):
        if a: b.loops.layers.float_color.new('Col')
        for f in b.faces: f.material_index = mat
        b.to_mesh(me); p.bm.from_mesh(me)
    bpy.data.meshes.remove(me); bm.free(); two.free()

# ---------------------------------------------------------------- silo, torre, poligono
def big():
    R0 = 11.9; p = part('silo-base', R0*2+2.6, 1.65, R0*2+2.6); p.turn((0,0,0), (0,1.65,0), [(0,R0+1.3),(.85,R0+1.3),(1,R0+1.1),(1,R0)], P, 24); [flat(p, ((R0+1.32)*math.sin(a), .8, (R0+1.32)*math.cos(a)), (2.2, 1.2, .2), D, ry=a) for a in (.4, 2.5, 4.6)]
    h = 23.; p = part('silo', R0*2, h, R0*2); n = 24; rings = []
    for k in range(11): t = k/10; rings += [(max(0, t-.006), R0), (t, R0+.22)] if k % 2 else [(t, R0)]
    p.turn((0,0,0), (0,h,0), sorted(set(rings)), P, n)
    for k in range(8): a = TAU*k/8+.2; flat(p, ((R0+.12)*math.sin(a), h/2, (R0+.12)*math.cos(a)), (.35, h, .3), M, ry=a)
    for s in (-.35, .35): rod(p, (s, .6, R0+.75), (s, h+1.2, R0+.75), .05, D, 4)
    for k in range(34): flat(p, (0, .9+k*.69, R0+.75), (.7, .05, .05), D)
    for y in (6, 12, 18): flat(p, (0, y, R0+.4), (.9, .08, .7), D)
    p.hose([(R0+.6, 0, 0), (R0+.6, h*.5, 0), (R0+.6, h+.5, 0)], .28, M, 2, 7, False); [flat(p, (R0+.3, y, 0), (.8, .12, .7), D) for y in (3, 10, 17)]
    flat(p, (-R0*.72, h*.72, R0*.72), (5.5, 2.4, .3), H, ry=-TAU/8); r = random.Random(3); [flat(p, ((R0+.14)*math.sin(a), y, (R0+.14)*math.cos(a)), (2.6, 2.0, .16), W, ry=a) for a, y in ((1.2,5),(2.9,14),(3.8,8.5),(5.4,17))]
    p = part('silo-cupola', R0*2+1.4, 3.3, R0*2+1.4); p.turn((0,-.1,0), (0,2.6,0), [(0,R0+.72),(.05,R0+.72),(.05,R0),(.35,R0*.8),(.7,R0*.42),(1,1.2)], P, 24); p.turn((0,2.4,0), (0,3.9,0), [(0,1.2),(.6,1.2),(.62,1.5),(1,.3)], M, 10)
    for k in range(16): a = TAU*k/16; b = TAU*(k+1)/16; q = R0+.6; rod(p, (q*math.sin(a), 0, q*math.cos(a)), (q*math.sin(a), 1.1, q*math.cos(a)), .04, D, 3); beam(p, (q*math.sin(a),1.1,q*math.cos(a)), (q*math.sin(b),1.1,q*math.cos(b)), .06, .06, D)
    w = 11.22; p = part('torre-cima', w, 2.31, w); flat(p, (0, .9, 0), (w, 1.8, w), P); flat(p, (0, 2.0, 0), (w+.4, .28, w+.4), P2); p.rings([[(x*q, y, z*q) for x, z in ((-1,-1),(1,-1),(1,1),(-1,1))] for q, y in ((4.4,-.7),(w/2,.05))], P2, bevel=0)  # cabina di controllo
    for ry in range(4):
        c, s = math.cos(ry*TAU/4), math.sin(ry*TAU/4); at = lambda x, y, z: (x*c+z*s, y, -x*s+z*c); flat(p, at(0, 1.0, w/2+.02), (w-1.0, 1.15, .06), G, ry=ry*TAU/4); [flat(p, at(-4.1+k*2.05, 1.0, w/2+.05), (.14, 1.2, .08), K, ry=ry*TAU/4) for k in range(5)]
        for y in (2.7, 3.1): flat(p, at(0, y, w/2), (w, .05, .05), M, ry=ry*TAU/4)
        for k in range(6): flat(p, at(-w/2+k*w/6, 2.6, w/2), (.06, 1.0, .06), M, ry=ry*TAU/4)
    p.turn((4.2, 2.2, -4.2), (4.2, 3.0, -4.2), [(0,.2),(.5,.2),(.55,.35),(1,.1)], H, 8)
    p = part('bersaglio', 5.28, 10.2, 3.96)  # sagoma d'acciaio di 4,6 m su cavalletto zavorrato
    for z in (-1.7, 1.7): flat(p, (0, .15, z), (5.2, .3, .35), D)
    for x in (-2.2, 2.2): flat(p, (x, .15, 0), (.35, .3, 3.7), D); beam(p, (x, .2, -1.7), (x*.35, 5.6, 0), .2, .2, M); beam(p, (x, .2, 1.7), (x*.35, 5.6, 0), .2, .2, M)
    flat(p, (0, 3.2, 0), (.5, 6.0, .5), M); y = 7.92; p.box((0, y, 0), (4.62, 4.62, .26), P2, bevel=.05); [flat(p, (x, y, .22), (.22, 4.3, .22), M) for x in (-1.5, 1.5)]; [flat(p, (0, y+q, .22), (4.3, .22, .2), M) for q in (-1.4, 1.4)]
    for k, (q, m) in enumerate(((1.95,K),(1.5,H),(1.05,K),(.6,H),(.22,K))): p.turn((0, y, -.13), (0, y, -.15-.012*k), [(0,q),(1,q)], m, 22)
    r = random.Random(2)
    for k in range(16): a, q = r.uniform(0, TAU), 2.1*math.sqrt(r.random()); p.turn((q*math.cos(a), y+q*math.sin(a), -.13), (q*math.cos(a), y+q*math.sin(a), -.225), [(0,.1),(1,.07)], D, 6)
    for x in (-1.2, 0, 1.2): p.box((x, .45, 1.7), (1.1, .32, .6), W, bevel=.06)
    p = part('bandiera', .8, 26.4, .8); p.turn((0,0,0), (0,26.4,0), [(0,.4),(.02,.4),(.03,.24),(1,.13)], M, 8); p.turn((0,26.4,0), (0,27,0), [(0,.1),(.5,.3),(1,.05)], K, 8); bm = bmesh.new(); n = 12  # drappo arancio di 12 m
    v = [[bm.verts.new(C(.2+11.9*i/n, y-.05*i+.25*math.sin(i*.8)*i/n, .85*math.sin(i*.95)*(i/n)**.6)) for i in range(n+1)] for y in (17.8, 21.8, 25.7)]
    for a, b in zip(v, v[1:]): [bm.faces.new((a[i], a[i+1], b[i+1], b[i])) for i in range(n)]
    both(p, bm, L)

# ---------------------------------------------------------------- finiture dei palazzi, viste da lontano (da vicino ci sono i moduli di palazzi.py)
def dress():
    p = part('zoccolo', 13.2, .92, .165); p.rings([[(x, y, z-.0825) for z, y in ((0,0),(.165,0),(.165,.75),(.03,.92),(0,.92))] for x in (-6.6, 6.6)], P, bevel=0)
    p = part('cornicione', 13.2, .53, .66); p.rings([[(x, y, z-.33) for z, y in ((0,.0),(.36,.0),(.44,.2),(.66,.28),(.66,.46),(.6,.53),(0,.53))] for x in (-6.6, 6.6)], P, bevel=0)
    p = part('pensilina', 4.3, .23, 1.8); flat(p, (0, .1, 0), (4.3, .14, 1.8), P); [beam(p, (x, .05, .7), (x, -.9, -.88), .08, .08, D) for x in (-1.9, 1.9)]
    p = part('porta', 2.38, 2.77, .13); flat(p, (0, 1.38, 0), (2.38, 2.77, .1), D); [card(p, (s*.56, 1.7, .09), .8, 1.6, G) for s in (-1, 1)]; [card(p, (s*.56, .45, .09), .8, .5, W) for s in (-1, 1)]; flat(p, (0, 2.8, .05), (2.7, .18, .16), P2)
    p = part('gradino', 3.63, .33, 1.32); flat(p, (0, .08, 0), (3.63, .16, 1.32), P); flat(p, (0, .24, -.2), (3.2, .17, .92), P)
    p = part('ringhiera', 3.37, 1.0, .1); [flat(p, (0, y, 0), (3.37, .08, .08), D) for y in (.06, .5, .96)]; [flat(p, (x*1.62, .5, 0), (.08, .9, .08), D) for x in (-1, 0, 1)]
    p = part('parapetto', 3.37, 1.0, .1); flat(p, (0, .5, 0), (3.3, .84, .05), P); flat(p, (0, .97, 0), (3.37, .06, .1), D)
    p = part('soletta', 3.37, .2, 1.39); flat(p, (0, .1, 0), (3.37, .2, 1.39), P)
    p = part('clima', 1., .73, .53); flat(p, (0, .36, 0), (1., .73, .53), K); card(p, (-.16, .36, .285), .5, .5, D); card(p, (.33, .36, .285), .2, .5, D)
    p = part('tubo', .2, 6.6, .2); p.rings([[(.1*math.cos(TAU*k/5), y, .1*math.sin(TAU*k/5)) for k in range(5)] for y in (0, 6.6)], M, bevel=0)
    w, h, d = 4.95, 2.9, 3.96; p = part('torrino-tetto', w, h, d); flat(p, (0, 1.32, 0), (w, 2.64, d), P); flat(p, (0, 2.74, 0), (w+.6, .22, d+.6), P2); flat(p, (-1.2, 1.05, d/2+.02), (1., 2.1, .05), W); flat(p, (1.2, 1.7, d/2+.02), (1.1, .7, .05), D); flat(p, (w/2+.02, 1.6, 0), (.05, .8, 1.1), G)
    p = part('sfiato-tetto', 1.98, 1.15, 1.48); flat(p, (0, .55, 0), (1.98, 1.1, 1.48), P); p.turn((-.4, 1.1, 0), (-.4, 1.22, 0), [(0,.42),(1,.4)], D, 6); card(p, (0, .6, .77), 1.5, .6, D); rod(p, (.6,1.1,.3),(.6,1.7,.3),.12,M)
    p = part('cisterna-tetto', 2.77, 2.7, 2.77); [beam(p, (x*.8, 0, z*.8), (x*.8, .5, z*.8), .12, .12, D) for x in (-1,1) for z in (-1,1)]; p.turn((0,.45,0), (0,2.7,0), [(0,1.3),(.02,1.38),(.5,1.38),(.52,1.43),(.54,1.38),(.86,1.38),(1,.35)], P2, 12)
    p = part('antenna-tetto', .3, 4.8, .3); rod(p, (0,0,0), (0,4.8,0), .05, M, 4); [flat(p, (0, y, 0), (q, .06, .06), M) for y, q in ((4.1,2.3),(3.6,1.8),(3.2,1.3))]

def leggero(o):
    """La versione `-bassa`, un terzo dei triangoli: la usa la mappa su qualità bassa, dove i pezzi si ripetono a centinaia."""
    q = o.copy(); q.data = o.data.copy(); q.name = o.name + '-bassa'; bpy.context.collection.objects.link(q); bpy.context.view_layer.objects.active = q
    d = q.modifiers.new('d', 'DECIMATE'); d.ratio = .35; bpy.ops.object.modifier_apply(modifier='d')
    q.data.set_sharp_from_angle(angle=math.radians(35)); q.data.calc_loop_triangles(); return q

if __name__ == '__main__':
    import auto_civili
    out = sys.argv[sys.argv.index('--') + 1]; bpy.ops.wm.read_factory_settings(use_empty=True); objs = []
    white = (.86,.86,.86); grey = (.27,.26,.24); mark = (.5,.49,.45); rust = (.12,.06,.035)
    groups = [((rubble, huts, street, defences, big, dress), colors(white, grey, accent=(.3,.13,.05), mark=mark, red=rust, lens=(.75,.17,.02)), .8), ((depot,), colors(white, grey, accent=(.4,.27,.06), mark=mark, red=rust, lens=(.32,.035,.025)), .6),
              ((containers,), colors(white, grey, mark=mark), .5), ((bags,), colors(white, grey, accent=(.25,.195,.115), mark=(.3,.255,.17)), .35), ((trees, craters), colors(white, (.2,.19,.17), accent=(.1,.08,.058), red=(.13,.1,.075)), .5)]
    for fns, c, reach in groups:
        tempra.parts.clear(); [f() for f in fns]; [prune(q) for q in tempra.parts.values()]; objs += vertici.build(tempra.parts, {i: 'tinta' if i == P else 'fisso' for i in range(10)}, vertici.painter(c), reach=reach)
    objs += auto_civili.cars(SIZE)
    for o in objs:
        if o.name in SIZE: o['misura'] = SIZE[o.name]
    objs += [leggero(o) for o in objs if o.name in SIZE and not o.name.startswith('car-') and len(o.data.loop_triangles) > 100]
    print('TRIANGOLI', {o.name: len(o.data.loop_triangles) for o in objs}, sum(len(o.data.loop_triangles) for o in objs)); vertici.export(objs, os.path.join(out, 'arredi.glb'), export_extras=True)
