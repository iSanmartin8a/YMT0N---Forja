import '@fontsource-variable/onest/index.css';
import '@fontsource/jersey-10/400.css';
import '../src/ui/style.css';
import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { challengeFrom } from '../src/core/challenges.ts';
import { addDays, localDate } from '../src/core/dates.ts';
import { demoWorkouts } from '../src/core/demo.ts';
import { KM_GOALS } from '../src/core/distance.ts';
import { defaultSettings } from '../src/core/goals.ts';
import { buildModel } from '../src/core/model.ts';
import type { Challenge, Settings } from '../src/core/types.ts';
import type { Call } from '../src/ui/App.tsx';
import { Panel, type Open } from '../src/ui/Panel.tsx';
import { TipLayer } from '../src/ui/ui.tsx';

// A principios de año el nivel acaba de volver a 1 y no enseñaría nada: se usa el otoño anterior.
const now = localDate(new Date());
const today = now.slice(5) < '04-01' ? `${Number(now.slice(0, 4)) - 1}-11-20` : now;
const workouts = demoWorkouts(today);
const first = defaultSettings();
first.goals = first.goals.map((g) => ({ ...g, targets: { ...g.targets, km: KM_GOALS.run } }));

/** El panel sin servidor: los cambios duran hasta que se cierra la página. */
function Demo() {
  const [settings, setSettings] = useState<Settings>(first);
  const [challenges, setChallenges] = useState<Challenge[]>([{ id: 'media', date: addDays(today, 47), name: 'Media maratón', kind: 'run', km: 21.1 }]);
  const [open, setOpen] = useState<Open>(null);
  const model = useMemo(() => buildModel(workouts, settings, today, challenges), [settings, challenges]);
  const call: Call = async (method, path, body) => {
    const url = new URL(path, location.href);
    if (url.pathname === '/api/settings') setSettings(body as Settings);
    else if (method === 'DELETE') setChallenges((all) => all.filter((c) => c.id !== url.searchParams.get('id')));
    else {
      const b = body as Record<string, unknown>;
      const c = challengeFrom(b, typeof b.id === 'string' ? b.id : crypto.randomUUID());
      if (!c) return false;
      setChallenges((all) => [...all.filter((x) => x.id !== c.id), c]);
    }
    return true;
  };
  return (
    <div className="app">
      <header className="top"><h1>Forja</h1><p className="demo" style={{ marginLeft: 'auto' }}><b>Datos de ejemplo.</b></p></header>
      <main><Panel m={model} settings={settings} call={call} open={open} setOpen={setOpen} /></main>
      <TipLayer />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Demo />);
