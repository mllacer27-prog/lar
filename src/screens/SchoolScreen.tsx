// Cole: horario por niño (lunes a viernes), tarjeta «Mañana», rutinas de mañana y noche con hora de salida, casillas de hoy y modo vacaciones.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import {
  deleteRoutine,
  deleteSchool,
  saveMode,
  saveRoutine,
  saveSchool,
  SCHOOL_DAYS,
  SCHOOL_LIMITS,
  type RoutineKid,
  type SchoolDay,
  type SchoolDayKey,
  type SchoolKid,
  type Vacation,
} from '../api';
import { Body } from '../cards';
import { useData, useEnsure } from '../data';
import { addDaysISO, capitalize, dayName, daysBetweenInclusive, isoDate, listFits, normalizeTime, shortDate, splitList } from '../format';
import { useI18n } from '../i18n/LangContext';
import { useNow } from '../hooks';
import { MonthGrid } from '../monthgrid';
import { useNav } from '../nav';
import { StepRow } from '../routinecard';
import { useTheme } from '../ThemeContext';
import { Avatar, Button, Callout, Card, ErrorNote, Field, Loading, rowLine, Screen, ScreenHeader, Toggle, Txt } from '../ui';

const MAX_VACATION_DAYS = 120;

type DirtyMark = (id: string, dirty: boolean) => void;

// ---- Piezas ----

/** Cabecera plegable (horario, rutinas) con su estado en palabras y en el rol, no solo en la flecha. */
function Disclosure({ title, open, onPress }: { title: string; open: boolean; onPress: () => void }) {
  const t = useTheme();
  const { t: tx } = useI18n();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ expanded: open }}
      accessibilityHint={tx(open ? 'school.collapseHint' : 'school.expandHint')}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        minHeight: t.touch,
        paddingVertical: 6,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Txt variant="strong" style={{ flexShrink: 1 }}>
        {title}
      </Txt>
      <Txt variant="display" size={26} accessible={false}>
        {open ? '▾' : '▸'}
      </Txt>
    </Pressable>
  );
}

const fieldMulti = { minHeight: 96, textAlignVertical: 'top' } as const;

// ---- Horario de un niño ----

type DayText = { subjects: string; gear: string };

function textsOf(kid: SchoolKid | undefined): Record<SchoolDayKey, DayText> {
  const out = {} as Record<SchoolDayKey, DayText>;
  for (const k of SCHOOL_DAYS) out[k] = { subjects: (kid?.days[k]?.subjects ?? []).join(', '), gear: (kid?.days[k]?.gear ?? []).join(', ') };
  return out;
}

