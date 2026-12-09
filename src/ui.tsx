// Piezas de interfaz comunes. Todo lo visual sale de los tokens del tema activo (src/themes.ts).
import { Children, createContext, Fragment, useContext, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  StyleSheet,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { hashText, initial } from './format';
import { Icon, type IconName } from './icons';
import { useLargeText, useLayoutClass } from './hooks';
import { useI18n } from './i18n/LangContext';
import { useNav } from './nav';
import { useTheme } from './ThemeContext';
import type { CardKey, FontRole, Theme, Tokens } from './themes';
import type { Status } from './types';

// ---- Texto ----

type Tone = { ink: string; sub: string; bg?: string };
export const ToneContext = createContext<Tone | null>(null);

/** Colores de texto de la tarjeta en la que estamos (o los del tema si no hay tarjeta). */
export function useTone(): Tone {
  const c = useContext(ToneContext);
  const t = useTheme();
  return c ?? { ink: t.colors.ink, sub: t.colors.muted };
}

export function fontStyle(t: Theme, role: FontRole): TextStyle {
  if (t.fontsOk) return { fontFamily: role.family };
  if (role.mono) return { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontWeight: role.weight };
  return { fontWeight: role.weight };
}

export type TxtRole = 'body' | 'strong' | 'label' | 'display';
export type TxtProps = TextProps & { variant?: TxtRole; size?: number; color?: string; sub?: boolean };

function textStyle(t: Theme, role: TxtRole, size: number | undefined, color: string): TextStyle {
  if (role === 'display') {
    const fs = size ?? 32;
    return {
      ...fontStyle(t, t.fonts.display),
      fontSize: fs,
      lineHeight: Math.round(fs * t.type.displayLine),
      letterSpacing: fs * t.type.bigSpacing,
      fontVariant: ['tabular-nums'],
      includeFontPadding: false,
      color,
    };
  }
  if (role === 'label') {
    // «Lectura fácil» no deja etiquetas por debajo de 15 px aunque el componente pida menos
    const fs = Math.max(size ?? t.type.label, t.type.minLabel);
    return {
      ...fontStyle(t, t.fonts.label),
      fontSize: fs,
      letterSpacing: t.type.labelSpacing,
      textTransform: t.type.labelUpper ? 'uppercase' : 'none',
      ...(t.type.labelLine !== null ? { lineHeight: Math.round(fs * t.type.labelLine) } : null),
      color,
    };
  }
  const fs = Math.max(size ?? t.type.body, t.type.minBody);
  return {
    ...fontStyle(t, role === 'strong' ? t.fonts.strong : t.fonts.body),
    fontSize: fs,
    lineHeight: Math.round(fs * t.type.lineHeight),
    letterSpacing: fs * t.type.bodySpacing,
    color,
  };
}

export function Txt({ variant = 'body', size, color, sub = false, style, children, ...rest }: TxtProps) {
  const t = useTheme();
  const tone = useTone();
  const base = textStyle(t, variant, size, color ?? (sub || variant === 'label' ? tone.sub : tone.ink));
  // Nunca se desactiva allowFontScaling: se respeta el tamaño de letra del sistema. Los topes evitan que se rompa el diseño
  // (en «Lectura fácil» son más altos porque quien la usa suele necesitar más tamaño).
  const reading = t.family === 'lectura';
  const cap = variant === 'display' ? (reading ? 1.4 : 1.15) : reading ? 2 : 1.5;
  return (
    <Text maxFontSizeMultiplier={cap} {...rest} style={[base, style]}>
      {children}
    </Text>
  );
}

// ---- Tarjeta ----

type CardProps = {
  kind: CardKey;
  /** Título pequeño de la tarjeta (en «Industrial» va sobre el borde). */
  title?: string;
  /** Dato a la derecha del título (en «Industrial» se añade al título). */
  meta?: string;
  /** Título grande (solo «Hogar alegre»). */
  heading?: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

export function Card({ kind, title, meta, heading = false, children, style, onPress, accessibilityLabel, accessibilityHint }: CardProps) {
  const t = useTheme();
  const tone = t.cards[kind];
  const industrial = t.family === 'industrial';
  const box: ViewStyle = {
    backgroundColor: tone.bg,
    borderRadius: t.radii.card,
    borderWidth: t.borders.card,
    borderColor: tone.border,
    padding: t.space.card,
    paddingTop: industrial && title ? 20 : t.space.card,
    ...t.shadows.card,
    ...(t.cardShadow ? { flexGrow: 1 } : null),
  };
  const tagText = meta ? `${title ?? ''} · ${meta}` : title ?? '';
  // En «Lectura fácil» todos los títulos de tarjeta son encabezados grandes (una etiqueta de 15 px no basta como título)
  const asHeading = heading || t.family === 'lectura';
  const inner = (
    <ToneContext.Provider value={{ ink: tone.ink, sub: tone.sub, bg: tone.bg }}>
      {industrial && title ? (
        <View
          style={{
            position: 'absolute',
            top: -9,
            left: 10,
            paddingHorizontal: 6,
            backgroundColor: kind === 'event' ? tone.bg : t.colors.bg,
          }}
        >
          <Txt variant="label" color={tone.ink} accessibilityRole="header" style={{ fontSize: 10.5 }}>
            {tagText}
          </Txt>
        </View>
      ) : null}
      {!industrial && title ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: asHeading ? 4 : 10, columnGap: 8 }}>
          {asHeading ? (
            <Txt variant="display" size={t.family === 'lectura' ? 24 : 20} accessibilityRole="header" style={{ flexShrink: 1 }}>
              {title}
            </Txt>
          ) : (
            <Txt variant="label" accessibilityRole="header" style={{ flexShrink: 1 }}>
              {title}
            </Txt>
          )}
          {meta ? (
            <Txt variant="label" color={t.family === 'pro' ? (t.scheme === 'dark' ? t.colors.accent : tone.ink) : tone.sub} style={{ flexShrink: 1 }}>
              {meta}
            </Txt>
          ) : null}
        </View>
      ) : null}
      {children}
    </ToneContext.Provider>
  );
  const sh = t.cardShadow;
  if (onPress) {
    return (
      <ShadowLayer shadow={sh} radius={t.radii.card} style={style}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          style={({ pressed }) => [box, sh ? innerStyle(style) : style, pressed && { opacity: 0.85 }]}
        >
          {inner}
        </Pressable>
      </ShadowLayer>
    );
  }
  return (
    <ShadowLayer shadow={sh} radius={t.radii.card} style={style}>
      <View style={[box, sh ? innerStyle(style) : style]} accessibilityLabel={accessibilityLabel}>
        {inner}
      </View>
    </ShadowLayer>
  );
}

