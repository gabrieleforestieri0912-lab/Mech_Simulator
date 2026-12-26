"""Le cabine dei mech, una per telaio: scafo tagliato da piani (vetri, feritoie, oblò), strumenti, sedile, corredo; luce cotta nei vertici.
blender -b --factory-startup -P cabine.py -- <cartella> prova|cuoci[:viste] [telaio|cloche...]     (senza nomi: tutto)
`cuoci` lascia nella cartella un .npz per cabina (e le foto chieste, es. cuoci:avanti,su), `unisci` ne fa cabine.glb (nodi `<telaio>`, `-luci`,
`-carte`, `-allarme`, cloche, minuterie) e cabine.json, dove stanno schermi, quadranti e comandi. Poi: node cabine_comprimi.mjs. CAMPIONI=n cambia la finezza della luce."""
import bpy, json, math, os, random, sys, time
import numpy as np
from mathutils import Vector, Matrix, geometry
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cabina_kit import *

TU, FA, GU = 11, 12, 13  # tuta, fascia, guanto: li colora il programma con i colori del pilota
def lin(h): q = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in q)
def su(pos, tilt=0, yaw=0):
    """Un piano orizzontale: x verso la destra del pilota, y avanti, z in alto. `tilt` lo alza verso di lui."""
    return Matrix.Translation(Vector(pos)) @ Matrix.Rotation(yaw, 4, 'Y') @ Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1))) @ Matrix.Rotation(tilt, 4, 'X')

