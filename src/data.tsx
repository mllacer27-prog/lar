// Datos reales del servidor: un solo sitio que carga, guarda en memoria y actualiza (con cambio inmediato en pantalla).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import {
  addShopItem,
  approveTask as approveTaskApi,
  checkRoutine,
  createEvent,
  createPrize,
  createTask,
  deleteEvent,
  deletePrize,
  deleteShopItem,
  deleteTask,
  errorText,
  fetchEvents,
  fetchMe,
  fetchMeals,
  fetchMode,
  fetchRoutines,
  fetchRoutinesToday,
  fetchSchool,
  fetchSchoolTomorrow,
  fetchShopping,
  fetchStars,
  fetchTasks,
  fetchWeather,
  patchShopItem,
  redeemPrize as redeemPrizeApi,
  runCommand,
  setDevice,
  shopBought,
  starsOf,
  updateTask,
  type Action,
  type CalEvent,
  type EventInput,
  type Me,
  type Meals,
  type ModeData,
  type RoutineKid,
  type RoutinesToday,
  type SchoolKid,
  type SchoolTomorrow,
  type ShopItem,
  type Stars,
  type Task,
  type TaskInput,
  type Weather,
} from './api';
import type { Config } from './config';
import { fetchHome, realToRaw, thermoOf, type HomeDevice, type Thermo } from './home';
import { tr, trPlural } from './i18n';
import type { Status } from './types';

export type Res<T> = { data: T | null; loading: boolean; error: string | null; at: number };

const EMPTY: Res<never> = { data: null, loading: false, error: null, at: 0 };

type ResHandle<T> = {
  state: Res<T>;
  load: () => Promise<void>;
  /** Cambia los datos ya cargados sin pedirlos de nuevo. */
  mutate: (fn: (d: T) => T) => void;
  loadIfStale: (maxAgeMs: number) => Promise<void>;
};

function useRes<T>(cfg: Config, loader: (cfg: Config) => Promise<T>): ResHandle<T> {
  const [state, setState] = useState<Res<T>>(EMPTY);
  const ref = useRef<Res<T>>(state);
  ref.current = state;
  const busy = useRef(false);

  const load = useCallback(async (): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await loader(cfg);
      setState({ data, loading: false, error: null, at: Date.now() });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: errorText(e) }));
    } finally {
      busy.current = false;
    }
  }, [cfg, loader]);

  const mutate = useCallback((fn: (d: T) => T): void => {
    setState((s) => (s.data === null ? s : { ...s, data: fn(s.data) }));
  }, []);

  const loadIfStale = useCallback(
    async (maxAgeMs: number): Promise<void> => {
      if (Date.now() - ref.current.at > maxAgeMs) await load();
    },
    [load],
  );

  return useMemo<ResHandle<T>>(() => ({ state, load, mutate, loadIfStale }), [state, load, mutate, loadIfStale]);
}

/** Resultado de una acción: null si fue bien, o el mensaje de error. */
export type Outcome = string | null;

