"""Allestimento da mezzo militare: sulle facce piane libere di un pezzo monta corazze reattive, portelli, griglie, cavi, bulloni,
casse e targhette, a misura d'uomo. La scelta dipende da dove sta la faccia, quindi i due lati di uno scafo sono uguali."""
import bpy, math, random
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import tempra
from tempra import P, P2, M, D, R, G, H, K, W, L

LABELS = ('NO STEP', 'OLIO 45 L', 'SOLLEVARE QUI', '24 V', 'ISPEZIONE A3', 'PRESSIONE 210 BAR')

def rect(pts):
    """Il rettangolo più grande attorno al centro di un poligono convesso (mezzi lati)."""
    n = len(pts)
    def inside(x, y):
        s = [(pts[(i+1) % n][0] - pts[i][0]) * (y - pts[i][1]) - (pts[(i+1) % n][1] - pts[i][1]) * (x - pts[i][0]) for i in range(n)]
        return all(v >= -1e-5 for v in s) or all(v <= 1e-5 for v in s)
    w = h = .01; dw = dh = .02
    while dw or dh:
        if dw and all(inside(a * (w + dw), b * h) for a in (-1, 1) for b in (-1, 1)): w += dw
        else: dw = 0
        if dh and all(inside(a * w, b * (h + dh)) for a in (-1, 1) for b in (-1, 1)): h += dh
        else: dh = 0
    return w, h

def bricks(q, w, h, r):
    """Corazza reattiva: mattonelle avvitate, con il gioco fra l'una e l'altra."""
    nx, ny = max(1, round(w * 2 / .24)), max(1, round(h * 2 / .17)); a, b = w * 2 / nx, h * 2 / ny
    for i in range(nx):
        for j in range(ny):
            if nx * ny > 5 and r.random() < .06: continue  # una manca: restano le staffe
            x, y = -w + a * (i + .5), -h + b * (j + .5); q.box((x, y, .024), (a - .016, b - .016, .05), P, taper=.93, bevel=.005)
            q.bolts([(x - a * .34, y, .049), (x + a * .34, y, .049)], (0, 0, 1), mat=P2, r=.009, h=.006)
def hatch(q, w, h, r):
    a, b = min(w * .78, .34), min(h * .78, .27); q.box((0, 0, .004), (a * 2 + .05, b * 2 + .05, .016), D, bevel=0); q.box((0, 0, .014), (a * 2, b * 2, .024), P2 if r.random() < .3 else P, bevel=.007)
    for s in (-1, 1): q.cyl((-a - .012, s * b * .55 - .035, .024), (-a - .012, s * b * .55 + .035, .024), .013, D, 8); q.box((-a + .03, s * b * .55, .03), (.07, .045, .008), D, bevel=0); q.box((a - .02, s * b * .5, .032), (.05, .03, .014), M, bevel=.003)
    if a > .12: q.hose([(a * .35, -.05, .02), (a * .35, -.05, .065), (a * .35, .05, .065), (a * .35, .05, .02)], .007, M, 6, 6, False)
    q.bolts([(x * a * .88, y * b * .86, .026) for x in (-1, 0, 1) for y in (-1, 1)], (0, 0, 1), mat=P2, r=.009, h=.006)
def grille(q, w, h, r):
    a, b = min(w * .8, .3), min(h * .8, .2); q.box((0, 0, .003), (a * 2, b * 2, .008), D, bevel=0)
    for s in (-1, 1): q.box((0, s * b, .018), (a * 2 + .03, .03, .036), P2, bevel=.005); q.box((s * a, 0, .018), (.03, b * 2, .036), P2, bevel=.005)
    n = max(3, int(b * 2 / .045))
    for i in range(n): q.box((0, -b + b * 2 * (i + .5) / n, .02), (a * 2, .006, .034), D, rx=.7, bevel=0)
