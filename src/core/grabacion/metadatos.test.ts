import { describe, expect, it } from 'vitest'
import { FORMATO_METADATOS, leerMetadatos, textoMetadatos, type MetadatosGrabacion } from './metadatos'

const m: MetadatosGrabacion = {
  app: 'dualkinema',
  formato: FORMATO_METADATOS,
  id: '3f2a9c1e-0000-4000-8000-000000000000',
  creada: '2026-10-24T21:32:05.000Z',
  pedido: { ancho: 1920, alto: 1080, fps: 30 },
}

describe('metadatos de la grabación', () => {
  it('ida y vuelta', () => {
    expect(leerMetadatos(textoMetadatos(m))).toEqual(m)
  })

  it('un formato más nuevo se lee en lo que tiene en común (y se ignora lo que no conoce)', () => {
    const nuevo = JSON.stringify({ ...m, formato: 2, rol: 'B', reloj: { inicio: 123 } })
    expect(leerMetadatos(nuevo)).toEqual({ ...m, formato: 2 })
  })

  it('con el retraso de la cámara calibrado: ida y vuelta; roto, se lee el resto sin él', () => {
    const conCamara = { ...m, camara: { retrasoMs: 52, cotaMs: 8.5 } }
    expect(leerMetadatos(textoMetadatos(conCamara))).toEqual(conCamara)
    expect(leerMetadatos(JSON.stringify({ ...m, camara: { retrasoMs: 'x', cotaMs: 1 } }))).toEqual(m)
  })

  it('cortada: ida y vuelta; rota, se lee el resto sin ella', () => {
    const conCorte: MetadatosGrabacion = { ...m, cortada: { motivo: 'la cámara se ha cerrado', segundos: 3.4 } }
    expect(leerMetadatos(textoMetadatos(conCorte))).toEqual(conCorte)
    expect(leerMetadatos(JSON.stringify({ ...m, cortada: { motivo: 'x', segundos: -1 } }))).toEqual(m)
    expect(leerMetadatos(JSON.stringify({ ...m, cortada: { segundos: 2 } }))).toEqual(m)
  })

  it('con los sensores: ida y vuelta; rotos, se lee el resto sin ellos', () => {
    const conSensores: MetadatosGrabacion = {
      ...m,
      sensores: { pantalla: 0, giroPantalla: false, ventanas: [{ t: -1, n: 60, g: [0.01, 9.8, 0.2], de: 0.02, giroMax: 0.4 }] },
    }
    expect(leerMetadatos(textoMetadatos(conSensores))).toEqual(conSensores)
    expect(leerMetadatos(JSON.stringify({ ...m, sensores: { pantalla: 0, ventanas: [{ t: 0 }] } }))).toEqual(m)
  })

  it('con la grabación doble: ida y vuelta, y si esa parte está rota se lee el resto sin ella', () => {
    const doble = {
      ...m,
      doble: { id: 'a1b2c3d4-0000-4000-8000-000000000000', vista: { plano: 'frontal', ve: 'delante' } as const, inicio: 12345.6, relojOtro: { desfase: -1500.25, cota: 51 }, deriva: { ppm: 96, errorPpm: 58 } },
    }
    expect(leerMetadatos(textoMetadatos(doble))).toEqual(doble)
    const sinReloj = { ...m, doble: { ...doble.doble, relojOtro: null, deriva: null } }
    expect(leerMetadatos(textoMetadatos(sinReloj))).toEqual(sinReloj)
    expect(leerMetadatos(JSON.stringify({ ...m, doble: { ...doble.doble, vista: { plano: 'sagital', mira: 'arriba' } } }))).toEqual(m)
    expect(leerMetadatos(JSON.stringify({ ...m, doble: { ...doble.doble, inicio: 'ayer' } }))).toEqual(m)
    // Un reloj del otro roto no tira la grabación doble: queda sin reloj.
    expect(leerMetadatos(JSON.stringify({ ...m, doble: { ...doble.doble, relojOtro: { desfase: 1, cota: -1 } } }))?.doble?.relojOtro).toBeNull()
    // Los pitidos (paso 6): ida y vuelta; rotos o ausentes, la grabación doble se lee sin ellos.
    const conPitidos = { ...m, doble: { ...doble.doble, pitidos: { propio: 2.5, otro: 1 } } }
    expect(leerMetadatos(textoMetadatos(conPitidos))).toEqual(conPitidos)
    expect(leerMetadatos(JSON.stringify({ ...m, doble: { ...doble.doble, pitidos: { propio: -1, otro: 1 } } }))).toEqual(doble)
  })

  it('lo que no es de dualkinema o está roto no se lee', () => {
    expect(leerMetadatos(null)).toBeNull()
    expect(leerMetadatos('')).toBeNull()
    expect(leerMetadatos('Grabado con Google Cámara')).toBeNull()
    expect(leerMetadatos(JSON.stringify({ ...m, app: 'otra' }))).toBeNull()
    expect(leerMetadatos(JSON.stringify({ ...m, formato: 0 }))).toBeNull()
    expect(leerMetadatos(JSON.stringify({ ...m, id: '' }))).toBeNull()
    expect(leerMetadatos(JSON.stringify({ ...m, creada: 'ayer' }))).toBeNull()
    expect(leerMetadatos(JSON.stringify({ ...m, pedido: { ancho: 1920, alto: 1080 } }))).toBeNull()
    expect(leerMetadatos('[1,2]')).toBeNull()
  })
})
