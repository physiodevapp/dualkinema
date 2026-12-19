import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { conRodillaFrontal, conRodillaSagital, modeloRodilla3, type Lado } from '../core/articulaciones/catalogo'
import { ladoDeLaVista, marcadoresParaVista } from '../core/articulaciones/modeloVista'
import { conPose, fuenteDe, marcadoresSinMarcadores, type Fuente } from '../core/pose/catalogo'
import type { OrientacionVista } from '../core/geometria/canonico'
import { AJUSTES_FILTRO_DEFECTO, type AjustesFiltro } from '../core/filtros/tramos'
import type { ModeloMarcadores, Sincronia } from '../core/modelo/tipos'
import type { Calibracion3D } from '../core/tresd/calibracion3d'
import type { Ajustes3D, EsqueletoGuardado } from '../core/persistencia/esqueleto'
import type { VideoAbierto } from '../media/video'
import { ladoDeVista } from './marcadores'
import AnfitrionVista from './visor/AnfitrionVista'
import CuerpoVisor from './visor/CuerpoVisor'
import { esPestana, guardarPestana, leerPestana, PESTANA_DEFECTO } from './visor/preferencias'
import type { SesionAbierta } from './visor/useGuardado'
import { useCursorComun } from './visor/useCursorComun'
import type { EntradaVista, VistaViva } from './visor/vistas'

interface Props {
  /** Las vistas de la sesión, la de referencia primero. */
  vistas: readonly EntradaVista[]
  sesion: SesionAbierta
  /** Al recuperar una sesión: su modelo, tal como se guardó. */
  modelo?: ModeloMarcadores
  /** Al recuperar: el ajuste del filtro guardado (null = el de por defecto). */
  filtro?: AjustesFiltro | null
  avisoInicial?: string
  /** Se ha abierto otro vídeo como vista nueva de la sesión. */
  onAnadirVista: (video: VideoAbierto, orientacion: OrientacionVista, fuente: Fuente) => void
  /** La pestaña con que empezar (al abrir una grabación doble, «Vídeo», donde está la sincronía propuesta). */
  pestanaInicial?: string
  /** Al recuperar: la calibración 3D y la estatura guardadas (fase 6). */
  calibracion3d?: Calibracion3D | null
  estatura?: number | null
  /** Al recuperar: lo que se miraba en el 3D y el esqueleto ajustado. */
  inicial3d?: { readonly tresd: Ajustes3D | null; readonly esqueleto: EsqueletoGuardado | null }
  /** Una medida no es válida (Kinema 1B, paso 3): repetir la toma, o descartar la sesión. */
  onRepetir: () => void
  onDescartar: () => void
}

interface PropsAnfitriones {
  readonly entradas: readonly EntradaVista[]
  readonly acumuladas: readonly VistaViva[]
  readonly modelo: ModeloMarcadores
  readonly lado: Lado
  readonly filtro: AjustesFiltro
  readonly avisoInicial?: string
  readonly activaId: string
  readonly alCambiarFrame: (id: string, frame: number) => void
  readonly alUsarFuente: (id: string, fuente: Fuente) => void
  readonly children: (vistas: readonly VistaViva[]) => ReactNode
}

/** Una vista dentro de otra: cada una con sus hooks, y el último nivel pinta con todas. */
function Anfitriones({ entradas, acumuladas, modelo, lado, filtro, avisoInicial, activaId, alCambiarFrame, alUsarFuente, children }: PropsAnfitriones) {
  const [primera, ...resto] = entradas
  return (
    <AnfitrionVista
      entrada={primera!}
      modelo={modelo}
      ladoSesion={lado}
      filtro={filtro}
      avisoInicial={avisoInicial}
      activa={primera!.id === activaId}
      alCambiarFrame={alCambiarFrame}
      alUsarFuente={alUsarFuente}
    >
      {(vista) =>
        resto.length ? (
          <Anfitriones
            entradas={resto}
            acumuladas={[...acumuladas, vista]}
            modelo={modelo}
            lado={lado}
            filtro={filtro}
            activaId={activaId}
            alCambiarFrame={alCambiarFrame}
            alUsarFuente={alUsarFuente}
          >
            {children}
          </Anfitriones>
        ) : (
          children([...acumuladas, vista])
        )
      }
    </AnfitrionVista>
  )
}

