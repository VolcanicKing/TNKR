import './viewer.css'
import { SystemViewer } from './SystemViewer.js'
import { filterComponents, getViewMode, groupComponents, validateSystemConfig } from './componentState.js'
import { systems } from './data/systems.js'

const params = new URLSearchParams(window.location.search)
const requestedSystemId = params.get('system')
const system = systems[requestedSystemId] || systems.table
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

if (!systems[requestedSystemId]) {
  window.history.replaceState(null, '', '/viewer.html?system=table')
}

const elements = {
  title: document.getElementById('sys-title'),
  category: document.getElementById('sys-category'),
  description: document.getElementById('sys-desc'),
  stageIndex: document.getElementById('stage-index'),
  canvas: document.getElementById('three-canvas'),
  partsList: document.getElementById('parts-list'),
  componentCount: document.getElementById('component-count'),
  noResults: document.getElementById('no-results'),
  search: document.getElementById('parts-search'),
  detail: document.getElementById('component-detail'),
  slider: document.getElementById('explosion-slider'),
  explosionOutput: document.getElementById('explosion-output'),
  collapse: document.getElementById('btn-collapse'),
  expand: document.getElementById('btn-expand'),
  resetCamera: document.getElementById('btn-reset-camera'),
  labels: document.getElementById('btn-labels'),
  autoRotate: document.getElementById('btn-auto-rotate'),
  loading: document.getElementById('loading-state'),
  loadingCopy: document.getElementById('loading-copy'),
  error: document.getElementById('error-state'),
  errorCopy: document.getElementById('error-copy'),
  credit: document.getElementById('asset-credit')
}

const evidenceLabels = {
  DOC: {
    label: 'Documented',
    className: 'documented',
    description: 'The name, function, or production construction is supported by an official or authenticated source.'
  },
  'VIS-H': {
    label: 'Visual identification',
    className: 'inference',
    description: 'The component is clearly visible in reference views; its boundary or plain-language name is descriptive.'
  },
  'VIS-M': {
    label: 'Informed visual inference',
    className: 'inference',
    description: 'The hardware is visible, but its precise boundary or fictional function is not confirmed.'
  },
  observed: {
    label: 'Observed assembly',
    className: 'documented',
    description: 'The label follows the visible construction of this model.'
  },
  reconstructed: {
    label: 'Inferred reconstruction',
    className: 'inference',
    description: 'This missing hardware was reconstructed at plausible real-world scale from the model’s measured connection surfaces.'
  }
}

let viewer
let missingPartIds = new Set()
const groupOpenState = new Map()

initializePage()

async function initializePage() {
  applySystemContent()
  renderPartList()
  renderComponentDetail()
  bindControls()

  const configErrors = validateSystemConfig(system)
  if (configErrors.length > 0) {
    showError(configErrors.join(' '))
    return
  }

  viewer = new SystemViewer(elements.canvas, {
    onSelectionChange: () => {
      syncPartRows()
      renderComponentDetail()
    },
    onHoverChange: () => syncPartRows(),
    onExplosionChange: updateExplosionControls,
    onLoadProgress: updateLoadingProgress
  })

  try {
    const report = await viewer.loadModel(system.modelPath, system)
    missingPartIds = new Set(report.missingPartIds)
    renderPartList(elements.search.value)

    if (report.missingPartIds.length > 0 || report.unconfiguredMeshes.length > 0) {
      console.warn('TNKR asset contract report', report)
    }

    elements.loading.classList.add('is-complete')
    elements.canvas.focus({ preventScroll: true })
  } catch (error) {
    console.error('Could not load model', error)
    showError(error?.message || 'The model could not be loaded.')
  }

  window.__TNKR_DEBUG__ = {
    viewer,
    getState: () => ({
      systemId: system.id,
      selectedPartId: viewer.selectedPartId,
      hoveredPartId: viewer.hoveredPartId,
      explosionAmount: viewer.explosion.value,
      labelCount: document.querySelectorAll('.model-label').length,
      missingPartIds: [...missingPartIds]
    })
  }
}

