import { useState } from 'react'
import { XCircleIcon } from '@heroicons/react/24/outline'
import { textoMotivo, type MotivoInvalidez, type ValidezAngulo } from '../../core/articulaciones/validez'
import { InfoGlosario } from '../glosario/Glosario'

const boton = 'min-h-11 rounded-md border border-borde px-3 text-sm text-texto disabled:opacity-50'

interface Props {
  /** La validez de la medida que se mira (o, en la marcha, sus motivos). */
  readonly validez: Pick<ValidezAngulo, 'valida' | 'motivos' | 'max' | 'min' | 'irA'>
  /** Qué medida es, para el título («Rodilla derecha», «Parámetros de la marcha»). */
  readonly que: string
  /** Lleva la vista a un instante de su vídeo (s). */
  readonly onIr: (t: number) => void
  readonly onRepetir: () => void
  readonly onDescartar: () => void
  readonly deshabilitado?: boolean
  readonly testid?: string
}

/**
 * Una medida que no se puede dar por válida (Kinema 1B, paso 3): el motivo y qué hacer. «Ir al hueco» para corregirlo a
 * mano (al corregirlo, deja de salir), «Repetir la toma» o «Descartar» la sesión (pide confirmación). Con la medida
 * válida pero un extremo no válido (junto a un hueco, o en el borde del vídeo con el ángulo aún cambiando), solo lo dice y,
 * si es un hueco, lleva a él. Sin nada de eso, no sale.
 */
export default function AvisoValidez({ validez, que, onIr, onRepetir, onDescartar, deshabilitado = false, testid = 'aviso-validez' }: Props) {
  const [confirmar, setConfirmar] = useState(false)
  const extremos = [validez.max?.junto ? 'el máximo' : null, validez.min?.junto ? 'el mínimo' : null].filter((x) => x !== null)
  const noValida = !validez.valida && validez.motivos.length > 0
  if (!noValida && extremos.length === 0) return null
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-red-400/60 bg-panel p-4 text-sm lg:mb-4" data-testid={testid}>
      <h2 className="flex items-center gap-2 font-medium text-red-300">
        <XCircleIcon className="size-5 shrink-0" aria-hidden />
        <span className="flex-1">{noValida ? `${que}: medida no válida` : `${que}: ${extremos.join(' y ')} no ${extremos.length > 1 ? 'son válidos' : 'es válido'}`}</span>
        <InfoGlosario id="validez" tema="las medidas no válidas" className="-my-1.5" />
      </h2>
      {noValida ? (
        <ul className="list-disc pl-5 text-texto" data-testid="motivos-validez">
          {validez.motivos.map((m: MotivoInvalidez, i) => (
            <li key={i}>{textoMotivo(m)}</li>
          ))}
        </ul>
      ) : (
        <>
          {[validez.max, validez.min].some((e) => e?.causa === 'hueco') && (
            <p className="text-texto">Junto a un frame sin ángulo o a imágenes que faltan: el de verdad puede estar en el hueco. Corrígelo a mano o no uses ese valor.</p>
          )}
          {[validez.max, validez.min].some((e) => e?.causa === 'borde') && (
            <p className="text-texto" data-testid="extremo-borde">
              En el borde del vídeo, con el ángulo aún cambiando: el de verdad puede estar antes o después de la grabación. No uses ese
              valor o repite la toma empezando y acabando quieto.
            </p>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {validez.irA !== null && (
          <button type="button" className={boton} onClick={() => onIr(validez.irA!)} disabled={deshabilitado} data-testid="validez-ir">
            Ir al hueco
          </button>
        )}
        {noValida && (
          <>
            <button type="button" className={boton} onClick={onRepetir} disabled={deshabilitado} data-testid="validez-repetir">
              Repetir la toma
            </button>
            <button type="button" className={boton} onClick={() => setConfirmar(true)} disabled={deshabilitado || confirmar} data-testid="validez-descartar">
              Descartar
            </button>
          </>
        )}
      </div>
      {confirmar && (
        <div className="flex flex-col gap-2 rounded-md border border-red-400/60 p-3" role="alertdialog" aria-label="Descartar la sesión" data-testid="confirmar-descartar">
          <p className="text-texto">Se borra de este dispositivo todo lo hecho en esta sesión (marcas, seguimiento y análisis). El vídeo no se borra.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${boton} border-red-400 text-red-300`} onClick={onDescartar} data-testid="confirmar-descartar-si">
              Descartar la sesión
            </button>
            <button type="button" className={boton} onClick={() => setConfirmar(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
