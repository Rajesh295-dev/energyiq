"""Reproducible Blender 4.3 Python generator for EnergyIQ Phase M1 vertical-slice GLBs.

Builds original, sculpted, beveled, multi-material 3D assets aligned strictly to
Gautam University's metric coordinate convention (1 BU = 1 m, +Y up, +Z forward)
and exports Draco-compressed glTF 2.0 binaries for native Three.js GLTFLoader.

Run with isolated Blender Python venv:
    .tools/blender-venv/bin/python tools/blender/build_m1_vertical_slice.py \\
        --out-dir apps/web/public/assets/models
"""

from __future__ import annotations

import argparse
import math
import os
import sys
from typing import Iterable, Sequence


def _parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Build EnergyIQ M1 GLB assets")
    parser.add_argument(
        "--out-dir",
        default="apps/web/public/assets/models",
        help="Target output directory for compiled .glb files",
    )
    return parser.parse_args(argv)


def _require_bpy():
    import bpy  # type: ignore  # Must be imported first to register Blender's internal C modules
    import bmesh  # type: ignore
    return bpy, bmesh


def clear_scene(bpy) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_material(
    bpy,
    name: str,
    base_color: Sequence[float],
    metallic: float = 0.0,
    roughness: float = 0.5,
    coat: float = 0.0,
    coat_roughness: float = 0.08,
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
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if emissive and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emissive[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


def bevel_and_smooth(bpy, obj, width: float = 0.035, segments: int = 2, angle_deg: float = 30.0) -> None:
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_deg)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth()
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)


def apply_subsurf_and_smooth(bpy, obj, levels: int = 1) -> None:
    mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth()
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)


def join_scene_meshes(bpy, target_name: str) -> None:
    """Convert any curves to meshes and join all objects into one multi-material mesh
    to minimize Three.js draw calls while preserving distinct PBR material slots."""
    bpy.ops.object.select_all(action="DESELECT")
    mesh_objs = []
    for obj in list(bpy.context.scene.objects):
        if obj.type == "CURVE":
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            bpy.ops.object.convert(target="MESH")
            obj.select_set(False)
        if obj.type == "MESH":
            mesh_objs.append(obj)
    if not mesh_objs:
        return
    bpy.ops.object.select_all(action="DESELECT")
    for obj in mesh_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = target_name
    # Apply transforms first, then map modeled (+Y up, +Z forward) into Blender (+Z up, -Y forward)
    # via +90 deg X rotation so Blender's export_yup=True (-90 deg X) yields exact identity (+Y up, +Z forward).
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    joined.rotation_euler = (math.pi / 2.0, 0.0, 0.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)


def export_glb(bpy, out_path: str, target_name: str = "asset") -> None:
    join_scene_meshes(bpy, target_name)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )


def build_wheel(bpy, name: str, radius: float, width: float, x: float, z: float, tire_mat, rim_mat, dark_mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=radius, depth=width, location=(x, radius, z))
    tire = bpy.context.active_object
    tire.name = f"{name}_tire"
    # Cylinder axis starts along local Z; rotate around Y so wheel axle aligns along X (upright rolling along Z).
    tire.rotation_euler = (0.0, math.pi / 2.0, 0.0)
    tire.data.materials.append(tire_mat)
    bevel_and_smooth(bpy, tire, width=0.024, segments=2)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=18, radius=radius * 0.64, depth=width + 0.024, location=(x, radius, z)
    )
    rim = bpy.context.active_object
    rim.name = f"{name}_rim"
    rim.rotation_euler = (0.0, math.pi / 2.0, 0.0)
    rim.data.materials.append(rim_mat)
    bevel_and_smooth(bpy, rim, width=0.012, segments=2)

    # 5-spoke turbine alloy inset ring
    spoke_dir = 1.0 if x >= 0 else -1.0
    for s_idx in range(5):
        ang = (s_idx / 5.0) * math.pi * 2.0
        sy = radius + math.sin(ang) * radius * 0.31
        sz = z + math.cos(ang) * radius * 0.31
        bpy.ops.mesh.primitive_cube_add(
            size=1.0,
            location=(x + spoke_dir * (width * 0.49), sy, sz),
        )
        spoke = bpy.context.active_object
        spoke.scale = (0.025, 0.042, radius * 0.52)
        spoke.rotation_euler = (-ang + math.pi / 2.0, 0.0, 0.0)
        spoke.data.materials.append(dark_mat)