function applySystemContent() {
  document.title = `${system.name} — TNKR`
  elements.title.textContent = system.name
  elements.category.textContent = `${system.category} / ${system.index}`
  elements.description.textContent = system.description
  elements.stageIndex.textContent = `SYSTEM ${system.index}`

  document.querySelectorAll('[data-system-link]').forEach((link) => {
    if (link.dataset.systemLink === system.id) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  })

  if (system.attribution) {
    const attributionLine = document.createElement('p')
    attributionLine.className = 'credit-attribution'
    const modelLink = document.createElement('a')
    modelLink.href = system.attribution.url
    modelLink.target = '_blank'
    modelLink.rel = 'noreferrer'
    modelLink.textContent = system.attribution.label

    const licenseLink = document.createElement('a')
    licenseLink.href = system.attribution.licenseUrl
    licenseLink.target = '_blank'
    licenseLink.rel = 'noreferrer'
    licenseLink.textContent = system.attribution.licenseLabel

    attributionLine.append(modelLink, document.createTextNode(' · '), licenseLink)

    const notice = document.createElement('p')
    notice.className = 'credit-notice'
    notice.textContent = system.attribution.notice

    const method = document.createElement('p')
    method.className = 'credit-method'
    method.textContent = 'Identification standard: documented facts are separated from high-confidence visual labels and informed visual inference. Directions are wearer-relative.'

    const content = [notice, attributionLine, method]

    if (system.references?.length) {
      const references = document.createElement('details')
      references.className = 'asset-references'
      const summary = document.createElement('summary')
      summary.textContent = `Research sources (${system.references.length})`
      const list = document.createElement('ul')

      system.references.forEach((reference) => {
        const item = document.createElement('li')
        const link = document.createElement('a')
        link.href = reference.url
        link.target = '_blank'
        link.rel = 'noreferrer'
        link.textContent = reference.label
        item.appendChild(link)
        list.appendChild(item)
      })

      references.append(summary, list)
      content.push(references)
    }

    elements.credit.replaceChildren(...content)
    elements.credit.hidden = false
  }
}

function bindControls() {
  elements.search.addEventListener('input', () => renderPartList(elements.search.value))

  elements.slider.addEventListener('input', () => {
    viewer?.setExplosionAmount(Number(elements.slider.value))
  })

  elements.slider.addEventListener('change', () => {
    viewer?.fitCamera(!reduceMotion, { preserveDirection: true })
  })

  elements.collapse.addEventListener('click', () => {
    viewer?.setExplosionAmount(0, { animate: !reduceMotion })
  })

  elements.expand.addEventListener('click', () => {
    viewer?.setExplosionAmount(100, { animate: !reduceMotion })
  })

  elements.resetCamera.addEventListener('click', () => viewer?.fitCamera(!reduceMotion))
  elements.labels.addEventListener('change', () => viewer?.setLabelsEnabled(elements.labels.checked))
  elements.autoRotate.addEventListener('change', () => viewer?.setAutoRotate(elements.autoRotate.checked))

  window.addEventListener('pagehide', () => viewer?.destroy(), { once: true })
}

function renderPartList(query = '') {
  const filteredParts = filterComponents(system.parts, query)
  const groups = groupComponents(filteredParts)
  const fragment = document.createDocumentFragment()
  const hasSearch = Boolean(query.trim())

  elements.partsList.replaceChildren()
  elements.componentCount.textContent = filteredParts.length === system.parts.length
    ? String(system.parts.length).padStart(2, '0')
    : `${filteredParts.length}/${system.parts.length}`
  elements.noResults.hidden = filteredParts.length > 0

  let groupIndex = 0
  groups.forEach((parts, category) => {
    const details = document.createElement('details')
    details.className = 'component-group'
    details.dataset.category = category

    const savedOpenState = groupOpenState.get(category)
    const defaultOpenState = system.id === 'table' || groupIndex === 0
    const shouldOpen = hasSearch || parts.some((part) => viewer?.selectedPartId === part.id) || (savedOpenState ?? defaultOpenState)
    details.open = shouldOpen

    details.addEventListener('toggle', () => {
      if (!hasSearch) groupOpenState.set(category, details.open)
    })

    const summary = document.createElement('summary')
    const groupLabel = document.createElement('span')
    groupLabel.textContent = category
    const groupCount = document.createElement('span')
    groupCount.textContent = String(parts.length).padStart(2, '0')
    summary.append(groupLabel, groupCount)

    const rows = document.createElement('div')
    rows.className = 'component-group-rows'

    parts.forEach((part) => rows.appendChild(createPartRow(part)))
    details.append(summary, rows)
    fragment.appendChild(details)
    groupIndex += 1
  })

  elements.partsList.appendChild(fragment)
  syncPartRows()
}

