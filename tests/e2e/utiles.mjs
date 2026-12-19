// Utilidades de las pruebas en navegador: servidor, navegador y gestos sobre la app.
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

export const PUERTO = Number(process.env.E2E_PUERTO ?? 4173)
export const URL_APP = `http://localhost:${PUERTO}/`

/** Errores de consola y de página de todas las pruebas: la última prueba exige que no haya ninguno. */
export const errores = []

/** La prueba en marcha (la pone un `beforeEach` de `e2e.test.mjs`), para saber en cuál salió cada error. */
export const prueba = { actual: '(preparando)' }

/**
 * `E2E_GC=1` (solo para buscar fallos en local): Chromium expone el recolector de basura y cada página lo llama cada
 * 200 ms, para que salgan enseguida los avisos que dependen de él (como un `VideoFrame` que no se cerró).
 */
const conGc = process.env.E2E_GC === '1'
const argsGc = conGc ? ['--js-flags=--expose-gc'] : []

/**
 * Avisos de consola que no cuentan como error de la app, con su motivo. Decidido con el usuario el 13-11:
 *
 * - «A VideoFrame was garbage collected without being closed»: salía en una de cada tres o cuatro ejecuciones de la
 *   grabación doble (y en `main` tres veces seguidas). Se rastrearon todos los frames que crea o lee la página
 *   (`new VideoFrame`, `clone`, cada `read()` de `MediaStreamTrackProcessor`) con un `FinalizationRegistry`, y ninguno
 *   quedaba sin cerrar cuando salía el aviso; cancelar o parar la lectura de la cámara falsa tampoco lo provoca (probado
 *   aparte). Viene de dentro del Chromium de las pruebas o de su cámara falsa, no de la app. Si algún día se encuentra el
 *   origen en el código de la app, quitarlo de aquí.
 * - «INFO: Created TensorFlow Lite XNNPACK delegate for CPU.»: MediaPipe escribe sus mensajes informativos con
 *   `console.error`; sale con el modelo de la cara de verdad (fase 10). No es un error.
 */
const AVISOS_CONOCIDOS = [/^A VideoFrame was garbage collected without being closed\./, /^INFO: Created TensorFlow Lite XNNPACK delegate for CPU\./]

/** Recoge los errores de consola y de página de `p`, cada uno con la prueba en la que salió. Antes de abrir la página. */
export async function vigilarErrores(p) {
  p.on('pageerror', (e) => errores.push(`pageerror: ${e.message} [${prueba.actual}]`))
  p.on('console', (m) => m.type() === 'error' && !AVISOS_CONOCIDOS.some((r) => r.test(m.text())) && errores.push(`console: ${m.text()} [${prueba.actual}]`))
  if (conGc) await p.addInitScript(() => setInterval(() => globalThis.gc?.(), 200))
}

/** Sirve `dist/` (hay que haber hecho `npm run build`). Devuelve una función para pararlo. */
export async function servirApp() {
  const servidor = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PUERTO), '--strictPort'], {
    stdio: 'ignore',
  })
  const parar = () => servidor.kill()
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(URL_APP)).ok) return parar
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  parar()
  throw new Error(`El servidor no ha arrancado en ${URL_APP}: ¿falta \`npm run build\`?`)
}

export const PUERTO_RELE = Number(process.env.E2E_PUERTO_RELE ?? 8799)
/** Dirección del relé local para la app (`?senal=`: solo se acepta en localhost). */
export const URL_RELE = `ws://127.0.0.1:${PUERTO_RELE}`

