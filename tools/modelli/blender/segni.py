"""Segni sulle superfici (crepe, colature, macchie, vernice, crateri): forme piatte in tre canali, fotografate da Cycles in una maschera che i materiali leggono con `leggi`.

Chi esce da un bordo rientra dall'altro. Quantità 0-1 per canale, che si sommano; riquadro w x h centrato nell'origine."""
import bpy, math, os, random, numpy as np
from trame import device

class Segni:
    def __init__(s, w, h, seed=1): s.w, s.h, s.v, s.c, s.f, s.r = w, h, [], [], [], random.Random(seed)
    def poly(s, pts, ch, amounts):
        """Poligono convesso; `amounts`: uno per vertice, o uno solo per tutti."""
        if not hasattr(amounts, '__len__'): amounts = [amounts] * len(pts)
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                if (i or j) and (min(xs) + i * s.w > s.w / 2 or max(xs) + i * s.w < -s.w / 2 or min(ys) + j * s.h > s.h / 2 or max(ys) + j * s.h < -s.h / 2): continue
                n = len(s.v); s.v += [(x + i * s.w, y + j * s.h, 0) for x, y in pts]; s.f.append(tuple(range(n, n + len(pts))))
                for a in amounts: q = [0, 0, 0, 1]; q[ch] = a; s.c.append(q)
    def rect(s, x, y, w, h, ch, a, turn=0): c, n = math.cos(turn), math.sin(turn); s.poly([(x + u * c - v * n, y + u * n + v * c) for u, v in ((-w/2, -h/2), (w/2, -h/2), (w/2, h/2), (-w/2, h/2))], ch, a)
    def disc(s, x, y, r, ch, a, soft=1., rough=0., n=18, flat=1.):
        """`soft` 1: sfuma dal centro; 0: pieno fino al bordo. `rough`: bordo irregolare."""
        k = [r * (1 + rough * s.r.uniform(-1, 1)) for _ in range(n)]; p = lambda i, q: (x + math.cos(i * math.tau / n) * k[i % n] * q, y + math.sin(i * math.tau / n) * k[i % n] * q * flat); q = 1 - soft
        for i in range(n):
            if q > 0: s.poly([(x, y), p(i, q), p(i + 1, q)], ch, a)
            s.poly([p(i, q), p(i, 1), p(i + 1, 1), p(i + 1, q)], ch, [a, 0, 0, a]) if soft else None
    def line(s, pts, width, ch, a, taper=False):
        for i, (p, q) in enumerate(zip(pts, pts[1:])):
            d = math.hypot(q[0] - p[0], q[1] - p[1]) or 1; nx, ny = -(q[1] - p[1]) / d, (q[0] - p[0]) / d; w0, w1 = [(width * (1 - k / (len(pts) - 1) * .8) if taper else width) / 2 for k in (i, i + 1)]
            s.poly([(p[0] + nx * w0, p[1] + ny * w0), (p[0] - nx * w0, p[1] - ny * w0), (q[0] - nx * w1, q[1] - ny * w1), (q[0] + nx * w1, q[1] + ny * w1)], ch, a)
    def streak(s, x, y, w, length, ch, a): s.poly([(x - w/2, y), (x + w/2, y), (x + w * .3, y - length), (x - w * .3, y - length)], ch, [a, a, 0, 0])
    def crack(s, x, y, width, ch, a, steps=10, step=.4, heading=None, fork=.25):
        heading = s.r.uniform(0, math.tau) if heading is None else heading; pts = [(x, y)]
        for k in range(steps):
            heading += s.r.uniform(-.65, .65); x += math.cos(heading) * step * s.r.uniform(.4, 1.3); y += math.sin(heading) * step * s.r.uniform(.4, 1.3); pts.append((x, y))
            if s.r.random() < fork / 2 and steps > 3: s.crack(x, y, width * .6, ch, a, steps // 2, step, heading + s.r.choice((-1, 1)) * s.r.uniform(.5, 1.2), fork)
        s.line(pts, width, ch, a, True)
    def immagine(s, name, px, tmp):
        """Immagine di Blender px sul lato largo, dati e non colore."""
        import OpenImageIO as oiio
        c = bpy.data.scenes.new(name); keep = bpy.context.window.scene if bpy.context.window else None
        if keep: bpy.context.window.scene = c
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); at = me.color_attributes.new('a', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.array(s.c, np.float32).ravel())
        m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; e, t, ad, q = (n.new('ShaderNode' + k) for k in ('Emission', 'BsdfTransparent', 'AddShader', 'VertexColor')); q.layer_name = 'a'
        l.new(q.outputs[0], e.inputs[0]); l.new(e.outputs[0], ad.inputs[0]); l.new(t.outputs[0], ad.inputs[1]); l.new(ad.outputs[0], n['Material Output'].inputs[0]); me.materials.append(m)
        # Ogni poligono a una quota sua: sullo stesso piano i raggi ne perderebbero qualcuno.
        z = np.repeat(np.linspace(0, 3, len(s.f)), [len(f) for f in s.f]); co = np.array(s.v, np.float32); co[:, 2] = z; me.vertices.foreach_set('co', co.ravel())
        c.collection.objects.link(bpy.data.objects.new(name, me)); cam = bpy.data.cameras.new(name); cam.type = 'ORTHO'; cam.ortho_scale = max(s.w, s.h); o = bpy.data.objects.new(name + '-c', cam); o.location = (0, 0, 20); c.collection.objects.link(o); c.camera = o
        c.world = bpy.data.worlds.new(name); c.world.use_nodes = True; c.world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
        c.render.engine = 'CYCLES'; c.cycles.device = bpy.data.scenes[0].cycles.device; c.cycles.samples = 8; c.cycles.use_denoising = False; c.cycles.transparent_max_bounces = 64; c.view_settings.view_transform = 'Raw'
        r = c.render; r.resolution_x, r.resolution_y = (px, round(px * s.h / s.w)) if s.w >= s.h else (round(px * s.w / s.h), px); r.resolution_percentage = 100
        r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '16'; r.use_file_extension = False; r.filepath = os.path.join(tmp, name + '.exr'); bpy.ops.render.render(write_still=True, scene=c.name)
        f = oiio.ImageInput.open(r.filepath); a = np.asarray(f.read_image('float')).reshape(f.spec().height, f.spec().width, -1)[..., :3]; f.close()
        im = bpy.data.images.new(name, a.shape[1], a.shape[0]); im.colorspace_settings.name = 'Non-Color'; q = np.ones((*a.shape[:2], 4), np.float32); q[..., :3] = np.clip(a, 0, 1); im.pixels.foreach_set(q[::-1].ravel()); im.update()
        if keep: bpy.context.window.scene = keep
        bpy.data.scenes.remove(c); print('SEGNI', name, len(s.f), a.mean((0, 1)).round(3)); return im

