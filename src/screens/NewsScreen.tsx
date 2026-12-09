// Novedades: lo último que se ha añadido o aprobado, a partir de los campos `by` (quién) y `at` (cuándo) que ya trae el servidor.
// El servidor guarda cuándo se CREÓ cada cosa (no cuándo se editó), así que aquí salen altas y aprobaciones.
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useData } from '../data';
import { eventTitle, timeAgo, userLabel } from '../format';
import { useI18n } from '../i18n/LangContext';
import { useNow } from '../hooks';
import { useTheme } from '../ThemeContext';
import { Avatar, Card, Empty, rowLine, Screen, ScreenHeader, Txt } from '../ui';

type Item = { key: string; at: string; by: string; text: string };

export function NewsScreen() {
  const d = useData();
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const now = useNow(60000);
  const [pulling, setPulling] = useState(false);
  const { reloadTasks, reloadShop, reloadEvents } = d;
  const onRefresh = useCallback(() => {
    setPulling(true);
    Promise.all([reloadTasks(), reloadShop(), reloadEvents()]).finally(() => setPulling(false));
  }, [reloadTasks, reloadShop, reloadEvents]);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    for (const x of d.tasks.data ?? []) {
      const by = userLabel(x.by);
      out.push({ key: `t-${x.id}`, at: x.at, by, text: by ? tx('news.taskAdded', { by, text: x.text, who: x.who }) : tx('news.taskAddedAnon', { text: x.text, who: x.who }) });
      if (x.approvedAt && x.approvedBy) {
        const ap = userLabel(x.approvedBy);
        out.push({ key: `a-${x.id}`, at: x.approvedAt, by: ap, text: tx('news.taskApproved', { by: ap, text: x.text, who: x.who, n: x.stars ?? 0 }) });
      }
    }
    for (const x of d.shop.data ?? []) {
      if (!x.at) continue;
      const by = x.by ? userLabel(x.by) : '';
      out.push({ key: `s-${x.id}`, at: x.at, by, text: by ? tx('news.shopAdded', { by, name: x.name }) : tx('news.shopAddedAnon', { name: x.name }) });
    }
    for (const x of d.events.data ?? []) {
      if (!x.at) continue;
      const by = userLabel(x.by);
      const title = eventTitle(x, lang);
      out.push({ key: `e-${x.id}`, at: x.at, by, text: by ? tx('news.eventAdded', { by, title }) : tx('news.eventAddedAnon', { title }) });
    }
    return out.filter((i) => Number.isFinite(Date.parse(i.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 40);
  }, [d.tasks.data, d.shop.data, d.events.data, tx, lang]);

  const loading = d.tasks.data === null && d.shop.data === null && d.events.data === null;
  const nowMs = now.getTime();

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={tx('news.title')} subtitle={tx('news.subtitle')} />
      <Screen refreshing={pulling} onRefresh={onRefresh}>
        <Card kind="tasks">
          {loading ? (
            <Empty text={tx('common.loading')} />
          ) : items.length === 0 ? (
            <Empty text={tx('news.empty')} />
          ) : (
            <View>
              {items.map((i, n) => (
                <View
                  key={i.key}
                  accessible
                  accessibilityLabel={`${i.text}, ${timeAgo(i.at, nowMs, lang)}`}
                  style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 }, rowLine(t, n)]}
                >
                  <Avatar name={i.by || '?'} size={36} />
                  <View style={{ flex: 1 }}>
                    <Txt>{i.text}</Txt>
                    <Txt variant="label">{timeAgo(i.at, nowMs, lang)}</Txt>
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>
        <Txt variant="label" style={{ textAlign: 'center' }}>
          {tx('news.footer')}
        </Txt>
      </Screen>
    </View>
  );
}
