"""Trame dell'hangar, modellate e fotografate da Cycles (vedi `trame.py`): pavimento, pareti, lamiera verniciata, piano delle piattaforme, scheda del banco.
Unità della scena (3,3 m). blender -b --factory-startup -P hangar_trame.py -- <cartella delle trame> [nomi]"""
import bpy, math, os, random, re, sys, tempfile, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import trame
from trame import material, repeat, shoot, srgb, write
TAU = 2 * math.pi

def clean(): bpy.ops.wm.read_factory_settings(use_empty=True)
def solid(verts, faces, at, turn, mat, bevel, seg):
    """Un pezzo con i suoi smussi, senza operatori: con centinaia di viti quelli ci mettono minuti."""
    o = mesh('pezzo', verts, faces, mat); o.location = at; o.rotation_euler = (0, 0, turn)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'
    return o
def prism(ring, z0, z1): n = len(ring); return [(x, y, z) for z in (z0, z1) for x, y in ring], [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
def slab(x, y, w, h, z, thick, mat, bevel=0., seg=2, rot=0.):
    """Lastra con la faccia di sopra a quota z."""
    return solid(*prism([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], -thick, 0), (x, y, z), rot, mat, bevel, seg)
def disc(x, y, r, z, thick, mat, seg=32, bevel=0.): return solid(*prism([(r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg)) for i in range(seg)], -thick, 0), (x, y, z), 0., mat, bevel, 2)
def mesh(name, verts, faces, mat):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o
def tint(r, amount):
    """Ogni lastra di un tono suo."""
    return r.step(r.node('ShaderNodeObjectInfo').outputs['Random'], 0, 1, 1 - amount, 1 + amount)
def times(r, c, f): n = r.node('ShaderNodeVectorMath', operation='SCALE'); r.put(c, n.inputs[0]); r.put(f, n.inputs['Scale']); return n.outputs[0]
def plain(name, color, rough=.7): m, r = material(name, 1, 1); r.surface(color, rough); return m

def lit(got, light=(.3, .55, .78), amount=.5, ao=.6):
    """La luce del capannone è cotta a parte e piatta: il rilievo fine (greche, bordi, bulloni) la prende qui, nel colore."""
    n = got['normali'] * 2 - 1; l = np.array(light) / np.linalg.norm(light); s = np.clip(n @ l, 0, None) / l[2]
    return got['colore'] * (1 - amount + amount * np.clip(s, 0, 1.7))[..., None] * (1 - ao + ao * got['occlusione'])[..., None]

