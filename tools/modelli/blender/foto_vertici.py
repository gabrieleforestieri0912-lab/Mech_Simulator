"""Foto dei modelli con il colore nei vertici: blender -b --factory-startup -P foto_vertici.py -- <foto.png> <a.glb> [b.glb ...]"""
import bpy, os, sys, math
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio
a = sys.argv[sys.argv.index('--') + 1:]; bpy.ops.wm.read_factory_settings(use_empty=True); at = []
for f in a[1:]:
    bpy.ops.import_scene.gltf(filepath=f); at += [o for o in bpy.context.selected_objects if o.type == 'MESH']
m = bpy.data.materials.new('v'); m.use_nodes = True; n = m.node_tree; b = n.nodes['Principled BSDF']; v = n.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Color'; n.links.new(v.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .6
k = math.ceil(math.sqrt(len(at) * 1.4))
for i, o in enumerate(at):
    o.data.materials.clear(); o.data.materials.append(m); o.parent = None; o.matrix_world.identity(); bpy.context.view_layer.update()
    # ogni modello alla stessa grandezza, in griglia
    vs = [w.co for w in o.data.vertices]; lo = Vector(min(w[j] for w in vs) for j in range(3)); hi = Vector(max(w[j] for w in vs) for j in range(3)); s = 2.6 / max((hi - lo)); c = (lo + hi) / 2
    from mathutils import Matrix
    o.data.transform(Matrix.Rotation(math.radians(-38), 4, 'Z') @ Matrix.Scale(s, 4) @ Matrix.Translation(-c)); o.location = ((i % k) * 2.9, 0, -(i // k) * 2.3)
rows = math.ceil(len(at) / k); studio.studio((1500, int(1500 * rows * 2.3 / (k * 2.9)) + 60), 16); bpy.data.objects['Plane'].location.z = -90
studio.shot(a[0], 0, 22, max(k * 2.9, 3) * 1.75, ((k - 1) * 1.45, 0, -(rows - 1) * 1.15), 58)
