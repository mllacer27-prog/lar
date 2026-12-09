import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Body, PersonHeader, TaskRow } from '../cards';
import { useData, useEnsure } from '../data';
import { daysShortList, groupByPerson, isoDate, monIndex, shortDate, userLabel } from '../format';
import { useI18n } from '../i18n/LangContext';
import { MonthGrid } from '../monthgrid';
import { Button, Card, Chip, Empty, Field, Screen, Columns, ScreenHeader, Txt } from '../ui';
import { BalancesCard, PrizesCard } from './StarsSection';

export function TasksScreen() {
  const d = useData();
  const { t, plural, lang } = useI18n();
  useEnsure(['stars']);
  const [pulling, setPulling] = useState(false);
  const [who, setWho] = useState('');
  const [text, setText] = useState('');
  const [day, setDay] = useState<number | null>(null);
  const [stars, setStars] = useState(0);
  const [date, setDate] = useState<string | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const me = d.me.data ? userLabel(d.me.data.user) : '';
  const prefilled = useRef(false);
  useEffect(() => {
    if (me && !prefilled.current) {
      prefilled.current = true;
      setWho(me);
    }
  }, [me]);

  const reload = d.reloadTasks;
  const reloadStars = d.reloadStars;
  const onRefresh = useCallback(() => {
    setPulling(true);
    Promise.all([reload(), reloadStars()]).finally(() => setPulling(false));
  }, [reload, reloadStars]);

  const people = useMemo<string[]>(() => {
    const set = new Set<string>();
    if (me) set.add(me);
    for (const t of d.tasks.data ?? []) set.add(t.who);
    return [...set].sort((a, b) => a.localeCompare(b, 'es')).slice(0, 8);
  }, [d.tasks.data, me]);

  const ready = who.trim().length > 0 && text.trim().length > 0 && !busy;

  const add = async (): Promise<void> => {
    if (!ready) return;
    setBusy(true);
    const err = await d.addTask({ who: who.trim(), text: text.trim(), day: date ? null : day, date, stars });
    setBusy(false);
    if (err === null) {
      setText('');
      setStars(0);
      setDate(null);
      setCalOpen(false);
    }
  };

  const todayIndex = monIndex(new Date());

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={t('tasks.title')} subtitle={t('tasks.subtitle')} />
      <Screen wide refreshing={pulling} onRefresh={onRefresh}>
        <Columns
          items={[
            {
              col: 0,
              node: (
            <Card kind="lights" title={t('tasks.new')} heading>
              <View style={{ gap: 12 }}>
                {/* Intro envía la tarea y el campo conserva el foco: se pueden apuntar varias seguidas */}
                <Field
                  label={t('tasks.whatLabel')}
                  value={text}
                  onChangeText={setText}
                  placeholder={t('tasks.whatPlaceholder')}
                  maxLength={140}
                  autoCapitalize="sentences"
                  returnKeyType="done"
                  submitBehavior="submit"
                  onSubmitEditing={() => void add()}
                />
                <View style={{ gap: 6 }}>
                  <Txt variant="label">{t('tasks.forWhom')}</Txt>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {people.map((p) => (
                      <Chip key={p} label={p} selected={who.trim() === p} onPress={() => setWho(p)} />
                    ))}
                  </View>
                  <Field label={t('tasks.personLabel')} value={who} onChangeText={setWho} placeholder={t('tasks.personPlaceholder')} maxLength={30} autoCapitalize="words" returnKeyType="done" />
                </View>
                <View style={{ gap: 6 }}>
                  <Txt variant="label">{t('tasks.dayLabel')}</Txt>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <Chip
                      label={t('chip.noDay')}
                      selected={day === null && date === null}
                      onPress={() => {
                        setDay(null);
                        setDate(null);
                        setCalOpen(false);
                      }}
                    />
                    {daysShortList(lang).map((label, i) => (
                      <Chip
                        key={label}
                        label={label}
                        selected={day === i && date === null}
                        onPress={() => {
                          setDay(i);
                          setDate(null);
                          setCalOpen(false);
                        }}
                        accessibilityLabel={i === todayIndex ? t('tasks.dayToday', { day: label }) : label}
                      />
                    ))}
                    <Chip
                      label={date ? shortDate(date, lang) : t('chip.otherDate')}
                      selected={date !== null || calOpen}
                      onPress={() => {
                        setCalOpen((v) => !v);
                        if (date === null) setDate(isoDate(new Date()));
                      }}
                      accessibilityLabel={date ? t('tasks.dateChosen', { date: shortDate(date, lang) }) : t('tasks.dateChoose')}
                    />
                  </View>
                  {calOpen && date ? (
                    <MonthGrid selected={date} onSelect={setDate} today={isoDate(new Date())} />
                  ) : null}
                </View>
                <View style={{ gap: 6 }}>
                  <Txt variant="label">{t('stars.label')}</Txt>
                  <View accessibilityRole="radiogroup" accessibilityLabel={t('stars.label')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {[0, 1, 2, 3, 4, 5].map((n) => (
                      <Chip
                        key={n}
                        label={n === 0 ? t('stars.none') : `★ ${n}`}
                        accessibilityLabel={n === 0 ? t('stars.none') : plural('stars.count_n', n)}
                        selected={stars === n}
                        onPress={() => setStars(n)}
                      />
                    ))}
                  </View>
                  {stars > 0 ? <Txt variant="label">{t('stars.formNote')}</Txt> : null}
                </View>
                <Button icon="plus" label={t('btn.addTask')} busy={busy} disabled={!ready} onPress={() => void add()} />
              </View>
            </Card>
              ),
            },
            {
              col: 0,
              node: (
            <Body res={d.tasks} retry={d.reloadTasks} what="tasks">
              {(tasks) => {
                if (tasks.length === 0) {
                  return (
                    <Card kind="tasks">
                      <Empty text={t('tasks.emptyHere')} />
                    </Card>
                  );
                }
                return (
                  <View style={{ gap: 18 }}>
                    {groupByPerson(tasks).map((g) => (
                      <View key={g.who}>
                        <PersonHeader group={g} />
                        <Card kind="tasks">
                          {g.tasks.map((task, i) => (
                            <TaskRow
                              key={task.id}
                              task={task}
                              index={i}
                              showWho={false}
                              onToggle={() => void d.toggleTask(task.id)}
                              onDelete={() => void d.removeTask(task.id)}
                              onLongPress={() => void d.removeTask(task.id)}
                              onApprove={() => void d.approveTask(task.id)}
                            />
                          ))}
                        </Card>
                      </View>
                    ))}
                    <Txt variant="label" style={{ textAlign: 'center' }}>
                      {plural('tasks.footer_n', tasks.length)}
                    </Txt>
                  </View>
                );
              }}
            </Body>
              ),
            },
            {
              col: 1,
              node: (
            <BalancesCard />
              ),
            },
            {
              col: 1,
              node: (
            <PrizesCard people={people} />
              ),
            },
          ]}
        />
      </Screen>
    </View>
  );
}