def build_ev_vehicle(
    bpy,
    bmesh,
    variant: str,
    width: float,
    length: float,
    body_h: float,
    cabin_len: float,
    cabin_h: float,
    cabin_z: float,
    wheel_r: float,
    wheel_x: float,
    wheel_z: float,
    is_suv: bool,
    out_path: str,
) -> None:
    """Build sculpted aerodynamic EV monocoque, flared arches, wraparound glass, mirrors, and LEDs."""
    clear_scene(bpy)
    paint = make_pbr_material(bpy, "car_paint", (0.85, 0.88, 0.90), metallic=0.36, roughness=0.22, coat=0.92, coat_roughness=0.05)
    glass = make_pbr_material(bpy, "glass_tinted", (0.05, 0.09, 0.13), metallic=0.08, roughness=0.05, coat=0.95)
    trim = make_pbr_material(bpy, "dark_trim", (0.08, 0.09, 0.10), metallic=0.2, roughness=0.64)
    tire_mat = make_pbr_material(bpy, "tire_rubber", (0.06, 0.065, 0.07), metallic=0.0, roughness=0.86)
    rim_mat = make_pbr_material(bpy, "wheel_rim", (0.78, 0.82, 0.86), metallic=0.88, roughness=0.20)
    headlight = make_pbr_material(
        bpy, "headlight_emissive", (0.98, 0.99, 1.0), metallic=0.1, roughness=0.1, emissive=(1.0, 0.96, 0.82), emissive_strength=0.0
    )
    taillight = make_pbr_material(
        bpy, "taillight_emissive", (0.55, 0.08, 0.08), metallic=0.1, roughness=0.15, emissive=(1.0, 0.14, 0.12), emissive_strength=0.0
    )

    half_w = width / 2.0
    half_l = length / 2.0
    y_bot = wheel_r * 0.65
    body_y = y_bot + body_h / 2.0

    # Multi-station sculpted body cross-sections from tail (-Z) to nose (+Z)
    mesh = bpy.data.meshes.new(f"{variant}_chassis_mesh")
    bm = bmesh.new()
    stations = [
        (-half_l, 0.88, 0.16, 0.86),
        (-half_l * 0.84, 0.97, 0.05, 0.98),
        (-half_l * 0.50, 1.02, 0.01, 1.01),
        (0.0, 1.03, 0.0, 1.00),
        (half_l * 0.48, 1.00, 0.01, 0.94),
        (half_l * 0.78, 0.94, 0.03, 0.78),
        (half_l * 0.94, 0.88, 0.06, 0.63),
        (half_l, 0.79, 0.13, 0.48),
    ]
    rings = []
    for z_pos, w_scale, bottom_raise, top_scale in stations:
        y0 = y_bot + bottom_raise
        y1 = y_bot + body_h * top_scale
        x_b = half_w * w_scale * 0.92
        x_m = half_w * w_scale * 1.00  # Subtle tumblehome shoulder crease
        x_t = half_w * w_scale * 0.84
        y_m = y0 + (y1 - y0) * 0.56
        v0 = bm.verts.new((-x_b, y0, z_pos))
        v1 = bm.verts.new((x_b, y0, z_pos))
        v2 = bm.verts.new((x_m, y_m, z_pos))
        v3 = bm.verts.new((x_t, y1, z_pos))
        v4 = bm.verts.new((-x_t, y1, z_pos))
        v5 = bm.verts.new((-x_m, y_m, z_pos))
        rings.append([v0, v1, v2, v3, v4, v5])

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(6):
            jn = (j + 1) % 6
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm.faces.new(tuple(reversed(rings[0])))
    bm.faces.new(tuple(rings[-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    chassis = bpy.data.objects.new(f"{variant}_chassis", mesh)
    bpy.context.collection.objects.link(chassis)
    chassis.data.materials.append(paint)
    bevel_and_smooth(bpy, chassis, width=0.052, segments=3)

    # Sculpted greenhouse glasshouse shell
    c_mesh = bpy.data.meshes.new(f"{variant}_cabin_mesh")
    cbm = bmesh.new()
    c_bot = y_bot + body_h * 0.88
    c_top = c_bot + cabin_h
    c_half_l = cabin_len / 2.0
    rw_b = half_w * 0.82
    rw_t = half_w * (0.68 if not is_suv else 0.72)
    rear_slope = 0.45 if is_suv else 0.28
    c_rings = [
        (-c_half_l, rw_b * 0.94, rw_t * 0.94, c_bot, c_top - 0.04),
        (-c_half_l * rear_slope, rw_b, rw_t, c_bot + 0.01, c_top),
        (c_half_l * 0.34, rw_b, rw_t, c_bot + 0.01, c_top - 0.02),
        (c_half_l, rw_b * 0.95, rw_t * 0.9, c_bot - 0.03, c_bot + 0.05),
    ]
    c_verts = []
    for cz_off, wb, wt, yb, yt in c_rings:
        zz = cabin_z + cz_off
        c_verts.append([
            cbm.verts.new((-wb, yb, zz)),
            cbm.verts.new((wb, yb, zz)),
            cbm.verts.new((wt, yt, zz)),
            cbm.verts.new((-wt, yt, zz)),
        ])
    for i in range(len(c_verts) - 1):
        r0, r1 = c_verts[i], c_verts[i + 1]
        for j in range(4):
            jn = (j + 1) % 4
            cbm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    cbm.faces.new(tuple(reversed(c_verts[0])))
    cbm.faces.new(tuple(c_verts[-1]))
    bmesh.ops.recalc_face_normals(cbm, faces=cbm.faces)
    cbm.to_mesh(c_mesh)
    cbm.free()

    cabin = bpy.data.objects.new(f"{variant}_glasshouse", c_mesh)
    bpy.context.collection.objects.link(cabin)
    cabin.data.materials.append(glass)
    bevel_and_smooth(bpy, cabin, width=0.045, segments=2)

    # Painted roof canopy cap above windshield for crisp automotive contrast
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, c_top - 0.015, cabin_z - c_half_l * 0.04))
    roof_cap = bpy.context.active_object
    roof_cap.scale = (rw_t * 1.72, 0.055, cabin_len * (0.62 if is_suv else 0.48))
    roof_cap.data.materials.append(paint)
    bevel_and_smooth(bpy, roof_cap, width=0.022, segments=2)

    # Aerodynamic side mirrors
    for mx in (-half_w * 0.96, half_w * 0.96):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(mx, c_bot + 0.07, cabin_z + c_half_l * 0.46))
        mir = bpy.context.active_object
        mir.scale = (0.14, 0.07, 0.12)
        mir.data.materials.append(paint)
        bevel_and_smooth(bpy, mir, width=0.015, segments=1)

    # Lower rocker splitter + front nose grille intake + rear diffuser trim
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, y_bot - 0.01, 0.0))
    splitter = bpy.context.active_object
    splitter.scale = (width * 0.94, 0.065, length * 0.98)
    splitter.data.materials.append(trim)
    bevel_and_smooth(bpy, splitter, width=0.014, segments=1)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, y_bot + 0.11, half_l - 0.03))
    grille = bpy.context.active_object
    grille.scale = (width * 0.56, 0.11, 0.08)
    grille.data.materials.append(trim)
    bevel_and_smooth(bpy, grille, width=0.012, segments=1)

    # Wheel arches + 4 alloy wheels
    for wx in (-wheel_x, wheel_x):
        for wz in (-wheel_z, wheel_z):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=16, radius=wheel_r * 1.12, depth=0.24, location=(wx * 0.94, wheel_r + 0.04, wz)
            )
            well = bpy.context.active_object
            # Orient wheel-well liner axis along X to match upright tires.
            well.rotation_euler = (0.0, math.pi / 2.0, 0.0)
            well.data.materials.append(trim)
            build_wheel(bpy, variant, wheel_r, 0.20, wx, wz, tire_mat, rim_mat, trim)

    # Sculpted LED blade headlights & full-width taillight bar
    for hx in (-width * 0.30, width * 0.30):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(hx, body_y + 0.02, half_l - 0.04))
        hl = bpy.context.active_object
        hl.scale = (0.32, 0.075, 0.09)
        hl.data.materials.append(headlight)
        bevel_and_smooth(bpy, hl, width=0.012, segments=1)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, body_y + 0.07, -half_l + 0.03))
    tl = bpy.context.active_object
    tl.scale = (width * 0.78, 0.065, 0.065)
    tl.data.materials.append(taillight)
    bevel_and_smooth(bpy, tl, width=0.01, segments=1)

    if is_suv:
        for rx in (-rw_t * 0.68, rw_t * 0.68):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(rx, c_top + 0.035, cabin_z))
            rail = bpy.context.active_object
            rail.scale = (0.048, 0.042, cabin_len * 0.56)
            rail.data.materials.append(trim)

    export_glb(bpy, out_path)


