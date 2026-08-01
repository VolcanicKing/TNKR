import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import gsap from 'gsap'

const SELECTED_COLOR = new THREE.Color(0xd8783f)
const HOVER_COLOR = new THREE.Color(0xf3eadb)
const POINTER_CLICK_TOLERANCE = 6
const CAMERA_FIT_PADDING = 1.14
const DEFAULT_BACKGROUND_COLOR = '#12110f'

export const DEFAULT_LIGHTING = Object.freeze({
  exposure: 0.9,
  environmentIntensity: 1,
  hemisphereIntensity: 0.85,
  explodedHemisphereBoost: 0,
  keyIntensity: 1.7,
  rimIntensity: 0.7
})

export const resolveLightingProfile = (overrides = {}) => Object.fromEntries(
  Object.entries(DEFAULT_LIGHTING).map(([key, fallback]) => [
    key,
    Number.isFinite(overrides?.[key]) ? Math.max(0, overrides[key]) : fallback
  ])
)

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const canonicalName = (value = '') => value.toLocaleLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-')

export class SystemViewer {
  constructor(canvas, options = {}) {
    this.canvas = canvas
    this.container = canvas.parentElement
    this.options = options

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(DEFAULT_BACKGROUND_COLOR)

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 2000)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = DEFAULT_LIGHTING.exposure

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = DEFAULT_LIGHTING.environmentIntensity
    pmrem.dispose()

    this.hemisphereLight = new THREE.HemisphereLight(0xf3eadb, 0x24211d, DEFAULT_LIGHTING.hemisphereIntensity)
    this.scene.add(this.hemisphereLight)
    this.keyLight = new THREE.DirectionalLight(0xfff4df, DEFAULT_LIGHTING.keyIntensity)
    this.keyLight.position.set(5, 9, 7)
    this.scene.add(this.keyLight)
    this.rimLight = new THREE.DirectionalLight(0xb5cad1, DEFAULT_LIGHTING.rimIntensity)
    this.rimLight.position.set(-7, 5, -6)
    this.scene.add(this.rimLight)
    this.lightingProfile = resolveLightingProfile()

