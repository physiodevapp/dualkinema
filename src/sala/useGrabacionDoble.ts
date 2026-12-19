import { useCallback, useEffect, useRef, useState } from 'react'
import type { OrientacionVista } from '../core/geometria/canonico'
import type { CorteGrabacion, DatosDoble } from '../core/grabacion/metadatos'
import { nombreGrabacion } from '../core/grabacion/revision'
import { aMiReloj, ESPERA_CONFIRMACION_MS, MARGEN_PREPARAR_MS, motivoNoPreparado, vistasCompatibles } from '../core/sala/doble'
import type { Mensaje, MotivoCancelar } from '../core/sala/protocolo'
import { instantePitido, pitaPrimero } from '../core/sincronia/pitido'
import { analizarGrabacion, type AnalisisGrabacion } from '../media/grabaciones'
import { Grabadora, type Calidad } from '../media/grabadora'
import { desfaseEn } from '../core/reloj/desfase'
import type { Tiempos } from '../media/captura'
import { buscarPitidos, type PitidosGrabados } from '../media/pitido'
import { ahora } from './config'
import { emitirSecuencia, pitar } from './sonido'
import type { GuionVoz } from '../core/grabacion/guionVoz'
import { callar, hablar } from './voz'
import type { Sala } from './useSala'
import type { SucesoNuevo } from '../core/sala/sucesos'
import { CALIDAD_PITIDO_MINIMA } from '../core/sincronia/pitido'

/*
 * La grabación doble vista desde este móvil (fase 4, paso 5; D8 de docs/plan-fase-4.md). Reglas en
 * `core/sala/doble.ts`; aquí los temporizadores y la grabadora.
 *
 * Quien pulsa «Grabar» programa el inicio en su reloj (ahora + cuenta atrás) y espera la confirmación del otro
 * (ESPERA_CONFIRMACION_MS; si no llega, no graba ninguno). Cada uno, en su reloj: prepara la grabadora MARGEN_PREPARAR_MS
 * antes (códec, archivo y metadatos con el inicio y su reloj del otro), suenan pitidos cortos los últimos 3 s (antes de
 * grabar: no quedan en el vídeo), arranca justo en el inicio y para solo al acabar la duración, aunque se corte la
 * conexión. «Parar» en cualquiera de los dos para los dos (`parar`). Todos los instantes, en ms del reloj de la sala
 * (`ahora`).
 *
 * Pitido de ida y vuelta (paso 6, `core/sincronia/pitido.ts`): ya grabando, el móvil de perfil emite su secuencia a
 * PITIDO_REFERENCIA_S del inicio y el otro a PITIDO_OTRA_S (los dos instantes van en los metadatos). Al parar, cada uno
 * busca las dos secuencias en su vídeo y dice si las ha oído: el desfase con los dos vídeos se calcula al abrirlos
 * juntos (paso 7).
 */

export type FaseDoble =
  | { readonly f: 'libre'; readonly aviso?: string }
  | { readonly f: 'esperando'; readonly id: string; readonly inicio: number; readonly fin: number | null }
  | { readonly f: 'programada'; readonly id: string; readonly inicio: number; readonly fin: number | null }
  | { readonly f: 'grabando'; readonly id: string; readonly inicio: number; readonly fin: number; readonly arranque: number }
  | { readonly f: 'parando'; readonly id: string }
  | {
      readonly f: 'hecha'
      readonly id: string
      readonly archivo: File
      readonly enAlmacen: boolean
      readonly analisis: AnalisisGrabacion | null
      readonly arranque: number
      /** Las dos secuencias de pitidos en este vídeo; null si no se pudo leer el audio. */
      readonly pitidos: PitidosGrabados | null
      /** Este móvil llegó a programar su pitido (con el audio desbloqueado y grabando). */
      readonly pito: boolean
      /** Cómo quedaron colocados los frames y el audio (`media/captura.ts`). */
      readonly tiempos: Tiempos
      readonly aviso?: string
    }

