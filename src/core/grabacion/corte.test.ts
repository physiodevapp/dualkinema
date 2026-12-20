import { describe, expect, it } from 'vitest'
import { SIN_FRAMES_MS, VigiaFrames } from './corte'

/** Frames a 30 fps desde `desde` ms: marca de captura y llegada 7 ms después (como el Pixel 8). */
function frames(desde: number, n: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => [desde + (i * 1000) / 30, desde + (i * 1000) / 30 + 7])
}

describe('VigiaFrames', () => {
  it('una grabación sin saltos no se corta', () => {
    const v = new VigiaFrames()
    v.empezar(0)
    for (const [m, l] of frames(0, 300)) {
      expect(v.frame(m, l)).toBe(false)
      expect(v.sinFrames(l + 400)).toBe(false)
    }
  })

  it('al volver de 3 s en segundo plano, el primer frame se corta aunque llegue antes que el temporizador', () => {
    // La carrera de la toma 2: el temporizador no ha mirado aún y el frame de después del salto llega primero.
    const v = new VigiaFrames()
    v.empezar(0)
    for (const [m, l] of frames(0, 230)) expect(v.frame(m, l)).toBe(false)
    const ultimo = (229 * 1000) / 30
    expect(v.frame(ultimo + 3032, ultimo + 3032 + 7)).toBe(true)
  })

  it('se corta por la marca aunque los frames atrasados lleguen seguidos', () => {
    // Android entrega de golpe frames retenidos: llegan casi juntos, pero su captura dista 3 s.
    const v = new VigiaFrames()
    v.empezar(0)
    v.frame(1000, 1007)
    expect(v.frame(4000, 1040)).toBe(true)
  })

  it('se corta por la llegada aunque la marca no salte', () => {
    const v = new VigiaFrames()
    v.empezar(0)
    v.frame(1000, 1007)
    expect(v.frame(1033, 1007 + SIN_FRAMES_MS + 50)).toBe(true)
  })

  it('justo en el límite no se corta; pasado, sí', () => {
    const v = new VigiaFrames()
    v.empezar(0)
    v.frame(1000, 1000)
    expect(v.frame(1000 + SIN_FRAMES_MS, 1000 + SIN_FRAMES_MS)).toBe(false)
    expect(v.frame(1000 + 2 * SIN_FRAMES_MS + 1, 1000 + 2 * SIN_FRAMES_MS + 1)).toBe(true)
  })

  it('el temporizador corta si no llega nada, contando desde el último frame o desde el inicio', () => {
    const v = new VigiaFrames()
    v.empezar(500)
    expect(v.sinFrames(500 + SIN_FRAMES_MS)).toBe(false)
    expect(v.sinFrames(500 + SIN_FRAMES_MS + 1)).toBe(true)
    v.frame(9000, 2400)
    expect(v.sinFrames(2400 + SIN_FRAMES_MS)).toBe(false)
    expect(v.sinFrames(2400 + SIN_FRAMES_MS + 500)).toBe(true)
  })

  it('lo leído antes de empezar no cuenta: la marca se compara desde el primer frame de la grabación', () => {
    // La cámara se preparó 1,5 s antes; un frame viejo de entonces no hace saltar el primero de la grabación.
    const v = new VigiaFrames()
    v.frame(0, 7)
    v.empezar(2500)
    expect(v.frame(5000, 2510)).toBe(false)
  })
})