export type DataApi = {
  cfg: Config;
  /** Muestra un aviso superior (hecho, error, con «Deshacer»). */
  notify: (s: Status) => void;
  /** Muestra el error en el aviso superior y devuelve su texto. */
  report: (e: unknown) => string;
  me: Res<Me>;
  weather: Res<Weather>;
  home: Res<HomeDevice[]>;
  tasks: Res<Task[]>;
  shop: Res<ShopItem[]>;
  events: Res<CalEvent[]>;
  /** Saldos de estrellas y premios (se piden al abrir Tareas). */
  stars: Res<Stars>;
  /** Cole: horario, rutinas, rutinas de hoy, «mañana», comidas y modo vacaciones. */
  school: Res<SchoolKid[]>;
  routines: Res<RoutineKid[]>;
  routinesToday: Res<RoutinesToday>;
  tomorrow: Res<SchoolTomorrow>;
  meals: Res<Meals>;
  mode: Res<ModeData>;
  lights: HomeDevice[];
  thermo: Thermo | null;
  reloadWeather: () => Promise<void>;
  reloadHome: () => Promise<void>;
  reloadTasks: () => Promise<void>;
  reloadShop: () => Promise<void>;
  reloadEvents: () => Promise<void>;
  reloadStars: () => Promise<void>;
  reloadSchool: () => Promise<void>;
  reloadRoutines: () => Promise<void>;
  reloadRoutinesToday: () => Promise<void>;
  reloadTomorrow: () => Promise<void>;
  reloadMeals: () => Promise<void>;
  reloadMode: () => Promise<void>;
  /** Pide (si llevan más de maxAgeMs sin actualizarse) los datos opcionales que necesita una pantalla. */
  ensure: (what: OptionalData[], maxAgeMs: number) => Promise<void>;
  /** Vuelve a pedir lo que lleve más de maxAgeMs sin actualizarse. */
  refreshStale: (maxAgeMs: number) => Promise<void>;
  refreshAll: () => Promise<void>;
  toggleLight: (id: string) => Promise<Outcome>;
  setAllLights: (on: boolean) => Promise<Outcome>;
  setThermoTarget: (value: number) => Promise<Outcome>;
  addTask: (input: TaskInput) => Promise<Outcome>;
  toggleTask: (id: string) => Promise<Outcome>;
  removeTask: (id: string) => Promise<Outcome>;
  addShop: (name: string, once: boolean) => Promise<Outcome>;
  toggleLow: (id: string) => Promise<Outcome>;
  removeShop: (id: string) => Promise<Outcome>;
  markBought: () => Promise<Outcome>;
  addEvent: (input: EventInput) => Promise<Outcome>;
  removeEvent: (id: string) => Promise<Outcome>;
  approveTask: (id: string) => Promise<Outcome>;
  addPrize: (name: string, cost: number) => Promise<Outcome>;
  removePrize: (id: string) => Promise<Outcome>;
  redeemPrize: (prizeId: string, who: string) => Promise<Outcome>;
  /** Marca o desmarca un paso de una rutina de hoy (cambio inmediato; si falla, vuelve atrás). */
  checkStep: (who: string, id: string, done: boolean) => Promise<Outcome>;
};

/** Datos que no se piden al arrancar: cada pantalla pide los suyos. */
export type OptionalData = 'stars' | 'school' | 'routines' | 'tomorrow' | 'meals' | 'mode';

const Ctx = createContext<DataApi | null>(null);

export function useData(): DataApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useData debe usarse dentro de DataProvider');
  return c;
}

const STALE_MS = 30000;

