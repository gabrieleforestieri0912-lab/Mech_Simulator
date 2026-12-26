"""Pezzi comuni delle cabine: forme semplici scritte in liste (niente operatori: sono migliaia), moduli di strumenti, sedile, comandi, corredo.
Coordinate di progetto, metri: l'origine è negli occhi del pilota, +z avanti, +y in alto, +x alla sua sinistra."""
import math, random
from contextlib import contextmanager
from mathutils import Vector, Matrix
from cabine_carte import riquadri, PX, SCHERMI, QUADRANTI

TAU = 2 * math.pi
RIQ = riquadri()
# Materiali: vernice e seconda vernice, pannello, metallo, ottone (o quel che ha la casa al suo posto), gomma, cinghia, imbottitura, accento, rosso, chiaro.
V, V2, PN, M, O, G, ST, IM, AC, RO, BI = range(11)
GRANA = [0, 0, 0, 1, 1, 2, 3, 3, 0, 2, 2]  # come lo legge il programma della cabina: 0 vernice, 1 metallo, 2 plastica e gomma, 3 tessuto
LUCI = {'ciano': (.10, .62, .72), 'verde': (.08, .8, .45), 'ambra': (.95, .42, .05), 'rosso': (.95, .08, .04), 'bianco': (.9, .85, .7)}

def P(az, el, r=1.):
    """Un punto a `r` dagli occhi: gradi verso sinistra e verso l'alto."""
    a, e = math.radians(az), math.radians(el); return Vector((math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))) * r
def curva(pts, n):
    """Punti di passaggio, resi morbidi (Catmull-Rom)."""
    q = [Vector(p) for p in pts]; q = [q[0] * 2 - q[1]] + q + [q[-1] * 2 - q[-2]]; out = []
    for i in range(1, len(q) - 2):
        for k in range(n): t = k / n; a, b, c, d = q[i - 1:i + 3]; out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [q[-2]]
def frame(pos, yaw, tilt): return Matrix.Translation(Vector(pos)) @ Matrix.Rotation(math.pi + yaw, 4, 'Y') @ Matrix.Rotation(-tilt, 4, 'X')
def verso(pos, storto=0):
    """Un piano che guarda gli occhi del pilota da dove sta."""
    p = Vector(pos); return frame(p, math.atan2(p.x, p.z) + storto, math.atan2(-p.y, math.hypot(p.x, p.z)))

class Pezzo:
    def __init__(s): s.v, s.f, s.m, s.e, s.uv, s.col = [], [], [], [], [], []