def pavimento(out):
    """Lastre di calcestruzzo lisciato da quattro unità, con i giunti segati, gli ancoraggi, crepe, olio e segni di gomme. Nell'alfa la lucidatura."""
    S = 8; m, r = material('cemento', S, S); big, mid, fine = r.noise(3, 6, .6, 1, distort=.6), r.noise(11, 6, .62, 2, distort=.4), r.noise(150, 3, .6, 3)
    c = r.mix(r.step(big, .32, .7), (.175, .172, .165), (.285, .277, .262)); c = r.mix(r.step(mid, .5, .78, 0, .55), c, (.36, .352, .335)); c = r.mix(r.step(fine, .35, .7, 0, .35), c, (.11, .108, .104))
    swirl = r.noise(26, 4, .7, 9, stretch=(3.2, 1), distort=1.6); c = r.mix(r.step(swirl, .52, .72, 0, .2), c, (.4, .39, .37))
    oil = r.step(r.math('ADD', r.math('MULTIPLY', r.noise(9, 4, .5, 4, distort=1.2), .75), r.math('MULTIPLY', r.noise(2, 2, .5, 5), .25)), .6, .68); c = r.mix(r.math('MULTIPLY', oil, .72), c, (.045, .042, .038))
    vein = r.math('ABSOLUTE', r.math('SUBTRACT', r.noise(4, 7, .68, 6, distort=.8), .5)); crack = r.math('MULTIPLY', r.step(vein, .0008, .0035, 1, 0), r.step(r.noise(3, 2, .5, 7), .5, .58)); c = r.mix(r.math('MULTIPLY', crack, .8), c, (.05, .048, .045))
    rub = r.math('MULTIPLY', r.step(r.noise(5, 5, .6, 8, stretch=(9, 1), distort=.3), .6, .7), r.step(fine, .3, .55)); c = r.mix(r.math('MULTIPLY', rub, .45), c, (.05, .05, .052))
    gloss = r.math('SUBTRACT', r.math('ADD', r.step(big, .3, .7, .45, .8), r.math('MULTIPLY', oil, .25)), r.math('ADD', r.step(mid, .45, .75, 0, .35), r.math('MULTIPLY', crack, .4))); r.surface(times(r, c, tint(r, .07)), gloss, r.math('SUBTRACT', fine, r.math('MULTIPLY', crack, 2)), .25, .004)
    dark = plain('giunto', (.028, .027, .026), .1); steel, q = material('acciaio', S, S); n = q.noise(40, 4); q.surface(q.mix(n, (.09, .085, .08), (.3, .29, .27)), .8, n, .2, .004)
    objs = [slab(0, 0, 9.5, 9.5, -.03, .02, dark)] + [slab(i * 4 - 2, j * 4 - 2, 3.978, 3.978, 0, .05, m, .012) for i in (0, 1) for j in (0, 1)]
    for i in (0, 1):
        for j in (0, 1): x, y = i * 4 - 2, j * 4 - 2; objs += [disc(x, y, .085, .002, .02, steel, 32, .004), disc(x, y, .055, .003, .02, dark, 24), slab(x, y, .1, .02, .006, .01, steel, .003)]
    repeat(objs, S, S); g = shoot(S, S, 2048, reach=.12, samples=12, tmp=tempfile.gettempdir()); a = np.concatenate([srgb(lit(g, amount=.6)), (.35 + .65 * np.clip(g['ruvido'], 0, 1))[..., None]], -1); write(os.path.join(out, 'hangar-pavimento.webp'), a, 84)

