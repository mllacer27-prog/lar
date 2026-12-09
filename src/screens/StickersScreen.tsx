// Pegatinas NFC: la pantalla anterior de la app (Orden y Escenas), conservada con el aspecto nuevo.
import { useCallback, useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Alert } from '../alert';
import { actionLabel, errorText, fetchScenes, fetchStickers, revokeSticker, type Scene, type StickerSummary } from '../api';
import type { Config } from '../config';
import { CreateOrder } from '../CreateOrder';
import { shortDate } from '../format';
import { useI18n } from '../i18n/LangContext';
import { createAndWriteSticker } from '../stickers';
import { useTheme } from '../ThemeContext';
import type { Status } from '../types';
import { Button, Callout, Card, ErrorNote, Loading, ScreenHeader, Segmented, Txt } from '../ui';

type Pane = 'order' | 'scenes' | 'list';

function ScenesPane({
  cfg,
  nfcOk,
  onStatus,
  onRunScene,
}: {
  cfg: Config;
  nfcOk: boolean;
  onStatus: (s: Status) => void;
  onRunScene: (id: string, label?: string) => void;
}) {
  const t = useTheme();
  const { t: tx } = useI18n();
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setScenes(await fetchScenes(cfg));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [cfg]);

  useEffect(() => {
    load();
  }, [load]);

  const writeSceneTag = async (scene: Scene) => {
    await createAndWriteSticker(cfg, { name: scene.name.slice(0, 40), scene: scene.id }, onStatus);
  };

  return (
    <FlatList
      data={scenes}
      keyExtractor={(x) => x.id}
      contentContainerStyle={{ paddingHorizontal: t.space.screen, paddingBottom: 16, gap: 12 }}
      refreshing={false}
      onRefresh={load}
      ListEmptyComponent={
        loading ? (
          <Card kind="lights">
            <Loading text={tx('stickers.loadingScenes')} />
          </Card>
        ) : error ? (
          <Card kind="lights">
            <ErrorNote message={tx('load.error.scenes', { error })} onRetry={load} />
          </Card>
        ) : (
          <Txt sub>{tx('stickers.noScenes')}</Txt>
        )
      }
      renderItem={({ item }) => (
        <Card kind="lights">
          <Txt variant="strong" size={18} style={{ marginBottom: 14 }}>
            {item.name}
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Button icon="play" label={tx('btn.run')} variant="secondary" grow onPress={() => onRunScene(item.id, item.name)} style={{ minWidth: 120 }} />
            <Button icon="nfc" label={tx('btn.writeSticker')} grow onPress={() => writeSceneTag(item)} disabled={!nfcOk} style={{ minWidth: 140 }} />
          </View>
        </Card>
      )}
    />
  );
}

function StickerListPane({ cfg, onStatus }: { cfg: Config; onStatus: (s: Status) => void }) {
  const t = useTheme();
  const { t: tx, plural, lang } = useI18n();
  const [items, setItems] = useState<StickerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await fetchStickers(cfg));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [cfg]);

  useEffect(() => {
    load();
  }, [load]);

  const revoke = (s: StickerSummary) => {
    // Se mantiene la confirmación: revocar no se puede deshacer
    Alert.alert(
      tx('stickers.revokeTitle'),
      tx('stickers.revokeBody', { name: s.name }),
      [
        { text: tx('btn.cancel'), style: 'cancel' },
        {
          text: tx('btn.revoke'),
          style: 'destructive',
          onPress: () => {
            revokeSticker(cfg, s.code)
              .then(() => {
                setItems((cur) => cur.filter((x) => x.code !== s.code));
                onStatus({ kind: 'ok', text: tx('stickers.revoked', { name: s.name }) });
              })
              .catch((e: unknown) => onStatus({ kind: 'error', text: errorText(e) }));
          },
        },
      ],
    );
  };

  const describe = (s: StickerSummary): string => {
    const what =
      s.kind === 'scene'
        ? tx('stickers.scene')
        : `${actionLabel(s.action ?? 'toggle')} ${plural('stickers.deviceCount_n', s.devices ?? 0)}`;
    return `${what} · ${s.by} · ${shortDate(s.at, lang)}`.trim();
  };

  return (
    <FlatList
      data={items}
      keyExtractor={(x) => x.code}
      contentContainerStyle={{ paddingHorizontal: t.space.screen, paddingBottom: 16, gap: 12 }}
      refreshing={false}
      onRefresh={load}
      ListEmptyComponent={
        loading ? (
          <Card kind="lights">
            <Loading text={tx('stickers.loadingList')} />
          </Card>
        ) : error ? (
          <Card kind="lights">
            <ErrorNote message={tx('load.error.stickers', { error })} onRetry={load} />
          </Card>
        ) : (
          <Txt sub>{tx('stickers.emptyList')}</Txt>
        )
      }
      renderItem={({ item }) => (
        <Card kind="lights">
          <Txt variant="strong" size={18}>
            {item.name}
          </Txt>
          <Txt variant="label" style={{ marginTop: 4, marginBottom: 12 }}>
            {describe(item)}
          </Txt>
          <Button icon="ban" label={tx('btn.revoke')} variant="secondary" onPress={() => revoke(item)} accessibilityHint={tx('stickers.revokeHint', { name: item.name })} />
        </Card>
      )}
    />
  );
}

export function StickersScreen({
  cfg,
  nfcOk,
  onStatus,
  onRunScene,
}: {
  cfg: Config;
  nfcOk: boolean;
  onStatus: (s: Status) => void;
  onRunScene: (id: string, label?: string) => void;
}) {
  const t = useTheme();
  const { t: tx } = useI18n();
  const [pane, setPane] = useState<Pane>('order');
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={tx('stickers.title')} subtitle={tx('stickers.subtitle')} />
      <View style={{ paddingHorizontal: t.space.screen, paddingBottom: 12 }}>
        <Segmented
          label={tx('stickers.typeA11y')}
          options={[
            { id: 'order' as const, label: tx('seg.order') },
            { id: 'scenes' as const, label: tx('seg.scenes') },
            { id: 'list' as const, label: tx('seg.created') },
          ]}
          value={pane}
          onChange={setPane}
        />
      </View>
      {nfcOk ? null : (
        <View style={{ paddingHorizontal: t.space.screen, paddingBottom: 12 }}>
          <Callout>
            <Txt variant="strong">{tx('stickers.noNfcTitle')}</Txt>
            <Txt>{tx('stickers.noNfc')}</Txt>
          </Callout>
        </View>
      )}
      {pane === 'order' ? (
        <CreateOrder cfg={cfg} nfcOk={nfcOk} onStatus={onStatus} />
      ) : pane === 'scenes' ? (
        <ScenesPane cfg={cfg} nfcOk={nfcOk} onStatus={onStatus} onRunScene={onRunScene} />
      ) : (
        <StickerListPane cfg={cfg} onStatus={onStatus} />
      )}
    </View>
  );
}
