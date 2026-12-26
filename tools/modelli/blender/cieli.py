"""Cieli del simulatore: aria fisica e nuvole volumetriche, resi da Cycles in un panorama. Solo la volta (da -4 a 90 gradi): sotto c'è sempre il terreno.
Il sole non è disegnato: sta dove punta la luce del programma (`SUN_DIRECTION`), e le nuvole ne sono illuminate.
blender -b --factory-startup -P cieli.py -- <cartella> <sereno|torbido|pioggia|fumo> [larghezza] [campioni]"""
import bpy, math, os, sys, numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import trame

SUN = Vector((18, -24, 34)).normalized()  # coordinate di Blender
LOW = -4
# aria: polveri, nuvole [quota bassa, alta (centinaia di metri), soglia, densità, grandezza], forza del sole, tinta della foschia e quanto sale
CIELI = {
    'sereno': dict(dust=2.6, deck=[(16, 25, .53, .7, 25, 3), (70, 74, .52, .03, 46, 8)], sun=9., sky=1., haze=(.82, .88, .92), rise=7, white=97, seed=3),
    'torbido': dict(dust=5., deck=[(18, 25, .55, .5, 28, 11), (70, 75, .44, .05, 50, 5)], sun=8., sky=1., haze=(.95, .87, .73), rise=17, white=91, seed=17),
    'pioggia': dict(dust=0, deck=[(8, 14, .43, .55, 17, 23)], sun=0., sky=1., haze=(.68, .74, .78), rise=6, white=150, seed=29, contrast=1.9),
}

