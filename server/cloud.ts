import type { Secrets } from './secrets.ts';
import type { Files, Store } from './store.ts';

/** Lo que se usa de Postgres. Lo cumplen `pg` y la base en memoria de las pruebas. */
export type Db = { query<T>(text: string, params?: unknown[]): Promise<{ rows: T[] }> };

// Fuera del esquema `public`, que Supabase abre por su API, y con RLS sin políticas:
// solo entra este servidor.
const SCHEMA = [
  'create schema if not exists forja',
  `create table if not exists forja.users (
    id uuid primary key default gen_random_uuid(),
    google_id text not null unique,
    email text not null,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists forja.docs (
    user_id uuid not null references forja.users(id) on delete cascade,
    name text not null,
    value jsonb not null,
    version int not null default 1,
    updated_at timestamptz not null default now(),
    primary key (user_id, name)
  )`,
  'alter table forja.users enable row level security',
  'alter table forja.docs enable row level security',
];
export async function migrate(db: Db): Promise<void> {
  for (const sql of SCHEMA) await db.query(sql);
}

export type User = { id: string; email: string };

export async function signIn(db: Db, googleId: string, email: string): Promise<User> {
  const { rows } = await db.query<User>(
    `insert into forja.users (google_id, email) values ($1, $2)
     on conflict (google_id) do update set email = excluded.email returning id, email`, [googleId, email]);
  return rows[0]!;
}
export const findUser = async (db: Db, id: string): Promise<User | null> =>
  (await db.query<User>('select id, email from forja.users where id = $1', [id])).rows[0] ?? null;
/** Borra la cuenta y, con ella, todos sus datos. */
export const deleteUser = async (db: Db, id: string): Promise<void> => {
  await db.query('delete from forja.users where id = $1', [id]);
};
/** Strava no deja conservar sus datos más de 7 días, aunque la persona no vuelva a entrar. */
export const purgeStrava = async (db: Db): Promise<void> => {
  await db.query(`delete from forja.docs where name = 'strava-api' and updated_at < now() - interval '7 days'`);
};

export function cloudStore(db: Db, secrets: Secrets, userId: string): Store {
  type Row = { value: unknown; version: number };
  // Las claves van cifradas: quien vea la base de datos no puede usarlas.
  const pack = (name: keyof Files, v: unknown) => JSON.stringify(name === 'credentials' ? secrets.seal(v, userId) : v);
  const unpack = <K extends keyof Files>(name: K, v: unknown) => (name === 'credentials' ? secrets.unseal<Files[K]>(v as string, userId) : (v as Files[K]));
  const row = async (name: keyof Files) =>
    (await db.query<Row>('select value, version from forja.docs where user_id = $1 and name = $2', [userId, name])).rows[0];

  return {
    async read(name) {
      const r = await row(name);
      return r ? unpack(name, r.value) : null;
    },
    async write(name, value) {
      await db.query(
        `insert into forja.docs (user_id, name, value) values ($1, $2, $3::jsonb)
         on conflict (user_id, name) do update set value = excluded.value, version = docs.version + 1, updated_at = now()`,
        [userId, name, pack(name, value)]);
    },
    async update(name, change) {
      for (let tries = 0; tries < 10; tries++) {
        const r = await row(name);
        const value = pack(name, change(r ? unpack(name, r.value) : null));
        // Si otra petición lo cambió entre la lectura y ahora, no toca ninguna fila y se repite.
        const { rows } = r
          ? await db.query(`update forja.docs set value = $3::jsonb, version = version + 1, updated_at = now()
              where user_id = $1 and name = $2 and version = $4 returning 1 as ok`, [userId, name, value, r.version])
          : await db.query('insert into forja.docs (user_id, name, value) values ($1, $2, $3::jsonb) on conflict do nothing returning 1 as ok', [userId, name, value]);
        if (rows.length) return;
      }
      throw new Error(`No se ha podido guardar ${name}: demasiados cambios a la vez.`);
    },
    async remove(name) {
      await db.query('delete from forja.docs where user_id = $1 and name = $2', [userId, name]);
    },
  };
}