const LAYOUT_KEYS = ['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'width', 'minWidth', 'maxWidth', 'alignSelf', 'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical'];

/** Lo que el contenedor de la sombra necesita (tamaño y márgenes) se separa del estilo de la tarjeta. */
function split(style: StyleProp<ViewStyle>): { outer: ViewStyle; inner: ViewStyle } {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const k of Object.keys(flat)) (LAYOUT_KEYS.includes(k) ? outer : inner)[k] = flat[k];
  return { outer: outer as ViewStyle, inner: inner as ViewStyle };
}
function innerStyle(style: StyleProp<ViewStyle>): ViewStyle {
  return split(style).inner;
}

/**
 * Sombra dura («Hogar alegre»): una capa del color de la línea, desplazada hacia abajo, detrás de la tarjeta.
 * Es una capa propia y no shadowOffset para que se vea igual en Android. Sin sombra (otros temas) no añade nada.
 */
function ShadowLayer({ shadow, radius, style, children }: { shadow: Tokens['cardShadow']; radius: number; style: StyleProp<ViewStyle>; children: ReactNode }) {
  if (!shadow) return <>{children}</>;
  const { outer } = split(style);
  // La tarjeta que lleva flex propio (en filas) se estira con su contenedor
  const grows = outer.flex !== undefined || outer.flexGrow !== undefined;
  return (
    <View style={[{ paddingBottom: shadow.offset }, outer, grows && { alignSelf: 'stretch' }]}>
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{ position: 'absolute', left: 0, right: 0, top: shadow.offset, bottom: 0, borderRadius: radius, backgroundColor: shadow.color }}
      />
      {children}
    </View>
  );
}

/** Línea entre filas de una lista (en «Hogar alegre» no hay). */
export function rowLine(t: Theme, index: number): ViewStyle {
  if (index === 0 || t.family === 'hogar') return {};
  return { borderTopWidth: 1, borderTopColor: t.colors.line };
}

export function controlRadius(t: Theme): number {
  return t.family === 'hogar' ? 999 : t.radii.control;
}

// ---- Controles ----

