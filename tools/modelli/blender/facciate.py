"""Facciate dei palazzi: otto finestre per quattro piani modellati davvero (vani, infissi, assi, tende, balconi) e fotografati dritti in una trama ripetibile.

Due palazzi: `pannelli` prefabbricati per il distretto, `mattoni` con l'intonaco che cade per la zona industriale. Unità: un modulo di
finestra (3,3 m). Le finestre stanno dove dice `FACADE_ROWS` di src/field/fieldMap.ts, i vani dove dice src/field/buildingPlan.ts.
Uso: blender -b --factory-startup -P facciate.py -- <uscita> [pannelli|mattoni] [pixel]"""
import bpy, math, os, random, re, sys, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import trame; from segni import Segni, Pezzi, leggi
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'src', 'field'); read = lambda f: open(os.path.join(ROOT, f), encoding='utf8').read()
ROWS = [r.split() for r in re.findall(r"'([^']+)'", re.search(r'FACADE_ROWS = \[(.*?)\]', read('fieldMap.ts'), re.S)[1])]
A, B, SILL, LINTEL = (float(re.search(rf'{k} = ([\d.]+)', read('buildingPlan.ts'))[1]) for k in ('OPENING_FROM', 'OPENING_TO', 'SILL', 'LINTEL'))
W, H = len(ROWS[0]), len(ROWS); IN = -.09  # il vetro sta a trenta centimetri dal filo del muro

def mat(name): return trame.material(name, W, H)

def muro(kind, m1, m2):
    m, r = mat('muro'); soot, dirt, rust = leggi(r, m1); crack, pit, tone = leggi(r, m2)
    big, mid, fine = r.noise(5, 6, seed=1), r.noise(26, 5, seed=2), r.noise(230, 3, .7, seed=3)
    c = r.mix(r.step(big, .32, .7), (.60, .57, .52), (.83, .80, .74)); c = r.mix(r.math('MULTIPLY', r.step(mid, .45, .72), .45), c, (.46, .43, .38))
    height = r.math('ADD', r.math('MULTIPLY', mid, .25), r.math('MULTIPLY', fine, .3)); rough = r.step(mid, .2, .8, .78, .95)
    if kind == 'mattoni':
        v = r.node('ShaderNodeCombineXYZ'); r.link(r.math('ADD', r.x, W / 2), v.inputs[0]); r.link(r.math('ADD', r.y, H / 2), v.inputs[1])
        b = r.node('ShaderNodeTexBrick', offset=.5, offset_frequency=2, squash=1); r.link(v.outputs[0], b.inputs['Vector'])
        for k, q in {'Color1': (.62, .30, .19, 1), 'Color2': (.40, .17, .11, 1), 'Mortar': (.52, .48, .42, 1), 'Scale': 1, 'Mortar Size': .0028, 'Mortar Smooth': .25, 'Brick Width': W / 96, 'Row Height': H / 160}.items(): b.inputs[k].default_value = q
        bare = r.mix(r.step(big, .3, .75, 0, .35), b.outputs['Color'], (.70, .52, .42)); edge = r.math('ADD', r.math('ADD', r.math('MULTIPLY', r.noise(3.2, 7, .62, seed=9), .8), r.math('MULTIPLY', mid, .2)), r.math('MULTIPLY', pit, .5))
        gone = r.step(edge, .515, .53); c = r.mix(gone, c, bare); c = r.mix(r.math('SUBTRACT', r.step(edge, .49, .515), gone, True), c, (.86, .84, .80))
        height = r.math('ADD', r.math('MULTIPLY', height, .5), r.math('ADD', r.math('MULTIPLY', r.math('SUBTRACT', 1., gone), 1.2), r.math('MULTIPLY', r.math('MULTIPLY', gone, r.math('SUBTRACT', 1., b.outputs['Fac'])), .7)))
    c = r.mix(r.math('MULTIPLY', tone, .55), c, (.42, .39, .35)); c = r.mix(r.math('MULTIPLY', r.step(fine, .52, .72), .42), c, (.36, .335, .30)); c = r.mix(r.math('MULTIPLY', r.step(fine, .46, .28), .3), c, (.93, .91, .86)); c = r.mix(r.math('MULTIPLY', r.step(r.noise(70, 6, .7, seed=12, stretch=(1, 3.5)), .5, .72), .34), c, (.40, .37, .32))
    c = r.mix(r.step(pit, .1, .3), c, (.88, .86, .82)); c = r.mix(r.step(pit, .45, .7), c, (.24, .22, .20))
    c = r.mix(r.math('MULTIPLY', dirt, r.step(mid, .25, .7, .5, 1.)), c, (.17, .155, .13), 'MIX'); c = r.mix(r.math('MULTIPLY', rust, r.step(mid, .3, .7, .45, .95)), c, (.34, .13, .045))
    c = r.mix(r.step(crack, .15, .6), c, (.10, .09, .08)); s = r.math('MULTIPLY', soot, r.step(r.noise(14, 6, .65, seed=5), .15, .6, .55, 1.25), True); c = r.mix(r.math('MULTIPLY', r.step(s, 0., .9), .95), c, r.mix(r.step(mid, .3, .7), (.020, .018, .017), (.075, .068, .060)))
    height = r.math('SUBTRACT', height, r.math('ADD', r.math('MULTIPLY', pit, 3.), crack)); r.surface(c, rough, height, 1, .03); return m

