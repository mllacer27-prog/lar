import { createContext, useContext } from 'react';
import type { Config } from '../config';
import type { Status } from '../types';
import type { Category } from './api';

export type MoneyCtx = {
  cfg: Config;
  /** Categorías vigentes (se cargan una vez al entrar). */
  cats: Category[];
  reloadCats: () => void;
  notify: (s: Status) => void;
  setDirty: (d: boolean) => void;
};
export const MoneyContext = createContext<MoneyCtx | null>(null);
export function useMoney(): MoneyCtx {
  const c = useContext(MoneyContext);
  if (!c) throw new Error('useMoney debe usarse dentro de Economía');
  return c;
}