def parete(out):
    """Tutta l'altezza della parete, sedici unità per diciassette: zoccolo in cemento, fogli di lamiera grecata con le viti, scossaline, colature, e in alto la fascia di policarbonato."""
    W, H = 16, 17; rnd = random.Random(5); sheet, r = material('lamiera', W, H); y = r.math('ADD', r.y, H / 2)
    a, b, drip = r.noise(4, 5, .6, 1), r.noise(24, 5, .62, 2), r.noise(70, 4, .6, 3, stretch=(1, 14)); seam = r.math('FRACT', r.math('DIVIDE', r.math('SUBTRACT', y, 1.2), 3.25))
    c = r.mix(r.step(a, .35, .68), (.225, .245, .255), (.31, .325, .33)); c = r.mix(r.step(b, .55, .75, 0, .4), c, (.17, .18, .185)); below = r.step(seam, .35, 1)
    c = r.mix(r.math('MULTIPLY', r.math('MULTIPLY', r.step(drip, .52, .72), below), .75), c, (.095, .088, .08)); rust = r.math('MULTIPLY', r.step(r.math('ADD', r.math('MULTIPLY', drip, .6), r.math('MULTIPLY', a, .4)), .57, .66), r.step(seam, .6, 1)); c = r.mix(r.math('MULTIPLY', rust, .7), c, (.13, .055, .024))
    c = r.mix(r.math('MULTIPLY', r.step(y, 1.2, 4.2, .75, 0), r.step(b, .25, .65)), c, (.105, .1, .092)); r.surface(times(r, c, tint(r, .09)), .6)
    conc, q = material('zoccolo', W, H); n, k = q.noise(18, 6, .62, 4), q.noise(90, 4, .6, 5, stretch=(1, 6)); c = q.mix(q.step(n, .3, .7), (.15, .147, .14), (.26, .255, .24)); c = q.mix(q.step(k, .55, .75, 0, .6), c, (.07, .067, .062)); q.surface(c, .8, n, .4, .01)
    trim = plain('scossalina', (.07, .078, .085)); screw = plain('vite', (.33, .33, .32)); pale, p = material('policarbonato', W, H); p.surface(p.mix(p.noise(30, 5, .6, 6, stretch=(1, 8)), (.42, .5, .55), (.8, .88, .92)), .3); objs = []
    objs.append(slab(0, -H / 2 + .6, W, 1.2, .1, .3, conc, .02)); objs.append(slab(0, -H / 2 + 1.23, W, .1, .15, .3, trim, .012))
    for x in range(-8, 8, 4): objs.append(slab(x, -H / 2 + .6, .03, 1.2, .102, .01, trim))
    step, rib = .2, .06
    def corrugated(x0, x1, y0, y1, mat, z=0.):
        xs = []; x = x0
        while x < x1 - 1e-4: xs += [(x, 0), (x + .08, 0), (x + .11, rib), (x + .17, rib)]; x += step
        xs.append((x1, 0)); n = len(xs); v = [(p, y0, z + d) for p, d in xs] + [(p, y1, z + d + .012) for p, d in xs]; return mesh('greca', v, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], mat)
    rows = [1.2 + 3.25 * i for i in range(5)]
    for y0 in rows:
        y1 = min(y0 + 3.25, 17)
        for i in range(10): x = -8 + 1.6 * i; objs.append(corrugated(x, x + 1.6, y0 - H / 2 - .06, y1 - H / 2, sheet, -.004 * (i % 2)))
        for i in range(80):
            for e in (.12, 1.62): objs.append(disc(-8 + .2 * i + .14, y0 + e - H / 2, .013, rib + .012, .012, screw, 6)) if y0 + e < 16.9 else None
    y0 = 14.35 - H / 2; objs.append(slab(0, y0 + .65, W, 1.3, .055, .02, pale)); [objs.append(slab(0, y0 + e, W, .09, .13, .2, trim, .01)) for e in (0, 1.3)]
    for i in range(16): objs.append(slab(-8 + i + .5, y0 + .65, .05, 1.3, .1, .08, trim, .008))
    repeat(objs, W, 1000); g = shoot(W, H, 2176, reach=.25, samples=12, tmp=tempfile.gettempdir()); write(os.path.join(out, 'hangar-parete.webp'), srgb(lit(g, (.45, .5, .74), .75, .7)), 80)

def lamiera(out):
    """Vernice su ferro, quasi bianca: moltiplica il colore di tutto ciò che è di metallo. Graffi, colature, polvere e ruggine dove la vernice è saltata."""
    S = 2; m, r = material('vernice', S, S); a, b, s, d = r.noise(3, 6, .6, 1), r.noise(16, 6, .65, 2, distort=.5), r.noise(50, 4, .65, 3, stretch=(1, 12)), r.noise(60, 3, .7, 4, stretch=(14, 1))
    c = r.mix(r.step(a, .3, .7), (.66, .65, .63), (.95, .95, .94)); c = r.mix(r.step(s, .55, .78, 0, .55), c, (.36, .34, .31)); c = r.mix(r.step(d, .68, .73, 0, .5), c, (1, 1, 1))
    chip = r.step(r.math('ADD', r.math('MULTIPLY', b, .7), r.math('MULTIPLY', a, .3)), .6, .625); c = r.mix(r.math('MULTIPLY', chip, .8), c, (.24, .13, .08)); r.surface(c, .6, chip, .5, -.01)
    repeat([slab(0, 0, S, S, 0, .1, m)], S, S); g = shoot(S, S, 512, samples=16, tmp=tempfile.gettempdir()); write(os.path.join(out, 'hangar-lamiera.webp'), srgb(lit(g)), 84)

