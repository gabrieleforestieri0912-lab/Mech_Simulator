"""Impianti e relitto della mappa, originali, con il colore nei vertici: cementificio, serbatoio del carburante, colosso a quattro zampe.
blender -b --factory-startup -P impianti.py -- <cartella>"""
import bpy, math, os, random, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, vertici
from tempra import P, P2, M, D, R, G, H, K, W, L
from veicoli import Lean, colors, fit
tempra.EDGES = True
TAU = math.tau

def ladder(p, x, z, y0, y1, nx=0, nz=1, cage=True):
    u = Vector((nz, 0, -nx)) * .12
    for s in (-1, 1): p.cyl((x+s*u.x, y0, z+s*u.z), (x+s*u.x, y1, z+s*u.z), .018, M)
    for i in range(int((y1-y0)/.22)): p.cyl((x-u.x, y0+.15+i*.22, z-u.z), (x+u.x, y0+.15+i*.22, z+u.z), .012, M, 4)
    if cage:
        for i in range(int((y1-y0-1)/.7)):
            y=y0+1+i*.7; p.hose([(x-u.x*1.6,y,z-u.z*1.6),(x-u.x*1.8+nx*.5,y,z-u.z*1.8+nz*.5),(x+u.x*1.8+nx*.5,y,z+u.z*1.8+nz*.5),(x+u.x*1.6,y,z+u.z*1.6)],.012,M,6,4,False)

def railing(p, pts, h=.34):
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b); n = max(1, round((b-a).length/.55))
        for i in range(n+1): q=a.lerp(b,i/n); p.cyl(q, q+Vector((0,h,0)), .014, H, 4)
        for y in (h, h*.55): p.cyl(a+Vector((0,y,0)), b+Vector((0,y,0)), .013, H, 4)

