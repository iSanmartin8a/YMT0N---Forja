// Aspecto del personaje. Aquí van las opciones; los colores están en ui/scene.ts.

export const SKINS = { clara: 'Clara', media: 'Media', dorada: 'Dorada', morena: 'Morena', oscura: 'Oscura' } as const;
export const HAIRS = { corto: 'Corto', largo: 'Largo', coleta: 'Coleta', rizado: 'Rizado', rapado: 'Rapado' } as const;
export const HAIR_COLORS = { negro: 'Negro', castano: 'Castaño', rubio: 'Rubio', pelirrojo: 'Pelirrojo', canoso: 'Canoso', azul: 'Azul', rosa: 'Rosa' } as const;
export const CLOTHS = {
  objetivo: 'La de tu objetivo', verde: 'Verde', rojo: 'Rojo', azul: 'Azul', turquesa: 'Turquesa', morado: 'Morado', naranja: 'Naranja', gris: 'Gris',
} as const;

export type Look = {
  skin: keyof typeof SKINS;
  hair: keyof typeof HAIRS;
  hairColor: keyof typeof HAIR_COLORS;
  beard: boolean;
  cloth: keyof typeof CLOTHS;
  headgear: boolean; // enseñar cinta, yelmo o corona
};

export const DEFAULT_LOOK: Look = { skin: 'clara', hair: 'corto', hairColor: 'castano', beard: false, cloth: 'objetivo', headgear: true };

/** Completa con lo de serie lo que falte o no exista: ajustes antiguos, archivos tocados a mano. */
export function lookFrom(v: unknown): Look {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof Look, unknown>>;
  const pick = <T extends string>(options: Record<T, string>, x: unknown, other: T): T =>
    typeof x === 'string' && Object.hasOwn(options, x) ? (x as T) : other;
  const d = DEFAULT_LOOK;
  return {
    skin: pick(SKINS, o.skin, d.skin), hair: pick(HAIRS, o.hair, d.hair),
    hairColor: pick(HAIR_COLORS, o.hairColor, d.hairColor), cloth: pick(CLOTHS, o.cloth, d.cloth),
    beard: typeof o.beard === 'boolean' ? o.beard : d.beard,
    headgear: typeof o.headgear === 'boolean' ? o.headgear : d.headgear,
  };
}
