import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { actionLabel, describeResult, errorText, fetchDevices, runCommand, type Action, type Device } from './api';
import type { Config } from './config';
import { useI18n } from './i18n/LangContext';
import { createAndWriteSticker } from './stickers';
import { useTheme } from './ThemeContext';
import type { Status } from './types';
import { Button, Card, CheckBox, Empty, Field, Lamp, rowLine, Segmented, Txt } from './ui';

type Props = {
  cfg: Config;
  nfcOk: boolean;
  onStatus: (s: Status) => void;
};

const ACTIONS: { id: Action; label: 'seg.action.on' | 'seg.action.off' | 'seg.action.toggle' }[] = [
  { id: 'on', label: 'seg.action.on' },
  { id: 'off', label: 'seg.action.off' },
  { id: 'toggle', label: 'seg.action.toggle' },
];

const MAX_DEVICES = 20; // límite del servidor por pegatina

export function CreateOrder({ cfg, nfcOk, onStatus }: Props) {
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const [devices, setDevices] = useState<Device[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [action, setAction] = useState<Action>('off');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    onStatus({ kind: 'busy', text: tx('order.loadingDevices') });
    try {
      setDevices(await fetchDevices(cfg));
      onStatus({ kind: 'idle', text: '' });
    } catch (e) {
      onStatus({ kind: 'error', text: errorText(e) });
    }
  }, [cfg, onStatus, tx]);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const tooMany = selected.length > MAX_DEVICES;
  const ready = selected.length > 0 && !tooMany && !busy;

  const firstName = devices.find((d) => d.id === selected[0])?.name ?? '';
  const suggested = (
    selected.length > 1
      ? tx('order.suggestMore', { action: actionLabel(action), name: firstName, n: selected.length - 1 })
      : tx('order.suggest', { action: actionLabel(action), name: firstName })
  )
    .trim()
    .slice(0, 40);
  const finalName = name.trim() || suggested;

  const test = async () => {
    onStatus({ kind: 'busy', text: tx('order.testing') });
    try {
      onStatus(describeResult(await runCommand(cfg, action, selected), selected.length));
    } catch (e) {
      onStatus({ kind: 'error', text: errorText(e) });
    }
  };

  const write = async () => {
    setBusy(true);
    const ok = await createAndWriteSticker(cfg, { name: finalName, action, deviceIds: selected }, onStatus);
    setBusy(false);
    if (ok) setName('');
  };

  return (
    <View style={{ flex: 1, paddingHorizontal: t.space.screen, paddingBottom: 12, gap: 12 }}>
      <View style={{ gap: 6 }}>
        <Txt variant="label">{tx('order.whatToDo')}</Txt>
        <Segmented
          label={tx('order.whatToDo')}
          options={ACTIONS.map((a) => ({ id: a.id, label: tx(a.label) }))}
          value={action}
          onChange={setAction}
        />
      </View>

      <Txt variant="label">{tx('order.whichDevices')}</Txt>
      <Card kind="lights" style={{ flex: 1, minHeight: 160, padding: 0, paddingTop: 0, overflow: 'hidden' }}>
        <FlatList
          data={devices}
          keyExtractor={(d) => d.id}
          refreshing={false}
          onRefresh={load}
          ListEmptyComponent={
            <View style={{ padding: 16 }}>
              <Empty text={tx('order.noDevices')} />
            </View>
          }
          renderItem={({ item, index }) => {
            const on = selected.includes(item.id);
            return (
              <Pressable
                onPress={() => toggle(item.id)}
                accessibilityRole="checkbox"
                accessibilityLabel={item.online ? item.name : tx('order.offlineA11y', { name: item.name })}
                accessibilityState={{ checked: on }}
                style={[
                  { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, minHeight: Math.max(56, t.touch) },
                  rowLine(t, index),
                ]}
              >
                <CheckBox checked={on} />
                <View style={{ flex: 1 }}>
                  <Txt sub={!item.online}>{item.name}</Txt>
                  {!item.online ? <Txt variant="label">{tx('common.offline')}</Txt> : null}
                </View>
                <Lamp on={item.online} color={t.colors.ok} />
              </Pressable>
            );
          }}
        />
      </Card>

      <Field label={tx('order.nameLabel')} value={name} onChangeText={setName} placeholder={suggested || tx('order.namePlaceholder')} maxLength={40} autoCapitalize="sentences" returnKeyType="done" />
      <Txt
        variant="label"
        color={tooMany ? t.colors.bad : t.colors.muted}
        accessibilityRole={tooMany ? 'alert' : undefined}
        accessibilityLiveRegion={tooMany ? 'assertive' : undefined}
      >
        {selected.length === 0
          ? tx('order.pick')
          : tooMany
            ? tx('order.tooMany', { max: MAX_DEVICES })
            : tx('order.note')}
      </Txt>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Button icon="play" label={tx('btn.test')} variant="secondary" grow onPress={test} disabled={!ready} style={{ minWidth: 120 }} />
        <Button icon="nfc" label={tx('btn.writeSticker')} grow busy={busy} onPress={write} disabled={!ready || !nfcOk} style={{ minWidth: 140 }} />
      </View>
    </View>
  );
}
