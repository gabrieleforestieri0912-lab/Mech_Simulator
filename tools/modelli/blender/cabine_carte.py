"""Texture delle cabine: `cabina-carte` (quadranti, schermi delle pareti, targhette, carte), `cabina-grana` (metallo, vernice e
tessuto in tre canali, ripetibile) e `cabina-vetro` (aloni e crepa). Tutto è disegnato con mesh e testi di Blender e fotografato dritto.
blender -b --factory-startup -P cabine_carte.py -- <src/assets/textures>"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

PX = 2048
NOMI = {  # targhetta di ogni telaio: nome e casa, come nel catalogo
    'chassis-aegis-7': ('AEGIS-7 BASTION', 'Aegis Dynamics'), 'chassis-viper-9': ('VIPER-9 STILETTO', 'ricognitore leggero'), 'chassis-titan-3': ('KODIAK-3 COLOSSUS', "nucleo d'assedio"),
    'chassis-nomad-4': ('NOMAD-4 WARDEN', 'presidio e pattuglia'), 'chassis-shrike-6': ('SHRIKE-6 HARRIER', 'incursore'), 'chassis-corvus-8': ('CORVUS-8 BROADSIDE', 'fuoco di supporto'),
    'chassis-taurus-6': ('TAURUS-6 BREACHER', 'sfondamento'), 'chassis-ironclad-gr1': ('IRONCLAD GR-1', 'casamatta a vapore'), 'chassis-tempra-t1': ('TEMPRA T-1', 'la Fonderia'),
    'chassis-arachne-q4': ('ARACHNE Q-4', 'carapace'), 'chassis-hawk-m1': ('HAWK M-1 CAMO', 'assalto mimetico'), 'chassis-pike-p0': ('PIKE P-0', 'contraereo'),
    'chassis-paladin-d1': ('PALADIN D-1', 'il cavaliere'), 'chassis-treader-t1': ('TREADER T-1', 'ricognizione'), 'chassis-arachne-q6': ('ARACHNE Q-6', 'il colosso'),
    'chassis-araldo-a6': ('ARALDO A-6', "mech d'assalto"), 'chassis-medusa-m8': ('MEDUSA M-8', 'Meridian Dynamics'), 'chassis-demolitore-d9': ('DEMOLITORE D-9', 'Ferrum Atlas'),
    'chassis-falcata-f7': ('FALCATA F-7', 'Orbital Foundries'), 'chassis-scorpione-s4': ('SCORPIONE S-4', 'Korvax Heavy Industries'), 'chassis-grifone-g8': ('GRIFONE G-8', 'Meridian Dynamics')}
QUADRANTI = {'fuel': ('carburante', ['0', '½', '1'], (0, .15)), 'battery': ('batteria', ['0', '½', '1'], (0, .2)), 'heat': ('calore armi', ['0', '½', '1'], (.75, 1)), 'speed': ('km/h', ['0', '50', '100'], None),
             'olio': ('bar olio', ['0', '80', '160'], (.8, 1)), 'aria': ('aria', ['0', '5', '10'], (0, .2)), 'giri': ('giri x100', ['0', '15', '30'], (.85, 1)), 'volt': ('volt', ['20', '28', '36'], (0, .15))}
SCHERMI = ['onda', 'mappa', 'barre', 'testo', 'radar', 'orizzonte', 'griglia', 'schema']
CARTELLI = {'pericolo': ('Non toccare con il mech in marcia', '#c79a26', '#17181a'), 'espulsione': ('Espulsione: tirare forte', '#8f2b22', '#f0ebe0'), 'fusibili': ('Fusibili: radar, armi, gambe, luci', '#1a1d20', '#c9c6ba'),
            'idraulica': ('Idraulica: 160 bar', '#d8d5c6', '#20242a'), 'ossigeno': ('Ossigeno', '#2d6a54', '#f0efe6'), 'radio': ('Radio: canale 7', '#1a1d20', '#c9c6ba'), 'sfiato': ('Sfiato: aprire piano', '#c79a26', '#17181a'),
            'generale': ('Generale', '#8f2b22', '#f0ebe0'), 'armi': ('Sicura armi', '#c79a26', '#17181a'), 'luci': ('Luci', '#1a1d20', '#c9c6ba'), 'estintore': ('Estintore', '#8f2b22', '#f0ebe0')}

def riquadri():
    """Dove sta ogni figura, in pixel dall'alto: la usa anche chi modella le cabine."""
    r = {k: (i * 256, 0, 256, 256) for i, k in enumerate(QUADRANTI)}
    r.update({k: (i * 256, 256, 256, 256) for i, k in enumerate(SCHERMI)})
    r.update({'lista': (0, 512, 384, 560), 'foto': (400, 512, 300, 340), 'bianco': (416, 880, 32, 32), 'mappa-carta': (720, 512, 512, 512)})
    for i, k in enumerate(NOMI): r[k] = (1264 + i % 2 * 392, 512 + i // 2 * 104, 376, 88)
    for i, k in enumerate(CARTELLI): r[k] = (i % 2 * 616, 1104 + i // 2 * 104, 600, 88)
    return r

class Foglio:
    """Disegno piatto: unità = pixel, y in giù, un colore per materiale; ogni figura sta sopra la precedente."""
    def __init__(s, w, h):
        bpy.ops.wm.read_factory_settings(use_empty=True); s.w, s.h, s.z, s.mats = w, h, 0, {}
        c = bpy.data.scenes[0]; c.render.engine = 'CYCLES'; c.cycles.samples = 12; c.cycles.use_denoising = False; c.cycles.transparent_max_bounces = 64; c.view_settings.view_transform = 'Standard'; c.render.film_transparent = True
        c.render.resolution_x, c.render.resolution_y = w, h; cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(w, h); cam.clip_end = 1e4; o = bpy.data.objects.new('c', cam); o.location = (w / 2, -h / 2, 5000); c.collection.objects.link(o); c.camera = o
    def mat(s, color, alpha=1):
        k = (color, round(alpha, 3))
        if k not in s.mats:
            m = s.mats[k] = bpy.data.materials.new('m'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear(); e = n.new('ShaderNodeEmission'); q = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
            e.inputs[0].default_value = (*[v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in q], 1); o = n.new('ShaderNodeOutputMaterial'); out = e.outputs[0]
            if alpha < 1: t = n.new('ShaderNodeBsdfTransparent'); x = n.new('ShaderNodeMixShader'); x.inputs[0].default_value = alpha; l.new(t.outputs[0], x.inputs[1]); l.new(out, x.inputs[2]); out = x.outputs[0]
            l.new(out, o.inputs[0])
        return s.mats[k]
    def poly(s, faces, color, alpha=1):
        s.z += .1; me = bpy.data.meshes.new('p'); vs = [(x, -y, s.z) for f in faces for x, y in f]; ix = []; k = 0
        for f in faces: ix.append(range(k, k + len(f))); k += len(f)
        me.from_pydata(vs, [], ix); me.materials.append(s.mat(color, alpha)); bpy.context.collection.objects.link(bpy.data.objects.new('p', me))
    def rect(s, x, y, w, h, color, alpha=1): s.poly([[(x, y), (x + w, y), (x + w, y + h), (x, y + h)]], color, alpha)
    def disc(s, x, y, r, color, alpha=1, n=64): s.poly([[(x + r * math.cos(TAU * k / n), y + r * math.sin(TAU * k / n)) for k in range(n)]], color, alpha)
    def line(s, pts, w, color, alpha=1):
        f = []
        for (a, b), (c, d) in zip(pts, pts[1:]):
            l = math.hypot(c - a, d - b) or 1; nx, ny = -(d - b) / l * w / 2, (c - a) / l * w / 2; f.append([(a + nx, b + ny), (c + nx, d + ny), (c - nx, d - ny), (a - nx, b - ny)])
        s.poly(f, color, alpha)
    def arc(s, x, y, r, a, b, w, color, alpha=1): n = max(6, int(abs(b - a) * 14)); s.line([(x + r * math.cos(a + (b - a) * k / n), y + r * math.sin(a + (b - a) * k / n)) for k in range(n + 1)], w, color, alpha)
    def text(s, t, x, y, size, color, align='CENTER', width=None):
        s.z += .1; c = bpy.data.curves.new('t', 'FONT'); c.body = t; c.size = size * 1.25; c.align_x = align; c.align_y = 'CENTER'; c.materials.append(s.mat(color)); o = bpy.data.objects.new('t', c); o.location = (x, -y, s.z); bpy.context.collection.objects.link(o)
        if width: bpy.context.view_layer.update(); o.scale.x = min(1, width / max(1, o.dimensions.x))
    def shoot(s, path, mode='RGB', quality=90):
        r = bpy.context.scene.render; r.image_settings.file_format = 'WEBP'; r.image_settings.color_mode = mode; r.image_settings.quality = quality; r.filepath = path; bpy.ops.render.render(write_still=True); print('SCRITTO', path, os.path.getsize(path) // 1024, 'KB')
TAU = 2 * math.pi

def carte(out):
    f = Foglio(PX, PX); R = riquadri(); rnd = random.Random(3); f.rect(0, 0, PX, PX, '#14171a')
    for k, (label, marks, red) in QUADRANTI.items():
        x, y, *_ = R[k]; c, d = x + 128, y + 128; f.disc(c, d, 126, '#0d1011'); at = lambda t: math.pi * (.75 + t * 1.5)
        if red: f.arc(c, d, 106, at(red[0]), at(red[1]), 12, '#b8382f')
        for q in range(21): a = at(q / 20); l = q % 5 == 0; f.line([(c + math.cos(a) * 112, d + math.sin(a) * 112), (c + math.cos(a) * (88 if l else 100), d + math.sin(a) * (88 if l else 100))], 6 if l else 3, '#e4e2d6')
        for q, m in enumerate(marks): a = at(q / (len(marks) - 1)); f.text(m, c + math.cos(a) * 62, d + math.sin(a) * 62, 28, '#e4e2d6')
        f.text(label, c, d + 80, 23, '#b9b7aa')
    # Schermi delle pareti: fermi, ma dicono qualcosa.
    ink, dim, warn = '#5fe3d0', '#1f6f74', '#f0a640'
    for k in SCHERMI: x, y, w, h = R[k]; f.rect(x + 2, y + 2, w - 4, h - 4, '#06222b'); f.rect(x + 2, y + 2, w - 4, 26, '#0c3a45')
    x, y, *_ = R['onda']; f.text('vibrazioni', x + 14, y + 15, 17, ink, 'LEFT')
    for j in range(3): f.line([(x + 12 + i * 4, y + 72 + j * 66 + 24 * math.sin(i * .35 + j) * math.exp(-((i - 20 - j * 12) / 14) ** 2) + rnd.uniform(-3, 3)) for i in range(58)], 3, [ink, warn, '#38c8e6'][j])
    x, y, *_ = R['mappa']; f.text('settore 4', x + 14, y + 15, 17, ink, 'LEFT')
    for i in range(1, 7): f.line([(x + 6, y + 30 + i * 32), (x + 250, y + 30 + i * 32)], 1.5, dim); f.line([(x + i * 36, y + 30), (x + i * 36, y + 250)], 1.5, dim)
    for _ in range(26): a, b = rnd.randrange(6), rnd.randrange(6); f.rect(x + 12 + a * 36, y + 36 + b * 32, rnd.randint(12, 28), rnd.randint(10, 24), '#2a8f96')
    f.poly([[(x + 128, y + 130), (x + 138, y + 154), (x + 118, y + 154)]], warn)
    x, y, *_ = R['barre']; f.text('carico assi', x + 14, y + 15, 17, ink, 'LEFT')
    for i in range(9): h = rnd.uniform(40, 180); f.rect(x + 16 + i * 26, y + 236 - h, 18, h, warn if h > 160 else ink); f.rect(x + 16 + i * 26, y + 240, 18, 4, dim)
    x, y, *_ = R['testo']; f.text('diario di bordo', x + 14, y + 15, 17, ink, 'LEFT')
    for i, t in enumerate(['04:12 pompe in linea', '04:12 gambe: ok', '04:13 radar: ok', '04:15 giunto 3 caldo', '04:16 filtro al 62%', '04:18 vento da ovest', '04:21 armi in sicura', '04:22 in attesa']): f.text(t, x + 14, y + 48 + i * 26, 16, warn if 'caldo' in t else ink, 'LEFT')
    x, y, *_ = R['radar']; f.disc(x + 128, y + 128, 124, '#04181c')
    for r in (40, 80, 120): f.arc(x + 128, y + 128, r, 0, TAU, 2, dim)
    f.poly([[(x + 128, y + 128)] + [(x + 128 + 120 * math.cos(-1.9 + q * .05), y + 128 + 120 * math.sin(-1.9 + q * .05)) for q in range(12)]], ink, .35); f.line([(x + 8, y + 128), (x + 248, y + 128)], 1.5, dim); f.line([(x + 128, y + 8), (x + 128, y + 248)], 1.5, dim)
    for a, r in ((.6, 60), (2.4, 96), (4.1, 34), (5.2, 104)): f.disc(x + 128 + r * math.cos(a), y + 128 + r * math.sin(a), 6, warn)
    x, y, *_ = R['orizzonte']; f.rect(x + 2, y + 28, 252, 100, '#2a6f9c'); f.poly([[(x + 2, y + 150), (x + 254, y + 118), (x + 254, y + 254), (x + 2, y + 254)]], '#6b4a26'); f.line([(x + 2, y + 150), (x + 254, y + 118)], 4, '#e4e2d6')
    for i in (-2, -1, 1, 2): f.line([(x + 100, y + 134 + i * 26), (x + 156, y + 134 + i * 26)], 3, '#e4e2d6')
    f.line([(x + 60, y + 134), (x + 104, y + 134)], 7, warn); f.line([(x + 152, y + 134), (x + 196, y + 134)], 7, warn)
    x, y, *_ = R['griglia']; f.text('circuiti', x + 14, y + 15, 17, ink, 'LEFT')
    for i in range(48): f.rect(x + 14 + i % 8 * 29, y + 40 + i // 8 * 35, 22, 26, ['#2f9f8f', '#2f9f8f', '#2f9f8f', '#1a4a50', warn, '#ff4a38'][rnd.randrange(6) if rnd.random() < .5 else 0])
    x, y, *_ = R['schema']; f.text('telaio', x + 14, y + 15, 17, ink, 'LEFT')
    for a, b, c, d in ((88, 60, 80, 62), (58, 66, 24, 70), (174, 66, 24, 70), (92, 128, 26, 100), (138, 128, 26, 100), (108, 40, 40, 18)): f.line([(x + a, y + b), (x + a + c, y + b), (x + a + c, y + b + d), (x + a, y + b + d), (x + a, y + b)], 3, warn if a == 174 else ink)
    # Carte.
    x, y, w, h = R['lista']; f.rect(x, y, w, h, '#d9d6c8'); f.text('Prima dello sgancio', x + 24, y + 44, 32, '#23262a', 'LEFT')
    for k, t in enumerate(['Batteria su interno', 'Pressione idraulica', 'Sicure armi inserite', 'Tubo aria collegato', 'Cinture strette', 'Radio sul canale 7', 'Fumogeni armati', 'Cavi: attendere verde', 'Peso sulle gambe', 'Sicure armi tolte']):
        q = y + 100 + k * 44; f.line([(x + 26, q - 11), (x + 48, q - 11), (x + 48, q + 11), (x + 26, q + 11), (x + 26, q - 11)], 2.5, '#23262a'); f.text(t, x + 62, q, 24, '#23262a', 'LEFT')
        if k < 8: f.line([(x + 28, q), (x + 36, q + 9), (x + 54, q - 18)], 4, '#2f4f8c')
    f.arc(x + 300, y + 470, 52, 0, 5.6, 7, '#7a6640', .25)
    x, y, w, h = R['foto']; f.rect(x, y, w, h, '#e8e5da')
    for k in range(32): t = k / 31; a, b = ((0x4d, 0x60, 0x76), (0xd7, 0x9a, 0x62)) if t < .65 else ((0xd7, 0x9a, 0x62), (0x8a, 0x56, 0x38)); u = t / .65 if t < .65 else (t - .65) / .35; f.rect(x + 16, y + 16 + k * 254 / 32, w - 32, 254 / 32 + .5, '#%02x%02x%02x' % tuple(round(p + (q - p) * u) for p, q in zip(a, b)))
    f.rect(x + 16, y + 232, w - 32, 38, '#1d1a1a')
    for a, b, c, d in ((104, 78, 92, 62), (80, 88, 22, 56), (198, 88, 22, 56), (112, 138, 24, 94), (164, 138, 24, 94), (126, 60, 46, 22), (52, 214, 7, 22), (68, 214, 7, 22)): f.rect(x + a, y + b, c, d, '#1d1a1a')
    for a in (55.5, 71.5): f.disc(x + a, y + 210, 5, '#1d1a1a')
    f.text('la prima uscita, 2029', x + 28, y + 304, 23, '#3a3f52', 'LEFT')
    x, y, w, h = R['bianco']; f.rect(x, y, w, h, '#ffffff')
    x, y, w, h = R['mappa-carta']; f.rect(x, y, w, h, '#cfc6a6')
    for i in range(14): cx, cy = x + rnd.uniform(60, 450), y + rnd.uniform(60, 450); [f.line([(min(x + w, max(x, cx + r * (1 + .25 * math.sin(3 * a + i)) * math.cos(a))), min(y + h, max(y, cy + r * math.sin(a) * (1 + .2 * math.cos(2 * a + i))))) for a in [TAU * q / 40 for q in range(41)]], 1.6, '#9c7f4e') for r in (22, 40, 60)]
    f.line([(x, y + 300), (x + 160, y + 270), (x + 300, y + 330), (x + w, y + 250)], 12, '#7d9fb0'); f.line([(x + 210, y), (x + 230, y + 200), (x + 190, y + h)], 7, '#a8503a')
    for i in range(1, 8): f.line([(x + i * 64, y), (x + i * 64, y + h)], 1.2, '#6b6650', .6); f.line([(x, y + i * 64), (x + w, y + i * 64)], 1.2, '#6b6650', .6)
    f.arc(x + 330, y + 190, 46, 0, TAU, 6, '#a5281e'); f.text('qui', x + 390, y + 150, 34, '#a5281e')
    for k, (name, maker) in NOMI.items(): x, y, w, h = R[k]; f.rect(x, y, w, h, '#a49a80'); f.rect(x + 5, y + 5, w - 10, h - 10, '#23262a'); f.text(name, x + w / 2, y + 32, 34, '#d8cfb4', width=w - 40); f.text(maker, x + w / 2, y + 66, 21, '#a49a80', width=w - 60)
    for k, (t, ground, col) in CARTELLI.items(): x, y, w, h = R[k]; f.rect(x, y, w, h, ground); f.text(t, x + w / 2, y + h / 2, 36, col, width=w - 40)
    f.shoot(os.path.join(out, 'cabina-carte.webp'))

def vetro(out):
    """A sinistra polvere e aloni, a destra l'impatto con le sue crepe."""
    f = Foglio(1024, 512); rnd = random.Random(8)
    for _ in range(60):
        a, x, r, w = rnd.uniform(1.15, 1.5) * math.pi, rnd.uniform(130, 330), 260 + rnd.uniform(0, 240), rnd.uniform(6, 22); b = a + rnd.uniform(.12, .3) * math.pi
        if x + r * math.cos(b) < 490 and x + r * math.cos(a) > 20: f.arc(x, 560 + rnd.uniform(0, 200), r, a, b, w, '#e6eef2', rnd.uniform(.015, .035))
    for _ in range(420): f.disc(rnd.uniform(4, 506), rnd.uniform(4, 508), rnd.uniform(.5, 1.3), '#f0f0e8', rnd.choice((.08, .14, .2)), 6)
    for _ in range(14): x, y = rnd.uniform(50, 460), rnd.uniform(50, 460); f.line([(x, y), (x + rnd.uniform(-45, 45), y + rnd.uniform(-20, 20))], .8, '#f5fafc', .18)
    f.poly([[(512, 0), (560, 0), (560, 1), (512, 1)]], '#ffffff', .01); c, d = 768, 256; rays = [k / 15 * TAU + rnd.uniform(0, .3) for k in range(15)]
    for r in range(20): f.disc(c, d, 58 * (1 - r / 20), '#f0f7fa', .07)
    for angle in rays:
        a, x, y, n = angle, c + math.cos(angle) * 12, d + math.sin(angle) * 12, rnd.randint(5, 11)
        for s in range(n):
            a += rnd.uniform(-.25, .25); q = rnd.uniform(14, 30); u, v = x + math.cos(a) * q, y + math.sin(a) * q
            if math.hypot(u - c, v - d) > 246: break
            f.line([(x + 1.6, y + 1.6), (u + 1.6, v + 1.6)], 2.2 * (1 - s / n) + .7, '#0c1216', .7 - s / n * .45); f.line([(x, y), (u, v)], 2.8 * (1 - s / n) + .7, '#f0f8fc', .95 - s / n * .5); x, y = u, v
    for r in (38, 66, 104):
        for a, b in zip(rays, rays[1:]):
            if rnd.random() > .45: f.arc(c, d, r + rnd.uniform(0, 6), a, b, 1, '#ebf5fa', .42)
    f.shoot(os.path.join(out, 'cabina-vetro.webp'), 'RGBA', 88)

def grana(out):
    """Un riquadro di 40 cm: rosso metallo spazzolato e graffiato, verde vernice a buccia d'arancia con le scrostature, blu tessuto. 0,5 è neutro."""
    import trame; bpy.ops.wm.read_factory_settings(use_empty=True); m, r = trame.material('grana', 4, 4); M = r.math
    metal = M('ADD', M('MULTIPLY', r.noise(60, 3, stretch=(14, 1)), .5), M('MULTIPLY', r.noise(5, 5), .35)); scratch = r.step(r.noise(26, 2, seed=4, stretch=(1, 9), distort=.4), .66, .7, 0, .25); metal = M('ADD', M('ADD', metal, scratch), .07)
    chip = r.step(r.noise(9, 8, .7, seed=2), .63, .66, 0, .42); paint = M('SUBTRACT', M('ADD', M('MULTIPLY', r.noise(90, 2, seed=1), .22), M('MULTIPLY', r.noise(3, 6, seed=6), .5)), M('SUBTRACT', chip, .15))
    k = 2 * math.pi / 4 * 40; wave = M('MULTIPLY', M('SINE', M('MULTIPLY', r.x, k)), M('SINE', M('MULTIPLY', r.y, k))); cloth = M('ADD', M('ADD', M('MULTIPLY', wave, .2), M('MULTIPLY', r.noise(6, 5, seed=9), .45)), .27)
    j = r.node('ShaderNodeCombineColor')
    for i, v in enumerate((metal, paint, cloth)): r.put(v, j.inputs[i])
    r.surface(j.outputs[0]); bpy.ops.mesh.primitive_plane_add(size=12); bpy.context.object.data.materials.append(m); g = trame.shoot(4, 4, 512, samples=16); print('MEDIA', g['colore'].mean((0, 1))); trame.write(os.path.join(out, 'cabina-grana.webp'), g['colore'], 86)

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]; todo = args[1:] or ['carte', 'vetro', 'grana']
    for name in todo: globals()[name](args[0])
