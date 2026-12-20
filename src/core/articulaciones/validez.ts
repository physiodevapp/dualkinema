import { SALTO_MAX_PASOS } from '../filtros/tramos'
import type { CorteGrabacion } from '../grabacion/metadatos'

/*
 * ¿Se puede dar por válida la medida de un ángulo? (Kinema 1B, paso 3; umbrales decididos por Edu el 19-12-2026.)
 * Una medida no válida no se presenta como si lo fuera: el visor la marca con su motivo, y el CSV también. Lo que se mira:
 *  - la grabación se cortó antes de tiempo (sus metadatos): toda la vista;
 *  - el vídeo va a menos de `FPS_MINIMOS`;
 *  - lo seguido dura menos de `DURACION_MINIMA_S`;
 *  - dentro de lo seguido (del primer al último frame con ángulo), menos de `COBERTURA_MINIMA` de los frames tienen ángulo,
 *    o falta el ángulo durante más de `HUECO_MAXIMO_S`. Lo interpolado cuenta como ángulo: solo se rellenan huecos de 0,2 s
 *    o menos. Falta el ángulo entre dos frames con él durante su distancia menos un paso: por frames sin ángulo (un
 *    «hueco» del seguimiento) o porque el vídeo salta en el tiempo («faltan imágenes»: la página se congeló al grabar, o
 *    el móvil no guardó esos frames; Kinema 1B, paso 4: contar solo los frames sin ángulo dejaba pasar 3 s perdidos);
 *  - un máximo o un mínimo junto a un frame sin ángulo (un hueco, o lo que queda sin seguir) o junto a un salto en el
 *    tiempo de más de `SALTO_MAX_PASOS` (el mismo que parte el filtrado) puede no ser el de verdad: ese extremo no es
 *    válido. En el primer o el último frame del vídeo, solo es válido si el ángulo está quieto ahí
 *    (cambia `BORDE_CAMBIO_MAXIMO` grados o menos en los `BORDE_VENTANA_S` pegados al borde): si aún cambia, el de verdad
 *    puede estar antes o después del vídeo (decidido por Edu el 19-12-2026).
 * No es una validación clínica: dice si hay datos suficientes para leer la medida, no si la medida es exacta.
 */

/** Fracción mínima de frames con ángulo dentro de lo seguido. */
export const COBERTURA_MINIMA = 0.9
/** El hueco más largo admitido dentro de lo seguido (s). */
export const HUECO_MAXIMO_S = 0.5
/** Fps mínimos del vídeo (los medianos). */
export const FPS_MINIMOS = 25
/** Lo seguido tiene que durar al menos esto (s). */
export const DURACION_MINIMA_S = 1
/** Ciclos de marcha válidos (por lado) que hacen falta para dar los parámetros. */
export const CICLOS_MINIMOS = 3
/** Un extremo en el primer o el último frame del vídeo vale si el ángulo cambia esto o menos (grados)… */
export const BORDE_CAMBIO_MAXIMO = 2
/** …en este tiempo pegado al borde (s). */
export const BORDE_VENTANA_S = 0.2

/** Por qué un extremo no es válido: pegado a un frame sin ángulo, o en el borde del vídeo con el ángulo aún cambiando. */
export type CausaExtremo = 'hueco' | 'borde'

export type MotivoInvalidez =
  | { readonly tipo: 'cortada'; readonly segundos: number; readonly motivo: string }
  | { readonly tipo: 'fps'; readonly fps: number }
  | { readonly tipo: 'corta'; readonly segundos: number }
  | { readonly tipo: 'cobertura'; readonly fraccion: number }
  | { readonly tipo: 'hueco'; readonly segundos: number; /** Primer frame del hueco (s de vídeo). */ readonly t: number }
  | { readonly tipo: 'imagenes'; readonly segundos: number; /** Último frame antes del salto (s de vídeo). */ readonly t: number }
  | { readonly tipo: 'ciclos'; readonly ciclos: number }

