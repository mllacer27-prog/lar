// Teclado numérico propio para el PIN: teclas grandes (≥ 56 px), con etiqueta para lectores de pantalla.
// Las cifras escritas viven solo en el estado de este componente; nunca se anuncian en voz alta (solo cuántas hay), ni se escriben en logs.
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useI18n } from '../i18n/LangContext';
import { Icon } from '../icons';
import { useTheme } from '../ThemeContext';
import { Button, Txt } from '../ui';
import { PIN_MAX, PIN_MIN } from './pin';

export function PinPad({ title, hint, error, disabled = false, busy = false, submitLabel, onSubmit }: { title: string; hint?: string; error?: string | null; disabled?: boolean; busy?: boolean; submitLabel: string; onSubmit: (pin: string) => void }) {
  const t = useTheme();
  const { t: tx, plural } = useI18n();
  const [pin, setPin] = useState('');
  const off = disabled || busy;
  const press = (d: string) => {
    if (off) return;
    setPin((p) => (p.length < PIN_MAX ? p + d : p));
  };
  const key = (label: string, onPress: () => void, a11y: string, icon?: 'back') => (
    <Pressable
      key={a11y}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 60,
        minWidth: 56,
        borderRadius: Math.min(t.radii.control, 18),
        borderWidth: Math.max(t.borders.control, 1.5),
        borderColor: t.colors.control,
        backgroundColor: t.colors.field,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: off ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={28} color={t.colors.ink} /> : <Txt variant="display" size={28} accessible={false}>{label}</Txt>}
    </Pressable>
  );
  const rows = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']];
  return (
    <View style={{ gap: 14, alignItems: 'stretch', maxWidth: 360, width: '100%', alignSelf: 'center' }}>
      <Txt variant="display" size={26} accessibilityRole="header" style={{ textAlign: 'center' }}>{title}</Txt>
      {hint ? <Txt style={{ textAlign: 'center' }}>{hint}</Txt> : null}
      <View
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={plural('pin.entered_n', pin.length)}
        style={{ flexDirection: 'row', justifyContent: 'center', gap: 12, minHeight: 28 }}
      >
        {Array.from({ length: PIN_MAX }, (_, i) => (
          <View
            key={i}
            style={{
              width: 18,
              height: 18,
              borderRadius: 9,
              borderWidth: 2.5,
              borderColor: t.colors.ink,
              backgroundColor: i < pin.length ? t.colors.ink : 'transparent',
            }}
          />
        ))}
      </View>
      {error ? (
        <Txt color={t.colors.bad} accessibilityRole="alert" style={{ textAlign: 'center' }}>{error}</Txt>
      ) : null}
      <View style={{ gap: 10 }}>
        {rows.map((r) => (
          <View key={r[0]} style={{ flexDirection: 'row', gap: 10 }}>
            {r.map((d) => key(d, () => press(d), d))}
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {key('', () => setPin((p) => p.slice(0, -1)), tx('pin.backspace'), 'back')}
          {key('0', () => press('0'), '0')}
          {key('C', () => setPin(''), tx('pin.clear'))}
        </View>
      </View>
      <Button
        icon="unlock"
        label={submitLabel}
        busy={busy}
        disabled={disabled || pin.length < PIN_MIN}
        onPress={() => {
          const p = pin;
          setPin('');
          onSubmit(p);
        }}
        accessibilityHint={tx('pin.lengthHint', { min: PIN_MIN, max: PIN_MAX })}
      />
    </View>
  );
}