/**
 * La sesión del visor: el modelo de marcadores, las vistas abiertas (cada una con sus hooks en un `AnfitrionVista`), la
 * vista activa con el cursor común y la pestaña abierta. `CuerpoVisor` pinta la vista activa y se ocupa de lo común
 * (reparto de la pantalla y guardado).
 */
export default function Visor({ vistas, sesion, modelo: modeloGuardado, filtro, avisoInicial, onAnadirVista, pestanaInicial, calibracion3d: calibracionGuardada, estatura: estaturaGuardada, inicial3d, onRepetir, onDescartar }: Props) {
  // Un único modelo por sesión con todos los marcadores (D4): la rodilla con 3 gomets en la pierna que ve la cámara de la
  // vista de referencia (lateral) y, para una vista de frente, sus 3 marcadores y el FPPA de esa rodilla. Cada vista sigue
  // los suyos (`modeloDeVista`). Una sesión recuperada parte del que se guardó con ella. Se fija al abrir, ya con lo de la
  // vista de frente, para que no cambie al añadirla (lo de cada vista depende de él).
  // Fase 5: también lo sin marcadores (`conPose`: los 12 puntos del modelo, los puntos medios y las articulaciones de perfil
  // y de frente), para que no cambie al detectar el cuerpo; una vista con gomets no los sigue hasta que se detecta en ella.
  // Kinema 1B: también lo de perfil de la otra pierna (gomets y sin marcadores), al final para no cambiar el orden de lo
  // guardado. Con dos vistas de perfil, una en cada flanco, cada cámara sigue los gomets de la pierna que ve
  // (`ladoDeLaVista`); antes la B seguía la de la A y la rotulaba y exportaba con el lado de la A.
  const lado = ladoDeVista(vistas[0]!.orientacion)
  const modelo = useMemo(() => {
    const otro: Lado = lado === 'der' ? 'izq' : 'der'
    const deA = conPose(conRodillaFrontal(modeloGuardado ?? modeloRodilla3(lado), lado), lado)
    return conPose(conRodillaSagital(deA, otro), otro)
  }, [modeloGuardado, lado])
  const recuperada = !!vistas[0]!.inicial
  const cursor = useCursorComun(vistas[0]!.id)
  // El desfase y la sincronía de cada vista cambian al sincronizar: se guardan aquí, sobre lo que traía cada vista.
  const [sinc, setSinc] = useState<Readonly<Record<string, { desfase: number; sincronia: Sincronia }>>>({})
  // Sube con cada cambio, para que el guardado se entere.
  const [revSinc, setRevSinc] = useState(0)
  const fijarSincronia = useCallback((id: string, desfase: number, sincronia: Sincronia) => {
    setSinc((s) => ({ ...s, [id]: { desfase, sincronia } }))
    setRevSinc((n) => n + 1)
  }, [])
  // Lo que se añade a una vista después de abrirla (se guarda con ella): los puntos del modelo al detectar el cuerpo en una
  // con gomets, o los gomets de su plano en una que empezó sin marcadores («Añadir los gomets»). Claves `id|fuente`.
  const [anadidas, setAnadidas] = useState<ReadonlySet<string>>(new Set())
  const usarFuente = useCallback((id: string, fuente: Fuente) => {
    const clave = `${id}|${fuente}`
    setAnadidas((s) => (s.has(clave) ? s : new Set([...s, clave])))
  }, [])
  const entradas = useMemo(
    () =>
      vistas.map((v) => {
        const conSinc = sinc[v.id] ? { ...v, ...sinc[v.id] } : v
        const pose = anadidas.has(`${v.id}|sinMarcadores`)
        const gomets = anadidas.has(`${v.id}|gomets`)
        if (!pose && !gomets) return conSinc
        const deGomets = () => marcadoresParaVista(modelo, v.orientacion, ladoDeLaVista(v.orientacion, lado), (a) => fuenteDe(a) === 'gomets')
        const propios = v.marcadores ?? (v.fuente === 'sinMarcadores' ? marcadoresSinMarcadores(v.orientacion) : deGomets())
        const nuevos = [...(pose ? marcadoresSinMarcadores(v.orientacion) : []), ...(gomets ? deGomets() : [])].filter((id) => !propios.includes(id))
        return nuevos.length ? { ...conSinc, marcadores: [...propios, ...nuevos] } : conSinc
      }),
    [vistas, sinc, anadidas, modelo, lado],
  )
  // Un solo filtro para toda la sesión: las vistas se comparan con el mismo corte y se guarda uno (cada vista lo limita a
  // 0,4·sus fps). Vive aquí, como la sincronía, y no en cada vista: antes cada una tenía el suyo y solo se guardaba el de A.
  const [ajustes, setAjustes] = useState<AjustesFiltro>(filtro ?? AJUSTES_FILTRO_DEFECTO)
  const [revAjustes, setRevAjustes] = useState(0)
  const cambiarAjustes = useCallback((a: AjustesFiltro) => {
    setAjustes(a)
    setRevAjustes((n) => n + 1)
  }, [])
  // La calibración 3D de las dos vistas y la estatura (fase 6): de la sesión, como el filtro.
  const [tresd, setTresd] = useState<{ calibracion: Calibracion3D | null; estatura: number | null }>({ calibracion: calibracionGuardada ?? null, estatura: estaturaGuardada ?? null })
  const [rev3d, setRev3d] = useState(0)
  const fijarTresd = useCallback((calibracion: Calibracion3D | null, estatura: number | null) => {
    setTresd({ calibracion, estatura })
    setRev3d((n) => n + 1)
  }, [])
  // Pestañas de herramientas. Con un vídeo nuevo (nada marcado todavía) se empieza en «Marcar»; al recuperar un trabajo,
  // en la pestaña que se usó. Viven aquí (no en el cuerpo) para no perderse al abrir otra vista.
  const [pestana, setPestanaAbierta] = useState<string>(() => pestanaInicial ?? (recuperada ? leerPestana() : PESTANA_DEFECTO))
  const setPestana = (id: string) => {
    setPestanaAbierta(id)
    if (esPestana(id)) guardarPestana(id)
  }
  return (
    <Anfitriones
      entradas={entradas}
      acumuladas={[]}
      modelo={modelo}
      lado={lado}
      filtro={ajustes}
      avisoInicial={avisoInicial}
      activaId={cursor.activaId}
      alCambiarFrame={cursor.propagar}
      alUsarFuente={usarFuente}
    >
      {(vivas) => (
        <CuerpoVisor
          vistas={vivas}
          activa={Math.max(0, vivas.findIndex((w) => w.id === cursor.activaId))}
          sesion={sesion}
          modelo={modelo}
          lado={lado}
          recuperada={recuperada}
          // Una vista recién añadida (sin lo guardado) hace que la sesión con las dos aún no esté guardada.
          sinGuardar={vistas.length > 1 && vistas.some((v) => !v.inicial)}
          pestana={pestana}
          onPestana={setPestana}
          fuera={cursor.fuera}
          registrarVistas={cursor.registrar}
          sincronizarVistas={cursor.sincronizar}
          enlazarCursor={cursor.enlazar}
          onSincronia={fijarSincronia}
          revSinc={revSinc}
          ajustes={ajustes}
          onCambiarAjustes={cambiarAjustes}
          revAjustes={revAjustes}
          calibracion3d={tresd.calibracion}
          estatura={tresd.estatura}
          onCalibracion3d={fijarTresd}
          rev3d={rev3d}
          inicial3d={inicial3d}
          onElegirVista={cursor.elegirActiva}
          onAnadirVista={onAnadirVista}
          onRepetir={onRepetir}
          onDescartar={onDescartar}
        />
      )}
    </Anfitriones>
  )
}
