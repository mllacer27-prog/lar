// Sistema de temas de Lar: 4 familias visuales (industrial, hogar, pro, lectura fácil) x modo (claro, oscuro, automático).
// Los valores salen de los diseños aprobados (390 px). Todo lo que cambia entre temas vive aquí como
// tokens tipados; los componentes no llevan colores ni radios escritos a mano.
// Sin imports de ejecución: scripts/contraste.mjs carga este archivo tal cual con Node.
import type { ColorSchemeName, ViewStyle } from 'react-native';

export type ThemeFamily = 'industrial' | 'hogar' | 'pro' | 'lectura';
export type ThemeMode = 'light' | 'dark' | 'auto';
export type Scheme = 'light' | 'dark';
export type ThemePrefs = { family: ThemeFamily; mode: ThemeMode };

export const FAMILIES: ThemeFamily[] = ['industrial', 'hogar', 'pro', 'lectura'];
export const MODES: ThemeMode[] = ['auto', 'light', 'dark'];

export const DEFAULT_PREFS: ThemePrefs = { family: 'industrial', mode: 'auto' };

// ---- Tipos de los tokens ----

export type FontWeight = '400' | '500' | '600' | '700' | '800';

/** Familia tipográfica cargada (@expo-google-fonts) y peso equivalente si hay que caer a la fuente del sistema. */
export type FontRole = { family: string; weight: FontWeight; mono?: boolean };

export type CardKey = 'weather' | 'air' | 'shop' | 'thermo' | 'lights' | 'tasks' | 'event' | 'clock';
export type CardTone = { bg: string; ink: string; sub: string; border: string };
export type ShadowStyle = Pick<ViewStyle, 'shadowColor' | 'shadowOffset' | 'shadowOpacity' | 'shadowRadius' | 'elevation'>;
export type Avatar = { bg: string; ink: string };

export type IconStyle = {
  /** Grosor del trazo en una rejilla de 24 (se escala con el tamaño). */
  stroke: number;
  join: 'miter' | 'round';
  cap: 'butt' | 'round' | 'square';
  /** Opacidad del relleno suave de las formas cerradas (0 = sin relleno). */
  fill: number;
  /** true = se omiten los detalles pequeños (Lectura fácil). */
  simple: boolean;
  /** La hucha de cerdito es ROSA en todos los temas: relleno y trazo/detalles. Ajustado para llegar a 3:1 contra fondo de página y de tarjeta. */
  piggy: string;
  piggyInk: string;
};

/** Colores de los gráficos de Economía (se miden contra la tarjeta «lights» en scripts/contraste.mjs; nunca dependen solo del color: llevan números, formas y texto). */
export type ChartStyle = { series: string[]; expense: string; income: string; saving: string; track: string };

