import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  filterComponents,
  getViewMode,
  groupComponents,
  toggleSelection,
  validateSystemConfig
} from '../src/componentState.js'
import { systemList, systems } from '../src/data/systems.js'

const MARK_I_IDS = [
  'helmet_shell',
  'faceplate',
  'neck_guard_collar',
  'left_upper_chest_plate',
  'right_upper_chest_plate',
  'arc_reactor_lens',
  'arc_reactor_mounting_ring',
  'left_lower_chest_plate',
  'right_lower_chest_plate',
  'central_lower_abdomen_plate',
  'upper_back_plate_frame',
  'rear_mechanical_assembly',
  'rear_hoses_cabling_conduits',
  'torso_harness_straps',
  'right_shoulder_pauldron',
  'right_upper_arm_armor_braces',
  'right_elbow_pivot',
  'right_forearm_chassis',
  'right_flamethrower_barrel',
  'right_forearm_cylinder_line',
  'right_armored_glove',
  'left_shoulder_pauldron',
  'left_upper_arm_armor_braces',
  'left_elbow_pivot',
  'left_forearm_chassis',
  'left_forearm_box_housing',
  'left_armored_glove',
  'waist_belt_frame',
  'upper_pelvic_plate',
  'lower_pelvic_plate',
  'right_hip_plate_linkage',
  'left_hip_plate_linkage',
  'right_thigh_armor',
  'right_knee_pivot_cap',
  'right_lower_leg_armor_brace',
  'right_boot_footplate',
  'left_thigh_armor',
  'left_knee_pivot',
  'left_shin_greave_ankle_linkage',
  'left_boot_footplate'
]

const MARK_I_CATEGORY_COUNTS = new Map([
  ['Head', 3],
  ['Front Torso', 7],
  ['Rear Systems', 4],
  ['Right Arm', 7],
  ['Left Arm', 6],
  ['Waist & Pelvis', 5],
  ['Right Leg', 4],
  ['Left Leg', 4]
])

describe('component-state helpers', () => {
  const sampleParts = [
    {
      id: 'top',
      name: 'Table Top',
      category: 'Surface',
      description: 'Broad timber work surface',
      evidence: 'Observed'
    },
    {
      id: 'legs',
      name: 'Leg Set',
      category: 'Support Frame',
      description: 'Four vertical supports',
      evidence: 'Observed'
    },
    {
      id: 'unknown',
      name: 'Mystery Housing',
      description: 'Purpose is not documented',
      evidence: 'VIS-M'
    }
  ]

  test('empty filtering returns a new array without mutating the source', () => {
    const result = filterComponents(sampleParts, '   ')

    assert.notStrictEqual(result, sampleParts)
    assert.deepEqual(result, sampleParts)
    assert.strictEqual(result[0], sampleParts[0])
  })

  test('filtering is case-insensitive, searches educational fields, and requires every term', () => {
    assert.deepEqual(filterComponents(sampleParts, 'TIMBER surface').map(({ id }) => id), ['top'])
    assert.deepEqual(filterComponents(sampleParts, 'support OBSERVED').map(({ id }) => id), ['legs'])
    assert.deepEqual(filterComponents(sampleParts, 'vis-m documented').map(({ id }) => id), ['unknown'])
    assert.deepEqual(filterComponents(sampleParts, 'surface supports'), [])
  })

  test('grouping preserves category and component insertion order and supplies a fallback', () => {
    const groups = groupComponents(sampleParts)

    assert.deepEqual([...groups.keys()], ['Surface', 'Support Frame', 'Components'])
    assert.deepEqual([...groups.values()].map((parts) => parts.map(({ id }) => id)), [
      ['top'],
      ['legs'],
      ['unknown']
    ])
  })

  test('selection is single-choice, toggles off on a repeat, and clears on an empty request', () => {
    assert.equal(toggleSelection(null, 'table-top'), 'table-top')
    assert.equal(toggleSelection('table-top', 'legs'), 'legs')
    assert.equal(toggleSelection('legs', 'legs'), null)
    assert.equal(toggleSelection('legs', ''), null)
    assert.equal(toggleSelection('legs', null), null)
  })

  test('view modes are deterministic at and beyond both slider endpoints', () => {
    assert.equal(getViewMode(-1), 'assembled')
    assert.equal(getViewMode('0'), 'assembled')
    assert.equal(getViewMode(0.01), 'partial')
    assert.equal(getViewMode('99.9'), 'partial')
    assert.equal(getViewMode(100), 'exploded')
    assert.equal(getViewMode(150), 'exploded')
  })

  test('configuration validation reports structural, duplicate, and vector errors', () => {
    const errors = validateSystemConfig({
      modelPath: '',
      parts: [
        { id: 'repeat', explode: { x: Number.NaN } },
        { id: 'repeat', explode: null },
        { name: 'No identifier' }
      ],
      expandConfig: {
        Broken: null,
        AlsoBroken: { z: Number.POSITIVE_INFINITY }
      }
    })

    assert.ok(errors.includes('System id is required.'))
    assert.ok(errors.includes('System needs a modelPath.'))
    assert.ok(errors.includes('Duplicate component id: repeat'))
    assert.ok(errors.includes('Every component needs an id.'))
    assert.ok(errors.includes('repeat.explode.x must be finite.'))
    assert.ok(errors.includes('expandConfig.Broken must be an object.'))
    assert.ok(errors.includes('expandConfig.AlsoBroken.z must be finite.'))
  })
})