class Scafo:
    """Il guscio è un solido convesso: ogni piano è una faccia, di vetro con il suo telaio o di lamiera con i suoi fori."""
    def __init__(s, c, mont=(.055, .08), mat=V, passo=.13, lip=.05, trim=None, nodi=0, viti=.14):
        s.c, s.mont, s.mat, s.passo, s.lip, s.trim, s.nodi, s.viti = c, mont, mat, passo, lip, trim, nodi, viti; s.p = []; s.fori = []
    def piano(s, az, el, per, tipo='pann', buchi=(), **k): n = P(az, el); s.p.append((n, n.dot(Vector(per)), dict(tipo=tipo, buchi=list(buchi), **k)))
    def due(s, az, el, per, tipo='pann', buchi=(), **k):
        s.piano(az, el, per, tipo, buchi, **k); flip = lambda b: [(-q[0], q[1]) for q in b] if isinstance(b, list) else (-b[0], *b[1:]); s.piano(-az, el, (-per[0], per[1], per[2]), tipo, [flip(b) for b in buchi], **k)
    def colpo(s, az, el): d = P(az, el); i = min((i for i, (n, _, _) in enumerate(s.p) if n.dot(d) > 1e-4), key=lambda i: s.p[i][1] / s.p[i][0].dot(d)); return d * (s.p[i][1] / s.p[i][0].dot(d)), i
    @staticmethod
    def base(n): z = -n; r = Vector((0, 0, -1 if n.y > 0 else 1)) if abs(n.y) > .9 else Vector((0, 1, 0)); y = (r - z * r.dot(z)).normalized(); return y.cross(z), y, z
    def muro(s, az, el, off=0., rz=0.):
        """Il piano della parete nel punto che si guarda da quella direzione."""
        p, i = s.colpo(az, el); x, y, z = s.base(s.p[i][0]); m = Matrix((x, y, z)).transposed().to_4x4(); m.translation = p + z * off; return m @ Matrix.Rotation(rz, 4, 'Z')
    def faccia(s, i):
        n, d, _ = s.p[i]; x, y, z = s.base(n); poly = [(n * d + x * a * 5 + y * b * 5, None) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for j, (m, e, _) in enumerate(s.p):
            if j == i or not poly: continue
            out = []
            for k, (p, lab) in enumerate(poly):  # `lab`: il piano oltre il lato che parte da p
                q = poly[(k + 1) % len(poly)][0]; a, b = m.dot(p) - e, m.dot(q) - e
                if a <= 1e-7: out.append((p, lab))
                if a <= 1e-7 < b: out.append((p.lerp(q, a / (a - b)), j))
                elif b <= 1e-7 < a: out.append((p.lerp(q, a / (a - b)), lab))
            poly = [q for k, q in enumerate(out) if (q[0] - out[k - 1][0]).length > 1e-5]
        return poly
    @staticmethod
    def tondo(pts, inset, p, n=44):
        """Un poligono convesso ristretto di `inset` con gli angoli raccordati."""
        g = sum(pts, Vector((0, 0))) / len(pts); L = []
        for a, b in zip(pts, pts[1:] + pts[:1]):
            e = (b - a).normalized(); m = Vector((e.y, -e.x)); m = m if m.dot(a - g) > 0 else -m; L.append((m, m.dot(a - g) - inset))
        return [g + Vector((math.cos(t), math.sin(t))) * sum((max(0, m.x * math.cos(t) + m.y * math.sin(t)) / max(.01, d)) ** p for m, d in L) ** (-1 / p) for t in [TAU * k / n for k in range(n)]]
    def chiudi(s):
        c = s.c; faces = [s.faccia(i) for i in range(len(s.p))]
        for i, poly in enumerate(faces):
            if len(poly) < 3: continue
            n, d, k = s.p[i]; x, y, z = s.base(n); o = n * d; two = lambda p, o=o, x=x, y=y: Vector(((p - o).dot(x), (p - o).dot(y))); three = lambda q: o + x * q.x + y * q.y; rim = [two(p) for p, _ in poly]; loops = []
            if k['tipo'] == 'vetro': loops.append(s.tondo(rim, k.get('w', .03), k.get('p', 18)))
            for b in k['buchi']:
                if isinstance(b, list): loops.append(s.tondo([two(P(*q) * (d / n.dot(P(*q)))) for q in b], 0, k.get('p', 14)))
                else: h = two(P(b[0], b[1]) * (d / n.dot(P(b[0], b[1])))); m = b[4] if len(b) > 4 else 2; loops.append([h + Vector((b[2] * math.copysign(abs(math.cos(t)) ** (2 / m), math.cos(t)), b[3] * math.copysign(abs(math.sin(t)) ** (2 / m), math.sin(t)))) for t in [TAU * (q + .5) / 32 for q in range(32)]])
            def inside(q, loop):
                r = False
                for a, b in zip(loop, loop[1:] + loop[:1]):
                    if (a.y > q.y) != (b.y > q.y) and q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x: r = not r
                return r
            s.fori += [(i, lambda p, l=l, two=two, inside=inside: inside(two(p), l)) for l in loops]; vs, es = [], []
            for loop in [rim] + loops: b = len(vs); vs += loop; es += [(b + q, b + (q + 1) % len(loop)) for q in range(len(loop))]
            lo = [min(q[a] for q in rim) for a in (0, 1)]; hi = [max(q[a] for q in rim) for a in (0, 1)]; g = .17
            for a in range(1, int((hi[0] - lo[0]) / g) + 1):
                for b in range(1, int((hi[1] - lo[1]) / g) + 1):
                    q = Vector((lo[0] + a * g, lo[1] + b * g))
                    if inside(q, rim) and not any(inside(q, l) for l in loops): vs.append(q)
            v2, _, f2, *_ = geometry.delaunay_2d_cdt(vs, es, [], 0, 1e-5); mat = k.get('mat', s.mat)
            f2 = [f for f in f2 if inside(sum((v2[q] for q in f), Vector((0, 0))) / len(f), rim) and not any(inside(sum((v2[q] for q in f), Vector((0, 0))) / len(f), l) for l in loops)]
            if f2: c.emit([three(q) for q in v2], [tuple(f) for f in f2], mat, sheet=True)
            lip = k.get('lip', s.lip)
            for l in loops:
                m = len(l); a = [three(q) for q in l]; b = [p + n * lip for p in a]; ctr = sum(a, Vector()) / m; q = a + b; fs = []
                for t in range(m): f = (t, (t + 1) % m, m + (t + 1) % m, m + t); h = (q[f[0]] + q[f[2]]) / 2; fs.append(f if (ctr + n * lip / 2 - h).dot((q[f[1]] - q[f[0]]).cross(q[f[2]] - q[f[0]])) > 0 else f[::-1])
                e = len(c.guscio.v); c.guscio.v += q; c.guscio.f += [tuple(e + w for w in f) for f in fs]; c.guscio.m += [k.get('mr', mat)] * m; c.guscio.e += [False] * m
                c.strip([p + n * lip * .8 for p in a], .008, G, True)
                bordo = k.get('bordo', 0 if k['tipo'] == 'vetro' else .035)
                if bordo:  # flangia rialzata e avvitata
                    out = [p + (p - ctr).normalized() * bordo for p in a]; r = [p - n * .012 for p in a]; r2 = [p - n * .012 for p in out]; h = s.trim if s.trim is not None else M; c.emit(r + r2, [(t, (t + 1) % m, m + (t + 1) % m, m + t) for t in range(m)], h, sheet=True); c.emit(r2 + out, [(t, (t + 1) % m, m + (t + 1) % m, m + t) for t in range(m)], h, {*range(m)}, sheet=True)
                    e = len(c.guscio.v); c.guscio.v += r + a; c.guscio.f += [(e + t, e + (t + 1) % m, e + m + (t + 1) % m, e + m + t) for t in range(m)]; c.guscio.m += [h] * m; c.guscio.e += [True] * m
                    acc = 0
                    for t in range(m):
                        acc += (a[t] - a[t - 1]).length
                        if acc > k.get('viti', .09): acc = 0; c.bolt(a[t].lerp(out[t], .5) - n * .012, -n, .008, .006, O)
            if k['tipo'] != 'vetro' and s.passo:
                g = sum((p for p, _ in poly), Vector()) / len(poly)
                for q, (p, lab) in enumerate(poly):
                    r = poly[(q + 1) % len(poly)][0]; l = (r - p).length; m = int(l / s.passo)
                    for t in range(m): w = p.lerp(r, (t + .5) / m); w += (g - w).normalized() * .045; not any(inside(two(w), h) for h in loops) and c.bolt(w, -n, .0065, .0045, k.get('mb', M))
        done = {}
        for i, poly in enumerate(faces):
            for q, (p, j) in enumerate(poly):
                if j is None or (min(i, j), max(i, j)) in done: continue
                r = poly[(q + 1) % len(poly)][0]; done[min(i, j), max(i, j)] = 1; l = (r - p).length
                if l < .04: continue
                if 'vetro' in (s.p[i][2]['tipo'], s.p[j][2]['tipo']) and s.mont and not (s.p[i][2].get('liscio') or s.p[j][2].get('liscio')):
                    n = max(1, int(l / .2)); c.sweep([p.lerp(r, t / n) * .985 for t in range(n + 1)], *s.mont, s.mat, bolts=s.viti, trim=s.trim)
                    if s.nodi: [c.turn(w * .985, w * .955, [(0, s.nodi), (.7, s.nodi), (1, s.nodi * .8)], M, 10, (1,)) for w in (p, r)]
                else: c.strip([p * .995, r * .995], .011, s.mat)

# --- arredo ---
def tavola(c, k, plancia, lato=.3, nav=.26):
    """Gli strumenti vivi: `plancia` dice dove stanno; intorno, cornici e spie. Le misure degli schermi sono fisse, li ridisegna il programma."""
    t = c.tab = {}; stile = k.get('cornice', 'tasti')
    def mette(nome, pos, size, storto=0, su_=0): p = Vector(pos); yaw = math.atan2(p.x, p.z) + storto; tilt = math.atan2(-p.y, math.hypot(p.x, p.z)) + su_; t[nome] = dict(position=[round(v, 4) for v in p], yaw=round(yaw, 4), tilt=round(tilt, 4), size=list(size)); return frame(p, yaw, tilt)
    def accanto(nome, m, x, y, size, di): q = m @ Vector((x, y, 0)); t[nome] = dict(position=[round(v, 4) for v in q], yaw=t[di]['yaw'], tilt=t[di]['tilt'], size=list(size))
    def cornice(m, w, h):
        with c.at(m):
            if stile == 'ottone':
                c.box((0, 0, -.035), (w + .09, h + .09, .06), O, b=.012); c.box((0, 0, -.0045), (w + .02, h + .02, .006), G, b=0)
                for x in (-1, 1): [c.bolt((x * (w / 2 + .028), y * (h / 2 + .028), -.005), (0, 0, 1), .009, .007, M) for y in (-1, 0, 1)]
            else:
                c.box((0, 0, -.025), (w + .075, h + .075, .04), G if stile != 'chiara' else BI, b=.008); f = {'tasti': PN, 'chiara': BI, 'gabbia': PN, 'blindata': V2}[stile]; q = .032
                for x in (-1, 1): c.box((x * (w / 2 + q / 2 + .002), 0, .001), (q, h + .068, .022), f, b=.004)
                for y in (-1, 1): c.box((0, y * (h / 2 + q / 2 + .002), .001), (w + .004, q, .022), f, b=.004)
                if stile == 'blindata': [c.box((x * (w / 2 + .03), y * (h / 2 + .03), .006), (.05, .05, .03), V, rz=.785, b=.006) for x in (-1, 1) for y in (-1, 1)]; [c.bolt((x * (w / 2 + .018), y * h * .25, .012), (0, 0, 1), .007) for x in (-1, 1) for y in (-1, 1)]
                elif stile == 'gabbia': [c.tube([(x * (w / 2 + .03), -h / 2 - .02, .01), (x * (w / 2 + .03), -h / 2, .045), (x * (w / 2 + .03), h / 2, .045), (x * (w / 2 + .03), h / 2 + .02, .01)], .007, AC, 6, 3) for x in (-1, 1)]; [c.tasto((j - 2) * w * .19, -h / 2 - .018, .026, .012) for j in range(5)]
                else: [c.box(((j - 2) * w * .19, y * (h / 2 + .018), .014), (.026, .013, .008), M if stile == 'tasti' else V, b=.002) for j in range(5) for y in (-1, 1)]
                if k.get('cappuccio'): c.box((0, h / 2 + .045, .035), (w + .07, .008, .09), G, rx=-.15, b=.002)
    S = (lato, round(lato * .6933, 4)); N = (nav, round(nav * .6923, 4)); spie = k.get('spie', (0, -.148)); sotto = k.get('sotto', (0, -.22))
    for nome, g, cau, side in (('condition', 1, 'caution0', 'clock'), ('armament', -1, 'caution1', 'stores')):
        m = mette(nome, *plancia[nome][:1], S, *plancia[nome][1:]); cornice(m, *S); q = plancia.get('segno', 1) * g
        accanto(cau, m, spie[0] * q, spie[1], (.3, .034), nome); accanto(side, m, sotto[0] * q, sotto[1], (.19, .075), nome)
        with c.at(m): c.box((spie[0] * q, spie[1], -.014), (.316, .05, .022), PN, b=.004); c.box((sotto[0] * q, sotto[1], -.014), (.21, .095, .022), PN, b=.004); c.box(((spie[0] + sotto[0]) / 2 * q, (spie[1] + sotto[1]) / 2, -.04), (.17, .2, .03), V2, b=.004)
    m = mette('navigation', *plancia['navigation'][:1], N, *plancia['navigation'][1:]); cornice(m, *N)
    m = mette('quadranti', *plancia['dials'][:1], (.2, .2), *plancia['dials'][1:]); forma = k.get('dials', 'quadro'); u = .056 if stile == 'ottone' else .049; pos = {'quadro': [(-u, u), (u, u), (-u, -u), (u, -u)], 'fila': [((i - 1.5) * u * 2, 0) for i in range(4)], 'colonna': [(0, (1.5 - i) * u * 2) for i in range(4)], 'arco': [(-.15, -.045), (-.052, .02), (.052, .02), (.15, -.045)]}[forma]
    with c.at(m):
        wx, wy = (max(abs(p[a]) for p in pos) * 2 + .115 for a in (0, 1)); my = sum(p[1] for p in pos) / 4; c.box((0, my if forma == 'arco' else 0, -.03), (wx, wy if forma != 'arco' else .19, .045), V2 if stile != 'chiara' else BI, b=.008)
        for name, (x, y) in zip(('fuel', 'battery', 'heat', 'speed'), pos):
            accanto(name, m, x, y, (.078, .078), 'quadranti'); c.turn((x, y, -.02), (x, y, .004), [(0, .045), (.8, .045), (1, .042)], O if stile == 'ottone' else G, 18, (1,)); c.ring((x, y, .004), (0, 0, 1), .0415, .0036, O, 20, 5); c.quad(c.carte, .078, .078, name, c=(x, y, 0.0046), round_=22)
    del t['quadranti']
def reggi(c, nome, giu, r=.022, mat=M):
    """Un braccio dal retro dello schermo a dove si attacca."""
    f = c.tab[nome]; m = frame(f['position'], f['yaw'], f['tilt']); a = m @ Vector((0, -.02, -.04)); b = m @ Vector((0, -.06, -.11)); c.tube([a, b, Vector(giu)], r, mat, 8, 5); c.ball(b, r * 1.35, PN, 10); c.cyl(a, m @ Vector((0, -.02, -.055)), r * 2, PN, 12)
def sedile(c, tipo='corsa'):
    """Schienale, seduta, poggiatesta, cinture: il pilota sta davanti, se ne vedono i fianchi."""
    if tipo == 'cuoio':
        for x in (-1, 1): c.cuscino((x * .3, -.42, -.2), (.09, .62, .2), IM, n=5); c.tube([(x * .33, -.86, .22), (x * .35, -.6, .16), (x * .34, -.1, -.24), (x * .2, .16, -.34)], .016, O, 8, 5)
        c.cuscino((0, -.38, -.33), (.54, .86, .12), IM, n=6); c.cuscino((0, -.88, .02), (.56, .12, .5), IM, n=5, axis=0); c.cuscino((0, .13, -.32), (.3, .16, .1), IM, n=2)
    elif tipo == 'lamiera':
        c.box((0, -.4, -.33), (.5, .84, .03), V2, b=.01); [c.box((x * .27, -.42, -.24), (.03, .7, .2), V2, b=.008) for x in (-1, 1)]; [c.cyl((x * .27, y, -.255), (x * .29, y, -.255), .035, G, 12) for x in (-1, 1) for y in (-.62, -.44, -.26)]
        c.box((0, -.9, .0), (.54, .03, .56), V2, b=.01); c.cuscino((0, -.86, .02), (.46, .07, .46), IM, n=3); c.cuscino((0, -.36, -.3), (.42, .6, .06), IM, n=4); c.box((0, .1, -.34), (.26, .18, .05), IM, b=.02); [c.tube([(x * .22, -.9, -.32), (x * .22, .3, -.4)], .017, M, 8, 1) for x in (-1, 1)]
    elif tipo == 'eiezione':
        c.box((0, -.36, -.34), (.46, .96, .06), PN, b=.012); [c.box((x * .25, -.3, -.36), (.045, 1.3, .07), M, b=.006) for x in (-1, 1)]; c.box((0, .16, -.33), (.42, .26, .12), V2, b=.02, tx=.8); c.cuscino((0, .1, -.265), (.24, .16, .05), RO, n=2)
        for x in (-1, 1): c.cuscino((x * .24, -.5, -.2), (.07, .5, .16), IM, n=3); c.box((x * .29, -.8, .05), (.05, .2, .56), PN, b=.01); c.tube([(x * .07, -.72, .32), (x * .06, -.66, .34), (0, -.64, .345)], .011, AC, 8, 4)
        c.box((0, -.88, .02), (.5, .12, .54), IM, b=.03)
    else:
        for x in (-1, 1): c.cuscino((x * .27, -.38, -.2), (.1, .5, .18), IM, rz=x * -.1, n=3); c.box((x * .325, -.36, -.23), (.02, .62, .24), V2, b=.008); c.cuscino((x * .28, -.84, .06), (.1, .13, .5), IM, n=4, axis=2); c.cuscino((x * .17, .08, -.28), (.06, .2, .12), IM, ry=x * -.3, n=2)
        c.box((0, -.4, -.34), (.56, .9, .08), V2, b=.02); c.cuscino((0, .08, -.32), (.28, .2, .08), IM, n=2); c.box((0, -.92, .02), (.6, .06, .58), V2, b=.015)
    for x in (-1, 1): c.tube([(x * .1, .0, -.3), (x * .14, -.13, -.17), (x * .2, -.2, -.24)], .012, ST, 5, 5); c.box((x * .3, -.76, .02), (.05, .06, .03), M, rx=.4, b=.004); c.tube([(x * .31, -.95, -.1), (x * .3, -.8, .0), (x * .24, -.71, .08)], .013, ST, 5, 5)
def pedali(c, z=.98, mat=M):
    for x in (-.17, .17): c.box((x, -1.08, z), (.13, .2, .02), mat, rx=-.5, b=.005); [c.box((x, -1.13 + .05 * i, z - .012 + .027 * i), (.11, .012, .012), G, rx=-.5, b=0) for i in range(3)]; c.tube([(x, -1.2, z + .1), (x, -1.12, z + .06), (x, -1.08, z + .01)], .014, M, 7, 3)
def pavimento(c, y=-1.2, grata=True):
    if grata: [c.box((x * .09, y + .012, .3), (.012, .02, 1.2), PN, b=0) for x in range(-7, 8)]; [c.box((0, y + .008, -.2 + i * .25), (1.3, .02, .012), PN, b=0) for i in range(5)]
def consolle(c, tipo, s, k):
    """Il fianco del pilota, con la base della cloche in punta; `s` +1 a sinistra."""
    bx, by, bz = k['cloche']; x = s * bx
    if tipo == 'cassone':
        c.box((x + s * .08, by - .14, -.02), (.32, .22, 1.16), V, b=.014); c.box((x + s * .08, by - .5, -.02), (.26, .5, 1.0), V2, b=.01); c.box((x, by - .03, bz), (.15, .05, .15), PN, b=.012)
        with c.at(su((x + s * .08, by - .026, .12))): c.rastrelliera(.29, .72, row=.12, col=.15)
        c.box((x - s * .02, by - .005, -.2), (.13, .05, .3), IM, b=.02)
    elif tipo == 'bracciolo':
        c.tube([(x + s * .1, -1.18, -.25), (x + s * .08, by - .12, -.2), (x + s * .03, by - .07, .2), (x, by - .05, bz)], .03, M, 10, 5); c.cuscino((x + s * .03, by - .005, -.02), (.12, .06, .42), IM, n=3, axis=2); c.box((x, by - .035, bz), (.13, .05, .16), PN, b=.014)
        with c.at(su((x + s * .15, by - .05, .16), .15)): c.modulo(.16, .3, 'leve'); c.box((0, 0, -.05), (.17, .31, .05), V2, b=.008)
        with c.at(su((x + s * .15, by - .05, -.16), 0)): c.modulo(.16, .26, 'manopole'); c.box((0, 0, -.05), (.17, .27, .05), V2, b=.008)
    elif tipo == 'colonna':
        c.turn((x, -1.2, bz), (x, by - .02, bz), [(0, .12), (.04, .12), (.08, .06), (.8, .05), (.86, .085), (1, .085)], V, 14, (1, 5)); c.tube([(x + s * .04, -1.18, bz - .1), (x + s * .07, -.95, bz - .09), (x + s * .03, by - .1, bz - .05)], .016, G, 8, 5, ribbed=True)
        c.box((x + s * .1, by - .06, -.08), (.12, .05, .5), IM, b=.02); c.tube([(x + s * .1, by - .1, -.25), (x + s * .12, -1.2, -.3)], .024, M, 8, 1)
        with c.at(verso((x + s * .25, by - .05, .3), s * .2)): c.rastrelliera(.26, .2, row=.1)
        c.tube([(x + s * .25, by - .13, .33), (x + s * .28, -1.2, .36)], .024, M, 8, 1)
    elif tipo == 'leve':  # macchina da cantiere: file di leve idrauliche lunghe
        c.box((x + s * .1, by - .2, .1), (.3, .3, 1.0), V, b=.012); c.box((x, by - .035, bz), (.15, .06, .15), PN, b=.012)
        for i in range(6): z = -.05 + i * .085; c.box((x + s * .14, by - .045, z), (.12, .012, .03), G, b=0); a = c.rnd.uniform(-.05, .05); c.cyl((x + s * .14, by - .05, z), (x + s * .14 + a, by + .13, z - .03), .007, M, 8, 0); c.ball((x + s * .14 + a, by + .145, z - .032), .02, (RO, AC, G)[i % 3], 10)
        c.cuscino((x - s * .01, by - .01, -.25), (.13, .06, .34), IM, n=3, axis=2)
    else:  # 'ripiano': mensola stretta appesa alla parete
        c.box((x + s * .12, by - .08, .12), (.36, .07, .9), V, b=.012); [c.box((x + s * .2, by - .2, z), (.2, .2, .02), V2, b=0, tx=1) for z in (-.25, .15, .5)]; c.box((x, by - .025, bz), (.14, .05, .15), PN, b=.012)
        with c.at(su((x + s * .16, by - .038, .06))): c.rastrelliera(.22, .6, row=.15, col=.2)
        c.cuscino((x - s * .01, by - .02, .0), (.11, .05, .4), IM, n=4, axis=2)
def allarmi(c, punti):
    for p, l, yaw in punti:
        with c.at(verso(p)): c.box((0, 0, -.012), (l + .024, .04, .03), G, rz=yaw, b=.004); c.emit([(a * l / 2 * math.cos(yaw) - b * .011 * math.sin(yaw), a * l / 2 * math.sin(yaw) + b * .011 * math.cos(yaw), z) for z in (.002, .012) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], G, to=c.allarme)
def arco(c, x, y, z, r, mat, piedi=-.9, imbott=None, giro=0.):
    """Centina o rollbar: da un fianco all'altro sopra la testa."""
    p = [(x, piedi, z), (x, y * .55, z), (x * .86, y * .92, z + giro), (0, y, z + giro * 1.4), (-x * .86, y * .92, z + giro), (-x, y * .55, z), (-x, piedi, z)]; c.tube(p, r, mat, 10, 5)
    if imbott is not None: q = curva(p, 5); [c.tube(q[a:b], r * 1.55, imbott, 10, 1) for a, b in ((6, 9), (11, 14), (16, 19), (21, 24))]
def valvole(c, pts, r=.022, mat=O, ruota=RO):
    c.tube(pts, r, mat, 10, 5); [c.cyl(Vector(p) - (Vector(q) - Vector(p)).normalized() * .025, Vector(p) + (Vector(q) - Vector(p)).normalized() * .025, r * 1.6, M, 12) for p, q in zip(pts[1:-1], pts[2:])]
def tubi(c, h, az, el, n=3, l=.8, r=.016, mat=M):
    with c.at(h.muro(az, el)): [(c.cyl((-l / 2, (i - (n - 1) / 2) * r * 3, r * 1.3), (l / 2, (i - (n - 1) / 2) * r * 3, r * 1.3), r, (mat, O, mat, G)[i % 4], 9, 0)) for i in range(n)]; [c.box((x * l * .36, 0, r * 1.2), (.025, n * r * 3 + .02, r * 2.8), V2, b=.003) for x in (-1, 0, 1)]
def quadro(c, h, az, el, w, ht, kinds=None, row=.1, col=.13, rz=0):
    with c.at(h.muro(az, el, .03, rz)): c.rastrelliera(w, ht, kinds, row, col)
def appeso(c, h, az, el, w, ht, tile, turn=0):
    with c.at(h.muro(az, el, .004)): c.targa(w, ht, tile, turn=turn)
def occhio(c, p, i):
    with c.at(verso(p)): c.quad(c.luci, .034, .034, 'bianco', LUCI['verde' if i % 2 else 'ciano'], round_=12)
def nervi(c, h, punti, w=.05, d=.05, mat=None):
    """Centine piatte che seguono la parete."""
    for a in punti: c.sweep([h.colpo(*q)[0] * .97 for q in a], w, d, h.mat if mat is None else mat, bolts=.1, gasket=False)

# --- le ventuno cabine ---
ALI = dict(condition=((.7, -.325, .78),), navigation=((.385, -.36, .92),), armament=((-.7, -.325, .78),), dials=((-.425, -.36, .91),))
BASSA = dict(condition=((.56, -.44, .84),), navigation=((.215, -.475, .95),), armament=((-.56, -.44, .84),), dials=((-.215, -.47, .95),))
COLONNE = dict(condition=((.83, -.07, .84),), navigation=((.79, -.36, .82),), armament=((-.83, -.07, .84),), dials=((-.79, -.36, .82),))
SOPRA = dict(spie=(0, .148), sotto=(0, .212)); SOTTO = dict(spie=(0, .148), sotto=(0, -.2)); BASE = dict(cloche=(.42, -.6, .62))
def fondo(h, dietro=-.62, sotto=-1.22, tetto=None): h.piano(180, 0, (0, 0, dietro)); h.piano(0, -90, (0, sotto, 0)); tetto and h.piano(0, 90, (0, tetto, 0))
def attacco(h, q):
    """La spia d'allarme in alto va avvitata al guscio, nel punto pieno più vicino a dove la si vorrebbe: mai sospesa nel vetro."""
    q = Vector(q); lato = Vector((q.z, 0, -q.x)).normalized() * .1; az, el = math.degrees(math.atan2(q.x, q.z)), math.degrees(math.asin(q.normalized().y))
    if q.y < 0: return q
    def pieno(d): p, i = h.colpo(math.degrees(math.atan2(d.x, d.z)), math.degrees(math.asin(d.normalized().y))); return not any(j == i and f(p) for j, f in h.fori) and p.length
    for _, a, e in sorted((math.hypot(a, e), a, e) for a in range(-20, 21) for e in range(-12, 13)):
        d = P(az + a, el + e, q.length); s = [pieno(d + lato * k) for k in (0, -1, 1)]
        if all(s) and d.y / d.z < .64 and abs(d.x / d.z) < 1: return d.normalized() * min(q.length, min(s) - .05)
    print('SOSPESA', c.nome, tuple(q)); return q
def finisci(c, h, plancia, consolle_='cassone', sedile_='corsa', luci=((.42, .44, .98), (-.42, .44, .98)), fan=(-.78, .3, .1), targa=(0, 48, .9), **k):
    k = {**BASE, **k}; h.chiudi(); tavola(c, k, plancia, k.get('lato', .3), k.get('nav', .26)); [consolle(c, consolle_, g, k) for g in (1, -1)]; sedile(c, sedile_); pedali(c); pavimento(c)
    for n in ('condition', 'navigation', 'armament'): reggi(c, n, k.get('piede_' + n, (math.copysign(k['cloche'][0] + .2, c.tab[n]['position'][0]) if n != 'navigation' else c.tab[n]['position'][0] * 1.1, -.86, .62 if n != 'navigation' else 1.02)))
    d = c.tab['fuel']['position']; c.tube([(d[0], d[1] - .1, d[2] + .06), (d[0] * 1.05, -.8, 1.04), (d[0] * 1.1, -1.18, 1.05)], .022, M, 8, 5)
    p = Vector(fan); yaw = math.atan2(p.x, p.z); c.tab['fan'] = dict(position=list(fan), yaw=round(yaw, 4), tilt=round(math.atan2(-p.y, math.hypot(p.x, p.z)), 4), size=[.1, .1]); f = c.tab['fan']; c.ventola(frame(fan, f['yaw'], f['tilt'])); w = h.colpo(*(math.degrees(a) for a in (yaw, math.asin(p.normalized().y))))[0]; c.tube([p * 1.09, p * 1.12 + Vector((0, -.03, 0)), w], .009, M, 6, 4)
    allarmi(c, [(attacco(h, q), .2, 0) for q in luci]); [c.cyl((q[0] + x, q[1] - .01, q[2]), (q[0] + x, q[1] - .09, q[2] + .01), .006, M, 6) for q in luci for x in (-.06, .06) if q[1] < 0]; c.tab['stick'] = list(k['cloche']); c.tab['tag'] = k.get('tag', (.76, .4, .56))
    if targa:
        p, i = h.colpo(*targa[:2]); assert not any(j == i and f(p) for j, f in h.fori), (c.nome, 'targa sul vetro')
        with c.at(h.muro(*targa[:2], .012)): c.targa(.2 * targa[2] / .6, .047 * targa[2] / .6, c.nome); [c.bolt((x * .11 * targa[2] / .6, 0, 0), (0, 0, 1), .004, .003) for x in (-1, 1)]

def aegis(c):
    """Gabbia di sopravvivenza: rollbar imbottiti dentro una scatola di piastre avvitate."""
    h = Scafo(c, (.065, .1), trim=AC, viti=.1); h.piano(0, 6, (0, 0, 1.2), 'vetro', p=26); h.piano(0, -6, (0, -.56, 1.24)); h.due(90, 0, (1.03, 0, 0), buchi=[[(56, 13), (104, 13), (104, -13), (56, -10)]]); h.piano(0, 60, (0, .64, 1.2)); h.due(60, 52, (.96, .46, 1.18)); fondo(h, tetto=.72)
    finisci(c, h, ALI, cloche=(.42, -.6, .62))
    arco(c, .93, .56, .5, .026, M, imbott=AC); arco(c, .93, .6, -.38, .026, M, imbott=AC)
    for s in (1, -1): c.tube([(s * .8, .515, .5), (s * .8, .55, -.38)], .024, M, 10, 1); c.tube([(s * .93, -.2, .5), (s * .93, -.62, -.38)], .022, M, 10, 1); quadro(c, h, s * 82, -27, .8, .26); quadro(c, h, s * 128, 4, .3, .7, col=.15); quadro(c, h, s * 20, 57, .5, .16, ['leve', 'spie', 'protetti'])
    c.estintore((.9, -.62, -.42)); c.pronto((-.99, -.1, -.42), -1); appeso(c, h, 0, 38, .3, .044, 'espulsione'); c.cavi([(.98, .42, -.5), (.98, .47, 0), (.96, .44, .55), (.9, .3, 1.05)], 4)
def viper(c):
    """Caccia da ricognizione: tettuccio in un pezzo solo, sponde basse, centine forate leggere."""
    h = Scafo(c, (.036, .05), viti=.09, passo=.1); h.piano(0, 28, (0, .18, 1.16), 'vetro', liscio=1, w=.012, p=40); h.piano(0, -14, (0, -.5, 1.56)); h.due(74, 26, (.95, 0, 1.2), 'vetro', liscio=1, w=.012, p=40); h.due(112, 24, (.95, .1, -.1), 'vetro', w=.02); h.due(88, -8, (.98, -.3, 0)); h.piano(0, 80, (0, .62, .1), 'vetro', w=.04); fondo(h, -.66)
    finisci(c, h, BASSA, 'ripiano', 'eiezione', luci=((.62, -.24, .98), (-.62, -.24, .98)), fan=(-.76, -.12, .2), targa=(0, -23.5, .7), cornice='gabbia', **SOTTO, cloche=(.38, -.62, .58), tag=(.74, .2, .5))
    arco(c, .84, .6, .42, .018, V, -.3); arco(c, .84, .62, -.42, .022, V, -.3)
    for s in (1, -1):
        c.sweep([(s * .9, -.3, 1.1), (s * .93, -.29, .5), (s * .92, -.28, -.6)], .05, .05, V2, bolts=.08); quadro(c, h, s * 88, -30, 1.0, .22, ['leve', 'manopole', 'spie', 'schermo', 'tasti'], col=.11); c.maniglia((s * .86, -.14, .36), (s * .86, -.14, .12), (-s, .2, 0), .009, AC)
        for i in range(7): c.ring((s * .925, -.24, .4 - i * .14), (1, 0, 0), .026, .004, M, 12, 4)
    c.cavi([(.86, -.33, -.5), (.88, -.34, .1), (.84, -.38, .7)], 3, .006); quadro(c, h, 150, 0, .3, .4); quadro(c, h, -150, 0, .3, .4)
def kodiak(c):
    """Cittadella d'assedio: muri spessi una spanna, feritoia strombata, idraulica in vista."""
    h = Scafo(c, None, mat=V, passo=.11, trim=AC); h.piano(0, 0, (0, 0, 1.02), buchi=[[(-46, 25), (46, 25), (49, 8), (47, -24), (-47, -24), (-49, 8)]], lip=.3, bordo=.07, p=22, viti=.07); h.due(58, 0, (1.02, 0, .9), mat=V2); h.due(90, 0, (1.14, 0, 0), buchi=[(80, 10, .15, .055, 6), (108, 8, .15, .055, 6)], lip=.2); h.piano(0, 52, (0, .56, .9)); fondo(h, -.7, tetto=.7)
    finisci(c, h, COLONNE, 'cassone', 'lamiera', luci=((.3, .53, .92), (-.3, .53, .92)), fan=(-.86, .42, .3), targa=(0, 42, 1.1), cornice='blindata', dials='quadro', **SOPRA, cloche=(.44, -.58, .58), tag=(.88, .36, .6))
    for s in (1, -1):
        quadro(c, h, s * 90, -22, .8, .34); [c.ammortizzatore((s * 1.0, .55, z), (s * 1.06, -.1, z + .05), .034) for z in (-.3,)]; valvole(c, [(s * 1.08, .52, 1.0), (s * 1.08, .5, .4), (s * 1.07, .38, -.2), (s * 1.08, -.2, -.55), (s * 1.08, -1.1, -.6)], .026, M); c.volantino((s * .98, .3, -.42), (-s, 0, .3), .075, AC)
        for i in range(4): c.box((s * (.62 + .0 * i), .62 - .0 * i, .5 - i * .28), (.5, .07, .07), V2, b=.01)
    for x in (-.5, 0, .5): c.box((x, -.62, .99), (.32, .16, .05), AC if x else V2, b=.012)
    quadro(c, h, 0, 66, .6, .22, ['protetti', 'leve', 'fusibili']); c.estintore((-.95, -.55, -.5)); appeso(c, h, 60, -45, .24, .036, 'idraulica')
def nomad(c):
    """Autocarro da pattuglia: vetri grandi e tondi agli angoli, parasole, carte, rete, thermos."""
    h = Scafo(c, (.07, .06), mat=V, viti=.2, passo=.2); h.piano(0, 10, (0, 0, 1.2), 'vetro', w=.045, p=9); h.piano(0, -4, (0, -.5, 1.29), mat=V2); h.due(52, 4, (1.03, 0, 1.08), 'vetro', w=.04, p=7); h.due(90, 0, (1.14, 0, 0), buchi=[(98, 6, .34, .27, 5)], bordo=.05); h.piano(0, 70, (0, .58, 1.08)); fondo(h, -.72, tetto=.68)
    finisci(c, h, {**ALI, 'dials': ((-.4, -.37, .95),)}, 'bracciolo', 'cuoio', luci=((.34, .49, 1.02), (-.34, .49, 1.02)), fan=(-.84, .36, .42), targa=(0, 64, .8), cornice='chiara', dials='arco', cloche=(.42, -.6, .6), tag=(.8, .42, .6))
    for s in (1, -1): c.box((s * .4, .5, .86), (.6, .012, .2), IM, rx=.5, b=.004); [c.cyl((s * (.4 + q), .52, .95), (s * (.4 + q), .55, .97), .012, M, 8) for q in (-.24, .24)]; c.cuscino((s * 1.04, -.36, .0), (.05, .22, 1.0), IM, n=2); quadro(c, h, s * 90, -34, .5, .16)
    c.sweep([(-.98, -.47, 1.1), (-.45, -.47, 1.24), (.45, -.47, 1.24), (.98, -.47, 1.1)], .06, .12, IM, gasket=False)
    c.rete(-1.02, -.06, -.45, .36, .42); c.tazza((.86, -.42, .5)); c.box((-1.0, -.33, -.45), (.1, .22, .26), AC, b=.03)
    with c.at(verso((.0, -.67, .86))): c.box((0, 0, -.012), (.34, .26, .014), V2, b=.004); c.quad(c.carte, .3, .23, 'mappa-carta', c=(0, 0, -.004), turn=.04)
    with c.at(h.muro(133, 6, .01)): c.targa(.3, .3, 'mappa-carta'); 
    c.pronto((1.03, -.02, -.52), 1); c.estintore((.95, -.72, -.5)); appeso(c, h, -126, 14, .2, .03, 'radio'); quadro(c, h, -140, -8, .4, .3, ['manopole', 'griglia', 'schermo']); quadro(c, h, 24, 73, .3, .14); quadro(c, h, -24, 73, .3, .14)
def shrike(c):
    """Bolla da incursore: vetri tutt'attorno, anche sotto i piedi, montanti sottili."""
    v = dict(tipo='vetro', w=.018, p=30); h = Scafo(c, (.03, .05), mat=V, viti=0, passo=.16); h.piano(0, 0, (0, 0, 1.24), **v); h.piano(0, -42, (0, -.5, 1.24), **v); h.due(50, -4, (1.0, 0, 1.24), **v); h.due(48, -44, (.84, -.62, 1.1), **v); h.due(92, 4, (1.16, 0, 0), **v); h.due(84, -42, (1.08, -.52, 0)); h.piano(0, 48, (0, .66, 1.22), **v); h.due(52, 46, (1.0, .6, .95), **v); h.due(100, 48, (.92, .5, 0), **v); fondo(h, -.6, tetto=.78)
    q = dict(condition=((.6, -.4, .82),), navigation=((.3, -.47, .9),), armament=((-.6, -.4, .82),), dials=((-.3, -.49, .9),)); finisci(c, h, q, 'colonna', 'corsa', luci=((.56, -.24, .96), (-.56, -.24, .96)), fan=(-.8, .3, -.05), targa=(180, 20, .6), dials='fila', cornice='tasti', **SOTTO, cloche=(.36, -.6, .6), tag=(.8, .38, .5))
    c.box((0, .69, -.1), (.34, .07, .9), V2, b=.02); [c.sweep([(s * .3, -1.17, .7), (s * .34, -1.17, 0), (s * .3, -1.17, -.5)], .06, .04, V, gasket=False) for s in (1, -1)]
    with c.at(h.muro(0, 84, .075)): c.rastrelliera(.3, .5, ['leve', 'protetti', 'spie', 'manopole'])
    for s in (1, -1): c.maniglia((s * .7, .5, .55), (s * .78, .5, .2), (-s * .3, -1, 0), .012, AC, .06); c.cavi([(s * .55, -1.1, .9), (s * .66, -.98, .5), (s * .7, -.95, -.1), (s * .6, -.9, -.5)], 3); quadro(c, h, s * 150, 5, .3, .7); c.ammortizzatore((s * .92, -.5, -.42), (s * .84, .42, -.5), .018)
    c.estintore((.72, -.85, -.42))
def corvus(c):
    """Fusoliera d'elicottero: vetri piani spigolosi, lunga schiena di centine e correnti, tettuccio in due file."""
    h = Scafo(c, (.05, .07), mat=V, viti=.09, passo=.09); h.piano(0, 16, (0, 0, 1.18), 'vetro', w=.02, p=50); h.piano(0, -10, (0, -.48, 1.32)); h.due(76, 6, (1.05, 0, .7), 'vetro', w=.03, p=50); h.due(92, 6, (1.03, 0, -.3), 'vetro', w=.05, p=40); h.due(90, -22, (.98, -.42, 0)); h.piano(0, 74, (0, .61, .8), mat=V2); h.due(70, 58, (.9, .56, .3)); fondo(h, -1.4, tetto=.7)
    finisci(c, h, ALI, 'ripiano', 'eiezione', luci=((.62, .5, .84), (-.62, .5, .84)), fan=(-.8, .3, .05), targa=(0, 66, .7), cornice='tasti', dials='quadro', cappuccio=1, cloche=(.4, -.6, .6), tag=(.74, .44, .5))
    for z in (-.45, -.7, -.95, -1.2): nervi(c, h, [[(math.degrees(math.atan2(s * 1.0, z)), e) for e in (-32, -12, 12, 30)] for s in (1, -1)], .045, .05, V2)
    for s in (1, -1): c.box((s * .5, -.24, -.95), (.5, .9, .16), V2, b=.02); quadro(c, h, s * 82, -31, .9, .2); tubi(c, h, s * 100, 34, 4, .9, .012); c.sweep([(s * .4, .67, .6), (s * .42, .69, -.5), (s * .4, .69, -1.3)], .035, .03, M, gasket=False)
    with c.at(verso((0, .56, .16))): c.rastrelliera(.5, .16, ['leve', 'protetti'])
    c.estintore((.84, -.4, -.7)); c.pronto((-.93, -.4, -.62), -1); c.tube([(.3, .64, -.9), (.5, .5, -.5), (.62, .2, -.42), (.3, -.1, -.38)], .024, G, 8, 6, ribbed=True)
def taurus(c):
    """Tamburo da sfondamento: parete a dodici doghe, corona di blocchi visivi, cupola col portello."""
    h = Scafo(c, (.075, .1), mat=V, viti=.09, passo=.12); r = 1.16; h.piano(0, 0, (0, 0, r), 'vetro', w=.02, p=12); h.piano(0, -30, (0, -.5, r)); [h.due(a, 0, tuple(P(a, 0, r)) if i else (.98, 0, r), buchi=[(a, 7, .19, .09, 5)], lip=.14, viti=.06, bordo=.04, mat=V if i % 2 else V2) for i, a in enumerate((58, 88, 118, 148))]; h.piano(180, 0, (0, 0, -r + .2)); h.piano(0, 48, (0, .63, 1.16)); [h.due(a, 46, tuple(P(a, 0, 1.06) + Vector((0, .64, 0)))) for a in (45, 90, 135)]; fondo(h, -.9, tetto=.8)
    finisci(c, h, COLONNE, 'leve', 'lamiera', luci=((.3, .56, .96), (-.3, .56, .96)), fan=(-.9, .4, .15), targa=(0, 40, 1.), cornice='blindata', dials='colonna', **SOPRA, cloche=(.42, -.6, .6), tag=(.84, .36, .66))
    c.ring((0, .77, -.05), (0, 1, 0), .4, .045, M, 28, 8); c.ring((0, .78, -.05), (0, 1, 0), .33, .02, G, 28, 6); c.volantino((0, .72, -.05), (0, -1, 0), .15, AC); [c.box((.4 * math.cos(a), .74, -.05 + .4 * math.sin(a)), (.09, .05, .09), V2, ry=-a, b=.008) for a in [TAU * i / 6 for i in range(6)]]
    for s in (1, -1): [c.cuscino((s * math.sin(math.radians(a)) * 1.08, -.36, math.cos(math.radians(a)) * 1.08), (.42, .16, .06), IM, ry=s * math.radians(a), n=2) for a in (58, 88)]; quadro(c, h, s * 88, -36, .5, .2); quadro(c, h, s * 118, -20, .5, .3); [c.turn((s * (.96 + .0 * i), -.95, -.1 - .15 * i), (s * .96, -.45, -.1 - .15 * i), [(0, .055), (.75, .055), (.8, .05), (1, .012)], O, 12, (2,)) for i in range(3)]
    c.sweep([P(a, 0, 1.04) + Vector((0, -.5, 0)) for a in range(-40, 41, 10)], .07, .06, AC, gasket=False, bolts=.1)
def ironclad(c):
    """Casamatta di corazzata a vapore: pareti inclinate a chiodi, ottone, oblò, volantini, tubi caldi."""
    h = Scafo(c, None, mat=V, passo=.07, trim=O); h.piano(0, 14, (0, 0, 1.1), buchi=[[(-44, 21), (44, 21), (47, 12), (46, -22), (-46, -22), (-47, 12)]], lip=.14, bordo=.06, viti=.055, mb=O, p=30); h.due(50, 14, (.95, 0, .95), mb=O); h.due(90, 14, (1.16, 0, 0), buchi=[(76, 8, .15, .15), (106, 8, .15, .15)], lip=.1, bordo=.045, viti=.05, mb=O); h.piano(0, -6, (0, -.52, 1.24), mat=V2); fondo(h, -.75, tetto=.66)
    finisci(c, h, {**ALI, 'condition': ((.68, -.31, .8),), 'armament': ((-.68, -.31, .8),), 'dials': ((-.36, -.38, .92),), 'navigation': ((.36, -.38, .92),)}, 'bracciolo', 'cuoio', luci=((.3, .5, .92), (-.3, .5, .92)), fan=(-.82, .36, .2), targa=(0, 33, 1.0), cornice='ottone', cloche=(.42, -.6, .6), tag=(.76, .38, .66))
    for s in (1, -1):
        valvole(c, [(s * .95, -1.18, .9), (s * .98, -.6, .9), (s * .93, .1, .86), (s * .8, .56, .7), (s * .8, .6, -.6)], .034, O); valvole(c, [(s * 1.08, -1.18, .3), (s * 1.1, -.42, .3), (s * 1.1, -.36, -.1), (s * 1.08, -.4, -.7)], .026, O); c.volantino((s * .97, -.28, .32), (-s, 0, -.1), .09, RO); c.volantino((s * .99, .18, -.36), (-s, -.1, .4), .06, O)
        with c.at(h.muro(s * 92, -16, .02)): c.box((0, 0, -.01), (.66, .2, .03), O, b=.008); [c.quadrante((i - 1) * .2, 0, .075, t, O) for i, t in enumerate(('olio', 'aria', 'giri'))]
        with c.at(h.muro(s * 126, 8, .02)): c.box((0, 0, -.01), (.3, .5, .03), V2, b=.008); [c.quadrante(0, (i - .5) * .23, .09, t, O) for i, t in enumerate(('volt', 'olio'))]
        for z in (-.5, -.05, .4): c.sweep([(s * 1.1, -.2, z), (s * 1.0, .36, z), (s * .86, .64, z), (0, .645, z)], .06, .04, V2, bolts=.07, gasket=False)
    quadro(c, h, 0, 74, .5, .2, ['quadranti', 'protetti', 'leve']); c.tube([(-.2, .62, .4), (-.2, .5, .42), (-.2, .46, .43)], .008, O, 6, 3); c.cyl((-.2, .4, .44), (-.2, .46, .43), .018, AC, 10); appeso(c, h, 90, -38, .24, .036, 'sfiato')
def tempra(c):
    """Fonderia: vetri inclinati, paratie color ghisa e arancio, prese d'aria e scudi termici."""
    h = Scafo(c, (.07, .08), mat=V, viti=.13, passo=.14); h.piano(0, 20, (0, 0, 1.14), 'vetro', w=.03, p=22); h.piano(0, -10, (0, -.5, 1.3), mat=V2); h.due(66, 8, (1.03, 0, .95), 'vetro', w=.05, p=16); h.due(94, -6, (1.06, 0, 0), buchi=[(100, 10, .2, .14, 4)]); h.piano(0, 58, (0, .58, 1.0), mat=V2); h.due(80, 50, (.95, .48, 0), mat=V2); fondo(h, tetto=.7)
    q = dict(condition=((.72, -.3, .8),), navigation=((.42, -.3, .97),), armament=((-.7, -.36, .8),), dials=((-.4, -.45, .92),)); finisci(c, h, q, 'cassone', 'corsa', luci=((.5, .5, 1.02), (-.5, .5, 1.02)), fan=(-.8, .34, .2), targa=(0, 40, .9), cornice='tasti', dials='arco', cloche=(.43, -.6, .62), tag=(.78, .4, .5))
    for s in (1, -1):
        with c.at(h.muro(s * 84, 24, .02)): c.box((0, 0, 0), (.5, .16, .03), V2, b=.006); [c.box((-.2 + i * .057, 0, .02), (.012, .14, .04), M, ry=.7, b=0) for i in range(8)]
        quadro(c, h, s * 82, -24, .8, .28); c.tube([(s * .95, .5, .9), (s * .96, .3, .4), (s * .98, .1, -.3), (s * .9, -.3, -.55)], .045, M, 12, 6, ribbed=True); tubi(c, h, s * 128, 0, 5, .3, .014, AC)
    [c.box((x, .565, 1.02 - abs(x) * .1), (.1, .05, .16), AC if i % 2 else G, rx=.6, b=.006) for i, x in enumerate((-.3, -.2, -.1, 0, .1, .2, .3))]; c.estintore((.92, -.66, -.45)); quadro(c, h, 18, 68, .3, .18); quadro(c, h, -18, 68, .3, .18); c.tazza((-.86, -.36, .42))
def arachne4(c):
    """Carapace: gusci embricati che si chiudono sopra la testa, grappolo d'occhi sui fianchi."""
    h = Scafo(c, (.06, .09), mat=V, viti=0, passo=0); h.piano(0, 0, (0, 0, 1.14), 'vetro', w=.05, p=5); h.piano(0, -30, (0, -.52, 1.14), mat=V2); h.due(56, 6, (1.08, 0, .98), buchi=[(60, 9, .14, .14), (60, -14, .08, .08)], lip=.08); h.due(92, 8, (1.2, 0, 0), buchi=[(80, 12, .17, .17), (100, 14, .1, .1), (96, -4, .08, .08), (112, 4, .06, .06)], lip=.08); h.due(66, 50, (.95, .56, .6), mat=V2); h.piano(0, 50, (0, .64, 1.14), mat=V2); fondo(h, tetto=.74)
    finisci(c, h, {**BASSA, 'dials': ((-.2, -.5, .92),), 'navigation': ((.2, -.5, .92),)}, 'colonna', 'lamiera', luci=((.72, .16, .95), (-.72, .16, .95)), fan=(-.82, .3, -.2), targa=(0, 38, .8), cornice='gabbia', **SOTTO, cloche=(.4, -.6, .6), tag=(.8, .4, .45))
    for i in range(6): z = .86 - i * .27; w = .98 + .05 * min(i, 3); c.sweep([(-w, -.3, z + .06), (-w * .97, .22, z + .03), (-w * .7, .56 + .02 * i, z - .04), (0, .62 + .02 * i, z - .08), (w * .7, .56 + .02 * i, z - .04), (w * .97, .22, z + .03), (w, -.3, z + .06)], .15, .03, V if i % 2 else V2, bolts=.16, gasket=False, trim=None)
    for s in (1, -1): quadro(c, h, s * 88, -24, .7, .24, row=.12); c.cavi([(s * .9, -.24, .9), (s * 1.0, -.18, .4), (s * 1.02, -.2, -.2), (s * .9, -.3, -.55)], 5, .008, (G, AC, G, RO, G)); quadro(c, h, s * 135, 5, .36, .5)
    c.estintore((-.9, -.7, -.42))
def hawk(c):
    """Elicottero mimetico: porte con il vetro bombato, vetri ai piedi, quadro lungo sopra la testa."""
    v = dict(tipo='vetro', w=.035, p=11); h = Scafo(c, (.05, .06), mat=V, viti=.13, passo=.15); h.piano(0, 12, (0, 0, 1.2), **v); h.piano(0, -10, (0, -.5, 1.32)); h.due(28, -40, (.4, -.72, 1.12), **v); h.due(68, 2, (1.06, 0, .92), **v); h.due(92, 0, (1.12, 0, 0), buchi=[(98, 4, .33, .3, 3.5)], bordo=.05); h.piano(0, 52, (0, .56, 1.1), **v); fondo(h, -.8, tetto=.68)
    finisci(c, h, ALI, 'ripiano', 'corsa', luci=((.2, .46, 1.04), (-.2, .46, 1.04)), fan=(-.82, .34, .3), targa=(180, 10, .6), cornice='tasti', cappuccio=1, dials='quadro', cloche=(.4, -.6, .6), tag=(.8, .4, .56))
    c.box((0, .62, .12), (.44, .1, .86), V2, b=.02)
    with c.at(su((0, .565, .12)) @ Matrix.Rotation(math.pi, 4, 'Y')): c.rastrelliera(.4, .8, ['leve', 'protetti', 'manopole', 'spie', 'fusibili'], .13, .14)
    for s in (1, -1): c.maniglia((s * .9, .4, .62), (s * .92, .1, .7), (-s, 0, -.6), .014, G, .06); c.box((s * 1.04, -.4, 0), (.05, .2, .9), V2, b=.01); c.maniglia((s * 1.0, -.38, .2), (s * 1.0, -.38, -.06), (-s, 0, 0), .011, AC); quadro(c, h, s * 142, 0, .4, .6); c.cuscino((s * 1.03, -.66, 0), (.04, .24, .9), IM, n=2)
    c.rete(1.0, -.02, -.5, .3, .36); c.cyl((-.95, .5, -.5), (-.7, .5, -.5), .09, M, 14); c.cyl((-.9, .5, -.5), (-.75, .5, -.5), .1, O, 14); c.tube([(-.82, .42, -.5), (-.84, 0, -.52), (-.84, -.8, -.5)], .008, G, 6, 1); c.estintore((.86, -.72, -.5)); c.pronto((-1.0, -.1, -.6), -1)
def pike(c):
    """Contraereo: scafo a tamburo, un grande oblò davanti e tondi sui fianchi, tavolo radar."""
    h = Scafo(c, None, mat=V, passo=.12, trim=M); r = 1.15; h.piano(0, 0, (0, 0, 1.08), buchi=[(0, 1, 1.0, .54, 2.7)], lip=.16, bordo=.07, viti=.09); [h.due(a, 0, tuple(P(a, 0, r)) if a > 62 else (1.12, 0, 1.08), buchi=[(a, 9, .17, .17)] if a > 62 else (), lip=.12, bordo=.045, viti=.07) for a in (62, 92, 124)]; h.piano(0, -8, (0, -.62, 1.1), mat=V2); h.piano(0, 52, (0, .62, .95)); [h.due(a, 50, tuple(P(a, 0, 1.0) + Vector((0, .58, 0))), mat=V2) for a in (60, 120)]; fondo(h, -.8, tetto=.8)
    finisci(c, h, {**COLONNE, 'condition': ((.72, -.33, .74),), 'navigation': ((.4, -.44, .86),), 'armament': ((-.72, -.33, .74),), 'dials': ((-.42, -.43, .86),)}, 'cassone', 'lamiera', luci=((.24, .57, .95), (-.24, .57, .95)), fan=(-.84, .4, .24), targa=(0, 38, .9), cornice='blindata', dials='quadro', cloche=(.42, -.6, .6), tag=(.8, .4, .6))
    for s, t in ((1, 'radar'), (-1, 'onda')):
        with c.at(h.muro(s * 62, 3, .05)): c.box((0, 0, -.03), (.42, .46, .05), V2, b=.01); c.turn((0, .03, -.03), (0, .03, .05), [(0, .17), (.7, .165), (1, .145), (1, .13), (.6, .125)], G, 24); c.quad(c.luci, .25, .25, t, (.9, .9, .9), (0, .03, .022), round_=24); [c.manopola((i - 1.5) * .1, -.19, .016) for i in range(4)]
        quadro(c, h, s * 92, -26, .56, .3); quadro(c, h, s * 124, -20, .5, .36); c.tube([(s * .9, .56, .6), (s * 1.02, .52, 0), (s * .8, .5, -.6)], .03, M, 10, 5); c.tube([(s * .86, .62, .6), (s * .98, .58, 0), (s * .76, .56, -.6)], .02, AC, 8, 5)
    c.tube([(-.2, .78, -.1), (-.2, .66, -.05), (-.2, .62, -.02)], .012, M, 6, 3); quadro(c, h, 0, 72, .5, .2); appeso(c, h, 92, -42, .22, .034, 'pericolo'); c.estintore((-.9, -.66, -.4))
def paladin(c):
    """Elmo del cavaliere: visiera sagomata, cresta e respiri, bianco e blu con profili d'oro."""
    h = Scafo(c, None, mat=V, passo=.16, trim=O); h.piano(0, 4, (0, 0, 1.12), buchi=[[(0, 27), (-40, 22), (-48, 8), (-42, -19), (0, -25), (42, -19), (48, 8), (40, 22)]], lip=.12, bordo=.055, viti=.12, p=34); h.due(54, 2, (.98, 0, .96), mat=V2); h.due(92, 4, (1.12, 0, 0), buchi=[[(68, 12), (112, 8), (108, -6), (68, -8)]], lip=.08, bordo=.03); h.piano(0, -10, (0, -.6, 1.16), mat=V2); h.due(40, 48, (.4, .6, .9)); h.due(100, 48, (.9, .52, 0)); fondo(h, tetto=.8)
    finisci(c, h, {**ALI, 'condition': ((.7, -.36, .76),), 'armament': ((-.7, -.36, .76),), 'navigation': ((.38, -.45, .88),), 'dials': ((-.38, -.45, .88),)}, 'bracciolo', 'corsa', luci=((.34, .56, .88), (-.34, .56, .88)), fan=(-.84, .36, .1), targa=(0, -31, .9), cornice='chiara', dials='arco', cloche=(.42, -.6, .6), tag=(.8, .4, .5))
    c.sweep([(0, .49, 1.06), (0, .62, .85), (0, .76, .3), (0, .78, -.3), (0, .7, -.55)], .1, .08, V2, trim=O, gasket=False, bolts=.14); [c.sweep([(s * .5, .44, 1.0), (s * .56, .62, .5), (s * .56, .68, -.2), (s * .5, .6, -.55)], .05, .05, O, gasket=False) for s in (1, -1)]
    for s in (1, -1):
        with c.at(h.muro(s * 58, -2, .012)): [c.box((0, .2 - i * .085, 0), (.3 - .02 * i, .026, .02), O if i % 3 == 0 else G, b=.004) for i in range(6)]
        quadro(c, h, s * 90, -24, .8, .24, ['leve', 'spie', 'manopole', 'schermo']); c.cuscino((s * 1.05, .24, .06), (.05, .12, .9), IM, n=1); quadro(c, h, s * 134, 0, .4, .5); c.tube([(s * 1.02, -.1, .85), (s * 1.06, -.12, .2), (s * 1.0, -.1, -.5)], .013, O, 8, 5)
    with c.at(verso((0, .62, .2))): c.rastrelliera(.4, .12, ['leve', 'protetti'])
def treader(c):
    """Torretta ottagonale: otto muri con il loro vetro a feritoia, tutto stretto e a portata di mano."""
    h = Scafo(c, (.05, .06), mat=V, viti=.12, passo=.1); w = 1.1; slit = dict(lip=.1, bordo=.03, viti=.08); h.piano(0, 0, (0, 0, w), buchi=[[(-39, 21), (39, 21), (39, -20), (-39, -20)]], p=30, **slit); h.due(66, 0, (.93, 0, w), buchi=[[(48, 15), (84, 15), (84, -9), (48, -9)]], p=30, **slit); h.due(112, 0, (1.02, 0, -.1), buchi=[[(100, 13), (126, 13), (126, -6), (100, -6)]], p=30, **slit); h.piano(0, -24, (0, -.62, w), mat=V2); h.piano(0, 66, (0, .52, w)); h.due(90, 60, (.9, .56, 0)); fondo(h, -.7, tetto=.66)
    q = dict(condition=((.62, -.42, .78),), navigation=((.3, -.48, .88),), armament=((-.62, -.42, .78),), dials=((-.32, -.5, .88),)); finisci(c, h, q, 'leve', 'lamiera', luci=((.4, .5, .94), (-.4, .5, .94)), fan=(-.74, .3, .3), targa=(0, 27, .8), cornice='tasti', dials='fila', **SOTTO, cloche=(.4, -.6, .6), tag=(.74, .34, .56))
    for s in (1, -1): c.cuscino((s * .3, .44, 1.0), (.5, .07, .08), IM, n=1); quadro(c, h, s * 66, -24, .5, .26, col=.11); quadro(c, h, s * 110, -20, .56, .3, col=.11); quadro(c, h, s * 66, 25, .5, .1, ['leve', 'spie']); quadro(c, h, s * 112, 23, .5, .12, ['fusibili', 'leve']); c.cavi([(s * .6, .57, .9), (s * .84, .52, .5), (s * .92, .5, -.1), (s * .8, .5, -.6)], 4)
    c.ring((0, .63, 0), (0, 1, 0), .36, .03, M, 24, 6); [c.tube([(s * .3, .6, .3), (s * .3, .52, .3), (s * .1, .52, .3), (s * .1, .6, .3)], .01, AC, 6, 3) for s in (1, -1)]; c.volantino((.0, .56, -.1), (0, -1, .2), .1, AC); c.estintore((.82, -.74, -.46))
def arachne6(c):
    """Ponte di comando del colosso: larga il doppio, vetrata a prua, consolle a isola, scala e corrimano."""
    v = dict(tipo='vetro', w=.05, p=20); h = Scafo(c, (.09, .12), mat=V, viti=.12, passo=.3); h.piano(0, -8, (0, 0, 1.55), **v); h.piano(0, -10, (0, -.64, 1.46), mat=V2); h.due(46, -8, (1.36, 0, 1.5), **v); h.due(74, -8, (1.72, 0, .7), **v); h.due(100, -6, (1.76, 0, -.3), buchi=[(100, 3, .11, .11), (112, 3, .11, .11), (88, 3, .11, .11)], lip=.12); h.piano(0, 40, (0, .95, 1.5), mat=V2); h.due(60, 44, (1.4, .74, .9), mat=V2); h.due(105, 44, (1.6, .74, -.3), mat=V2); fondo(h, -1.5, tetto=1.1)
    finisci(c, h, {**ALI, 'condition': ((.78, -.36, .82),), 'armament': ((-.78, -.36, .82),), 'navigation': ((.42, -.42, .98),), 'dials': ((-.44, -.42, .97),)}, 'cassone', 'corsa', luci=((.5, .74, 1.42), (-.5, .74, 1.42)), fan=(-.98, .3, .3), targa=(0, 34, 1.6), cornice='blindata', dials='arco', cloche=(.44, -.6, .62), tag=(.96, .5, .7), lato=.3)
    for s in (1, -1):
        c.box((s * 1.2, -.86, .45), (.5, .7, 1.1), V2, b=.02)
        with c.at(su((s * 1.2, -.5, .45), 0)): c.rastrelliera(.46, .8, None, .27, .24)
        with c.at(verso((s * 1.18, -.38, 1.12))): c.rastrelliera(.5, .2, ['schermo', 'schermo', 'spie'], .2, .18)
        c.tube([(s * 1.62, -.28, 1.0), (s * 1.66, -.26, .2), (s * 1.66, -.26, -.9)], .02, AC, 8, 5); [c.cyl((s * 1.66, -.28, z), (s * 1.68, -1.2, z), .016, M, 8) for z in (.8, .2, -.4)]; quadro(c, h, s * 126, 4, .7, .9, row=.3, col=.3); quadro(c, h, s * 100, -20, .6, .4, row=.2, col=.22)
        for i in range(4): c.sweep([(s * (1.7 - .02 * i), -.3, .5 - i * .55), (s * 1.6, .5, .5 - i * .55), (s * 1.2, .9, .5 - i * .55), (0, .96, .5 - i * .55)], .09, .08, V2, bolts=.18, gasket=False)
    for i in range(7): c.cyl((-.3, -1.1 + i * .3, -1.4), (.3, -1.1 + i * .3, -1.4), .016, M, 8)
    with c.at(verso((0, .82, .5))): c.rastrelliera(.9, .2, ['schermo', 'leve', 'spie', 'schermo'], .2, .2)
def araldo(c):
    """Chiglia e gorgiera: collare alto che sale ai lati, visiera a fessura, avorio e rosso."""
    h = Scafo(c, (.05, .07), mat=V, viti=.15, passo=0, trim=O); h.piano(0, 2, (0, 0, 1.16), 'vetro', w=.02, p=30); h.due(24, -42, (.0, -.47, 1.18), mat=V2); h.due(62, 10, (.97, 0, .98), buchi=[[(52, 13), (80, 9), (78, 1), (52, -4)]], lip=.1, bordo=.03); h.due(96, 6, (1.1, 0, 0)); h.piano(0, 58, (0, .6, 1.14), mat=V2); h.due(70, 54, (.95, .56, .5)); fondo(h, tetto=.74)
    finisci(c, h, {**ALI, 'condition': ((.74, -.26, .8),), 'armament': ((-.74, -.26, .8),), 'navigation': ((.44, -.4, .9),), 'dials': ((-.45, -.4, .9),)}, 'colonna', 'eiezione', luci=((.6, .42, .98), (-.6, .42, .98)), fan=(-.84, .34, .0), targa=(0, 40, .9), cornice='gabbia', dials='quadro', cloche=(.4, -.6, .6), tag=(.8, .34, .5))
    for i, (y, r) in enumerate(((-.5, 1.08), (-.56, .98), (-.62, .88))): c.sweep([Vector((r * math.sin(a), y + .5 * max(0, abs(a) - .75) * (1.15 - i * .1), r * math.cos(a))) for a in [(-2.2 + 4.4 * t / 22) for t in range(23)]], .09, .05, V if i % 2 == 0 else V2, trim=O if i == 0 else None, bolts=.2, gasket=False)
    c.sweep([(0, -.5, 1.12), (0, -.75, .98), (0, -1.1, .86)], .08, .08, O, gasket=False, bolts=.1)
    for s in (1, -1): quadro(c, h, s * 92, 10, .6, .3, col=.14); quadro(c, h, s * 128, 4, .4, .6); [c.sweep([(s * (.5 + .16 * i), .5 - .03 * i, .98 - .1 * i), (s * (.5 + .16 * i), .68 - .07 * i, .3), (s * (.46 + .14 * i), .66 - .05 * i, -.55)], .1, .03, (V, V2)[i % 2], gasket=False, bolts=.18) for i in range(3)]
    quadro(c, h, 0, 70, .5, .2, ['leve', 'protetti', 'spie'])
def medusa(c):
    """Cupola geodetica: triangoli e nodi, sensori in fila nella fessura, luce verde acqua."""
    h = Scafo(c, (.045, .07), mat=V, viti=0, passo=0, nodi=.045); v = dict(tipo='vetro', w=.02, p=26); R = 1.18; pt = lambda a, e: tuple(P(a, e, R)); h.piano(0, 0, pt(0, 0), **v)
    for a, e, t in ((76, 6, 1), (118, 6, 0), (34, 47, 1), (100, 48, 0), (52, -34, 0), (98, -34, 0), (152, 20, 0)): h.due(a, e, tuple(P(a, e, R * {76: 1.05}.get(a, .97))), **(v if t else dict(mat=V2 if a in (100, 52) else V)))
    h.piano(0, -34, tuple(P(0, -34, 1.3)), mat=V2); h.piano(180, -10, (0, 0, -.8)); h.piano(0, 90, (0, .84, 0)); h.piano(0, -90, (0, -1.22, 0))
    finisci(c, h, {**BASSA, 'condition': ((.6, -.38, .82),), 'armament': ((-.6, -.38, .82),)}, 'colonna', 'eiezione', luci=((.66, -.18, .98), (-.66, -.18, .98)), fan=(-.84, .24, -.1), targa=(180, 30, .7), cornice='gabbia', dials='arco', **SOTTO, cloche=(.4, -.6, .6), tag=(.8, .38, .5))
    for s in (1, -1):
        quadro(c, h, s * 118, 6, .5, .5, ['schermo', 'spie', 'tasti', 'schermo'], .16, .16); quadro(c, h, s * 98, -34, .5, .3, ['spie', 'leve', 'schermo']); c.tube([(s * .5, -1.1, .9), (s * .8, -.7, .74), (s * 1.0, -.2, .3), (s * .95, .4, -.3), (s * .4, .74, -.4)], .022, AC, 8, 6, ribbed=True)
        c.tube([P(s * (1 + 11 * i), 27.6 - i * .6, 1.05) for i in range(6)], .012, G, 6, 3)
        for i in range(5): p = P(s * (12 + 11 * i), 27 - i * .6, 1.04); c.turn(p, p * .95, [(0, .036), (.5, .036), (.6, .03), (1, .026)], G, 12, (1,)); occhio(c, p * .945, i)
def demolitore(c):
    """Gobba da cantiere: testa incassata in una galleria di cornici, leve idrauliche, strisce di pericolo."""
    h = Scafo(c, None, mat=V, passo=.13, trim=AC); h.piano(0, 0, (0, 0, .98), buchi=[[(-46, 24), (46, 24), (48, -23), (-48, -23)]], lip=.02, bordo=.1, p=40, viti=.12); h.due(90, 0, (1.12, 0, 0), buchi=[(94, 9, .22, .1, 8)], lip=.16); h.due(48, 0, (1.04, 0, .92), mat=V2); h.piano(0, 40, (0, .56, .9), mat=V2); h.due(90, 45, (.94, .6, 0)); fondo(h, -.7, tetto=.8)
    finisci(c, h, {**COLONNE, 'condition': ((.78, -.1, .76),), 'armament': ((-.78, -.1, .76),), 'navigation': ((.74, -.38, .74),), 'dials': ((-.74, -.38, .74),)}, 'leve', 'lamiera', luci=((.44, .57, .88), (-.44, .57, .88)), fan=(-.86, .42, .1), targa=(0, 36, 1.2), cornice='blindata', dials='quadro', **SOPRA, cloche=(.42, -.6, .56), tag=(.84, .42, .5))
    for i in range(3): z = 1.12 + i * .15; a, b = z * 1.04 + .04 * i, z * .46 + .03 * i; c.sweep([(-a, b, z), (0, b, z), (a, b, z), (a * 1.02, 0, z), (a, -b, z), (0, -b, z), (-a, -b, z), (-a * 1.02, 0, z)], .07, .12, (V2, AC, V)[i], closed=True, bolts=.16)
    for i in range(9): c.box((-.8 + i * .2, .515, .955), (.1, .1, .02), G if i % 2 else AC, rz=.5, b=0)
    for s in (1, -1): c.ammortizzatore((s * .98, .6, .3), (s * 1.06, -.4, -.1), .045, AC); quadro(c, h, s * 92, -20, .7, .3); quadro(c, h, s * 126, 4, .3, .6); valvole(c, [(s * .9, .62, .6), (s * .98, .52, -.2), (s * 1.04, .1, -.6), (s * 1.04, -1.1, -.6)], .034, G); c.maniglia((s * .5, .6, .66), (s * .2, .6, .66), (0, -1, -.3), .015, G, .07)
    with c.at(h.muro(0, 62, .02)): [c.box((0, .1 - i * .05, .01), (.6, .012, .05), M, rx=.6, b=0) for i in range(5)]
    c.estintore((-.98, -.6, -.48)); c.tazza((.92, -.42, .36)); appeso(c, h, 92, -36, .26, .04, 'pericolo')
def falcata(c):
    """Becco sottile: tettuccio lungo e basso con tre centine che corrono in avanti, posto da corsa sdraiato."""
    v = dict(tipo='vetro', w=.014, p=40); h = Scafo(c, (.03, .05), mat=V, viti=0, passo=.12); h.piano(0, 14, (0, 0, 1.28), **v); h.due(70, 14, (.98, 0, 1.2), **v); h.due(96, 14, (.97, 0, -.1), **v); h.piano(0, 66, (0, .62, 1.14), **v); h.piano(0, 86, (0, .74, 0)); h.due(84, -24, (.96, -.36, .3)); h.piano(0, -30, (0, -.55, 1.42), mat=V2); fondo(h, -.7)
    q = dict(condition=((.6, -.36, .9), .0), navigation=((.27, -.47, .98),), armament=((-.6, -.36, .9),), dials=((-.27, -.48, .98),)); finisci(c, h, q, 'bracciolo', 'corsa', luci=((.5, -.2, 1.14), (-.5, -.2, 1.14)), fan=(-.72, .02, -.02), targa=(0, 80, .6), cornice='tasti', cappuccio=1, dials='fila', **SOTTO, cloche=(.38, -.58, .6), tag=(.72, .3, .4))
    for z, y, x in ((.84, .47, .74), (.36, .6, .82), (-.2, .62, .86)): c.sweep([(-x, -.3, z - .16), (-x * .97, .1, z - .06), (-x * .66, y * .84, z), (0, y, z + .04), (x * .66, y * .84, z), (x * .97, .1, z - .06), (x, -.3, z - .16)], .045, .05, V, trim=AC, gasket=False)
    c.sweep([(-.9, -.32, -.6), (-.88, -.32, .3), (-.7, -.4, .98), (-.32, -.5, 1.22), (0, -.52, 1.28), (.32, -.5, 1.22), (.7, -.4, .98), (.88, -.32, .3), (.9, -.32, -.6)], .07, .06, V2, trim=AC, gasket=False)
    for s in (1, -1): quadro(c, h, s * 86, -34, .9, .2, ['tasti', 'spie', 'schermo', 'manopole'], col=.12); quadro(c, h, s * 150, 0, .36, .4); c.cuscino((s * .84, -.24, -.1), (.05, .07, .6), IM, n=1); c.sweep([(s * .2, -.55, 1.28), (s * .26, -.66, 1.1)], .03, .03, M, gasket=False)
def scorpione(c):
    """Occhio solo: un iride d'acciaio attorno al vetro, soffitto a piastre embricate come una coda."""
    h = Scafo(c, None, mat=V, passo=0, trim=AC); h.piano(0, 0, (0, 0, 1.1), buchi=[(0, 1, 1.12, .57, 2.3)], lip=.06, bordo=.03, viti=.2); h.due(64, 0, (1.1, 0, 1.02), mat=V2, buchi=[(66, 5, .2, .035, 8), (66, 11, .2, .035, 8)]); h.due(96, 6, (1.14, 0, 0)); h.piano(0, -12, (0, -.62, 1.12), mat=V2); h.piano(0, 48, (0, .63, 1.0), mat=V2); h.due(78, 48, (.92, .6, .2), mat=V2); fondo(h, -.7, tetto=.82)
    finisci(c, h, {**ALI, 'condition': ((.66, -.36, .76),), 'armament': ((-.66, -.36, .76),), 'navigation': ((.34, -.48, .86),), 'dials': ((-.35, -.43, .92),)}, 'ripiano', 'eiezione', luci=((.8, .24, .92), (-.8, .24, .92)), fan=(-.88, .36, .0), targa=(0, 37, .9), cornice='blindata', dials='arco', cloche=(.42, -.6, .58), tag=(.84, .4, .5))
    for i in range(14):  # lamelle dell'iride
        a = TAU * (i + .5) / 14; x, y = math.cos(a), math.sin(a); q = lambda k, da=0: Vector((k * 1.16 * math.copysign(abs(math.cos(a + da)) ** .87, math.cos(a + da)), .01 + k * .6 * math.copysign(abs(math.sin(a + da)) ** .87, math.sin(a + da)), 1.075 - (.02 if i % 2 else 0)))
        p = [q(1.12, -.2), q(1.14, .26), q(.985, .3), q(.955, .02)]; c.emit(p + [v + Vector((0, 0, .012)) for v in p], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], M if i % 2 else V); c.bolt(q(1.08, .1) - Vector((0, 0, .005)), (0, 0, -1), .013, .008, AC)
    for i in range(7): z = .84 - i * .25; y = .6 + .035 * min(i, 4); c.sweep([(-1.02, .1, z + .1), (-.86, .45, z + .05), (-.45, y + .05, z), (0, y + .1, z - .02), (.45, y + .05, z), (.86, .45, z + .05), (1.02, .1, z + .1)], .2, .025, V if i % 2 else V2, gasket=False, bolts=.2); c.box((0, y + .06, z - .02), (.12, .05, .12), AC, b=.012)
    for s in (1, -1): quadro(c, h, s * 94, -10, .8, .4, row=.13); quadro(c, h, s * 134, 0, .4, .6); c.tube([(s * .95, -.5, .9), (s * 1.06, -.38, .4), (s * 1.06, -.4, -.3), (s * .8, -.5, -.62)], .03, G, 10, 6, ribbed=True)
