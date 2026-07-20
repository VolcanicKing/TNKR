import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, test } from 'node:test'

import { systems } from '../src/data/systems.js'

const GLB_PATH = fileURLToPath(new URL('../public/models/table.glb', import.meta.url))
const OUTPUT_BYTES = 6406496
const OUTPUT_SHA256 = '8ad3f625f019a1f27cf9f77f758c59b0b672ca0af8a45a198fae104f76f4a30a'
const SOURCE_BYTES = 6204168
const SOURCE_SHA256 = 'abaa18f06b83db9115e1c1b2c329db01880f01acf949f4e2876a6eb827a4cbc7'

const COMPONENT_COUNTS = new Map([
  ['table-top', 1],
  ['legs', 4],
  ['long-aprons', 2],
  ['short-aprons', 2],
  ['leg-apron-brackets', 8],
  ['bracket-screws', 32],
  ['tabletop-fasteners', 6],
  ['tabletop-fastener-screws', 12]
])

const COMPONENT_TRIANGLES = new Map([
  ['table-top', 12],
  ['legs', 48],
  ['long-aprons', 24],
  ['short-aprons', 24],
  ['leg-apron-brackets', 7744],
  ['bracket-screws', 11136],
  ['tabletop-fasteners', 2304],
  ['tabletop-fastener-screws', 4176]
])

const GENERATED_NAME_RANGES = new Map([
  ['leg-apron-brackets', ['Table_Leg_Apron_Bracket_', 8]],
  ['bracket-screws', ['Table_Bracket_Screw_', 32]],
  ['tabletop-fasteners', ['Table_Figure_Eight_Fastener_', 6]],
  ['tabletop-fastener-screws', ['Table_Figure_Eight_Screw_', 12]]
])

function parseGlb(path) {
  const bytes = readFileSync(path)

  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  assert.equal(bytes.readUInt32LE(4), 2)
  assert.equal(bytes.readUInt32LE(8), bytes.length)

  const chunks = []
  let offset = 12
  while (offset < bytes.length) {
    assert.ok(offset + 8 <= bytes.length, 'GLB chunk header is truncated')
    const byteLength = bytes.readUInt32LE(offset)
    const type = bytes.readUInt32LE(offset + 4)
    const dataOffset = offset + 8
    const endOffset = dataOffset + byteLength
    assert.ok(endOffset <= bytes.length, 'GLB chunk is truncated')
    chunks.push({ byteLength, dataOffset, endOffset, type })
    offset = endOffset
  }

  assert.equal(offset, bytes.length)
  assert.equal(chunks.length, 2)
  assert.equal(chunks[0].type, 0x4e4f534a, 'first chunk must be JSON')
  assert.equal(chunks[1].type, 0x004e4942, 'second chunk must be BIN')

  return {
    bytes,
    document: JSON.parse(bytes.toString(
      'utf8', chunks[0].dataOffset, chunks[0].endOffset
    ).trimEnd())
  }
}

function triangleCountForMesh(document, mesh) {
  return mesh.primitives.reduce((sum, primitive) => {
    assert.ok(primitive.mode === undefined || primitive.mode === 4,
      'table geometry must use TRIANGLES mode')
    const elementCount = primitive.indices === undefined
      ? document.accessors[primitive.attributes.POSITION].count
      : document.accessors[primitive.indices].count
    assert.equal(elementCount % 3, 0)
    return sum + (elementCount / 3)
  }, 0)
}

function expectedSequence(prefix, count) {
  return Array.from({ length: count }, (_, index) =>
    `${prefix}${String(index + 1).padStart(2, '0')}`)
}

function matchesPart(meshName, part) {
  return part.meshNames?.includes(meshName) ||
    part.meshPrefixes?.some((prefix) => meshName.startsWith(prefix))
}

const { bytes, document } = parseGlb(GLB_PATH)
const nodeEntries = document.nodes.map((node, index) => ({ index, node }))
const meshEntries = nodeEntries.filter(({ node }) => Number.isInteger(node.mesh))
const componentEntries = meshEntries.filter(({ node }) => node.extras?.tnkr_kind === 'component')
const generatedEntries = componentEntries.filter(({ node }) => node.extras?.tnkr_generated === true)
const preservedEntries = componentEntries.filter(({ node }) => node.extras?.tnkr_generated !== true)
const assemblyEntries = nodeEntries.filter(({ node }) =>
  node.extras?.tnkr_kind === 'interactive_table_root')
const hardwareGroupEntries = nodeEntries.filter(({ node }) =>
  node.extras?.tnkr_kind === 'hardware_group')
