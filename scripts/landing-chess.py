"""Generate SSCI's chess set. Run in Blender with --background --factory-startup --python.
The animation rig uses glTF local coordinates (+Y up), 0.88 units per square.
"""
import bpy
from math import sin, cos, tau, radians
from pathlib import Path

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
objects = []


def mesh(name, vertices, faces, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    for f in data.polygons:
        f.use_smooth = smooth
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    objects.append(obj)
    return obj


def lathe(profile, n=48):
    vertices = [(r*cos(tau*i/n), r*sin(tau*i/n), z)
                for r, z in profile for i in range(n)]
    faces = [(j*n+i, j*n+(i+1)%n, (j+1)*n+(i+1)%n, (j+1)*n+i)
             for j in range(len(profile)-1) for i in range(n)]
    return mesh('Turned', vertices, faces)


def ball(x, y, z, rx, ry, rz):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=18, location=(x,y,z))
    obj = bpy.context.object
    obj.scale = (rx, ry, rz)
    bpy.ops.object.shade_smooth()
    objects.append(obj)


def bevel(obj, width):
    mod = obj.modifiers.new('Polished edge', 'BEVEL')
    mod.width, mod.segments, mod.harden_normals = width, 3, True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def block(x, y, z, w, d, h, rounding, yaw=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x,y,z))
    obj = bpy.context.object
    obj.scale = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if rounding:
        bevel(obj, rounding)
    obj.rotation_euler.z = yaw
    objects.append(obj)
    return obj


def finish(name, color, copies=()):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    obj = objects[0]
    bpy.context.view_layer.objects.active = obj
    if len(objects) > 1:
        bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.name = obj.data.name = name
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.roughness = .32
    obj.data.materials.append(mat)
    for alias in copies:
        clone = obj.copy()
        clone.name = alias
        bpy.context.collection.objects.link(clone)
    objects.clear()


ivory = (.9,.74,.5)
walnut = (.105,.036,.016)
block(0,0,-.0075,7.04,7.04,.09,.008)
finish('Board', ivory)
block(0,0,-.18,7.65,7.65,.36,.075)
block(0,0,-.37,7.48,7.48,.12,.042)
block(0,0,-.095,7.70,7.70,.085,.032)
finish('Board_Frame', walnut)
block(0,0,-.02,7.14,7.14,.07,.012)
block(0,0,-.29,7.66,7.66,.025,.01)
finish('Board_Inlay', (.527,.067,.088))

foot = [(.001,0),(.37,0),(.39,.012),(.4,.035),(.4,.065),(.39,.082),
        (.38,.09),(.38,.105),(.395,.125),(.395,.158),(.38,.19),
        (.35,.225),(.3,.25),(.295,.265),(.31,.28),(.31,.30),
        (.295,.315),(.265,.32)]
lathe([(r*.85,z*.85) for r,z in foot] +
      [(.19,.32),(.144,.45),(.117,.61),(.119,.72),(.15,.78),
       (.225,.8),(.24,.83),(.235,.86),(.21,.88),(.145,.89),(.11,.95),(.001,.96)])
ball(0,0,1.102,.246,.246,.246)
finish('Piece_Pawn_Hero', ivory, ['Piece_Pawn_Terracotta','Piece_Pawn_Honey'])

lathe(foot+[(.218,.46),(.176,.72),(.147,1.13),(.16,1.34),(.215,1.41),
            (.315,1.43),(.34,1.46),(.34,1.49),(.32,1.51),(.234,1.53),
            (.22,1.56),(.26,1.58),(.27,1.61),(.256,1.64),(.22,1.65),
            (.23,1.73),(.27,1.84),(.33,1.96),(.335,2.0),(.32,2.02),
            (.315,2.04),(.35,2.065),(.35,2.1),(.33,2.12),(.24,2.125),
            (.2,2.18),(.14,2.215),(.075,2.22),(.001,2.22)])
block(0,0,2.408,.098,.092,.46,.015)
block(0,0,2.485,.332,.092,.095,.015)
finish('Piece_King', ivory)

lathe(foot+[(.245,.39),(.205,.78),(.225,1.1),(.265,1.12),(.28,1.15),
            (.27,1.18),(.30,1.20),(.31,1.22),(.31,1.35),(.225,1.35),(.225,1.27),(.001,1.27)])
