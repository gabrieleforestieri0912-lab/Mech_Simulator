"""Terreni delle mappe: un isolato intero con mezza strada per lato (60 x 60 unità, 198 m), modellato e fotografato dall'alto, e la grana da vicino.

`distretto`: viali d'asfalto rattoppato, marciapiedi a lastre con il cordolo, cortili di terra ed erbacce. `industria`: lastre di cemento,
olio, piazzole gialle, cortili di ghiaia. `grana`: due riquadri da due metri di sassi veri, uno d'asfalto e uno di terra.
Escono colore, normali e una maschera: R terra (1) o pavimento (0), G ruvidezza, B quanta grana prende. La disposizione regge i quarti di giro:
il programma gira ogni isolato a modo suo (`groundTextures.ts`). Uso: blender -b --factory-startup -P terreni.py -- <uscita> <distretto|industria|grana> [pixel]"""
import bpy, math, os, random, sys, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import trame; from segni import Segni, Pezzi, isola, leggi
T, STREET, BLOCK, YARD = 60., 7., 23., 20.6  # lato, mezza strada, mezzo isolato, mezzo cortile

def mat(name): return trame.material(name, T, T)

def segna(rnd, concrete, tmp, px):
    sporco, vernice, terra = Segni(T, T, 11), Segni(T, T, 12), Segni(T, T, 13); U = lambda: rnd.uniform(-T/2, T/2); W, Y, PATCH = 0, 1, 2
    def road(): """Un punto a caso sulla strada: lungo, di traverso, e se è una strada verticale."""; return U(), rnd.uniform(-6.6, 6.6), rnd.random() < .5
    def put(s, vert, along, across, l, w, ch, a): s.rect(T/2 + across if vert else along, along if vert else T/2 + across, w if vert else l, l if vert else w, ch, a)
    for vert in (True, False):
        for side in (-1, 1):
            put(vernice, vert, 0, side * .14, BLOCK * 2, .07, Y if concrete else W, .9); put(vernice, vert, 0, side * (STREET - .5), BLOCK * 2, .06, W, .75)
            for lane in (2.2, 4.3): [put(vernice, vert, (k - 7) * 3, side * lane, 1.2, .06, W, .85) for k in range(15)]
            for end in (-1, 1):
                for k in range(19): put(vernice, vert, end * (BLOCK - 1), side * (.5 + k * .34), 1.2, .17, W, .9)
                put(vernice, vert, end * (BLOCK - 1.85), side * 3.7, .2, STREET - 1.3, W, .9)
                if (side > 0) == (end > 0):
                    for lane in (1.2, 3.25, 5.4):  # frecce verso l'incrocio
                        a, c = end * (BLOCK - 4), side * lane; put(vernice, vert, a, c, .9, .08, W, .75); tip = [(a + end * .45, c - .2), (a + end * .45, c + .2), (a + end * .95, c)]; tip = [(T/2 + q, p) if vert else (p, T/2 + q) for p, q in tip]
                        vernice.poly(tip, W, .75)
            for lane in (1.2, 3.25, 5.4):  # le corsie si scuriscono dove passano le ruote
                for wheel in (-.3, .3):
                    at = -BLOCK
                    while at < BLOCK: l = rnd.uniform(3, 11); put(sporco, vert, at + l / 2, side * (lane + wheel), l, .24, 0, rnd.uniform(.05, .22)); at += l
    if concrete:
        for k in range(16):  # piazzole di carico
            v, a, c = k % 2, rnd.uniform(-18, 18), rnd.choice((-1, 1)) * rnd.uniform(4.6, 5.2)
            for q in (-1, 1): put(vernice, v, a, c + q * .75, 3.4, .1, Y, .9); put(vernice, v, a + q * 1.7, c, .1, 1.6, Y, .9)
            for q in range(5): put(vernice, v, a - 1.3 + q * .6, c, .08, 1.4, Y, .6)
    for k in range(70):
        a, c, v = road(); l, w = rnd.uniform(.6, 4), rnd.uniform(.5, 1.6); put(vernice, v, a, c, l, w, PATCH, rnd.uniform(.35, 1))
        for q in (-1, 1): put(sporco, v, a, c + q * w / 2, l, .035, 1, .8); put(sporco, v, a + q * l / 2, c, .035, w, 1, .8)
    for k in range(26): a, c, v = road(); put(vernice, v, a, c, rnd.uniform(8, 24), .28, PATCH, rnd.uniform(.5, 1))  # scavi richiusi
    for k in range(150): sporco.crack(U(), U(), rnd.uniform(.03, .055), 1, rnd.uniform(.6, 1), rnd.randint(7, 18), .42)
    for k in range(16):  # pelle di coccodrillo dove l'asfalto cede
        a, c, v = road(); x, y = (T/2 + c, a) if v else (a, T/2 + c); [sporco.crack(x + rnd.gauss(0, .6), y + rnd.gauss(0, .6), .022, 1, .8, 6, .2, None, .6) for _ in range(14)]
    for k in range(46): a, c, v = road(); r = rnd.uniform(.12, .2) + rnd.random() ** 3 * .75; x, y = (T/2 + c, a) if v else (a, T/2 + c); terra.disc(x, y, r, 2, 1, .4, .3); sporco.disc(x, y, r * 2.2, 2, .5, 1, .3); [sporco.crack(x, y, .03, 1, .7, 5, .2) for _ in range(4)]
    for k in range(34):  # frenate
        a, c, v = road(); l, b = rnd.uniform(3, 9), rnd.uniform(-.8, .8); pts = [(a + l * t / 9, c + b * (t / 9) ** 2) for t in range(10)]
        for q in (-.24, .24): sporco.line([(T/2 + d + q, p) if v else (p, T/2 + d + q) for p, d in pts], .1, 0, rnd.uniform(.25, .6))
    for k in range(420): a, c, v = road(); x, y = (T/2 + c, a) if v else (a, T/2 + c); sporco.disc(x, y, rnd.uniform(.05, .16), 0, rnd.uniform(.3, .8), .6, .25, 9)
    for k in range(46 if concrete else 30): sporco.disc(U(), U(), rnd.uniform(.6, 2.2), 0, rnd.uniform(.2, .6), .9, .25)
    for k in range(9): x, y = U(), U(); [sporco.disc(x + rnd.gauss(0, 1.2), y + rnd.gauss(0, 1.2), rnd.uniform(.7, 2.4), 0, rnd.uniform(.12, .35), 1, .2) for _ in range(9)]  # incendi
    for k in range(60): sporco.disc(U(), U(), rnd.uniform(1, 5), 2, rnd.uniform(.08, .35), 1, .2)
    for k in range(9):  # solchi di ruote nel cortile
        x, y, h = rnd.uniform(-16, 16), rnd.uniform(-16, 16), rnd.uniform(0, math.tau); pts = []
        for _ in range(26): pts.append((x, y)); h += rnd.gauss(0, .09); x = max(-20, min(20, x + math.cos(h) * .9)); y = max(-20, min(20, y + math.sin(h) * .9))
        for q in (-.27, .27): terra.line([(p[0] + q * math.sin(h), p[1] - q * math.cos(h)) for p in pts], .17, 0, .7)
    tufts = []
    for k in range(40 if concrete else 95):
        x, y, r = rnd.uniform(-20, 20), rnd.uniform(-20, 20), rnd.uniform(.5, 2.6); terra.disc(x, y, r, 1, rnd.uniform(.4, .9), 1, .3); tufts += [(x + rnd.gauss(0, r * .45), y + rnd.gauss(0, r * .45)) for _ in range(int(r * 34))]
    return [s.immagine(n, px, tmp) for s, n in ((sporco, 'sporco'), (vernice, 'vernice'), (terra, 'terra'))] + [tufts]