/** Levanta el relé de salas (senal/) con `wrangler dev` (workerd). Devuelve una función para pararlo. */
export async function servirRele() {
  const rele = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--config', 'senal/wrangler.jsonc', '--port', String(PUERTO_RELE), '--ip', '127.0.0.1'], {
    stdio: 'ignore',
  })
  const parar = () => rele.kill()
  for (let i = 0; i < 300; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PUERTO_RELE}/salud`)).ok) return parar
    } catch {
      /* arrancando */
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  parar()
  throw new Error('El relé de salas no ha arrancado')
}

/** `CHROMIUM_PATH` permite usar un Chromium ya instalado en vez del de Playwright. */
export const lanzarNavegador = () => chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: argsGc })

/**
 * Como `lanzarNavegador`, con cámara y micrófono falsos (Chromium genera una imagen en movimiento y un pitido cada
 * 0,5 s) y los permisos concedidos sin preguntar: para el laboratorio de grabación y lo que se construya sobre él.
 * Con `audio` (un WAV, p. ej. de `wavRuido`), el micrófono falso da ese archivo en bucle en lugar del pitido.
 */
export const lanzarNavegadorConCamaraFalsa = ({ audio } = {}) =>
  chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      ...(audio ? [`--use-file-for-fake-audio-capture=${audio}`] : []),
      ...argsGc,
    ],
  })

/**
 * Escribe en `ruta` un WAV de `segundos` de ruido flojo (48 kHz, mono, 16 bits, semilla fija). El pitido del micrófono
 * falso de Chromium (cada 0,5 s) se parece a veces a la secuencia de la fase 4 (calidad hasta ~60 en un 5 % de las
 * posiciones, medido el 19-12-2026) y, como los dos turnos de pitido van a 1,0 y 2,5 s, si casa uno casa el otro: la
 * prueba que espera «no se oye bien» fallaba de vez en cuando. Con este ruido la calidad no pasa de 1.
 */
export function wavRuido(ruta, segundos = 10) {
  const tasa = 48000
  const n = tasa * segundos
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + n * 2, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20) // PCM
  b.writeUInt16LE(1, 22) // mono
  b.writeUInt32LE(tasa, 24)
  b.writeUInt32LE(tasa * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(n * 2, 40)
  let semilla = 12345
  const azar = () => ((semilla = (semilla * 1103515245 + 12345) >>> 0) / 4294967296 - 0.5)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(32767 * 0.02 * (azar() + azar() + azar())), 44 + i * 2)
  writeFileSync(ruta, b)
  return ruta
}

/**
 * Abre la app con un ancho de escritorio (1280) o, con `ancho` por debajo de 800, como un móvil: las pruebas de
 * funcionamiento (seguimiento, huecos, escala…) no dependen del diseño del móvil y van en escritorio, donde todo está a la
 * vista; las que prueban el móvil piden `ancho: 390`. El idioma es es-ES: uPlot lo necesita.
 * `consulta` va tras la dirección (p. ej. `?laboratorio`).
 */
export async function abrirApp(navegador, { ancho = 1280, alto, consulta = '' } = {}) {
  const pagina = await navegador.newPage({
    locale: 'es-ES',
    viewport: { width: ancho, height: alto ?? (ancho >= 800 ? 900 : 844) },
    // Un móvil girado (poco alto) también es táctil.
    hasTouch: ancho < 800 || (alto ?? 900) < 600,
  })
  await vigilarErrores(pagina)
  await pagina.goto(URL_APP + consulta)
  return pagina
}

/** Carga un vídeo, elige hacia dónde mira la persona y espera al primer frame. */
export async function cargarVideo(p, ruta, mira = 'derecha') {
  await p.setInputFiles('input[type=file]', ruta)
  await p.getByRole('button', { name: `Mira a la ${mira}` }).click({ timeout: 20000 })
  await esperarQuieto(p)
}

/** Espera a que el visor haya pintado lo pedido (sin el «…» de «decodificando»). */
export async function esperarQuieto(p) {
  await p.waitForFunction(
    () => {
      const t = document.querySelector('[data-testid=posicion]')?.textContent ?? ''
      return t.includes('frame') && !t.includes('—') && !t.includes('…')
    },
    null,
    { timeout: 20000 },
  )
}

/**
 * Espera a que acaben las animaciones (el fundido de una vista ampliada, el aviso de un asa): medir cajas mientras se
 * mueven da posiciones distintas para cada elemento.
 */
export async function esperarVideoAsentado(p) {
  await p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
  await p.waitForFunction(() => document.getAnimations().length === 0, null, { timeout: 5000 })
}

/** «frame 31 / 120» y «t = 1,000 s» del visor → { frame (1-based), total, t }. */
export async function leerPosicion(p) {
  const texto = (await p.getByTestId('posicion').innerText()).replace(/\s+/g, ' ')
  // En el móvil la línea va sin «t =» ni «frame» para caber en una: «18,346 s 550 / 603 · 12 ms caché».
  const m = /(-?[\d.,]+) s\b.*?(\d+) \/ (\d+)/.exec(texto)
  if (!m) throw new Error(`No entiendo la posición del visor: «${texto}»`)
  return { t: Number(m[1].replace(',', '.')), frame: Number(m[2]), total: Number(m[3]) }
}

/** Salta al frame `i` (0-based) con el deslizador. */
export async function irAFrame(p, i) {
  await p.getByRole('slider', { name: 'Posición en el vídeo' }).fill(String(i))
  await esperarQuieto(p)
}

/** Número del frame que muestra el canvas, leído de los bloques de `numerado.webm` (bit b en el bloque b). */
export function leerFrameDibujado(p, { bits, ladoBloque }) {
  return p.evaluate(
    ({ bits, ladoBloque }) => {
      const ctx = document.querySelector('[data-testid=lienzo]').getContext('2d')
      let v = 0
      for (let b = 0; b < bits; b++) {
        const d = ctx.getImageData(b * ladoBloque + ladoBloque / 2, ladoBloque / 2, 1, 1).data
        if (d[0] > 128) v |= 1 << b
      }
      return v
    },
    { bits, ladoBloque },
  )
}

/**
 * Caja del vídeo en pantalla, con el vídeo a la vista. El ratón de Playwright
 * no llega fuera de la ventana: si mover el deslizador ha desplazado la página
 * y el vídeo queda en parte fuera (depende de la altura del texto, p. ej. si
 * no cargan las fuentes), el toque se perdería.
 */
export async function cajaVideo(p) {
  const capa = p.getByTestId('capa')
  // En pantalla ancha la página puede desplazarse; en el móvil no (el vídeo está siempre en su sitio).
  await capa.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await esperarVideoAsentado(p)
  return capa.boundingBox()
}

/**
 * Arrastra un asa (`data-testid`) `dy` px en vertical y la suelta (en dos tramos, como un dedo). Devuelve lo que
 * `durante()` mide justo antes de soltar, si se pasa.
 */
export async function arrastrarAsa(p, testid, dy, durante) {
  const c = await p.getByTestId(testid).boundingBox()
  const x = c.x + c.width / 2
  const y = c.y + c.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x, y + dy / 2, { steps: 4 })
  await p.mouse.move(x, y + dy, { steps: 4 })
  const medido = durante ? await durante() : undefined
  await p.mouse.up()
  await esperarVideoAsentado(p)
  return medido
}

/** Toca el vídeo en (x, y) de los px del vídeo (640×360 por defecto). */
export async function tocarVideo(p, x, y, { ancho = 640, alto = 360 } = {}) {
  const caja = await cajaVideo(p)
  await p.mouse.click(caja.x + (x / ancho) * caja.width, caja.y + (y / alto) * caja.height)
}

/** Marca los 3 gomets en el frame actual, tocando `desvio` px desviados del centro (como un dedo). */
export async function marcarTres(p, posiciones, desvio = 2) {
  for (const [i, q] of posiciones.entries()) await tocarVideo(p, q.x + (i % 2 ? -desvio : desvio), q.y + (i === 2 ? desvio : -desvio))
}

/** Móvil en vertical (por debajo de `lg` y más alto que ancho): ahí cada herramienta es una pantalla completa. */
export function esMovilVertical(p) {
  const v = p.viewportSize()
  return v.width < 1024 && v.height > v.width
}

/**
 * Ejecuta `f` con el ancho de escritorio, donde todas las pestañas y paneles están a la vista, y deja la ventana como
 * estaba. Lo usan los ayudantes que leen o escriben en un panel (seguir, leer un ángulo) cuando la prueba va en un móvil
 * en vertical y lo que prueba no es el diseño del móvil.
 */
export async function enEscritorio(p, f) {
  if (!esMovilVertical(p)) return f()
  const v = p.viewportSize()
  await p.setViewportSize({ width: 1280, height: 900 })
  await esperarVideoAsentado(p)
  try {
    return await f()
  } finally {
    await p.setViewportSize(v)
    await esperarVideoAsentado(p)
  }
}

/** Pulsa «Seguir desde aquí» y espera a que termine. Devuelve el texto del aviso final. La pestaña abierta queda como estaba. */
export async function seguirHastaElFinal(p) {
  return enEscritorio(p, async () => {
    const antes = await pestanaAbierta(p)
    await abrirPestana(p, 'marcar')
    const seguir = p.getByRole('button', { name: 'Seguir desde aquí' })
    await centrarLibre(seguir)
    await seguir.click()
    await p.getByTestId('aviso').waitFor({ timeout: 90000 })
    const aviso = (await p.getByTestId('aviso').innerText()).replace(/\s+/g, ' ')
    await abrirPestana(p, antes)
    return aviso
  })
}

/** Abre una pestaña de herramientas del visor («marcar», «analisis», «escala», «video») si no es la abierta. */
export async function abrirPestana(p, id) {
  const pestana = p.getByTestId(`pestana-${id}`)
  if ((await pestana.getAttribute('aria-selected')) !== 'true') await pestana.click()
}

/** Pestaña en que vive cada elemento que se lee por data-testid (lo que no está aquí no está en pestañas). */
export function pestanaDe(testid) {
  if (/^(angulo|huecos-cortos)$/.test(testid)) return 'marcar'
  if (/^(corte|tramos-cortos|angulo-|cero-|velocidad-angular|aceleracion-angular|velocidad-marcador-)/.test(testid)) return 'analisis'
  if (/^(escala-|constancia-)/.test(testid)) return 'escala'
  return null
}

/** Pestaña abierta ahora. */
async function pestanaAbierta(p) {
  return p.locator('[role=tab][aria-selected=true]').getAttribute('data-testid').then((t) => t.replace('pestana-', ''))
}

/** Lee el texto de un elemento abriendo su pestaña y dejando abierta la que estaba (para no estorbar al resto de la prueba). */
export async function textoDe(p, testid) {
  return enEscritorio(p, async () => {
    const id = pestanaDe(testid)
    const antes = id ? await pestanaAbierta(p) : null
    if (id) await abrirPestana(p, id)
    try {
      return await p.getByTestId(testid).innerText()
    } finally {
      if (id && antes !== id) await abrirPestana(p, antes)
    }
  })
}

/**
 * Centra el elemento en lo que queda libre de la ventana: ni fuera de ella ni bajo la barra fija de
 * abajo ni bajo el vídeo pegado de arriba (en el móvil), donde el ratón de Playwright caería sobre ellos.
 */
export async function centrarLibre(locator) {
  await locator.evaluate((e) => {
    const pegado = (id, tipo) => {
      const x = document.querySelector(`[data-testid=${id}]`)
      return x && getComputedStyle(x).position === tipo ? x : null
    }
    e.scrollIntoView({ block: 'center' })
    const fijo = pegado('visor-fijo', 'sticky')
    const barra = pegado('barra-fija', 'fixed')
    // Con el vídeo oculto al bajar, lo que queda arriba es la tira de pestañas.
    const tira = document.querySelector('[role=tablist]')?.parentElement
    const arriba = fijo ? (fijo.dataset.oculto === 'true' ? (tira?.getBoundingClientRect().bottom ?? 0) : fijo.getBoundingClientRect().height) : 0
    const abajo = barra ? barra.getBoundingClientRect().top : window.innerHeight
    const r = e.getBoundingClientRect()
    window.scrollBy(0, r.top + r.height / 2 - (arriba + abajo) / 2)
  })
}

/** Caja de un elemento por `data-testid`, centrado en lo libre de la ventana (ver `centrarLibre`). */
export async function cajaElemento(p, testid) {
  const el = p.getByTestId(testid)
  await centrarLibre(el)
  return el.boundingBox()
}

/** Ángulo que muestra el panel (o el filtrado, con testid 'angulo-filtrado'), en grados (NaN si no hay valor). */
export async function leerAngulo(p, testid = 'angulo') {
  const texto = await textoDe(p, testid)
  const m = /^(−|-)?([\d.,]+)°/.exec(texto.trim())
  return m ? (m[1] ? -1 : 1) * Number(m[2].replace(',', '.')) : NaN
}

/** Frame (0-based) más cercano al instante t, según la tabla de tiempos. */
export function frameMasCercano(tiempos, t) {
  return tiempos.reduce((mejor, x, k) => (Math.abs(x - t) < Math.abs(tiempos[mejor] - t) ? k : mejor), 0)
}

/**
 * Espera a que la sesión guardada en IndexedDB tenga `conDatos` frames con muestra.
 * El texto «Guardado…» del visor no basta: puede venir de un guardado anterior
 * mientras el último todavía se escribe.
 */
export async function esperarGuardado(p, conDatos) {
  await p.waitForFunction(
    async (n) => {
      const bd = await new Promise((ok, mal) => {
        const r = indexedDB.open('dualkinema')
        r.onsuccess = () => ok(r.result)
        r.onerror = () => mal(r.error)
      })
      try {
        if (!bd.objectStoreNames.contains('sesiones')) return false
        const todas = await new Promise((ok) => {
          const r = bd.transaction('sesiones').objectStore('sesiones').getAll()
          r.onsuccess = () => ok(r.result)
        })
        return todas.some((c) => c.resumen.conDatos === n)
      } finally {
        bd.close()
      }
    },
    conDatos,
    { timeout: 20000, polling: 200 },
  )
  await p.getByTestId('guardado').filter({ hasText: 'Guardado en este dispositivo' }).waitFor({ state: 'attached', timeout: 10000 })
}

/** Elige `ruta` desde un botón que abre el selector de archivos (p. ej. «Continuar» de la lista). */
export async function elegirArchivoDesde(p, boton, ruta) {
  const [selector] = await Promise.all([p.waitForEvent('filechooser'), boton.click()])
  await selector.setFiles(ruta)
}

/** Espera a que la sesión guardada tenga el corte de filtro `corteHz`. */
export async function esperarFiltroGuardado(p, corteHz) {
  await p.waitForFunction(
    async (corte) => {
      const bd = await new Promise((ok, mal) => {
        const r = indexedDB.open('dualkinema')
        r.onsuccess = () => ok(r.result)
        r.onerror = () => mal(r.error)
      })
      try {
        if (!bd.objectStoreNames.contains('sesiones')) return false
        const todas = await new Promise((ok) => {
          const r = bd.transaction('sesiones').objectStore('sesiones').getAll()
          r.onsuccess = () => ok(r.result)
        })
        return todas.some((c) => c.filtro?.corteHz === corte)
      } finally {
        bd.close()
      }
    },
    corteHz,
    { timeout: 20000, polling: 200 },
  )
}

/**
 * Lo que hay en los dos almacenes de IndexedDB: cabeceras (id, esquema, actualizada, expiraEn, bytes) y los ids de las
 * trayectorias. Para comprobar que se borran las dos partes.
 */
export async function leerAlmacenes(p) {
  return p.evaluate(async () => {
    const bd = await new Promise((ok, mal) => {
      const r = indexedDB.open('dualkinema')
      r.onsuccess = () => ok(r.result)
      r.onerror = () => mal(r.error)
    })
    try {
      const todo = (nombre, clave) =>
        new Promise((ok) => {
          const r = bd.transaction(nombre).objectStore(nombre)[clave]()
          r.onsuccess = () => ok(r.result)
        })
      const sesiones = (await todo('sesiones', 'getAll')).map((c) => ({
        id: c.id,
        esquema: c.esquema,
        actualizada: c.actualizada,
        expiraEn: c.expiraEn,
        bytes: c.bytes,
      }))
      return { sesiones, trayectorias: (await todo('trayectorias', 'getAllKeys')).map(String) }
    } finally {
      bd.close()
    }
  })
}

/** Espera (sondeando) a que `condicion(await leerAlmacenes(p))` se cumpla. Devuelve el último estado. */
export async function esperarAlmacenes(p, condicion, { ms = 15000 } = {}) {
  const limite = Date.now() + ms
  let estado
  for (;;) {
    estado = await leerAlmacenes(p)
    if (condicion(estado)) return estado
    if (Date.now() > limite) throw new Error(`Los almacenes no llegaron al estado esperado: ${JSON.stringify(estado)}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