export function DataProvider({ cfg, onStatus, children }: { cfg: Config; onStatus: (s: Status) => void; children: ReactNode }) {
  const me = useRes<Me>(cfg, fetchMe);
  const weather = useRes<Weather>(cfg, fetchWeather);
  const home = useRes<HomeDevice[]>(cfg, fetchHome);
  const tasks = useRes<Task[]>(cfg, fetchTasks);
  const shop = useRes<ShopItem[]>(cfg, fetchShopping);
  const events = useRes<CalEvent[]>(cfg, fetchEvents);
  const stars = useRes<Stars>(cfg, fetchStars);
  const school = useRes<SchoolKid[]>(cfg, fetchSchool);
  const routines = useRes<RoutineKid[]>(cfg, fetchRoutines);
  const routinesToday = useRes<RoutinesToday>(cfg, fetchRoutinesToday);
  const tomorrow = useRes<SchoolTomorrow>(cfg, fetchSchoolTomorrow);
  const meals = useRes<Meals>(cfg, fetchMeals);
  const mode = useRes<ModeData>(cfg, fetchMode);

  const fail = useCallback(
    (e: unknown): string => {
      const text = errorText(e);
      onStatus({ kind: 'error', text });
      return text;
    },
    [onStatus],
  );

  const refreshStale = useCallback(
    async (maxAgeMs: number): Promise<void> => {
      await Promise.all([
        me.loadIfStale(maxAgeMs * 20),
        weather.loadIfStale(maxAgeMs),
        // El estado de la casa cuesta una petición a Tuya por dispositivo (cupo de 30/min): se pide como mucho cada 60 s
        home.loadIfStale(maxAgeMs === 0 ? 0 : Math.max(maxAgeMs, 60000)),
        tasks.loadIfStale(maxAgeMs),
        shop.loadIfStale(maxAgeMs),
        events.loadIfStale(maxAgeMs),
        // Para la tarjeta de rutina del Panel (si el servidor es antiguo, falla en silencio y la tarjeta no sale)
        routinesToday.loadIfStale(maxAgeMs),
        mode.loadIfStale(maxAgeMs * 4),
      ]);
    },
    [me, weather, home, tasks, shop, events, routinesToday, mode],
  );

  const ensure = useCallback(
    async (what: OptionalData[], maxAgeMs: number): Promise<void> => {
      const by: Record<OptionalData, { loadIfStale: (ms: number) => Promise<void> }> = { stars, school, routines, tomorrow, meals, mode };
      await Promise.all(what.map((w) => by[w].loadIfStale(maxAgeMs)));
    },
    [stars, school, routines, tomorrow, meals, mode],
  );

  const refreshAll = useCallback(async (): Promise<void> => {
    // Lo opcional solo se vuelve a pedir si ya se había cargado antes
    const again = [stars, school, routines, tomorrow, meals].map((r) => (r.state.at > 0 ? r.load() : Promise.resolve()));
    await Promise.all([me.load(), weather.load(), home.load(), tasks.load(), shop.load(), events.load(), routinesToday.load(), mode.load(), ...again]);
  }, [me, weather, home, tasks, shop, events, routinesToday, mode, stars, school, routines, tomorrow, meals]);

  // Carga inicial y al volver a primer plano
  const refreshRef = useRef(refreshStale);
  refreshRef.current = refreshStale;
  useEffect(() => {
    refreshRef.current(0);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refreshRef.current(STALE_MS);
    });
    return () => sub.remove();
  }, []);

  // ---- Luces y termostato ----

  const lights = useMemo<HomeDevice[]>(() => (home.state.data ?? []).filter((d) => d.kind === 'light'), [home.state.data]);
  const thermo = useMemo<Thermo | null>(() => thermoOf(home.state.data ?? []), [home.state.data]);

  const toggleLight = useCallback(
    async (id: string): Promise<Outcome> => {
      const dev = (home.state.data ?? []).find((d) => d.id === id);
      if (!dev) return null;
      const action: Action = dev.on === null ? 'toggle' : dev.on ? 'off' : 'on';
      if (dev.on !== null) home.mutate((list) => list.map((d) => (d.id === id ? { ...d, on: !dev.on } : d)));
      try {
        await runCommand(cfg, action, [id]);
        if (dev.on === null) await home.load();
        return null;
      } catch (e) {
        await home.load();
        return fail(e);
      }
    },
    [cfg, home, fail],
  );

  const setAllLights = useCallback(
    async (on: boolean): Promise<Outcome> => {
      const ids = lights.filter((d) => d.online).map((d) => d.id).slice(0, 20);
      if (ids.length === 0) return null;
      home.mutate((list) => list.map((d) => (ids.includes(d.id) ? { ...d, on } : d)));
      try {
        const r = await runCommand(cfg, on ? 'on' : 'off', ids);
        if (r.failed.length > 0) {
          await home.load();
          return fail(new Error(tr('cmd.partialLights', { ok: r.ok, total: ids.length, error: r.failed[0].error })));
        }
        return null;
      } catch (e) {
        await home.load();
        return fail(e);
      }
    },
    [cfg, home, lights, fail],
  );

  const setThermoTarget = useCallback(
    async (value: number): Promise<Outcome> => {
      if (!thermo) return null;
      const raw = realToRaw(value, thermo.scale);
      home.mutate((list) =>
        list.map((d) =>
          d.id === thermo.id && d.state ? { ...d, state: { ...d.state, status: { ...d.state.status, temp_set: raw } } } : d,
        ),
      );
      try {
        await setDevice(cfg, thermo.id, 'temp_set', raw);
        return null;
      } catch (e) {
        await home.load();
        return fail(e);
      }
    },
    [cfg, home, thermo, fail],
  );

  // ---- Tareas ----

  const addTask = useCallback(
    async (input: TaskInput): Promise<Outcome> => {
      try {
        const t = await createTask(cfg, input);
        tasks.mutate((list) => [...list, t]);
        if (tasks.state.data === null) await tasks.load();
        return null;
      } catch (e) {
        return fail(e);
      }
    },
    [cfg, tasks, fail],
  );

  const toggleTask = useCallback(
    async (id: string): Promise<Outcome> => {
      const t = (tasks.state.data ?? []).find((x) => x.id === id);
      if (!t) return null;
      // El servidor no deja cambiar una tarea ya aprobada (las estrellas ya se dieron): se avisa sin esperar al error
      if (t.approvedAt) return fail(new Error(tr('tasks.approvedLocked')));
      const done = !t.done;
      tasks.mutate((list) => list.map((x) => (x.id === id ? { ...x, done } : x)));
      try {
        await updateTask(cfg, id, { done });
        return null;
      } catch (e) {
        tasks.mutate((list) => list.map((x) => (x.id === id ? { ...x, done: t.done } : x)));
        return fail(e);
      }
    },
    [cfg, tasks, fail],
  );

  const removeTask = useCallback(
    async (id: string): Promise<Outcome> => {
      const removed = (tasks.state.data ?? []).find((x) => x.id === id);
      tasks.mutate((list) => list.filter((x) => x.id !== id));
      try {
        await deleteTask(cfg, id);
        // Deshacer es barato: se vuelve a crear con los mismos datos
        if (removed) {
          onStatus({
            kind: 'ok',
            text: tr('tasks.deleted'),
            undo: () => {
              onStatus({ kind: 'idle', text: '' });
              // Si ya estaba aprobada no se recrea con estrellas: así no se podrían cobrar dos veces
              void addTask({ who: removed.who, text: removed.text, day: removed.day, date: removed.date ?? null, stars: removed.approvedAt ? 0 : starsOf(removed) });
            },
          });
        }
        return null;
      } catch (e) {
        await tasks.load();
        return fail(e);
      }
    },
    [cfg, tasks, fail, onStatus, addTask],
  );

  // ---- Compra ----

  const addShop = useCallback(
    async (name: string, once: boolean): Promise<Outcome> => {
      try {
        const it = await addShopItem(cfg, { name, low: true, once });
        shop.mutate((list) => [...list, it]);
        if (shop.state.data === null) await shop.load();
        return null;
      } catch (e) {
        return fail(e);
      }
    },
    [cfg, shop, fail],
  );

  const toggleLow = useCallback(
    async (id: string): Promise<Outcome> => {
      const it = (shop.state.data ?? []).find((x) => x.id === id);
      if (!it) return null;
      const low = !it.low;
      shop.mutate((list) => list.map((x) => (x.id === id ? { ...x, low } : x)));
      try {
        await patchShopItem(cfg, id, { low });
        return null;
      } catch (e) {
        shop.mutate((list) => list.map((x) => (x.id === id ? { ...x, low: it.low } : x)));
        return fail(e);
      }
    },
    [cfg, shop, fail],
  );

  const removeShop = useCallback(
    async (id: string): Promise<Outcome> => {
      const removed = (shop.state.data ?? []).find((x) => x.id === id);
      shop.mutate((list) => list.filter((x) => x.id !== id));
      try {
        await deleteShopItem(cfg, id);
        if (removed) {
          onStatus({
            kind: 'ok',
            text: tr('shop.deleted'),
            undo: () => {
              onStatus({ kind: 'idle', text: '' });
              addShopItem(cfg, { name: removed.name, low: removed.low, once: removed.once })
                .then((it) => shop.mutate((list) => [...list, it]))
                .catch((e: unknown) => {
                  fail(e);
                });
            },
          });
        }
        return null;
      } catch (e) {
        await shop.load();
        return fail(e);
      }
    },
    [cfg, shop, fail, onStatus],
  );

  const markBought = useCallback(async (): Promise<Outcome> => {
    try {
      await shopBought(cfg);
      shop.mutate((list) => list.filter((x) => !x.once).map((x) => ({ ...x, low: false })));
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [cfg, shop, fail]);

  // ---- Citas ----

  const addEvent = useCallback(
    async (input: EventInput): Promise<Outcome> => {
      try {
        const ev = await createEvent(cfg, input);
        events.mutate((list) =>
          [...list, ev].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))),
        );
        if (events.state.data === null) await events.load();
        return null;
      } catch (e) {
        return fail(e);
      }
    },
    [cfg, events, fail],
  );

  const removeEvent = useCallback(
    async (id: string): Promise<Outcome> => {
      const removed = (events.state.data ?? []).find((x) => x.id === id);
      events.mutate((list) => list.filter((x) => x.id !== id));
      try {
        await deleteEvent(cfg, id);
        if (removed) {
          onStatus({
            kind: 'ok',
            text: tr('event.deleted'),
            undo: () => {
              onStatus({ kind: 'idle', text: '' });
              void addEvent({ title: removed.title, date: removed.date, time: removed.time, repeat: removed.repeat, kind: removed.kind });
            },
          });
        }
        return null;
      } catch (e) {
        await events.load();
        return fail(e);
      }
    },
    [cfg, events, fail, onStatus, addEvent],
  );

  // ---- Estrellas y premios ----

  const approveTask = useCallback(
    async (id: string): Promise<Outcome> => {
      try {
        const r = await approveTaskApi(cfg, id);
        tasks.mutate((list) => list.map((x) => (x.id === id ? { ...x, ...r.task } : x)));
        stars.mutate((s) => ({ ...s, balances: { ...s.balances, [r.who]: r.balance } }));
        onStatus({
          kind: 'ok',
          text: r.awarded ? tr('stars.approved', { who: r.who, n: r.stars, balance: r.balance }) : tr('stars.alreadyApproved'),
        });
        void stars.load();
        return null;
      } catch (e) {
        await tasks.load();
        return fail(e);
      }
    },
    [cfg, tasks, stars, onStatus, fail],
  );

  const addPrize = useCallback(
    async (name: string, cost: number): Promise<Outcome> => {
      try {
        const p = await createPrize(cfg, { name, cost });
        stars.mutate((s) => ({ ...s, prizes: [...s.prizes.filter((x) => x.id !== p.id), p] }));
        if (stars.state.data === null) await stars.load();
        return null;
      } catch (e) {
        return fail(e);
      }
    },
    [cfg, stars, fail],
  );

  const removePrize = useCallback(
    async (id: string): Promise<Outcome> => {
      const removed = stars.state.data?.prizes.find((x) => x.id === id);
      stars.mutate((s) => ({ ...s, prizes: s.prizes.filter((x) => x.id !== id) }));
      try {
        await deletePrize(cfg, id);
        if (removed) {
          onStatus({
            kind: 'ok',
            text: tr('prizes.deleted'),
            undo: () => {
              onStatus({ kind: 'idle', text: '' });
              // El servidor admite volver a crear el premio con el mismo id
              createPrize(cfg, { name: removed.name, cost: removed.cost, id: removed.id })
                .then((p) => stars.mutate((s) => ({ ...s, prizes: [...s.prizes.filter((x) => x.id !== p.id), p] })))
                .catch((e: unknown) => {
                  fail(e);
                });
            },
          });
        }
        return null;
      } catch (e) {
        await stars.load();
        return fail(e);
      }
    },
    [cfg, stars, fail, onStatus],
  );

  const redeemPrize = useCallback(
    async (prizeId: string, who: string): Promise<Outcome> => {
      const prize = stars.state.data?.prizes.find((x) => x.id === prizeId);
      const have = stars.state.data?.balances[who] ?? 0;
      // Aviso claro antes de molestar al servidor
      if (prize && have < prize.cost) {
        return fail(new Error(trPlural('stars.notEnough_n', prize.cost - have, { who, have, cost: prize.cost })));
      }
      try {
        const r = await redeemPrizeApi(cfg, prizeId, who);
        stars.mutate((s) => ({ ...s, balances: { ...s.balances, [r.who]: r.balance } }));
        onStatus({ kind: 'ok', text: tr('stars.redeemed', { who: r.who, prize: r.prize.name, balance: r.balance }) });
        void stars.load();
        return null;
      } catch (e) {
        await stars.load();
        return fail(e);
      }
    },
    [cfg, stars, onStatus, fail],
  );

  // ---- Rutinas ----

  const checkStep = useCallback(
    async (who: string, id: string, done: boolean): Promise<Outcome> => {
      const flip = (to: boolean) =>
        routinesToday.mutate((r) => ({
          ...r,
          kids: r.kids.map((k) =>
            k.who === who
              ? {
                  ...k,
                  morning: k.morning.map((st) => (st.id === id ? { ...st, done: to } : st)),
                  evening: k.evening.map((st) => (st.id === id ? { ...st, done: to } : st)),
                }
              : k,
          ),
        }));
      flip(done);
      try {
        await checkRoutine(cfg, who, id, done);
        return null;
      } catch (e) {
        flip(!done);
        return fail(e);
      }
    },
    [cfg, routinesToday, fail],
  );

  const value = useMemo<DataApi>(
    () => ({
      cfg,
      notify: onStatus,
      report: fail,
      me: me.state,
      weather: weather.state,
      home: home.state,
      tasks: tasks.state,
      shop: shop.state,
      events: events.state,
      stars: stars.state,
      school: school.state,
      routines: routines.state,
      routinesToday: routinesToday.state,
      tomorrow: tomorrow.state,
      meals: meals.state,
      mode: mode.state,
      lights,
      thermo,
      reloadWeather: weather.load,
      reloadHome: home.load,
      reloadTasks: tasks.load,
      reloadShop: shop.load,
      reloadEvents: events.load,
      reloadStars: stars.load,
      reloadSchool: school.load,
      reloadRoutines: routines.load,
      reloadRoutinesToday: routinesToday.load,
      reloadTomorrow: tomorrow.load,
      reloadMeals: meals.load,
      reloadMode: mode.load,
      ensure,
      refreshStale,
      refreshAll,
      toggleLight,
      setAllLights,
      setThermoTarget,
      addTask,
      toggleTask,
      removeTask,
      addShop,
      toggleLow,
      removeShop,
      markBought,
      addEvent,
      removeEvent,
      approveTask,
      addPrize,
      removePrize,
      redeemPrize,
      checkStep,
    }),
    [
      cfg,
      onStatus,
      fail,
      me.state,
      weather.state,
      home.state,
      tasks.state,
      shop.state,
      events.state,
      stars.state,
      school.state,
      routines.state,
      routinesToday.state,
      tomorrow.state,
      meals.state,
      mode.state,
      lights,
      thermo,
      weather.load,
      home.load,
      tasks.load,
      shop.load,
      events.load,
      stars.load,
      school.load,
      routines.load,
      routinesToday.load,
      tomorrow.load,
      meals.load,
      mode.load,
      ensure,
      refreshStale,
      refreshAll,
      toggleLight,
      setAllLights,
      setThermoTarget,
      addTask,
      toggleTask,
      removeTask,
      addShop,
      toggleLow,
      removeShop,
      markBought,
      addEvent,
      removeEvent,
      approveTask,
      addPrize,
      removePrize,
      redeemPrize,
      checkStep,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Al abrir una pantalla, pide los datos opcionales que le hacen falta (una sola vez por apertura; si ya son recientes no repite la petición). */
export function useEnsure(what: OptionalData[]): void {
  const d = useData();
  const ensureRef = useRef(d.ensure);
  ensureRef.current = d.ensure;
  const wanted = useRef(what);
  useEffect(() => {
    void ensureRef.current(wanted.current, STALE_MS);
  }, []);
}
