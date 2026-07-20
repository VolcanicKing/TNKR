import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, test } from 'node:test'

import { systems } from '../src/data/systems.js'

const PUBLIC_GLB_PATH = fileURLToPath(
  new URL('../public/models/iron-man-mark-1.glb', import.meta.url)
)
const GLB_PATH = process.env.TNKR_MARK1_GLB || PUBLIC_GLB_PATH
const SOURCE_SHA256 = '7e24890388e12dce0e0c5ce4acf9224370f8d866a7e351bfaa224125c0cb160a'
const MIN_BROWSER_ASSET_BYTES = 5 * 1024 * 1024
const MAX_BROWSER_ASSET_BYTES = 55 * 1024 * 1024
const SOURCE_POLYGON_COUNT = 69071
const SOURCE_LEATHER_GUIDE_POLYGON_COUNT = 2024
const MIN_INFERRED_CORE_POLYGON_COUNT = 5000
const MAX_INFERRED_CORE_POLYGON_COUNT = 50000
const STATIC_CORE_ID = 'structural_leather_underlayer'
const LEGACY_COMPLETION_ID = 'structural_underlayer_completion'
const UNDERLAYER_PROFILE = 'full-faceless-human-regional-panel-fit-v5'
const UNDERLAYER_MATERIAL = 'first_protection_leather'
const UNDERLAYER_FIT_METHOD = 'regional-authored-panels-lowpass-voxel-union-v5'
const UNDERLAYER_AUTHORED_BACKING = 0.20
const UNDERLAYER_FIT_GUIDE_VOXEL_SIZE = 0.16
const UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT = 12
const UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT = 6
const UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT = 1778
const UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT = 246
const UNDERLAYER_EXPORTED_SOURCE_PANEL_POLYGON_COUNT = 0
const UNDERLAYER_VISIBLE_SURFACE_COUNT = 1
const UNDERLAYER_ABDOMEN_RELAX_ITERATIONS = 4
const UNDERLAYER_ABDOMEN_RELAX_FACTOR = 0.16
const UNDERLAYER_UV_TRANSFER = 'source-density-matched-single-envelope-v4'
const UNDERLAYER_UV_SEAM_DISTANCE = 0
const UNDERLAYER_OVERLAP_OUTSET = 0.006
const UNDERLAYER_CONTACT_SCOPE = 'authoritative_rigid_armor_faces_only'
const UV_DENSITY_RELATIVE_TOLERANCE = 1e-9
const POSITION_WELD_TOLERANCE = 1e-4
const MIN_FULL_BODY_COMPONENT_TRIANGLES = 5000
const CAMERA_FOV_DEGREES = 38
const CAMERA_FIT_PADDING = 1.14

const REQUIRED_UNDERLAYER_REGIONS = new Set([
  'faceless_head',
  'neck',
  'torso',
  'pelvis',
  'buttocks',
  'left_full_sleeve',
  'right_full_sleeve',
  'left_hand',
  'right_hand',
  'left_thigh',
  'right_thigh',
  'left_calf',
  'right_calf',
  'left_foot',
  'right_foot'
])

// glTF/Three coordinates: +X wearer-left, +Y up, +Z front.
// These broad probes verify that one connected shell contains meaningful
// surface area in every anatomical region, not merely one extreme vertex.
const FULL_BODY_REGION_PROBES = [
  { id: 'crown', minimum: [-0.85, 13.65, -0.4], maximum: [0.65, 13.85, 0.5], minimumVertices: 20 },
  { id: 'front of faceless hood', minimum: [-0.75, 11.8, 0.45], maximum: [0.55, 13.2, 0.8], minimumVertices: 20 },
  { id: 'rear of faceless hood', minimum: [-0.75, 11.8, -0.55], maximum: [0.55, 13.2, -0.25], minimumVertices: 20 },
  { id: 'torso', minimum: [-1.7, 7, -0.6], maximum: [1.5, 11.5, 1.3], minimumVertices: 200 },
  { id: 'right rear buttock', minimum: [-1.3, 5.2, -0.6], maximum: [-0.05, 6.9, -0.2], minimumVertices: 20 },
  { id: 'left rear buttock', minimum: [-0.05, 5.2, -0.6], maximum: [1.1, 6.9, -0.2], minimumVertices: 20 },
  { id: 'right full arm', minimum: [-4.15, 7.4, -0.55], maximum: [-1, 11.7, 1.05], minimumVertices: 200 },
  { id: 'left full arm', minimum: [0.8, 7.4, -0.55], maximum: [3.95, 11.7, 1.05], minimumVertices: 200 },
  { id: 'right hand', minimum: [-4.4, 6.45, 0], maximum: [-3.85, 8.5, 1.1], minimumVertices: 100 },
  { id: 'left hand', minimum: [3.75, 6.45, 0], maximum: [4.3, 8.5, 1.1], minimumVertices: 100 },
  { id: 'right thigh', minimum: [-2.2, 4.2, -0.6], maximum: [-0.3, 7.2, 1.5], minimumVertices: 200 },
  { id: 'left thigh', minimum: [0.1, 4.2, -0.6], maximum: [2, 7.2, 1.5], minimumVertices: 200 },
  { id: 'right calf', minimum: [-2.2, 0.8, -0.5], maximum: [-0.75, 4.3, 1.2], minimumVertices: 150 },
  { id: 'left calf', minimum: [0.55, 0.8, -0.5], maximum: [2, 4.3, 1.2], minimumVertices: 150 },
  { id: 'right foot', minimum: [-2.4, 0, 0.8], maximum: [-1.1, 1.2, 1.9], minimumVertices: 100 },
  { id: 'left foot', minimum: [0.9, 0, 0.8], maximum: [2.2, 1.2, 1.9], minimumVertices: 100 }
]

const PROJECTION_VIEWPORTS = [
  { id: 'desktop', width: 1080, height: 900, minimumSecondaryGap: 8 },
  { id: 'mobile', width: 390, height: 440, minimumSecondaryGap: 4 }
]

const PROJECTION_VIEWS = new Map([
  ['default', [
    systems.mark1.viewDirection.x,
    systems.mark1.viewDirection.y,
    systems.mark1.viewDirection.z
  ]],
  ['front', [0, 0, 1]],
  ['rear', [0, 0, -1]],
  ['left', [1, 0, 0]],
  ['right', [-1, 0, 0]]
])

const FOCUS_PROJECTION_PAIR = [
  'upper_back_plate_frame',
  'rear_mechanical_assembly'
]

const SECONDARY_PROJECTION_PAIRS = [
  ['rear_mechanical_assembly', 'torso_harness_straps'],
  ['rear_mechanical_assembly', 'rear_hoses_cabling_conduits'],
  ['upper_back_plate_frame', 'rear_hoses_cabling_conduits'],
  ['torso_harness_straps', 'rear_hoses_cabling_conduits'],
  ['right_forearm_cylinder_line', 'right_forearm_chassis'],
  ['right_forearm_cylinder_line', 'right_upper_arm_armor_braces'],
  ['right_flamethrower_barrel', 'right_forearm_chassis'],
  ['left_forearm_box_housing', 'left_forearm_chassis'],
  ['left_elbow_pivot', 'left_forearm_chassis'],
  ['right_hip_plate_linkage', 'right_thigh_armor'],
  ['left_hip_plate_linkage', 'left_thigh_armor']
]

const CATEGORY_TO_GROUP = new Map([
  ['Head', 'head'],
  ['Front Torso', 'torso_front'],
  ['Rear Systems', 'torso_rear'],
  ['Right Arm', 'right_arm'],
  ['Left Arm', 'left_arm'],
  ['Waist & Pelvis', 'waist_pelvis'],
  ['Right Leg', 'right_leg'],
  ['Left Leg', 'left_leg']
])

const V5_MACRO_OFFSETS = new Map([
  ['head', [0, 0, 3.64]],
  ['left_arm', [4.68, 0, 0.325]],
  ['left_leg', [1.625, 0, -3.64]],
  ['right_arm', [-4.68, 0, 0.325]],
  ['right_leg', [-1.625, 0, -3.64]],
  ['torso_front', [0, -3.38, 0.455]],
  ['torso_rear', [0, 3.38, 0.455]],
  ['waist_pelvis', [0, 0, -1.04]]
])