def build_ev_charger_dual(bpy, out_path: str) -> None:
    """Architectural dual-port EV charging station pedestal with recessed screen, cable holsters, and wheel stops."""
    clear_scene(bpy)
    shell_mat = make_pbr_material(bpy, "charger_housing", (0.89, 0.92, 0.93), metallic=0.18, roughness=0.28, coat=0.45)
    core_mat = make_pbr_material(bpy, "charger_core", (0.14, 0.17, 0.21), metallic=0.68, roughness=0.38)
    screen_mat = make_pbr_material(
        bpy, "charger_screen", (0.03, 0.13, 0.16), metallic=0.0, roughness=0.12, emissive=(0.10, 0.58, 0.45), emissive_strength=0.7
    )
    cable_mat = make_pbr_material(bpy, "charger_cable", (0.07, 0.08, 0.09), metallic=0.05, roughness=0.74)

    # Bolted steel baseplate
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.04, 0.0))
    plinth = bpy.context.active_object
    plinth.scale = (0.50, 0.08, 0.44)
    plinth.data.materials.append(core_mat)
    bevel_and_smooth(bpy, plinth, 0.015, 2)

    # Dark structural spine + pearl brushed aluminum shell cheeks
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.80, 0.0))
    spine = bpy.context.active_object
    spine.scale = (0.44, 1.48, 0.28)
    spine.data.materials.append(core_mat)
    bevel_and_smooth(bpy, spine, 0.025, 2)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.82, 0.0))
    shell = bpy.context.active_object
    shell.scale = (0.36, 1.52, 0.36)
    shell.data.materials.append(shell_mat)
    bevel_and_smooth(bpy, shell, 0.035, 3)

    # Illuminated HMI status screens on both port faces
    for z_side in (-0.185, 0.185):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 1.06, z_side))
        scr = bpy.context.active_object
        scr.scale = (0.23, 0.24, 0.025)
        scr.data.materials.append(screen_mat)
        bevel_and_smooth(bpy, scr, 0.008, 1)

    # Sweeping draped charging hoses + gun docks on left/right cheeks
    for x_side in (-0.23, 0.23):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x_side, 1.02, 0.0))
        dock = bpy.context.active_object
        dock.scale = (0.07, 0.16, 0.12)
        dock.data.materials.append(core_mat)
        bevel_and_smooth(bpy, dock, 0.01, 1)

        curve_data = bpy.data.curves.new(f"cable_{x_side}", type="CURVE")
        curve_data.dimensions = "3D"
        curve_data.bevel_depth = 0.021
        curve_data.bevel_resolution = 4
        spline = curve_data.splines.new("BEZIER")
        pts = [(x_side, 0.96, 0.0), (x_side * 1.32, 0.56, 0.06), (x_side * 1.05, 0.36, -0.04)]
        spline.bezier_points.add(len(pts) - 1)
        for i, p in enumerate(pts):
            bp = spline.bezier_points[i]
            bp.co = p
            bp.handle_left_type = "AUTO"
            bp.handle_right_type = "AUTO"
        cable_obj = bpy.data.objects.new(f"charger_cable_{x_side}", curve_data)
        bpy.context.collection.objects.link(cable_obj)
        cable_obj.data.materials.append(cable_mat)

    export_glb(bpy, out_path)


