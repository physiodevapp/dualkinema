import type { OrientacionVista } from '../geometria/canonico'
import type { IdMarcador, ModeloMarcadores, Muestra2D } from '../modelo/tipos'
import { CALIDAD_MINIMA } from './calculo'
import type { Lado } from './catalogo'
import { marcadoresDeArticulacion, type DefinicionArticulacion } from './definicion'

/*
 * Lo que ve cada vista del modelo de la sesión (D4 de la fase 3): el modelo tiene todos los marcadores; cada vista sigue
 * los suyos y mide la articulación de su plano (la lateral, la flexión de la rodilla; la de frente, el FPPA). El visor y
 * el análisis de una vista trabajan con este modelo recortado, así que no necesitan saber que hay otros marcadores.
 *
 * Kinema 1B: el modelo lleva lo de perfil de las dos piernas y cada vista se queda con lo de perfil de su pierna
 * (`ladoDeLaVista`). Con dos vistas de perfil, una en cada flanco, cada cámara sigue los gomets de la pierna que ve y los
 * rotula y exporta con su lado (decisión de Edu, 19-12-2026); antes la vista B tomaba la pierna de la A.
 */

/**
 * La pierna de una vista: de perfil, la que ve la cámara (si la persona mira hacia la derecha de la imagen, la derecha,
 * y al revés); de frente, donde se ven las dos, la de la sesión (`ladoSesion`, la de la vista de referencia).
 */
export function ladoDeLaVista(orientacion: OrientacionVista, ladoSesion: Lado): Lado {
  if (orientacion.plano !== 'sagital') return ladoSesion
  return orientacion.mira === 'derecha' ? 'der' : 'izq'
}

/** La pierna de una articulación de perfil (su id acaba en `_der` o `_izq`); null si no es de perfil o no es de un lado. */
function ladoSagital(a: DefinicionArticulacion): Lado | null {
  if (a.plano !== 'sagital') return null
  const m = /_(der|izq)$/.exec(a.id)
  return m ? (m[1] as Lado) : null
}

/** Si una articulación es de la vista con pierna `lado`: todas menos las de perfil de la otra pierna. */
const deSuPierna = (a: DefinicionArticulacion, lado: Lado) => {
  const l = ladoSagital(a)
  return l === null || l === lado
}


/**
 * Los marcadores que sigue una vista nueva: los de las articulaciones del plano de la vista que admite `admite` (sin
 * repetir, en el orden del modelo; fase 5: las de los gomets o las sin marcadores, según con qué se analiza), de su pierna
 * (`lado`, ver `ladoDeLaVista`). Sin ninguna, todos los del modelo.
 */
export function marcadoresParaVista(
  modelo: ModeloMarcadores,
  orientacion: OrientacionVista,
  lado: Lado,
  admite: (a: DefinicionArticulacion) => boolean = () => true,
): IdMarcador[] {
  const delPlano = new Set(
    modelo.articulaciones.filter((a) => a.plano === orientacion.plano && deSuPierna(a, lado) && admite(a)).flatMap(marcadoresDeArticulacion),
  )
  const ids = modelo.marcadores.map((mk) => mk.id).filter((id) => delPlano.has(id))
  return ids.length ? ids : modelo.marcadores.map((mk) => mk.id)
}

/**
 * El modelo tal como lo ve una vista: sus marcadores (en el orden del modelo) y las articulaciones que se pueden calcular
 * con ellos, primero las de su plano, sin las de perfil de la otra pierna (`lado`, ver `ladoDeLaVista`). Si con sus
 * marcadores no sale ninguna, la primera del modelo (el análisis dirá que no hay ángulo, como con una vista de otro plano):
 * siempre hay al menos una.
 *
 * Una vista guardada antes de Kinema 1B pudo seguir los gomets de la otra pierna (la B de dos perfiles seguía la pierna de
 * la A): si con su pierna no sale ninguna, se queda con lo que se puede calcular, como antes, para no perder lo medido.
 */
export function modeloDeVista(modelo: ModeloMarcadores, marcadoresVista: readonly IdMarcador[], orientacion: OrientacionVista, lado: Lado): ModeloMarcadores {
  const sigue = new Set(marcadoresVista)
  const marcadores = modelo.marcadores.filter((mk) => sigue.has(mk.id))
  const todas = modelo.articulaciones.filter((a) => marcadoresDeArticulacion(a).every((id) => sigue.has(id)))
  const suyas = todas.filter((a) => deSuPierna(a, lado))
  const calculables = suyas.length ? suyas : todas
  const ordenadas = [...calculables.filter((a) => a.plano === orientacion.plano), ...calculables.filter((a) => a.plano !== orientacion.plano)]
  return { marcadores, articulaciones: ordenadas.length ? ordenadas : modelo.articulaciones.slice(0, 1) }
}

/**
 * La articulación que se mira si no se ha elegido ninguna: la primera (en el orden de la vista: la de los gomets antes que
 * su equivalente sin marcadores, D5 de la fase 5) que se puede calcular en algún frame, con todos sus marcadores en una
 * posición utilizable. Sin ninguna así, null (se queda la primera). Así, una vista con gomets sin marcar y el cuerpo
 * detectado no abre con una gráfica vacía.
 */
export function primeraConDatos(
  articulaciones: readonly DefinicionArticulacion[],
  series: ReadonlyMap<IdMarcador, readonly (Muestra2D | undefined)[]>,
): DefinicionArticulacion | null {
  const util = (m: Muestra2D | undefined) => !!m && m.calidad >= CALIDAD_MINIMA && Number.isFinite(m.x) && Number.isFinite(m.y)
  for (const a of articulaciones) {
    const ss = marcadoresDeArticulacion(a).map((id) => series.get(id))
    if (ss.some((x) => !x)) continue
    const n = Math.min(...ss.map((x) => x!.length))
    for (let i = 0; i < n; i++) if (ss.every((x) => util(x![i]))) return a
  }
  return null
}
