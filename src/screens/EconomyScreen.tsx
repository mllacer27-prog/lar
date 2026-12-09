// Economía: PIN obligatorio siempre (decisión del dueño) y pantallas de dinero.
// MODELO DE SEGURIDAD: el PIN solo protege el ACCESO EN ESTE DISPOSITIVO (guarda solo una huella con sal en SecureStore); los datos están
// en el servidor y los protege la clave de la app. Se bloquea al pasar a segundo plano, tras 2 min sin tocar y al salir de la pantalla;
// al bloquear se desmonta todo y los importes dejan de estar en memoria. Nada de dinero se guarda en el móvil ni se escribe en logs.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { Alert } from '../alert';
import { useData } from '../data';
import { useI18n } from '../i18n/LangContext';
import { useTheme } from '../ThemeContext';
import { Button, Callout, Card, Field, Loading, Screen, ScreenHeader, Txt } from '../ui';
import { MoneyApp } from '../money/MoneyApp';
import { isValidPin, makePinRecord, PIN_ITERATIONS, checkPin, makeClock, registerFail, secondsLeft, timingSafeEqual, waitAfter, type LockState, type PinRecord } from '../money/pin';
import { clearPin, loadLock, loadPin, saveLock, savePin } from '../money/pinstore';
import { PinPad } from '../money/PinPad';
import { probeMoneyDenied } from '../money/access';

// Versión de prueba (EXPO_PUBLIC_DEMO=1): aviso visible con el PIN de la demo. Sin la variable es null y el módulo no entra en el build.
const DemoPinNotice = process.env.EXPO_PUBLIC_DEMO === '1' ? (require('../demo/DemoUi') as typeof import('../demo/DemoUi')).DemoPinNotice : null;

type Phase = 'denied' | 'loading' | 'create' | 'confirm' | 'enter' | 'forgot' | 'open';

/** Espera a que React pinte antes de empezar el cálculo del PIN (unos cientos de ms de CPU). */
const nextFrame = () => new Promise<void>((r) => setTimeout(r, 30));

const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);