export interface ValidezAngulo {
  /** Sin ningún motivo de los de arriba. Sin datos, false, con los motivos de la vista (el corte se dice al abrir el vídeo). */
  readonly valida: boolean
  readonly motivos: readonly MotivoInvalidez[]
  /**
   * Cada extremo (el primero, como `resumirSerie`); null sin datos. `junto`: el extremo no es válido, y `causa` dice por
   * qué (null si es válido).
   */
  readonly max: ExtremoValidez | null
  readonly min: ExtremoValidez | null
  /** El instante (s de vídeo) adonde ir a corregir: el hueco largo o el frame sin ángulo junto a un extremo; null si no hay. */
  readonly irA: number | null
}

export interface ExtremoValidez {
  readonly t: number
  readonly junto: boolean
  readonly causa: CausaExtremo | null
}

/** Fps medianos de unos tiempos de frame (NaN con menos de 2). */
export function fpsMedianos(tiempos: ArrayLike<number>): number {
  const pasos: number[] = []
  for (let i = 1; i < tiempos.length; i++) pasos.push(tiempos[i]! - tiempos[i - 1]!)
  if (pasos.length === 0) return NaN
  pasos.sort((a, b) => a - b)
  const m = pasos.length >> 1
  const paso = pasos.length % 2 ? pasos[m]! : (pasos[m - 1]! + pasos[m]!) / 2
  return paso > 0 ? 1 / paso : NaN
}

/** Lo que invalida toda la vista, sea cual sea la medida: el corte y los fps. */
export function motivosDeVista(tiempos: ArrayLike<number>, cortada: CorteGrabacion | null): MotivoInvalidez[] {
  const r: MotivoInvalidez[] = []
  if (cortada) r.push({ tipo: 'cortada', segundos: cortada.segundos, motivo: cortada.motivo })
  const fps = fpsMedianos(tiempos)
  // Con un margen para el redondeo de los tiempos del contenedor (25 fps exactos no deben dar 24,999…).
  if (Number.isFinite(fps) && fps < FPS_MINIMOS - 0.05) r.push({ tipo: 'fps', fps })
  return r
}

/**
 * La validez de un ángulo dado por frame (`valores[i]` en `tiempos[i]`; NaN = sin ángulo), como el crudo que lee la
 * gráfica. `cortada`: el corte de la grabación, de sus metadatos.
 */
