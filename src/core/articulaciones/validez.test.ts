import { describe, expect, it } from 'vitest'
import { BORDE_CAMBIO_MAXIMO, fpsMedianos, textoMotivo, textoValidez, validarAngulo, validarMarcha } from './validez'

/** `n` frames a `fps`. */
const tiempos = (n: number, fps = 30) => Array.from({ length: n }, (_, i) => i / fps)
/** Una sentadilla: 0 → 90 → 0 grados en `n` frames. */
const sentadilla = (n: number) => Array.from({ length: n }, (_, i) => 45 * (1 - Math.cos((2 * Math.PI * i) / (n - 1))))
/** La misma sentadilla, de pie y quieta 10 frames (0,33 s a 30 fps) antes y después: el mínimo, en el borde, vale. */
const quieta = (n: number) => [...Array<number>(10).fill(0), ...sentadilla(n), ...Array<number>(10).fill(0)]
const sin = (v: number[], desde: number, hasta: number) => v.map((x, i) => (i >= desde && i < hasta ? NaN : x))

describe('validez de un ángulo (Kinema 1B, paso 3)', () => {
  it('completa, a 30 fps y 3 s: válida, con los extremos válidos', () => {
    const v = validarAngulo(quieta(71), tiempos(91), null)
    expect(v.valida).toBe(true)
    expect(v.motivos).toEqual([])
    expect(v.max).toEqual({ t: tiempos(91)[45], junto: false, causa: null })
    expect(v.min?.junto).toBe(false)
    expect(v.irA).toBeNull()
    expect(textoValidez(v)).toBe('válida')
  })

  it('sin datos: no válida, sin motivos; con la grabación cortada, ya lo dice', () => {
    const v = validarAngulo([NaN, NaN], tiempos(2), null)
    expect(v).toEqual({ valida: false, motivos: [], max: null, min: null, irA: null })
    expect(textoValidez(v)).toBe('sin datos')
    const c = validarAngulo([NaN, NaN], tiempos(2), { motivo: 'm', segundos: 1 })
    expect(c.motivos.map((m) => m.tipo)).toEqual(['cortada'])
    expect(textoValidez(c)).toBe('no válida: grabación cortada a los 1 s (m)')
  })

  it('grabación cortada: no válida aunque no falte nada', () => {
    const v = validarAngulo(sentadilla(90), tiempos(90), { motivo: 'la cámara se ha cerrado', segundos: 3 })
    expect(v.valida).toBe(false)
    expect(v.motivos).toEqual([{ tipo: 'cortada', segundos: 3, motivo: 'la cámara se ha cerrado' }])
    expect(textoValidez(v)).toBe('no válida: grabación cortada a los 3 s (la cámara se ha cerrado)')
  })

  it('fps: 25 vale y 24 no', () => {
    expect(validarAngulo(sentadilla(75), tiempos(75, 25), null).valida).toBe(true)
    const v = validarAngulo(sentadilla(72), tiempos(72, 24), null)
    expect(v.motivos).toEqual([{ tipo: 'fps', fps: expect.closeTo(24, 6) }])
  })

  it('lo seguido dura menos de 1 s: no válida; 1 s justo (30 frames a 30 fps), válida', () => {
    expect(validarAngulo(sentadilla(30), tiempos(30), null).valida).toBe(true)
    const v = validarAngulo(sentadilla(29), tiempos(29), null)
    expect(v.motivos.map((m) => m.tipo)).toEqual(['corta'])
  })

  it('hueco de 0,5 s (15 frames a 30 fps) vale; de 16 frames, no, y se va a su primer frame', () => {
    // 10 s (la cobertura no llega al límite), con el hueco lejos de los extremos (el máximo, en el frame 150).
    const t = tiempos(301)
    expect(validarAngulo(sin(sentadilla(301), 10, 25), t, null).motivos.map((m) => m.tipo)).toEqual([])
    const v = validarAngulo(sin(sentadilla(301), 10, 26), t, null)
    expect(v.motivos).toEqual([{ tipo: 'hueco', segundos: expect.closeTo(16 / 30, 9), t: t[10] }])
    expect(v.irA).toBe(t[10])
  })

  it('cobertura: con huecos cortos que suman más del 10 % de lo seguido, no válida', () => {
    let v = sentadilla(90)
    for (const d of [5, 20, 60, 75]) v = sin(v, d, d + 3) // 12 de 90 frames sin ángulo: 86,7 %
    const r = validarAngulo(v, tiempos(90), null)
    expect(r.motivos.map((m) => m.tipo)).toEqual(['cobertura'])
    expect(textoMotivo(r.motivos[0]!)).toBe('ángulo en el 86 % de los frames seguidos (mínimo 90 %)')
  })

  it('la cobertura se cuenta dentro de lo seguido: lo no seguido al principio o al final no cuenta', () => {
    const v = validarAngulo(sin(sentadilla(120), 0, 30), tiempos(120), null)
    expect(v.motivos).toEqual([])
  })

  it('un extremo junto a un hueco no es válido (y se va al frame sin ángulo); la medida sigue siendo válida', () => {
    // El máximo verdadero (frame 45) cae en el hueco: el que queda está pegado a él.
    const v = validarAngulo(sin(quieta(71), 43, 48), tiempos(91), null)
    expect(v.valida).toBe(true)
    expect(v.max?.junto).toBe(true)
    expect(v.max?.causa).toBe('hueco')
    expect(v.min?.junto).toBe(false)
    expect(v.irA).not.toBeNull()
    expect(textoValidez(v)).toBe('válida, salvo el máximo (junto a un hueco o a lo no seguido)')
  })

  it('seguimiento parado a mitad de la bajada: el máximo, en el último frame seguido, no es válido', () => {
    const v = validarAngulo(sin(sentadilla(91), 40, 91), tiempos(91), null)
    expect(v.max).toEqual({ t: tiempos(91)[39], junto: true, causa: 'hueco' })
  })

  it('un extremo en el primer o el último frame del vídeo vale si el ángulo está quieto ahí (≤ 2° en 0,2 s)', () => {
    const v = validarAngulo(quieta(71), tiempos(91), null)
    expect(v.min).toEqual({ t: 0, junto: false, causa: null })
    // Justo en el límite: 2° en los 6 frames (0,2 s) pegados al borde.
    const limite = [...Array.from({ length: 7 }, (_, i) => (BORDE_CAMBIO_MAXIMO * i) / 6), ...Array<number>(40).fill(30)]
    expect(validarAngulo(limite, tiempos(47), null).min?.causa).toBeNull()
  })

  it('un extremo en el borde con el ángulo aún cambiando no es válido: el de verdad puede estar fuera del vídeo', () => {
    // El vídeo empieza y acaba con la rodilla moviéndose (sin quedarse quieta): el mínimo, en el primer frame, no vale.
    const v = validarAngulo(sentadilla(90), tiempos(90), null)
    expect(v.valida).toBe(true)
    expect(v.min).toEqual({ t: 0, junto: true, causa: 'borde' })
    expect(v.max?.causa).toBeNull()
    // No hay hueco adonde ir: se repite la toma o no se usa ese valor.
    expect(v.irA).toBeNull()
    expect(textoValidez(v)).toBe('válida, salvo el mínimo (en el borde del vídeo, con el ángulo aún cambiando)')
    // Cortado en plena subida: el máximo, en el último frame, tampoco vale.
    const subida = validarAngulo(sentadilla(91).slice(0, 40), tiempos(40), null)
    expect(subida.max).toEqual({ t: tiempos(40)[39], junto: true, causa: 'borde' })
  })

  it('un frame sin ángulo en la ventana del borde no deja confirmar que esté quieto', () => {
    const v = validarAngulo(sin(quieta(71), 3, 4), tiempos(91), null)
    expect(v.min?.causa).toBe('borde')
  })

  it('con un extremo junto a un hueco y otro en el borde, el CSV dice los dos', () => {
    const v = validarAngulo(sin(sentadilla(91), 43, 48), tiempos(91), null)
    expect(textoValidez(v)).toBe(
      'válida, salvo el máximo (junto a un hueco o a lo no seguido); el mínimo (en el borde del vídeo, con el ángulo aún cambiando)',
    )
  })

  it('fps medianos: no los cambian unos pocos frames perdidos', () => {
    const t = tiempos(90).filter((_, i) => i % 20 !== 7)
    expect(fpsMedianos(t)).toBeCloseTo(30, 6)
    expect(fpsMedianos([0])).toBeNaN()
  })
})

describe('validez de la marcha', () => {
  it('hacen falta 3 ciclos válidos, además de lo de la vista', () => {
    expect(validarMarcha(3, tiempos(300), null)).toEqual([])
    expect(validarMarcha(2, tiempos(300), null)).toEqual([{ tipo: 'ciclos', ciclos: 2 }])
    expect(textoMotivo({ tipo: 'ciclos', ciclos: 1 })).toBe('1 ciclo válido (mínimo 3)')
    expect(validarMarcha(5, tiempos(300), { motivo: 'x', segundos: 2 }).map((m) => m.tipo)).toEqual(['cortada'])
  })
})
