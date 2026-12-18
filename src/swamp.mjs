import { Buffer } from 'buffer'
import * as THREE from 'three'
import { forms } from './swampCatalog.mjs'
import { journalUI, music } from './swampJournal.mjs'
import { sculpture } from './swampModels.mjs'

const channel = 'pawling:swamp'
const controls = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'ControlLeft']
const box = new THREE.BoxGeometry().toNonIndexed()

// Bake local cuboids into one ordinary opaque mesh per joint. Face colors live
// in the same buffer layout for every form, independent of instance attributes,
// world lighting, sky fog, texture atlases or adjacent entities' materials.
function joint (parts, x, y, z) {
  const points = [], colors = []
  const { position, normal } = box.attributes
  for (const part of parts) {
    const c = new THREE.Color('#' + part.color)
    for (let i = 0; i < position.count; i++) {
      points.push(position.getX(i) * part.width + part.x - x,
        position.getY(i) * part.height + part.y - y, position.getZ(i) * part.depth + part.z - z)
      const light = .76 + normal.getY(i) * .24 - normal.getX(i) * .14 - normal.getZ(i) * .07
      colors.push(c.r * light, c.g * light, c.b * light)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  // Lighting is baked into vertex colors. MeshBasicMaterial needs no normals.
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, fog: false, toneMapped: false, transparent: false,
    depthTest: true, depthWrite: true, side: THREE.DoubleSide
  }))
  mesh.position.set(x, y, z)
  return mesh
}

// Per-species joint buffers are immutable. Clones share GPU resources, but
// each model owns independent transforms and animation state.
const templates = new Map()
function template (form) {
  const root = new THREE.Group()
  const joints = new Map()
  const parts = sculpture(form)
  for (const name of new Set(parts.map(p => p.joint))) {
    const group = parts.filter(p => p.joint === name)
    const x = name === 'left' ? -3 : name === 'right' ? 3 : 0
    const y = name === 'body' ? 0 : 6
    const z = name === 'tail' ? 5 : 0
    const mesh = joint(group, x, y, z)
    root.add(mesh)
    joints.set(name, mesh)
  }
  // Keep the artwork inside the server clearance, including diagonals.
  // Calculate once per species, without resizing the model as it walks.
  let radius = 0, height = 0
  for (const part of parts) {
    const x = Math.abs(part.x) + part.width / 2
    const z = Math.abs(part.z) + part.depth / 2
    const y = part.y + part.height / 2
    radius = Math.max(radius, Math.hypot(x, z))
    height = Math.max(height, y)
  }
  root.scale.setScalar(form.scale * Math.min(1 / 16, .68 / radius, 1.10 / height))
  root.name = 'swamp-form'
  return { root, names: [...joints.keys()], uses: 0 }
}