/**
 * Siembra en IndexedDB copias de una sesión ya guardada, como si hubieran sido guardadas hace `edadesDias` días
 * (`actualizada` y `expiraEn` acordes, con la hora real de la página), escritas directamente (sin pasar por la limpieza
 * de la app). `ilegible`: añade además una sesión de un esquema más nuevo, que esta app no sabe leer.
 */
export async function sembrarSesiones(p, idOrigen, edadesDias, { ilegible = false } = {}) {
  await p.evaluate(
    async ({ idOrigen, edadesDias, ilegible }) => {
      const bd = await new Promise((ok, mal) => {
        const r = indexedDB.open('dualkinema')
        r.onsuccess = () => ok(r.result)
        r.onerror = () => mal(r.error)
      })
      try {
        const leer = (nombre) =>
          new Promise((ok) => {
            const r = bd.transaction(nombre).objectStore(nombre).get(idOrigen)
            r.onsuccess = () => ok(r.result)
          })
        const [cabecera, datos] = [await leer('sesiones'), await leer('trayectorias')]
        const dia = 24 * 60 * 60 * 1000
        const tx = bd.transaction(['sesiones', 'trayectorias'], 'readwrite')
        edadesDias.forEach((edad, i) => {
          const id = `sembrada-${i + 1}`
          const guardada = Date.now() - edad * dia
          tx.objectStore('sesiones').put({ ...cabecera, id, actualizada: new Date(guardada).toISOString(), expiraEn: guardada + 30 * dia })
          tx.objectStore('trayectorias').put({ ...datos, id })
        })
        if (ilegible) {
          tx.objectStore('sesiones').put({ id: 'futura', nombre: 'de otra versión', esquema: 99, claves: [] })
          tx.objectStore('trayectorias').put({ id: 'futura', esquema: 99 })
        }
        await new Promise((ok, mal) => {
          tx.oncomplete = ok
          tx.onerror = () => mal(tx.error)
        })
      } finally {
        bd.close()
      }
    },
    { idOrigen, edadesDias, ilegible },
  )
}