class Cabina:
    def __init__(s, seed=1):
        s.guscio, s.luci, s.carte, s.allarme = Pezzo(), Pezzo(), Pezzo(), Pezzo(); s.T = Matrix.Identity(4); s.rnd = random.Random(seed)
    @contextmanager
    def at(s, m): old = s.T; s.T = old @ m; yield; s.T = old
    def emit(s, pts, faces, mat, edge=(), sheet=False, to=None, via=()):
        """Un solido chiuso (girato in fuori da solo) o una lamiera sola (`sheet`, girata verso gli occhi)."""
        t = to or s.guscio; q = [s.T @ Vector(p) for p in pts]; k = len(t.v)
        if sheet: faces = [f if (sum((q[i] for i in f), Vector()) / len(f)).dot((q[f[1]] - q[f[0]]).cross(q[f[2]] - q[f[0]])) < 0 else tuple(reversed(f)) for f in faces]
        elif sum(q[f[0]].dot(q[f[i]].cross(q[f[i + 1]])) for f in faces for i in range(1, len(f) - 1)) < 0: faces = [tuple(reversed(f)) for f in faces]
        t.v += q
        for i, f in enumerate(faces):
            if i in via: continue  # facce che nessuno vede
            t.f.append(tuple(k + j for j in f)); t.m.append(mat[i] if isinstance(mat, list) else mat); t.e.append(i in edge)
    # --- forme ---
    def box(s, c, d, mat, rx=0, ry=0, rz=0, b=.004, tx=1, tz=1):
        """Scatola smussata; `tx`, `tz` stringono il lato alto."""
        m = Matrix.Translation(Vector(c)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X'); h = [q / 2 for q in d]
        if b <= 0 or min(d) < b * 2.6:
            pts = [(i * h[0] * (tx if j > 0 else 1), j * h[1], l * h[2] * (tz if j > 0 else 1)) for i in (-1, 1) for j in (-1, 1) for l in (-1, 1)]; fs, eg = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], ()
        else:
            ix, pts = {}, []
            for i in (-1, 1):
                for j in (-1, 1):
                    for l in (-1, 1):
                        for a in range(3): q = [i * (h[0] - b * (a != 0)), j * (h[1] - b * (a != 1)), l * (h[2] - b * (a != 2))]; q[0] *= tx if j > 0 else 1; q[2] *= tz if j > 0 else 1; ix[i, j, l, a] = len(pts); pts.append(tuple(q))
            fs = [tuple(ix[(*[x, y][:0], *(([g, x, y], [x, g, y], [x, y, g])[a]), a)] for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))) for a in range(3) for g in (-1, 1)]; n = len(fs)
            for a, c1, c2 in ((0, 1, 2), (1, 0, 2), (2, 0, 1)):  # spigoli lungo l'asse a, fra le facce c1 e c2
                for x in (-1, 1):
                    for y in (-1, 1): k = [0, 0, 0]; k[c1], k[c2] = x, y; lo, hi = list(k), list(k); lo[a], hi[a] = -1, 1; fs.append((ix[(*lo, c1)], ix[(*hi, c1)], ix[(*hi, c2)], ix[(*lo, c2)]))
            fs += [tuple(ix[i, j, l, a] for a in range(3)) for i in (-1, 1) for j in (-1, 1) for l in (-1, 1)]; eg = range(n, len(fs))
            fs = s.orient(pts, fs)
        with s.at(m): s.emit(pts, fs, mat, set(eg))
    @staticmethod
    def orient(pts, fs):
        """Convesso attorno all'origine: ogni faccia guarda in fuori."""
        q = [Vector(p) for p in pts]; return [f if (sum((q[i] for i in f), Vector())).dot((q[f[1]] - q[f[0]]).cross(q[f[2]] - q[f[0]])) > 0 else tuple(reversed(f)) for f in fs]
    def turn(s, a, b, rings, mat, seg=12, edge=(), fondo=True):
        """Solido di rivoluzione da a a b: rings = [(t, raggio)]."""
        a, b = Vector(a), Vector(b); ax = b - a; u = ax.orthogonal().normalized(); w = ax.normalized().cross(u); n = len(rings)
        pts = [a + ax * t + (u * math.cos(TAU * k / seg) + w * math.sin(TAU * k / seg)) * r for t, r in rings for k in range(seg)]
        fs = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(n - 1) for k in range(seg)] + [tuple(range(seg))[::-1], tuple(range((n - 1) * seg, n * seg))]
        s.emit(pts, fs, mat, {i * seg + k for i in edge for k in range(seg)}, via=() if fondo else {len(fs) - 2})
    def cyl(s, a, b, r, mat, seg=12, lip=.003):
        l = max(1e-4, (Vector(b) - Vector(a)).length); e = min(.3, lip / l); s.turn(a, b, [(0, r - min(lip, r * .4)), (e, r), (1 - e, r), (1, r - min(lip, r * .4))], mat, seg, (0, 2)) if lip else s.turn(a, b, [(0, r), (1, r)], mat, seg)
    def ball(s, c, r, mat, seg=12): c = Vector(c); s.turn(c - Vector((0, r, 0)), c + Vector((0, r, 0)), [((1 - math.cos(math.pi * q / 6)) / 2, max(.0005, r * math.sin(math.pi * q / 6))) for q in range(7)], mat, seg)
    def bolt(s, p, n, r=.006, h=.004, mat=M): p, n = Vector(p), Vector(n).normalized(); s.turn(p - n * .002, p + n * h, [(0, r), (1, r * .8)], mat, 5, fondo=False)
    def tube(s, pts, r, mat, seg=8, n=6, ribbed=False, closed=False):
        seg = min(seg, 5 if r < .01 else 6 if r < .02 else 8); n = min(n, 4)
        path = curva(pts, n) if n > 1 and len(pts) > 2 else [Vector(p) for p in pts]
        if closed: path = path[:-1]
        if ribbed:
            length = sum((b - a).length for a, b in zip(path, path[1:])); want = max(4, int(length / (r * 1.1))); path = [path[0].lerp(path[-1], 0)] + [path[min(len(path) - 1, int(i * (len(path) - 1) / want))].lerp(path[min(len(path) - 1, int(i * (len(path) - 1) / want) + 1)], (i * (len(path) - 1) / want) % 1) for i in range(1, want)] + [path[-1]]
        m = len(path); pts2 = []; u = None
        for i, p in enumerate(path):
            d = (path[(i + 1) % m] - path[i - 1]) if closed else path[min(i + 1, m - 1)] - path[max(i - 1, 0)]; d.normalize(); u = (u - d * u.dot(d)).normalized() if u else d.orthogonal().normalized(); w = d.cross(u); q = r * (1.16 if ribbed and i % 2 else 1)
            pts2 += [p + (u * math.cos(TAU * k / seg) + w * math.sin(TAU * k / seg)) * q for k in range(seg)]
        fs = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) % m * seg + (k + 1) % seg, (i + 1) % m * seg + k) for i in range(m if closed else m - 1) for k in range(seg)]
        if not closed: fs += [tuple(range(seg))[::-1], tuple(range((m - 1) * seg, m * seg))]
        s.emit(pts2, fs, mat)
    def ring(s, c, n, R, r, mat, seg=20, sub=6): seg = min(seg, 16); sub = min(sub, 4 if r < .01 else 6); n = Vector(n).normalized(); u = n.orthogonal().normalized(); w = n.cross(u); s.tube([Vector(c) + (u * math.cos(TAU * k / seg) + w * math.sin(TAU * k / seg)) * R for k in range(seg + 1)], r, mat, sub, 1, closed=True)
    def sweep(s, pts, w, d, mat, closed=False, bolts=0, trim=None, gasket=True, end=1.):
        """Montante a sezione rettangolare smussata lungo i punti: la larghezza `w` è quella vista dagli occhi, la profondità `d` va in fuori. `end`: quanto si assottiglia in fondo."""
        p = [Vector(q) for q in pts]; n = len(p); c = min(w, d) * .2; rows = []; mid = []
        prof = [(-.5, c, 0), (-.5, 0, c), (.5, 0, -c), (.5, c, 0), (.5, d, 0), (-.5, d, 0)]
        for i in range(n):
            a = (p[i] - p[i - 1]).normalized() if i or closed else (p[1] - p[0]).normalized(); b = (p[(i + 1) % n] - p[i]).normalized() if i < n - 1 or closed else a
            t = (a + b).normalized(); k = min(1.6, 1 / max(.3, t.dot(b))); r = p[i].normalized(); r = (r - t * r.dot(t)).normalized(); side = t.cross(r); q = (1 + (end - 1) * i / max(1, n - 1)); ww = w * k * q
            rows += [p[i] + side * (f * ww + g * k) + r * (v * q if v == d else v) for f, v, g in prof]; mid.append((p[i], r, side, ww))
        m = 6; fs = [(i * m + j, i * m + (j + 1) % m, (i + 1) % n * m + (j + 1) % m, (i + 1) % n * m + j) for i in range(n if closed else n - 1) for j in range(m)]; eg = {k for k in range(len(fs)) if k % m in (0, 2)}
        if not closed: fs += [tuple(range(m))[::-1], tuple(range((n - 1) * m, n * m))]
        s.emit(rows, fs, mat, eg)
        segs = list(zip(mid, mid[1:] + (mid[:1] if closed else [])))[:None if closed else n - 1]
        if gasket: [s.strip([q[0] + q[1] * d * .55 + q[2] * (q[3] / 2 + .004) * g for q in mid], .009, G, closed) for g in (-1, 1)]
        if trim is not None: s.strip([q[0] - q[1] * .001 for q in mid], w * .13, trim, closed)
        if bolts:
            acc = bolts / 2
            for (a, r, sd, ww), (b, *_ ) in segs:
                l = (b - a).length
                while acc < l:
                    for g in ((-.3, .3) if ww > .075 else (0,)):
                        if trim is None or g: s.bolt(a.lerp(b, acc / l) + sd * ww * g, -r, min(.0085, ww * .11), .005)
                    acc += bolts
                acc -= l
    def strip(s, pts, r, mat, closed=False): s.tube(list(pts) + [pts[0]] if closed else pts, r, mat, 4, 1, closed=closed)
    def quad(s, to, w, h, tile, color=(1, 1, 1), c=(0, 0, 0), turn=0, round_=0):
        """Un riquadro con la sua figura, nel piano corrente (+z verso il pilota)."""
        x, y, tw, th = RIQ[tile]; ca, sa = math.cos(turn), math.sin(turn)
        loc = [(math.cos(TAU * k / round_) / 2, math.sin(TAU * k / round_) / 2) for k in range(round_)] if round_ else [(-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)]
        k = len(to.v); to.v += [s.T @ Vector((c[0] + (u * w) * ca - (v * h) * sa, c[1] + (u * w) * sa + (v * h) * ca, c[2])) for u, v in loc]; to.f.append(tuple(range(k, k + len(loc)))); to.m.append(0); to.e.append(False)
        to.uv += [((x + 2 + (u + .5) * (tw - 4)) / PX, 1 - (y + 2 + (.5 - v) * (th - 4)) / PX) for u, v in loc]; to.col += [color] * len(loc)
    def led(s, x, y, w=.008, h=.008, col=None, z=.0075): s.quad(s.luci, w, h, 'bianco', LUCI[col or s.rnd.choice(('ciano', 'ciano', 'verde', 'ambra', 'rosso'))], (x, y, z))
    def targa(s, w, h, tile, c=(0, 0, .004), turn=0, viti=True):
        s.box((c[0], c[1], c[2] - .003), (w + .006, h + .006, .004), M, rz=turn, b=0); s.quad(s.carte, w, h, tile, c=c, turn=turn)
    # --- comandi, nel piano corrente ---
    def leva(s, x, y, su=None, mat=M):
        su = s.rnd.random() < .5 if su is None else su; q = 1 if su else -1
        s.turn((x, y, 0), (x, y, .009), [(0, .0095), (1, .007)], M, 6, fondo=False); s.turn((x, y, .007), (x, y + q * .014, .03), [(0, .0028), (1, .0042)], mat, 5, fondo=False)
    def protetto(s, x, y): s.box((x, y, .009), (.022, .034, .018), RO, b=.003, tx=.8); s.box((x, y - .02, .004), (.026, .01, .01), M, b=0)
    def manopola(s, x, y, r=.014, mat=PN): s.turn((x, y, 0), (x, y, .02), [(0, r * 1.25), (.18, r * 1.2), (.2, r), (1, r * .85)], mat, 10, fondo=False); a = s.rnd.uniform(-2, 2); s.box((x + math.sin(a) * r * .45, y + math.cos(a) * r * .45, .0205), (.0028, r * .8, .002), BI, rz=-a, b=0)
    def tasto(s, x, y, w=.018, h=.013, mat=M): s.box((x, y, .004), (w, h, .009), mat, b=0, tx=.85)
    def quadrante(s, x, y, r, tile, bordo=M):
        s.turn((x, y, -.03), (x, y, .005), [(0, r + .005), (.9, r + .007), (1, r + .003)], PN, 18); s.ring((x, y, .005), (0, 0, 1), r + .002, .0036, bordo, 20, 5); s.quad(s.carte, r * 2, r * 2, tile, c=(x, y, .0056), round_=20)
        a = s.rnd.uniform(-1.9, 1.2); s.box((x - math.sin(a) * r * .3, y + math.cos(a) * r * .3, .009), (.0022, r * .8, .0014), AC, rz=a, b=0); s.cyl((x, y, .006), (x, y, .011), .0045, G, 8, 0)
    def modulo(s, w, h, kind=None):
        """Un modulo di strumenti: frontalino avvitato e, dentro, quel che dice `kind`."""
        r = s.rnd; kind = kind or r.choice(('schermo', 'quadranti', 'leve', 'leve', 'manopole', 'tasti', 'fusibili', 'griglia', 'spie', 'prese', 'protetti'))
        s.box((0, 0, -.018), (w, h, .036), r.choice((PN, PN, PN, V2)), b=.003)
        for i in (-1, 1): [s.bolt((i * (w / 2 - .008), j * (h / 2 - .008), 0), (0, 0, 1), .0036, .0022) for j in (-1, 1)]
        if kind == 'schermo':
            q = min(w * .8, h * .74); s.box((0, h * .05, .003), (q + .016, q + .012, .01), G, b=.003); s.quad(s.luci, q, q, r.choice(SCHERMI), (.8, .8, .8), (0, h * .05, .0086)); [s.tasto((k - 1.5) * w * .18, -h * .42, w * .11, .008) for k in range(4)]
        elif kind == 'quadranti':
            n = max(1, round(w / (h * 1.05))); q = min(h * .38, w / n * .42); [s.quadrante((k - (n - 1) / 2) * w / n, 0, q, r.choice(['olio', 'aria', 'giri', 'volt'])) for k in range(n)]
        elif kind == 'leve':
            n = min(7, max(2, int((w - .02) / .032))); rows = min(2, max(1, int(h / .075)))
            for j in range(rows):
                y = (j - (rows - 1) / 2) * h / rows
                for k in range(n): x = (k - (n - 1) / 2) * .031; s.leva(x, y - .008); s.led(x, y + .022, .009, .005)
        elif kind == 'manopole':
            n = max(1, int(w / .05)); [s.manopola((k - (n - 1) / 2) * w / n, h * .08, min(.017, h * .2)) for k in range(n)]; s.targa(w * .7, min(.014, h * .16), r.choice(('radio', 'luci', 'idraulica')), (0, -h * .33, .002))
        elif kind == 'tasti':
            nx, ny = min(8, max(2, int((w - .02) / .024))), min(5, max(2, int((h - .02) / .02))); [(s.tasto((i - (nx - 1) / 2) * .0235, (j - (ny - 1) / 2) * .019, .018, .013, r.choice((M, M, M, BI, AC))), r.random() < .2 and s.led((i - (nx - 1) / 2) * .0235, (j - (ny - 1) / 2) * .019, .010, .004, z=.0092)) for i in range(nx) for j in range(ny)]
        elif kind == 'fusibili':
            nx, ny = min(8, max(2, int((w - .02) / .026))), min(4, max(2, int((h - .016) / .026))); [s.turn(((i - (nx - 1) / 2) * .0255, (j - (ny - 1) / 2) * .0255, 0), ((i - (nx - 1) / 2) * .0255, (j - (ny - 1) / 2) * .0255, r.choice((.011, .011, .02))), [(0, .0085), (1, .0065)], r.choice((G, G, G, BI, RO)), 6, fondo=False) for i in range(nx) for j in range(ny)]
        elif kind == 'griglia': n = max(3, int(h / .016)); [s.box((0, (k - (n - 1) / 2) * (h - .024) / n, .003), (w * .8, .0045, .012), M, rx=.6, b=0) for k in range(n)]
        elif kind == 'spie':
            nx, ny = max(2, int((w - .02) / .03)), max(1, int((h - .02) / .024)); [(s.box(((i - (nx - 1) / 2) * .029, (j - (ny - 1) / 2) * .022, .002), (.025, .018, .006), G, b=0), s.led((i - (nx - 1) / 2) * .029, (j - (ny - 1) / 2) * .022, .021, .014, z=.0056)) for i in range(nx) for j in range(ny) if r.random() < .85]
        elif kind == 'prese':
            a, b = (-w * .24, -h * .1), (w * .24, h * .12); [s.turn((*q, 0), (*q, .02), [(0, .016), (.5, .016), (.55, .012), (1, .012)], M, 10) for q in (a, b)]; s.tube([(*a, .018), (a[0], a[1] - .02, .06), (0, -h * .5, .075), (b[0], b[1] - .03, .06), (*b, .018)], .0065, r.choice((G, RO, AC)), 6, 4)
        else: n = max(1, int(w / .045)); [s.protetto((k - (n - 1) / 2) * .042, 0) for k in range(n)]; s.targa(min(w * .8, .1), .013, 'armi', (0, -h * .36, .002)) if h > .08 else None
    def rastrelliera(s, w, h, kinds=None, row=.1, col=.13):
        """Riempie un pannello di moduli, fila per fila. Il piano corrente ha l'origine al centro."""
        n = max(1, round(h / row)); s.box((0, 0, -.03), (w + .012, h + .012, .03), V2, b=.004)
        for j in range(n):
            x = -w / 2
            while x < w / 2 - .03:
                q = min(w / 2 - x, col * s.rnd.uniform(.7, 1.5)); q = q if w / 2 - x - q > .05 else w / 2 - x
                with s.at(Matrix.Translation((x + q / 2, (j + .5) * h / n - h / 2, .002))): s.modulo(q - .005, h / n - .005, s.rnd.choice(kinds) if kinds else None)
                x += q
    # --- corredo ---
    def estintore(s, c, mat=RO): x, y, z = c; s.turn((x, y - .15, z), (x, y + .15, z), [(0, .03), (.05, .048), (.78, .048), (.93, .025), (1, .016)], mat, 14); s.cyl((x, y + .14, z), (x, y + .18, z), .013, M, 8); s.box((x, y + .19, z + .02), (.02, .01, .09), G, rx=.2, b=.002); [s.ring((x, y + q, z), (0, 1, 0), .051, .006, M, 14, 4) for q in (-.08, .06)]
    def tazza(s, c): x, y, z = c; s.ring((x, y - .01, z), (0, 1, 0), .042, .005, M, 14, 5); s.turn((x, y - .045, z), (x, y + .045, z), [(0, .03), (.06, .034), (.97, .036), (1, .033), (.9, .031)], BI, 14); s.ring((x, y, z - .045), (1, 0, 0), .019, .005, BI, 10, 5)
    def pronto(s, c, sg): x, y, z = c; s.box(c, (.05, .13, .18), V, b=.008); [s.box((x - sg * .027, y, z), d, BI, b=0) for d in ((.004, .075, .026), (.004, .026, .075))]
    def volantino(s, c, n, R=.07, mat=RO): s.ring(c, n, R, R * .11, mat, 20, 6); n = Vector(n).normalized(); u = n.orthogonal().normalized(); w = n.cross(u); c = Vector(c); [s.cyl(c, c + (u * math.cos(a) + w * math.sin(a)) * R, R * .07, mat, 6, 0) for a in (0, TAU / 5, 2 * TAU / 5, 3 * TAU / 5, 4 * TAU / 5)]; s.cyl(c + n * R * -.9, c + n * R * .2, R * .17, M, 8)
    def cavi(s, pts, k=3, r=.007, cols=(G, G, RO, AC, BI), fascette=True):
        off = [(math.cos(TAU * i / k) * r * 1.15, math.sin(TAU * i / k) * r * 1.15) for i in range(k)]
        for i, (a, b) in enumerate(off): s.tube([Vector(p) + Vector((a, b, a * .5)) for p in pts], r, cols[i % len(cols)], 6, 4)
        if fascette: [s.ring(p, Vector(q) - Vector(p), r * 2.4, r * .5, M, 8, 4) for p, q in zip(pts, pts[1:])]
    def rete(s, x, y, z, w, h):
        for k in range(8): q = z - w / 2 + k * w / 7; [s.tube([(x, y, q), (x * .985, y - h, q + g * w / 7)], .0026, ST, 4, 1) for g in (-1, 1)]
        [s.tube([(x, y - g, z - w / 2 - .02), (x, y - g, z + w / 2 + .02)], .006, ST, 5, 1) for g in (0, h)]
    def ventola(s, f):
        """Ventilatore senza le pale, che girano."""
        with s.at(f):
            for R, z in ((.05, .012), (.034, .018), (.018, .021)): s.ring((0, 0, z), (0, 0, 1), R, .0018, M, 18, 4)
            [s.box((0, 0, .019), (.1, .0022, .0022), M, rz=k * TAU / 8, b=0) for k in range(4)]; s.ring((0, 0, -.012), (0, 0, 1), .05, .003, M, 18, 4); s.turn((0, 0, -.055), (0, 0, -.006), [(0, .012), (.3, .02), (1, .02)], G, 10); s.tube([(0, 0, -.05), (0, -.03, -.09), (0, -.09, -.1)], .007, G, 6, 4)
    def maniglia(s, a, b, n, r=.011, mat=AC, h=.045): a, b, n = Vector(a), Vector(b), Vector(n).normalized() * h; s.tube([a, a + n * .8 + (b - a) * .06, a + n + (b - a) * .2, b + n + (a - b) * .2, b + n * .8 + (a - b) * .06, b], r, mat, 8, 4)
    def ammortizzatore(s, a, b, r=.025, mat=V2): a, b = Vector(a), Vector(b); m = a.lerp(b, .58); s.cyl(a, m, r, mat, 12); s.cyl(m, b, r * .55, M, 10); s.cyl(m - (b - a) * .02, m + (b - a) * .03, r * 1.2, PN, 12); [s.ball(q, r * 1.25, PN, 10) for q in (a, b)]
    def cuscino(s, c, d, mat=IM, rx=0, ry=0, rz=0, n=3, axis=1):
        """Imbottitura a salsicciotti, con le cuciture."""
        with s.at(Matrix.Translation(Vector(c)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')):
            for k in range(n): q = list(d); q[axis] = d[axis] / n * .97; o = [0, 0, 0]; o[axis] = (k - (n - 1) / 2) * d[axis] / n; s.box(o, q, mat, b=min(q) * .28)
