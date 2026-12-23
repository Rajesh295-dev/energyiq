"""Reproducible Blender 4.3 Python generator for EnergyIQ Phase M2 campus architecture GLBs.

Authors 9 distinct, original, multi-material architectural models aligned strictly to
Gautam University's masterplan metric coordinates (+Y up, +Z forward, 1 BU = 1 m):
  1. admin-hall.glb        (Founders Administration Hall + Clock Tower + Solar Wells)
  2. library.glb           (Central Knowledge Library + Rotunda Drum + Ribbed Dome + Portico)
  3. engineering-hall.glb  (Raman Engineering Hall + Atrium + Brise-Soleil + Penthouse)
  4. science-complex.glb   (Curie Science & Math Twin Wings + Skybridge + Stacks + Solar)
  5. research-lab.glb      (Materials Research Lab + Sawtooth Clerestory + Solar)
  6. residence-north.glb   (North Quad Georgian Brick Residence + Dormers + Solar)
  7. residence-south.glb   (South Meadow Residence Hall + Entry Bays + Solar)
  8. sports-center.glb     (Sports & Recreation Center + Ribbed Barrel Vault + Curved PV)
  9. entrance-gateway.glb  (Gautam University Brick/Limestone Gatehouse + Wrought-Iron Gates)

Dynamic elements (BuildingWindowGrid, clock face + moving hands, exterior SconceStrip,
independently clickable solar-eng-roof array, entrance nameplates, and weather-driven snow caps)
remain mounted seamlessly on exact React anchors.

Run with isolated Blender Python venv:
    .tools/blender-venv/bin/python tools/blender/build_m2_campus_architecture.py \
        --out-dir apps/web/public/assets/models
"""

from __future__ import annotations

import argparse
import math
import os
import sys
from typing import Sequence


def _parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Build EnergyIQ M2 campus architecture GLBs")
    parser.add_argument(
        "--out-dir",
        default="apps/web/public/assets/models",
        help="Target output directory for compiled .glb files",
    )
    return parser.parse_args(argv)


def _require_bpy():
    import bpy  # type: ignore
    import bmesh  # type: ignore
    return bpy, bmesh