const V5_DETAIL_OVERRIDES = new Map([
  ['neck_guard_collar', [0, 0, 1.8]],
  ['upper_back_plate_frame', [0, 3.5, 4.3]],
  ['rear_mechanical_assembly', [-5.5, -1.8, -2.8]],
  ['rear_hoses_cabling_conduits', [3.8, 2.9, -1.35]],
  ['torso_harness_straps', [-2.1, 2.3, -3.7]],
  ['right_forearm_chassis', [-2.15, 0, -2.1]],
  ['right_flamethrower_barrel', [-4.9, -2.2, -1.5]],
  ['right_forearm_cylinder_line', [-6.95, 3, 3.2]],
  ['left_forearm_chassis', [1.82, 0, -2.82]],
  ['left_forearm_box_housing', [4.2, -2.2, -2.8]],
  ['right_armored_glove', [-1.9, -0.6, -4.8]],
  ['left_armored_glove', [1.9, -0.6, -4.8]],
  ['waist_belt_frame', [0, 3.2, 1.82]],
  ['right_hip_plate_linkage', [-3.1, 0, -1.34]],
  ['left_hip_plate_linkage', [3.1, 0, -1.34]],
  ['right_thigh_armor', [-4, 0, 5.66]],
  ['right_knee_pivot_cap', [-2.4, -0.6, -0.6]],
  ['right_lower_leg_armor_brace', [-2, 0, -3.4]],
  ['right_boot_footplate', [-1.8, -1, -5.3]],
  ['left_thigh_armor', [4, 0, 5.66]],
  ['left_knee_pivot', [2.4, -0.6, -0.6]],
  ['left_shin_greave_ankle_linkage', [2, 0, -3.4]],
  ['left_boot_footplate', [1.8, -1, -5.3]]
])

function parseGlb(path) {
  const bytes = readFileSync(path)

  assert.equal(bytes.toString('ascii', 0, 4), 'glTF', 'GLB magic header is invalid')
  assert.equal(bytes.readUInt32LE(4), 2, 'only glTF 2.0 is supported')
  assert.equal(bytes.readUInt32LE(8), bytes.length, 'declared GLB length must match the file')

  const chunks = []
  let offset = 12
  while (offset < bytes.length) {
    assert.ok(offset + 8 <= bytes.length, 'GLB chunk header is truncated')
    const byteLength = bytes.readUInt32LE(offset)
    const type = bytes.readUInt32LE(offset + 4)
    const dataOffset = offset + 8
    const endOffset = dataOffset + byteLength
    assert.ok(endOffset <= bytes.length, 'GLB chunk data is truncated')
    chunks.push({ byteLength, dataOffset, endOffset, type })
    offset = endOffset
  }

  assert.equal(offset, bytes.length)
  assert.equal(chunks.length, 2)
  assert.equal(chunks[0].type, 0x4e4f534a, 'first GLB chunk must be JSON')
  assert.equal(chunks[1].type, 0x004e4942, 'second GLB chunk must be BIN')

  return {
    bytes,
    document: JSON.parse(bytes.toString(
      'utf8', chunks[0].dataOffset, chunks[0].endOffset
    ).trimEnd()),
    binaryChunk: chunks[1]
  }
}

function assertFiniteVector(vector, label) {
  assert.ok(Array.isArray(vector), `${label} must be an array`)
  assert.equal(vector.length, 3, `${label} must have three axes`)
  assert.ok(vector.every(Number.isFinite), `${label} must contain finite values`)
  assert.ok(vector.some((value) => value !== 0), `${label} must be non-zero`)
}

function assertVectorApproximately(actual, expected, label, tolerance = 1e-6) {
  assert.ok(Array.isArray(actual), `${label} must be an array`)
  assert.equal(actual.length, expected.length, `${label} has the wrong number of axes`)
  actual.forEach((value, axis) => {
    assert.ok(Math.abs(value - expected[axis]) <= tolerance,
      `${label}[${axis}] expected ${expected[axis]}, received ${value}`)
  })
}

function blenderToGltf([x, y, z]) {
  return [x, z, -y]
}

function addVectors(first, second) {
  return first.map((value, axis) => value + second[axis])
}

function subtractVectors(first, second) {
  return first.map((value, axis) => value - second[axis])
}

function scaleVector(vector, factor) {
  return vector.map((value) => value * factor)
}

function dotVectors(first, second) {
  return first.reduce((sum, value, axis) => sum + value * second[axis], 0)
}

function crossVectors(first, second) {
  return [
    first[1] * second[2] - first[2] * second[1],
    first[2] * second[0] - first[0] * second[2],
    first[0] * second[1] - first[1] * second[0]
  ]
}

function normalizeVector(vector) {
  const length = Math.hypot(...vector)
  assert.ok(length > 0, 'cannot normalize a zero-length vector')
  return scaleVector(vector, 1 / length)
}

function vectorDistance(first, second) {
  return Math.hypot(...first.map((value, axis) => value - second[axis]))
}

function triangleCountForMesh(mesh) {
  return mesh.primitives.reduce((sum, primitive) => {
    assert.ok(primitive.mode === undefined || primitive.mode === 4,
      'all primitives must use TRIANGLES mode')
    const elementCount = primitive.indices === undefined
      ? document.accessors[primitive.attributes.POSITION].count
      : document.accessors[primitive.indices].count
    assert.equal(elementCount % 3, 0)
    return sum + (elementCount / 3)
  }, 0)
}

function readWebPDimensions(imageBytes) {
  assert.equal(imageBytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(imageBytes.toString('ascii', 8, 12), 'WEBP')

  let offset = 12
  while (offset + 8 <= imageBytes.length) {
    const type = imageBytes.toString('ascii', offset, offset + 4)
    const chunkLength = imageBytes.readUInt32LE(offset + 4)
    const dataOffset = offset + 8

    if (type === 'VP8X') {
      return {
        width: imageBytes.readUIntLE(dataOffset + 4, 3) + 1,
        height: imageBytes.readUIntLE(dataOffset + 7, 3) + 1
      }
    }
    if (type === 'VP8 ') {
      assert.deepEqual([...imageBytes.subarray(dataOffset + 3, dataOffset + 6)],
        [0x9d, 0x01, 0x2a])
      return {
        width: imageBytes.readUInt16LE(dataOffset + 6) & 0x3fff,
        height: imageBytes.readUInt16LE(dataOffset + 8) & 0x3fff
      }
    }
    if (type === 'VP8L') {
      assert.equal(imageBytes[dataOffset], 0x2f)
      const packed = imageBytes.readUInt32LE(dataOffset + 1)
      return {
        width: (packed & 0x3fff) + 1,
        height: ((packed >> 14) & 0x3fff) + 1
      }
    }
    offset = dataOffset + chunkLength + (chunkLength % 2)
  }

  assert.fail('WebP dimensions were not found')
}

const { bytes, document, binaryChunk } = parseGlb(GLB_PATH)
const scene = document.scenes[document.scene ?? 0]
const rootIndex = scene.nodes[0]
const root = document.nodes[rootIndex]
const nodeEntries = document.nodes.map((node, index) => ({ index, node }))
const parentByChildIndex = new Map()

for (const { index, node } of nodeEntries) {
  for (const childIndex of node.children || []) parentByChildIndex.set(childIndex, index)
}

const componentEntries = nodeEntries.filter(({ node }) =>
  node.extras?.tnkr_kind === 'explodable_component')
const componentById = new Map(componentEntries.map((entry) => [
  entry.node.extras.tnkr_component_id,
  entry
]))
const groupEntries = nodeEntries.filter(({ node }) =>
  node.extras?.tnkr_kind === 'component_group')
const groupById = new Map(groupEntries.map((entry) => [
  entry.node.extras.tnkr_group_id,
  entry
]))

function worldTranslationForNode(index) {
  const result = [0, 0, 0]
  let currentIndex = index
  while (currentIndex !== undefined) {
    const translation = document.nodes[currentIndex].translation || [0, 0, 0]
    for (let axis = 0; axis < 3; axis += 1) result[axis] += translation[axis]
    currentIndex = parentByChildIndex.get(currentIndex)
  }
  return result
}

function boundsForMeshNode(index) {
  const node = document.nodes[index]
  assert.ok(Number.isInteger(node.mesh), `${node.name} must reference a mesh`)
  assert.ok(node.rotation === undefined ||
    node.rotation.every((value, axis) => Math.abs(value - [0, 0, 0, 1][axis]) <= 1e-6),
  `${node.name} must remain rotation-free for translation-only explosion`)
  assert.ok(node.scale === undefined || node.scale.every((value) => Math.abs(value - 1) <= 1e-6),
    `${node.name} must retain unit scale`)

  const translation = worldTranslationForNode(index)
  const minimum = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
  const maximum = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]

  for (const primitive of document.meshes[node.mesh].primitives) {
    const accessor = document.accessors[primitive.attributes.POSITION]
    assert.ok(accessor.min && accessor.max, `${node.name} POSITION accessor needs bounds`)
    for (let axis = 0; axis < 3; axis += 1) {
      minimum[axis] = Math.min(minimum[axis], accessor.min[axis] + translation[axis])
      maximum[axis] = Math.max(maximum[axis], accessor.max[axis] + translation[axis])
    }
  }

  return {
    minimum,
    maximum,
    dimensions: maximum.map((value, axis) => value - minimum[axis]),
    center: maximum.map((value, axis) => (value + minimum[axis]) / 2)
  }
}

