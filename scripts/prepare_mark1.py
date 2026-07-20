#!/usr/bin/env python3
"""Prepare the high-resolution Mark I GLB for TNKR.

Run with Blender, not the system Python:

    /Applications/Blender.app/Contents/MacOS/Blender --background \
      --python scripts/prepare_mark1.py -- --mode inspect

The build mode semantically splits the original material-oriented meshes while
retaining their material slots and UV layers, then derives embedded 2K WebP
textures from the selected 4K source. All spatial classification is performed
from polygon centroids in Blender world space (X = anatomical left/right,
Y = front/back, Z = height).
"""

from __future__ import annotations

import argparse
import bmesh
import hashlib
import json
import math
import struct
import sys
from collections import Counter, deque
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Sequence

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


DEFAULT_SOURCE = Path("/Users/santiagovelasquez/Downloads/iron_man_-_mark_1.glb")
DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / "public/models/iron-man-mark-1.glb"

# All coordinates below are Blender world coordinates after importing the GLB.
# The authored model is centered slightly left of X=0; using its actual midline
# keeps wearer-relative left/right splits symmetrical.  Front is negative Y.
SUIT_MID_X = -0.0986
REACTOR_CENTER_X = -0.0986
REACTOR_CENTER_Z = 10.738
SOURCE_TEXTURE_SIZE = 4096
WEB_TEXTURE_SIZE = 2048
WEBP_QUALITY = 94
SOURCE_POLYGON_COUNT = 69071
# The source contains 2,024 authored leather triangles, but those triangles are
# only discontinuous costume panels: they do not form a complete wearer. They are
# retained as fit, material, and UV-density provenance during the build, but are
# not exported as a second nearly-coplanar visible layer. The final static core is
# one clean, continuous human envelope.
SOURCE_LEATHER_GUIDE_POLYGON_COUNT = 2024
CORE_EXTENSION_MATERIAL_NAMES = {"first_protection_leather"}
UNDERLAYER_PROFILE = "full-faceless-human-regional-panel-fit-v5"
UNDERLAYER_VOXEL_SIZE = 0.06
UNDERLAYER_DECIMATE_RATIO = 0.22
# A sub-voxel outward offset keeps the completion fractionally proud of the
# inferred body surface.  It is deliberately tiny: enough to overlap authored
# panel boundaries without changing the suit's measured silhouette or colliding
# with the surrounding armor.
UNDERLAYER_OVERLAP_OUTSET = 0.006
UNDERLAYER_AUTHORED_BACKING = 0.20
UNDERLAYER_FIT_GUIDE_VOXEL_SIZE = 0.16
UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT = 12
UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT = 6
UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT = 1778
UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT = 246
UNDERLAYER_EXPORTED_SOURCE_PANEL_POLYGON_COUNT = 0
UNDERLAYER_VISIBLE_SURFACE_COUNT = 1
UNDERLAYER_ABDOMEN_RELAX_ITERATIONS = 4
UNDERLAYER_ABDOMEN_RELAX_FACTOR = 0.16
UNDERLAYER_FIT_METHOD = "regional-authored-panels-lowpass-voxel-union-v5"
UNDERLAYER_UV_SEAM_DISTANCE = 0.0
UNDERLAYER_UV_TRANSFER = "source-density-matched-single-envelope-v4"
UNDERLAYER_REGIONS = (
    "faceless_head",
    "neck",
    "torso",
    "pelvis",
    "buttocks",
    "left_full_sleeve",
    "right_full_sleeve",
    "left_hand",
    "right_hand",
    "left_thigh",
    "right_thigh",
    "left_calf",
    "right_calf",
    "left_foot",
    "right_foot",
)
CORE_EXTENSION_CONSTRUCTION = (
    "one continuous faceless human envelope fitted from the original leather "
    "work-suit reference; it uses the identical source material and source-matched "
    "texel density without exporting the discontinuous source panels as a second "
    "visible surface, and completes the head, neck, torso, "
    "pelvis, buttocks, both full sleeves and hands, both thighs and calves, "
    "ankles, and both full shoe-shaped feet"
)
CORE_EXTENSION_CONTACT_SCOPE = (
    "authoritative_rigid_armor_faces_only"
)
CORE_EXTENSION_CONTACT_POLICY = (
    "rigid-armor intersections are measured after excluding the flexible leather "
    "guide; the count is reported for fit QA while the single fitted envelope "
    "replaces all fragmented visible source panels"
)


@dataclass(frozen=True)
class PartSpec:
    component_id: str
    parent_id: str
    segmentation_basis: str = "world_space_face_centroids"


# Educational taxonomy agreed with the companion Mark I evidence review.  These
# are deliberately more specific than the source's ten material-only meshes.
# Eye slit and face vents remain UI hotspots on `faceplate`, not floating parts.
PART_SPECS: tuple[PartSpec, ...] = (
    # Head
    PartSpec("helmet_shell", "head"),
    PartSpec("faceplate", "head"),
    PartSpec("neck_guard_collar", "head"),
    # Torso front
    PartSpec("left_upper_chest_plate", "torso_front"),
    PartSpec("right_upper_chest_plate", "torso_front"),
    PartSpec("arc_reactor_lens", "torso_front", "source_material:Reactor"),
    PartSpec("arc_reactor_mounting_ring", "torso_front"),
    PartSpec("left_lower_chest_plate", "torso_front"),
    PartSpec("right_lower_chest_plate", "torso_front"),
    PartSpec("central_lower_abdomen_plate", "torso_front"),
    # Torso rear/core
    PartSpec("upper_back_plate_frame", "torso_rear"),
    PartSpec("rear_mechanical_assembly", "torso_rear"),
    PartSpec("rear_hoses_cabling_conduits", "torso_rear"),
    PartSpec("torso_harness_straps", "torso_rear", "source_material:strap + spatial"),
    # Wearer's right arm (negative world X)
    PartSpec("right_shoulder_pauldron", "right_arm"),
    PartSpec("right_upper_arm_armor_braces", "right_arm"),
    PartSpec("right_elbow_pivot", "right_arm"),
    PartSpec("right_forearm_chassis", "right_arm"),
    PartSpec("right_flamethrower_barrel", "right_arm"),
    PartSpec(
        "right_forearm_cylinder_line",
        "right_arm",
        "source_material:gas_cylinder + spatial",
    ),
    PartSpec("right_armored_glove", "right_arm", "source_material:glove"),
    # Wearer's left arm (positive world X)
    PartSpec("left_shoulder_pauldron", "left_arm"),
    PartSpec("left_upper_arm_armor_braces", "left_arm"),
    PartSpec("left_elbow_pivot", "left_arm"),
    PartSpec("left_forearm_chassis", "left_arm"),
    PartSpec("left_forearm_box_housing", "left_arm"),
    PartSpec("left_armored_glove", "left_arm", "source_material:glove"),
    # Waist/pelvis
    PartSpec("waist_belt_frame", "waist_pelvis"),
    PartSpec("upper_pelvic_plate", "waist_pelvis"),
    PartSpec("lower_pelvic_plate", "waist_pelvis"),
    PartSpec("right_hip_plate_linkage", "waist_pelvis"),
    PartSpec("left_hip_plate_linkage", "waist_pelvis"),
    # Wearer's right leg
    PartSpec("right_thigh_armor", "right_leg"),
    PartSpec("right_knee_pivot_cap", "right_leg"),
    PartSpec("right_lower_leg_armor_brace", "right_leg"),
    PartSpec("right_boot_footplate", "right_leg"),
    # Wearer's left leg
    PartSpec("left_thigh_armor", "left_leg"),
    PartSpec("left_knee_pivot", "left_leg"),
    PartSpec("left_shin_greave_ankle_linkage", "left_leg"),
    PartSpec("left_boot_footplate", "left_leg"),
)

PART_BY_ID = {spec.component_id: spec for spec in PART_SPECS}
STATIC_CORE_ID = "structural_leather_underlayer"
STATIC_CORE_OBJECT_NAME = f"{STATIC_CORE_ID}__static"
EXPECTED_SOURCE_MATERIALS = {
    "Plastic",
    "Reactor",
    "first_protection_leather",
    "gas_cylinder",
    "glove",
    "material",
    "metal_box",
    "pipe",
    "second_protection_Iron",
    "strap",
}

# The hierarchy supports a two-stage explosion without rotating any mesh: first
# move one of eight group empties, then add a component-local translation.  The
# original macro vectors are retained for provenance; version five moves every
# group 30% farther before a screen-space-audited detail fan-out begins.
LEGACY_MACRO_OFFSETS: dict[str, tuple[float, float, float]] = {
    "head": (0.0, 0.0, 2.8),
    "torso_front": (0.0, -2.6, 0.35),
    "torso_rear": (0.0, 2.6, 0.35),
    "right_arm": (-3.6, 0.0, 0.25),
    "left_arm": (3.6, 0.0, 0.25),
    "waist_pelvis": (0.0, 0.0, -0.8),
    "right_leg": (-1.25, 0.0, -2.8),
    "left_leg": (1.25, 0.0, -2.8),
}

MACRO_OFFSET_SCALE = 1.3
MACRO_OFFSETS: dict[str, tuple[float, float, float]] = {
    group_id: tuple(round(value * MACRO_OFFSET_SCALE, 4) for value in offset)
    for group_id, offset in LEGACY_MACRO_OFFSETS.items()
}

# Version-one values are retained as the explicit baseline for provenance and
# regression reporting. Version five widens every second-stage component path,
# clears every 3D component envelope, and explicitly isolates the layered rear
# and forearm systems in camera projection.
LEGACY_DETAIL_OFFSETS: dict[str, tuple[float, float, float]] = {
    "helmet_shell": (0.0, 0.25, 0.9),
    "faceplate": (0.0, -1.15, 0.15),
    "neck_guard_collar": (0.0, 0.0, -0.55),
    "left_upper_chest_plate": (0.75, -0.35, 0.65),
    "right_upper_chest_plate": (-0.75, -0.35, 0.65),
    "arc_reactor_lens": (0.0, -1.55, 0.0),
    "arc_reactor_mounting_ring": (0.0, -0.85, 0.0),
    "left_lower_chest_plate": (0.65, -0.45, -0.4),
    "right_lower_chest_plate": (-0.65, -0.45, -0.4),
    "central_lower_abdomen_plate": (0.0, -0.6, -0.9),
    "upper_back_plate_frame": (0.0, 0.8, 0.7),
    "rear_mechanical_assembly": (0.0, 1.15, -0.05),
    "rear_hoses_cabling_conduits": (0.75, 1.25, -0.35),
    "torso_harness_straps": (-0.75, 0.65, -0.45),
    "right_shoulder_pauldron": (-0.8, 0.0, 0.75),
    "right_upper_arm_armor_braces": (-0.65, 0.0, 0.2),
    "right_elbow_pivot": (-0.75, 0.0, -0.25),
    "right_forearm_chassis": (-0.65, 0.0, -0.75),
    "right_flamethrower_barrel": (-1.15, -0.6, -0.75),
    "right_forearm_cylinder_line": (-1.45, 0.45, -0.45),
    "right_armored_glove": (-0.65, -0.15, -1.35),
    "left_shoulder_pauldron": (0.8, 0.0, 0.75),
    "left_upper_arm_armor_braces": (0.65, 0.0, 0.2),
    "left_elbow_pivot": (0.75, 0.0, -0.25),
    "left_forearm_chassis": (0.65, 0.0, -0.75),
    "left_forearm_box_housing": (1.15, -0.3, -0.75),
    "left_armored_glove": (0.65, -0.15, -1.35),
    "waist_belt_frame": (0.0, 0.2, 0.65),
    "upper_pelvic_plate": (0.0, -0.7, 0.1),
    "lower_pelvic_plate": (0.0, -0.75, -0.55),
    "right_hip_plate_linkage": (-0.85, 0.0, -0.1),
    "left_hip_plate_linkage": (0.85, 0.0, -0.1),
    "right_thigh_armor": (-0.65, 0.0, 0.65),
    "right_knee_pivot_cap": (-0.75, -0.15, 0.0),
    "right_lower_leg_armor_brace": (-0.65, 0.0, -0.75),
    "right_boot_footplate": (-0.55, -0.35, -1.35),
    "left_thigh_armor": (0.65, 0.0, 0.65),
    "left_knee_pivot": (0.75, -0.15, 0.0),
    "left_shin_greave_ankle_linkage": (0.65, 0.0, -0.75),
    "left_boot_footplate": (0.55, -0.35, -1.35),
}

DETAIL_OFFSET_SCALE = 2.8
DETAIL_OFFSET_OVERRIDES: dict[str, tuple[float, float, float]] = {
    # Lift the collar clear of the completed leather neck instead of leaving it
    # embedded in the otherwise static wearer envelope.
    "neck_guard_collar": (0.0, 0.0, 1.80),
    # Rear layers need different depth and height vectors rather than three
    # nearly coplanar translations.  These are intentionally stronger than the
    # global detail-stage scale so the rear construction remains readable.
    "upper_back_plate_frame": (0.0, 3.50, 4.30),
    "rear_mechanical_assembly": (-5.50, -1.80, -2.80),
    "rear_hoses_cabling_conduits": (3.80, 2.90, -1.35),
    "torso_harness_straps": (-2.10, 2.30, -3.70),
    # The right weapon stack fans around the forearm chassis: barrel forward,
    # cylinder/line rearward, and both farther outboard from the wearer.
    "right_forearm_chassis": (-2.15, 0.0, -2.10),
    "right_flamethrower_barrel": (-4.90, -2.20, -1.50),
    "right_forearm_cylinder_line": (-6.95, 3.00, 3.20),
    # Mirror the same readable assembly order on the other forearm instead of
    # leaving its large box and glove close to the chassis.
    "left_forearm_chassis": (1.82, 0.0, -2.82),
    "left_forearm_box_housing": (4.20, -2.20, -2.80),
    "right_armored_glove": (-1.90, -0.60, -4.80),
    "left_armored_glove": (1.90, -0.60, -4.80),
    # The belt moves rearward off the static wearer. Hip linkages and thigh
    # shells then fan farther outboard into distinct, non-intersecting bands.
    "waist_belt_frame": (0.0, 3.20, 1.82),
    "right_hip_plate_linkage": (-3.10, 0.0, -1.34),
    "left_hip_plate_linkage": (3.10, 0.0, -1.34),
    # Knee/thigh source meshes interpenetrate at rest, so simple scalar growth
    # cannot reveal their boundary.  These vertical sequences preserve the
    # original directions while placing each leg layer in its own clear band.
    "right_thigh_armor": (-4.00, 0.0, 5.66),
    "right_knee_pivot_cap": (-2.40, -0.60, -0.60),
    "right_lower_leg_armor_brace": (-2.00, 0.0, -3.40),
    "right_boot_footplate": (-1.80, -1.00, -5.30),
    "left_thigh_armor": (4.00, 0.0, 5.66),
    "left_knee_pivot": (2.40, -0.60, -0.60),
    "left_shin_greave_ankle_linkage": (2.00, 0.0, -3.40),
    "left_boot_footplate": (1.80, -1.00, -5.30),
}

