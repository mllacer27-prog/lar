// ¿Puede esta clave usar Economía? Solo lo decide el servidor (MONEY_USERS): 403 = no. Se guarda únicamente un sí/no en memoria
// (nunca datos de dinero) para ocultar el acceso en el Panel; los errores de red no ocultan nada.
import { useEffect, useState } from 'react';
import type { Config } from '../config';
import { ApiError } from '../api';
import { fetchCategories } from './api';

let cache: { key: string; denied: boolean } | null = null;

/** true si el servidor responde 403 (la clave no es de un adulto con acceso al dinero); false si sí o si no se pudo saber. */
export async function probeMoneyDenied(cfg: Config): Promise<boolean> {
  try {
    await fetchCategories(cfg);
    cache = { key: cfg.apiKey, denied: false };
    return false;
  } catch (e) {
    const denied = e instanceof ApiError && e.status === 403;
    if (denied) cache = { key: cfg.apiKey, denied: true };
    return denied;
  }
}

export function useMoneyDenied(cfg: Config): boolean {
  const [denied, setDenied] = useState(cache && cache.key === cfg.apiKey ? cache.denied : false);
  useEffect(() => {
    let alive = true;
    void probeMoneyDenied(cfg).then((v) => alive && setDenied(v));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.apiKey, cfg.backendUrl]);
  return denied;
}
