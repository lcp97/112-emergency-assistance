"""Rendering di controllo dei GLB: Blender -b -P blender/anteprima.py -- cartella_uscita"""
import glob
import math
import os
import sys

import bpy
from mathutils import Vector

out = sys.argv[sys.argv.index("--") + 1]
qui = os.path.dirname(os.path.abspath(__file__))
for f in sorted(glob.glob(os.path.join(qui, "..", "assets", "modelli", "*.glb"))):
    n = os.path.basename(f)[:-4]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f)
    sc = bpy.context.scene
    pts = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == "MESH" for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    c, r = (lo + hi) / 2, (hi - lo).length / 2
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    d = Vector((0.55, -1, 0.62)).normalized()
    if n == "sala":
        cam.location, cam.data.lens = Vector((0.6, -3.6, 1.6)), 18
        cam.rotation_euler = (math.radians(88), 0, math.radians(12))
    else:
        cam.location = c + d * r * 3.1
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.clip_start = 0.01
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "MATERIAL"
    sc.display.shading.show_cavity = True
    sc.display.shading.show_shadows = True
    for m in bpy.data.materials:
        b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
        m.diffuse_color = [min(1, v ** 0.6 + 0.08) for v in b.inputs["Base Color"].default_value[:3]] + [1]
    sc.render.resolution_x, sc.render.resolution_y = 640, 640
    sc.render.filepath = os.path.join(out, n + ".png")
    bpy.ops.render.render(write_still=True)