/**
 * Interruptor (solo dibujo: el toque lo recoge la fila entera).
 * Con `labels` y un tema que lo pida («Lectura fácil»), lleva dentro el texto del estado y un símbolo (círculo vacío o con tilde),
 * así que el estado no depende solo del color ni de la posición del pomo.
 */
export function Toggle({ on, labels }: { on: boolean; labels?: { on: string; off: string } }) {
  const t = useTheme();
  const k = t.toggle;
  if (k.showText && labels) {
    const ink = on ? k.knobOn : k.knobOff;
    return (
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minWidth: k.width,
          minHeight: k.height,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: k.radius,
          borderWidth: k.border,
          borderColor: on ? k.onBorder : k.offBorder,
          backgroundColor: on ? k.onBg : k.offBg,
          flexShrink: 0,
        }}
      >
        <Svg width={24} height={24} viewBox="0 0 24 24">
          <Circle cx={12} cy={12} r={9.5} stroke={ink} strokeWidth={2.5} fill={on ? ink : 'none'} />
          {on ? <Path d="M7.5 12.5l3 3 6-6.5" stroke={k.onBg} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
        </Svg>
        <Txt variant="strong" size={16} color={ink} style={{ flexShrink: 1 }}>
          {on ? labels.on : labels.off}
        </Txt>
      </View>
    );
  }
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: k.width,
        height: k.height,
        borderRadius: k.radius,
        borderWidth: k.border,
        borderColor: on ? k.onBorder : k.offBorder,
        backgroundColor: on ? k.onBg : k.offBg,
        padding: k.pad,
        justifyContent: 'center',
        alignItems: on ? 'flex-end' : 'flex-start',
      }}
    >
      <View
        style={[
          { width: k.knob, height: k.knob, borderRadius: k.knobRadius, backgroundColor: on ? k.knobOn : k.knobOff },
          t.shadows.knob,
        ]}
      />
    </View>
  );
}

/** Casilla de «hecho» (solo dibujo). */
export function CheckBox({ checked }: { checked: boolean }) {
  const t = useTheme();
  const tone = useTone();
  const c = t.check;
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: c.size,
        height: c.size,
        borderRadius: c.radius,
        borderWidth: c.border,
        borderColor: tone.ink,
        backgroundColor: checked ? tone.ink : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? (
        <Svg width={c.size * 0.62} height={c.size * 0.62} viewBox="0 0 24 24">
          <Path d="M5 12.5l4.5 4.5L19 7" stroke={tone.bg && tone.bg !== 'transparent' ? tone.bg : c.mark} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      ) : null}
    </View>
  );
}

/** Botón redondo/cuadrado de + y − (termostato). */
export function StepButton({
  glyph,
  primary = false,
  onPress,
  disabled = false,
  accessibilityLabel,
}: {
  glyph: '+' | '−';
  primary?: boolean;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel: string;
}) {
  const t = useTheme();
  const s = t.step;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      hitSlop={4}
      style={({ pressed }) => ({
        width: s.size,
        height: s.size,
        borderRadius: s.radius,
        borderWidth: s.border,
        borderColor: primary ? s.primaryBorder : s.secondaryBorder,
        backgroundColor: primary ? s.primaryBg : s.secondaryBg,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
      })}
    >
      <Txt variant="display" size={t.family === 'hogar' ? 30 : 26} color={primary ? s.primaryInk : s.secondaryInk} accessible={false}>
        {glyph}
      </Txt>
    </Pressable>
  );
}

type ButtonProps = {
  label: string;
  /** Siempre lleva icono (una acción = un icono, ver src/icons.tsx). Va a la izquierda del texto. */
  icon: IconName;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  busy?: boolean;
  grow?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, icon, onPress, variant = 'primary', disabled = false, busy = false, grow = false, accessibilityHint, style }: ButtonProps) {
  const t = useTheme();
  const primary = variant === 'primary';
  const industrial = t.family === 'industrial';
  const bg = primary ? t.colors.accent : t.colors.field;
  const ink = primary ? t.colors.onAccent : t.colors.ink;
  const border = primary ? t.colors.accentBorder : t.colors.control;
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [
        {
          minHeight: t.touch,
          paddingHorizontal: 16,
          paddingVertical: 8,
          borderRadius: controlRadius(t),
          borderWidth: Math.max(t.borders.control, 1),
          borderColor: border,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          opacity: off ? 0.5 : pressed ? 0.8 : 1,
        },
        grow && { flex: 1 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={ink} /> : <Icon name={icon} size={22} color={ink} />}
      {/* El texto largo (francés, letra grande) pasa a dos líneas en vez de cortarse */}
      <Txt
        variant="strong"
        color={ink}
        style={[{ flexShrink: 1, textAlign: 'center' }, industrial ? { textTransform: 'uppercase', letterSpacing: 1 } : null]}
      >
        {label}
      </Txt>
    </Pressable>
  );
}

