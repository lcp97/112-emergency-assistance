"""Prepara il modello di un personaggio (per esempio Alessandro) per il gioco.

    Blender -b --factory-startup -P blender/importa_personaggio.py -- originale.glb 1.80 [gradi] [uscita.glb]

- 1.80  altezza in metri (in piedi)
- gradi rotazione attorno all'asse verticale, se il personaggio non guarda avanti (0, 90, 180, 270)

Uscita predefinita: public/mondo/alessandro.glb. Scala, piedi all'origine, sguardo verso -Z (convenzione del gioco),
non più di 60.000 triangoli e texture da 1024. Scheletro e animazioni restano. L'originale non viene modificato.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

QUI = os.path.dirname(os.path.abspath(__file__))
MAX_TRI, MAX_TEX = 60000, 1024


def ingombro(maglie):
    bpy.context.view_layer.update()
    d = bpy.context.evaluated_depsgraph_get()
    p = []
    for o in maglie:
        e = o.evaluated_get(d)
        p += [e.matrix_world @ v.co for v in e.data.vertices]
    return [Vector((f(q[i] for q in p) for i in range(3))) for f in (min, max)]


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    origine, altezza = os.path.abspath(a[0]), float(a[1])
    gradi = float(a[2]) if len(a) > 2 else 0.0
    uscita = os.path.abspath(a[3]) if len(a) > 3 else os.path.join(QUI, "..", "public", "mondo", "alessandro.glb")
    if os.path.exists(uscita) and os.path.samefile(origine, uscita):
        raise SystemExit("L'uscita coincide con l'originale.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=origine)
    maglie = [o for o in bpy.data.objects if o.type == "MESH" and not o.hide_get()]
    if not maglie:
        raise SystemExit("Nessuna maglia nel file.")

    # Un solo genitore, così scheletro e animazioni non vengono toccati
    radice = bpy.data.objects.new("Personaggio", None)
    bpy.context.scene.collection.objects.link(radice)
    for o in list(bpy.data.objects):
        if o.parent is None and o is not radice:
            o.parent = radice
    b0, b1 = ingombro(maglie)
    s = altezza / (b1.z - b0.z)
    # Un personaggio glTF guarda verso -Y in Blender; il gioco lo vuole verso +Y (= -Z in glTF)
    radice.matrix_world = Matrix.Rotation(math.radians(180 + gradi), 4, "Z") @ Matrix.Scale(s, 4)
    b0, b1 = ingombro(maglie)
    radice.location -= Vector(((b0.x + b1.x) / 2, (b0.y + b1.y) / 2, b0.z))

    tri = sum(len(p.vertices) - 2 for o in maglie for p in o.data.polygons)
    if tri > MAX_TRI:
        for o in maglie:
            if o.data.shape_keys:
                print("Lascio intera", o.name, "(ha espressioni facciali)")
                continue
            m = o.modifiers.new("Riduci", "DECIMATE")
            m.ratio = MAX_TRI / tri
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
            bpy.ops.object.modifier_apply(modifier=m.name)
    for im in bpy.data.images:
        k = max(im.size) if im.size else 0
        if k > MAX_TEX:
            im.scale(max(1, im.size[0] * MAX_TEX // k), max(1, im.size[1] * MAX_TEX // k))

    b0, b1 = ingombro(maglie)
    os.makedirs(os.path.dirname(uscita), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=uscita, export_format="GLB", export_image_format="WEBP", export_image_quality=85)
    dopo = sum(len(p.vertices) - 2 for o in maglie for p in o.data.polygons)
    print(f"PERSONAGGIO altezza {b1.z - b0.z:.3f} m, base {b0.z:.4f}, larghezza {b1.x - b0.x:.2f} m, "
          f"triangoli {tri} -> {dopo}, file {os.path.getsize(uscita) / 1e6:.2f} MB")


main()