def grifone(c):
    """Rapace: calotta a picco sulla fronte, montanti spazzati indietro come penne, bronzo e bruno."""
    h = Scafo(c, (.06, .09), mat=V, viti=.12, passo=0); h.piano(0, -8, (0, 0, 1.18), 'vetro', w=.02, p=30); h.piano(0, -12, (0, -.54, 1.1), mat=V2); h.due(58, -14, (1.04, 0, 1.06), 'vetro', w=.03, p=24); h.due(92, -4, (1.16, 0, .1), buchi=[[(72, 14), (104, 4), (100, -4), (74, -8)]], lip=.08, bordo=.03); h.piano(0, 38, (0, .62, 1.24), mat=V2); h.due(62, 46, (.9, .5, .8), mat=V2); fondo(h, tetto=.8)
    q = dict(condition=((.7, -.34, .72),), navigation=((.42, -.43, .8),), armament=((-.7, -.34, .72),), dials=((-.43, -.43, .8),)); finisci(c, h, q, 'bracciolo', 'eiezione', luci=((.36, .5, 1.12), (-.36, .5, 1.12)), fan=(-.84, .4, .1), targa=(0, 33, .62), cornice='gabbia', dials='quadro', cloche=(.42, -.58, .58), tag=(.82, .42, .5))
    for s in (1, -1):
        for i in range(6): a = i * .1; c.sweep([(s * (.12 + .15 * i), .56 - .012 * i, 1.12 - .06 * i), (s * (.2 + .16 * i), .7 - .05 * i, .5 - .08 * i), (s * (.26 + .15 * i), .72 - .07 * i, -.2 - .06 * i)], .13, .03, (V, V2, O)[i % 3], gasket=False, end=.35, bolts=.25)
        for i in range(4): c.sweep([(s * 1.03, .28 - i * .055, .75 - i * .04), (s * 1.09, .3 - i * .07, .1), (s * 1.05, .36 - i * .1, -.5)], .05, .03, (O, V2)[i % 2], gasket=False, end=.4)
        quadro(c, h, s * 90, -22, .8, .28); quadro(c, h, s * 130, 0, .3, .5); c.cavi([(s * .98, -.24, .7), (s * 1.06, -.2, .1), (s * 1.0, -.24, -.5)], 3)
    quadro(c, h, 0, 66, .3, .2, ['protetti', 'leve']); c.estintore((.9, -.7, -.42), AC)