export type Tokens = {
  family: ThemeFamily;
  scheme: Scheme;
  colors: {
    bg: string;
    ink: string;
    muted: string;
    line: string;
    accent: string;
    onAccent: string;
    ok: string;
    bad: string;
    field: string;
    scrim: string;
    /** Borde de los controles (campos, botones secundarios, chips): al menos 3:1 contra lo que tienen detrás (WCAG 1.4.11). */
    control: string;
    /** Contorno de los controles con relleno de acento (botón principal, chip o día elegido): el relleno solo no siempre llega a 3:1. */
    accentBorder: string;
  };
  cards: Record<CardKey, CardTone>;
  /** Píldora translúcida sobre la tarjeta del tiempo («Lluvia hoy»), solo «Hogar alegre». */
  pill: string;
  radii: { card: number; control: number; tile: number; chip: number };
  borders: { card: number; control: number };
  space: { card: number; gap: number; screen: number };
  fonts: { display: FontRole; body: FontRole; strong: FontRole; label: FontRole };
  type: {
    body: number;
    label: number;
    /** Separación entre letras de las etiquetas, en px. */
    labelSpacing: number;
    labelUpper: boolean;
    /** Separación de los números grandes, en em (negativa = más juntos). */
    bigSpacing: number;
    /** Interlineado del texto (múltiplo del tamaño) y de las etiquetas (null = el de la fuente). */
    lineHeight: number;
    labelLine: number | null;
    /** Interlineado de los textos grandes (números y títulos). */
    displayLine: number;
    /** Separación entre letras del texto normal, en em. */
    bodySpacing: number;
    /** Tamaños mínimos de texto normal y de etiquetas (0 = sin mínimo). Txt sube cualquier tamaño menor. */
    minBody: number;
    minLabel: number;
  };
  /** Tamaño mínimo de las zonas táctiles, en px. */
  touch: number;
  toggle: {
    width: number;
    height: number;
    radius: number;
    border: number;
    pad: number;
    knob: number;
    knobRadius: number;
    offBg: string;
    onBg: string;
    offBorder: string;
    onBorder: string;
    knobOff: string;
    knobOn: string;
    /** Con texto («Sí»/«No») dentro del interruptor: el estado no depende solo del color ni de la posición. */
    showText: boolean;
  };
  check: { size: number; radius: number; border: number; color: string; mark: string };
  step: {
    size: number;
    radius: number;
    border: number;
    primaryBg: string;
    primaryInk: string;
    primaryBorder: string;
    secondaryBg: string;
    secondaryInk: string;
    secondaryBorder: string;
  };
  tile: {
    offBg: string;
    offInk: string;
    offBorder: string;
    onBg: string;
    onInk: string;
    onBorder: string;
    dotOff: string;
    dotOn: string;
    ring: string;
  };
  chip: { bg: string; ink: string; border: string };
  gauge: { track: string; fill: string; border: string; height: number; radius: number };
  tabs: {
    bg: string;
    border: string;
    borderWidth: number;
    radius: number;
    pad: number;
    gap: number;
    itemRadius: number;
    divider: boolean;
    activeBg: string;
    activeInk: string;
    ink: string;
    upper: boolean;
    size: number;
    spacing: number;
    font: 'body' | 'strong' | 'label';
    /** Contorno de la pestaña activa (si su relleno no se distingue por sí solo de la barra: «Hogar alegre»). */
    activeBorder: string;
    /** Si se indica, las pestañas se reparten en filas de ese número de columnas (letra grande). */
    columns: number | null;
  };
  /** Estilo de los iconos (src/icons.tsx): trazo, esquinas, relleno suave y nivel de detalle por familia; más el rosa de la hucha. */
  icon: IconStyle;
  chart: ChartStyle;
  avatars: Avatar[];
  shadows: { card: ShadowStyle; knob: ShadowStyle };
  /** Sombra dura de las tarjetas («Hogar alegre»): capa de este color desplazada hacia abajo esos px. */
  cardShadow?: { offset: number; color: string };
};

/** Tokens + si las fuentes personalizadas se han cargado (si no, se usa la fuente del sistema). */
export type Theme = Tokens & { fontsOk: boolean };

/** Valores de texto de las tres familias originales (el interlineado y los mínimos de «Lectura fácil» están en lectura()). */
const BASE_TYPE = { lineHeight: 1.35, labelLine: null, displayLine: 1.1, bodySpacing: 0, minBody: 0, minLabel: 0 } as const;

const NO_SHADOW: ShadowStyle = {
  shadowColor: '#000000',
  shadowOffset: { width: 0, height: 0 },
  shadowOpacity: 0,
  shadowRadius: 0,
  elevation: 0,
};

// ---- Industrial: IBM Plex Mono + Barlow Condensed ----

