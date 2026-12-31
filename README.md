# YMT0N — Forja

Panel estilo RPG que convierte tus entrenos de Hevy y Strava en niveles, atributos, rachas y consejos.
El mismo servidor y el mismo panel se usan de tres maneras:

- **Escritorio:** una aplicación para Mac (y Windows, sin probar todavía). Los datos se quedan en el ordenador.
- **Local:** para una persona, sin cuentas. Los entrenos y las claves se guardan en `data/`, que no entra en git.
- **Web:** cada persona entra con Google y conecta Strava y Hevy con un botón. Los datos van a Postgres (Supabase).

## Aplicación de escritorio

```bash
npm run app        # la abre sin empaquetar
npm run app:mac    # crea los instaladores en release/ (Apple Silicon e Intel)
npm run app:win    # el de Windows; se crea también desde Mac, pero falta probarlo allí
```

- **Datos:** en la carpeta de usuario (Ayuda → Abrir la carpeta de datos), no dentro de la app, así que sobreviven a las
  actualizaciones. En Mac: `~/Library/Application Support/Forja/datos`.
- **Claves:** cifradas con el llavero de Mac o su equivalente en Windows. Si no se pueden descifrar, se vuelve a conectar.
- **Privacidad:** el servidor solo escucha en este ordenador y solo responde a la ventana de Forja. La excepción es el
  permiso de Strava, que se da en el navegador.
- **Pasar los datos** de la versión local o de otro ordenador: Ajustes → Copia de seguridad.
- **Sin firmar:** Mac bloquea la primera apertura de una copia descargada. Se permite en Ajustes del Sistema → Privacidad y
  seguridad → Abrir igualmente. Al cambiar de versión puede pedir permiso para usar el llavero. Firmarla evita las dos cosas.
- Para probar sin tocar tus datos: `FORJA_DATA=/otra/carpeta npm run app`.

## Página de descarga

```bash
npm run landing          # http://localhost:4340, recargando al editar
npm run landing:build    # página estática en dist-landing/, para cualquier alojamiento
```

El panel de ejemplo es el de la aplicación, sin servidor y con un historial inventado. Los botones dicen «Próximamente»
hasta que se compila con la dirección de los instaladores (`VITE_DOWNLOADS=https://… npm run landing:build`) y esa versión
está marcada como probada (`ready` en `landing/downloads.ts`).

Se publica en `sanmartin8a.dev/forja` desde el repositorio del portfolio: compilar y copiar el resultado a su `public/forja/`.

```bash
LANDING_BASE=/forja/ VITE_DOWNLOADS=https://github.com/iSanmartin8a/YMT0N---Forja/releases/download/v0.1.0 npm run landing:build
```

## Arrancar en local

Necesita Node 23.6 o superior.

```bash
npm install
npm start      # compila y abre http://localhost:4321
npm run dev    # igual, recargando al editar el código
npm test
```

Sin datos conectados enseña un historial de ejemplo, marcado como tal.

## Conectar en local

| Fuente | API | Archivo |
|---|---|---|
| Hevy | Clave de <https://developers.hevy.com/api-key> (Hevy Pro). Tras la primera vez solo baja cambios. | CSV de la app |
| Strava | Aplicación propia en <https://www.strava.com/settings/api> con dominio `localhost` (con suscripción). | `activities.csv` de tu exportación |

Al abrir el panel se sincroniza solo si han pasado 30 minutos. Un entreno de Hevy que también esté en
Strava cuenta una vez. Un mismo entreno traído por API y por archivo, también.

**Strava, a tener en cuenta**