def cables(q, w, h, r):
    """Tubi fissati con le fascette, dalla scatola di derivazione al bordo."""
    v = h > w; a, b = (h, w) if v else (w, h); f = (lambda x, y, z: (y, x, z)) if v else (lambda x, y, z: (x, y, z)); m = max(2, int(a / .13))
    for i, rr in enumerate((.017, .012, .012)[:max(1, int(b / .035))]):
        y = -b * .45 + i * .042; q.hose([f(-a * .96, y, .012), f(0, y, .024), f(a * .72, y, .016)], rr, (R, D, M)[i], 5, 6, False)
    for i in range(m): q.box(f(-a * .9 + a * 1.6 * i / m, -b * .45 + .035, .022), (.016, .12, .03) if not v else (.12, .016, .03), M, bevel=0)
    q.box(f(a * .8, -b * .45 + .03, .03), (.13, .13, .06), P2, bevel=.008); q.bolts([(f(a * .8 + s * .045, -b * .45 + .03 + t * .045, .06)) for s in (-1, 1) for t in (-1, 1)], (0, 0, 1), mat=P2, r=.007, h=.004)
def rivets(q, w, h, r):
    a, b = w * .93, h * .9; s = .11; pts = [(-a + 2 * a * i / max(1, int(2 * a / s)), y, 0) for i in range(int(2 * a / s) + 1) for y in (-b, b)]
    q.bolts(pts, (0, 0, 1), mat=P2, r=.0095, h=.007)
    if w > .2 and h > .1: q.text(r.choice(LABELS), (0, -b * .55, .001), min(.055, w * .2))
def stowage(q, w, h, r):
    """Cassa con le cinghie, su un vassoio."""
    a, b = min(w * .8, .3), min(h * .75, .17); q.box((0, -b - .012, .07), (a * 2 + .04, .014, .15), D, bevel=0); q.box((0, 0, .07), (a * 2, b * 2, .13), P2, bevel=.012)
    q.box((0, b * .55, .07), (a * 2 + .008, .008, .138), D, bevel=0)
    for s in (-1, 1): q.box((s * a * .55, 0, .071), (.028, b * 2 + .012, .14), R, bevel=0); q.box((s * a * .55, b * .3, .144), (.04, .045, .012), M, bevel=.002)
def eyes(q, w, h, r):
    for s in (-1, 1): q.box((s * w * .7, 0, .004), (.1, .06, .016), P2, bevel=.003); q.hose([(s * w * .7 - .025, 0, .01), (s * w * .7 - .02, 0, .075), (s * w * .7 + .02, 0, .075), (s * w * .7 + .025, 0, .01)], .01, M, 6, 6, False)
    if h > .09: rivets(q, w, h, r)

def dress(p, small=.026, busy=.8):
    """Veste il pezzo. small: area minima di una faccia; busy: quante se ne vestono."""
    bm = p.bm; tree = BVHTree.FromBMesh(bm); jobs = []; bm.faces.ensure_lookup_table()
    for f in bm.faces:
        if f.material_index not in (P, P2) or f.calc_area() < small: continue
        n = f.normal.copy(); c = f.calc_center_median(); up = Vector((0, 0, 1)) if abs(n.z) < .85 else Vector((0, 1, 0))
        up = (up - n * up.dot(n)).normalized(); right = up.cross(n)
        if any(abs((v.co - c).dot(n)) > .012 for v in f.verts): continue
        w, h = rect([((v.co - c).dot(right), (v.co - c).dot(up)) for v in f.verts])
        if min(w, h) < .045: continue
        if any(tree.ray_cast(c + right * w * i * .8 + up * h * j * .8 + n * .004, n, .16)[0] for i in (-1, 0, 1) for j in (-1, 0, 1)): continue  # coperta da altro
        jobs.append((c, right, up, n, w * .94, h * .94))
    for c, right, up, n, w, h in jobs:
        r = random.Random(f'{p.name[:4]}{abs(c.x):.1f}{c.y:.1f}{c.z:.1f}{abs(n.x):.1f}')
        if r.random() > busy: continue
        flat = n.z < .8; big = w > .15 and h > .1; pool = [rivets, rivets]
        if big: pool += [hatch, hatch, grille, cables] + ([bricks] * 4 if n.y < .3 else [bricks]) + ([stowage] if abs(n.z) < .6 and w > .2 and h > .13 else [])
        else: pool += [cables, eyes] if max(w, h) > .12 else []
        q = tempra.Piece('_k'); r.choice(pool)(q, w, h, r); del tempra.parts['_k']
        q.bm.transform(Matrix((( right.x, -n.x, up.x, c.x), (right.y, -n.y, up.y, c.y), (right.z, -n.z, up.z, c.z), (0, 0, 0, 1))))
        me = bpy.data.meshes.new('k'); q.bm.to_mesh(me); bm.from_mesh(me); bpy.data.meshes.remove(me)