DETAIL_OFFSETS: dict[str, tuple[float, float, float]] = {
    component_id: DETAIL_OFFSET_OVERRIDES.get(
        component_id,
        tuple(round(value * DETAIL_OFFSET_SCALE, 4) for value in legacy_offset),
    )
    for component_id, legacy_offset in LEGACY_DETAIL_OFFSETS.items()
}

if set(DETAIL_OFFSETS) != set(PART_BY_ID):
    raise RuntimeError("Every Mark I component must have one staged detail offset")


@dataclass(frozen=True)
class Bounds:
    minimum: tuple[float, float, float]
    maximum: tuple[float, float, float]

    @property
    def dimensions(self) -> tuple[float, float, float]:
        return tuple(hi - lo for lo, hi in zip(self.minimum, self.maximum))

    @property
    def center(self) -> tuple[float, float, float]:
        return tuple((lo + hi) * 0.5 for lo, hi in zip(self.minimum, self.maximum))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--mode",
        choices=("inspect", "preview", "build", "validate"),
        default="build",
    )
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument(
        "--preview-dir",
        type=Path,
        default=Path("/tmp/tnkr-mark1-preview"),
        help="Temporary render destination used only by --mode preview.",
    )
    parser.add_argument(
        "--component-min-polygons",
        type=int,
        default=20,
        help="Only include connected components at least this large in inspection JSON.",
    )
    parser.add_argument(
        "--preview-explode",
        type=float,
        default=0.0,
        help="Apply staged metadata offsets to temporary preview renders (0..1).",
    )
    parser.add_argument(
        "--preview-textures",
        action="store_true",
        help="Use decoded material textures instead of semantic group colors.",
    )
    parser.add_argument(
        "--preview-layer",
        choices=("all", "core", "wearer", "core-wearer"),
        default="all",
        help=(
            "Limit semantic previews to the full model, the original structural "
            "core, the legacy completion, or both static layers."
        ),
    )
    blender_args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    return parser.parse_args(blender_args)


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source_file:
        for chunk in iter(lambda: source_file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def blender_to_gltf_offset(
    offset: tuple[float, float, float]
) -> tuple[float, float, float]:
    """Convert Blender (+Z up, -Y front) to glTF/Three (+Y up, +Z front)."""
    x, y, z = offset
    return (x, z, -y)


def prepare_web_textures() -> list[bpy.types.Image]:
    """Create a 2K WebP-ready in-memory derivative from every embedded 4K image."""
    images = [image for image in bpy.data.images if tuple(image.size) != (0, 0)]
    if len(images) != 30:
        raise RuntimeError(f"Expected 30 source images, found {len(images)}")
    unexpected = {
        image.name: tuple(image.size)
        for image in images
        if tuple(image.size) != (SOURCE_TEXTURE_SIZE, SOURCE_TEXTURE_SIZE)
    }
    if unexpected:
        raise RuntimeError(
            "Refusing to derive web textures from anything except the selected 4K source: "
            f"{unexpected}"
        )
    for index, image in enumerate(images, start=1):
        image.scale(WEB_TEXTURE_SIZE, WEB_TEXTURE_SIZE)
        image.update()
        if tuple(image.size) != (WEB_TEXTURE_SIZE, WEB_TEXTURE_SIZE):
            raise RuntimeError(f"Failed to resize {image.name} to 2K")
        print(f"Prepared 2K texture {index:02d}/{len(images)}: {image.name}")
    return images


def glb_json(path: Path) -> dict:
    """Read the JSON chunk from a binary glTF without external dependencies."""
    with path.open("rb") as glb_file:
        magic, version, total_length = struct.unpack("<4sII", glb_file.read(12))
        if magic != b"glTF" or version != 2 or total_length != path.stat().st_size:
            raise RuntimeError(f"Invalid GLB header in {path}")
        while glb_file.tell() < total_length:
            chunk_length, chunk_type = struct.unpack("<II", glb_file.read(8))
            chunk = glb_file.read(chunk_length)
            if chunk_type == 0x4E4F534A:  # ASCII "JSON" in little-endian.
                return json.loads(chunk.decode("utf-8").rstrip(" \t\r\n\0"))
    raise RuntimeError(f"GLB has no JSON chunk: {path}")


def import_glb(path: Path) -> list[bpy.types.Object]:
    if not path.is_file():
        raise FileNotFoundError(f"Mark I source GLB does not exist: {path}")
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(path))
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh objects were imported from {path}")
    return meshes


def object_material_name(obj: bpy.types.Object) -> str:
    if not obj.data.materials:
        return "unassigned"
    return obj.data.materials[0].name


def bounds_for_points(points: Iterable[Vector]) -> Bounds:
    coordinates = list(points)
    if not coordinates:
        raise ValueError("Cannot calculate bounds for an empty point collection")
    return Bounds(
        tuple(min(point[axis] for point in coordinates) for axis in range(3)),
        tuple(max(point[axis] for point in coordinates) for axis in range(3)),
    )


def object_world_bounds(obj: bpy.types.Object) -> Bounds:
    return bounds_for_points(obj.matrix_world @ vertex.co for vertex in obj.data.vertices)


def scene_world_bounds(objects: Sequence[bpy.types.Object]) -> Bounds:
    return bounds_for_points(
        obj.matrix_world @ vertex.co for obj in objects for vertex in obj.data.vertices
    )


def bvh_for_objects(
    objects: Sequence[bpy.types.Object],
    excluded_materials: set[str] | None = None,
) -> BVHTree:
    """Build one world-space BVH, optionally omitting flexible material faces."""
    excluded = excluded_materials or set()
    vertices: list[tuple[float, float, float]] = []
    polygons: list[tuple[int, ...]] = []
    for obj in objects:
        vertex_offset = len(vertices)
        vertices.extend(tuple(obj.matrix_world @ vertex.co) for vertex in obj.data.vertices)
        for polygon in obj.data.polygons:
            material_name = "unassigned"
            if obj.data.materials and polygon.material_index < len(obj.data.materials):
                material = obj.data.materials[polygon.material_index]
                if material is not None:
                    material_name = material.name
            if material_name in excluded:
                continue
            polygons.append(tuple(vertex_offset + index for index in polygon.vertices))
    if not polygons:
        raise RuntimeError("Cannot create a collision BVH without polygons")
    return BVHTree.FromPolygons(vertices, polygons, all_triangles=False)


def wearer_rigid_overlap_count(
    rigid_bvh: BVHTree, wearer: bpy.types.Object
) -> int:
    wearer_bvh = bvh_for_objects([wearer])
    return len(rigid_bvh.overlap(wearer_bvh))


def outset_closed_surface(obj: bpy.types.Object, distance: float) -> None:
    """Move a closed mesh a tiny distance along its averaged outward normals."""
    if distance <= 0.0:
        return
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces[:])
    mesh.normal_update()
    for vertex in mesh.verts:
        vertex.co += vertex.normal * distance
    mesh.to_mesh(obj.data)
    mesh.free()
    obj.data.update()


def stabilize_smooth_normals(obj: bpy.types.Object) -> int:
    """Flat-shade only tiny faces whose smooth normal points through the surface.

    Browser glTF normals are vertex averaged. Decimation can leave a handful of
    sub-millimetric sliver triangles whose geometric direction opposes that
    average, which renders as an isolated black triangular speck even though the
    surface is closed and correctly wound. Keeping the garment smooth everywhere
    else while splitting normals on only those slivers removes the artifact
    without moving vertices, changing UVs, or altering topology.
    """
    obj.data.update()
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    obj.data.update()
    blender_vertex_normals = [vertex.normal.copy() for vertex in obj.data.vertices]
    weighted_vertex_normals = [Vector((0.0, 0.0, 0.0)) for _ in obj.data.vertices]
    for polygon in obj.data.polygons:
        weighted = polygon.normal * max(float(polygon.area), 1e-12)
        for vertex_index in polygon.vertices:
            weighted_vertex_normals[vertex_index] += weighted

    guarded_faces = 0
    for polygon in obj.data.polygons:
        area_weighted_average = Vector((0.0, 0.0, 0.0))
        blender_average = Vector((0.0, 0.0, 0.0))
        for vertex_index in polygon.vertices:
            area_weighted_average += weighted_vertex_normals[vertex_index]
            blender_average += blender_vertex_normals[vertex_index]
        if (
            area_weighted_average.length_squared <= 1e-18
            or blender_average.length_squared <= 1e-18
        ):
            continue
        area_weighted_average.normalize()
        blender_average.normalize()
        has_inward_vertex_average = any(
            weighted_vertex_normals[vertex_index].length_squared > 1e-18
            and polygon.normal.dot(
                weighted_vertex_normals[vertex_index].normalized()
            )
            < 0.0
            for vertex_index in polygon.vertices
        ) or any(
            polygon.normal.dot(blender_vertex_normals[vertex_index]) < 0.0
            for vertex_index in polygon.vertices
        )
        if polygon.area < 0.002 and (
            polygon.normal.dot(area_weighted_average) < 0.0
            or polygon.normal.dot(blender_average) < 0.0
            or has_inward_vertex_average
        ):
            polygon.use_smooth = False
            guarded_faces += 1
    obj.data.update()
    return guarded_faces


def relax_underlayer_abdomen(
    obj: bpy.types.Object,
) -> dict[str, int | float]:
    """Feather away panel-end pinches while preserving the garment silhouette.

    The authored shirt and trouser panels terminate around the abdomen. Their
    broad shape is valuable, but their open ends can leave a star-shaped pinch
    after voxel union. This welded, pre-UV Jacobi relaxation is strongest only
    along the torso centerline and fades smoothly to zero before the side seams,
    chest, and pelvis. It therefore keeps the original shirt/trouser proportions
    instead of turning the under-suit back into a generic mannequin.
    """

    def smoothstep01(value: float) -> float:
        clamped = max(0.0, min(1.0, value))
        return clamped * clamped * (3.0 - 2.0 * clamped)

    abdomen = bmesh.new()
    abdomen.from_mesh(obj.data)
    abdomen.verts.ensure_lookup_table()
    abdomen.verts.index_update()
    original_positions = {
        vertex.index: vertex.co.copy() for vertex in abdomen.verts
    }
    weights: dict[int, float] = {}
    for vertex in abdomen.verts:
        world = obj.matrix_world @ vertex.co
        lateral = abs(world.x - SUIT_MID_X)
        if lateral <= 0.55:
            lateral_weight = 1.0
        elif lateral >= 1.20:
            lateral_weight = 0.0
        else:
            lateral_weight = smoothstep01((1.20 - lateral) / (1.20 - 0.55))

        if 7.35 <= world.z <= 10.10:
            height_weight = 1.0
        elif 6.70 < world.z < 7.35:
            height_weight = smoothstep01((world.z - 6.70) / (7.35 - 6.70))
        elif 10.10 < world.z < 10.65:
            height_weight = smoothstep01((10.65 - world.z) / (10.65 - 10.10))
        else:
            height_weight = 0.0
        weights[vertex.index] = lateral_weight * height_weight

    for _ in range(UNDERLAYER_ABDOMEN_RELAX_ITERATIONS):
        iteration_positions = {
            vertex.index: vertex.co.copy() for vertex in abdomen.verts
        }
        updates: dict[int, Vector] = {}
        for vertex in abdomen.verts:
            weight = weights[vertex.index]
            neighbors = [edge.other_vert(vertex) for edge in vertex.link_edges]
            if weight <= 0.0 or not neighbors:
                continue
            neighbor_mean = sum(
                (iteration_positions[neighbor.index] for neighbor in neighbors),
                Vector((0.0, 0.0, 0.0)),
            ) / len(neighbors)
            updates[vertex.index] = iteration_positions[vertex.index].lerp(
                neighbor_mean,
                UNDERLAYER_ABDOMEN_RELAX_FACTOR * weight,
            )
        for vertex_index, position in updates.items():
            abdomen.verts[vertex_index].co = position

    displacements = [
        (vertex.co - original_positions[vertex.index]).length
        for vertex in abdomen.verts
        if weights[vertex.index] > 0.0
    ]
    bmesh.ops.recalc_face_normals(abdomen, faces=abdomen.faces[:])
    abdomen.to_mesh(obj.data)
    abdomen.free()
    obj.data.update()
    return {
        "abdomen_relaxed_vertex_count": len(displacements),
        "abdomen_relax_mean_displacement": (
            sum(displacements) / len(displacements) if displacements else 0.0
        ),
        "abdomen_relax_max_displacement": max(displacements, default=0.0),
    }


def uv_surface_density(
    obj: bpy.types.Object, uv_layer: bpy.types.MeshUVLoopLayer
) -> float:
    """Return UV-area/world-area, summed over the mesh's loop triangles."""
    obj.data.calc_loop_triangles()
    world = obj.matrix_world
    uv_area = 0.0
    surface_area = 0.0
    for triangle in obj.data.loop_triangles:
        points = [world @ obj.data.vertices[index].co for index in triangle.vertices]
        area_3d = (points[1] - points[0]).cross(points[2] - points[0]).length * 0.5
        if area_3d <= 1e-12:
            continue
        uvs = [uv_layer.data[index].uv for index in triangle.loops]
        area_uv = abs(
            (uvs[1].x - uvs[0].x) * (uvs[2].y - uvs[0].y)
            - (uvs[1].y - uvs[0].y) * (uvs[2].x - uvs[0].x)
        ) * 0.5
        uv_area += area_uv
        surface_area += area_3d
    if surface_area <= 1e-12 or uv_area <= 1e-12:
        raise RuntimeError(f"Cannot measure UV density for {obj.name}")
    return uv_area / surface_area


