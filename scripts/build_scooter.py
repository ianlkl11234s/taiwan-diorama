#!/usr/bin/env python3
"""Build a compact, unbranded Taiwanese-style parked scooter prop.

Blender uses Z-up.  The glTF exporter converts this to Y-up: Blender -Y is
the scooter's forward direction and becomes positive glTF Z.
"""
from pathlib import Path
import math
import bpy

OUT = Path(__file__).resolve().parents[1] / "web" / "scooter.glb"


def material(name, colour, metallic=0.0, roughness=0.55):
    item = bpy.data.materials.new(name)
    item.diffuse_color = (*colour, 1.0)
    item.use_nodes = True
    bsdf = item.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*colour, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return item


MATERIALS = {
    "body": material("body", (1.0, 1.0, 1.0), 0.0, 0.38),
    "rubber": material("rubber", (0.025, 0.028, 0.027), 0.0, 0.72),
    "metal": material("metal", (0.22, 0.25, 0.26), 0.8, 0.28),
    "trim": material("trim", (0.075, 0.085, 0.09), 0.15, 0.42),
    "lamp": material("lamp", (0.96, 0.78, 0.32), 0.0, 0.2),
    "tail": material("tail", (0.72, 0.025, 0.015), 0.0, 0.25),
}
GROUPS = {key: [] for key in MATERIALS}


def add(obj, key, name):
    obj.name = name
    obj.data.materials.append(MATERIALS[key])
    GROUPS[key].append(obj)
    return obj


def sphere(name, loc, scale, key, segments=12, rings=8, rotation=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings,
                                        location=loc, rotation=rotation or (0, 0, 0))
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return add(obj, key, name)


def cube(name, loc, size, key, bevel=0.0, rotation=None):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rotation or (0, 0, 0))
    obj = bpy.context.object
    obj.scale = tuple(value / 2 for value in size)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        modifier = obj.modifiers.new("soft edge", "BEVEL")
        modifier.width, modifier.segments = bevel, 1
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return add(obj, key, name)


def cylinder(name, loc, radius, depth, key, vertices=12, rotation=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth,
                                       location=loc, rotation=rotation or (0, 0, 0))
    return add(bpy.context.object, key, name)


def join_groups():
    for key, objects in GROUPS.items():
        if not objects:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
        objects[0].name = "scooter_" + key


bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)

# Wheels and simple silver rim hubs.  Their lower extent is exactly z=0.
WHEEL_RADIUS = 0.19
WHEEL_Z = WHEEL_RADIUS * math.cos(math.pi / 14)
for y, label in ((-0.67, "front"), (0.62, "rear")):
    cylinder(label + " tyre", (0, y, WHEEL_Z), WHEEL_RADIUS, 0.115, "rubber", 14,
             (0, math.radians(90), 0))
    for x in (-0.063, 0.063):
        cylinder(label + " rim", (x, y, WHEEL_Z), 0.115, 0.012, "metal", 12,
                 (0, math.radians(90), 0))
    cylinder(label + " hub", (0, y, WHEEL_Z), 0.047, 0.13, "metal", 10,
             (0, math.radians(90), 0))

# Underbody, curved engine cover and broad footboard make the parked silhouette readable.
sphere("rounded rear body", (0, 0.34, 0.54), (0.34, 0.42, 0.42), "body", 10, 6)
sphere("lower engine cowl", (0.03, 0.45, 0.34), (0.31, 0.31, 0.22), "body", 10, 6)
cube("floorboard", (0, -0.02, 0.42), (0.48, 0.76, 0.105), "trim", 0.045)
cube("floorboard inset", (0, -0.07, 0.48), (0.32, 0.55, 0.018), "rubber", 0.015)

# The sloped apron and front fender distinguish a scooter from a small motorcycle.
sphere("front apron", (0, -0.40, 0.76), (0.35, 0.18, 0.56), "body", 10, 6,
       (math.radians(-12), 0, 0))
sphere("front fender", (0, -0.68, 0.33), (0.235, 0.22, 0.17), "body", 10, 6)
cube("steering neck", (0, -0.38, 1.07), (0.18, 0.16, 0.48), "body", 0.045,
     (math.radians(-14), 0, 0))

# Saddle and its small raised rear grab rail.
sphere("contoured seat", (0, 0.27, 1.00), (0.285, 0.38, 0.105), "trim", 10, 6)
cylinder("rear grab rail", (0, 0.61, 1.02), 0.027, 0.38, "metal", 8,
         (0, math.radians(90), 0))

# Headlight, tail light, indicators, and unbranded instrument pod.
sphere("headlamp lens", (0, -0.575, 1.03), (0.19, 0.035, 0.115), "lamp", 12, 8,
       (math.radians(-12), 0, 0))
sphere("tail lamp", (0, 0.70, 0.82), (0.17, 0.035, 0.07), "tail", 10, 6)
for x in (-0.29, 0.29):
    sphere("front indicator", (x, -0.54, 0.82), (0.045, 0.035, 0.045), "lamp", 8, 6)
    sphere("rear indicator", (x, 0.67, 0.72), (0.04, 0.035, 0.04), "lamp", 8, 6)
sphere("instrument pod", (0, -0.43, 1.27), (0.16, 0.12, 0.095), "trim", 10, 7,
       (math.radians(-12), 0, 0))

# Handlebar, mirror stalks, and mirrors remain within the 0.85 m width envelope.
cylinder("handlebar", (0, -0.43, 1.28), 0.028, 0.64, "metal", 8,
         (0, math.radians(90), 0))
for x, direction in ((-0.27, -1), (0.27, 1)):
    cylinder("mirror stalk", (x, -0.42, 1.39), 0.018, 0.28, "metal", 8,
             (0, math.radians(28 * direction), math.radians(20 * direction)))
    sphere("rear view mirror", (0.33 * direction, -0.42, 1.48),
           (0.075, 0.035, 0.105), "trim", 10, 7)

# Exposed suspension plus a low side exhaust give useful close-up material detail.
for x in (-0.105, 0.105):
    cylinder("front fork", (x, -0.58, 0.57), 0.018, 0.58, "metal", 8,
             (math.radians(-14), 0, 0))
cylinder("exhaust", (0.27, 0.47, 0.31), 0.07, 0.43, "metal", 12,
         (math.radians(90), 0, 0))
cylinder("exhaust tip", (0.27, 0.70, 0.31), 0.052, 0.035, "trim", 10,
         (math.radians(90), 0, 0))

join_groups()

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=str(OUT), export_format="GLB", use_selection=True,
    export_materials="EXPORT", export_image_format="NONE",
    export_cameras=False, export_lights=False, export_animations=False,
    export_yup=True,
)
print(f"wrote {OUT}")
