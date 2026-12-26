"""Modelli senza texture: il colore sta nei vertici. Occlusione a raggi, spigoli consumati, uscita in .glb."""
import bpy, bmesh, math, random, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

DIRS = [Vector((math.cos(i * 2.39996) * math.sqrt(1 - z * z), math.sin(i * 2.39996) * math.sqrt(1 - z * z), z)) for i in range(20) for z in [1 - (i + .5) / 20 * .95]]

def occlusion(me, reach):
    """Quanto è aperto ogni angolo di faccia, 0-1."""
    me.calc_loop_triangles(); bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(t.vertices) for t in me.loop_triangles]); seen = {}; out = np.ones(len(me.loops), np.float32)
    for poly in me.polygons:
        n = poly.normal; q = n.to_track_quat('Z', 'Y').to_matrix()
        for li in poly.loop_indices:
            v = me.loops[li].vertex_index; k = (v, round(n.x, 1), round(n.y, 1), round(n.z, 1))
            if k not in seen:
                p = me.vertices[v].co.lerp(poly.center, .04) + n * reach * .02; seen[k] = sum(1 - min(1, h[3] / reach) if (h := bvh.ray_cast(p, q @ d, reach))[0] else 0 for d in DIRS) / len(DIRS)
            out[li] = 1 - seen[k]
    return out

def exposure(name, ao, edge, slot_of_loop, rnd):
    """Armi: metà = superficie normale, sopra = spigolo che si scrosta, sotto = giunto unto (il programma raddoppia)."""
    e = np.where(edge > .5, .5 + .16 * np.clip(ao * 1.6 - .5, 0, 1), .5 - .3 * np.clip(1.1 - ao * 1.35, 0, 1)); return np.stack([e] * 3, -1)

def painter(palette, dirt=.62, edge_gain=1.45):
    """Veicoli: colore della vernice (lineare) x occlusione, spigoli più chiari, macchie leggere."""
    def paint(name, ao, edge, slot, rnd):
        c = np.array([palette[s] for s in slot], np.float32); c = c * (1 - dirt * np.clip(1.05 - ao, 0, 1))[:, None]
        return np.clip(c * np.where(edge > .5, edge_gain, 1.)[:, None] * rnd[:, None], 0, 1)
    return paint

def build(parts, slots, paint, reach=.16, angle=35):
    """Da `parts` (tempra.Piece) a oggetti, un materiale per ogni nome in `slots`."""
    objs = []
    for name, p in parts.items():
        bmesh.ops.triangulate(p.bm, faces=[f for f in p.bm.faces if len(f.verts) > 4]); me = bpy.data.meshes.new(name); p.bm.to_mesh(me); n = len(me.loops)
        idx = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', idx); names = sorted({slots[i] for i in idx}) if isinstance(slots, dict) else ['painted']
        size = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', size); of_loop = np.repeat(idx, size)
        col = me.color_attributes['Col']; edge = np.empty(n * 4, np.float32); col.data.foreach_get('color', edge); edge = edge.reshape(n, 4)[:, 0]
        # macchie: un valore per faccia, sfumato di poco
        r = random.Random(name); rnd = np.repeat(np.array([1 + r.uniform(-.05, .05) for _ in idx], np.float32), size)
        c = np.ones((n, 4), np.float32); c[:, :3] = paint(name, occlusion(me, reach), edge, of_loop, rnd); col.data.foreach_set('color', c.ravel()); me.color_attributes.active_color = col; me.color_attributes.render_color_index = me.color_attributes.find("Col")
        for k in names: me.materials.append(bpy.data.materials.get(k) or bpy.data.materials.new(k))
        if isinstance(slots, dict): me.polygons.foreach_set('material_index', np.array([names.index(slots[i]) for i in idx], np.int32))
        else: me.polygons.foreach_set('material_index', idx * 0)
        me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(angle)); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); objs.append(o); me.calc_loop_triangles(); print('TRI', name, len(me.loop_triangles))
    return objs

def export(objs, path, **extra):
    for m in bpy.data.materials:
        m.use_nodes = True; m.use_backface_culling = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .75; b.inputs['Metallic'].default_value = .2 if m.name == 'painted' else 0
        if 'vc' not in m.node_tree.nodes: v = m.node_tree.nodes.new('ShaderNodeVertexColor'); v.name = 'vc'; v.layer_name = 'Col'; m.node_tree.links.new(v.outputs[0], b.inputs['Base Color'])
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_texcoords=False, export_tangents=False, export_yup=True, **extra)
