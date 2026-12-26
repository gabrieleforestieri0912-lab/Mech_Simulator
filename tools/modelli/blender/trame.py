"""Trame ripetibili: un pezzo di mondo modellato davvero, fotografato dritto da Cycles. Escono colore, ruvidezza, normali e occlusione che combaciano ai bordi.

I materiali si fanno con `surface` (scrive colore e ruvidezza in uscite dedicate, senza luce dentro) e il rumore con `Rumore`,
che gira su un toro a quattro dimensioni: ai due bordi del riquadro vale lo stesso. La geometria che sporge da un bordo va
ripetuta dall'altro lato: `repeat`. Coordinate di Blender: riquadro sul piano XY centrato nell'origine, camera dall'alto."""
import bpy, math, os, numpy as np

def device(samples=32):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try: p.compute_device_type = kind; p.get_devices()
        except Exception: continue
        if any(d.type == kind for d in p.devices):
            for d in p.devices: d.use = d.type == kind
            s.cycles.device = 'GPU'; break
    s.cycles.samples = samples; s.cycles.use_denoising = False; s.render.use_persistent_data = True
    if not s.world: s.world = bpy.data.worlds.new('w')

class Rumore:
    """Nodi di un materiale, con il rumore che si ripete ogni `w` x `h` unità di Blender."""
    def __init__(s, material, w, h):
        material.use_nodes = True; s.nt = material.node_tree; s.n, s.l = s.nt.nodes, s.nt.links; s.w, s.h = w, h
        p = s.node('ShaderNodeSeparateXYZ'); s.link(s.node('ShaderNodeNewGeometry').outputs['Position'], p.inputs[0]); s.x, s.y, s.z = p.outputs
    def node(s, kind, **k):
        n = s.n.new(kind)
        for a, v in k.items(): setattr(n, a, v)
        return n
    def link(s, a, b): s.l.new(a, b)
    def put(s, v, sock):
        if hasattr(v, 'links'): s.link(v, sock)
        else: sock.default_value = v
    def math(s, op, a, b=0., clamp=False):
        n = s.node('ShaderNodeMath', operation=op, use_clamp=clamp); s.put(a, n.inputs[0]); s.put(b, n.inputs[1]); return n.outputs[0]
    def noise(s, cells, detail=5, rough=.55, seed=0., stretch=(1, 1), distort=0.):
        """`cells`: quante macchie stanno nel lato più corto del riquadro. `stretch` allunga lungo x o y."""
        k = cells / min(s.w, s.h) / (2 * math.pi); r = (s.w * k / stretch[0], s.h * k / stretch[1]); v = s.node('ShaderNodeCombineXYZ'); t = s.node('ShaderNodeTexNoise', noise_dimensions='4D')
        a, b = s.math('MULTIPLY', s.x, 2 * math.pi / s.w), s.math('MULTIPLY', s.y, 2 * math.pi / s.h)
        for i, (f, q, rr) in enumerate((('COSINE', a, r[0]), ('SINE', a, r[0]), ('COSINE', b, r[1]))): s.link(s.math('ADD', s.math('MULTIPLY', s.math(f, q), rr), seed * 7.3 + i), v.inputs[i])
        s.link(v.outputs[0], t.inputs['Vector']); s.link(s.math('ADD', s.math('MULTIPLY', s.math('SINE', b), r[1]), seed * 3.1), t.inputs['W'])
        t.inputs['Scale'].default_value = 1; t.inputs['Detail'].default_value = detail; t.inputs['Roughness'].default_value = rough; t.inputs['Distortion'].default_value = distort; return t.outputs[0]
    def step(s, v, a, b, lo=0., hi=1.):
        n = s.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); s.put(v, n.inputs[0]); n.inputs[1].default_value = a; n.inputs[2].default_value = b; n.inputs[3].default_value = lo; n.inputs[4].default_value = hi; return n.outputs[0]
    def mix(s, f, a, b, mode='MIX'):
        """Colori: terne lineari o uscite di nodi."""
        n = s.node('ShaderNodeMix', data_type='RGBA', blend_type=mode); s.put(f, n.inputs[0]); s.put((*a, 1) if isinstance(a, tuple) else a, n.inputs[6]); s.put((*b, 1) if isinstance(b, tuple) else b, n.inputs[7]); return n.outputs[2]
    def ao(s, distance): n = s.node('ShaderNodeAmbientOcclusion', samples=8); n.inputs['Distance'].default_value = distance; return n.outputs['AO']
    def surface(s, color, rough=.8, bump=None, strength=.3, distance=.02):
        for name, v in (('colore', color), ('ruvido', rough)):
            o = s.node('ShaderNodeOutputAOV', aov_name=name)
            if name == 'colore': s.put((*v, 1) if isinstance(v, tuple) else v, o.inputs['Color'])
            else: s.put(v, o.inputs['Value'])
        if bump is not None:
            b = s.node('ShaderNodeBump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = distance; s.put(bump, b.inputs['Height']); s.link(b.outputs[0], s.n['Principled BSDF'].inputs['Normal'])
        return s.nt

def material(name, w, h): m = bpy.data.materials.new(name); return m, Rumore(m, w, h)

def repeat(objs, w, h):
    """Copie leggere tutto intorno: chi sporge da un bordo rientra dall'altro, occlusione compresa."""
    for o in list(objs):
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                if i or j: c = o.copy(); c.location = (o.location.x + i * w, o.location.y + j * h, o.location.z); bpy.context.collection.objects.link(c)

def rilievo(normali, quota, w, strength=1., soft=1):
    """Aggiunge alle normali i gradini fra un pezzo e l'altro: visti dritti dall'alto hanno i fianchi in piedi, e la foto non li vede."""
    z = quota
    for _ in range(soft): z = sum(np.roll(np.roll(z, i, 0), j, 1) * (2 - abs(i)) * (2 - abs(j)) for i in (-1, 0, 1) for j in (-1, 0, 1)) / 16
    k = strength * z.shape[1] / w / 2; n = normali * 2 - 1; n[..., 0] -= (np.roll(z, -1, 1) - np.roll(z, 1, 1)) * k; n[..., 1] -= (np.roll(z, 1, 0) - np.roll(z, -1, 0)) * k
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5

def shoot(w, h, px, reach=.6, samples=32, height=50, tmp=None, eevee=False):
    """Fotografa il riquadro w x h: `px` pixel sul lato largo. Rende colore (lineare), ruvidezza, normali (0-1, verso l'alto = verde), occlusione e quota, riga 0 in alto."""
    import OpenImageIO as oiio
    device(samples); s = bpy.context.scene; v = s.view_layers[0]
    if eevee: s.render.engine = 'BLENDER_EEVEE'; s.eevee.taa_render_samples = samples; v.eevee.ambient_occlusion_distance = reach; s.eevee.use_shadows = False
    v.use_pass_normal = True; v.use_pass_ambient_occlusion = True; v.use_pass_z = True; s.world.light_settings.distance = reach
    have = {a.name for a in v.aovs}; have0 = {'colore', 'ruvido'}  # le altre uscite a colori che chi chiama ha aggiunto escono con il loro nome
    for n, t in (('colore', 'COLOR'), ('ruvido', 'VALUE')):
        if n not in have: a = v.aovs.add(); a.name = n; a.type = t
    c = bpy.data.cameras.new('foto'); c.type = 'ORTHO'; c.ortho_scale = max(w, h); c.clip_end = height * 3; o = bpy.data.objects.new('foto', c); o.location = (0, 0, height); s.collection.objects.link(o); s.camera = o
    r = s.render; r.resolution_x, r.resolution_y = (px, round(px * h / w)) if w >= h else (round(px * w / h), px); r.resolution_percentage = 100; r.filter_size = 1.0
    r.image_settings.media_type = 'MULTI_LAYER_IMAGE'; r.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; r.image_settings.color_depth = '16'
    path = os.path.join(tmp or bpy.app.tempdir, 'foto.exr'); r.filepath = path; r.use_file_extension = False; bpy.ops.render.render(write_still=True)
    f = oiio.ImageInput.open(path); names, d, part = [], [], 0
    while f.seek_subimage(part, 0): q = f.spec(); names += q.channelnames; d.append(np.asarray(f.read_image('float')).reshape(q.height, q.width, -1)); part += 1  # Blender scrive una parte per ogni passata
    f.close(); d = np.concatenate(d, -1)
    def get(*keys):
        for k in keys:
            i = [j for j, q in enumerate(names) if ('.' + k + '.') in q]
            if i: return d[..., i], [names[j].rsplit('.', 1)[1] for j in i]
        raise KeyError((keys, names))
    def order(a, ch, want): return a[..., [ch.index(q) for q in want]]
    normal = order(*get('Normal'), 'XYZ'); normal /= np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 1e-4)
    return {'colore': order(*get('colore'), 'RGB'), 'ruvido': get('ruvido')[0][..., 0], 'normali': normal * .5 + .5, 'occlusione': get('AO', 'Ambient Occlusion')[0][..., 0], 'quota': height - get('Depth', 'Z')[0][..., 0]} | {a.name: order(*get(a.name), 'RGB') for a in v.aovs if a.name not in have0}

