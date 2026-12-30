// `npm run web:prueba`: la versión web en este ordenador, con servicios simulados y una base de
// datos en memoria que se borra al cerrar. No necesita cuentas ni claves.
import { PGlite } from '@electric-sql/pglite';
import { localDate } from '../src/core/dates.ts';
import { migrate, type Db } from './cloud.ts';
import { FAKE_APP, startFakes } from './fakes.ts';
import { createForja } from './http.ts';

const port = Number(process.env.PORT ?? 4322);
const db = new PGlite() as Db;
await migrate(db);
await startFakes(localDate(new Date()));
const web = { db, secret: 'solo-para-probar-solo-para-probar', google: FAKE_APP, strava: FAKE_APP, hevy: FAKE_APP };
const server = await createForja({ origin: `http://localhost:${port}`, web }, process.argv.includes('--dev'));
server.listen(port, '127.0.0.1', () => console.log(`Forja de prueba en http://localhost:${port}`));