function SchoolEditor({ who, kid, mark }: { who: string; kid: SchoolKid | undefined; mark: DirtyMark }) {
  const d = useData();
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const first = useRef(textsOf(kid));
  const [texts, setTexts] = useState(first.current);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(texts) !== JSON.stringify(first.current);
  mark(`school-${who}`, dirty);

  const parsed = SCHOOL_DAYS.map((k) => ({
    key: k,
    subjects: splitList(texts[k].subjects),
    gear: splitList(texts[k].gear),
  }));
  const bad = parsed.some((p) => !listFits(p.subjects, SCHOOL_LIMITS.subjects, SCHOOL_LIMITS.subject) || !listFits(p.gear, SCHOOL_LIMITS.gear, SCHOOL_LIMITS.gearItem));

  const save = async (): Promise<void> => {
    if (!dirty || bad || busy) return;
    setBusy(true);
    try {
      const days: Partial<Record<SchoolDayKey, SchoolDay>> = {};
      for (const p of parsed) days[p.key] = { subjects: p.subjects, gear: p.gear };
      await saveSchool(d.cfg, who, days);
      await Promise.all([d.reloadSchool(), d.reloadTomorrow()]);
      d.notify({ kind: 'ok', text: tx('school.saved', { who }) });
    } catch (e) {
      d.report(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 6 }}>
      <Txt variant="label">{tx('school.hint')}</Txt>
      {parsed.map((p, i) => {
        const day = capitalize(dayName(i, lang));
        const subjBad = !listFits(p.subjects, SCHOOL_LIMITS.subjects, SCHOOL_LIMITS.subject);
        const gearBad = !listFits(p.gear, SCHOOL_LIMITS.gear, SCHOOL_LIMITS.gearItem);
        return (
          <View key={p.key} style={[{ paddingVertical: 8, gap: 8 }, rowLine(t, i)]}>
            <Txt variant="strong" accessibilityRole="header">
              {day}
            </Txt>
            <Field
              label={tx('school.subjects')}
              accessibilityLabel={tx('school.subjectsOf', { day })}
              value={texts[p.key].subjects}
              onChangeText={(v) => setTexts((s) => ({ ...s, [p.key]: { ...s[p.key], subjects: v } }))}
              placeholder={tx('school.subjectsPlaceholder')}
              maxLength={400}
              autoCapitalize="sentences"
              returnKeyType="next"
            />
            {subjBad ? (
              <Txt accessibilityRole="alert" color={t.colors.bad}>
                {tx('school.tooLong', { n: SCHOOL_LIMITS.subjects, len: SCHOOL_LIMITS.subject })}
              </Txt>
            ) : null}
            <Field
              label={tx('school.gear')}
              accessibilityLabel={tx('school.gearOf', { day })}
              value={texts[p.key].gear}
              onChangeText={(v) => setTexts((s) => ({ ...s, [p.key]: { ...s[p.key], gear: v } }))}
              placeholder={tx('school.gearPlaceholder')}
              maxLength={400}
              autoCapitalize="sentences"
              returnKeyType="done"
            />
            {gearBad ? (
              <Txt accessibilityRole="alert" color={t.colors.bad}>
                {tx('school.tooLong', { n: SCHOOL_LIMITS.gear, len: SCHOOL_LIMITS.gearItem })}
              </Txt>
            ) : null}
          </View>
        );
      })}
      <Button icon="save" label={tx('btn.saveSchedule')} busy={busy} disabled={!dirty || bad} onPress={() => void save()} />
    </View>
  );
}

// ---- Rutinas de un niño ----

