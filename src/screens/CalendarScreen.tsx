// Agenda: calendario mensual, citas y tareas de cada día, y formulario para citas que se repiten y cumpleaños.
import { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { CalEvent, EventKind, Repeat } from '../api';
import { Body } from '../cards';
import { useData } from '../data';
import {
  dateLong,
  dateLongPlain,
  eventsOn,
  eventTitle,
  foldText,
  isoDate,
  nextOccurrence,
  normalizeTime,
  parseISODate,
  relativeDay,
  repeatLabel,
  upcomingEvents,
  userLabel,
} from '../format';
import { useI18n } from '../i18n/LangContext';
import type { PlainKey } from '../i18n';
import { useNow } from '../hooks';
import { MonthGrid } from '../monthgrid';
import { useTheme } from '../ThemeContext';
import { Button, Card, Chip, Columns, Empty, Field, IconButton, rowLine, Screen, ScreenHeader, Txt } from '../ui';

const REPEATS: Repeat[] = ['none', 'weekly', 'monthly', 'yearly'];
/** Las revisiones del hogar se repiten cada año o cada mes; «No se repite» para una revisión suelta. */
const MAINT_REPEATS: Repeat[] = ['yearly', 'monthly', 'none'];
const KINDS: EventKind[] = ['event', 'birthday', 'maintenance'];
/** Atajos de título para revisiones, con la repetición que se sugiere. */
const MAINT_SHORTCUTS: { label: PlainKey; repeat: Repeat }[] = [
  { label: 'maint.boiler', repeat: 'yearly' },
  { label: 'maint.extinguisher', repeat: 'yearly' },
  { label: 'maint.smoke', repeat: 'monthly' },
  { label: 'maint.insurance', repeat: 'yearly' },
  { label: 'maint.warranty', repeat: 'yearly' },
  { label: 'maint.itv', repeat: 'yearly' },
];
const KIND_LABEL = { event: 'kind.event', birthday: 'kind.birthday', maintenance: 'kind.maintenance' } as const satisfies Record<EventKind, PlainKey>;

type Hit = { key: string; date: string; title: string; sub: string };

function EventRow({ ev, index, sub, onDelete }: { ev: CalEvent; index: number; sub: string; onDelete: () => void }) {
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const repeats = ev.repeat !== undefined && ev.repeat !== 'none';
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, rowLine(t, index)]}>
      <View style={{ flex: 1, paddingVertical: 10 }}>
        <Txt variant="label">{sub}</Txt>
        <Txt>{eventTitle(ev, lang)}</Txt>
      </View>
      {/* Borrar es inmediato y el aviso ofrece «Deshacer» (también recrea todas las repeticiones) */}
      <IconButton
        bare
        icon="trash"
        label={tx('btn.delete')}
        accessibilityLabel={tx('event.deleteLabel', { title: eventTitle(ev, lang) })}
        accessibilityHint={repeats ? tx('event.repeatNote') : undefined}
        onPress={onDelete}
      />
    </View>
  );
}

