import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Fuente } from '../../core/pose/catalogo'
import { ArrowTrendingUpIcon, ArrowsPointingInIcon, ArrowsPointingOutIcon } from '@heroicons/react/24/outline'
import { tramoInicial } from '../../core/articulaciones/cero'
import type { AjustesFiltro } from '../../core/filtros/tramos'
import type { IdMarcador, ModeloMarcadores, Muestra2D } from '../../core/modelo/tipos'
import { esPuntoMedio } from '../../core/pose/puntos'
import type { OrientacionVista } from '../../core/geometria/canonico'
import type { Sincronia } from '../../core/modelo/tipos'
import type { VideoAbierto } from '../../media/video'
import type { Lado } from '../../core/articulaciones/catalogo'
import { ladoDeLaVista } from '../../core/articulaciones/modeloVista'
import { COLORES_MARCADOR, nombreCorto } from '../marcadores'
import PanelGrafica from './PanelGrafica'
import MiniGrafica from './MiniGrafica'
import LienzoVideo from './LienzoVideo'
import { DESVIACION_AVISO } from './PanelCinematica'
import PanelEscala from './PanelEscala'
import Pestanas, { PanelPestana } from './Pestanas'
import { useAltura } from './useAltura'
import { useVistaMovil } from './useVistaMovil'
import SeparadorVideo from './SeparadorVideo'
import { altosVideo } from './reparto'
import { useAltoDisponible } from './useAltoDisponible'
import { usePonerVolver } from '../volverCabecera'
import { useGuardado, type SesionAbierta } from './useGuardado'
import SelectorMarcadores from './SelectorMarcadores'
import BotonSeguir from './BotonSeguir'
import InterruptorAOjo from './InterruptorAOjo'
import BotonesQuitarManual from './BotonesQuitarManual'
import AvisoAnclas from './AvisoAnclas'
import AccionesHuecos from './AccionesHuecos'
import BotonIrAlHueco from './BotonIrAlHueco'
import TextoGuardado from './TextoGuardado'
import ErrorToque from './ErrorToque'
import DeslizadorFrames from './DeslizadorFrames'
import ResumenGrafica from './ResumenGrafica'
import DatosVideo from './DatosVideo'
import PanelMarcar from './PanelMarcar'
import PanelAnalisis from './PanelAnalisis'
import AvisoClinico from './AvisoClinico'
import AvisoValidez from './AvisoValidez'
import PanelMarcha from './PanelMarcha'
import PanelCervical from './PanelCervical'
import BarraPosicion, { ANCHO_COLUMNA_APAISADA } from './BarraPosicion'
import { textoOrientacion } from '../sesion'
import AnadirVista from './AnadirVista'
import ConmutadorVista from './ConmutadorVista'
import MiniaturaVista from './MiniaturaVista'
import { enFlancos } from '../../core/sala/doble'
import PanelComparacion, { useVistaComparada } from './PanelComparacion'
import SincronizarVistas, { type MarcaEvento } from './SincronizarVistas'
import Calibrar3D from './Calibrar3D'
import Panel3D from './Panel3D'
import Grafica3DCentral from './Grafica3DCentral'
import { useAngulos3D } from './useAngulos3D'
import { guardarGraficaCentral, leerGraficaCentral, type GraficaCentral } from './preferencias'
import type { Calibracion3D } from '../../core/tresd/calibracion3d'
import type { Ajustes3D, EsqueletoGuardado } from '../../core/persistencia/esqueleto'
import { rangoSesion } from '../../core/tiempo/comun'
import type { SincronizacionExportada } from '../../core/exportacion/csv'
import { incertidumbreEvento, pasoTipico } from '../../core/sincronia/evento'
import type { VistaViva } from './vistas'
import BotonDetectar from './BotonDetectar'
import OpcionesDeteccion, { DetalleDeteccion } from './OpcionesDeteccion'

/** Las series de una vista sin los puntos medios del modelo (salen de los dos lados: no se guardan). */
const sinMedios = (series: ReadonlyMap<IdMarcador, readonly (Muestra2D | undefined)[]>) =>
  new Map([...series].filter(([id]) => !esPuntoMedio(id)))

/** Letra de cada vista, en el orden de la sesión. */
const LETRAS = ['A', 'B'] as const
/** Tope de alto del vídeo en pantalla ancha (también el de la otra vista, al lado). */
const TOPE_LG = 'lg:max-h-[max(14rem,calc(100dvh-25rem))]'

interface Props {
  /** Todas las vistas de la sesión (la de referencia primero). */
  vistas: readonly VistaViva[]
  /** Índice de la vista activa: la que se pinta y se marca. */
  activa: number
  sesion: SesionAbierta
  /** El modelo de la sesión (todos los marcadores; cada vista ve los suyos en `modelo` de su `VistaViva`). */
  modelo: ModeloMarcadores
  /** La pierna que se analiza (la que ve la cámara de la vista lateral de referencia). */
  lado: Lado
  /** La sesión viene de lo guardado (no es nueva). */
  recuperada: boolean
  /** La sesión que se abre no está guardada tal como es (se acaba de añadir una vista): se guarda al montar. */
  sinGuardar: boolean
  /** Pestaña de herramientas abierta (la guarda la sesión: no se pierde al abrir otra vista). */
  pestana: string
  onPestana: (id: string) => void
  /** Vistas cuyo vídeo no tiene imagen en el instante del cursor común. */
  fuera: ReadonlySet<string>
  /** Entrega las vistas a la sesión en cada render y le pide poner las demás al día con la activa. */
  registrarVistas: (vistas: readonly VistaViva[]) => void
  sincronizarVistas: () => void
  /** Enlaza o desenlaza el cursor común (desenlazado, cada vista se mueve sola: así se marca el evento de la sincronía). */
  enlazarCursor: (si: boolean) => void
  /** Cambia el desfase y la sincronía de una vista. */
  onSincronia: (id: string, desfase: number, sincronia: Sincronia) => void
  /** Sube con cada cambio de desfase o sincronía (para el guardado). */
  revSinc: number
  /** El filtro de la sesión (uno para todas las vistas), su cambio y su contador de cambios para el guardado. */
  ajustes: AjustesFiltro
  onCambiarAjustes: (a: AjustesFiltro) => void
  revAjustes: number
  /** La calibración 3D de la sesión y la estatura (fase 6), su cambio y su contador para el guardado. */
  calibracion3d: Calibracion3D | null
  estatura: number | null
  onCalibracion3d: (c: Calibracion3D | null, estatura: number | null) => void
  rev3d: number
  /** Al recuperar: lo que se miraba en el 3D y el esqueleto ajustado. */
  inicial3d?: { readonly tresd: Ajustes3D | null; readonly esqueleto: EsqueletoGuardado | null }
  onElegirVista: (id: string) => void
  onAnadirVista: (video: VideoAbierto, orientacion: OrientacionVista, fuente: Fuente) => void
  /** Una medida no es válida (Kinema 1B, paso 3): repetir la toma, o descartar la sesión (se borra lo guardado). */
  onRepetir: () => void
  onDescartar: () => void
}