    this.controls = new OrbitControls(this.camera, this.canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.065
    this.controls.enablePan = false
    this.controls.autoRotate = true
    this.controls.autoRotateSpeed = 0.7

    this.model = null
    this.sourceRoot = null
    this.systemConfig = null
    this.modelSize = new THREE.Vector3(1, 1, 1)
    this.parts = new Map()
    this.meshToPart = new WeakMap()
    this.raycastMeshes = []
    this.originalPositions = new Map()
    this.originalMaterials = new Map()
    this.materialVariants = new Map()
    this.localDirectOffsets = new Map()
    this.localMacroOffsets = new Map()
    this.localDetailOffsets = new Map()
    this.selectedPartId = null
    this.hoveredPartId = null
    this.labelsEnabled = true
    this.autoRotateEnabled = true
    this.isInteracting = false
    this.explosion = { value: 0 }
    this.explosionTween = null
    this.pointerStart = null
    this.labelElement = null
    this.animationFrame = null

    this.raycaster = new THREE.Raycaster()
    this.pointer = new THREE.Vector2()
    this.tempBox = new THREE.Box3()
    this.tempCenter = new THREE.Vector3()
    this.tempScreen = new THREE.Vector3()

    this.onSelectionChange = options.onSelectionChange || (() => {})
    this.onHoverChange = options.onHoverChange || (() => {})
    this.onExplosionChange = options.onExplosionChange || (() => {})
    this.onLoadProgress = options.onLoadProgress || (() => {})

    this.boundPointerDown = this.handlePointerDown.bind(this)
    this.boundPointerMove = this.handlePointerMove.bind(this)
    this.boundPointerUp = this.handlePointerUp.bind(this)
    this.boundPointerLeave = this.handlePointerLeave.bind(this)
    this.boundKeyDown = this.handleKeyDown.bind(this)
    this.boundAnimate = this.animate.bind(this)

    this.canvas.addEventListener('pointerdown', this.boundPointerDown)
    this.canvas.addEventListener('pointermove', this.boundPointerMove)
    this.canvas.addEventListener('pointerup', this.boundPointerUp)
    this.canvas.addEventListener('pointerleave', this.boundPointerLeave)
    window.addEventListener('keydown', this.boundKeyDown)

    this.controls.addEventListener('start', () => {
      this.isInteracting = true
      this.syncAutoRotate()
    })
    this.controls.addEventListener('end', () => {
      this.isInteracting = false
      this.syncAutoRotate()
    })

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.container)
    this.resize()
    this.boundAnimate()
  }

  async loadModel(path, config) {
    this.clearModel()
    this.systemConfig = config
    this.scene.background.set(config?.backgroundColor || DEFAULT_BACKGROUND_COLOR)
    this.applyLightingProfile(config?.lighting)

    const gltf = await new Promise((resolve, reject) => {
      new GLTFLoader().load(
        path,
        resolve,
        (event) => {
          const progress = event.total > 0 ? event.loaded / event.total : null
          this.onLoadProgress(progress)
        },
        reject
      )
    })

    const wrapper = new THREE.Group()
    wrapper.name = `${config.id}-centered-model`
    wrapper.add(gltf.scene)
    this.sourceRoot = gltf.scene
    this.model = wrapper
    this.scene.add(wrapper)

    wrapper.updateMatrixWorld(true)
    const initialBounds = new THREE.Box3().setFromObject(wrapper)
    const initialCenter = initialBounds.getCenter(new THREE.Vector3())
    wrapper.position.sub(initialCenter)
    wrapper.updateMatrixWorld(true)

    const centeredBounds = new THREE.Box3().setFromObject(wrapper)
    centeredBounds.getSize(this.modelSize)

    const configuredParts = new Map((config.parts || []).map((part) => [part.id, { config: part, meshes: [] }]))
    const unconfiguredMeshes = []

    wrapper.traverse((object) => {
      if (!object.isMesh) return

      // GLTFLoader represents a multi-material node as a parent Group with one
      // child Mesh per primitive. Extras stay on that parent, so static and
      // non-selectable roles must inherit through the imported hierarchy.
      const inheritedKind = object.userData.tnkr_kind ?? this.findAncestorExtra(object, 'tnkr_kind')
      const inheritedSelectable = object.userData.tnkr_selectable ?? this.findAncestorExtra(object, 'tnkr_selectable')
      this.applyMaterialTuning(object, config?.materialTuning)
      if (inheritedKind === 'static_core' || inheritedSelectable === false) return

      object.frustumCulled = true
      const part = this.findPartConfig(object.name, config.parts || [])
      if (!part) {
        unconfiguredMeshes.push(object.name || object.uuid)
        return
      }

      const partRecord = configuredParts.get(part.id)
      partRecord.meshes.push(object)
      this.meshToPart.set(object, part.id)
      this.raycastMeshes.push(object)
      this.originalPositions.set(object.uuid, object.position.clone())
      this.originalMaterials.set(object.uuid, object.material)
    })

    configuredParts.forEach((record, id) => {
      if (record.meshes.length > 0) this.parts.set(id, record)
    })

    wrapper.updateMatrixWorld(true)
    this.parts.forEach((record) => {
      record.meshes.forEach((mesh) => {
        const embeddedDetail = this.readInheritedBlenderOffset(mesh, 'tnkr_detail_offset')
        const embeddedMacro = this.readInheritedBlenderOffset(mesh, 'tnkr_macro_offset')

        if (embeddedDetail || embeddedMacro) {
          this.localDetailOffsets.set(mesh.uuid, this.worldVectorToParentLocal(mesh.parent, embeddedDetail || new THREE.Vector3()))
          this.localMacroOffsets.set(mesh.uuid, this.worldVectorToParentLocal(mesh.parent, embeddedMacro || new THREE.Vector3()))
        } else {
          const worldOffset = this.getExplodeVector(mesh.name, record.config)
          this.localDirectOffsets.set(mesh.uuid, this.worldVectorToParentLocal(mesh.parent, worldOffset))
        }
      })
    })

    this.fitCamera(false)
    this.onLoadProgress(1)

    const missingPartIds = (config.parts || [])
      .filter((part) => !this.parts.has(part.id))
      .map((part) => part.id)

    return {
      meshCount: this.raycastMeshes.length,
      configuredPartCount: this.parts.size,
      missingPartIds,
      unconfiguredMeshes: [...new Set(unconfiguredMeshes)]
    }
  }

  applyLightingProfile(overrides) {
    const profile = resolveLightingProfile(overrides)
    this.renderer.toneMappingExposure = profile.exposure
    this.scene.environmentIntensity = profile.environmentIntensity
    this.hemisphereLight.intensity = profile.hemisphereIntensity
    this.keyLight.intensity = profile.keyIntensity
    this.rimLight.intensity = profile.rimIntensity
    this.lightingProfile = profile
  }

  applyMaterialTuning(mesh, tuning = {}) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]

    materials.filter(Boolean).forEach((material) => {
      const overrides = tuning[material.name]
      if (!overrides) return

      if (Number.isFinite(overrides.roughness) && 'roughness' in material) {
        material.roughness = clamp(overrides.roughness, 0, 1)
      }
      if (Number.isFinite(overrides.metalness) && 'metalness' in material) {
        material.metalness = clamp(overrides.metalness, 0, 1)
      }
      if (Array.isArray(overrides.normalScale) && overrides.normalScale.length === 2 && material.normalScale) {
        const [x, y] = overrides.normalScale
        if (Number.isFinite(x) && Number.isFinite(y)) material.normalScale.set(x, y)
      }
      material.needsUpdate = true
    })
  }

  findPartConfig(meshName, parts) {
    const normalizedMeshName = canonicalName(meshName)

    return parts.find((part) => {
      if (part.meshNames?.includes(meshName)) return true
      if (part.meshPrefixes?.some((prefix) => meshName.startsWith(prefix))) return true

      const normalizedPartId = canonicalName(part.id)
      return normalizedMeshName === normalizedPartId || normalizedMeshName.startsWith(`${normalizedPartId}-`)
    })
  }

  findAncestorExtra(object, key) {
    let current = object.parent
    while (current && current !== this.model) {
      if (current.userData?.[key] !== undefined) return current.userData[key]
      current = current.parent
    }
    return null
  }

  readBlenderOffset(value) {
    if (!Array.isArray(value) || value.length !== 3 || value.some((entry) => !Number.isFinite(entry))) return null
    return new THREE.Vector3(value[0], value[2], -value[1])
  }

  readInheritedBlenderOffset(object, key) {
    return this.readBlenderOffset(
      object.userData?.[key] ?? this.findAncestorExtra(object, key)
    )
  }

  getExplodeVector(meshName, part) {
    const exact = this.systemConfig?.expandConfig?.[meshName]
    const vector = exact || part.explode || { x: 0, y: 0, z: 0 }
    return new THREE.Vector3(vector.x || 0, vector.y || 0, vector.z || 0)
  }

  worldVectorToParentLocal(parent, worldVector) {
    if (!parent || worldVector.lengthSq() === 0) return worldVector.clone()
    parent.updateWorldMatrix(true, false)
    const origin = parent.worldToLocal(new THREE.Vector3(0, 0, 0))
    const endpoint = parent.worldToLocal(worldVector.clone())
    return endpoint.sub(origin)
  }

  setExplosionAmount(percent, { animate = false } = {}) {
    const nextValue = clamp(Number(percent) || 0, 0, 100)
    this.explosionTween?.kill()
    this.explosionTween = null

    if (!animate) {
      this.explosion.value = nextValue
      this.applyExplosion()
      this.onExplosionChange(nextValue)
      return
    }

    this.explosionTween = gsap.to(this.explosion, {
      value: nextValue,
      duration: Math.max(0.25, Math.abs(nextValue - this.explosion.value) / 100 * 0.85),
      ease: 'power2.inOut',
      overwrite: true,
      onUpdate: () => {
        this.applyExplosion()
        this.onExplosionChange(this.explosion.value)
      },
      onComplete: () => {
        this.explosion.value = nextValue
        this.applyExplosion()
        this.onExplosionChange(nextValue)
        if (nextValue === 0 || nextValue === 100) {
          this.fitCamera(true, { preserveDirection: true })
        }
        this.explosionTween = null
      }
    })
  }

  applyExplosion() {
    const factor = this.explosion.value / 100
    const macroFactor = THREE.MathUtils.smoothstep(factor, 0, 0.65)
    const detailFactor = THREE.MathUtils.smoothstep(factor, 0.35, 1)

    this.parts.forEach((record) => {
      record.meshes.forEach((mesh) => {
        const original = this.originalPositions.get(mesh.uuid)
        if (!original) return

        mesh.position.copy(original)
        const directOffset = this.localDirectOffsets.get(mesh.uuid)
        const macroOffset = this.localMacroOffsets.get(mesh.uuid)
        const detailOffset = this.localDetailOffsets.get(mesh.uuid)
        if (directOffset) mesh.position.addScaledVector(directOffset, factor)
        if (macroOffset) mesh.position.addScaledVector(macroOffset, macroFactor)
        if (detailOffset) mesh.position.addScaledVector(detailOffset, detailFactor)
      })
    })

    // Dark internal structures need a little more diffuse separation only once
    // they leave the bright assembled shell. Keep the base scene untouched and
    // blend in a per-system fill boost with the actual explosion amount.
    this.hemisphereLight.intensity = this.lightingProfile.hemisphereIntensity +
      this.lightingProfile.explodedHemisphereBoost * factor

    this.model?.updateMatrixWorld(true)
  }

  toggleSelection(partId) {
    this.setSelectedPart(this.selectedPartId === partId ? null : partId)
  }

  setSelectedPart(partId) {
    const nextId = partId && this.parts.has(partId) ? partId : null
    if (nextId === this.selectedPartId) return

    const previousId = this.selectedPartId
    this.selectedPartId = nextId
    if (previousId) this.refreshPartMaterials(previousId)
    if (nextId) this.refreshPartMaterials(nextId)
    this.syncLabel()
    this.syncAutoRotate()
    this.onSelectionChange(nextId, nextId ? this.parts.get(nextId)?.config : null)
  }

  clearSelection() {
    this.setSelectedPart(null)
  }

  setHoveredPart(partId) {
    const nextId = partId && this.parts.has(partId) ? partId : null
    if (nextId === this.hoveredPartId) return

    const previousId = this.hoveredPartId
    this.hoveredPartId = nextId
    if (previousId) this.refreshPartMaterials(previousId)
    if (nextId) this.refreshPartMaterials(nextId)
    this.canvas.classList.toggle('is-part-hovered', Boolean(nextId))
    this.onHoverChange(nextId, nextId ? this.parts.get(nextId)?.config : null)
  }

  refreshPartMaterials(partId) {
    const record = this.parts.get(partId)
    if (!record) return

    let state = 'default'
    if (this.selectedPartId === partId) state = 'selected'
    else if (this.hoveredPartId === partId) state = 'hover'

    record.meshes.forEach((mesh) => {
      mesh.material = state === 'default'
        ? this.originalMaterials.get(mesh.uuid)
        : this.getMaterialVariant(mesh, state)
    })
  }

  getMaterialVariant(mesh, state) {
    const key = `${mesh.uuid}:${state}`
    if (this.materialVariants.has(key)) return this.materialVariants.get(key)

    const source = this.originalMaterials.get(mesh.uuid)
    const materials = Array.isArray(source) ? source : [source]
    const variants = materials.map((material) => {
      const clone = material.clone()
      const tint = state === 'selected' ? SELECTED_COLOR : HOVER_COLOR
      const intensity = state === 'selected' ? 0.34 : 0.12

      if (clone.emissive?.isColor) {
        clone.emissive.copy(tint)
        clone.emissiveIntensity = intensity
      }

      if (clone.color?.isColor) clone.color.lerp(tint, state === 'selected' ? 0.22 : 0.07)

      return clone
    })

    const value = Array.isArray(source) ? variants : variants[0]
    this.materialVariants.set(key, value)
    return value
  }

  setLabelsEnabled(enabled) {
    this.labelsEnabled = Boolean(enabled)
    this.syncLabel()
  }

  syncLabel() {
    if (!this.labelsEnabled || !this.selectedPartId) {
      this.labelElement?.remove()
      this.labelElement = null
      return
    }

    if (!this.labelElement) {
      this.labelElement = document.createElement('div')
      this.labelElement.className = 'model-label'
      this.labelElement.setAttribute('aria-hidden', 'true')
      this.container.appendChild(this.labelElement)
    }

    this.labelElement.textContent = this.parts.get(this.selectedPartId)?.config.name || this.selectedPartId
  }

  updateLabelPosition() {
    if (!this.labelElement || !this.selectedPartId) return
    const record = this.parts.get(this.selectedPartId)
    if (!record?.meshes.length) return

    this.tempBox.makeEmpty()
    record.meshes.forEach((mesh) => this.tempBox.expandByObject(mesh))
    this.tempBox.getCenter(this.tempCenter)
    this.tempScreen.copy(this.tempCenter).project(this.camera)

    const width = this.container.clientWidth
    const height = this.container.clientHeight
    const x = (this.tempScreen.x * 0.5 + 0.5) * width
    const y = (-this.tempScreen.y * 0.5 + 0.5) * height
    const visible = this.tempScreen.z > -1 && this.tempScreen.z < 1 && x >= 0 && x <= width && y >= 0 && y <= height

    this.labelElement.hidden = !visible
    if (visible) {
      this.labelElement.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -130%)`
    }
  }

  setAutoRotate(enabled) {
    this.autoRotateEnabled = Boolean(enabled)
    this.syncAutoRotate()
  }

  syncAutoRotate() {
    this.controls.autoRotate = this.autoRotateEnabled && !this.selectedPartId && !this.isInteracting
  }

  fitCamera(animate = true, { preserveDirection = false } = {}) {
    if (!this.model) return
    gsap.killTweensOf(this.camera.position)
    gsap.killTweensOf(this.controls.target)
    const bounds = new THREE.Box3().setFromObject(this.model)
    if (bounds.isEmpty()) return

    const sphere = bounds.getBoundingSphere(new THREE.Sphere())
    const center = bounds.getCenter(new THREE.Vector3())
    const verticalFov = THREE.MathUtils.degToRad(this.camera.fov)
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * this.camera.aspect)
    const configured = this.systemConfig?.viewDirection || { x: 1, y: 0.5, z: 1 }
    const currentDirection = this.camera.position.clone().sub(this.controls.target)
    const direction = preserveDirection && currentDirection.lengthSq() > 0
      ? currentDirection.normalize()
      : new THREE.Vector3(configured.x, configured.y, configured.z).normalize()
    const forward = direction.clone().negate()
    const referenceUp = Math.abs(forward.dot(this.camera.up)) > 0.98
      ? new THREE.Vector3(0, 0, 1)
      : this.camera.up.clone()
    const right = new THREE.Vector3().crossVectors(forward, referenceUp).normalize()
    const fittedUp = new THREE.Vector3().crossVectors(right, forward).normalize()
    const tanHalfHorizontal = Math.tan(horizontalFov / 2)
    const tanHalfVertical = Math.tan(verticalFov / 2)
    let distance = 0.1

    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          const delta = new THREE.Vector3(x, y, z).sub(center)
          const towardCamera = delta.dot(direction)
          const horizontalDistance = Math.abs(delta.dot(right)) / tanHalfHorizontal
          const verticalDistance = Math.abs(delta.dot(fittedUp)) / tanHalfVertical
          distance = Math.max(
            distance,
            towardCamera + horizontalDistance * CAMERA_FIT_PADDING,
            towardCamera + verticalDistance * CAMERA_FIT_PADDING
          )
        }
      }
    }

    const targetPosition = center.clone().add(direction.clone().multiplyScalar(distance))

    this.controls.minDistance = Math.max(sphere.radius * 0.25, 0.1)
    this.controls.maxDistance = Math.max(sphere.radius * 7, 10)
    this.camera.near = Math.max(distance / 500, 0.01)
    this.camera.far = Math.max(distance * 20, 100)
    this.camera.updateProjectionMatrix()

    if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.camera.position.copy(targetPosition)
      this.controls.target.copy(center)
      this.controls.update()
      return
    }

    gsap.to(this.camera.position, {
      x: targetPosition.x,
      y: targetPosition.y,
      z: targetPosition.z,
      duration: 0.7,
      ease: 'power2.out'
    })
    gsap.to(this.controls.target, {
      x: center.x,
      y: center.y,
      z: center.z,
      duration: 0.7,
      ease: 'power2.out',
      onUpdate: () => this.controls.update()
    })
  }

  handlePointerDown(event) {
    this.pointerStart = { x: event.clientX, y: event.clientY }
  }

  handlePointerMove(event) {
    if (event.buttons !== 0) return
    this.setHoveredPart(this.getPartAtPointer(event))
  }

  handlePointerUp(event) {
    if (!this.pointerStart) return
    const distance = Math.hypot(event.clientX - this.pointerStart.x, event.clientY - this.pointerStart.y)
    this.pointerStart = null
    if (distance > POINTER_CLICK_TOLERANCE) return

    const partId = this.getPartAtPointer(event)
    if (partId) this.toggleSelection(partId)
    else this.clearSelection()
  }

  handlePointerLeave() {
    this.pointerStart = null
    this.setHoveredPart(null)
  }

  handleKeyDown(event) {
    if (event.key === 'Escape') {
      this.clearSelection()
      this.setHoveredPart(null)
    }
  }

  getPartAtPointer(event) {
    if (!this.raycastMeshes.length) return null
    const rect = this.canvas.getBoundingClientRect()
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hit = this.raycaster.intersectObjects(this.raycastMeshes, false)[0]
    return hit ? this.meshToPart.get(hit.object) || null : null
  }

  resize() {
    const width = Math.max(this.container.clientWidth, 1)
    const height = Math.max(this.container.clientHeight, 1)
    const previousAspect = this.camera.aspect
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
    if (this.model && Math.abs(previousAspect - this.camera.aspect) > 0.01) {
      this.fitCamera(false, { preserveDirection: true })
    }
  }

  animate() {
    this.animationFrame = requestAnimationFrame(this.boundAnimate)
    this.controls.update()
    this.updateLabelPosition()
    this.renderer.render(this.scene, this.camera)
  }

  clearModel() {
    this.explosionTween?.kill()
    this.labelElement?.remove()
    this.labelElement = null
    this.selectedPartId = null
    this.hoveredPartId = null
    this.parts.clear()
    this.raycastMeshes = []
    this.originalPositions.clear()
    this.originalMaterials.clear()
    this.localDirectOffsets.clear()
    this.localMacroOffsets.clear()
    this.localDetailOffsets.clear()
    this.materialVariants.forEach((value) => {
      const materials = Array.isArray(value) ? value : [value]
      materials.forEach((material) => material.dispose())
    })
    this.materialVariants.clear()

    if (this.model) {
      this.scene.remove(this.model)
      this.model = null
      this.sourceRoot = null
    }
  }

  destroy() {
    cancelAnimationFrame(this.animationFrame)
    this.resizeObserver.disconnect()
    this.explosionTween?.kill()
    gsap.killTweensOf(this.camera.position)
    gsap.killTweensOf(this.controls.target)
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown)
    this.canvas.removeEventListener('pointermove', this.boundPointerMove)
    this.canvas.removeEventListener('pointerup', this.boundPointerUp)
    this.canvas.removeEventListener('pointerleave', this.boundPointerLeave)
    window.removeEventListener('keydown', this.boundKeyDown)
    this.clearModel()
    this.controls.dispose()
    this.renderer.dispose()
  }
}
