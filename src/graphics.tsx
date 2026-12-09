// Dibujos con react-native-svg: dial del termostato, arco del sol, icono del tiempo, curva y fondo de puntos.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, Pattern, Polyline, Rect } from 'react-native-svg';
import type { WeatherKind } from './format';
import { Txt } from './ui';

// ---- Dial (270 grados) ----

function polar(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
  const a = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** Arco que va de from a to (grados, en sentido horario; 0 = derecha). */
export function arcPath(cx: number, cy: number, r: number, from: number, to: number): string {
  const s = polar(cx, cy, r, from);
  const e = polar(cx, cy, r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M${s.x.toFixed(2)} ${s.y.toFixed(2)} A${r} ${r} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

const DIAL_START = 135;
const DIAL_SWEEP = 270;

export function Dial({
  size = 150,
  fraction,
  track,
  fill,
  description,
  children,
}: {
  size?: number;
  /** 0 a 1: cuánto del arco se rellena. */
  fraction: number;
  track: string;
  fill: string;
  /** Alternativa textual del dial (consigna, rango y temperatura actual): el arco solo es un dibujo. */
  description: string;
  children?: ReactNode;
}) {
  const f = Math.min(1, Math.max(0, fraction));
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={description}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} viewBox="0 0 150 150" style={StyleSheet.absoluteFill}>
        <Path d={arcPath(75, 75, 62, DIAL_START, DIAL_START + DIAL_SWEEP)} stroke={track} strokeWidth={8} strokeLinecap="round" fill="none" />
        {f > 0.003 ? (
          <Path
            d={arcPath(75, 75, 62, DIAL_START, DIAL_START + DIAL_SWEEP * f)}
            stroke={fill}
            strokeWidth={8}
            strokeLinecap="round"
            fill="none"
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

// ---- Arco del sol ----

const SUN_P0 = { x: 22, y: 100 };
const SUN_C = { x: 148, y: -50 };
const SUN_P2 = { x: 274, y: 100 };
const SUN_NIGHT = { x: 318, y: 136 };

function onDayArc(t: number): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * SUN_P0.x + 2 * u * t * SUN_C.x + t * t * SUN_P2.x,
    y: u * u * SUN_P0.y + 2 * u * t * SUN_C.y + t * t * SUN_P2.y,
  };
}

export function minutesOf(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Posición del sol entre amanecer y atardecer (0 a 1), o null si es de noche. */
export function sunProgress(nowMin: number, riseMin: number, setMin: number): number | null {
  if (setMin <= riseMin || nowMin < riseMin || nowMin > setMin) return null;
  return (nowMin - riseMin) / (setMin - riseMin);
}

export function SunArc({
  progress,
  hideSun = false,
  line,
  sun,
  riseText,
  setText,
  labelColor,
  description,
}: {
  /** null = de noche. */
  progress: number | null;
  /** Sin horas de amanecer y atardecer no se dibuja el sol. */
  hideSun?: boolean;
  line: string;
  sun: string;
  riseText: string | null;
  setText: string | null;
  labelColor: string;
  description: string;
}) {
  const pos = progress === null ? SUN_NIGHT : onDayArc(progress);
  return (
    <View
      style={{ width: '100%', aspectRatio: 358 / 150 }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={description}
    >
      <Svg width="100%" height="100%" viewBox="0 0 358 150">
        <Line x1={0} y1={100} x2={358} y2={100} stroke={line} strokeOpacity={0.25} strokeDasharray={[2, 4]} />
        <Path d="M22 100 Q148 -50 274 100" stroke={line} strokeWidth={1.6} fill="none" />
        <Path d="M274 100 Q320 190 350 140" stroke={line} strokeOpacity={0.4} strokeDasharray={[3, 5]} fill="none" />
        {hideSun ? null : (
          <>
            <Circle cx={pos.x} cy={pos.y} r={7} fill={sun} />
            <Circle cx={pos.x} cy={pos.y} r={13} stroke={sun} strokeOpacity={0.35} fill="none" />
          </>
        )}
      </Svg>
      {riseText ? <SunLabel left="6.1%" text={riseText} color={labelColor} /> : null}
      {setText ? <SunLabel left="69.8%" text={setText} color={labelColor} /> : null}
    </View>
  );
}

function SunLabel({ left, text, color }: { left: `${number}%`; text: string; color: string }) {
  return (
    <View style={{ position: 'absolute', left, top: '71%' }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Txt variant="label" color={color}>
        {text}
      </Txt>
    </View>
  );
}

// ---- Curva pequeña ----

export function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <View style={{ height: 28 }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(24 - ((v - min) / span) * 20).toFixed(1)}`)
    .join(' ');
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: 28 }}>
      <Svg width="100%" height={28} viewBox="0 0 100 28" preserveAspectRatio="none">
        <Polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} />
      </Svg>
    </View>
  );
}

// ---- Fondo de puntos (tarjeta del reloj en «Pro») ----

export function DotGrid({ color }: { color: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="dots" x={0} y={0} width={14} height={14} patternUnits="userSpaceOnUse">
          <Circle cx={0.5} cy={0.5} r={0.7} fill={color} />
        </Pattern>
      </Defs>
      <Rect x={0} y={0} width="100%" height="100%" fill="url(#dots)" />
    </Svg>
  );
}

// ---- Iconos del tiempo («Hogar alegre») ----

const CLOUD = 'M26 58h38a13 13 0 0 0 0-26 18 18 0 0 0-34 4A11 11 0 0 0 26 58z';

export function WeatherGlyph({
  kind,
  isDay,
  sun,
  cloud,
  detail,
}: {
  kind: WeatherKind;
  isDay: boolean;
  sun: string;
  cloud: string;
  detail: string;
}) {
  const body = isDay ? sun : '#E8E4D0';
  const showSun = kind === 'clear' || kind === 'partly';
  const showCloud = kind !== 'clear';
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={86} height={70} viewBox="0 0 86 70">
        {showSun ? <Circle cx={kind === 'clear' ? 43 : 30} cy={kind === 'clear' ? 33 : 26} r={kind === 'clear' ? 20 : 16} fill={body} /> : null}
        {showCloud ? <Path d={CLOUD} fill={cloud} /> : null}
        {kind === 'rain' ? <Path d="M31 62l-3 6M45 62l-3 6M59 62l-3 6" stroke={detail} strokeWidth={3} strokeLinecap="round" /> : null}
        {kind === 'snow' ? (
          <>
            <Circle cx={31} cy={64} r={2.5} fill={detail} />
            <Circle cx={45} cy={66} r={2.5} fill={detail} />
            <Circle cx={59} cy={64} r={2.5} fill={detail} />
          </>
        ) : null}
        {kind === 'storm' ? <Path d="M47 46l-8 12h7l-4 11 11-15h-7z" fill={sun} /> : null}
        {kind === 'fog' ? <Path d="M24 64h42M32 69h30" stroke={detail} strokeWidth={3} strokeLinecap="round" /> : null}
      </Svg>
    </View>
  );
}

export function CalendarGlyph({ color }: { color: string }) {
  return (
    <Svg width={28} height={28} viewBox="0 0 28 28">
      <Rect x={4} y={6} width={20} height={18} rx={5} fill="none" stroke={color} strokeWidth={3} />
      <Path d="M9 3v6M19 3v6" stroke={color} strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
}

// ---- «Hogar alegre»: dibujos del tiempo (originales, decorativos) ----
// Colores propios de la ilustración (no son de interfaz): el texto y los datos van aparte, con la tinta del tema.

const SUN_FILL = '#FFD21F';
const SUN_EDGE = '#E69500';
const SUN_RAY = '#FFB800';
const FACE = '#5A3200';
const CLOUD_EDGE = '#1F5F8B';
const STORM_CLOUD = '#7B7FA6';
const CLOUD_PATH = 'M24 56a18 18 0 0 1-2-35.9A24 24 0 0 1 68 14a20 20 0 0 1 10 38.6V56Z';

function At({ x, y, s, children }: { x: number; y: number; s: number; children: ReactNode }) {
  return <G transform={`translate(${x} ${y}) scale(${s})`}>{children}</G>;
}

/** Sol de 100x100: rayos redondeados, cara sonriente con mejillas si face. */
function Sun({ face }: { face: boolean }) {
  const rays = Array.from({ length: 10 }, (_, i) => {
    const a = (i * 36 * Math.PI) / 180;
    return { x1: 50 + 34 * Math.sin(a), y1: 50 - 34 * Math.cos(a), x2: 50 + 46 * Math.sin(a), y2: 50 - 46 * Math.cos(a) };
  });
  return (
    <>
      {rays.map((r, i) => (
        <Line key={i} x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke={SUN_RAY} strokeWidth={8} strokeLinecap="round" />
      ))}
      <Circle cx={50} cy={50} r={27} fill={SUN_FILL} stroke={SUN_EDGE} strokeWidth={3} />
      {face ? (
        <>
          <Circle cx={42} cy={46} r={3.2} fill={FACE} />
          <Circle cx={58} cy={46} r={3.2} fill={FACE} />
          <Path d="M40 56Q50 66 60 56" fill="none" stroke={FACE} strokeWidth={3.5} strokeLinecap="round" />
          <Circle cx={35} cy={55} r={4} fill="#FF8FA3" opacity={0.7} />
          <Circle cx={65} cy={55} r={4} fill="#FF8FA3" opacity={0.7} />
        </>
      ) : null}
    </>
  );
}

/** Nube de 100x62 (blanca con borde, o la oscura de la tormenta). */
function CloudShape({ fill = '#FFFFFF', edge = CLOUD_EDGE }: { fill?: string; edge?: string }) {
  return <Path d={CLOUD_PATH} fill={fill} stroke={edge} strokeWidth={3} strokeLinejoin="round" />;
}

/** Cuatro gotas en 100x30. */
function Drops({ y = 0 }: { y?: number }) {
  return (
    <>
      {[16, 38, 62, 84].map((x, i) => {
        const dy = y + (i % 2) * 8;
        return <Path key={x} d={`M${x} ${dy}q-7 11 0 17q7-6 0-17Z`} fill="#3B9CFF" stroke="#1B5FB5" strokeWidth={1.5} strokeLinejoin="round" />;
      })}
    </>
  );
}

function Flakes() {
  return (
    <>
      {[[22, 4], [46, 14], [70, 4]].map(([x, y]) => (
        <G key={x}>
          <Path d={`M${x} ${y - 6}v12M${x - 5.2} ${y - 3}l10.4 6M${x - 5.2} ${y + 3}l10.4 -6`} stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" />
          <Path d={`M${x} ${y - 6}v12M${x - 5.2} ${y - 3}l10.4 6M${x - 5.2} ${y + 3}l10.4 -6`} stroke={CLOUD_EDGE} strokeWidth={1} strokeLinecap="round" />
        </G>
      ))}
    </>
  );
}

/** Luna creciente con estrellas para la noche. */
function Moon() {
  return (
    <>
      <Path d="M62 14A36 36 0 1 0 86 66 30 30 0 0 1 62 14Z" fill="#FFF3B0" stroke="#C9A800" strokeWidth={3} strokeLinejoin="round" />
      <Circle cx={36} cy={52} r={2.6} fill="#C9A800" opacity={0.6} />
      <Circle cx={46} cy={66} r={3.6} fill="#C9A800" opacity={0.5} />
      {[[78, 24, 6], [90, 44, 4], [70, 8, 4]].map(([x, y, r]) => (
        <Path key={x} d={`M${x} ${y - r}L${x + r * 0.3} ${y - r * 0.3}L${x + r} ${y}L${x + r * 0.3} ${y + r * 0.3}L${x} ${y + r}L${x - r * 0.3} ${y + r * 0.3}L${x - r} ${y}L${x - r * 0.3} ${y - r * 0.3}Z`} fill="#FFFFFF" stroke="#C9A800" strokeWidth={1.2} strokeLinejoin="round" />
      ))}
    </>
  );
}

/**
 * Escena grande del tiempo para la tarjeta de «Hogar alegre» (viewBox 140 x 120). Decorativa: el texto del tiempo va aparte.
 * kind y isDay salen del servidor (código WMO); de noche el sol se cambia por la luna.
 */
export function HogarWeatherScene({ kind, isDay, size = 132 }: { kind: WeatherKind; isDay: boolean; size?: number }) {
  const bright = kind === 'clear' || kind === 'partly';
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={(size * 120) / 140} viewBox="0 0 140 120">
        {bright ? (
          kind === 'clear' ? (
            isDay ? (
              <At x={20} y={10} s={1.0}>
                <Sun face />
              </At>
            ) : (
              <At x={14} y={4} s={1.1}>
                <Moon />
              </At>
            )
          ) : isDay ? (
            <At x={6} y={2} s={0.85}>
              <Sun face />
            </At>
          ) : (
            <At x={4} y={0} s={0.85}>
              <Moon />
            </At>
          )
        ) : null}
        {kind === 'partly' ? (
          <At x={34} y={44} s={1.0}>
            <CloudShape />
          </At>
        ) : null}
        {kind === 'cloud' ? (
          <>
            <At x={4} y={14} s={0.8}>
              <CloudShape fill="#EAF6FF" />
            </At>
            <At x={32} y={38} s={1.05}>
              <CloudShape />
            </At>
          </>
        ) : null}
        {kind === 'rain' ? (
          <>
            <At x={22} y={10} s={1.1}>
              <CloudShape />
            </At>
            <At x={24} y={84} s={1.05}>
              <Drops />
            </At>
          </>
        ) : null}
        {kind === 'storm' ? (
          <>
            <At x={22} y={8} s={1.1}>
              <CloudShape fill={STORM_CLOUD} edge="#2A2D55" />
            </At>
            <At x={0} y={0} s={1}>
              <Path d="M74 68l-14 22h11l-6 22 22-30H76l8-14z" fill="#FFD21F" stroke="#B87800" strokeWidth={2.5} strokeLinejoin="round" />
            </At>
          </>
        ) : null}
        {kind === 'snow' ? (
          <>
            <At x={22} y={10} s={1.1}>
              <CloudShape />
            </At>
            <At x={22} y={84} s={1.1}>
              <Flakes />
            </At>
          </>
        ) : null}
        {kind === 'fog' ? (
          <>
            <At x={22} y={8} s={1.1}>
              <CloudShape fill="#F2F7FA" />
            </At>
            <Path d="M20 84h92M30 96h82M20 108h70" stroke="#FFFFFF" strokeWidth={7} strokeLinecap="round" />
            <Path d="M20 84h92M30 96h82M20 108h70" stroke={CLOUD_EDGE} strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />
          </>
        ) : null}
      </Svg>
    </View>
  );
}

/** Dibujo pequeño para la previsión (siempre de día). */
export function HogarMiniWeather({ kind, size = 40 }: { kind: WeatherKind; size?: number }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {kind === 'clear' ? (
          <Sun face={false} />
        ) : kind === 'partly' ? (
          <>
            <At x={0} y={0} s={0.72}>
              <Sun face={false} />
            </At>
            <At x={20} y={36} s={0.78}>
              <CloudShape />
            </At>
          </>
        ) : kind === 'rain' ? (
          <>
            <At x={8} y={6} s={0.84}>
              <CloudShape />
            </At>
            <At x={18} y={62} s={0.62}>
              <Drops />
            </At>
          </>
        ) : kind === 'storm' ? (
          <>
            <At x={8} y={4} s={0.84}>
              <CloudShape fill={STORM_CLOUD} edge="#2A2D55" />
            </At>
            <Path d="M56 50l-12 20h9l-5 20 18-26h-9l7-14z" fill="#FFD21F" stroke="#B87800" strokeWidth={2.5} strokeLinejoin="round" />
          </>
        ) : kind === 'snow' ? (
          <>
            <At x={8} y={6} s={0.84}>
              <CloudShape />
            </At>
            <At x={14} y={62} s={0.7}>
              <Flakes />
            </At>
          </>
        ) : kind === 'fog' ? (
          <>
            <At x={8} y={6} s={0.84}>
              <CloudShape fill="#F2F7FA" />
            </At>
            <Path d="M14 66h72M24 80h62" stroke="#FFFFFF" strokeWidth={7} strokeLinecap="round" />
            <Path d="M14 66h72M24 80h62" stroke={CLOUD_EDGE} strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />
          </>
        ) : (
          <At x={6} y={20} s={0.9}>
            <CloudShape />
          </At>
        )}
      </Svg>
    </View>
  );
}

/** Paraguas rosa para la franja de aviso de lluvia. */
export function UmbrellaGlyph({ size = 34 }: { size?: number }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d="M8 52A42 40 0 0 1 92 52Q80 44 71 52Q60 44 50 52Q40 44 29 52Q20 44 8 52Z" fill="#FF4F7B" stroke="#7A1034" strokeWidth={3} strokeLinejoin="round" />
        <Path d="M50 12V52" stroke="#7A1034" strokeWidth={3} />
        <Path d="M50 52V82a8 8 0 0 1-16 0" fill="none" stroke="#7A1034" strokeWidth={5} strokeLinecap="round" />
      </Svg>
    </View>
  );
}
