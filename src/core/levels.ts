// Niveles y rangos. La cuenta empieza en el nivel 1 cada 1 de enero y el 100 está
// puesto para que casi nadie llegue: pide unos 2.500 XP por semana todo el año,
// cuando entrenar cuatro o cinco días ronda los 1.000.

export const MAX_LEVEL = 100;

/** XP para pasar de ese nivel al siguiente. */
export const xpForLevel = (level: number): number => 100 + 25 * (level - 1);

/** En el nivel máximo `levelNeed` es 0: ya no hay siguiente. */
export function levelFrom(xp: number): { level: number; levelXp: number; levelNeed: number } {
  let level = 1;
  let rest = xp;
  while (level < MAX_LEVEL && rest >= xpForLevel(level)) rest -= xpForLevel(level++);
  return { level, levelXp: rest, levelNeed: level < MAX_LEVEL ? xpForLevel(level) : 0 };
}

/** Un rango cada diez niveles, y con cada uno una pieza de equipo (se dibuja en ui/scene.ts). */
export const RANKS = [
  { level: 1, name: 'Principiante', gear: 'Ropa de tela y arma de madera' },
  { level: 10, name: 'Aprendiz', gear: 'Cinta y arma de hierro' },
  { level: 20, name: 'Aventurero', gear: 'Hombreras de cuero' },
  { level: 30, name: 'Veterano', gear: 'Hombreras de hierro y cinta con gema' },
  { level: 40, name: 'Élite', gear: 'Capa corta' },
  { level: 50, name: 'Campeón', gear: 'Yelmo y arma de acero' },
  { level: 60, name: 'Héroe', gear: 'Armadura, guantes y botas de acero' },
  { level: 70, name: 'Maestro', gear: 'Yelmo alado y capa larga' },
  { level: 80, name: 'Leyenda', gear: 'Corona y armadura de oro' },
  { level: 90, name: 'Mito', gear: 'Arma encantada' },
  { level: 100, name: 'Inmortal', gear: 'Alas de luz' },
] as const;

export const rankOf = (level: number): number => Math.floor(level / 10);
