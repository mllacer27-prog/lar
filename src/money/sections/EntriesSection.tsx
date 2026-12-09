// Movimientos: alta rápida (importe, categoría, guardar; fecha de hoy), lista por fecha con filtro por categoría y búsqueda, y borrar con «Deshacer».
// Un reintento no duplica nada: el alta lleva un requestId que solo cambia cuando cambia el contenido del formulario.
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { dateLongPlain, foldText, isoDate, parseISODate } from '../../format';
import { useI18n } from '../../i18n/LangContext';
import { MonthGrid } from '../../monthgrid';
import { useTheme } from '../../ThemeContext';
import { Button, Card, Chip, Empty, ErrorNote, Field, IconButton, Loading, Screen, Segmented, Txt } from '../../ui';
import { createEntry, fetchEntries, newRequestId, removeEntry, type Entry, type Kind } from '../api';
import { MonthNav } from '../common';
import { useMoney } from '../context';
import { formatMoney, monthOf, parseAmount, shiftMonth } from '../format';
import { useLoad } from '../hooks';

export function EntriesSection() {
  const { cfg, cats, notify } = useMoney();
  const { t: tx, lang } = useI18n();
  const t = useTheme();
  const today = isoDate(new Date());
  const current = monthOf(today);
  const [month, setMonth] = useState(current);
  const q = useLoad(() => fetchEntries(cfg, month), [cfg, month]);

  // ---- Alta rápida ----
  const [kind, setKind] = useState<Kind>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(today);
  const [pickDate, setPickDate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const reqId = useRef<string | null>(null);
  const touchForm = () => {
    reqId.current = null;
    setFormError(null);
  };
  const cents = parseAmount(amount);

  const save = async (): Promise<void> => {
    if (cents === null) {
      setFormError(tx('money.amountInvalid'));
      return;
    }
    if (!category) {
      setFormError(tx('money.pickCategory'));
      return;
    }
    reqId.current ??= newRequestId();
    setBusy(true);
    try {
      const e = await createEntry(cfg, { amountCents: cents, kind, category, date, note: note.trim(), requestId: reqId.current });
      reqId.current = null;
      setAmount('');
      setNote('');
      setFormError(null);
      if (monthOf(e.date) === month) q.set([e, ...(q.data ?? []).filter((x) => x.id !== e.id)].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)));
      else setMonth(monthOf(e.date));
      notify({ kind: 'ok', text: tx('money.saved') });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : tx('common.somethingFailed'));
    } finally {
      setBusy(false);
    }
  };

  // ---- Lista ----
  const [filter, setFilter] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const shown = useMemo(() => {
    const needle = foldText(search.trim());
    return (q.data ?? []).filter((e) => (filter === null || e.category === filter) && (needle === '' || foldText(`${e.note} ${e.category}`).includes(needle)));
  }, [q.data, filter, search]);
  const groups = useMemo(() => {
    const out: { date: string; items: Entry[] }[] = [];
    for (const e of shown) {
      const last = out[out.length - 1];
      if (last && last.date === e.date) last.items.push(e);
      else out.push({ date: e.date, items: [e] });
    }
    return out;
  }, [shown]);

  const remove = async (e: Entry): Promise<void> => {
    try {
      await removeEntry(cfg, e.id);
      q.set((q.data ?? []).filter((x) => x.id !== e.id));
      notify({
        kind: 'ok',
        text: tx('money.deleted'),
        undo: () => {
          void createEntry(cfg, { id: e.id, amountCents: e.amountCents, kind: e.kind, category: e.category, date: e.date, note: e.note, recurringId: e.recurringId, requestId: newRequestId() })
            .then(() => q.reload())
            .catch((err: unknown) => notify({ kind: 'error', text: err instanceof Error ? err.message : tx('common.somethingFailed') }));
        },
      });
    } catch (err) {
      notify({ kind: 'error', text: err instanceof Error ? err.message : tx('common.somethingFailed') });
    }
  };

  return (
    <Screen refreshing={q.loading && !!q.data} onRefresh={q.reload}>
      <Card kind="lights" title={tx('money.quickAdd')} heading>
        <View style={{ gap: 12 }}>
          <Segmented<Kind>
            label={tx('money.kind')}
            options={[
              { id: 'expense', label: tx('money.expense'), icon: 'close' },
              { id: 'income', label: tx('money.incomeOne'), icon: 'plus' },
            ]}
            value={kind}
            onChange={(k) => {
              setKind(k);
              touchForm();
            }}
          />
          <Field
            label={tx('money.amountLabel')}
            value={amount}
            onChangeText={(v) => {
              setAmount(v);
              touchForm();
            }}
            keyboardType="decimal-pad"
            placeholder={lang === 'en' ? '12.50' : '12,50'}
            maxLength={13}
            returnKeyType="done"
          />
          <View style={{ gap: 6 }}>
            <Txt variant="label">{tx('money.categoryLabel')}</Txt>
            <View accessibilityRole="radiogroup" accessibilityLabel={tx('money.categoryLabel')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {cats.map((c) => (
                <Chip
                  key={c.name}
                  label={c.name}
                  selected={category === c.name}
                  onPress={() => {
                    setCategory(c.name);
                    touchForm();
                  }}
                />
              ))}
            </View>
          </View>
          <Field
            label={tx('money.noteLabel')}
            value={note}
            onChangeText={(v) => {
              setNote(v);
              touchForm();
            }}
            maxLength={60}
            returnKeyType="done"
          />
          <View style={{ gap: 8 }}>
            <Txt variant="label">{tx('money.dateLabel')}</Txt>
            <Txt variant="strong">{date === today ? `${tx('common.today')} · ${dateLongPlain(parseISODate(date), lang)}` : dateLongPlain(parseISODate(date), lang)}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button icon="calendar" label={pickDate ? tx('btn.close') : tx('money.otherDate')} variant="secondary" onPress={() => setPickDate((v) => !v)} />
              {date !== today ? (
                <Button
                  icon="undo"
                  label={tx('common.today')}
                  variant="secondary"
                  onPress={() => {
                    setDate(today);
                    touchForm();
                  }}
                />
              ) : null}
            </View>
            {pickDate ? (
              <MonthGrid
                selected={date}
                today={today}
                onSelect={(iso) => {
                  setDate(iso);
                  setPickDate(false);
                  touchForm();
                }}
              />
            ) : null}
          </View>
          {formError ? (
            <Txt color={t.colors.bad} accessibilityRole="alert">
              {formError}
            </Txt>
          ) : null}
          <Button icon="save" label={tx('btn.save')} busy={busy} disabled={cents === null || !category} onPress={() => void save()} />
        </View>
      </Card>

      <Card kind="lights">
        <MonthNav month={month} onPrev={() => setMonth(shiftMonth(month, -1))} onNext={() => setMonth(shiftMonth(month, 1))} canNext={month < current} />
      </Card>

      <Card kind="lights" title={tx('money.entries')} heading>
        <View style={{ gap: 12 }}>
          <Field label={tx('money.search')} value={search} onChangeText={setSearch} returnKeyType="search" />
          <View accessibilityRole="radiogroup" accessibilityLabel={tx('money.filter')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label={tx('money.all')} selected={filter === null} onPress={() => setFilter(null)} />
            {cats.map((c) => (
              <Chip key={c.name} label={c.name} selected={filter === c.name} onPress={() => setFilter(filter === c.name ? null : c.name)} />
            ))}
          </View>
          {q.loading && !q.data ? <Loading /> : null}
          {q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : null}
          {q.data && groups.length === 0 ? <Empty text={tx('money.noEntries')} /> : null}
          {groups.map((g) => (
            <View key={g.date} style={{ gap: 2 }}>
              <Txt variant="label" accessibilityRole="header">{dateLongPlain(parseISODate(g.date), lang)}</Txt>
              {g.items.map((e) => {
                const amountText = formatMoney(e.kind === 'income' ? e.amountCents : -e.amountCents, lang, { sign: true });
                return (
                  <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: t.colors.line }}>
                    <View
                      accessible
                      accessibilityLabel={`${e.kind === 'income' ? tx('money.incomeOne') : tx('money.expense')}: ${e.category}${e.note ? `, ${e.note}` : ''}, ${formatMoney(e.amountCents, lang)}`}
                      style={{ flex: 1, paddingVertical: 8 }}
                    >
                      <Txt variant="strong" accessible={false}>{e.category}</Txt>
                      {e.note ? <Txt variant="label" accessible={false}>{e.note}</Txt> : null}
                    </View>
                    <Txt variant="strong" accessible={false}>{amountText}</Txt>
                    <IconButton bare icon="trash" label={tx('btn.delete')} accessibilityLabel={tx('money.deleteLabel', { category: e.category, amount: formatMoney(e.amountCents, lang) })} onPress={() => void remove(e)} />
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </Card>
    </Screen>
  );
}
