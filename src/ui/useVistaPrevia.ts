import { useEffect, useRef, type RefObject } from 'react'

/*
 * La vista previa de la cámara en un `<video>` (grabar con uno o dos móviles, laboratorio).
 *
 * En la ronda del 20-12-2026 (Kinema 1B, paso 4), tras bloquear la pantalla a mitad de una toma, la vista previa
 * volvía congelada: el navegador pausa el `<video>` de una página congelada y `autoPlay` no lo vuelve a poner en marcha.
 * Aquí, al volver la página a la vista (o si el navegador lo pausa mientras se ve), se le pide que siga. Devuelve la
 * referencia que se pone en el `<video>`.
 */
export function useVistaPrevia(flujo: MediaStream | null): RefObject<HTMLVideoElement | null> {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = video.current
    if (!v) return
    v.srcObject = flujo
    if (!flujo) return
    const seguir = () => {
      if (document.visibilityState !== 'visible' || !v.paused || !v.srcObject) return
      void v.play().catch(() => {})
    }
    const eventos = ['visibilitychange', 'resume'] as const
    for (const e of eventos) document.addEventListener(e, seguir)
    window.addEventListener('pageshow', seguir)
    window.addEventListener('focus', seguir)
    v.addEventListener('pause', seguir)
    seguir()
    return () => {
      for (const e of eventos) document.removeEventListener(e, seguir)
      window.removeEventListener('pageshow', seguir)
      window.removeEventListener('focus', seguir)
      v.removeEventListener('pause', seguir)
    }
  }, [flujo])
  return video
}