def semplice(name, a, b, rough=.8, cells=40, stretch=(1, 1), bump=.3, soot=None):
    m, r = mat(name); n = r.noise(cells, 5, stretch=stretch, seed=len(name)); c = r.mix(r.step(n, .3, .72), a, b)
    if soot: s, d, u = leggi(r, soot); c = r.mix(r.math('MULTIPLY', d, .8), c, (.2, .18, .15)); c = r.mix(r.math('MULTIPLY', u, .8), c, (.34, .13, .05)); c = r.mix(r.step(s, .05, .7), c, (.03, .028, .026))
    r.surface(c, rough, n, bump, .006); return m

def segna(rnd, tmp, px):
    a, b = Segni(W, H, 5), Segni(W, H, 6)
    for j, row in enumerate(ROWS):
        for i, name in enumerate(row):
            x, y = i - W / 2, j - H / 2; kind = name.strip('+'); mid = x + .5
            b.rect(mid, y + .5, 1, 1, 2, rnd.choice((0, .1, .2, .45, .7)))
            if kind == 'burnt':  # la fiamma lecca il muro sopra il vano
                for _ in range(75): t = rnd.random() ** 1.5; a.disc(mid + rnd.gauss(0, .13) * (1 + t * .8), y + LINTEL - .05 + t * .7, rnd.uniform(.10, .32), 0, rnd.uniform(.02, .085) * (1.15 - t), 1, .25)
                for s in (-1, 1): a.disc(mid + s * .27, y + LINTEL - .12, .17, 0, .4, 1, .15)
            for _ in range(9): a.streak(mid + rnd.uniform(-.28, .28), y + SILL - .03, rnd.uniform(.01, .05), rnd.uniform(.12, .5), 1, rnd.uniform(.12, .5))
            for s in (-1, 1): a.streak(mid + s * .285, y + SILL - .02, .03, rnd.uniform(.3, .75), 1, rnd.uniform(.4, .75))
            for _ in range(5): a.streak(x + rnd.random(), y + 1, rnd.uniform(.02, .12), rnd.uniform(.1, .5), 1, rnd.uniform(.08, .35))
            a.streak(x, y + 1, .05, rnd.uniform(.4, 1), 1, rnd.uniform(.2, .6))
            if name.endswith('+'):
                for _ in range(8): a.streak(mid + rnd.uniform(-.34, .34), y + SILL - .1, rnd.uniform(.01, .035), rnd.uniform(.15, .55), 2, rnd.uniform(.35, .9))
    for _ in range(16): b.crack(rnd.uniform(-W/2, W/2), rnd.uniform(-H/2, H/2), .008, 0, 1, 30, .032)
    for _ in range(8): x, y = rnd.randrange(W) - W/2 + rnd.choice((A, B)), rnd.randrange(H) - H/2 + rnd.choice((SILL, LINTEL)); b.crack(x, y, .009, 0, 1, 22, .03)  # dagli spigoli dei vani
    for _ in range(6): x, y, r = rnd.uniform(-W/2, W/2), rnd.uniform(-H/2, H/2), rnd.uniform(.05, .11); b.disc(x, y, r, 1, 1, .55, .3); [b.crack(x, y, .007, 0, 1, 9, .025) for _ in range(5)]; a.disc(x, y, r * 2.6, 0, .3, 1, .3)
    for _ in range(9):  # raffiche: fori in fila, con qualche scheggia sparsa
        x, y, t = rnd.uniform(-W/2, W/2), rnd.uniform(-H/2, H/2), rnd.uniform(-.5, .5)
        for k in range(rnd.randint(5, 14)): b.disc(x + k * .075 * math.cos(t) + rnd.gauss(0, .018), y + k * .075 * math.sin(t) + rnd.gauss(0, .03), rnd.uniform(.010, .022), 1, 1, .6, .25, 9)
    for _ in range(90): b.disc(rnd.uniform(-W/2, W/2), rnd.uniform(-H/2, H/2), rnd.uniform(.006, .018), 1, .9, .7, .3, 8)
    return a.immagine('sporco', px, tmp), b.immagine('danni', px, tmp)

