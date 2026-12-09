import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '../alert';
import type { ShopItem } from '../api';
import { Body } from '../cards';
import { useData } from '../data';
import { useI18n } from '../i18n/LangContext';
import { Button, Card, CheckBox, Empty, Field, rowLine, Screen, ScreenHeader, Toggle, Txt } from '../ui';
import { useTheme } from '../ThemeContext';

function ShopRow({ item, index, onToggle, onDelete }: { item: ShopItem; index: number; onToggle: () => void; onDelete: () => void }) {
  const t = useTheme();
  const { t: tx } = useI18n();
  return (
    <Pressable
      onPress={onToggle}
      // Borrar es inmediato y el aviso ofrece «Deshacer»: no hace falta confirmar
      onLongPress={onDelete}
      accessibilityRole="switch"
      accessibilityLabel={item.once ? tx('shop.rowLabelOnce', { name: item.name }) : tx('shop.rowLabel', { name: item.name })}
      accessibilityHint={tx('shop.rowHint')}
      accessibilityState={{ checked: item.low }}
      accessibilityActions={[{ name: 'delete', label: tx('shop.deleteAction') }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'delete') onDelete();
      }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          minHeight: 52,
          paddingVertical: t.family === 'hogar' || t.family === 'lectura' ? 8 : 10,
        },
        rowLine(t, index),
      ]}
    >
      <View style={{ flexShrink: 1 }}>
        <Txt>{item.name}</Txt>
        {item.once ? <Txt variant="label">{tx('shop.once')}</Txt> : null}
      </View>
      <Toggle on={item.low} labels={{ on: tx('toggle.low'), off: tx('toggle.stocked') }} />
    </Pressable>
  );
}

export function ShopScreen() {
  const d = useData();
  const { t, plural } = useI18n();
  const [pulling, setPulling] = useState(false);
  const [name, setName] = useState('');
  const [once, setOnce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [buying, setBuying] = useState(false);

  const reload = d.reloadShop;
  const onRefresh = useCallback(() => {
    setPulling(true);
    reload().finally(() => setPulling(false));
  }, [reload]);

  const items = d.shop.data ?? [];
  const lowCount = items.filter((x) => x.low).length;
  const ready = name.trim().length > 0 && !busy;

  const add = async (): Promise<void> => {
    if (!ready) return;
    setBusy(true);
    const err = await d.addShop(name.trim(), once);
    setBusy(false);
    if (err === null) {
      setName('');
      setOnce(false);
    }
  };

  const bought = (): void => {
    // Única confirmación: borra de golpe los productos «solo esta vez» y no se puede deshacer con un toque
    Alert.alert(t('shop.boughtTitle'), t('shop.boughtBody'), [
      { text: t('btn.cancel'), style: 'cancel' },
      {
        text: t('btn.bought'),
        onPress: () => {
          setBuying(true);
          d.markBought().finally(() => setBuying(false));
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={t('shop.title')} subtitle={d.shop.data === null ? undefined : plural('shop.toBuy_n', lowCount)} />
      <Screen refreshing={pulling} onRefresh={onRefresh}>
        <Card kind="shop" title={t('shop.thisWeek')}>
          <View style={{ gap: 12 }}>
            <Txt>{lowCount === 0 ? t('shop.nothingMarked') : `${plural('shop.marked_n', lowCount)} ${t('shop.mailNote')}`}</Txt>
            <Button icon="check" label={t('btn.bought')} disabled={lowCount === 0} busy={buying} onPress={bought} />
          </View>
        </Card>

        <Card kind="lights" title={t('shop.add')} heading>
          <View style={{ gap: 12 }}>
            {/* Intro añade y el campo conserva el foco: se pueden apuntar varios productos seguidos */}
            <Field
              label={t('shop.productLabel')}
              value={name}
              onChangeText={setName}
              placeholder={t('shop.productPlaceholder')}
              maxLength={60}
              autoCapitalize="sentences"
              returnKeyType="done"
              submitBehavior="submit"
              onSubmitEditing={() => void add()}
            />
            <Pressable
              onPress={() => setOnce((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityLabel={t('shop.once')}
              accessibilityHint={t('shop.onceHint')}
              accessibilityState={{ checked: once }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
            >
              <CheckBox checked={once} />
              <Txt style={{ flexShrink: 1 }}>{t('shop.once')}</Txt>
            </Pressable>
            <Button icon="plus" label={t('btn.addToList')} busy={busy} disabled={!ready} onPress={() => void add()} />
          </View>
        </Card>

        <Body res={d.shop} retry={d.reloadShop} what="shop">
          {(all) => {
            const low = all.filter((x) => x.low);
            const rest = all.filter((x) => !x.low);
            if (all.length === 0) {
              return (
                <Card kind="tasks">
                  <Empty text={t('shop.empty')} />
                </Card>
              );
            }
            return (
              <View style={{ gap: 14 }}>
                {low.length > 0 ? (
                  <Card kind="tasks" title={t('shop.running')} meta={String(low.length)}>
                    {low.map((it, i) => (
                      <ShopRow key={it.id} item={it} index={i} onToggle={() => void d.toggleLow(it.id)} onDelete={() => void d.removeShop(it.id)} />
                    ))}
                  </Card>
                ) : null}
                {rest.length > 0 ? (
                  <Card kind="lights" title={t('shop.atHome')} meta={String(rest.length)}>
                    {rest.map((it, i) => (
                      <ShopRow key={it.id} item={it} index={i} onToggle={() => void d.toggleLow(it.id)} onDelete={() => void d.removeShop(it.id)} />
                    ))}
                  </Card>
                ) : null}
                <Txt variant="label" style={{ textAlign: 'center' }}>
                  {t('shop.footer')}
                </Txt>
              </View>
            );
          }}
        </Body>
      </Screen>
    </View>
  );
}

