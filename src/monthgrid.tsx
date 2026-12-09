// Calendario mensual táctil: sirve para ver la agenda (con puntos en los días con citas) y para elegir una fecha en los formularios.
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { capitalize, dayMonthLong, daysShortList, monthCells, monthName, parseISODate } from './format';
import { useI18n } from './i18n/LangContext';
import { useTheme } from './ThemeContext';
import { controlRadius, Txt } from './ui';

type Props = {
  /** Día elegido (AAAA-MM-DD). */
  selected: string;
  onSelect: (iso: string) => void;
  /** Hoy (AAAA-MM-DD), para marcarlo. */
  today: string;
  /** Cuántas cosas hay en un día; las que tengan algo llevan un punto. */
  count?: (iso: string) => number;
  /** Rango de días marcado (vacaciones): los extremos van rellenos y los días de en medio con contorno discontinuo. */
  range?: { from: string; to: string | null };
};

export function MonthGrid({ selected, onSelect, today, count, range }: Props) {
  const t = useTheme();
  const { t: tx, plural, lang } = useI18n();
  const start = parseISODate(selected);
  const [view, setView] = useState<{ y: number; m: number }>({ y: start.getFullYear(), m: start.getMonth() + 1 });

  const move = (delta: number): void => {
    setView((v) => {
      const n = v.y * 12 + (v.m - 1) + delta;
      return { y: Math.floor(n / 12), m: (n % 12) + 1 };
    });
  };
  const goToday = (): void => {
    const d = parseISODate(today);
    setView({ y: d.getFullYear(), m: d.getMonth() + 1 });
    onSelect(today);
  };

  const cells = monthCells(view.y, view.m);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  const radius = Math.min(controlRadius(t), 12);
  const cell = Math.max(46, t.touch);
  const arrow = (label: string, glyph: string, delta: number) => (
    <Pressable
      onPress={() => move(delta)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 44, height: t.touch, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <Txt variant="display" size={28} accessible={false}>
        {glyph}
      </Txt>
    </Pressable>
  );

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {arrow(tx('cal.prevYear'), '«', -12)}
        {arrow(tx('cal.prevMonth'), '‹', -1)}
        <Pressable onPress={goToday} accessibilityRole="button" accessibilityLabel={tx('cal.goToday')} accessibilityHint={tx('cal.goTodayHint')} style={{ flex: 1, alignItems: 'center', minHeight: t.touch, justifyContent: 'center' }}>
          <Txt variant="display" size={20} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {`${capitalize(monthName(view.m - 1, lang))} ${view.y}`}
          </Txt>
        </Pressable>
        {arrow(tx('cal.nextMonth'), '›', 1)}
        {arrow(tx('cal.nextYear'), '»', 12)}
      </View>
      <View style={{ flexDirection: 'row' }} accessible={false} importantForAccessibility="no-hide-descendants">
        {daysShortList(lang).map((d, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center' }}>
            <Txt variant="label">{d.slice(0, 1).toUpperCase()}</Txt>
          </View>
        ))}
      </View>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: 4 }}>
          {row.map((iso, c) => {
            if (iso === null) return <View key={c} style={{ flex: 1, height: cell }} />;
            const rangeEnd = range ? (range.to ?? range.from) : null;
            const isEnd = range ? iso === range.from || iso === rangeEnd : false;
            const inside = range && rangeEnd ? iso > range.from && iso < rangeEnd : false;
            const on = range ? isEnd : iso === selected;
            const isToday = iso === today;
            const n = count ? count(iso) : 0;
            const day = Number(iso.slice(8));
            return (
              <Pressable
                key={c}
                onPress={() => onSelect(iso)}
                accessibilityRole="button"
                accessibilityLabel={[
                  dayMonthLong(parseISODate(iso), lang),
                  isToday ? tx('common.todayLower') : '',
                  range && iso === range.from ? tx('cal.rangeFrom') : '',
                  range && rangeEnd && iso === rangeEnd && iso !== range.from ? tx('cal.rangeTo') : '',
                  inside ? tx('cal.rangeInside') : '',
                  n > 0 ? plural('cal.items_n', n) : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
                accessibilityState={{ selected: on }}
                style={({ pressed }) => ({
                  flex: 1,
                  height: cell,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius,
                  // Elegido = relleno de acento + contorno de tinta; hoy = solo contorno de tinta (nunca depende solo del color)
                  borderWidth: on || isToday || inside ? 2 : 0,
                  borderStyle: inside && !on && !isToday ? 'dashed' : 'solid',
                  borderColor: on ? t.colors.accentBorder : t.colors.ink,
                  backgroundColor: on ? t.colors.accent : 'transparent',
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Txt variant={isToday || on ? 'strong' : 'body'} color={on ? t.colors.onAccent : t.colors.ink}>
                  {String(day)}
                </Txt>
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    marginTop: 1,
                    backgroundColor: n > 0 ? (on ? t.colors.onAccent : t.colors.ink) : 'transparent',
                  }}
                />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
