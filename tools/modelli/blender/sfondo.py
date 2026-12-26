"""Orizzonte delle mappe: la città che continua oltre il campo, la torre televisiva o la centrale, le colline e la terra in mezzo.
Colore nei vertici con l'occlusione; sulle facciate il programma stende la trama delle finestre (1 unità = un modulo), quindi le misure sono intere.
blender -b --factory-startup -P sfondo.py -- <cartella>"""
import bpy, bmesh, math, os, random, sys, numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, vertici
from tempra import C
from base import Pezzo, fbm, smooth, hyperboloid, vault, SUN, TAU

INNER, OUTER, PITCH = 262, 580, 52  # come FieldBackdrop: dall'ultimo isolato vero in poi
DOWNTOWN = {'district': 35, 'industrial': 215}
HEX = lambda h: tuple((v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))
TONES = [HEX(h) for h in ('8f8a7d', '847a68', '7c8179', '8a7c74', '7e7c77', '77797c')]
ROOF, STEEL, RUST, CONC, DARK, RED, WHITE, GLASS = range(6, 14)
PALETTE = dict(enumerate(TONES + [HEX(h) for h in ('4f4b46', '565b5e', '6e4a35', '8d8a84', '3a3c3d', '8c4038', 'b5b2aa', '2b343a')]))

def quad(p, pts, mat): f = p.bm.faces.new([p.bm.verts.new(C(*v)) for v in pts]); f.material_index = mat
def body(p, q, x0, z0, w, d, h, tone, y=0, r=None):
    """Quattro muri e un tetto, niente di più: da trecento metri non si vede altro. Con `r`, qualche volume sul tetto."""
    c = [(x0, z0), (x0 + w, z0), (x0 + w, z0 + d), (x0, z0 + d)]; low, high = ([p.bm.verts.new(C(a, k, b)) for a, b in c] for k in (y, y + h))
    for i in range(4): j = (i + 1) % 4; p.bm.faces.new((low[i], high[i], high[j], low[j])).material_index = tone
    quad(q, [(a, y + h, b) for a, b in reversed(c)], ROOF)
    if r and r.random() < .75: a, k = r.uniform(.25, .7), r.uniform(1, 2.2); body(q, q, x0 + w * a, z0 + d * r.uniform(.2, .6), k * 2, k * 1.4, k, r.choice((tone, CONC, DARK)), y + h)

