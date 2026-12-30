# Flow: Build a character from a specification and export the finished mesh and rig.
# Works with: the character specification and surface library.
# char-rig/rig.py - the Harness Kit's character rig: a 3D character built in Blender from a spec (JSON), by script.
#
#   python rig.py -- <spec.json> <out folder> [--views 330,0,90] [--head] [--samples 48] [--export] [--size 1024]
#
# Run with a Python that has `bpy` (pip install bpy==5.2.3) or with Blender itself:
#   blender -b -P rig.py -- <spec.json> <out> ...
# It writes <out>/view-<angle>.png (a turntable for the eye check), <out>/<id>.blend, and with --export the runtime
# files <out>/<id>.json, <id>.bin, <id>.webp, <id>-n.webp that char-model.js loads into three.js (see README.md).
#
# A spec names a character's materials and parts; every part is a plain shape (loft, ball, tube, torus, cylinder, box)
# or a helper made of them (eyes, glasses, beak, shell, sheet, patch, limb, webfoot, bow). Units are metres, z up, the
# character stands on z 0 and faces -Y. `sym: true` on a part builds it again mirrored across x.
import bpy, bmesh, math, sys, os, json, struct, shutil
from mathutils import Vector, Matrix

# Arguments forwarded to the model builder.
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
# Read an optional argument with a fallback value.
def flag(name, default=None):
    if name in ARGS:
        i = ARGS.index(name)
        return ARGS[i + 1] if i + 1 < len(ARGS) and not ARGS[i + 1].startswith('--') else True
    return default

# ---------------------------------------------------------------------------------------------------- MATERIALS
# Find the material shader for surface adjustments.
def _bsdf(m): return m.node_tree.nodes['Principled BSDF']
# Provide texture coordinates to the shader graph.
def _coord(nt, out='Object'):
    tc = nt.nodes.new('ShaderNodeTexCoord'); return tc.outputs[out]
# Connect texture relief to the material normal.
def _bump(m, tex_out, strength, dist):
    nt = m.node_tree; bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = strength; bp.inputs['Distance'].default_value = dist
    nt.links.new(tex_out, bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], _bsdf(m).inputs['Normal'])
# Blend two surface colors using procedural variation.
def _noise_color(m, c1, c2, scale, lo=0.3, hi=0.7):
    nt = m.node_tree; n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 8
    nt.links.new(_coord(nt), n.inputs['Vector'])
    r = nt.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
    e[0].color = (*c1, 1); e[1].color = (*c2, 1); e[0].position = lo; e[1].position = hi
    nt.links.new(n.outputs['Fac'], r.inputs['Fac']); nt.links.new(r.outputs['Color'], _bsdf(m).inputs['Base Color'])
    return r

def material(name, d):
    """d: {preset, color, colors, rough, metal, coat, sheen, sss, scale, bump, count}. Presets:
    plain, glossy, metal, glass-free eye (eye), feather (fine scale bump), scales (scalloped feathers or fish scales),
    fur (streaky noise), cloth (fine weave), velvet, leather (mottled, worn), stripes (vertical stripes round the body)."""
    m = bpy.data.materials.new(name); m.use_nodes = True; b = _bsdf(m); nt = m.node_tree
    p = d.get('preset', 'plain'); col = d.get('color', (0.6, 0.6, 0.6)); cols = d.get('colors')
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = d.get('rough', {'glossy': 0.3, 'metal': 0.25, 'eye': 0.1, 'leather': 0.6, 'velvet': 0.8}.get(p, 0.6))
    if p == 'metal' or d.get('metal'): b.inputs['Metallic'].default_value = 1.0
    if d.get('coat') or p in ('glossy', 'eye'): b.inputs['Coat Weight'].default_value = d.get('coat', 0.3 if p == 'glossy' else 1.0)
    if d.get('sheen') or p in ('feather', 'scales', 'velvet', 'fur'): b.inputs['Sheen Weight'].default_value = d.get('sheen', 0.6)
    if d.get('spec') is not None: b.inputs['Specular IOR Level'].default_value = d['spec']   # below 0.5 for a matte black that must stay black
    if d.get('sheenTint'): b.inputs['Sheen Tint'].default_value = (*d['sheenTint'], 1)
    if d.get('sss'):  # skin-like light, kept to millimetres so it softens without washing the surface's detail away
        b.inputs['Subsurface Weight'].default_value = d['sss']; b.inputs['Subsurface Scale'].default_value = d.get('sss_mm', 3) / 1000
    if p == 'feather':
        v = nt.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = d.get('scale', 140); nt.links.new(_coord(nt), v.inputs['Vector'])
        _bump(m, v.outputs['Distance'], d.get('bump', 0.05), 0.003)
    elif p == 'scales':
        v = nt.nodes.new('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Scale'].default_value = d.get('scale', 38)
        nt.links.new(_coord(nt), v.inputs['Vector']); _bump(m, v.outputs['Distance'], d.get('bump', 0.7), 0.01)
        if cols:  # each scale's edge picks up the second colour (a gold-edged black feather)
            r = nt.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
            e[0].color = (*cols[1], 1); e[0].position = 0.0; e[1].color = (*cols[0], 1); e[1].position = d.get('edge', 0.06)
            nt.links.new(v.outputs['Distance'], r.inputs['Fac']); nt.links.new(r.outputs['Color'], b.inputs['Base Color'])
    elif p == 'fur':
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = d.get('scale', 60); n.inputs['Detail'].default_value = 10
        mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 6); nt.links.new(_coord(nt), mp.inputs['Vector']); nt.links.new(mp.outputs[0], n.inputs['Vector'])
        _bump(m, n.outputs['Fac'], d.get('bump', 0.3), 0.004)
        if cols: _noise_color(m, cols[0], cols[1], d.get('scale', 60) / 6)
    elif p in ('cloth', 'velvet'):
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = d.get('scale', 500); nt.links.new(_coord(nt), n.inputs['Vector'])
        _bump(m, n.outputs['Fac'], d.get('bump', 0.06), 0.002)
        if cols: _noise_color(m, cols[0], cols[1], 4)
    elif p == 'leather':
        if cols: _noise_color(m, cols[0], cols[1], d.get('scale', 7))
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 45; nt.links.new(_coord(nt), n.inputs['Vector'])
        _bump(m, n.outputs['Fac'], d.get('bump', 0.3), 0.002)
    elif p == 'stripes':
        sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(_coord(nt), sx.inputs[0])
        at = nt.nodes.new('ShaderNodeMath'); at.operation = 'ARCTAN2'; nt.links.new(sx.outputs['X'], at.inputs[0]); nt.links.new(sx.outputs['Y'], at.inputs[1])
        mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = d.get('count', 26) / (2 * math.pi); nt.links.new(at.outputs[0], mu.inputs[0])
        fr = nt.nodes.new('ShaderNodeMath'); fr.operation = 'FRACT'; nt.links.new(mu.outputs[0], fr.inputs[0])
        r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.interpolation = 'CONSTANT'; e = r.color_ramp.elements
        e[0].color = (*cols[0], 1); e[1].position = d.get('split', 0.55); e[1].color = (*cols[1], 1)
        nt.links.new(fr.outputs[0], r.inputs['Fac']); nt.links.new(r.outputs['Color'], b.inputs['Base Color'])
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 500; nt.links.new(_coord(nt), n.inputs['Vector']); _bump(m, n.outputs['Fac'], 0.06, 0.002)
    elif p == 'vane':
        # a real feather's vane, read from the blade's own UVs (featherrow): fine barbs slanting off a darker shaft, an
        # edge in `edge` colour (`rim` wide; a black swan's grey fringe, a painted gold line), the tip a shade lighter
        uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'vane'; sp = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(uv.outputs[0], sp.inputs[0])
        # Add a math operation to the material graph.
        def M(op, a, b=None, v=None):
            n = nt.nodes.new('ShaderNodeMath'); n.operation = op
            for i, x in enumerate((a, b)):
                if x is None: continue
                if isinstance(x, (int, float)): n.inputs[i].default_value = x
                else: nt.links.new(x, n.inputs[i])
            return n.outputs[0]
        across = M('ABSOLUTE', M('SUBTRACT', sp.outputs['X'], 0.5)); across = M('MULTIPLY', across, 2.0)   # 0 at the shaft, 1 at the edge
        tipv = sp.outputs['Y']
        outline = M('MAXIMUM', across, tipv)   # 1 on the blade's edge and at its tip
        rim = M('GREATER_THAN', outline, 1.0 - d.get('rim', 0.12))
        shaft = M('LESS_THAN', across, d.get('shaft', 0.06))
        base = (*col, 1); edge = (*d.get('edge', [c * 1.6 for c in col]), 1); sh = (*d.get('shaftColor', [c * 0.6 for c in col]), 1)
        m1 = nt.nodes.new('ShaderNodeMix'); m1.data_type = 'RGBA'; m1.inputs[6].default_value = base; m1.inputs[7].default_value = edge; nt.links.new(rim, m1.inputs['Factor'])
        m2 = nt.nodes.new('ShaderNodeMix'); m2.data_type = 'RGBA'; nt.links.new(m1.outputs[2], m2.inputs[6]); m2.inputs[7].default_value = sh; nt.links.new(shaft, m2.inputs['Factor'])
        nt.links.new(m2.outputs[2], b.inputs['Base Color'])
        if d.get('edgeMetal'): nt.links.new(rim, b.inputs['Metallic'])
        # barbs: fine lines slanting from the shaft toward the tip
        barb = M('ADD', M('MULTIPLY', across, 1.0), M('MULTIPLY', tipv, d.get('slant', 1.6)))
        w = nt.nodes.new('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.inputs['Scale'].default_value = d.get('barbs', 60); w.inputs['Distortion'].default_value = 1.5
        cx = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(barb, cx.inputs['X']); nt.links.new(cx.outputs[0], w.inputs['Vector'])
        _bump(m, w.outputs['Fac'], d.get('bump', 0.25), 0.0015)
    elif p == 'scutes':
        # a bird's leg or foot skin: small plates (scutes) in rows, darker and rougher in the creases between them, a
        # soft
        # sheen on each plate (references: a goose's lower leg and toes; no CC0 scan of this exists)
        mp = nt.nodes.new('ShaderNodeMapping'); k = 1.0 / d.get('plate', 0.005); mp.inputs['Scale'].default_value = (k, k, k * d.get('rows', 0.8))
        nt.links.new(_coord(nt), mp.inputs['Vector'])
        v = nt.nodes.new('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Randomness'].default_value = 0.6; nt.links.new(mp.outputs[0], v.inputs['Vector'])
        r = nt.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
        crease = d.get('crease', [c * 0.55 for c in col])
        e[0].color = (*crease, 1); e[0].position = 0.0; e[1].color = (*col, 1); e[1].position = d.get('edge', 0.12)
        nt.links.new(v.outputs['Distance'], r.inputs['Fac']); nt.links.new(r.outputs['Color'], b.inputs['Base Color'])
        _bump(m, v.outputs['Distance'], d.get('bump', 0.6), 0.004)
    elif p == 'tex':
        # a painted surface from the library (textures/<src>.webp), wrapped on by box projection in metres
        tex_mat(m, d)
    elif cols:
        _noise_color(m, cols[0], cols[1], d.get('scale', 6))
    if d.get('detail'): detail_normal(m, d['detail'])
    if p not in ('metal', 'eye') and not d.get('clean'): grime(m, d.get('grime', 0.35))
    if p == 'leather' and d.get('wear', 0.5): scuff(m, d.get('wear', 0.5))
    return m

# Directory containing the rig surface textures.
TEXDIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'textures')
# Build the surface material from its texture description.
def tex_mat(m, d):
    nt = m.node_tree; b = _bsdf(m)
    mp = nt.nodes.new('ShaderNodeMapping'); k = 1.0 / d.get('tile', 0.3); mp.inputs['Scale'].default_value = (k, k, k * d.get('stretch', 1.0))
    nt.links.new(_coord(nt), mp.inputs['Vector'])
    # Load a texture with the requested color interpretation.
    def img(name, colour):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEXDIR, name + '.webp'), check_existing=True)
        t.image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'; t.projection = 'BOX'; t.projection_blend = d.get('blend', 0.35)
        nt.links.new(mp.outputs[0], t.inputs['Vector']); return t
    c = img(d['src'], True)
    if d.get('tint'):
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
        nt.links.new(c.outputs['Color'], mx.inputs[6]); mx.inputs[7].default_value = (*d['tint'], 1); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
    else:
        nt.links.new(c.outputs['Color'], b.inputs['Base Color'])
    if os.path.exists(os.path.join(TEXDIR, d['src'] + '-n.webp')):
        n = img(d['src'] + '-n', False); nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = d.get('bump', 1.0)
        nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])