function industrial(s: Scheme): Omit<Tokens, 'icon' | 'chart'> {
  const dark = s === 'dark';
  const bg = dark ? '#121212' : '#E4E2DD';
  const surface = dark ? '#1C1C1C' : '#F3F2EF';
  const ink = dark ? '#ECEAE4' : '#1B1B1A';
  const accent = dark ? '#FF6A2B' : '#FF5A1F';
  const onAccent = dark ? '#121212' : '#1B1B1A';
  const line = dark ? '#ECEAE433' : '#1B1B1A33';
  // Texto de apoyo con más opacidad que el diseño (B3 -> D1) para acercarse a 7:1
  const muted = dark ? '#ECEAE4D1' : '#1B1B1AD1';
  const plain: CardTone = { bg: surface, ink, sub: muted, border: ink };
  return {
    family: 'industrial',
    scheme: s,
    colors: {
      bg,
      ink,
      muted,
      line,
      accent,
      onAccent,
      ok: dark ? '#4CC27F' : '#1E7A45',
      bad: dark ? '#FF7B6B' : '#A02015',
      field: surface,
      scrim: dark ? '#000000B3' : '#1B1B1A80',
      control: ink,
      accentBorder: dark ? accent : ink,
    },
    pill: 'transparent',
    cards: {
      weather: plain,
      air: plain,
      shop: plain,
      thermo: plain,
      lights: plain,
      tasks: plain,
      clock: { bg: 'transparent', ink, sub: muted, border: 'transparent' },
      event: { bg: accent, ink: onAccent, sub: onAccent, border: dark ? accent : ink },
    },
    radii: { card: 0, control: 0, tile: 0, chip: 0 },
    borders: { card: 1.5, control: 1.5 },
    space: { card: 14, gap: 12, screen: 16 },
    fonts: {
      display: { family: 'BarlowCondensed_700Bold', weight: '700' },
      body: { family: 'IBMPlexMono_400Regular', weight: '400', mono: true },
      strong: { family: 'IBMPlexMono_600SemiBold', weight: '600', mono: true },
      label: { family: 'IBMPlexMono_500Medium', weight: '500', mono: true },
    },
    type: { body: 14, label: 11, labelSpacing: 1.5, labelUpper: true, bigSpacing: -0.02, ...BASE_TYPE },
    touch: 48,
    toggle: {
      width: 46,
      height: 24,
      radius: 0,
      border: 1.5,
      pad: 2,
      knob: 17,
      knobRadius: 0,
      offBg: bg,
      onBg: accent,
      offBorder: ink,
      onBorder: dark ? accent : ink,
      knobOff: ink,
      knobOn: dark ? '#121212' : ink,
      showText: false,
    },
    check: { size: 24, radius: 0, border: 1.5, color: ink, mark: surface },
    step: {
      size: 48,
      radius: 0,
      border: 1.5,
      primaryBg: accent,
      primaryInk: onAccent,
      primaryBorder: dark ? accent : ink,
      secondaryBg: surface,
      secondaryInk: ink,
      secondaryBorder: ink,
    },
    tile: {
      offBg: surface,
      offInk: ink,
      offBorder: ink,
      onBg: accent,
      onInk: onAccent,
      onBorder: dark ? accent : ink,
      dotOff: line,
      dotOn: onAccent,
      ring: 'transparent',
    },
    chip: { bg: accent, ink: onAccent, border: dark ? accent : ink },
    gauge: { track: 'transparent', fill: accent, border: ink, height: 10, radius: 0 },
    tabs: {
      bg: surface,
      border: ink,
      borderWidth: 1.5,
      radius: 0,
      pad: 0,
      gap: 0,
      itemRadius: 0,
      divider: true,
      activeBg: ink,
      activeInk: dark ? '#121212' : surface,
      ink,
      upper: true,
      size: 11,
      spacing: 1.2,
      font: 'label',
      activeBorder: 'transparent',
      columns: null,
    },
    avatars: [{ bg: ink, ink: surface }],
    shadows: { card: NO_SHADOW, knob: NO_SHADOW },
  };
}

// ---- Hogar alegre: Fredoka + Nunito ----

