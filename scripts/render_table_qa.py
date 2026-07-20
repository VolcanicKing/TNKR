#!/usr/bin/env python3
"""Render assembled, underside, and exploded QA views of the prepared table."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prepare_table import SOURCE_COMPONENTS, TEXTILE_NAME, import_glb


def args() -> tuple[Path, Path]:
    values = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    model = Path(values[0]).expanduser().resolve()
    output = Path(values[1]).expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    return model, output


def point_at(obj: bpy.types.Object, target: Vector) -> None:
    obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()


def add_area(name: str, location: tuple[float, float, float], energy: float, size: float, color: tuple[float, float, float]) -> None:
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    data.color = color
    light = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(light)
    light.location = location
    point_at(light, Vector((0.0, 0.0, 0.55)))


def configure_scene() -> bpy.types.Object:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 960
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.world.color = (0.012, 0.012, 0.012)

    camera_data = bpy.data.cameras.new("QA Camera")
    camera_data.lens = 58
    camera = bpy.data.objects.new("QA Camera", camera_data)
    bpy.context.scene.collection.objects.link(camera)
    scene.camera = camera

    add_area("QA Key", (2.8, -3.4, 4.5), 480, 3.0, (1.0, 0.88, 0.72))
    add_area("QA Fill", (-2.5, -0.5, 2.2), 180, 3.8, (0.62, 0.74, 1.0))
    add_area("QA Rim", (0.5, 3.2, 3.0), 320, 2.4, (0.72, 0.84, 1.0))
    return camera


def render(camera: bpy.types.Object, output: Path, name: str, location: tuple[float, float, float], target: tuple[float, float, float], lens: float) -> None:
    camera.location = location
    camera.data.lens = lens
    point_at(camera, Vector(target))
    bpy.context.scene.render.filepath = str(output / f"{name}.png")
    bpy.ops.render.render(write_still=True)


def apply_explosion() -> None:
    direct = {
        "Table_Top": Vector((0.0, 0.0, 1.2)),
        "Table_Leg_1": Vector((0.0, -0.9, -0.2)),
        "Table_Leg_2": Vector((0.0, 0.9, -0.2)),
        "Table_Leg_3": Vector((0.0, 0.9, -0.2)),
        "Table_Leg_4": Vector((0.0, -0.9, -0.2)),
        "Table_Long_Apron_1": Vector((0.85, 0.0, 0.35)),
        "Table_Long_Apron_2": Vector((-0.85, 0.0, 0.35)),
        "Table_Short_Apron_1": Vector((0.0, -0.85, 0.35)),
        "Table_Short_Apron_2": Vector((0.0, 0.85, 0.35)),
    }
    for name in SOURCE_COMPONENTS:
        bpy.data.objects[name].location += direct[name]
    for obj in bpy.context.scene.objects:
        offset = obj.get("tnkr_detail_offset")
        if obj.type == "MESH" and offset is not None and len(offset) == 3:
            obj.location += Vector(offset)


def main() -> None:
    model, output = args()
    import_glb(model)
    textile = bpy.data.objects.get(TEXTILE_NAME)
    if textile:
        textile.hide_render = True
    camera = configure_scene()
    render(camera, output, "assembled", (1.55, -2.2, 1.35), (0.0, 0.0, 0.48), 56)
    render(camera, output, "underside", (0.92, -1.38, 0.42), (0.22, -0.49, 0.70), 62)
    apply_explosion()
    render(camera, output, "exploded", (2.9, -4.1, 2.5), (0.0, 0.0, 0.45), 60)


if __name__ == "__main__":
    main()