def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)

def write(path, a, quality=86):
    """a: riga 0 in alto, 0-1, già nello spazio in cui va scritta; un canale solo diventa grigio. Il formato lo dice l'estensione (.webp, .jpg, .png)."""
    if a.ndim == 2: a = np.repeat(a[..., None], 3, -1)
    h, w = a.shape[:2]; im = bpy.data.images.new('t', w, h, alpha=a.shape[2] == 4); im.colorspace_settings.name = 'Non-Color'; q = np.ones((h, w, 4), np.float32); q[..., :a.shape[2]] = np.clip(a, 0, 1)
    im.pixels.foreach_set(q[::-1].ravel()); im.file_format = {'.webp': 'WEBP', '.jpg': 'JPEG', '.png': 'PNG'}[os.path.splitext(path)[1]]; im.filepath_raw = path; im.save(quality=quality); bpy.data.images.remove(im); print('SCRITTO', path, os.path.getsize(path) // 1024, 'KB')

def save(got, out, name, quality=86):
    """Tre file per trama: colore con un filo di occlusione, normali, e ORM (occlusione, ruvidezza, metallo 0)."""
    ao = got['occlusione'][..., None]; write(os.path.join(out, name + '-colore.webp'), srgb(got['colore'] * (.45 + .55 * ao)), quality); write(os.path.join(out, name + '-normali.webp'), got['normali'], 92)
    write(os.path.join(out, name + '-orm.webp'), np.stack([got['occlusione'], got['ruvido'], got['ruvido'] * 0], -1), quality)

if __name__ == '__main__':  # prova: i bordi opposti combaciano
    import tempfile; bpy.ops.wm.read_factory_settings(use_empty=True); m, r = material('prova', 4, 4); n = r.noise(6); r.surface(r.mix(n, (.1, .1, .1), (.5, .4, .3)), r.step(n, .3, .7), n)
    bpy.ops.mesh.primitive_plane_add(size=12); bpy.context.object.data.materials.append(m); g = shoot(4, 4, 256, samples=8, tmp=tempfile.gettempdir()); c = g['colore']
    seam = abs(c[:, 0] - c[:, -1]).mean() + abs(c[0] - c[-1]).mean(); inside = abs(c[:, 1:] - c[:, :-1]).mean() * 2; print('BORDO', seam, 'DENTRO', inside, 'NORMALE', g['normali'].mean((0, 1)), 'AO', g['occlusione'].mean()); assert seam < inside * 3 and c.std() > .01
    write(os.path.join(tempfile.gettempdir(), 'prova.webp'), srgb(c))