for i in range(6):
    a = i*tau/6
    block(.264*cos(a),.264*sin(a),1.41,.093,.164,.145,.012,a)
finish('Piece_Rook', walnut)

lathe(foot+[(.213,.409),(.154,.70),(.134,.95),(.145,1.04),(.168,1.11),
            (.258,1.13),(.28,1.155),(.278,1.19),(.22,1.22),(.166,1.23),
            (.19,1.25),(.205,1.28),(.19,1.31),(.125,1.32),(.001,1.32)])
mitre = lathe([(.001,1.302),(.125,1.31),(.205,1.355),(.244,1.45),(.248,1.53),
               (.228,1.61),(.18,1.70),(.095,1.81),(.046,1.9),(.001,1.9),(.001,1.302)])
slot = block(-.16,0,1.735,.058,1,.55,0)
slot.rotation_euler.y = radians(-41)
mod = mitre.modifiers.new('Mitre notch','BOOLEAN')
mod.operation, mod.object = 'DIFFERENCE', slot
bpy.context.view_layer.objects.active = mitre
bpy.ops.object.modifier_apply(modifier=mod.name)
objects.remove(slot)
bpy.data.objects.remove(slot, do_unlink=True)
ball(0,0,1.916,.083,.083,.083)
finish('Piece_Bishop', ivory, ['Piece_Bishop_Back'])

# Carved profile with tapered cross sections, paired ears, cheeks, eyes and a ridged mane.
lathe(foot+[(.298,.36),(.332,.375),(.345,.4),(.33,.43),(.285,.45),(.001,.45)])
def loft(sections, n=24):
    verts = [(x+w*cos(tau*i/n), y+d*sin(tau*i/n), z)
             for x,y,z,w,d in sections for i in range(n)]
    faces = [(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i)
             for j in range(len(sections)-1) for i in range(n)]
    faces += [tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))]
    obj = mesh('Carving',verts,faces)
    sub = obj.modifiers.new('Curve','SUBSURF')
    sub.levels = 1
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=sub.name)

loft([(0,0,.41,.296,.265),(-.02,0,.48,.33,.28),(-.055,0,.65,.335,.235),
      (.083,0,.89,.238,.187),(.119,0,1.04,.213,.154),(.118,0,1.18,.222,.161),
      (.039,0,1.38,.29,.175),(-.024,0,1.52,.264,.143),(-.093,0,1.63,.126,.106)])
loft([(-.46,0,.985,.069,.077),(-.455,0,1.025,.129,.115),(-.458,0,1.101,.16,.122),
      (-.432,0,1.18,.148,.11),(-.301,0,1.291,.191,.134),(-.189,0,1.432,.21,.16),
      (-.142,0,1.573,.15,.112),(-.115,0,1.612,.099,.094)])
for side in (-1,1):
    ball(-.082,.092*side,1.32,.17,.105,.176)
    ball(-.28,.122*side,1.424,.047,.033,.039)
    ball(-.522,.087*side,1.137,.046,.029,.031)
    loft([(-.1,.067*side,1.545,.08,.053),(-.074,.082*side,1.659,.064,.051),
          (-.131,.112*side,1.837,.008,.008)],12)
loft([(.294,0,.51,.055,.078),(.36,0,.85,.08,.08),(.381,0,1.14,.082,.077),
      (.297,0,1.42,.086,.088),(.16,0,1.59,.103,.09),(.024,0,1.638,.067,.066)])
for x,z in [(.142,1.58),(.229,1.51),(.297,1.42),(.344,1.32),(.374,1.21),(.38,1.1),(.376,.99),(.36,.88),(.342,.77)]:
    loft([(x+.075,0,z-.13,.022,.034),(x+.012,0,z,.102,.114),(x-.064,0,z+.092,.043,.069)],12)
finish('Piece_Knight_Hero', walnut, ['Piece_Knight_Ivory'])

bpy.ops.export_scene.gltf(filepath=str(Path(__file__).with_name("ssci-chess.glb")),export_format='GLB',
                          export_texcoords=False,export_normals=True,export_cameras=False)