/** Opción seleccionable (día de la semana, persona…). */
export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  role = 'radio',
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  /** 'radio' para elegir una opción entre varias; 'checkbox' para un chip que se activa o desactiva solo. */
  role?: 'radio' | 'checkbox';
}) {
  const t = useTheme();
  const reading = t.family === 'lectura';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, checked: selected }}
      style={({ pressed }) => ({
        minHeight: t.touch,
        minWidth: t.touch,
        maxWidth: '100%',
        paddingHorizontal: 14,
        paddingVertical: 6,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        borderRadius: Math.min(controlRadius(t), 24),
        // El elegido lleva relleno y contorno de acento: no se distingue solo por el color
        borderWidth: selected ? Math.max(t.borders.control, 2) : Math.max(t.borders.control, 1),
        borderColor: selected ? t.colors.accentBorder : t.colors.control,
        backgroundColor: selected ? t.colors.accent : t.colors.field,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {reading && selected ? (
        <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
          <Path d="M5 12.5l4.5 4.5L19 7" stroke={t.colors.onAccent} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      ) : null}
      <Txt variant="strong" size={t.type.body - 1} color={selected ? t.colors.onAccent : t.colors.ink} style={{ flexShrink: 1, textAlign: 'center' }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Selector de una opción entre pocas (con el aspecto de la barra de pestañas). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const t = useTheme();
  const b = t.tabs;
  // Con letra grande («Lectura fácil» o ajuste del sistema > 1,15) las opciones pasan a otra fila en lugar de encogerse
  const large = useLargeText();
  const wrap = b.columns !== null || large;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        flexWrap: wrap ? 'wrap' : 'nowrap',
        backgroundColor: b.bg,
        borderWidth: b.borderWidth,
        borderColor: b.border,
        borderRadius: b.radius,
        padding: b.pad,
        gap: b.gap,
      }}
    >
      {options.map((o, i) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on, checked: on }}
            style={{
              flexGrow: 1,
              flexShrink: wrap ? 0 : 1,
              flexBasis: wrap ? 'auto' : 0,
              minWidth: wrap ? (options.length > 3 ? 132 : 92) : 0,
              minHeight: t.touch,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: b.itemRadius,
              backgroundColor: on ? b.activeBg : 'transparent',
              borderWidth: on && b.activeBorder !== 'transparent' ? 2 : 0,
              borderColor: b.activeBorder,
              borderLeftWidth: b.divider && i > 0 ? b.borderWidth : on && b.activeBorder !== 'transparent' ? 2 : 0,
              borderLeftColor: b.divider && i > 0 ? b.border : b.activeBorder,
              paddingHorizontal: 6,
              paddingVertical: 4,
              gap: 2,
            }}
          >
            {o.icon ? <Icon name={o.icon} size={22} color={on ? b.activeInk : b.ink} /> : null}
            {/* Etiquetas cortas: en una línea y, si no caben, se reducen un poco (el nombre completo va en accessibilityLabel) */}
            <Txt
              variant={b.font}
              size={b.size}
              color={on ? b.activeInk : b.ink}
              numberOfLines={wrap ? undefined : 1}
              adjustsFontSizeToFit={!wrap}
              minimumFontScale={0.7}
              style={[{ textAlign: 'center' }, b.upper ? { textTransform: 'uppercase', letterSpacing: b.spacing } : null]}
            >
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, style, ...rest }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="label">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.colors.muted}
        selectionColor={t.colors.accent}
        {...rest}
        style={[
          {
            minHeight: t.touch,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: controlRadius(t),
            borderWidth: Math.max(t.borders.control, 1),
            borderColor: t.colors.control,
            backgroundColor: t.colors.field,
            color: t.colors.ink,
            fontSize: Math.max(16, t.type.minBody),
            letterSpacing: Math.max(16, t.type.minBody) * t.type.bodySpacing,
            ...fontStyle(t, t.fonts.body),
          },
          style,
        ]}
      />
    </View>
  );
}

