#!/usr/bin/env python3
"""Build an original, texture-free Taiwanese arcade snack-shop prop.

Blender source uses Z-up.  The glTF exporter converts it to the consumer
coordinate system: X is width, Y is up, and positive Z faces the street.
"""
from pathlib import Path
import math
import bpy

OUT = Path(__file__).resolve().parents[1] / "web" / "shop.glb"


def mat(name, color, emission=0.0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1.0)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*color, 1.0)
    p.inputs["Roughness"].default_value = 0.72
    if emission:
        p.inputs["Emission Color"].default_value = (*color, 1.0)
        p.inputs["Emission Strength"].default_value = emission
    return m


M = {
    "wall": mat("plaster warm grey", (0.52, 0.46, 0.38)),
    "tile": mat("tile charcoal", (0.09, 0.10, 0.10)),
    "metal": mat("painted steel", (0.15, 0.20, 0.20)),
    "cream": mat("awning cream", (0.88, 0.72, 0.45)),
    "stripe": mat("awning muted red", (0.52, 0.10, 0.07)),
    "wood": mat("stall wood", (0.30, 0.13, 0.06)),
    "red": mat("stool red", (0.68, 0.07, 0.04)),
    "glass": mat("window dark", (0.035, 0.07, 0.07)),
    "light": mat("lantern glow", (1.0, 0.46, 0.14), 1.8),
    "sign": mat("lightbox ivory", (1.0, 0.77, 0.35), 1.25),
}
GROUPS = {k: [] for k in M}


def cube(name, loc, scale, key, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = (scale[0] / 2, scale[1] / 2, scale[2] / 2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = o.modifiers.new("soft edges", "BEVEL")
        mod.width, mod.segments = bevel, 1
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.data.materials.append(M[key])
    GROUPS[key].append(o)
    return o


def cyl(name, loc, radius, depth, key, vertices=8, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc,
                                       rotation=rot or (0, 0, 0))
    o = bpy.context.object
    o.name = name
    o.data.materials.append(M[key])
    GROUPS[key].append(o)
    return o


def merge_material_groups():
    for key, objs in GROUPS.items():
        if not objs:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        objs[0].name = "shop_" + key


bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)

# Back wall lives at Blender Y=0 (glTF Z=0); Blender negative Y is the street.
# Its rear face is exactly at Y=0, which becomes glTF street-depth Z=0.
cube("back plaster wall", (0, -0.10, 1.20), (6.0, 0.20, 2.40), "wall")
cube("tiled shop floor", (0, -1.18, 0.04), (5.85, 2.35, 0.08), "tile")

# Recessed dark storefront and counter opening.
cube("shop window", (0.55, -0.24, 1.22), (3.65, 0.035, 1.30), "glass")
cube("window lower sill", (0.55, -0.37, 0.58), (3.85, 0.25, 0.18), "metal", 0.025)
cube("left door", (-1.62, -0.24, 1.18), (0.60, 0.06, 1.72), "metal")
cube("door glass", (-1.62, -0.28, 1.31), (0.43, 0.025, 1.34), "glass")
for x in (-0.55, 0.55, 1.65):
    cube("window mullion", (x, -0.26, 1.26), (0.055, 0.07, 1.25), "metal")

# Arcade's two load-bearing columns and lintel, intentionally open to the pavement.
for x in (-2.48, 2.48):
    cube("arcade column", (x, -1.05, 1.08), (0.30, 0.30, 2.16), "wall", 0.025)
    cube("column foot", (x, -1.05, 0.15), (0.45, 0.45, 0.18), "tile", 0.02)
cube("arcade lintel", (0, -0.90, 2.15), (5.30, 0.38, 0.24), "wall", 0.02)

# Shallow striped awning: canopy, a valance, then seven alternating stripes.
awning = cube("awning base", (0, -1.08, 2.05), (5.35, 1.15, 0.12), "cream", 0.025)
awning.rotation_euler.x = math.radians(-8)
for x in (-2.15, -1.43, -0.71, 0.01, 0.73, 1.45, 2.17):
    stripe = cube("awning stripe", (x, -1.08, 2.125), (0.29, 1.17, 0.025), "stripe")
    stripe.rotation_euler.x = math.radians(-8)
cube("awning valance", (0, -1.66, 1.93), (5.35, 0.10, 0.30), "cream", 0.02)
for x in (-2.15, -1.43, -0.71, 0.01, 0.73, 1.45, 2.17):
    cube("valance stripe", (x, -1.715, 1.93), (0.29, 0.025, 0.30), "stripe")

# A plain glowing lightbox, deliberately no logos or words.
cube("lightbox housing", (-0.75, -1.62, 2.13), (1.75, 0.14, 0.42), "metal", 0.025)
cube("lightbox face", (-0.75, -1.70, 2.13), (1.53, 0.025, 0.26), "sign", 0.01)
for x in (-1.21, -0.75, -0.29):
    cyl("lightbox dot", (x, -1.725, 2.13), 0.052, 0.02, "stripe", 12, (math.radians(90), 0, 0))

# Snack stall with pan and small warm lantern beneath the arcade.
cube("stall counter", (1.18, -1.20, 0.93), (1.78, 0.66, 0.16), "wood", 0.035)
cube("stall body", (1.18, -1.02, 0.53), (1.48, 0.32, 0.76), "wood", 0.025)
for x in (0.57, 1.79):
    cube("stall leg", (x, -1.19, 0.39), (0.09, 0.10, 0.72), "metal")
cyl("cooking pan", (1.18, -1.22, 1.06), 0.27, 0.075, "metal", 12)
cyl("pan rim", (1.18, -1.22, 1.11), 0.30, 0.025, "metal", 12)
cyl("lantern", (1.96, -1.47, 1.42), 0.105, 0.23, "light", 10)
cyl("lantern cap", (1.96, -1.47, 1.55), 0.13, 0.04, "metal", 10)

# Three red plastic stools; low-poly forms keep this a reusable city prop.
for x, y in ((-0.98, -1.67), (-0.42, -1.86), (0.15, -1.60)):
    cyl("red stool seat", (x, y, 0.46), 0.19, 0.075, "red", 10)
    cyl("red stool body", (x, y, 0.25), 0.125, 0.38, "red", 10)
    cyl("red stool foot", (x, y, 0.07), 0.19, 0.045, "red", 10)

# Modest exterior lamp bracket provides one more recognisable streetscape cue.
cube("lamp bracket", (-2.12, -1.39, 1.72), (0.05, 0.38, 0.05), "metal")
cyl("street lamp shade", (-2.12, -1.58, 1.62), 0.13, 0.14, "metal", 10)
cyl("street lamp glow", (-2.12, -1.58, 1.55), 0.08, 0.09, "light", 10)

merge_material_groups()

# Export cleanly: no cameras, lights, animation, textures, or applied scene transforms.
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=str(OUT), export_format="GLB", use_selection=True,
    export_materials="EXPORT", export_image_format="NONE",
    export_cameras=False, export_lights=False, export_animations=False,
    export_yup=True,
)
print(f"wrote {OUT}")