function translatedBounds(bounds, vector) {
  return {
    minimum: bounds.minimum.map((value, axis) => value + vector[axis]),
    maximum: bounds.maximum.map((value, axis) => value + vector[axis]),
    dimensions: [...bounds.dimensions],
    center: bounds.center.map((value, axis) => value + vector[axis])
  }
}

function aabbGap(first, second) {
  const axes = first.minimum.map((_, axis) => Math.max(
    0,
    first.minimum[axis] - second.maximum[axis],
    second.minimum[axis] - first.maximum[axis]
  ))
  return { axes, distance: Math.hypot(...axes) }
}

function aabbOverlapVolume(first, second) {
  return first.minimum
    .map((_, axis) => Math.max(
      0,
      Math.min(first.maximum[axis], second.maximum[axis]) -
      Math.max(first.minimum[axis], second.minimum[axis])
    ))
    .reduce((volume, length) => volume * length, 1)
}

function fullExplosionState(componentId) {
  const entry = componentById.get(componentId)
  assert.ok(entry, `${componentId} must exist`)
  const group = groupById.get(entry.node.extras.tnkr_parent_id)
  assert.ok(group, `${componentId} needs its macro group`)

  const macro = group.node.extras.tnkr_macro_offset_gltf
  const detail = entry.node.extras.tnkr_detail_offset_gltf
  assertFiniteVector(macro, `${componentId} macro offset`)
  assertFiniteVector(detail, `${componentId} detail offset`)
  const vector = addVectors(macro, detail)
  const rest = boundsForMeshNode(entry.index)
  return { entry, group, vector, rest, exploded: translatedBounds(rest, vector) }
}

function assertTranslationOnlyNodeChain(index) {
  let currentIndex = index
  while (currentIndex !== undefined) {
    const node = document.nodes[currentIndex]
    assert.equal(node.matrix, undefined,
      `${node.name || currentIndex} must not use a matrix transform`)
    assert.ok(node.rotation === undefined ||
      node.rotation.every((value, axis) => Math.abs(value - [0, 0, 0, 1][axis]) <= 1e-6),
    `${node.name || currentIndex} must remain rotation-free`)
    assert.ok(node.scale === undefined ||
      node.scale.every((value) => Math.abs(value - 1) <= 1e-6),
    `${node.name || currentIndex} must retain unit scale`)
    currentIndex = parentByChildIndex.get(currentIndex)
  }
}

function accessorValues(accessorIndex, label) {
  const accessor = document.accessors[accessorIndex]
  assert.ok(accessor, `${label} accessor must exist`)
  assert.equal(accessor.sparse, undefined, `${label} must not use a sparse accessor`)
  assert.ok(Number.isInteger(accessor.bufferView),
    `${label} accessor must reference a buffer view`)

  const componentCounts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
  const componentReaders = {
    5121: { bytes: 1, read: (offset) => bytes.readUInt8(offset) },
    5123: { bytes: 2, read: (offset) => bytes.readUInt16LE(offset) },
    5125: { bytes: 4, read: (offset) => bytes.readUInt32LE(offset) },
    5126: { bytes: 4, read: (offset) => bytes.readFloatLE(offset) }
  }
  const componentCount = componentCounts[accessor.type]
  const reader = componentReaders[accessor.componentType]
  assert.ok(componentCount, `${label} has unsupported accessor type ${accessor.type}`)
  assert.ok(reader, `${label} has unsupported component type ${accessor.componentType}`)

  const view = document.bufferViews[accessor.bufferView]
  assert.equal(view.buffer, 0, `${label} must use the GLB buffer`)
  const packedByteLength = componentCount * reader.bytes
  const stride = view.byteStride ?? packedByteLength
  assert.ok(stride >= packedByteLength && stride % reader.bytes === 0,
    `${label} byte stride is invalid`)
  const start = binaryChunk.dataOffset + (view.byteOffset ?? 0) +
    (accessor.byteOffset ?? 0)
  const end = start + Math.max(accessor.count - 1, 0) * stride + packedByteLength
  assert.ok(start >= binaryChunk.dataOffset && end <= binaryChunk.endOffset,
    `${label} accessor exceeds the GLB binary chunk`)

  const values = []
  for (let item = 0; item < accessor.count; item += 1) {
    const itemOffset = start + item * stride
    const components = []
    for (let component = 0; component < componentCount; component += 1) {
      components.push(reader.read(itemOffset + component * reader.bytes))
    }
    values.push(componentCount === 1 ? components[0] : components)
  }
  return values
}

function positionVectorsForMeshNode(index) {
  const node = document.nodes[index]
  assert.ok(Number.isInteger(node.mesh), `${node.name} must reference a mesh`)
  assertTranslationOnlyNodeChain(index)

  const translation = worldTranslationForNode(index)
  const vectors = []

  for (const primitive of document.meshes[node.mesh].primitives) {
    const accessor = document.accessors[primitive.attributes.POSITION]
    assert.equal(accessor.componentType, 5126,
      `${node.name} POSITION data must use 32-bit floats`)
    assert.equal(accessor.type, 'VEC3', `${node.name} POSITION data must use VEC3`)
    const positions = accessorValues(
      primitive.attributes.POSITION,
      `${node.name} POSITION`
    )
    vectors.push(...positions.map((position) => addVectors(translation, position)))
  }

  assert.ok(vectors.length > 0, `${node.name} must contain POSITION vertices`)
  return vectors
}

function boundsForPoints(points) {
  assert.ok(points.length > 0, 'point-cloud bounds require at least one point')
  const minimum = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
  const maximum = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]

  for (const point of points) {
    for (let axis = 0; axis < 3; axis += 1) {
      minimum[axis] = Math.min(minimum[axis], point[axis])
      maximum[axis] = Math.max(maximum[axis], point[axis])
    }
  }

  return {
    minimum,
    maximum,
    dimensions: maximum.map((value, axis) => value - minimum[axis]),
    center: maximum.map((value, axis) => (value + minimum[axis]) / 2)
  }
}

function indexedTriangleGeometryForMeshNode(index) {
  const node = document.nodes[index]
  assert.ok(Number.isInteger(node.mesh), `${node.name} must reference a mesh`)
  assertTranslationOnlyNodeChain(index)

  const translation = worldTranslationForNode(index)
  const vertices = []
  const triangles = []

  for (const [primitiveIndex, primitive] of
    document.meshes[node.mesh].primitives.entries()) {
    assert.ok(primitive.mode === undefined || primitive.mode === 4,
      `${node.name} primitive ${primitiveIndex} must use TRIANGLES mode`)
    const positionAccessor = document.accessors[primitive.attributes.POSITION]
    assert.equal(positionAccessor.componentType, 5126,
      `${node.name} primitive ${primitiveIndex} POSITION data must use floats`)
    assert.equal(positionAccessor.type, 'VEC3',
      `${node.name} primitive ${primitiveIndex} POSITION data must use VEC3`)

    const primitiveVertices = accessorValues(
      primitive.attributes.POSITION,
      `${node.name} primitive ${primitiveIndex} POSITION`
    ).map((position) => addVectors(translation, position))
    const baseVertex = vertices.length
    vertices.push(...primitiveVertices)

    const indices = primitive.indices === undefined
      ? primitiveVertices.map((_, vertexIndex) => vertexIndex)
      : accessorValues(
        primitive.indices,
        `${node.name} primitive ${primitiveIndex} indices`
      )
    assert.equal(indices.length % 3, 0,
      `${node.name} primitive ${primitiveIndex} index count must form triangles`)

    for (let item = 0; item < indices.length; item += 3) {
      const triangle = indices.slice(item, item + 3)
      assert.ok(triangle.every((vertexIndex) =>
        Number.isInteger(vertexIndex) &&
        vertexIndex >= 0 && vertexIndex < primitiveVertices.length),
      `${node.name} primitive ${primitiveIndex} has an invalid vertex index`)
      triangles.push(triangle.map((vertexIndex) => baseVertex + vertexIndex))
    }
  }

  assert.ok(vertices.length > 0, `${node.name} must contain vertices`)
  assert.ok(triangles.length > 0, `${node.name} must contain triangles`)
  return { triangles, vertices }
}