export function model (entity, form) {
  if (!templates.has(form)) templates.set(form, template(form))
  const shared = templates.get(form)
  shared.uses++
  const root = shared.root.clone()
  const joints = new Map(shared.names.map((name, i) => [name, root.children[i]]))
  let disposed = false
  const original = entity.children.find(c => c.name === 'mesh')
  const visible = original?.visible
  entity.add(root)
  let last = entity.position.clone(), stride = 0
  const pose = new THREE.Matrix4()
  const pitch = new THREE.Matrix4()
  const airborne = ['fly', 'soar'].includes(form.motion)
  const aquatic = ['swim', 'boat'].includes(form.motion)
  return {
    entity, form, root,
    update (t, attacking) {
      if (original) original.visible = false
      const speed = Math.min(1, entity.position.distanceTo(last) * 24)
      stride += (speed - stride) * .16
      last.copy(entity.position)
      const wave = Math.sin(t * (.009 + form.pace * .00015))
      const flap = wave * (airborne ? .63 : .12 + .24 * stride)
      const walk = wave * stride * .38
      root.rotation.x = attacking ? -.12 : aquatic ? wave * .06 : 0
      pitch.makeRotationX(root.rotation.x)
      let bottom = Infinity
      for (const [name, mesh] of joints) {
        if (name === 'stepA') mesh.rotation.x = walk
        if (name === 'stepB') mesh.rotation.x = -walk
        if (name === 'tail') mesh.rotation.y = wave * (aquatic ? .54 : .18)
        if (name === 'left') mesh.rotation.z = -flap
        if (name === 'right') mesh.rotation.z = flap
        // Project each joint's lowest animated corner onto the feet plane.
        mesh.updateMatrix()
        const a = pose.multiplyMatrices(pitch, mesh.matrix).elements
        const { min, max } = mesh.geometry.boundingBox
        bottom = Math.min(bottom, a[13] + a[1] * (a[1] < 0 ? max.x : min.x) +
          a[5] * (a[5] < 0 ? max.y : min.y) + a[9] * (a[9] < 0 ? max.z : min.z))
      }
      root.position.y = Math.max(0, -bottom * root.scale.y) +
        (airborne ? .055 * form.scale * (1 + Math.sin(t * .005)) : 0)
    },
    dispose () {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      if (original) original.visible = visible
      if (--shared.uses) return
      templates.delete(form)
      for (const mesh of joints.values()) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
  }
}

export function attachSwamp (bot, playing, getWorld, modals) {
  const client = bot._client
  const models = new Map()
  let rows = new Map()
  let last = 0, mine = -1, aiming = false, mounted = false, keys = 0, loop = 0, hud, timer
  let habitat = '', count = 0, blockClickUntil = 0, f3 = false
  const send = bytes => {
    if (client.state === 'play') client.write('custom_payload', { channel, data: Buffer.from(bytes) })
  }
  let focus, boost, label, book, sound, ridingRail = false, held, heldUntil = 0
  let frames = 0, fps = 0, previous = 0, framePeak = 0, peak = 0, sample = 0
  const ray = new THREE.Raycaster(), center = new THREE.Vector2()
  const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), sphere = new THREE.Sphere()
  const hits = []
  function pick (reach) {
    const camera = getWorld()?.camera
    const cached = bot.mouse?.getCachedRaycastEntity?.()
    if (!camera?.isPerspectiveCamera || !models.size) return rows.has(cached?.id) ? cached.id : undefined
    ray.setFromCamera(center, camera)
    ray.far = reach
    let selected
    for (const [id, m] of models) {
      if (id === bot.vehicle?.id || !m.entity.visible || !m.root.visible) continue
      sphere.center.setFromMatrixPosition(m.root.matrixWorld)
      sphere.radius = m.form.scale * 2
      if (!ray.ray.intersectsSphere(sphere) || sphere.center.distanceToSquared(ray.ray.origin) > (reach + sphere.radius) ** 2) continue
      hits.length = 0
      ray.intersectObject(m.root, true, hits)
      if (hits.length && hits[0].distance < ray.far) {
        selected = id
        ray.far = hits[0].distance
      }
    }
    if (selected == null) return rows.has(cached?.id) ? cached.id : undefined
    const block = bot.blockAtCursor?.(reach)
    if (block?.intersect && bot.entity?.position) {
      const eye = bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0)
      if (eye.distanceTo(block.intersect) + .05 < ray.far) return
    }
    return selected
  }
  const steer = () => {
    if (!mounted || !bot.entity) return
    const yaw = Math.round((Math.PI - bot.entity.yaw) * 32768 / Math.PI)
    send([3, playing() ? keys : 0, yaw >> 8, yaw & 255])
  }
  function key (e) {
    const down = e.type === 'keydown'
    if (book?.open && down && ['KeyP', 'Escape'].includes(e.code)) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) book.close()
      return
    }
    if (e.code === 'F3') f3 = down
    const bit = controls.indexOf(e.code)
    if (!down && bit >= 0) keys &= ~(1 << bit)
    if (!playing() || e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return
    if (ridingRail && e.code === 'Space') {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (down && !e.repeat) send([11])
      return
    }
    if (mounted && bit >= 0) {
      if (down) keys |= 1 << bit
      if (!e.repeat) steer()
    }
    if (down && e.code === 'KeyP' && !f3 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) send([6])
    }
    if (mounted && down && e.code === 'KeyR' && !e.repeat) {
      e.preventDefault()
      e.stopImmediatePropagation()
      send([5])
    }
    if (aiming && down && e.code === 'Escape') send([4])
  }
  function click (e) {
    if (!playing() || ![0, 2].includes(e.button) || (e.isTrusted && !document.pointerLockElement)) return
    const id = pick(aiming ? 24 : 3.5)
    const action = aiming ? 2 : e.button === 0 ? 12 : 13
    // Leave capture balls, tools and ordinary entity use to the vanilla path.
    if (!aiming && (id == null || (action === 13 && id !== mine))) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (performance.now() >= blockClickUntil) {
      blockClickUntil = performance.now() + (aiming ? 330 : 70)
      if (id == null) send([2])
      else {
        send([action, id >>> 24, id >>> 16, id >>> 8, id])
        if (action === 12) bot.swingArm?.('right')
      }
    }
  }
  const clear = () => { keys = 0; f3 = false; steer() }
  function draw (time) {
    if (time - last > 4000) return detach()
    if (previous) framePeak = Math.max(framePeak, time - previous)
    previous = time
    frames++
    if (time - sample >= 1000) {
      fps = Math.round(frames * 1000 / (time - sample))
      peak = Math.round(framePeak)
      frames = framePeak = 0
      sample = time
    }
    const camera = getWorld()?.camera
    if (camera?.isPerspectiveCamera) frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const renderer = getWorld()?.entities?.entities
    for (const [id, m] of models) {
      if (renderer?.[id] !== m.entity || rows.get(id)?.form !== m.form) {
        m.dispose()
        models.delete(id)
      }
    }
    for (const [id, row] of rows) {
      const entity = renderer?.[id]
      if (!entity?.children || !bot.entities?.[id] || bot.entities[id].name !== 'pig') continue
      if (models.has(id) && !entity.visible) continue
      if (models.has(id) && camera?.isPerspectiveCamera) {
        sphere.center.setFromMatrixPosition(entity.matrixWorld)
        sphere.radius = row.form.scale * 2
        if (!frustum.intersectsSphere(sphere)) continue
      }
      if (!models.has(id)) models.set(id, model(entity, row.form))
      models.get(id).update(time + id * 49, row.attacking)
    }
    loop = requestAnimationFrame(draw)
  }
  function refresh () {
    steer()
    book?.sync(rows.get(mine))
    hud.hidden = !playing() || document.hidden
    label.hidden = true
    if (hud.hidden) { keys = 0; return }
    const picked = pick(24)
    const target = aiming && picked == null ? bot.entityAtCursor?.(24) : null
    const direct = picked ?? (rows.has(target?.id) ? target.id : focus)
    if (rows.has(direct)) { held = direct; heldUntil = performance.now() + 180 }
    const found = rows.get(direct ?? (performance.now() < heldUntil ? held : undefined))
    const pet = rows.get(mine)
    const lines = [habitat + '   •   P  ' + count + '/3']
    if (f3) lines.push(fps + ' FPS • worst frame ' + peak + ' ms • ' + models.size + ' forms')
    if (ridingRail) lines.push('Space • Step off the train')
    if (boost) lines.push('2× catch   •   ' + boost + 's')
    if (pet) lines.push(pet.form.name + '  Lv ' + pet.level + '   ' + pet.hp + '/' + pet.form.hp + ' HP' +
      (pet.rest ? '   ' + Math.ceil(pet.rest / 20) + 's' : ''))
    if (found) {
      label.hidden = false
      label.textContent = found.form.name + '  •  Lv ' + found.level + '  •  ' + found.hp + '/' + found.form.hp + ' HP'
    }
    if (aiming) lines.push('◎ ' + (pet?.move ?? 'Aim') + ' → ' + (found?.form.name ?? target?.username ?? target?.name ?? 'Click target'))
    else if (mounted) lines.push('WASD   •   R aim   •   Shift exit' + (pet?.form.motion === 'soar' ? '\nSpace rise   •   Ctrl dive' : pet?.form.motion === 'land' ? '\nSpace jump' : ''))
    else if (found && found !== pet) lines.push(found.wild ? 'Wild   •   ' + ({ shy: 'Passive', guard: 'Defensive', hunt: 'Predator' })[found.form.mood] : 'Companion')
    else if (found) lines.push(('land boat soar'.split(' ').includes(found.form.motion) ? 'Right-click ride • ' : '') + 'Left-click aim • ' + found.move)
    hud.style.borderLeftColor = aiming ? '#ffbd59' : '#83e6b1'
    const text = lines.join('\n')
    if (hud.textContent !== text) hud.textContent = text
  }
  function detach () {
    clearInterval(timer)
    cancelAnimationFrame(loop)
    for (const m of models.values()) m.dispose()
    models.clear()
    book?.close()
    sound?.dispose()
    label?.remove()
    hud?.remove()
    hud = undefined
    window.removeEventListener('keydown', key, true)
    window.removeEventListener('keyup', key, true)
    window.removeEventListener('mousedown', click, true)
    window.removeEventListener('blur', clear)
    ridingRail = mounted = aiming = false
    keys = 0
  }
  client.once('login', () => client.writeChannel?.('minecraft:register', [channel]))
  client.once('end', detach)
  client.on('custom_payload', packet => {
    if (packet.channel !== channel || !packet.data || packet.data.length > 32766) return
    const [header, ...list] = Buffer.from(packet.data).toString().split('\n')
    if (header === '!rail1' || header === '!rail0') {
      ridingRail = header === '!rail1'
      return
    }
    if (header === '!book') {
      if (hud && (playing() || book.open)) book.show(list)
      return
    }
    if (header.startsWith('!')) return sound?.play(header)
    const fields = header.split('|')
    const delta = fields.length === 8 && fields[7] === 'd'
    if ((!delta && ![5, 7].includes(fields.length)) || list.length > 232) return
    last = performance.now()
    habitat = fields[0]
    focus = fields.length >= 7 && Number(fields[5]) >= 0 ? Number(fields[5]) : undefined
    boost = Number(fields[6]) || 0
    mine = Number(fields[1])
    aiming = fields[2] === '1'
    mounted = fields[3] === '1'
    if (!mounted) keys = 0
    count = Number(fields[4])
    if (!delta) rows = new Map()
    for (const line of list) {
      if (line.startsWith('-')) { rows.delete(-Number(line)); continue }
      const [id, species, hp, wild, attack, rest, level, move] = line.split('|')
      if (Object.hasOwn(forms, species)) rows.set(+id, { form: forms[species], hp: +hp, wild: wild === '1', attacking: attack === '1', rest: +rest, level: +level || 5, move: move || forms[species].move })
    }
    if (hud) return
    sample = last
    hud = document.createElement('div')
    hud.style.cssText = 'position:fixed;left:12px;top:13%;z-index:28;pointer-events:none;white-space:pre-line;background:#071d20df;color:#fff;border-left:3px solid #83e6b1;padding:8px 12px;border-radius:3px;font:600 clamp(11px,1vw,15px)/1.55 monospace'
    label = document.createElement('div')
    label.hidden = true
    label.style.cssText = 'position:fixed;left:50%;top:calc(50% - 62px);transform:translateX(-50%);padding:6px 10px;border-radius:4px;background:#081c20eb;color:#fff4cc;font:bold 14px monospace;pointer-events:none;white-space:nowrap;z-index:28'
    document.body.append(hud, label)
    book = journalUI(modals, send, () => mounted)
    sound = music()
    window.addEventListener('keydown', key, true)
    window.addEventListener('keyup', key, true)
    window.addEventListener('mousedown', click, true)
    window.addEventListener('blur', clear)
    timer = setInterval(refresh, 100)
    loop = requestAnimationFrame(draw)
  })
}
