// Fijos y suscripciones: total mensual y anual, próximo cobro de cada uno, alta, activar/desactivar y borrar con «Deshacer».
import { useState } from 'react';
import { View } from 'react-native';
import { dateLongPlain, isoDate, parseISODate } from '../../format';
import { useI18n } from '../../i18n/LangContext';
import type { PlainKey } from '../../i18n';
import { MonthGrid } from '../../monthgrid';
import { useTheme } from '../../ThemeContext';
import { Button, Card, Chip, Empty, ErrorNote, Field, IconButton, Loading, Screen, Txt } from '../../ui';
import { createRecurring, fetchRecurring, newRequestId, removeRecurring, updateRecurring, type Recurring, type Repeat } from '../api';
import { Row } from '../common';
import { useMoney } from '../context';
import { formatMoney, parseAmount } from '../format';
import { useLoad } from '../hooks';

const REPEATS: { id: Repeat; label: PlainKey }[] = [
  { id: 'monthly', label: 'money.rep.monthly' },
  { id: 'yearly', label: 'money.rep.yearly' },
  { id: 'weekly', label: 'money.rep.weekly' },
];

export function RecurringSection() {
  const { cfg, cats, notify } = useMoney();
  const { t: tx, lang } = useI18n();
  const t = useTheme();
  const today = isoDate(new Date());
  const q = useLoad(() => fetchRecurring(cfg), [cfg]);
  const m = (c: number) => formatMoney(c, lang);
  const err = (e: unknown) => notify({ kind: 'error', text: e instanceof Error ? e.message : tx('common.somethingFailed') });

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<Repeat>('monthly');
  const [start, setStart] = useState(today);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const cents = parseAmount(amount);
  const ready = name.trim().length > 0 && cents !== null && category !== null;

  const add = async (): Promise<void> => {
    if (!ready || cents === null || category === null) return;
    setBusy(true);
    try {
      await createRecurring(cfg, { name: name.trim(), amountCents: cents, category, repeat, startDate: start, requestId: newRequestId() });
      setName('');
      setAmount('');
      q.reload();
      notify({ kind: 'ok', text: tx('money.saved') });
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (r: Recurring): Promise<void> => {
    try {
      await updateRecurring(cfg, r.id, { active: !r.active });
      q.reload();
    } catch (e) {
      err(e);
    }
  };

  const remove = async (r: Recurring): Promise<void> => {
    try {
      await removeRecurring(cfg, r.id);
      q.reload();
      notify({
        kind: 'ok',
        text: tx('money.deleted'),
        undo: () => {
          void createRecurring(cfg, { id: r.id, name: r.name, amountCents: r.amountCents, category: r.category, repeat: r.repeat, startDate: r.startDate, kind: r.kind, active: r.active, requestId: newRequestId() })
            .then(() => q.reload())
            .catch(err);
        },
      });
    } catch (e) {
      err(e);
    }
  };

  return (
    <Screen refreshing={q.loading && !!q.data} onRefresh={q.reload}>
      {q.loading && !q.data ? <Loading /> : null}
      {q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : null}
      {q.data ? (
        <>
          <Card kind="lights" title={tx('money.fixedTotals')} heading>
            <Row label={tx('money.perMonth')} value={m(q.data.totals.monthlyCents)} strong />
            <Row label={tx('money.perYear')} value={m(q.data.totals.yearlyCents)} strong />
            <Txt variant="label">{tx('money.fixedNote')}</Txt>
          </Card>
          <Card kind="lights" title={tx('money.fixedList')} heading>
            {q.data.recurring.length === 0 ? <Empty text={tx('money.noFixed')} /> : null}
            {q.data.recurring.map((r) => (
              <View key={r.id} style={{ borderTopWidth: 1, borderTopColor: t.colors.line, paddingVertical: 8, gap: 4 }}>
                <View
                  accessible
                  accessibilityLabel={`${r.name}: ${m(r.amountCents)}, ${tx(`money.rep.${r.repeat}` as PlainKey)}. ${r.active && r.nextDueDate ? tx('money.nextCharge', { date: dateLongPlain(parseISODate(r.nextDueDate), lang) }) : tx('money.inactive')}`}
                >
                  <Txt variant="strong" accessible={false}>{`${r.name} · ${m(r.amountCents)}`}</Txt>
                  <Txt variant="label" accessible={false}>{`${tx(`money.rep.${r.repeat}` as PlainKey)} · ${r.category}${r.kind === 'income' ? ` · ${tx('money.incomeOne')}` : ''}`}</Txt>
                  <Txt variant="label" accessible={false}>
                    {r.active && r.nextDueDate ? tx('money.nextCharge', { date: dateLongPlain(parseISODate(r.nextDueDate), lang) }) : tx('money.inactive')}
                  </Txt>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Button icon={r.active ? 'close' : 'play'} label={r.active ? tx('money.pause') : tx('money.resume')} variant="secondary" onPress={() => void toggle(r)} accessibilityHint={r.name} />
                  <IconButton bare icon="trash" label={tx('btn.delete')} accessibilityLabel={tx('money.deleteFixedLabel', { name: r.name })} onPress={() => void remove(r)} />
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}
      <Card kind="lights" title={tx('money.addFixed')} heading>
        <View style={{ gap: 12 }}>
          <Field label={tx('money.nameLabel')} value={name} onChangeText={setName} maxLength={60} returnKeyType="done" />
          <Field label={tx('money.amountLabel')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={13} returnKeyType="done" />
          <View style={{ gap: 6 }}>
            <Txt variant="label">{tx('money.repeatLabel')}</Txt>
            <View accessibilityRole="radiogroup" accessibilityLabel={tx('money.repeatLabel')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {REPEATS.map((r) => (
                <Chip key={r.id} label={tx(r.label)} selected={repeat === r.id} onPress={() => setRepeat(r.id)} />
              ))}
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Txt variant="label">{tx('money.categoryLabel')}</Txt>
            <View accessibilityRole="radiogroup" accessibilityLabel={tx('money.categoryLabel')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {cats.map((c) => (
                <Chip key={c.name} label={c.name} selected={category === c.name} onPress={() => setCategory(c.name)} />
              ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Txt variant="label">{tx('money.firstCharge')}</Txt>
            <Txt variant="strong">{dateLongPlain(parseISODate(start), lang)}</Txt>
            <View style={{ flexDirection: 'row' }}>
              <Button icon="calendar" label={pick ? tx('btn.close') : tx('money.otherDate')} variant="secondary" onPress={() => setPick((v) => !v)} />
            </View>
            {pick ? (
              <MonthGrid
                selected={start}
                today={today}
                onSelect={(iso) => {
                  setStart(iso);
                  setPick(false);
                }}
              />
            ) : null}
          </View>
          <Button icon="plus" label={tx('money.addFixedBtn')} busy={busy} disabled={!ready} onPress={() => void add()} />
        </View>
      </Card>
    </Screen>
  );
}
