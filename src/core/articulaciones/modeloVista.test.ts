import { describe, expect, it } from 'vitest'
import { conRodillaFrontal, conRodillaSagital, marcadores, modeloRodilla3 } from './catalogo'
import { ladoDeLaVista, marcadoresParaVista, modeloDeVista, primeraConDatos } from './modeloVista'
import { conPose, fuenteDe } from '../pose/catalogo'
import { PUNTOS_POSE } from '../pose/puntos'

const LATERAL = { plano: 'sagital', mira: 'derecha' } as const
const FRENTE = { plano: 'frontal', ve: 'delante' } as const
const m = marcadores('izq')
const sesion = conRodillaFrontal(modeloRodilla3('izq'), 'izq')

describe('lo que ve cada vista del modelo de la sesión', () => {
  it('una vista lateral nueva sigue los marcadores de la flexión; una de frente, los del FPPA', () => {
    expect(marcadoresParaVista(sesion, LATERAL, 'izq')).toEqual([m.cadera, m.rodilla, m.tobillo])
    expect(marcadoresParaVista(sesion, FRENTE, 'izq')).toEqual([m.musloProximal, m.centroRodilla, m.centroTobillo])
  })

  it('sin articulación de su plano, una vista sigue todos los marcadores (la de frente con el modelo de la fase 1)', () => {
    expect(marcadoresParaVista(modeloRodilla3('izq'), FRENTE, 'izq')).toEqual([m.cadera, m.rodilla, m.tobillo])
  })

  it('cada vista ve solo sus marcadores y mide la articulación de su plano', () => {
    const lateral = modeloDeVista(sesion, marcadoresParaVista(sesion, LATERAL, 'izq'), LATERAL, 'izq')
    expect(lateral.marcadores.map((mk) => mk.id)).toEqual([m.cadera, m.rodilla, m.tobillo])
    expect(lateral.articulaciones.map((a) => a.id)).toEqual(['rodilla_sagital_izq'])
    const frente = modeloDeVista(sesion, marcadoresParaVista(sesion, FRENTE, 'izq'), FRENTE, 'izq')
    expect(frente.marcadores.map((mk) => mk.id)).toEqual([m.musloProximal, m.centroRodilla, m.centroTobillo])
    expect(frente.articulaciones.map((a) => a.id)).toEqual(['rodilla_frontal_izq'])
  })

  it('los marcadores van en el orden del modelo aunque la vista los guarde en otro', () => {
    const v = modeloDeVista(sesion, [m.centroTobillo, m.musloProximal, m.centroRodilla], FRENTE, 'izq')
    expect(v.marcadores.map((mk) => mk.id)).toEqual([m.musloProximal, m.centroRodilla, m.centroTobillo])
  })

  it('con todos los marcadores, primero la articulación del plano de la vista', () => {
    const todos = sesion.marcadores.map((mk) => mk.id)
    expect(modeloDeVista(sesion, todos, FRENTE, 'izq').articulaciones.map((a) => a.id)).toEqual(['rodilla_frontal_izq', 'rodilla_sagital_izq'])
    expect(modeloDeVista(sesion, todos, LATERAL, 'izq').articulaciones.map((a) => a.id)).toEqual(['rodilla_sagital_izq', 'rodilla_frontal_izq'])
  })

  it('una vista de frente de antes del FPPA (con los marcadores laterales) sigue con la flexión, que no da ángulo de frente', () => {
    const v = modeloDeVista(sesion, [m.cadera, m.rodilla, m.tobillo], FRENTE, 'izq')
    expect(v.articulaciones.map((a) => a.id)).toEqual(['rodilla_sagital_izq'])
  })

  it('siempre hay al menos una articulación, aunque con sus marcadores no se pueda calcular ninguna', () => {
    const v = modeloDeVista(sesion, [m.cadera], LATERAL, 'izq')
    expect(v.marcadores.map((mk) => mk.id)).toEqual([m.cadera])
    expect(v.articulaciones).toHaveLength(1)
  })
})

