"""Auto, furgoni e pick-up civili abbandonati nelle strade: dieci modelli originali con i loro carichi, più la versione per chi guarda da lontano.
Metri veri, muso a +z, ruote su y = 0. La vernice sta nel materiale `tinta`: il colore glielo dà ogni auto della mappa. Li esporta `arredi.py`."""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempra, vertici
from tempra import P, P2, M, D, R, G, H, K, W, L
from studio import C
from veicoli import Lean, colors
TAU = math.tau; S = 10  # S: rosso degli stop, uno slot in più
#: forma, lunghezza, larghezza, altezza, cintura, raggio ruota, assi (dietro, davanti), cabina (base dietro/davanti, cima dietro/davanti)
KINDS = {'car-compact': ('car',3.6,1.65,1.5,.9,.29,(-1.1,1.05),(-1.5,.85,-1.32,.4)), 'car-coupe': ('car',4.3,1.78,1.3,.82,.31,(-1.3,1.35),(-1.45,.6,-.95,-.1)),
         'car-hatchback': ('car',3.95,1.72,1.45,.88,.3,(-1.2,1.2),(-1.82,.85,-1.5,.3)), 'car-sedan': ('car',4.7,1.8,1.45,.88,.31,(-1.45,1.4),(-1.35,.95,-.85,.3)),
         'car-sport': ('sport',4.4,1.9,1.15,.7,.32,(-1.35,1.4),(-1.2,.6,-.6,-.1)), 'car-wagon': ('car',4.75,1.8,1.5,.9,.31,(-1.45,1.45),(-2.1,.95,-1.85,.35)),
         'car-offroad': ('jeep',4.,1.82,1.85,1.05,.4,(-1.25,1.2),(-1.75,.6,-1.7,.45)), 'car-minivan': ('van',5.3,2.,2.4,1.,.34,(-1.7,1.65),(.75,2.25,.75,1.6)),
         'car-pickup': ('pickup',5.3,1.88,1.78,.98,.37,(-1.65,1.6),(-.15,1.4,.0,.85)), 'car-suv': ('suv',4.75,1.95,1.82,1.05,.37,(-1.45,1.45),(-2.2,1.05,-2.0,.5))}
VARIANTS = {'pickup': 6, 'van': 2, 'suv': 2, 'jeep': 2}
ease = lambda t: (lambda k: k*k*(3-2*k))(max(0, min(1, t)))
mixf = lambda a, b, t: a + (b-a)*t

def skin(p, grid, mat, out):
    """Pelle fra file di punti; `mat(riga, colonna)` sceglie il materiale, None lascia il buco; `out(centro)` dice dov'è il fuori."""
    bm = bmesh.new(); bm.loops.layers.float_color.new('Col'); v = [[bm.verts.new(C(*q)) for q in row] for row in grid]
    for i in range(len(v)-1):
        for j in range(len(v[0])-1):
            m = mat(i, j)
            if m is None: continue
            q = []
            for e in (v[i][j], v[i][j+1], v[i+1][j+1], v[i+1][j]):
                if all((e.co-o.co).length > 1e-5 for o in q): q.append(e)
            if len(q) > 2: f = bm.faces.new(q); f.material_index = m
    bmesh.ops.delete(bm, geom=[e for e in bm.verts if not e.link_faces], context='VERTS'); bm.normal_update()
    for f in bm.faces:
        c = f.calc_center_median()
        if f.normal.dot(C(*out((c.x, c.z, -c.y)))) < 0: f.normal_flip()
    me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); p.bm.from_mesh(me); bpy.data.meshes.remove(me)

def flat(p, c, d, m, **k): p.box(c, d, m, bevel=0, **k)

def tyre(p, x, y, z, r, w, seg=11):
    s = 1 if x > 0 else -1; a, b = (x-w/2*s, y, z), (x+w/2*s, y, z)
    p.turn(a, b, [(0,r*.6),(.12,r*.96),(.25,r),(.75,r),(.9,r*.95),(1,r*.66),(.86,r*.62)], R, seg)
    p.turn((x+s*w*.3, y, z), (x+s*w*.5, y, z), [(0,r*.62),(.75,r*.58),(.8,r*.5),(.55,r*.44),(.6,r*.2),(1,r*.14)], M, 8)
    for k in range(5): a = TAU*k/5; p.box((x+s*w*.44, y+r*.36*math.cos(a), z+r*.36*math.sin(a)), (.02, r*.34, r*.13), M, rx=a, bevel=0)