def block(p, q, r, x, z, w, d, h, tone, shed):
    """Un edificio, in moduli interi: palazzo in linea, a gradoni, a elle o sventrato; bassi, i capannoni a denti di sega."""
    X, Z = x - w // 2, z - d // 2
    if shed and h < 7:
        body(q, q, X, Z, w, d, h, r.choice((CONC, STEEL, RUST))); n = max(2, w // 9)
        for k in range(n):
            a, b = X + w * k / n, X + w * (k + 1) / n; quad(q, [(a, h, Z), (a, h, Z + d), (b, h + 1.6, Z + d), (b, h + 1.6, Z)], ROOF); quad(q, [(b, h, Z), (b, h + 1.6, Z), (b, h + 1.6, Z + d), (b, h, Z + d)], GLASS)
        if r.random() < .3: q.turn((X + 2, 0, Z - 2), (X + 2, r.uniform(9, 17), Z - 2), [(0, .8), (1, .5)], r.choice((CONC, RUST)), 6)
        return
    kind = r.random()
    if kind < .3 and h > 8: a = r.randint(3, 5); body(p, q, X, Z, w, d, h - a * 2, tone); body(p, q, X + 2, Z + 2, w - 5, d - 4, a, tone, h - a * 2); body(p, q, X + 4, Z + 3, max(4, w - 11), max(4, d - 8), a, tone, h - a, r)
    elif kind < .55: body(p, q, X, Z, w, d // 2, h, tone, 0, r); body(p, q, X, Z + d // 2, w // 2, d - d // 2, max(2, int(h * r.uniform(.5, .9))), tone)
    elif kind < .8:
        # Sventrato: ogni campata finisce a un'altezza sua, con qualche solaio scoperto.
        a = X
        while a < X + w:
            b = min(r.randint(4, 8), X + w - a); g = max(2, round(h * r.uniform(.45, 1))); body(p, q, a, Z, b, d, g, tone)
            if g < h - 1: quad(q, [(a, g + 1, Z), (a, g + 1, Z + d * .4), (a + b, g + 1.3, Z + d * .4), (a + b, g + 1.3, Z)], CONC); body(q, q, a, Z, .5, d * .4, r.uniform(1.5, 3), CONC, g)
            a += b
    else: body(p, q, X, Z, w, d, h, tone, 0, r)

def city(name):
    """Stesse posizioni di sempre: griglia di 52 unità, più fitta e alta verso il centro."""
    place, r = random.Random(61 if name == 'district' else 88), random.Random(name); p, q = Pezzo('facciate-' + name), Pezzo('altro-' + name); [k.bm.loops.layers.float_color.new('Col') for k in (p, q)]; mid = math.radians(DOWNTOWN[name])
    for gx in range(-OUTER, OUTER + 1, PITCH):
        for gz in range(-OUTER, OUTER + 1, PITCH):
            x, z = gx + (place.random() - .5) * 20, gz + (place.random() - .5) * 20; rad = math.hypot(x, z)
            if max(abs(x), abs(z)) < INNER + 8 or rad > OUTER or place.random() < .14: continue
            a = math.atan2(x, z) - mid; off = abs(math.atan2(math.sin(a), math.cos(a))); tall = max(0, 1 - off / .75) * min(1, (rad - INNER) / 90); low = name == 'industrial' and tall < .2
            h = 3 + place.random() * 3 if low else 4 + place.random() * 7 + tall * tall * (10 + place.random() * 30); block(p, q, r, round(x), round(z), round(14 + place.random() * 16), round(12 + place.random() * 14), round(h), int(place.random() * 6), low)
    return q

def tv_tower(p):
    p.turn((0, 0, 0), (0, 118, 0), [(0, 13), (.03, 9), (.12, 6.6), (.4, 4.6), (1, 3.1)], CONC, 12)
    for k in range(6): a = TAU * k / 6; p.rings([[(math.cos(a + s * w) * r0, y, math.sin(a + s * w) * r0) for s, r0 in ((-1, r1), (1, r1), (1, r2), (-1, r2))] for y, w, r1, r2 in ((0, .09, 6, 19), (16, .1, 5, 7.4))], CONC)
    p.turn((0, 114, 0), (0, 133, 0), [(0, 3.5), (.18, 11), (.24, 13), (.3, 13.2), (.31, 12.4), (.44, 12.6), (.45, 13.4), (.5, 13.4), (.52, 11), (.66, 10.4), (.67, 11), (.72, 10.8), (.9, 5), (1, 3)], WHITE, 16); p.turn((0, 120.1, 0), (0, 122.2, 0), [(0, 12.75), (1, 12.9)], GLASS, 16); p.turn((0, 124.2, 0), (0, 126.4, 0), [(0, 11.2), (1, 10.7)], GLASS, 16)
    for k in range(3): p.turn((0, 134 + k * 3.4, 0), (0, 134.8 + k * 3.4, 0), [(0, 3.4 - k * .3), (1, 3.4 - k * .3)], DARK, 10)
    p.cyl((0, 132, 0), (0, 151, 0), 1.9, CONC, 12)
    for k in range(5): y = 150 + k * 6; p.turn((0, y, 0), (0, y + 6, 0), [(0, 1.3 - k * .2), (1, 1.2 - k * .2)], RED if k % 2 == 0 else WHITE, 6)
    p.rod((0, 180, 0), (0, 186, 0), .3, RED, 5); p.box((0, 2.4, 0), (44, 4.8, 30), CONC); p.box((0, 5, 0), (45, .5, 31), ROOF)

def power_station(p):
    for x, z in ((0, 0), (58, 16), (20, 60)): hyperboloid(p, x, z, 78, 19, 1, CONC, 12)
    for k in (0, 1):
        z = k * 24; p.turn((-44, 0, z), (-44, 98, z), [(0, 4), (.6, 2.9), (1, 2.5), (1, 1.9), (.9, 1.8)], CONC, 10)
        for i, y in enumerate((70, 78, 86, 94)): p.turn((-44, y, z), (-44, y + 4, z), [(0, 2.95 - i * .1), (1, 2.9 - i * .1)], RED if i % 2 else WHITE, 10)
        for y in (40, 66): p.turn((-44, y, z), (-44, y + .6, z), [(0, 4.4), (1, 4.4)], STEEL, 10)
    p.box((-40, 15, -30), (38, 30, 26), STEEL); p.box((-40, 31, -30), (39, 1.4, 27), ROOF); p.box((-34, 36, -30), (18, 9, 16), RUST)
    for y in (7, 14, 21, 27): p.box((-40, y, -30), (38.4, 1.4, 26.4), DARK if y != 27 else GLASS)
    p.box((-4, 8, -32), (34, 16, 20), CONC); vault(p, -4, -42.4, -21.6, 17.4, 16.4, 4, ROOF, 8); p.rings([[(x, y + a, -34 + b) for a, b in ((0, 0), (0, 4), (3.4, 4), (3.4, 0))] for x, y in ((-60, 29), (-118, 1))], RUST)
    for k in range(4): x = -72 - k * 11; p.box((x, (28 + (x + 60) * .48) / 2, -32), (.8, 28 + (x + 60) * .48, 3), STEEL)
    for k in range(3): p.turn((-120 - k * 4, 0, -14 + k * 22), (-120 - k * 4, 9, -14 + k * 22), [(0, 17), (.5, 8), (1, .5)], DARK, 10)
    for k in range(3): x = -70 - k * 40; p.box((x, 17, 53), (.7, 34, .7), STEEL); p.box((x, 17, 59), (.7, 34, .7), STEEL); [p.box((x, y, 56), (.6, .9, 24), STEEL) for y in (28, 33)]

def landmark(q, fn, x, z, k): n = Pezzo('n'); fn(n); print('SIMBOLO', fn.__name__, sum(len(f.verts) - 2 for f in n.bm.faces), 'su', sum(len(f.verts) - 2 for f in q.bm.faces)); n.put(x, z, 0, k); me = bpy.data.meshes.new('n'); n.bm.to_mesh(me); q.bm.from_mesh(me); tempra.parts.pop('n')

def skin(name, rs, n, colour, height):
    """Superficie ad anelli attorno al campo: una quota e un colore per ogni punto."""
    a = np.arange(n) / n * TAU; x, z = np.outer(rs, np.cos(a)), np.outer(rs, np.sin(a)); h = height(x, z); i = np.arange(len(rs) * n).reshape(len(rs), n); f = np.stack([i[:-1], i[1:], np.roll(i, -1, 1)[1:], np.roll(i, -1, 1)[:-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name); me.from_pydata(np.stack([x, -z, h], -1).reshape(-1, 3).tolist(), [], f.tolist()); me.update()
    if me.polygons[0].normal.z < 0: me.flip_normals()
    me.shade_smooth(); nn = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', nn); nn = nn.reshape(-1, 3); up, lit = nn[:, 2].reshape(x.shape), np.clip(nn @ np.array(C(*SUN)), 0, 1).reshape(x.shape); c = colour(x, z, h, up, lit); col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); q = np.ones((x.size, 4), np.float32); q[:, :3] = np.clip(c.reshape(-1, 3), 0, 1); col.data.foreach_set('color', q.ravel()); me.color_attributes.active_color = col
    me.materials.append(bpy.data.materials.get('painted')); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o

mix = lambda f, a, b: np.array(a) * (1 - f[..., None]) + np.array(b) * f[..., None]
def hills():
    rs = [640, 660, 678, 694, 708, 722, 735, 748, 762, 776, 792, 812, 836]
    def h(x, z): r = np.hypot(x, z); e = smooth(r, 645, 755) * (1 - smooth(r, 775, 840)); return e * (14 + 118 * fbm(x / 120 + 5, z / 120 + 9, 6, 19, .7)) - 3
    def c(x, z, y, up, lit):
        n = fbm(x / 40, z / 40, 5, 4, 0.); q = mix(smooth(n, .4, .6), (.17, .165, .085), (.10, .115, .055)); q = mix(smooth(up, .93, .8), q, (.24, .225, .20)); return q * (.32 + .75 * lit)[..., None]
    return skin('colline', rs, 104, c, h)
def soil():
    def c(x, z, y, up, lit): n, m = fbm(x / 34, z / 34, 5, 6, 0.), fbm(x / 11, z / 11, 3, 7, 0.); return mix(smooth(m, .4, .6), mix(smooth(n, .4, .6), (.105, .092, .072), (.135, .125, .075)), (.085, .082, .078))
    return skin('terra', [1, 120, 200, 236, 262, 290, 320, 352, 388, 430, 480, 540, 600, 670, 760, 850], 56, c, lambda x, z: x * 0)

if __name__ == '__main__':
    out = sys.argv[sys.argv.index('--') + 1]; bpy.ops.wm.read_factory_settings(use_empty=True); tempra.EDGES = True; tempra.parts.clear()
    landmark(city('district'), tv_tower, -230, 300, .34); landmark(city('industrial'), power_station, -300, 270, .4)
    for p in tempra.parts.values(): bmesh.ops.delete(p.bm, geom=[f for f in p.bm.faces if all(v.co.z < .02 for v in f.verts)], context='FACES')  # il lato a terra non si vede
    objs = vertici.build(tempra.parts, None, vertici.painter(PALETTE, .55, 1), reach=7); objs += [hills(), soil()]
    for o in objs[-2:]: print('TRI', o.name, len(o.data.polygons) * 2)
    vertici.export(objs, os.path.join(out, 'sfondo.glb'))
