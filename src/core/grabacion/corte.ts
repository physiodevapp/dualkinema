/*
 * Cuándo se corta una grabación porque la cámara ha dejado de dar imagen (Kinema 1B, paso 4).
 *
 * Android pausa la cámara de una app que pasa a segundo plano o con la pantalla bloqueada, a veces sin avisar (`mute`)
 * ni terminar la pista: al volver, los frames siguen como si nada y el vídeo queda con un salto. Antes solo se
 * vigilaba con un temporizador cada 500 ms, y en la ronda del 20-12-2026 sobre 15ce9e0 se vio la carrera: si al
 * volver la página llega antes un frame que el temporizador, la llegada se pone al día y el salto (3 s en la toma 2)
 * pasa sin cortar. Ahora se mira también cada frame al llegar: si su marca de captura o su llegada distan del frame
 * anterior más de `SIN_FRAMES_MS`, faltan imágenes y la grabación se corta ahí (lo que llega después no entra).
 *
 * La marca se compara con la del frame anterior leído desde que empezó la grabación (en el reloj de la cámara, que
 * vale para restar), y la llegada con la del anterior o, el primero, con el instante en que empezó.
 */

/** Sin frames de la cámara durante esto (ms) mientras se graba, la grabación se corta (y se guarda). */
export const SIN_FRAMES_MS = 2000

export class VigiaFrames {
  private marca: number | null = null
  private llegada = 0

  /** La grabación empieza ahora (ms del reloj de la página): desde aquí se cuenta. */
  empezar(ahoraMs: number) {
    this.marca = null
    this.llegada = ahoraMs
  }

  /** Llega un frame (marca de captura y llegada, ms): ¿le faltan imágenes antes? */
  frame(marcaMs: number, llegadaMs: number): boolean {
    const salto = (this.marca !== null && marcaMs - this.marca > SIN_FRAMES_MS) || llegadaMs - this.llegada > SIN_FRAMES_MS
    this.marca = marcaMs
    this.llegada = llegadaMs
    return salto
  }

  /** Sin que llegue ningún frame: ¿lleva demasiado tiempo así? */
  sinFrames(ahoraMs: number): boolean {
    return ahoraMs - this.llegada > SIN_FRAMES_MS
  }
}
