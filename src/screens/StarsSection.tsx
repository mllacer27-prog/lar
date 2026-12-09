// Estrellas y premios (dentro de Tareas): saldos por niño, últimos movimientos, lista de premios y canje.
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '../alert';
import type { Prize } from '../api';
import { Body } from '../cards';
import { useData } from '../data';
import { timeAgo, userLabel } from '../format';
import { useI18n } from '../i18n/LangContext';
import { useTheme } from '../ThemeContext';
import { Avatar, Button, Callout, Card, Chip, Empty, Field, IconButton, rowLine, Txt } from '../ui';

export function BalancesCard() {
  const d = useData();
  const { t: tx, plural, lang } = useI18n();
  const t = useTheme();
  return (
    <Card kind="event" title={tx('stars.title')} heading>
      <Body res={d.stars} retry={d.reloadStars} what="stars">
        {(s) => {
          const people = Object.entries(s.balances).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
          if (people.length === 0) return <Empty text={tx('stars.empty')} />;
          return (
            <View style={{ gap: 10 }}>
              <View>
                {people.map(([who, n], i) => (
                  <View
                    key={who}
                    accessible
                    accessibilityLabel={plural('stars.balanceA11y_n', n, { who })}
                    style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6 }, rowLine(t, i)]}
                  >
                    <Avatar name={who} size={36} />
                    <Txt variant="strong" style={{ flex: 1 }}>
                      {who}
                    </Txt>
                    <Txt variant="display" size={28}>{`★ ${n}`}</Txt>
                  </View>
                ))}
              </View>
              {s.recent.length > 0 ? (
                <View style={{ gap: 2 }}>
                  <Txt variant="label">{tx('stars.recent')}</Txt>
                  {s.recent.slice(0, 5).map((m, i) => (
                    <Txt key={`${m.at}-${i}`} variant="label" style={{ textTransform: 'none' }}>
                      {tx(m.n >= 0 ? 'stars.moveEarn' : 'stars.moveSpend', {
                        who: userLabel(m.who),
                        n: Math.abs(m.n),
                        label: m.label,
                        ago: timeAgo(m.at, Date.now(), lang),
                      })}
                    </Txt>
                  ))}
                </View>
              ) : null}
            </View>
          );
        }}
      </Body>
    </Card>
  );
}

function PrizeRow({ prize, index, onDelete, onRedeem }: { prize: Prize; index: number; onDelete: () => void; onRedeem: () => void }) {
  const t = useTheme();
  const { t: tx } = useI18n();
  return (
    <View style={[{ paddingVertical: 8, gap: 8 }, rowLine(t, index)]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Txt variant="strong">{prize.name}</Txt>
          <Txt variant="label">{tx('prizes.cost', { n: prize.cost })}</Txt>
        </View>
        <IconButton bare icon="trash" label={tx('btn.delete')} accessibilityLabel={tx('prizes.deleteLabel', { name: prize.name })} onPress={onDelete} />
      </View>
      <View style={{ alignItems: 'flex-start' }}>
        <Button icon="gift" label={tx('btn.redeem')} variant="secondary" onPress={onRedeem} />
      </View>
    </View>
  );
}

export function PrizesCard({ people }: { people: string[] }) {
  const d = useData();
  const { t: tx, plural } = useI18n();
  const [who, setWho] = useState('');
  const [name, setName] = useState('');
  const [cost, setCost] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const balances = d.stars.data?.balances ?? {};
  // Niños que pueden canjear: los que tienen saldo y los que aparecen en tareas
  const kids = useMemo<string[]>(() => {
    const set = new Set<string>([...Object.keys(balances), ...people]);
    return [...set].sort((a, b) => a.localeCompare(b, 'es')).slice(0, 8);
  }, [balances, people]);
  const current = who && kids.includes(who) ? who : kids.find((k) => (balances[k] ?? 0) > 0) ?? kids[0] ?? '';

  const costNum = Number(cost);
  const costOk = /^\d{1,3}$/.test(cost.trim()) && costNum >= 1 && costNum <= 200;
  const ready = name.trim().length > 0 && costOk && !busy;

  const add = async (): Promise<void> => {
    if (!ready) return;
    setBusy(true);
    const err = await d.addPrize(name.trim(), costNum);
    setBusy(false);
    if (err === null) {
      setName('');
      setCost('');
    }
  };

  const redeem = (p: Prize): void => {
    if (!current) {
      setNote(tx('prizes.pickKid'));
      return;
    }
    const have = balances[current] ?? 0;
    if (have < p.cost) {
      // Aviso fijo en pantalla (no solo un aviso que se cierra solo)
      setNote(plural('stars.notEnough_n', p.cost - have, { who: current, have, cost: p.cost }));
      return;
    }
    setNote(null);
    // Canjear no se puede deshacer (el servidor no devuelve estrellas): única confirmación de la sección
    Alert.alert(tx('prizes.redeemTitle'), tx('prizes.redeemBody', { who: current, cost: p.cost, prize: p.name }), [
      { text: tx('btn.cancel'), style: 'cancel' },
      { text: tx('btn.redeem'), onPress: () => void d.redeemPrize(p.id, current) },
    ]);
  };

  return (
    <Card kind="lights" title={tx('prizes.title')} heading>
      <View style={{ gap: 12 }}>
        <Body res={d.stars} retry={d.reloadStars} what="stars">
          {(s) => (
            <View style={{ gap: 12 }}>
              {s.prizes.length === 0 ? (
                <Empty text={tx('prizes.empty')} />
              ) : (
                <>
                  <View style={{ gap: 6 }}>
                    <Txt variant="label">{tx('prizes.redeemFor')}</Txt>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {kids.map((k) => (
                        <Chip
                          key={k}
                          label={`${k} · ★ ${balances[k] ?? 0}`}
                          accessibilityLabel={plural('prizes.kidA11y_n', balances[k] ?? 0, { who: k })}
                          selected={current === k}
                          onPress={() => {
                            setWho(k);
                            setNote(null);
                          }}
                        />
                      ))}
                    </View>
                  </View>
                  {note ? (
                    <Callout alert>
                      <Txt variant="strong">{note}</Txt>
                    </Callout>
                  ) : null}
                  <View>
                    {s.prizes.map((p, i) => (
                      <PrizeRow key={p.id} prize={p} index={i} onDelete={() => void d.removePrize(p.id)} onRedeem={() => redeem(p)} />
                    ))}
                  </View>
                </>
              )}
            </View>
          )}
        </Body>
        <View style={{ gap: 10 }}>
          <Txt variant="strong">{tx('prizes.new')}</Txt>
          <Field
            label={tx('prizes.nameLabel')}
            value={name}
            onChangeText={setName}
            placeholder={tx('prizes.namePlaceholder')}
            maxLength={40}
            autoCapitalize="sentences"
            returnKeyType="next"
          />
          <Field
            label={tx('prizes.costLabel')}
            value={cost}
            onChangeText={(v) => setCost(v.replace(/[^0-9]/g, '').slice(0, 3))}
            placeholder="10"
            keyboardType="number-pad"
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={() => void add()}
            maxLength={3}
          />
          {cost.trim().length > 0 && !costOk ? <Txt variant="label" accessibilityRole="alert">{tx('prizes.costBad')}</Txt> : null}
          <Button icon="plus" label={tx('btn.addPrize')} busy={busy} disabled={!ready} onPress={() => void add()} />
        </View>
      </View>
    </Card>
  );
}
