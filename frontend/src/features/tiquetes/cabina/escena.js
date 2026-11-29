// Escena 3D de la cabina (Three.js). Es el prototipo `index.html` del equipo convertido en módulo: misma estética (fuselaje de
// cristal, asientos procedurales, vistas Exterior / Cabina / Mi asiento / Corte), pero
//   · las sillas salen de los datos REALES del backend (fila, columna, clase, estado) y no de 120 sillas simuladas;
//   · el largo del fuselaje se ajusta a las filas (150 sillas nacional, 250 internacional);
//   · no toca el DOM de la página: dibuja dentro de `contenedor` y avisa a React con callbacks;
//   · se puede destruir limpiamente (React la monta y desmonta).
// Se importa con `import()` dinámico desde `Cabina3D.jsx`, así Three.js solo se descarga cuando se abre una cabina.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { LETRAS, posicionDe } from '../rules'
import { distribucion, estadoDe, ETIQUETA_ESTADO, ESTADO_3D, posicionX } from './modelo'

// Colores por estado: gris metálico (la mía), verde neón (libre), carmesí (no disponible), ámbar (reservada),
// azul pizarra (libre de otra clase: se ve pero no se elige) y cian (elegida sin confirmar).
const c = (hex) => new THREE.Color(hex)
const ESTILO = {
  current: { color: c(0xbcc5d3), emissive: c(0x3b4556), ei: 0.3, metal: 0.9, rough: 0.28, accent: c(0xe6ecf7), light: 0xdfe7f5 },
  available: { color: c(0x12c777), emissive: c(0x00ff9a), ei: 0.38, metal: 0.1, rough: 0.45, accent: c(0x6bffc4), light: 0x19e68c },
  occupied: { color: c(0xb80f2b), emissive: c(0xff1a47), ei: 0.3, metal: 0.1, rough: 0.5, accent: c(0xff5a7a), light: 0xff3b5c },
  reserved: { color: c(0xc98a14), emissive: c(0xffb020), ei: 0.3, metal: 0.1, rough: 0.5, accent: c(0xffd37a), light: 0xffb020 },
  other: { color: c(0x4a5d80), emissive: c(0x2a3a5c), ei: 0.22, metal: 0.2, rough: 0.55, accent: c(0x8da2cc), light: 0x8da2cc },
  chosen: { color: c(0x1d9bd6), emissive: c(0x6ee7ff), ei: 0.5, metal: 0.15, rough: 0.4, accent: c(0xbdf3ff), light: 0x6ee7ff },
}

const R = 2.7 // radio del fuselaje
const FLOOR_Y = -1.35 // altura del piso de la cabina

function hayEfectoTinte(estado) {
  return estado === ESTADO_3D.available || estado === ESTADO_3D.chosen
}

/**
 * Crea la escena dentro de `contenedor`.
 *  asientos : AsientoMapaOut[] del backend
 *  elegida  : id de la silla elegida (sin confirmar) o null
 *  pins     : { actual, seleccion, tip } elementos DOM que la escena posiciona cada cuadro
 *  alSeleccionar(asiento|null) : se pulsó una silla en la escena
 *  → controlador { vista, seleccionar, limpiar, corte, actualizar, destruir }
 */
