// Economía desbloqueada: barra de secciones y pantallas. Todo el estado de dinero vive aquí abajo: al bloquear (o salir) se desmonta y desaparece.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useData } from '../data';
import { useI18n } from '../i18n/LangContext';
import type { PlainKey } from '../i18n';
import type { IconName } from '../icons';
import { useNav } from '../nav';
import { useTheme } from '../ThemeContext';
import { ErrorNote, IconButton, Loading, Screen, ScreenHeader } from '../ui';
import { fetchCategories } from './api';
import { MoneyContext } from './context';
import { useLoad } from './hooks';
import type { PinRecord } from './pin';
import { CategoriesSection } from './sections/CategoriesSection';
import { EntriesSection } from './sections/EntriesSection';
import { EvolutionSection } from './sections/EvolutionSection';
import { ExportSection } from './sections/ExportSection';
import { GoalsSection } from './sections/GoalsSection';
import { PinSection } from './sections/PinSection';
import { RecurringSection } from './sections/RecurringSection';
import { SummarySection } from './sections/SummarySection';

/** Sin tocar la pantalla durante este tiempo, se bloquea. */
const IDLE_MS = 2 * 60 * 1000;

type SectionId = 'summary' | 'evolution' | 'entries' | 'recurring' | 'goals' | 'categories' | 'export' | 'pin';
const SECTIONS: { id: SectionId; icon: IconName; label: PlainKey }[] = [
  { id: 'summary', icon: 'pie', label: 'money.tab.summary' },
  { id: 'evolution', icon: 'trend', label: 'money.tab.evolution' },
  { id: 'entries', icon: 'list', label: 'money.tab.entries' },
  { id: 'recurring', icon: 'repeat', label: 'money.tab.recurring' },
  { id: 'goals', icon: 'target', label: 'money.tab.goals' },
  { id: 'categories', icon: 'tag', label: 'money.tab.categories' },
  { id: 'export', icon: 'share', label: 'money.tab.export' },
  { id: 'pin', icon: 'key', label: 'money.tab.pin' },
];

export function MoneyApp({ rec, onLock, onPinChanged }: { rec: PinRecord; onLock: () => void; onPinChanged: (r: PinRecord) => void }) {
  const d = useData();
  const nav = useNav();
  const t = useTheme();
  const { t: tx } = useI18n();
  const [section, setSection] = useState<SectionId>('summary');
  const cats = useLoad(() => fetchCategories(d.cfg).then((r) => r.categories), [d.cfg]);

  // Bloqueo por inactividad: cada toque reinicia el reloj
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockRef = useRef(onLock);
  lockRef.current = onLock;
  const touch = useCallback(() => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => lockRef.current(), IDLE_MS);
  }, []);
  useEffect(() => {
    touch();
    return () => {
      if (idle.current) clearTimeout(idle.current);
    };
  }, [touch]);

  const ctx = useMemo(
    () => ({ cfg: d.cfg, cats: cats.data ?? [], reloadCats: cats.reload, notify: d.notify, setDirty: nav.setDirty }),
    [d.cfg, cats.data, cats.reload, d.notify, nav.setDirty],
  );

  // Al irse de Economía se quitan las marcas de cambios sin guardar
  useEffect(() => () => nav.setDirty(false), [nav]);

  return (
    <View style={{ flex: 1 }} onTouchStart={touch}>
      <ScreenHeader title={tx('econ.title')} subtitle={tx('money.subtitle')} />
      <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 8, paddingHorizontal: t.space.screen, paddingBottom: 8 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 8, paddingRight: 8 }} accessibilityRole="tablist">
          {SECTIONS.map((s) => {
            const on = s.id === section;
            return (
              <IconButton
                key={s.id}
                icon={s.icon}
                label={tx(s.label)}
                accessibilityHint={on ? tx('money.current') : undefined}
                onPress={() => setSection(s.id)}
                style={{ width: 92, borderWidth: on ? 4 : undefined, borderColor: on ? t.colors.ink : undefined }}
              />
            );
          })}
        </ScrollView>
        <IconButton icon="lock" label={tx('money.lock')} onPress={onLock} style={{ width: 84 }} />
      </View>
      <MoneyContext.Provider value={ctx}>
        {cats.loading && !cats.data ? (
          <Screen>
            <Loading />
          </Screen>
        ) : cats.error && !cats.data ? (
          <Screen>
            <ErrorNote message={cats.error} onRetry={cats.reload} />
          </Screen>
        ) : section === 'summary' ? (
          <SummarySection />
        ) : section === 'evolution' ? (
          <EvolutionSection />
        ) : section === 'entries' ? (
          <EntriesSection />
        ) : section === 'recurring' ? (
          <RecurringSection />
        ) : section === 'goals' ? (
          <GoalsSection />
        ) : section === 'categories' ? (
          <CategoriesSection />
        ) : section === 'export' ? (
          <ExportSection />
        ) : (
          <PinSection rec={rec} onPinChanged={onPinChanged} onLock={onLock} />
        )}
      </MoneyContext.Provider>
    </View>
  );
}