function createPartRow(part) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'component-row'
  button.dataset.partId = part.id
  button.setAttribute('aria-pressed', String(viewer?.selectedPartId === part.id))
  button.disabled = missingPartIds.has(part.id)
  if (button.disabled) button.title = 'This component is not present in the loaded model.'

  const index = document.createElement('span')
  index.className = 'component-index'
  index.textContent = part.index
  const name = document.createElement('span')
  name.className = 'component-name'
  name.textContent = part.name
  const arrow = document.createElement('span')
  arrow.className = 'component-arrow'
  arrow.setAttribute('aria-hidden', 'true')
  arrow.textContent = '›'

  button.append(index, name, arrow)
  button.addEventListener('click', () => viewer?.toggleSelection(part.id))
  button.addEventListener('pointerenter', () => viewer?.setHoveredPart(part.id))
  button.addEventListener('pointerleave', () => {
    if (viewer?.hoveredPartId === part.id) viewer.setHoveredPart(null)
  })
  button.addEventListener('focus', () => viewer?.setHoveredPart(part.id))
  button.addEventListener('blur', () => {
    if (viewer?.hoveredPartId === part.id) viewer.setHoveredPart(null)
  })
  button.addEventListener('keydown', handlePartRowKeyDown)

  return button
}

function handlePartRowKeyDown(event) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const rows = [...elements.partsList.querySelectorAll('.component-row:not(:disabled)')]
    .filter((row) => row.getClientRects().length > 0)
  if (rows.length === 0) return
  const currentIndex = rows.indexOf(event.currentTarget)
  let nextIndex = currentIndex

  if (event.key === 'ArrowDown') nextIndex = Math.min(rows.length - 1, currentIndex + 1)
  if (event.key === 'ArrowUp') nextIndex = Math.max(0, currentIndex - 1)
  if (event.key === 'Home') nextIndex = 0
  if (event.key === 'End') nextIndex = rows.length - 1

  event.preventDefault()
  rows[nextIndex].focus()
}

function syncPartRows() {
  elements.partsList.querySelectorAll('.component-row').forEach((row) => {
    const isSelected = viewer?.selectedPartId === row.dataset.partId
    const isHovered = viewer?.hoveredPartId === row.dataset.partId
    row.setAttribute('aria-pressed', String(Boolean(isSelected)))
    row.classList.toggle('is-hovered', Boolean(isHovered && !isSelected))
  })
}

