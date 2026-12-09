// Exportar CSV (movimientos). El texto solo existe en una variable mientras se abre el menú de compartir (en web, mientras se descarga el archivo); no se guarda ni se escribe en logs.
import { useState } from 'react';
import { View } from 'react-native';
import { shareFile } from '../../shareText';
import { isoDate } from '../../format';
import { useI18n } from '../../i18n/LangContext';
import { useTheme } from '../../ThemeContext';
import { Button, Callout, Card, Screen, Txt } from '../../ui';
import { fetchCsv } from '../api';
import { useMoney } from '../context';
import { monthOf } from '../format';

/** El menú de compartir de Android falla con textos enormes: por encima de este tamaño se avisa en lugar de intentarlo. */
const MAX_CHARS = 400000;

export function ExportSection() {
  const { cfg, notify } = useMoney();
  const { t: tx } = useI18n();
  const t = useTheme();
  const [busy, setBusy] = useState<'month' | 'all' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (all: boolean): Promise<void> => {
    setBusy(all ? 'all' : 'month');
    setError(null);
    try {
      const text = await fetchCsv(cfg, all ? undefined : monthOf(isoDate(new Date())));
      if (text.length > MAX_CHARS) {
        setError(tx('money.exportTooBig'));
        return;
      }
      await shareFile(text, `lar-movimientos-${all ? 'todo' : monthOf(isoDate(new Date()))}.csv`, 'text/csv');
      notify({ kind: 'ok', text: tx('money.exported') });
    } catch (e) {
      setError(e instanceof Error ? e.message : tx('common.somethingFailed'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <Card kind="lights" title={tx('money.exportTitle')} heading>
        <View style={{ gap: 12 }}>
          <Callout alert>
            <Txt variant="strong">{tx('money.exportWarnTitle')}</Txt>
            <Txt>{tx('money.exportWarn')}</Txt>
          </Callout>
          <Button icon="share" label={tx('money.exportMonth')} busy={busy === 'month'} disabled={busy !== null} onPress={() => void run(false)} />
          <Button icon="share" label={tx('money.exportAll')} variant="secondary" busy={busy === 'all'} disabled={busy !== null} onPress={() => void run(true)} />
          <Txt variant="label">{tx('money.exportLimit')}</Txt>
          {error ? (
            <Txt color={t.colors.bad} accessibilityRole="alert">
              {error}
            </Txt>
          ) : null}
        </View>
      </Card>
    </Screen>
  );
}