def cloud(low, high, threshold, density, size, seed):
    """Strato di nuvole: rumore a tre dimensioni, base piatta e cima a bozzi."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=420, depth=high - low, location=(0, 0, (high + low) / 2)); o = bpy.context.object
    m = bpy.data.materials.new('nuvole'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    def N(t, **k):
        x = n.new(t)
        for a, v in k.items(): setattr(x, a, v)
        return x
    def math_(op, a, b):
        x = N('ShaderNodeMath', operation=op)
        for i, v in enumerate((a, b)):
            if hasattr(v, 'links'): l.new(v, x.inputs[i])
            else: x.inputs[i].default_value = v
        return x.outputs[0]
    def ramp(v, a, b, lo=0., hi=1.):
        x = N('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); l.new(v, x.inputs[0])
        for i, q in enumerate((a, b, lo, hi)): x.inputs[i + 1].default_value = q
        return x.outputs[0]
    pos = N('ShaderNodeNewGeometry').outputs['Position']; sep = N('ShaderNodeSeparateXYZ'); l.new(pos, sep.inputs[0])
    def noise(scale, detail, rough, off):
        mp = N('ShaderNodeMapping'); l.new(pos, mp.inputs[0]); mp.inputs['Location'].default_value = (seed * 13.1 + off, seed * 7.7, off * 3.3); mp.inputs['Scale'].default_value = (scale, scale * .8, scale)
        t = N('ShaderNodeTexNoise'); l.new(mp.outputs[0], t.inputs['Vector']); t.inputs['Scale'].default_value = 1; t.inputs['Detail'].default_value = detail; t.inputs['Roughness'].default_value = rough; return t.outputs[0]
    shape = math_('ADD', math_('MULTIPLY', noise(1 / size, 12, .6, 0), .72), math_('MULTIPLY', noise(1 / (size * 5), 2, .5, 40), .28))
    h = math_('DIVIDE', math_('SUBTRACT', sep.outputs[2], low), high - low)
    # Più si sale, più la nuvola si restringe; sotto è quasi piatta.
    cut = math_('ADD', threshold, math_('MULTIPLY', ramp(h, .15, 1.), .13)); body = ramp(math_('SUBTRACT', shape, cut), 0., .035)
    d = math_('MULTIPLY', math_('MULTIPLY', body, ramp(h, 0., .12)), density)
    v = N('ShaderNodeVolumePrincipled'); v.inputs['Color'].default_value = (.98, .985, .99, 1); v.inputs['Anisotropy'].default_value = .45; l.new(d, v.inputs['Density']); o_ = N('ShaderNodeOutputMaterial'); l.new(v.outputs[0], o_.inputs['Volume']); o.data.materials.append(m)

def render(name, out, width, samples):
    k = CIELI[name]; bpy.ops.wm.read_factory_settings(use_empty=True); trame.device(samples); s = bpy.context.scene; s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'; s.cycles.denoising_use_gpu = True
    s.cycles.volume_bounces = 4; s.cycles.max_bounces = 5; s.cycles.volume_max_steps = 160; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .03
    w = s.world; w.use_nodes = True; t = w.node_tree.nodes.new('ShaderNodeTexSky'); t.sun_disc = False; t.sun_elevation = math.asin(SUN.z); t.sun_rotation = math.atan2(SUN.x, SUN.y); t.aerosol_density = k['dust']; 
    if k['dust']: w.node_tree.links.new(t.outputs[0], w.node_tree.nodes['Background'].inputs[0])
    else: w.node_tree.nodes['Background'].inputs[0].default_value = (8.2, 8.9, 9.6, 1)  # coperto: sopra le nuvole basse c'è solo una coltre grigia
    w.node_tree.nodes['Background'].inputs[1].default_value = .1 * k['sky']
    lamp = bpy.data.lights.new('sole', 'SUN'); lamp.energy = k['sun']; lamp.angle = .02; lamp.color = (1, .95, .87); o = bpy.data.objects.new('sole', lamp); o.rotation_euler = SUN.to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(o)
    for deck in k['deck']: cloud(*deck)
    c = bpy.data.cameras.new('c'); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; c.latitude_min = math.radians(LOW); c.latitude_max = math.pi / 2; c.clip_end = 5000; o = bpy.data.objects.new('c', c); o.rotation_euler = (math.pi / 2, 0, 0); s.collection.objects.link(o); s.camera = o
    r = s.render; r.resolution_x, r.resolution_y = width, round(width * (90 - LOW) / 360 / 16) * 16; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '16'; r.filepath = path = os.path.join(bpy.app.tempdir, name + '.exr'); bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path); a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(im.size[1], im.size[0], 4)[::-1, :, :3].copy(); print('LUCE', name, np.percentile(a, [5, 50, 95, 99.5]).round(3), a.mean((0, 1)).round(3)); return finish(a, k, name, out)

def finish(a, k, name, out):
    """Porta il bianco a 1, stende la foschia all'orizzonte e sgrana appena: senza, l'azzurro farebbe gli scalini."""
    h, w = a.shape[:2]; m = a.mean(); a = a * (a.mean(-1, keepdims=True) / m) ** (k.get('contrast', 1) - 1); a = a / (np.percentile(a.max(-1), min(k['white'], 100)) * (1 if k['white'] <= 100 else k['white'] / 100 * 1.25)); el = LOW + (90 - LOW) * (1 - (np.arange(h) + .5) / h)
    low = a[(el > 1) & (el < 14)].mean((0, 1)); haze = np.array(k['haze']); haze = haze / haze.mean() * max(low.mean(), .3); f = np.exp(-np.maximum(el, 0) / k['rise'])[:, None, None]; f = np.where(el[:, None, None] < 0, 1, f)
    a = a * (1 - f) + haze * f; q = trame.srgb(a / (1 + np.maximum(a - .8, 0))) + np.random.default_rng(1).normal(0, .0045, (h, w, 1)); trame.write(os.path.join(out, 'cielo-' + name + '.webp'), q, 88)
    print('ORIZZONTE', name, 'lineare', haze.round(4).tolist(), '#%02x%02x%02x' % tuple(int(round(v * 255)) for v in trame.srgb(haze)))

def smoke(out, w=256, h=640, samples=64):
    """Colonna di fumo: un volume che si allarga e piega col vento, fotografato di lato su fondo trasparente."""
    bpy.ops.wm.read_factory_settings(use_empty=True); trame.device(samples); s = bpy.context.scene; s.cycles.use_denoising = True; s.cycles.volume_bounces = 3; s.cycles.volume_max_steps = 200; s.render.film_transparent = True
    s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[0].default_value = (.62, .72, .85, 1); l = bpy.data.lights.new('sole', 'SUN'); l.energy = 3; o = bpy.data.objects.new('sole', l); o.rotation_euler = (.7, .5, 0); s.collection.objects.link(o)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 12.5)); o = bpy.context.object; o.scale = (10, 9, 25); m, r = trame.material('fumo', 1, 1); o.data.materials.append(m); M, P = r.math, r.node('ShaderNodeCombineXYZ'); t = M('DIVIDE', r.z, 25.)
    def n(scale, off, detail=6): q = r.node('ShaderNodeTexNoise'); v = r.node('ShaderNodeCombineXYZ'); r.link(M('ADD', r.x, off), v.inputs[0]); r.link(r.y, v.inputs[1]); r.link(M('MULTIPLY', r.z, .8), v.inputs[2]); r.link(v.outputs[0], q.inputs['Vector']); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; q.inputs['Roughness'].default_value = .62; return q.outputs[0]
    bend = M('SUBTRACT', M('MULTIPLY', M('MULTIPLY', t, t), 4.), 2.4); radius = M('ADD', .7, M('MULTIPLY', t, 3.)); wob = lambda off: M('MULTIPLY', M('SUBTRACT', n(.32, off, 2), .5), M('MULTIPLY', radius, 1.9)); dx, dy = M('ADD', M('SUBTRACT', r.x, bend), wob(3.)), M('ADD', r.y, wob(31.))
    far = M('DIVIDE', M('SQRT', M('ADD', M('MULTIPLY', dx, dx), M('MULTIPLY', dy, dy))), radius); body = M('SUBTRACT', M('SUBTRACT', 1.12, far), M('MULTIPLY', n(.75, 9.), .75)); fade = M('MULTIPLY', r.step(r.z, 24., 13.), r.step(r.z, 0., .4)); d = M('MULTIPLY', M('MULTIPLY', r.step(body, 0., .3), fade), M('DIVIDE', 2.6, radius))
    v = r.node('ShaderNodeVolumePrincipled'); r.link(r.mix(t, (.16, .155, .15), (.5, .5, .52)), v.inputs['Color']); r.link(d, v.inputs['Density']); r.link(v.outputs[0], next(x for x in r.n if x.type == 'OUTPUT_MATERIAL').inputs['Volume'])
    for q in list(r.n['Principled BSDF'].outputs[0].links): r.nt.links.remove(q)
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = 25; o = bpy.data.objects.new('c', c); o.location = (0, -60, 12.5); o.rotation_euler = (math.pi / 2, 0, 0); s.collection.objects.link(o); s.camera = o
    q = s.render; q.resolution_x, q.resolution_y = w, h; q.image_settings.file_format = 'OPEN_EXR'; q.image_settings.color_mode = 'RGBA'; q.filepath = path = os.path.join(bpy.app.tempdir, 'fumo.exr'); bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path); a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1].copy(); a[..., :3] /= np.maximum(a[..., 3:], .02); a[..., :3] = trame.srgb(a[..., :3]); print('FUMO', a[..., 3].mean(), a[..., 3].max()); trame.write(os.path.join(out, 'cielo-fumo.webp'), a, 88)

if __name__ == '__main__':
    arg = sys.argv[sys.argv.index('--') + 1:]; smoke(arg[0]) if arg[1] == 'fumo' else render(arg[1], arg[0], int(arg[2]) if len(arg) > 2 else 4096, int(arg[3]) if len(arg) > 3 else 64)