describe('dos perfiles: cada vista, su pierna (Kinema 1B)', () => {
  // La sesión de la referencia (A, mira a la derecha: pierna derecha) con lo de perfil de las dos piernas, como en el visor.
  const conDos = conPose(conRodillaSagital(conPose(conRodillaFrontal(modeloRodilla3('der'), 'der'), 'der'), 'izq'), 'izq')
  const A = { plano: 'sagital', mira: 'derecha' } as const
  const B = { plano: 'sagital', mira: 'izquierda' } as const
  const der = marcadores('der')
  const izq = marcadores('izq')
  const gomets = (a: Parameters<typeof fuenteDe>[0]) => fuenteDe(a) === 'gomets'

  it('de perfil, la pierna que ve la cámara; de frente, la de la sesión', () => {
    expect(ladoDeLaVista(A, 'izq')).toBe('der')
    expect(ladoDeLaVista(B, 'der')).toBe('izq')
    expect(ladoDeLaVista(FRENTE, 'der')).toBe('der')
    expect(ladoDeLaVista(FRENTE, 'izq')).toBe('izq')
  })

  it('la rodilla de perfil de la otra pierna se añade al final, una sola vez, sin cambiar lo que había', () => {
    const base = conRodillaFrontal(modeloRodilla3('der'), 'der')
    const con = conRodillaSagital(base, 'izq')
    expect(con.marcadores.slice(0, base.marcadores.length)).toEqual(base.marcadores)
    expect(con.marcadores.slice(base.marcadores.length).map((mk) => mk.id)).toEqual([izq.cadera, izq.rodilla, izq.tobillo])
    expect(con.articulaciones.at(-1)!.id).toBe('rodilla_sagital_izq')
    expect(conRodillaSagital(con, 'izq')).toBe(con)
    expect(conRodillaSagital(base, 'der')).toBe(base)
  })

  it('cada vista de perfil sigue los gomets de su pierna y mide su rodilla', () => {
    const ma = marcadoresParaVista(conDos, A, 'der', gomets)
    const mb = marcadoresParaVista(conDos, B, 'izq', gomets)
    expect(ma).toEqual([der.cadera, der.rodilla, der.tobillo])
    expect(mb).toEqual([izq.cadera, izq.rodilla, izq.tobillo])
    expect(modeloDeVista(conDos, ma, A, 'der').articulaciones.map((a) => a.id)).toEqual(['rodilla_sagital_der'])
    expect(modeloDeVista(conDos, mb, B, 'izq').articulaciones.map((a) => a.id)).toEqual(['rodilla_sagital_izq'])
  })

  it('sin marcadores, de perfil, solo lo de su pierna; con gomets y puntos, la rodilla de gomets primero', () => {
    const pose = PUNTOS_POSE.map((p) => p.id)
    const vb = modeloDeVista(conDos, pose, B, 'izq')
    expect(vb.articulaciones.filter((a) => a.plano === 'sagital').every((a) => a.id.endsWith('_izq'))).toBe(true)
    expect(vb.articulaciones[0]!.id).toBe('pose_rodilla_sagital_izq')
    const ambos = modeloDeVista(conDos, [...marcadoresParaVista(conDos, B, 'izq', gomets), ...pose], B, 'izq')
    expect(ambos.articulaciones[0]!.id).toBe('rodilla_sagital_izq')
  })

  it('una vista de frente no gana lo de perfil de la otra pierna', () => {
    const todos = conDos.marcadores.map((mk) => mk.id)
    const v = modeloDeVista(conDos, todos, FRENTE, 'der')
    expect(v.articulaciones.filter((a) => a.plano === 'sagital').some((a) => a.id.endsWith('_izq'))).toBe(false)
  })

  it('una B guardada antes (con los gomets de la pierna de A) se queda con lo que se puede calcular, como antes', () => {
    const v = modeloDeVista(conDos, [der.cadera, der.rodilla, der.tobillo], B, 'izq')
    expect(v.articulaciones.map((a) => a.id)).toEqual(['rodilla_sagital_der'])
  })
})

describe('la articulación que se mira sin elegir ninguna', () => {
  // Dos articulaciones: la flexión (gomets de perfil) y el FPPA (otros marcadores), en ese orden.
  const [flexion, fppa] = sesion.articulaciones
  const muestra = (calidad = 0.9) => ({ t: 0, x: 1, y: 2, calidad, editadoManual: false })
  const conDatos = (ids: readonly string[], calidad = 0.9) => new Map(ids.map((id) => [id, [undefined, muestra(calidad)]]))

  it('la primera con algún frame calculable: la de los gomets si están; si no, la siguiente', () => {
    expect(primeraConDatos([flexion!, fppa!], conDatos([m.cadera, m.rodilla, m.tobillo, m.musloProximal, m.centroRodilla, m.centroTobillo]))).toBe(flexion)
    expect(primeraConDatos([flexion!, fppa!], conDatos([m.musloProximal, m.centroRodilla, m.centroTobillo]))).toBe(fppa)
  })

  it('un marcador que falta o una posición no utilizable no cuentan; sin ninguna, null', () => {
    expect(primeraConDatos([flexion!], conDatos([m.cadera, m.rodilla]))).toBeNull()
    expect(primeraConDatos([flexion!], conDatos([m.cadera, m.rodilla, m.tobillo], 0.3))).toBeNull()
    expect(primeraConDatos([flexion!, fppa!], new Map())).toBeNull()
  })
})