export default function CuerpoVisor({ vistas, activa, sesion, modelo, lado, recuperada, sinGuardar, pestana, onPestana: setPestana, fuera, registrarVistas, sincronizarVistas, enlazarCursor, onSincronia, revSinc, ajustes, onCambiarAjustes: cambiarAjustes, revAjustes, calibracion3d, estatura, onCalibracion3d, rev3d, inicial3d, onElegirVista, onAnadirVista, onRepetir, onDescartar }: Props) {
  const activaViva = vistas[activa]!
  const orientacion = activaViva.orientacion
  // La pierna de la vista activa: de perfil, la que ve su cámara (Kinema 1B); de frente, la de la sesión.
  const ladoActiva = ladoDeLaVista(orientacion, lado)
  // La articulación que se mira en la vista activa (fase 5: la elegida en «Análisis»).
  const articulacion = activaViva.articulacion

  // Todo lo de la vista activa (trayectorias, frames, marcado, seguimiento, escala, análisis, dibujo, valores y CSV).
  const {
    info,
    tabla,
    total,
    huecosCortos,
    hayInterpolados,
    estadosFrames,
    aviso: avisoPropio,
    errorToque,
    setErrorToque,
    lienzo,
    deseado,
    mostrado,
    error,
    msDecodificar,
    lectura,
    ir,
    mover,
    bloquear,
    seleccionado,
    setSeleccionado,
    colocarAOjo,
    setColocarAOjo,
    ponerManual,
    previsualizar,
    colocar,
    quitarManual,
    siguiendo,
    progresoSeguimiento,
    listoParaSeguir: listoPropio,
    marcables,
    conGomets,
    detectando,
    progresoDeteccion,
    deteccion,
    modeloPose,
    setModeloPose,
    soloAlgunos,
    setSoloAlgunos,
    detectar,
    pararDeteccion,
    seguirDesdeAqui,
    pararSeguimiento,
    calibracion,
    borrador,
    setBorrador,
    calibrando,
    tocandoEscala,
    frameCalibracion,
    tocarExtremo,
    medicion,
    desfase,
    framesTramo,
    guardarEscala,
    quitarEscala,
    segmentos,
    cambiarTramo,
    resumen,
    filtrado,
    crudoPorFrame,
    filtradoPorFrame,
    tramoEstatico,
    cero,
    constancia,
    seriesSegmentos,
    instantesInterpolados,
    validez,
    empezarEscala,
    rellenarHuecosCortos,
    quitarInterpolados,
    trayectoriaCompleta,
    setTrayectoriaCompleta,
    conTrayectoria,
    elegirTrayectoria,
    dibujar,
    angulo,
    anguloFiltrado,
    anguloRedondeado,
    est,
    generarCsv,
    buscarEnTiempo,
    t,
    marcasManualesAqui,
    estadosMarcadores,
    framesAnclas,
    quitarMarcasPosteriores,
  } = activaViva

  // Los marcadores que se marcan en la vista activa (para el color del elegido, en el orden del selector).
  const ids = useMemo(() => marcables.map((m) => m.id), [marcables])
  // Mientras se sigue o se detecta el cuerpo en esta vista, no se marca ni se calibra.
  const ocupada = siguiendo || detectando

  // Se guardan todas las vistas, con el filtro de la sesión.
  // Los ángulos 3D de la sesión calibrada (fase 6): los comparten la tarjeta de «Análisis» y la gráfica central.
  const calibrada3d = vistas.length === 2 && !!calibracion3d && calibracion3d.vistas[0] === vistas[0]!.id && calibracion3d.vistas[1] === vistas[1]!.id
  // Lo que se mira en el 3D y el esqueleto se guardan con la sesión: cada cambio sube este contador.
  const [revT3, setRevT3] = useState(0)
  const alCambiarT3 = useCallback(() => setRevT3((n) => n + 1), [])
  const t3 = useAngulos3D({ a: calibrada3d ? vistas[0]! : null, b: calibrada3d ? vistas[1]! : null, calibracion: calibrada3d ? calibracion3d : null, ajustes, inicial: inicial3d, alCambiar: alCambiarT3 })
  // Con la sesión en 3D, la gráfica central enseña los ángulos 3D (o, si se pide, los 2D de cada vista).
  const [graficaCentral, setGraficaCentral] = useState<GraficaCentral>(leerGraficaCentral)
  const elegirGraficaCentral = (m: GraficaCentral) => {
    setGraficaCentral(m)
    guardarGraficaCentral(m)
  }
  const central3d = !!t3 && graficaCentral === '3d'

  const guardado = useGuardado({
    sesion,
    modelo,
    filtro: ajustes,
    vistas: vistas.map((w) => ({
      id: w.id,
      huella: w.huella,
      orientacion: w.orientacion,
      // Los puntos medios salen siempre de los dos lados: no se guardan (van vacíos).
      series: sinMedios(w.series),
      ceros: w.ceros,
      calibracion: w.calibracion,
      desfase: w.desfaseS,
      sincronia: w.sincronia,
      marcadores: w.marcadores,
      deteccion: w.deteccion,
      articulacion: w.articulacion.id,
      sensores: w.sensores,
      marcha: w.marcha,
      cervical: w.cervical,
    })),
    calibracion3d,
    estatura,
    tresd: t3?.aGuardar.tresd ?? null,
    esqueleto: t3?.aGuardar.esqueleto ?? null,
    // Los contadores solo crecen: su suma cambia con cualquiera de ellos.
    version: revSinc + revAjustes + rev3d + revT3 + vistas.reduce((suma, w) => suma + w.version + w.revCeros + w.revCalibracion + w.revDeteccion + w.revArticulacion + w.revMarcha + w.revCervical, 0),
    recuperada,
    sinGuardar,
  })
  // Con varias vistas se sigue de una en una (dos decodificadores a la vez duplican la memoria y compiten por el del
  // hardware): mientras otra vista sigue, esta espera.
  // Lo mismo al detectar el cuerpo (decodifica el vídeo entero y el modelo ocupa la GPU): una cosa cada vez en la sesión.
  const otraSigue = vistas.some((w, i) => i !== activa && w.siguiendo)
  const otraDetecta = vistas.some((w, i) => i !== activa && w.detectando)
  const otraSiguiendo = otraSigue || otraDetecta
  // Mientras se sigue o se detecta en cualquier vista, la navegación queda en pausa (deslizador, botones de paso, teclado,
  // tocar la gráfica o «ir a…»): pintar otros frames compite con el worker por el decodificador y lo frena, y la franja se
  // rellena a saltos. Al acabar o parar vuelve todo.
  const navBloqueada = siguiendo || detectando || otraSiguiendo
  useEffect(() => bloquear(navBloqueada), [bloquear, navBloqueada])
  const irLibre = useCallback((i: number) => !navBloqueada && ir(i), [navBloqueada, ir])
  const moverLibre = useCallback((d: number) => !navBloqueada && mover(d), [navBloqueada, mover])
  const listoParaSeguir = listoPropio && !otraSiguiendo && !detectando
  const aviso =
    avisoPropio ??
    (otraSigue
      ? { texto: 'Se está siguiendo la otra vista: espera a que acabe para seguir esta.' }
      : otraDetecta
        ? { texto: 'Se está detectando el cuerpo en la otra vista: espera a que acabe para seguir o detectar en esta.' }
        : null)
  // «Detectar el cuerpo», de perfil y de frente.
  const panelDeteccion = {
    progreso: progresoDeteccion,
    deshabilitado: siguiendo || otraSiguiendo,
    hecha: deteccion,
    modelo: modeloPose,
    onModelo: setModeloPose,
    soloAlgunos,
    onSoloAlgunos: setSoloAlgunos,
    onDetectar: detectar,
    onParar: pararDeteccion,
  }
  // Sincronizar por un evento visual: mientras se marca, el cursor está desenlazado (cada vista se mueve sola) y el botón de
  // marcar va también sobre el vídeo (en el móvil el panel de la pestaña queda fuera de pantalla al recorrerlo).
  const [marcandoEvento, setMarcandoEvento] = useState(false)
  const [marcaEvento, setMarcaEvento] = useState<MarcaEvento>({})
  const empezarEvento = () => {
    enlazarCursor(false)
    setMarcaEvento({})
    setMarcandoEvento(true)
  }
  const terminarEvento = () => {
    setMarcandoEvento(false)
    setMarcaEvento({})
    enlazarCursor(true)
  }
  const marcarEvento = (clave: keyof MarcaEvento, t: number) => setMarcaEvento((m) => ({ ...m, [clave]: t }))
  const claveActiva: keyof MarcaEvento = activa === 0 ? 'referencia' : 'vista'
  // Con dos vistas, las gráficas van en el tiempo común (tiempo del vídeo + desfase de cada vista) y el CSV lleva el desfase.
  // La vista de referencia tiene desfase 0, así que con una vista (o con A) nada cambia.
  const desfaseActiva = activaViva.desfaseS
  const tiemposGrafica = useMemo(() => (desfaseActiva === 0 ? tabla.tiempos : tabla.tiempos.map((t) => t + desfaseActiva)), [tabla, desfaseActiva])
  const buscarEnComun = useCallback((t: number) => !navBloqueada && buscarEnTiempo(t - desfaseActiva), [buscarEnTiempo, desfaseActiva, navBloqueada])
  const dosVistas = vistas.length === 2
  const vistaA = vistas[0]
  const vistaB = vistas[1]
  const [tablaA, desfaseA, tablaB, desfaseB] = [vistaA?.tabla, vistaA?.desfaseS, vistaB?.tabla, vistaB?.desfaseS]
  // Se memoriza por lo que lo define: calcularlo (fps mediano) en cada cambio de frame sería trabajo de más.
  const rangoComun = useMemo(
    () => (tablaA && tablaB && desfaseA !== undefined && desfaseB !== undefined ? rangoSesion([{ tabla: tablaA, desfase: desfaseA }, { tabla: tablaB, desfase: desfaseB }]) : null),
    [tablaA, desfaseA, tablaB, desfaseB],
  )
  const comparadaA = useVistaComparada(vistaA, LETRAS[0])
  const comparadaB = useVistaComparada(vistaB, LETRAS[1])
  // ± medio frame de cada vista (para el CSV): fps mediano, que se memoriza por las tablas.
  const incertidumbreS = useMemo(() => (tablaA && tablaB ? incertidumbreEvento(pasoTipico(tablaA), pasoTipico(tablaB)) : undefined), [tablaA, tablaB])
  const indiceComun = (w: VistaViva) => (fuera.has(w.id) || w.deseado >= w.total ? null : w.deseado)
  const sincroniaCsv: SincronizacionExportada | undefined = dosVistas
    ? {
        referencia: activa === 0,
        desfaseS: activaViva.desfaseS,
        sincronia: activaViva.sincronia,
        ...(incertidumbreS !== undefined && Number.isFinite(incertidumbreS) ? { incertidumbreEventoS: incertidumbreS } : {}),
      }
    : undefined
  // La sesión conoce las vistas vivas (el cursor común mueve las demás) y, al abrir otra vista, la pone donde toca.
  useEffect(() => {
    registrarVistas(vistas)
  })
  // Al abrir otra vista o cambiar un desfase, las demás vuelven a ponerse según la activa.
  const desfases = vistas.map((w) => w.desfaseS).join('|')
  useEffect(() => sincronizarVistas(), [sincronizarVistas, vistas.length, desfases])
  // Pestañas de herramientas. Un punto en el nombre avisa de lo que pide atención aunque no se vea.
  const pestanasVisor = [
    { id: 'marcar', nombre: 'Marcar', aviso: (resumen.huecos > 0 || huecosCortos.length > 0) && 'Hay huecos sin valor' },
    {
      id: 'analisis',
      nombre: 'Análisis',
      // Una medida no válida (Kinema 1B, paso 3) se ve en «Análisis»; en el móvil, la gráfica pequeña no da el máximo ni el mínimo.
      aviso:
        orientacion.plano === articulacion.plano && !validez.valida && validez.motivos.length > 0
          ? 'Medida no válida'
          : !!cero && cero.desviacion > DESVIACION_AVISO && 'El cero de referencia no parece quieto',
    },
    {
      id: 'escala',
      nombre: 'Escala',
      aviso: !!desfase && 'La escala ya no corresponde a lo seguido: se puede rehacer',
    },
    { id: 'video', nombre: 'Vídeo', aviso: guardado.estado === 'error' && 'No se ha podido guardar' },
  ]
  // La barra fija de abajo del móvil: el visor deja su sitio encima.
  const [barraRef, altoBarra] = useAltura<HTMLDivElement>()
  const { anchoLg, apaisado, vista, setVista, enVideo, enGraficas, ampliada, activo, reparto, altoArrastre, setAltoArrastre, modoMini, setModoMini, elegirReparto, volverDe } =
    useVistaMovil({ altoBarra })
  // Móvil en vertical: la página no se desplaza y hay dos pantallas. La principal, vídeo y gráfica con su asa. Y una fila de
  // botones abajo (Marcar, Análisis, Escala, Vídeo): «Marcar» abre el vídeo grande (donde se marca y se sigue) y las demás
  // abren su herramienta a pantalla completa, con un botón para volver. Lo que no se ve sigue montado.
  const raizRef = useRef<HTMLDivElement>(null)
  const tiraRef = useRef<HTMLDivElement>(null)
  const [, altoTira] = useAltura<HTMLDivElement>(tiraRef)
  // Móvil girado con la vista mixta: no cabe en tres pisos (con la barra a todo el ancho quedaban unos 180 px de alto), así
  // que va en dos columnas, como el vídeo grande girado: vídeo y gráfica a la izquierda con todo el alto, y a la derecha
  // las pestañas y las tarjetas con la barra fija debajo (solo de esa columna).
  const mixtaApaisada = activo && apaisado
  const movilVertical = activo && !mixtaApaisada
  const disponible = useAltoDisponible({ activo, raiz: raizRef, altoBarra: mixtaApaisada ? 0 : altoBarra })
  const [abierta, setAbierta] = useState(false)
  // Calibrar la escala (tocar los extremos) y marcar el evento de la sincronía necesitan el vídeo: desde su herramienta se
  // pasa al vídeo grande, con una tira para volver a ella. Se mira al cambiar (estado ajustado durante el render, como en
  // `useFiltrado`): volver a la herramienta después no lo repite.
  const pideVideo = `${tocandoEscala}|${marcandoEvento}`
  const [pideVideoAntes, setPideVideoAntes] = useState(pideVideo)
  if (pideVideo !== pideVideoAntes) {
    setPideVideoAntes(pideVideo)
    if (movilVertical && (tocandoEscala || marcandoEvento)) {
      setAbierta(false)
      setVista('video')
    }
  }
  const volverAHerramienta = () => {
    setPestana(tocandoEscala ? 'escala' : 'video')
    setAbierta(true)
    setVista('mixta')
  }
  // El botón de volver va en la cabecera de la app (en el móvil en vertical): de una herramienta a la pantalla principal y,
  // desde el vídeo grande que piden la escala o el evento de la sincronía, a esa herramienta. Con él a la vista, el vídeo
  // grande deja la cabecera libre (empieza debajo de ella).
  const volverEn = !movilVertical
    ? enVideo && !apaisado && (tocandoEscala || marcandoEvento)
      ? tocandoEscala
        ? 'Volver a la escala'
        : 'Volver a la sincronía'
      : null
    : abierta
      ? 'Volver al vídeo y la gráfica'
      : null
  const alVolver = useRef(() => {})
  useEffect(() => {
    alVolver.current = () => (movilVertical && abierta ? setAbierta(false) : volverAHerramienta())
  })
  const ponerVolver = usePonerVolver()
  useEffect(() => {
    ponerVolver(volverEn ? { texto: volverEn, onVolver: () => alVolver.current() } : null)
    return () => ponerVolver(null)
  }, [volverEn, ponerVolver])
  // Atrás del móvil (el gesto del borde, el botón de atrás del sistema): hace lo mismo que el botón de volver. Mientras se
  // está en una herramienta, en el vídeo grande o en solo gráficas (en el móvil), el visor tiene una entrada puesta en el
  // historial del navegador; el gesto la quita y el visor vuelve un paso (de una herramienta o del vídeo grande de la escala,
  // a la pantalla principal o a su herramienta; del vídeo grande o de solo gráficas, a vídeo y gráfica). Si se vuelve con un
  // botón, el visor quita su entrada. Sin ella, atrás sacaría de la página.
  const nivel = !anchoLg && ((movilVertical && abierta) || enVideo || enGraficas)
  const entradaPuesta = useRef(false)
  // Retroceso pedido por el visor (al volver con un botón) que aún no ha llegado: mientras tanto no se pone otra entrada, o el
  // retroceso pendiente se cruzaría con ella y la quitaría.
  const retrocediendo = useRef(false)
  const [, repasar] = useState(0)
  const alAtras = useRef(() => {})
  useEffect(() => {
    alAtras.current = () => {
      if (movilVertical && abierta) setAbierta(false)
      else if (enVideo && volverEn) volverAHerramienta()
      else if (enVideo) volverDe()
      else if (enGraficas) volverDe()
    }
  })
  // Se revisa en cada cambio: tras volver a una herramienta desde el vídeo grande, el gesto se ha llevado la entrada y hay
  // que ponerla de nuevo.
  useEffect(() => {
    if (nivel && !entradaPuesta.current && !retrocediendo.current) {
      history.pushState({ dualkinema: 'nivel' }, '')
      entradaPuesta.current = true
    } else if (!nivel && entradaPuesta.current) {
      entradaPuesta.current = false
      retrocediendo.current = true
      history.back()
    }
  })
  useEffect(() => {
    const alRetroceder = () => {
      if (retrocediendo.current) {
        // Es el retroceso que pidió el visor: si mientras tanto se abrió otra herramienta, ahora se pone su entrada.
        retrocediendo.current = false
        repasar((n) => n + 1)
        return
      }
      if (!entradaPuesta.current) return
      entradaPuesta.current = false
      alAtras.current()
    }
    window.addEventListener('popstate', alRetroceder)
    return () => {
      window.removeEventListener('popstate', alRetroceder)
      // El visor se cierra o se vuelve a montar con la entrada puesta: se quita.
      if (entradaPuesta.current) {
        entradaPuesta.current = false
        history.back()
      }
    }
  }, [])
  // El bloque de arriba (vídeo y gráfica) ocupa lo que deja la fila de botones de abajo.
  const altoBloque = mixtaApaisada ? disponible : Math.max(0, disponible - altoTira)
  // Tope de alto del vídeo: su parte del bloque de arriba (o lo que diga el asa mientras se arrastra). El ancho lo limita
  // el propio lienzo (guarda la proporción), así que aquí no hace falta el techo.
  const altoVideoMovil = altoArrastre ?? Math.round(altosVideo(altoBloque, Infinity)[reparto])
  // Debajo del vídeo (en la vista de vídeo grande, dentro de ella: lo de fuera queda tapado).
  // En el vídeo grande, el aviso va justo debajo del vídeo (sin `order`: con `order-2` quedaba el último, tras los marcadores,
  // el botón de seguir y el deslizador, fuera de pantalla), corto, con el detalle plegado y sus botones a la vista.
  const nodoError = errorToque && (
    <ErrorToque error={errorToque} enVideo={enVideo} onColocarAOjo={ponerManual} onCerrar={() => setErrorToque(null)} />
  )

  // Deslizador de frames con la franja de estado. Una sola barra: la franja de cada frame es la pista del deslizador y el
  // tirador va encima (la franja se mete la mitad del tirador por cada lado, para que su centro coincida con el frame).
  // En el móvil va en la fila de posición de la barra de abajo (a mano desde cualquier pestaña y vista); desde `lg`, en el
  // flujo de la página, bajo el vídeo. Es el mismo control dibujado en los dos sitios y solo se ve uno.
  const controlDeslizador = (
    <DeslizadorFrames estados={estadosFrames} total={total} deseado={deseado} t={tabla.tiempos[deseado]!} onIr={irLibre} deshabilitado={navBloqueada} />
  )
  const nodoDeslizador = <div className="flex flex-col gap-1 max-lg:hidden lg:order-1">{controlDeslizador}</div>

  // Vista de vídeo grande: botones que solo salen cuando hacen falta (quitar una marca a mano, rellenar huecos cortos, ir a un hueco).
  const extrasCompactos =
    !ocupada && (marcasManualesAqui.length > 0 || huecosCortos.length > 0 || hayInterpolados || aviso?.irA !== undefined) ? (
      <div className="flex flex-wrap gap-2" data-testid="extras-compactos">
        <BotonesQuitarManual marcas={marcasManualesAqui} siguiendo={ocupada} frame={mostrado} onQuitar={quitarManual} claseExtra="" />
        <AccionesHuecos huecosCortos={huecosCortos.length} hayInterpolados={hayInterpolados} onRellenar={rellenarHuecosCortos} onQuitarInterpolados={quitarInterpolados} compacto />
        {aviso?.irA !== undefined && <BotonIrAlHueco frame={aviso.irA} onIr={irLibre} compacto />}
      </div>
    ) : null

  // Vista de vídeo grande: lo mínimo para marcar y seguir sin salir de ella.
  // Móvil girado con el vídeo grande: dos columnas (el vídeo con todo el alto; a su lado, aviso, marcado y barra fija).
  const dosColumnas = enVideo && apaisado
  // Las dos vistas lado a lado (pantalla ancha, o móvil girado en la vista mixta), con el mismo tope de alto que el vídeo.
  const ladoALado = vistas.length > 1 && (anchoLg || mixtaApaisada)
  const topeMovilVideo = activo ? `${altoVideoMovil}px` : undefined
  const otraAlLado = (w: VistaViva, i: number) => (
    <MiniaturaVista
      key={w.id}
      vista={w}
      etiqueta={LETRAS[i]!}
      fuera={fuera.has(w.id)}
      onElegir={() => onElegirVista(w.id)}
      lado={{ topeLg: TOPE_LG, topeMovil: topeMovilVideo }}
    />
  )

  // Calibrar la escala o marcar el evento de la sincronía se hace sobre el vídeo: esta tira dice qué falta (volver a la
  // herramienta es el botón de la cabecera).
  const tiraVuelta = (tocandoEscala || marcandoEvento) && (
    <p data-testid="tira-vuelta" className="rounded-2xl border border-acento/40 bg-panel p-3 text-sm">
      {tocandoEscala
        ? 'Calibrando la escala: toca los extremos del objeto en el vídeo.'
        : `Marca el evento en cada vista: A ${marcaEvento.referencia !== undefined ? '✓' : '·'} B ${marcaEvento.vista !== undefined ? '✓' : '·'}`}
    </p>
  )

  // Sin gomets (solo los puntos del modelo) no hay «a ojo» (siempre lo es) ni «Seguir»: en su sitio, «Detectar el cuerpo».
  const interruptorAOjo = conGomets && (
    <InterruptorAOjo activo={colocarAOjo} deshabilitado={ocupada} onCambiar={() => setColocarAOjo((v) => !v)} enFila={dosColumnas} />
  )
  const avisoAnclas = conGomets && <AvisoAnclas frames={framesAnclas} siguiendo={siguiendo} onQuitar={quitarMarcasPosteriores} compacto />
  // «Detectar el cuerpo» va también en la tira del vídeo grande (en el móvil en vertical, «Marcar» es el vídeo grande): sin
  // gomets, en el sitio de «Seguir» y en ámbar; con ellos, debajo y secundario.
  const botonDetectar = panelDeteccion && (
    <BotonDetectar
      progreso={panelDeteccion.progreso}
      deshabilitado={panelDeteccion.deshabilitado}
      principal={!conGomets}
      hecha={!!deteccion}
      onDetectar={detectar}
      onParar={pararDeteccion}
      compacto
      enFila={dosColumnas}
      corto={dosColumnas && conGomets}
    />
  )
  const botonSeguir = conGomets ? (
    <BotonSeguir siguiendo={siguiendo} progreso={progresoSeguimiento} listo={listoParaSeguir} onSeguir={seguirDesdeAqui} onParar={pararSeguimiento} compacto enFila={dosColumnas} />
  ) : (
    botonDetectar
  )
  const detectarAparte = conGomets && botonDetectar
  // El modelo también en la tira del vídeo grande: en el móvil en vertical la tarjeta de «Marcar» no se ve.
  const modeloCompacto = panelDeteccion && !dosColumnas && (
    <>
      <OpcionesDeteccion
        modelo={modeloPose}
        onModelo={setModeloPose}
        soloAlgunos={soloAlgunos}
        onSoloAlgunos={setSoloAlgunos}
        deshabilitado={ocupada || !!progresoDeteccion}
        compacto
        sufijo="-compacto"
      />
      <DetalleDeteccion progreso={progresoDeteccion} />
    </>
  )
  // Sin gomets, en la tira del vídeo grande (en el móvil «Marcar» abre el vídeo grande, no la tarjeta): añadir los gomets
  // de su plano para seguirlos también y compararlos con el modelo. Secundario, debajo de «Detectar el cuerpo».
  const anadirGomets = !conGomets && (
    <button
      type="button"
      disabled={ocupada || !!progresoDeteccion}
      onClick={activaViva.anadirGomets}
      className="rounded-md border border-borde px-3 py-2 text-sm disabled:opacity-50"
      data-testid="anadir-gomets-compacto"
    >
      Añadir los gomets
    </button>
  )
  const tiraMarcado = (
    <div className="flex flex-col gap-2" data-testid="marcado-compacto">
      <SelectorMarcadores marcadores={marcables} estados={estadosMarcadores} seleccionado={seleccionado} siguiendo={ocupada} onElegir={setSeleccionado} compacto />
      {dosColumnas ? (
        // Móvil girado: «a ojo» y «seguir» en una fila (la columna tiene poco alto y, con el aviso y los botones de huecos, no cabía sin scroll).
        <>
          {avisoAnclas}
          <div className="flex items-stretch gap-2">
            {interruptorAOjo}
            {botonSeguir}
            {detectarAparte}
          </div>
          {anadirGomets}
        </>
      ) : (
        <>
          {interruptorAOjo}
          {avisoAnclas}
          {botonSeguir}
          {detectarAparte}
          {modeloCompacto}
          {anadirGomets}
        </>
      )}
      {extrasCompactos}
      {aviso && <p className={`${dosColumnas ? 'line-clamp-1' : 'line-clamp-2'} text-xs text-texto-2`}>{aviso.texto}</p>}
    </div>
  )

  return (
    <div
      ref={raizRef}
      data-testid="visor"
      className={`flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-stretch ${activo ? 'max-lg:gap-0 max-lg:overflow-hidden' : ''} ${
        mixtaApaisada ? 'max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_clamp(18rem,40vw,24rem)] max-lg:grid-rows-[auto_auto_minmax(0,1fr)] max-lg:gap-x-3' : ''
      }`}
      // Girado, la barra va bajo la columna de la derecha y no debajo de todo: el sitio que la página le guarda abajo sobra.
      style={activo ? { height: disponible, ...(mixtaApaisada ? { marginBottom: 'calc(-1 * var(--alto-barra))' } : {}) } : undefined}
    >
      {/* En el móvil el orden es vídeo, pestañas y gráfica (order-*): las herramientas quedan a un
          toque y a una pantalla del vídeo, no detrás de la gráfica. En pantalla ancha, dos columnas. */}
      {/* Pantalla ancha: vídeo y controles a la izquierda y la gráfica a su lado, para que quepa en la altura de la ventana
          (apilados no caben con un vídeo de tamaño razonable). La gráfica ocupa el alto de la columna de al lado. */}
      <div className="contents lg:min-h-[34rem] lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-3">
        <div className="max-lg:contents lg:flex lg:flex-col lg:gap-3">
          {/* Móvil: el vídeo (con altura limitada) y la gráfica del ángulo quedan pegados arriba mientras
              se desplazan las pestañas y los paneles. El elemento pegado tiene que colgar de la página
              (por eso la columna de la izquierda es `contents`): un `sticky` solo dura lo que su padre. */}
          <div
            data-testid="visor-fijo"
            style={activo ? { height: altoBloque } : undefined}
            className={`flex ${dosColumnas ? 'flex-row' : 'flex-col'} gap-2 max-lg:z-30 max-lg:bg-fondo max-lg:transition-[opacity,visibility] max-lg:duration-200 motion-reduce:transition-none ${
              dosColumnas
                ? 'aparece max-lg:fixed max-lg:inset-0 max-lg:gap-0 max-lg:overflow-hidden max-lg:py-2 max-lg:pl-3'
                : enVideo
                ? `aparece max-lg:fixed max-lg:inset-x-0 ${volverEn ? 'max-lg:top-(--alto-cabecera)' : 'max-lg:top-0'} max-lg:bottom-(--alto-barra) max-lg:overflow-y-auto max-lg:p-4`
                : // Mixta: el bloque de arriba, con el alto que da el asa de las herramientas (plegado, no se ve pero sigue montado).
                  `max-lg:order-1 max-lg:shrink-0 max-lg:overflow-hidden ${mixtaApaisada ? 'max-lg:col-start-1 max-lg:row-span-3 max-lg:row-start-1' : ''}`
            } ${enGraficas || (movilVertical && abierta) ? 'max-lg:hidden' : ''}`}
          >
          {/* Dos vistas en pantalla ancha o con el móvil girado (vista mixta): lado a lado y del mismo tamaño, siempre A a la
              izquierda; la activa con un anillo ámbar y la otra se toca para activarla. En el móvil en vertical y en el vídeo
              grande (donde se marca), la otra va en pequeño sobre el vídeo. */}
          <div className={ladoALado ? 'grid grid-cols-2 items-start gap-3' : 'contents'} data-testid={ladoALado ? 'vistas-lado' : undefined}>
          {ladoALado && vistas.slice(0, activa).map((w, i) => otraAlLado(w, i))}
          <div
            className={
              ladoALado ? 'relative min-w-0 rounded-2xl ring-2 ring-acento' : dosColumnas ? 'relative min-w-0 flex-1' : 'relative'
            }
            data-activa={ladoALado ? 'true' : undefined}
          >
            <LienzoVideo
              key={activaViva.id}
              llenar={enVideo}
              apaisado={dosColumnas}
              topeLg={TOPE_LG}
              topeMovil={topeMovilVideo}
              ancho={info.ancho}
              alto={info.alto}
              lienzo={lienzo}
              dibujar={dibujar}
              interactivo={(tocandoEscala || (!calibrando && !!seleccionado)) && !ocupada && mostrado === deseado}
              onToque={tocandoEscala ? tocarExtremo : colocar}
              // Al calibrar no se busca ningún gomet: el extremo queda justo donde se suelta.
              previsualizar={!calibrando && seleccionado && !colocarAOjo ? previsualizar : undefined}
            />
            {mostrado === null && !error && (
              <p className="absolute inset-0 grid place-items-center text-texto-2">Decodificando…</p>
            )}
            {tocandoEscala && !ocupada && (
              <p className="pointer-events-none absolute top-2 left-2 rounded-md bg-fondo/85 px-2 py-1 text-sm" data-testid="toca-escala">
                Escala:{' '}
                {!borrador!.a
                  ? 'toca un extremo'
                  : !borrador!.b
                    ? borrador!.otroFrame
                      ? 'otro frame, empieza de nuevo: toca el otro extremo'
                      : 'toca el otro extremo'
                    : 'toca cerca de un extremo para moverlo'}
              </p>
            )}
            {!calibrando && seleccionado && !ocupada && (
              <p className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 rounded-md bg-fondo/85 px-2 py-1 text-sm">
                <span
                  className="size-3 rounded-full"
                  style={{ background: COLORES_MARCADOR[ids.indexOf(seleccionado) % COLORES_MARCADOR.length] }}
                />
                Toca: {nombreCorto(marcables.find((x) => x.id === seleccionado)!.nombre)}
                {colocarAOjo && <span className="text-texto-2">· a ojo</span>}
              </p>
            )}
            {vistas.length > 1 && (
              // Abajo a la izquierda, juntos: el conmutador y la miniatura de la otra vista (a la derecha quedan los botones del vídeo).
              <div className="absolute bottom-2 left-2 z-10 flex items-end gap-2">
                <ConmutadorVista
                  vistas={vistas.map((w, i) => ({ id: w.id, letra: LETRAS[i]!, descripcion: textoOrientacion(w.orientacion) }))}
                  activa={activaViva.id}
                  onElegir={onElegirVista}
                />
                {!ladoALado &&
                  vistas.map(
                    (w, i) =>
                      i !== activa && <MiniaturaVista key={w.id} vista={w} etiqueta={LETRAS[i]!} fuera={fuera.has(w.id)} onElegir={() => onElegirVista(w.id)} />,
                  )}
              </div>
            )}
            {marcandoEvento && (
              <button
                type="button"
                data-testid="marcar-evento-video"
                disabled={activaViva.mostrado === null || activaViva.mostrado !== activaViva.deseado}
                onClick={() => marcarEvento(claveActiva, activaViva.tabla.tiempos[activaViva.mostrado!]!)}
                className="absolute right-2 bottom-2 z-10 rounded-md bg-acento px-3 py-2 text-sm font-medium text-fondo shadow-lg disabled:opacity-40"
              >
                Es el evento · {LETRAS[activa]}
                {marcaEvento[claveActiva] !== undefined && ' ✓'}
              </button>
            )}
            {!anchoLg && (
              <button
                type="button"
                onClick={() => (enVideo ? volverDe() : setVista('video'))}
                aria-label={enVideo ? 'Volver a la vista con gráfica' : 'Ampliar el vídeo para marcar'}
                title={enVideo ? 'Volver a la vista con gráfica' : 'Ampliar el vídeo para marcar'}
                data-testid={enVideo ? 'reducir-video' : 'ampliar-video'}
                className="absolute top-2 right-2 z-10 flex size-9 items-center justify-center rounded-md border border-borde bg-fondo/85 text-texto"
              >
                {enVideo ? <ArrowsPointingInIcon className="size-5" /> : <ArrowsPointingOutIcon className="size-5" />}
              </button>
            )}
            {!anchoLg && vista !== 'graficas' && (
              <button
                type="button"
                onClick={() => setTrayectoriaCompleta((t) => !t)}
                aria-pressed={trayectoriaCompleta}
                aria-label="Mostrar la trayectoria completa"
                title="Mostrar la trayectoria completa"
                data-testid="trayectoria-compacta"
                className={`absolute top-14 right-2 z-10 flex size-9 items-center justify-center rounded-md border bg-fondo/85 ${trayectoriaCompleta ? 'border-acento text-acento' : 'border-borde text-texto'}`}
              >
                <ArrowTrendingUpIcon className="size-5" />
              </button>
            )}
          </div>
          {ladoALado && vistas.slice(activa + 1).map((w, i) => otraAlLado(w, activa + 1 + i))}
          </div>
          {!anchoLg && vista === 'mixta' && (
            <SeparadorVideo
              reparto={reparto}
              onReparto={elegirReparto}
              onArrastre={setAltoArrastre}
              lienzo={lienzo}
              proporcion={info.alto / info.ancho}
              altoBloque={altoBloque}
              onAmpliar={setVista}
            />
          )}
          {!anchoLg && vista === 'mixta' && (
            <MiniGrafica
              tiempos={tiemposGrafica}
              indice={deseado < total ? deseado : null}
              onBuscar={buscarEnComun}
              crudo={crudoPorFrame}
              filtrado={filtradoPorFrame}
              velocidad={filtrado.derivadas.velocidad}
              modo={modoMini}
              onModo={setModoMini}
              onAmpliar={() => setVista('graficas')}
            />
          )}
          {enVideo && !dosColumnas && (
            <>
              {nodoError}
              {tiraVuelta}
              {tiraMarcado}
            </>
          )}
          {dosColumnas && (
            // Sin asa para volver (se tira hacia abajo y aquí no hay sitio): queda el botón del vídeo. La barra fija (más
            // abajo) mide lo mismo y tiene el mismo relleno lateral, para que el contenido de las dos quede alineado; el hueco de abajo
            // es el de la barra.
            <div data-testid="columna-marcado" className={`flex min-h-0 shrink-0 flex-col gap-2 overflow-y-auto px-4 pb-[calc(var(--alto-barra)-0.5rem)] ${ANCHO_COLUMNA_APAISADA}`}>
              {nodoError}
              {tiraVuelta}
              {tiraMarcado}
            </div>
          )}
          </div>

          {!enVideo && nodoError && (
            <div className={`max-lg:order-2 max-lg:shrink-0 max-lg:pb-2 ${mixtaApaisada ? 'max-lg:col-start-2 max-lg:row-start-1' : ''}`}>{nodoError}</div>
          )}

          {nodoDeslizador}

          {/* Móvil: barra fija abajo con los botones, la línea de posición y los valores del frame, para
              no perderlos de vista al hacer scroll. Altura fija (nada de lo que contiene cambia de
              altura). En pantalla ancha no existe como caja (contents): queda en su sitio de siempre. */}
          <BarraPosicion
            contenedorRef={barraRef}
            t={t}
            mostrado={mostrado}
            deseado={deseado}
            total={total}
            msDecodificar={msDecodificar}
            lectura={lectura}
            deslizador={controlDeslizador}
            anguloFiltrado={anguloFiltrado}
            cero={cero}
            velocidad={filtrado.derivadas.velocidad}
            aceleracion={filtrado.derivadas.aceleracion}
            onMover={moverLibre}
            deshabilitado={navBloqueada}
            columna={dosColumnas || mixtaApaisada}
          />

          {/* En el móvil el estado del guardado va en la pestaña «Vídeo» (aquí quitaba una línea a la primera pantalla); un punto
              en esa pestaña avisa si falla. */}
          {anchoLg && (
            <div className="lg:order-3">
              <TextoGuardado g={guardado} />
            </div>
          )}
        </div>

        {/* La gráfica completa: en pantalla ancha, debajo del vídeo; en el móvil solo en la vista «Solo gráficas»
            (oculta pero montada en las demás, para no perder qué series se ven) y en la mixta se ve la pequeña. */}
        {/* Con dos vistas hay más gráficas de las que caben en la altura de la ventana: la columna se desplaza por dentro y, como
            la de herramientas, va en una caja absoluta para no alargar la fila (con su alto, la rejilla crecía igual). */}
        <div className={dosVistas ? 'max-lg:contents lg:relative lg:min-h-0' : 'contents'}>
        <div
          data-testid="vista-graficas"
          className={`flex flex-col gap-3 max-lg:order-7 lg:min-h-0${dosVistas ? ' lg:absolute lg:inset-0 lg:overflow-y-auto' : ''} ${
            enGraficas ? `aparece max-lg:fixed max-lg:inset-x-0 max-lg:top-0 max-lg:bottom-(--alto-barra) max-lg:z-30 max-lg:overflow-y-auto max-lg:bg-fondo ${apaisado ? 'max-lg:p-2' : 'max-lg:p-4'}` : ''
          } ${enGraficas ? '' : 'max-lg:hidden'}`}
        >
          {enGraficas && !apaisado && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs tracking-wider text-texto-2 uppercase">Solo gráficas</span>
              <button
                type="button"
                onClick={() => volverDe()}
                aria-label="Volver a la vista con vídeo"
                title="Volver a la vista con vídeo"
                data-testid="reducir-graficas"
                className="flex size-9 items-center justify-center rounded-md border border-borde text-texto"
              >
                <ArrowsPointingInIcon className="size-5" />
              </button>
            </div>
          )}

          {t3 && rangoComun && (
            <>
              <div className="flex shrink-0 self-start overflow-hidden rounded-md border border-borde text-xs" role="group" aria-label="Qué enseña la gráfica" data-testid="conmutador-grafica-central">
                {(['3d', '2d'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={graficaCentral === m}
                    onClick={() => elegirGraficaCentral(m)}
                    data-testid={`ver-grafica-${m}`}
                    className={`px-3 py-1.5 ${graficaCentral === m ? 'bg-acento text-fondo' : 'text-texto-2'}`}
                  >
                    {m === '3d' ? 'Ángulos 3D' : '2D por vista'}
                  </button>
                ))}
              </div>
              {central3d && (
                <Grafica3DCentral
                  t3={t3}
                  instante={deseado < total ? tabla.tiempos[deseado]! + desfaseActiva : null}
                  desde={rangoComun.desde}
                  hasta={rangoComun.hasta}
                  onBuscar={buscarEnComun}
                  ampliada={enGraficas || anchoLg}
                />
              )}
            </>
          )}

          {/* Con los ángulos 3D en su sitio, lo 2D sigue montado (no pierde estado), oculto. */}
          <div className={central3d ? 'hidden' : 'contents'}>
          <PanelGrafica
            ampliada={enGraficas || anchoLg}
            tiempos={tiemposGrafica}
            indice={deseado < total ? deseado : null}
            onBuscar={buscarEnComun}
            rango={rangoComun ?? undefined}
            comparacion={
              comparadaA && comparadaB && rangoComun ? (
                <PanelComparacion
                  vistas={[comparadaA, comparadaB]}
                  indices={[indiceComun(vistaA!), indiceComun(vistaB!)]}
                  desde={rangoComun.desde}
                  hasta={rangoComun.hasta}
                  instante={deseado < total ? tabla.tiempos[deseado]! + desfaseActiva : null}
                  onBuscar={buscarEnComun}
                  enFlancos={enFlancos(vistaA!.orientacion, vistaB!.orientacion)}
                />
              ) : undefined
            }
            titulo={articulacion.nombre.replace(/\s*\(.*\)$/, '')}
            positivo={articulacion.positivo}
            crudo={crudoPorFrame}
            filtrado={filtradoPorFrame}
            velocidad={filtrado.derivadas.velocidad}
            corte={filtrado.corte}
            segmentos={seriesSegmentos}
            resumen={<ResumenGrafica resumen={resumen} instantesInterpolados={instantesInterpolados} validez={validez} />}
            lado={enGraficas && apaisado}
            accion={
              // Móvil girado: sin cabecera ni asa (no hay alto), el botón de volver va en la fila del título de la gráfica.
              enGraficas && apaisado ? (
                <button
                  type="button"
                  onClick={() => volverDe()}
                  aria-label="Volver a la vista con vídeo"
                  title="Volver a la vista con vídeo"
                  data-testid="reducir-graficas"
                  className="flex size-9 items-center justify-center rounded-md border border-borde text-texto"
                >
                  <ArrowsPointingInIcon className="size-5" />
                </button>
              ) : undefined
            }
          />
          </div>

          {error && <p className="rounded-md border border-red-400/50 p-3 text-red-300">{error}</p>}
        </div>
        </div>
      </div>

      {/* Columna de herramientas. En pantalla ancha va fija (sticky) con su propio scroll, para que
          el vídeo y la gráfica no se muevan al recorrer los paneles. */}
      {/* En el móvil la columna es `contents`: la tira de pestañas cuelga de la página (como el vídeo) y se
          queda pegada durante todo el desplazamiento, también al pasar a la gráfica de debajo; un `sticky`
          dentro de la columna se iría con ella al acabar sus paneles. */}
      {/* Pantalla ancha: la columna mide lo mismo que la fila del vídeo y la gráfica (estira la rejilla) pero no la alarga: va en una caja
          absoluta. Debajo de las pestañas, UNA tarjeta (esquinas redondeadas siempre) que es la que se desplaza por dentro si el panel
          abierto excede esa altura; los paneles de dentro pierden su caja propia y se separan con una línea. */}
      <div className="max-lg:contents lg:relative">
      <div className="max-lg:contents lg:absolute lg:inset-0 lg:flex lg:flex-col lg:gap-3" data-testid="columna-herramientas">
        <Pestanas
          pestanas={pestanasVisor}
          // En el móvil en vertical es la fila de botones de abajo: ninguno marcado mientras no hay una herramienta abierta.
          activa={movilVertical && !abierta ? '' : pestana}
          onElegir={(id) => {
            if (!movilVertical) return setPestana(id)
            if (id === 'marcar') {
              // Marcar y seguir se hacen en el vídeo grande.
              setPestana(id)
              setAbierta(false)
              setVista('video')
            } else if (abierta && pestana === id) setAbierta(false)
            else {
              setPestana(id)
              setAbierta(true)
            }
          }}
          contenedorRef={tiraRef}
          abajo={movilVertical}
          className={`${movilVertical ? 'max-lg:order-7' : 'max-lg:order-5'} max-lg:shrink-0 ${mixtaApaisada ? 'max-lg:col-start-2 max-lg:row-start-2' : ''} ${ampliada ? 'max-lg:hidden' : ''}`}
        />

        <div
          data-testid="panel-herramientas"
          className={`flex flex-col gap-3 max-lg:relative max-lg:min-h-0 max-lg:flex-1 max-lg:overflow-y-auto max-lg:pb-2 ${movilVertical ? 'max-lg:order-2' : 'max-lg:order-6 max-lg:pt-2'} ${mixtaApaisada ? 'max-lg:col-start-2 max-lg:row-start-3 max-lg:mb-(--alto-barra)' : ''} lg:relative lg:min-h-0 lg:flex-1 lg:gap-0 lg:overflow-y-auto lg:rounded-2xl lg:border lg:border-borde lg:bg-panel lg:p-4 lg:[&_section]:rounded-none lg:[&_section]:border-0 lg:[&_section]:bg-transparent lg:[&_section]:p-0 lg:[&_section+section]:mt-4 lg:[&_section+section]:border-t lg:[&_section+section]:border-borde lg:[&_section+section]:pt-4 ${ampliada || (movilVertical && !abierta) ? 'max-lg:hidden' : ''}`}
        >
          <PanelPestana id="marcar" activa={pestana === 'marcar'}>
            <PanelMarcar
              lado={ladoActiva}
              frontal={orientacion.plano === 'frontal'}
              marcadores={marcables}
              estadosMarcadores={estadosMarcadores}
              seleccionado={seleccionado}
              onElegirMarcador={setSeleccionado}
              siguiendo={siguiendo}
              colocarAOjo={colocarAOjo}
              onCambiarAOjo={() => setColocarAOjo((v) => !v)}
              listoParaSeguir={listoParaSeguir}
              conGomets={conGomets}
              deteccion={panelDeteccion}
              onAnadirGomets={activaViva.anadirGomets}
              marcasManualesAqui={marcasManualesAqui}
              mostrado={mostrado}
              onQuitarManual={quitarManual}
              framesAnclas={framesAnclas}
              onQuitarMarcasPosteriores={quitarMarcasPosteriores}
              progresoSeguimiento={progresoSeguimiento}
              onSeguir={seguirDesdeAqui}
              onParar={pararSeguimiento}
              aviso={aviso}
              onIr={irLibre}
              huecosCortos={huecosCortos.length}
              hayInterpolados={hayInterpolados}
              onRellenarHuecos={rellenarHuecosCortos}
              onQuitarInterpolados={quitarInterpolados}
              trayectoriaCompleta={trayectoriaCompleta}
              onTrayectoriaCompleta={setTrayectoriaCompleta}
              conTrayectoria={conTrayectoria}
              onElegirTrayectoria={elegirTrayectoria}
              articulacion={articulacion}
              angulo={angulo}
              anguloRedondeado={anguloRedondeado}
            />
          </PanelPestana>

          <PanelPestana id="analisis" activa={pestana === 'analisis'}>
            <AvisoClinico />
            {orientacion.plano === articulacion.plano && (
              <AvisoValidez
                validez={validez}
                que={`${dosVistas ? `${LETRAS[activa]} · ` : ''}${articulacion.nombre.replace(/\s*\(.*\)$/, '')}`}
                onIr={(tv) => buscarEnComun(tv + desfaseActiva)}
                onRepetir={onRepetir}
                onDescartar={onDescartar}
                deshabilitado={ocupada}
              />
            )}
            <PanelAnalisis
              ajustes={ajustes}
              onCambiarAjustes={cambiarAjustes}
              filtrado={filtrado}
              anguloFiltrado={anguloFiltrado}
              mostrado={mostrado}
              marcadores={marcables}
              tramoEstatico={tramoEstatico}
              cero={cero}
              t={t}
              tiempos={tabla.tiempos}
              total={total}
              onCambiarTramo={cambiarTramo}
              generarCsv={(formato) => generarCsv(formato, sincroniaCsv)}
              conEscala={!!calibracion}
              mismoPlano={orientacion.plano === articulacion.plano}
              siguiendo={ocupada}
              articulaciones={activaViva.articulaciones}
              articulacion={articulacion}
              onElegirArticulacion={activaViva.elegirArticulacion}
              comparacion={activaViva.comparacionFuentes}
              tiemposGrafica={tiemposGrafica}
              onBuscar={buscarEnComun}
            />
            <PanelCervical
              vista={activaViva}
              otra={vistas.length > 1 ? vistas[activa === 0 ? 1 : 0]! : null}
              ajustes={ajustes}
              mostrado={mostrado}
              onIr={(tv) => buscarEnComun(tv + desfaseActiva)}
              deshabilitado={ocupada}
            />
            <PanelMarcha
              vista={activaViva}
              filtrado={filtrado}
              ajustes={ajustes}
              cero={cero}
              calibracion={calibracion}
              lado={ladoActiva}
              t={mostrado !== null ? (tabla.tiempos[mostrado] ?? null) : null}
              onIr={(tv) => buscarEnComun(tv + desfaseActiva)}
              nombreArchivo={info.nombre}
              deshabilitado={ocupada}
              onRepetir={onRepetir}
              onDescartar={onDescartar}
            />
            {t3 && rangoComun && (
              <Panel3D
                t3={t3}
                instante={deseado < total ? tabla.tiempos[deseado]! + desfaseActiva : null}
                desde={rangoComun.desde}
                hasta={rangoComun.hasta}
                onBuscar={buscarEnComun}
                ajustes={ajustes}
              />
            )}
          </PanelPestana>

          <PanelPestana id="escala" activa={pestana === 'escala'}>
            <PanelEscala
              calibracion={calibracion}
              borrador={borrador}
              medicion={medicion}
              framesTramo={framesTramo}
              desfase={desfase}
              segmentos={segmentos}
              tramos={{ cero: tramoEstatico, primeros: tramoInicial(tabla.tiempos), actual: t }}
              constancia={constancia}
              onIr={irLibre}
              frameCalibracion={frameCalibracion === null ? null : frameCalibracion + 1}
              onEmpezar={empezarEscala}
              onBorrador={setBorrador}
              onGuardar={guardarEscala}
              onCancelar={() => setBorrador(null)}
              onQuitar={quitarEscala}
              onIrAlFrame={() => frameCalibracion !== null && irLibre(frameCalibracion)}
              deshabilitado={ocupada}
            />

          </PanelPestana>

          <PanelPestana id="video" activa={pestana === 'video'}>
            {!anchoLg && <TextoGuardado g={guardado} />}
            {vistas.length === 1 && <AnadirVista existentes={[activaViva.huella]} onAnadir={onAnadirVista} />}
            {vistas.length === 2 && (
              <SincronizarVistas
                referencia={vistas[0]!}
                vista={vistas[1]!}
                onSincronia={onSincronia}
                marcando={marcandoEvento}
                marca={marcaEvento}
                onEmpezar={empezarEvento}
                onTerminar={terminarEvento}
                onMarcar={marcarEvento}
              />
            )}
            {vistas.length === 2 && (
              <Calibrar3D
                a={vistas[0]!}
                b={vistas[1]!}
                calibracion={calibracion3d}
                estatura={estatura}
                onCalibracion={onCalibracion3d}
                deshabilitado={vistas.some((w) => w.siguiendo || w.detectando)}
              />
            )}
            <DatosVideo info={info} total={total} est={est} orientacion={orientacion} msDecodificar={msDecodificar} lectura={lectura} />
            {/* En el móvil la página no se desplaza y el pie (rama y commit) quedaría bajo la barra: va aquí. */}
            {!anchoLg && (
              <p className="font-mono text-xs text-texto-2" data-testid="pie-visor">
                {__RAMA__} · {__COMMIT__}
              </p>
            )}
          </PanelPestana>
        </div>
      </div>
      </div>
    </div>
  )
}