const assembly = assemblyEntries[0]?.node

describe('prepared table GLB binary and provenance', () => {
  test('matches the exact finalized browser artifact', () => {
    assert.equal(bytes.length, OUTPUT_BYTES)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), OUTPUT_SHA256)
    assert.equal(document.asset.version, '2.0')
    assert.equal(document.scenes.length, 1)
    assert.equal(document.scenes[document.scene ?? 0].nodes.length, 1)
    assert.equal(document.nodes.length, 74)
    assert.equal(document.meshes.length, 67)
  })

  test('preserves original-source provenance while recording removed floor staging', () => {
    assert.equal(assemblyEntries.length, 1)
    assert.equal(assembly.name, 'Table_Assembly')
    assert.equal(assembly.extras.tnkr_asset_version, 2)
    assert.equal(assembly.extras.tnkr_table_type, 'four_leg_apron_table')
    assert.equal(assembly.extras.tnkr_source_sha256, SOURCE_SHA256)
    assert.equal(assembly.extras.tnkr_source_bytes, SOURCE_BYTES)
    assert.equal(assembly.extras.tnkr_source_mesh_count, 10)
    assert.equal(assembly.extras.tnkr_source_triangle_count, 1116)
    assert.equal(assembly.extras.tnkr_preserved_structural_mesh_count, 9)
    assert.equal(assembly.extras.tnkr_preserved_structural_triangle_count, 108)
    assert.equal(assembly.extras.tnkr_removed_context_mesh_count, 1)
    assert.equal(assembly.extras.tnkr_removed_context_triangle_count, 1008)
    assert.equal(assembly.extras.tnkr_source_mesh_count,
      assembly.extras.tnkr_preserved_structural_mesh_count +
      assembly.extras.tnkr_removed_context_mesh_count)
    assert.equal(assembly.extras.tnkr_source_triangle_count,
      assembly.extras.tnkr_preserved_structural_triangle_count +
      assembly.extras.tnkr_removed_context_triangle_count)
  })

  test('contains only the two embedded wood textures still used by the structure', () => {
    assert.equal(document.images.length, 2)
    assert.equal(document.textures.length, 2)
    assert.deepEqual(new Set(document.images.map(({ mimeType }) => mimeType)),
      new Set(['image/jpeg', 'image/png']))
    for (const image of document.images) {
      assert.ok(Number.isInteger(image.bufferView))
      assert.equal(image.uri, undefined)
    }
    assert.equal(document.extensionsUsed, undefined)
    assert.equal(document.extensionsRequired, undefined)
  })
})