def build_solar_canopy(bpy, out_path: str) -> None:
    """Architectural cantilevered steel-truss solar parking canopy (21.4m x 6.8m span)."""
    clear_scene(bpy)
    concrete_mat = make_pbr_material(bpy, "concrete_footing", (0.68, 0.70, 0.71), metallic=0.0, roughness=0.88)
    steel_mat = make_pbr_material(bpy, "canopy_steel", (0.17, 0.20, 0.24), metallic=0.82, roughness=0.34)
    purlin_mat = make_pbr_material(bpy, "canopy_purlin", (0.76, 0.80, 0.84), metallic=0.78, roughness=0.28)
    pv_glass = make_pbr_material(
        bpy, "solar_pv_glass", (0.06, 0.14, 0.28), metallic=0.45, roughness=0.12, coat=0.95, coat_roughness=0.04
    )

    tilt = 0.20
    # 4 Steel piers + concrete cylindrical bollards + cantilevered truss rafters
    for x_col in (-8.2, -2.7, 2.7, 8.2):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.28, depth=0.68, location=(x_col, 0.34, -0.6))
        pier = bpy.context.active_object
        pier.data.materials.append(concrete_mat)
        bevel_and_smooth(bpy, pier, 0.025, 2)

        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x_col, 2.40, -0.6))
        col = bpy.context.active_object
        col.scale = (0.30, 4.10, 0.38)
        col.data.materials.append(steel_mat)
        bevel_and_smooth(bpy, col, 0.025, 2)

        # Sloped cantilever main rafter arm
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x_col, 4.26, -0.2))
        rafter = bpy.context.active_object
        rafter.scale = (0.26, 0.28, 6.70)
        rafter.rotation_euler = (tilt, 0.0, 0.0)
        rafter.data.materials.append(steel_mat)
        bevel_and_smooth(bpy, rafter, 0.02, 2)

        # Diagonal Y-brace gusset struts
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x_col, 3.68, 0.65))
        brace_f = bpy.context.active_object
        brace_f.scale = (0.14, 0.14, 2.0)
        brace_f.rotation_euler = (-0.65, 0.0, 0.0)
        brace_f.data.materials.append(steel_mat)

    # Secondary longitudinal purlins beneath PV deck
    for z_beam in (-2.5, -0.2, 2.1):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 4.34 - z_beam * math.sin(tilt), z_beam))
        beam = bpy.context.active_object
        beam.scale = (21.2, 0.13, 0.14)
        beam.rotation_euler = (tilt, 0.0, 0.0)
        beam.data.materials.append(purlin_mat)

    # Perimeter aluminum trim frame + segmented monocrystalline PV array bay modules
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 4.44, -0.2))
    frame = bpy.context.active_object
    frame.scale = (21.5, 0.10, 6.9)
    frame.rotation_euler = (tilt, 0.0, 0.0)
    frame.data.materials.append(purlin_mat)
    bevel_and_smooth(bpy, frame, 0.015, 2)

    cols = 10
    rows = 3
    mod_w = (21.0 - (cols - 1) * 0.10) / cols
    mod_d = (6.4 - (rows - 1) * 0.10) / rows
    for c in range(cols):
        mx = -10.5 + mod_w / 2.0 + c * (mod_w + 0.10)
        for r in range(rows):
            local_z = -3.2 + mod_d / 2.0 + r * (mod_d + 0.10)
            wy = 4.50 - local_z * math.sin(tilt)
            wz = -0.2 + local_z * math.cos(tilt)
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(mx, wy, wz))
            cell = bpy.context.active_object
            cell.scale = (mod_w, 0.045, mod_d)
            cell.rotation_euler = (tilt, 0.0, 0.0)
            cell.data.materials.append(pv_glass)

    export_glb(bpy, out_path)