def clear_scene(bpy) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(
    bpy,
    name: str,
    base_color: Sequence[float],
    metallic: float = 0.0,
    roughness: float = 0.72,
    coat: float = 0.0,
    emissive: Sequence[float] | None = None,
    emissive_strength: float = 0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color[:3], 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    if emissive and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emissive[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


def make_palette(bpy) -> dict[str, object]:
    """Consistent architectural material slots recognized by Three.js PBR enhancer."""
    return {
        "brick": make_mat(bpy, "m2_brick", (0.58, 0.28, 0.22), roughness=0.86),
        "brick_dark": make_mat(bpy, "m2_brick_dark", (0.42, 0.20, 0.16), roughness=0.88),
        "limestone": make_mat(bpy, "m2_limestone", (0.86, 0.82, 0.75), roughness=0.74),
        "limestone_dark": make_mat(bpy, "m2_limestone_dark", (0.72, 0.67, 0.59), roughness=0.80),
        "concrete": make_mat(bpy, "m2_concrete", (0.74, 0.76, 0.77), roughness=0.80),
        "concrete_dark": make_mat(bpy, "m2_concrete_dark", (0.52, 0.55, 0.58), roughness=0.86),
        "slate_roof": make_mat(bpy, "m2_slate_roof", (0.21, 0.26, 0.31), roughness=0.74),
        "terracotta_roof": make_mat(bpy, "m2_terracotta_roof", (0.34, 0.28, 0.26), roughness=0.76),
        "copper": make_mat(bpy, "m2_copper_verdigris", (0.25, 0.42, 0.45), metallic=0.35, roughness=0.46),
        "dome_slate": make_mat(bpy, "m2_dome_slate", (0.31, 0.40, 0.49), metallic=0.32, roughness=0.44),
        "dark_metal": make_mat(bpy, "m2_dark_metal", (0.17, 0.20, 0.24), metallic=0.65, roughness=0.42),
        "wrought_iron": make_mat(bpy, "m2_wrought_iron", (0.11, 0.13, 0.15), metallic=0.72, roughness=0.45),
        "aluminum": make_mat(bpy, "m2_aluminum", (0.68, 0.72, 0.76), metallic=0.78, roughness=0.34),
        "gold_brass": make_mat(bpy, "m2_gold_brass", (0.78, 0.62, 0.26), metallic=0.85, roughness=0.28),
        "mahogany": make_mat(bpy, "m2_mahogany", (0.30, 0.16, 0.11), roughness=0.58, coat=0.15),
        "cedar": make_mat(bpy, "m2_cedar", (0.52, 0.35, 0.22), roughness=0.72),
        "glass_tint": make_mat(bpy, "m2_glass_tint", (0.16, 0.28, 0.38), metallic=0.25, roughness=0.12, coat=0.85),
        "solar_pv": make_mat(bpy, "m2_solar_pv", (0.06, 0.14, 0.28), metallic=0.45, roughness=0.16, coat=0.90),
        "sports_teal": make_mat(bpy, "m2_sports_teal", (0.17, 0.35, 0.33), roughness=0.74),
        "sports_wall": make_mat(bpy, "m2_sports_wall", (0.81, 0.84, 0.86), roughness=0.66),
    }


def apply_chamfer(bpy, obj, width: float = 0.02, smooth: bool = False) -> None:
    if width > 0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = width
        mod.segments = 2 if smooth else 1
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(32.0)
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    else:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
    if smooth:
        bpy.ops.object.shade_smooth()
    else:
        bpy.ops.object.shade_flat()
    obj.select_set(False)


def add_box(
    bpy,
    loc: Sequence[float],
    size: Sequence[float],
    mat,
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    bevel: float = 0.02,
):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.scale = (size[0], size[1], size[2])
    obj.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    apply_chamfer(bpy, obj, width=bevel, smooth=False)
    return obj


def add_y_cylinder(
    bpy,
    loc: Sequence[float],
    radius: float,
    height: float,
    mat,
    segments: int = 16,
    bevel: float = 0.015,
):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segments, radius=radius, depth=height, location=loc)
    obj = bpy.context.active_object
    obj.rotation_euler = (-math.pi / 2.0, 0.0, 0.0)
    obj.data.materials.append(mat)
    apply_chamfer(bpy, obj, width=bevel, smooth=True)
    return obj


def add_y_cone(
    bpy,
    loc: Sequence[float],
    r1: float,
    r2: float,
    height: float,
    mat,
    segments: int = 16,
):
    bpy.ops.mesh.primitive_cone_add(vertices=segments, radius1=r1, radius2=r2, depth=height, location=loc)
    obj = bpy.context.active_object
    obj.rotation_euler = (-math.pi / 2.0, 0.0, 0.0)
    obj.data.materials.append(mat)
    apply_chamfer(bpy, obj, width=0.0, smooth=(segments >= 14))
    return obj


def add_classical_column(bpy, x: float, y_base: float, z: float, height: float, radius: float, mat, base_mat) -> None:
    add_box(bpy, (x, y_base + 0.16, z), (radius * 2.75, 0.32, radius * 2.75), base_mat, bevel=0.02)
    add_y_cylinder(bpy, (x, y_base + 0.38, z), radius * 1.18, 0.14, base_mat, segments=16, bevel=0.015)
    shaft_h = max(1.0, height - 0.80)
    add_y_cone(bpy, (x, y_base + 0.45 + shaft_h / 2.0, z), radius, radius * 0.86, shaft_h, mat, segments=18)
    cap_y = y_base + height - 0.18
    add_box(bpy, (x, cap_y + 0.08, z), (radius * 2.55, 0.20, radius * 2.55), base_mat, bevel=0.02)
    add_y_cylinder(bpy, (x, cap_y - 0.08, z), radius * 1.05, 0.16, base_mat, segments=16, bevel=0.01)


def add_gable_pediment(bpy, bmesh, loc: Sequence[float], width: float, height: float, depth: float, mat, rot_y: float = 0.0):
    bm = bmesh.new()
    hw = width / 2.0
    hd = depth / 2.0
    v_fl = bm.verts.new((-hw, 0.0, hd))
    v_fr = bm.verts.new((hw, 0.0, hd))
    v_ft = bm.verts.new((0.0, height, hd))
    v_bl = bm.verts.new((-hw, 0.0, -hd))
    v_br = bm.verts.new((hw, 0.0, -hd))
    v_bt = bm.verts.new((0.0, height, -hd))
    bm.faces.new((v_fl, v_fr, v_ft))
    bm.faces.new((v_br, v_bl, v_bt))
    bm.faces.new((v_fl, v_bl, v_br, v_fr))
    bm.faces.new((v_fl, v_ft, v_bt, v_bl))
    bm.faces.new((v_fr, v_br, v_bt, v_ft))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("pediment_mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("pediment", mesh)
    obj.location = loc
    obj.rotation_euler = (0.0, rot_y, 0.0)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    apply_chamfer(bpy, obj, width=0.02, smooth=False)
    return obj


def add_hip_roof(bpy, bmesh, loc: Sequence[float], width: float, depth: float, height: float, ridge_inset: float, mat):
    bm = bmesh.new()
    hw = width / 2.0
    hd = depth / 2.0
    rw = max(0.4, hw - ridge_inset)
    rd = max(0.0, hd - ridge_inset) if depth > width else 0.0
    v0 = bm.verts.new((-hw, 0.0, hd))
    v1 = bm.verts.new((hw, 0.0, hd))
    v2 = bm.verts.new((hw, 0.0, -hd))
    v3 = bm.verts.new((-hw, 0.0, -hd))
    r0 = bm.verts.new((-rw, height, rd))
    r1 = bm.verts.new((rw, height, rd))
    r2 = bm.verts.new((rw, height, -rd))
    r3 = bm.verts.new((-rw, height, -rd))
    bm.faces.new((v3, v2, v1, v0))
    bm.faces.new((v0, v1, r1, r0))
    bm.faces.new((v2, v3, r3, r2))
    bm.faces.new((v1, v2, r2, r1))
    bm.faces.new((v3, v0, r0, r3))
    if rd > 0.01:
        bm.faces.new((r0, r1, r2, r3))
    else:
        bmesh.ops.remove_doubles(bm, verts=[r0, r1, r2, r3], dist=0.01)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("hip_roof_mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("hip_roof", mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    apply_chamfer(bpy, obj, width=0.02, smooth=False)
    return obj


def add_window_frame(
    bpy,
    cx: float,
    cy: float,
    cz: float,
    rot_y: float,
    w: float,
    h: float,
    frame_mat,
    sill_mat,
    add_keystone: bool = True,
) -> None:
    """Builds a sculpted exterior window surround, stone sill, keystone lintel, and center mullion
    around the exact BuildingWindowGrid plane position so glass sits authentically recessed."""
    cos_r = math.cos(rot_y)
    sin_r = math.sin(rot_y)

    def place(lx: float, ly: float, lz: float, sx: float, sy: float, sz: float, mat):
        wx = cx + lx * cos_r + lz * sin_r
        wz = cz - lx * sin_r + lz * cos_r
        add_box(bpy, (wx, cy + ly, wz), (sx, sy, sz), mat, rot=(0.0, rot_y, 0.0), bevel=0.008)

    # Outer frame stile & mullions
    place(-w / 2.0 - 0.06, 0.0, 0.05, 0.12, h + 0.12, 0.12, frame_mat)
    place(w / 2.0 + 0.06, 0.0, 0.05, 0.12, h + 0.12, 0.12, frame_mat)
    place(0.0, 0.0, 0.04, 0.06, h, 0.08, frame_mat)  # vertical center mullion
    place(0.0, 0.08, 0.04, w, 0.06, 0.08, frame_mat)  # horizontal transom bar
    # Projecting stone sill + header lintel
    place(0.0, -h / 2.0 - 0.10, 0.10, w + 0.30, 0.16, 0.22, sill_mat)
    place(0.0, h / 2.0 + 0.12, 0.08, w + 0.26, 0.20, 0.18, sill_mat)
    if add_keystone:
        place(0.0, h / 2.0 + 0.15, 0.12, 0.26, 0.28, 0.22, sill_mat)


def add_double_door_portal(
    bpy,
    cx: float,
    base_y: float,
    cz: float,
    rot_y: float,
    w: float,
    h: float,
    door_mat,
    trim_mat,
    glass_mat,
) -> None:
    cos_r = math.cos(rot_y)
    sin_r = math.sin(rot_y)

    def place(lx: float, ly: float, lz: float, sx: float, sy: float, sz: float, mat):
        wx = cx + lx * cos_r + lz * sin_r
        wz = cz - lx * sin_r + lz * cos_r
        add_box(bpy, (wx, base_y + ly, wz), (sx, sy, sz), mat, rot=(0.0, rot_y, 0.0), bevel=0.015)

    place(0.0, h / 2.0, 0.06, w + 0.44, h + 0.32, 0.22, trim_mat)
    place(-w * 0.24, h * 0.45, 0.14, w * 0.45, h * 0.86, 0.10, door_mat)
    place(w * 0.24, h * 0.45, 0.14, w * 0.45, h * 0.86, 0.10, door_mat)
    place(0.0, h * 0.88, 0.15, w * 0.88, h * 0.20, 0.08, glass_mat)


def assign_triplanar_uvs(obj, bmesh, scale: float = 0.22) -> None:
    """Assigns metric triplanar box-projected UVs in Three.js space (+Y up, +Z forward)
    before final export rotation so PBR masonry & stone textures stay upright without stretching."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if ay >= ax and ay >= az:
                u, v = co.x * scale, co.z * scale
            elif ax >= az:
                u, v = co.z * scale, co.y * scale
            else:
                u, v = co.x * scale, co.y * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def export_m2_glb(bpy, bmesh, out_path: str, target_name: str) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    mesh_objs = [o for o in bpy.context.scene.objects if o.type in ("MESH", "CURVE")]
    for obj in list(mesh_objs):
        if obj.type == "CURVE":
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            bpy.ops.object.convert(target="MESH")
            obj.select_set(False)
    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not mesh_objs:
        return
    bpy.context.view_layer.objects.active = mesh_objs[0]
    for obj in mesh_objs:
        obj.select_set(True)
    if len(mesh_objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = target_name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    assign_triplanar_uvs(joined, bmesh, scale=0.20)
    # Match M1 Blender export convention: +90 deg X rotation before export_yup=True (-90 deg X)
    joined.rotation_euler = (math.pi / 2.0, 0.0, 0.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )


# ---------------------------------------------------------------------------
# 1. Founders Administration Hall (admin-hall.glb)
# ---------------------------------------------------------------------------
def build_admin_hall(bpy, bmesh, out_path: str) -> None:
    clear_scene(bpy)
    p = make_palette(bpy)

    # Rusticated plinth + tiered front/rear stone staircases
    add_box(bpy, (0.0, 0.35, 0.0), (23.8, 0.70, 12.0), p["limestone_dark"], bevel=0.03)
    for step in range(4):
        add_box(bpy, (0.0, 0.12 + step * 0.16, 7.25 - step * 0.45), (8.6 - step * 0.25, 0.20, 0.65), p["limestone"], bevel=0.02)
    for step in range(3):
        add_box(bpy, (0.0, 0.12 + step * 0.18, -6.55 + step * 0.42), (7.6, 0.20, 0.60), p["limestone"], bevel=0.02)

    # Primary brick core + limestone base water table + belt course + dentil cornice
    add_box(bpy, (0.0, 4.20, 0.0), (22.4, 7.20, 10.4), p["brick"], bevel=0.025)
    add_box(bpy, (0.0, 0.92, 0.0), (22.75, 0.44, 10.75), p["limestone"], bevel=0.02)
    add_box(bpy, (0.0, 4.18, 0.0), (22.62, 0.24, 10.62), p["limestone"], bevel=0.015)
    add_box(bpy, (0.0, 7.95, 0.0), (23.4, 0.56, 11.4), p["limestone"], bevel=0.025)

    # Corner limestone quoins + vertical wing pilasters
    for qx in (-11.15, 11.15):
        for qz in (-5.15, 5.15):
            for qi in range(7):
                qw = 0.68 if qi % 2 == 0 else 0.48
                qd = 0.48 if qi % 2 == 0 else 0.68
                add_box(bpy, (qx, 1.55 + qi * 0.92, qz), (qw, 0.44, qd), p["limestone"], bevel=0.015)
    for px in (-10.2, -4.9, 4.9, 10.2):
        add_box(bpy, (px, 4.25, 5.24), (0.54, 6.8, 0.24), p["brick_dark"], bevel=0.015)
        add_box(bpy, (px, 4.25, -5.24), (0.54, 6.8, 0.24), p["brick_dark"], bevel=0.015)

    # Sculpted window frames around exact BuildingWindowGrid panes (front/back/sides)
    for y in (2.5, 5.8):
        for x in (-8.8, -6.2, -3.6, 3.6, 6.2, 8.8):
            add_window_frame(bpy, x, y, 5.21, 0.0, 1.35, 1.9, p["dark_metal"], p["limestone"])
            add_window_frame(bpy, x, y, -5.21, math.pi, 1.35, 1.9, p["dark_metal"], p["limestone"])
        for z in (-2.6, 0.0, 2.6):
            add_window_frame(bpy, 11.21, y, z, math.pi / 2.0, 1.30, 1.85, p["dark_metal"], p["limestone"])
            add_window_frame(bpy, -11.21, y, z, -math.pi / 2.0, 1.30, 1.85, p["dark_metal"], p["limestone"])

    # Central South Portico + Mahogany Entry Portal
    add_double_door_portal(bpy, 0.0, 0.72, 5.18, 0.0, 2.8, 3.4, p["mahogany"], p["limestone"], p["glass_tint"])
    for x in (-2.8, -1.0, 1.0, 2.8):
        add_classical_column(bpy, x, 0.55, 6.3, 6.75, 0.34, p["limestone"], p["limestone_dark"])
    add_box(bpy, (0.0, 7.62, 6.10), (8.0, 0.68, 2.25), p["limestone"], bevel=0.025)
    add_gable_pediment(bpy, bmesh, (0.0, 7.95, 6.30), 8.2, 2.25, 1.50, p["limestone"])
    add_gable_pediment(bpy, bmesh, (0.0, 8.05, 6.36), 6.8, 1.65, 1.52, p["limestone_dark"])

    # Hipped slate roof + flanking rooftop solar PV modules (matching [-7.2, 7.2] at y=11.12, z=1.8)
    add_hip_roof(bpy, bmesh, (0.0, 8.22, 0.0), 22.8, 10.8, 2.95, 3.4, p["slate_roof"])
    for px in (-7.2, 7.2):
        add_box(bpy, (px, 11.02, 1.8), (7.55, 0.14, 3.72), p["aluminum"], rot=(0.24, 0.0, 0.0), bevel=0.015)
        add_box(bpy, (px, 11.12, 1.8), (7.25, 0.10, 3.44), p["solar_pv"], rot=(0.24, 0.0, 0.0), bevel=0.01)

    # Dormer accents framing solar wells
    for dx in (-7.2, 7.2):
        add_box(bpy, (dx, 9.6, -3.55), (1.8, 1.5, 1.8), p["limestone"], bevel=0.02)
        add_gable_pediment(bpy, bmesh, (dx, 10.35, -3.55), 2.0, 0.85, 1.9, p["slate_roof"])

    # Classical Clock Tower (leaving exact 4 clock dial faces open at y=13.35, offset +-1.88)
    add_box(bpy, (0.0, 10.65, 0.0), (4.55, 0.34, 4.55), p["limestone"], bevel=0.02)
    add_box(bpy, (0.0, 11.35, 0.0), (4.15, 1.50, 4.15), p["brick"], bevel=0.02)
    add_box(bpy, (0.0, 12.14, 0.0), (4.65, 0.36, 4.65), p["limestone"], bevel=0.025)
    add_box(bpy, (0.0, 13.35, 0.0), (3.72, 2.48, 3.72), p["limestone"], bevel=0.02)
    for cx in (-1.78, 1.78):
        for cz in (-1.78, 1.78):
            add_box(bpy, (cx, 13.35, cz), (0.42, 2.54, 0.42), p["limestone_dark"], bevel=0.018)
    add_box(bpy, (0.0, 14.72, 0.0), (4.42, 0.38, 4.42), p["limestone"], bevel=0.025)

    # Octagonal Belfry Cupola + Paired Columns + Verdigris Copper Spire & Finial
    add_y_cylinder(bpy, (0.0, 15.62, 0.0), 1.38, 1.52, p["dark_metal"], segments=8, bevel=0.01)
    for b_idx in range(8):
        ang = (b_idx / 8.0) * math.pi * 2.0 + math.pi / 8.0
        add_y_cylinder(bpy, (math.cos(ang) * 1.44, 15.62, math.sin(ang) * 1.44), 0.12, 1.58, p["limestone"], segments=12)
    add_y_cylinder(bpy, (0.0, 16.46, 0.0), 1.72, 0.30, p["limestone"], segments=8, bevel=0.015)
    add_y_cone(bpy, (0.0, 17.85, 0.0), 1.54, 0.06, 2.60, p["copper"], segments=8)
    add_y_cylinder(bpy, (0.0, 19.35, 0.0), 0.05, 0.65, p["gold_brass"], segments=10, bevel=0.005)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.14, location=(0.0, 19.70, 0.0))
    orb = bpy.context.active_object
    orb.data.materials.append(p["gold_brass"])
    apply_chamfer(bpy, orb, width=0.0, smooth=True)

    export_m2_glb(bpy, bmesh, out_path, "FoundersAdminHall")


# ---------------------------------------------------------------------------
# 2. Central Knowledge Library (library.glb)
# ---------------------------------------------------------------------------
def build_library(bpy, bmesh, out_path: str) -> None:
    clear_scene(bpy)
    p = make_palette(bpy)

    # Plinth + 4-step grand entrance staircase
    add_box(bpy, (0.0, 0.40, 0.0), (20.0, 0.80, 19.0), p["limestone_dark"], bevel=0.03)
    for step in range(4):
        add_box(bpy, (0.0, 0.10 + step * 0.16, 12.35 - step * 0.48), (9.6 - step * 0.25, 0.18, 0.68), p["limestone"], bevel=0.02)

    # Main limestone ashlar shell + mid band + overhanging cornice + balustrade
    add_box(bpy, (0.0, 4.50, 0.0), (18.0, 7.60, 17.0), p["limestone"], bevel=0.025)
    add_box(bpy, (0.0, 4.25, 0.0), (18.3, 0.26, 17.3), p["limestone_dark"], bevel=0.015)
    add_box(bpy, (0.0, 8.50, 0.0), (19.0, 0.62, 18.0), p["limestone_dark"], bevel=0.025)
    add_box(bpy, (0.0, 9.02, 0.0), (18.4, 0.45, 17.4), p["limestone"], bevel=0.02)

    # Classical Pilasters between window bays
    for px in (-7.4, -4.4, 4.4, 7.4):
        add_box(bpy, (px, 4.5, 8.55), (0.58, 7.4, 0.24), p["limestone_dark"], bevel=0.015)
        add_box(bpy, (px, 4.5, -8.55), (0.58, 7.4, 0.24), p["limestone_dark"], bevel=0.015)
    for pz in (-7.5, -4.5, -1.5, 1.5, 4.5, 7.5):
        add_box(bpy, (-9.05, 4.5, pz), (0.24, 7.4, 0.56), p["limestone_dark"], bevel=0.015)
        add_box(bpy, (9.05, 4.5, pz), (0.24, 7.4, 0.56), p["limestone_dark"], bevel=0.015)

    # Window frames aligned to BuildingWindowGrid panes
    for y in (2.6, 5.9):
        for z in (-6.0, -3.0, 0.0, 3.0, 6.0):
            add_window_frame(bpy, -9.01, y, z, -math.pi / 2.0, 1.85, 2.30, p["dark_metal"], p["limestone_dark"])
            add_window_frame(bpy, 9.01, y, z, math.pi / 2.0, 1.85, 2.30, p["dark_metal"], p["limestone_dark"])
        for x in (-5.5, 5.5):
            add_window_frame(bpy, x, y, 8.51, 0.0, 1.80, 2.20, p["dark_metal"], p["limestone_dark"])
        for x in (-5.5, -2.5, 2.5, 5.5):
            add_window_frame(bpy, x, y, -8.51, math.pi, 1.80, 2.20, p["dark_metal"], p["limestone_dark"])

    # Grand 5-column south portico + double portal
    add_double_door_portal(bpy, 0.0, 0.80, 8.52, 0.0, 3.2, 3.9, p["mahogany"], p["limestone_dark"], p["glass_tint"])
    for x in (-3.4, -1.7, 0.0, 1.7, 3.4):
        add_classical_column(bpy, x, 0.65, 10.2, 7.1, 0.36, p["limestone"], p["limestone_dark"])
    add_box(bpy, (0.0, 7.95, 9.85), (9.0, 0.72, 2.85), p["limestone"], bevel=0.025)
    add_gable_pediment(bpy, bmesh, (0.0, 8.30, 10.1), 9.2, 2.45, 1.85, p["limestone"])
    add_gable_pediment(bpy, bmesh, (0.0, 8.42, 10.18), 7.7, 1.85, 1.86, p["limestone_dark"])

    # Rotunda Drum + 16 Engaged Classical Drum Columns + Cornice Rings (clerestory ring rendered live at y=11.1)
    add_y_cylinder(bpy, (0.0, 10.55, 0.0), 6.32, 3.9, p["limestone"], segments=32, bevel=0.02)
    add_y_cylinder(bpy, (0.0, 8.95, 0.0), 6.82, 0.45, p["limestone_dark"], segments=32, bevel=0.02)
    add_y_cylinder(bpy, (0.0, 12.38, 0.0), 6.72, 0.42, p["limestone_dark"], segments=32, bevel=0.02)
    for c_idx in range(16):
        ang = (c_idx / 16.0) * math.pi * 2.0
        add_y_cylinder(bpy, (math.cos(ang) * 6.52, 10.65, math.sin(ang) * 6.52), 0.16, 3.3, p["limestone_dark"], segments=10, bevel=0.01)

    # Ribbed Rotunda Hemisphere Dome + 16 Raised Structural Seam Ribs + Lantern Trim
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=6.05, location=(0.0, 12.5, 0.0))
    dome = bpy.context.active_object
    bm = bmesh.new()
    bm.from_mesh(dome.data)
    for v in bm.verts:
        if v.co.y if False else v.co.z < -0.05:
            v.co.z = 0.0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(dome.data)
    bm.free()
    dome.rotation_euler = (-math.pi / 2.0, 0.0, 0.0)
    dome.data.materials.append(p["dome_slate"])
    apply_chamfer(bpy, dome, width=0.0, smooth=True)

    add_y_cylinder(bpy, (0.0, 12.62, 0.0), 6.22, 0.34, p["limestone"], segments=32, bevel=0.02)
    add_y_cylinder(bpy, (0.0, 18.2, 0.0), 1.48, 0.35, p["limestone"], segments=16, bevel=0.02)
    add_y_cone(bpy, (0.0, 19.95, 0.0), 1.28, 0.08, 1.35, p["copper"], segments=16)
    add_y_cylinder(bpy, (0.0, 20.8, 0.0), 0.05, 0.55, p["gold_brass"], segments=10, bevel=0.005)

    export_m2_glb(bpy, bmesh, out_path, "CentralLibrary")


# ---------------------------------------------------------------------------
# 3. Raman Engineering Hall (engineering-hall.glb)
# ---------------------------------------------------------------------------
def build_engineering_hall(bpy, bmesh, out_path: str) -> None:
    clear_scene(bpy)
    p = make_palette(bpy)

    # Plinth & entrance steps
    add_box(bpy, (0.0, 0.45, 0.50), (40.4, 0.90, 19.6), p["limestone_dark"], bevel=0.03)
    for step in range(4):
        add_box(bpy, (0.0, 0.14 + step * 0.22, 11.15 - step * 0.62), (13.2 - step * 0.3, 0.24, 0.85), p["limestone"], bevel=0.02)

    # Primary brick core + rusticated limestone base + 3 floor belt courses
    add_box(bpy, (0.0, 7.15, 0.0), (38.0, 12.6, 17.0), p["brick"], bevel=0.025)
    add_box(bpy, (0.0, 1.40, 0.0), (38.35, 1.05, 17.35), p["limestone"], bevel=0.02)
    for by in (4.85, 8.65, 12.55):
        add_box(bpy, (0.0, by, 0.0), (38.55, 0.46, 17.55), p["limestone"], bevel=0.02)

    # Brise-Soleil anodized aluminum fins + horizontal tie bars on South Wings
    for fx in (-15.3, -12.9, -10.5, -8.1, 8.1, 10.5, 12.9, 15.3):
        add_box(bpy, (fx, 6.90, 8.80), (0.24, 11.4, 0.68), p["aluminum"], bevel=0.015)
    for wing_x in (-11.7, 11.7):
        for tie_y in (4.6, 8.4):
            add_box(bpy, (wing_x, tie_y, 8.95), (8.2, 0.10, 0.12), p["dark_metal"], bevel=0.008)

    # Atrium Curtain-wall mullions + 4 colonnade piers + overhanging cantilevered steel & cedar canopy
    for mx in (-5.6, -2.8, 0.0, 2.8, 5.6):
        add_box(bpy, (mx, 4.9, 8.60), (0.24, 7.5, 0.28), p["dark_metal"], bevel=0.01)
    for hy in (3.0, 5.6):
        add_box(bpy, (0.0, hy, 8.58), (11.6, 0.18, 0.22), p["dark_metal"], bevel=0.01)
    add_double_door_portal(bpy, 0.0, 0.90, 8.50, 0.0, 3.6, 3.1, p["dark_metal"], p["aluminum"], p["glass_tint"])
    for cx in (-5.4, -2.0, 2.0, 5.4):
        add_box(bpy, (cx, 4.45, 9.65), (0.72, 7.1, 0.72), p["limestone"], bevel=0.025)
    add_box(bpy, (0.0, 8.32, 10.60), (14.8, 0.72, 4.40), p["dark_metal"], bevel=0.025)
    add_box(bpy, (0.0, 7.92, 10.55), (14.2, 0.09, 4.10), p["cedar"], bevel=0.01)

    # Parapet coping + membrane deck + atrium skylight truss frame + NW chiller penthouse + vestibules
    add_box(bpy, (0.0, 13.75, 0.0), (38.9, 0.64, 17.9), p["limestone"], bevel=0.025)
    add_box(bpy, (0.0, 13.46, 0.0), (37.2, 0.16, 16.2), p["concrete_dark"], bevel=0.01)
    add_box(bpy, (0.0, 14.55, 0.0), (10.4, 1.55, 6.40), p["dark_metal"], bevel=0.02)
    add_box(bpy, (-11.8, 15.1, -3.9), (9.8, 3.0, 6.2), p["concrete"], bevel=0.025)
    add_box(bpy, (-11.8, 16.72, -3.9), (10.2, 0.24, 6.6), p["dark_metal"], bevel=0.02)
    for lx in (-14.0, -9.6):
        add_y_cylinder(bpy, (lx, 17.1, -3.9), 1.0, 0.72, p["concrete_dark"], segments=18)
    add_box(bpy, (-19.9, 2.4, -2.5), (2.0, 3.4, 5.2), p["concrete"], bevel=0.025)
    add_box(bpy, (19.65, 5.2, 0.0), (1.5, 9.0, 4.4), p["limestone"], bevel=0.025)

    export_m2_glb(bpy, bmesh, out_path, "RamanEngineeringHall")


# ---------------------------------------------------------------------------
# 4. Curie Science & Mathematics Complex (science-complex.glb)
# ---------------------------------------------------------------------------
def build_science_complex(bpy, bmesh, out_path: str) -> None:
    clear_scene(bpy)
    p = make_palette(bpy)

    for wx in (-8.8, 8.8):
        add_box(bpy, (wx, 0.35, 0.0), (11.4, 0.70, 17.4), p["concrete_dark"], bevel=0.03)
        add_box(bpy, (wx, 5.90, 0.0), (10.4, 10.6, 16.4), p["concrete"], bevel=0.025)
        add_box(bpy, (wx, 11.40, 0.0), (10.9, 0.52, 16.9), p["slate_roof"], bevel=0.02)
        # Vertical precast fins between windows on east/west faces + floor eyebrows
        for wy in (4.2, 7.6, 10.8):
            add_box(bpy, (wx, wy, 0.0), (10.65, 0.24, 16.65), p["limestone_dark"], bevel=0.015)
        for z in (-7.4, -4.5, -1.5, 1.5, 4.5, 7.4):
            add_box(bpy, (wx + 5.26, 6.0, z), (0.20, 10.2, 0.32), p["aluminum"], bevel=0.01)
            add_box(bpy, (wx - 5.26, 6.0, z), (0.20, 10.2, 0.32), p["aluminum"], bevel=0.01)
        # Window frames matching BuildingWindowGrid
        for y in (2.6, 6.0, 9.4):
            for z in (-6.0, -3.0, 0.0, 3.0, 6.0):
                add_window_frame(bpy, wx + 5.21, y, z, math.pi / 2.0, 2.0, 2.0, p["dark_metal"], p["aluminum"], add_keystone=False)
                add_window_frame(bpy, wx - 5.21, y, z, -math.pi / 2.0, 2.0, 2.0, p["dark_metal"], p["aluminum"], add_keystone=False)
            for x in (-3.0, 0.0, 3.0):
                add_window_frame(bpy, wx + x, y, 8.21, 0.0, 2.0, 2.0, p["dark_metal"], p["aluminum"], add_keystone=False)
                add_window_frame(bpy, wx + x, y, -8.21, math.pi, 2.0, 2.0, p["dark_metal"], p["aluminum"], add_keystone=False)
        # Rooftop tilted PV strips + lab fume exhausts
        for pz in (-3.2, 1.8):
            add_box(bpy, (wx, 11.78, pz), (7.95, 0.14, 3.70), p["aluminum"], rot=(-0.22, 0.0, 0.0), bevel=0.01)
            add_box(bpy, (wx, 11.86, pz), (7.70, 0.10, 3.45), p["solar_pv"], rot=(-0.22, 0.0, 0.0), bevel=0.01)
        for sx in (-2.2, 2.2):
            add_y_cylinder(bpy, (wx + sx, 12.6, -5.8), 0.42, 1.8, p["aluminum"], segments=14)
            add_y_cone(bpy, (wx + sx, 13.7, -5.8), 0.56, 0.12, 0.42, p["dark_metal"], segments=14)

    # Skybridge structural mullions & roof truss
    add_box(bpy, (0.0, 9.20, 0.0), (8.0, 0.42, 5.8), p["dark_metal"], bevel=0.02)
    add_box(bpy, (0.0, 5.20, 0.0), (7.8, 0.40, 5.6), p["concrete_dark"], bevel=0.02)
    for sx in (-2.4, 0.0, 2.4):
        add_box(bpy, (sx, 7.20, 2.66), (0.20, 3.6, 0.18), p["aluminum"], bevel=0.01)
        add_box(bpy, (sx, 7.20, -2.66), (0.20, 3.6, 0.18), p["aluminum"], bevel=0.01)

    export_m2_glb(bpy, bmesh, out_path, "CurieScienceComplex")


# ---------------------------------------------------------------------------
# 5. Advanced Materials Research Lab (research-lab.glb)
# ---------------------------------------------------------------------------
def build_research_lab(bpy, bmesh, out_path: str) -> None:
    clear_scene(bpy)
    p = make_palette(bpy)

    add_box(bpy, (0.0, 0.35, 0.0), (28.6, 0.70, 18.4), p["concrete_dark"], bevel=0.03)
    add_box(bpy, (0.0, 4.30, 0.0), (26.8, 7.60, 17.0), p["concrete"], bevel=0.025)
    add_box(bpy, (0.0, 8.20, 0.0), (27.4, 0.58, 17.6), p["dark_metal"], bevel=0.02)

    # External steel structural columns + sunshade louvers
    for sx in (-12.2, -8.0, -4.0, 0.0, 4.0, 8.0, 12.2):
        add_box(bpy, (sx, 4.35, 8.58), (0.34, 7.7, 0.34), p["dark_metal"], bevel=0.015)
        add_box(bpy, (sx, 4.35, -8.58), (0.34, 7.7, 0.34), p["dark_metal"], bevel=0.015)
    for sy in (3.55, 6.65):
        add_box(bpy, (0.0, sy, 8.78), (26.4, 0.12, 0.65), p["aluminum"], bevel=0.01)
        add_box(bpy, (0.0, sy, -8.78), (26.4, 0.12, 0.65), p["aluminum"], bevel=0.01)

    for y in (2.5, 5.6):
        for x in (-10.0, -6.0, -2.0, 2.0, 6.0, 10.0):
            add_window_frame(bpy, x, y, 8.51, 0.0, 3.1, 1.45, p["dark_metal"], p["aluminum"], add_keystone=False)
            add_window_frame(bpy, x, y, -8.51, math.pi, 3.1, 1.45, p["dark_metal"], p["aluminum"], add_keystone=False)

    # Three Sawtooth Northlight Clerestory Bays + Rooftop PV
    for bx in (-8.2, 0.0, 8.2):
        add_box(bpy, (bx, 9.60, 0.0), (7.5, 0.45, 16.2), p["slate_roof"], rot=(0.0, 0.0, -0.24), bevel=0.02)
        add_box(bpy, (bx - 0.2, 9.94, 0.0), (6.5, 0.12, 12.8), p["solar_pv"], rot=(0.0, 0.0, -0.24), bevel=0.01)
        add_box(bpy, (bx + 3.35, 9.30, 0.0), (0.28, 2.05, 15.8), p["dark_metal"], bevel=0.01)

    export_m2_glb(bpy, bmesh, out_path, "MaterialsResearchLab")


# ---------------------------------------------------------------------------
# 6 & 7. Residence Hall North & Residence Hall South
# ---------------------------------------------------------------------------
def build_residence_north(bpy, bmesh, out_path: str) -> None:
    clear_scene(bpy)
    p = make_palette(bpy)

    add_box(bpy, (0.0, 0.32, 0.0), (20.8, 0.64, 11.8), p["limestone_dark"], bevel=0.025)
    add_box(bpy, (0.0, 5.10, 0.0), (20.0, 10.2, 11.0), p["brick"], bevel=0.025)
    add_box(bpy, (0.0, 1.15, 0.0), (20.25, 0.40, 11.25), p["limestone"], bevel=0.015)
    add_box(bpy, (0.0, 10.4, 0.0), (20.9, 0.52, 11.9), p["limestone_dark"], bevel=0.02)

    for y in (2.4, 5.4, 8.4):
        for x in (-8.0, -5.0, -2.0, 1.0, 4.0, 7.0):
            add_window_frame(bpy, x, y, 5.51, 0.0, 1.35, 1.65, p["dark_metal"], p["limestone"])
            add_window_frame(bpy, x, y, -5.51, math.pi, 1.35, 1.65, p["dark_metal"], p["limestone"])

    add_double_door_portal(bpy, 0.0, 0.64, 5.52, 0.0, 2.4, 2.6, p["mahogany"], p["limestone"], p["glass_tint"])
    add_hip_roof(bpy, bmesh, (0.0, 10.65, 0.0), 20.4, 11.2, 2.65, 3.0, p["slate_roof"])
    for cx in (-7.4, 7.4):
        add_box(bpy, (cx, 12.7, -1.8), (1.1, 2.2, 1.1), p["brick_dark"], bevel=0.02)
        add_box(bpy, (cx, 13.85, -1.8), (1.28, 0.18, 1.28), p["limestone_dark"], bevel=0.015)
    add_box(bpy, (0.0, 12.85, 1.85), (15.2, 0.14, 3.8), p["aluminum"], rot=(0.20, 0.0, 0.0), bevel=0.01)
    add_box(bpy, (0.0, 12.94, 1.85), (14.8, 0.10, 3.55), p["solar_pv"], rot=(0.20, 0.0, 0.0), bevel=0.01)

    export_m2_glb(bpy, bmesh, out_path, "NorthResidenceHall")


def build_residence_south(bpy, bmesh, out_path: str) -> None:
    clear_scene(bpy)
    p = make_palette(bpy)

    add_box(bpy, (0.0, 0.30, 0.0), (22.8, 0.60, 11.8), p["limestone_dark"], bevel=0.025)
    add_box(bpy, (0.0, 4.90, 0.0), (22.0, 9.80, 11.0), p["brick"], bevel=0.025)
    add_box(bpy, (0.0, 9.85, 0.0), (22.7, 0.48, 11.7), p["limestone"], bevel=0.02)
    # Articulated Twin Entry Bays
    for bx in (-6.5, 6.5):
        add_box(bpy, (bx, 4.90, 5.65), (3.4, 9.6, 0.42), p["brick_dark"], bevel=0.02)
        add_gable_pediment(bpy, bmesh, (bx, 10.05, 5.65), 3.7, 1.25, 0.70, p["limestone"])

    for y in (2.4, 5.4, 8.2):
        for x in (-9.0, -6.0, -3.0, 0.0, 3.0, 6.0, 9.0):
            add_window_frame(bpy, x, y, 5.51, 0.0, 1.40, 1.60, p["dark_metal"], p["limestone"])
            add_window_frame(bpy, x, y, -5.51, math.pi, 1.40, 1.60, p["dark_metal"], p["limestone"])

    add_double_door_portal(bpy, 0.0, 0.60, 5.52, 0.0, 2.6, 2.7, p["mahogany"], p["limestone"], p["glass_tint"])
    add_hip_roof(bpy, bmesh, (0.0, 10.08, 0.0), 22.4, 11.3, 2.45, 3.2, p["terracotta_roof"])
    add_box(bpy, (0.0, 12.05, 1.80), (16.4, 0.14, 3.70), p["aluminum"], rot=(0.22, 0.0, 0.0), bevel=0.01)
    add_box(bpy, (0.0, 12.14, 1.80), (16.0, 0.10, 3.45), p["solar_pv"], rot=(0.22, 0.0, 0.0), bevel=0.01)

    export_m2_glb(bpy, bmesh, out_path, "SouthResidenceHall")


# ---------------------------------------------------------------------------
# 8. Sports & Recreation Center (sports-center.glb)
# ---------------------------------------------------------------------------
def build_sports_center(bpy, bmesh, out_path: str) -> None:
    clear_scene(bpy)
    p = make_palette(bpy)

    add_box(bpy, (0.0, 0.28, 0.0), (26.8, 0.56, 18.8), p["concrete_dark"], bevel=0.03)
    add_box(bpy, (0.0, 1.40, 0.0), (26.4, 2.70, 18.4), p["sports_teal"], bevel=0.025)
    add_box(bpy, (0.0, 5.45, 0.0), (26.0, 5.80, 18.0), p["sports_wall"], bevel=0.025)

    # External structural steel portal ribs along sides
    for rx in (-10.0, -5.0, 0.0, 5.0, 10.0):
        add_box(bpy, (rx, 4.4, 9.15), (0.48, 8.2, 0.48), p["dark_metal"], bevel=0.015)
        add_box(bpy, (rx, 4.4, -9.15), (0.48, 8.2, 0.48), p["dark_metal"], bevel=0.015)

    for x in (-10.0, -6.0, -2.0, 2.0, 6.0, 10.0):
        add_window_frame(bpy, x, 4.6, 9.01, 0.0, 2.8, 3.6, p["dark_metal"], p["aluminum"], add_keystone=False)
        add_window_frame(bpy, x, 4.6, -9.01, math.pi, 2.8, 3.6, p["dark_metal"], p["aluminum"], add_keystone=False)

    # Sweeping Barrel-Vault Roof (Half-cylinder oriented along X axis)
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=9.4, depth=26.8, location=(0.0, 8.2, 0.0))
    vault = bpy.context.active_object
    bm = bmesh.new()
    bm.from_mesh(vault.data)
    # Trim bottom half: Blender cylinder lies along Z; keep upper +Y half before rotating Z axis onto X
    for f in list(bm.faces):
        if f.calc_center_median().y < -0.1:
            bm.faces.remove(f)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(vault.data)
    bm.free()
    # Rotate cylinder axis (+Z) onto X, and arched upper surface onto +Y
    vault.rotation_euler = (0.0, math.pi / 2.0, 0.0)
    bpy.context.view_layer.objects.active = vault
    vault.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    vault.scale = (1.0, 0.44, 1.0)
    vault.data.materials.append(p["dome_slate"])
    apply_chamfer(bpy, vault, width=0.0, smooth=True)

    # Curved rooftop PV array strips riding above barrel vault crown
    for z_off in (-3.2, 0.0, 3.2):
        y_crown = 8.2 + math.sqrt(max(0.0, 9.4 * 9.4 - z_off * z_off)) * 0.44 + 0.14
        add_box(bpy, (0.0, y_crown - 0.05, z_off), (21.8, 0.12, 2.72), p["aluminum"], rot=(z_off * 0.052, 0.0, 0.0), bevel=0.01)
        add_box(bpy, (0.0, y_crown + 0.03, z_off), (21.4, 0.10, 2.55), p["solar_pv"], rot=(z_off * 0.052, 0.0, 0.0), bevel=0.01)

    # Glazed entry canopy frame on west quad side
    add_box(bpy, (-13.8, 5.25, 0.0), (2.8, 0.34, 8.8), p["dark_metal"], bevel=0.02)
    add_box(bpy, (-14.7, 2.60, -3.9), (0.32, 5.2, 0.32), p["aluminum"], bevel=0.015)
    add_box(bpy, (-14.7, 2.60, 3.9), (0.32, 5.2, 0.32), p["aluminum"], bevel=0.015)

    export_m2_glb(bpy, bmesh, out_path, "SportsRecCenter")


# ---------------------------------------------------------------------------
# 9. Gautam University Entrance Gateway (entrance-gateway.glb)
# ---------------------------------------------------------------------------
def build_entrance_gateway(bpy, bmesh, out_path: str) -> None:
    clear_scene(bpy)
    p = make_palette(bpy)

    # Twin monumental brick & limestone piers at [-7.2, 7.2]
    for x in (-7.2, 7.2):
        add_box(bpy, (x, 0.42, 0.0), (3.0, 0.84, 2.6), p["limestone_dark"], bevel=0.03)
        add_box(bpy, (x, 0.94, 0.0), (2.75, 0.28, 2.35), p["limestone"], bevel=0.02)
        add_box(bpy, (x, 3.25, 0.0), (2.28, 4.90, 1.98), p["brick"], bevel=0.025)
        for px in (-0.98, 0.98):
            add_box(bpy, (x + px, 3.25, 0.72), (0.44, 5.0, 0.60), p["limestone"], bevel=0.02)
            add_box(bpy, (x + px, 3.25, -0.72), (0.44, 5.0, 0.60), p["limestone"], bevel=0.02)
        add_box(bpy, (x, 5.95, 0.0), (3.0, 0.58, 2.6), p["limestone"], bevel=0.025)
        add_box(bpy, (x, 6.26, 0.0), (2.4, 0.22, 2.0), p["limestone_dark"], bevel=0.02)
        # Bronze globe lantern cradle around React glow orb at y=6.55
        add_y_cylinder(bpy, (x, 6.42, 0.0), 0.30, 0.16, p["wrought_iron"], segments=12)
        # Stone floral planter bed beside pier
        px_off = -1.8 if x < 0 else 1.8
        add_box(bpy, (x + px_off, 0.22, 1.3), (2.45, 0.44, 1.85), p["limestone"], bevel=0.02)

    # Flanking wing walls + ornamental wrought-iron fence pickets + outer piers
    for x in (-11.8, 11.8):
        inward = 2.4 if x < 0 else -2.4
        add_box(bpy, (x + inward, 0.72, 0.2), (3.8, 1.44, 0.70), p["brick"], bevel=0.02)
        add_box(bpy, (x + inward, 1.50, 0.2), (3.98, 0.22, 0.88), p["limestone"], bevel=0.02)
        add_box(bpy, (x + inward, 2.38, 0.2), (3.6, 0.08, 0.14), p["wrought_iron"], bevel=0.008)
        add_box(bpy, (x + inward, 1.72, 0.2), (3.6, 0.08, 0.14), p["wrought_iron"], bevel=0.008)
        for p_idx in range(9):
            px = x + inward - 1.5 + p_idx * 0.375
            add_y_cylinder(bpy, (px, 2.08, 0.2), 0.032, 0.96, p["wrought_iron"], segments=6, bevel=0.0)
            add_y_cone(bpy, (px, 2.62, 0.2), 0.055, 0.005, 0.16, p["gold_brass"], segments=6)
        # Outer column pier
        add_box(bpy, (x, 0.25, 0.2), (1.42, 0.50, 1.42), p["limestone_dark"], bevel=0.02)
        add_box(bpy, (x, 1.45, 0.2), (1.26, 2.75, 1.26), p["brick"], bevel=0.02)
        add_box(bpy, (x, 2.95, 0.2), (1.56, 0.36, 1.56), p["limestone"], bevel=0.02)
        add_y_cone(bpy, (x, 3.28, 0.2), 0.52, 0.08, 0.36, p["limestone_dark"], segments=4)

    # Open swung ornamental wrought-iron driveway gates at [-4.85, 4.85]
    for x in (-4.85, 4.85):
        rot_y = 1.44 if x < 0 else -1.44
        cos_r = math.cos(rot_y)
        sin_r = math.sin(rot_y)
        # Gate horizontal rails & vertical pickets rotated in world coords around [x, 0, -0.8]
        for gy in (0.65, 1.65, 2.65):
            add_box(bpy, (x, gy, -0.8), (2.7, 0.09, 0.10), p["wrought_iron"], rot=(0.0, rot_y, 0.0), bevel=0.008)
        for bi in range(7):
            lx = -1.2 + bi * 0.40
            wx = x + lx * cos_r
            wz = -0.8 - lx * sin_r
            h_bar = 2.45 - abs(lx) * 0.22
            add_y_cylinder(bpy, (wx, 0.5 + h_bar / 2.0, wz), 0.032, h_bar, p["wrought_iron"], segments=6, bevel=0.0)
            add_y_cone(bpy, (wx, 0.56 + h_bar, wz), 0.055, 0.008, 0.16, p["gold_brass"], segments=6)

    # Overhead Classical Sign Beam + Brass Entablature Frame (leaving z=+-1.09 open for live 12.8x1.28 signage)
    add_box(bpy, (0.0, 6.28, 0.0), (17.8, 1.72, 2.12), p["limestone"], bevel=0.03)
    add_box(bpy, (0.0, 7.28, 0.0), (18.6, 0.38, 2.52), p["limestone_dark"], bevel=0.025)
    add_box(bpy, (0.0, 7.56, 0.0), (17.6, 0.22, 2.05), p["copper"], bevel=0.02)
    add_box(bpy, (0.0, 5.40, 0.0), (15.0, 0.26, 2.20), p["limestone_dark"], bevel=0.02)
    # Recessed bronze moulding frame around 12.8x1.28 sign plaque
    add_box(bpy, (0.0, 6.28, 1.04), (13.3, 1.44, 0.08), p["gold_brass"], bevel=0.01)
    add_box(bpy, (0.0, 6.28, -1.04), (13.3, 1.44, 0.08), p["gold_brass"], bevel=0.01)

    export_m2_glb(bpy, bmesh, out_path, "GautamEntrance")


def main() -> None:
    parsed = _parse_args()
    bpy, bmesh = _require_bpy()
    out_dir = os.path.abspath(parsed.out_dir)

    builders = [
        ("admin-hall.glb", build_admin_hall),
        ("library.glb", build_library),
        ("engineering-hall.glb", build_engineering_hall),
        ("science-complex.glb", build_science_complex),
        ("research-lab.glb", build_research_lab),
        ("residence-north.glb", build_residence_north),
        ("residence-south.glb", build_residence_south),
        ("sports-center.glb", build_sports_center),
        ("entrance-gateway.glb", build_entrance_gateway),
    ]
    for filename, fn in builders:
        path = os.path.join(out_dir, filename)
        fn(bpy, bmesh, path)
        print(f"Built {path}")


if __name__ == "__main__":
    main()