// ---- Estados ----

export function Loading({ text }: { text?: string }) {
  const tone = useTone();
  const { t } = useI18n();
  const label = text ?? t('common.loading');
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }}
    >
      <ActivityIndicator size="small" color={tone.ink} />
      <Txt sub style={{ flexShrink: 1 }}>{label}</Txt>
    </View>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ gap: 10, paddingVertical: 6 }}>
      <Txt variant="strong">{message}</Txt>
      {onRetry ? <Button icon="refresh" label={t('btn.retry')} variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <View style={{ paddingVertical: 10 }}>
      <Txt sub>{text}</Txt>
    </View>
  );
}

/** Piloto: apagado es un aro vacío, encendido se rellena. */
export function Lamp({ on, color, size = 10 }: { on: boolean; color: string; size?: number }) {
  const t = useTheme();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1.5,
        backgroundColor: on ? color : 'transparent',
        borderColor: on ? color : t.colors.muted,
      }}
    />
  );
}

/** Icono del aviso: el símbolo va en tinta (contraste alto) dentro de un aro del color del estado; no depende del color. */
function StatusIcon({ kind, ring, ink }: { kind: Status['kind']; ring: string; ink: string }) {
  if (kind === 'busy') return <ActivityIndicator size="small" color={ink} />;
  return (
    <Svg width={26} height={26} viewBox="0 0 26 26" accessible={false}>
      <Circle cx={13} cy={13} r={11} stroke={ring} strokeWidth={2.5} fill="none" />
      {kind === 'ok' ? (
        <Path d="M7.5 13.5l4 4 7-8" stroke={ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      ) : (
        <>
          <Path d="M13 7v7.5" stroke={ink} strokeWidth={2.8} strokeLinecap="round" />
          <Circle cx={13} cy={18.6} r={1.6} fill={ink} />
        </>
      )}
    </Svg>
  );
}

export function StatusBanner({ status, onDismiss }: { status: Status; onDismiss: () => void }) {
  const t = useTheme();
  const { t: tx } = useI18n();
  if (status.kind === 'idle') return null;
  const color = status.kind === 'error' ? t.colors.bad : status.kind === 'ok' ? t.colors.ok : t.colors.accent;
  const undo = status.undo;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion={status.kind === 'error' ? 'assertive' : 'polite'}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: t.space.screen,
        marginBottom: 8,
        backgroundColor: t.colors.field,
        borderRadius: Math.min(controlRadius(t), 20),
        borderWidth: Math.max(t.borders.control, 1),
        borderColor: t.colors.control,
      }}
    >
      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel={status.text}
        accessibilityHint={tx('status.dismissHint')}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: t.touch, paddingHorizontal: 14, paddingVertical: 10 }}
      >
        <StatusIcon kind={status.kind} ring={color} ink={t.colors.ink} />
        <Txt color={t.colors.ink} style={{ flexShrink: 1 }}>
          {status.text}
        </Txt>
      </Pressable>
      {undo ? (
        <Pressable
          onPress={undo}
          accessibilityRole="button"
          accessibilityLabel={tx('btn.undo')}
          style={{ minHeight: t.touch, minWidth: t.touch, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}
        >
          <Icon name="undo" size={22} color={t.colors.ink} />
          <Txt variant="strong" color={t.colors.ink} style={{ textDecorationLine: 'underline' }}>
            {tx('btn.undo')}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

// ---- Pantallas ----

/** Ancho máximo cómodo del contenido en tableta (una columna / dos columnas). */
const MAX_NARROW = 760;
const MAX_WIDE = 1180;

export function Screen({ children, refreshing = false, onRefresh, wide = false }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void; wide?: boolean }) {
  const t = useTheme();
  const layout = useLayoutClass();
  const tablet = layout === 'tablet';
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[
        { paddingHorizontal: t.space.screen, paddingTop: 14, paddingBottom: 24, gap: t.space.gap },
        tablet ? { width: '100%', maxWidth: (wide ? MAX_WIDE : MAX_NARROW) + t.space.screen * 2, alignSelf: 'center' } : null,
      ]}
      keyboardShouldPersistTaps="handled"
      // iPad y tabletas: el campo que se escribe se desplaza sobre el teclado (en Android lo hace el modo «resize»)
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={t.colors.ink}
            colors={[t.colors.accent]}
            progressBackgroundColor={t.colors.field}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

/**
 * Tarjetas en una columna (móvil, en el orden de la lista) o en dos (tableta, cada una en la columna que se indica).
 * Cada columna conserva el orden relativo de sus tarjetas.
 */
export function Columns({ items }: { items: { col: 0 | 1; node: ReactNode }[] }) {
  const t = useTheme();
  const layout = useLayoutClass();
  if (layout === 'phone') {
    return (
      <>
        {items.map((x, i) => (
          <Fragment key={i}>{x.node}</Fragment>
        ))}
      </>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.space.gap }}>
      {[0, 1].map((c) => (
        <View key={c} style={{ flex: 1, gap: t.space.gap }}>
          {items
            .filter((x) => x.col === c)
            .map((x, i) => (
              <Fragment key={i}>{x.node}</Fragment>
            ))}
        </View>
      ))}
    </View>
  );
}

export function SettingsButton() {
  const t = useTheme();
  const nav = useNav();
  const { t: tx } = useI18n();
  return (
    <Pressable
      onPress={nav.openSettings}
      accessibilityRole="button"
      accessibilityLabel={tx('nav.settings')}
      style={({ pressed }) => ({ width: t.touch, height: t.touch, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name="settings" size={26} color={t.colors.ink} />
    </Pressable>
  );
}

/** Cabecera de las pantallas: título, subtítulo y acceso a ajustes. Las pantallas que se abren desde «Más» llevan además un botón para volver. */
export function ScreenHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const t = useTheme();
  const nav = useNav();
  const { t: tx } = useI18n();
  const canGoBack = nav.sub !== null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: t.space.screen,
        paddingTop: 6,
        paddingBottom: 6,
      }}
    >
      <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {canGoBack ? (
          <Pressable
            onPress={nav.back}
            accessibilityRole="button"
            accessibilityLabel={tx(nav.tab === 'more' ? 'nav.backToMore' : 'nav.backToPanel')}
            style={({ pressed }) => ({ width: t.touch, height: t.touch, alignItems: 'center', justifyContent: 'center', marginLeft: -10, opacity: pressed ? 0.6 : 1 })}
          >
            <Icon name="back" size={28} color={t.colors.ink} />
          </Pressable>
        ) : null}
        <View style={{ flexShrink: 1 }}>
          <Txt variant="display" size={t.family === 'industrial' ? 40 : 30} color={t.colors.ink} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {title}
          </Txt>
          {subtitle ? <Txt variant="label">{subtitle}</Txt> : null}
        </View>
      </View>
      <SettingsButton />
    </View>
  );
}