function weldedTriangleComponents(geometry, tolerance = POSITION_WELD_TOLERANCE) {
  const weldedIndexByKey = new Map()
  const weldedPositions = []
  const weldedIndexBySourceVertex = geometry.vertices.map((position) => {
    const key = position.map((value) => Math.round(value / tolerance)).join(',')
    let weldedIndex = weldedIndexByKey.get(key)
    if (weldedIndex === undefined) {
      weldedIndex = weldedPositions.length
      weldedIndexByKey.set(key, weldedIndex)
      weldedPositions.push(position)
    }
    return weldedIndex
  })

  const edgeToTriangles = new Map()
  const canonicalTriangleKeys = new Set()
  let duplicateTriangleCount = 0
  const edgesByTriangle = []
  const weldedTriangles = geometry.triangles.map((triangle, triangleIndex) => {
    const welded = triangle.map((vertexIndex) =>
      weldedIndexBySourceVertex[vertexIndex])
    assert.equal(new Set(welded).size, 3,
      `structural core triangle ${triangleIndex} collapses after positional welding`)

    const triangleKey = [...welded].sort((first, second) => first - second).join(':')
    if (canonicalTriangleKeys.has(triangleKey)) duplicateTriangleCount += 1
    canonicalTriangleKeys.add(triangleKey)

    const edgeKeys = []
    for (let edge = 0; edge < 3; edge += 1) {
      const first = welded[edge]
      const second = welded[(edge + 1) % 3]
      const key = first < second ? `${first}:${second}` : `${second}:${first}`
      edgeKeys.push(key)
      const references = edgeToTriangles.get(key) || []
      references.push(triangleIndex)
      edgeToTriangles.set(key, references)
    }
    edgesByTriangle.push(edgeKeys)
    return welded
  })

  const adjacentTriangles = Array.from(
    { length: weldedTriangles.length },
    () => []
  )
  for (const references of edgeToTriangles.values()) {
    for (let index = 1; index < references.length; index += 1) {
      adjacentTriangles[references[0]].push(references[index])
      adjacentTriangles[references[index]].push(references[0])
    }
  }

  const visited = new Uint8Array(weldedTriangles.length)
  const components = []
  for (let seed = 0; seed < weldedTriangles.length; seed += 1) {
    if (visited[seed]) continue
    const stack = [seed]
    const triangleIndices = []
    const vertexIndices = new Set()
    const edgeKeys = new Set()
    visited[seed] = 1

    while (stack.length) {
      const triangleIndex = stack.pop()
      triangleIndices.push(triangleIndex)
      for (const vertexIndex of weldedTriangles[triangleIndex]) {
        vertexIndices.add(vertexIndex)
      }
      for (const edgeKey of edgesByTriangle[triangleIndex]) edgeKeys.add(edgeKey)
      for (const adjacent of adjacentTriangles[triangleIndex]) {
        if (visited[adjacent]) continue
        visited[adjacent] = 1
        stack.push(adjacent)
      }
    }

    const points = [...vertexIndices].map((vertexIndex) =>
      weldedPositions[vertexIndex])
    let boundaryEdgeCount = 0
    let nonManifoldEdgeCount = 0
    for (const edgeKey of edgeKeys) {
      const incidence = edgeToTriangles.get(edgeKey).length
      if (incidence === 1) boundaryEdgeCount += 1
      if (incidence > 2) nonManifoldEdgeCount += 1
    }
    components.push({
      boundaryEdgeCount,
      bounds: boundsForPoints(points),
      edgeCount: edgeKeys.size,
      nonManifoldEdgeCount,
      points,
      triangleCount: triangleIndices.length,
      vertexCount: vertexIndices.size
    })
  }

  return {
    components: components.sort((first, second) =>
      second.triangleCount - first.triangleCount),
    duplicateTriangleCount,
    edgeIncidences: [...edgeToTriangles.values()].map((references) => references.length)
  }
}

function isFullBodyShellComponent(component) {
  const { minimum, maximum } = component.bounds
  return component.triangleCount >= MIN_FULL_BODY_COMPONENT_TRIANGLES &&
    minimum[0] <= -3.85 && maximum[0] >= 3.8 &&
    minimum[1] <= 0.18 && maximum[1] >= 13.7 &&
    minimum[2] <= -0.48 && maximum[2] >= 1.74
}

function pointsInsideRegion(points, region) {
  return points.filter((point) => point.every((value, axis) =>
    value >= region.minimum[axis] && value <= region.maximum[axis]))
}

let cachedStructuralCoreTopology
function structuralCoreTopology() {
  if (cachedStructuralCoreTopology) return cachedStructuralCoreTopology
  const entry = nodeEntries.find(({ node }) =>
    node.extras?.tnkr_component_id === STATIC_CORE_ID)
  assert.ok(entry, 'structural leather underlayer node must exist')
  const geometry = indexedTriangleGeometryForMeshNode(entry.index)
  cachedStructuralCoreTopology = {
    ...weldedTriangleComponents(geometry),
    entry,
    geometry
  }
  return cachedStructuralCoreTopology
}

const explodedPointsByComponentId = new Map()
const fullExplosionModelPoints = []

for (const entry of nodeEntries.filter(({ node }) => Number.isInteger(node.mesh))) {
  let points = positionVectorsForMeshNode(entry.index)
  if (entry.node.extras?.tnkr_kind === 'explodable_component') {
    const componentId = entry.node.extras.tnkr_component_id
    const vector = fullExplosionState(componentId).vector
    points = points.map((point) => addVectors(point, vector))
    explodedPointsByComponentId.set(componentId, points)
  }
  fullExplosionModelPoints.push(...points)
}

const fullExplosionModelBounds = boundsForPoints(fullExplosionModelPoints)

function fittedPerspectiveCamera(directionVector, viewport) {
  const direction = normalizeVector(directionVector)
  const forward = scaleVector(direction, -1)
  const worldUp = [0, 1, 0]
  const referenceUp = Math.abs(dotVectors(forward, worldUp)) > 0.98
    ? [0, 0, 1]
    : worldUp
  const right = normalizeVector(crossVectors(forward, referenceUp))
  const up = normalizeVector(crossVectors(right, forward))
  const tanHalfVertical = Math.tan(CAMERA_FOV_DEGREES * Math.PI / 360)
  const tanHalfHorizontal = tanHalfVertical * viewport.width / viewport.height
  const { center, minimum, maximum } = fullExplosionModelBounds
  let distance = 0.1

  for (const x of [minimum[0], maximum[0]]) {
    for (const y of [minimum[1], maximum[1]]) {
      for (const z of [minimum[2], maximum[2]]) {
        const delta = subtractVectors([x, y, z], center)
        const towardCamera = dotVectors(delta, direction)
        const horizontalDistance = Math.abs(dotVectors(delta, right)) / tanHalfHorizontal
        const verticalDistance = Math.abs(dotVectors(delta, up)) / tanHalfVertical
        distance = Math.max(
          distance,
          towardCamera + horizontalDistance * CAMERA_FIT_PADDING,
          towardCamera + verticalDistance * CAMERA_FIT_PADDING
        )
      }
    }
  }

  return {
    forward,
    position: addVectors(center, scaleVector(direction, distance)),
    right,
    tanHalfHorizontal,
    tanHalfVertical,
    up
  }
}

function projectedPixelRectangle(componentId, camera, viewport) {
  const points = explodedPointsByComponentId.get(componentId)
  assert.ok(points, `${componentId} must have exploded POSITION vertices`)
  const rectangle = {
    minimumX: Number.POSITIVE_INFINITY,
    maximumX: Number.NEGATIVE_INFINITY,
    minimumY: Number.POSITIVE_INFINITY,
    maximumY: Number.NEGATIVE_INFINITY
  }

  for (const point of points) {
    const relative = subtractVectors(point, camera.position)
    const depth = dotVectors(relative, camera.forward)
    assert.ok(depth > 0, `${componentId} projected behind the fitted camera`)
    const normalizedX = dotVectors(relative, camera.right) /
      (depth * camera.tanHalfHorizontal)
    const normalizedY = dotVectors(relative, camera.up) /
      (depth * camera.tanHalfVertical)
    const pixelX = (normalizedX * 0.5 + 0.5) * viewport.width
    const pixelY = (-normalizedY * 0.5 + 0.5) * viewport.height
    rectangle.minimumX = Math.min(rectangle.minimumX, pixelX)
    rectangle.maximumX = Math.max(rectangle.maximumX, pixelX)
    rectangle.minimumY = Math.min(rectangle.minimumY, pixelY)
    rectangle.maximumY = Math.max(rectangle.maximumY, pixelY)
  }

  return rectangle
}

