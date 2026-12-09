// Categorías y presupuestos mensuales editables. Quitar o renombrar una categoría no cambia los movimientos ya guardados (salen como «huérfana» en el resumen).
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { foldText } from '../../format';
import { useI18n } from '../../i18n/LangContext';
import { useTheme } from '../../ThemeContext';
import { Button, Callout, Card, Field, IconButton, Screen, Txt } from '../../ui';
import { saveCategories, type Category } from '../api';
import { useMoney } from '../context';
import { editAmount, parseAmount } from '../format';

type Draft = { key: number; name: string; budget: string; icon: string | null; color: string | null };
const MAX_CATS = 40;

export function CategoriesSection() {
  const { cfg, cats, reloadCats, notify, setDirty } = useMoney();
  const { t: tx, lang } = useI18n();
  const t = useTheme();
  const seed = useMemo<Draft[]>(() => cats.map((c, i) => ({ key: i, name: c.name, budget: editAmount(c.budgetCents, lang), icon: c.icon, color: c.color })), [cats, lang]);
  const [rows, setRows] = useState<Draft[]>(seed);
  const [next, setNext] = useState(1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirtyLocal] = useState(false);
  useEffect(() => {
    setRows(seed);
    setDirtyLocal(false);
  }, [seed]);
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);

  const edit = (fn: (r: Draft[]) => Draft[]) => {
    setRows(fn);
    setDirtyLocal(true);
    setError(null);
  };

  const validate = (): Category[] | null => {
    const seen = new Set<string>();
    const out: Category[] = [];
    for (const r of rows) {
      const name = r.name.trim();
      if (name.length === 0 || name.length > 30) {
        setError(tx('money.catNameInvalid'));
        return null;
      }
      const k = foldText(name);
      if (seen.has(k)) {
        setError(tx('money.catDuplicate'));
        return null;
      }
      seen.add(k);
      let budgetCents: number | null = null;
      if (r.budget.trim().length > 0) {
        budgetCents = parseAmount(r.budget);
        if (budgetCents === null) {
          setError(tx('money.amountInvalid'));
          return null;
        }
      }
      out.push({ name, budgetCents, icon: r.icon, color: r.color });
    }
    if (out.length === 0) {
      setError(tx('money.catNeedOne'));
      return null;
    }
    return out;
  };

  const save = async (): Promise<void> => {
    const list = validate();
    if (!list) return;
    setBusy(true);
    try {
      await saveCategories(cfg, list);
      setDirtyLocal(false);
      reloadCats();
      notify({ kind: 'ok', text: tx('money.saved') });
    } catch (e) {
      setError(e instanceof Error ? e.message : tx('common.somethingFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card kind="lights" title={tx('money.categories')} heading>
        <View style={{ gap: 12 }}>
          <Callout>
            <Txt>{tx('money.catNote')}</Txt>
          </Callout>
          {rows.map((r) => (
            <View key={r.key} style={{ borderTopWidth: 1, borderTopColor: t.colors.line, paddingTop: 10, gap: 8 }}>
              <Field label={tx('money.nameLabel')} value={r.name} maxLength={30} returnKeyType="done" onChangeText={(v) => edit((all) => all.map((x) => (x.key === r.key ? { ...x, name: v } : x)))} />
              <Field label={tx('money.budgetLabel')} value={r.budget} keyboardType="decimal-pad" maxLength={13} placeholder={tx('money.noBudget')} returnKeyType="done" onChangeText={(v) => edit((all) => all.map((x) => (x.key === r.key ? { ...x, budget: v } : x)))} />
              <View style={{ flexDirection: 'row' }}>
                <IconButton bare icon="trash" label={tx('btn.delete')} accessibilityLabel={tx('money.deleteCatLabel', { name: r.name || tx('money.unnamed') })} onPress={() => edit((all) => all.filter((x) => x.key !== r.key))} />
              </View>
            </View>
          ))}
          {error ? (
            <Txt color={t.colors.bad} accessibilityRole="alert">
              {error}
            </Txt>
          ) : null}
          <Button
            icon="plus"
            label={tx('money.addCategory')}
            variant="secondary"
            disabled={rows.length >= MAX_CATS}
            onPress={() => {
              edit((all) => [...all, { key: next, name: '', budget: '', icon: null, color: null }]);
              setNext(next + 1);
            }}
          />
          <Button icon="save" label={tx('btn.save')} busy={busy} disabled={!dirty} onPress={() => void save()} />
        </View>
      </Card>
    </Screen>
  );
}