def transfer_authored_leather_uvs(
    authored_core: bpy.types.Object, completion: bpy.types.Object
) -> dict[str, float | int | str]:
    """Project the source leather UV field onto the fitted completion surface.

    A source-density smart unwrap supplies complete, consistently scaled leather
    coverage on the new outer envelope. The authored panels remain build-time
    references only; their UV coordinates are measured for density but are not
    copied triangle-by-triangle onto the remeshed surface because that produced
    visible patchwork. The exported envelope therefore has one fresh continuous
    smart unwrap scaled to the source leather's UV density.
    """
    source_uv = authored_core.data.uv_layers.active
    if source_uv is None:
        raise RuntimeError("The authored leather core has no active UV layer")
    source_uv.active_render = True

    while completion.data.uv_layers:
        completion.data.uv_layers.remove(completion.data.uv_layers[0])
    destination_uv = completion.data.uv_layers.new(name=source_uv.name)
    completion.data.uv_layers.active = destination_uv
    destination_uv.active_render = True

    bpy.ops.object.select_all(action="DESELECT")
    completion.select_set(True)
    bpy.context.view_layer.objects.active = completion
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.012)
    bpy.ops.object.mode_set(mode="OBJECT")
    destination_uv = completion.data.uv_layers.get(source_uv.name)
    if destination_uv is None:
        raise RuntimeError("Smart projection removed the completion UV layer")

    source_density = uv_surface_density(authored_core, source_uv)
    initial_completion_density = uv_surface_density(completion, destination_uv)
    density_scale = math.sqrt(source_density / initial_completion_density)
    for loop_uv in destination_uv.data:
        loop_uv.uv = (loop_uv.uv - Vector((0.5, 0.5))) * density_scale + Vector(
            (0.5, 0.5)
        )

    # Report the physical separation as provenance and a sanity check.  The
    # distance is intentionally not a pass/fail seam gate because areas such as
    # the faceless hood do not exist in the authored source at all.
    authored_bvh = bvh_for_objects([authored_core])
    distances: list[float] = []
    for vertex in completion.data.vertices:
        nearest = authored_bvh.find_nearest(completion.matrix_world @ vertex.co)
        if nearest is None or nearest[3] is None:
            raise RuntimeError("Could not project a completion vertex onto leather")
        distances.append(float(nearest[3]))
    if not distances:
        raise RuntimeError("Cannot transfer leather UVs to an empty completion")

    return {
        "method": UNDERLAYER_UV_TRANSFER,
        "source_layer": source_uv.name,
        "destination_layer": destination_uv.name,
        "vertex_count": len(distances),
        "source_density": source_density,
        "fill_density_before_transfer": initial_completion_density * density_scale**2,
        "fill_density_scale": density_scale,
        "seam_distance": UNDERLAYER_UV_SEAM_DISTANCE,
        "vertices_within_seam_distance": 0,
        "nearest_distance_min": min(distances),
        "nearest_distance_mean": sum(distances) / len(distances),
        "nearest_distance_max": max(distances),
    }


def authored_leather_fit_shell(
    authored_core: bpy.types.Object,
) -> bpy.types.Object:
    """Create a temporary low-detail fit guide from broad authored panels.

    Broad garment islands preserve the source suit's measured torso, limb, and
    seat silhouette. Narrow cuffs and strap-like islands are excluded because
    voxel-unioning them into the wearer turns detachable bands into permanent
    anatomical ridges. The source object itself remains untouched as provenance
    and supplies the material and UV-density reference.
    """
    fit_shell = authored_core.copy()
    fit_shell.data = authored_core.data.copy()
    fit_shell.name = "__authored_leather_fit_shell"
    fit_shell.data.name = "__authored_leather_fit_shell_mesh"
    bpy.context.scene.collection.objects.link(fit_shell)

    components = connected_polygon_components(fit_shell.data)
    kept_components: list[list[int]] = []
    excluded_components: list[list[int]] = []
    for component in components:
        bounds = polygon_component_bounds(fit_shell, component)
        surface_area = sum(fit_shell.data.polygons[index].area for index in component)
        is_narrow_arm_island = (
            surface_area < 3.0
            and bounds.center[2] > 8.0
            and abs(bounds.center[0] - SUIT_MID_X) > 2.0
        )
        (excluded_components if is_narrow_arm_island else kept_components).append(
            component
        )
    reference_polygon_count = sum(map(len, kept_components))
    excluded_polygon_count = sum(map(len, excluded_components))
    if (
        len(kept_components) != UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT
        or len(excluded_components) != UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT
        or reference_polygon_count != UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT
        or excluded_polygon_count != UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT
    ):
        raise RuntimeError(
            "Authored leather fit-island policy changed: "
            f"kept={len(kept_components)}/{reference_polygon_count}, "
            f"excluded={len(excluded_components)}/{excluded_polygon_count}"
        )
    keep_polygon_indices = {
        polygon_index
        for component in kept_components
        for polygon_index in component
    }
    if not keep_polygon_indices:
        raise RuntimeError("No broad authored leather panels were available for fitting")
    fitted = bmesh.new()
    fitted.from_mesh(fit_shell.data)
    fitted.faces.ensure_lookup_table()
    discard = [
        face for face in fitted.faces if face.index not in keep_polygon_indices
    ]
    if discard:
        bmesh.ops.delete(fitted, geom=discard, context="FACES")
    loose_vertices = [vertex for vertex in fitted.verts if not vertex.link_faces]
    if loose_vertices:
        bmesh.ops.delete(fitted, geom=loose_vertices, context="VERTS")
    bmesh.ops.recalc_face_normals(fitted, faces=fitted.faces[:])
    fitted.to_mesh(fit_shell.data)
    fitted.free()
    fit_shell.data.update()

    bpy.ops.object.select_all(action="DESELECT")
    fit_shell.select_set(True)
    bpy.context.view_layer.objects.active = fit_shell
    backing = fit_shell.modifiers.new("inward_panel_backing", "SOLIDIFY")
    backing.thickness = UNDERLAYER_AUTHORED_BACKING
    backing.offset = -1.0
    backing.use_even_offset = True
    backing.use_rim = True
    bpy.ops.object.modifier_apply(modifier=backing.name)

    # Low-pass the fitting guide before it meets the anatomical envelope. This
    # retains the broad authored silhouette while removing hard panel boundaries
    # that would otherwise read as rectangular bands on the finished body.
    fit_shell.data.remesh_voxel_size = UNDERLAYER_FIT_GUIDE_VOXEL_SIZE
    fit_shell.data.remesh_voxel_adaptivity = 0.0
    bpy.ops.object.voxel_remesh()
    softened = bmesh.new()
    softened.from_mesh(fit_shell.data)
    for _ in range(10):
        bmesh.ops.smooth_vert(
            softened,
            verts=softened.verts[:],
            factor=0.32,
            use_axis_x=True,
            use_axis_y=True,
            use_axis_z=True,
        )
    for _ in range(4):
        bmesh.ops.smooth_laplacian_vert(
            softened,
            verts=softened.verts[:],
            lambda_factor=0.12,
            lambda_border=0.08,
            use_x=True,
            use_y=True,
            use_z=True,
            preserve_volume=True,
        )
    softened.to_mesh(fit_shell.data)
    softened.free()
    fit_shell.data.update()
    return fit_shell


def connected_polygon_components(mesh: bpy.types.Mesh) -> list[list[int]]:
    """Return edge-connected polygon components, largest first."""
    edge_to_polygons: list[list[int]] = [[] for _ in mesh.edges]
    edge_lookup = {tuple(sorted(edge.vertices)): edge.index for edge in mesh.edges}
    for polygon in mesh.polygons:
        for edge_key in polygon.edge_keys:
            edge_to_polygons[edge_lookup[tuple(sorted(edge_key))]].append(polygon.index)

    adjacency: list[set[int]] = [set() for _ in mesh.polygons]
    for attached in edge_to_polygons:
        for polygon_index in attached:
            adjacency[polygon_index].update(attached)
            adjacency[polygon_index].discard(polygon_index)

    unseen = set(range(len(mesh.polygons)))
    components: list[list[int]] = []
    while unseen:
        seed = unseen.pop()
        component = [seed]
        queue = deque([seed])
        while queue:
            current = queue.popleft()
            neighbors = adjacency[current] & unseen
            if neighbors:
                unseen.difference_update(neighbors)
                component.extend(neighbors)
                queue.extend(neighbors)
        components.append(component)
    components.sort(key=len, reverse=True)
    return components


def polygon_component_bounds(
    obj: bpy.types.Object, polygon_indices: Sequence[int]
) -> Bounds:
    vertex_indices = {
        vertex_index
        for polygon_index in polygon_indices
        for vertex_index in obj.data.polygons[polygon_index].vertices
    }
    return bounds_for_points(
        obj.matrix_world @ obj.data.vertices[index].co for index in vertex_indices
    )


def print_inspection(
    objects: Sequence[bpy.types.Object], source: Path, component_min_polygons: int = 20
) -> None:
    overall = scene_world_bounds(objects)
    payload = {
        "source": str(source.resolve()),
        "source_bytes": source.stat().st_size,
        "mesh_count": len(objects),
        "vertex_count": sum(len(obj.data.vertices) for obj in objects),
        "polygon_count": sum(len(obj.data.polygons) for obj in objects),
        "bounds": {
            "minimum": overall.minimum,
            "maximum": overall.maximum,
            "dimensions": overall.dimensions,
            "center": overall.center,
        },
        "images": [
            {
                "name": image.name,
                "size": tuple(image.size),
                "packed_bytes": image.packed_file.size if image.packed_file else 0,
            }
            for image in bpy.data.images
            if tuple(image.size) != (0, 0)
        ],
        "meshes": [],
    }
    for obj in sorted(objects, key=object_material_name):
        obj_bounds = object_world_bounds(obj)
        components = connected_polygon_components(obj.data)
        component_payload = []
        for component_index, polygon_indices in enumerate(components):
            if len(polygon_indices) < component_min_polygons:
                continue
            component_bounds = polygon_component_bounds(obj, polygon_indices)
            component_payload.append(
                {
                    "index": component_index,
                    "polygons": len(polygon_indices),
                    "minimum": component_bounds.minimum,
                    "maximum": component_bounds.maximum,
                    "dimensions": component_bounds.dimensions,
                    "center": component_bounds.center,
                }
            )
        payload["meshes"].append(
            {
                "object": obj.name,
                "material": object_material_name(obj),
                "vertices": len(obj.data.vertices),
                "polygons": len(obj.data.polygons),
                "minimum": obj_bounds.minimum,
                "maximum": obj_bounds.maximum,
                "dimensions": obj_bounds.dimensions,
                "component_count": len(components),
                "components": component_payload,
            }
        )
    print("MARK1_INSPECTION_BEGIN")
    print(json.dumps(payload, indent=2))
    print("MARK1_INSPECTION_END")


def point_camera(camera: bpy.types.Object, target: Vector) -> None:
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()


def stable_id_for_object(obj: bpy.types.Object) -> str:
    return str(obj.get("tnkr_component_id", obj.name.split("__", 1)[0]))