def sporca(r, c, m1, amount=1.):
    """Olio, crepe e polvere: gli stessi per ogni superficie."""
    dark, crack, dust = leggi(r, m1); n = r.noise(260, 4, seed=8); c = r.mix(r.math('MULTIPLY', dust, r.step(n, .2, .8, .3 * amount, .8 * amount)), c, (.225, .195, .15)); c = r.mix(r.math('MULTIPLY', dark, r.step(n, .15, .8, 1., .55), True), c, (.020, .018, .016))
    return r.mix(r.step(crack, .12, .75), c, (.012, .011, .010)), crack, dark

def maschera(r, soil, rough, grain): v = r.node('ShaderNodeCombineColor'); r.put(soil, v.inputs[0]); r.put(rough, v.inputs[1]); r.put(grain, v.inputs[2]); o = r.node('ShaderNodeOutputAOV', aov_name='maschera'); r.link(v.outputs[0], o.inputs['Color'])

def strada(concrete, m1, m2, m3):
    m, r = mat('strada'); white, yellow, patch = leggi(r, m2); _, _, hole = leggi(r, m3); big, mid, fine = r.noise(9, 6, seed=1), r.noise(70, 5, seed=2), r.noise(420, 3, .7, seed=3)
    if concrete: c = r.mix(isola(r), (.150, .143, .128), (.245, .235, .212)); c = r.mix(r.math('MULTIPLY', r.step(big, .4, .7), .45), c, (.120, .112, .098)); c = r.mix(r.math('MULTIPLY', patch, .6), c, (.10, .098, .092))
    else: c = r.mix(r.step(big, .3, .7), (.060, .058, .055), (.108, .104, .097)); c = r.mix(r.math('MULTIPLY', patch, .85), c, (.034, .033, .032))
    c = r.mix(r.math('MULTIPLY', r.step(fine, .45, .75), .35), c, (.17, .163, .15)); c = r.mix(r.math('MULTIPLY', r.step(mid, .5, .8), .4), c, (.035, .033, .030))
    worn = r.math('ADD', r.math('MULTIPLY', mid, .55), r.math('ADD', r.math('MULTIPLY', fine, .3), r.math('MULTIPLY', big, .15)))
    for ch, tone in ((white, (.52, .51, .47)), (yellow, (.50, .34, .055))): c = r.mix(r.math('MULTIPLY', ch, r.step(worn, .43, .60, 1., .0)), c, tone)
    d = r.math('MAXIMUM', r.math('ABSOLUTE', r.x), r.math('ABSOLUTE', r.y)); edge = r.math('MULTIPLY', r.step(r.math('ADD', d, r.math('MULTIPLY', mid, 1.6)), BLOCK + .5, BLOCK + 2.1, 1., 0.), .75); c = r.mix(edge, c, (.150, .128, .098))
    c, crack, dark = sporca(r, c, m1); c = r.mix(r.step(hole, .12, .3), c, (.20, .185, .16)); c = r.mix(r.step(hole, .4, .7), c, r.mix(r.step(fine, .4, .65), (.045, .040, .034), (.16, .145, .12)))
    h = r.math('ADD', r.math('MULTIPLY', fine, .25), r.math('MULTIPLY', mid, .2)); h = r.math('SUBTRACT', r.math('ADD', h, r.math('MULTIPLY', patch, .25)), r.math('ADD', r.math('MULTIPLY', hole, 2.6), r.math('MULTIPLY', crack, .9)))
    rough = r.math('SUBTRACT', r.step(mid, .3, .7, .80, .94), r.math('MULTIPLY', dark, .35)); r.surface(c, rough, h, 1, .05); maschera(r, r.math('MAXIMUM', r.math('MULTIPLY', edge, .7), hole), rough, .55 if concrete else .9); return m

