/*
 * Aviso clínico (Kinema 1B): lo que mide dualkinema no está validado frente a un sistema de referencia. Se enseña junto a
 * cada resultado con ángulos, al reabrir y en cada salida que los lleve (CSV e informe copiado), hasta disponer de
 * evidencia para esa medida y ese uso. Texto decidido por Edu el 19-12-2026, el mismo en todas las salidas.
 */
export const AVISO_CLINICO = 'Ángulos estimados, sin validación clínica'

/** La fila de la cabecera de un CSV con el aviso: siempre la primera. */
export const FILA_AVISO_CSV: [string, string] = ['aviso', AVISO_CLINICO]