def piano(out):
    """Il piano della piattaforma girevole visto da sopra, raggio 1: settori di lamiera imbullonati, canalina grigliata, perno centrale, segnaletica consumata dai piedi dei mech."""
    S = 2.; sheet, r = material('settore', S, S); a, b, f = r.noise(5, 6, .62, 1), r.noise(30, 5, .65, 2, distort=.5), r.noise(140, 3, .65, 3); rad = r.math('SQRT', r.math('ADD', r.math('MULTIPLY', r.x, r.x), r.math('MULTIPLY', r.y, r.y)))
    c = r.mix(r.step(a, .3, .7), (.075, .084, .093), (.135, .147, .157)); c = r.mix(r.step(b, .54, .72, 0, .5), c, (.2, .205, .205)); c = r.mix(r.step(f, .5, .7, 0, .35), c, (.045, .047, .05))
    # Vernice: due cerchi e la croce di centraggio, mangiati dove si cammina.
    ang = r.math('ABSOLUTE', r.math('SINE', r.math('MULTIPLY', r.math('ARCTAN2', r.y, r.x), 2)))
    def ring(at, w): return r.step(r.math('ABSOLUTE', r.math('SUBTRACT', rad, at)), w, w + .002, 1, 0)
    cross = r.math('MULTIPLY', r.math('MULTIPLY', r.step(r.math('MULTIPLY', ang, rad), .012, .016, 1, 0), r.step(rad, .3, .302)), r.step(rad, .8, .802, 1, 0)); keep = r.step(r.math('ADD', r.math('MULTIPLY', b, .6), r.math('MULTIPLY', a, .4)), .44, .54, 1, .06)
    c = r.mix(r.math('MULTIPLY', r.math('MAXIMUM', ring(.845, .006), cross), keep), c, (.5, .48, .42)); c = r.mix(r.math('MULTIPLY', ring(.285, .008), keep), c, (.46, .3, .045))
    worn = r.math('MULTIPLY', r.step(rad, .12, .62, 1, 0), r.step(b, .4, .62)); c = r.mix(r.math('MULTIPLY', worn, .4), c, (.27, .265, .255)); oil = r.step(r.noise(7, 4, .5, 8, distort=1.4), .64, .7); c = r.mix(r.math('MULTIPLY', oil, .7), c, (.022, .021, .02)); r.surface(times(r, c, tint(r, .13)), .5, f, .15, .003)
    dark = plain('fuga', (.012, .013, .014)); bolt = plain('bullone', (.26, .26, .25)); grate = plain('griglia', (.11, .115, .12)); hub, q = material('perno', S, S); n = q.noise(20, 5); q.surface(q.mix(n, (.1, .1, .1), (.26, .255, .245)), .5); disc(0, 0, 1.05, -.02, .02, dark, 128)
    def sector(r0, r1, a0, a1, z, mat, gap=.0035, bevel=.003):
        n = max(3, round((a1 - a0) * r1 / .035)); v = []
        for rr in (r0 + gap, r1 - gap):
            g = gap / rr; v += [(rr * math.cos(a0 + g + (a1 - a0 - 2 * g) * i / n), rr * math.sin(a0 + g + (a1 - a0 - 2 * g) * i / n), z) for i in range(n + 1)]
        v += [(x, y, z - .02) for x, y, _ in v]; k = n + 1; f = [tuple(range(k)) + tuple(range(2 * k - 1, k - 1, -1))]; edge = list(f[0]); f += [(edge[i - 1], edge[i], edge[i] + 2 * k, edge[i - 1] + 2 * k) for i in range(len(edge))]; o = mesh('settore', v, f, mat)
        bpy.context.view_layer.objects.active = o; m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'; return o
    for r0, r1, n, off in ((.17, .43, 6, 0), (.43, .7, 12, .5), (.76, .99, 16, 0)):
        for i in range(n):
            a0, a1 = TAU * (i + off) / n, TAU * (i + 1 + off) / n; sector(r0, r1, a0, a1, 0, sheet)
            for rr in (r0 + .02, r1 - .02):
                for t in (.06, .5, .94): t = a0 + (a1 - a0) * t; disc(rr * math.cos(t), rr * math.sin(t), .0055, .004, .006, bolt, 6)
    for i in range(300): t = TAU * i / 300; slab(.73 * math.cos(t), .73 * math.sin(t), .052, .005, -.002, .01, grate, rot=t)
    disc(0, 0, .165, .004, .02, hub, 96, .004); disc(0, 0, .11, .009, .02, sheet, 96, .003); disc(0, 0, .035, .014, .02, hub, 48, .003); [disc(.138 * math.cos(TAU * i / 12), .138 * math.sin(TAU * i / 12), .008, .01, .01, bolt, 6) for i in range(12)]
    g = shoot(S, S, 2048, reach=.02, samples=10, tmp=tempfile.gettempdir()); write(os.path.join(out, 'hangar-piano.webp'), srgb(lit(g, amount=.7, ao=.75)), 82)