export function EconomyScreen() {
  const { t: tx, plural } = useI18n();
  const d = useData();
  const t = useTheme();
  const [phase, setPhase] = useState<Phase>('loading');
  const [rec, setRec] = useState<PinRecord | null>(null);
  const [lock, setLock] = useState<LockState>({ fails: 0, until: 0 });
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clock = useRef(makeClock()).current; // reloj monótono de la sesión: cambiar la hora del móvil no acorta la espera
  const [now, setNow] = useState(clock());
  const [appKey, setAppKey] = useState('');

  useEffect(() => {
    let alive = true;
    // Antes de pedir PIN, el servidor confirma que esta clave puede usar Economía (403 = solo adultos)
    Promise.all([loadPin(), loadLock(), probeMoneyDenied(d.cfg)]).then(([p, l, denied]) => {
      if (!alive) return;
      setRec(p);
      setLock(l);
      setNow(clock());
      setPhase(denied ? 'denied' : p ? 'enter' : 'create');
    });
    return () => {
      alive = false;
    };
  }, []);

  // Cuenta atrás de la espera
  const left = secondsLeft(lock, now);
  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(id);
  }, [left]);

  // Bloqueo al pasar a segundo plano
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') {
        setPhase((p) => (p === 'open' ? 'enter' : p));
        setFirst(null);
        setError(null);
      }
    });
    return () => sub.remove();
  }, []);

  const lockNow = useCallback(() => {
    setPhase('enter');
    setError(null);
  }, []);

  const create = async (pin: string): Promise<void> => {
    setError(null);
    if (!isValidPin(pin)) {
      setError(tx('pin.invalid'));
      return;
    }
    if (phase === 'create') {
      setFirst(pin);
      setPhase('confirm');
      return;
    }
    if (pin !== first) {
      setFirst(null);
      setPhase('create');
      setError(tx('pin.mismatch'));
      return;
    }
    setBusy(true);
    await nextFrame();
    try {
      const r = makePinRecord(pin);
      await savePin(r);
      setRec(r);
      setFirst(null);
      setPhase('open');
    } catch {
      setError(tx('pin.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const enter = async (pin: string): Promise<void> => {
    if (!rec) return;
    if (secondsLeft(lock, clock()) > 0) return;
    setBusy(true);
    setError(null);
    await nextFrame();
    try {
      if (checkPin(pin, rec)) {
        const ok: LockState = { fails: 0, until: 0 };
        setLock(ok);
        await saveLock(ok);
        let cur = rec;
        if (rec.it < PIN_ITERATIONS) {
          // Huella antigua con menos iteraciones: se renueva ahora que se conoce el PIN
          try {
            cur = makePinRecord(pin);
            await savePin(cur);
            setRec(cur);
          } catch {
            cur = rec;
          }
        }
        setPhase('open');
        return;
      }
      const next = registerFail(lock, clock());
      setLock(next);
      setNow(clock());
      await saveLock(next);
      const w = waitAfter(next.fails);
      setError(w > 0 ? null : tx('pin.wrong', { left: 5 - next.fails }));
    } finally {
      setBusy(false);
    }
  };

  const forgot = (): void => {
    // Misma espera y mismo contador de fallos que el PIN: no se puede adivinar la clave de la app saltándose el bloqueo
    if (secondsLeft(lock, clock()) > 0) return;
    // Comparación en tiempo constante con la clave de la app (la que da acceso al servidor)
    if (!timingSafeEqual(bytes(appKey.trim()), bytes(d.cfg.apiKey))) {
      const next = registerFail(lock, clock());
      setLock(next);
      setNow(clock());
      void saveLock(next);
      setError(waitAfter(next.fails) > 0 ? null : tx('pin.keyWrong'));
      return;
    }
    Alert.alert(tx('pin.forgotConfirmTitle'), tx('pin.forgotConfirmBody'), [
      { text: tx('btn.cancel'), style: 'cancel' },
      {
        text: tx('pin.forgotDo'),
        style: 'destructive',
        onPress: () => {
          void clearPin().then(() => {
            setRec(null);
            setLock({ fails: 0, until: 0 });
            setAppKey('');
            setError(null);
            setPhase('create');
          });
        },
      },
    ]);
  };

  if (phase === 'open' && rec) {
    return <MoneyApp rec={rec} onLock={lockNow} onPinChanged={setRec} />;
  }

  const waitText = left > 0 ? tx('pin.waitFor', { time: left >= 60 ? plural('pin.minutes_n', Math.ceil(left / 60)) : plural('pin.seconds_n', left) }) : null;

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={tx('econ.title')} subtitle={tx('pin.subtitle')} />
      <Screen>
        {phase === 'loading' ? <Loading /> : null}
        {phase === 'denied' ? (
          <Callout alert>
            <Txt variant="strong">{tx('money.noAccessTitle')}</Txt>
            <Txt>{tx('money.noAccess')}</Txt>
          </Callout>
        ) : null}
        {phase === 'create' || phase === 'confirm' ? (
          <Card kind="lights" title={tx('pin.createTitle')}>
            <View style={{ gap: 14 }}>
              <Callout>
                <Txt>{tx('pin.createInfo')}</Txt>
              </Callout>
              <PinPad
                key={phase}
                title={phase === 'create' ? tx('pin.createPrompt') : tx('pin.confirmPrompt')}
                hint={tx('pin.lengthHint', { min: 4, max: 6 })}
                error={error}
                busy={busy}
                submitLabel={phase === 'create' ? tx('btn.next') : tx('btn.savePin')}
                onSubmit={(p) => void create(p)}
              />
            </View>
          </Card>
        ) : null}
        {phase === 'enter' ? (
          <Card kind="lights" title={tx('pin.enterTitle')}>
            <View style={{ gap: 14 }}>
              {DemoPinNotice ? <DemoPinNotice hash={rec?.hash} /> : null}
              {waitText ? (
                <View accessibilityRole="alert" accessibilityLiveRegion="polite">
                  <Callout alert>
                    <Txt variant="strong">{waitText}</Txt>
                  </Callout>
                </View>
              ) : null}
              <PinPad key={`e${lock.fails}`} title={tx('pin.enterPrompt')} error={error} busy={busy} disabled={left > 0} submitLabel={tx('btn.enter')} onSubmit={(p) => void enter(p)} />
              <Button
                icon="key"
                label={tx('pin.forgot')}
                variant="secondary"
                onPress={() => {
                  setError(null);
                  setPhase('forgot');
                }}
              />
            </View>
          </Card>
        ) : null}
        {phase === 'forgot' ? (
          <Card kind="lights" title={tx('pin.forgotTitle')}>
            <View style={{ gap: 12 }}>
              <Callout alert>
                <Txt>{tx('pin.forgotInfo')}</Txt>
              </Callout>
              <Field
                label={tx('pin.appKeyLabel')}
                value={appKey}
                onChangeText={(v) => {
                  setAppKey(v);
                  setError(null);
                }}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
              {error ? (
                <Txt color={t.colors.bad} accessibilityRole="alert">
                  {error}
                </Txt>
              ) : null}
              {waitText ? (
                <View accessibilityRole="alert" accessibilityLiveRegion="polite">
                  <Callout alert>
                    <Txt variant="strong">{waitText}</Txt>
                  </Callout>
                </View>
              ) : null}
              <Button icon="trash" label={tx('pin.forgotDo')} disabled={appKey.trim().length === 0 || left > 0} onPress={forgot} />
              <Button
                icon="close"
                label={tx('btn.cancel')}
                variant="secondary"
                onPress={() => {
                  setAppKey('');
                  setError(null);
                  setPhase('enter');
                }}
              />
            </View>
          </Card>
        ) : null}
      </Screen>
    </View>
  );
}

// Para salir de Economía (atrás) basta con nav.back(): al desmontarse, queda bloqueada y sin datos en memoria.