function projectedRectangleClearance(first, second) {
  const horizontalGap = Math.max(
    0,
    first.minimumX - second.maximumX,
    second.minimumX - first.maximumX
  )
  const verticalGap = Math.max(
    0,
    first.minimumY - second.maximumY,
    second.minimumY - first.maximumY
  )
  const horizontalOverlap = Math.max(
    0,
    Math.min(first.maximumX, second.maximumX) -
      Math.max(first.minimumX, second.minimumX)
  )
  const verticalOverlap = Math.max(
    0,
    Math.min(first.maximumY, second.maximumY) -
      Math.max(first.minimumY, second.minimumY)
  )

  return {
    distance: Math.hypot(horizontalGap, verticalGap),
    horizontalGap,
    intersectionArea: horizontalOverlap * verticalOverlap,
    verticalGap
  }
}

function projectionClearanceForPair(pair, camera, viewport) {
  return projectedRectangleClearance(
    projectedPixelRectangle(pair[0], camera, viewport),
    projectedPixelRectangle(pair[1], camera, viewport)
  )
}

function forEachPair(ids, callback) {
  for (let first = 0; first < ids.length; first += 1) {
    for (let second = first + 1; second < ids.length; second += 1) {
      callback(ids[first], ids[second])
    }
  }
}

describe('generated Mark I full-human GLB structure', () => {
  test('is a browser-sized derivative of the authoritative high-resolution source', () => {
    assert.ok(bytes.length >= MIN_BROWSER_ASSET_BYTES,
      `Mark I GLB is only ${(bytes.length / 1024 / 1024).toFixed(1)} MiB`)
    assert.ok(bytes.length <= MAX_BROWSER_ASSET_BYTES,
      `Mark I GLB is ${(bytes.length / 1024 / 1024).toFixed(1)} MiB; expected at most 55 MiB`)
    assert.equal(root.name, 'iron_man_mark_1')
    assert.equal(root.extras.tnkr_model_id, 'iron-man-mark-1')
    assert.equal(root.extras.tnkr_source_filename, 'iron_man_-_mark_1.glb')
    assert.equal(root.extras.tnkr_source_bytes, 118290552)
    assert.equal(root.extras.tnkr_source_sha256, SOURCE_SHA256)
    assert.equal(root.extras.tnkr_component_count, 40)
    assert.equal(root.extras.tnkr_source_polygon_count, SOURCE_POLYGON_COUNT)
  })

  test('contains eight macro groups, 40 semantic parts, and one completed structural core', () => {
    assert.equal(scene.nodes.length, 1)
    assert.equal(groupEntries.length, 8)
    assert.equal(componentEntries.length, 40)
    assert.deepEqual(new Set(groupById.keys()), new Set(V5_MACRO_OFFSETS.keys()))

    const staticCores = nodeEntries.filter(({ node }) => node.extras?.tnkr_kind === 'static_core')
    assert.equal(staticCores.length, 1)
    assert.equal(staticCores[0].node.name, `${STATIC_CORE_ID}__static`)
    assert.equal(staticCores[0].node.extras.tnkr_component_id, STATIC_CORE_ID)
    assert.equal(staticCores[0].node.extras.tnkr_selectable, false)
    assert.ok(root.children.includes(staticCores[0].index))

    assert.equal(nodeEntries.some(({ node }) => node.extras?.tnkr_kind === 'static_wearer'), false)
    assert.equal(nodeEntries.some(({ node }) => node.extras?.tnkr_component_id === 'wearer_envelope'), false)
    assert.equal(nodeEntries.some(({ node }) =>
      node.extras?.tnkr_component_id === LEGACY_COMPLETION_ID), false)
    assert.equal(nodeEntries.some(({ node }) =>
      /(mannequin|wearer_envelope|structural_underlayer_completion)/i.test(
        `${node.name || ''} ${node.extras?.tnkr_component_id || ''}`
      )), false)
    assert.equal(document.materials.some(({ name }) =>
      /(skin|flesh|mannequin|wearer_dark_matte)/i.test(name || '')), false)
    assert.equal(root.extras.tnkr_static_core_count, 1)
    assert.equal(root.extras.tnkr_structural_core_count, 1)
    assert.equal(root.extras.tnkr_wearer_mesh_count, 0)
    assert.equal(root.extras.tnkr_underlayer_completion_count, 0)

    const forbiddenLegacyFields = [
      'tnkr_underlayer_completion_id',
      'tnkr_underlayer_completion_polygon_count',
      'tnkr_wearer_authored_polygon_count',
      'tnkr_added_wearer_polygon_count',
      'tnkr_wearer_rigid_overlap_pairs',
      'tnkr_wearer_surface_overlap_pairs'
    ]
    for (const field of forbiddenLegacyFields) assert.equal(root.extras[field], undefined)
  })

  test('matches every configured component to one semantic mesh in its intended group', () => {
    assert.equal(componentById.size, 40)
    assert.deepEqual(new Set(componentById.keys()),
      new Set(systems.mark1.parts.map(({ id }) => id)))

    for (const part of systems.mark1.parts) {
      const entry = componentById.get(part.id)
      const expectedGroupId = CATEGORY_TO_GROUP.get(part.category)
      const group = groupById.get(expectedGroupId)

      assert.equal(entry.node.name, `${part.id}__component`)
      assert.equal(entry.node.extras.tnkr_parent_id, expectedGroupId)
      assert.ok(group.node.children.includes(entry.index))
      assert.ok(typeof entry.node.extras.tnkr_segmentation_basis === 'string')
      assertFiniteVector(entry.node.extras.tnkr_detail_offset,
        `${part.id}.tnkr_detail_offset`)
      assertVectorApproximately(entry.node.extras.tnkr_detail_offset,
        entry.node.extras.tnkr_detail_offset_blender, `${part.id} Blender offset`)
      assertVectorApproximately(entry.node.extras.tnkr_detail_offset_gltf,
        blenderToGltf(entry.node.extras.tnkr_detail_offset_blender), `${part.id} glTF offset`)
      assert.ok(Number.isInteger(entry.node.mesh))
    }
  })

  test('has no mesh-bearing nodes outside the 40 components and sole structural core', () => {
    const meshNodes = document.nodes.filter(({ mesh }) => Number.isInteger(mesh))
    assert.equal(meshNodes.length, 41)
    assert.equal(document.meshes.length, 41)
    assert.ok(meshNodes.every(({ extras }) =>
      ['explodable_component', 'static_core'].includes(extras?.tnkr_kind)))
    assert.deepEqual(meshNodes.map(({ mesh }) => mesh).sort((a, b) => a - b),
      Array.from({ length: 41 }, (_, index) => index))
  })

  test('records one complete faceless leather envelope on the source core', () => {
    const core = nodeEntries.find(({ node }) =>
      node.extras?.tnkr_component_id === STATIC_CORE_ID)
    assert.ok(core)
    assert.equal(core.node.extras.tnkr_kind, 'static_core')
    assert.equal(core.node.extras.tnkr_selectable, false)
    assert.equal(core.node.extras.tnkr_static_role,
      'source_referenced_single_surface_bodysuit')
    assert.equal(core.node.extras.tnkr_inferred_reconstruction, true)
    assert.equal(core.node.extras.tnkr_source_materials, UNDERLAYER_MATERIAL)
    assert.equal(root.extras.tnkr_underlayer_completion_profile, UNDERLAYER_PROFILE)
    assert.equal(core.node.extras.tnkr_completion_profile, UNDERLAYER_PROFILE)
    assert.equal(root.extras.tnkr_underlayer_material, UNDERLAYER_MATERIAL)
    assert.equal(core.node.extras.tnkr_material, UNDERLAYER_MATERIAL)
    assert.equal(root.extras.tnkr_underlayer_fit_method, UNDERLAYER_FIT_METHOD)
    assert.equal(core.node.extras.tnkr_fit_method, UNDERLAYER_FIT_METHOD)
    assert.equal(root.extras.tnkr_underlayer_authored_backing,
      UNDERLAYER_AUTHORED_BACKING)
    assert.equal(core.node.extras.tnkr_authored_backing,
      UNDERLAYER_AUTHORED_BACKING)
    assert.equal(root.extras.tnkr_underlayer_guide_polygon_count,
      SOURCE_LEATHER_GUIDE_POLYGON_COUNT)
    assert.equal(core.node.extras.tnkr_guide_polygon_count,
      SOURCE_LEATHER_GUIDE_POLYGON_COUNT)
    assert.equal(root.extras.tnkr_underlayer_fit_guide_voxel_size,
      UNDERLAYER_FIT_GUIDE_VOXEL_SIZE)
    assert.equal(core.node.extras.tnkr_fit_guide_voxel_size,
      UNDERLAYER_FIT_GUIDE_VOXEL_SIZE)
    assert.equal(root.extras.tnkr_underlayer_fit_reference_island_count,
      UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT)
    assert.equal(core.node.extras.tnkr_fit_reference_island_count,
      UNDERLAYER_FIT_REFERENCE_ISLAND_COUNT)
    assert.equal(root.extras.tnkr_underlayer_fit_excluded_island_count,
      UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT)
    assert.equal(core.node.extras.tnkr_fit_excluded_island_count,
      UNDERLAYER_FIT_EXCLUDED_ISLAND_COUNT)
    assert.equal(root.extras.tnkr_underlayer_fit_reference_polygon_count,
      UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT)
    assert.equal(core.node.extras.tnkr_fit_reference_polygon_count,
      UNDERLAYER_FIT_REFERENCE_POLYGON_COUNT)
    assert.equal(root.extras.tnkr_underlayer_fit_excluded_polygon_count,
      UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT)
    assert.equal(core.node.extras.tnkr_fit_excluded_polygon_count,
      UNDERLAYER_FIT_EXCLUDED_POLYGON_COUNT)
    assert.equal(root.extras.tnkr_underlayer_exported_source_panel_polygon_count,
      UNDERLAYER_EXPORTED_SOURCE_PANEL_POLYGON_COUNT)
    assert.equal(core.node.extras.tnkr_exported_source_panel_polygon_count,
      UNDERLAYER_EXPORTED_SOURCE_PANEL_POLYGON_COUNT)
    assert.equal(root.extras.tnkr_underlayer_visible_surface_count,
      UNDERLAYER_VISIBLE_SURFACE_COUNT)
    assert.equal(core.node.extras.tnkr_visible_surface_count,
      UNDERLAYER_VISIBLE_SURFACE_COUNT)
    assert.equal(root.extras.tnkr_core_extension_contact_scope,
      UNDERLAYER_CONTACT_SCOPE)
    assert.match(root.extras.tnkr_core_extension_contact_policy,
      /excluding the flexible leather guide/)
    assert.ok(Number.isInteger(root.extras.tnkr_core_extension_surface_contact_pairs))
    assert.ok(root.extras.tnkr_core_extension_surface_contact_pairs >= 0)
    assert.ok(Number.isInteger(root.extras.tnkr_underlayer_normal_guard_face_count))
    assert.ok(root.extras.tnkr_underlayer_normal_guard_face_count > 0)
    assert.ok(root.extras.tnkr_underlayer_normal_guard_face_count <= 100)
    assert.equal(core.node.extras.tnkr_normal_guard_face_count,
      root.extras.tnkr_underlayer_normal_guard_face_count)
    assert.equal(root.extras.tnkr_underlayer_abdomen_relax_iterations,
      UNDERLAYER_ABDOMEN_RELAX_ITERATIONS)
    assert.equal(core.node.extras.tnkr_abdomen_relax_iterations,
      UNDERLAYER_ABDOMEN_RELAX_ITERATIONS)
    assert.equal(root.extras.tnkr_underlayer_abdomen_relax_factor,
      UNDERLAYER_ABDOMEN_RELAX_FACTOR)
    assert.equal(core.node.extras.tnkr_abdomen_relax_factor,
      UNDERLAYER_ABDOMEN_RELAX_FACTOR)
    assert.ok(Number.isInteger(
      root.extras.tnkr_underlayer_abdomen_relaxed_vertex_count))
    assert.ok(root.extras.tnkr_underlayer_abdomen_relaxed_vertex_count > 0)
    assert.equal(core.node.extras.tnkr_abdomen_relaxed_vertex_count,
      root.extras.tnkr_underlayer_abdomen_relaxed_vertex_count)
    assert.ok(root.extras.tnkr_underlayer_abdomen_relax_mean_displacement >= 0)
    assert.ok(root.extras.tnkr_underlayer_abdomen_relax_mean_displacement <= 0.05)
    assert.ok(root.extras.tnkr_underlayer_abdomen_relax_max_displacement >= 0)
    assert.ok(root.extras.tnkr_underlayer_abdomen_relax_max_displacement <= 0.25)
    assert.equal(root.extras.tnkr_underlayer_uv_transfer, UNDERLAYER_UV_TRANSFER)
    assert.equal(core.node.extras.tnkr_uv_transfer, UNDERLAYER_UV_TRANSFER)
    assert.equal(root.extras.tnkr_underlayer_uv_seam_distance,
      UNDERLAYER_UV_SEAM_DISTANCE)
    assert.equal(core.node.extras.tnkr_uv_seam_distance,
      UNDERLAYER_UV_SEAM_DISTANCE)
    assert.equal(root.extras.tnkr_underlayer_overlap_outset,
      UNDERLAYER_OVERLAP_OUTSET)
    assert.equal(core.node.extras.tnkr_overlap_outset, UNDERLAYER_OVERLAP_OUTSET)

    const uvSourceLayer = root.extras.tnkr_underlayer_uv_source_layer
    assert.equal(typeof uvSourceLayer, 'string')
    assert.ok(uvSourceLayer.trim().length > 0,
      'authored UV source layer must be named')
    assert.equal(core.node.extras.tnkr_uv_source_layer, uvSourceLayer)

    const sourceUvDensity = root.extras.tnkr_underlayer_uv_source_density
    const fillUvDensity = root.extras.tnkr_underlayer_uv_fill_density
    assert.ok(Number.isFinite(sourceUvDensity) && sourceUvDensity > 0,
      'authored source UV density must be finite and positive')
    assert.ok(Number.isFinite(fillUvDensity) && fillUvDensity > 0,
      'generated fill UV density must be finite and positive')
    const uvDensityTolerance = Math.max(
      Number.EPSILON,
      Math.max(sourceUvDensity, fillUvDensity) * UV_DENSITY_RELATIVE_TOLERANCE
    )
    assert.ok(Math.abs(sourceUvDensity - fillUvDensity) <= uvDensityTolerance,
      `source/fill UV densities differ: ${sourceUvDensity} vs ${fillUvDensity}`)

    assert.equal(root.extras.tnkr_underlayer_faceless, true)
    assert.equal(core.node.extras.tnkr_faceless, true)
    assert.equal(root.extras.tnkr_underlayer_continuous_envelope_components, 1)
    assert.equal(core.node.extras.tnkr_continuous_envelope_components, 1)
    assert.match(core.node.extras.tnkr_construction, /one continuous faceless human envelope/)
    assert.match(core.node.extras.tnkr_construction, /both full sleeves and hands/)
    assert.match(core.node.extras.tnkr_construction, /both thighs and calves/)
    assert.match(core.node.extras.tnkr_construction, /both full shoe-shaped feet/)

    const rootRegions = new Set(
      root.extras.tnkr_underlayer_anatomical_regions.split(',')
    )
    const coreRegions = new Set(core.node.extras.tnkr_anatomical_regions.split(','))
    assert.deepEqual(rootRegions, REQUIRED_UNDERLAYER_REGIONS)
    assert.deepEqual(coreRegions, REQUIRED_UNDERLAYER_REGIONS)
    assert.ok(Number.isFinite(root.extras.tnkr_underlayer_voxel_size))
    assert.ok(root.extras.tnkr_underlayer_voxel_size > 0 &&
      root.extras.tnkr_underlayer_voxel_size <= 0.15)
    assert.equal(core.node.extras.tnkr_voxel_size,
      root.extras.tnkr_underlayer_voxel_size)
    assert.ok(Number.isFinite(root.extras.tnkr_underlayer_decimate_ratio))
    assert.ok(root.extras.tnkr_underlayer_decimate_ratio > 0 &&
      root.extras.tnkr_underlayer_decimate_ratio <= 1)
    assert.equal(core.node.extras.tnkr_decimate_ratio,
      root.extras.tnkr_underlayer_decimate_ratio)

    const mesh = document.meshes[core.node.mesh]
    assert.equal(mesh.primitives.length, 1,
      'the continuous leather under-suit must export as one material primitive')
    assert.ok(mesh.primitives.every(({ material }) =>
      document.materials[material].name === UNDERLAYER_MATERIAL))
    mesh.primitives.forEach((primitive, primitiveIndex) => {
      const uvAccessorIndex = primitive.attributes?.TEXCOORD_0
      assert.ok(Number.isInteger(uvAccessorIndex),
        `structural core primitive ${primitiveIndex} must carry TEXCOORD_0`)
      const uvAccessor = document.accessors[uvAccessorIndex]
      const positionAccessor = document.accessors[primitive.attributes.POSITION]
      const normalAccessorIndex = primitive.attributes?.NORMAL
      assert.ok(Number.isInteger(normalAccessorIndex),
        `structural core primitive ${primitiveIndex} must carry vertex normals`)
      const normalAccessor = document.accessors[normalAccessorIndex]
      assert.equal(uvAccessor.type, 'VEC2')
      assert.equal(uvAccessor.componentType, 5126)
      assert.equal(uvAccessor.count, positionAccessor.count,
        `structural core primitive ${primitiveIndex} UV/position counts differ`)
      assert.equal(normalAccessor.type, 'VEC3')
      assert.equal(normalAccessor.componentType, 5126)
      assert.equal(normalAccessor.count, positionAccessor.count,
        `structural core primitive ${primitiveIndex} normal/position counts differ`)
      const positions = accessorValues(
        primitive.attributes.POSITION, 'structural core positions')
      const normals = accessorValues(normalAccessorIndex, 'structural core normals')
      for (const [normalIndex, normal] of normals.entries()) {
        const length = Math.hypot(...normal)
        assert.ok(normal.every(Number.isFinite),
          `structural core normal ${normalIndex} is non-finite`)
        assert.ok(Math.abs(length - 1) <= 1e-4,
          `structural core normal ${normalIndex} has length ${length}`)
      }
      const indices = primitive.indices === undefined
        ? positions.map((_, vertexIndex) => vertexIndex)
        : accessorValues(
          primitive.indices, 'structural core indices')
      for (let item = 0; item < indices.length; item += 3) {
        const triangle = indices.slice(item, item + 3)
        const firstEdge = subtractVectors(
          positions[triangle[1]], positions[triangle[0]])
        const secondEdge = subtractVectors(
          positions[triangle[2]], positions[triangle[0]])
        const geometricNormal = crossVectors(firstEdge, secondEdge)
        const geometricLength = Math.hypot(...geometricNormal)
        assert.ok(geometricLength > 1e-10,
          `structural core triangle ${item / 3} is degenerate`)
        const averagedNormal = triangle.reduce(
          (sum, vertexIndex) => addVectors(sum, normals[vertexIndex]),
          [0, 0, 0]
        )
        const agreement = dotVectors(geometricNormal, averagedNormal) /
          (geometricLength * Math.hypot(...averagedNormal))
        assert.ok(agreement >= -1e-5,
          `structural core triangle ${item / 3} smooth normal points inward (${agreement})`)
      }
      const extraUvSets = Object.keys(primitive.attributes)
        .filter((attribute) => /^TEXCOORD_[1-9]\d*$/.test(attribute))
      assert.deepEqual(extraUvSets, [],
        `structural core primitive ${primitiveIndex} carries unused UV sets`)
    })
  })

  test('replaces the fragmented leather guide with one generated surface', () => {
    const core = nodeEntries.find(({ node }) =>
      node.extras?.tnkr_component_id === STATIC_CORE_ID)
    const sourceComponentTriangles = componentEntries.reduce((sum, { node }) =>
      sum + triangleCountForMesh(document.meshes[node.mesh]), 0)
    const coreTriangles = triangleCountForMesh(document.meshes[core.node.mesh])
    const sourceGuideTriangles = root.extras.tnkr_structural_underlayer_source_polygon_count
    const inferredCoreTriangles = root.extras.tnkr_inferred_underlayer_polygon_count
    const recordedCoreTriangles = root.extras.tnkr_structural_underlayer_polygon_count

    assert.equal(sourceGuideTriangles, SOURCE_LEATHER_GUIDE_POLYGON_COUNT)
    assert.ok(Number.isInteger(inferredCoreTriangles))
    assert.ok(inferredCoreTriangles >= MIN_INFERRED_CORE_POLYGON_COUNT,
      `inferred underlayer has only ${inferredCoreTriangles} triangles`)
    assert.ok(inferredCoreTriangles <= MAX_INFERRED_CORE_POLYGON_COUNT,
      `inferred underlayer has ${inferredCoreTriangles} triangles; browser budget exceeded`)
    assert.ok(Number.isInteger(recordedCoreTriangles))
    assert.equal(sourceComponentTriangles + sourceGuideTriangles, SOURCE_POLYGON_COUNT)
    assert.equal(recordedCoreTriangles, inferredCoreTriangles)
    assert.equal(coreTriangles, recordedCoreTriangles)
    assert.equal(core.node.extras.tnkr_source_polygon_count, sourceGuideTriangles)
    assert.equal(core.node.extras.tnkr_inferred_polygon_count, inferredCoreTriangles)
    assert.equal(core.node.extras.tnkr_total_polygon_count, recordedCoreTriangles)
    assert.equal(root.extras.tnkr_total_polygon_count,
      SOURCE_POLYGON_COUNT - sourceGuideTriangles + inferredCoreTriangles)
    assert.equal(sourceComponentTriangles + coreTriangles,
      root.extras.tnkr_total_polygon_count)
  })

  test('contains exactly one closed, connected, anatomically complete human shell', () => {
    const { components, duplicateTriangleCount, edgeIncidences } =
      structuralCoreTopology()
    assert.equal(components.length, 1,
      `expected exactly one leather surface; component summaries=${JSON.stringify(
        components.slice(0, 12).map((component) => ({
          boundaryEdges: component.boundaryEdgeCount,
          bounds: component.bounds,
          triangles: component.triangleCount
        }))
      )}`)

    const shell = components[0]
    const inferredTriangles = root.extras.tnkr_inferred_underlayer_polygon_count
    assert.ok(isFullBodyShellComponent(shell),
      'the sole structural-core component must span the complete human under-suit')
    assert.equal(shell.triangleCount, inferredTriangles,
      `full-body shell contains ${shell.triangleCount} of ${inferredTriangles} inferred triangles`)
    assert.equal(duplicateTriangleCount, 0,
      'the welded leather surface contains duplicate triangles')
    assert.ok(edgeIncidences.every((incidence) => incidence === 2),
      'every welded edge in the closed leather surface must have incidence two')
    assert.equal(shell.boundaryEdgeCount, 0,
      `full-body shell has ${shell.boundaryEdgeCount} open boundary edges`)
    assert.equal(shell.nonManifoldEdgeCount, 0,
      `full-body shell has ${shell.nonManifoldEdgeCount} non-manifold edges`)
    assert.ok(shell.bounds.dimensions[0] <= 9,
      `full-body shell is implausibly wide: ${shell.bounds.dimensions[0]}`)
    assert.ok(shell.bounds.dimensions[1] <= 14.2,
      `full-body shell is implausibly tall: ${shell.bounds.dimensions[1]}`)
    assert.ok(shell.bounds.dimensions[2] <= 3,
      `full-body shell is implausibly deep: ${shell.bounds.dimensions[2]}`)

    for (const region of FULL_BODY_REGION_PROBES) {
      const occupiedVertices = pointsInsideRegion(shell.points, region)
      assert.ok(occupiedVertices.length >= region.minimumVertices,
        `${region.id} has ${occupiedVertices.length} welded shell vertices; ` +
        `expected at least ${region.minimumVertices}`)
    }
  })
})

