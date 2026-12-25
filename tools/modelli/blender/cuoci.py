"""Cottura: dai materiali procedurali a un solo atlante (colore, normali, occlusione/ruvidezza/metallo) e uscita in .glb."""
import bpy, bmesh, os, time, numpy as np
from mathutils import Matrix

def device():
    """CPU: su questi atlanti l'avvio di OptiX costa più della cottura."""
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.use_denoising = False

def select(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

def pbr(name, color=None, normal=None, orm=None, rough=.6, metal=0.):
    """Materiale con le texture dove l'esportatore glTF le cerca."""
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    def tex(img): t = n.new('ShaderNodeTexImage'); t.image = img; return t.outputs[0]
    if color: l.new(tex(color), b.inputs['Base Color'])
    if normal: k = n.new('ShaderNodeNormalMap'); l.new(tex(normal), k.inputs['Color']); l.new(k.outputs[0], b.inputs['Normal'])
    if orm: q = n.new('ShaderNodeSeparateColor'); l.new(tex(orm), q.inputs[0]); l.new(q.outputs[1], b.inputs['Roughness']); l.new(q.outputs[2], b.inputs['Metallic'])
    return m

def image(name, px, size, srgb, out):
    """px: altezza x larghezza x 3, 0-1, già nello spazio in cui va scritta."""
    im = bpy.data.images.new(name, size, size); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    a = np.ones((size, size, 4), np.float32); a[..., :3] = px; im.pixels.foreach_set(a.ravel()); im.update()
    im.filepath_raw = os.path.join(out, name + '.png'); im.file_format = 'PNG'; im.save(); return im

def shrink(a, k): h, w, c = a.shape; return a.reshape(h // k, k, w // k, k, c).mean((1, 3))

def joined(objs):
    """Copia unica di tutti i pezzi, distanziati: si cuoce in un colpo solo. I loop restano nell'ordine dei pezzi."""
    bm = bmesh.new()
    for i, o in enumerate(objs):
        me = o.data.copy(); me.transform(Matrix.Translation((i * 20, 0, 0))); bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new('unico'); bm.to_mesh(me); bm.free()
    for m in objs[0].data.materials: me.materials.append(m)
    u = bpy.data.objects.new('unico', me); bpy.context.collection.objects.link(u); return u

def bake(parts, out, name, size=2048):
    """Srotola tutti i pezzi in un atlante e cuoce. I pezzi si allontanano: ognuno si occlude solo da sé."""
    device(); s = bpy.context.scene; s.cycles.samples = 10; u = joined(parts); objs = [u]; t0 = time.time()
    for o in parts: o.hide_render = True
    if not s.world: s.world = bpy.data.worlds.new('w')
    select(objs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.1, island_margin=.0015, area_weight=.3); bpy.ops.uv.select_all(action='SELECT')  # niente average_islands_scale: gonfia le isole quasi nulle e svuota l'atlante
    print('SROTOLATO', round(time.time() - t0, 1)); bpy.ops.uv.pack_islands(margin=.0015, rotate=True, shape_method='AABB'); print('IMPACCHETTATO', round(time.time() - t0, 1)); bpy.ops.object.mode_set(mode='OBJECT')
    mats = {m for o in objs for m in o.data.materials if m}; got = {}
    slots = []
    for m in mats: t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.name = 'BK'; slots.append(t); m.node_tree.nodes.active = t
    def run(kind, px, samples):
        im = bpy.data.images.new('bk', px, px, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; s.cycles.samples = samples
        for t in slots: t.image = im
        select(objs); bpy.ops.object.bake(type=kind, margin=6, use_clear=True); print('COTTO', kind, px, round(time.time() - t0, 1))
        a = np.empty(px * px * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(px, px, 4)[..., :3].copy()
    # Per le normali colore e superficie non servono: staccati, non si calcolano (occlusione compresa).
    for m in mats:
        for sock in ('Base Color', 'Roughness', 'Metallic'):
            for l in list(m.node_tree.nodes['Principled BSDF'].inputs[sock].links): m.node_tree.links.remove(l)
    got['normal'] = run('NORMAL', size, 8)
    for ch, px, samples in (('color', size, 6), ('surface', size // 2, 12)):
        for m in mats:
            n, l = m.node_tree.nodes, m.node_tree.links; o = next(x for x in n if x.type == 'OUTPUT_MATERIAL')
            e = n.get('EM') or n.new('ShaderNodeEmission'); e.name = 'EM'
            if n.get(ch): l.new(n[ch].outputs[0], e.inputs[0])
            else: e.inputs[0].default_value = (.02, .02, .02, 1)
            l.new(e.outputs[0], o.inputs[0])
        got[ch] = run('EMIT', px, samples)
    c = np.clip(got['color'], 0, 1); c = np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
    r, k = got['surface'][..., 0], got['surface'][..., 1]
    orm = np.stack([np.ones_like(r), np.clip(r, .05, 1), np.clip(k, 0, 1)], -1)
    body = pbr(name, image(name + '_colore', c, size, True, out), image(name + '_normali', got['normal'], size, False, out), image(name + '_orm', orm, size // 2, False, out))
    uv = np.empty(len(u.data.loops) * 2, np.float32); u.data.uv_layers.active.data.foreach_get('uv', uv); at = 0; full = (got['color'].max(-1) > 1e-4).mean(); print('ATLANTE PIENO', round(float(full), 2)); assert full > .55, 'atlante quasi vuoto'
    for o in parts:
        me = o.data; k = len(me.loops) * 2
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[at:at + k]); at += k; o.hide_render = False
        glow = next((i for i, m in enumerate(me.materials) if m and m.name == 'glow'), -1); g = me.materials[glow] if glow >= 0 else None
        idx = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', idx); has = g and (idx == glow).any()
        me.materials.clear(); me.materials.append(body)
        if has: me.materials.append(g)
        me.polygons.foreach_set('material_index', ((idx == glow) if has else idx * 0).astype(np.int32)); o.location = (0, 0, 0)
    bpy.data.objects.remove(u)
    if any(m.name == 'glow' for m in mats):
        g = bpy.data.materials['glow']; l = g.node_tree.links; l.new(g.node_tree.nodes['Principled BSDF'].outputs[0], next(x for x in g.node_tree.nodes if x.type == 'OUTPUT_MATERIAL').inputs[0])
        g.node_tree.nodes.remove(g.node_tree.nodes['BK'])

def export(objs, path, quality=88):
    for o in objs: o.location = (0, 0, 0); o.rotation_euler = (0, 0, 0)
    select(objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_image_format='JPEG', export_jpeg_quality=quality, export_animations=False,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_tangents=False, export_yup=True)