export function validarAngulo(valores: ArrayLike<number>, tiempos: ArrayLike<number>, cortada: CorteGrabacion | null): ValidezAngulo {
  const n = Math.min(valores.length, tiempos.length)
  const hay = (i: number) => i >= 0 && i < n && Number.isFinite(valores[i]!)
  let primero = -1
  let ultimo = -1
  let iMax = -1
  let iMin = -1
  let conValor = 0
  for (let i = 0; i < n; i++) {
    if (!hay(i)) continue
    if (primero < 0) primero = i
    ultimo = i
    conValor++
    if (iMax < 0 || valores[i]! > valores[iMax]!) iMax = i
    if (iMin < 0 || valores[i]! < valores[iMin]!) iMin = i
  }
  if (primero < 0) return { valida: false, motivos: motivosDeVista(tiempos, cortada), max: null, min: null, irA: null }

  const motivos = motivosDeVista(tiempos, cortada)
  const fps = fpsMedianos(tiempos)
  const paso = Number.isFinite(fps) ? 1 / fps : 0
  const duracion = tiempos[ultimo]! - tiempos[primero]! + paso
  if (duracion < DURACION_MINIMA_S - 1e-9) motivos.push({ tipo: 'corta', segundos: duracion })
  const fraccion = conValor / (ultimo - primero + 1)
  if (fraccion < COBERTURA_MINIMA) motivos.push({ tipo: 'cobertura', fraccion })
  // Lo más largo sin ángulo dentro de lo seguido, entre dos frames con él (`a` y `b`): su distancia menos un paso (con
  // frames regulares, lo mismo que del primer frame sin ángulo al siguiente con él). De eso, lo que el vídeo salta en el
  // tiempo (lo que pasa de un paso entre dos frames seguidos a más de `SALTO_MAX_PASOS`) son imágenes que faltan, y lo
  // demás, frames sin ángulo. Si las imágenes que faltan pasan de `HUECO_MAXIMO_S`, el motivo es «faltan imágenes» (se va
  // al frame de antes del salto mayor), aunque el seguimiento haya perdido también algún frame alrededor: remarcar no la
  // salva, hay que repetir la toma (Kinema 1B, paso 4: con un frame perdido tras el salto se leía «hueco» y, al
  // remarcarlo, cambiaba el motivo). Lo que quede sin ángulo aparte, si pasa también, es un «hueco». Si ninguna de las dos
  // partes pasa sola pero juntas sí, es un «hueco» con todo el tiempo: la medida no vale igual.
  const saltoMax = SALTO_MAX_PASOS * paso
  const salta = (i: number, j: number) => paso > 0 && Math.abs(tiempos[j]! - tiempos[i]!) > saltoMax + 1e-9
  const peor: { hueco?: { segundos: number; t: number }; imagenes?: { segundos: number; t: number } } = {}
  const anotar = (tipo: 'hueco' | 'imagenes', segundos: number, t: number) => {
    const antes = peor[tipo]
    if (segundos > HUECO_MAXIMO_S + 1e-9 && (!antes || segundos > antes.segundos)) peor[tipo] = { segundos, t }
  }
  for (let a = primero, b = primero + 1; b <= ultimo; b++) {
    if (!hay(b)) continue
    const total = tiempos[b]! - tiempos[a]! - paso
    let imagenes = 0
    let mayor = a
    for (let i = a; i < b; i++) {
      if (!salta(i, i + 1)) continue
      imagenes += tiempos[i + 1]! - tiempos[i]! - paso
      if (tiempos[i + 1]! - tiempos[i]! > tiempos[mayor + 1]! - tiempos[mayor]!) mayor = i
    }
    if (imagenes > HUECO_MAXIMO_S + 1e-9) {
      anotar('imagenes', imagenes, tiempos[mayor]!)
      anotar('hueco', total - imagenes, tiempos[a + 1]!)
    } else if (b > a + 1) anotar('hueco', total, tiempos[a + 1]!)
    a = b
  }
  // Primero las imágenes que faltan: es lo que hay que arreglar antes (repitiendo la toma), y adonde va «Ir al hueco».
  if (peor.imagenes) motivos.push({ tipo: 'imagenes', ...peor.imagenes })
  if (peor.hueco) motivos.push({ tipo: 'hueco', ...peor.hueco })

  // Un extremo junto a un frame sin ángulo, o junto a un salto en el tiempo (el de verdad puede estar en las imágenes que
  // faltan); adonde ir: el frame vecino sin ángulo o el del otro lado del salto.
  const vecinoSin = (i: number) =>
    i > 0 && (!hay(i - 1) || salta(i, i - 1)) ? i - 1 : i < n - 1 && (!hay(i + 1) || salta(i, i + 1)) ? i + 1 : -1
  const vMax = vecinoSin(iMax)
  const vMin = vecinoSin(iMin)
  // En el primer o el último frame del vídeo: ¿está quieto el ángulo en la ventana pegada al borde? Un frame sin ángulo
  // en ella tampoco deja confirmarlo.
  const enBordeSinQuieto = (i: number) => {
    if (i !== 0 && i !== n - 1) return false
    const dir = i === 0 ? 1 : -1
    for (let j = i + dir; j >= 0 && j < n && Math.abs(tiempos[j]! - tiempos[i]!) <= BORDE_VENTANA_S + 1e-9; j += dir) {
      if (!hay(j) || Math.abs(valores[j]! - valores[i]!) > BORDE_CAMBIO_MAXIMO + 1e-9) return true
    }
    return false
  }
  const extremo = (i: number, vecino: number): ExtremoValidez => {
    const causa: CausaExtremo | null = vecino >= 0 ? 'hueco' : enBordeSinQuieto(i) ? 'borde' : null
    return { t: tiempos[i]!, junto: causa !== null, causa }
  }
  const hueco = motivos.find((m) => m.tipo === 'imagenes' || m.tipo === 'hueco')
  const irA = hueco && (hueco.tipo === 'hueco' || hueco.tipo === 'imagenes') ? hueco.t : vMax >= 0 ? tiempos[vMax]! : vMin >= 0 ? tiempos[vMin]! : null
  return {
    valida: motivos.length === 0,
    motivos,
    max: extremo(iMax, vMax),
    min: extremo(iMin, vMin),
    irA,
  }
}

