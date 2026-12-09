// Tarjetas del panel. Cada una lee sus datos de useData() y se dibuja según la familia del tema activo.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useData, type Res } from './data';
import {
  airBars,
  airLevel,
  dayLabel,
  dayName,
  dayShort,
  firstRainDay,
  monIndex,
  parseISODate,
  eventTitle,
  taskWhen,
  pendingTasks,
  relativeDay,
  isoDate,
  isoWeek,
  upcomingEvents,
  weatherKind,
  weatherText,
  userLabel,
  type PersonTasks,
} from './format';
import { useI18n } from './i18n/LangContext';
import { CalendarGlyph, Dial, HogarMiniWeather, HogarWeatherScene, Sparkline, UmbrellaGlyph, WeatherGlyph } from './graphics';
import { modeText, stepTarget, tempText, type HomeDevice, type Thermo } from './home';
import { useNow } from './hooks';
import { useNav } from './nav';
import { useTheme } from './ThemeContext';
import { starsOf, type Task } from './api';
import { Avatar, Button, Card, CheckBox, Empty, IconButton, ErrorNote, Loading, rowLine, StepButton, Toggle, Txt, useTone } from './ui';

export type LoadKind = 'weather' | 'air' | 'thermo' | 'lights' | 'tasks' | 'shop' | 'events' | 'scenes' | 'stickers' | 'stars' | 'school' | 'routines' | 'tomorrow' | 'meals' | 'mode';

/** Muestra «cargando», el error con reintento o el contenido, según el estado de la petición. */
export function Body<T>({ res, retry, what, children }: { res: Res<T>; retry: () => void; what: LoadKind; children: (data: T) => ReactNode }) {
  const { t } = useI18n();
  if (res.data !== null) return <>{children(res.data)}</>;
  if (res.error !== null) return <ErrorNote message={t(`load.error.${what}`, { error: res.error })} onRetry={retry} />;
  return <Loading />;
}

// ---- Tiempo exterior y aire ----

function Gauge({ percent }: { percent: number }) {
  const t = useTheme();
  const g = t.gauge;
  const w = Math.max(4, Math.min(100, percent));
  const tone = useTone();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        height: g.height,
        borderRadius: g.radius,
        borderWidth: g.border === 'transparent' ? 0 : t.borders.control,
        borderColor: g.border === 'transparent' ? undefined : tone.ink,
        backgroundColor: g.track,
        overflow: 'hidden',
        flex: 1,
      }}
    >
      <View style={{ width: `${w}%`, height: '100%', backgroundColor: g.fill, borderRadius: g.radius }} />
    </View>
  );
}

/** Los cuatro temas usan tarjetas a pantalla completa en «Lectura fácil»: sin filas de dos columnas ni flex:1. */
const grow = (reading: boolean) => (reading ? undefined : { flex: 1 });