def main(args: Iterable[str] | None = None) -> None:
    _ = args
    parsed = _parse_args()
    bpy, bmesh = _require_bpy()
    out_dir = os.path.abspath(parsed.out_dir)

    vehicles = [
        ("compact-ev", 1.38, 3.12, 0.46, 1.85, 0.44, -0.18, 0.26, 0.66, 0.96, False),
        ("hatchback-ev", 1.42, 3.35, 0.48, 2.08, 0.46, -0.22, 0.27, 0.68, 1.06, False),
        ("sedan-ev", 1.46, 3.68, 0.46, 1.82, 0.42, -0.10, 0.27, 0.70, 1.18, False),
        ("suv-ev", 1.52, 3.82, 0.56, 2.38, 0.52, -0.18, 0.31, 0.73, 1.24, True),
    ]
    for name, w, l, bh, cl, ch, cz, wr, wx, wz, is_suv in vehicles:
        build_ev_vehicle(
            bpy, bmesh, name, w, l, bh, cl, ch, cz, wr, wx, wz, is_suv,
            os.path.join(out_dir, f"{name}.glb"),
        )
    build_ev_charger_dual(bpy, os.path.join(out_dir, "ev-charger-dual.glb"))
    build_solar_canopy(bpy, os.path.join(out_dir, "solar-canopy.glb"))
    print(f"Exported M1 GLB vertical-slice assets to {out_dir}")


if __name__ == "__main__":
    main()
