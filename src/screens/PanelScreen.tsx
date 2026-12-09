// Panel: reloj, tiempo, termostato, luces, tareas, compra y próxima cita. Cuatro composiciones, una por tema.
import { useMoneyDenied } from '../money/access';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Polygon, Rect } from 'react-native-svg';
import {
  AirCard,
  EventCard,
  LightsCard,
  ShopCard,
  TasksCard,
  ThermostatCard,
  WeatherCard,
} from '../cards';
import { useData, useEnsure } from '../data';
import { clockText, dateLong, dayMonthShort, dayName, dayShort, greeting, monIndex, userLabel } from '../format';
import { useI18n } from '../i18n/LangContext';
import { DotGrid, SunArc, minutesOf, sunProgress } from '../graphics';
import { useLayoutClass, useNow } from '../hooks';
import { useNav } from '../nav';
import { RoutineCards } from '../routinecard';
import { TomorrowCard } from './SchoolScreen';
import { useTheme } from '../ThemeContext';
import { Card, IconButton, IconGrid, Screen, SettingsButton, Txt } from '../ui';

function Stripe() {
  const t = useTheme();
  const polys: number[] = [];
  for (let x = 0; x < 430; x += 16) polys.push(x);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: 7 }}>
      <Svg width="100%" height={7} viewBox="0 0 400 7" preserveAspectRatio="none">
        <Rect x={0} y={0} width={400} height={7} fill={t.colors.accent} />
        {polys.map((x) => (
          <Polygon key={x} points={`${x},0 ${x + 8},0 ${x + 1},7 ${x - 7},7`} fill={t.colors.ink} />
        ))}
      </Svg>
    </View>
  );
}

function UserChip({ name }: { name: string }) {
  const t = useTheme();
  const { t: tx } = useI18n();
  if (!name) return null;
  return (
    <View
      accessible
      accessibilityLabel={tx('user.label', { name })}
      style={{
        borderWidth: Math.max(t.borders.control, 1),
        borderColor: t.chip.border,
        backgroundColor: t.chip.bg,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: t.radii.chip,
      }}
    >
      <Txt variant="label" color={t.chip.ink}>
        {name}
      </Txt>
    </View>
  );
}

/** Accesos con icono y nombre debajo: lo que más se usa, y Economía (hucha rosa, pantalla provisional). */
function AccessGrid() {
  const nav = useNav();
  const t = useTheme();
  const { t: tx } = useI18n();
  const d = useData();
  const moneyDenied = useMoneyDenied(d.cfg);
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="label" color={t.colors.ink} accessibilityRole="header">
        {tx('panel.access')}
      </Txt>
      <IconGrid>
        <IconButton icon="check" label={tx('tab.tasks')} onPress={() => nav.go('tasks')} />
        <IconButton icon="calendar" label={tx('tab.calendar')} onPress={() => nav.go('calendar')} />
        <IconButton icon="basket" label={tx('tab.shop')} onPress={() => nav.go('shop')} />
        <IconButton icon="school" label={tx('tab.school')} onPress={() => nav.open('school')} />
        <IconButton icon="plate" label={tx('tab.meals')} onPress={() => nav.open('meals')} />
        {moneyDenied ? null : <IconButton icon="piggy" label={tx('tab.economy')} onPress={() => nav.open('economy')} />}
      </IconGrid>
    </View>
  );
}

function IndustrialHead() {
  const d = useData();
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const now = useNow(15000);
  const name = userLabel(d.me.data?.user ?? null);
  const place = d.weather.data?.place;
  const dow = dayName(monIndex(now), lang);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt variant="label" color={t.colors.ink} style={{ flexShrink: 1 }}>{tx('panel.industrialHeader', { place: place || tx('panel.industrialDefault') })}</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <UserChip name={name} />
          <SettingsButton />
        </View>
      </View>
      <Stripe />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingTop: 6, paddingBottom: 4, gap: 8 }}>
        <View style={{ flexShrink: 1 }}>
          <Txt
            variant="display"
            size={104}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
            accessibilityLabel={tx('clock.itIs', { time: clockText(now) })}
          >
            {clockText(now)}
          </Txt>
        </View>
        <View style={{ alignItems: 'flex-end', paddingBottom: 6 }} accessible accessibilityLabel={dateLong(now, lang)}>
          <Txt variant="label" color={t.colors.ink}>{dow}</Txt>
          <Txt variant="display" size={34}>{dayMonthShort(now, lang)}</Txt>
        </View>
      </View>
    </>
  );
}