function hogar(s: Scheme): Omit<Tokens, 'icon' | 'chart'> {
  // «Hogar alegre» v2 (entrega 5): colores vivos y bordes gruesos con sombra dura. Paleta aprobada por el dueño.
  const dark = s === 'dark';
  const bg = dark ? '#1E1450' : '#FFF1C9';
  const ink = dark ? '#FFF6E0' : '#2A1B3D';
  const accent = dark ? '#FFD23F' : '#C2185B';
  const onAccent = dark ? '#2A1B00' : '#FFFFFF';
  const field = dark ? '#2E2178' : '#FFFFFF';
  const lightsBg = dark ? '#3A2B8F' : '#FFFFFF';
  // Tarjeta de color: fondo vivo, tinta oscura (>= 7:1) y borde de tinta del tema
  const tone = (cardBg: string, cardInk: string): CardTone => ({ bg: cardBg, ink: cardInk, sub: cardInk, border: ink });
  const mint = '#6EE7A8';
  const mintInk = '#04301C';
  const coralInk = '#3D1300';
  return {
    family: 'hogar',
    scheme: s,
    colors: {
      bg,
      ink,
      muted: ink,
      line: ink,
      accent,
      onAccent,
      ok: dark ? '#6FE0B0' : '#0B6B45',
      bad: dark ? '#FF8A73' : '#A02015',
      field,
      scrim: dark ? '#000000B3' : '#2A1B3D99',
      control: ink,
      accentBorder: ink,
    },
    pill: '#FFFFFFCC',
    cards: {
      clock: tone('#FFD23F', '#2A1B00'),
      weather: tone('#5CC8FF', '#04283D'),
      air: tone(mint, mintInk),
      lights: tone(lightsBg, ink),
      tasks: tone('#B8A1FF', '#1F0F52'),
      shop: tone('#FF9ACB', '#4A0A2B'),
      thermo: tone('#FF8A65', coralInk),
      event: tone('#3DDAD0', '#002F2C'),
    },
    radii: { card: 30, control: 18, tile: 20, chip: 999 },
    borders: { card: 3, control: 3 },
    space: { card: 18, gap: 14, screen: 16 },
    fonts: {
      display: { family: 'Fredoka_600SemiBold', weight: '600' },
      body: { family: 'Nunito_700Bold', weight: '700' },
      strong: { family: 'Nunito_800ExtraBold', weight: '800' },
      label: { family: 'Nunito_800ExtraBold', weight: '800' },
    },
    type: { body: 18, label: 14, labelSpacing: 0, labelUpper: false, bigSpacing: 0, ...BASE_TYPE },
    touch: 48,
    toggle: {
      width: 60,
      height: 36,
      radius: 18,
      border: 3,
      pad: 2,
      knob: 24,
      knobRadius: 12,
      offBg: dark ? '#4B3FA0' : '#E9E1F2',
      onBg: mint,
      offBorder: ink,
      onBorder: ink,
      knobOff: ink,
      knobOn: '#2A1B3D',
      showText: false,
    },
    check: { size: 30, radius: 10, border: 3, color: ink, mark: '#B8A1FF' },
    step: {
      size: 52,
      radius: 26,
      border: 3,
      primaryBg: coralInk,
      primaryInk: '#FFFFFF',
      primaryBorder: coralInk,
      secondaryBg: '#FFFFFF',
      secondaryInk: coralInk,
      secondaryBorder: coralInk,
    },
    // Casilla de luz: encendida = menta con borde de tinta; apagada = fondo claramente distinto de la tarjeta y borde grueso (antes casi invisible)
    tile: {
      offBg: dark ? '#26196B' : '#EDE4FF',
      offInk: ink,
      offBorder: ink,
      onBg: mint,
      onInk: mintInk,
      onBorder: ink,
      dotOff: ink,
      dotOn: mintInk,
      ring: 'transparent',
    },
    chip: { bg: '#FF9ACB', ink: '#4A0A2B', border: ink },
    gauge: { track: '#FFFFFF99', fill: mintInk, border: mintInk, height: 14, radius: 7 },
    tabs: {
      bg: field,
      border: ink,
      borderWidth: 3,
      radius: 30,
      pad: 6,
      gap: 4,
      itemRadius: 22,
      divider: false,
      activeBg: accent,
      activeInk: onAccent,
      ink,
      upper: false,
      size: 13,
      spacing: 0,
      font: 'strong',
      activeBorder: ink,
      columns: null,
    },
    avatars: [
      { bg: '#FFFFFF', ink: '#2A1B3D' },
      { bg: '#FFD23F', ink: '#2A1B00' },
      { bg: '#FF9ACB', ink: '#4A0A2B' },
      { bg: '#5CC8FF', ink: '#04283D' },
      { bg: mint, ink: mintInk },
    ],
    // La sombra dura de las tarjetas la dibuja Card con una capa desplazada (igual en iOS y Android)
    cardShadow: { offset: 5, color: ink },
    shadows: { card: NO_SHADOW, knob: NO_SHADOW },
  };
}