export function crearEscena({ contenedor, asientos, elegida = null, pins, alSeleccionar }) {
  const dist = distribucion(asientos)
  const { z0: Z0, z1: Z1 } = dist
  const NOSE_END = Z0 + 8
  const TAIL_START = Z1 - 9

  let ancho = Math.max(contenedor.clientWidth, 320)
  let alto = Math.max(contenedor.clientHeight, 320)
  let vivo = true

  // ---------------------------------------------------------------- renderer, escena, cámara
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, asientos.length > 160 ? 1.5 : 2)
  renderer.setPixelRatio(pixelRatio())
  renderer.setSize(ancho, alto)
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.localClippingEnabled = true
  contenedor.appendChild(renderer.domElement)
  const canvas = renderer.domElement
  canvas.style.display = 'block'
  canvas.style.touchAction = 'none'
  canvas.style.outline = 'none'
  canvas.style.cursor = 'grab'

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const entorno = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = entorno.texture
  scene.environmentIntensity = 0.55
  const camera = new THREE.PerspectiveCamera(45, ancho / alto, 0.05, 600)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.07
  controls.minDistance = 1.6
  controls.maxDistance = 140
  controls.maxPolarAngle = Math.PI * 0.92
  controls.screenSpacePanning = true
  controls.rotateSpeed = 0.7
  controls.panSpeed = 0.8

  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b1224, 0.7))
  const sol = new THREE.DirectionalLight(0xffffff, 1.5)
  sol.position.set(12, 24, -10)
  scene.add(sol)
  for (let z = dist.zPrimera; z <= dist.zUltima + 4; z += 8) {
    const p = new THREE.PointLight(0xdce9ff, 10, 14, 2)
    p.position.set(0, 0.9, z)
    scene.add(p)
  }
  const luzHover = new THREE.PointLight(0x19e68c, 0, 4.5, 2)
  scene.add(luzHover)

  // ---------------------------------------------------------------- fuselaje de cristal
  const hullRadius = (z) => {
    if (z < NOSE_END) { const t = (NOSE_END - z) / (NOSE_END - Z0); return R * Math.sqrt(Math.max(0, 1 - t * t)) }
    if (z > TAIL_START) { const t = (z - TAIL_START) / (Z1 - TAIL_START); const s = t * t * (3 - 2 * t); return R + (0.35 - R) * s }
    return R
  }
  const planoCorte = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100) // recorta lo que esté por encima de y = constante
  const exterior = new THREE.Group()
  const cabina = new THREE.Group()
  const techo = new THREE.Group()
  cabina.add(techo)
  scene.add(exterior, cabina)

  const matCasco = new THREE.MeshPhysicalMaterial({
    color: 0x8fd3ff, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.1, side: THREE.DoubleSide,
    depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.05, clippingPlanes: [planoCorte],
  })
  const matCuaderna = new THREE.MeshBasicMaterial({ color: 0x7fdcff, transparent: true, opacity: 0.5, clippingPlanes: [planoCorte] })
  const matLinea = new THREE.LineBasicMaterial({ color: 0x7fdcff, transparent: true, opacity: 0.22, clippingPlanes: [planoCorte] })
  const matBorde = new THREE.LineBasicMaterial({ color: 0x7fdcff, transparent: true, opacity: 0.5 })

  {
    const pts = []
    const pasos = Math.round(Z1 - Z0) * 2
    for (let i = 0; i <= pasos; i++) {
      const z = Z0 + ((Z1 - Z0) * i) / pasos
      pts.push(new THREE.Vector2(Math.max(hullRadius(z), 0.001), z))
    }
    const casco = new THREE.Mesh(new THREE.LatheGeometry(pts, 72), matCasco)
    casco.rotation.x = Math.PI / 2 // el eje de revolución pasa a ser Z (largo del avión)
    exterior.add(casco)
    for (let z = Z0 + 1; z <= Z1 - 1; z += 1.5) {
      const r = hullRadius(z)
      if (r < 0.25) continue
      const anillo = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 6, 72), matCuaderna)
      anillo.position.z = z
      exterior.add(anillo)
    }
    const arr = []
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2
      for (let z = Z0 + 0.5; z < Z1 - 0.5; z += 0.5) {
        const r1 = hullRadius(z)
        const r2 = hullRadius(z + 0.5)
        arr.push(Math.cos(ang) * r1, Math.sin(ang) * r1, z, Math.cos(ang) * r2, Math.sin(ang) * r2, z + 0.5)
      }
    }
    const lg = new THREE.BufferGeometry()
    lg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    exterior.add(new THREE.LineSegments(lg, matLinea))
  }

  // alas, estabilizadores, deriva y motores
  const matAla = new THREE.MeshPhysicalMaterial({ color: 0x6aa9ff, roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
  const forma = (puntos, profundidad) => {
    const s = new THREE.Shape()
    s.moveTo(puntos[0][0], puntos[0][1])
    for (let i = 1; i < puntos.length; i++) s.lineTo(puntos[i][0], puntos[i][1])
    s.closePath()
    return new THREE.ExtrudeGeometry(s, { depth: profundidad, bevelEnabled: false })
  }
  const dz = Z1 - 22 // el prototipo tenía el fuselaje de -22 a 22: la cola se corre según el largo real
  const parAlas = (puntos, profundidad, y, z) => {
    const geo = forma(puntos, profundidad)
    const bordes = new THREE.EdgesGeometry(geo)
    for (const sx of [1, -1]) {
      const m = new THREE.Mesh(geo, matAla)
      m.rotation.x = Math.PI / 2
      m.position.set(0, y, z)
      m.scale.x = sx
      m.add(new THREE.LineSegments(bordes, matBorde))
      exterior.add(m)
    }
  }
  parAlas([[2.2, -2.2], [19, 6.2], [19, 8.4], [2.2, 4.6]], 0.12, -0.9, 0)
  parAlas([[0.6, 0], [7, 2.6], [7, 3.8], [0.6, 3.0]], 0.1, 0.2, 15.9 + dz)
  {
    const deriva = forma([[11 + dz, 2.0], [17.2 + dz, 6.8], [20.4 + dz, 6.8], [20.4 + dz, 0.5]], 0.12)
    deriva.translate(0, 0, -0.06)
    deriva.rotateY(-Math.PI / 2)
    const m = new THREE.Mesh(deriva, matAla)
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(deriva), matBorde))
    exterior.add(m)
  }
  {
    const matMotor = new THREE.MeshStandardMaterial({ color: 0x2a3b52, metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide })
    const matBrillo = new THREE.MeshBasicMaterial({ color: 0x6ee7ff })
    for (const sx of [1, -1]) {
      const e = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.46, 2.4, 40, 1, true), matMotor)
      e.rotation.x = Math.PI / 2
      e.position.set(sx * 7.2, -1.55, -0.6)
      exterior.add(e)
      const anillo = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 8, 40), matBrillo)
      anillo.position.set(sx * 7.2, -1.55, -1.8)
      exterior.add(anillo)
      const fan = new THREE.Mesh(new THREE.CircleGeometry(0.46, 32), new THREE.MeshStandardMaterial({ color: 0x0b121c, metalness: 0.9, roughness: 0.4 }))
      fan.position.set(sx * 7.2, -1.55, -1.45)
      fan.rotation.y = Math.PI
      exterior.add(fan)
    }
  }

  // ---------------------------------------------------------------- interior
  const filas = [...dist.filas.entries()].sort(([a], [b]) => a - b)
  const zFila = (n) => dist.filas.get(n).z
  const pisoDesde = dist.zPrimera - 2.3
  const pisoHasta = dist.zUltima + 1.2
  {
    const piso = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, pisoHasta - pisoDesde), new THREE.MeshStandardMaterial({ color: 0x0f1826, metalness: 0.6, roughness: 0.55 }))
    piso.position.set(0, FLOOR_Y - 0.06, (pisoDesde + pisoHasta) / 2)
    cabina.add(piso)
    const matFranja = new THREE.MeshBasicMaterial({ color: 0x6ee7ff, transparent: true, opacity: 0.8 })
    for (const sx of [-1, 1]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.008, pisoHasta - pisoDesde - 0.9), matFranja)
      s.position.set(sx * 0.33, FLOOR_Y + 0.005, (pisoDesde + pisoHasta) / 2)
      cabina.add(s)
    }
    if (dist.corte !== null) {
      const limite = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.008, 0.035), new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.85 }))
      limite.position.set(0, FLOOR_Y + 0.007, dist.corte)
      cabina.add(limite)
    }
  }

  const rectRedondeado = (w, h, r) => {
    const s = new THREE.Shape()
    const x = -w / 2
    const y = -h / 2
    s.moveTo(x + r, y)
    s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r)
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r)
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y)
    return new THREE.ShapeGeometry(s)
  }
  {
    const geoVentana = rectRedondeado(0.26, 0.36, 0.1)
    const geoMarco = rectRedondeado(0.32, 0.42, 0.12)
    const matVentana = new THREE.MeshBasicMaterial({ color: 0xa9e1ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })
    const matMarco = new THREE.MeshBasicMaterial({ color: 0x0b1424, side: THREE.DoubleSide })
    const wy = -0.15
    const wx = Math.sqrt(R * R - wy * wy) - 0.03
    for (const [, f] of filas) {
      for (const sx of [-1, 1]) {
        const rot = sx < 0 ? Math.PI / 2 : -Math.PI / 2
        const marco = new THREE.Mesh(geoMarco, matMarco)
        marco.position.set(sx * (wx + 0.004), wy, f.z); marco.rotation.y = rot
        const v = new THREE.Mesh(geoVentana, matVentana)
        v.position.set(sx * wx, wy, f.z); v.rotation.y = rot
        cabina.add(marco, v)
      }
    }
  }

  const cajaConBordes = (w, h, d, x, y, z, padre, color = 0x7fdcff, relleno = 0.05) => {
    const geo = new THREE.BoxGeometry(w, h, d)
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: relleno, depthWrite: false }))
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.45 })))
    m.position.set(x, y, z)
    padre.add(m)
  }
  for (let z = dist.zPrimera - 1.2; z < dist.zUltima + 0.4; z += 2.4) {
    for (const sx of [-1, 1]) cajaConBordes(1.1, 0.42, 2.3, sx * 1.55, 1.15, z + 1.15, techo, 0x7fdcff, 0.04)
  }
  {
    const matLed = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.85 })
    for (const sx of [-1, 1]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, pisoHasta - pisoDesde - 0.9), matLed)
      led.position.set(sx * 0.7, 2.3, (pisoDesde + pisoHasta) / 2)
      techo.add(led)
    }
  }
  for (const sx of [-1, 1]) {
    if (dist.corte !== null) cajaConBordes(0.9, 1.5, 0.8, sx * 1.85, FLOOR_Y + 0.75, dist.corte, cabina, 0xffc857, 0.06) // cocina
    cajaConBordes(0.9, 1.6, 0.8, sx * 1.85, FLOOR_Y + 0.8, dist.zUltima + 0.8, cabina, 0x9aa8ff, 0.06) // baños
  }

  const texturas = []
  const texturaTexto = (texto, color, fuente) => {
    const cv = document.createElement('canvas')
    cv.width = 128; cv.height = 64
    const x = cv.getContext('2d')
    x.fillStyle = color; x.font = fuente; x.textAlign = 'center'; x.textBaseline = 'middle'
    x.fillText(texto, 64, 34)
    const t = new THREE.CanvasTexture(cv)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    texturas.push(t)
    return t
  }
  const etiquetaPiso = (texto, x, z, w, h, color, fuente, opacidad = 0.85) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texturaTexto(texto, color, fuente), transparent: true, opacity: opacidad, depthWrite: false }))
    m.rotation.x = -Math.PI / 2
    m.position.set(x, FLOOR_Y + 0.012, z)
    cabina.add(m)
  }
  for (const [n, f] of filas) etiquetaPiso(String(n), 0, f.z, 0.46, 0.23, '#9ec5ff', '700 40px Inter, Arial, sans-serif')
  for (const letra of LETRAS) etiquetaPiso(letra, posicionX(letra), dist.zPrimera - 1.25, 0.4, 0.2, '#ffffff', '700 38px Inter, Arial, sans-serif', 0.7)

  // ---------------------------------------------------------------- asientos procedurales (uno por silla real)
  const G = {
    cojin: new RoundedBoxGeometry(0.5, 0.13, 0.54, 5, 0.05),
    respaldo: new RoundedBoxGeometry(0.5, 0.74, 0.13, 5, 0.06),
    cabeza: new RoundedBoxGeometry(0.34, 0.2, 0.11, 5, 0.05),
    ala: new RoundedBoxGeometry(0.1, 0.18, 0.1, 4, 0.04),
    brazo: new RoundedBoxGeometry(0.035, 0.06, 0.4, 3, 0.016),
    soporte: new THREE.BoxGeometry(0.025, 0.12, 0.06),
    pata: new THREE.BoxGeometry(0.04, 0.28, 0.44),
    placa: new THREE.BoxGeometry(0.44, 0.03, 0.48),
    pantalla: new RoundedBoxGeometry(0.3, 0.2, 0.02, 3, 0.008),
    franja: new THREE.BoxGeometry(0.3, 0.02, 0.012),
    led: new THREE.BoxGeometry(0.26, 0.012, 0.012),
    golpe: new THREE.BoxGeometry(0.56, 1.3, 0.74),
  }
  const matMarcoAsiento = new THREE.MeshStandardMaterial({ color: 0x1a2230, metalness: 0.85, roughness: 0.35 })
  const matDorado = new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 0.95, roughness: 0.25 })
  const matPantalla = new THREE.MeshStandardMaterial({ color: 0x03060c, emissive: 0x2b8fd6, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.3 })
  const matGolpe = new THREE.MeshBasicMaterial()
  const poner = (padre, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    padre.add(m)
    return m
  }

  const sillas = []
  const porId = new Map()
  const golpes = []
  for (const a of asientos) {
    const { fila, columna } = posicionDe(a)
    const estado = estadoDe(a, elegida)
    const s = { asiento: a, id: a.id, fila, columna, estado, glow: 0, primera: a.clase === 'primera' }
    const g = new THREE.Group()
    const cuerpo = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.15 })
    const acento = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1, roughness: 0.4 })
    const matBrazo = s.primera ? matDorado : matMarcoAsiento
    const TILT = 0.12
    poner(g, G.pata, matMarcoAsiento, -0.18, 0.14, 0.04)
    poner(g, G.pata, matMarcoAsiento, 0.18, 0.14, 0.04)
    poner(g, G.placa, matMarcoAsiento, 0, 0.285, 0.02)
    poner(g, G.cojin, cuerpo, 0, 0.35, -0.03, 0.05, 0, 0)
    poner(g, G.respaldo, cuerpo, 0, 0.78, 0.255, TILT, 0, 0)
    poner(g, G.cabeza, cuerpo, 0, 1.2, 0.305, TILT, 0, 0)
    poner(g, G.ala, cuerpo, -0.185, 1.2, 0.255, TILT, -0.5, 0)
    poner(g, G.ala, cuerpo, 0.185, 1.2, 0.255, TILT, 0.5, 0)
    for (const sx of [-1, 1]) {
      poner(g, G.brazo, matBrazo, sx * 0.268, 0.54, 0.04)
      poner(g, G.soporte, matMarcoAsiento, sx * 0.268, 0.47, 0.2)
    }
    poner(g, G.pantalla, matPantalla, 0, 0.88, 0.35, TILT)
    poner(g, G.franja, acento, 0, 1.22, 0.368, TILT)
    poner(g, G.led, acento, 0, 0.372, -0.303, 0.05)
    if (s.primera) g.scale.set(1, 1.1, 1.12)

    const golpe = new THREE.Mesh(G.golpe, matGolpe) // volumen invisible para el raycasting
    golpe.position.set(0, 0.65, 0.05)
    golpe.visible = false
    golpe.userData.silla = s
    g.add(golpe)
    golpes.push(golpe)

    const x = posicionX(columna)
    const z = zFila(fila)
    g.position.set(x, FLOOR_Y, z)
    cabina.add(g)
    s.cuerpo = cuerpo
    s.acento = acento
    s.pos = new THREE.Vector3(x, FLOOR_Y, z)
    const E = ESTILO[estado]
    cuerpo.color.copy(E.color); cuerpo.emissive.copy(E.emissive)
    cuerpo.metalness = E.metal; cuerpo.roughness = E.rough; cuerpo.emissiveIntensity = E.ei
    acento.color.copy(E.accent); acento.emissive.copy(E.accent)
    sillas.push(s)
    porId.set(a.id, s)
  }

  // ---------------------------------------------------------------- entorno (suelo holográfico + estrellas)
  {
    const lado = 1024
    const cv = document.createElement('canvas'); cv.width = cv.height = lado
    const x = cv.getContext('2d')
    x.strokeStyle = 'rgba(110,200,255,0.55)'; x.lineWidth = 2
    const n = 32
    for (let i = 0; i <= n; i++) {
      const p = (i * lado) / n
      x.beginPath(); x.moveTo(p, 0); x.lineTo(p, lado); x.stroke()
      x.beginPath(); x.moveTo(0, p); x.lineTo(lado, p); x.stroke()
    }
    x.globalCompositeOperation = 'destination-in'
    const gr = x.createRadialGradient(lado / 2, lado / 2, 0, lado / 2, lado / 2, lado / 2)
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = gr; x.fillRect(0, 0, lado, lado)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
    texturas.push(tex)
    const suelo = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55 }))
    suelo.rotation.x = -Math.PI / 2
    suelo.position.y = -6
    scene.add(suelo)

    const c2 = document.createElement('canvas'); c2.width = c2.height = 256
    const x2 = c2.getContext('2d')
    const g2 = x2.createRadialGradient(128, 128, 0, 128, 128, 128)
    g2.addColorStop(0, 'rgba(70,140,255,.45)'); g2.addColorStop(1, 'rgba(70,140,255,0)')
    x2.fillStyle = g2; x2.fillRect(0, 0, 256, 256)
    const texBrillo = new THREE.CanvasTexture(c2); texBrillo.colorSpace = THREE.SRGBColorSpace
    texturas.push(texBrillo)
    const brillo = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({ map: texBrillo, transparent: true, depthWrite: false }))
    brillo.rotation.x = -Math.PI / 2
    brillo.position.y = -5.95
    scene.add(brillo)

    const N = 700
    const pos = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      const r = 90 + Math.random() * 120
      const th = Math.random() * Math.PI * 2
      const ph = Math.acos(2 * Math.random() - 1)
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th)
      pos[i * 3 + 1] = Math.abs(r * Math.cos(ph)) * 0.8 - 10
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th)
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0x9fc0ff, size: 0.45, transparent: true, opacity: 0.6, fog: false })))
  }

  // ---------------------------------------------------------------- efectos de selección (anillo + haz)
  const efectoSel = new THREE.Group()
  efectoSel.visible = false
  scene.add(efectoSel)
  const matAnillo = () => new THREE.MeshBasicMaterial({ color: 0x6ee7ff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })
  const anillo1 = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.34, 64), matAnillo())
  const anillo2 = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.34, 64), matAnillo())
  anillo1.rotation.x = anillo2.rotation.x = -Math.PI / 2
  anillo1.position.y = anillo2.position.y = 0.025
  const haz = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.3, 1.7, 40, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x6ee7ff, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  )
  haz.position.y = 0.85
  efectoSel.add(anillo1, anillo2, haz)

  // ---------------------------------------------------------------- cámara: poses y animaciones
  let tween = null
  let usuarioMovio = false
  const volarA = (pos, objetivo, dur = 1.2) => {
    const dist2 = camera.position.distanceTo(pos)
    tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos.clone(), t1: objetivo.clone(), dur, e: 0, lift: Math.min(dist2 * 0.1, 3.5) }
  }
  const avanzarTween = (dt) => {
    if (!tween) return
    tween.e += dt
    const k = Math.min(tween.e / tween.dur, 1)
    const s = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
    camera.position.lerpVectors(tween.p0, tween.p1, s)
    camera.position.y += Math.sin(Math.PI * s) * tween.lift
    controls.target.lerpVectors(tween.t0, tween.t1, s)
    if (k >= 1) tween = null
  }
  controls.addEventListener('start', () => { tween = null; usuarioMovio = true })

  const poseExterior = () => {
    const aspect = camera.aspect
    const largo = (Z1 - Z0) / 44
    const D = (aspect >= 1.3 ? 40 : 40 * Math.pow(Math.min(1.9, 1.3 / aspect), 0.8)) * Math.max(largo, 0.75)
    const az = THREE.MathUtils.degToRad(55)
    const el = THREE.MathUtils.degToRad(26)
    return { pos: new THREE.Vector3(Math.sin(az) * Math.cos(el) * D, Math.sin(el) * D, -Math.cos(az) * Math.cos(el) * D), objetivo: new THREE.Vector3(0, -0.5, 0) }
  }
  const poseCabina = () => ({ pos: new THREE.Vector3(0, 0.9, dist.zUltima + 0.8), objetivo: new THREE.Vector3(0, -0.4, dist.zUltima - 15.2) })
  const poseSilla = (s) => {
    const p = s.pos
    const lado = Math.sign(p.x) || 1
    return { pos: new THREE.Vector3(p.x - lado * 1.5, p.y + 0.55 + 3.4, p.z - 1.3), objetivo: new THREE.Vector3(p.x, p.y + 0.55, p.z) }
  }

  // ---------------------------------------------------------------- selección, hover y raycasting
  let seleccionada = null
  let hover = null
  const raycaster = new THREE.Raycaster()
  const puntero = new THREE.Vector2()
  const elegir = (s, volar = true) => {
    seleccionada = s
    if (s && volar) { const p = poseSilla(s); volarA(p.pos, p.objetivo) }
    alSeleccionar?.(s ? s.asiento : null)
  }
  const buscar = (cx, cy) => {
    const r = canvas.getBoundingClientRect()
    puntero.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
    raycaster.setFromCamera(puntero, camera)
    const hits = raycaster.intersectObjects(golpes, false)
    return hits.length ? hits[0].object.userData.silla : null
  }
  const mostrarTip = (s, x = 0, y = 0) => {
    const tip = pins?.tip
    if (s !== hover) {
      hover = s
      canvas.style.cursor = s ? (hayEfectoTinte(s.estado) ? 'pointer' : s.estado === ESTADO_3D.current ? 'default' : 'not-allowed') : 'grab'
      if (s && tip) {
        tip.replaceChildren()
        const b = document.createElement('b'); b.textContent = s.asiento.numero
        const d = document.createElement('i'); d.className = `c3d-dot c3d-dot--${s.estado}`
        tip.append(b, d, document.createTextNode(`${ETIQUETA_ESTADO[s.estado]}${hayEfectoTinte(s.estado) ? ' · clic para elegir' : ''}`))
      }
    }
    if (!tip) return
    if (s) {
      const caja = contenedor.getBoundingClientRect()
      const px = x - caja.left
      const py = y - caja.top
      const tx = px + 16 > caja.width - 230 ? px - 200 : px + 16
      tip.style.transform = `translate(${tx}px, ${py + 18}px)`
      tip.classList.add('on')
    } else tip.classList.remove('on')
  }

  let pendiente = null
  const alMover = (e) => {
    if (e.pointerType !== 'mouse') return
    if (e.buttons) { pendiente = null; mostrarTip(null); return }
    pendiente = { x: e.clientX, y: e.clientY }
  }
  const alSalir = () => { pendiente = null; mostrarTip(null) }
  const abajo = new Set()
  let toque = null
  const alBajar = (e) => {
    abajo.add(e.pointerId)
    if (abajo.size === 1) toque = { x: e.clientX, y: e.clientY, t: performance.now(), ok: e.button === 0 }
    else if (toque) toque.ok = false
    pendiente = null
    mostrarTip(null)
    canvas.style.cursor = 'grabbing'
  }
  const alSubir = (e) => {
    abajo.delete(e.pointerId)
    canvas.style.cursor = 'grab'
    if (toque && toque.ok) {
      const movio = Math.hypot(e.clientX - toque.x, e.clientY - toque.y)
      if (movio < 6 && performance.now() - toque.t < 600) {
        const s = buscar(e.clientX, e.clientY)
        if (s) elegir(s)
      }
    }
    if (abajo.size === 0) toque = null
  }
  const alCancelar = (e) => { abajo.delete(e.pointerId); toque = null }
  canvas.addEventListener('pointermove', alMover)
  canvas.addEventListener('pointerleave', alSalir)
  canvas.addEventListener('pointerdown', alBajar)
  canvas.addEventListener('pointerup', alSubir)
  canvas.addEventListener('pointercancel', alCancelar)

  // ---------------------------------------------------------------- bucle
  const proy = new THREE.Vector3()
  const colocarPin = (pin, s) => {
    if (!pin) return
    if (!s) { pin.classList.remove('on'); return }
    proy.copy(s.pos); proy.y += 1.75
    proy.project(camera)
    const visible = proy.z > -1 && proy.z < 1 && Math.abs(proy.x) < 1.1 && Math.abs(proy.y) < 1.1
    pin.style.transform = `translate3d(${(proy.x * 0.5 + 0.5) * ancho}px, ${(-proy.y * 0.5 + 0.5) * alto}px, 0) translate(-50%, -100%)`
    pin.classList.toggle('on', visible)
  }
  const reloj = new THREE.Clock()
  const tmp = new THREE.Color()
  let raf = 0
  const animar = () => {
    if (!vivo) return
    raf = requestAnimationFrame(animar)
    const dt = Math.min(reloj.getDelta(), 0.05)
    const t = reloj.elapsedTime
    avanzarTween(dt)
    controls.update()
    camera.updateMatrixWorld()
    if (pendiente) { const p = pendiente; pendiente = null; mostrarTip(buscar(p.x, p.y), p.x, p.y) }

    const k = 1 - Math.pow(0.02, dt)
    for (const s of sillas) {
      const E = ESTILO[s.estado]
      const m = s.cuerpo
      const a = s.acento
      m.color.lerp(E.color, k); m.emissive.lerp(E.emissive, k)
      m.metalness += (E.metal - m.metalness) * k; m.roughness += (E.rough - m.roughness) * k
      a.color.lerp(E.accent, k); a.emissive.lerp(E.accent, k)
      const objetivo = (s === hover ? (hayEfectoTinte(s.estado) ? 1 : 0.35) : 0) + (s === seleccionada ? 0.55 : 0)
      s.glow += (objetivo - s.glow) * Math.min(1, dt * 12)
      m.emissiveIntensity = E.ei + s.glow * 0.85
      a.emissiveIntensity = 1 + s.glow * 1.6
    }
    if (hover) {
      luzHover.position.set(hover.pos.x, hover.pos.y + 1.25, hover.pos.z - 0.25)
      tmp.setHex(ESTILO[hover.estado].light)
      luzHover.color.lerp(tmp, 0.25)
    }
    luzHover.intensity += ((hover ? (hayEfectoTinte(hover.estado) ? 9 : 3) : 0) - luzHover.intensity) * Math.min(1, dt * 10)

    if (seleccionada) {
      efectoSel.visible = true
      efectoSel.position.copy(seleccionada.pos)
      const pulso = (t * 0.9) % 1
      anillo2.scale.setScalar(1 + pulso)
      anillo2.material.opacity = 0.7 * (1 - pulso)
      haz.material.opacity = 0.09 + 0.04 * Math.sin(t * 3)
    } else efectoSel.visible = false

    colocarPin(pins?.actual, sillas.find((s) => s.estado === ESTADO_3D.current))
    colocarPin(pins?.seleccion, seleccionada && seleccionada.estado !== ESTADO_3D.current ? seleccionada : null)
    renderer.render(scene, camera)
  }

  const redimensionar = () => {
    if (!vivo) return
    ancho = Math.max(contenedor.clientWidth, 320)
    alto = Math.max(contenedor.clientHeight, 320)
    renderer.setPixelRatio(pixelRatio())
    renderer.setSize(ancho, alto)
    camera.aspect = ancho / alto
    camera.updateProjectionMatrix()
    if (!usuarioMovio && !tween) { const p = poseExterior(); camera.position.copy(p.pos); controls.target.copy(p.objetivo) }
  }
  const observador = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(redimensionar) : null
  observador?.observe(contenedor)

  // Entrada: la cámara llega desde lejos hasta la vista exterior
  {
    const p = poseExterior()
    camera.position.copy(p.pos).multiplyScalar(1.8).add(new THREE.Vector3(-10, 16, 0))
    controls.target.copy(p.objetivo)
    controls.update()
    volarA(p.pos, p.objetivo, 2.8)
  }
  animar()

  // ---------------------------------------------------------------- controlador
  let corteActivo = false
  return {
    /** 'exterior' | 'cabina' */
    vista(nombre) {
      const p = nombre === 'cabina' ? poseCabina() : poseExterior()
      volarA(p.pos, p.objetivo, 1.5)
    },
    /** Selecciona y enfoca una silla por id del backend (abre su tarjeta en React). */
    seleccionar(id) {
      const s = porId.get(id)
      if (s) elegir(s)
    },
    limpiar() { seleccionada = null },
    /** Corta el techo del fuselaje. */
    corte(activo) {
      corteActivo = activo ?? !corteActivo
      planoCorte.constant = corteActivo ? 0.55 : 100
      techo.visible = !corteActivo
      return corteActivo
    },
    /** Posición en pantalla (px de la ventana) del centro de una silla, o null si queda fuera de cuadro. Sirve para pruebas E2E. */
    pixelDe(id) {
      const s = porId.get(id)
      if (!s) return null
      camera.updateMatrixWorld()
      proy.copy(s.pos); proy.y += 0.35
      proy.project(camera)
      if (proy.z < -1 || proy.z > 1 || Math.abs(proy.x) > 1 || Math.abs(proy.y) > 1) return null
      const r = canvas.getBoundingClientRect()
      return { x: r.left + (proy.x * 0.5 + 0.5) * r.width, y: r.top + (-proy.y * 0.5 + 0.5) * r.height }
    },
    /** Actualiza estados sin reconstruir (otra silla elegida, o cambió el mapa). */
    actualizar(nuevos, nuevaElegida = null) {
      for (const a of nuevos) {
        const s = porId.get(a.id)
        if (s) { s.asiento = a; s.estado = estadoDe(a, nuevaElegida) }
      }
    },
    destruir() {
      vivo = false
      cancelAnimationFrame(raf)
      observador?.disconnect()
      for (const [ev, fn] of [['pointermove', alMover], ['pointerleave', alSalir], ['pointerdown', alBajar], ['pointerup', alSubir], ['pointercancel', alCancelar]]) canvas.removeEventListener(ev, fn)
      controls.dispose()
      scene.traverse((o) => {
        o.geometry?.dispose?.()
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
        for (const m of mats) m.dispose?.()
      })
      for (const g of Object.values(G)) g.dispose()
      for (const t of texturas) t.dispose()
      entorno.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.forceContextLoss?.()
      canvas.remove()
    },
  }
}
