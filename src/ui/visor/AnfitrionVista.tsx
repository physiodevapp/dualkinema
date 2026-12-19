import type { CaraVista } from '../../core/cervical/sesion'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { MarchaGuardada } from '../../core/marcha/guardado'
import type { Lado } from '../../core/articulaciones/catalogo'
import { ladoDeLaVista, marcadoresParaVista, modeloDeVista } from '../../core/articulaciones/modeloVista'
import type { AjustesFiltro } from '../../core/filtros/tramos'
import type { ModeloMarcadores } from '../../core/modelo/tipos'
import { fuenteDe, marcadoresSinMarcadores, type Fuente } from '../../core/pose/catalogo'
import { useVista } from './useVista'
import type { EntradaVista, VistaViva } from './vistas'

interface Props {
  readonly entrada: EntradaVista
  readonly modelo: ModeloMarcadores
  /** La pierna de la sesión (la de la vista de referencia): la de una vista de frente. Una de perfil sigue la que ve su cámara. */
  readonly ladoSesion: Lado
  /** El ajuste del filtro, uno para toda la sesión. */
  readonly filtro: AjustesFiltro
  readonly avisoInicial?: string
  /** Es la vista que se marca; las demás siguen el cursor común. */
  readonly activa: boolean
  /** Esta vista cambió de frame (el cursor común mueve con ello las demás). Debe ser estable. */
  readonly alCambiarFrame: (id: string, frame: number) => void
  /** La vista pasa a seguir también lo de la otra fuente (los puntos al detectar, o los gomets a petición). */
  readonly alUsarFuente: (id: string, fuente: Fuente) => void
  readonly children: (vista: VistaViva) => ReactNode
}

/**
 * Los hooks de una vista (`useVista`) viven en este componente: un hook no se puede llamar en un bucle de longitud
 * variable, así que cada vista tiene el suyo y entrega su estado a quien pinta por una función hija. Se anidan (ver
 * `Anfitriones`): quien pinta recibe todas las vistas en el mismo render, sin un render de retraso.
 */
export default function AnfitrionVista({ entrada, modelo, ladoSesion, filtro, avisoInicial, activa, alCambiarFrame, alUsarFuente, children }: Props) {
  const id = entrada.id
  const alCambiar = useCallback((frame: number) => alCambiarFrame(id, frame), [alCambiarFrame, id])
  const usarPose = useCallback(() => alUsarFuente(id, 'sinMarcadores'), [alUsarFuente, id])
  const anadirGomets = useCallback(() => alUsarFuente(id, 'gomets'), [alUsarFuente, id])
  // La marcha (fase 9) vive aquí, como todo lo de la vista: el cuerpo del visor se vuelve a montar al añadir una vista.
  const [marcha, setMarcha] = useState<MarchaGuardada | null>(entrada.marcha ?? null)
  const [revMarcha, setRevMarcha] = useState(0)
  const cambiarMarcha = useCallback((m: MarchaGuardada | null) => {
    setMarcha(m)
    setRevMarcha((n) => n + 1)
  }, [])
  const [cervical, setCervical] = useState<CaraVista | null>(entrada.cervical ?? null)
  const [revCervical, setRevCervical] = useState(0)
  const cambiarCervical = useCallback((c: CaraVista | null) => {
    setCervical(c)
    setRevCervical((n) => n + 1)
  }, [])
  // Lo que ve esta vista del modelo de la sesión: sus marcadores y la articulación de su plano (D4). Una vista nueva sigue
  // los de su plano con la fuente con que se abrió (gomets o sin marcadores, fase 5), de su pierna (Kinema 1B).
  const fuente = entrada.fuente ?? 'gomets'
  const lado = ladoDeLaVista(entrada.orientacion, ladoSesion)
  const marcadores = useMemo(
    () =>
      entrada.marcadores ??
      (fuente === 'sinMarcadores' ? marcadoresSinMarcadores(entrada.orientacion) : marcadoresParaVista(modelo, entrada.orientacion, lado, (a) => fuenteDe(a) === fuente)),
    [entrada.marcadores, modelo, entrada.orientacion, lado, fuente],
  )
  const modeloVista = useMemo(() => modeloDeVista(modelo, marcadores, entrada.orientacion, lado), [modelo, marcadores, entrada.orientacion, lado])
  const vista = useVista({
    video: entrada.video,
    orientacion: entrada.orientacion,
    modelo: modeloVista,
    inicial: entrada.inicial,
    filtro,
    cerosGuardados: entrada.ceros,
    calibracionGuardada: entrada.calibracion,
    avisoInicial,
    activa,
    alCambiarFrame: alCambiar,
    deteccionGuardada: entrada.deteccion,
    articulacionGuardada: entrada.articulacion,
    alUsarPose: usarPose,
  })
  return children({ id: entrada.id, orientacion: entrada.orientacion, desfaseS: entrada.desfase, sincronia: entrada.sincronia, propuesta: entrada.propuesta, sensores: entrada.sensores ?? null, marcadores, anadirGomets, marcha, cambiarMarcha, revMarcha, cervical, cambiarCervical, revCervical, ...vista })
}
