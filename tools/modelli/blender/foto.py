"""Foto di un .glb in posa: blender -b --factory-startup -P foto.py -- <glb> <rig.json> <id o -> <anca> <uscita.png> [az el dist tx ty tz]..."""
import bpy, sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio
a = sys.argv[sys.argv.index('--') + 1:]; rig = json.load(open(a[1])); rig = rig if a[2] == '-' else rig[a[2]]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=a[0])
studio.pose(rig, float(a[3]), {o.name: o for o in bpy.data.objects}); studio.studio(size=(1000, 1100), samples=24)
v = [float(x) for x in a[5:]] or [35, 10, 12.5, 0, 0, 2.6]
for i in range(0, len(v), 6): studio.shot(a[4].replace('.png', f'{i // 6 or ""}.png'), az=v[i], el=v[i+1], dist=v[i+2], tgt=v[i+3:i+6])