describe('Mark I v5 explosion provenance and clearance', () => {
  test('records the v5 profile and exact 1.3× macro offsets', () => {
    assert.equal(root.extras.tnkr_explosion_profile, 'detail-v5-clearance-isolated')
    assert.equal(root.extras.tnkr_macro_offset_scale, 1.3)
    assert.equal(root.extras.tnkr_detail_offset_scale, 2.8)

    for (const [groupId, expectedBlender] of V5_MACRO_OFFSETS) {
      const group = groupById.get(groupId)
      assert.equal(group.node.name, `group_${groupId}`)
      assertVectorApproximately(group.node.extras.tnkr_macro_offset,
        expectedBlender, `${groupId} macro offset`)
      assertVectorApproximately(group.node.extras.tnkr_macro_offset_blender,
        expectedBlender, `${groupId} Blender macro offset`)
      assertVectorApproximately(group.node.extras.tnkr_macro_offset_gltf,
        blenderToGltf(expectedBlender), `${groupId} glTF macro offset`)
    }
  })

  test('records every targeted v5 detail override exactly', () => {
    assert.deepEqual(new Set(root.extras.tnkr_detail_override_ids.split(',')),
      new Set(V5_DETAIL_OVERRIDES.keys()))

    for (const [componentId, expectedBlender] of V5_DETAIL_OVERRIDES) {
      const entry = componentById.get(componentId)
      assertVectorApproximately(entry.node.extras.tnkr_detail_offset_blender,
        expectedBlender, `${componentId} v5 detail offset`)
      assertVectorApproximately(entry.node.extras.tnkr_detail_offset_gltf,
        blenderToGltf(expectedBlender), `${componentId} v5 glTF detail offset`)
    }
  })

  test('applies each component macro plus detail vector at full explosion', () => {
    for (const { node } of componentEntries) {
      const componentId = node.extras.tnkr_component_id
      const state = fullExplosionState(componentId)
      const expectedVector = addVectors(
        state.group.node.extras.tnkr_macro_offset_gltf,
        state.entry.node.extras.tnkr_detail_offset_gltf
      )
      assertVectorApproximately(state.vector, expectedVector,
        `${componentId} full explosion vector`)
      assertVectorApproximately(state.exploded.center,
        addVectors(state.rest.center, expectedVector),
        `${componentId} exploded center`)
    }
  })

  test('gives every exploded mesh its own non-overlapping 3D envelope', () => {
    const explodedBounds = new Map(componentEntries.map(({ node }) => {
      const componentId = node.extras.tnkr_component_id
      return [componentId, fullExplosionState(componentId).exploded]
    }))
    const core = nodeEntries.find(({ node }) =>
      node.extras?.tnkr_component_id === STATIC_CORE_ID)
    explodedBounds.set(STATIC_CORE_ID,
      boundsForPoints(positionVectorsForMeshNode(core.index)))

    const overlaps = []
    forEachPair([...explodedBounds.keys()], (firstId, secondId) => {
      const volume = aabbOverlapVolume(
        explodedBounds.get(firstId), explodedBounds.get(secondId))
      if (volume > 1e-9) overlaps.push({ firstId, secondId, volume })
    })

    assert.deepEqual(overlaps, [],
      `full explosion retains overlapping object envelopes: ${JSON.stringify(overlaps)}`)
  })

  test('keeps the full exploded assembly within its 30 × 18 × 30 Blender-space envelope', () => {
    const dimensionsInBlenderAxisOrder = [
      fullExplosionModelBounds.dimensions[0],
      fullExplosionModelBounds.dimensions[2],
      fullExplosionModelBounds.dimensions[1]
    ]
    const maximumDimensions = [30, 18, 30]

    dimensionsInBlenderAxisOrder.forEach((dimension, axis) => {
      assert.ok(dimension <= maximumDimensions[axis],
        `exploded bounds axis ${axis} is ${dimension.toFixed(3)}; ` +
        `expected at most ${maximumDimensions[axis]}`)
    })
  })

  test('screen-isolates the upper-back frame from the rear mechanical assembly', () => {
    for (const viewport of PROJECTION_VIEWPORTS) {
      for (const [viewId, direction] of PROJECTION_VIEWS) {
        const camera = fittedPerspectiveCamera(direction, viewport)
        const clearance = projectionClearanceForPair(
          FOCUS_PROJECTION_PAIR,
          camera,
          viewport
        )
        const label = `${FOCUS_PROJECTION_PAIR.join(' ↔ ')} at ` +
          `${viewId}/${viewport.id}`

        assert.equal(clearance.intersectionArea, 0,
          `${label} projected rectangles must not intersect`)
        assert.ok(clearance.distance >= 8,
          `${label} has ${clearance.distance.toFixed(2)}px clearance; expected at least 8px`)
      }
    }
  })

  test('screen-isolates every audited secondary pair across canonical views', () => {
    for (const viewport of PROJECTION_VIEWPORTS) {
      for (const [viewId, direction] of PROJECTION_VIEWS) {
        const camera = fittedPerspectiveCamera(direction, viewport)
        for (const pair of SECONDARY_PROJECTION_PAIRS) {
          const clearance = projectionClearanceForPair(pair, camera, viewport)
          const label = `${pair.join(' ↔ ')} at ${viewId}/${viewport.id}`

          assert.equal(clearance.intersectionArea, 0,
            `${label} projected rectangles must not intersect`)
          assert.ok(clearance.distance >= viewport.minimumSecondaryGap,
            `${label} has ${clearance.distance.toFixed(2)}px clearance; expected at least ` +
            `${viewport.minimumSecondaryGap}px`)
        }
      }
    }
  })

  test('materially clears the layered rear systems', () => {
    const upper = fullExplosionState('upper_back_plate_frame')
    const mechanical = fullExplosionState('rear_mechanical_assembly')
    const hoses = fullExplosionState('rear_hoses_cabling_conduits')

    const restUpperMechanicalOverlap = aabbOverlapVolume(upper.rest, mechanical.rest)
    const explodedUpperMechanicalOverlap = aabbOverlapVolume(upper.exploded, mechanical.exploded)
    assert.ok(restUpperMechanicalOverlap > 20)
    assert.ok(explodedUpperMechanicalOverlap < restUpperMechanicalOverlap * 0.001)
    assert.ok(vectorDistance(upper.exploded.center, mechanical.exploded.center) > 5)
    assert.ok(aabbGap(upper.exploded, hoses.exploded).distance > 2)
    assert.ok(aabbGap(mechanical.exploded, hoses.exploded).distance > 3.5)
  })

  test('fully clears both forearm component stacks', () => {
    const forearmSets = [
      [
        'right_forearm_chassis',
        'right_flamethrower_barrel',
        'right_forearm_cylinder_line',
        'right_armored_glove'
      ],
      [
        'left_forearm_chassis',
        'left_forearm_box_housing',
        'left_armored_glove'
      ]
    ]

    for (const ids of forearmSets) {
      forEachPair(ids, (firstId, secondId) => {
        const first = fullExplosionState(firstId)
        const second = fullExplosionState(secondId)
        assert.ok(aabbOverlapVolume(first.rest, second.rest) > 0,
          `${firstId} and ${secondId} should begin as an assembled stack`)
        assert.equal(aabbOverlapVolume(first.exploded, second.exploded), 0,
          `${firstId} and ${secondId} must not overlap when exploded`)
        assert.ok(aabbGap(first.exploded, second.exploded).distance > 0.45,
          `${firstId} and ${secondId} need visible clearance`)
      })
    }
  })

  test('orders each thigh, knee, lower-leg, and boot layer with clear air gaps', () => {
    const legSequences = [
      [
        'right_thigh_armor',
        'right_knee_pivot_cap',
        'right_lower_leg_armor_brace',
        'right_boot_footplate'
      ],
      [
        'left_thigh_armor',
        'left_knee_pivot',
        'left_shin_greave_ankle_linkage',
        'left_boot_footplate'
      ]
    ]

    for (const ids of legSequences) {
      for (let index = 0; index < ids.length - 1; index += 1) {
        const upper = fullExplosionState(ids[index])
        const lower = fullExplosionState(ids[index + 1])
        assert.ok(upper.exploded.center[1] - lower.exploded.center[1] > 3.5,
          `${ids[index]} must remain above ${ids[index + 1]}`)
        assert.equal(aabbOverlapVolume(upper.exploded, lower.exploded), 0)
        assert.ok(aabbGap(upper.exploded, lower.exploded).distance > 1,
          `${ids[index]} and ${ids[index + 1]} need a visible air gap`)
      }
    }
  })
})