function renderComponentDetail() {
  const part = system.parts.find((candidate) => candidate.id === viewer?.selectedPartId)
  if (!part) {
    const wrapper = document.createElement('div')
    wrapper.className = 'detail-placeholder'
    const eyebrow = document.createElement('p')
    eyebrow.className = 'eyebrow'
    eyebrow.textContent = 'INSPECTION NOTES'
    const title = document.createElement('h2')
    title.textContent = 'Select a component'
    const copy = document.createElement('p')
    copy.textContent = 'Choose a row or click the model. Select it again, click empty space, or press Escape to clear.'
    wrapper.append(eyebrow, title, copy)
    if (system.viewerNote) {
      const viewerNote = document.createElement('p')
      viewerNote.className = 'detail-note'
      viewerNote.textContent = system.viewerNote
      wrapper.append(viewerNote)
    }
    elements.detail.replaceChildren(wrapper)
    return
  }

  const header = document.createElement('div')
  header.className = 'detail-header'
  const headerCopy = document.createElement('div')
  const eyebrow = document.createElement('p')
  eyebrow.className = 'eyebrow'
  eyebrow.textContent = `${part.category} / ${part.index}`
  const title = document.createElement('h2')
  title.textContent = part.name
  headerCopy.append(eyebrow, title)

  const clearButton = document.createElement('button')
  clearButton.type = 'button'
  clearButton.className = 'clear-selection'
  clearButton.setAttribute('aria-label', `Clear ${part.name} selection`)
  clearButton.textContent = '×'
  clearButton.addEventListener('click', () => viewer.clearSelection())
  header.append(headerCopy, clearButton)

  const description = document.createElement('p')
  description.textContent = part.description

  const detailContent = [header, description]

  if (part.features?.length) {
    const features = document.createElement('section')
    features.className = 'detail-features'
    const featuresTitle = document.createElement('h3')
    featuresTitle.textContent = 'Look closer'
    const list = document.createElement('ul')

    part.features.forEach((feature) => {
      const item = document.createElement('li')
      const name = document.createElement('strong')
      name.textContent = feature.name
      const copy = document.createElement('span')
      copy.textContent = feature.description
      item.append(name, copy)
      list.appendChild(item)
    })

    features.append(featuresTitle, list)
    detailContent.push(features)
  }

  const partReferences = (part.sourceIds || [])
    .map((sourceId) => system.references?.find((reference) => reference.id === sourceId))
    .filter(Boolean)

  if (partReferences.length) {
    const sources = document.createElement('section')
    sources.className = 'detail-sources'
    const sourcesTitle = document.createElement('h3')
    sourcesTitle.textContent = 'Reference basis'
    const links = document.createElement('div')

    partReferences.forEach((reference) => {
      const link = document.createElement('a')
      link.href = reference.url
      link.target = '_blank'
      link.rel = 'noreferrer'
      link.textContent = reference.label
      links.appendChild(link)
    })

    sources.append(sourcesTitle, links)
    detailContent.push(sources)
  }

  const meta = document.createElement('div')
  meta.className = 'detail-meta'
  const evidence = evidenceLabels[part.evidence] || evidenceLabels['VIS-M']
  const evidenceTag = document.createElement('span')
  evidenceTag.className = `evidence-tag ${evidence.className}`
  evidenceTag.textContent = evidence.label
  evidenceTag.title = evidence.description
  evidenceTag.setAttribute('aria-label', `${evidence.label}: ${evidence.description}`)
  meta.appendChild(evidenceTag)

  if (part.note) {
    const note = document.createElement('p')
    note.className = 'detail-note'
    note.textContent = `Scope note — ${part.note}`
    detailContent.push(note)
  }

  detailContent.push(meta)
  elements.detail.replaceChildren(...detailContent)
}

function updateExplosionControls(amount) {
  const rounded = Math.round(amount)
  const mode = getViewMode(rounded)
  elements.slider.value = String(rounded)
  elements.slider.style.setProperty('--range-progress', `${rounded}%`)
  elements.explosionOutput.value = `${rounded}%`
  elements.explosionOutput.textContent = `${rounded}%`
  elements.collapse.setAttribute('aria-pressed', String(mode === 'assembled'))
  elements.expand.setAttribute('aria-pressed', String(mode === 'exploded'))
}

function updateLoadingProgress(progress) {
  if (progress === null) {
    elements.loading.classList.add('is-indeterminate')
    elements.loadingCopy.textContent = 'Loading geometry…'
    return
  }

  elements.loading.classList.remove('is-indeterminate')
  const percent = Math.round(progress * 100)
  elements.loading.style.setProperty('--load-progress', `${percent}%`)
  elements.loadingCopy.textContent = percent < 100 ? `Loading geometry · ${percent}%` : 'Preparing components…'
}

function showError(message) {
  elements.loading.classList.add('is-complete')
  elements.errorCopy.textContent = message
  elements.error.hidden = false
}