function IndustrialPanel() {
  const t = useTheme();
  return (
    <>
      <IndustrialHead />
      <RoutineCards />
      <WeatherCard />
      <ThermostatCard />
      <LightsCard limit={6} />
      <TasksCard />
      <View style={{ flexDirection: 'row', gap: t.space.gap }}>
        <ShopCard />
        <EventCard />
      </View>
      <AccessGrid />
    </>
  );
}

/** Saludo con fecha y hora, avatar de la persona y acceso a ajustes («Hogar alegre» y «Lectura fácil»). */
function GreetingHeader() {
  const d = useData();
  const t = useTheme();
  const nav = useNav();
  const { t: tx, lang } = useI18n();
  const now = useNow(15000);
  const name = userLabel(d.me.data?.user ?? null);
  const reading = t.family === 'lectura';
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <View style={{ flexShrink: 1 }}>
        <Txt variant="label">{`${dateLong(now, lang)} · ${clockText(now)}`}</Txt>
        <Txt variant="display" size={reading ? 32 : 30} accessibilityRole="header">
          {name ? `${greeting(now, lang)},\n${name}` : greeting(now, lang)}
        </Txt>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        {name ? (
          <Pressable
            onPress={nav.openSettings}
            accessibilityRole="button"
            accessibilityLabel={tx('nav.settingsOf', { name })}
            style={{
              width: 52,
              height: 52,
              borderRadius: 26,
              backgroundColor: t.chip.bg,
              borderWidth: reading ? 2 : 0,
              borderColor: t.colors.control,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Txt variant="display" size={24} color={t.chip.ink} accessible={false}>
              {name.charAt(0)}
            </Txt>
          </Pressable>
        ) : null}
        <SettingsButton />
      </View>
    </View>
  );
}

function HogarPanel() {
  const t = useTheme();
  return (
    <>
      <GreetingHeader />
      <RoutineCards />
      <WeatherCard />
      <View style={{ flexDirection: 'row', gap: t.space.gap }}>
        <AirCard />
        <ShopCard />
      </View>
      <ThermostatCard />
      <LightsCard limit={6} />
      <TasksCard />
      <EventCard />
      <AccessGrid />
    </>
  );
}

/** «Lectura fácil»: una sola columna, bloques cortos, sin filas de dos tarjetas ni gráficos que haya que interpretar. */
function LecturaPanel() {
  return (
    <>
      <GreetingHeader />
      <RoutineCards />
      <WeatherCard />
      <ThermostatCard />
      <LightsCard limit={6} />
      <TasksCard />
      <ShopCard />
      <EventCard />
      <AccessGrid />
    </>
  );
}

function ProHead() {
  const d = useData();
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const now = useNow(15000);
  const name = userLabel(d.me.data?.user ?? null);
  const w = d.weather.data;
  const today = w?.daily[0];
  const rise = w?.sunrise ?? today?.sunrise ?? null;
  const set = w?.sunset ?? today?.sunset ?? null;
  const riseMin = rise ? minutesOf(rise) : null;
  const setMin = set ? minutesOf(set) : null;
  const known = riseMin !== null && setMin !== null;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const progress = known ? sunProgress(nowMin, riseMin, setMin) : null;
  const desc = known
    ? tx(progress === null ? 'sun.descNight' : 'sun.descDay', { rise: rise ?? '', set: set ?? '' })
    : tx('sun.descUnknown');
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt variant="label" style={{ flexShrink: 1 }}>{w?.place ? tx('panel.proHeader', { place: w.place }) : tx('panel.proDefault')}</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {name ? (
            <Txt variant="label" color={t.scheme === 'dark' ? t.colors.accent : t.colors.ink} accessibilityLabel={tx('user.label', { name })}>
              {`● ${name}`}
            </Txt>
          ) : null}
          <SettingsButton />
        </View>
      </View>

      <Card kind="clock" style={{ overflow: 'hidden', paddingBottom: 12 }}>
        <DotGrid color={`${t.colors.ink}22`} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flexShrink: 1 }}>
            <Txt
              variant="display"
              size={76}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.5}
              accessibilityLabel={tx('clock.itIs', { time: clockText(now) })}
            >
              {clockText(now)}
            </Txt>
          </View>
          <View style={{ alignItems: 'flex-end', paddingBottom: 6 }} accessible accessibilityLabel={dateLong(now, lang)}>
            <Txt variant="label">{dayShort(monIndex(now), lang)}</Txt>
            <Txt variant="display" size={22}>{dayMonthShort(now, lang)}</Txt>
          </View>
        </View>
        <View style={{ marginTop: 6 }}>
          <SunArc
            progress={progress}
            hideSun={!known}
            line={t.colors.ink}
            sun={t.colors.accent}
            riseText={known ? rise : null}
            setText={known ? set : null}
            labelColor={t.colors.muted}
            description={desc}
          />
        </View>
      </Card>

    </>
  );
}

