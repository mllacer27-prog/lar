// Tarjeta de rutina del Panel: por la mañana (antes de la hora de salida) y por la noche, una por niño, con casillas del día y cuenta atrás.
// Reglas (documentadas en NOTAS-GAUDI.md): la de mañana sale de lunes a viernes entre las 05:00 y la hora de salida (sin hora de salida, hasta las 12:00);
// la de noche sale desde las 19:00 los domingos a jueves (la víspera de un día de cole). El modo vacaciones las oculta.
// Si el servidor no responde o es antiguo, la tarjeta simplemente no aparece (no hay errores en el Panel por una función opcional).
import { Pressable, View } from 'react-native';
import type { RoutineKidToday, RoutineStepToday } from './api';
import { useData } from './data';
import { addDaysISO, durationText, isoDate, minutesOfDay, monIndex } from './format';
import { useNow } from './hooks';
import { useI18n } from './i18n/LangContext';
import { Avatar, Card, CheckBox, rowLine, Txt } from './ui';
import { useTheme } from './ThemeContext';

const MORNING_FROM = 5 * 60;
const MORNING_NO_LEAVE_UNTIL = 12 * 60;
const EVENING_FROM = 19 * 60;

export function StepRow({ kid, step, index }: { kid: string; step: RoutineStepToday; index: number }) {
  const d = useData();
  const t = useTheme();
  const { t: tx } = useI18n();
  const reading = t.family === 'lectura';
  return (
    <Pressable
      onPress={() => void d.checkStep(kid, step.id, !step.done)}
      accessibilityRole="checkbox"
      accessibilityLabel={step.text}
      accessibilityState={{ checked: step.done }}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8 }, rowLine(t, index)]}
    >
      <CheckBox checked={step.done} />
      <View style={{ flex: 1 }}>
        <Txt style={{ textDecorationLine: step.done && !reading ? 'line-through' : 'none' }}>{step.text}</Txt>
        {reading && step.done ? <Txt variant="label">{tx('routine.doneWord')}</Txt> : null}
      </View>
    </Pressable>
  );
}

function RoutineCard({ kid, part, countdown }: { kid: RoutineKidToday; part: 'morning' | 'evening'; countdown: string | null }) {
  const { t: tx, plural } = useI18n();
  const steps = part === 'morning' ? kid.morning : kid.evening;
  const left = steps.filter((s) => !s.done).length;
  return (
    <Card kind="tasks" title={tx(part === 'morning' ? 'routine.morningTitle' : 'routine.eveningTitle')} meta={kid.who} heading>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <Avatar name={kid.who} size={32} />
          <View style={{ flex: 1, minWidth: 120 }}>
            {countdown ? (
              // El tiempo restante es un aviso que cambia solo: se anuncia con educación (polite) y no interrumpe
              <Txt variant="strong" accessibilityLiveRegion="polite">
                {countdown}
              </Txt>
            ) : null}
            <Txt variant="label">{left === 0 ? tx('routine.allDone') : plural('routine.left_n', left)}</Txt>
          </View>
        </View>
        <View>
          {steps.map((s, i) => (
            <StepRow key={s.id} kid={kid.who} step={s} index={i} />
          ))}
        </View>
      </View>
    </Card>
  );
}

export function RoutineCards() {
  const d = useData();
  const { t: tx, lang } = useI18n();
  const now = useNow(30000);
  const data = d.routinesToday.data;
  if (data === null) return null;

  const vac = d.mode.data?.vacation ?? null;
  const today = isoDate(now);
  const tomorrow = addDaysISO(today, 1);
  const inVacation = (iso: string): boolean => vac !== null && iso >= vac.from && iso <= vac.to;
  const dow = monIndex(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const morningDay = dow <= 4 && !inVacation(today);
  const eveningDay = (dow === 6 || dow <= 3) && !inVacation(tomorrow);

  const cards: { key: string; kid: RoutineKidToday; part: 'morning' | 'evening'; countdown: string | null }[] = [];
  for (const kid of data.kids) {
    const leave = minutesOfDay(kid.leaveAt);
    if (morningDay && kid.morning.length > 0 && nowMin >= MORNING_FROM && nowMin < (leave ?? MORNING_NO_LEAVE_UNTIL)) {
      cards.push({
        key: `${kid.who}-m`,
        kid,
        part: 'morning',
        countdown: leave === null ? null : tx('routine.leaveIn', { time: durationText(leave - nowMin, lang), at: kid.leaveAt ?? '' }),
      });
    }
    if (eveningDay && kid.evening.length > 0 && nowMin >= EVENING_FROM) {
      cards.push({
        key: `${kid.who}-e`,
        kid,
        part: 'evening',
        countdown: leave === null ? null : tx('routine.leaveTomorrow', { time: durationText(24 * 60 - nowMin + leave, lang), at: kid.leaveAt ?? '' }),
      });
    }
  }
  if (cards.length === 0) return null;
  return (
    <>
      {cards.map((c) => (
        <RoutineCard key={c.key} kid={c.kid} part={c.part} countdown={c.countdown} />
      ))}
    </>
  );
}
