import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import { AVISO_CLINICO } from '../../core/exportacion/aviso'
import { InfoGlosario } from '../glosario/Glosario'

/**
 * El aviso clínico (Kinema 1B) arriba de «Análisis»: fijo, sin cerrar, también al reabrir una sesión (no depende de nada
 * guardado). Dentro de cada gráfica de ángulos va el rótulo de `GraficaTiempo`, que no cambia ninguna altura.
 */
export default function AvisoClinico() {
  return (
    <p className="flex items-center gap-2 rounded-2xl border border-acento/60 bg-panel px-4 py-2 text-sm text-texto lg:mb-4" data-testid="aviso-clinico">
      <ExclamationTriangleIcon className="size-5 shrink-0 text-acento" aria-hidden />
      <span className="flex-1">{AVISO_CLINICO}</span>
      <InfoGlosario id="aviso-clinico" tema="el aviso de ángulos estimados" className="-my-1.5" />
    </p>
  )
}