export function WeatherCard() {
  const d = useData();
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const place = d.weather.data?.place ?? '';
  const industrial = t.family === 'industrial';
  const reading = t.family === 'lectura';
  const title = reading
    ? tx('weather.title')
    : industrial
      ? place
        ? tx('weather.outsidePlace', { place })
        : tx('weather.outside')
      : t.family === 'hogar'
        ? place
          ? tx('weather.nowPlace', { place })
          : tx('weather.outsideNow')
        : tx('weather.outside');
  return (
    <Card kind="weather" title={title} meta={reading && place ? place : undefined} style={t.family === 'pro' ? { flex: 1 } : undefined}>
      <Body res={d.weather} retry={d.reloadWeather} what="weather">
        {(w) => {
          const today = w.daily[0];
          const temp = Math.round(w.current.temp);
          const rain = today && today.rain !== null ? today.rain : null;
          const range = today ? `${Math.round(today.min)}° — ${Math.round(today.max)}°` : '';
          const text = weatherText(w.current.code, lang);
          if (reading) {
            const rise = w.sunrise ?? today?.sunrise ?? null;
            const set = w.sunset ?? today?.sunset ?? null;
            const cloud = t.scheme === 'dark' ? '#F0EBDD' : '#FFFDF7';
            return (
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16 }}>
                  <Txt variant="display" size={56} accessibilityLabel={tx('weather.a11yTemp', { temp })}>{`${temp}°`}</Txt>
                  {/* Dibujo decorativo: el texto de al lado dice lo mismo */}
                  <WeatherGlyph kind={weatherKind(w.current.code)} isDay={w.current.isDay} sun={t.scheme === 'dark' ? '#F2B84B' : '#B86E00'} cloud={cloud} detail={t.colors.control} />
                </View>
                <Txt variant="strong">{text}</Txt>
                {today ? <Txt>{tx('weather.minMax', { min: Math.round(today.min), max: Math.round(today.max) })}</Txt> : null}
                {rain !== null ? <Txt>{tx('weather.rainToday', { rain })}</Txt> : null}
                {rise && set ? <Txt>{tx('sun.riseSet', { rise, set })}</Txt> : null}
                <View style={{ marginTop: 8, gap: 6 }}>
                  <Txt variant="label">{tx('air.title')}</Txt>
                  {w.air ? (
                    <>
                      <Txt variant="strong">{`${airLevel(w.air.aqi, lang)} · ${tx('air.index', { aqi: Math.round(w.air.aqi) })}`}</Txt>
                      <View style={{ flexDirection: 'row' }}>
                        <Gauge percent={w.air.aqi} />
                      </View>
                    </>
                  ) : (
                    <Txt sub>{tx('air.none')}</Txt>
                  )}
                </View>
              </View>
            );
          }
          if (industrial) {
            return (
              <View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 }}>
                  <View
                    style={{ flexDirection: 'row', alignItems: 'flex-start' }}
                    accessible
                    accessibilityLabel={tx('weather.a11yTemp', { temp })}
                  >
                    <Txt variant="display" size={80}>
                      {String(temp)}
                    </Txt>
                    <Txt variant="display" size={32} style={{ paddingTop: 6 }}>
                      °C
                    </Txt>
                  </View>
                  <View style={{ alignItems: 'flex-end', flexShrink: 1, gap: 2 }}>
                    <Txt variant="strong" style={{ textTransform: 'uppercase', textAlign: 'right' }}>
                      {text}
                    </Txt>
                    {today ? (
                      <Txt style={{ textTransform: 'uppercase', textAlign: 'right' }}>{tx('weather.minMax', { min: Math.round(today.min), max: Math.round(today.max) })}</Txt>
                    ) : null}
                    {rain !== null ? <Txt style={{ textTransform: 'uppercase', textAlign: 'right' }}>{tx('weather.rainToday', { rain })}</Txt> : null}
                  </View>
                </View>
                <View style={{ marginTop: 14, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <Txt variant="label">{tx('air.label')}</Txt>
                  {w.air ? (
                    <>
                      <View style={{ flexDirection: 'row', flexGrow: 1, minWidth: 80 }}>
                        <Gauge percent={w.air.aqi} />
                      </View>
                      <Txt variant="strong" style={{ flexShrink: 1 }}>{`${Math.round(w.air.aqi)} · ${airLevel(w.air.aqi, lang)}`}</Txt>
                    </>
                  ) : (
                    <Txt sub>{tx('air.none')}</Txt>
                  )}
                </View>
              </View>
            );
          }
          if (t.family === 'hogar') {
            // Escena del tiempo real (dibujo decorativo) + temperatura + previsión con mini dibujos + aviso de paraguas.
            const kind = weatherKind(w.current.code);
            const next = w.daily.slice(1, 5);
            const rainAt = firstRainDay(w.daily);
            const dayOf = (iso: string) => monIndex(parseISODate(iso));
            const umbrella =
              rainAt === null
                ? null
                : rainAt === 0
                  ? tx('weather.umbrellaToday')
                  : rainAt === 1
                    ? tx('weather.umbrellaTomorrow')
                    : tx('weather.umbrellaDay', { day: lang === 'en' ? dayName(dayOf(w.daily[rainAt].date), lang) : dayName(dayOf(w.daily[rainAt].date), lang).toLowerCase() });
            // Etiqueta única con todo el contenido en texto (los dibujos no se leen)
            const spoken = [
              `${tx('weather.a11yTemp', { temp })}, ${text}`,
              today ? tx('weather.minMax', { min: Math.round(today.min), max: Math.round(today.max) }) : '',
              rain !== null ? tx('weather.rainToday', { rain }) : '',
              next.length > 0 ? `${tx('weather.a11yForecast')}: ` + next.map((x) => tx('weather.a11yDay', { day: dayName(dayOf(x.date), lang), text: weatherText(x.code, lang), max: Math.round(x.max) })).join('. ') : '',
              umbrella ?? '',
            ]
              .filter((x) => x.length > 0)
              .join('. ');
            return (
              <View accessible accessibilityLabel={spoken} style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <HogarWeatherScene kind={kind} isDay={w.current.isDay} />
                  <View style={{ flexShrink: 1, flexGrow: 1, minWidth: 130 }}>
                    <Txt variant="display" size={64}>{`${temp}°`}</Txt>
                    <Txt variant="strong" color={t.cards.weather.ink}>{text}</Txt>
                    {today ? <Txt variant="label" color={t.cards.weather.ink}>{tx('weather.minMaxLower', { min: Math.round(today.min), max: Math.round(today.max) })}</Txt> : null}
                    {rain !== null ? (
                      <View style={{ alignSelf: 'flex-start', marginTop: 4, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: t.pill }}>
                        <Txt variant="label" color={t.cards.weather.ink}>{tx('weather.rainToday', { rain })}</Txt>
                      </View>
                    ) : null}
                  </View>
                </View>
                {next.length > 0 ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {next.map((x) => (
                      <View
                        key={x.date}
                        style={{
                          flex: 1,
                          alignItems: 'center',
                          gap: 2,
                          paddingVertical: 6,
                          borderRadius: 18,
                          borderWidth: 2.5,
                          borderColor: t.cards.weather.ink,
                          backgroundColor: '#FFFFFF8C',
                        }}
                      >
                        <Txt variant="label" color={t.cards.weather.ink} numberOfLines={1}>{dayShort(dayOf(x.date), lang)}</Txt>
                        <HogarMiniWeather kind={weatherKind(x.code)} />
                        <Txt variant="strong" size={16} color={t.cards.weather.ink}>{`${Math.round(x.max)}°`}</Txt>
                      </View>
                    ))}
                  </View>
                ) : null}
                {umbrella ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 18,
                      borderWidth: 2.5,
                      borderColor: t.cards.weather.ink,
                      backgroundColor: '#FFFFFF',
                    }}
                  >
                    <UmbrellaGlyph size={36} />
                    <Txt variant="strong" color={t.cards.weather.ink} style={{ flexShrink: 1 }}>{umbrella}</Txt>
                  </View>
                ) : null}
              </View>
            );
          }
          // pro
          return (
            <View>
              <Txt variant="display" size={44} style={{ marginTop: 2 }}>{`${temp}°`}</Txt>
              <Sparkline values={w.daily.map((x) => x.max)} color={t.colors.ink} />
              <Txt variant="label" style={{ marginTop: 2 }}>{`${text}${range ? ` · ${range}` : ''}${rain !== null ? ` · ${tx('weather.rainLower', { rain })}` : ''}`}</Txt>
            </View>
          );
        }}
      </Body>
    </Card>
  );
}

