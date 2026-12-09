// Resumen del mes: ingresos, gastos y ahorro; barras por categoría frente a presupuesto; anillo de reparto; comparación con el mes anterior.
// Cada gráfico va con su lista de texto (la lista ES la versión accesible).
import { useState } from 'react';
import { View } from 'react-native';
import { isoDate } from '../../format';
import { useI18n } from '../../i18n/LangContext';
import { useTheme } from '../../ThemeContext';
import { Card, Empty, ErrorNote, Loading, Screen, Txt } from '../../ui';
import { fetchSummary, type CategorySpend } from '../api';
import { BudgetBar, Donut, Swatch } from '../charts';
import { MonthNav, Row } from '../common';
import { useMoney } from '../context';
import { formatMoney, monthLabel, monthOf, shiftMonth } from '../format';
import { useLoad } from '../hooks';

const pct1 = (n: number, lang: string): string => `${n.toFixed(1).replace('.', lang === 'en' ? '.' : ',')}${lang === 'en' ? '' : '\u00A0'}%`;

export function SummarySection() {
  const { cfg } = useMoney();
  const { t: tx, lang } = useI18n();
  const t = useTheme();
  const current = monthOf(isoDate(new Date()));
  const [month, setMonth] = useState(current);
  const q = useLoad(() => fetchSummary(cfg, month), [cfg, month]);
  const s = q.data;
  const m = (c: number, opts?: { sign?: boolean }) => formatMoney(c, lang, opts);
  const color = (i: number) => t.chart.series[i % t.chart.series.length];

  // Anillo: las 7 mayores y «Otras» (el resto), solo categorías con gasto
  const spent = (s?.byCategory ?? []).filter((c) => c.spentCents > 0);
  const top = spent.slice(0, 7);
  const rest = spent.slice(7).reduce((a, c) => a + c.spentCents, 0);
  const slices = [...top.map((c) => ({ label: c.category, value: c.spentCents })), ...(rest > 0 ? [{ label: tx('money.others'), value: rest }] : [])];
  const total = slices.reduce((a, b) => a + b.value, 0);

  const catState = (c: CategorySpend): string => {
    if (c.budgetCents === null) return tx('money.noBudget');
    return c.overBudget ? tx('money.overBy', { amount: m(c.spentCents - c.budgetCents) }) : tx('money.leftOf', { amount: m(c.budgetCents - c.spentCents) });
  };

  return (
    <Screen refreshing={q.loading && !!s} onRefresh={q.reload}>
      <Card kind="lights">
        <MonthNav month={month} onPrev={() => setMonth(shiftMonth(month, -1))} onNext={() => setMonth(shiftMonth(month, 1))} canNext={month < current} />
      </Card>
      {q.loading && !s ? <Loading /> : null}
      {q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : null}
      {s ? (
        <>
          <Card kind="lights" title={tx('money.totals')} heading>
            <View style={{ gap: 2 }}>
              <Row label={tx('money.income')} value={m(s.incomeCents)} />
              <Row label={tx('money.expenses')} value={m(s.expenseCents)} />
              <Row label={tx('money.savings')} value={m(s.savingsCents, { sign: true })} strong hint={s.savingsCents >= 0 ? tx('money.savingPos') : tx('money.savingNeg')} />
            </View>
            <View style={{ marginTop: 10, gap: 4 }}>
              <Txt variant="label">{tx('money.vsPrevious', { month: monthLabel(s.previousMonth, lang) })}</Txt>
              <Row label={tx('money.income')} value={m(s.change.incomeCents, { sign: true })} />
              <Row
                label={tx('money.expenses')}
                value={m(s.change.expenseCents, { sign: true })}
                hint={s.change.expensePct === null ? undefined : `${s.change.expensePct > 0 ? '▲' : s.change.expensePct < 0 ? '▼' : '='} ${pct1(Math.abs(s.change.expensePct), lang)}`}
              />
              <Row label={tx('money.savings')} value={m(s.change.savingsCents, { sign: true })} />
            </View>
          </Card>

          {s.forecast.pending.length > 0 ? (
            <Card kind="lights" title={tx('money.pending')} heading>
              <Txt variant="label">{tx('money.pendingHint')}</Txt>
              {s.forecast.pending.slice(0, 6).map((p) => (
                <Row key={`${p.recurringId}${p.dueDate}`} label={p.name} value={m(p.amountCents)} hint={p.overdue ? tx('money.overdue', { date: p.dueDate }) : p.dueDate} />
              ))}
              <Row label={tx('money.projected')} value={m(s.forecast.projectedSavingsCents, { sign: true })} strong />
            </Card>
          ) : null}

          <Card kind="lights" title={tx('money.byCategory')} heading>
            {s.byCategory.length === 0 ? (
              <Empty text={tx('money.noSpending')} />
            ) : (
              <View style={{ gap: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }} accessible={false}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 22, height: 4, backgroundColor: t.cards.lights.ink }} />
                    <Txt variant="label">{tx('money.budgetMark')}</Txt>
                  </View>
                </View>
                {s.byCategory.map((c, i) => (
                  <View
                    key={c.category}
                    accessible
                    accessibilityLabel={`${c.category}${c.orphan ? ` (${tx('money.orphan')})` : ''}: ${tx('money.spent')} ${m(c.spentCents)}${c.budgetCents !== null ? `, ${tx('money.budget')} ${m(c.budgetCents)}` : ''}. ${catState(c)}`}
                    style={{ gap: 4 }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }} accessible={false}>
                      <Txt variant="strong" style={{ flexShrink: 1 }} accessible={false}>{`${c.category}${c.orphan ? ` · ${tx('money.orphan')}` : ''}`}</Txt>
                      <Txt variant="strong" accessible={false}>{m(c.spentCents)}</Txt>
                    </View>
                    <BudgetBar spent={c.spentCents} budget={c.budgetCents} color={color(i)} />
                    <Txt variant="label" accessible={false}>
                      {c.budgetCents !== null ? `${tx('money.budget')} ${m(c.budgetCents)} · ${catState(c)}` : catState(c)}
                    </Txt>
                  </View>
                ))}
              </View>
            )}
          </Card>

          {total > 0 ? (
            <Card kind="lights" title={tx('money.split')} heading>
              <View style={{ gap: 12 }}>
                <View style={{ alignItems: 'center' }}>
                  <Donut slices={slices} />
                </View>
                {slices.map((sl, i) => (
                  <View key={sl.label} accessible accessibilityLabel={`${i + 1}. ${sl.label}: ${pct1((sl.value / total) * 100, lang)}, ${m(sl.value)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Swatch color={color(i)} />
                    <Txt variant="strong" accessible={false}>{`${i + 1}`}</Txt>
                    <Txt style={{ flex: 1 }} accessible={false}>{sl.label}</Txt>
                    <Txt accessible={false}>{`${pct1((sl.value / total) * 100, lang)} · ${m(sl.value)}`}</Txt>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