def body(p, kind, near):
    shape, l, w, h, belt, r, ax, cab = kind; hw, end, arch = w/2, l/2, r*1.17; boxy = shape in ('jeep','suv','van','pickup'); bed = shape == 'pickup'
    drop = .07 if boxy else .17
    def top(z):
        if z > cab[1]: return belt - drop*ease((z-cab[1])/(end-cab[1]))
        if bed and z < cab[0]: return 1.1
        return belt - .05*ease((cab[0]-z)/.5) if z < cab[0] else belt
    steps = [math.cos(math.pi*k/6) for k in range(7)] if near else [-1, 0, 1]
    zs = sorted({round(z, 3) for z in [-end, -end+.05, -end+.2, -end+.42, end-.42, end-.2, end-.05, end, cab[0], cab[1], (ax[0]+ax[1])/2] + [a+k*arch for a in ax for k in steps] + ([a+k*arch*1.02 for a in ax for k in (-1, 1)] if near else []) if -end <= z <= end})
    zs = [z for i, z in enumerate(zs) if i == 0 or z - zs[i-1] > .012]
    def section(z):
        tip = ease((abs(z)-end+.62)/.62); nose = max(0, (abs(z)-end+.2)/.2); half = hw*(1-.1*tip*tip-.05*nose*nose); high = top(z)-.1*nose*nose; low = .2+.08*tip; f = 0
        for a in ax:
            if abs(z-a) < arch-1e-3: low = max(low, r+math.sqrt(arch*arch-(z-a)**2))
            f = max(f, 1-abs(z-a)/(arch*1.45))
        f *= .035; line = lambda y: min(high-.07, max(low+.004, y))
        return [(half*.94+f, low), (half*.985+f, line(low+.12)), (half+f, line(mixf(low, belt, .5))), (half*.985, line(belt-.13)), (half*.955, line(high-.035)), (half*.88, high), (half*.45, high+.03), (0, high+.04)]
    grid = [[(x, y, z) for x, y in section(z)] + [(-x, y, z) for x, y in section(z)[-2::-1]] for z in zs]; n = 15
    def mat(i, j):
        m = (zs[i]+zs[i+1])/2; c = min(j, n-2-j)
        if bed and c >= 5 and -end+.1 < m < cab[0]-.05: return None
        return D if c == 0 or (c == 1 and abs(m) > end-.2) else P
    skin(p, grid, mat, lambda c: (c[0], (c[1]-.55)*1.2, 0))
    for s in (-1, 1):  # punte chiuse, bombate
        sec = section(s*end); hh = sec[5][1]; rows = []
        for t in (0, .3, .5, 1):
            y = mixf(sec[0][1], hh, t); q = mixf(sec[0][0], sec[2][0], min(1, t*2.5)) if t < 1 else sec[5][0]; b = .0 if t == 1 else (.07 if t < .4 else .03)
            rows.append([(x*q, y + (.035*(1-abs(x)) if t == 1 else 0), s*(end + b*(1-abs(x)**3))) for x in (-1,-.86,-.45,0,.45,.86,1)])
        skin(p, rows, lambda i, j: D if i == 0 else P, lambda c, s=s: (0, 0, s))
    def side(z, y):
        q = section(z); k = 0
        while k < 4 and y > q[k+1][1]: k += 1
        (x0, y0), (x1, y1) = q[k], q[k+1]; return mixf(x0, x1, max(0, min(1, (y-y0)/((y1-y0) or 1))))
    return top, side

def patch(p, side, z, y, m, lift=.006, n=2):
    """Pezzo posato sulla fiancata curva."""
    for s in (-1, 1): skin(p, [[(s*(side(zz, yy)+lift), yy, zz) for zz in (z[0], z[1])] for yy in [mixf(y[0], y[1], k/n) for k in range(n+1)]], lambda i, j: m, lambda c, s=s: (s, 0, 0))

