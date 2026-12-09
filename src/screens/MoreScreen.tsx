// «Más»: lista de pantallas que no caben en la barra de pestañas, como filas grandes.
import { View } from 'react-native';
import type { IconName } from '../icons';
import { useI18n } from '../i18n/LangContext';
import type { PlainKey } from '../i18n';
import { useNav, type SubId } from '../nav';
import { Columns, MenuRow, Screen, ScreenHeader } from '../ui';

const ROWS: { id: SubId | 'settings'; icon: IconName; title: PlainKey; hint: PlainKey }[] = [
  { id: 'school', icon: 'school', title: 'more.school', hint: 'more.schoolHint' },
  { id: 'meals', icon: 'plate', title: 'more.meals', hint: 'more.mealsHint' },
  { id: 'emergency', icon: 'medical', title: 'more.emergency', hint: 'more.emergencyHint' },
  { id: 'stickers', icon: 'nfc', title: 'more.stickers', hint: 'more.stickersHint' },
  { id: 'security', icon: 'shield', title: 'more.security', hint: 'more.securityHint' },
  { id: 'news', icon: 'bell', title: 'more.news', hint: 'more.newsHint' },
  { id: 'settings', icon: 'settings', title: 'more.settings', hint: 'more.settingsHint' },
];

export function MoreScreen() {
  const nav = useNav();
  const { t } = useI18n();
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={t('more.title')} subtitle={t('more.subtitle')} />
      <Screen wide>
        <Columns
          items={ROWS.map((r, i) => ({
            col: (i % 2) as 0 | 1,
            node: <MenuRow icon={r.icon} title={t(r.title)} hint={t(r.hint)} onPress={() => (r.id === 'settings' ? nav.openSettings() : nav.open(r.id))} />,
          }))}
        />
      </Screen>
    </View>
  );
}