function RoutineEditor({ who, kid, mark }: { who: string; kid: RoutineKid | undefined; mark: DirtyMark }) {
  const d = useData();
  const t = useTheme();
  const { t: tx } = useI18n();
  const init = useRef({
    morning: (kid?.morning ?? []).map((s) => s.text).join('\n'),
    evening: (kid?.evening ?? []).map((s) => s.text).join('\n'),
    leave: kid?.leaveAt ?? '',
  });
  const [morning, setMorning] = useState(init.current.morning);
  const [evening, setEvening] = useState(init.current.evening);
  const [leave, setLeave] = useState(init.current.leave);
  const [busy, setBusy] = useState(false);
  const dirty = morning !== init.current.morning || evening !== init.current.evening || leave !== init.current.leave;
  mark(`routine-${who}`, dirty);

  const m = splitList(morning, /\n/);
  const e = splitList(evening, /\n/);
  const leaveAt = normalizeTime(leave);
  const mBad = !listFits(m, SCHOOL_LIMITS.steps, SCHOOL_LIMITS.step);
  const eBad = !listFits(e, SCHOOL_LIMITS.steps, SCHOOL_LIMITS.step);
  const bad = mBad || eBad || leaveAt === 'bad';

  const save = async (): Promise<void> => {
    if (!dirty || bad || busy || leaveAt === 'bad') return;
    setBusy(true);
    try {
      await saveRoutine(d.cfg, who, { morning: m, evening: e, leaveAt });
      await Promise.all([d.reloadRoutines(), d.reloadRoutinesToday()]);
      d.notify({ kind: 'ok', text: tx('routines.saved', { who }) });
    } catch (err) {
      d.report(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <Field
        label={tx('routines.leaveAt')}
        value={leave}
        onChangeText={setLeave}
        placeholder="08:15"
        keyboardType="numbers-and-punctuation"
        returnKeyType="done"
        maxLength={5}
      />
      {leaveAt === 'bad' ? (
        <Txt accessibilityRole="alert" color={t.colors.bad}>
          {tx('cal.timeBad')}
        </Txt>
      ) : null}
      <Field
        label={tx('routines.morning')}
        value={morning}
        onChangeText={setMorning}
        placeholder={tx('routines.morningPlaceholder')}
        multiline
        style={fieldMulti}
        maxLength={600}
        autoCapitalize="sentences"
      />
      {mBad ? (
        <Txt accessibilityRole="alert" color={t.colors.bad}>
          {tx('routines.tooLong', { n: SCHOOL_LIMITS.steps, len: SCHOOL_LIMITS.step })}
        </Txt>
      ) : null}
      <Field
        label={tx('routines.evening')}
        value={evening}
        onChangeText={setEvening}
        placeholder={tx('routines.eveningPlaceholder')}
        multiline
        style={fieldMulti}
        maxLength={600}
        autoCapitalize="sentences"
      />
      {eBad ? (
        <Txt accessibilityRole="alert" color={t.colors.bad}>
          {tx('routines.tooLong', { n: SCHOOL_LIMITS.steps, len: SCHOOL_LIMITS.step })}
        </Txt>
      ) : null}
      <Txt variant="label">{tx('routines.note')}</Txt>
      <Button icon="save" label={tx('btn.saveRoutines')} busy={busy} disabled={!dirty || bad} onPress={() => void save()} />
    </View>
  );
}

// ---- Un niño ----

function KidCard({ who, school, routine, mark }: { who: string; school: SchoolKid | undefined; routine: RoutineKid | undefined; mark: DirtyMark }) {
  const d = useData();
  const { t: tx } = useI18n();
  const [open, setOpen] = useState<'school' | 'routine' | null>(null);
  // Los editores se crean al abrirlos la primera vez y después solo se ocultan: así no se pierde lo escrito al plegar
  const [seen, setSeen] = useState({ school: false, routine: false });
  const show = (part: 'school' | 'routine'): void => {
    setSeen((s) => ({ ...s, [part]: true }));
    setOpen(open === part ? null : part);
  };
  useEffect(
    () => () => {
      mark(`school-${who}`, false);
      mark(`routine-${who}`, false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const remove = (): void => {
    // Quitar al niño borra su horario y sus rutinas: se hace al momento y el aviso ofrece «Deshacer» (vuelve a guardarlos)
    void (async () => {
      try {
        await Promise.all([school ? deleteSchool(d.cfg, who) : Promise.resolve(), routine ? deleteRoutine(d.cfg, who) : Promise.resolve()]);
        await Promise.all([d.reloadSchool(), d.reloadRoutines(), d.reloadRoutinesToday(), d.reloadTomorrow()]);
        d.notify({
          kind: 'ok',
          text: tx('school.kidRemoved', { who }),
          undo: () => {
            d.notify({ kind: 'idle', text: '' });
            void (async () => {
              try {
                if (school) await saveSchool(d.cfg, who, school.days);
                if (routine) await saveRoutine(d.cfg, who, { morning: routine.morning.map((s) => s.text), evening: routine.evening.map((s) => s.text), leaveAt: routine.leaveAt });
                await Promise.all([d.reloadSchool(), d.reloadRoutines(), d.reloadRoutinesToday(), d.reloadTomorrow()]);
              } catch (e) {
                d.report(e);
              }
            })();
          },
        });
      } catch (e) {
        d.report(e);
      }
    })();
  };

  return (
    <Card kind="lights">
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityRole="header">
          <Avatar name={who} size={40} />
          <Txt variant="display" size={24} style={{ flex: 1 }}>
            {who}
          </Txt>
        </View>
        <Disclosure title={tx('school.scheduleOf')} open={open === 'school'} onPress={() => show('school')} />
        {seen.school ? (
          <View style={{ display: open === 'school' ? 'flex' : 'none' }}>
            <SchoolEditor key={JSON.stringify(school ?? null)} who={who} kid={school} mark={mark} />
          </View>
        ) : null}
        <Disclosure title={tx('school.routinesOf')} open={open === 'routine'} onPress={() => show('routine')} />
        {seen.routine ? (
          <View style={{ display: open === 'routine' ? 'flex' : 'none' }}>
            <RoutineEditor key={JSON.stringify(routine ?? null)} who={who} kid={routine} mark={mark} />
          </View>
        ) : null}
        {school || routine ? (
          <View style={{ alignItems: 'flex-start', paddingTop: 6 }}>
            <Button icon="trash" label={tx('btn.removeKid')} variant="secondary" onPress={remove} accessibilityHint={tx('school.removeHint', { who })} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

// ---- Mañana ----

export function TomorrowCard() {
  const d = useData();
  const { t: tx } = useI18n();
  return (
    <Card kind="event" title={tx('school.tomorrowTitle')} heading>
      <Body res={d.tomorrow} retry={d.reloadTomorrow} what="tomorrow">
        {(r) => {
          if (r.vacation) return <Txt>{tx('school.tomorrowVacation')}</Txt>;
          if (!r.schoolDay) return <Txt>{tx('school.tomorrowNone')}</Txt>;
          if (r.kids.length === 0) return <Txt>{tx('school.tomorrowEmpty')}</Txt>;
          return (
            <View style={{ gap: 12 }}>
              {r.kids.map((k) => (
                <View key={k.who} style={{ flexDirection: 'row', gap: 12 }} accessible accessibilityLabel={`${k.who}. ${k.subjects.length ? tx('school.tomorrowSubjects', { list: k.subjects.join(', ') }) : tx('school.noSubjects')}. ${k.gear.length ? tx('school.tomorrowGear', { list: k.gear.join(', ') }) : ''}`}>
                  <Avatar name={k.who} size={36} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt variant="strong">{k.who}</Txt>
                    <Txt>{k.subjects.length ? tx('school.tomorrowSubjects', { list: k.subjects.join(', ') }) : tx('school.noSubjects')}</Txt>
                    {k.gear.length ? <Txt variant="strong">{tx('school.tomorrowGear', { list: k.gear.join(', ') })}</Txt> : null}
                  </View>
                </View>
              ))}
            </View>
          );
        }}
      </Body>
    </Card>
  );
}

// ---- Modo vacaciones ----

function VacationCard({ mark }: { mark: DirtyMark }) {
  const d = useData();
  const t = useTheme();
  const { t: tx, plural, lang } = useI18n();
  const now = useNow(60000);
  const today = isoDate(now);
  const current = d.mode.data?.vacation ?? null;
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState<string>(today);
  const [to, setTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const on = current !== null || editing;
  const end = to ?? from;
  const days = daysBetweenInclusive(from, end);
  const tooLong = days > MAX_VACATION_DAYS;
  mark('vacation', editing);

  const write = async (v: Vacation | null, okText: string, undoTo?: Vacation | null): Promise<void> => {
    setBusy(true);
    try {
      await saveMode(d.cfg, v);
      await Promise.all([d.reloadMode(), d.reloadTomorrow(), d.reloadRoutinesToday()]);
      d.notify(
        undoTo === undefined
          ? { kind: 'ok', text: okText }
          : {
              kind: 'ok',
              text: okText,
              undo: () => {
                d.notify({ kind: 'idle', text: '' });
                saveMode(d.cfg, undoTo)
                  .then(() => Promise.all([d.reloadMode(), d.reloadTomorrow(), d.reloadRoutinesToday()]))
                  .catch((e: unknown) => {
                    d.report(e);
                  });
              },
            },
      );
      setEditing(false);
    } catch (e) {
      d.report(e);
    } finally {
      setBusy(false);
    }
  };

  const flip = (): void => {
    if (busy) return;
    if (editing) {
      setEditing(false);
      return;
    }
    if (current) {
      void write(null, tx('vacation.off'), current);
      return;
    }
    setFrom(today);
    setTo(null);
    setEditing(true);
  };

  const pick = (iso: string): void => {
    if (to !== null || iso < from) {
      setFrom(iso);
      setTo(null);
    } else setTo(iso);
  };

  return (
    <Card kind="lights" title={tx('vacation.title')} heading>
      <View style={{ gap: 12 }}>
        <Pressable
          onPress={flip}
          accessibilityRole="switch"
          accessibilityLabel={tx('vacation.switch')}
          accessibilityState={{ checked: on, busy }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 52 }}
        >
          <Txt style={{ flexShrink: 1 }}>{tx('vacation.switch')}</Txt>
          <Toggle on={on} labels={{ on: tx('toggle.on'), off: tx('toggle.off') }} />
        </Pressable>
        {current && !editing ? (
          <View style={{ gap: 8 }}>
            <Txt variant="strong">{plural('vacation.range_n', daysBetweenInclusive(current.from, current.to), { from: shortDate(current.from, lang), to: shortDate(current.to, lang) })}</Txt>
            <Txt variant="label">{tx('vacation.hides')}</Txt>
            <View style={{ alignItems: 'flex-start' }}>
              <Button
                icon="edit"
                label={tx('btn.changeDates')}
                variant="secondary"
                onPress={() => {
                  setFrom(current.from);
                  setTo(current.to);
                  setEditing(true);
                }}
              />
            </View>
          </View>
        ) : null}
        {editing ? (
          <View style={{ gap: 10 }}>
            <Txt>{tx('vacation.pickHint')}</Txt>
            <MonthGrid selected={from} onSelect={pick} today={today} range={{ from, to }} />
            <Txt variant="strong" accessibilityLiveRegion="polite">
              {to === null ? tx('vacation.pickEnd', { from: shortDate(from, lang) }) : plural('vacation.range_n', days, { from: shortDate(from, lang), to: shortDate(to, lang) })}
            </Txt>
            {tooLong ? (
              <Callout alert>
                <Txt variant="strong">{tx('vacation.tooLong', { max: MAX_VACATION_DAYS })}</Txt>
              </Callout>
            ) : null}
            <Txt variant="label">{tx('vacation.limit', { max: MAX_VACATION_DAYS })}</Txt>
            <Button
              icon="save"
              label={tx('btn.saveDates')}
              busy={busy}
              disabled={tooLong}
              onPress={() => void write({ from, to: end }, tx('vacation.on'), current)}
            />
            <Button icon="close" label={tx('btn.cancel')} variant="secondary" onPress={() => setEditing(false)} />
          </View>
        ) : null}
        {!current && !editing ? <Txt variant="label">{tx('vacation.offNote')}</Txt> : null}
      </View>
    </Card>
  );
}

// ---- Casillas de hoy ----

function TodayCard() {
  const d = useData();
  const { t: tx } = useI18n();
  const kids = (d.routinesToday.data?.kids ?? []).filter((k) => k.morning.length + k.evening.length > 0);
  if (kids.length === 0) return null;
  return (
    <Card kind="tasks" title={tx('routines.todayTitle')} heading>
      <View style={{ gap: 14 }}>
        {kids.map((k) => (
          <View key={k.who} style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityRole="header">
              <Avatar name={k.who} size={32} />
              <Txt variant="strong">{k.who}</Txt>
            </View>
            {k.morning.length > 0 ? <Txt variant="label">{tx('routine.morningTitle')}</Txt> : null}
            {k.morning.map((s, i) => (
              <StepRow key={s.id} kid={k.who} step={s} index={i} />
            ))}
            {k.evening.length > 0 ? <Txt variant="label">{tx('routine.eveningTitle')}</Txt> : null}
            {k.evening.map((s, i) => (
              <StepRow key={s.id} kid={k.who} step={s} index={i} />
            ))}
          </View>
        ))}
      </View>
    </Card>
  );
}

// ---- Pantalla ----

export function SchoolScreen() {
  const d = useData();
  const nav = useNav();
  const { t: tx } = useI18n();
  useEnsure(['school', 'routines', 'tomorrow', 'mode']);
  const [pulling, setPulling] = useState(false);
  const [newName, setNewName] = useState('');
  const [added, setAdded] = useState<string[]>([]);
  const dirtySet = useRef(new Set<string>());
  const [nameBad, setNameBad] = useState(false);

  /** Cada editor avisa si tiene cambios sin guardar; la pantalla avisa a la navegación si hay alguno. */
  const mark = useCallback<DirtyMark>(
    (id, dirty) => {
      const had = dirtySet.current.has(id);
      if (dirty && !had) dirtySet.current.add(id);
      else if (!dirty && had) dirtySet.current.delete(id);
      else return;
      nav.setDirty(dirtySet.current.size > 0);
    },
    [nav],
  );

  const school = d.school.data;
  const routines = d.routines.data;
  const names = useMemo<string[]>(() => {
    const set = new Set<string>([...(school ?? []).map((k) => k.who), ...(routines ?? []).map((k) => k.who), ...added]);
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [school, routines, added]);

  // Al salir de la pantalla no queda ningún aviso de cambios pendientes
  useEffect(
    () => () => {
      dirtySet.current.clear();
      nav.setDirty(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const { reloadSchool, reloadRoutines, reloadTomorrow, reloadMode, reloadRoutinesToday } = d;
  const onRefresh = useCallback(() => {
    if (dirtySet.current.size > 0) return; // no se pisan los cambios sin guardar
    setPulling(true);
    Promise.all([reloadSchool(), reloadRoutines(), reloadTomorrow(), reloadMode(), reloadRoutinesToday()]).finally(() => setPulling(false));
  }, [reloadSchool, reloadRoutines, reloadTomorrow, reloadMode, reloadRoutinesToday]);

  const addKid = (): void => {
    const v = newName.trim().replace(/\s+/g, ' ');
    // Mismas reglas que el servidor: nombre de pila o apodo, 1-30 letras, espacios, guion o apóstrofo
    if (!/^[\p{L}][\p{L} '’-]{0,29}$/u.test(v)) {
      setNameBad(true);
      return;
    }
    setNameBad(false);
    if (!names.some((n) => n.toLowerCase() === v.toLowerCase())) setAdded((a) => [...a, v]);
    setNewName('');
  };

  const full = names.length >= SCHOOL_LIMITS.kids;
  const ready = school !== null && routines !== null;

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={tx('school.title')} subtitle={tx('school.subtitle')} />
      <Screen refreshing={pulling} onRefresh={onRefresh}>
        <TomorrowCard />
        <VacationCard mark={mark} />
        <TodayCard />
        {!ready ? (
          d.school.error ?? d.routines.error ? (
            <ErrorNote
              message={tx('load.error.school', { error: d.school.error ?? d.routines.error ?? '' })}
              onRetry={() => {
                void d.reloadSchool();
                void d.reloadRoutines();
              }}
            />
          ) : (
            <Loading />
          )
        ) : (
          <>
            {names.length === 0 ? (
              <Card kind="lights">
                <Txt>{tx('school.noKids')}</Txt>
              </Card>
            ) : (
              names.map((who) => (
                <KidCard
                  key={who}
                  who={who}
                  school={school?.find((k) => k.who === who)}
                  routine={routines?.find((k) => k.who === who)}
                  mark={mark}
                />
              ))
            )}
            <Card kind="lights" title={tx('school.addKid')} heading>
              <View style={{ gap: 10 }}>
                <Field
                  label={tx('school.kidName')}
                  value={newName}
                  onChangeText={(v) => {
                    setNewName(v);
                    setNameBad(false);
                  }}
                  placeholder={tx('school.kidPlaceholder')}
                  maxLength={30}
                  autoCapitalize="words"
                  returnKeyType="done"
                  onSubmitEditing={addKid}
                  editable={!full}
                />
                {nameBad ? <Txt accessibilityRole="alert">{tx('school.kidNameBad')}</Txt> : null}
                {full ? <Txt variant="label">{tx('school.kidsFull', { max: SCHOOL_LIMITS.kids })}</Txt> : null}
                <Button icon="plus" label={tx('btn.addKid')} disabled={full || newName.trim().length === 0} onPress={addKid} />
                <Txt variant="label">{tx('school.addKidNote')}</Txt>
              </View>
            </Card>
          </>
        )}
      </Screen>
    </View>
  );
}
