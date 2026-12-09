// Metas de ahorro: barra de progreso, aportar o retirar, ritmo mensual necesario y fecha prevista.
import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '../../alert';
import { dateLongPlain, isoDate, parseISODate } from '../../format';
import { useI18n } from '../../i18n/LangContext';
import { MonthGrid } from '../../monthgrid';
import { useTheme } from '../../ThemeContext';
import { Button, Card, Empty, ErrorNote, Field, IconButton, Loading, ProgressBar, Screen, Txt } from '../../ui';
import { contributeGoal, createGoal, fetchGoals, newRequestId, removeGoal, type Goal } from '../api';
import { useMoney } from '../context';
import { formatMoney, parseAmount } from '../format';
import { useLoad } from '../hooks';

function GoalCard({ goal, onChanged }: { goal: Goal; onChanged: (g?: Goal) => void }) {
  const { cfg, notify } = useMoney();
  const { t: tx, lang } = useI18n();
  const t = useTheme();
  const m = (c: number) => formatMoney(c, lang);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const cents = parseAmount(amount);
  const err = (e: unknown) => notify({ kind: 'error', text: e instanceof Error ? e.message : tx('common.somethingFailed') });

  const move = async (kind: 'contribute' | 'withdraw'): Promise<void> => {
    if (cents === null) return;
    setBusy(true);
    try {
      const g = await contributeGoal(cfg, goal.id, kind, cents, newRequestId());
      setAmount('');
      onChanged(g);
      notify({ kind: 'ok', text: tx(kind === 'contribute' ? 'money.contributed' : 'money.withdrawn', { amount: m(cents) }) });
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = (): void => {
    Alert.alert(tx('money.goalDeleteTitle'), tx('money.goalDeleteBody', { name: goal.name }), [
      { text: tx('btn.cancel'), style: 'cancel' },
      {
        text: tx('btn.delete'),
        style: 'destructive',
        onPress: () => {
          removeGoal(cfg, goal.id)
            .then(() => onChanged())
            .catch(err);
        },
      },
    ]);
  };

  const status = goal.reached
    ? tx('money.goalReached')
    : goal.overdue
      ? tx('money.goalOverdue')
      : goal.monthlyNeededCents !== null && goal.deadline
        ? tx('money.goalPace', { amount: m(goal.monthlyNeededCents), date: dateLongPlain(parseISODate(goal.deadline), lang) })
        : tx('money.goalNoDeadline');
  const pctText = `${goal.pct.toFixed(1).replace('.', lang === 'en' ? '.' : ',')}${lang === 'en' ? '' : '\u00A0'}%`;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: t.colors.line, paddingVertical: 10, gap: 8 }}>
      <View accessible accessibilityLabel={`${goal.name}: ${m(goal.savedCents)} ${tx('money.of')} ${m(goal.targetCents)}, ${pctText}. ${status}`} style={{ gap: 6 }}>
        <Txt variant="strong" accessible={false}>{goal.name}</Txt>
        <View accessible={false}>
          <ProgressBar percent={goal.pct} />
        </View>
        <Txt accessible={false}>{`${m(goal.savedCents)} ${tx('money.of')} ${m(goal.targetCents)} · ${pctText}`}</Txt>
        <Txt variant="label" accessible={false}>{status}</Txt>
      </View>
      <Field label={tx('money.amountLabel')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={13} returnKeyType="done" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Button icon="plus" label={tx('money.contribute')} busy={busy} disabled={cents === null} onPress={() => void move('contribute')} accessibilityHint={goal.name} />
        <Button icon="undo" label={tx('money.withdraw')} variant="secondary" busy={busy} disabled={cents === null || goal.savedCents === 0} onPress={() => void move('withdraw')} accessibilityHint={goal.name} />
        <IconButton bare icon="trash" label={tx('btn.delete')} accessibilityLabel={tx('money.deleteGoalLabel', { name: goal.name })} onPress={remove} />
      </View>
    </View>
  );
}

export function GoalsSection() {
  const { cfg, notify } = useMoney();
  const { t: tx, lang } = useI18n();
  const today = isoDate(new Date());
  const q = useLoad(() => fetchGoals(cfg), [cfg]);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState<string | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const cents = parseAmount(target);

  const add = async (): Promise<void> => {
    if (cents === null || name.trim().length === 0) return;
    setBusy(true);
    try {
      await createGoal(cfg, { name: name.trim(), targetCents: cents, ...(deadline ? { deadline } : {}), requestId: newRequestId() });
      setName('');
      setTarget('');
      setDeadline(null);
      q.reload();
      notify({ kind: 'ok', text: tx('money.saved') });
    } catch (e) {
      notify({ kind: 'error', text: e instanceof Error ? e.message : tx('common.somethingFailed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen refreshing={q.loading && !!q.data} onRefresh={q.reload}>
      {q.loading && !q.data ? <Loading /> : null}
      {q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : null}
      {q.data ? (
        <Card kind="lights" title={tx('money.goals')} heading>
          {q.data.goals.length === 0 ? <Empty text={tx('money.noGoals')} /> : null}
          {q.data.goals.map((g) => (
            <GoalCard key={g.id} goal={g} onChanged={(ng) => (ng ? q.set({ ...q.data!, goals: q.data!.goals.map((x) => (x.id === ng.id ? ng : x)) }) : q.reload())} />
          ))}
        </Card>
      ) : null}
      <Card kind="lights" title={tx('money.addGoal')} heading>
        <View style={{ gap: 12 }}>
          <Field label={tx('money.nameLabel')} value={name} onChangeText={setName} maxLength={60} returnKeyType="done" />
          <Field label={tx('money.targetLabel')} value={target} onChangeText={setTarget} keyboardType="decimal-pad" maxLength={13} returnKeyType="done" />
          <View style={{ gap: 8 }}>
            <Txt variant="label">{tx('money.deadlineLabel')}</Txt>
            <Txt variant="strong">{deadline ? dateLongPlain(parseISODate(deadline), lang) : tx('money.noDeadline')}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button icon="calendar" label={pick ? tx('btn.close') : tx('money.pickDeadline')} variant="secondary" onPress={() => setPick((v) => !v)} />
              {deadline ? <Button icon="close" label={tx('money.removeDeadline')} variant="secondary" onPress={() => setDeadline(null)} /> : null}
            </View>
            {pick ? (
              <MonthGrid
                selected={deadline ?? today}
                today={today}
                onSelect={(iso) => {
                  setDeadline(iso < today ? today : iso);
                  setPick(false);
                }}
              />
            ) : null}
          </View>
          <Button icon="plus" label={tx('money.addGoalBtn')} busy={busy} disabled={cents === null || name.trim().length === 0} onPress={() => void add()} />
        </View>
      </Card>
    </Screen>
  );
}
