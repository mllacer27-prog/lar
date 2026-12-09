// Seguridad y copias: bloquear la clave de otro adulto (móvil perdido), exportar los datos y restaurar una copia automática.
// PRIVACIDAD: el JSON exportado solo existe en una variable local mientras se abre el menú de compartir; no se guarda ni se escribe en logs.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '../alert';
import { shareFile } from '../shareText';
import {
  blockUser,
  fetchBackups,
  fetchBlocked,
  fetchExport,
  restoreBackup,
  RESTORE_WORD,
  unblockUser,
  type Backup,
  type Blocked,
} from '../api';
import { useData } from '../data';
import { dateLongPlain, isoDate, parseISODate, timeAgo, userLabel } from '../format';
import { useI18n } from '../i18n/LangContext';
import { useTheme } from '../ThemeContext';
import { Avatar, Button, Callout, Card, Chip, ErrorNote, Field, Loading, ProgressBar, rowLine, Screen, ScreenHeader, Txt } from '../ui';

/** Por encima de este tamaño el menú de compartir de Android puede fallar: se avisa en lugar de intentarlo. */
const MAX_EXPORT_CHARS = 400000;
/** El servidor admite 10 llamadas a /restore por hora; se dejan 2 de reserva. */
const MAX_RESTORE_CALLS = 8;

type Progress = { calls: number; total: number; pending: number };