describe('prepared table GLB semantic geometry', () => {
  test('contains 67 uniquely selectable meshes and no floor-textile context', () => {
    assert.equal(meshEntries.length, 67)
    assert.equal(componentEntries.length, 67)
    assert.equal(new Set(meshEntries.map(({ node }) => node.mesh)).size, 67)
    assert.deepEqual(meshEntries.map(({ node }) => node.mesh).sort((a, b) => a - b),
      Array.from({ length: 67 }, (_, index) => index))
    assert.ok(componentEntries.every(({ node }) => node.extras.tnkr_selectable === true))
    assert.equal(nodeEntries.some(({ node }) => node.extras?.tnkr_kind === 'static_context'), false)
    assert.equal(nodeEntries.some(({ node }) => /textile|towel|floor/i.test(node.name)), false)
    assert.equal(document.materials.some(({ name }) => /fabric|towel/i.test(name)), false)
  })

  test('preserves 108 structural triangles and adds exactly 25,360 hardware triangles', () => {
    const preservedTriangles = preservedEntries.reduce((sum, { node }) =>
      sum + triangleCountForMesh(document, document.meshes[node.mesh]), 0)
    const generatedTriangles = generatedEntries.reduce((sum, { node }) =>
      sum + triangleCountForMesh(document, document.meshes[node.mesh]), 0)

    assert.equal(preservedEntries.length, 9)
    assert.equal(generatedEntries.length, 58)
    assert.equal(preservedTriangles, 108)
    assert.equal(generatedTriangles, 25360)
    assert.equal(preservedTriangles + generatedTriangles, 25468)
    assert.equal(assembly.extras.tnkr_generated_mesh_count, generatedEntries.length)
    assert.equal(assembly.extras.tnkr_generated_triangle_count, generatedTriangles)
    assert.equal(assembly.extras.tnkr_total_mesh_count, meshEntries.length)
  })

  test('maps every mesh to exactly one of the eight configured semantic rows', () => {
    const counts = new Map()

    for (const { node } of componentEntries) {
      const matches = systems.table.parts.filter((part) => matchesPart(node.name, part))
      assert.equal(matches.length, 1, `${node.name} must match exactly one table row`)
      assert.equal(node.extras.tnkr_component_id, matches[0].id)
      assert.equal(node.extras.tnkr_evidence,
        node.extras.tnkr_generated ? 'reconstructed' : 'observed')
      counts.set(matches[0].id, (counts.get(matches[0].id) || 0) + 1)
    }

    assert.deepEqual(counts, COMPONENT_COUNTS)
    assert.equal(systems.table.parts.length, 8)
  })

  test('uses config offsets for all nine source meshes and embedded offsets for generated hardware', () => {
    assert.deepEqual(
      new Set(preservedEntries.map(({ node }) => node.name)),
      new Set(Object.keys(systems.table.expandConfig))
    )

    for (const { node } of preservedEntries) {
      assert.equal(node.extras.tnkr_detail_offset, undefined)
      const vector = systems.table.expandConfig[node.name]
      assert.ok(Object.values(vector).every(Number.isFinite))
      assert.ok(Object.values(vector).some((value) => value !== 0))
    }

    for (const { node } of generatedEntries) {
      const vector = node.extras.tnkr_detail_offset
      assert.ok(Array.isArray(vector), `${node.name} needs an embedded detail offset`)
      assert.equal(vector.length, 3)
      assert.ok(vector.every(Number.isFinite))
      assert.ok(vector.some((value) => value !== 0))
    }
  })

  test('preserves exact hardware counts, naming, grouping, and triangle budgets', () => {
    assert.equal(hardwareGroupEntries.length, 1)
    const hardwareGroup = hardwareGroupEntries[0]
    assert.equal(hardwareGroup.node.name, 'Table_Hardware')
    assert.equal(hardwareGroup.node.extras.tnkr_generated, true)
    assert.equal(hardwareGroup.node.extras.tnkr_evidence, 'reconstructed')
    assert.deepEqual(new Set(hardwareGroup.node.children),
      new Set(generatedEntries.map(({ index }) => index)))

    const countExtras = {
      'leg-apron-brackets': assembly.extras.tnkr_angle_bracket_count,
      'bracket-screws': assembly.extras.tnkr_bracket_screw_count,
      'tabletop-fasteners': assembly.extras.tnkr_figure_eight_fastener_count,
      'tabletop-fastener-screws': assembly.extras.tnkr_figure_eight_screw_count
    }

    for (const [componentId, [prefix, expectedCount]] of GENERATED_NAME_RANGES) {
      const entries = generatedEntries.filter(({ node }) =>
        node.extras.tnkr_component_id === componentId)
      assert.equal(entries.length, expectedCount)
      assert.equal(countExtras[componentId], expectedCount)
      assert.deepEqual(entries.map(({ node }) => node.name).sort(),
        expectedSequence(prefix, expectedCount))
      assert.ok(entries.every(({ node }) =>
        typeof node.extras.tnkr_note === 'string' && node.extras.tnkr_note.length >= 50))

      const triangles = entries.reduce((sum, { node }) =>
        sum + triangleCountForMesh(document, document.meshes[node.mesh]), 0)
      assert.equal(triangles, COMPONENT_TRIANGLES.get(componentId))
    }
  })

  test('keeps source wood and reconstructed steel material roles separate', () => {
    assert.deepEqual(new Set(document.materials.map(({ name }) => name)), new Set([
      'Wood',
      'Table_Fastener_Steel',
      'Table_Screw_Recess',
      'Table_Zinc_Steel'
    ]))

    for (const { node } of preservedEntries) {
      const materials = document.meshes[node.mesh].primitives.map(({ material }) =>
        document.materials[material].name)
      assert.deepEqual(new Set(materials), new Set(['Wood']))
    }

    const expectedMaterials = new Map([
      ['leg-apron-brackets', new Set(['Table_Zinc_Steel', 'Table_Screw_Recess'])],
      ['bracket-screws', new Set(['Table_Fastener_Steel', 'Table_Screw_Recess'])],
      ['tabletop-fasteners', new Set(['Table_Zinc_Steel'])],
      ['tabletop-fastener-screws', new Set(['Table_Fastener_Steel', 'Table_Screw_Recess'])]
    ])

    for (const [componentId, expected] of expectedMaterials) {
      const materials = new Set(generatedEntries
        .filter(({ node }) => node.extras.tnkr_component_id === componentId)
        .flatMap(({ node }) => document.meshes[node.mesh].primitives
          .map(({ material }) => document.materials[material].name)))
      assert.deepEqual(materials, expected)
    }
  })
})
