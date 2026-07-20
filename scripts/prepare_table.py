#!/usr/bin/env python3
"""Build and validate the interactive four-leg apron table asset.

Run with Blender so the same script can use bpy::

    /Applications/Blender.app/Contents/MacOS/Blender --background \
      --python scripts/prepare_table.py -- --mode build

The build is intentionally idempotent. It can read the previously prepared GLB,
remove only TNKR-generated hardware, and rebuild that hardware from measured
source-mesh interfaces without touching the authored timber or textile geometry.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODEL = PROJECT_ROOT / "public" / "models" / "table.glb"

SOURCE_COMPONENTS = {
    "Table_Top": "table-top",
    "Table_Leg_1": "legs",
    "Table_Leg_2": "legs",
    "Table_Leg_3": "legs",
    "Table_Leg_4": "legs",
    "Table_Long_Apron_1": "long-aprons",
    "Table_Long_Apron_2": "long-aprons",
    "Table_Short_Apron_1": "short-aprons",
    "Table_Short_Apron_2": "short-aprons",
}

TEXTILE_SOURCE_NAMES = (
    "Table_Fabric Towel_0",
    "Table_Fabric_Towel_0",
    "Table_Floor_Textile__static",
)
TEXTILE_NAME = "Table_Floor_Textile__static"

BRACKET_PREFIX = "Table_Leg_Apron_Bracket_"
BRACKET_SCREW_PREFIX = "Table_Bracket_Screw_"
FASTENER_PREFIX = "Table_Figure_Eight_Fastener_"
FASTENER_SCREW_PREFIX = "Table_Figure_Eight_Screw_"
GENERATED_PREFIXES = (
    BRACKET_PREFIX,
    BRACKET_SCREW_PREFIX,
    FASTENER_PREFIX,
    FASTENER_SCREW_PREFIX,
)

EXPECTED_COUNTS = {
    "angle_brackets": 8,
    "bracket_screws": 32,
    "figure_eight_fasteners": 6,
    "figure_eight_screws": 12,
}

ZINC_MATERIAL = "Table_Zinc_Steel"
FASTENER_MATERIAL = "Table_Fastener_Steel"
RECESS_MATERIAL = "Table_Screw_Recess"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=("build", "validate"), default="build")
    parser.add_argument("--input", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--output", type=Path, default=DEFAULT_MODEL)
    return parser.parse_args(argv)


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def reset_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in bpy.data.meshes:
        if block.users == 0:
            bpy.data.meshes.remove(block)


def import_glb(path: Path) -> None:
    if not path.is_file():
        raise FileNotFoundError(path)
    reset_scene()
    result = bpy.ops.import_scene.gltf(filepath=str(path))
    if "FINISHED" not in result:
        raise RuntimeError(f"Unable to import {path}")


def mesh_triangle_count(obj: bpy.types.Object) -> int:
    return sum(max(0, len(polygon.vertices) - 2) for polygon in obj.data.polygons)


def find_object(name: str) -> bpy.types.Object:
    obj = bpy.data.objects.get(name)
    if obj is None:
        raise RuntimeError(f"Required source object is missing: {name}")
    return obj


def find_assembly() -> bpy.types.Object:
    assembly = bpy.data.objects.get("Table_Assembly")
    if assembly is None:
        raise RuntimeError("Table_Assembly hierarchy node is missing")
    return assembly


def delete_generated_hardware() -> None:
    doomed = [
        obj
        for obj in bpy.data.objects
        if obj.get("tnkr_generated")
        or obj.name == "Table_Hardware"
        or obj.name.startswith(GENERATED_PREFIXES)
    ]
    for obj in doomed:
        data = obj.data if obj.type == "MESH" else None
        bpy.data.objects.remove(obj, do_unlink=True)
        if data is not None and data.users == 0:
            bpy.data.meshes.remove(data)

    for material_name in (ZINC_MATERIAL, FASTENER_MATERIAL, RECESS_MATERIAL):
        material = bpy.data.materials.get(material_name)
        if material is not None and material.users == 0:
            bpy.data.materials.remove(material)


def classify_source_and_remove_context() -> None:
    for name, component_id in SOURCE_COMPONENTS.items():
        obj = find_object(name)
        obj["tnkr_kind"] = "component"
        obj["tnkr_component_id"] = component_id
        obj["tnkr_evidence"] = "observed"
        obj["tnkr_selectable"] = True

    textile = next((bpy.data.objects.get(name) for name in TEXTILE_SOURCE_NAMES if bpy.data.objects.get(name)), None)
    if textile is not None:
        data = textile.data
        bpy.data.objects.remove(textile, do_unlink=True)
        if data.users == 0:
            bpy.data.meshes.remove(data)


def create_material(name: str, base_color: tuple[float, float, float, float], metallic: float, roughness: float) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.diffuse_color = base_color
    material.metallic = metallic
    material.roughness = roughness
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return material


def make_hardware_materials() -> tuple[bpy.types.Material, bpy.types.Material, bpy.types.Material]:
    # Keep the timber's deliberately subdued scene lighting while giving the
    # small reconstructed joinery enough diffuse value to remain legible when
    # exploded against the dark viewport. These are still metallic materials;
    # the slightly rougher fastener steel avoids tiny mirror-black silhouettes.
    zinc = create_material(ZINC_MATERIAL, (0.42, 0.45, 0.48, 1.0), 0.78, 0.36)
    fastener = create_material(FASTENER_MATERIAL, (0.16, 0.18, 0.20, 1.0), 0.72, 0.38)
    recess = create_material(RECESS_MATERIAL, (0.012, 0.016, 0.022, 1.0), 0.15, 0.72)
    return zinc, fastener, recess


def materialize_new_faces(bm: bmesh.types.BMesh, before: set, material_index: int) -> None:
    for face in bm.faces:
        if face not in before:
            face.material_index = material_index


def basis_matrix(x_axis: Vector, y_axis: Vector, z_axis: Vector) -> Matrix:
    return Matrix((x_axis.normalized(), y_axis.normalized(), z_axis.normalized())).transposed()


def add_box(
    bm: bmesh.types.BMesh,
    center: Vector,
    dimensions: tuple[float, float, float],
    rotation: Matrix | None = None,
    material_index: int = 0,
) -> None:
    transform = Matrix.Translation(center)
    if rotation is not None:
        transform = transform @ rotation.to_4x4()
    transform = transform @ Matrix.Diagonal((*dimensions, 1.0))
    before = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0, matrix=transform)
    materialize_new_faces(bm, before, material_index)


def axis_rotation(axis: Vector) -> Matrix:
    axis = axis.normalized()
    return axis.to_track_quat("Z", "Y").to_matrix()


def add_cylinder(
    bm: bmesh.types.BMesh,
    center: Vector,
    radius: float,
    depth: float,
    axis: Vector,
    segments: int = 16,
    material_index: int = 0,
) -> None:
    transform = Matrix.Translation(center) @ axis_rotation(axis).to_4x4()
    before = set(bm.faces)
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=depth,
        matrix=transform,
    )
    materialize_new_faces(bm, before, material_index)


def add_cone(
    bm: bmesh.types.BMesh,
    center: Vector,
    outward_radius: float,
    inward_radius: float,
    depth: float,
    axis: Vector,
    segments: int = 16,
    material_index: int = 0,
) -> None:
    transform = Matrix.Translation(center) @ axis_rotation(axis).to_4x4()
    before = set(bm.faces)
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=outward_radius,
        radius2=inward_radius,
        depth=depth,
        matrix=transform,
    )
    materialize_new_faces(bm, before, material_index)


def add_ring(
    bm: bmesh.types.BMesh,
    center: Vector,
    outer_radius: float,
    inner_radius: float,
    depth: float,
    axis: Vector,
    segments: int = 24,
    material_index: int = 0,
) -> None:
    rotation = axis_rotation(axis)
    rings: list[list[bmesh.types.BMVert]] = []
    for z in (-depth / 2, depth / 2):
        outer = []
        inner = []
        for index in range(segments):
            angle = math.tau * index / segments
            for radius, target in ((outer_radius, outer), (inner_radius, inner)):
                local = Vector((math.cos(angle) * radius, math.sin(angle) * radius, z))
                target.append(bm.verts.new(center + rotation @ local))
        rings.extend((outer, inner))

    outer_bottom, inner_bottom, outer_top, inner_top = rings
    for index in range(segments):
        nxt = (index + 1) % segments
        faces = (
            bm.faces.new((outer_bottom[index], outer_bottom[nxt], outer_top[nxt], outer_top[index])),
            bm.faces.new((inner_bottom[nxt], inner_bottom[index], inner_top[index], inner_top[nxt])),
            bm.faces.new((outer_top[index], outer_top[nxt], inner_top[nxt], inner_top[index])),
            bm.faces.new((outer_bottom[nxt], outer_bottom[index], inner_bottom[index], inner_bottom[nxt])),
        )
        for face in faces:
            face.material_index = material_index


def finalize_component(
    name: str,
    bm: bmesh.types.BMesh,
    materials: tuple[bpy.types.Material, ...],
    parent: bpy.types.Object,
    component_id: str,
    detail_offset: Vector,
    note: str,
    bevel_width: float = 0.0005,
) -> bpy.types.Object:
    bm.normal_update()
    mesh = bpy.data.meshes.new(f"{name}_mesh")
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for material in materials:
        obj.data.materials.append(material)

    world = obj.matrix_world.copy()
    obj.parent = parent
    obj.matrix_world = world
    obj["tnkr_generated"] = True
    obj["tnkr_kind"] = "component"
    obj["tnkr_component_id"] = component_id
    obj["tnkr_evidence"] = "reconstructed"
    obj["tnkr_selectable"] = True
    obj["tnkr_detail_offset"] = [round(value, 6) for value in detail_offset]
    obj["tnkr_note"] = note

    if bevel_width > 0:
        modifier = obj.modifiers.new("Edge softening", "BEVEL")
        modifier.width = bevel_width
        modifier.segments = 2
        modifier.limit_method = "ANGLE"
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        obj.select_set(False)

    return obj


def add_recess_disc(bm: bmesh.types.BMesh, surface: Vector, axis: Vector) -> None:
    add_cylinder(
        bm,
        surface - axis.normalized() * 0.00018,
        radius=0.0042,
        depth=0.00035,
        axis=axis,
        segments=16,
        material_index=1,
    )


def create_bracket(
    name: str,
    parent: bpy.types.Object,
    zinc: bpy.types.Material,
    recess: bpy.types.Material,
    leaves: tuple[tuple[Vector, tuple[float, float, float]], tuple[Vector, tuple[float, float, float]]],
    screw_sites: tuple[tuple[Vector, Vector], ...],
    offset: Vector,
) -> bpy.types.Object:
    bm = bmesh.new()
    for center, dimensions in leaves:
        add_box(bm, center, dimensions, material_index=0)
    for surface, axis in screw_sites:
        add_recess_disc(bm, surface, axis)
    return finalize_component(
        name,
        bm,
        (zinc, recess),
        parent,
        "leg-apron-brackets",
        offset,
        "Surface-mounted reconstruction sized to the measured apron and leg faces.",
        bevel_width=0.00065,
    )


def create_screw(
    name: str,
    parent: bpy.types.Object,
    fastener: bpy.types.Material,
    recess: bpy.types.Material,
    surface: Vector,
    axis: Vector,
    detail_offset: Vector,
    component_id: str,
    note: str,
    head_radius: float = 0.0034,
    shank_radius: float = 0.00175,
    shank_length: float = 0.016,
) -> bpy.types.Object:
    axis = axis.normalized()
    head_depth = 0.0026
    bm = bmesh.new()
    add_cone(
        bm,
        surface - axis * (head_depth / 2),
        outward_radius=head_radius,
        inward_radius=shank_radius * 1.18,
        depth=head_depth,
        axis=axis,
        segments=16,
        material_index=0,
    )
    add_cylinder(
        bm,
        surface + axis * (shank_length / 2),
        radius=shank_radius,
        depth=shank_length,
        axis=axis,
        segments=12,
        material_index=0,
    )
    for distance in (0.003, 0.006, 0.009, 0.012, 0.015):
        if distance < shank_length:
            add_cylinder(
                bm,
                surface + axis * distance,
                radius=shank_radius * 1.16,
                depth=0.00055,
                axis=axis,
                segments=12,
                material_index=0,
            )

    cap_center = surface - axis * (head_depth + 0.00012)
    rotation = axis_rotation(axis)
    cross_length = head_radius * 1.35
    add_box(
        bm,
        cap_center,
        (cross_length, head_radius * 0.27, 0.00032),
        rotation=rotation,
        material_index=1,
    )
    add_box(
        bm,
        cap_center,
        (head_radius * 0.27, cross_length, 0.00032),
        rotation=rotation,
        material_index=1,
    )

    return finalize_component(
        name,
        bm,
        (fastener, recess),
        parent,
        component_id,
        detail_offset,
        note,
        bevel_width=0.0,
    )


def build_corner_hardware(
    parent: bpy.types.Object,
    zinc: bpy.types.Material,
    fastener: bpy.types.Material,
    recess: bpy.types.Material,
) -> tuple[list[bpy.types.Object], list[bpy.types.Object]]:
    brackets = []
    screws = []
    bracket_index = 0
    screw_index = 0

    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        long_bracket_offset = Vector((sx * 0.52, sy * 0.34, 0.08))
        short_bracket_offset = Vector((sx * 0.34, sy * 0.52, 0.02))

        long_sites = tuple(
            (Vector((sx * 0.408307, sy * 0.7925, z)), Vector((sx, 0.0, 0.0)))
            for z in (0.693, 0.717)
        ) + tuple(
            (Vector((sx * 0.392057, sy * 0.81425, z)), Vector((0.0, sy, 0.0)))
            for z in (0.693, 0.717)
        )
        long_leaves = (
            (Vector((sx * 0.408307, sy * 0.7925, 0.705)), (0.0015, 0.045, 0.044)),
            (Vector((sx * 0.392057, sy * 0.81425, 0.705)), (0.034, 0.0015, 0.044)),
        )
        bracket_index += 1
        brackets.append(create_bracket(
            f"{BRACKET_PREFIX}{bracket_index:02d}",
            parent,
            zinc,
            recess,
            long_leaves,
            long_sites,
            long_bracket_offset,
        ))
        for site_index, (surface, axis) in enumerate(long_sites):
            screw_index += 1
            spread = (site_index - 1.5) * 0.018
            offset = long_bracket_offset - axis.normalized() * 0.14 + Vector((0.0, 0.0, -0.05 + spread))
            screws.append(create_screw(
                f"{BRACKET_SCREW_PREFIX}{screw_index:02d}",
                parent,
                fastener,
                recess,
                surface,
                axis,
                offset,
                "bracket-screws",
                "#6 × 16 mm countersunk wood screw; reconstructed to remain inside the measured stock.",
            ))

        short_sites = tuple(
            (Vector((sx * 0.3425, sy * 0.858307, z)), Vector((0.0, sy, 0.0)))
            for z in (0.693, 0.717)
        ) + tuple(
            (Vector((sx * 0.36425, sy * 0.842057, z)), Vector((sx, 0.0, 0.0)))
            for z in (0.693, 0.717)
        )
        short_leaves = (
            (Vector((sx * 0.3425, sy * 0.858307, 0.705)), (0.045, 0.0015, 0.044)),
            (Vector((sx * 0.36425, sy * 0.842057, 0.705)), (0.0015, 0.034, 0.044)),
        )
        bracket_index += 1
        brackets.append(create_bracket(
            f"{BRACKET_PREFIX}{bracket_index:02d}",
            parent,
            zinc,
            recess,
            short_leaves,
            short_sites,
            short_bracket_offset,
        ))
        for site_index, (surface, axis) in enumerate(short_sites):
            screw_index += 1
            spread = (site_index - 1.5) * 0.018
            offset = short_bracket_offset - axis.normalized() * 0.14 + Vector((0.0, 0.0, -0.08 + spread))
            screws.append(create_screw(
                f"{BRACKET_SCREW_PREFIX}{screw_index:02d}",
                parent,
                fastener,
                recess,
                surface,
                axis,
                offset,
                "bracket-screws",
                "#6 × 16 mm countersunk wood screw; reconstructed to remain inside the measured stock.",
            ))

    return brackets, screws


def create_figure_eight(
    name: str,
    parent: bpy.types.Object,
    zinc: bpy.types.Material,
    apron_center: Vector,
    top_center: Vector,
    detail_offset: Vector,
) -> bpy.types.Object:
    bm = bmesh.new()
    for center in (apron_center, top_center):
        add_ring(
            bm,
            center,
            outer_radius=0.008731,
            inner_radius=0.00335,
            depth=0.002778,
            axis=Vector((0.0, 0.0, 1.0)),
            segments=24,
            material_index=0,
        )
    return finalize_component(
        name,
        bm,
        (zinc,),
        parent,
        "tabletop-fasteners",
        detail_offset,
        "1-3/16 × 11/16 × 7/64 in zinc-steel figure-eight connector; inferred reconstruction.",
        bevel_width=0.0,
    )


def build_tabletop_hardware(
    parent: bpy.types.Object,
    zinc: bpy.types.Material,
    fastener: bpy.types.Material,
    recess: bpy.types.Material,
) -> tuple[list[bpy.types.Object], list[bpy.types.Object]]:
    connectors = []
    screws = []
    connector_index = 0
    screw_index = 0
    plate_z = 0.738611

    for sy in (-1, 1):
        for x in (-0.25, 0.0, 0.25):
            connector_index += 1
            apron_center = Vector((x, sy * 0.867787, plate_z))
            top_center = Vector((x, sy * 0.855087, plate_z))
            fan_x = 0.075 * (1 if x > 0 else -1 if x < 0 else 0)
            connector_offset = Vector((fan_x, sy * 0.45, 0.64))
            connectors.append(create_figure_eight(
                f"{FASTENER_PREFIX}{connector_index:02d}",
                parent,
                zinc,
                apron_center,
                top_center,
                connector_offset,
            ))

            screw_index += 1
            apron_axis = Vector((0.0, 0.0, -1.0))
            apron_offset = Vector((fan_x * 1.2, sy * 0.56, 0.42))
            screws.append(create_screw(
                f"{FASTENER_SCREW_PREFIX}{screw_index:02d}",
                parent,
                fastener,
                recess,
                Vector((apron_center.x, apron_center.y, 0.74005)),
                apron_axis,
                apron_offset,
                "tabletop-fastener-screws",
                "Downward #6 × 5/8 in screw anchors the connector to the apron top.",
                head_radius=0.0039,
                shank_radius=0.00175,
                shank_length=0.015875,
            ))

            screw_index += 1
            top_axis = Vector((0.0, 0.0, 1.0))
            top_offset = Vector((fan_x * 1.35, sy * 0.34, 0.88))
            screws.append(create_screw(
                f"{FASTENER_SCREW_PREFIX}{screw_index:02d}",
                parent,
                fastener,
                recess,
                Vector((top_center.x, top_center.y, 0.73717)),
                top_axis,
                top_offset,
                "tabletop-fastener-screws",
                "Upward #6 × 5/8 in screw anchors the connector to the tabletop underside.",
                head_radius=0.0039,
                shank_radius=0.00175,
                shank_length=0.015875,
            ))

    return connectors, screws


def create_hardware_group(assembly: bpy.types.Object) -> bpy.types.Object:
    group = bpy.data.objects.new("Table_Hardware", None)
    bpy.context.scene.collection.objects.link(group)
    group.parent = assembly
    group.matrix_world = Matrix.Identity(4)
    group["tnkr_generated"] = True
    group["tnkr_kind"] = "hardware_group"
    group["tnkr_evidence"] = "reconstructed"
    return group


def stamp_root_metadata(
    assembly: bpy.types.Object,
    source_sha: str,
    source_bytes: int,
    generated: list[bpy.types.Object],
) -> None:
    inherited_sha = assembly.get("tnkr_source_sha256")
    inherited_bytes = assembly.get("tnkr_source_bytes")
    assembly["tnkr_kind"] = "interactive_table_root"
    assembly["tnkr_asset_version"] = 2
    assembly["tnkr_table_type"] = "four_leg_apron_table"
    assembly["tnkr_source_sha256"] = inherited_sha or source_sha
    assembly["tnkr_source_bytes"] = inherited_bytes or source_bytes
    assembly["tnkr_source_mesh_count"] = 10
    assembly["tnkr_source_triangle_count"] = 1116
    assembly["tnkr_preserved_structural_mesh_count"] = 9
    assembly["tnkr_preserved_structural_triangle_count"] = 108
    assembly["tnkr_removed_context_mesh_count"] = 1
    assembly["tnkr_removed_context_triangle_count"] = 1008
    assembly["tnkr_hardware_profile"] = "surface_mount_and_figure_eight_v1"
    assembly["tnkr_hardware_evidence"] = "inferred_reconstruction"
    assembly["tnkr_angle_bracket_count"] = EXPECTED_COUNTS["angle_brackets"]
    assembly["tnkr_bracket_screw_count"] = EXPECTED_COUNTS["bracket_screws"]
    assembly["tnkr_figure_eight_fastener_count"] = EXPECTED_COUNTS["figure_eight_fasteners"]
    assembly["tnkr_figure_eight_screw_count"] = EXPECTED_COUNTS["figure_eight_screws"]
    assembly["tnkr_generated_mesh_count"] = len(generated)
    assembly["tnkr_generated_triangle_count"] = sum(mesh_triangle_count(obj) for obj in generated)
    assembly["tnkr_total_mesh_count"] = 9 + len(generated)
    assembly["tnkr_joinery_note"] = (
        "Added hardware is an educational reconstruction sized to observed surfaces; "
        "the source model contained no joinery."
    )


def export_glb(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    result = bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_extras=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_animations=False,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"Unable to export {path}")


def build(input_path: Path, output_path: Path) -> None:
    source_sha = file_sha256(input_path)
    source_bytes = input_path.stat().st_size
    import_glb(input_path)
    delete_generated_hardware()
    classify_source_and_remove_context()
    assembly = find_assembly()
    hardware_group = create_hardware_group(assembly)
    zinc, fastener, recess = make_hardware_materials()
    brackets, bracket_screws = build_corner_hardware(hardware_group, zinc, fastener, recess)
    connectors, connector_screws = build_tabletop_hardware(hardware_group, zinc, fastener, recess)
    generated = brackets + bracket_screws + connectors + connector_screws
    stamp_root_metadata(assembly, source_sha, source_bytes, generated)
    export_glb(output_path)
    validate(output_path)


def count_prefix(objects: list[bpy.types.Object], prefix: str) -> int:
    return sum(obj.name.startswith(prefix) for obj in objects)


def validate_material(name: str, expected: tuple[tuple[float, float, float, float], float, float]) -> dict:
    material = bpy.data.materials.get(name)
    if material is None:
        raise RuntimeError(f"Missing material: {name}")
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    color = tuple(float(value) for value in bsdf.inputs["Base Color"].default_value)
    metallic = float(bsdf.inputs["Metallic"].default_value)
    roughness = float(bsdf.inputs["Roughness"].default_value)
    expected_color, expected_metallic, expected_roughness = expected
    if any(abs(a - b) > 1e-4 for a, b in zip(color, expected_color)):
        raise RuntimeError(f"{name} base color changed: {color}")
    if abs(metallic - expected_metallic) > 1e-4 or abs(roughness - expected_roughness) > 1e-4:
        raise RuntimeError(f"{name} PBR values changed")
    return {"base_color": color, "metallic": metallic, "roughness": roughness}


def validate(path: Path) -> None:
    import_glb(path)
    assembly = find_assembly()
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    names = {obj.name for obj in meshes}

    expected_source_names = set(SOURCE_COMPONENTS)
    missing_source = expected_source_names - names
    if missing_source:
        raise RuntimeError(f"Prepared asset lost source meshes: {sorted(missing_source)}")

    if any(name in names for name in TEXTILE_SOURCE_NAMES):
        raise RuntimeError("Nonstructural floor textile remains in the prepared asset")

    actual_counts = {
        "angle_brackets": count_prefix(meshes, BRACKET_PREFIX),
        "bracket_screws": count_prefix(meshes, BRACKET_SCREW_PREFIX),
        "figure_eight_fasteners": count_prefix(meshes, FASTENER_PREFIX),
        "figure_eight_screws": count_prefix(meshes, FASTENER_SCREW_PREFIX),
    }
    if actual_counts != EXPECTED_COUNTS:
        raise RuntimeError(f"Hardware instance counts changed: {actual_counts}")

    generated = [obj for obj in meshes if obj.name.startswith(GENERATED_PREFIXES)]
    if len(generated) != 58 or len(meshes) != 67:
        raise RuntimeError(f"Expected 58 generated / 67 total meshes, got {len(generated)} / {len(meshes)}")

    for obj in generated:
        if obj.get("tnkr_evidence") != "reconstructed" or obj.get("tnkr_selectable") is not True:
            raise RuntimeError(f"Generated classification missing on {obj.name}")
        offset = obj.get("tnkr_detail_offset")
        if offset is None or not hasattr(offset, "__len__") or len(offset) != 3:
            raise RuntimeError(f"Missing detail offset on {obj.name}")
        if not all(math.isfinite(float(value)) for value in offset) or not any(abs(float(value)) > 0 for value in offset):
            raise RuntimeError(f"Invalid detail offset on {obj.name}: {offset}")

    source_triangles = sum(mesh_triangle_count(find_object(name)) for name in expected_source_names)
    if source_triangles != 108:
        raise RuntimeError(f"Authored source geometry changed: {source_triangles} triangles")

    generated_triangles = sum(mesh_triangle_count(obj) for obj in generated)
    if int(assembly.get("tnkr_generated_triangle_count", -1)) != generated_triangles:
        raise RuntimeError("Generated triangle metadata does not match round-trip geometry")
    if int(assembly.get("tnkr_total_mesh_count", -1)) != len(meshes):
        raise RuntimeError("Total mesh metadata does not match the GLB")
    if assembly.get("tnkr_hardware_profile") != "surface_mount_and_figure_eight_v1":
        raise RuntimeError("Hardware profile metadata is missing")

    material_report = {
        ZINC_MATERIAL: validate_material(ZINC_MATERIAL, ((0.42, 0.45, 0.48, 1.0), 0.78, 0.36)),
        FASTENER_MATERIAL: validate_material(FASTENER_MATERIAL, ((0.16, 0.18, 0.20, 1.0), 0.72, 0.38)),
        RECESS_MATERIAL: validate_material(RECESS_MATERIAL, ((0.012, 0.016, 0.022, 1.0), 0.15, 0.72)),
    }

    report = {
        "path": str(path),
        "sha256": file_sha256(path),
        "bytes": path.stat().st_size,
        "mesh_count": len(meshes),
        "preserved_structural_triangle_count": source_triangles,
        "original_source_triangle_count": assembly.get("tnkr_source_triangle_count"),
        "generated_triangle_count": generated_triangles,
        "total_triangle_count": source_triangles + generated_triangles,
        "hardware_counts": actual_counts,
        "materials": material_report,
        "source_sha256": assembly.get("tnkr_source_sha256"),
        "source_bytes": assembly.get("tnkr_source_bytes"),
    }
    print("TABLE_VALIDATION_REPORT")
    print(json.dumps(report, indent=2, sort_keys=True))


def main() -> None:
    args = parse_args()
    input_path = args.input.expanduser().resolve()
    output_path = args.output.expanduser().resolve()
    if args.mode == "build":
        build(input_path, output_path)
    else:
        validate(output_path)


if __name__ == "__main__":
    main()
