import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { LightsCard, lightsOnCount } from '../cards';
import { useData } from '../data';
import { useI18n } from '../i18n/LangContext';
import { Button, Screen, ScreenHeader } from '../ui';

export function LightsScreen() {
  const d = useData();
  const { t, plural } = useI18n();
  const [pulling, setPulling] = useState(false);
  const [busy, setBusy] = useState<'on' | 'off' | null>(null);
  const reload = d.reloadHome;
  const onRefresh = useCallback(() => {
    setPulling(true);
    reload().finally(() => setPulling(false));
  }, [reload]);

  const all = async (on: boolean): Promise<void> => {
    setBusy(on ? 'on' : 'off');
    await d.setAllLights(on);
    setBusy(null);
  };

  const total = d.lights.length;
  const onCount = lightsOnCount(d.lights);
  const subtitle = d.home.data === null ? undefined : plural('lights.summary_n', onCount, { on: onCount, total });

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={t('lights.title')} subtitle={subtitle} />
      <Screen refreshing={pulling} onRefresh={onRefresh}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Button icon="bulb" label={t('btn.allOn')} grow busy={busy === 'on'} disabled={busy !== null || total === 0} onPress={() => void all(true)} style={{ minWidth: 140 }} />
          <Button icon="power" label={t('btn.allOff')} variant="secondary" grow busy={busy === 'off'} disabled={busy !== null || total === 0} onPress={() => void all(false)} style={{ minWidth: 140 }} />
        </View>
        <LightsCard />
      </Screen>
    </View>
  );
}