describe('generated Mark I v5 texture contract', () => {
  test('declares only the required embedded WebP texture extension', () => {
    assert.deepEqual(document.extensionsUsed, ['EXT_texture_webp'])
    assert.deepEqual(document.extensionsRequired, ['EXT_texture_webp'])
    assert.equal(document.images.length, 30)
    assert.equal(document.textures.length, 31)

    for (const image of document.images) {
      assert.equal(image.mimeType, 'image/webp')
      assert.equal(image.uri, undefined)
      assert.ok(Number.isInteger(image.bufferView))
    }
    for (const texture of document.textures) {
      assert.ok(Number.isInteger(texture.extensions?.EXT_texture_webp?.source))
      assert.equal(texture.source, undefined)
    }
  })

  test('records 4K provenance while shipping real 2K WebP derivatives', () => {
    assert.deepEqual(root.extras.tnkr_texture_source_dimensions, [4096, 4096])
    assert.deepEqual(root.extras.tnkr_texture_web_dimensions, [2048, 2048])
    assert.equal(root.extras.tnkr_texture_mime_type, 'image/webp')
    assert.equal(root.extras.tnkr_texture_quality, 94)
    assert.match(root.extras.tnkr_texture_derivation, /4K source -> 2K WebP/)

    for (const [index, image] of document.images.entries()) {
      const view = document.bufferViews[image.bufferView]
      assert.equal(view.buffer, 0)
      const start = binaryChunk.dataOffset + (view.byteOffset ?? 0)
      const imageBytes = bytes.subarray(start, start + view.byteLength)
      assert.deepEqual(readWebPDimensions(imageBytes), { width: 2048, height: 2048 },
        `image ${index} must be a 2048 x 2048 web derivative`)
    }
  })
})