export const TEXTO_MOTIVO: Record<MotivoCancelar, string> = {
  usuario: 'se ha cancelado',
  'sin-camara': 'el otro móvil no tiene la cámara abierta',
  'sin-vista': 'falta elegir las vistas (una de perfil y otra de frente o de espaldas)',
  'sin-reloj': 'el reloj común aún no está medido',
  'sin-espacio': 'al otro móvil le queda poco espacio',
  tarde: 'el aviso llegó demasiado tarde para prepararse',
  ocupado: 'el otro móvil ya estaba grabando o programado',
  version: 'los dos móviles tienen versiones distintas de la app',
  fallo: 'el otro móvil no ha podido grabar',
}

const SUFIJO = (v: OrientacionVista) => (v.plano === 'sagital' ? 'perfil' : v.ve === 'delante' ? 'frente' : 'espalda')

/** Cuánto antes se programa el pitido en Web Audio (ms): los temporizadores se retrasan; Web Audio, no. */
const ANTELACION_PITIDO_MS = 300

const ocupado = (f: FaseDoble) => f.f === 'esperando' || f.f === 'programada' || f.f === 'grabando' || f.f === 'parando'

export interface GrabacionDoble {
  readonly fase: FaseDoble
  /**
   * Programa la grabación de los dos. `duracionS` null: hasta que alguien pare. `guion`: lo que dirá este móvil (solo
   * el que programa) en cada instante de la grabación (toma B1, fase 6).
   */
  readonly programar: (cuentaAtrasS: number, duracionS: number | null, guion?: GuionVoz | null) => void
  /** Para la grabación (las dos) o cancela la cuenta atrás (las dos). */
  readonly parar: () => void
  /** Vuelve a «libre» tras ver el resultado. */
  readonly otraVez: () => void
}