def cortile(concrete, m1, m3):
    m, r = mat('cortile'); rut, grass, _ = leggi(r, m3); big, mid, fine = r.noise(12, 6, seed=21), r.noise(90, 6, .6, seed=22), r.noise(420, 3, .7, seed=23)
    a, b, g = ((.088, .078, .064), (.165, .150, .125), (.21, .20, .18)) if concrete else ((.110, .080, .050), (.205, .162, .108), (.24, .21, .17))
    c = r.mix(r.step(big, .3, .7), a, b); c = r.mix(r.math('MULTIPLY', r.step(mid, .52, .7), .65), c, g); c = r.mix(r.math('MULTIPLY', r.step(fine, .5, .75), .4), c, tuple(q * .45 for q in a)); c = r.mix(r.math('MULTIPLY', rut, .75), c, tuple(q * .55 for q in a))
    green = r.math('MULTIPLY', r.step(r.math('ADD', r.math('MULTIPLY', grass, .7), r.math('MULTIPLY', r.noise(130, 7, .75, seed=24), 1.1)), .70, 1.05), .8); c = r.mix(green, c, r.mix(r.step(fine, .3, .7), (.045, .048, .020), (.150, .138, .065)))
    c, _, _ = sporca(r, c, m1, .6); r.surface(c, .96, r.math('SUBTRACT', r.math('ADD', r.math('MULTIPLY', mid, .9), r.math('MULTIPLY', fine, .3)), r.math('MULTIPLY', rut, .8)), 1, .10); maschera(r, 1., .96, 1.); return m