export function SecurityScreen() {
  const d = useData();
  const t = useTheme();
  const { t: tx, lang } = useI18n();
  const cfg = d.cfg;

  // ---- Bloqueo ----
  const [blocked, setBlocked] = useState<Blocked[] | null>(null);
  const [blockedError, setBlockedError] = useState<string | null>(null);
  const [target, setTarget] = useState('');
  const [typed, setTyped] = useState('');
  const [blocking, setBlocking] = useState(false);

  const loadBlocked = useCallback(async (): Promise<void> => {
    try {
      setBlocked(await fetchBlocked(cfg));
      setBlockedError(null);
    } catch (e) {
      setBlockedError(e instanceof Error ? e.message : tx('common.somethingFailed'));
    }
  }, [cfg, tx]);

  // ---- Copias ----
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [backupsError, setBackupsError] = useState<string | null>(null);
  const [restoreDate, setRestoreDate] = useState<string | null>(null);
  const [word, setWord] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadBackups = useCallback(async (): Promise<void> => {
    try {
      setBackups(await fetchBackups(cfg));
      setBackupsError(null);
    } catch (e) {
      setBackupsError(e instanceof Error ? e.message : tx('common.somethingFailed'));
    }
  }, [cfg, tx]);

  useEffect(() => {
    void loadBlocked();
    void loadBackups();
  }, [loadBlocked, loadBackups]);

  // Candidatos: quienes han apuntado cosas en la casa (campo `by`), sin mí y sin los ya bloqueados
  const me = (d.me.data?.user ?? '').toLowerCase();
  const candidates = useMemo<string[]>(() => {
    const set = new Set<string>();
    for (const x of d.tasks.data ?? []) if (x.by) set.add(x.by);
    for (const x of d.events.data ?? []) if (x.by) set.add(x.by);
    for (const x of d.shop.data ?? []) if (x.by) set.add(x.by);
    const out = [...set].filter((n) => n.toLowerCase() !== me && !(blocked ?? []).some((b) => b.user === n));
    return out.sort((a, b) => a.localeCompare(b, 'es')).slice(0, 8);
  }, [d.tasks.data, d.events.data, d.shop.data, blocked, me]);

  const who = (typed.trim() || target).trim();

  const block = (): void => {
    if (!who || blocking) return;
    Alert.alert(tx('security.blockTitle', { who: userLabel(who) }), tx('security.blockBody', { who: userLabel(who) }), [
      { text: tx('btn.cancel'), style: 'cancel' },
      {
        text: tx('btn.blockKey'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setBlocking(true);
            try {
              await blockUser(cfg, who);
              setTarget('');
              setTyped('');
              await loadBlocked();
              d.notify({ kind: 'ok', text: tx('security.blocked', { who: userLabel(who) }) });
            } catch (e) {
              d.report(e);
            } finally {
              setBlocking(false);
            }
          })();
        },
      },
    ]);
  };

  const unblock = async (user: string): Promise<void> => {
    try {
      await unblockUser(cfg, user);
      await loadBlocked();
      d.notify({
        kind: 'ok',
        text: tx('security.unblocked', { who: userLabel(user) }),
        undo: () => {
          d.notify({ kind: 'idle', text: '' });
          blockUser(cfg, user)
            .then(loadBlocked)
            .catch((e: unknown) => {
              d.report(e);
            });
        },
      });
    } catch (e) {
      d.report(e);
    }
  };

  const exportData = async (): Promise<void> => {
    if (exporting) return;
    setExporting(true);
    try {
      const data = await fetchExport(cfg);
      const text = JSON.stringify(data, null, 2);
      if (text.length > MAX_EXPORT_CHARS) {
        d.report(new Error(tx('security.exportTooBig')));
        return;
      }
      await shareFile(text, `lar-copia-${isoDate(new Date())}.json`, 'application/json');
    } catch (e) {
      d.report(e);
    } finally {
      setExporting(false);
    }
  };

  const runRestore = async (date: string): Promise<void> => {
    setRunning(true);
    setProgress({ calls: 0, total: 0, pending: 0 });
    try {
      let calls = 0;
      let total = 0;
      let last = Number.POSITIVE_INFINITY;
      // Si el servidor devuelve done:false (límite de operaciones por petición) se repite la MISMA llamada hasta terminar
      for (;;) {
        const r = await restoreBackup(cfg, date);
        calls += 1;
        if (calls === 1) total = Math.max(1, r.applied + r.pending);
        setProgress({ calls, total, pending: r.done ? 0 : r.pending });
        if (r.done) break;
        if (r.pending >= last) throw new Error(tx('security.restoreStuck'));
        if (calls >= MAX_RESTORE_CALLS) throw new Error(tx('security.restoreLimit'));
        last = r.pending;
      }
      await d.refreshAll();
      setRestoreDate(null);
      setWord('');
      d.notify({ kind: 'ok', text: tx('security.restored', { date: dateLongPlain(parseISODate(date), lang) }) });
    } catch (e) {
      d.report(e);
      // Queda a medias solo si ya se llegó a empezar; el texto de abajo explica cómo seguir
    } finally {
      setRunning(false);
    }
  };

  const confirmRestore = (date: string): void => {
    Alert.alert(tx('security.restoreFinalTitle'), tx('security.restoreFinalBody', { date: dateLongPlain(parseISODate(date), lang) }), [
      { text: tx('btn.cancel'), style: 'cancel' },
      { text: tx('btn.restore'), style: 'destructive', onPress: () => void runRestore(date) },
    ]);
  };

  const wordOk = word.trim() === RESTORE_WORD;
  const pct = progress && progress.total > 0 ? Math.round(((progress.total - progress.pending) / progress.total) * 100) : 0;

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={tx('security.title')} subtitle={tx('security.subtitle')} />
      <Screen>
        {/* ---- Móvil perdido ---- */}
        <Card kind="lights" title={tx('security.lostTitle')} heading>
          <View style={{ gap: 12 }}>
            <Txt>{tx('security.lostBody')}</Txt>
            {candidates.length > 0 ? (
              <View style={{ gap: 6 }}>
                <Txt variant="label">{tx('security.whose')}</Txt>
                <View accessibilityRole="radiogroup" accessibilityLabel={tx('security.whose')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {candidates.map((c) => (
                    <Chip
                      key={c}
                      label={userLabel(c)}
                      selected={typed.trim() === '' && target === c}
                      onPress={() => {
                        setTarget(c);
                        setTyped('');
                      }}
                    />
                  ))}
                </View>
              </View>
            ) : null}
            <Field
              label={tx('security.nameLabel')}
              value={typed}
              onChangeText={setTyped}
              placeholder={tx('security.namePlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              maxLength={30}
            />
            <Button icon="lock" label={tx('btn.blockKey')} busy={blocking} disabled={!who} onPress={block} accessibilityHint={tx('security.blockHint')} />
            <Txt variant="label">{tx('security.blockNote')}</Txt>
          </View>
        </Card>

        <Card kind="lights" title={tx('security.blockedTitle')} heading>
          {blockedError ? (
            <ErrorNote message={blockedError} onRetry={() => void loadBlocked()} />
          ) : blocked === null ? (
            <Loading />
          ) : blocked.length === 0 ? (
            <Txt sub>{tx('security.noneBlocked')}</Txt>
          ) : (
            <View>
              {blocked.map((b, i) => (
                <View key={b.user} style={[{ gap: 8, paddingVertical: 10 }, rowLine(t, i)]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Avatar name={b.user} size={36} />
                    <View style={{ flex: 1 }}>
                      <Txt variant="strong">{userLabel(b.user)}</Txt>
                      <Txt variant="label">
                        {b.at
                          ? b.by
                            ? tx('security.blockedBy', { ago: timeAgo(b.at, Date.now(), lang), by: userLabel(b.by) })
                            : tx('security.blockedAgo', { ago: timeAgo(b.at, Date.now(), lang) })
                          : tx('security.blockedState')}
                      </Txt>
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-start' }}>
                    <Button icon="unlock" label={tx('btn.unblock')} variant="secondary" onPress={() => void unblock(b.user)} accessibilityHint={userLabel(b.user)} />
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>

        {/* ---- Exportar ---- */}
        <Card kind="lights" title={tx('security.exportTitle')} heading>
          <View style={{ gap: 12 }}>
            <Callout>
              <Txt variant="strong">{tx('security.exportWarnTitle')}</Txt>
              <Txt>{tx('security.exportWarn')}</Txt>
            </Callout>
            <Txt>{tx('security.exportBody')}</Txt>
            <Button icon="share" label={tx('btn.exportData')} busy={exporting} onPress={() => void exportData()} />
          </View>
        </Card>

        {/* ---- Copias automáticas ---- */}
        <Card kind="lights" title={tx('security.backupsTitle')} heading>
          <View style={{ gap: 12 }}>
            <Callout>
              <Txt variant="strong">{tx('security.backupsWarn')}</Txt>
            </Callout>
            <Txt>{tx('security.backupsBody')}</Txt>
            {backupsError ? (
              <ErrorNote message={backupsError} onRetry={() => void loadBackups()} />
            ) : backups === null ? (
              <Loading />
            ) : backups.length === 0 ? (
              <Txt sub>{tx('security.noBackups')}</Txt>
            ) : (
              <View>
                {backups.map((b, i) => {
                  const label = dateLongPlain(parseISODate(b.date), lang);
                  const open = restoreDate === b.date;
                  return (
                    <View key={b.date} style={[{ paddingVertical: 10, gap: 8 }, rowLine(t, i)]}>
                      <View>
                        <Txt variant="strong">{label}</Txt>
                        <Txt variant="label">{tx('security.size', { kb: Math.max(1, Math.round(b.bytes / 1024)) })}</Txt>
                      </View>
                      {!open ? (
                        <View style={{ alignItems: 'flex-start' }}>
                          <Button
                            icon="clouddown"
                            label={tx('btn.restore')}
                            variant="secondary"
                            disabled={running}
                            accessibilityHint={label}
                            onPress={() => {
                              setRestoreDate(b.date);
                              setWord('');
                            }}
                          />
                        </View>
                      ) : (
                        <View style={{ gap: 10 }}>
                          <Callout alert>
                            <Txt variant="strong">{tx('security.restoreWarnTitle', { date: label })}</Txt>
                            <Txt>{tx('security.restoreWarn')}</Txt>
                          </Callout>
                          <Field
                            label={tx('security.restoreType', { word: RESTORE_WORD })}
                            value={word}
                            onChangeText={setWord}
                            placeholder={RESTORE_WORD}
                            autoCapitalize="characters"
                            autoCorrect={false}
                            returnKeyType="done"
                            editable={!running}
                            maxLength={20}
                          />
                          {running ? (
                            <View style={{ gap: 6 }} accessibilityRole="progressbar" accessibilityLabel={tx('security.progress', { pct })}>
                              <ProgressBar percent={pct} />
                              <Txt accessibilityLiveRegion="polite">{tx('security.progress', { pct })}</Txt>
                            </View>
                          ) : null}
                          <Button icon="clouddown" label={tx('btn.restoreNow')} busy={running} disabled={!wordOk} onPress={() => confirmRestore(b.date)} />
                          <Button icon="close" label={tx('btn.cancel')} variant="secondary" disabled={running} onPress={() => setRestoreDate(null)} />
                          <Txt variant="label">{tx('security.restoreRetry')}</Txt>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </Card>
      </Screen>
    </View>
  );
}