// ---- Pro: Space Grotesk + JetBrains Mono ----

function pro(s: Scheme): Omit<Tokens, 'icon' | 'chart'> {
  const dark = s === 'dark';
  const bg = dark ? '#0A0B0D' : '#F4F3EF';
  const card = dark ? '#121418' : '#FFFFFF';
  const border = dark ? '#23262D' : '#E1DFD8';
  const ink = dark ? '#ECEEF1' : '#0D0E10';
  // El diseño usa #75726B; se oscurece un poco para llegar a 4,5:1 sobre el fondo.
  const muted = dark ? '#A3A9B5' : '#524F48';
  const control = dark ? '#69707D' : '#8A877E';
  const accent = dark ? '#C8F031' : '#3B36F5';
  const onAccent = dark ? '#0A0B0D' : '#FFFFFF';
  const plain: CardTone = { bg: card, ink, sub: muted, border };
  return {
    family: 'pro',
    scheme: s,
    colors: {
      bg,
      ink,
      muted,
      line: border,
      accent,
      onAccent,
      ok: dark ? '#7BD88F' : '#1F7A45',
      bad: dark ? '#FF7B6B' : '#A8271C',
      field: card,
      scrim: dark ? '#000000B3' : '#0D0E1080',
      control,
      accentBorder: accent,
    },
    pill: 'transparent',
    cards: {
      weather: plain,
      air: plain,
      shop: plain,
      thermo: plain,
      lights: plain,
      tasks: plain,
      clock: plain,
      event: { bg: accent, ink: onAccent, sub: dark ? '#0A0B0DCC' : '#FFFFFFE0', border: accent },
    },
    radii: { card: 20, control: 12, tile: 16, chip: 8 },
    borders: { card: 1, control: 1 },
    space: { card: 16, gap: 10, screen: 16 },
    fonts: {
      display: { family: 'SpaceGrotesk_500Medium', weight: '500' },
      body: { family: 'SpaceGrotesk_500Medium', weight: '500' },
      strong: { family: 'SpaceGrotesk_600SemiBold', weight: '600' },
      label: { family: 'JetBrainsMono_400Regular', weight: '400', mono: true },
    },
    type: { body: 14, label: 11, labelSpacing: 0.7, labelUpper: true, bigSpacing: -0.04, ...BASE_TYPE },
    touch: 48,
    toggle: {
      width: 46,
      height: 28,
      radius: 14,
      border: 1,
      pad: 3,
      knob: 20,
      knobRadius: 10,
      // Pista apagada con 3:1 contra la tarjeta (era el gris casi invisible de los bordes)
      offBg: control,
      onBg: accent,
      offBorder: control,
      onBorder: accent,
      knobOff: card,
      knobOn: onAccent,
      showText: false,
    },
    check: { size: 22, radius: 6, border: 1.5, color: control, mark: dark ? '#0A0B0D' : '#FFFFFF' },
    step: {
      size: 48,
      radius: 12,
      border: 1,
      primaryBg: dark ? accent : ink,
      primaryInk: dark ? '#0A0B0D' : '#FFFFFF',
      primaryBorder: dark ? accent : ink,
      secondaryBg: dark ? '#181B21' : bg,
      secondaryInk: ink,
      secondaryBorder: control,
    },
    tile: {
      offBg: bg,
      offInk: ink,
      offBorder: control,
      onBg: dark ? accent : ink,
      onInk: dark ? '#0A0B0D' : '#FFFFFF',
      onBorder: dark ? accent : ink,
      dotOff: dark ? '#3A3F4A' : '#C9C6BD',
      dotOn: dark ? '#0A0B0D' : accent,
      ring: dark ? '#0A0B0D33' : '#3B36F544',
    },
    chip: { bg: 'transparent', ink, border: 'transparent' },
    gauge: { track: border, fill: dark ? accent : ink, border: 'transparent', height: 6, radius: 3 },
    tabs: {
      bg: card,
      border,
      borderWidth: 1,
      radius: 18,
      pad: 5,
      gap: 4,
      itemRadius: 14,
      divider: false,
      activeBg: dark ? accent : ink,
      activeInk: dark ? '#0A0B0D' : '#FFFFFF',
      ink: muted,
      upper: false,
      size: 13,
      spacing: 0,
      font: 'body',
      activeBorder: 'transparent',
      columns: null,
    },
    avatars: [{ bg: ink, ink: dark ? '#0A0B0D' : '#FFFFFF' }],
    shadows: { card: NO_SHADOW, knob: NO_SHADOW },
  };
}

