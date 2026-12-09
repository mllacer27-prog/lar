import { View } from 'react-native';
import { useI18n } from '../i18n/LangContext';
import { useTheme } from '../ThemeContext';
import { IconButton, Txt } from '../ui';
import { monthLabel } from './format';

/** Mes anterior / mes actual / mes siguiente. */
export function MonthNav({ month, onPrev, onNext, canNext = true }: { month: string; onPrev: () => void; onNext: () => void; canNext?: boolean }) {
  const { t: tx, lang } = useI18n();
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <IconButton bare icon="back" label={tx('money.prevMonth')} onPress={onPrev} style={{ minWidth: 72 }} />
      <Txt variant="display" size={24} accessibilityRole="header" accessibilityLiveRegion="polite" style={{ flexShrink: 1, textAlign: 'center' }} color={t.cards.lights.ink}>
        {monthLabel(month, lang)}
      </Txt>
      <IconButton bare icon="next" label={tx('money.nextMonth')} onPress={onNext} disabled={!canNext} style={{ minWidth: 72 }} />
    </View>
  );
}

/** Fila «etiqueta ... valor» que se lee de una vez. */
export function Row({ label, value, strong = false, hint }: { label: string; value: string; strong?: boolean; hint?: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}${hint ? `. ${hint}` : ''}`} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, paddingVertical: 4 }}>
      <Txt variant={strong ? 'strong' : 'body'} style={{ flexShrink: 1 }} accessible={false}>
        {label}
      </Txt>
      <View style={{ alignItems: 'flex-end', flexShrink: 0 }} accessible={false}>
        <Txt variant="strong" accessible={false}>{value}</Txt>
        {hint ? <Txt variant="label" accessible={false}>{hint}</Txt> : null}
      </View>
    </View>
  );
}
