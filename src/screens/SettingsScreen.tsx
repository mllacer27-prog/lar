// Ajustes: idioma, tema (familia visual), modo (claro, oscuro, automático) y servidor.
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import type { Config } from '../config';
import { useI18n } from '../i18n/LangContext';
import { LANG_PREFS, type LangPref } from '../i18n';
import { useTheme, useThemePrefs } from '../ThemeContext';
import {
  buildTokens,
  FAMILIES,
  FAMILY_HINT,
  FAMILY_LABEL,
  MODE_LABEL,
  MODES,
  type ThemeFamily,
} from '../themes';
import { IS_SECURE_STORE } from '../secureStorage';
import { useWallFrame } from '../wallframe';
import { Button, Callout, Card, CheckRow, Field, Segmented, Txt } from '../ui';

const MODE_ICON = { auto: 'settings', light: 'sun', dark: 'moon' } as const;

// Versión de prueba (EXPO_PUBLIC_DEMO=1): en lugar de servidor y clave se muestra «Versión de prueba: datos de ejemplo». Sin la variable, null y el módulo no entra en el build.
const DemoSettingsCard = process.env.EXPO_PUBLIC_DEMO === '1' ? (require('../demo/DemoUi') as typeof import('../demo/DemoUi')).DemoSettingsCard : null;

function FamilyOption({ family, selected, onPick }: { family: ThemeFamily; selected: boolean; onPick: () => void }) {
  const t = useTheme();
  const { t: tx } = useI18n();
  const p = buildTokens(family, t.scheme);
  return (
    <Pressable
      onPress={onPick}
      accessibilityRole="radio"
      accessibilityLabel={tx('theme.a11y', { name: tx(FAMILY_LABEL[family]), hint: tx(FAMILY_HINT[family]) })}
      accessibilityState={{ selected, checked: selected }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        minHeight: 64,
        padding: 12,
        borderRadius: Math.min(t.radii.card, 20),
        // Elegido = contorno grueso de tinta + marca de verificación (no solo el color)
        borderWidth: selected ? 3 : 1.5,
        borderColor: selected ? t.colors.ink : t.colors.control,
        backgroundColor: t.colors.field,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          flexDirection: 'row',
          width: 66,
          height: 44,
          overflow: 'hidden',
          borderRadius: Math.min(p.radii.card, 12),
          borderWidth: 1,
          borderColor: t.colors.control,
        }}
      >
        <View style={{ flex: 1, backgroundColor: p.colors.bg }} />
        <View style={{ flex: 1, backgroundColor: p.cards.lights.bg }} />
        <View style={{ flex: 1, backgroundColor: p.colors.accent }} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt variant="strong">{tx(FAMILY_LABEL[family])}</Txt>
        <Txt variant="label">{tx(FAMILY_HINT[family])}</Txt>
      </View>
      {selected ? (
        <Svg width={24} height={24} viewBox="0 0 24 24" accessible={false}>
          <Path d="M5 12.5l4.5 4.5L19 7" stroke={t.colors.ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      ) : null}
    </Pressable>
  );
}