/** Calidad del aire como tarjeta propia (en «Industrial» y «Lectura fácil» va dentro de la del tiempo). */
export function AirCard() {
  const d = useData();
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const hogar = t.family === 'hogar';
  return (
    <Card kind="air" title={hogar ? tx('air.titleHogar') : tx('air.titlePro')} style={{ flex: 1 }}>
      <Body res={d.weather} retry={d.reloadWeather} what="air">
        {(w) => {
          if (!w.air) return <Empty text={tx('air.none')} />;
          const aqi = Math.round(w.air.aqi);
          const level = airLevel(w.air.aqi, lang);
          if (hogar) {
            return (
              <View>
                <Txt variant="display" size={36}>{level}</Txt>
                <View style={{ marginTop: 8, flexDirection: 'row' }}>
                  <Gauge percent={aqi} />
                </View>
                <Txt variant="label" style={{ marginTop: 6 }}>{tx('air.index', { aqi })}</Txt>
              </View>
            );
          }
          const lit = airBars(aqi);
          return (
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                <Txt variant="display" size={36}>{String(aqi)}</Txt>
                <Txt variant="label" color={t.scheme === 'dark' ? t.colors.accent : t.colors.ink}>
                  {level}
                </Txt>
              </View>
              <View style={{ flexDirection: 'row', gap: 3, marginTop: 8 }} accessible={false} importantForAccessibility="no-hide-descendants">
                {[0, 1, 2, 3, 4].map((i) => (
                  <View
                    key={i}
                    style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < lit ? t.gauge.fill : t.gauge.track }}
                  />
                ))}
              </View>
            </View>
          );
        }}
      </Body>
    </Card>
  );
}