/** La validez de los parámetros de la marcha: lo de la vista y, además, `CICLOS_MINIMOS` ciclos válidos. */
export function validarMarcha(ciclos: number, tiempos: ArrayLike<number>, cortada: CorteGrabacion | null): MotivoInvalidez[] {
  const r = motivosDeVista(tiempos, cortada)
  if (ciclos < CICLOS_MINIMOS) r.push({ tipo: 'ciclos', ciclos })
  return r
}

const num = (v: number, d = 1) => v.toLocaleString('es-ES', { maximumFractionDigits: d })

/** El motivo en una frase corta, para el visor y el CSV. */
export function textoMotivo(m: MotivoInvalidez): string {
  switch (m.tipo) {
    case 'cortada':
      return `grabación cortada a los ${num(m.segundos)} s (${m.motivo})`
    case 'fps':
      return `vídeo a ${num(m.fps)} fps (mínimo ${FPS_MINIMOS})`
    case 'corta':
      return `solo ${num(m.segundos, 2)} s seguidos (mínimo ${num(DURACION_MINIMA_S)} s)`
    case 'cobertura':
      return `ángulo en el ${Math.floor(m.fraccion * 100)} % de los frames seguidos (mínimo ${Math.round(COBERTURA_MINIMA * 100)} %)`
    case 'hueco':
      return `hueco de ${num(m.segundos, 2)} s a los ${num(m.t, 2)} s (máximo ${num(HUECO_MAXIMO_S)} s)`
    case 'imagenes':
      return `faltan imágenes: ${num(m.segundos, 2)} s tras los ${num(m.t, 2)} s (máximo ${num(HUECO_MAXIMO_S)} s)`
    case 'ciclos':
      return `${m.ciclos} ciclo${m.ciclos === 1 ? '' : 's'} válido${m.ciclos === 1 ? '' : 's'} (mínimo ${CICLOS_MINIMOS})`
  }
}

/** «válida» o «no válida: …»; con una medida válida, también si un extremo no lo es. Lo que dice el CSV. */
export function textoValidez(v: ValidezAngulo): string {
  if (!v.valida && v.motivos.length) return `no válida: ${v.motivos.map(textoMotivo).join('; ')}`
  if (!v.max) return 'sin datos'
  const partes = (['hueco', 'borde'] as const)
    .map((causa) => {
      const cuales = [v.max?.causa === causa ? 'el máximo' : null, v.min?.causa === causa ? 'el mínimo' : null].filter((x) => x !== null)
      return cuales.length ? `${cuales.join(' y ')} (${TEXTO_CAUSA[causa]})` : null
    })
    .filter((x) => x !== null)
  return partes.length ? `válida, salvo ${partes.join('; ')}` : 'válida'
}

/** Por qué no vale un extremo, en pocas palabras (el CSV). */
export const TEXTO_CAUSA: Record<CausaExtremo, string> = {
  hueco: 'junto a un hueco, a lo no seguido o a imágenes que faltan',
  borde: 'en el borde del vídeo, con el ángulo aún cambiando',
}