describe('system registry', () => {
  test('exposes only the two systems currently in product scope', () => {
    assert.deepEqual(Object.keys(systems), ['table', 'mark1'])
    assert.deepEqual(systemList, [systems.table, systems.mark1])
    assert.deepEqual(systemList.map(({ id }) => id), ['table', 'mark1'])
  })

  test('both shipped configurations pass the shared validator', () => {
    for (const system of systemList) {
      assert.deepEqual(validateSystemConfig(system), [], `${system.id} should have a valid configuration`)
    }
  })
})

describe('table interaction contract', () => {
  const { table } = systems

  test('defines eight semantic rows while mapping observed rows to nine selectable source meshes', () => {
    assert.deepEqual(table.parts.map(({ id }) => id), [
      'table-top',
      'legs',
      'long-aprons',
      'short-aprons',
      'leg-apron-brackets',
      'bracket-screws',
      'tabletop-fasteners',
      'tabletop-fastener-screws'
    ])
    assert.deepEqual(table.parts.map(({ index }) => index),
      ['01', '02', '03', '04', '05', '06', '07', '08'])

    const meshNames = table.parts.flatMap(({ meshNames = [] }) => meshNames)
    assert.equal(meshNames.length, 9)
    assert.equal(new Set(meshNames).size, meshNames.length)
    assert.equal(table.parts.find(({ id }) => id === 'legs').meshNames.length, 4)
    assert.equal(table.parts.find(({ id }) => id === 'long-aprons').meshNames.length, 2)
    assert.equal(table.parts.find(({ id }) => id === 'short-aprons').meshNames.length, 2)
    assert.deepEqual(Object.keys(table.expandConfig).sort(), [...meshNames].sort())

    assert.deepEqual(table.parts.slice(4).map(({ meshPrefixes }) => meshPrefixes), [
      ['Table_Leg_Apron_Bracket_'],
      ['Table_Bracket_Screw_'],
      ['Table_Figure_Eight_Fastener_'],
      ['Table_Figure_Eight_Screw_']
    ])
  })

  test('distinguishes observed structure from reconstructed joinery with educational detail', () => {
    assert.equal(new Set(table.parts.map(({ id }) => id)).size, table.parts.length)
    assert.deepEqual([...new Set(table.parts.map(({ category }) => category))], [
      'Surface',
      'Support',
      'Frame',
      'Joinery'
    ])

    for (const [index, part] of table.parts.entries()) {
      assert.equal(part.evidence, index < 4 ? 'observed' : 'reconstructed')
      assert.ok(part.name.length >= 4, `${part.id} needs a user-facing name`)
      assert.ok(part.description.length >= 80, `${part.id} needs an educational explanation`)
    }

    for (const part of table.parts.slice(4)) {
      assert.ok(part.note.length >= 40, `${part.id} needs an inference note`)
      assert.ok(part.features.length >= 2, `${part.id} needs close-inspection features`)
    }

    assert.match(table.viewerNote, /inferred reconstructions/i)
    assert.match(table.viewerNote, /unrelated floor staging was removed/i)
    assert.equal(table.references.length, 2)
    assert.deepEqual(new Set(table.references.map(({ id }) => id)),
      new Set(['rockler-figure-eight', 'wood-tabletop-attachments']))
    assert.ok(table.references.every(({ url }) => new URL(url).protocol === 'https:'))
  })

  test('keeps selection state independent from search visibility', () => {
    let selectedId = toggleSelection(null, 'table-top')
    const filtered = filterComponents(table.parts, 'four vertical')

    assert.equal(selectedId, 'table-top')
    assert.deepEqual(filtered.map(({ id }) => id), ['legs'])

    selectedId = toggleSelection(selectedId, 'legs')
    assert.equal(selectedId, 'legs')
    assert.equal(table.parts.find(({ id }) => id === selectedId).meshNames.length, 4)
  })

  test('searches reconstructed notes and feature-level educational copy', () => {
    assert.deepEqual(filterComponents(table.parts, 'modeled threads').map(({ id }) => id),
      ['bracket-screws'])
    assert.deepEqual(filterComponents(table.parts, 'opposing directions').map(({ id }) => id),
      ['tabletop-fastener-screws'])
    assert.deepEqual(filterComponents(table.parts, 'seasonal movement').map(({ id }) => id),
      ['table-top', 'tabletop-fasteners'])
  })

  test('uses finite, non-zero explode vectors for every selectable source mesh', () => {
    assert.equal(Object.keys(table.expandConfig).length, 9)
    for (const [meshName, vector] of Object.entries(table.expandConfig)) {
      const values = Object.values(vector)
      assert.ok(values.length > 0, `${meshName} needs an offset`)
      assert.ok(values.every(Number.isFinite), `${meshName} offsets must be finite`)
      assert.ok(values.some((value) => value !== 0), `${meshName} needs a non-zero offset`)
    }
  })
})

