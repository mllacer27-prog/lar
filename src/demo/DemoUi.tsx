// Piezas de interfaz de la versión de prueba (build con EXPO_PUBLIC_DEMO=1): cartel permanente, botón de opinión, aviso del PIN y tarjeta de Ajustes.
// Solo se cargan con require() detrás de `process.env.EXPO_PUBLIC_DEMO === '1'`, así que no entran en el build normal.
import { Pressable, View } from 'react-native';
import { useI18n } from '../i18n/LangContext';
import { useTheme } from '../ThemeContext';
import { Callout, Card, Txt } from '../ui';
import { DEMO_PIN, DEMO_PIN_RECORD } from './mockServer';

/** Enlace del formulario de opinión: solo si EXPO_PUBLIC_FEEDBACK_URL existe y es http(s). Si no, el botón no se muestra. */
function feedbackUrl(): string | null {
  const raw = process.env.EXPO_PUBLIC_FEEDBACK_URL;
  const url = typeof raw === 'string' ? raw.trim() : '';
  return /^https?:\/\/\S+$/i.test(url) ? url : null;
}

function openFeedback(url: string): void {
  try {
    // «noopener»: la pestaña nueva no recibe referencia a esta página
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch {
    // navegador sin ventanas emergentes: no hay nada más que hacer
  }
}

/** Franja fija en la parte superior (dentro del flujo: no tapa botones ni la barra de pestañas). */
export function DemoBanner() {
  const t = useTheme();
  const { t: tx } = useI18n();
  const url = feedbackUrl();
  return (
    <View
      accessibilityRole="summary"
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        columnGap: 12,
        paddingHorizontal: 12,
        paddingVertical: 3,
        backgroundColor: t.colors.field,
        borderBottomWidth: 1,
        borderBottomColor: t.colors.control,
      }}
    >
      <Txt variant="label" size={12} color={t.colors.ink} style={{ textAlign: 'center', flexShrink: 1 }}>
        {tx('demo.banner')}
      </Txt>
      {url ? (
        <Pressable
          onPress={() => openFeedback(url)}
          accessibilityRole="link"
          accessibilityLabel={tx('demo.feedback')}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, paddingVertical: 2 })}
        >
          <Txt variant="strong" size={12} color={t.colors.ink} style={{ textDecorationLine: 'underline' }}>
            {tx('demo.feedback')}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Aviso visible con el PIN de la demo. Se oculta si el PIN ya no es el de la demo (`hash` = huella del PIN actual). */
export function DemoPinNotice({ hash }: { hash?: string }) {
  const { t: tx } = useI18n();
  if (hash !== undefined && hash !== DEMO_PIN_RECORD.hash) return null;
  return (
    <Callout>
      <Txt variant="strong">{tx('demo.pin', { pin: DEMO_PIN })}</Txt>
      <Txt>{tx('demo.pinHint')}</Txt>
    </Callout>
  );
}

/** Sustituye a las tarjetas de servidor y de «navegador sin almacén seguro» en Ajustes. */
export function DemoSettingsCard() {
  const { t: tx } = useI18n();
  return (
    <Card kind="lights" title={tx('demo.settingsTitle')} heading>
      <View style={{ gap: 8 }}>
        <Txt variant="strong">{tx('demo.settingsNote')}</Txt>
        <Txt>{tx('demo.settingsBody')}</Txt>
      </View>
    </Card>
  );
}