// ---- Lectura fácil: Lexend (texto) + Atkinson Hyperlegible (números y etiquetas) ----
// Pensado para dislexia y baja visión. Cada decisión está razonada en NOTAS-GAUDI.md y los contrastes los comprueba scripts/contraste.mjs:
// texto >= 7:1 (AAA), controles e indicadores >= 3:1 (aquí la mayoría >= 4,5:1), fondos suaves (crema / gris azulado, sin blanco ni negro puros).

function lectura(s: Scheme): Omit<Tokens, 'icon' | 'chart'> {
  const dark = s === 'dark';
  const bg = dark ? '#1F2026' : '#FBF4E4';
  const field = dark ? '#2A2B33' : '#FFFDF7';
  const ink = dark ? '#F0EBDD' : '#25221D';
  const sub = dark ? '#D6D0C2' : '#4B453B';
  const accent = dark ? '#9ACFEA' : '#1D5671';
  const onAccent = dark ? '#10222B' : '#FFFBF0';
  const control = dark ? '#AFA794' : '#6B6252';
  const line = dark ? '#7A7466' : '#8F8571';
  const tone = (cardBg: string): CardTone => ({ bg: cardBg, ink, sub, border: control });
  return {
    family: 'lectura',
    scheme: s,
    colors: {
      bg,
      ink,
      muted: sub,
      line,
      accent,
      onAccent,
      ok: dark ? '#86DBA0' : '#14582D',
      bad: dark ? '#FFB0A5' : '#9B1C13',
      field,
      scrim: dark ? '#000000B3' : '#25221D99',
      control,
      accentBorder: accent,
    },
    pill: 'transparent',
    cards: {
      weather: tone(dark ? '#2A3643' : '#E4EEF6'),
      air: tone(dark ? '#29392F' : '#E2F1E5'),
      shop: tone(dark ? '#3A3524' : '#F6EBC4'),
      thermo: tone(dark ? '#40302B' : '#F9E3D8'),
      lights: tone(field),
      tasks: tone(dark ? '#352F45' : '#ECE7F6'),
      clock: { bg: 'transparent', ink, sub, border: 'transparent' },
      event: tone(dark ? '#263A3C' : '#DCEFF0'),
    },
    radii: { card: 16, control: 12, tile: 12, chip: 12 },
    borders: { card: 2, control: 2 },
    space: { card: 18, gap: 16, screen: 16 },
    fonts: {
      // Los números y los títulos cortos van en Atkinson Hyperlegible (0/O, 1/l/I y 5/S inconfundibles); el texto corrido, en Lexend.
      display: { family: 'AtkinsonHyperlegible_700Bold', weight: '700' },
      body: { family: 'Lexend_400Regular', weight: '400' },
      strong: { family: 'Lexend_600SemiBold', weight: '600' },
      label: { family: 'AtkinsonHyperlegible_400Regular', weight: '400' },
    },
    type: {
      body: 18,
      label: 15,
      labelSpacing: 0.3,
      labelUpper: false,
      bigSpacing: 0,
      lineHeight: 1.6,
      labelLine: 1.5,
      displayLine: 1.5,
      bodySpacing: 0.02,
      minBody: 18,
      minLabel: 15,
    },
    touch: 48,
    toggle: {
      width: 96,
      height: 48,
      radius: 24,
      border: 2,
      pad: 6,
      knob: 24,
      knobRadius: 12,
      offBg: field,
      onBg: accent,
      offBorder: control,
      onBorder: accent,
      // Con showText, knobOff/knobOn son el color del texto y del indicador dentro del interruptor
      knobOff: ink,
      knobOn: onAccent,
      showText: true,
    },
    check: { size: 32, radius: 8, border: 2.5, color: control, mark: dark ? '#1F2026' : '#FFFBF0' },
    step: {
      size: 56,
      radius: 14,
      border: 2,
      primaryBg: accent,
      primaryInk: onAccent,
      primaryBorder: accent,
      secondaryBg: field,
      secondaryInk: ink,
      secondaryBorder: control,
    },
    tile: {
      offBg: field,
      offInk: ink,
      offBorder: control,
      onBg: accent,
      onInk: onAccent,
      onBorder: accent,
      dotOff: control,
      dotOn: onAccent,
      ring: 'transparent',
    },
    chip: { bg: field, ink, border: control },
    gauge: { track: dark ? '#3A3C47' : '#E8DFC9', fill: accent, border: control, height: 16, radius: 8 },
    tabs: {
      bg: field,
      border: control,
      borderWidth: 2,
      radius: 16,
      pad: 6,
      gap: 6,
      itemRadius: 10,
      divider: false,
      activeBg: accent,
      activeInk: onAccent,
      ink,
      upper: false,
      size: 16,
      spacing: 0.2,
      font: 'label',
      activeBorder: 'transparent',
      columns: 3,
    },
    avatars: dark
      ? [
          { bg: '#CFC6E6', ink: '#1F2026' },
          { bg: '#A9D2E8', ink: '#1F2026' },
          { bg: '#B4DEC0', ink: '#1F2026' },
          { bg: '#F0D79A', ink: '#1F2026' },
          { bg: '#EFBBAA', ink: '#1F2026' },
        ]
      : [
          { bg: '#DCD3EC', ink },
          { bg: '#CFE3EF', ink },
          { bg: '#D3E8D8', ink },
          { bg: '#F2E2B0', ink },
          { bg: '#F2D3C6', ink },
        ],
    shadows: { card: NO_SHADOW, knob: NO_SHADOW },
  };
}