def scheda(out):
    """La scheda del banco di riparazione: vetronite, piste in rilievo, piazzole e nomi dei pezzi. Piste e posti li legge da `src/lib/bench.ts`."""
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../src/lib/bench.ts'), encoding='utf8').read(); num = r'(-?[\d.]+)'
    pieces = [(i, k, float(x), float(y)) for i, k, x, y in re.findall(r"\['(\w+)', '(\w+)', " + num + ', ' + num + r'\]', src)]; nets = re.search(r'export const NETS[^=]*=\s*\[(.*?)\n\]', src, re.S).group(1)
    nets = [[(float(x), float(y)) for x, y in re.findall(r'\[' + num + ', ' + num + r'\]', line)] for line in nets.strip().split('\n')]; assert len(pieces) > 8 and all(len(n) > 1 for n in nets), (pieces, nets)
    W, H = 4.4, 2.8; board, r = material('vetronite', W, H); n = r.noise(60, 4); r.surface(r.mix(n, (.006, .05, .03), (.014, .085, .05)), .4); copper, q = material('rame', W, H); n = q.noise(30, 5); q.surface(q.mix(n, (.42, .2, .06), (.72, .42, .17)), .3)
    thin = plain('pista', (.05, .22, .13)); moat = plain('fosso', (.003, .022, .013)); ink = plain('serigrafia', (.72, .78, .74)); slab(0, 0, W + 1, H + 1, 0, .1, board)
    def line(pts, w, z, mat):
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]): slab((x0 + x1) / 2, (y0 + y1) / 2, math.hypot(x1 - x0, y1 - y0), w, z, z + .01, mat, rot=math.atan2(y1 - y0, x1 - x0))
        for x, y in pts: disc(x, y, w / 2, z + .0006, z + .01, mat, 20)
    rnd = random.Random(4)
    for k in range(70):
        x, y, run = rnd.uniform(-2.1, 1.7), rnd.uniform(-1.3, 1.3), rnd.uniform(.2, .8); j = .14 * rnd.choice((-1, 1)); line([(x, y), (x + run, y), (x + run + .14, y + j)], .014, .004, thin); disc(x, y, .026, .005, .02, copper, 16); disc(x, y, .011, .006, .02, moat, 12)
    for net in nets: line(net, .095, .006, moat); line(net, .06, .012, copper)
    def words(t, x, y, size): cu = bpy.data.curves.new('t', 'FONT'); cu.body = t; cu.size = size; cu.align_x = cu.align_y = 'CENTER'; cu.extrude = .001; o = bpy.data.objects.new('t', cu); o.location = (x, y, .02); bpy.context.collection.objects.link(o); cu.materials.append(ink)
    for i, k, x, y in pieces:
        if k != 'screw': words(i, x, y - (.52 if i == 'U1' else .42 if k == 'chip' else .14 if k == 'trace' else .33), .15)
    for s in (-1, 1): slab(0, s * (H / 2 - .07), W - .13, .014, .02, .01, ink); slab(s * (W / 2 - .07), 0, .014, H - .13, .02, .01, ink)
    words('AEGIS  FCU-3', 1.62, 1.2, .1); g = shoot(W, H, 1536, reach=.05, samples=10, tmp=tempfile.gettempdir()); write(os.path.join(out, 'hangar-scheda.webp'), srgb(lit(g)), 84)

if __name__ == '__main__':
    out, *names = sys.argv[sys.argv.index('--') + 1:]
    for f in (pavimento, parete, lamiera, piano, scheda):
        if not names or f.__name__ in names: clean(); f(os.path.abspath(out))
