// Comidas: plan semanal de comida y cena, y «Pasar a la compra» (el servidor añade los platos elegidos como productos de «solo esta vez»).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { MEAL_DAYS, MEAL_MAX, mealsToShopping, saveMeals, type Meals, type ToShoppingResult } from '../api';
import { Body } from '../cards';
import { useData, useEnsure } from '../data';
import { dayName, foldText, monIndex, capitalize } from '../format';
import { useI18n } from '../i18n/LangContext';
import { useNav } from '../nav';
import { useTheme } from '../ThemeContext';
import { Button, Callout, Card, CheckRow, Field, rowLine, Screen, ScreenHeader, Txt } from '../ui';

const MAX_ITEMS = 20;

/** Platos distintos del plan (sin repetir aunque cambien mayúsculas o tildes), en orden de semana. */
function dishesOf(m: Meals): string[] {
  const out: string[] = [];
  for (const k of MEAL_DAYS) {
    for (const v of [m[k].comida, m[k].cena]) {
      const name = v.trim();
      if (name && !out.some((x) => foldText(x) === foldText(name))) out.push(name);
    }
  }
  return out;
}

export function MealsScreen() {
  const d = useData();
  const t = useTheme();
  const nav = useNav();
  const { t: tx, plural, lang } = useI18n();
  useEnsure(['meals']);
  const [draft, setDraft] = useState<Meals | null>(null);
  const [busy, setBusy] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [extras, setExtras] = useState<string[]>([]);
  const [extra, setExtra] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ToShoppingResult | null>(null);

  const saved = d.meals.data;
  useEffect(() => {
    if (saved !== null && draft === null) setDraft(saved);
  }, [saved, draft]);

  const dirty = draft !== null && saved !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const setDirty = nav.setDirty;
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);

  const reloadMeals = d.reloadMeals;
  const onRefresh = useCallback(() => {
    if (dirty) return; // no se pisan los cambios sin guardar
    setPulling(true);
    reloadMeals()
      .then(() => setDraft(null))
      .finally(() => setPulling(false));
  }, [reloadMeals, dirty]);

  const dishes = useMemo<string[]>(() => (draft ? dishesOf(draft) : []), [draft]);
  const options = useMemo<string[]>(() => {
    const out = [...dishes];
    for (const e of extras) if (!out.some((x) => foldText(x) === foldText(e))) out.push(e);
    return out;
  }, [dishes, extras]);
  // Solo cuentan los elegidos que siguen existiendo (si cambia el plan, desaparecen)
  const picked = options.filter((o) => chosen.includes(o));
  const tooMany = picked.length > MAX_ITEMS;

  const todayIdx = monIndex(new Date());

  const setCell = (key: (typeof MEAL_DAYS)[number], part: 'comida' | 'cena', v: string): void => {
    setDraft((m) => (m ? { ...m, [key]: { ...m[key], [part]: v } } : m));
    setResult(null);
  };

  const save = async (): Promise<void> => {
    if (!draft || !dirty || busy) return;
    setBusy(true);
    try {
      const out = await saveMeals(d.cfg, draft);
      setDraft(out);
      await d.reloadMeals();
      d.notify({ kind: 'ok', text: tx('meals.saved') });
    } catch (e) {
      d.report(e);
    } finally {
      setBusy(false);
    }
  };

  const addExtra = (): void => {
    const v = extra.trim().slice(0, MEAL_MAX);
    if (!v) return;
    setExtras((l) => (l.some((x) => foldText(x) === foldText(v)) ? l : [...l, v]));
    setChosen((c) => (c.some((x) => foldText(x) === foldText(v)) ? c : [...c, v]));
    setExtra('');
  };

  const send = async (): Promise<void> => {
    if (picked.length === 0 || tooMany || sending) return;
    setSending(true);
    try {
      const r = await mealsToShopping(d.cfg, picked);
      setResult(r);
      setChosen([]);
      setExtras([]);
      setPicking(false);
      void d.reloadShop();
    } catch (e) {
      d.report(e);
    } finally {
      setSending(false);
    }
  };

  const toggle = (name: string, on: boolean): void => setChosen((c) => (on ? [...c.filter((x) => x !== name), name] : c.filter((x) => x !== name)));

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={tx('meals.title')} subtitle={tx('meals.subtitle')} />
      <Screen refreshing={pulling} onRefresh={onRefresh}>
        <Body res={d.meals} retry={d.reloadMeals} what="meals">
          {() =>
            draft === null ? null : (
              <>
                <Card kind="lights">
                  <View style={{ gap: 10 }}>
                    {dirty ? (
                      <Txt variant="label" accessibilityLiveRegion="polite">
                        {tx('common.unsaved')}
                      </Txt>
                    ) : null}
                    <Button icon="save" label={tx('btn.savePlan')} busy={busy} disabled={!dirty} onPress={() => void save()} />
                    <Button
                      icon="basket"
                      label={tx('btn.toShopping')}
                      variant="secondary"
                      disabled={options.length === 0 && !picking}
                      onPress={() => {
                        setPicking((v) => !v);
                        setResult(null);
                      }}
                      accessibilityHint={tx('meals.toShoppingHint')}
                    />
                  </View>
                </Card>

                {result ? (
                  <Callout alert>
                    <Txt variant="strong">{tx('meals.resultTitle')}</Txt>
                    <Txt>{tx('meals.result', { added: result.added.length, marked: result.marked.length, skipped: result.skipped.length })}</Txt>
                  </Callout>
                ) : null}

                {picking ? (
                  <Card kind="lights" title={tx('meals.pickTitle')} heading>
                    <View style={{ gap: 10 }}>
                      <Txt>{tx('meals.pickNote')}</Txt>
                      {options.length === 0 ? (
                        <Txt sub>{tx('meals.pickEmpty')}</Txt>
                      ) : (
                        <View>
                          {options.map((o, i) => (
                            <View key={o} style={rowLine(t, i)}>
                              <CheckRow label={o} checked={chosen.includes(o)} onChange={(v) => toggle(o, v)} />
                            </View>
                          ))}
                        </View>
                      )}
                      <Field
                        label={tx('meals.extraLabel')}
                        value={extra}
                        onChangeText={setExtra}
                        placeholder={tx('meals.extraPlaceholder')}
                        maxLength={MEAL_MAX}
                        autoCapitalize="sentences"
                        returnKeyType="done"
                        submitBehavior="submit"
                        onSubmitEditing={addExtra}
                      />
                      <Button icon="plus" label={tx('btn.addIngredient')} variant="secondary" disabled={extra.trim().length === 0} onPress={addExtra} />
                      {tooMany ? (
                        <Txt accessibilityRole="alert" color={t.colors.bad}>
                          {tx('meals.tooMany', { max: MAX_ITEMS })}
                        </Txt>
                      ) : null}
                      <Txt variant="label" accessibilityLiveRegion="polite">
                        {plural('meals.selected_n', picked.length)}
                      </Txt>
                      <Button icon="basket" label={tx('btn.sendToShopping')} busy={sending} disabled={picked.length === 0 || tooMany} onPress={() => void send()} />
                    </View>
                  </Card>
                ) : null}

                <Card kind="lights" title={tx('meals.week')} heading>
                  {MEAL_DAYS.map((key, i) => {
                    const name = capitalize(dayName(i, lang));
                    return (
                      <View key={key} style={[{ paddingVertical: 10, gap: 8 }, rowLine(t, i)]}>
                        <Txt variant="strong" accessibilityRole="header">
                          {i === todayIdx ? tx('meals.dayToday', { day: name }) : name}
                        </Txt>
                        <Field
                          label={tx('meals.lunch')}
                          accessibilityLabel={tx('meals.lunchOf', { day: name })}
                          value={draft[key].comida}
                          onChangeText={(v) => setCell(key, 'comida', v)}
                          maxLength={MEAL_MAX}
                          autoCapitalize="sentences"
                          returnKeyType="next"
                        />
                        <Field
                          label={tx('meals.dinner')}
                          accessibilityLabel={tx('meals.dinnerOf', { day: name })}
                          value={draft[key].cena}
                          onChangeText={(v) => setCell(key, 'cena', v)}
                          maxLength={MEAL_MAX}
                          autoCapitalize="sentences"
                          returnKeyType="done"
                        />
                      </View>
                    );
                  })}
                </Card>
              </>
            )
          }
        </Body>
      </Screen>
    </View>
  );
}