describe('Mark I educational taxonomy', () => {
  const { mark1 } = systems

  test('defines the reviewed 40-part taxonomy in stable order with unique matchers', () => {
    assert.equal(mark1.parts.length, 40)
    assert.deepEqual(mark1.parts.map(({ id }) => id), MARK_I_IDS)
    assert.equal(new Set(mark1.parts.map(({ id }) => id)).size, 40)
    assert.deepEqual(mark1.parts.map(({ index }) => index),
      Array.from({ length: 40 }, (_, index) => String(index + 1).padStart(2, '0')))

    for (const part of mark1.parts) {
      assert.deepEqual(part.meshPrefixes, [`${part.id}__`])
    }
  })

  test('covers all eight anatomical assemblies with the intended asymmetric counts', () => {
    const grouped = groupComponents(mark1.parts)

    assert.deepEqual([...grouped.keys()], [...MARK_I_CATEGORY_COUNTS.keys()])
    assert.deepEqual(
      new Map([...grouped].map(([category, parts]) => [category, parts.length])),
      MARK_I_CATEGORY_COUNTS
    )
  })

  test('preserves evidence confidence and substantial educational copy for every component', () => {
    const allowedEvidence = new Set(['DOC', 'VIS-H', 'VIS-M'])
    const evidenceCounts = new Map()

    for (const part of mark1.parts) {
      assert.ok(allowedEvidence.has(part.evidence), `${part.id} has an unknown evidence grade`)
      evidenceCounts.set(part.evidence, (evidenceCounts.get(part.evidence) || 0) + 1)
      assert.ok(part.name.length >= 8, `${part.id} needs a specific display name`)
      assert.ok(part.description.length >= 80, `${part.id} needs a detailed educational explanation`)
    }

    assert.deepEqual(evidenceCounts, new Map([
      ['DOC', 12],
      ['VIS-H', 23],
      ['VIS-M', 5]
    ]))
  })

  test('documents faceplate hotspots as features instead of false loose components', () => {
    const faceplate = mark1.parts.find(({ id }) => id === 'faceplate')

    assert.deepEqual(
      faceplate.features.map(({ name }) => name),
      ['Eye openings', 'Breathing ports', 'Practical retention']
    )
    for (const feature of faceplate.features) {
      assert.ok(feature.description.length >= 70)
    }
    assert.equal(mark1.parts.some(({ id }) => id.includes('eye_opening')), false)
    assert.equal(mark1.parts.some(({ id }) => id.includes('breathing_port')), false)
  })

  test('provides multiple close-inspection cues and component references throughout the suit', () => {
    for (const part of mark1.parts) {
      assert.ok(part.features.length >= 2, `${part.id} needs at least two close-inspection cues`)
      assert.ok(part.sourceIds.length >= 1, `${part.id} needs a reference basis`)
      for (const feature of part.features) assert.ok(feature.description.length >= 55)
      for (const sourceId of part.sourceIds) {
        assert.ok(mark1.references.some(({ id }) => id === sourceId), `${part.id} references unknown source ${sourceId}`)
      }
    }
  })

  test('ships attribution, non-commercial notice, and a broad research bibliography', () => {
    assert.match(mark1.attribution.label, /Nathang30/)
    assert.match(mark1.attribution.licenseLabel, /CC BY-NC-SA 4\.0/)
    assert.match(mark1.attribution.notice, /commercial use requires separate permission/i)
    assert.equal(mark1.references.length, 8)
    assert.equal(new Set(mark1.references.map(({ id }) => id)).size, mark1.references.length)

    for (const link of [
      mark1.attribution.url,
      mark1.attribution.licenseUrl,
      ...mark1.references.map(({ url }) => url)
    ]) {
      const parsed = new URL(link)
      assert.equal(parsed.protocol, 'https:')
    }
  })
})