- Su [política de API](https://www.strava.com/legal/api_policy) no permite conservar los datos más de 7 días.
  Cada sincronización los baja enteros y sustituye los anteriores; los caducados se borran.
- La misma política limita usar los datos para análisis y prohíbe pasarlos a una IA. Forja solo te los
  enseña a ti y no los envía a ningún sitio. Antes de abrir la app a más gente, consúltalo con Strava.
- La dirección de la API cambia a `https://api-v3.strava.com`, disponible desde el 4 de enero de 2027.
  Se ajusta con la variable `STRAVA_API_BASE`.

## Versión web

Para verla sin cuentas ni claves, con Google, Strava y Hevy simulados y una base de datos que se borra al cerrar:

```bash
npm run web:prueba    # http://localhost:4322
```

Para usarla de verdad, copia `.env.example` como `.env`, rellénalo y arranca con `npm run web`. Hace falta:

1. **Supabase:** un proyecto y su cadena de conexión. Las tablas se crean solas al arrancar.
2. **Google Cloud:** un ID de cliente OAuth de tipo «Aplicación web». Mientras esté en modo de prueba solo
   entran los correos que añadas como usuarios de prueba.
3. **Strava:** vale la aplicación que ya uses en local. En su página puedes ampliarla de 1 a 10 personas sin revisión.
4. **Hevy:** una aplicación OAuth nueva, con los permisos `read-workout` y `read-exercise`. Admite 10 cuentas sin revisión.

En un alojamiento, las mismas variables se ponen en su panel, `FORJA_URL` es la dirección pública y se arranca con
`npm run build` y `node server/index.ts`. Tiene que ser un solo proceso: es quien evita renovar dos veces a la
vez el permiso de Hevy, que solo vale una vez.

**Cómo cuida los datos**

- Cada cuenta solo lee lo suyo. Las tablas están fuera de la API pública de Supabase.
- Los permisos de Strava y Hevy se cifran con `FORJA_SECRET`, y al navegador no llega ninguno.
- Lo de Strava se borra a los 7 días aunque la persona no vuelva. Desconectar borra lo que llegó por ahí, y borrar
  la cuenta lo borra todo.

**Pendiente antes de abrirla a más de 10 personas:** confirmar con Strava que se pueden juntar sus datos con los de
Hevy (sección 5.4), los botones oficiales de Strava, sus avisos automáticos (webhooks) y pedir las dos revisiones.

## Cómo calcula

Todo sale de `buildModel(entrenos, ajustes, hoy)` en `src/core/model.ts`. No se guarda ningún resultado:
cambiar una regla recalcula todo el historial.

- **Experiencia.** 6 XP por serie efectiva y 1,5 XP por minuto de cardio, ajustado por deporte. A partir de
  25 series o 120 minutos rinde la mitad. 25 XP por récord (máximo 3 por entreno), 60 XP por misión
  semanal, 250 por la meta de kilómetros del mes, 1.000 por la del año y hasta 100 XP por semana de racha.
- **Nivel.** Va de 1 a 100 y vuelve al 1 cada 1 de enero; los años cerrados quedan guardados. Pasar del
  nivel `n` al siguiente cuesta `100 + 25·(n−1)` XP. Llegar al 100 pide 131.175 XP en un año, unos 2.500
  por semana: está puesto para que casi nadie llegue. Las misiones y la racha de la semana que cruza el
  año cuentan para el año de su lunes. La racha de semanas no se reinicia.
- **Rango.** Uno cada diez niveles, con una pieza de equipo nueva (`src/core/levels.ts`).
- **Atributos (0–100).** Forma actual, casi todos sobre los últimos 28 días. Suben y bajan.
  - Fuerza: tu 1RM estimado reciente (Epley, hasta 12 repeticiones) frente a tu récord.
  - Músculo: series por grupo frente a tu objetivo. Un músculo secundario cuenta media serie.
  - Resistencia: kilómetros o minutos de cardio por semana frente a tu objetivo.
  - Equilibrio: empuje/tirón y tren superior/inferior.
  - Constancia: días entrenados frente a tu objetivo, 8 semanas.
  - Recuperación: descanso y subida de carga frente a tu media.
- **Nota global.** Media de los atributos, con pesos distintos según el objetivo (`src/core/goals.ts`).
- **Racha.** Semanas seguidas, de lunes a domingo, con el mínimo de días que elijas. La semana en curso no la rompe.
- **Retos.** Citas con fecha que apuntas en el calendario (`data/challenges.json`). Se dan por conseguidos solos
  con un entreno de ese día, del mismo deporte y con al menos el 95 % de la distancia. No dan XP.
- **Cromo del año.** Del 17 al 31 de diciembre sale un botón junto al personaje para guardar una imagen de 1080 × 1920
  con el nivel, los días entrenados y el logro que elijas (`src/core/card.ts` y `src/ui/card.ts`). Con datos de ejemplo no sale.
- **Objetivos.** Cada uno vale desde su fecha, así que cambiarlo no reescribe semanas pasadas.
- **Kilómetros.** El cardio se mide en minutos (sirve para mezclar deportes) o en kilómetros de un deporte, con
  metas por semana, mes y año (`src/core/distance.ts`). Cada mes y cada año usan la meta que hubiera al acabar;
  los que están en curso, la de hoy. Sin meta semanal, la nota usa la parte que toca de la del mes o del año.

Los umbrales son puntos de partida razonables, no consejo médico. Se cambian en Ajustes o en `goals.ts` e `insights.ts`.

## Estructura

```text
src/core   Lógica pura, sin interfaz: motor, importadores, consejos. Reutilizable en una app de iOS.
src/ui     React. Panel.tsx son las tarjetas, details.tsx, Hero.tsx y Challenges.tsx sus vistas detalle y scene.ts dibuja al personaje.
desktop    main.ts abre la ventana, cifra las claves y arranca el servidor por dentro.
landing    Página de descarga: main.tsx es la portada, demo.tsx el panel de ejemplo.
server     index.ts arranca, http.ts sirve la página y api.ts responde. oauth.ts conecta con Google, Strava y Hevy.
           store.ts guarda en archivos y cloud.ts en Postgres. backup.ts hace y recupera copias. fakes.ts y prueba.ts son los servicios simulados.
```