/**
 * Aviso destacado dentro de una pantalla (privacidad, advertencias). Lleva icono y borde grueso: no depende del color.
 * `alert` lo anuncia a los lectores de pantalla al aparecer.
 */
export function Callout({ children, alert = false }: { children: ReactNode; alert?: boolean }) {
  const t = useTheme();
  return (
    <View
      accessibilityRole={alert ? 'alert' : undefined}
      accessibilityLiveRegion={alert ? 'polite' : undefined}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        padding: 12,
        borderRadius: Math.min(controlRadius(t), 14),
        borderWidth: Math.max(t.borders.control, 2),
        borderColor: t.colors.ink,
        backgroundColor: t.colors.field,
      }}
    >
      <Svg width={24} height={24} viewBox="0 0 26 26" accessible={false}>
        <Circle cx={13} cy={13} r={11} stroke={t.colors.ink} strokeWidth={2.5} fill="none" />
        <Path d="M13 7v7.5" stroke={t.colors.ink} strokeWidth={2.8} strokeLinecap="round" />
        <Circle cx={13} cy={18.6} r={1.6} fill={t.colors.ink} />
      </Svg>
      {/* El fondo del aviso es el de los campos, no el de la tarjeta que lo contiene: el texto usa siempre los colores del tema */}
      <ToneContext.Provider value={{ ink: t.colors.ink, sub: t.colors.muted }}>
        <View style={{ flex: 1, gap: 4 }}>{children}</View>
      </ToneContext.Provider>
    </View>
  );
}

/** Fila con casilla (marcar o desmarcar un ajuste). El estado es la casilla con tilde y el rol «checkbox», no solo el color. */
export function CheckRow({
  label,
  hint,
  checked,
  onChange,
  accessibilityLabel,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={hint}
      accessibilityState={{ checked }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 4 }}
    >
      <CheckBox checked={checked} />
      <Txt style={{ flexShrink: 1 }}>{label}</Txt>
    </Pressable>
  );
}

type IconButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  accessibilityHint?: string;
  /** Nombre completo para el lector de pantalla si el nombre visible es corto («Borrar» -> «Borrar tarea X»). */
  accessibilityLabel?: string;
  /** Sin marco ni fondo (acciones dentro de una fila, como Borrar). */
  bare?: boolean;
  /** Color del icono (por omisión, la tinta del tema). La hucha es siempre rosa. */
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Botón de acceso: icono arriba y nombre debajo, centrados. Zona táctil >= 48 px. El nombre pasa a dos líneas y se encoge un poco
 * (nunca se corta) para caber en es/en/fr y con letra grande. El icono es decorativo: el lector de pantalla solo dice el nombre.
 */
export function IconButton({ icon, label, onPress, disabled = false, accessibilityHint, accessibilityLabel, bare = false, color, style }: IconButtonProps) {
  const t = useTheme();
  const tone = useTone();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        {
          minWidth: bare ? 56 : t.touch,
          minHeight: bare ? 56 : Math.max(t.touch, 76),
          paddingHorizontal: 6,
          paddingVertical: 8,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          borderRadius: Math.min(t.radii.card, 20),
          borderWidth: bare ? 0 : Math.max(t.borders.control, 1.5),
          borderColor: t.colors.control,
          backgroundColor: bare ? 'transparent' : t.colors.field,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <Icon name={icon} size={bare ? 26 : 32} color={color ?? tone.ink} />
      <Txt
        variant={bare ? 'label' : 'strong'}
        size={bare ? 13 : 14}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={{ flexShrink: 1, textAlign: 'center' }}
      >
        {label}
      </Txt>
    </Pressable>
  );
}

/** Rejilla de IconButton: se reparte en columnas según el ancho (más en pantallas anchas) y con letra grande baja a 2 columnas. */
export function IconGrid({ children, columns }: { children: ReactNode; columns?: number }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const large = useLargeText();
  const cols = columns ?? (width >= 700 ? 6 : large ? 2 : 3);
  const list = Children.toArray(children);
  const gap = t.space.gap;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {list.map((c, i) => (
        <View key={i} style={{ flexBasis: `${100 / cols - 2.5}%`, flexGrow: 1, minWidth: 96 }}>
          {c}
        </View>
      ))}
    </View>
  );
}

/** Filas grandes de menú (pantalla «Más»): texto, una línea de ayuda y flecha. */
export function MenuRow({ icon, title, hint, onPress }: { icon: IconName; title: string; hint: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 64,
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderRadius: Math.min(t.radii.card, 20),
        borderWidth: Math.max(t.borders.card, 1.5),
        borderColor: t.colors.control,
        backgroundColor: t.colors.field,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Icon name={icon} size={32} color={t.colors.ink} />
      <View style={{ flex: 1 }}>
        <Txt variant="strong">{title}</Txt>
        <Txt variant="label">{hint}</Txt>
      </View>
      <Icon name="next" size={24} color={t.colors.ink} />
    </Pressable>
  );
}

/** Barra de progreso (decorativa: el valor se anuncia en el texto de al lado). */
export function ProgressBar({ percent }: { percent: number }) {
  const t = useTheme();
  const tone = useTone();
  const w = Math.max(3, Math.min(100, percent));
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ height: 12, borderRadius: 6, borderWidth: 2, borderColor: tone.ink, overflow: 'hidden', backgroundColor: 'transparent' }}
    >
      <View style={{ width: `${w}%`, height: '100%', backgroundColor: t.colors.accent }} />
    </View>
  );
}

/** Inicial de una persona en un círculo o cuadrado de color estable. */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const t = useTheme();
  const pick = t.avatars[hashText(name) % t.avatars.length];
  const round = t.family === 'hogar';
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: round ? size / 2 : t.family === 'pro' ? 10 : t.radii.control,
        backgroundColor: pick.bg,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: t.family === 'industrial' || t.family === 'lectura' ? t.borders.control : 0,
        borderColor: t.family === 'lectura' ? t.colors.control : t.colors.ink,
      }}
    >
      <Txt variant={round ? 'display' : 'strong'} size={Math.round(size * (round ? 0.46 : 0.4))} color={pick.ink} style={{ lineHeight: Math.round(size * 0.55) }}>
        {initial(name)}
      </Txt>
    </View>
  );
}