export function CalendarScreen() {
  const d = useData();
  const t = useTheme();
  const { t: tx, plural, lang } = useI18n();
  const now = useNow(60000);
  const today = isoDate(now);
  const [picked, setPicked] = useState<string>(today);
  const [pulling, setPulling] = useState(false);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [kind, setKind] = useState<EventKind>('event');
  const [query, setQuery] = useState('');
  const [timeBad, setTimeBad] = useState(false);
  const [busy, setBusy] = useState(false);

  const events = useMemo<CalEvent[]>(() => d.events.data ?? [], [d.events.data]);
  const tasks = d.tasks.data ?? [];

  const count = useCallback(
    (iso: string): number => eventsOn(events, iso).length + tasks.filter((x) => !x.done && x.date === iso).length,
    [events, tasks],
  );

  const reloadEvents = d.reloadEvents;
  const reloadTasks = d.reloadTasks;
  const onRefresh = useCallback(() => {
    setPulling(true);
    Promise.all([reloadEvents(), reloadTasks()]).finally(() => setPulling(false));
  }, [reloadEvents, reloadTasks]);

  const dayEvents = eventsOn(events, picked);
  const dayTasks = tasks.filter((x) => x.date === picked);
  const upcoming = upcomingEvents(events, now).slice(0, 12);
  const ready = title.trim().length > 0 && !busy;
  const birthday = kind === 'birthday';
  const maintenance = kind === 'maintenance';

  const pickKind = (k: EventKind): void => {
    setKind(k);
    // Una revisión sugiere repetirse cada año; al salir de ella, vuelve a «No se repite»
    if (k === 'maintenance' && repeat === 'none') setRepeat('yearly');
    if (k !== 'maintenance' && kind === 'maintenance') setRepeat('none');
  };

  // Búsqueda: citas (por su próxima fecha) y tareas con fecha; sin tildes ni mayúsculas
  const q = foldText(query.trim());
  const hits = useMemo<Hit[]>(() => {
    if (!q) return [];
    const out: Hit[] = [];
    for (const e of events) {
      if (!foldText(`${e.title} ${eventTitle(e, lang)}`).includes(q)) continue;
      const date = nextOccurrence(e, today) ?? e.date;
      out.push({ key: `e-${e.id}`, date, title: eventTitle(e, lang), sub: `${e.time ?? tx('common.allDay')}${e.repeat && e.repeat !== 'none' ? ` · ${repeatLabel(e.repeat, lang).toLowerCase()}` : ''}` });
    }
    for (const x of tasks) {
      if (!x.date || !foldText(`${x.text} ${x.who}`).includes(q)) continue;
      out.push({ key: `t-${x.id}`, date: x.date, title: x.text, sub: tx(x.done ? 'cal.taskOfDone' : 'cal.taskOf', { who: userLabel(x.who) }) });
    }
    // Primero lo que viene (de más cerca a más lejos) y después lo ya pasado (de más reciente a más antiguo)
    const next = out.filter((h) => h.date >= today).sort((a, b) => a.date.localeCompare(b.date));
    const past = out.filter((h) => h.date < today).sort((a, b) => b.date.localeCompare(a.date));
    return [...next, ...past].slice(0, 40);
  }, [q, events, tasks, today, lang, tx]);

  const add = async (): Promise<void> => {
    const tm = birthday ? null : normalizeTime(time);
    if (tm === 'bad') {
      setTimeBad(true);
      return;
    }
    setTimeBad(false);
    setBusy(true);
    const err = await d.addEvent({
      title: title.trim(),
      date: picked,
      time: tm,
      repeat: birthday ? 'yearly' : repeat,
      kind,
    });
    setBusy(false);
    if (err === null) {
      setTitle('');
      setTime('');
      setRepeat('none');
      setKind('event');
    }
  };

  const pickedDate = parseISODate(picked);
  const pickedLong = dateLong(pickedDate, lang);

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={tx('cal.title')} subtitle={tx('cal.subtitle')} />
      <Screen wide refreshing={pulling} onRefresh={onRefresh}>
        <Columns
          items={[
            {
              col: 0,
              node: (
            <Card kind="lights">
              <View style={{ gap: 10 }}>
                <Field
                  label={tx('cal.searchLabel')}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={tx('cal.searchPlaceholder')}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  maxLength={60}
                />
                {q ? (
                  hits.length === 0 ? (
                    <Txt accessibilityRole="alert" accessibilityLiveRegion="polite">{tx('cal.searchNone')}</Txt>
                  ) : (
                    <View>
                      <Txt variant="label" accessibilityLiveRegion="polite">{plural('cal.results_n', hits.length)}</Txt>
                      {hits.map((h, i) => (
                        <Pressable
                          key={h.key}
                          onPress={() => {
                            setPicked(h.date);
                            setQuery('');
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={tx('cal.upcomingA11y', { title: h.title, when: dateLongPlain(parseISODate(h.date), lang) })}
                          style={[{ paddingVertical: 10, minHeight: 52, justifyContent: 'center' }, rowLine(t, i)]}
                        >
                          <Txt variant="label">{`${dateLongPlain(parseISODate(h.date), lang)} · ${h.sub}`}</Txt>
                          <Txt>{h.title}</Txt>
                        </Pressable>
                      ))}
                    </View>
                  )
                ) : null}
              </View>
            </Card>
              ),
            },
            {
              col: 0,
              node: (
            <Card kind="lights">
              <MonthGrid selected={picked} onSelect={setPicked} today={today} count={count} />
            </Card>
              ),
            },
            {
              col: 1,
              node: (
            <Card kind="tasks" title={pickedLong} heading>
              <Body res={d.events} retry={d.reloadEvents} what="events">
                {() => {
                  if (dayEvents.length === 0 && dayTasks.length === 0) return <Empty text={tx('cal.nothing')} />;
                  return (
                    <View>
                      {dayEvents.map((ev, i) => (
                        <EventRow
                          key={ev.id}
                          ev={ev}
                          index={i}
                          sub={`${ev.time ?? tx('common.allDay')}${ev.repeat && ev.repeat !== 'none' ? ` · ${repeatLabel(ev.repeat, lang).toLowerCase()}` : ''}`}
                          onDelete={() => void d.removeEvent(ev.id)}
                        />
                      ))}
                      {dayTasks.map((task, i) => (
                        <View key={task.id} style={[{ paddingVertical: 10 }, rowLine(t, dayEvents.length + i)]}>
                          <Txt variant="label">{tx(task.done ? 'cal.taskOfDone' : 'cal.taskOf', { who: userLabel(task.who) })}</Txt>
                          <Txt style={{ textDecorationLine: task.done ? 'line-through' : 'none' }}>{task.text}</Txt>
                        </View>
                      ))}
                    </View>
                  );
                }}
              </Body>
            </Card>
              ),
            },
            {
              col: 1,
              node: (
            <Card kind="lights" title={tx('cal.newEvent')} heading>
              <View style={{ gap: 12 }}>
                <Txt variant="label">{tx('cal.forDate', { date: dateLongPlain(pickedDate, lang) })}</Txt>
                {/* Intro añade la cita (de todo el día si no hay hora) y el campo conserva el foco */}
                <View style={{ gap: 6 }}>
                  <Txt variant="label">{tx('cal.kindLabel')}</Txt>
                  <View accessibilityRole="radiogroup" accessibilityLabel={tx('cal.kindLabel')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {KINDS.map((k) => (
                      <Chip key={k} label={tx(KIND_LABEL[k])} selected={kind === k} onPress={() => pickKind(k)} />
                    ))}
                  </View>
                </View>
                <Field
                  label={birthday ? tx('cal.birthdayWhoLabel') : maintenance ? tx('cal.maintWhatLabel') : tx('cal.whatLabel')}
                  value={title}
                  onChangeText={setTitle}
                  placeholder={birthday ? tx('cal.birthdayPlaceholder') : maintenance ? tx('cal.maintPlaceholder') : tx('cal.whatPlaceholder')}
                  maxLength={100}
                  autoCapitalize="sentences"
                  returnKeyType="done"
                  submitBehavior="submit"
                  onSubmitEditing={() => void add()}
                />
                {maintenance ? (
                  <View style={{ gap: 6 }}>
                    <Txt variant="label">{tx('cal.maintExamples')}</Txt>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {MAINT_SHORTCUTS.map((sc) => (
                        <Chip
                          key={sc.label}
                          label={tx(sc.label)}
                          selected={title.trim() === tx(sc.label)}
                          onPress={() => {
                            setTitle(tx(sc.label));
                            setRepeat(sc.repeat);
                          }}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}
                {birthday ? (
                  <Txt variant="label">{tx('cal.birthdayNote')}</Txt>
                ) : (
                  <>
                    <Field
                      label={tx('cal.timeLabel')}
                      value={time}
                      onChangeText={(v) => {
                        setTime(v);
                        setTimeBad(false);
                      }}
                      placeholder={tx('cal.timePlaceholder')}
                      keyboardType="numbers-and-punctuation"
                      returnKeyType="done"
                      submitBehavior="submit"
                      onSubmitEditing={() => void add()}
                      maxLength={5}
                    />
                    {timeBad ? (
                      <Txt color={t.colors.bad} accessibilityRole="alert" accessibilityLiveRegion="assertive">
                        {tx('cal.timeBad')}
                      </Txt>
                    ) : null}
                    <View style={{ gap: 6 }}>
                      <Txt variant="label">{tx('cal.repeat')}</Txt>
                      <View accessibilityRole="radiogroup" accessibilityLabel={tx('cal.repeat')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {(maintenance ? MAINT_REPEATS : REPEATS).map((r) => (
                          <Chip key={r} label={repeatLabel(r, lang)} selected={repeat === r} onPress={() => setRepeat(r)} />
                        ))}
                      </View>
                      {maintenance ? <Txt variant="label">{tx('cal.maintNote')}</Txt> : null}
                    </View>
                  </>
                )}
                <Button icon="plus" label={birthday ? tx('btn.addBirthday') : maintenance ? tx('btn.addMaintenance') : tx('btn.addEvent')} busy={busy} disabled={!ready} onPress={() => void add()} />
              </View>
            </Card>
              ),
            },
            {
              col: 0,
              node: (
            <Card kind="tasks" title={tx('cal.upcoming')} heading>
              <Body res={d.events} retry={d.reloadEvents} what="events">
                {() =>
                  upcoming.length === 0 ? (
                    <Empty text={tx('cal.noUpcoming')} />
                  ) : (
                    <View>
                      {upcoming.map((ev, i) => (
                        <Pressable
                          key={ev.id}
                          onPress={() => setPicked(ev.date)}
                          accessibilityRole="button"
                          accessibilityLabel={tx('cal.upcomingA11y', { title: eventTitle(ev, lang), when: relativeDay(ev.date, today, lang) })}
                          style={[{ paddingVertical: 10 }, rowLine(t, i)]}
                        >
                          <Txt variant="label">
                            {`${relativeDay(ev.date, today, lang)} ${parseISODate(ev.date).getDate()}${ev.time ? ` · ${ev.time}` : ''}${
                              ev.repeat && ev.repeat !== 'none' ? ` · ${repeatLabel(ev.repeat, lang).toLowerCase()}` : ''
                            }`}
                          </Txt>
                          <Txt>{eventTitle(ev, lang)}</Txt>
                        </Pressable>
                      ))}
                    </View>
                  )
                }
              </Body>
            </Card>
              ),
            },
          ]}
        />
      </Screen>
    </View>
  );
}