// ---- Termostato ----

function useThermoControl() {
  const d = useData();
  const th = d.thermo;
  const [pending, setPending] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const send = useRef(d.setThermoTarget);
  send.current = d.setThermoTarget;

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  // Varias pulsaciones seguidas se envían juntas, 0,6 s después de la última
  const bump = (dir: 1 | -1): void => {
    if (!th) return;
    const base: Thermo = pending === null ? th : { ...th, target: pending };
    const next = stepTarget(base, dir);
    if (next === base.target) return;
    setPending(next);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      send.current(next).finally(() => setPending(null));
    }, 600);
  };

  const shown = pending !== null ? pending : th ? th.target : null;
  return { d, th, shown, bump };
}

const nice = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(1));

export function ThermostatCard() {
  const { d, th, shown, bump } = useThermoControl();
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const industrial = t.family === 'industrial';
  const hogar = t.family === 'hogar';
  const reading = t.family === 'lectura';
  return (
    <Card
      kind="thermo"
      title={hogar || reading ? tx('thermo.titleHogar') : tx('thermo.title')}
      style={t.family === 'pro' ? { width: 184 } : undefined}
    >
      <Body res={d.home} retry={d.reloadHome} what="thermo">
        {() => {
          if (!th || shown === null) return <Empty text={tx('thermo.none')} />;
          const ready = th.canSet && th.online;
          const atMax = shown >= th.max;
          const atMin = shown <= th.min;
          const sub = !th.online
            ? tx('common.offline')
            : th.power === false
              ? tx('thermo.off')
              : th.mode
                ? tx('thermo.mode', { mode: modeText(th.mode, lang) })
                : '';
          const cur = th.current;
          const up = (
            <StepButton glyph="+" primary disabled={!ready || atMax} onPress={() => bump(1)} accessibilityLabel={tx('thermo.up', { value: nice(shown) })} />
          );
          const down = (
            <StepButton glyph="−" disabled={!ready || atMin} onPress={() => bump(-1)} accessibilityLabel={tx('thermo.down', { value: nice(shown) })} />
          );
          const nowText = cur !== null ? tx('thermo.now', { temp: tempText(cur) }) : tx('thermo.nowNone');
          if (reading) {
            return (
              <View style={{ gap: 8 }}>
                <Txt variant="label">{tx('thermo.target')}</Txt>
                <Txt variant="display" size={56} accessibilityLabel={tx('thermo.a11yTarget', { value: nice(shown) })}>{`${nice(shown)}°`}</Txt>
                <Txt>{cur !== null ? tx('thermo.nowHere', { temp: nice(cur) }) : tx('thermo.noReading')}</Txt>
                {sub ? <Txt variant="strong">{sub}</Txt> : null}
                {/* Botones con texto además del signo: no hace falta adivinar qué hace cada uno */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    {down}
                    <Txt variant="strong" accessible={false}>{tx('btn.lower')}</Txt>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    {up}
                    <Txt variant="strong" accessible={false}>{tx('btn.raise')}</Txt>
                  </View>
                </View>
              </View>
            );
          }
          if (industrial) {
            return (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <View style={{ flexShrink: 1 }}>
                  <Txt variant="label">{nowText}</Txt>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start' }} accessible accessibilityLabel={tx('thermo.a11yTarget', { value: nice(shown) })}>
                    <Txt variant="display" size={72}>{tempText(shown)}</Txt>
                    <Txt variant="display" size={28} style={{ paddingTop: 4 }}>°C</Txt>
                  </View>
                  <Txt variant="label" style={{ marginTop: 4 }}>{sub ? tx('thermo.targetSub', { sub }) : tx('thermo.target')}</Txt>
                </View>
                <View style={{ gap: 8 }}>
                  {up}
                  {down}
                </View>
              </View>
            );
          }
          if (hogar) {
            return (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <View style={{ flexShrink: 1 }}>
                  <Txt variant="display" size={56} accessibilityLabel={tx('thermo.a11yTarget', { value: nice(shown) })}>{`${nice(shown)}°`}</Txt>
                  <Txt variant="label" color={t.cards.thermo.ink}>
                    {`${cur !== null ? tx('thermo.nowHere', { temp: nice(cur) }) : tx('thermo.noReading')}${sub ? ` · ${sub.toLowerCase()}` : ''}`}
                  </Txt>
                </View>
                <View style={{ gap: 8 }}>
                  {up}
                  {down}
                </View>
              </View>
            );
          }
          const frac = th.max > th.min ? (shown - th.min) / (th.max - th.min) : 0.5;
          return (
            <View style={{ alignItems: 'center', gap: 6 }}>
              {/* El arco es decorativo: su alternativa textual es el valor de la consigna y el rango, que se leen en una sola frase */}
              <Dial
                fraction={frac}
                track={t.gauge.track}
                fill={t.colors.accent}
                description={tx('thermo.dialA11y', { value: nice(shown), min: nice(th.min), max: nice(th.max), now: nowText })}
              >
                <View style={{ alignItems: 'center', marginTop: 8 }}>
                  <Txt variant="display" size={40}>{tempText(shown)}</Txt>
                  <Txt variant="label">{nowText}</Txt>
                </View>
              </Dial>
              {sub ? <Txt variant="label">{sub}</Txt> : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {down}
                {up}
              </View>
            </View>
          );
        }}
      </Body>
    </Card>
  );
}

// ---- Luces ----

function LightRow({ light, index }: { light: HomeDevice; index: number }) {
  const d = useData();
  const t = useTheme();
  const { t: tx } = useI18n();
  const reading = t.family === 'lectura';
  const on = light.on === true;
  const note = !light.online ? tx('common.offline') : light.on === null ? tx('common.unknownState') : '';
  return (
    <Pressable
      onPress={() => {
        d.toggleLight(light.id);
      }}
      disabled={!light.online}
      accessibilityRole="switch"
      accessibilityLabel={light.name}
      accessibilityHint={note || undefined}
      accessibilityState={{ checked: on, disabled: !light.online }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          minHeight: t.touch,
          paddingVertical: t.family === 'hogar' || reading ? 8 : 10,
          // Apagado por falta de conexión: se atenúa lo justo para que el texto siga leyéndose (>= 4,5:1)
          opacity: light.online ? 1 : reading ? 1 : 0.75,
        },
        rowLine(t, index),
      ]}
    >
      <View style={{ flexShrink: 1 }}>
        <Txt>{light.name}</Txt>
        {note ? <Txt variant="label">{note}</Txt> : null}
      </View>
      <Toggle on={on} labels={{ on: tx('toggle.lightOn'), off: tx('toggle.lightOff') }} />
    </Pressable>
  );
}