def finestra(p, m, x, y, kind, balcony, rnd):
    w, h = B - A, LINTEL - SILL; cx, cy = x + .5, y + (SILL + LINTEL) / 2; x0, y0 = x + A, y + SILL; f = m['telaio'] if kind != 'burnt' else m['carbone']
    # Stanza: buia, con il fondo e i fianchi che si intuiscono.
    p.poly([(x0 - .05, y0 - .05, -.5), (x0 + w + .05, y0 - .05, -.5), (x0 + w + .05, y0 + h + .05, -.5), (x0 - .05, y0 + h + .05, -.5)], m['nero'] if kind == 'burnt' else m['stanza'])
    if kind != 'burnt' and kind != 'boarded': p.box((cx + rnd.uniform(-.1, .1), y0 + .08, -.42), (.18, .2, .1), m['stanza2'])
    if kind != 'boarded':
        t = .018
        for a in (-1, 1): p.box((cx + a * (w - t) / 2, cy, IN), (t, h, .03), f); p.box((cx, cy + a * (h - t) / 2, IN), (w, t, .03), f)
        if kind != 'burnt' or rnd.random() < .5: p.box((cx, cy - (0 if kind != 'burnt' else h * .1), IN), (.016, h if kind != 'burnt' else h * .7, .03), f, 0 if kind != 'burnt' else .12); 
        if kind != 'burnt': p.box((cx, y0 + h * .68, IN), (w, .012, .028), f)
    if kind == 'glass':
        for i in (0, 1):
            for lo, hi in ((0, .68), (.68, 1)):
                z = [IN + rnd.uniform(-.0015, .0015) for _ in range(4)]; a, b, c, d = x0 + i * w / 2, x0 + (i + 1) * w / 2, y0 + lo * h, y0 + hi * h
                p.poly([(a, c, z[0]), (b, c, z[1]), (b, d, z[2]), (a, d, z[3])], m['vetro'] if rnd.random() < .8 else m['vetro2'])
    if kind == 'broken':
        for _ in range(17):  # schegge attaccate al telaio, con la punta verso il buco
            e, t = rnd.randrange(4), rnd.random(); q = [(x0 + t * w, y0), (x0 + t * w, y0 + h), (x0, y0 + t * h), (x0 + w, y0 + t * h)][e]; along = (1, 0) if e < 2 else (0, 1); inn = [(0, 1), (0, -1), (1, 0), (-1, 0)][e]; s, l = rnd.uniform(.02, .07), rnd.uniform(.03, .16); k = rnd.uniform(-.05, .05)
            pts = [(q[0] - along[0] * s, q[1] - along[1] * s), (q[0] + along[0] * s, q[1] + along[1] * s), (q[0] + inn[0] * l + along[0] * k, q[1] + inn[1] * l + along[1] * k)]; pts = [(min(max(u, x0), x0 + w), min(max(v, y0), y0 + h), IN) for u, v in pts]
            if (pts[1][0]-pts[0][0])*(pts[2][1]-pts[0][1]) - (pts[1][1]-pts[0][1])*(pts[2][0]-pts[0][0]) < 0: pts.reverse()
            p.poly(pts, m['vetro'])
    if kind == 'curtain':
        left = rnd.random() < .5; n = 26; span = w * rnd.uniform(.55, .85); hem = [h * (rnd.uniform(.84, .95) if k % 8 else rnd.uniform(.55, .75)) for k in range(n + 1)]
        for k in range(n):
            u0, u1 = k / n * span, (k + 1) / n * span; z0, z1 = (-.16 + .02 * math.sin(q * 1.7) for q in (k, k + 1)); a, b = (x0 + u0, x0 + u1) if left else (x0 + w - u1, x0 + w - u0)
            p.poly([(a, y0 + h - hem[k if left else k + 1], z0), (b, y0 + h - hem[k + 1 if left else k], z1), (b, y0 + h, z1), (a, y0 + h, z0)], m['tenda'])
    if kind == 'boarded':
        at = y0 - .015; k = 0
        while at < y0 + h - .02:
            t = min(rnd.uniform(.065, .1), y0 + h + .02 - at); turn = rnd.uniform(-.045, .045)
            if rnd.random() > .08: p.box((cx + rnd.uniform(-.02, .02), at + t / 2, .008 + (k % 2) * .01), (w + rnd.uniform(.05, .13), t - .008, .012), m['asse'] if rnd.random() < .6 else m['asse2'], turn); [p.box((cx + s * (w / 2 + .012), at + t / 2 + s * turn * w / 2, .03), (.008, .008, .006), m['ferro']) for s in (-1, 1)]
            at += t; k += 1
    p.box((cx, y0 - .02, .012), (w + .09, .03, .075), m['cemento'])  # davanzale
    if balcony:
        p.box((cx, y0 - .075, .11), (w + .22, .055, .22), m['cemento'])
        for s in (-1, 1): p.box((cx + s * (w / 2 + .1), y0 + .075, .2), (.012, .25, .012), m['ringhiera'])
        for yy in (.0, .195): p.box((cx, y0 + yy, .2), (w + .21, .012, .012), m['ringhiera'])
        for k in range(1, 19):
            if rnd.random() > .08: p.box((cx - (w + .2) / 2 + k * (w + .2) / 19, y0 + .09, .2), (.006, .19, .006), m['ringhiera'], rnd.gauss(0, .03))

