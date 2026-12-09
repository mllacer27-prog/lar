// Evolución de 6 o 12 meses: barras de gastos (relleno) e ingresos (contorno) y tabla con las cifras (alternativa accesible).
import { useState } from 'react';
import { View } from 'react-native';
import { isoDate } from '../../format';
import { useI18n } from '../../i18n/LangContext';
import { useTheme } from '../../ThemeContext';
import { Card, ErrorNote, Loading, Screen, Segmented, Txt } from '../../ui';
import { fetchSummary, type Summary } from '../api';
import { MonthBars, Swatch } from '../charts';
import { useMoney } from '../context';
import { formatMoney, lastMonths, monthLabel, monthOf } from '../format';
import { useLoad } from '../hooks';

export function EvolutionSection() {
  const { cfg } = useMoney();
  const { t: tx, lang } = useI18n();
  const t = useTheme();
  const [span, setSpan] = useState<'6' | '12'>('6');
  const months = lastMonths(monthOf(isoDate(new Date())), span === '6' ? 6 : 12);
  // Una petición por mes, una detrás de otra (el servidor limita a 40 por minuto)
  const q = useLoad(async () => {
    const out: Summary[] = [];
    for (const mo of months) out.push(await fetchSummary(cfg, mo));
    return out;
  }, [cfg, span]);
  const data = q.data;
  const m = (c: number, sign = false) => formatMoney(c, lang, { sign, noCents: true });
  const total = (key: 'incomeCents' | 'expenseCents' | 'savingsCents') => (data ?? []).reduce((a, s) => a + s[key], 0);
  return (
    <Screen refreshing={q.loading && !!data} onRefresh={q.reload}>
      <Card kind="lights">
        <Segmented
          label={tx('money.span')}
          options={[
            { id: '6', label: tx('money.months6'), icon: 'calendar' },
            { id: '12', label: tx('money.months12'), icon: 'calendar' },
          ]}
          value={span}
          onChange={setSpan}
        />
      </Card>
      {q.loading && !data ? <Loading /> : null}
      {q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : null}
      {data ? (
        <>
          <Card kind="lights" title={tx('money.evolution')} heading>
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Swatch color={t.chart.expense} />
                  <Txt variant="label">{tx('money.expenses')}</Txt>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Swatch color={t.chart.income} hollow />
                  <Txt variant="label">{tx('money.income')}</Txt>
                </View>
              </View>
              <MonthBars points={data.map((s) => ({ label: monthLabel(s.month, lang, true).split(' ')[0], income: s.incomeCents, expense: s.expenseCents }))} />
            </View>
          </Card>
          <Card kind="lights" title={tx('money.table')} heading>
            <View accessibilityRole="list" style={{ gap: 2 }}>
              {[...data].reverse().map((s) => (
                <View
                  key={s.month}
                  accessible
                  accessibilityLabel={`${monthLabel(s.month, lang)}: ${tx('money.income')} ${m(s.incomeCents)}, ${tx('money.expenses')} ${m(s.expenseCents)}, ${tx('money.savings')} ${m(s.savingsCents, true)}`}
                  style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: t.colors.line }}
                >
                  <Txt variant="strong" accessible={false}>{monthLabel(s.month, lang)}</Txt>
                  <Txt accessible={false}>{`${tx('money.income')} ${m(s.incomeCents)} · ${tx('money.expenses')} ${m(s.expenseCents)}`}</Txt>
                  <Txt variant="label" accessible={false}>{`${tx('money.savings')} ${m(s.savingsCents, true)}`}</Txt>
                </View>
              ))}
              <View accessible accessibilityLabel={`${tx('money.totalPeriod')}: ${tx('money.income')} ${m(total('incomeCents'))}, ${tx('money.expenses')} ${m(total('expenseCents'))}, ${tx('money.savings')} ${m(total('savingsCents'), true)}`} style={{ paddingTop: 8, borderTopWidth: 2, borderTopColor: t.colors.ink }}>
                <Txt variant="strong" accessible={false}>{tx('money.totalPeriod')}</Txt>
                <Txt accessible={false}>{`${tx('money.income')} ${m(total('incomeCents'))} · ${tx('money.expenses')} ${m(total('expenseCents'))}`}</Txt>
                <Txt variant="label" accessible={false}>{`${tx('money.savings')} ${m(total('savingsCents'), true)}`}</Txt>
              </View>
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