export function SettingsScreen({
  draft,
  onDraft,
  onSave,
  onClose,
  configured,
  nfcOk,
  user,
}: {
  draft: Config;
  onDraft: (c: Config) => void;
  onSave: () => void;
  onClose: (() => void) | null;
  configured: boolean;
  nfcOk: boolean;
  user: string | null;
}) {
  const t = useTheme();
  const { t: tx, pref, setPref, detected } = useI18n();
  const wall = useWallFrame();
  const insets = useSafeAreaInsets();
  const { prefs, setFamily, setMode } = useThemePrefs();
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingHorizontal: t.space.screen,
          paddingTop: 6,
          paddingBottom: 6,
        }}
      >
        <View style={{ flexShrink: 1 }}>
          <Txt variant="display" size={t.family === 'industrial' ? 40 : 30} color={t.colors.ink} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {tx('settings.title')}
          </Txt>
          <Txt variant="label">{tx('settings.subtitle')}</Txt>
        </View>
        {onClose ? <Button icon="close" label={tx('btn.close')} variant="secondary" onPress={onClose} /> : null}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: t.space.screen, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 16) + 24, gap: t.space.gap }}
      >
        <Card kind="lights" title={tx('settings.language')} heading>
          <View style={{ gap: 8 }}>
            <Segmented<LangPref>
              label={tx('settings.languageA11y')}
              options={LANG_PREFS.map((p) => ({ id: p, label: tx(`seg.lang.${p}`), icon: 'globe' as const }))}
              value={pref}
              onChange={setPref}
            />
            {pref === 'auto' ? <Txt variant="label">{tx('settings.langAutoNote', { lang: tx(`lang.name.${detected}`) })}</Txt> : null}
          </View>
        </Card>

        <Card kind="lights" title={tx('settings.appearance')} heading>
          <View style={{ gap: 12 }}>
            <View accessibilityRole="radiogroup" accessibilityLabel={tx('settings.theme')} style={{ gap: 10 }}>
              {FAMILIES.map((f) => (
                <FamilyOption key={f} family={f} selected={prefs.family === f} onPick={() => setFamily(f)} />
              ))}
            </View>
            <View style={{ gap: 6 }}>
              <Txt variant="label">{tx('settings.mode')}</Txt>
              <Segmented
                label={tx('settings.modeA11y')}
                options={MODES.map((m) => ({ id: m, label: tx(MODE_LABEL[m]), icon: MODE_ICON[m] }))}
                value={prefs.mode}
                onChange={setMode}
              />
              {prefs.mode === 'auto' ? <Txt variant="label">{tx('settings.modeAutoNote')}</Txt> : null}
            </View>
          </View>
        </Card>

        <Card kind="lights" title={tx('settings.wall')} heading>
          <View style={{ gap: 8 }}>
            <CheckRow label={tx('settings.wallLabel')} checked={wall.on} onChange={wall.setOn} />
            <Txt variant="label">{tx('settings.wallHint')}</Txt>
            {wall.supported ? null : <Txt variant="label">{tx('settings.wallNoWeb')}</Txt>}
          </View>
        </Card>

        {DemoSettingsCard ? (
          <DemoSettingsCard />
        ) : (
          <>
            {IS_SECURE_STORE ? null : (
              <Callout alert>
                <Txt variant="strong">{tx('settings.webStoreTitle')}</Txt>
                <Txt>{tx('settings.webStoreBody')}</Txt>
              </Callout>
            )}

            <Card kind="lights" title={tx('settings.server')} heading>
              <View style={{ gap: 12 }}>
                {!configured ? <Txt>{tx('settings.connectPrompt')}</Txt> : null}
                {user ? <Txt variant="label">{tx('settings.connectedAs', { user })}</Txt> : null}
                <Field
                  label={tx('settings.urlLabel')}
                  value={draft.backendUrl}
                  onChangeText={(v) => onDraft({ ...draft, backendUrl: v })}
                  placeholder={tx('settings.urlPlaceholder')}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  returnKeyType="next"
                />
                <Field
                  label={tx('settings.keyLabel')}
                  value={draft.apiKey}
                  onChangeText={(v) => onDraft({ ...draft, apiKey: v })}
                  placeholder={tx('settings.keyPlaceholder')}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    if (draft.backendUrl.trim().length > 0 && draft.apiKey.trim().length > 0) onSave();
                  }}
                />
                <Button icon="save" label={tx('btn.save')} onPress={onSave} disabled={draft.backendUrl.trim().length === 0 || draft.apiKey.trim().length === 0} />
              </View>
            </Card>
          </>
        )}

        {!nfcOk ? (
          <Card kind="lights" title={tx('settings.nfcTitle')}>
            <Txt>{tx(Platform.OS === 'web' ? 'settings.nfcWeb' : 'settings.nfcMissing')}</Txt>
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}