def facciata(kind, out, px):
    bpy.ops.wm.read_factory_settings(use_empty=True); trame.device(); tmp = bpy.app.tempdir; rnd = random.Random(41); m1, m2 = segna(rnd, tmp, px)
    m = {'muro': muro(kind, m1, m2), 'cemento': semplice('cemento', (.52, .50, .45), (.80, .77, .70), .85, 60, soot=m1), 'telaio': semplice('telaio', (.62, .62, .58), (.80, .79, .74), .5, 60, soot=m1), 'carbone': semplice('carbone', (.03, .028, .026), (.10, .06, .04), .9),
         'stanza': semplice('stanza', (.030, .027, .024), (.060, .054, .046), .9, 10), 'stanza2': semplice('stanza2', (.10, .085, .065), (.07, .06, .05), .9), 'nero': semplice('nero', (.006, .006, .006), (.014, .013, .012), .95),
         'tenda': semplice('tenda', (.36, .30, .22), (.50, .44, .34), .95, 90, (.2, 6)), 'asse': semplice('asse', (.30, .23, .155), (.46, .38, .28), .85, 60, (9, .5), .6), 'asse2': semplice('asse2', (.24, .21, .18), (.42, .39, .34), .9, 60, (9, .5), .6), 'ferro': semplice('ferro', (.08, .06, .05), (.13, .07, .04), .7), 'ringhiera': semplice('ringhiera', (.10, .095, .09), (.24, .11, .05), .65, 80)}
    for name, lo, hi in (('vetro', (.075, .088, .098), (.30, .345, .38)), ('vetro2', (.05, .055, .06), (.13, .145, .155))):  # il cielo coperto riflesso, più chiaro in alto di ogni finestra
        v, r = mat(name); up = r.math('FRACT', r.math('ADD', r.y, H / 2)); g = r.math('ADD', r.math('MULTIPLY', r.step(up, SILL, LINTEL), .7), r.math('MULTIPLY', r.noise(5, 3, seed=4, distort=.4), .6)); c = r.mix(r.step(g, .35, 1.05), lo, hi); c = r.mix(r.math('MULTIPLY', r.step(r.noise(60, 5, seed=6), .5, .8), .35), c, (.26, .25, .22)); r.surface(c, .14); m[name] = v
    p = Pezzi(); gap = .006 if kind == 'pannelli' else 0
    for j, row in enumerate(ROWS):
        for i, name in enumerate(row):
            x, y = i - W / 2, j - H / 2; xs, ys = (x + gap, x + A, x + B, x + 1 - gap), (y + gap, y + SILL, y + LINTEL, y + 1 - gap); z = rnd.uniform(-.003, .003) if kind == 'pannelli' else 0
            for u in range(3):
                for v in range(3):
                    if u == 1 and v == 1: continue
                    p.poly([(xs[u], ys[v], z), (xs[u+1], ys[v], z), (xs[u+1], ys[v+1], z), (xs[u], ys[v+1], z)], m['muro'])
            for (ax, ay), (bx, by) in (((A, SILL), (A, LINTEL)), ((B, LINTEL), (B, SILL)), ((A, LINTEL), (B, LINTEL)), ((B, SILL), (A, SILL))): p.poly([(x + ax, y + ay, z), (x + bx, y + by, z), (x + bx, y + by, -.5), (x + ax, y + ay, -.5)], m['muro'])
            if gap: [p.poly(q, m['carbone']) for q in ([(x, y, -.02), (x + gap, y, -.02), (x + gap, y + 1, -.02), (x, y + 1, -.02)], [(x + 1 - gap, y, -.02), (x + 1, y, -.02), (x + 1, y + 1, -.02), (x + 1 - gap, y + 1, -.02)], [(x, y, -.02), (x + 1, y, -.02), (x + 1, y + gap, -.02), (x, y + gap, -.02)], [(x, y + 1 - gap, -.02), (x + 1, y + 1 - gap, -.02), (x + 1, y + 1, -.02), (x, y + 1, -.02)])]
            finestra(p, m, x, y, name.strip('+'), name.endswith('+'), rnd)
            if kind == 'pannelli': p.box((x + .5, y + .038, .010), (1, .06, .03), m['cemento'])  # marcapiano
            else:
                p.box((x + .5, y + .03, .012), (1, .045, .035), m['cemento']); p.box((x + .5, y + LINTEL + .035, .006), (B - A + .12, .06, .025), m['cemento'])  # fascia e architrave
                for s in (A - .03, B + .03): p.box((x + s, y + (SILL + LINTEL) / 2, .004), (.05, LINTEL - SILL, .02), m['cemento'])
    trame.repeat([p.oggetto('facciata')], W, H); got = trame.shoot(W, H, px, reach=.16, samples=20, height=10, eevee=True)
    name = 'facciata-' + kind; two = lambda a: a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, -1).mean((1, 3)); ao = two(got['occlusione']).repeat(2, 0).repeat(2, 1); got['normali'] = trame.rilievo(got['normali'], np.maximum(got['quota'], -.12), W, .5, 2)
    trame.write(os.path.join(out, name + '-colore.webp'), trame.srgb(got['colore'] * (.35 + .65 * ao)), 80); trame.write(os.path.join(out, name + '-normali.webp'), two(got['normali']), 84)
    trame.write(os.path.join(out, name + '-orm.webp'), two(np.stack([got['occlusione'], got['ruvido'], got['ruvido'] * 0], -1)), 78)

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]; facciata(args[1], args[0], int(args[2]) if len(args) > 2 else 4096)