function LightTile({ light }: { light: HomeDevice }) {
  const d = useData();
  const t = useTheme();
  const { t: tx } = useI18n();
  const k = t.tile;
  const on = light.on === true;
  const note = !light.online ? tx('common.offline') : light.on === null ? tx('common.unknownState') : '';
  // «Hogar alegre»: el estado también se dice con palabras (no solo con el color de la casilla)
  const stateWord = t.family === 'hogar' && !note ? tx(on ? 'toggle.on' : 'toggle.off') : '';
  return (
    <Pressable
      onPress={() => {
        d.toggleLight(light.id);
      }}
      disabled={!light.online}
      accessibilityRole="switch"
      accessibilityLabel={light.name}
      accessibilityHint={note || undefined}
      accessibilityState={{ checked: on, disabled: !light.online }}
      style={({ pressed }) => ({
        width: '48.5%',
        minHeight: 84,
        borderRadius: t.radii.tile,
        borderWidth: Math.max(t.borders.control, 2),
        borderColor: on ? k.onBorder : k.offBorder,
        backgroundColor: on ? k.onBg : k.offBg,
        padding: 12,
        justifyContent: 'space-between',
        gap: 18,
        opacity: !light.online ? 0.75 : pressed ? 0.85 : 1,
      })}
    >
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{ width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? k.ring : 'transparent' }}
      >
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: on ? k.dotOn : k.dotOff }} />
      </View>
      <View>
        <Txt numberOfLines={2} color={on ? k.onInk : k.offInk}>
          {light.name}
        </Txt>
        {note || stateWord ? <Txt variant="label" color={on ? k.onInk : k.offInk}>{note || stateWord}</Txt> : null}
      </View>
    </Pressable>
  );
}

