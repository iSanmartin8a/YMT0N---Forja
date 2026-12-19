// Números como se leen en español, siempre con punto en los miles.
const format = (digits: number) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits, useGrouping: 'always' } as Intl.NumberFormatOptions);
const whole = format(0);
const tenth = format(1);
export const n0 = (n: number): string => whole.format(Math.round(n));
export const n1 = (n: number): string => tenth.format(n);
