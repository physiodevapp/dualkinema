import type { ResumenSerie } from '../../core/graficas/rango'
import { textoMotivo, type ValidezAngulo } from '../../core/articulaciones/validez'
import { InfoGlosario } from '../glosario/Glosario'
import { fmt, grados } from './formato'

interface Props {
  resumen: ResumenSerie
  /** Instantes de la serie que son interpolados (a petición). */
  instantesInterpolados: number
  /** Si la medida se puede dar por válida (Kinema 1B, paso 3). */
  validez: ValidezAngulo
}

/**
 * Máximo, mínimo y huecos de la serie del ángulo, bajo la gráfica. Una medida no válida no da el máximo ni el mínimo:
 * dice por qué (Kinema 1B, paso 3). Un extremo junto a un hueco, o en el borde del vídeo con el ángulo aún cambiando, se
 * marca como no válido. Los espacios entre partes van fuera de los `whitespace-nowrap`: si no, la línea no se puede partir,
 * se sale del panel y tapa lo de al lado.
 */
export default function ResumenGrafica({ resumen, instantesInterpolados, validez }: Props) {
  const noValido = (
    <span className="text-red-300" data-testid="extremo-no-valido">
      {' '}
      (no válido)
    </span>
  )
  return (
    <p className="font-mono text-xs text-texto-2" data-testid="resumen-grafica">
      {resumen.max && resumen.min ? (
        <>
          {!validez.valida && validez.motivos.length > 0 ? (
            <span className="text-red-300" data-testid="medida-no-valida">
              No válida: {validez.motivos.map(textoMotivo).join('; ')}
            </span>
          ) : (
            <>
              <span className="whitespace-nowrap">
                máx. {grados(resumen.max.valor)}° (t = {fmt(resumen.max.t, 2)} s){validez.max?.junto && noValido}
              </span>{' '}
              ·{' '}
              <span className="whitespace-nowrap">
                mín. {grados(resumen.min.valor)}° (t = {fmt(resumen.min.t, 2)} s){validez.min?.junto && noValido}
              </span>
            </>
          )}
          {resumen.huecos > 0 && (
            <>
              {' '}
              <span className="whitespace-nowrap text-red-300">
                · {resumen.huecos} sin valor <InfoGlosario id="huecos" tema="los huecos (sin valor)" className="-my-1.5 align-middle" />
              </span>
            </>
          )}
          {instantesInterpolados > 0 && (
            <>
              {' '}
              <span className="whitespace-nowrap text-interpolado">
                · {instantesInterpolados} interpolados <InfoGlosario id="interpolado" tema="lo interpolado" className="-my-1.5 align-middle" />
              </span>
            </>
          )}
        </>
      ) : (
        'Sin datos todavía: marca los gomets y pulsa «Seguir desde aquí».'
      )}
    </p>
  )
}