/** Estilo de iconos por familia. Los colores de los iconos NO están aquí: salen de la tinta o del acento del sitio donde se pintan (salvo el rosa de la hucha). */
function iconStyle(family: ThemeFamily, s: Scheme): IconStyle {
  const dark = s === 'dark';
  const piggy = dark ? '#FF8FB9' : '#D6337F';
  const piggyInk = dark ? '#4A0F2B' : '#FFE3EE';
  if (family === 'hogar') return { stroke: 2.2, join: 'round', cap: 'round', fill: 0.22, simple: false, piggy, piggyInk };
  if (family === 'pro') return { stroke: 1.7, join: 'miter', cap: 'butt', fill: 0, simple: false, piggy, piggyInk };
  if (family === 'lectura') return { stroke: 3, join: 'round', cap: 'round', fill: 0, simple: true, piggy, piggyInk };
  return { stroke: 2.6, join: 'miter', cap: 'butt', fill: 0, simple: false, piggy, piggyInk };
}

function chartStyle(s: Scheme): ChartStyle {
  const series =
    s === 'dark'
      ? ['#FF9A8F', '#8DB4FF', '#7CE3A0', '#E7B0FF', '#FFD27A', '#6FF0DA', '#D7C0B8', '#B9C7CE']
      : ['#B3261E', '#1558C0', '#1E6B2F', '#7B1FA2', '#8A5200', '#00695C', '#6D4C41', '#455A64'];
  return { series, expense: series[0], income: series[2], saving: series[1], track: s === 'dark' ? '#FFFFFF33' : '#00000022' };
}

export function buildTokens(family: ThemeFamily, scheme: Scheme): Tokens {
  const base = family === 'hogar' ? hogar(scheme) : family === 'pro' ? pro(scheme) : family === 'lectura' ? lectura(scheme) : industrial(scheme);
  return { ...base, icon: iconStyle(family, scheme), chart: chartStyle(scheme) };
}

export function resolveScheme(mode: ThemeMode, system: ColorSchemeName | null | undefined): Scheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  return system === 'dark' ? 'dark' : 'light';
}