# vernice, seconda vernice, pannello, metallo, ottone, gomma, cinghia, imbottitura, accento, rosso, chiaro
def tinte(*h): return [lin(q) for q in h]
CABINE = {
    'chassis-aegis-7': (aegis, tinte('#5c686c', '#3c464b', '#24292c', '#8f969b', '#a39061', '#111315', '#6a6248', '#33393a', '#c26a22', '#9c2f26', '#cbc7ba'), 'moderna'),
    'chassis-viper-9': (viper, tinte('#8a968e', '#4c5a50', '#1f2423', '#9aa1a3', '#8d8f86', '#101213', '#5a5f46', '#2c342e', '#9fb23a', '#a03328', '#d2d2c4'), 'moderna'),
    'chassis-titan-3': (kodiak, tinte('#545a3c', '#3a3f2c', '#22251d', '#7f847f', '#8f7c48', '#121310', '#57503a', '#3c3a2a', '#c79a22', '#93301f', '#c4bfa6'), 'leva'),
    'chassis-nomad-4': (nomad, tinte('#b3a98a', '#5d6b55', '#2b302d', '#9b9c97', '#a08a55', '#171614', '#6e5c3c', '#6b4a2e', '#4f7d74', '#a13a26', '#d9d2bd'), 'moderna'),
    'chassis-shrike-6': (shrike, tinte('#4a5240', '#2f362c', '#1b1f1c', '#a3a8a6', '#8a8a72', '#0f1110', '#5f5a3e', '#23281f', '#d07a24', '#a03328', '#cfccba'), 'moderna'),
    'chassis-corvus-8': (corvus, tinte('#4d5f6e', '#37454f', '#1d2328', '#8d979e', '#93907a', '#0f1214', '#5d6250', '#28323a', '#d2b23c', '#a23228', '#cdd0cb'), 'moderna'),
    'chassis-taurus-6': (taurus, tinte('#6e6a58', '#4b4a40', '#262622', '#8a8780', '#a4803c', '#141310', '#6a5a3a', '#5a3a26', '#b8472a', '#a3281e', '#cdc3a8'), 'leva'),
    'chassis-ironclad-gr1': (ironclad, tinte('#4a4440', '#5f3a2c', '#2a2522', '#837d76', '#b0853c', '#15120f', '#6b4c2c', '#6a2f22', '#c89a44', '#8f2a20', '#d8caa4'), 'leva'),
    'chassis-tempra-t1': (tempra, tinte('#77797a', '#46494b', '#232527', '#a2a5a6', '#94826a', '#111213', '#6a6250', '#3a3230', '#dd6a1a', '#a83020', '#d4d0c6'), 'moderna'),
    'chassis-arachne-q4': (arachne4, tinte('#3d4247', '#53402f', '#1c1f22', '#868c90', '#9a7b46', '#0d0f10', '#5a4c36', '#2b2724', '#c8541e', '#a22a20', '#c4bfb2'), 'moderna'),
    'chassis-hawk-m1': (hawk, tinte('#58633f', '#3d4630', '#1e221c', '#90958e', '#8f8558', '#121411', '#665c3c', '#4a4a30', '#c4a02c', '#a0332a', '#cfcbb4'), 'moderna'),
    'chassis-pike-p0': (pike, tinte('#3f5a4a', '#2c3f36', '#1b2420', '#8b948f', '#9c8c52', '#0f1311', '#5b583c', '#34402f', '#d8c33a', '#a2301f', '#c9ccb8'), 'leva'),
    'chassis-paladin-d1': (paladin, tinte('#c9ccd0', '#2f4c86', '#20283a', '#a4abb4', '#c39a3c', '#11141b', '#7a6a42', '#2a3c6a', '#c39a3c', '#a42c2a', '#e4e2da'), 'staffa'),
    'chassis-treader-t1': (treader, tinte('#8c8468', '#5b5846', '#25261f', '#8f918a', '#95814c', '#131310', '#625638', '#3d3f34', '#d0641e', '#9e3022', '#d0c9b0'), 'leva'),
    'chassis-arachne-q6': (arachne6, tinte('#50565c', '#363b42', '#1e2226', '#8d949a', '#9f8550', '#0e1012', '#605a48', '#2c3036', '#d2a024', '#a83024', '#c9c9c0'), 'moderna'),
    'chassis-araldo-a6': (araldo, tinte('#d0c7b0', '#7c2622', '#2a2224', '#a8a49c', '#b8903c', '#151112', '#7c6238', '#5c1f1e', '#b8903c', '#a82a22', '#e2dac4'), 'staffa'),
    'chassis-medusa-m8': (medusa, tinte('#3e6670', '#2a4452', '#18252c', '#93a3a8', '#7f9a90', '#0c1215', '#4f5e58', '#1f3a40', '#4fc0a0', '#a8344a', '#c6d6d2'), 'staffa'),
    'chassis-demolitore-d9': (demolitore, tinte('#c08a1e', '#4c4a46', '#24231f', '#8a8780', '#94814c', '#121110', '#5e5436', '#2f2d28', '#dba21c', '#a42c1c', '#d2cbb2'), 'leva'),
    'chassis-falcata-f7': (falcata, tinte('#d6d9dc', '#3a4650', '#1c2126', '#a6aeb4', '#8f9698', '#0f1215', '#4c5560', '#20262c', '#2f8fd0', '#b0382c', '#e8e8e4'), 'moderna'),
    'chassis-scorpione-s4': (scorpione, tinte('#2f2d2c', '#5e4a24', '#1a1918', '#868078', '#b08632', '#0c0b0b', '#6a5426', '#2a2018', '#e0a020', '#aa2c1c', '#cbbf9c'), 'staffa'),
    'chassis-grifone-g8': (grifone, tinte('#7a5c3c', '#4a3a2c', '#231e1a', '#9a9288', '#b98d48', '#12100e', '#6e5632', '#4c3020', '#3f8f86', '#a0301f', '#dccfae'), 'staffa'),
}

