// Economía (Worker v2.5, /money/*). Contrato: luces-nfc/worker/API-v2.5-money.md. Importes en CÉNTIMOS (enteros).
// PRIVACIDAD: nada de esto se guarda en el móvil ni se escribe en logs; los datos viven en el estado de la pantalla y se pierden al bloquear.
import { call, callText } from '../api';
import type { Config } from '../config';

export type Kind = 'expense' | 'income';
export type Entry = { id: string; date: string; amountCents: number; kind: Kind; category: string; note: string; recurringId: string | null; by: string; at: string };
export type Category = { name: string; budgetCents: number | null; icon: string | null; color: string | null };
export type Repeat = 'monthly' | 'yearly' | 'weekly';
export type Recurring = {
  id: string;
  name: string;
  amountCents: number;
  kind: Kind;
  category: string;
  repeat: Repeat;
  startDate: string;
  active: boolean;
  nextDueDate: string | null;
  monthlyEquivalentCents: number;
};
export type HistoryItem = { at: string; deltaCents: number; by: string };
export type Goal = {
  id: string;
  name: string;
  targetCents: number;
  deadline: string | null;
  savedCents: number;
  pct: number;
  reached: boolean;
  monthsLeft: number | null;
  monthlyNeededCents: number | null;
  overdue: boolean;
  history: HistoryItem[];
};
export type CategorySpend = { category: string; spentCents: number; budgetCents: number | null; overBudget: boolean; pct: number; previousCents: number; deltaCents: number; orphan: boolean };
export type Pending = { recurringId: string; name: string; kind: Kind; category: string; amountCents: number; dueDate: string; overdue: boolean };
export type Totals3 = { incomeCents: number; expenseCents: number; savingsCents: number };
export type Summary = {
  month: string;
  previousMonth: string;
  incomeCents: number;
  expenseCents: number;
  savingsCents: number;
  byCategory: CategorySpend[];
  incomeByCategory: { category: string; incomeCents: number }[];
  previous: Totals3;
  change: Totals3 & { expensePct: number | null };
  forecast: { pending: Pending[]; pendingExpenseCents: number; pendingIncomeCents: number; projectedSavingsCents: number };
  goals: Goal[];
};

/** Identificador de petición (8-64 caracteres [A-Za-z0-9_-]): un reintento con el mismo valor no duplica nada. */
export function newRequestId(): string {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const b = c.getRandomValues(new Uint8Array(12));
    let h = '';
    for (let i = 0; i < b.length; i++) h += b[i].toString(16).padStart(2, '0');
    return `r${h}`;
  }
  const r = () => Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0');
  return `r${Date.now().toString(36)}${r()}${r()}`;
}

const q = (s: string) => encodeURIComponent(s);

export async function fetchEntries(cfg: Config, month: string): Promise<Entry[]> {
  return (await call<{ entries: Entry[] }>(cfg, `/money/entries?month=${q(month)}`, 'GET')).entries;
}
export type NewEntry = { amountCents: number; kind: Kind; category: string; date: string; note: string; requestId: string; id?: string; recurringId?: string | null };
export async function createEntry(cfg: Config, e: NewEntry): Promise<Entry> {
  const body: Record<string, unknown> = { amountCents: e.amountCents, kind: e.kind, category: e.category, date: e.date, note: e.note, requestId: e.requestId };
  if (e.id) body.id = e.id;
  if (e.recurringId) body.recurringId = e.recurringId;
  return (await call<{ entry: Entry }>(cfg, '/money/entries', 'POST', body)).entry;
}
export async function removeEntry(cfg: Config, id: string): Promise<void> {
  await call(cfg, `/money/entries/${q(id)}`, 'DELETE');
}

export async function fetchCategories(cfg: Config): Promise<{ categories: Category[]; max: number }> {
  return call(cfg, '/money/categories', 'GET');
}
export async function saveCategories(cfg: Config, categories: Category[]): Promise<{ categories: Category[]; max: number }> {
  return call(cfg, '/money/categories', 'PUT', { categories });
}

export async function fetchRecurring(cfg: Config): Promise<{ recurring: Recurring[]; totals: { monthlyCents: number; yearlyCents: number }; max: number }> {
  return call(cfg, '/money/recurring', 'GET');
}
export type NewRecurring = { name: string; amountCents: number; category: string; repeat: Repeat; startDate: string; kind?: Kind; active?: boolean; id?: string; requestId: string };
export async function createRecurring(cfg: Config, r: NewRecurring): Promise<Recurring> {
  return (await call<{ recurring: Recurring }>(cfg, '/money/recurring', 'POST', r)).recurring;
}
export async function updateRecurring(cfg: Config, id: string, patch: Partial<Pick<Recurring, 'name' | 'amountCents' | 'category' | 'repeat' | 'startDate' | 'kind' | 'active'>>): Promise<Recurring> {
  return (await call<{ recurring: Recurring }>(cfg, `/money/recurring/${q(id)}`, 'PATCH', patch)).recurring;
}
export async function removeRecurring(cfg: Config, id: string): Promise<void> {
  await call(cfg, `/money/recurring/${q(id)}`, 'DELETE');
}

export async function fetchGoals(cfg: Config): Promise<{ goals: Goal[]; max: number }> {
  return call(cfg, '/money/goals', 'GET');
}
export async function createGoal(cfg: Config, g: { name: string; targetCents: number; deadline?: string; id?: string; requestId: string }): Promise<Goal> {
  return (await call<{ goal: Goal }>(cfg, '/money/goals', 'POST', g)).goal;
}
export async function removeGoal(cfg: Config, id: string): Promise<void> {
  await call(cfg, `/money/goals/${q(id)}`, 'DELETE');
}
export async function contributeGoal(cfg: Config, id: string, kind: 'contribute' | 'withdraw', amountCents: number, requestId: string): Promise<Goal> {
  return (await call<{ goal: Goal }>(cfg, `/money/goals/${q(id)}/contribute`, 'POST', { kind, amountCents, requestId })).goal;
}

export async function fetchSummary(cfg: Config, month: string): Promise<Summary> {
  return call(cfg, `/money/summary?month=${q(month)}`, 'GET');
}
/** CSV completo o de un mes (el servidor limita a 6 por hora). Solo existe en una variable mientras se abre el menú de compartir. */
export async function fetchCsv(cfg: Config, month?: string): Promise<string> {
  return callText(cfg, month ? `/money/export.csv?month=${q(month)}` : '/money/export.csv');
}
