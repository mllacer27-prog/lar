import { createContext, useContext } from 'react';

/** Las cinco pestañas de la barra y «Más», que reúne el resto de pantallas. */
export type TabId = 'panel' | 'lights' | 'tasks' | 'calendar' | 'shop' | 'more';

/** Pantallas que se abren desde «Más» (la pestaña «Más» sigue marcada y atrás vuelve a su lista). */
export type SubId = 'school' | 'meals' | 'emergency' | 'stickers' | 'security' | 'news' | 'economy';
// «economy» se abre desde el Panel (la pestaña Panel sigue marcada y atrás vuelve al Panel); el resto, desde «Más».

export type NavApi = {
  tab: TabId;
  /** Pantalla abierta desde «Más», o null si se ve la lista (o cualquier otra pestaña). */
  sub: SubId | null;
  go: (tab: TabId) => void;
  open: (sub: SubId) => void;
  /** Vuelve de una pantalla de «Más» a su lista. */
  back: () => void;
  openSettings: () => void;
  openEvents: () => void;
  /** La pantalla avisa de que tiene cambios sin guardar: al salir se pide confirmación. */
  setDirty: (dirty: boolean) => void;
};

export const NavContext = createContext<NavApi | null>(null);

export function useNav(): NavApi {
  const n = useContext(NavContext);
  if (!n) throw new Error('useNav debe usarse dentro de la aplicación');
  return n;
}