def cabin(p, kind, near):
    shape, l, w, h, belt, r, ax, cab = kind; hw = w/2; boxy = shape in ('jeep','suv','van','pickup'); wide = hw*(.93 if boxy else .9); narrow = hw*(.9 if shape == 'jeep' else .83 if boxy else .71); base = belt-.02
    closed = shape in ('van','pickup'); mid = -.02 if not closed else -.55
    plan = [(0,1),(.42,.995),(.84,.965),(.95,.93),(1,.86),(1,mid+.05),(1,mid-.05),(1,-.84),(.95,-.94),(.84,-.975),(.42,-1),(0,-1)] if near else [(0,1),(.9,.96),(1,.86),(1,-.86),(.9,-.96),(0,-1)]; n = len(plan)
    def ring(t, q=1, lift=0, inset=0):
        b, f = mixf(cab[0], cab[2], t), mixf(cab[1], cab[3], t); half = (mixf(wide, narrow, t)+.03*math.sin(math.pi*t))*q; y = base+(h-.05-base)*t+lift
        half_ring = [(x*half, y, (b+f)/2+zz*(f-b)*q/2) for x, zz in plan]; return half_ring + [(-x, yy, zz) for x, yy, zz in half_ring[-2:0:-1]] + [half_ring[0]]
    ts = [0, .08, .5, .88, 1] if near else [0, 1]; rows = [ring(t) for t in ts] + ([ring(1, .92, .035), ring(1, .5, .05), ring(1, .02, .052)] if near else [ring(1, .02, .04)]); last = len(ts)-1; m2 = 2*(n-1)
    post = (2, 3, 5, 7, 8) if near else (1, 3)
    def mat(i, j):
        k = j if j < n-1 else m2-1-j
        if i >= last or (near and i in (0, last-1)): return P
        return P if k in post else G
    c0 = (cab[0]+cab[1])/2; skin(p, rows, mat, lambda c: (c[0]*2, (c[1]-base-.1)*1.5, c[2]-c0))

def lamps(p, kind, side, top):
    shape, l, w, h, belt, r, ax, cab = kind; hw, end = w/2, l/2
    for s, m in ((1, L), (-1, S)):
        y = top(s*end)-.2; hh = .13 if shape != 'sport' else .08
        for x in (-1, 1): flat(p, (x*hw*.66, y, s*(end+.012)), (hw*.36, hh, .07), m, ry=x*s*.1); flat(p, (x*hw*.66, y, s*(end+.002)), (hw*.42, hh+.05, .07), D, ry=x*s*.1)
        patch(p, side, sorted((s*(end-.2), s*(end-.03))), (y-hh/2, y+hh/2), m, .008, 1)
    y = top(end)-.2; flat(p, (0, y, end+.02), (hw*.78, .15, .05), D); [flat(p, (0, y-.045+.045*k, end+.05), (hw*.76, .014, .012), M) for k in range(3)]
    flat(p, (0, .33, end+.055), (hw*1.1, .09, .04), R)
    for s in (-1, 1): flat(p, (0, .44, s*(end+.085)), (.5, .11, .015), K)

