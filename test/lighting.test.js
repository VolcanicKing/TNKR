import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { validateSystemConfig } from '../src/componentState.js'
import { DEFAULT_LIGHTING, SystemViewer, resolveLightingProfile } from '../src/SystemViewer.js'
import { systems } from '../src/data/systems.js'

describe('viewer lighting profiles', () => {
  test('resolves the complete frozen default profile without sharing mutable state', () => {
    const resolved = resolveLightingProfile()

    assert.equal(Object.isFrozen(DEFAULT_LIGHTING), true)
    assert.deepEqual(resolved, {
      exposure: 0.9,
      environmentIntensity: 1,
      hemisphereIntensity: 0.85,
      explodedHemisphereBoost: 0,
      keyIntensity: 1.7,
      rimIntensity: 0.7
    })
    assert.notStrictEqual(resolved, DEFAULT_LIGHTING)
  })

  test('resolves the table-specific lower-intensity profile exactly', () => {
    assert.deepEqual(resolveLightingProfile(systems.table.lighting), {
      exposure: 0.78,
      environmentIntensity: 0.55,
      hemisphereIntensity: 0.38,
      explodedHemisphereBoost: 0,
      keyIntensity: 1.25,
      rimIntensity: 0.3
    })
    assert.ok(systems.table.lighting.exposure < DEFAULT_LIGHTING.exposure)
    assert.ok(systems.table.lighting.environmentIntensity < DEFAULT_LIGHTING.environmentIntensity)
    assert.ok(systems.table.lighting.keyIntensity < DEFAULT_LIGHTING.keyIntensity)
  })

  test('resolves the Mark I profile without washing out its metal surfaces', () => {
    assert.deepEqual(resolveLightingProfile(systems.mark1.lighting), {
      exposure: 0.86,
      environmentIntensity: 0.85,
      hemisphereIntensity: 1.25,
      explodedHemisphereBoost: 0.2,
      keyIntensity: 1.35,
      rimIntensity: 0.85
    })
    assert.ok(systems.mark1.lighting.keyIntensity < DEFAULT_LIGHTING.keyIntensity)
  })

  test('applies bounded leather material tuning to a loaded mesh', () => {
    const normalScale = {
      set(x, y) {
        this.x = x
        this.y = y
      }
    }
    const leather = {
      name: 'first_protection_leather',
      roughness: 0.2,
      metalness: 0.6,
      normalScale,
      needsUpdate: false
    }

    SystemViewer.prototype.applyMaterialTuning(
      { material: leather },
      systems.mark1.materialTuning
    )

    assert.equal(leather.roughness, 0.72)
    assert.equal(leather.metalness, 0)
    assert.deepEqual([normalScale.x, normalScale.y], [0.55, 0.55])
    assert.equal(leather.needsUpdate, true)
  })

  test('adds Mark I diffuse fill only as the model explodes', () => {
    const viewer = {
      explosion: { value: 0 },
      parts: new Map(),
      hemisphereLight: { intensity: 0 },
      lightingProfile: resolveLightingProfile(systems.mark1.lighting),
      model: null
    }

    SystemViewer.prototype.applyExplosion.call(viewer)
    assert.equal(viewer.hemisphereLight.intensity, 1.25)

    viewer.explosion.value = 100
    SystemViewer.prototype.applyExplosion.call(viewer)
    assert.equal(viewer.hemisphereLight.intensity, 1.45)
  })

  test('inherits component detail offsets from multi-primitive GLB parent groups', () => {
    const viewer = Object.create(SystemViewer.prototype)
    viewer.model = null
    const parent = {
      userData: { tnkr_detail_offset: [-5.5, -1.8, -2.8] },
      parent: null
    }
    const primitive = { userData: {}, parent }

    assert.deepEqual(
      viewer.readInheritedBlenderOffset(primitive, 'tnkr_detail_offset').toArray(),
      [-5.5, -2.8, 1.8]
    )

    primitive.userData.tnkr_detail_offset = [1, 2, 3]
    assert.deepEqual(
      viewer.readInheritedBlenderOffset(primitive, 'tnkr_detail_offset').toArray(),
      [1, 3, -2]
    )
  })

  test('clamps negative finite overrides and falls back for non-numeric values', () => {
    const overrides = {
      exposure: -2,
      environmentIntensity: Number.POSITIVE_INFINITY,
      hemisphereIntensity: Number.NaN,
      explodedHemisphereBoost: -0.1,
      keyIntensity: '1.2',
      rimIntensity: null,
      ignoredSetting: 99
    }

    assert.deepEqual(resolveLightingProfile(overrides), {
      exposure: 0,
      environmentIntensity: DEFAULT_LIGHTING.environmentIntensity,
      hemisphereIntensity: DEFAULT_LIGHTING.hemisphereIntensity,
      explodedHemisphereBoost: 0,
      keyIntensity: DEFAULT_LIGHTING.keyIntensity,
      rimIntensity: DEFAULT_LIGHTING.rimIntensity
    })
    assert.equal(overrides.exposure, -2, 'resolver must not mutate caller overrides')
  })

  test('configuration validation accepts the table profile and rejects invalid intensities', () => {
    assert.deepEqual(validateSystemConfig(systems.table), [])
    assert.deepEqual(validateSystemConfig(systems.mark1), [])

    const errors = validateSystemConfig({
      id: 'invalid-lighting',
      modelPath: '/model.glb',
      parts: [],
      lighting: {
        exposure: -0.01,
        environmentIntensity: Number.NaN,
        hemisphereIntensity: Number.POSITIVE_INFINITY,
        keyIntensity: '1.2',
        rimIntensity: 0
      }
    })

    assert.deepEqual(errors, [
      'lighting.exposure must be a non-negative finite number.',
      'lighting.environmentIntensity must be a non-negative finite number.',
      'lighting.hemisphereIntensity must be a non-negative finite number.',
      'lighting.keyIntensity must be a non-negative finite number.'
    ])
  })

  test('accepts a per-system six-digit viewport color and rejects malformed values', () => {
    assert.equal(systems.mark1.backgroundColor, '#1b1a18')
    assert.deepEqual(validateSystemConfig({
      id: 'valid-background',
      modelPath: '/model.glb',
      parts: [],
      backgroundColor: '#abcdef'
    }), [])
    assert.deepEqual(validateSystemConfig({
      id: 'invalid-background',
      modelPath: '/model.glb',
      parts: [],
      backgroundColor: 'charcoal'
    }), ['backgroundColor must be a six-digit hex color.'])
  })

  test('configuration validation rejects malformed material tuning', () => {
    const errors = validateSystemConfig({
      id: 'invalid-materials',
      modelPath: '/model.glb',
      parts: [],
      materialTuning: {
        leather: {
          roughness: 1.1,
          metalness: Number.NaN,
          normalScale: [0.5]
        },
        metal: null
      }
    })

    assert.deepEqual(errors, [
      'materialTuning.leather.roughness must be between 0 and 1.',
      'materialTuning.leather.metalness must be between 0 and 1.',
      'materialTuning.leather.normalScale must contain two finite numbers.',
      'materialTuning.metal must be an object.'
    ])
  })
})