# --- cloche, con la mano guantata del pilota chiusa sull'impugnatura; origine nello snodo ---
def cloche(c, s, stile):
    if stile == 'leva':
        c.turn((0, -.005, 0), (0, .03, 0), [(0, .05), (.3, .05), (.6, .042), (1, .03)], M, 16, (1,)); c.tube([(0, .02, 0), (0, .07, 0)], .03, G, 10, 1, ribbed=True); c.cyl((0, .05, 0), (0, .27, .018), .0125, O, 10); c.ball((0, .285, .02), .027, G, 14); c.turn((0, .125, .004), (0, .25, .014), [(0, .017), (.1, .02), (.9, .02), (1, .017)], ST, 12); c.cyl((s * .0, .3, .012), (0, .314, .012), .008, RO, 8)
        c.tube([(0, .1, .02), (0, .15, .05), (0, .24, .046)], .005, M, 6, 4)
    elif stile == 'staffa':
        c.box((0, .005, 0), (.09, .03, .09), PN, b=.008); c.tube([(0, .02, 0), (0, .08, 0)], .03, G, 10, 1, ribbed=True); c.cyl((0, .06, 0), (0, .12, -.002), .015, M, 10)
        c.tube([(0, .115, -.002), (0, .12, .03), (0, .15, .066), (0, .23, .074), (0, .272, .05), (0, .272, .022)], .011, O, 8, 4); c.turn((0, .11, -.004), (0, .27, .02), [(0, .02), (.1, .021), (.9, .02), (1, .022)], G, 12); c.box((0, .278, .022), (.036, .02, .05), PN, rx=.15, b=.006); c.cyl((s * .008, .286, .012), (s * .008, .298, .012), .008, RO, 8)
    else:
        c.turn((0, -.01, 0), (0, .03, 0), [(0, .05), (.4, .05), (.6, .04), (1, .036)], PN, 16, (1,)); c.tube([(0, .02, 0), (0, .075, 0)], .031, G, 12, 1, ribbed=True); c.cyl((0, .06, 0), (0, .12, -.002), .013, M, 10)
        c.turn((0, .108, -.004), (0, .25, .02), [(0, .024), (.08, .026), (.2, .02), (.5, .022), (.85, .02), (1, .022)], G, 12); c.box((0, .265, .024), (.046, .04, .056), PN, rx=.15, b=.01); c.cyl((s * .01, .284, .014), (s * .01, .296, .012), .009, RO, 10); c.turn((-s * .01, .284, .03), (-s * .01, .3, .03), [(0, .006), (.6, .006), (.7, .01), (1, .008)], M, 8); c.box((0, .225, .052), (.012, .03, .016), RO, rx=.3, b=.003)
    # Mano: palmo di lato, quattro dita a tre falangi attorno al manico, pollice in alto, nocche rinforzate.
    c.box((s * .036, .184, -.004), (.034, .098, .07), GU, rx=.16, rz=s * -.06, b=.011); c.box((s * .054, .196, .004), (.008, .06, .05), FA, rx=.16, rz=s * -.06, b=.003)
    for k in range(4):
        y, z = .146 + k * .0245, .008 + k * .004; r = .0128 - (.0012 if k in (0, 3) else 0); a = [Vector(q) for q in ((s * .04, y, z + .014), (s * .03, y + .001, z + .04), (s * -.002, y + .001, z + .046), (s * -.026, y, z + .026), (s * -.024, y - .001, z + .004))]
        c.tube(a, r, GU, 8, 3); c.ball(a[1], r * 1.12, GU, 8); c.ball(a[2] * .5 + a[3] * .5, r * 1.06, GU, 8); c.ball(a[4], r, GU, 8)
    c.tube([(s * .044, .19, -.03), (s * .034, .226, -.028), (s * .016, .252, -.016), (s * .004, .27, -.004)], .0135, GU, 8, 4); c.ball((s * .004, .27, -.004), .0135, GU, 8)
    c.tube([(s * .038, .17, -.026), (s * .036, .146, -.062), (s * .032, .122, -.108)], .031, GU, 12, 4); c.tube([(s * .0355, .143, -.068), (s * .034, .134, -.084)], .036, FA, 12, 1); c.turn((s * .032, .124, -.104), (s * .029, .113, -.128), [(0, .038), (.15, .043), (.85, .044), (1, .04)], FA, 14)
    b = curva([(s * .029, .114, -.126), (s * .02, .06, -.24), (s * .006, -.01, -.36), (s * -.02, -.08, -.5)], 5)  # manica, con le pieghe
    for i, (p, q) in enumerate(zip(b, b[1:])): c.turn(p, q + (q - p) * .06, [(0, .042 + i * .0011), (.35, .047 + i * .0011), (.8, .045 + i * .0011), (1, .041 + i * .0011)], TU, 12)