def lastra(name, a, b, m1, grain=.45, dirt=.9):
    m, r = mat(name); mid, fine = r.noise(80, 5, seed=len(name)), r.noise(420, 3, .7, seed=31); c = r.mix(isola(r), a, b); c = r.mix(r.math('MULTIPLY', r.step(mid, .45, .72), .4), c, tuple(q * .5 for q in a)); c = r.mix(r.math('MULTIPLY', r.step(fine, .5, .75), .3), c, tuple(min(1, q * 1.5) for q in b))
    c, crack, _ = sporca(r, c, m1, dirt); r.surface(c, .88, r.math('SUBTRACT', r.math('MULTIPLY', fine, .3), crack), 1, .03); maschera(r, r.math('MULTIPLY', r.step(mid, .5, .7), .35), .88, grain); return m

def semplice(name, a, b, rough=.9, soil=0., grain=0.):
    m, r = mat(name); r.surface(r.mix(isola(r), a, b), rough); maschera(r, soil, rough, grain); return m

def terreno(kind, out, px):
    concrete = kind == 'industria'; bpy.ops.wm.read_factory_settings(use_empty=True); trame.device(); tmp = bpy.app.tempdir; rnd = random.Random(727 if concrete else 313); m1, m2, m3, tufts = segna(rnd, concrete, tmp, px)
    road, yard = strada(concrete, m1, m2, m3), cortile(concrete, m1, m3); walk, kerb, pad = lastra('marciapiede', (.190, .179, .158), (.250, .238, .213), m1), lastra('cordolo', (.30, .29, .265), (.42, .41, .38), m1), lastra('piazzale', (.200, .190, .170), (.245, .235, .212), m1)
    tar, iron, stone, weed = semplice('catrame', (.012, .011, .010), (.022, .020, .018)), semplice('ghisa', (.050, .046, .042), (.085, .072, .058), .55), semplice('sassi', (.13, .12, .10), (.36, .34, .30), .95, 1., .3), semplice('erba', (.030, .042, .012), (.150, .145, .055), .95, 1.)
    p = Pezzi()
    if concrete:
        n = 34; s = T / n; p.poly([(-T/2, -T/2, -.03), (T/2, -T/2, -.03), (T/2, T/2, -.03), (-T/2, T/2, -.03)], tar)
        for i in range(n):
            for j in range(n):
                x, y = (i + .5) * s - T/2, (j + .5) * s - T/2
                if max(abs(x), abs(y)) > BLOCK - 1.2: p.box((x, y, -.05 + rnd.uniform(-.006, .006)), (s - .035, s - .035, .1), road)
    else: p.poly([(-T/2, -T/2, 0), (T/2, -T/2, 0), (T/2, T/2, 0), (-T/2, T/2, 0)], road)
    q = YARD + .1; p.poly([(-q, -q, .02), (q, -q, .02), (q, q, .02), (-q, q, .02)], yard)
    s = .6; n = round((BLOCK - .1) * 2 / s); s = (BLOCK - .1) * 2 / n
    for i in range(n):
        for j in range(n):
            x, y = (i + .5) * s - BLOCK + .1, (j + .5) * s - BLOCK + .1
            if max(abs(x), abs(y)) < YARD: continue
            if rnd.random() < .02: continue  # una lastra che manca, sotto c'è la terra
            p.box((x, y, .02 + rnd.uniform(-.006, .006)), (s - .022, s - .022, .05), walk, rnd.gauss(0, .006))
    p.poly([(-BLOCK, -BLOCK, .015), (BLOCK, -BLOCK, .015), (BLOCK, BLOCK, .015), (-BLOCK, BLOCK, .015)], yard)
    n = 76; s = BLOCK * 2 / n
    for i in range(n):
        for side in (-1, 1): a = (i + .5) * s - BLOCK; p.box((a, side * (BLOCK - .05), .03 + rnd.uniform(-.004, .004)), (s - .015, .1, .06), kerb); p.box((side * (BLOCK - .05), a, .03 + rnd.uniform(-.004, .004)), (.1, s - .015, .06), kerb)
    for k in range(20 if concrete else 11):  # piazzali di cemento nel cortile
        w, h = rnd.randint(2, 6), rnd.randint(2, 6); x0, y0 = rnd.uniform(-YARD + .3, YARD - w * 1.6 - .3), rnd.uniform(-YARD + .3, YARD - h * 1.6 - .3)
        for i in range(w):
            for j in range(h):
                if rnd.random() > .07: p.box((x0 + (i + .5) * 1.6, y0 + (j + .5) * 1.6, .02 + k * .0004 + rnd.uniform(-.004, .004)), (1.57, 1.57, .03), pad, rnd.gauss(0, .003))
    def onroad(): a, c = rnd.uniform(-21, 21), rnd.uniform(-5.5, 5.5); return (a, T/2 + c) if rnd.random() < .5 else (T/2 + c, a)
    wrap = lambda v: (v + T/2) % T - T/2
    for k in range(16):  # tombini: telaio, disco, nervature
        x, y = map(wrap, onroad()); R = .125; ring = lambda r, z: [(x + r * math.cos(t * math.tau / 24), y + r * math.sin(t * math.tau / 24), z) for t in range(24)]
        p.poly(ring(R * 1.45, .004), tar); p.poly(ring(R * 1.25, .006), iron); p.poly(ring(R * 1.05, .0065), tar); p.poly(ring(R, .008), iron)
        for t in range(-3, 4): u = math.sqrt(max(0, 1 - (t / 4) ** 2)) * R * .9; p.box((x, y + t * R / 4, .011), (u * 2, .009, .006), iron); p.box((x + t * R / 4, y, .011), (.009, u * 2, .006), iron)
    for k in range(36):  # caditoie lungo il cordolo
        a, side, v = rnd.uniform(-21, 21), rnd.choice((-1, 1)), rnd.random() < .5; c = side * (BLOCK + .16); x, y = (c, a) if v else (a, c); w, h = (.2, .42) if v else (.42, .2); p.box((x, y, .001), (w + .05, h + .05, .008), iron); p.box((x, y, .004), (w, h, .006), tar)
        for t in range(7): f = (t - 3) * .06; p.box((x + (0 if v else f), y + (f if v else 0), .008), (w, .022, .006) if v else (.022, h, .006), iron)
    for k in range(9000):  # sassi e calcinacci: tanti nel cortile, qualcuno in strada e lungo i cordoli
        if k < 6500: x, y = rnd.uniform(-YARD, YARD), rnd.uniform(-YARD, YARD)
        elif k < 8200: a, b = rnd.uniform(-BLOCK, BLOCK), rnd.choice((-1, 1)) * (BLOCK + abs(rnd.gauss(0, .35)) + .05); x, y = (a, b) if rnd.random() < .5 else (b, a)
        else: x, y = map(wrap, onroad())
        r = .018 + rnd.random() ** 6 * .13; p.box((x, y, .02), (r * rnd.uniform(.7, 1.5), r, r * .9), stone, rnd.uniform(0, 3), rnd.uniform(.4, .8))
    walkweed = [((a, b) if rnd.random() < .5 else (b, a)) for a, b in ((rnd.uniform(-BLOCK, BLOCK), rnd.choice((-1, 1)) * (BLOCK - rnd.choice((.02, .62, 1.2, 1.8, 2.4)))) for _ in range(900))]
    for x, y in tufts + walkweed:
        if max(abs(x), abs(y)) > BLOCK: continue
        for _ in range(7): t, l = rnd.uniform(0, math.tau), rnd.uniform(.04, .15); w = .014; p.poly([(x - math.sin(t) * w, y + math.cos(t) * w, .06), (x + math.sin(t) * w, y - math.cos(t) * w, .06), (x + math.cos(t) * l, y + math.sin(t) * l, .10)], weed)
    trame.repeat([p.oggetto('terreno')], T, T); v = bpy.context.scene.view_layers[0]; a = v.aovs.add(); a.name = 'maschera'; a.type = 'COLOR'
    got = trame.shoot(T, T, px, reach=.25, samples=16, height=10, eevee=True); two = lambda a: a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, -1).mean((1, 3)); ao = two(got['occlusione']).repeat(2, 0).repeat(2, 1)
    normal = trame.rilievo(got['normali'], got['quota'], T, .8); name = 'terreno-' + kind; assert abs(got['colore'][:, 0] - got['colore'][:, -1]).mean() < .05
    trame.write(os.path.join(out, name + '-colore.webp'), trame.srgb(got['colore'] * (.4 + .6 * ao)), 74); trame.write(os.path.join(out, name + '-normali.webp'), two(normal), 78); trame.write(os.path.join(out, name + '-maschera.webp'), two(got['maschera']), 70)