def car(name, kind, v):
    p = Lean(name); shape, l, w, h, belt, r, ax, cab = kind; hw, end = w/2, l/2; pick, van = shape == 'pickup', shape == 'van'; bed = .78; rnd = random.Random(name)
    top, side = body(p, kind, True); cabin(p, kind, True); lamps(p, kind, side, top)
    flat(p, (0, belt/2, 0), (w-.5, belt-.5, l-.5), R); flat(p, (0, .03, 0), (w*.86, .004, l-.6), R)  # il buio sotto e fra le ruote: queste auto non proiettano ombra
    for s in (-1, 1):
        for z in ax: tyre(p, s*(hw-.125), r, z, r, .21)
        p.box((s*(hw*.9+.1), belt+.08, cab[1]-.24), (.17, .13, .09), D, bevel=.006)
    e = min(cab[1]-.05 if not (pick or van) else cab[1]-.3, ax[1]-r*1.25); b = max(cab[0]+(.25 if not (pick or van) else .1), ax[0]+r*1.25); doors = [b, e] if pick or van or shape in ('sport','jeep') or l < 4 else [b, (b+e)/2, e]
    for z in doors: patch(p, side, (z-.01, z+.01), (.3, belt-.05), R, .004, 3)
    for z in doors[:-1]: patch(p, side, (z+.07, z+.23), (belt-.21, belt-.17), D, .02, 1)
    patch(p, side, (b, e), (.27, .285), R, .004, 1); patch(p, side, (ax[0]+r*1.3, ax[1]-r*1.3), (.44, .5), D, .012, 1)
    for z0 in (cab[1]+.03,): flat(p, (0, belt+.0, z0), (hw*1.4, .03, .06), D); [beam(p, (x, belt+.02, z0), (x+.5, belt+.05+.0, z0-.02), .018, D) for x in (-.55, .05)]
    p.hose([(-hw*.5,.24,-end+.5),(-hw*.5,.22,-end+.1),(-hw*.5,.21,-end-.06)], .03, M, 2, 6, False)
    if not (van or pick): patch_top(p, kind, top)
    if shape == 'sport':
        flat(p, (0, belt+.2, -end+.2), (w*.84, .035, .28), P); [flat(p, (s*w*.3, belt+.08, -end+.22), (.04, .22, .16), D) for s in (-1, 1)]; flat(p, (0, .24, end+.05), (w*.8, .03, .2), D)
    if van:
        z1 = cab[0]+.05; z0 = -end+.05; prof = [(-1,belt-.03),(-.99,h-.32),(-.93,h-.1),(-.78,h),(.78,h),(.93,h-.1),(.99,h-.32),(1,belt-.03)]
        p.rings([[(x*hw*.94*q, y if y < 1.2 else belt+(y-belt)*q2, z) for x, y in prof] for z, q, q2 in ((z0,.985,.97),(z0+.1,1,1),(z1,1,1))], P, bevel=0)
        for k in range(7): flat(p, (0, h+.008, mixf(z0+.3, z1-.2, k/6)), (hw*1.4, .02, .05), P)
        for s in (-1, 1):
            flat(p, (s*(hw*.945), 1.62, (z0+z1)/2), (.012, .34, z1-z0-.5), H if v else K); [flat(p, (s*(hw*.95), (belt+h-.35)/2, z), (.012, h-.4-belt, .02), R) for z in (-.55, .6)]; flat(p, (s*(hw*.955), belt+.12, .02), (.03, .03, 1.1), D); flat(p, (s*hw*.95, belt+.3, .45), (.03, .04, .16), D)
        flat(p, (0, (belt+h-.2)/2, z0-.0), (.02, h-.3-belt, .03), R); [flat(p, (s*.42, 1.95, z0+.02), (.56, .42, .05), G) for s in (-1, 1)]; flat(p, (-.12, 1.35, z0-.01), (.05, .2, .04), D)
        if v: [flat(p, (s*hw*.7, h+.06, -.8), (.05, .05, 2.6), D) for s in (-1, 1)]; [flat(p, (x, h+.1, -.8), (.09, .035, 2.9), M) for x in (-.35, .35)]; [flat(p, (0, h+.1, -2.1+k*.42), (.7, .03, .04), M) for k in range(7)]
    if pick:
        zc = (-end+cab[0])/2; ln = cab[0]+end; flat(p, (0, bed-.02, zc), (w-.3, .06, ln-.1), D); [flat(p, (x*.22, bed+.02, zc), (.06, .03, ln-.2), R) for x in range(-3, 4)]
        for s in (-1, 1): flat(p, (s*(hw-.12), bed+.17, zc), (.1, .4, ln-.1), P); flat(p, (s*(hw-.1), bed+.38, zc), (.15, .035, ln-.08), D)
        flat(p, (0, bed+.17, -end+.07), (w-.24, .38, .07), P); flat(p, (0, bed+.17, cab[0]-.08), (w-.24, .38, .06), P)
        for s in (-1, 1): p.hose([(s*.7,bed+.35,cab[0]-.12),(s*.68,h+.02,cab[0]-.1),(s*.4,h+.06,cab[0]-.1)], .03, D, 4, 6, False)
        flat(p, (0, h+.045, cab[0]-.1), (.9, .06, .06), D); y = bed+.02
        if v == 1:
            for c, d, m in (((-.4,y+.3,zc+.55),(.8,.6,.8),W),((.42,y+.25,zc+.55),(.68,.5,.7),W),((0,y+.25,zc-.5),(1.15,.5,.7),H),((-.35,y+.78,zc+.55),(.6,.36,.6),W)): p.box(c, d, m, bevel=.02); [flat(p, (c[0]+q*d[0], c[1], c[2]), (.06, d[1]+.02, d[2]+.02), D) for q in (-.3, .3)]
        if v == 2: [p.turn((x,y,zc+z), (x,y+.86,zc+z), [(0,.27),(.03,.285),(.05,.27),(.33,.27),(.35,.285),(.37,.27),(.65,.27),(.67,.285),(.69,.27),(.97,.27),(1,.285),(1,.25)], m, 12) for x, z, m in ((-.42,.55,P2),(.38,.55,H),(-.42,-.25,W),(.38,-.25,P2),(0,-1.0,H))]
        if v == 3: [p.turn((x,y+.02+u*.24,zc+z), (x+.02,y+.24+u*.24,zc+z), [(0,.24),(0,.33),(.2,.36),(.8,.36),(1,.33),(1,.22),(.5,.2)], R, 14) for x, z, u in ((-.4,.5,0),(.4,.5,0),(-.4,-.5,0),(.4,-.5,0),(-.1,.1,1),(.1,-.35,2))]
        if v == 4:  # telone teso sugli archi, legato ai fianchi
            rows = []
            for k in range(7): z = mixf(-end+.12, cab[0]-.12, k/6); q = .96 if k % 2 else 1; rows.append([(x*hw*.9, y0*(q if y0 > 1.3 else 1), z) for x, y0 in ((-1,bed+.3),(-.98,1.45),(-.7,1.66),(0,1.72),(.7,1.66),(.98,1.45),(1,bed+.3))])
            skin(p, rows, lambda i, j: H, lambda c: (c[0], c[1]-1, 0)); [skin(p, [[(x, bed+.3, z) for x, _, _ in rw], rw], lambda i, j: H, lambda c, s=s: (0, 0, s)) for rw, z, s in ((rows[0], -end+.12, -1), (rows[-1], cab[0]-.12, 1))]
        if v == 5:
            for x, z, u in ((-.42,.75,0),(.42,.75,0),(-.42,.2,0),(.42,.2,0),(-.42,-.4,0),(.42,-.4,0),(-.1,.5,1),(.15,-.1,1)):
                a = rnd.uniform(-.3,.3); c, s = math.cos(a), math.sin(a); ring = lambda dx, q: [(x+dx*c+zz*.24*q*s, y+u*.22+.26*(.5+(yy-.5)*q), zc+z-dx*s+zz*.24*q*c) for zz, yy in ((-1,.4),(-.6,1),(.6,1),(1,.4),(.7,0),(-.7,0))]; p.rings([ring(-.4,.5), ring(-.28,1), ring(.28,1), ring(.4,.5)], K, bevel=0)
    if shape in ('suv','jeep'):
        zm = (cab[2]+cab[3])/2; ln = cab[3]-cab[2]-.2
        for s in (-1, 1): flat(p, (s*hw*.66, h+.05, zm), (.045, .04, ln), D); [flat(p, (s*hw*.66, h+.015, zm+q*ln*.42), (.05, .06, .08), D) for q in (-1, 0, 1)]
        for q in (-.3, .3): flat(p, (0, h+.06, zm+q*ln), (w*.68, .03, .06), D)
        if v and shape == 'suv': p.box((-.15, h+.24, zm+.15), (.8, .32, 1.0), W, bevel=.03); p.box((.42, h+.2, zm+.1), (.36, .24, .7), H, bevel=.04); p.box((-.1, h+.47, zm), (.6, .16, .6), P2, bevel=.04); [flat(p, (0, h+.25, zm+q), (1.3, .36, .03), R) for q in (-.2, .4)]
    if shape == 'jeep':
        p.turn((0, belt+.02, -end-.02), (0, belt+.02, -end-.24), [(0,r*.6),(.1,r*.93),(.3,r*.97),(.8,r*.97),(1,r*.7),(.9,r*.6)], R, 14); p.turn((0, belt+.02, -end-.16), (0, belt+.02, -end-.24), [(0,r*.6),(.7,r*.55),(1,r*.15)], M, 10)
        for s in (-1, 1): flat(p, (s*(hw+.0), .42, (ax[0]+ax[1])/2), (.12, .05, 1.2), D)
        if v: flat(p, (0, belt+.56, end-.95), (1.3, .05, .1), D); [p.turn((x, h+.12, cab[3]-.05), (x, h+.12, cab[3]+.06), [(0,.09),(1,.1)], L, 10) for x in (-.5,-.17,.17,.5)]; flat(p, (0, h+.04, cab[3]-.03), (1.3, .05, .06), D)