def leggi(r, image):
    """Le tre uscite della maschera dentro un materiale (`trame.Rumore`)."""
    v = r.node('ShaderNodeCombineXYZ'); r.link(r.math('ADD', r.math('DIVIDE', r.x, r.w), .5), v.inputs[0]); r.link(r.math('ADD', r.math('DIVIDE', r.y, r.h), .5), v.inputs[1])
    t = r.node('ShaderNodeTexImage'); t.image = image; t.extension = 'REPEAT'; r.link(v.outputs[0], t.inputs[0]); q = r.node('ShaderNodeSeparateColor'); r.link(t.outputs[0], q.inputs[0]); return q.outputs[0], q.outputs[1], q.outputs[2]

def isola(r): n = r.node('ShaderNodeAttribute'); n.attribute_name = 'isola'; return n.outputs['Fac']

class Pezzi:
    """Mucchio di facce per materiale, diventa un oggetto solo: migliaia di pezzi in un attimo. Ogni pezzo ha un numero a caso, che i materiali leggono con `isola`."""
    def __init__(s): s.v, s.f, s.m, s.names, s.first = [], [], [], [], []
    def slot(s, mat):
        if mat not in s.names: s.names.append(mat)
        return s.names.index(mat)
    def poly(s, pts, mat): n = len(s.v); s.first.append(n); s.v += pts; s.f.append(tuple(range(n, n + len(pts)))); s.m.append(s.slot(mat))
    def box(s, c, d, mat, turn=0, taper=1.):
        n = len(s.v); s.first.append(n); a, b = math.cos(turn), math.sin(turn)
        for k in (-1, 1):
            for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)): q = taper if k > 0 else 1; x, y = i * d[0] / 2 * q, j * d[1] / 2 * q; s.v.append((c[0] + x * a - y * b, c[1] + x * b + y * a, c[2] + k * d[2] / 2))
        for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): s.f.append(tuple(n + i for i in f)); s.m.append(s.slot(mat))
    def oggetto(s, name):
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); me.polygons.foreach_set('material_index', np.array(s.m, np.int32))
        for m in s.names: me.materials.append(m)
        size = np.diff(s.first + [len(s.v)]); me.attributes.new('isola', 'FLOAT', 'POINT').data.foreach_set('value', np.repeat(np.random.default_rng(3).random(len(size)), size).astype(np.float32)); me.update(); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o