export function LightsList({ items }: { items: HomeDevice[] }) {
  const t = useTheme();
  if (t.family === 'pro' || t.family === 'hogar') {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }}>
        {items.map((l) => (
          <LightTile key={l.id} light={l} />
        ))}
      </View>
    );
  }
  return (
    <View>
      {items.map((l, i) => (
        <LightRow key={l.id} light={l} index={i} />
      ))}
    </View>
  );
}

export function lightsOnCount(items: HomeDevice[]): number {
  return items.filter((l) => l.on === true).length;
}

export function LightsCard({ limit }: { limit?: number }) {
  const d = useData();
  const t = useTheme();
  const { t: tx } = useI18n();
  const nav = useNav();
  const lights = d.lights;
  const shown = limit !== undefined ? lights.slice(0, limit) : lights;
  const on = lightsOnCount(lights);
  const meta = d.home.data !== null && lights.length > 0 ? (t.family === 'industrial' ? tx('lights.count', { on, total: lights.length }) : tx('lights.countOn', { on, total: lights.length })) : undefined;
  return (
    <Card kind="lights" title={tx('lights.title')} heading meta={meta}>
      <Body res={d.home} retry={d.reloadHome} what="lights">
        {() =>
          lights.length === 0 ? (
            <Empty text={tx('lights.empty')} />
          ) : (
            <View style={{ gap: 8 }}>
              <LightsList items={shown} />
              {limit !== undefined && lights.length > limit ? (
                <Button icon="bulb" label={tx('btn.seeLights', { n: lights.length })} variant="secondary" onPress={() => nav.go('lights')} />
              ) : null}
            </View>
          )
        }
      </Body>
    </Card>
  );
}

// ---- Tareas ----

export function TaskRow({
  task,
  index,
  showWho,
  onToggle,
  onDelete,
  onLongPress,
  onApprove,
}: {
  task: Task;
  index: number;
  showWho: boolean;
  onToggle: () => void;
  onDelete?: () => void;
  onLongPress?: () => void;
  /** Si se indica, una tarea hecha con estrellas y sin aprobar muestra el botón «Aprobar». */
  onApprove?: () => void;
}) {
  const t = useTheme();
  const { t: tx, plural, lang } = useI18n();
  const stars = starsOf(task);
  const approved = Boolean(task.approvedAt);
  // «★ 3» siempre lleva el estado en palabras (pendiente de hacer, de aprobar o aprobada): no depende del color
  const starsText =
    stars === 0
      ? ''
      : approved
        ? task.approvedBy
          ? tx('stars.lineApprovedBy', { n: stars, by: userLabel(task.approvedBy) })
          : tx('stars.lineApproved', { n: stars })
        : task.done
          ? tx('stars.lineToApprove', { n: stars })
          : tx('stars.lineOpen', { n: stars });
  const starsA11y = stars === 0 ? '' : approved ? `${plural('stars.count_n', stars)}, ${tx('stars.approvedWord')}` : plural('stars.count_n', stars);
  const pro = t.family === 'pro';
  const reading = t.family === 'lectura';
  const day = task.date ? taskWhen(task, lang) : pro && task.day !== null ? dayShort(task.day, lang) : dayLabel(task.day, lang);
  const sub = showWho ? `${task.who} · ${day}` : day;
  const lead = t.family !== 'industrial' && !reading;
  const canApprove = onApprove !== undefined && task.done && stars > 0 && !approved;
  return (
    <View style={rowLine(t, index)}>
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Pressable
        onPress={onToggle}
        onLongPress={onLongPress}
        accessibilityRole="checkbox"
        accessibilityLabel={`${tx('tasks.rowLabel', { text: task.text, who: task.who, when: taskWhen(task, lang) })}${starsA11y ? `, ${starsA11y}` : ''}`}
        accessibilityHint={onLongPress ? tx('tasks.rowHint') : undefined}
        accessibilityState={{ checked: task.done }}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 52,
          paddingVertical: t.family === 'hogar' || reading ? 8 : 10,
        }}
      >
        {reading ? <CheckBox checked={task.done} /> : null}
        {lead ? <Avatar name={task.who} size={pro ? 30 : 40} /> : null}
        {/* Hecha = casilla marcada + tachado (+ la palabra «Hecha» en Lectura fácil); nunca solo menos opacidad */}
        <View style={{ flex: 1, opacity: task.done && !reading ? 0.8 : 1 }}>
          <Txt
            variant={t.family === 'industrial' ? 'label' : 'body'}
            sub={t.family === 'industrial'}
            style={t.family === 'industrial' ? null : { textDecorationLine: task.done && !reading ? 'line-through' : 'none' }}
          >
            {t.family === 'industrial' ? sub : task.text}
          </Txt>
          {t.family === 'industrial' ? (
            <Txt style={{ textDecorationLine: task.done ? 'line-through' : 'none' }}>{task.text}</Txt>
          ) : (
            <Txt variant="label">{reading && task.done ? `${sub} · ${tx('tasks.doneWord')}` : sub}</Txt>
          )}
          {starsText ? (
            <Txt variant="label" accessible={false}>
              {starsText}
            </Txt>
          ) : null}
        </View>
        {reading ? null : <CheckBox checked={task.done} />}
      </Pressable>
      {onDelete && task.done ? (
        <IconButton bare icon="trash" label={tx('btn.delete')} accessibilityLabel={tx('tasks.deleteLabel', { text: task.text })} onPress={onDelete} />
      ) : null}
    </View>
    {canApprove ? (
      <View style={{ paddingBottom: 10, alignItems: 'flex-start' }}>
        <Button
          icon="approve"
          label={tx('btn.approve')}
          variant="secondary"
          onPress={onApprove}
          accessibilityHint={tx('stars.approveHint', { who: task.who, n: stars })}
        />
      </View>
    ) : null}
    </View>
  );
}