def truss(p, a, b, w, n, mat=M, r=.028):
    """Traliccio a sezione quadrata fra due punti."""
    a, b = Vector(a), Vector(b); d=(b-a).normalized(); s=d.cross(Vector((0,1,0))); s = s.normalized() if s.length>.1 else Vector((1,0,0)); t=s.cross(d).normalized(); c=[(s*i+t*j)*w/2 for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
    for q in c: p.cyl(a+q, b+q, r, mat, 5)
    for k in range(n):
        u,v=a.lerp(b,k/n),a.lerp(b,(k+1)/n)
        for i in range(4): p.cyl(u+c[i],v+c[(i+1)%4],r*.6,mat,4); p.cyl(u+c[i],u+c[(i+1)%4],r*.6,mat,4)

def cement():
    p = Lean('cement-works'); rnd = random.Random(4)
    p.box((0,.09,0),(18.1,.18,17),K,bevel=.05)
    # quattro sili su telaio, con cono di scarico, passerella e tubi di carico
    for i,(x,z) in enumerate(((-6.4,-5.6),(-3.0,-5.6),(-6.4,-2.2),(-3.0,-2.2))):
        p.turn((x,1.0,z),(x,5.4,z),[(0,.28),(.2,1.45),(.21,1.52),(.23,1.45),(.5,1.45),(.51,1.5),(.53,1.45),(.78,1.45),(.79,1.5),(.81,1.45),(.95,1.45),(1,.9)],P,24); p.cyl((x,5.38,z),(x,5.55,z),.32,D,14)
        for a in range(4): t=TAU*(a+.5)/4; c,s=math.cos(t),math.sin(t); p.box((x+1.32*c,1.0,z+1.32*s),(.16,1.8,.16),P2,ry=-t,bevel=0); p.cyl((x+1.32*c,.3,z+1.32*s),(x+1.32*math.cos(t+TAU/4),1.7,z+1.32*math.sin(t+TAU/4)),.03,M,5)
        p.cyl((x,.75,z),(x,1.05,z),.2,D,12); p.cyl((x+1.5,.3,z+.3),(x+1.5,5.3,z+.3),.07,M,8); p.hose([(x+1.5,5.3,z+.3),(x+1.5,5.75,z+.3),(x+.5,5.7,z+.1),(x+.1,5.5,z)],.07,M,8,8,False)
        for k in range(5): a=rnd.uniform(0,TAU); p.box((x+1.455*math.cos(a),rnd.uniform(2.2,4.8),z+1.455*math.sin(a)),(.02,rnd.uniform(.3,.9),rnd.uniform(.1,.3)),W,ry=-a,bevel=0)
    p.box((-4.7,5.42,-3.9),(.7,.05,6.4),D,bevel=0); railing(p,[(-5.05,5.44,-7),(-5.05,5.44,-.8)]); railing(p,[(-4.35,5.44,-7),(-4.35,5.44,-.8)]); ladder(p,-4.7,-.6,.2,5.6)
    # torre di macinazione: telaio in cemento, solai, muri mancanti, finestre
    tx,tz=4.6,-4.6; w,d=5.6,5.4
    for f in range(4):
        y=.2+f*1.42; p.box((tx,y+1.36,tz),(w+.2,.14,d+.2),K,bevel=.02)
        for i in range(4):
            for j in range(4):
                if i in(0,3) or j in(0,3): p.box((tx-w/2+i*w/3,y+.66,tz-d/2+j*d/3),(.28,1.32,.28),K,bevel=0)
        for side in range(4):
            for i in range(3):
                if rnd.random()<.2+.12*f: continue
                a=-1+i; al=a*(w if side<2 else d)/3; s=1 if side%2 else -1
                pos,size=((tx+al,0,tz+s*d/2),(w/3-.3,0,.12)) if side<2 else ((tx+s*w/2,0,tz+al),(.12,0,d/3-.3))
                win=rnd.random()<.6; h0=.5 if win else 1.3; p.box((pos[0],y+h0/2,pos[2]),(size[0],h0,size[2]),P2 if (f+i)%2 else P,bevel=0)
                if win: p.box((pos[0],y+1.17,pos[2]),(size[0],.24,size[2]),P2,bevel=0); p.box((pos[0],y+.78,pos[2]),(size[0] if side<2 else .03,.54,size[2] if side>1 else .03),G,bevel=0); p.box((pos[0],y+.78,pos[2]),(.05,.56,.05),M,bevel=0)
    railing(p,[(tx-w/2,5.9-.02,tz-d/2),(tx+w/2,5.88,tz-d/2),(tx+w/2,5.88,tz+d/2)],.3); p.cyl((tx+1.4,5.85,tz-1),(tx+1.4,6.15,tz-1),.5,M,16); p.box((tx-1.4,5.98,tz+1),(1.2,.3,.9),D,bevel=.02)
    # scala esterna a rampe
    for f in range(4): y=.2+f*1.42; s=1 if f%2 else -1; p.box((tx+w/2+.62,y+.71,tz),(.7,.07,3.1),D,rx=s*.48,bevel=0); p.box((tx+w/2+.62,y+1.38,tz-s*1.75),(.8,.06,.8),D,bevel=0); p.cyl((tx+w/2+.98,y+.75+s*-.7,tz+s*1.4),(tx+w/2+.98,y+.75+s*.7+.0,tz-s*1.4),.02,H,5)
    # forno rotante inclinato su tre selle, con corona dentata
    a,b=Vector((-7.6,1.5,3.4)),Vector((5.2,2.15,3.4)); p.turn(a,b,[(0,.7),(.02,.78),(.98,.78),(1,.7)],W,26); u=b-a
    for t in (.12,.5,.86): q=a+u*t; e=u.normalized()*.14; p.cyl(q-e,q+e,.93,M,26); p.box((q.x,q.y/2-.32,q.z),(.7,q.y-.75,1.9),K,bevel=.04); [p.cyl((q.x-.2,q.y-.86,q.z+s*.55),(q.x+.2,q.y-.86,q.z+s*.55),.2,D,12) for s in(-1,1)]
    q=a+u*.3; e=u.normalized()*.09; p.cyl(q-e,q+e,1.02,D,26)
    for i in range(26): t=TAU*i/26; p.box((q.x,q.y+1.04*math.cos(t),q.z+1.04*math.sin(t)),(.18,.1,.1),D,rx=t,bevel=0)
    p.box((q.x,.6,q.z+1.35),(.9,.8,.7),P2,bevel=.03); p.box((-8.0,1.45,3.4),(.9,2.3,2.2),K,bevel=.04); p.box((5.8,1.7,3.4),(1.3,3.0,2.3),P2,bevel=.04); p.turn((6.2,3.1,3.4),(6.2,5.9,3.4),[(0,.5),(.5,.34),(1,.3),(1,.22),(.8,.2)],K,16)
    # nastro trasportatore dal piazzale alla torre
    truss(p,(-1.2,.9,7.2),(3.2,4.4,-1.6),.62,12); p.box((1.0,2.68,2.8),(.5,.05,10.4),R,rx=.362,ry=-.464,bevel=0)
    for t in (.3,.65): q=Vector((-1.2,.9,7.2)).lerp(Vector((3.2,4.4,-1.6)),t); truss(p,(q.x,.18,q.z),(q.x,q.y-.35,q.z),.4,max(2,int(q.y/.6)))
    p.turn((-1.4,.2,7.4),(-1.4,1.5,7.4),[(0,.35),(.4,.4),(1,.95),(1,.85),(.45,.32)],P2,4); p.turn((-4.6,.18,6.7),(-4.6,1.35,6.7),[(0,1.7),(.35,1.15),(.8,.35),(1,.05)],K,12)
    # palazzina uffici sfondata e tubazioni a terra
    p.box((6.7,.95,6.5),(3.6,1.55,2.8),P,bevel=.03); p.box((6.7,1.8,6.5),(3.9,.14,3.1),K,bevel=.02)
    for i in range(4): p.box((5.4+i*.86,1.1,7.92),(.5,.6,.03),G,bevel=0); p.box((5.4+i*.86,.76,7.95),(.6,.05,.08),K,bevel=0)
    p.box((4.88,.65,6.2),(.03,.95,.55),D,bevel=0); p.box((7.6,2.0,6.2),(.8,.32,.6),M,bevel=.02)
    for i in range(3): p.cyl((-8.6,.35+i*.0,.4+i*.28),(8.6,.35,.4+i*.28),.1,(M,W,H)[i],8)
    for i in range(7): p.box((-7.8+i*2.6,.24,.68),(.12,.16,.9),K,bevel=0)
    for i in range(26): x,z=rnd.uniform(-8.4,8.4),rnd.uniform(-8,8); s=rnd.uniform(.12,.45); p.box((x,.18+s*.2,z),(s,s*.6,s*.8),(K,P,D)[i%3],rx=rnd.uniform(-.5,.5),ry=rnd.uniform(0,3),bevel=0)
    fit(p,(-9.07,0,-8.5),(9.07,6.18,8.5))

def tank():
    p = Lean('oil-tank'); p.box((0,.1,0),(5.94,.2,5.0),K,bevel=.04)
    for a,b in (((-2.8,2.35),(2.8,2.35)),((-2.8,-2.35),(2.8,-2.35)),((-2.8,-2.35),(-2.8,2.35)),((2.8,-2.35),(2.8,2.35))): p.box(((a[0]+b[0])/2,.36,(a[1]+b[1])/2),(abs(a[0]-b[0])+.14,.36,abs(a[1]-b[1])+.14),K,bevel=.03)
    cx=-.45; r=1.95; p.turn((cx,.2,0),(cx,4.1,0),[(0,r)]+[q for i in range(1,5) for q in ((i/5*.9-.004,r),(i/5*.9,r+.03),(i/5*.9+.012,r))]+[(.9,r),(.91,r+.07),(.93,r+.07),(.94,r),(1,.25)],P,32); p.cyl((cx,4.08,0),(cx,4.22,0),.26,D,14); p.hose([(cx+.5,3.9,.4),(cx+.5,4.35,.4),(cx+.75,4.35,.55),(cx+.75,4.15,.55)],.05,M,8,6,False)
    for i in range(20): a=TAU*i/20; b=TAU*(i+1)/20; q=lambda t,y,k=r: (cx+k*math.cos(t),y,k*math.sin(t)); p.cyl(q(a,3.8),q(a,4.12),.014,H,4); p.cyl(q(a,4.12),q(b,4.12),.014,H,4); p.cyl(q(a,3.97),q(b,3.97),.012,H,4)
    # scala elicoidale attorno al mantello
    for i in range(34):
        a=-.2+i*.075; y=.45+i*.1; p.box((cx+(r+.24)*math.cos(a),y,(r+.24)*math.sin(a)),(.46,.03,.17),D,ry=-a,bevel=0)
        if i%3==0: p.cyl((cx+(r+.46)*math.cos(a),y,(r+.46)*math.sin(a)),(cx+(r+.46)*math.cos(a),y+.36,(r+.46)*math.sin(a)),.012,H,4)
        if i<33: a2=a+.075; p.cyl((cx+(r+.46)*math.cos(a),y+.36,(r+.46)*math.sin(a)),(cx+(r+.46)*math.cos(a2),y+.46,(r+.46)*math.sin(a2)),.013,H,4)
    p.text('07',(cx,2.6,-r-.02),1.0,ry=math.pi); rnd=random.Random(2)
    for i in range(16): a=rnd.uniform(0,TAU); h=rnd.uniform(.3,1.2); y=rnd.uniform(.8,3.2); p.box((cx+(r+.004)*math.cos(a),y,(r+.004)*math.sin(a)),(.02,h,rnd.uniform(.08,.26)),W,ry=-a,bevel=0)
    p.cyl((cx+r-.05,.62,-.9),(2.6,.62,-.9),.12,M,10); p.cyl((2.1,.62,-.9),(2.22,.62,-.9),.22,M,12); p.cyl((1.8,.62,-.9),(1.8,.98,-.9),.03,M,6); p.turn((1.8,.96,-.9),(1.8,1.0,-.9),[(0,.17),(1,.17),(1,.13),(0,.13)],W,14)
    p.box((2.35,.62,-.9),(.5,.6,.6),P2,bevel=.03); p.hose([(2.5,.9,-.9),(2.6,1.3,-.4),(2.5,.7,.4),(2.45,.3,.9)],.06,R,12,8); p.box((2.3,.55,1.4),(.6,.6,.5),H,bevel=.03)
    for i in range(3): p.cyl((2.0+i*.0,.2,1.9-.0),(2.0,.2+.0,1.9),.01,M,4) if 0 else p.cyl((1.75+i*.4,.2,2.0),(1.75+i*.4,.78,2.0),.17,(P2,W,H)[i],12)
    fit(p,(-2.97,0,-2.5),(2.97,4.45,2.5))

def colossus():
    """Relitto: quadrupede corazzato seduto su una zampa spezzata, torre inclinata, corazza strappata."""
    p = Lean('colossus'); b=dict(bevel=.03)
    tilt=.09; q=lambda x,y,z: (x*math.cos(tilt)-(y-2.2)*math.sin(tilt), 2.2+x*math.sin(tilt)+(y-2.2)*math.cos(tilt), z)
    p.loft([(1.35,2.1),(1.05,1.6),(-1.1,1.55),(-1.45,2.05),(-1.1,2.65),(.9,2.7)],[(-1.0,.8),(-.7,1),(.7,1),(1.0,.8)],P,groove=.12,bevel=.03,seg=2); p.box((0,1.6,0),(1.2,.25,1.8),D,**b); p.cyl(q(0,2.6,-.05),q(0,2.95,-.05),.72,D,24); p.circle_bolts(q(0,2.9,-.05),(0,1,0),.62,14,r=.035)
    p.loft([(1.25,3.2),(.95,2.92),(-.9,2.92),(-1.2,3.3),(-.8,3.75),(.55,3.8),(1.0,3.55)],[(-.72,.8),(-.45,1),(.5,1),(.78,.8)],P,groove=.1,bevel=.03,seg=2)
    p.box((.0,3.35,1.13),(.6,.13,.12),G,bevel=.01); p.turn((.25,3.15,1.1),(.62,2.55,2.7),[(0,.17),(.12,.17),(.14,.11),(.5,.1),(.52,.13),(.62,.13),(.64,.09),(.92,.085),(.93,.13),(1,.13),(1,.07),(.94,.06)],D,16)
    for s in (-1,1):
        for z in (-.62,.62):
            k=s*z>0 and s>0; hx=s*.95; hip=Vector((hx,2.1,z*1.1)); out=Vector((s,0,.62 if z>0 else -.62)).normalized()
            if k: knee=hip+out*1.0+Vector((0,-.35,0)); foot=hip+out*2.0+Vector((0,-1.95,0))    # zampa ceduta: aperta e bassa
            else: knee=hip+out*.95+Vector((0,.62,0)); foot=hip+out*1.62; foot.y=.2
            ry=math.atan2(-out.x,-out.z)
            p.turn(hip-out*.22,hip+out*.3,[(0,.36),(.7,.36),(1,.28)],D,18)
            def limb(a,c,w0,w1,mat):
                d=(c-a); l=d.length; el=math.asin(d.y/l); yaw=math.atan2(d.x,d.z); m=a.lerp(c,.5); p.box(m,(w0,w0*1.15,l*.9),mat,rx=-el,ry=yaw,taper=w1/w0,bevel=.035,groove=.05); p.box(m+Vector((0,w0*.45,0)),(w0*.6,w0*.35,l*.6),P2,rx=-el,ry=yaw,bevel=.02)
            limb(hip+out*.15,knee,.46,.4,P); limb(knee,foot,.42,.26,P); p.cyl(knee-out.cross(Vector((0,1,0)))*.3,knee+out.cross(Vector((0,1,0)))*.3,.26,D,18); p.piston(hip+out*.3+Vector((0,-.25,0)),knee.lerp(foot,.3),.07); p.hose([hip+Vector((0,.2,0)),hip.lerp(knee,.5)+Vector((0,.55,0)),knee+Vector((0,.1,0))],.045,R,8,6)
            y=max(foot.y,.16); p.turn((foot.x,0,foot.z),(foot.x,y+.12,foot.z),[(0,.42),(.4,.42),(.7,.3),(1,.18)],P2,12)
            for i in range(4): t=TAU*i/4+.4; p.box((foot.x+.42*math.cos(t),.07,foot.z+.42*math.sin(t)),(.36,.13,.2),D,ry=-t,bevel=.02)
        p.box((s*.86,3.5,-.35),(.42,.5,.95),P2,rz=s*.1,bevel=.03,groove=.06)
        for i in range(2):
            for j in range(2): p.cyl((s*.86-.09+i*.18,3.4+j*.2,.12),(s*.86-.09+i*.18,3.4+j*.2,.17),.075,D,10)
        p.turn((s*.35,2.5,-1.3),(s*.42,3.0,-1.75),[(0,.16),(.3,.19),(1,.17),(1,.13),(.3,.12)],D,14); p.text('IV',(s*1.0,2.2,0),.45,ry=s*math.pi/2,mat=K)
    # ferite: lamiera strappata, cavi che pendono, antenne piegate
    rnd=random.Random(9)
    for i in range(12): p.box((.55+rnd.uniform(-.3,.35),2.72+rnd.uniform(0,.2),.7+rnd.uniform(-.35,.35)),(rnd.uniform(.1,.35),.03,rnd.uniform(.1,.3)),(D,W,M)[i%3],rx=rnd.uniform(-1.2,1.2),ry=rnd.uniform(0,3),rz=rnd.uniform(-.8,.8),bevel=0)
    for i in range(5): x=-.5+i*.25; p.hose([(x,1.6,.5),(x+.1,1.0,.6),(x-.05,.8+.1*i,.55)],.025,R,8,5,False)
    p.turn((-.4,3.75,-.6),(-.75,4.7,-1.1),[(0,.04),(.1,.03),(.12,.015),(1,.008)],D,6); p.cyl((.2,3.78,-.3),(.2,3.9,-.3),.26,P2,16); p.box((-.3,3.86,.1),(.3,.14,.3),D,**b)
    for i in range(14): a=rnd.uniform(0,TAU); d=rnd.uniform(1.2,2.4); s=rnd.uniform(.1,.35); p.box((d*math.cos(a),s*.25,d*math.sin(a)),(s,s*.5,s*.8),(P,D,W)[i%3],rx=rnd.uniform(-.4,.4),ry=a,bevel=0)
    fit(p,(-2.85,0,-2.76),(2.85,4.15,2.76))

if __name__ == '__main__':
    out = sys.argv[sys.argv.index('--') + 1]; rust=(.17,.075,.035)
    for fns, name, c, reach in (((cement, tank),'industry',dict(colors((.34,.335,.31),(.2,.235,.24),accent=(.5,.36,.05),mark=(.4,.385,.35),red=rust)),.8),((colossus,),'colossus',colors((.13,.115,.095),(.085,.08,.07),mark=(.4,.36,.28),red=rust),.5)):
        bpy.ops.wm.read_factory_settings(use_empty=True); tempra.parts.clear()
        for f in fns: f()
        vertici.export(vertici.build(tempra.parts, None, vertici.painter(c), reach=reach), os.path.join(out, name + '.glb'))
