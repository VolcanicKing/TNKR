const normalize = (value = '') => value.toLocaleLowerCase().trim()

export function filterComponents(parts, query) {
  const normalizedQuery = normalize(query)
  if (!normalizedQuery) return [...parts]

  return parts.filter((part) => {
    const featureCopy = (part.features || [])
      .flatMap((feature) => [feature.name, feature.description])
    const searchable = [part.name, part.category, part.description, part.evidence, part.note, ...featureCopy]
      .map(normalize)
      .join(' ')

    return normalizedQuery
      .split(/\s+/)
      .every((term) => searchable.includes(term))
  })
}

export function groupComponents(parts) {
  const groups = new Map()

  parts.forEach((part) => {
    const category = part.category || 'Components'
    if (!groups.has(category)) groups.set(category, [])
    groups.get(category).push(part)
  })

  return groups
}

export function toggleSelection(selectedId, requestedId) {
  if (!requestedId || selectedId === requestedId) return null
  return requestedId
}

export function getViewMode(amount) {
  const value = Number(amount)
  if (value <= 0) return 'assembled'
  if (value >= 100) return 'exploded'
  return 'partial'
}

export function validateSystemConfig(system) {
  const errors = []
  const seenPartIds = new Set()

  if (!system?.id) errors.push('System id is required.')
  if (!system?.modelPath) errors.push(`${system?.id || 'System'} needs a modelPath.`)
  if (!Array.isArray(system?.parts)) errors.push(`${system?.id || 'System'} parts must be an array.`)
  if (system?.backgroundColor !== undefined && !/^#[0-9a-f]{6}$/i.test(system.backgroundColor)) {
    errors.push('backgroundColor must be a six-digit hex color.')
  }

  for (const part of system?.parts || []) {
    if (!part.id) {
      errors.push('Every component needs an id.')
      continue
    }

    if (seenPartIds.has(part.id)) errors.push(`Duplicate component id: ${part.id}`)
    seenPartIds.add(part.id)

    const hasMatcher = Boolean(
      part.meshNames?.length ||
      part.meshPrefixes?.length ||
      part.id
    )
    if (!hasMatcher) errors.push(`${part.id} has no mesh matcher.`)

    if (part.explode) validateVector(part.explode, `${part.id}.explode`, errors)
  }

  Object.entries(system?.expandConfig || {}).forEach(([name, vector]) => {
    validateVector(vector, `expandConfig.${name}`, errors)
  })

  Object.entries(system?.lighting || {}).forEach(([name, value]) => {
    if (!Number.isFinite(value) || value < 0) {
      errors.push(`lighting.${name} must be a non-negative finite number.`)
    }
  })

  Object.entries(system?.materialTuning || {}).forEach(([materialName, tuning]) => {
    if (!tuning || typeof tuning !== 'object' || Array.isArray(tuning)) {
      errors.push(`materialTuning.${materialName} must be an object.`)
      return
    }

    for (const property of ['roughness', 'metalness']) {
      const value = tuning[property]
      if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1)) {
        errors.push(`materialTuning.${materialName}.${property} must be between 0 and 1.`)
      }
    }

    if (tuning.normalScale !== undefined && (
      !Array.isArray(tuning.normalScale) ||
      tuning.normalScale.length !== 2 ||
      !tuning.normalScale.every(Number.isFinite)
    )) {
      errors.push(`materialTuning.${materialName}.normalScale must contain two finite numbers.`)
    }
  })

  return errors
}

function validateVector(vector, label, errors) {
  if (!vector || typeof vector !== 'object') {
    errors.push(`${label} must be an object.`)
    return
  }

  for (const axis of ['x', 'y', 'z']) {
    if (vector[axis] !== undefined && !Number.isFinite(vector[axis])) {
      errors.push(`${label}.${axis} must be finite.`)
    }
  }
}