export function TasksCard({ limit = 5 }: { limit?: number }) {
  const d = useData();
  const t = useTheme();
  const { t: tx } = useI18n();
  const nav = useNav();
  const now = useNow(60000);
  const title =
    t.family === 'hogar'
      ? tx('tasks.titleHogar')
      : t.family === 'pro'
        ? tx('tasks.titlePro', { week: isoWeek(now) })
        : t.family === 'lectura'
          ? tx('tasks.title')
          : tx('tasks.titleIndustrial');
  return (
    <Card kind="tasks" title={title} heading>
      <Body res={d.tasks} retry={d.reloadTasks} what="tasks">
        {(tasks) => {
          const pending = pendingTasks(tasks);
          if (pending.length === 0)
            return (
              <View style={{ gap: 8 }}>
                <Empty text={tasks.length === 0 ? tx('tasks.empty') : tx('tasks.emptyAllDone')} />
                {/* Estado vacío útil: a un toque del formulario para apuntar la primera */}
                <Button icon="plus" label={tx('btn.addTask')} variant="secondary" onPress={() => nav.go('tasks')} />
              </View>
            );
          return (
            <View style={{ gap: 8 }}>
              <View>
                {pending.slice(0, limit).map((task, i) => (
                  <TaskRow key={task.id} task={task} index={i} showWho onToggle={() => void d.toggleTask(task.id)} />
                ))}
              </View>
              <Button
                icon="check"
                label={pending.length > limit ? tx('btn.seePending', { n: pending.length }) : tx('btn.openTasks')}
                variant="secondary"
                onPress={() => nav.go('tasks')}
              />
            </View>
          );
        }}
      </Body>
    </Card>
  );
}

/** Cabecera de un grupo de tareas de una persona (pantalla Tareas). */
export function PersonHeader({ group }: { group: PersonTasks }) {
  const t = useTheme();
  const { plural } = useI18n();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 4 }} accessibilityRole="header">
      <Avatar name={group.who} size={t.family === 'pro' ? 30 : 36} />
      <Txt variant="display" size={22} style={{ flexShrink: 1 }}>
        {group.who}
      </Txt>
      <Txt variant="label">{plural('tasks.pending_n', group.pending)}</Txt>
    </View>
  );
}

// ---- Compra ----