# --- dal pezzo alla mesh, luce, scrittura ---
SCALA = 2.5  # le posizioni vanno in interi a 16 bit fra -1 e 1: il nodo le riporta in metri
def mesh(nome, p, tinta=None):
    me = bpy.data.meshes.new(nome); me.from_pydata(p.v, [], p.f); n = len(me.loops); size = [len(f) for f in p.f]
    me.attributes.new('mat', 'INT', 'FACE').data.foreach_set('value', p.m); col = me.color_attributes.new('Tinta', 'FLOAT_COLOR', 'CORNER'); a = np.ones((n, 4), np.float32)
    if tinta:
        cons = random.Random(nome); usura = np.array([(1.5 if e else 1) * cons.uniform(.93, 1.07) for e in p.e], np.float32); a[:, :3] = np.repeat(np.array(tinta, np.float32)[p.m] * usura[:, None] + np.array([.03 if e else 0 for e in p.e], np.float32)[:, None], size, 0)
    if p.uv: a[:, :3] = np.array([p.col[i] for f in p.f for i in f], np.float32); me.uv_layers.new(name='UV').data.foreach_set('uv', np.array([p.uv[i] for f in p.f for i in f], np.float32).ravel())
    col.data.foreach_set('color', a.ravel())
    if tinta:
        import bmesh; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > .34], cuts=1, use_grid_fill=True); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(me); bm.free()
    for v in me.vertices: v.co = (v.co.x, -v.co.z, v.co.y)
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(38)); o = bpy.data.objects.new(nome, me); bpy.context.collection.objects.link(o); return o
def nodi(nome, fill):
    m = bpy.data.materials.new(nome); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear(); fill(n, l, n.new('ShaderNodeOutputMaterial').inputs[0]); return m
