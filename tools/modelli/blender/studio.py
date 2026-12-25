import bpy,json,math,os
from mathutils import Vector
def C(x,y,z): return Vector((x,-z,y))
def solve(k,ay,az):
    ma=math.pi/2-k['metaPitch']; hy=ay+k['meta']*math.cos(ma); hz=az-k['meta']*math.sin(ma)
    d=math.hypot(hy,hz); r=min(k['thigh']+k['shin']-1e-3,max(abs(k['thigh']-k['shin'])+1e-3,d))
    c=(k['thigh']**2+r*r-k['shin']**2)/(2*k['thigh']*r)
    t=math.atan2(hz,-hy)+k.get('bend',1)*math.acos(max(-1,min(1,c)))
    ky=-k['thigh']*math.cos(t); kz=k['thigh']*math.sin(t); s=r/d; ry,rz=hy*s,hz*s
    sh=math.atan2(rz-kz,-(ry-ky)); hoy=ky-k['shin']*math.cos(sh); hoz=kz+k['shin']*math.sin(sh)
    return dict(t=t,s=sh,m=ma,knee=(ky,kz),hock=(hoy,hoz),ankle=(hoy-k['meta']*math.cos(ma),hoz+k['meta']*math.sin(ma)))
def pose(rig,hipY,objs):
    def put(n,p,rx=0):
        o=objs.get(n)
        if o: o.rotation_mode='XYZ'; o.location=C(*p); o.rotation_euler=(rx,0,0)
    for s,x in(('p',1),('n',-1)):
        if 'legs' in rig:
            L=rig['legs'];k=L['kinematics'];q=solve(k,k['ankleHeight']-hipY,L['ankleZ']); X=x*L['hipX']
            put('thigh-'+s,(X,hipY,0),-q['t']); put('shin-'+s,(X,hipY+q['knee'][0],q['knee'][1]),-q['s'])
            put('meta-'+s,(X,hipY+q['hock'][0],q['hock'][1]),-q['m']); put('foot-'+s,(X,hipY+q['ankle'][0],q['ankle'][1]))
        a=rig['shoulder'];g=rig['gun'];p=rig['pod']
        put('arm-'+s,(x*a[0],a[1],a[2])); put('gun-'+s,(x*(a[0]+g[0]),a[1]+g[1],a[2]+g[2])); put('pod-'+s,(x*p[0],p[1],p[2]))
    if 'quad' in rig:
        for i,L in enumerate(rig['quad']):
            h=Vector(L['hip']);f=Vector(L['foot']);d=f-h;yaw=math.atan2(d.x,d.y);k=L['kinematics']
            q=solve(k,k['ankleHeight']-hipY,d.length)
            for n,(y,z),r in(('thigh',(0,0),q['t']),('shin',q['knee'],q['s']),('foot',q['ankle'],0)):
                o=objs.get(f'{n}-q{i}')
                if o:
                    o.rotation_mode='XYZ'; o.location=C(h.x+math.sin(yaw)*z,hipY+y,h.y+math.cos(yaw)*z); o.rotation_euler=(-r,0,yaw)
def studio(size=(800,880),samples=20):
    s=bpy.context.scene; s.render.engine='BLENDER_EEVEE'; s.eevee.taa_render_samples=samples; s.eevee.use_raytracing=True
    s.render.resolution_x,s.render.resolution_y=size
    s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.42,.47,.55,1); w.node_tree.nodes['Background'].inputs[1].default_value=.45
    def area(loc,e,sz,col,tgt=(0,0,2.5)):
        l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=sz; l.color=col; o=bpy.data.objects.new('l',l); s.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    area((-6,-7,9),1500,3,(1,.93,.84)); area((8,-4,4),500,5,(.75,.85,1)); area((3,8,7),1400,3,(.8,.9,1))
    bpy.ops.mesh.primitive_plane_add(size=80); g=bpy.context.object; m=bpy.data.materials.new('floor'); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(.13,.135,.145,1); b.inputs['Roughness'].default_value=.6; g.data.materials.append(m)
def shot(path,az=35,el=10,dist=11.5,tgt=(0,0,2.6),lens=55):
    s=bpy.context.scene; cam=bpy.data.objects.get('Cam')
    if not cam: cam=bpy.data.objects.new('Cam',bpy.data.cameras.new('Cam')); s.collection.objects.link(cam); s.camera=cam
    cam.data.lens=lens; a,e=math.radians(az),math.radians(el); t=Vector(tgt)
    cam.location=t+dist*Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e))); cam.rotation_euler=(t-cam.location).to_track_quat('-Z','Y').to_euler()
    s.render.filepath=path; bpy.ops.render.render(write_still=True)