export function ShopCard() {
  const d = useData();
  const t = useTheme();
  const { t: tx, plural } = useI18n();
  const nav = useNav();
  const hogar = t.family === 'hogar';
  const reading = t.family === 'lectura';
  const title = hogar ? tx('shop.titleHogar') : t.family === 'pro' ? tx('shop.titlePro') : tx('shop.title');
  return (
    <Card
      kind="shop"
      title={title}
      style={grow(reading)}
      onPress={() => nav.go('shop')}
      accessibilityLabel={tx('shop.cardA11y')}
    >
      <Body res={d.shop} retry={d.reloadShop} what="shop">
        {(items) => {
          const low = items.filter((x) => x.low);
          const n = low.length;
          const names = low.map((x) => x.name);
          const list =
            n === 0
              ? tx('shop.nothing')
              : n <= 2
                ? names.length === 2
                  ? tx('shop.listTwo', { a: names[0], b: names[1] })
                  : names[0]
                : tx('shop.listMore', { a: names[0], b: names[1], n: n - 2 });
          if (hogar || reading) {
            return (
              <View style={{ gap: 6 }}>
                <Txt variant="display" size={reading ? 32 : 36}>{n === 0 ? tx('shop.none') : plural('shop.things_n', n)}</Txt>
                <Txt variant="label" color={t.cards.shop.ink}>
                  {list}
                </Txt>
                {reading ? <Txt variant="label">{tx('shop.sendsAt')}</Txt> : null}
              </View>
            );
          }
          if (t.family === 'industrial') {
            return (
              <View>
                <Txt variant="display" size={54}>{String(n)}</Txt>
                <Txt variant="label" style={{ marginTop: 4 }}>
                  {tx('shop.sendsAt')}
                </Txt>
              </View>
            );
          }
          return (
            <View>
              <Txt variant="display" size={40} style={{ marginTop: 6 }}>{String(n)}</Txt>
              <Txt variant="label" style={{ marginTop: 4 }}>
                {n === 0 ? tx('shop.nothingPending') : plural('shop.productWord_n', n)}
              </Txt>
            </View>
          );
        }}
      </Body>
    </Card>
  );
}

// ---- Próxima cita ----

export function EventCard() {
  const d = useData();
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const nav = useNav();
  const now = useNow(60000);
  const today = isoDate(now);
  const next = upcomingEvents(d.events.data ?? [], now)[0];
  const industrial = t.family === 'industrial';
  const reading = t.family === 'lectura';
  return (
    <Card
      kind="event"
      title={industrial ? (next ? relativeDay(next.date, today, lang) : tx('event.nextTitle')) : reading ? tx('event.nextTitle') : undefined}
      style={t.family === 'hogar' || reading ? undefined : { flex: 1.3 }}
      onPress={nav.openEvents}
      accessibilityLabel={tx('event.cardA11y')}
    >
      <Body res={d.events} retry={d.reloadEvents} what="events">
        {() => {
          const when = next ? relativeDay(next.date, today, lang) : '';
          if (t.family === 'hogar') {
            return (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View
                  accessible={false}
                  importantForAccessibility="no-hide-descendants"
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 18,
                    backgroundColor: t.scheme === 'dark' ? '#2E5C9C' : '#8CCBFF',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CalendarGlyph color={t.cards.event.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  {next ? (
                    <>
                      <Txt variant="label">{next.time ? tx('event.atTime', { when, time: next.time }) : tx('event.allDayWhen', { when })}</Txt>
                      <Txt variant="display" size={22}>{eventTitle(next, lang)}</Txt>
                    </>
                  ) : (
                    <>
                      <Txt variant="label">{tx('event.nextTitle')}</Txt>
                      <Txt variant="display" size={22}>{tx('event.noneNext')}</Txt>
                    </>
                  )}
                </View>
              </View>
            );
          }
          if (!next) {
            return (
              <View>
                <Txt variant="display" size={industrial ? 34 : 26}>{tx('event.none')}</Txt>
                <Txt style={{ marginTop: 6 }}>{tx('event.tapToAdd')}</Txt>
              </View>
            );
          }
          return (
            <View>
              {industrial ? null : <Txt variant={reading ? 'strong' : 'label'}>{when}</Txt>}
              {next.time ? (
                <Txt variant="display" size={reading ? 36 : industrial ? 44 : 30} style={{ marginTop: 4 }}>{next.time}</Txt>
              ) : (
                <Txt variant="display" size={reading ? 30 : industrial ? 30 : 24} style={{ marginTop: 4 }}>{tx('common.allDay')}</Txt>
              )}
              <Txt style={{ marginTop: 6 }}>{eventTitle(next, lang)}</Txt>
            </View>
          );
        }}
      </Body>
    </Card>
  );
}