def materia(carta):
    """Diffuso con la tinta dei vertici; luminoso per schermi e spie."""
    def diffuso(n, l, out): a = n.new('ShaderNodeVertexColor'); a.layer_name = 'Tinta'; b = n.new('ShaderNodeBsdfDiffuse'); l.new(a.outputs[0], b.inputs[0]); l.new(b.outputs[0], out)
    def luce(n, l, out):
        a = n.new('ShaderNodeVertexColor'); a.layer_name = 'Tinta'; t = n.new('ShaderNodeTexImage'); t.image = carta; m = n.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = 'MULTIPLY'; m.inputs[0].default_value = 1; l.new(a.outputs[0], m.inputs[6]); l.new(t.outputs[0], m.inputs[7]); e = n.new('ShaderNodeEmission'); e.inputs[1].default_value = 2.2; l.new(m.outputs[2], e.inputs[0]); l.new(e.outputs[0], out)
    return nodi('diffuso', diffuso), nodi('luce', luce)
def cielo():
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links; g = n.new('ShaderNodeTexCoord'); x = n.new('ShaderNodeSeparateXYZ'); r = n.new('ShaderNodeValToRGB'); m = n.new('ShaderNodeMapRange'); m.inputs[1].default_value = -1; l.new(g.outputs['Generated'], x.inputs[0]); l.new(x.outputs[2], m.inputs[0]); l.new(m.outputs[0], r.inputs[0]); e = r.color_ramp.elements
    e[0].position, e[0].color = .0, (.20, .18, .15, 1); e[1].position, e[1].color = 1, (.62, .78, 1.0, 1); [setattr(e.new(q), 'color', col) for q, col in ((.48, (.34, .31, .27, 1)), (.52, (1.0, .97, .92, 1)), (.68, (.8, .9, 1.05, 1)))]; l.new(r.outputs[0], n['Background'].inputs[0])
def cuoci(o, campioni):
    """Luce diffusa (diretta e rimbalzata) senza il colore, in ogni angolo di faccia."""
    me = o.data; me.color_attributes.new('Luce', 'FLOAT_COLOR', 'CORNER'); me.color_attributes.active_color = me.color_attributes['Luce']; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    s = bpy.context.scene; s.cycles.samples = campioni; b = s.render.bake; b.use_pass_direct = b.use_pass_indirect = True; b.use_pass_color = False; bpy.ops.object.bake(type='DIFFUSE', target='VERTEX_COLORS', use_clear=True)