export function useGrabacionDoble(
  sala: Sala,
  flujo: MediaStream | null,
  vista: OrientacionVista | null,
  otraVista: OrientacionVista | null,
  libreMB: number | null,
  audio: AudioContext | null,
  calidad: Calidad,
  /** Lo que pasa al grabar (para el registro del mando: `core/sala/sucesos.ts`). */
  alSuceso: (s: SucesoNuevo) => void = () => {},
): GrabacionDoble {
  const [fase, setFaseEstado] = useState<FaseDoble>({ f: 'libre' })
  const faseRef = useRef<FaseDoble>(fase)
  const setFase = useCallback((f: FaseDoble) => {
    faseRef.current = f
    setFaseEstado(f)
  }, [])
  const temporizadores = useRef<ReturnType<typeof setTimeout>[]>([])
  const preparada = useRef<Promise<Awaited<ReturnType<typeof Grabadora.preparar>> | null> | null>(null)
  const grabadora = useRef<Grabadora | null>(null)
  const montado = useRef(true)
  // Cuándo pita cada uno (s desde el inicio) en la grabación en curso, y si este llegó a pitar.
  const pitidos = useRef<{ propio: number; otro: number; pito: boolean } | null>(null)
  // El guion por voz de la grabación que este móvil ha programado (el otro no habla).
  const guion = useRef<{ id: string; guion: GuionVoz } | null>(null)
  // Lo que cambia y leen los temporizadores y los mensajes.
  const vivo = useRef({ sala, flujo, vista, otraVista, libreMB, audio, calidad, alSuceso })
  useEffect(() => {
    vivo.current = { sala, flujo, vista, otraVista, libreMB, audio, calidad, alSuceso }
  })
  const suceso = useCallback((s: SucesoNuevo) => vivo.current.alSuceso(s), [])

  const limpiar = useCallback(() => {
    for (const t of temporizadores.current) clearTimeout(t)
    temporizadores.current = []
  }, [])
  const en = useCallback((instante: number, f: () => void) => {
    temporizadores.current.push(setTimeout(f, Math.max(0, instante - ahora())))
  }, [])

  /** Descarta lo preparado y no arrancado. */
  const descartarPreparada = useCallback(async () => {
    const p = await preparada.current
    preparada.current = null
    await p?.descartar()
  }, [])

  const terminar = useCallback(
    /**
     * `aviso`: por qué se ha parado antes de tiempo (se guarda lo grabado hasta ahí); `corte`: lo mismo para los metadatos
     * del vídeo, que así no se da por válido al analizarlo (Kinema 1B, paso 3).
     */
    async (id: string, arranque: number, aviso?: string, corte?: CorteGrabacion) => {
      limpiar()
      callar()
      const g = grabadora.current
      grabadora.current = null
      if (!g) return
      setFase({ f: 'parando', id })
      const plan = pitidos.current
      pitidos.current = null
      try {
        const t = await g.parar(corte)
        const analisis = await analizarGrabacion(t.archivo).catch(() => null)
        const oidos = plan ? await buscarPitidos(t.archivo, plan.propio, plan.otro).catch(() => null) : null
        const oida = (d: { calidad: number } | null | undefined) => (d && d.calidad >= CALIDAD_PITIDO_MINIMA ? 1 : 0)
        suceso({
          tipo: 'terminada',
          segundos: analisis ? Math.round(analisis.duracion * 10) / 10 : null,
          fps: analisis ? Math.round(analisis.fpsMediano * 10) / 10 : null,
          pitidos: oidos ? oida(oidos.propio) + oida(oidos.otro) : null,
        })
        setFase({ f: 'hecha', id, archivo: t.archivo, enAlmacen: t.enAlmacen, analisis, arranque, pitidos: oidos, pito: plan?.pito ?? false, tiempos: g.tiempos, ...(aviso ? { aviso } : {}) })
      } catch (e) {
        suceso({ tipo: 'no-termina' })
        setFase({ f: 'libre', aviso: `No se ha podido terminar la grabación: ${e instanceof Error ? e.message : String(e)}` })
      }
    },
    [limpiar, setFase, suceso],
  )

  /** Lo de este móvil una vez acordado el inicio (en mi reloj). */
  const prepararYArrancar = useCallback(
    (id: string, inicio: number, fin: number | null) => {
      const { sala: s, flujo: f, vista: v, otraVista: ov, audio: a, calidad } = vivo.current
      if (!f || !v) {
        s.enviar({ tipo: 'cancelar', grabacion: id, motivo: f ? 'sin-vista' : 'sin-camara' })
        suceso({ tipo: 'no-graba', motivo: f ? 'sin-vista' : 'sin-camara', deOtro: false })
        setFase({ f: 'libre', aviso: `No se graba: ${f ? 'falta elegir la vista de este móvil' : 'la cámara de este móvil no está abierta'}.` })
        return
      }
      setFase({ f: 'programada', id, inicio, fin })
      const esReferencia = pitaPrimero(v, ov)
      const plan = { propio: instantePitido(esReferencia), otro: instantePitido(!esReferencia), pito: false }
      pitidos.current = plan
      en(inicio - MARGEN_PREPARAR_MS, () => {
        const reloj = s.relojAhora()
        const deriva = s.derivaAhora()
        const doble: DatosDoble = {
          id,
          vista: v,
          inicio,
          // El reloj del otro en el inicio programado (no en el instante de la medida: se separan unos 140 ppm).
          relojOtro: reloj ? desfaseEn(reloj, inicio, deriva) : null,
          deriva: deriva ? { ppm: deriva.ppm, errorPpm: deriva.errorPpm } : null,
          pitidos: { propio: plan.propio, otro: plan.otro },
        }
        const nombre = nombreGrabacion(new Date(Date.now() + (inicio - ahora()))).replace('.mp4', `-${SUFIJO(v)}.mp4`)
        // La cámara de ahora (Android la cierra y `useCamara` la reabre: el flujo de cuando se programó puede estar muerto).
        const camara = vivo.current.flujo
        const viva = !!camara && camara.getVideoTracks().length > 0 && camara.getVideoTracks().every((t) => t.readyState === 'live')
        preparada.current = camara && viva ? Grabadora.preparar(camara, calidad, nombre, crypto.randomUUID(), doble).catch(() => null) : Promise.resolve(null)
      })
      for (const s3 of [3, 2, 1]) en(inicio - s3 * 1000, () => pitar(a))
      // El pitido de ida y vuelta, ya grabando: se programa en Web Audio un poco antes para que suene a su hora exacta.
      const instantePropio = inicio + plan.propio * 1000
      en(instantePropio - ANTELACION_PITIDO_MS, () => {
        const ff = faseRef.current
        if (ff.f === 'grabando' && ff.id === id) plan.pito = emitirSecuencia(vivo.current.audio, instantePropio, ahora())
      })
      // El guion por voz, si lo ha programado este móvil: cada frase a su hora, solo mientras graba esta grabación.
      const g0 = guion.current?.id === id ? guion.current.guion : null
      for (const frase of g0?.frases ?? []) {
        en(inicio + frase.t * 1000, () => {
          const ff = faseRef.current
          if (ff.f === 'grabando' && ff.id === id) hablar(frase.texto)
        })
      }
      en(inicio, async () => {
        const p = await preparada.current
        preparada.current = null
        if (faseRef.current.f !== 'programada' || faseRef.current.id !== id) return void p?.descartar()
        try {
          if (!p) throw new Error('no se ha podido preparar la grabación')
          // El tiempo 0 del vídeo es el instante programado (en el reloj de la página: `ahora` puede llevar un desfase de prueba).
          const g = await p.arrancar(inicio - (ahora() - performance.now()))
          // Mientras arrancaba se ha podido cancelar (este o el otro móvil) o salir de la pantalla: no se graba.
          if (!montado.current || faseRef.current.f !== 'programada' || faseRef.current.id !== id) return void g.cancelar()
          grabadora.current = g
          const arranque = ahora()
          // En memoria (si OPFS falla) se graba menos tiempo: `duracionMaxima` es la de esta grabación.
          const finReal = Math.min(fin ?? Infinity, inicio + g.duracionMaxima * 1000)
          setFase({ f: 'grabando', id, inicio, fin: finReal, arranque })
          suceso({ tipo: 'empieza' })
          en(finReal, () => void terminar(id, arranque))
          g.error.catch((e: unknown) => {
            if (grabadora.current !== g) return
            vivo.current.sala.enviar({ tipo: 'cancelar', grabacion: id, motivo: 'fallo' })
            const segundos = Math.round((ahora() - arranque) / 100) / 10
            const motivo = e instanceof Error ? e.message : String(e)
            suceso({ tipo: 'cortada', segundos })
            void terminar(id, arranque, `La grabación se ha interrumpido (${motivo}): se guarda lo grabado hasta ahí, marcado como no válido. Repite la toma.`, { motivo, segundos })
          })
        } catch (e) {
          vivo.current.sala.enviar({ tipo: 'cancelar', grabacion: id, motivo: 'fallo' })
          suceso({ tipo: 'no-graba', motivo: 'fallo', deOtro: false })
          setFase({ f: 'libre', aviso: `Este móvil no ha podido grabar: ${e instanceof Error ? e.message : String(e)}` })
        }
      })
    },
    [en, setFase, terminar, suceso],
  )

  // Mensajes del otro móvil.
  const escuchar = sala.escuchar
  useEffect(
    () =>
      escuchar((m: Mensaje) => {
        const f = faseRef.current
        const { sala: s, flujo: fl, vista: v, otraVista: ov, libreMB: libre } = vivo.current
        if (m.tipo === 'programar') {
          const reloj = s.relojAhora()
          const inicio = reloj ? aMiReloj(m.inicio, reloj.desfase) : NaN
          const motivo = motivoNoPreparado({
            camara: fl !== null,
            vistas: vistasCompatibles(v, ov),
            reloj: reloj !== null,
            libreMB: libre,
            ocupado: ocupado(f),
            faltan: inicio - ahora(),
          })
          if (motivo) {
            s.enviar({ tipo: 'cancelar', grabacion: m.grabacion, motivo })
            suceso({ tipo: 'no-graba', motivo, deOtro: false })
            if (!ocupado(f)) setFase({ f: 'libre', aviso: `El otro móvil ha pedido grabar, pero ${TEXTO_MOTIVO[motivo]}: no se graba.` })
            return
          }
          s.enviar({ tipo: 'confirmar', grabacion: m.grabacion })
          prepararYArrancar(m.grabacion, inicio, m.duracion === null ? null : inicio + m.duracion * 1000)
        } else if (m.tipo === 'confirmar' && f.f === 'esperando' && f.id === m.grabacion) {
          limpiar()
          prepararYArrancar(f.id, f.inicio, f.fin)
        } else if (m.tipo === 'cancelar' && 'id' in f && f.id === m.grabacion) {
          if (f.f === 'esperando' || f.f === 'programada') {
            limpiar()
            callar()
            void descartarPreparada()
            suceso({ tipo: 'no-graba', motivo: m.motivo, deOtro: true })
            setFase({ f: 'libre', aviso: `No se graba: ${TEXTO_MOTIVO[m.motivo]}.` })
          }
          // Grabando: al otro se le ha cortado la grabación (bloqueado, app en segundo plano, fallo). Sin él la toma doble
          // ya no sirve (ni para el 3D ni para comparar las vistas): este para también y guarda lo suyo, para repetirla
          // enseguida (antes seguía hasta su hora o hasta «Parar»; cambiado a petición del usuario el 13-11).
          else if (f.f === 'grabando') {
            suceso({ tipo: 'parada-otro' })
            void terminar(f.id, f.arranque, 'Parado porque al otro móvil se le ha cortado la grabación: lo grabado hasta aquí se guarda, marcado como no válido. Repite la toma.', {
              motivo: 'parado porque al otro móvil se le cortó la grabación',
              segundos: Math.round((ahora() - f.arranque) / 100) / 10,
            })
          }
        } else if (m.tipo === 'parar' && 'id' in f && f.id === m.grabacion) {
          if (f.f === 'grabando') void terminar(f.id, f.arranque)
          else if (f.f === 'programada') {
            limpiar()
            void descartarPreparada()
            suceso({ tipo: 'no-graba', motivo: 'usuario', deOtro: true })
            setFase({ f: 'libre', aviso: 'El otro móvil ha cancelado la cuenta atrás.' })
          }
        }
      }),
    [escuchar, prepararYArrancar, limpiar, descartarPreparada, terminar, setFase, suceso],
  )

  // Al salir de la pantalla, nada se queda grabando ni preparado.
  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
      limpiar()
      callar()
      void descartarPreparada()
      void grabadora.current?.cancelar()
    }
  }, [limpiar, descartarPreparada])

  const programar = useCallback(
    (cuentaAtrasS: number, duracionS: number | null, g?: GuionVoz | null) => {
      if (ocupado(faseRef.current)) return
      const id = crypto.randomUUID()
      guion.current = g ? { id, guion: g } : null
      // Con el toque de «Grabar» (el navegador solo deja hablar tras un toque), y para saber que se oye.
      if (g) hablar('Guía por voz preparada.')
      const inicio = ahora() + cuentaAtrasS * 1000
      const fin = duracionS === null ? null : inicio + duracionS * 1000
      if (!vivo.current.sala.enviar({ tipo: 'programar', grabacion: id, inicio, duracion: duracionS })) {
        suceso({ tipo: 'no-graba', motivo: 'sin-conexion', deOtro: false })
        setFase({ f: 'libre', aviso: 'No hay conexión con el otro móvil: no se graba.' })
        return
      }
      setFase({ f: 'esperando', id, inicio, fin })
      en(ahora() + ESPERA_CONFIRMACION_MS, () => {
        if (faseRef.current.f !== 'esperando' || faseRef.current.id !== id) return
        vivo.current.sala.enviar({ tipo: 'cancelar', grabacion: id, motivo: 'tarde' })
        suceso({ tipo: 'no-graba', motivo: 'sin-respuesta', deOtro: false })
        setFase({ f: 'libre', aviso: 'El otro móvil no ha contestado: no se graba.' })
      })
    },
    [en, setFase, suceso],
  )

  const parar = useCallback(() => {
    callar()
    const f = faseRef.current
    if (f.f === 'grabando') {
      vivo.current.sala.enviar({ tipo: 'parar', grabacion: f.id, fin: ahora() })
      void terminar(f.id, f.arranque)
    } else if (f.f === 'programada' || f.f === 'esperando') {
      vivo.current.sala.enviar({ tipo: 'cancelar', grabacion: f.id, motivo: 'usuario' })
      limpiar()
      void descartarPreparada()
      suceso({ tipo: 'no-graba', motivo: 'usuario', deOtro: false })
      setFase({ f: 'libre', aviso: 'Cancelado.' })
    }
  }, [terminar, limpiar, descartarPreparada, setFase, suceso])

  const otraVez = useCallback(() => setFase({ f: 'libre' }), [setFase])

  return { fase, programar, parar, otraVez }
}