def detail_normal(m, d):
    """The surface's fine grain (a weave, leather grain, feather barbs) from a library normal map tiled at its real size:
    `detail: {src, tile, bump}`. The game lays the same map, tiled the same way, at run time (char-model.js)."""
    nt = m.node_tree; b = _bsdf(m)
    mp = nt.nodes.new('ShaderNodeMapping'); k = 1.0 / d.get('tile', 0.3); mp.inputs['Scale'].default_value = (k, k, k)
    nt.links.new(_coord(nt), mp.inputs['Vector'])
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEXDIR, d['src'] + '-n.webp'), check_existing=True)
    t.image.colorspace_settings.name = 'Non-Color'; t.projection = 'BOX'; t.projection_blend = 0.3; nt.links.new(mp.outputs[0], t.inputs['Vector'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = d.get('bump', 1.0)
    nt.links.new(t.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])

def detail_of(d):
    """What fine grain a spec material carries into the game: its own `detail`, else a `tex` surface's own normal map."""
    if d.get('detail'): return d['detail']
    if d.get('preset') == 'tex' and os.path.exists(os.path.join(TEXDIR, d['src'] + '-n.webp')): return {'src': d['src'], 'tile': d.get('tile', 0.3), 'bump': d.get('bump', 1.0)}
    return None

def grime(m, amount):
    """MAKE IT REAL: no colour is flat in life. A soft breakup of the colour and darker dirt where light cannot reach."""
    nt = m.node_tree; b = _bsdf(m); src = b.inputs['Base Color']
    link = src.links[0].from_socket if src.links else None
    rgb = nt.nodes.new('ShaderNodeRGB'); rgb.outputs[0].default_value = src.default_value
    base = link or rgb.outputs[0]
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3.0; n.inputs['Detail'].default_value = 6; nt.links.new(_coord(nt), n.inputs['Vector'])
    br = nt.nodes.new('ShaderNodeMapRange'); br.inputs['To Min'].default_value = 0.9; br.inputs['To Max'].default_value = 1.06; nt.links.new(n.outputs['Fac'], br.inputs['Value'])
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.04; ao.samples = 8
    dr = nt.nodes.new('ShaderNodeMapRange'); dr.inputs['To Min'].default_value = 1.0 - amount; dr.inputs['To Max'].default_value = 1.0; nt.links.new(ao.outputs['AO'], dr.inputs['Value'])
    m1 = nt.nodes.new('ShaderNodeMix'); m1.data_type = 'RGBA'; m1.blend_type = 'MULTIPLY'; m1.inputs['Factor'].default_value = 1.0
    nt.links.new(base, m1.inputs[6]); nt.links.new(br.outputs['Result'], m1.inputs[7])
    m2 = nt.nodes.new('ShaderNodeMix'); m2.data_type = 'RGBA'; m2.blend_type = 'MULTIPLY'; m2.inputs['Factor'].default_value = 1.0
    nt.links.new(m1.outputs[2], m2.inputs[6]); nt.links.new(dr.outputs['Result'], m2.inputs[7])
    nt.links.new(m2.outputs[2], src)
    # the roughness breaks up too (worn spots shine a little)
    rn = nt.nodes.new('ShaderNodeMapRange'); r0 = b.inputs['Roughness'].default_value
    rn.inputs['To Min'].default_value = max(0.05, r0 - 0.15); rn.inputs['To Max'].default_value = min(1.0, r0 + 0.1)
    n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 25; nt.links.new(_coord(nt), n2.inputs['Vector'])
    nt.links.new(n2.outputs['Fac'], rn.inputs['Value']); nt.links.new(rn.outputs['Result'], b.inputs['Roughness'])

def scuff(m, amount):
    """MAKE IT REAL for leather: edges and raised places rubbed pale, flat places stained darker."""
    nt = m.node_tree; b = _bsdf(m); src = b.inputs['Base Color']; base = src.links[0].from_socket
    g = nt.nodes.new('ShaderNodeNewGeometry')
    pr = nt.nodes.new('ShaderNodeMapRange'); pr.inputs['From Min'].default_value = 0.5; pr.inputs['From Max'].default_value = 0.56; nt.links.new(g.outputs['Pointiness'], pr.inputs['Value'])
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 14; n.inputs['Detail'].default_value = 10; nt.links.new(_coord(nt), n.inputs['Vector'])
    st = nt.nodes.new('ShaderNodeMapRange'); st.inputs['From Min'].default_value = 0.55; st.inputs['From Max'].default_value = 0.7; nt.links.new(n.outputs['Fac'], st.inputs['Value'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'SCREEN'; nt.links.new(pr.outputs['Result'], mx.inputs['Factor'])
    mx.inputs[7].default_value = (0.75 * amount, 0.55 * amount, 0.35 * amount, 1); nt.links.new(base, mx.inputs[6])
    my = nt.nodes.new('ShaderNodeMix'); my.data_type = 'RGBA'; my.blend_type = 'MULTIPLY'; nt.links.new(st.outputs['Result'], my.inputs['Factor'])
    my.inputs[7].default_value = (0.55, 0.45, 0.4, 1); nt.links.new(mx.outputs[2], my.inputs[6]); nt.links.new(my.outputs[2], src)

# ---------------------------------------------------------------------------------------------------- SHAPES
class Rig:
    # Initialize the model builder from its specification.
    def __init__(self, spec):
        self.spec = spec; self.sc = bpy.context.scene; self.mats = {}
        for k, d in spec.get('materials', {}).items(): self.mats[k] = material(k, d)
        self.profile = None; self.fused = []; self.paths = {}

    # Resolve a named material for a body part.
    def mat(self, name):
        if name not in self.mats: self.mats[name] = material(name, {'color': (0.6, 0.6, 0.6)})
        return self.mats[name]

    # Link a mesh object with its assigned material.
    def _obj(self, name, me, mat):
        o = bpy.data.objects.new(name, me); self.sc.collection.objects.link(o)
        if mat: o.data.materials.append(self.mat(mat))
        for p in getattr(me, 'polygons', []): p.use_smooth = True
        return o

    # Attach a configured modifier to the object.
    def _mod(self, o, kind, **kw):
        m = o.modifiers.new(kind.lower(), kind)
        for k, v in kw.items(): setattr(m, k, v)
        return m

    def loft(self, name, rings, mat, n=32, sub=2, caps=(True, True), level=False):
        """rings: [(centre, rx, ry)] along a path; each ring lies across the path (rx across, ry front to back)."""
        bm = bmesh.new(); R = []; pts = [Vector(r[0]) for r in rings]
        for i, r in enumerate(rings):
            c, rx, ry = Vector(r[0]), r[1], r[2]
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])
            t = t.normalized() if t.length > 1e-9 else Vector((0, 0, 1))
            ref = Vector((0, -1, 0)) if abs(t.y) < 0.9 else Vector((0, 0, 1))
            u = ref.cross(t).normalized(); v = t.cross(u).normalized()
            if level: u, v = Vector((1, 0, 0)), Vector((0, -1, 0))   # a body's rings lie flat at their height, so a bent neck never folds
            R.append([bm.verts.new(c + u * (rx * math.cos(2 * math.pi * k / n)) + v * (ry * math.sin(2 * math.pi * k / n))) for k in range(n)])
        for i in range(len(R) - 1):
            for k in range(n): bm.faces.new((R[i][k], R[i][(k + 1) % n], R[i + 1][(k + 1) % n], R[i + 1][k]))
        if caps[0]: bm.faces.new(R[0][::-1])
        if caps[1]: bm.faces.new(R[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        o = self._obj(name, me, mat)
        if sub: self._mod(o, 'SUBSURF', levels=sub, render_levels=sub)
        return o

    # Place a scaled sphere at the supplied position.
    def ball(self, name, r, at, mat, scale=(1, 1, 1), rot=(0, 0, 0), seg=32, cut_below=None):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=at, segments=seg, ring_count=seg // 2, rotation=rot)
        o = bpy.context.object; o.name = name; o.scale = scale; bpy.ops.object.shade_smooth()
        if cut_below is not None:
            bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut_below], context='VERTS'); bm.to_mesh(o.data); bm.free()
        o.data.materials.append(self.mat(mat)); return o

    # Sweep a rounded profile along the supplied path.
    def tube(self, name, pts, r, mat, res=12):
        cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 4; cu.resolution_u = res; cu.use_fill_caps = True
        sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
        for bp, p in zip(sp.bezier_points, pts): bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'
        o = bpy.data.objects.new(name, cu); self.sc.collection.objects.link(o); o.data.materials.append(self.mat(mat)); return o

    # Create a ring with the requested orientation.
    def torus(self, name, R, r, at, mat, rot=(0, 0, 0), scale=(1, 1, 1)):
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=at, rotation=rot, major_segments=48, minor_segments=12)
        o = bpy.context.object; o.name = name; o.scale = scale; o.data.materials.append(self.mat(mat)); bpy.ops.object.shade_smooth(); return o

    # Place a cylindrical part with the requested dimensions.
    def cylinder(self, name, r, h, at, mat, rot=(0, 0, 0), r2=None):
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r if r2 is None else r2, depth=h, location=at, rotation=rot, vertices=20)
        o = bpy.context.object; o.name = name; o.data.materials.append(self.mat(mat)); bpy.ops.object.shade_smooth(); return o

    # Build a box using the supplied size and orientation.
    def box(self, name, size, at, mat, rot=(0, 0, 0), bevel=0.003):
        bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=rot)
        o = bpy.context.object; o.name = name; o.scale = size; o.data.materials.append(self.mat(mat))
        if bevel: self._mod(o, 'BEVEL', width=bevel, segments=2)
        return o

    # the body's profile: rings stacked up z (z, cy, rx, ry); front(x, z) is its front surface, for clothes to follow
    def body(self, d):
        self.profile = [tuple(p) for p in d['profile']]
        o = self.loft(d.get('name', 'body'), [((0, cy, z), rx, ry) for z, cy, rx, ry in self.profile], d['mat'], n=d.get('n', 40), level=d.get('level', False))
        if d.get('sculpt'):
            # the face sculpted into the one surface: each {at, r, amount} pushes the skin out (+) or in (-) along its
            # normal, falling off softly over r (an eye socket, a brow, a cheek); `sym` mirrors it across x
            bpy.context.view_layer.objects.active = o
            for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
            me = o.data; me.update(); ks = []
            for k in d['sculpt']:
                ks.append((Vector(k['at']), k['r'], k['amount'], Vector(k.get('scale', (1, 1, 1)))))
                if k.get('sym'): ks.append((Vector((-k['at'][0], k['at'][1], k['at'][2])), k['r'], k['amount'], Vector(k.get('scale', (1, 1, 1)))))
            moves = []
            for v in me.vertices:
                dv = 0.0
                for c, r, a, sc in ks:
                    q = v.co - c; q = Vector((q.x / sc.x, q.y / sc.y, q.z / sc.z)); dv += a * math.exp(-(q.length / r) ** 2)
                moves.append(v.normal * dv)
            for v, mv in zip(me.vertices, moves): v.co += mv
            self._mod(o, 'SUBSURF', levels=1, render_levels=1)
        return o

    # Sample the body profile at a given height.
    def at_z(self, z):
        P = self.profile
        if z <= P[0][0]: return P[0][1:]
        for (z0, *a), (z1, *b) in zip(P, P[1:]):
            if z0 <= z <= z1:
                t = (z - z0) / (z1 - z0); return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
        return P[-1][1:]

    # Find the forward surface at the supplied coordinates.
    def front(self, x, z):
        cy, rx, ry = self.at_z(z); q = min(abs(x) / rx, 0.985) if rx > 0 else 0
        return cy - ry * math.sqrt(1 - q * q) * 0.97

    # ------------------------------------------------------------------------------------------------ HELPERS
    # Build a described component on the selected side.
    def part(self, d, s=1):
        k = d['kind']; X = lambda p: (p[0] * s, p[1], p[2])
        nm = d.get('name', k)
        if k == 'loft':
            return self.loft(nm, [(X(r[0]), r[1], r[2]) for r in d['rings']], d['mat'], n=d.get('n', 24), sub=d.get('sub', 2), caps=tuple(d.get('caps', (True, True))))
        if k == 'ball':
            rot = d.get('rot', (0, 0, 0)); rot = (rot[0], rot[1] * s, rot[2] * s)
            return self.ball(nm, d['r'], X(d['at']), d['mat'], tuple(d.get('scale', (1, 1, 1))), rot, d.get('seg', 32), d.get('cut_below'))
        if k == 'tube': return self.tube(nm, [X(p) for p in d['pts']], d['r'], d['mat'])
        if k == 'torus':
            rot = d.get('rot', (0, 0, 0)); return self.torus(nm, d['R'], d['r'], X(d['at']), d['mat'], (rot[0], rot[1] * s, rot[2] * s), tuple(d.get('scale', (1, 1, 1))))
        if k == 'cylinder':
            rot = d.get('rot', (0, 0, 0)); return self.cylinder(nm, d['r'], d['h'], X(d['at']), d['mat'], (rot[0], rot[1] * s, rot[2] * s), d.get('r2'))
        if k == 'box':
            rot = d.get('rot', (0, 0, 0)); return self.box(nm, d['size'], X(d['at']), d['mat'], (rot[0], rot[1] * s, rot[2] * s), d.get('bevel', 0.003))
        if k == 'beak':
            # a snout, beak or muzzle: rings (distance out, rx, ry, optional rise dz) lofted forward (-y) from `at`,
            # tipped
            # by `tilt`; a rise per ring arches it (a goose's bill humps a little and its nail hooks down)
            rg = [(r[0], r[1], r[2], r[3] if len(r) > 3 else 0.0) for r in d['rings']]
            o = self.loft(nm, [((0, -dd, dz), rx, ry) for dd, rx, ry, dz in rg], d['mat'], n=24)
            o.location = X(d['at']); o.rotation_euler = (d.get('tilt', 0), 0, d.get('turn', 0) * s)
            if d.get('lower'):
                L = d['lower']; lo = self.loft(nm + '-low', [((0, -dd, dz * 0.4), rx * L.get('w', 0.9), ry * L.get('h', 0.7)) for dd, rx, ry, dz in rg[:-1]], L.get('mat', d['mat']), n=24)
                lo.location = X(L['at']); lo.rotation_euler = (L.get('tilt', 0), 0, 0)
            return o
        if k == 'bill':
            # a real bird's bill, built from its anatomy (references: goose and swan bills): an upper mandible
            # with a flat-topped ridge (`flat`, 2 round to 4 flat), deep at the base and tapering, its cutting edge
            # dipping into a hooked `nail` at the tip (its own material), a thinner lower mandible under it, a slit
            # `nostril` a third of the way along. `len`, `w` and `h` at the base, `tipw`, `lower` (its depth over the
            # upper's), `hook` (how far the nail drops), `dip` (how far the ridge sags in the middle); placed at `at`
            # pointing forward (-y), tipped down by `tilt`
            L = d['len']; W = d['w']; H = d['h']; Wt = d.get('tipw', W * 0.7); pw = 2.0 / d.get('flat', 2.6)
            hook = d.get('hook', 0.006); dip = d.get('dip', 0.0); inn = d.get('into', 0.02); N = 22
            # Sample a cross section along the bill.
            def station(u, lower=False):
                w = W + (Wt - W) * u
                if u > 0.82: w *= math.sqrt(max(0.0, 1 - ((u - 0.82) / 0.18) ** 2)) * 0.9 + 0.1
                h = H * (1 - 0.62 * u) * (d.get('lower', 0.45) if lower else 1)
                if u > 0.86: h *= math.sqrt(max(0.0, 1 - ((u - 0.86) / 0.14) ** 2)) * 0.8 + 0.2
                edge = -hook * max(0.0, (u - 0.8) / 0.2) ** 2 - (0.15 * H * u * (1 - u) * 0.6 if not lower else 0.0)
                y = inn - u * (L + inn); ring = []
                for i in range(N):
                    a = math.pi * i / (N - 1); ca, sa = math.cos(a), math.sin(a)
                    z = h * (abs(sa) ** pw) - (dip * math.sin(math.pi * u) if not lower else 0.0) * sa
                    ring.append(Vector((w * ca, y, edge + (-z if lower else z))))
                for i in range(1, 6):   # the flat underside, where it meets the other mandible
                    x = w * (1 - 2 * i / 6); ring.append(Vector((-x, y, edge + (0.002 if lower else -0.002))))
                return ring
            # Construct the upper or lower section of the bill.
            def mandible(name, lower, umax):
                bm = bmesh.new(); R = []
                for j in range(25):
                    u = umax * j / 24; R.append([bm.verts.new(v) for v in station(u, lower)])
                n = len(R[0])
                for j in range(24):
                    for i in range(n): bm.faces.new((R[j][i], R[j][(i + 1) % n], R[j + 1][(i + 1) % n], R[j + 1][i]))
                bm.faces.new(R[0][::-1]); bm.faces.new(R[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
                me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
                o = self._obj(name, me, d['mat']); self._mod(o, 'SUBSURF', levels=2, render_levels=2)
                for pl in o.data.polygons: pl.use_smooth = True
                o.location = X(d['at']); o.rotation_euler = (d.get('tilt', 0), 0, d.get('turn', 0) * s); return o
            up = mandible(nm, False, 1.0); lo = mandible(nm + '-low', True, 0.94)
            lo.location = Vector(X(d['at'])) + Vector((0, 0, -d.get('gap', 0.001)))
            if d.get('lowerMat'): lo.data.materials[0] = self.mat(d['lowerMat'])
            Mx = Matrix.Translation(Vector(X(d['at']))) @ Matrix.Rotation(d.get('tilt', 0), 4, 'X')
            if d.get('nail'):
                u = 0.93; w = (W + (Wt - W) * u) * 0.55; y = inn - u * (L + inn)
                o = self.ball('nail', 1.0, (0, 0, 0), d['nail'], (w, L * 0.075, H * 0.12))
                o.matrix_world = Mx @ Matrix.Translation((0, y, H * (1 - 0.62 * u) * 0.35 - hook * 0.7)) @ Matrix.Rotation(-0.25, 4, 'X') @ Matrix.Diagonal((w, L * 0.075, H * 0.12, 1))
            if d.get('nostril'):
                u = d.get('nostrilAt', 0.33); w = W + (Wt - W) * u; y = inn - u * (L + inn); h = H * (1 - 0.62 * u)
                for sx in (-1, 1):
                    o = self.ball('nostril', 1.0, (0, 0, 0), d['nostril'], seg=16)
                    o.matrix_world = Mx @ Matrix.Translation((sx * w * 0.42, y, h * 0.82)) @ Matrix.Rotation(sx * 0.5, 4, 'Y') @ Matrix.Diagonal((0.0025, L * 0.07, 0.0016, 1))
            return up
        if k == 'eyes':
            # eyes on the face: a white, an iris, a pupil and a glint, an upper lid, a brow. `aim` turns the eye out
            # to the
            # side (radians; a bird's eye looks sideways), `squash` makes it almond (below 1), `liner` draws a line
            # along
            # the lid's edge flicking up at the outer corner, `lashes` stand along that edge
            ex = d['x'] * s; ez = d['z']; ey = self.front(d['x'], ez) + d.get('sink', 0.022)
            r = d['r']; ir = d.get('iris', r * 0.58); look = d.get('look', -0.006); aim = d.get('aim', 0.0) * s
            sq = d.get('squash', 1.0); c = Vector((ex, ey, ez)); Rz = Matrix.Rotation(aim, 3, 'Z')
            f = Rz @ Vector((0, -1, 0)); side = Rz @ Vector((s, 0, 0)); up = Vector((0, 0, 1))
            back = side if side.y > 0 or (abs(side.y) < 1e-6 and side.x * s > 0) else -side
            at = lambda fw, sd=0.0, hz=0.0: tuple(c + f * fw + side * sd + up * hz)
            self.ball('eye', r, tuple(c), d.get('white', 'eyewhite'), (1, 1, sq), (0, 0, aim))
            self.ball('iris', ir, at(r * 0.72, look, -0.003), d.get('irisMat', 'iris'), (1, 0.42, sq), (0, 0, aim))
            self.ball('pupil', ir * 0.52, at(r * 0.93, look, -0.003), d.get('pupilMat', 'pupil'), (1, 0.35, sq), (0, 0, aim))
            self.ball('glint', r * 0.11, at(r, 0, r * 0.17 * sq), d.get('white', 'eyewhite'), (1, 0.5, 1), (0, 0, aim))
            lid = d.get('lid')
            if lid is not None:
                self.ball('lid', r * d.get('lidR', 1.08), tuple(c), d.get('lidMat', d.get('skin', 'skin')), (1, 1, sq), (lid, 0, aim), cut_below=0.002)
            # the lid's edge, seen from the front: a curve across the eye at the lid's height
            edge = lambda u: c + f * (r * 1.08 * math.cos(u * 1.35) * 1.0) + side * (r * 1.1 * math.sin(u * 1.35)) + up * (-r * 1.08 * math.sin(lid or 0) * sq * math.cos(u * 1.35) + r * 0.08)
            if d.get('liner'):
                L = d['liner']; pts = [tuple(edge(u)) for u in (-1, -0.5, 0, 0.5, 1)]
                tip = Vector(pts[-1] if back.dot(Vector(pts[-1]) - c) > 0 else pts[0]); wing = tip + back * L.get('wing', 0.012) + up * L.get('lift', 0.006)
                if back.dot(Vector(pts[-1]) - c) <= 0: pts = pts[::-1]
                self.tube('liner', pts + [tuple(wing)], L.get('r', 0.0016), L.get('mat', 'pupil'))
            if d.get('lashes'):
                L = d['lashes']; nl = L.get('n', 7); ln = L.get('len', 0.012)
                for i in range(nl):
                    u = -0.2 + 1.2 * i / max(nl - 1, 1); u = u if back.dot(edge(1) - c) > 0 else -u
                    p0 = edge(u); out = (p0 - c).normalized(); w = 0.4 + 0.6 * (abs(u) if back.dot(p0 - c) > 0 else 0.2)
                    tip = p0 + (out * 0.5 + up * 0.6 + back * 0.5 * w).normalized() * ln * w
                    self.tube('lash', [tuple(p0), tuple((p0 + tip) / 2 + up * ln * 0.15), tuple(tip)], L.get('r', 0.0009), L.get('mat', 'pupil'))
            if d.get('brow'):
                bw = d['brow']; self.tube('brow', [at(r * 0.55, -r * 0.85, r * 1.25 * sq), at(r * 0.83, 0.002, r * 1.7 * sq + bw.get('raise', 0)), at(r * 0.33, r, r * 1.4 * sq)], bw.get('r', 0.007), bw['mat'])
            return None
        if k == 'glasses':
            ex = d['x'] * s; ey = self.front(d['x'], d['z']) - d.get('out', 0.032)
            self.torus('rim', d['r'], d.get('wire', 0.0024), (ex, ey, d['z']), d['mat'], (math.pi / 2 - 0.1, 0, 0))
            # the arm runs from the rim's outer edge back along the side of the head, just off the skin, to over the ear
            z = d['z']; cy, hx, hy = self.at_z(z); gap = d.get('gap', 0.004)
            self.tube('arm', [(ex + d['r'] * s, ey + 0.002, z), ((hx + gap) * s, cy - hy * 0.45, z + 0.004), ((hx + gap * 0.7) * s, cy + hy * 0.2, z + 0.002), ((hx * 0.9) * s, cy + hy * 0.6, z - 0.012)], 0.0018, d['mat'])
            if s == 1:
                xb = d['x'] - d['r']; self.tube('bridge', [(xb, self.front(xb, d['z']) - d.get('out', 0.032) + 0.01, d['z'] + 0.003), (0, self.front(0, d['z']) - d.get('out', 0.032) - 0.008, d['z'] + 0.012), (-xb, self.front(xb, d['z']) - d.get('out', 0.032) + 0.01, d['z'] + 0.003)], 0.0022, d['mat'])
            return None
        if k == 'shell':
            # clothing over the body between two heights, grown out by `grow`; `to` closes it round a neck
            z0, z1 = d['z']; rings = [((0, cy, z), rx + d.get('grow', 0.012), ry + d.get('grow', 0.012)) for z, cy, rx, ry in self.profile if z0 <= z <= z1]
            if d.get('to'): rings.append((tuple(d['to'][0]), d['to'][1], d['to'][2]))
            if d.get('from'): rings.insert(0, (tuple(d['from'][0]), d['from'][1], d['from'][2]))
            o = self.loft(nm, rings, d['mat'], n=40, caps=(False, False), level=self.spec.get('body', {}).get('level', False)); self._mod(o, 'SOLIDIFY', thickness=d.get('thick', 0.006)); return o
        if k in ('sheet', 'patch'):
            # cloth hung on the body's front from z top to z bottom: width w(z) by points [[z, w]], following the body
            # down to `hang` and falling straight below it (an apron, a bib, a pocket stood a little proud)
            zs = d['z']; ws = d['w']; hang = d.get('hang', -1); out = d.get('out', 0.022); cx = d.get('x', 0.0) * s
            # Calculate the profile width at a given height.
            def width(z):
                for (za, wa), (zb, wb) in zip(ws, ws[1:]):
                    if min(za, zb) <= z <= max(za, zb): t = (z - za) / ((zb - za) or 1); return wa + (wb - wa) * t
                return ws[0][1] if z > ws[0][0] else ws[-1][1]
            bm = bmesh.new(); nx, nz = d.get('nx', 16), d.get('nz', 32); grid = []
            for j in range(nz + 1):
                z = zs[0] + (zs[1] - zs[0]) * j / nz; wz = width(z); row = []
                for i in range(nx + 1):
                    x = cx + (i / nx - 0.5) * wz
                    y = self.front(x, max(z, hang)) - out - (0.0 if z >= hang else (hang - z) * d.get('flare', 0.06))
                    row.append(bm.verts.new((x, y, z)))
                grid.append(row)
            for j in range(nz):
                for i in range(nx): bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            me = bpy.data.meshes.new(nm); bm.to_mesh(me); bm.free()
            o = self._obj(nm, me, d['mat']); self._mod(o, 'SOLIDIFY', thickness=d.get('thick', 0.007), offset=1); self._mod(o, 'SUBSURF', levels=1, render_levels=1); return o
        if k == 'arm':
            # an arm grown out of the body, never stuck on: a skin over its joints `pts` [x, y, z, r] from inside the
            # shoulder to the wrist (put a joint at the shoulder, the elbow and the wrist and the skin tapers between),
            # fused into the body's surface after the parts are built, so the shoulder rounds into the chest and back
            # with no seam; `glove` {from: point index, mat} covers it from that joint down in its own material
            P = [Vector((p[0] * s, p[1], p[2])) for p in d['pts']]; R = [p[3] for p in d['pts']]
            V, RR = [], []
            for i in range(len(P) - 1):
                for q in range(6): V.append(P[i].lerp(P[i + 1], q / 6)); RR.append(R[i] + (R[i + 1] - R[i]) * q / 6)
            V.append(P[-1]); RR.append(R[-1])
            me = bpy.data.meshes.new(nm); me.from_pydata([tuple(v) for v in V], [(i, i + 1) for i in range(len(V) - 1)], [])
            o = self._obj(nm, me, d.get('mat', self.spec['body']['mat'])); sk = o.modifiers.new('skin', 'SKIN')
            for i, r in enumerate(RR): o.data.skin_vertices[0].data[i].radius = (r, r * d.get('flat', 1.0))
            o.data.skin_vertices[0].data[0].use_root = True
            self._mod(o, 'SUBSURF', levels=2, render_levels=2)
            self.paths[d.get('name', 'arm') + ('' if s == 1 else '@m')] = (P, R)
            self.fused.append((o, P, R, d.get('glove')))
            return None
        if k == 'limb':
            # an arm or leg: points [x, y, z, r] and segments [{to: point index, mat, cuff}] so a sleeve can end at
            # an elbow
            P = [Vector(p[:3]) for p in d['pts']]; P = [Vector((p.x * s, p.y, p.z)) for p in P]; R = [p[3] for p in d['pts']]
            a = 0
            for seg in d['segs']:
                b = seg['to']; rings = [(P[i], R[i], R[i] * seg.get('flat', 1.0)) for i in range(a, b + 1)]
                self.loft(seg.get('name', f"{nm}-{d['segs'].index(seg)}"), rings, seg['mat'], n=24, caps=(a == 0 or not seg.get('open'), True))
                if seg.get('cuff'):
                    tg = (P[b] - P[max(b - 1, 0)]).normalized()
                    self.torus('cuff', R[b] * 1.0, seg['cuff'], P[b], seg['mat'], tg.to_track_quat('Z', 'Y').to_euler())
                a = b
            return None
        if k == 'webfoot':
            # a webbed foot, one piece: a fan from the heel to three toes, the web between them scalloped back, each
            # toe a
            # raised ridge ending in a small claw; `turn` points it, `scale` sizes it (1.0 is a goose's, about 17 cm
            # long)
            at = Vector(X(d['at'])); turn = d.get('turn', 0) * s; sc = d.get('scale', 1.0); M = Matrix.Rotation(turn, 3, 'Z')
            Lm, nu, nv = 0.17, 24, 16; bm = bmesh.new(); grid = []
            for j in range(nv + 1):
                v = j / nv; w = 0.03 + 0.062 * v ** 0.6; row = []
                for i in range(nu + 1):
                    u = i / nu * 2 - 1
                    L = Lm * (0.83 + 0.17 * math.cos(2 * math.pi * u))
                    ridge = sum(math.exp(-((u - t) / 0.13) ** 2) for t in (-1, 0, 1))
                    zt = 0.004 + 0.016 * (1 - v) ** 1.5 + 0.011 * ridge * (1 - 0.5 * v)
                    p = Vector((u * w, -v * L, zt)) * sc; p.rotate(M); row.append(bm.verts.new(at + p))
                grid.append(row)
            for j in range(nv):
                for i in range(nu): bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            me = bpy.data.meshes.new('foot'); bm.to_mesh(me); bm.free()
            o = self._obj('foot', me, d['mat']); self._mod(o, 'SOLIDIFY', thickness=0.008 * sc, offset=1); self._mod(o, 'SUBSURF', levels=1, render_levels=2)
            for t in (-1, 0, 1):
                w = 0.09; tip = Vector((t * w, -Lm, 0.006)) * sc; tip.rotate(M); dirn = Vector((t * 0.25, -1, -0.2)).normalized(); dirn.rotate(M)
                self.loft('claw', [(at + tip, 0.006 * sc, 0.004 * sc), (at + tip + dirn * 0.012 * sc, 0.003 * sc, 0.002 * sc), (at + tip + dirn * 0.018 * sc, 0.0006, 0.0006)], d.get('claw', d['mat']), n=10)
            return None
        if k == 'hand':
            # a hand (gloved or bare), one surface: a skin over its bones (the wrist, the four bones of the palm, three
            # bones a finger, the thumb's two) remade as one piece, so the fingers grow from the knuckles and lie
            # together; at `at` with the fingers along `dir` and the palm facing `palm`; `curl` bends each finger
            # toward the palm (0 open, 1 a fist; a list sets the thumb then each finger); `hold` pinches a slim prop
            at = Vector(X(d['at'])); fw = Vector((d['dir'][0] * s, d['dir'][1], d['dir'][2])).normalized()
            pn = Vector((d['palm'][0] * s, d['palm'][1], d['palm'][2])); side = fw.cross(pn).normalized(); pn = side.cross(fw).normalized()
            if s < 0: side = -side
            sz = d.get('size', 1.0); curl = d.get('curl', 0.3); curls = curl if isinstance(curl, list) else [curl] * 5
            V, RR, E = [], [], []
            # Append a control point and its radius.
            def node(p, r): V.append(p.copy()); RR.append(r); return len(V) - 1
            w = node(at - fw * 0.012 * sz, 0.016 * sz); fingers = []
            for i, (off, ln) in enumerate(((-0.024, 0.08), (-0.008, 0.088), (0.008, 0.082), (0.023, 0.066))):
                m = node(at + fw * 0.03 * sz + side * off * 0.62 * sz, 0.013 * sz); E.append((w, m))
                m2 = node(at + fw * 0.056 * sz + side * off * 0.85 * sz, 0.0105 * sz); E.append((m, m2))
                k0 = node(at + fw * 0.078 * sz + side * off * sz, 0.0088 * sz); E.append((m2, k0))
                c = curls[i + 1]; dirv = fw.copy(); prev = k0; pts = [V[k0]]
                for j, bone in enumerate((ln * 0.45 * sz, ln * 0.32 * sz, ln * 0.23 * sz)):
                    ax = dirv.cross(pn)
                    if ax.length > 1e-6: dirv = (Matrix.Rotation(c * 0.75, 3, ax.normalized()) @ dirv).normalized()
                    nxt = node(V[prev] + dirv * bone, (0.0074 - 0.0011 * j) * sz); E.append((prev, nxt)); prev = nxt; pts.append(V[nxt])
                fingers.append(pts)
            index = fingers[0]
            c = curls[0]; t0 = node(at + fw * 0.012 * sz - side * 0.022 * sz + pn * 0.008 * sz, 0.012 * sz); E.append((w, t0))
            tdir = (fw * 0.6 - side * 0.55 + pn * 0.55).normalized(); prev = t0; pts = [V[t0]]
            for j, bone in enumerate((0.034 * sz, 0.028 * sz, 0.022 * sz)):
                tdir = (Matrix.Rotation(c * 0.6, 3, fw) @ tdir).normalized() if s > 0 else (Matrix.Rotation(-c * 0.6, 3, fw) @ tdir).normalized()
                nxt = node(V[prev] + tdir * bone, (0.0095 - 0.0013 * j) * sz); E.append((prev, nxt)); prev = nxt; pts.append(V[nxt])
            if d.get('arm'):
                # the hand grown out of its forearm, one piece: the glove's forearm (from its joint to the wrist) is
                # skinned with the hand and remade with it, so the wrist flows into the back of the hand, never a hand
                # clipped onto a stick; the arm itself stops at the glove's joint, under the glove's hem
                key = d['arm'] + ('' if s == 1 else '@m'); AP, AR = self.paths[key]
                ent = next(f for f in self.fused if f[1] is AP); g = ent[3] or {'from': len(AP) - 2}; j0 = g['from']
                prev = None
                for i in range(j0, len(AP) - 1):
                    for q in range(6):
                        n2 = node(AP[i].lerp(AP[i + 1], q / 6), AR[i] + (AR[i + 1] - AR[i]) * q / 6)
                        if prev is not None: E.append((prev, n2))
                        prev = n2
                n2 = node(AP[-1], AR[-1]); E.append((prev, n2)); E.append((n2, w))
                ao = ent[0]; bm = bmesh.new(); bm.from_mesh(ao.data); bm.verts.ensure_lookup_table()
                cut = [v for v in bm.verts if v.index > j0 * 6 + 1]; bmesh.ops.delete(bm, geom=cut, context='VERTS'); bm.to_mesh(ao.data); bm.free()
            me = bpy.data.meshes.new(nm); me.from_pydata([tuple(v) for v in V], E, [])
            o = self._obj(nm, me, d['mat']); o.modifiers.new('skin', 'SKIN')
            for i, r in enumerate(RR): o.data.skin_vertices[0].data[i].radius = (r, r)
            o.data.skin_vertices[0].data[0].use_root = True
            self._mod(o, 'SUBSURF', levels=2, render_levels=2)
            bpy.context.view_layer.objects.active = o
            for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
            rm = o.modifiers.new('one', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = 0.0016 * sz; bpy.ops.object.modifier_apply(modifier=rm.name)
            sm = o.modifiers.new('soft', 'SMOOTH'); sm.factor = 0.5; sm.iterations = 6; bpy.ops.object.modifier_apply(modifier=sm.name)
            for pl in o.data.polygons: pl.use_smooth = True
            if d.get('hold'):
                # a slim thing held (a pen, a cigarette holder, a brush): pinched between the thumb's tip and the first
                # finger's middle joint, along `dir`, a third of it behind the grip; `nib` tips its front end
                H = d['hold']; grip = (pts[-1] + index[2]) / 2
                hd = Vector((H['dir'][0] * s, H['dir'][1], H['dir'][2])).normalized(); hl = H.get('len', 0.14); hr = H.get('r', 0.005)
                a2, b2 = grip - hd * hl * 0.35, grip + hd * hl * 0.65
                self.loft(nm + '-held', [(a2, hr * 0.9, hr * 0.9), (a2 + hd * 0.004, hr, hr), (b2, hr, hr)], H['mat'], n=16, sub=1)
                if H.get('nib'):
                    nb = H['nib']; self.loft(nm + '-nib', [(b2, hr * 0.85, hr * 0.85), (b2 + hd * nb.get('len', 0.022), 0.0006, 0.0006)], nb['mat'], n=16, sub=1)
            return None
        if k == 'beads':
            # strands of beads round the neck (a choker, a necklace): `strands` heights, each strand's beads taking
            # `mats` in turn, `r` each, `out` off the skin; `drop` hangs one bead at the front of the lowest strand
            for si, z in enumerate(d['z']):
                cy, rx, ry = self.at_z(z); rr = d.get('r', 0.008); out = d.get('out', 0.004) + rr
                mats = d['mats'][si % len(d['mats'])] if isinstance(d['mats'][0], list) else d['mats']
                n = max(8, int(2 * math.pi * math.sqrt(((rx + out) ** 2 + (ry + out) ** 2) / 2) / (rr * 2.1)))
                for i in range(n):
                    a = 2 * math.pi * i / n
                    self.ball('bead', rr, (math.sin(a) * (rx + out), cy - math.cos(a) * (ry + out), z), mats[i % len(mats)], seg=12)
            if d.get('drop'):
                z = d['z'][-1]; cy, rx, ry = self.at_z(z); dd = d['drop']
                self.ball('drop', dd['r'], (0, cy - ry - d.get('out', 0.004) - dd['r'] * 0.9, z - dd['r'] * 1.6), dd['mat'], (0.85, 0.85, 1.25), seg=16)
            return None
        if k == 'featherrow':
            # real flight feathers laid as a bird lays them: `n` blades rooted along a line from `from` to `to`, each
            # pointing along `dir`, lengths from `len`[0] to `len`[1], each a tapered vane with a raised shaft, curved a
            # little (`curl`), and each lying over the one before (`stack`), so a wing tip reads as feathers, never a
            # fan
            P0, P1 = (Vector(X(d['from'])), Vector(X(d['to']))) if 'from' in d else (None, None); dv = Vector((d['dir'][0] * s, d['dir'][1], d['dir'][2])).normalized()
            along = None
            if d.get('on'):
                # rooted along an arm's own line (`on` names it, `span` the stretch of it, 0 the shoulder, 1 the wrist),
                # just behind its surface (`off` x r, toward `back`), so the wing grows from the arm wherever it is
                # posed
                AP, AR = self.paths[d['on'] + ('' if s == 1 else '@m')]
                segl = [(AP[i + 1] - AP[i]).length for i in range(len(AP) - 1)]; tot = sum(segl)
                bk = Vector(d.get('back', (0, 1, 0))); bk = Vector((bk.x * s, bk.y, bk.z)).normalized()
                # Interpolate a position along the current path.
                def along(u):
                    u = max(0.0, min(1.0, u)) * tot
                    for i, sl in enumerate(segl):
                        if u <= sl or i == len(segl) - 1:
                            f = u / sl if sl else 0; r = AR[i] + (AR[i + 1] - AR[i]) * f
                            return AP[i].lerp(AP[i + 1], f) + bk * r * d.get('off', 0.5)
                        u -= sl
            n = d.get('n', 5); L0, L1 = d.get('len', (0.15, 0.22)); W = d.get('width', 0.04); up = Vector(d.get('up', (0, -1, 0)))
            up = Vector((up.x * s, up.y, up.z)); side = dv.cross(up).normalized(); up = side.cross(dv).normalized()
            for i in range(n):
                t = i / max(n - 1, 1); sp0, sp1 = d.get('span', (0.0, 1.0))
                root = (along(sp0 + (sp1 - sp0) * t) if along else P0.lerp(P1, t)) + up * (d.get('stack', 0.004) * i); L = L0 + (L1 - L0) * t
                # `spread` fans the row (radians, first feather to last, round the face normal)
                Rf = Matrix.Rotation((t - 0.5) * d.get('spread', 0.0) * s, 3, up); fdv = (Rf @ dv).normalized(); fside = (Rf @ side).normalized()
                bm = bmesh.new(); rows = []
                for j in range(13):
                    v = j / 12
                    if d.get('round'):  # a covert or a swan's feather: broad, its tip rounded
                        half = W * 0.5 * min(1.0, (v / 0.12) ** 0.5) * (math.sqrt(max(0.0, 1 - ((v - 0.5) / 0.5) ** 2)) if v > 0.5 else 1.0)
                    else:
                        half = W * 0.5 * (math.sin(math.pi * min(v * 1.15, 1.0)) ** 0.55) * (1 - 0.25 * v)
                    c = root + fdv * (L * v) + up * (d.get('curl', 0.02) * L * v * v)
                    row = []
                    for q in (-1, -0.5, 0, 0.5, 1):
                        lift = (0.0025 if q == 0 else 0.0) + 0.002 * (1 - q * q)
                        row.append(bm.verts.new(c + fside * (half * q * (1 if q <= 0 else d.get('trail', 1.25))) + up * lift))
                    rows.append(row)
                uvl = bm.loops.layers.uv.new('vane')
                for j in range(12):
                    for q in range(4):
                        f = bm.faces.new((rows[j][q], rows[j][q + 1], rows[j + 1][q + 1], rows[j + 1][q]))
                        for lp, (qq, jj) in zip(f.loops, ((q, j), (q + 1, j), (q + 1, j + 1), (q, j + 1))): lp[uvl].uv = (qq / 4, jj / 12)
                me = bpy.data.meshes.new(nm); bm.to_mesh(me); bm.free()
                o = self._obj(nm, me, d['mat']); self._mod(o, 'SOLIDIFY', thickness=d.get('thick', 0.003)); self._mod(o, 'SUBSURF', levels=1, render_levels=2)
                for pl in o.data.polygons: pl.use_smooth = True
            return None
        if k == 'cowl':
            # a cowl neckline: a strip of the garment's cloth across the front from `x` to -`x` at height `z`, `drop`
            # deep, longer than the chest by `slack` and held only at its two ends, so a drape (real.drape) lets it fall
            # into the soft U folds of a cowl; without a drape it stays a smooth swag
            z0 = d['z']; x0 = d.get('x', 0.15); h = d.get('drop', 0.07); out = d.get('out', 0.012); sl = d.get('slack', 1.35)
            b = math.sqrt(max(0.0, (sl - 1) * (2 * x0) ** 2 * 3 / 8)); nu, nv = 40, 10
            bm = bmesh.new(); G = []
            for j in range(nv + 1):
                v = j / nv; row = []
                for i in range(nu + 1):
                    u = i / nu * 2 - 1; x = u * x0; z = z0 - v * h
                    row.append(bm.verts.new((x, self.front(x, z) - out - b * (1 - u * u) * (1 - 0.5 * v), z)))
                G.append(row)
            for j in range(nv):
                for i in range(nu): bm.faces.new((G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]))
            me = bpy.data.meshes.new(nm); bm.to_mesh(me); bm.free()
            o = self._obj(nm, me, d['mat']); vg = o.vertex_groups.new(name='pin')
            for j in range(nv + 1):
                for i in range(nu + 1):
                    u = abs(i / nu * 2 - 1); w = max(0.0, min(1.0, (u - 0.82) / 0.12))
                    if w > 0: vg.add([j * (nu + 1) + i], w, 'REPLACE')
            self._mod(o, 'SOLIDIFY', thickness=d.get('thick', 0.005)); self._mod(o, 'SUBSURF', levels=1, render_levels=1)
            return o
        if k == 'band':
            # a strap round the body at height z (an apron's ties, a belt, a sash), kept `out` off the skin, from
            # angle a0 to
            # a1 (0 is the front, pi the back; mirrored with sym); `knot` ties a small knot where it ends
            z = d['z']; cy, rx, ry = self.at_z(z); out = d.get('out', 0.02); a0, a1 = d.get('a', (0.6, math.pi))
            pts = []
            for i in range(17):
                a = a0 + (a1 - a0) * i / 16
                pts.append((math.sin(a) * (rx + out) * s, cy - math.cos(a) * (ry + out), z + d.get('sag', 0.0) * math.sin(math.pi * i / 16)))
            self.tube(nm, pts, d.get('r', 0.007), d['mat'])
            if d.get('knot') and s == 1: self.ball('knot', d['knot'], pts[-1], d['mat'], (1.3, 0.8, 1.0))
            return None
        if k == 'bow':
            # a bow tie on the throat
            z = d['z']; y = self.front(0, z) - d.get('out', 0.035); w = d.get('w', 1.0)
            for ss in (1, -1):
                o = self.loft('bow', [((0.008 * ss * w, 0, 0), 0.012 * w, 0.01), ((0.035 * ss * w, 0, 0), 0.035 * w, 0.018), ((0.06 * ss * w, 0, 0), 0.04 * w, 0.02), ((0.07 * ss * w, 0, 0), 0.02 * w, 0.012)], d['mat'], n=16)
                o.location = (0, y, z)
            self.ball('knot', 0.018 * w, (0, y - 0.015, z), d['mat'], (1.1, 0.7, 1.0)); return None
        if k == 'group':
            # parts that move together (a prop in a hand): built, then parented to one empty placed at `at`, turned
            # by `rot`
            e = bpy.data.objects.new(nm, None); self.sc.collection.objects.link(e)
            for c in d['parts']:
                o = self.part(c)
                if o is not None: o.parent = e
            e.location = X(d['at']); r = d.get('rot', (0, 0, 0)); e.rotation_euler = (r[0], r[1] * s, r[2] * s); return e
        raise ValueError('unknown part kind ' + k)

    # Assemble the components of the specified character.
    def build(self):
        S = self.spec
        if 'body' in S: self.body(S['body'])
        for d in S.get('parts', []):
            self.part(d, 1)
            if d.get('sym'): self.part(d, -1)
        if self.fused: self.fuse()
        if S.get('pose'): self.pose(S['pose'])
        if S.get('real') and not flag('--toy'): self.real(S['real'])

    def fuse(self):
        """the arms grown into the body: every `arm` joined to the body and the whole remade as one surface (a voxel remesh,
        `body.voxel` metres, then smoothed), so a shoulder is a shoulder, never a seam; each glove keeps its own material"""
        B = self.spec['body']; body = self.sc.objects[B.get('name', 'body')]
        bpy.ops.object.select_all(action='DESELECT')
        for o in [body] + [f[0] for f in self.fused]:
            bpy.context.view_layer.objects.active = o; o.select_set(True)
            for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        bpy.context.view_layer.objects.active = body; bpy.ops.object.join()
        rm = body.modifiers.new('fuse', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = B.get('voxel', 0.004); rm.adaptivity = 0.0
        bpy.ops.object.modifier_apply(modifier=rm.name)
        sm = body.modifiers.new('soft', 'SMOOTH'); sm.factor = 0.5; sm.iterations = B.get('soften', 4); bpy.ops.object.modifier_apply(modifier=sm.name)
        me = body.data
        while len(me.materials) > 1: me.materials.pop()
        slots = {}
        for o, P, R, g in self.fused:
            if g and g['mat'] not in slots: me.materials.append(self.mat(g['mat'])); slots[g['mat']] = len(me.materials) - 1
        for pl in me.polygons:
            pl.use_smooth = True; c = pl.center; best = None
            for o, P, R, g in self.fused:
                if not g: continue
                # the nearest bone of this arm decides: from the glove's joint down it is glove, so its top edge is a
                # clean line across the arm (the plane between two bones), never a ragged circle
                for i in range(len(P) - 1):
                    a, b = P[i], P[i + 1]; ab = b - a; f = max(0.0, min(1.0, (c - a).dot(ab) / ab.length_squared))
                    dd = (c - a.lerp(b, f)).length; r = R[i] + (R[i + 1] - R[i]) * f
                    if dd < r * 1.7 and (best is None or dd < best[0]): best = (dd, slots[g['mat']] if i >= g['from'] else 0)
            if best: pl.material_index = best[1]
        for o, P, R, g in self.fused:   # a glove's hem: a soft rolled edge where it ends on the arm
            if g and g.get('hem', 0.0025):
                i = g['from']; tg = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
                self.torus('hem', R[i] * 1.0 + g.get('hem', 0.0025) * 0.4, g.get('hem', 0.0025), tuple(P[i]), g['mat'], tg.to_track_quat('Z', 'Y').to_euler())
        self.fused = []

    def drape(self, D):
        """REAL CLOTH: the named clothing is let fall onto the body under gravity with Blender's cloth simulation, held
        where it is worn (`pin`: the band below its top edge, metres) and hugging by `shrink`, for `frames`; the folds
        form where cloth really folds (gathered at a neckline, pulled across a bust, hanging from the hips), then the
        result is kept as the garment's shape and given its thickness back. `soft` is its bending stiffness (silk 0.05,
        satin 0.5, denim 5), `weight` its mass in kg per vertex"""
        src = [o for o in self.sc.objects if o.type == 'MESH' and o.name.startswith(D['part'])]
        body = self.sc.objects[self.spec['body'].get('name', 'body')]
        # a light copy of the body for the cloth to rest on (the full one is too fine to collide quickly)
        proxy = body.copy(); proxy.data = body.data.copy(); self.sc.collection.objects.link(proxy); proxy.hide_render = True
        bpy.context.view_layer.objects.active = proxy
        for m in list(proxy.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        dm = proxy.modifiers.new('lite', 'DECIMATE'); dm.ratio = min(1.0, 30000 / max(1, len(proxy.data.polygons))); bpy.ops.object.modifier_apply(modifier=dm.name)
        proxy.modifiers.new('col', 'COLLISION'); proxy.collision.thickness_outer = D.get('gap', 0.003); proxy.collision.cloth_friction = 5
        sc = self.sc
        for o in src:
            bpy.context.view_layer.objects.active = o
            for m in [m for m in o.modifiers if m.type in ('SOLIDIFY',)]: o.modifiers.remove(m)
            if D.get('fine', 2): sub = o.modifiers.new('fine', 'SUBSURF'); sub.levels = D.get('fine', 2); bpy.ops.object.modifier_apply(modifier=sub.name)
            if 'pin' not in o.vertex_groups:   # a part may bring its own pins (a cowl is held at its two ends)
                zs = [(o.matrix_world @ v.co).z for v in o.data.vertices]; top = max(zs)
                vg = o.vertex_groups.new(name='pin')
                for v, z in zip(o.data.vertices, zs):
                    w = max(0.0, min(1.0, 1 - (top - z) / D.get('pin', 0.03)))
                    if w > 0: vg.add([v.index], w, 'REPLACE')
            cl = o.modifiers.new('Cloth', 'CLOTH'); st = cl.settings
            st.quality = D.get('quality', 6); st.mass = D.get('weight', 0.3); st.air_damping = 1.0
            st.tension_stiffness = st.compression_stiffness = D.get('stiff', 15); st.bending_stiffness = D.get('soft', 0.5)
            st.shrink_min = D.get('shrink', 0.0); st.vertex_group_mass = 'pin'; st.pin_stiffness = 1.0
            cl.collision_settings.distance_min = D.get('gap', 0.003); cl.collision_settings.use_self_collision = D.get('self', False)
            cl.point_cache.frame_start = 1; cl.point_cache.frame_end = D.get('frames', 40)
        sc.frame_start = 1; sc.frame_end = D.get('frames', 40)
        for f in range(1, D.get('frames', 40) + 1): sc.frame_set(f)
        for o in src:
            bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='Cloth')
            o.vertex_groups.clear(); self._mod(o, 'SOLIDIFY', thickness=D.get('thick', 0.006)); self._mod(o, 'SUBSURF', levels=1, render_levels=1)
            for pl in o.data.polygons: pl.use_smooth = True
        bpy.data.objects.remove(proxy, do_unlink=True); sc.frame_set(1)

    def real(self, R):
        """MAKE IT REAL (every character passes this stage: believable, never a toy):
        cloth gets folds (`folds`), feathered or furred skin gets layers of real feathers or tufts (`cards`)."""
        import random
        for D in R.get('drape', []): self.drape(D)
        for f in R.get('folds', []):
            for o in [o for o in self.sc.objects if o.type == 'MESH' and o.name.startswith(f['part'])]:
                if not any(m.type == 'SUBSURF' for m in o.modifiers): self._mod(o, 'SUBSURF', levels=2, render_levels=2)
                tx = bpy.data.textures.new(o.name + '-folds', 'CLOUDS'); tx.noise_scale = 1.0; tx.noise_depth = 2; tx.noise_basis = 'ORIGINAL_PERLIN'
                e = bpy.data.objects.new(o.name + '-foldspace', None); self.sc.collection.objects.link(e)
                e.scale = tuple(f.get('size', (0.05, 0.05, 0.35)))   # small across, long down: the folds hang
                dm = self._mod(o, 'DISPLACE', texture=tx, strength=f.get('amp', 0.008), mid_level=0.5, texture_coords='OBJECT', texture_coords_object=e)
                if f.get('zmax') is not None:   # folds fade out above zmax (keep a fitted bodice smooth)
                    vg = o.vertex_groups.new(name='folds'); zt = f['zmax']; fade = f.get('fade', 0.1)
                    for v in o.data.vertices:
                        w = max(0.0, min(1.0, (zt - (o.matrix_world @ v.co).z) / fade))
                        if w > 0: vg.add([v.index], w, 'REPLACE')
                    dm.vertex_group = 'folds'
        for c in R.get('cards', []):
            rnd = random.Random(c.get('seed', 7))
            dg = bpy.context.evaluated_depsgraph_get()
            src = [o for o in self.sc.objects if o.type == 'MESH' and o.name.startswith(c['on'])]
            bm = bmesh.new(); L, W = c.get('size', (0.06, 0.035)); cup = c.get('cup', 0.25)
            for o in src:
                me = o.evaluated_get(dg).to_mesh(); mw = o.matrix_world.copy()
                tris = []; total = 0.0
                me.calc_loop_triangles()
                for t in me.loop_triangles:
                    a, b2, c2 = (mw @ me.vertices[i].co for i in t.vertices)
                    ctr = (a + b2 + c2) / 3
                    if c.get('z') and not (c['z'][0] <= ctr.z <= c['z'][1]): continue
                    ar = ((b2 - a).cross(c2 - a)).length / 2; total += ar; tris.append((total, a, b2, c2))
                n_cards = int(c.get('density', 900) * total)
                import bisect
                keys = [t[0] for t in tris]
                for _ in range(n_cards):
                    k = bisect.bisect(keys, rnd.random() * total); _, a, b2, c2 = tris[min(k, len(tris) - 1)]
                    u, v = rnd.random(), rnd.random()
                    if u + v > 1: u, v = 1 - u, 1 - v
                    p = a + (b2 - a) * u + (c2 - a) * v; nrm = ((b2 - a).cross(c2 - a)).normalized()
                    flow = Vector(c.get('flow', (0, 0, -1))); d = (flow - nrm * flow.dot(nrm))
                    if d.length < 1e-4: continue
                    d.normalize(); side = nrm.cross(d)
                    sc = 1 + rnd.uniform(-0.25, 0.25); l, w = L * sc, W * sc
                    tw = rnd.uniform(-1, 1) * c.get('twist', 0.12); d2 = (d * math.cos(tw) + side * math.sin(tw)); side2 = nrm.cross(d2)
                    lift = c.get('lift', 0.35)
                    # a feather: a tapered vane along d2, cupped over its shaft, its root tucked in and its tip
                    # lifted off the skin
                    rows = 5; cols = 3; vs = []
                    for i in range(rows + 1):
                        t = i / rows; half = w * 0.5 * math.sin(math.pi * min(1, t * 1.15 + 0.08)) ** 0.8
                        row = []
                        for j in range(cols):
                            sj = (j / (cols - 1)) * 2 - 1
                            q = p + d2 * (l * t) + side2 * (half * sj) + nrm * (0.002 + l * lift * t * t - cup * half * sj * sj * 0.5 - (0.004 if t == 0 else 0))
                            row.append(bm.verts.new(q))
                        vs.append(row)
                    for i in range(rows):
                        for j in range(cols - 1): bm.faces.new((vs[i][j], vs[i][j + 1], vs[i + 1][j + 1], vs[i + 1][j]))
                o.evaluated_get(dg).to_mesh_clear()
            me2 = bpy.data.meshes.new(c['on'] + '-cards'); bm.to_mesh(me2); bm.free()
            ob = self._obj(c['on'] + '-cards', me2, c['mat']); self._mod(ob, 'SOLIDIFY', thickness=c.get('thick', 0.0015))

    def pose(self, p):
        """the head turned whole (tilt round x, turn round z, about `pivot`); the body bends into it from `from_z`."""
        piv = Vector(p['pivot']); HM = Matrix.Translation(piv) @ Matrix.Rotation(p.get('turn', 0), 4, 'Z') @ Matrix.Rotation(p.get('tilt', 0), 4, 'X') @ Matrix.Translation(-piv)
        bpy.context.view_layer.update(); z0, band, above = p['from_z'], p.get('band', 0.16), p['head_above']
        for o in list(self.sc.objects):
            if o.type not in ('MESH', 'CURVE') or o.parent: continue
            if o.name.startswith(self.spec.get('body', {}).get('name', 'body')) and o.type == 'MESH':
                for v in o.data.vertices:
                    if v.co.z > z0:
                        t = min(1.0, (v.co.z - z0) / band); t = t * t * (3 - 2 * t); v.co = v.co.lerp(HM @ v.co, t)
                continue
            c = sum((o.matrix_world @ Vector(b) for b in o.bound_box), Vector()) / 8
            if c.z > above: o.matrix_world = HM @ o.matrix_world

# ---------------------------------------------------------------------------------------------------- PICTURES
# Arrange the scene for the given character height.
def stage(height):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = int(flag('--samples', 48)); sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 540, 900
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'Medium High Contrast'; sc.view_settings.exposure = -0.2
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.2, 0.2, 0.22, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35
    k = height / 1.8; aim = Vector((0, 0, 0.9 * k))
    for nm, loc, en, sz in [('key', (-1.8, -2.6, 2.6), 190, 1.6), ('fill', (2.4, -2.2, 1.4), 60, 2.5), ('rim', (1.2, 2.4, 2.4), 200, 1.2)]:
        L = bpy.data.lights.new(nm, 'AREA'); L.energy = en * k * k; L.size = sz * k
        o = bpy.data.objects.new(nm, L); o.location = Vector(loc) * k; sc.collection.objects.link(o)
        o.rotation_euler = (aim - o.location).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 55
    return cam

# Render the requested views around the model.
def turntable(out, height, views, head_z=None):
    sc = bpy.context.scene; cam = stage(height); k = height / 1.8
    for a in views:
        t = math.radians(float(a)); d = (1.0 if head_z else 4.0) * k
        cz = head_z + 0.04 if head_z else 1.0 * k; az = head_z if head_z else 0.92 * k
        cam.location = (math.sin(t) * d, -math.cos(t) * d, cz)
        cam.rotation_euler = (Vector((0, 0, az)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(out, f"{'head' if head_z else 'view'}-{int(float(a)):03d}.png"); bpy.ops.render.render(write_still=True)

# ---------------------------------------------------------------------------------------------------- EXPORT
# Build and export the character within its triangle budget.
def export(spec, out, size=1024, tris=30000):
    """One mesh, one texture: every part joined, modifiers applied, thinned to `tris` triangles, unwrapped, and its
    colour (with ambient occlusion) and its bumps baked into <id>.webp and <id>-n.webp. <id>.bin holds positions
    (float32 x3), normals (int8 x3 + pad), uvs (uint16 x2) and triangle indices (uint32); <id>.json says where."""
    from PIL import Image
    import numpy as np
    sc = bpy.context.scene; sid = spec['id']
    bpy.ops.object.select_all(action='DESELECT')
    for o in list(sc.objects):
        if o.type == 'CURVE':
            bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o.select_set(False)
    meshes = [o for o in sc.objects if o.type == 'MESH']
    for o in meshes:
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        o.select_set(False)
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]; bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.join()
    ob = bpy.context.object; ob.name = sid; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    n0 = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n0 > tris:
        dm = ob.modifiers.new('dec', 'DECIMATE'); dm.ratio = tris / n0; bpy.ops.object.modifier_apply(modifier='dec')
    # the bake gets a UV set of its own, so a part's own (a feather's vane) still feeds its material while baking
    uvb = ob.data.uv_layers.new(name='bake'); ob.data.uv_layers.active = uvb
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003); bpy.ops.uv.pack_islands(margin=0.002)
    bpy.ops.object.mode_set(mode='OBJECT')
    img = {}
    for kind in ('color', 'ao', 'normal'):
        im = bpy.data.images.new(kind, size, size, float_buffer=False); im.colorspace_settings.name = 'sRGB' if kind == 'color' else 'Non-Color'; img[kind] = im
    # Set the destination image for texture baking.
    def target(im):
        for m in ob.data.materials:
            nt = m.node_tree; n = nt.nodes.get('bake') or nt.nodes.new('ShaderNodeTexImage'); n.name = 'bake'; n.image = im
            for x in nt.nodes: x.select = False
            n.select = True; nt.nodes.active = n
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 16; sc.render.bake.margin = 6
    for o in list(sc.objects): o.select_set(o == ob)
    bpy.context.view_layer.objects.active = ob
    # a DIFFUSE bake of a metal is black (its colour lives in the reflection): bake metals as their own colour, flat
    for m in ob.data.materials:
        b = m.node_tree.nodes.get('Principled BSDF')
        if b:
            for l in list(b.inputs['Metallic'].links): m.node_tree.links.remove(l)
            b.inputs['Metallic'].default_value = 0.0
    target(img['color']); sc.render.bake.use_pass_direct = False; sc.render.bake.use_pass_indirect = False; sc.render.bake.use_pass_color = True
    bpy.ops.object.bake(type='DIFFUSE')
    target(img['ao']); sc.cycles.samples = 32; bpy.ops.object.bake(type='AO')
    target(img['normal']); bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
    px = lambda im: (np.array(im.pixels[:]).reshape(size, size, 4)[::-1, :, :3])
    col, ao, nor = px(img['color']), px(img['ao']), px(img['normal'])
    ao = 0.35 + 0.65 * ao  # keep some light in the creases: the room's own light does the rest
    Image.fromarray((np.clip(col * ao, 0, 1) * 255).astype('uint8')).save(os.path.join(out, f'{sid}.webp'), quality=88)
    Image.fromarray((np.clip(nor, 0, 1) * 255).astype('uint8')).save(os.path.join(out, f'{sid}-n.webp'), quality=90)
    # THE FINE GRAIN AT RUN TIME: a bake cannot hold a weave or a leather grain at a headset's arm's length, so each
    # material that has one (detail_of) becomes its own draw group, and a second UV set, laid in that surface's real
    # size by box projection, lets the game tile the library's normal map over it as Blender does.
    mats = []
    for m in me_mats(ob):
        base = m.name.split('.')[0]; dd = detail_of(spec.get('materials', {}).get(base, {})) if m else None
        mats.append(dd)
    details = sorted({dd['src'] for dd in mats if dd})
    # corners: one vertex per (vertex, uv, normal, detail uv), so the seams of the unwrap stay sharp
    me = ob.data; me.calc_loop_triangles(); uvl = me.uv_layers.active.data
    key = {}; P, N, U, U1 = [], [], [], []; tris = {}
    for tri in me.loop_triangles:
        poly = me.polygons[tri.polygon_index]; mi = poly.material_index; dd = mats[mi] if mi < len(mats) else None
        ax = max(range(3), key=lambda i: abs(poly.normal[i])); tile = dd['tile'] if dd else 1.0
        for li in tri.loops:
            l = me.loops[li]; v = me.vertices[l.vertex_index]; uv = uvl[li].uv
            nrm = poly.normal if not poly.use_smooth else v.normal
            c = v.co; u1 = ((c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y)) if dd else (0.0, 0.0)
            u1 = (round(u1[0] / tile, 4), round(u1[1] / tile, 4))
            k2 = (l.vertex_index, round(uv.x, 5), round(uv.y, 5), round(nrm.x, 2), round(nrm.y, 2), round(nrm.z, 2), u1)
            if k2 not in key:
                key[k2] = len(P); P.append((c.x, c.z, -c.y)); N.append((nrm.x, nrm.z, -nrm.y)); U.append((uv.x, uv.y)); U1.append(u1)
            tris.setdefault(dd['src'] if dd else '', []).append(key[k2])
    I = []; groups = []
    for name in [''] + details:
        ix = tris.get(name, [])
        if ix: groups.append({'start': len(I), 'count': len(ix), 'detail': name or None}); I += ix
    for g in groups:
        if g['detail']:
            dd = next(x for x in mats if x and x['src'] == g['detail']); g['bump'] = dd.get('bump', 1.0)
            shutil.copyfile(os.path.join(TEXDIR, g['detail'] + '-n.webp'), os.path.join(out, g['detail'] + '-n.webp'))
    with open(os.path.join(out, f'{sid}.bin'), 'wb') as f:
        for p in P: f.write(struct.pack('<3f', *p))
        for n in N: f.write(struct.pack('<4b', *(max(-127, min(127, int(round(c * 127)))) for c in n), 0))
        for u in U: f.write(struct.pack('<2H', *(max(0, min(65535, int(round(c * 65535)))) for c in u)))
        for u in U1: f.write(struct.pack('<2f', *u))
        for i in I: f.write(struct.pack('<I', i))
    nv = len(P)
    meta = {'id': sid, 'name': spec.get('name', sid), 'height': spec.get('height_m'), 'verts': nv, 'tris': len(I) // 3,
            'layout': {'position': [0, nv * 12], 'normal': [nv * 12, nv * 4], 'uv': [nv * 16, nv * 4], 'uv1': [nv * 20, nv * 8], 'index': [nv * 28, len(I) * 4]},
            'map': f'{sid}.webp', 'normalMap': f'{sid}-n.webp', 'size': size, 'groups': groups,
            'axes': 'y up, faces +z (three.js)', 'rig': RIG_VERSION}
    with open(os.path.join(out, f'{sid}.json'), 'w') as f: json.dump(meta, f, indent=1)
    print(f"exported {sid}: {nv} verts, {len(I) // 3} tris, {size}px, detail {', '.join(details) or 'none'}")

# Collect the materials used by a mesh.
def me_mats(ob): return list(ob.data.materials)

# Rig format version for exported character data.
RIG_VERSION = '1.2.0'

# Build the requested model from command arguments.
def main():
    spec_path, out = ARGS[0], ARGS[1]
    spec = json.load(open(spec_path)); os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import addon_utils; addon_utils.enable('cycles')
    Rig(spec).build()
    h = spec.get('height_m', 1.8)
    views = str(flag('--views', '330,0,90')).split(',') if flag('--views', '330,0,90') not in (True, 'none') else []
    if views: turntable(out, h, views)
    if flag('--head'): turntable(out, h, views or ['330'], head_z=spec.get('head_z', h * 0.93))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, f"{spec['id']}.blend"))
    if flag('--export'): export(spec, out, int(flag('--size', 1024)), int(flag('--tris', 30000)))
    print('done', spec['id'])

if __name__ == '__main__':
    main()