def beam(p, a, b, w, m): a, b = Vector(a), Vector(b); p.turn(a, b, [(0, w/2), (1, w/2)], m, 4)
def patch_top(p, kind, top):
    """Fuga del cofano, a filo."""
    shape, l, w, h, belt, r, ax, cab = kind; z = cab[1]+.12
    for s in (-1, 1): a = (s*w*.36, top(z)+.036, z); b = (s*w*.33, top(l/2-.25)+.03, l/2-.25); beam(p, a, b, .016, R)

def far(name, kind):
    """Oltre un centinaio di metri: scocca, abitacolo, cassone, ruote e fari in meno di cento triangoli."""
    p = Lean(name); shape, l, w, h, belt, r, ax, cab = kind; hw, end = w/2, l/2; van = shape == 'van'; rear = belt if shape != 'pickup' else 1.0
    def prism(prof, a, m):  # (z, y) a cui corrisponde la mezza larghezza
        for i, ((z0, y0, x0), (z1, y1, x1)) in enumerate(zip(prof, prof[1:])): skin(p, [[(-x0,y0,z0),(x0,y0,z0)],[(-x1,y1,z1),(x1,y1,z1)]], lambda i_, j: m[i], lambda c: (0, c[1]-a, c[2]*.6))
    prism([(-end,.3,hw*.93),(-end,rear-.06,hw*.93),(-end+.12,rear,hw*.9),(cab[0],rear if shape == 'pickup' else belt,hw*.92),(cab[1],belt,hw*.92),(end-.15,belt-(.08 if van else .14),hw*.9),(end,belt-.24,hw*.9),(end,.3,hw*.93)], .6, (P,P,P,P,P,P,P))
    for s in (-1, 1): skin(p, [[(s*hw,.28,z) for z in (-end+.03,ax[0],0,ax[1],end-.03)], [(s*hw,mixf(.3,belt,.55),z) for z in (-end,ax[0],0,ax[1],end)], [(s*hw*.91,y,z) for z, y in ((-end+.1,rear),(ax[0],rear),(cab[0],belt),(cab[1],belt),(end-.1,belt-.14))]], lambda i, j: P if i or j else P, lambda c, s=s: (s, 0, 0))
    if van: p.rings([[(x*hw*q, y, z) for x, y in ((-.94,belt),(-.93,h-.12),(-.75,h),(.75,h),(.93,h-.12),(.94,belt))] for z, q in ((-end+.05,.98),(cab[0]+.02,1))], P, bevel=0)
    cabin(p, kind, False)
    for s in (-1, 1):
        for z in ax: skin(p, [[(s*(hw+.012), r+r*math.sin(TAU*k/6)*.98, z+r*math.cos(TAU*k/6)) for k in (2,1,0)], [(s*(hw+.012), r-r*math.sin(TAU*k/6)*.98, z+r*math.cos(TAU*k/6)) for k in (2,1,0)]], lambda i, j: R, lambda c, s=s: (s, 0, 0))
    for s, m in ((1, L), (-1, S)):
        for x in (-1, 1): q = belt-.3 if s > 0 else rear-.2; skin(p, [[(x*hw*a, y, s*(end+.012)) for a in (.45,.88)] for y in (q-.06, q+.07)], lambda i, j: m, lambda c, s=s: (0, 0, s))
    skin(p, [[(-hw*.95,.05,-end+.1),(hw*.95,.05,-end+.1)],[(-hw*.95,.05,end-.1),(hw*.95,.05,end-.1)]], lambda i, j: R, lambda c: (0, 1, 0))

def cars(size):
    """Tutte le auto, già dipinte. In `size` finisce la scatola di ogni modello, la più grande fra le varianti."""
    tempra.EDGES = True; tempra.parts.clear()
    for name, kind in KINDS.items():
        for v in range(VARIANTS.get(kind[0], 1)): car(f'{name}-{v}', kind, v)
        far(f'{name}-lontana', kind)
    c = colors((.86,.86,.86), (.05,.11,.17), accent=(.085,.095,.055), mark=(.42,.38,.29), lens=(.6,.58,.48), red=(.17,.105,.055), glass=(.012,.018,.026)); c[M] = (.26,.26,.255)
    c[S] = (.22,.014,.01)
    return vertici.build(tempra.parts, {i: 'tinta' if i == P else 'fisso' for i in range(11)}, vertici.painter(c, dirt=.55), reach=.5)