def impasta(o, forza, luminoso=False, codici=None):
    """Colori definitivi: tinta per luce, in radice quadrata (l'occhio vede i bui, otto bit no); nell'alfa il materiale, in settimi."""
    me = o.data; n = len(me.loops); get = lambda d, k, w, t=np.float32: (lambda a: (d.foreach_get(k, a), a.reshape(-1, w) if w > 1 else a)[1])(np.zeros(len(d) * w, t))
    vi = get(me.loops, 'vertex_index', 1, np.int32); co = get(me.vertices, 'co', 3)[vi]; no = get(me.corner_normals, 'vector', 3); col = get(me.color_attributes['Tinta'].data, 'color', 4)[:, :3]; mat = np.repeat(get(me.attributes['mat'].data, 'value', 1, np.int32), get(me.polygons, 'loop_total', 1, np.int32))
    if 'Luce' in me.color_attributes:
        lu = get(me.color_attributes['Luce'].data, 'color', 4)[:, :3]; key = np.concatenate([np.round(co * 4000), np.round(no * 5)], 1).astype(np.int32); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); k = np.bincount(inv); lu = np.stack([np.bincount(inv, lu[:, a])[inv] / k[inv] for a in range(3)], 1)
        lu = (1 - np.exp(-lu * forza)) * 1.25 + np.array([.035, .038, .042]); col = np.clip(col * lu, 0, 1)
    out = np.ones((n, 4), np.float32); out[:, :3] = np.sqrt(np.clip(col, 0, 1)) if not luminoso else np.clip(col, 0, 1)
    if codici: out[:, 3] = np.array(codici)[mat] / 7
    if 'Fatto' not in me.color_attributes: me.color_attributes.new('Fatto', 'FLOAT_COLOR', 'CORNER')
    me.color_attributes['Fatto'].data.foreach_set('color', out.ravel())

def righe(o):
    """La mesh finita, senza doppioni, in interi: vertici e indici."""
    me = o.data; me.calc_loop_triangles(); t = np.zeros(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', t); n = len(me.loops); vi = np.zeros(n, np.int32); me.loops.foreach_get('vertex_index', vi); co = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)[vi]; col = np.zeros(n * 4, np.float32); me.color_attributes['Fatto'].data.foreach_get('color', col)
    assert np.abs(co).max() <= SCALA, (o.name, np.abs(co).max()); row = [np.round(np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / SCALA * 32767).astype(np.int32), np.round(col.reshape(-1, 4) * 255).astype(np.int32)]
    if me.uv_layers: uv = np.zeros(n * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); uv[:, 1] = 1 - uv[:, 1]; row.append(np.round(uv * 65535).astype(np.int32))
    u, inv = np.unique(np.concatenate(row, 1), axis=0, return_inverse=True); return u, inv.ravel()[t]
def salda(u, ix):
    """Vertici nello stesso punto e di colore quasi uguale: uno solo, col colore di mezzo. Lì la differenza era il rumore della cottura."""
    if u.shape[1] > 7: return u, ix
    k = u.copy(); k[:, 3:6] = (k[:, 3:6] + 7) // 14; _, primo, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); n = np.bincount(inv); v = u[primo]
    for j in (3, 4, 5): v[:, j] = np.round(np.bincount(inv, u[:, j]) / n)
    t = inv[ix].reshape(-1, 3); return v, t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])].ravel()
class Glb:
    """Il minimo di glTF che serve: posizioni a 16 bit, colori a 8, UV a 16; le normali le ricava il programma."""
    def __init__(s): s.b = bytearray(); s.j = dict(asset=dict(version='2.0', generator='cabine.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], buffers=[])
    def acc(s, a, tipo, ct, target, norm=False, lim=False):
        s.b += b'\0' * (-len(s.b) % 4); v = dict(buffer=0, byteOffset=len(s.b), byteLength=a.nbytes, target=target); target == 34962 and v.update(byteStride=a.shape[1] * a.itemsize); s.j['bufferViews'].append(v); s.b += a.tobytes(); q = dict(bufferView=len(s.j['bufferViews']) - 1, componentType=ct, count=len(a), type=tipo)
        if norm: q['normalized'] = True
        if lim: q['min'], q['max'] = [int(v) for v in a[:, :3].min(0)], [int(v) for v in a[:, :3].max(0)]
        s.j['accessors'].append(q); return len(s.j['accessors']) - 1
    def nodo(s, nome, u, ix):
        """`u`: una riga per vertice, posizione, colore e, se ci sono, UV."""
        pos = np.zeros((len(u), 4), np.int16); pos[:, :3] = u[:, :3]; at = dict(COLOR_0=s.acc(u[:, 3:7].astype(np.uint8), 'VEC4', 5121, 34962, True)); at['POSITION'] = s.acc(pos, 'VEC3', 5122, 34962, True, True)
        if u.shape[1] > 7: at['TEXCOORD_0'] = s.acc(u[:, 7:9].astype(np.uint16), 'VEC2', 5123, 34962, True)
        i = s.acc(ix.astype(np.uint32)[:, None], 'SCALAR', 5125, 34963); s.j['meshes'].append(dict(name=nome, primitives=[dict(attributes=at, indices=i)])); s.j['nodes'].append(dict(name=nome, mesh=len(s.j['meshes']) - 1, scale=[SCALA] * 3)); s.j['scenes'][0]['nodes'].append(len(s.j['nodes']) - 1)
    def scrivi(s, path):
        import struct; s.b += b'\0' * (-len(s.b) % 4); s.j['buffers'] = [dict(byteLength=len(s.b))]; j = json.dumps(s.j).encode(); j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as f: f.write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(j) + len(s.b), len(j), b'JSON') + j + struct.pack('<I4s', len(s.b), b'BIN\0') + s.b)

VISTE = {'avanti': (0, 0), 'sinistra': (72, -8), 'destra': (-72, -8), 'su': (0, 28), 'giu': (0, -31), 'dietro': (109, 0)}
def foto(c, objs, carta, path, viste, largo=640):
    """Quel che vede il pilota, con la luce già cotta."""
    def piatto(tex):
        def f(n, l, out):
            a = n.new('ShaderNodeVertexColor'); a.layer_name = 'Fatto'; m = n.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = 'MULTIPLY'; m.inputs[0].default_value = 1; l.new(a.outputs[0], m.inputs[6]); e = n.new('ShaderNodeEmission')
            if tex: t = n.new('ShaderNodeTexImage'); t.image = carta; l.new(t.outputs[0], m.inputs[7])
            else: l.new(a.outputs[0], m.inputs[7])
            l.new(m.outputs[2], e.inputs[0]); l.new(e.outputs[0], out)
        return nodi('piatto', f)
    p, q = piatto(0), piatto(1)
    for o in objs: o.data.materials.clear(); o.data.materials.append(q if o.data.uv_layers else p)
    finti = Pezzo(); d = Cabina(); d.luci = finti
    for n, f in c.tab.items():
        if isinstance(f, dict) and n not in ('fuel', 'battery', 'heat', 'speed', 'fan'):
            with d.at(frame(f['position'], f['yaw'], f['tilt'])): d.quad(finti, *f['size'], {'condition': 'schema', 'navigation': 'mappa', 'armament': 'barre'}.get(n, 'griglia'))
    fo = mesh('finti', finti); impasta(fo, 1, True); fo.data.materials.append(q)
    s = bpy.context.scene; s.cycles.samples = 6; s.view_settings.view_transform = 'Standard'; cam = bpy.data.cameras.new('c'); cam.sensor_fit = 'VERTICAL'; cam.angle = math.radians(68); cam.clip_start = .02; o = bpy.data.objects.new('c', cam); s.collection.objects.link(o); s.camera = o; s.render.resolution_x, s.render.resolution_y = largo, largo * 9 // 16; s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = 88
    for v in viste: az, el = VISTE[v]; o.rotation_euler = (math.radians(90 + el), 0, math.radians(180 + az)); s.render.filepath = f'{path}-{v}.jpg'; bpy.ops.render.render(write_still=True)

def scena(): bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.use_denoising = False; s.cycles.max_bounces = 3; cielo()
def pilota(qui, mat):
    """Il corpo seduto fa ombra e rimbalza la luce, ma non finisce nel file."""
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(qui, '../../../src/assets/models/pilot.glb'))
    for o in set(bpy.data.objects) - old:
        if o.name != 'seduto': bpy.data.objects.remove(o)
    o = bpy.data.objects['seduto']; me = o.data; import bmesh; bm = bmesh.new(); bm.from_mesh(me)  # senza testa e senza braccia, come lo vede chi guida
    parte, braccio = me.attributes['_PART'].data, me.attributes['_ARM'].data; bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[v for v in bm.verts if round(parte[v.index].value) in (3, 4, 5, 7) or braccio[v.index].value > .6], context='VERTS'); bm.to_mesh(me); bm.free(); me.materials.clear(); me.materials.append(mat); return o

def libero(c):
    """Attorno alla linea di mira non ci deve stare nulla per dodici gradi; dice anche fin dove si vede e che cosa stringe il campo."""
    from mathutils.bvhtree import BVHTree
    v, f = [], []
    for p in (c.guscio, c.carte, c.luci, c.allarme): f += [tuple(len(v) + i for i in q) for q in p.f]; v += p.v
    b = BVHTree.FromPolygons(v, f); chiuso = lambda az, el: b.ray_cast(Vector(), P(az, el))[0] is not None; lim = lambda az, el: next((q for q in range(60) if chiuso(az * q, el * q)), 60)
    assert not [1 for x in range(-24, 25) for y in range(-24, 25) if x * x + y * y <= 576 and chiuso(x / 2, y / 2)], (c.nome, 'qualcosa davanti al mirino')
    return 'su', lim(0, 1), 'giu', lim(0, -1), 'lati', lim(1, 0), lim(-1, 0), 'stringe', [(az, el) for az in range(-34, 35, 4) for el in range(-18, 25, 3) if abs(az / 36) ** 3 + abs(el / (24 if el > 0 else 19)) ** 3 < 1 and not (el < -8 and abs(az) > 10) and chiuso(az, el)][:8]
def main():
    a = sys.argv[sys.argv.index('--') + 1:]; out = a[0]; modo, _, viste = a[1].partition(':'); viste = viste.split(',') if viste else []; vuoi = lambda n: not a[2:] or any(q in n for q in a[2:]); ids = [k for k in CABINE if vuoi(k)]
    qui = os.path.dirname(os.path.abspath(__file__)); carta_file = os.path.join(qui, '../../../src/assets/textures/cabina-carte.webp'); fine = int(os.environ.get('CAMPIONI', 64))
    if modo == 'prova':  # solo forme, senza luce: peso e vista libera
        for id in ids: c = Cabina(sum(map(ord, id))); c.nome = id; CABINE[id][0](c); print('PROVA', id, 'tri', sum(len(f) - 2 for f in c.guscio.f), 'max', round(max(max(abs(q) for q in v) for v in c.guscio.v), 2), libero(c), flush=True)
        return
    if modo == 'unisci':
        g = Glb(); tab = {}
        for f in list(CABINE) + ['cloche']:
            z = np.load(os.path.join(out, f + '.npz')); [g.nodo(n[:-2], *salda(z[n], z[n[:-2] + '.i'])) for n in z.files if n.endswith('.v')]
            if 'tab' in z.files: tab[f] = json.loads(str(z['tab']))
        g.scrivi(os.path.join(out, 'cabine.glb')); open(os.path.join(out, 'cabine.json'), 'w', newline='\n').write(json.dumps(tab, separators=(',', ':')) + '\n'); print('UNITE', len(tab), len(g.b) // 1024, 'KB'); return
    def salva(nome, objs, **k): d = dict(k); [d.update({o.name + '.v': u, o.name + '.i': i}) for o in objs for u, i in [righe(o)]]; np.savez_compressed(os.path.join(out, nome + '.npz'), **d); return [len(d[o.name + '.i']) // 3 for o in objs]
    for id in ids:
        t0 = time.time(); fn, tinta, stile = CABINE[id]; scena(); carta = bpy.data.images.load(carta_file); dif, luc = materia(carta); c = Cabina(sum(map(ord, id))); c.nome = id; fn(c); libero(c); c.tab['cloche'] = stile; pilota(qui, dif)
        objs = [mesh(id, c.guscio, tinta), mesh(id + '-carte', c.carte), mesh(id + '-luci', c.luci), mesh(id + '-allarme', c.allarme)]; [o.data.materials.append(m) for o, m in zip(objs, (dif, dif, luc, dif))]
        t1 = time.time()
        for o in objs[:2]: cuoci(o, fine)
        t2 = time.time()
        forza = 4.2; impasta(objs[0], forza, codici=GRANA); impasta(objs[1], forza); impasta(objs[2], 1, True); impasta(objs[3], 1, True)
        print('CABINA', id, 'triangoli', salva(id, objs, tab=json.dumps(c.tab)), 'forme', round(t1 - t0, 1), 'luce', round(t2 - t1, 1), 's', flush=True)
        if viste: foto(c, objs, carta, os.path.join(out, id), viste)
    if not vuoi('cloche'): return
    scena(); dif, _ = materia(bpy.data.images.load(carta_file)); objs = []
    for stile in ('moderna', 'leva', 'staffa'):
        for s, nome in ((1, 'sx'), (-1, 'dx')):  # le stesse per tutte le cabine: luce aperta, fuori dal guscio
            c = Cabina(4); cloche(c, s, stile); o = mesh(f'cloche-{stile}-{nome}', c.guscio, CABINE['chassis-aegis-7'][1] + [(1, 1, 1)] * 3); o.data.materials.append(dif); cuoci(o, fine); impasta(o, .8, codici=GRANA + [4, 5, 6]); o.hide_render = True; objs.append(o)
    pal = [lin(q) for q in ('#ff7a2e', '#3b4246', '#a8aeb2', '#7c8286')]  # minuterie che si muovono
    def lancetta(c): c.box((0, .013, 0), (.0026, .04, .0015), 0, b=0)
    def pale(c): [c.box((-math.sin(a) * .024, math.cos(a) * .024, 0), (.021, .036, .0018), 1, rz=a, ry=.5, b=0, tx=1.25) for a in (0, TAU / 3, 2 * TAU / 3)]
    def piastrine(c): c.tube([(0, 0, 0), (0, -.1, 0)], .0016, 3, 5, 1); [(c.box((k * .006, -.115, k * .004), (.022, .036, .002), 2 + k, ry=.5 + k * .5, rz=k * .16, b=0), c.ring((k * .006, -.096, k * .004), (1, 0, .4), .004, .001, 3, 8, 4)) for k in (0, 1)]
    for f in (lancetta, pale, piastrine): c = Cabina(1); f(c); o = mesh(f.__name__, c.guscio, pal); impasta(o, 1, codici=[2, 2, 1, 1]); objs.append(o)
    print('CLOCHE', salva('cloche', objs), flush=True)
if __name__ == '__main__': main()