def create_preview(
    objects: Sequence[bpy.types.Object],
    destination: Path,
    explode_factor: float = 0.0,
    texture_mode: bool = False,
    preview_layer: str = "all",
) -> None:
    """Render temporary orthographic reference views for classification QA."""
    destination.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    # Accept the legacy separate-completion ID only when rendering an older GLB
    # for before/after QA. New builds contain one completed static core.
    legacy_completion_id = "structural_underlayer_completion"
    static_ids = {STATIC_CORE_ID, legacy_completion_id}
    object_ids = {stable_id_for_object(obj) for obj in objects}
    semantic_preview = set(PART_BY_ID).issubset(object_ids) and object_ids.issubset(
        set(PART_BY_ID) | static_ids
    )
    scene.display.shading.color_type = (
        "TEXTURE" if texture_mode else "OBJECT" if semantic_preview else "MATERIAL"
    )
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "WORLD"
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100

    if preview_layer != "all" and not semantic_preview:
        raise RuntimeError("Layered previews require the prepared semantic GLB")

    render_objects = list(objects)
    if semantic_preview:
        palette = (
            (0.22, 0.52, 0.86, 1.0),
            (0.92, 0.45, 0.18, 1.0),
            (0.28, 0.72, 0.45, 1.0),
            (0.73, 0.36, 0.78, 1.0),
            (0.90, 0.72, 0.18, 1.0),
            (0.20, 0.72, 0.78, 1.0),
            (0.88, 0.32, 0.43, 1.0),
            (0.56, 0.62, 0.74, 1.0),
        )
        group_colors = {
            group_id: palette[index]
            for index, group_id in enumerate(MACRO_OFFSETS)
        }
        factor = max(0.0, min(1.0, explode_factor))
        for obj in objects:
            component_id = stable_id_for_object(obj)
            if preview_layer == "core":
                obj.hide_render = component_id != STATIC_CORE_ID
            elif preview_layer == "wearer":
                obj.hide_render = component_id != legacy_completion_id
            elif preview_layer == "core-wearer":
                obj.hide_render = component_id not in {
                    STATIC_CORE_ID,
                    legacy_completion_id,
                }
            else:
                obj.hide_render = False
            if component_id == STATIC_CORE_ID:
                obj.color = (0.24, 0.27, 0.30, 1.0)
                continue
            if component_id == legacy_completion_id:
                obj.color = (0.16, 0.11, 0.075, 1.0)
                continue
            spec = PART_BY_ID[component_id]
            obj.color = group_colors[spec.parent_id]
            if factor:
                obj.location += Vector(DETAIL_OFFSETS[component_id]) * factor
        if factor:
            for group_id, offset in MACRO_OFFSETS.items():
                group = bpy.data.objects.get(f"group_{group_id}")
                if group is not None:
                    group.location += Vector(offset) * factor

        render_objects = [obj for obj in objects if not obj.hide_render]
        # Parent-group translations are lazily evaluated; refresh matrices before
        # deriving the auto-fit camera bounds for an exploded render.
        bpy.context.view_layer.update()

    bounds = scene_world_bounds(render_objects)
    target = Vector(bounds.center)
    camera_data = bpy.data.cameras.new("Mark I inspection camera")
    camera_data.type = "ORTHO"
    preview_padding = 1.28 if explode_factor > 0.0 else 1.1
    camera_data.ortho_scale = (
        max(bounds.dimensions[0], bounds.dimensions[2]) * preview_padding
    )
    camera = bpy.data.objects.new("Mark I inspection camera", camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera

    views = {
        "front": Vector((target.x, bounds.minimum[1] - 25.0, target.z)),
        "back": Vector((target.x, bounds.maximum[1] + 25.0, target.z)),
        "left": Vector((bounds.maximum[0] + 25.0, target.y, target.z)),
        "right": Vector((bounds.minimum[0] - 25.0, target.y, target.z)),
        "front-three-quarter": Vector(
            (target.x + 20.0, bounds.minimum[1] - 20.0, target.z + 4.0)
        ),
    }
    for name, position in views.items():
        camera.location = position
        point_camera(camera, target)
        scene.render.filepath = str(destination / f"mark1-{name}.png")
        bpy.ops.render.render(write_still=True)
        print(f"Rendered {scene.render.filepath}")


def wearer_side(x: float) -> str:
    return "left" if x >= SUIT_MID_X else "right"


def classify_polygon(material: str, center: Vector) -> str:
    """Map a source face centroid to one educational Mark I component.

    The source has only material-oriented meshes, so this intentionally combines
    three signals: clean authored material islands, world-space anatomical zones,
    and front/back depth.  Every face receives exactly one component ID.
    """
    x, y, z = center
    relative_x = x - SUIT_MID_X
    abs_x = abs(relative_x)
    side = wearer_side(x)

    # The only two clean semantic material islands in the source.
    if material == "Reactor":
        return "arc_reactor_lens"
    if material == "gas_cylinder":
        return "right_forearm_cylinder_line"
    if material == "glove":
        return f"{side}_armored_glove"

    # Helmet front is split from the shell for coherent forward explosion.  The
    # openings stay holes/subfeatures rather than becoming artificial objects.
    if z >= 12.40 and abs_x <= 1.22:
        if y <= -0.82 and z <= 13.62:
            return "faceplate"
        return "helmet_shell"
    if 11.78 <= z < 12.48 and abs_x <= 1.20 and y > -1.25:
        return "neck_guard_collar"

    # Forearm-specific authored hardware.  The right cylinder and attached pipe
    # network are visually unambiguous; the exact purpose/routing is left neutral.
    if x < -2.35 and 6.15 <= z <= 9.65 and material == "pipe":
        return "right_forearm_cylinder_line"

    # Arms are tested before torso so shoulder and elbow plates at the silhouette
    # are not absorbed by broad chest bands.
    if abs_x >= 1.72 and 10.42 <= z < 12.20:
        return f"{side}_shoulder_pauldron"
    if abs_x >= 2.08 and 9.05 <= z < 10.55:
        return f"{side}_upper_arm_armor_braces"
    if abs_x >= 2.43 and 8.33 <= z < 9.18:
        return f"{side}_elbow_pivot"
    if abs_x >= 2.48 and 6.15 <= z < 8.75:
        if side == "right":
            if material == "pipe":
                return "right_forearm_cylinder_line"
            if x <= -3.12 and y <= -0.42:
                return "right_flamethrower_barrel"
            return "right_forearm_chassis"
        if x >= 3.08 and y <= 0.30:
            return "left_forearm_box_housing"
        return "left_forearm_chassis"

    # Boots are clean vertical bands and remain full footplate subassemblies.
    if z <= 1.42:
        return f"{side}_boot_footplate"

    # Lower legs.  The asymmetrical names reflect the visible prop construction:
    # a right armor/brace assembly and a combined left greave/ankle linkage.
    if z < 4.00:
        if side == "right":
            return "right_lower_leg_armor_brace"
        return "left_shin_greave_ankle_linkage"
    if 4.00 <= z < 5.05 and abs_x >= 0.62:
        return "left_knee_pivot" if side == "left" else "right_knee_pivot_cap"
    if 4.70 <= z < 7.28 and abs_x >= 0.54:
        return f"{side}_thigh_armor"

    # Pelvis bands: two documented central codpiece plates and separate hip pivots.
    if 5.35 <= z < 7.65 and abs_x >= 1.48:
        return f"{side}_hip_plate_linkage"
    if 5.30 <= z < 6.42 and y <= -0.24:
        return "lower_pelvic_plate"
    if 6.42 <= z < 7.38 and y <= -0.20:
        return "upper_pelvic_plate"
    if 6.95 <= z < 8.42:
        return "waist_belt_frame"

    # Explicit strap material plus torso leather/strap faces form one harness
    # subassembly.  Pipes remain allocated by their position below.
    in_torso = 7.65 <= z < 12.25 and abs_x < 2.45
    if material == "strap" or (
        in_torso and material == "first_protection_leather" and y > -1.42
    ):
        return "torso_harness_straps"

    # Rear depth layers: plate/frame first, machinery below, then visible pipework.
    if in_torso and y >= 0.12:
        if material == "pipe":
            return "rear_hoses_cabling_conduits"
        if z >= 10.28:
            return "upper_back_plate_frame"
        return "rear_mechanical_assembly"

    # Annular region around the separately authored reactor lens.  Depth prevents
    # unrelated back-frame faces at the same X/Z position from entering the ring.
    reactor_radius = math.hypot(x - REACTOR_CENTER_X, z - REACTOR_CENTER_Z)
    if reactor_radius <= 0.72 and y <= -1.38:
        return "arc_reactor_mounting_ring"

    # Front torso armor is split along the actual suit midline, then vertically.
    if 10.15 <= z < 12.40 and abs_x < 2.45:
        return f"{side}_upper_chest_plate"
    if 8.85 <= z < 10.30 and abs_x < 2.40:
        return f"{side}_lower_chest_plate"
    if 7.55 <= z < 9.18 and abs_x < 1.72:
        return "central_lower_abdomen_plate"
    if 7.45 <= z < 10.35 and abs_x < 2.55:
        return f"{side}_lower_chest_plate"

    # Edge-zone fallbacks close the small gaps produced by cables and unusually
    # long triangles.  They preserve a strict one-face/one-part partition.
    if z >= 12.0:
        return "helmet_shell"
    if z >= 10.3:
        if abs_x >= 1.65:
            return f"{side}_shoulder_pauldron"
        return f"{side}_upper_chest_plate"
    if z >= 8.4:
        if abs_x >= 2.20:
            return f"{side}_upper_arm_armor_braces"
        if y >= 0.05:
            return (
                "rear_hoses_cabling_conduits"
                if material == "pipe"
                else "rear_mechanical_assembly"
            )
        return f"{side}_lower_chest_plate"
    if z >= 7.15:
        if abs_x >= 2.35:
            return f"{side}_forearm_chassis"
        return "waist_belt_frame"
    if z >= 5.0:
        if abs_x >= 1.35:
            return f"{side}_thigh_armor"
        return "lower_pelvic_plate"
    if z >= 3.85:
        return "left_knee_pivot" if side == "left" else "right_knee_pivot_cap"
    return (
        "right_lower_leg_armor_brace"
        if side == "right"
        else "left_shin_greave_ankle_linkage"
    )


def classify_source_faces(
    objects: Sequence[bpy.types.Object],
) -> dict[bpy.types.Object, dict[str, list[int]]]:
    assignments: dict[bpy.types.Object, dict[str, list[int]]] = {}
    preserve_connected_islands = {
        "Plastic",
        "pipe",
        "second_protection_Iron",
        "metal_box",
        "material",
        "strap",
    }
    for obj in objects:
        by_part: dict[str, list[int]] = {}
        material = object_material_name(obj)
        if material == "first_protection_leather":
            # This is one continuous protective underlayer whose largest islands
            # span both legs, pelvis, torso, and head. Splitting it creates jagged
            # shards; moving it with any single limb would be physically wrong.
            # Keep it intact as a non-selectable static core behind the 40 parts.
            by_part[STATIC_CORE_ID] = list(range(len(obj.data.polygons)))
        elif material in preserve_connected_islands:
            # Authored plates, boxes, braces, pipes, and conduits are coherent
            # physical islands. Classify from all face centroids, then assign the
            # whole island to the majority region so threshold planes cannot
            # create visible triangular tears during the explosion.
            for component in connected_polygon_components(obj.data):
                votes = Counter(
                    classify_polygon(
                        material, obj.matrix_world @ obj.data.polygons[index].center
                    )
                    for index in component
                )
                component_id = votes.most_common(1)[0][0]
                by_part.setdefault(component_id, []).extend(component)
        else:
            for polygon in obj.data.polygons:
                material = (
                    obj.data.materials[polygon.material_index].name
                    if obj.data.materials
                    else "unassigned"
                )
                center = obj.matrix_world @ polygon.center
                component_id = classify_polygon(material, center)
                if component_id not in PART_BY_ID:
                    raise RuntimeError(f"Unknown classified component: {component_id}")
                by_part.setdefault(component_id, []).append(polygon.index)
        assignments[obj] = by_part
    return assignments


def copy_face_subset(
    source: bpy.types.Object, component_id: str, keep_indices: Sequence[int]
) -> bpy.types.Object:
    """Copy selected source faces, preserving UV/custom-data/material slots."""
    mesh = source.data.copy()
    mesh.name = f"{component_id}__{object_material_name(source)}__mesh"
    mesh.transform(source.matrix_world)

    keep = set(keep_indices)
    editable = bmesh.new()
    editable.from_mesh(mesh)
    editable.faces.ensure_lookup_table()
    discard = [face for face in editable.faces if face.index not in keep]
    if discard:
        bmesh.ops.delete(editable, geom=discard, context="FACES")
    loose_vertices = [vertex for vertex in editable.verts if not vertex.link_faces]
    if loose_vertices:
        bmesh.ops.delete(editable, geom=loose_vertices, context="VERTS")
    editable.to_mesh(mesh)
    editable.free()
    mesh.update()

    result = bpy.data.objects.new(
        f"__piece__{component_id}__{object_material_name(source)}", mesh
    )
    bpy.context.scene.collection.objects.link(result)
    return result


def join_component_pieces(
    component_id: str, pieces: Sequence[bpy.types.Object]
) -> bpy.types.Object:
    if not pieces:
        raise RuntimeError(f"Component {component_id!r} received no source faces")
    bpy.ops.object.select_all(action="DESELECT")
    for piece in pieces:
        piece.select_set(True)
    active = pieces[0]
    bpy.context.view_layer.objects.active = active
    if len(pieces) > 1:
        bpy.ops.object.join()
    active.name = (
        STATIC_CORE_OBJECT_NAME
        if component_id == STATIC_CORE_ID
        else f"{component_id}__component"
    )
    active.data.name = f"{component_id}_mesh"
    bpy.context.view_layer.objects.active = active
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    return active


def title_from_id(component_id: str) -> str:
    return component_id.replace("_", " ").title()


def remove_source_hierarchy(keep_objects: set[bpy.types.Object]) -> None:
    for obj in list(bpy.context.scene.objects):
        if obj not in keep_objects:
            bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def source_material(name: str) -> bpy.types.Material:
    """Return one authoritative source material for inferred under-suit infill."""
    material = bpy.data.materials.get(name)
    if material is None:
        raise RuntimeError(f"Required source material is missing: {name}")
    return material


def superellipse_axis(value: float, power: float) -> float:
    return math.copysign(abs(value) ** (2.0 / power), value)


def add_profiled_underlayer_piece(
    name: str,
    rings: Sequence[
        tuple[tuple[float, float, float], float, float]
    ],
    material: bpy.types.Material,
    *,
    sides: int = 16,
    shape_power: float = 2.6,
) -> bpy.types.Object:
    """Build a capped, tapered fabric shell along measured suit landmarks.

    Unlike the previous capsule mannequin, these profiles deliberately use
    flatter, garment-like superellipse sections.  The world-Y axis stays the
    front/back thickness reference while the second radial axis follows the
    bent arm or leg path.
    """
    if len(rings) < 2 or sides < 6:
        raise ValueError("Profiled underlayer pieces need at least two rings and six sides")

    centers = [Vector(center) for center, _, _ in rings]
    vertices: list[tuple[float, float, float]] = []
    for index, (center, side_radius, depth_radius) in enumerate(rings):
        point = Vector(center)
        if index == 0:
            tangent = centers[1] - centers[0]
        elif index == len(rings) - 1:
            tangent = centers[-1] - centers[-2]
        else:
            tangent = centers[index + 1] - centers[index - 1]
        tangent.normalize()

        depth_axis = Vector((0.0, 1.0, 0.0))
        depth_axis -= tangent * depth_axis.dot(tangent)
        if depth_axis.length_squared < 1e-8:
            depth_axis = Vector((0.0, 0.0, 1.0))
            depth_axis -= tangent * depth_axis.dot(tangent)
        depth_axis.normalize()
        side_axis = depth_axis.cross(tangent).normalized()

        for step in range(sides):
            angle = math.tau * step / sides
            side_value = superellipse_axis(math.cos(angle), shape_power)
            depth_value = superellipse_axis(math.sin(angle), shape_power)
            vertex = (
                point
                + side_axis * side_radius * side_value
                + depth_axis * depth_radius * depth_value
            )
            vertices.append(tuple(vertex))

    faces: list[tuple[int, ...]] = []
    for ring_index in range(len(rings) - 1):
        start = ring_index * sides
        next_start = (ring_index + 1) * sides
        for step in range(sides):
            following = (step + 1) % sides
            faces.append(
                (start + step, start + following, next_start + following, next_start + step)
            )
    faces.append(tuple(range(sides - 1, -1, -1)))
    final_start = (len(rings) - 1) * sides
    faces.append(tuple(final_start + step for step in range(sides)))

    mesh = bpy.data.meshes.new(f"__underlayer_piece__{name}_mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(material)
    mesh.update()
    obj = bpy.data.objects.new(f"__underlayer_piece__{name}", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    return obj


def leather_hand_proxy(
    side_name: str,
    source_glove: bpy.types.Object,
    leather: bpy.types.Material,
) -> bpy.types.Object:
    """Derive a watertight leather hand from the model's posed glove silhouette."""
    proxy = source_glove.copy()
    proxy.data = source_glove.data.copy()
    proxy.name = f"__underlayer_piece__{side_name}_source_fitted_hand"
    proxy.data.name = f"{proxy.name}_mesh"
    bpy.context.scene.collection.objects.link(proxy)
    proxy.matrix_world = source_glove.matrix_world.copy()
    proxy.data.materials.clear()
    proxy.data.materials.append(leather)
    for polygon in proxy.data.polygons:
        polygon.material_index = 0

    # Scale around the component's geometry-centered origin, then voxel-remesh
    # the source triangle soup into one closed palm/finger surface.
    for vertex in proxy.data.vertices:
        vertex.co.x *= 0.94
        vertex.co.y *= 0.92
        vertex.co.z *= 0.96
    proxy.data.update()
    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    bpy.context.view_layer.objects.active = proxy
    proxy.data.remesh_voxel_size = 0.035
    proxy.data.remesh_voxel_adaptivity = 0.0
    bpy.ops.object.voxel_remesh()
    proxy.data.update()
    for vertex in proxy.data.vertices:
        vertex.co -= vertex.normal * 0.035
    for polygon in proxy.data.polygons:
        polygon.use_smooth = True
        polygon.material_index = 0
    proxy.data.update()
    return proxy


def full_human_underlayer_pieces(
    leather: bpy.types.Material,
    hand_sources: dict[str, bpy.types.Object],
) -> list[bpy.types.Object]:
    """Create a fitted, overlapping anatomical envelope beneath the source suit.

    The source costume is asymmetric, so the landmarks follow the actual glove,
    boot, and armor centers instead of forcing a perfectly mirrored T-pose.  Each
    profile sits inside the rigid shell and overlaps its neighbors; a later voxel
    union turns the profiles into one uninterrupted human surface.
    """
    pieces: list[bpy.types.Object] = []

    def add(
        name: str,
        rings: Sequence[tuple[tuple[float, float, float], float, float]],
        *,
        sides: int = 18,
        shape_power: float = 2.4,
    ) -> None:
        pieces.append(
            add_profiled_underlayer_piece(
                name,
                rings,
                leather,
                sides=sides,
                shape_power=shape_power,
            )
        )

    # Smooth, featureless head plus neck.  The front remains deliberately blank;
    # center shifts produce a jaw/cranium silhouette without eyes, nose, or mouth.
    add(
        "faceless_head_and_neck",
        (
            ((SUIT_MID_X, -0.06, 11.28), 0.36, 0.34),
            ((SUIT_MID_X, -0.08, 11.62), 0.40, 0.37),
            ((SUIT_MID_X, -0.16, 11.88), 0.48, 0.43),
            ((SUIT_MID_X, -0.20, 12.12), 0.56, 0.50),
            ((SUIT_MID_X, -0.17, 12.48), 0.62, 0.56),
            ((SUIT_MID_X, -0.11, 12.90), 0.64, 0.57),
            ((SUIT_MID_X, -0.07, 13.32), 0.57, 0.53),
            ((SUIT_MID_X, -0.05, 13.64), 0.38, 0.39),
            ((SUIT_MID_X, -0.04, 13.79), 0.14, 0.15),
        ),
        sides=24,
        shape_power=2.25,
    )

    # One broad garment torso continues through the abdomen and pelvis.  Its rear
    # depth deliberately reaches the authored back panels while remaining inside
    # the rear machinery envelope.
    add(
        "torso_abdomen_pelvis",
        (
            ((SUIT_MID_X, -0.16, 11.55), 0.72, 0.58),
            ((SUIT_MID_X, -0.35, 11.28), 1.42, 0.95),
            ((SUIT_MID_X, -0.50, 10.85), 1.55, 1.15),
            ((SUIT_MID_X, -0.50, 10.30), 1.48, 1.15),
            ((SUIT_MID_X, -0.45, 9.65), 1.32, 1.10),
            ((SUIT_MID_X, -0.40, 8.95), 1.18, 1.00),
            ((SUIT_MID_X, -0.35, 8.20), 1.05, 0.90),
            ((SUIT_MID_X, -0.30, 7.45), 1.02, 0.85),
            ((SUIT_MID_X, -0.25, 6.85), 1.12, 0.80),
            ((SUIT_MID_X, -0.25, 6.30), 1.16, 0.75),
            ((SUIT_MID_X, -0.20, 5.78), 0.90, 0.65),
        ),
        sides=24,
        shape_power=2.65,
    )

    # Deltoid bridges close the high sleeve/torso openings that are otherwise
    # visible when the authored shoulder flaps are viewed without armor.
    add(
        "right_shoulder_deltoid",
        (
            ((-1.03, -0.22, 11.56), 0.58, 0.52),
            ((-1.40, -0.28, 11.36), 0.68, 0.60),
            ((-1.72, -0.30, 11.05), 0.62, 0.56),
        ),
        sides=18,
        shape_power=2.25,
    )
    add(
        "left_shoulder_deltoid",
        (
            ((0.83, -0.22, 11.56), 0.58, 0.52),
            ((1.20, -0.28, 11.36), 0.68, 0.60),
            ((1.52, -0.30, 11.05), 0.62, 0.56),
        ),
        sides=18,
        shape_power=2.25,
    )

    # Paired rear volumes replace the visibly hollow buttock area and blend into
    # both the pelvis and upper thighs.
    for side_name, x in (("right", -0.62), ("left", 0.42)):
        add(
            f"{side_name}_buttock",
            (
                ((x, 0.02, 5.30), 0.32, 0.30),
                ((x, 0.08, 5.66), 0.47, 0.36),
                ((x, 0.10, 6.05), 0.56, 0.40),
                ((x, 0.08, 6.40), 0.55, 0.38),
                ((x, 0.02, 6.72), 0.45, 0.32),
            ),
            sides=18,
            shape_power=2.2,
        )

    right_leg = (
        ((-0.78, -0.43, 6.94), 0.62, 0.86),
        ((-0.96, -0.47, 6.38), 0.72, 0.92),
        ((-1.08, -0.52, 5.88), 0.72, 0.95),
        ((-1.22, -0.50, 5.25), 0.66, 0.90),
        ((-1.32, -0.43, 4.66), 0.56, 0.76),
        ((-1.36, -0.36, 4.18), 0.48, 0.68),
        ((-1.39, -0.30, 3.78), 0.53, 0.70),
        ((-1.45, -0.25, 3.18), 0.56, 0.69),
        ((-1.51, -0.18, 2.52), 0.48, 0.59),
        ((-1.58, -0.07, 1.72), 0.38, 0.44),
        ((-1.65, -0.01, 1.02), 0.32, 0.34),
    )
    left_leg = (
        ((0.58, -0.43, 6.94), 0.62, 0.86),
        ((0.76, -0.47, 6.38), 0.72, 0.92),
        ((0.88, -0.52, 5.88), 0.72, 0.95),
        ((1.02, -0.50, 5.25), 0.66, 0.90),
        ((1.12, -0.43, 4.66), 0.56, 0.76),
        ((1.16, -0.36, 4.18), 0.48, 0.68),
        ((1.19, -0.30, 3.78), 0.53, 0.70),
        ((1.25, -0.25, 3.18), 0.56, 0.69),
        ((1.31, -0.18, 2.52), 0.48, 0.59),
        ((1.38, -0.07, 1.72), 0.38, 0.44),
        ((1.45, -0.01, 1.02), 0.32, 0.34),
    )
    add("right_full_thigh_knee_calf", right_leg, sides=20, shape_power=2.35)
    add("left_full_thigh_knee_calf", left_leg, sides=20, shape_power=2.35)

    # Complete work shoes follow the exact source boot centers and run from the
    # ankle through heel, instep, ball, and a softly squared toe box.
    add(
        "right_complete_shoe",
        (
            ((-1.65, 0.18, 0.84), 0.34, 0.36),
            ((-1.70, -0.05, 0.68), 0.40, 0.43),
            ((-1.74, -0.48, 0.55), 0.47, 0.41),
            ((-1.77, -0.96, 0.43), 0.51, 0.34),
            ((-1.78, -1.43, 0.36), 0.50, 0.29),
            ((-1.78, -1.80, 0.34), 0.39, 0.24),
        ),
        sides=20,
        shape_power=3.8,
    )
    add(
        "left_complete_shoe",
        (
            ((1.45, 0.18, 0.84), 0.34, 0.36),
            ((1.50, -0.05, 0.68), 0.40, 0.43),
            ((1.54, -0.48, 0.55), 0.47, 0.41),
            ((1.57, -0.96, 0.43), 0.51, 0.34),
            ((1.58, -1.43, 0.36), 0.50, 0.29),
            ((1.58, -1.80, 0.34), 0.39, 0.24),
        ),
        sides=20,
        shape_power=3.8,
    )

    add(
        "right_full_sleeve",
        (
            ((-1.28, -0.30, 11.18), 0.66, 0.64),
            ((-1.66, -0.31, 10.92), 0.62, 0.60),
            ((-2.05, -0.30, 10.52), 0.55, 0.55),
            ((-2.43, -0.29, 10.08), 0.49, 0.51),
            ((-2.73, -0.28, 9.62), 0.46, 0.48),
            ((-2.97, -0.27, 9.18), 0.42, 0.44),
            ((-3.19, -0.26, 8.72), 0.38, 0.40),
            ((-3.38, -0.25, 8.28), 0.32, 0.34),
            ((-3.47, -0.25, 7.98), 0.26, 0.27),
        ),
        sides=20,
        shape_power=2.35,
    )
    add(
        "left_full_sleeve",
        (
            ((1.08, -0.30, 11.18), 0.66, 0.64),
            ((1.46, -0.31, 10.92), 0.62, 0.60),
            ((1.85, -0.30, 10.52), 0.55, 0.55),
            ((2.23, -0.29, 10.08), 0.49, 0.51),
            ((2.53, -0.28, 9.62), 0.46, 0.48),
            ((2.77, -0.27, 9.18), 0.42, 0.44),
            ((2.99, -0.26, 8.72), 0.38, 0.40),
            ((3.18, -0.25, 8.28), 0.32, 0.34),
            ((3.29, -0.25, 7.98), 0.26, 0.27),
        ),
        sides=20,
        shape_power=2.35,
    )

    right_palm = (
        ((-3.47, -0.25, 8.08), 0.25, 0.23),
        ((-3.57, -0.29, 7.76), 0.34, 0.28),
        ((-3.66, -0.33, 7.39), 0.38, 0.29),
        ((-3.72, -0.36, 7.08), 0.35, 0.25),
    )
    left_palm = (
        ((3.29, -0.25, 8.08), 0.25, 0.23),
        ((3.43, -0.29, 7.76), 0.34, 0.28),
        ((3.55, -0.33, 7.39), 0.38, 0.29),
        ((3.61, -0.36, 7.08), 0.35, 0.25),
    )
    add("right_leather_glove_palm", right_palm, sides=18, shape_power=2.6)
    add("left_leather_glove_palm", left_palm, sides=18, shape_power=2.6)
    # The source glove meshes already encode the suit's exact five-finger pose.
    # Their inset watertight proxies replace generic mitten/finger primitives and
    # merge into the palms and sleeve cuffs during the final envelope union.
    pieces.extend(
        leather_hand_proxy(side_name, hand_sources[side_name], leather)
        for side_name in ("right", "left")
    )
    return pieces


def complete_structural_underlayer(
    static_core: bpy.types.Object,
    source_bvh: BVHTree,
    hand_sources: dict[str, bpy.types.Object],
) -> tuple[int, int, dict[str, float | int | str]]:
    """Replace the fragmented source panels with one complete faceless surface."""
    if len(static_core.data.polygons) != SOURCE_LEATHER_GUIDE_POLYGON_COUNT:
        raise RuntimeError(
            "Structural source core changed before completion: "
            f"{len(static_core.data.polygons)} polygons"
        )
    leather = source_material("first_protection_leather")
    pieces = full_human_underlayer_pieces(leather, hand_sources)
    pieces.append(authored_leather_fit_shell(static_core))

    # Join the anatomical volumes with a broad-panel fit guide, then voxel-union
    # their overlaps. Narrow authored cuffs and straps are excluded so detachable
    # garment hardware cannot become permanent raised ridges in the wearer.
    bpy.ops.object.select_all(action="DESELECT")
    for piece in pieces:
        piece.select_set(True)
    patch = pieces[0]
    bpy.context.view_layer.objects.active = patch
    bpy.ops.object.join()
    patch.name = "__continuous_faceless_underlayer_envelope"
    patch.data.name = "__continuous_faceless_underlayer_envelope_mesh"
    patch.data.remesh_voxel_size = UNDERLAYER_VOXEL_SIZE
    patch.data.remesh_voxel_adaptivity = 0.0
    bpy.ops.object.voxel_remesh()

    smoothed = bmesh.new()
    smoothed.from_mesh(patch.data)
    # Smooth the completed human volume into one rounded garment surface. The
    # narrow source bands are intentionally absent here, so their edges cannot be
    # baked into the shoulders or sleeves.
    for _ in range(4):
        bmesh.ops.smooth_vert(
            smoothed,
            verts=smoothed.verts[:],
            factor=0.28,
            use_axis_x=True,
            use_axis_y=True,
            use_axis_z=True,
        )
    for _ in range(3):
        bmesh.ops.smooth_laplacian_vert(
            smoothed,
            verts=smoothed.verts[:],
            lambda_factor=0.12,
            lambda_border=0.08,
            use_x=True,
            use_y=True,
            use_z=True,
            preserve_volume=True,
        )
    smoothed.to_mesh(patch.data)
    smoothed.free()
    patch.data.update()

    # The voxel surface is intentionally dense enough for fingers and facial
    # curvature, then collapsed to a browser-appropriate triangle budget without
    # changing the silhouette or splitting the envelope.
    decimate = patch.modifiers.new("underlayer_browser_decimate", "DECIMATE")
    decimate.decimate_type = "COLLAPSE"
    decimate.ratio = UNDERLAYER_DECIMATE_RATIO
    decimate.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = patch
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    patch.data.update()

    # Enlarge the single surface by only a hair so it sits reliably beneath the
    # rigid armor without exposing cracks between anatomical primitives.
    outset_closed_surface(patch, UNDERLAYER_OVERLAP_OUTSET)

    envelope_components = connected_polygon_components(patch.data)
    # Voxel remeshing can occasionally leave a degenerate two-triangle speck at
    # a distant source-panel corner.  Strip only microscopic disconnected debris;
    # any component large enough to describe anatomy still fails the gate below.
    if len(envelope_components) > 1 and all(
        len(component) <= 16 for component in envelope_components[1:]
    ):
        discarded_vertices = {
            vertex_index
            for component in envelope_components[1:]
            for polygon_index in component
            for vertex_index in patch.data.polygons[polygon_index].vertices
        }
        cleaned = bmesh.new()
        cleaned.from_mesh(patch.data)
        cleaned.verts.ensure_lookup_table()
        bmesh.ops.delete(
            cleaned,
            geom=[cleaned.verts[index] for index in discarded_vertices],
            context="VERTS",
        )
        cleaned.to_mesh(patch.data)
        cleaned.free()
        patch.data.update()
        envelope_components = connected_polygon_components(patch.data)
    if len(envelope_components) != 1:
        component_report = [
            {
                "polygons": len(component),
                "minimum": polygon_component_bounds(patch, component).minimum,
                "maximum": polygon_component_bounds(patch, component).maximum,
            }
            for component in envelope_components[:8]
        ]
        raise RuntimeError(
            "The inferred human under-suit must be one continuous envelope, "
            f"found {len(envelope_components)} components: {component_report}"
        )
    envelope_bounds = object_world_bounds(patch)
    coverage_failures = {
        "right hand": envelope_bounds.minimum[0] > -3.85,
        "left hand": envelope_bounds.maximum[0] < 3.80,
        "shoe toes": envelope_bounds.minimum[1] > -1.74,
        "buttocks/back": envelope_bounds.maximum[1] < 0.48,
        "shoe soles": envelope_bounds.minimum[2] > 0.18,
        "faceless crown": envelope_bounds.maximum[2] < 13.70,
    }
    missing_regions = [name for name, failed in coverage_failures.items() if failed]
    if missing_regions:
        raise RuntimeError(
            "Full human under-suit envelope missed required regions: "
            + ", ".join(missing_regions)
        )

    abdomen_relax_report = relax_underlayer_abdomen(patch)
    triangulated = bmesh.new()
    triangulated.from_mesh(patch.data)
    bmesh.ops.recalc_face_normals(triangulated, faces=triangulated.faces[:])
    bmesh.ops.triangulate(triangulated, faces=triangulated.faces[:])
    triangulated.to_mesh(patch.data)
    triangulated.free()
    patch.data.update()
    normal_guard_face_count = stabilize_smooth_normals(patch)
    uv_transfer_report = transfer_authored_leather_uvs(static_core, patch)
    uv_transfer_report["normal_guard_face_count"] = normal_guard_face_count
    uv_transfer_report.update(abdomen_relax_report)
    added_polygon_count = len(patch.data.polygons)
    if added_polygon_count <= 0:
        raise RuntimeError("Structural core inferred patches are empty")

    surface_contact_count = wearer_rigid_overlap_count(source_bvh, patch)

    # Reuse the source-core object (and therefore its semantic identity) while
    # replacing its fragmented mesh with the clean envelope. This yields one
    # visible leather surface instead of a joined object containing two layers.
    source_mesh = static_core.data
    envelope_mesh = patch.data
    envelope_world_matrix = patch.matrix_world.copy()
    static_core.data = envelope_mesh
    static_core.matrix_world = envelope_world_matrix
    bpy.data.objects.remove(patch, do_unlink=True)
    if source_mesh.users == 0:
        bpy.data.meshes.remove(source_mesh)
    static_core.name = STATIC_CORE_OBJECT_NAME
    static_core.data.name = f"{STATIC_CORE_ID}_mesh"
    bpy.context.view_layer.objects.active = static_core
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    if len(static_core.data.polygons) != added_polygon_count:
        raise RuntimeError("Replacing the fragmented source core changed envelope arithmetic")
    return added_polygon_count, surface_contact_count, uv_transfer_report


def build_semantic_model(
    objects: Sequence[bpy.types.Object], source: Path, output: Path
) -> dict[str, bpy.types.Object]:
    source_materials = {
        material.name for obj in objects for material in obj.data.materials if material
    }
    if source_materials != EXPECTED_SOURCE_MATERIALS:
        raise RuntimeError(
            "Unexpected source material set; refusing to classify a changed asset. "
            f"Expected {sorted(EXPECTED_SOURCE_MATERIALS)}, got {sorted(source_materials)}"
        )
    prepare_web_textures()

    source_face_count = sum(len(obj.data.polygons) for obj in objects)
    if source_face_count != SOURCE_POLYGON_COUNT:
        raise RuntimeError(
            f"Authoritative source polygon count changed: {source_face_count}"
        )
    rigid_armor_bvh = bvh_for_objects(objects, CORE_EXTENSION_MATERIAL_NAMES)
    assignments = classify_source_faces(objects)
    pieces_by_part: dict[str, list[bpy.types.Object]] = {
        spec.component_id: [] for spec in PART_SPECS
    }
    pieces_by_part[STATIC_CORE_ID] = []
    assigned_face_count = 0
    for source_obj, by_part in assignments.items():
        for component_id, polygon_indices in by_part.items():
            pieces_by_part[component_id].append(
                copy_face_subset(source_obj, component_id, polygon_indices)
            )
            assigned_face_count += len(polygon_indices)

    if assigned_face_count != source_face_count:
        raise RuntimeError(
            f"Face partition lost data: {assigned_face_count} assigned of {source_face_count}"
        )

    parts = {
        spec.component_id: join_component_pieces(
            spec.component_id, pieces_by_part[spec.component_id]
        )
        for spec in PART_SPECS
    }
    static_core = join_component_pieces(
        STATIC_CORE_ID, pieces_by_part[STATIC_CORE_ID]
    )
    all_output_meshes = set(parts.values()) | {static_core}
    if sum(len(obj.data.polygons) for obj in all_output_meshes) != source_face_count:
        raise RuntimeError("Semantic joining changed the source polygon count")

    remove_source_hierarchy(all_output_meshes)
    (
        inferred_polygon_count,
        surface_overlap_count,
        uv_transfer_report,
    ) = complete_structural_underlayer(
        static_core,
        rigid_armor_bvh,
        {
            "right": parts["right_armored_glove"],
            "left": parts["left_armored_glove"],
        },
    )
    completed_core_polygon_count = inferred_polygon_count
    print(
        "STRUCTURAL_CORE_EXTENSION_SURFACE_CONTACTS",
        surface_overlap_count,
        "(rigid armor only; reported for fit QA)",
    )

    root = bpy.data.objects.new("iron_man_mark_1", None)
    bpy.context.scene.collection.objects.link(root)
    root["tnkr_model_id"] = "iron-man-mark-1"
    root["tnkr_source_filename"] = source.name
    root["tnkr_source_bytes"] = source.stat().st_size
    root["tnkr_source_sha256"] = sha256_file(source)
    root["tnkr_component_count"] = len(PART_SPECS)
    root["tnkr_static_core_count"] = 1
    root["tnkr_structural_core_count"] = 1
    root["tnkr_wearer_mesh_count"] = 0
    root["tnkr_underlayer_completion_count"] = 0
    root["tnkr_source_polygon_count"] = source_face_count
    root["tnkr_structural_underlayer_source_polygon_count"] = (
        SOURCE_LEATHER_GUIDE_POLYGON_COUNT
    )
    root["tnkr_inferred_underlayer_polygon_count"] = inferred_polygon_count
    root["tnkr_structural_underlayer_polygon_count"] = completed_core_polygon_count
    root["tnkr_total_polygon_count"] = (
        source_face_count
        - SOURCE_LEATHER_GUIDE_POLYGON_COUNT
        + inferred_polygon_count
    )
    root["tnkr_underlayer_completion_profile"] = UNDERLAYER_PROFILE
    root["tnkr_underlayer_anatomical_regions"] = ",".join(UNDERLAYER_REGIONS)
    root["tnkr_underlayer_faceless"] = True
    root["tnkr_underlayer_continuous_envelope_components"] = 1
    root["tnkr_underlayer_voxel_size"] = UNDERLAYER_VOXEL_SIZE
    root["tnkr_underlayer_decimate_ratio"] = UNDERLAYER_DECIMATE_RATIO
    root["tnkr_underlayer_material"] = "first_protection_leather"
    root["tnkr_underlayer_fit_method"] = UNDERLAYER_FIT_METHOD
    root["tnkr_underlayer_authored_backing"] = UNDERLAYER_AUTHORED_BACKING
    root["tnkr_underlayer_guide_polygon_count"] = (
        SOURCE_LEATHER_GUIDE_POLYGON_COUNT
    )
    root["tnkr_underlayer_fit_guide_voxel_size"] = (
        UNDERLAYER_FIT_GUIDE_VOXEL_SIZE
    )
    root["tnkr_underlayer_fit_reference_island_count"] = (
        UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT
    )
    root["tnkr_underlayer_fit_excluded_island_count"] = (
        UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT
    )
    root["tnkr_underlayer_fit_reference_polygon_count"] = (
        UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT
    )
    root["tnkr_underlayer_fit_excluded_polygon_count"] = (
        UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT
    )
    root["tnkr_underlayer_exported_source_panel_polygon_count"] = (
        UNDERLAYER_EXPORTED_SOURCE_PANEL_POLYGON_COUNT
    )
    root["tnkr_underlayer_visible_surface_count"] = (
        UNDERLAYER_VISIBLE_SURFACE_COUNT
    )
    root["tnkr_underlayer_uv_transfer"] = UNDERLAYER_UV_TRANSFER
    root["tnkr_underlayer_uv_source_layer"] = uv_transfer_report["source_layer"]
    root["tnkr_underlayer_uv_seam_distance"] = UNDERLAYER_UV_SEAM_DISTANCE
    root["tnkr_underlayer_uv_source_density"] = uv_transfer_report[
        "source_density"
    ]
    root["tnkr_underlayer_uv_fill_density"] = uv_transfer_report[
        "fill_density_before_transfer"
    ]
    root["tnkr_underlayer_overlap_outset"] = UNDERLAYER_OVERLAP_OUTSET
    root["tnkr_underlayer_uv_nearest_distance_mean"] = uv_transfer_report[
        "nearest_distance_mean"
    ]
    root["tnkr_underlayer_uv_nearest_distance_max"] = uv_transfer_report[
        "nearest_distance_max"
    ]
    root["tnkr_underlayer_normal_guard_face_count"] = uv_transfer_report[
        "normal_guard_face_count"
    ]
    root["tnkr_underlayer_abdomen_relax_iterations"] = (
        UNDERLAYER_ABDOMEN_RELAX_ITERATIONS
    )
    root["tnkr_underlayer_abdomen_relax_factor"] = UNDERLAYER_ABDOMEN_RELAX_FACTOR
    root["tnkr_underlayer_abdomen_relaxed_vertex_count"] = uv_transfer_report[
        "abdomen_relaxed_vertex_count"
    ]
    root["tnkr_underlayer_abdomen_relax_mean_displacement"] = uv_transfer_report[
        "abdomen_relax_mean_displacement"
    ]
    root["tnkr_underlayer_abdomen_relax_max_displacement"] = uv_transfer_report[
        "abdomen_relax_max_displacement"
    ]
    root["tnkr_core_extension_surface_contact_pairs"] = surface_overlap_count
    root["tnkr_core_extension_contact_scope"] = CORE_EXTENSION_CONTACT_SCOPE
    root["tnkr_core_extension_contact_policy"] = CORE_EXTENSION_CONTACT_POLICY
    root["tnkr_explosion_profile"] = "detail-v5-clearance-isolated"
    root["tnkr_macro_offset_scale"] = MACRO_OFFSET_SCALE
    root["tnkr_detail_offset_scale"] = DETAIL_OFFSET_SCALE
    root["tnkr_detail_override_ids"] = ",".join(DETAIL_OFFSET_OVERRIDES)
    root["tnkr_coordinate_note"] = (
        "tnkr_*_offset uses Blender +X wearer-left/-Y front/+Z up; "
        "tnkr_*_offset_gltf uses glTF/Three +X wearer-left/+Y up/+Z front"
    )
    root["tnkr_texture_source_dimensions"] = [
        SOURCE_TEXTURE_SIZE,
        SOURCE_TEXTURE_SIZE,
    ]
    root["tnkr_texture_web_dimensions"] = [WEB_TEXTURE_SIZE, WEB_TEXTURE_SIZE]
    root["tnkr_texture_derivation"] = "embedded 4K source -> 2K WebP web derivative"
    root["tnkr_texture_mime_type"] = "image/webp"
    root["tnkr_texture_quality"] = WEBP_QUALITY

    group_ids = list(dict.fromkeys(spec.parent_id for spec in PART_SPECS))
    groups: dict[str, bpy.types.Object] = {}
    for group_id in group_ids:
        group = bpy.data.objects.new(f"group_{group_id}", None)
        bpy.context.scene.collection.objects.link(group)
        group.parent = root
        group["tnkr_group_id"] = group_id
        group["tnkr_kind"] = "component_group"
        group["tnkr_macro_offset"] = list(MACRO_OFFSETS[group_id])
        group["tnkr_macro_offset_blender"] = list(MACRO_OFFSETS[group_id])
        group["tnkr_macro_offset_gltf"] = list(
            blender_to_gltf_offset(MACRO_OFFSETS[group_id])
        )
        groups[group_id] = group

    for spec in PART_SPECS:
        obj = parts[spec.component_id]
        world_matrix = obj.matrix_world.copy()
        obj.parent = groups[spec.parent_id]
        obj.matrix_world = world_matrix
        obj["tnkr_component_id"] = spec.component_id
        obj["tnkr_label"] = title_from_id(spec.component_id)
        obj["tnkr_parent_id"] = spec.parent_id
        obj["tnkr_kind"] = "explodable_component"
        obj["tnkr_segmentation_basis"] = spec.segmentation_basis
        obj["tnkr_detail_offset"] = list(DETAIL_OFFSETS[spec.component_id])
        obj["tnkr_detail_offset_blender"] = list(
            DETAIL_OFFSETS[spec.component_id]
        )
        obj["tnkr_detail_offset_gltf"] = list(
            blender_to_gltf_offset(DETAIL_OFFSETS[spec.component_id])
        )

    static_world_matrix = static_core.matrix_world.copy()
    static_core.parent = root
    static_core.matrix_world = static_world_matrix
    static_core["tnkr_kind"] = "static_core"
    static_core["tnkr_component_id"] = STATIC_CORE_ID
    static_core["tnkr_label"] = "Completed Structural Leather Underlayer"
    static_core["tnkr_selectable"] = False
    static_core["tnkr_static_role"] = "source_referenced_single_surface_bodysuit"
    static_core["tnkr_inferred_reconstruction"] = True
    static_core["tnkr_source_polygon_count"] = SOURCE_LEATHER_GUIDE_POLYGON_COUNT
    static_core["tnkr_inferred_polygon_count"] = inferred_polygon_count
    static_core["tnkr_total_polygon_count"] = completed_core_polygon_count
    static_core["tnkr_source_materials"] = ",".join(
        sorted(CORE_EXTENSION_MATERIAL_NAMES)
    )
    static_core["tnkr_construction"] = CORE_EXTENSION_CONSTRUCTION
    static_core["tnkr_completion_profile"] = UNDERLAYER_PROFILE
    static_core["tnkr_anatomical_regions"] = ",".join(UNDERLAYER_REGIONS)
    static_core["tnkr_faceless"] = True
    static_core["tnkr_continuous_envelope_components"] = 1
    static_core["tnkr_voxel_size"] = UNDERLAYER_VOXEL_SIZE
    static_core["tnkr_decimate_ratio"] = UNDERLAYER_DECIMATE_RATIO
    static_core["tnkr_material"] = "first_protection_leather"
    static_core["tnkr_fit_method"] = UNDERLAYER_FIT_METHOD
    static_core["tnkr_authored_backing"] = UNDERLAYER_AUTHORED_BACKING
    static_core["tnkr_guide_polygon_count"] = SOURCE_LEATHER_GUIDE_POLYGON_COUNT
    static_core["tnkr_fit_guide_voxel_size"] = UNDERLAYER_FIT_GUIDE_VOXEL_SIZE
    static_core["tnkr_fit_reference_island_count"] = (
        UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT
    )
    static_core["tnkr_fit_excluded_island_count"] = (
        UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT
    )
    static_core["tnkr_fit_reference_polygon_count"] = (
        UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT
    )
    static_core["tnkr_fit_excluded_polygon_count"] = (
        UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT
    )
    static_core["tnkr_exported_source_panel_polygon_count"] = (
        UNDERLAYER_EXPORTED_SOURCE_PANEL_POLYGON_COUNT
    )
    static_core["tnkr_visible_surface_count"] = UNDERLAYER_VISIBLE_SURFACE_COUNT
    static_core["tnkr_uv_transfer"] = UNDERLAYER_UV_TRANSFER
    static_core["tnkr_uv_source_layer"] = uv_transfer_report["source_layer"]
    static_core["tnkr_uv_seam_distance"] = UNDERLAYER_UV_SEAM_DISTANCE
    static_core["tnkr_overlap_outset"] = UNDERLAYER_OVERLAP_OUTSET
    static_core["tnkr_normal_guard_face_count"] = uv_transfer_report[
        "normal_guard_face_count"
    ]
    static_core["tnkr_abdomen_relax_iterations"] = (
        UNDERLAYER_ABDOMEN_RELAX_ITERATIONS
    )
    static_core["tnkr_abdomen_relax_factor"] = UNDERLAYER_ABDOMEN_RELAX_FACTOR
    static_core["tnkr_abdomen_relaxed_vertex_count"] = uv_transfer_report[
        "abdomen_relaxed_vertex_count"
    ]

    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format="GLB",
        use_selection=False,
        export_extras=True,
        export_yup=True,
        export_apply=False,
        export_image_format="WEBP",
        export_image_quality=WEBP_QUALITY,
        export_image_add_webp=False,
        export_image_webp_fallback=False,
    )
    print(
        f"Exported {len(parts)} semantic components and one completed source-derived "
        f"single-surface leather core ({SOURCE_LEATHER_GUIDE_POLYGON_COUNT} "
        f"source-reference "
        f"triangles replaced by {inferred_polygon_count} envelope triangles) to {output}"
    )
    return parts


def validate_export(output: Path) -> None:
    objects = import_glb(output)
    root = bpy.data.objects.get("iron_man_mark_1")
    if root is None:
        raise RuntimeError("Model root was not preserved")
    static_cores = [
        obj for obj in objects if stable_id_for_object(obj) == STATIC_CORE_ID
    ]
    if len(static_cores) != 1 or static_cores[0].name != STATIC_CORE_OBJECT_NAME:
        raise RuntimeError(
            f"Expected one intact static leather core, found {[obj.name for obj in static_cores]}"
        )
    static_core = static_cores[0]
    legacy_completions = [
        obj
        for obj in objects
        if stable_id_for_object(obj) == "structural_underlayer_completion"
    ]
    if legacy_completions:
        raise RuntimeError(
            "Legacy separate mannequin/completion mesh is still present: "
            f"{[obj.name for obj in legacy_completions]}"
        )
    inferred_polygon_count = root.get("tnkr_inferred_underlayer_polygon_count")
    completed_core_polygon_count = root.get(
        "tnkr_structural_underlayer_polygon_count"
    )
    if not isinstance(inferred_polygon_count, int) or inferred_polygon_count <= 0:
        raise RuntimeError("Inferred structural-core polygon provenance is invalid")
    if completed_core_polygon_count != inferred_polygon_count:
        raise RuntimeError("Completed structural-core polygon arithmetic is invalid")
    if len(static_core.data.polygons) != completed_core_polygon_count:
        raise RuntimeError(
            "Completed structural core changed on round trip: "
            f"{len(static_core.data.polygons)} vs {completed_core_polygon_count}"
        )
    if static_core.get("tnkr_kind") != "static_core" or static_core.get(
        "tnkr_selectable", True
    ):
        raise RuntimeError("Completed structural core is not static/nonselectable")
    expected_core_metadata = {
        "tnkr_static_role": "source_referenced_single_surface_bodysuit",
        "tnkr_inferred_reconstruction": True,
        "tnkr_source_polygon_count": SOURCE_LEATHER_GUIDE_POLYGON_COUNT,
        "tnkr_inferred_polygon_count": inferred_polygon_count,
        "tnkr_total_polygon_count": completed_core_polygon_count,
        "tnkr_source_materials": ",".join(sorted(CORE_EXTENSION_MATERIAL_NAMES)),
        "tnkr_construction": CORE_EXTENSION_CONSTRUCTION,
        "tnkr_completion_profile": UNDERLAYER_PROFILE,
        "tnkr_anatomical_regions": ",".join(UNDERLAYER_REGIONS),
        "tnkr_faceless": True,
        "tnkr_continuous_envelope_components": 1,
        "tnkr_voxel_size": UNDERLAYER_VOXEL_SIZE,
        "tnkr_decimate_ratio": UNDERLAYER_DECIMATE_RATIO,
        "tnkr_material": "first_protection_leather",
        "tnkr_fit_method": UNDERLAYER_FIT_METHOD,
        "tnkr_authored_backing": UNDERLAYER_AUTHORED_BACKING,
        "tnkr_guide_polygon_count": SOURCE_LEATHER_GUIDE_POLYGON_COUNT,
        "tnkr_fit_guide_voxel_size": UNDERLAYER_FIT_GUIDE_VOXEL_SIZE,
        "tnkr_fit_reference_island_count": UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT,
        "tnkr_fit_excluded_island_count": UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT,
        "tnkr_fit_reference_polygon_count": UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT,
        "tnkr_fit_excluded_polygon_count": UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT,
        "tnkr_exported_source_panel_polygon_count": (
            UNDERLAYER_EXPORTED_SOURCE_PANEL_POLYGON_COUNT
        ),
        "tnkr_visible_surface_count": UNDERLAYER_VISIBLE_SURFACE_COUNT,
        "tnkr_uv_transfer": UNDERLAYER_UV_TRANSFER,
        "tnkr_uv_source_layer": root.get("tnkr_underlayer_uv_source_layer"),
        "tnkr_uv_seam_distance": UNDERLAYER_UV_SEAM_DISTANCE,
        "tnkr_overlap_outset": UNDERLAYER_OVERLAP_OUTSET,
        "tnkr_normal_guard_face_count": root.get(
            "tnkr_underlayer_normal_guard_face_count"
        ),
        "tnkr_abdomen_relax_iterations": UNDERLAYER_ABDOMEN_RELAX_ITERATIONS,
        "tnkr_abdomen_relax_factor": UNDERLAYER_ABDOMEN_RELAX_FACTOR,
        "tnkr_abdomen_relaxed_vertex_count": root.get(
            "tnkr_underlayer_abdomen_relaxed_vertex_count"
        ),
    }
    wrong_core_metadata = {
        key: static_core.get(key)
        for key, expected in expected_core_metadata.items()
        if static_core.get(key) != expected
    }
    if wrong_core_metadata:
        raise RuntimeError(
            f"Completed structural-core provenance is incomplete: {wrong_core_metadata}"
        )
    mesh_by_name = {
        stable_id_for_object(obj): obj
        for obj in objects
        if stable_id_for_object(obj) != STATIC_CORE_ID
    }
    expected_names = set(PART_BY_ID)
    actual_names = set(mesh_by_name)
    if actual_names != expected_names:
        raise RuntimeError(
            f"Component names changed on round trip. Missing={sorted(expected_names - actual_names)}, "
            f"extra={sorted(actual_names - expected_names)}"
        )
    bad_prefixes = [
        obj.name
        for component_id, obj in mesh_by_name.items()
        if not obj.name.startswith(f"{component_id}__")
    ]
    if bad_prefixes:
        raise RuntimeError(f"Mesh object names lack stable-ID prefixes: {bad_prefixes}")
    empty_parts = [name for name, obj in mesh_by_name.items() if not obj.data.polygons]
    if empty_parts:
        raise RuntimeError(f"Empty semantic mesh objects: {empty_parts}")

    polygon_count = sum(len(obj.data.polygons) for obj in objects)
    source_component_polygon_count = sum(
        len(obj.data.polygons) for obj in mesh_by_name.values()
    )
    if (
        source_component_polygon_count + SOURCE_LEATHER_GUIDE_POLYGON_COUNT
        != SOURCE_POLYGON_COUNT
    ):
        raise RuntimeError("Source face partition arithmetic changed after round trip")
    expected_polygon_count = (
        SOURCE_POLYGON_COUNT
        - SOURCE_LEATHER_GUIDE_POLYGON_COUNT
        + inferred_polygon_count
    )
    if polygon_count != expected_polygon_count:
        raise RuntimeError(
            f"Expected {expected_polygon_count} polygons after round trip, "
            f"found {polygon_count}"
        )
    bounds = scene_world_bounds(objects)
    expected_dimensions = (9.3808, 4.1959, 13.9493)
    if any(abs(a - b) > 0.02 for a, b in zip(bounds.dimensions, expected_dimensions)):
        raise RuntimeError(
            f"Export dimensions are not sane: {bounds.dimensions}, expected {expected_dimensions}"
        )

    material_names = {
        material.name for obj in objects for material in obj.data.materials if material
    }
    if material_names != EXPECTED_SOURCE_MATERIALS:
        raise RuntimeError(
            f"Material preservation failed: {sorted(material_names)}"
        )
    core_materials = {
        material.name for material in static_core.data.materials if material
    }
    if core_materials != CORE_EXTENSION_MATERIAL_NAMES:
        raise RuntimeError(
            f"Structural-core source materials changed: {sorted(core_materials)}"
        )
    images = [image for image in bpy.data.images if tuple(image.size) != (0, 0)]
    if len(images) != 30 or any(
        tuple(image.size) != (WEB_TEXTURE_SIZE, WEB_TEXTURE_SIZE)
        for image in images
    ):
        raise RuntimeError(
            "2K web texture derivation failed: "
            f"{len(images)} images, sizes={sorted({tuple(image.size) for image in images})}"
        )
    image_formats = {image.file_format for image in images}
    if image_formats != {"WEBP"}:
        raise RuntimeError(f"Expected only embedded WebP textures, got {image_formats}")

    document = glb_json(output)
    image_mime_types = {image.get("mimeType") for image in document.get("images", [])}
    if len(document.get("images", [])) != 30 or image_mime_types != {"image/webp"}:
        raise RuntimeError(
            f"GLB JSON does not contain 30 WebP images: {image_mime_types}"
        )
    if "EXT_texture_webp" not in document.get("extensionsUsed", []):
        raise RuntimeError("GLB does not declare EXT_texture_webp")
    glb_material_names = {
        material.get("name") for material in document.get("materials", [])
    }
    if not CORE_EXTENSION_MATERIAL_NAMES.issubset(glb_material_names):
        raise RuntimeError(
            "Structural-core source materials are missing from GLB JSON: "
            f"{sorted(CORE_EXTENSION_MATERIAL_NAMES - glb_material_names)}"
        )

    non_translation_transforms = [
        obj.name
        for obj in objects
        if any(abs(angle) > 1e-5 for angle in obj.rotation_euler)
        or any(abs(scale - 1.0) > 1e-5 for scale in obj.scale)
    ]
    if non_translation_transforms:
        raise RuntimeError(
            "Mesh nodes are not translation-only compatible: "
            f"{non_translation_transforms}"
        )
    group_names = {f"group_{group_id}" for group_id in MACRO_OFFSETS}
    missing_groups = group_names - {obj.name for obj in bpy.data.objects}
    if missing_groups:
        raise RuntimeError(f"Missing macro explosion groups: {sorted(missing_groups)}")
    bad_group_offsets = [
        group_id
        for group_id, blender_offset in MACRO_OFFSETS.items()
        if list(bpy.data.objects[f"group_{group_id}"].get("tnkr_macro_offset", []))
        != list(blender_offset)
        or list(
            bpy.data.objects[f"group_{group_id}"].get(
                "tnkr_macro_offset_gltf", []
            )
        )
        != list(blender_to_gltf_offset(blender_offset))
    ]
    if bad_group_offsets:
        raise RuntimeError(f"Explosion group offsets changed: {bad_group_offsets}")
    wrong_parents = [
        obj.name
        for component_id, obj in mesh_by_name.items()
        if obj.parent is None
        or obj.parent.name != f"group_{PART_BY_ID[component_id].parent_id}"
    ]
    if wrong_parents:
        raise RuntimeError(f"Component hierarchy changed on round trip: {wrong_parents}")
    bad_detail_offsets = [
        component_id
        for component_id, obj in mesh_by_name.items()
        if list(obj.get("tnkr_detail_offset", []))
        != list(DETAIL_OFFSETS[component_id])
        or list(obj.get("tnkr_detail_offset_gltf", []))
        != list(blender_to_gltf_offset(DETAIL_OFFSETS[component_id]))
    ]
    if bad_detail_offsets:
        raise RuntimeError(f"Component detail offsets changed: {bad_detail_offsets}")
    if static_core.parent is None or static_core.parent.name != "iron_man_mark_1":
        raise RuntimeError("Static leather core is not parented directly to the model root")
    if list(root.get("tnkr_texture_source_dimensions", [])) != [4096, 4096]:
        raise RuntimeError("4K source texture provenance is missing")
    if list(root.get("tnkr_texture_web_dimensions", [])) != [2048, 2048]:
        raise RuntimeError("2K web texture provenance is missing")
    if root.get("tnkr_texture_mime_type") != "image/webp":
        raise RuntimeError("WebP texture provenance is missing")
    expected_root_counts = {
        "tnkr_source_polygon_count": SOURCE_POLYGON_COUNT,
        "tnkr_structural_underlayer_source_polygon_count": (
            SOURCE_LEATHER_GUIDE_POLYGON_COUNT
        ),
        "tnkr_inferred_underlayer_polygon_count": inferred_polygon_count,
        "tnkr_structural_underlayer_polygon_count": completed_core_polygon_count,
        "tnkr_total_polygon_count": expected_polygon_count,
        "tnkr_static_core_count": 1,
        "tnkr_structural_core_count": 1,
        "tnkr_wearer_mesh_count": 0,
        "tnkr_underlayer_completion_count": 0,
    }
    wrong_root_counts = {
        key: root.get(key)
        for key, expected in expected_root_counts.items()
        if root.get(key) != expected
    }
    if wrong_root_counts:
        raise RuntimeError(f"Root geometry provenance changed: {wrong_root_counts}")
    if root.get("tnkr_explosion_profile") != "detail-v5-clearance-isolated":
        raise RuntimeError("Clearance-isolated explosion provenance is missing")
    if abs(root.get("tnkr_macro_offset_scale", -1.0) - MACRO_OFFSET_SCALE) > 1e-6:
        raise RuntimeError("Macro explosion scale provenance is missing")
    if root.get("tnkr_core_extension_contact_scope") != CORE_EXTENSION_CONTACT_SCOPE:
        raise RuntimeError("Core-extension collision scope is missing")
    if root.get("tnkr_core_extension_contact_policy") != CORE_EXTENSION_CONTACT_POLICY:
        raise RuntimeError("Core-extension contact policy is missing")
    expected_underlayer_metadata = {
        "tnkr_underlayer_completion_profile": UNDERLAYER_PROFILE,
        "tnkr_underlayer_anatomical_regions": ",".join(UNDERLAYER_REGIONS),
        "tnkr_underlayer_faceless": True,
        "tnkr_underlayer_continuous_envelope_components": 1,
        "tnkr_underlayer_voxel_size": UNDERLAYER_VOXEL_SIZE,
        "tnkr_underlayer_decimate_ratio": UNDERLAYER_DECIMATE_RATIO,
        "tnkr_underlayer_material": "first_protection_leather",
        "tnkr_underlayer_fit_method": UNDERLAYER_FIT_METHOD,
        "tnkr_underlayer_authored_backing": UNDERLAYER_AUTHORED_BACKING,
        "tnkr_underlayer_guide_polygon_count": SOURCE_LEATHER_GUIDE_POLYGON_COUNT,
        "tnkr_underlayer_fit_guide_voxel_size": UNDERLAYER_FIT_GUIDE_VOXEL_SIZE,
        "tnkr_underlayer_fit_reference_island_count": (
            UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT
        ),
        "tnkr_underlayer_fit_excluded_island_count": (
            UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT
        ),
        "tnkr_underlayer_fit_reference_polygon_count": (
            UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT
        ),
        "tnkr_underlayer_fit_excluded_polygon_count": (
            UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT
        ),
        "tnkr_underlayer_exported_source_panel_polygon_count": (
            UNDERLAYER_EXPORTED_SOURCE_PANEL_POLYGON_COUNT
        ),
        "tnkr_underlayer_visible_surface_count": UNDERLAYER_VISIBLE_SURFACE_COUNT,
        "tnkr_underlayer_uv_transfer": UNDERLAYER_UV_TRANSFER,
        "tnkr_underlayer_uv_seam_distance": UNDERLAYER_UV_SEAM_DISTANCE,
        "tnkr_underlayer_overlap_outset": UNDERLAYER_OVERLAP_OUTSET,
        "tnkr_underlayer_normal_guard_face_count": root.get(
            "tnkr_underlayer_normal_guard_face_count"
        ),
        "tnkr_underlayer_abdomen_relax_iterations": (
            UNDERLAYER_ABDOMEN_RELAX_ITERATIONS
        ),
        "tnkr_underlayer_abdomen_relax_factor": UNDERLAYER_ABDOMEN_RELAX_FACTOR,
        "tnkr_underlayer_abdomen_relaxed_vertex_count": root.get(
            "tnkr_underlayer_abdomen_relaxed_vertex_count"
        ),
    }
    wrong_underlayer_metadata = {
        key: root.get(key)
        for key, expected in expected_underlayer_metadata.items()
        if root.get(key) != expected
    }
    if wrong_underlayer_metadata:
        raise RuntimeError(
            "Full human under-suit provenance is incomplete: "
            f"{wrong_underlayer_metadata}"
        )
    normal_guard_face_count = root.get("tnkr_underlayer_normal_guard_face_count")
    if (
        not isinstance(normal_guard_face_count, int)
        or normal_guard_face_count <= 0
        or normal_guard_face_count > 100
    ):
        raise RuntimeError(
            "Structural-core normal stabilization report is invalid: "
            f"{normal_guard_face_count}"
        )
    relaxed_vertex_count = root.get("tnkr_underlayer_abdomen_relaxed_vertex_count")
    relax_mean = root.get("tnkr_underlayer_abdomen_relax_mean_displacement")
    relax_max = root.get("tnkr_underlayer_abdomen_relax_max_displacement")
    if not isinstance(relaxed_vertex_count, int) or relaxed_vertex_count <= 0:
        raise RuntimeError("Abdomen relaxation did not affect the fitted under-suit")
    if not all(
        isinstance(value, (int, float)) and math.isfinite(value) and value >= 0.0
        for value in (relax_mean, relax_max)
    ):
        raise RuntimeError("Abdomen relaxation displacement report is invalid")
    if relax_mean > 0.05 or relax_max > 0.25:
        raise RuntimeError(
            "Abdomen relaxation changed the fitted silhouette too aggressively: "
            f"mean={relax_mean}, max={relax_max}"
        )
    uv_source_layer = root.get("tnkr_underlayer_uv_source_layer")
    if not isinstance(uv_source_layer, str) or not uv_source_layer:
        raise RuntimeError("Authored leather UV source layer is missing")
    source_uv_density = root.get("tnkr_underlayer_uv_source_density")
    fill_uv_density = root.get("tnkr_underlayer_uv_fill_density")
    if not all(
        isinstance(value, (int, float)) and math.isfinite(value) and value > 0
        for value in (source_uv_density, fill_uv_density)
    ):
        raise RuntimeError("Leather UV density provenance is invalid")
    if abs(float(source_uv_density) - float(fill_uv_density)) > max(
        1e-8, float(source_uv_density) * 1e-5
    ):
        raise RuntimeError(
            "Completion leather texel density no longer matches the authored source"
        )
    rigid_surface_contacts = root.get("tnkr_core_extension_surface_contact_pairs")
    if not isinstance(rigid_surface_contacts, int) or rigid_surface_contacts < 0:
        raise RuntimeError("Core-extension rigid surface-contact report is invalid")
    legacy_root_fields = (
        "tnkr_underlayer_completion_id",
        "tnkr_underlayer_completion_polygon_count",
        "tnkr_wearer_authored_polygon_count",
        "tnkr_added_wearer_polygon_count",
        "tnkr_wearer_rigid_overlap_pairs",
        "tnkr_wearer_surface_overlap_pairs",
    )
    leaked_legacy_fields = [key for key in legacy_root_fields if root.get(key) is not None]
    if leaked_legacy_fields:
        raise RuntimeError(
            f"Legacy separate-mannequin provenance leaked into v5: {leaked_legacy_fields}"
        )
    size_bytes = output.stat().st_size
    if not 5_000_000 <= size_bytes < 55_000_000:
        raise RuntimeError(
            f"Web derivative is not within the expected size envelope: {size_bytes} bytes"
        )

    report = {
        "output": str(output.resolve()),
        "bytes": size_bytes,
        "mesh_count": len(objects),
        "selectable_component_count": len(mesh_by_name),
        "static_core": STATIC_CORE_OBJECT_NAME,
        "polygon_count": polygon_count,
        "source_polygon_count": SOURCE_POLYGON_COUNT,
        "structural_core_source_polygon_count": SOURCE_LEATHER_GUIDE_POLYGON_COUNT,
        "structural_core_inferred_polygon_count": inferred_polygon_count,
        "structural_core_polygon_count": completed_core_polygon_count,
        "core_extension_surface_contact_pairs_rigid_armor": rigid_surface_contacts,
        "core_extension_collision_scope": CORE_EXTENSION_CONTACT_SCOPE,
        "core_extension_contact_policy": CORE_EXTENSION_CONTACT_POLICY,
        "underlayer_completion_profile": UNDERLAYER_PROFILE,
        "underlayer_anatomical_regions": list(UNDERLAYER_REGIONS),
        "underlayer_faceless": True,
        "underlayer_continuous_envelope_components": 1,
        "underlayer_voxel_size": UNDERLAYER_VOXEL_SIZE,
        "underlayer_decimate_ratio": UNDERLAYER_DECIMATE_RATIO,
        "underlayer_material": "first_protection_leather",
        "underlayer_fit_method": UNDERLAYER_FIT_METHOD,
        "underlayer_authored_backing": UNDERLAYER_AUTHORED_BACKING,
        "underlayer_guide_polygon_count": SOURCE_LEATHER_GUIDE_POLYGON_COUNT,
        "underlayer_fit_guide_voxel_size": UNDERLAYER_FIT_GUIDE_VOXEL_SIZE,
        "underlayer_fit_reference_island_count": (
            UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT
        ),
        "underlayer_fit_excluded_island_count": (
            UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT
        ),
        "underlayer_fit_reference_polygon_count": (
            UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT
        ),
        "underlayer_fit_excluded_polygon_count": (
            UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT
        ),
        "underlayer_exported_source_panel_polygon_count": (
            UNDERLAYER_EXPORTED_SOURCE_PANEL_POLYGON_COUNT
        ),
        "underlayer_visible_surface_count": UNDERLAYER_VISIBLE_SURFACE_COUNT,
        "underlayer_uv_transfer": UNDERLAYER_UV_TRANSFER,
        "underlayer_uv_source_layer": root.get("tnkr_underlayer_uv_source_layer"),
        "underlayer_uv_seam_distance": UNDERLAYER_UV_SEAM_DISTANCE,
        "underlayer_uv_source_density": root.get(
            "tnkr_underlayer_uv_source_density"
        ),
        "underlayer_uv_fill_density": root.get(
            "tnkr_underlayer_uv_fill_density"
        ),
        "underlayer_overlap_outset": UNDERLAYER_OVERLAP_OUTSET,
        "underlayer_normal_guard_face_count": root.get(
            "tnkr_underlayer_normal_guard_face_count"
        ),
        "underlayer_abdomen_relax_iterations": (
            UNDERLAYER_ABDOMEN_RELAX_ITERATIONS
        ),
        "underlayer_abdomen_relax_factor": UNDERLAYER_ABDOMEN_RELAX_FACTOR,
        "underlayer_abdomen_relaxed_vertex_count": root.get(
            "tnkr_underlayer_abdomen_relaxed_vertex_count"
        ),
        "underlayer_abdomen_relax_mean_displacement": root.get(
            "tnkr_underlayer_abdomen_relax_mean_displacement"
        ),
        "underlayer_abdomen_relax_max_displacement": root.get(
            "tnkr_underlayer_abdomen_relax_max_displacement"
        ),
        "underlayer_uv_nearest_distance_mean": root.get(
            "tnkr_underlayer_uv_nearest_distance_mean"
        ),
        "underlayer_uv_nearest_distance_max": root.get(
            "tnkr_underlayer_uv_nearest_distance_max"
        ),
        "structural_core_source_materials": sorted(core_materials),
        "component_names": [spec.component_id for spec in PART_SPECS],
        "component_polygons": {
            spec.component_id: len(mesh_by_name[spec.component_id].data.polygons)
            for spec in PART_SPECS
        },
        "dimensions": bounds.dimensions,
        "materials": sorted(material_names),
        "images": len(images),
        "source_image_dimensions": [4096, 4096],
        "web_image_dimensions": [2048, 2048],
        "image_mime_types": sorted(image_mime_types),
        "image_formats_after_round_trip": sorted(image_formats),
        "gltf_extensions_used": document.get("extensionsUsed", []),
        "webp_quality": WEBP_QUALITY,
        "translation_only_mesh_nodes": True,
        "macro_group_count": len(group_names),
        "macro_offset_scale": MACRO_OFFSET_SCALE,
        "staged_detail_offsets": len(DETAIL_OFFSETS),
        "detail_offset_scale": DETAIL_OFFSET_SCALE,
        "detail_offset_overrides": DETAIL_OFFSET_OVERRIDES,
    }
    print("MARK1_VALIDATION_BEGIN")
    print(json.dumps(report, indent=2))
    print("MARK1_VALIDATION_END")


def main() -> None:
    args = parse_args()
    if args.mode == "validate":
        validate_export(args.output)
        return

    objects = import_glb(args.source)
    if args.mode == "inspect":
        print_inspection(objects, args.source, args.component_min_polygons)
        return
    if args.mode == "preview":
        create_preview(
            objects,
            args.preview_dir,
            args.preview_explode,
            args.preview_textures,
            args.preview_layer,
        )
        return
    build_semantic_model(objects, args.source, args.output)
    validate_export(args.output)


if __name__ == "__main__":
    main()