function ProPanel() {
  const t = useTheme();
  return (
    <>
      <ProHead />
      <RoutineCards />
      <View style={{ flexDirection: 'row', gap: t.space.gap }}>
        <ThermostatCard />
        <View style={{ flex: 1, gap: t.space.gap }}>
          <WeatherCard />
          <AirCard />
        </View>
      </View>
      <LightsCard limit={6} />
      <TasksCard />
      <View style={{ flexDirection: 'row', gap: t.space.gap }}>
        <ShopCard />
        <EventCard />
      </View>
      <AccessGrid />
    </>
  );
}

/** Tableta: tres columnas (reloj, tiempo y aire · termostato, luces y compra · próxima cita, tareas y cole), con los accesos debajo. */
function TabletPanel({ refreshing, onRefresh }: { refreshing: boolean; onRefresh: () => void }) {
  const t = useTheme();
  useEnsure(['tomorrow']);
  const gap = t.space.gap + 4;
  const head = t.family === 'industrial' ? <IndustrialHead /> : t.family === 'pro' ? <ProHead /> : <GreetingHeader />;
  const showAir = t.family === 'hogar' || t.family === 'pro';
  return (
    <Screen wide refreshing={refreshing} onRefresh={onRefresh}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap }}>
        <View style={{ flex: 1.25, gap }}>
          {head}
          <WeatherCard />
          {showAir ? <AirCard /> : null}
        </View>
        <View style={{ flex: 1, gap }}>
          <ThermostatCard />
          <LightsCard limit={6} />
          <ShopCard />
        </View>
        <View style={{ flex: 1.1, gap }}>
          <EventCard />
          <TasksCard />
          <RoutineCards />
          <TomorrowCard />
        </View>
      </View>
      <AccessGrid />
    </Screen>
  );
}

export function PanelScreen() {
  const d = useData();
  const t = useTheme();
  const layout = useLayoutClass();
  const [pulling, setPulling] = useState(false);
  const refreshAll = d.refreshAll;
  const onRefresh = useCallback(() => {
    setPulling(true);
    refreshAll().finally(() => setPulling(false));
  }, [refreshAll]);
  if (layout === 'tablet') return <TabletPanel refreshing={pulling} onRefresh={onRefresh} />;
  return (
    <Screen refreshing={pulling} onRefresh={onRefresh}>
      {t.family === 'industrial' ? <IndustrialPanel /> : t.family === 'hogar' ? <HogarPanel /> : t.family === 'lectura' ? <LecturaPanel /> : <ProPanel />}
    </Screen>
  );
}