def grana(out, px):
    """Due metri di sassi veri per lato: normali in R e G, chiaro e scuro in B."""
    S = 1.
    for name, sizes, count in (('asfalto', (.0035, .008), 26000), ('terra', (.002, .026), 9000)):
        bpy.ops.wm.read_factory_settings(use_empty=True); trame.device(); rnd = random.Random(5); base, r = trame.material('fondo', S, S); n = r.noise(9, 8, .68, seed=2); r.surface((.30, .30, .30) if name == 'asfalto' else r.mix(r.step(n, .3, .7), (.25, .25, .25), (.5, .5, .5)), 1., n, 1, .05 if name == 'terra' else .01)
        peb, r = trame.material('sasso', S, S); r.surface(r.mix(isola(r), (.28, .28, .28), (.72, .72, .72)), 1.); p = Pezzi(); p.poly([(-S, -S, 0), (S, -S, 0), (S, S, 0), (-S, S, 0)], base)
        o = p.oggetto('fondo'); q = Pezzi()
        for _ in range(count):
            r0 = sizes[0] + rnd.random() ** (2 if name == 'asfalto' else 7) * (sizes[1] - sizes[0]); x, y, t = rnd.uniform(-S/2, S/2), rnd.uniform(-S/2, S/2), rnd.uniform(0, 6); k = len(q.v); q.first.append(k); q.slot(peb); flat, wide = rnd.uniform(.35, .7), rnd.uniform(.7, 1.3); tilt = (rnd.gauss(0, .18), rnd.gauss(0, .18))
            rings = [(1., 0), (.86, .5), (.5, .87)]
            for a, z in rings:
                for i in range(7): u, v = r0 * a * wide * math.cos(i * math.tau / 7 + t), r0 * a / wide * math.sin(i * math.tau / 7 + t); q.v.append((x + u, y + v, r0 * z * flat + u * tilt[0] + v * tilt[1]))
            q.v.append((x, y, r0 * flat))
            for b in range(2):
                for i in range(7): q.f.append((k + b * 7 + i, k + b * 7 + (i + 1) % 7, k + b * 7 + 7 + (i + 1) % 7, k + b * 7 + 7 + i)); q.m.append(0)
            for i in range(7): q.f.append((k + 14 + i, k + 14 + (i + 1) % 7, k + 21)); q.m.append(0)
        w = q.oggetto('sassi'); w.data.polygons.foreach_set('use_smooth', [True] * len(w.data.polygons)); trame.repeat([w], S, S); got = trame.shoot(S, S, px, reach=.02, samples=48, height=4)
        light = got['colore'][..., 0] * (.25 + .75 * got['occlusione']); light = np.clip(.5 + (light - light.mean()) / light.std() * .17, 0, 1); trame.write(os.path.join(out, f'terreno-grana-{name}.webp'), np.stack([got['normali'][..., 0], got['normali'][..., 1], light], -1), 88)

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]; grana(args[0], int(args[2]) if len(args) > 2 else 1024) if args[1] == 'grana' else terreno(args[1], args[0], int(args[2]) if len(args) > 2 else 4096)
