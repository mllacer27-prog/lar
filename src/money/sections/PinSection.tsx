// Ajustes de Economía: cambiar el PIN (pidiendo el actual) y bloquear ya.
import { useState } from 'react';
import { View } from 'react-native';
import { useI18n } from '../../i18n/LangContext';
import { Button, Callout, Card, Screen, Txt } from '../../ui';
import { checkPin, isValidPin, makePinRecord, registerFail, secondsLeft, type LockState, type PinRecord } from '../pin';
import { loadLock, saveLock, savePin } from '../pinstore';
import { PinPad } from '../PinPad';

type Step = 'idle' | 'current' | 'new' | 'confirm';
const nextFrame = () => new Promise<void>((r) => setTimeout(r, 30));

export function PinSection({ rec, onPinChanged, onLock }: { rec: PinRecord; onPinChanged: (r: PinRecord) => void; onLock: () => void }) {
  const { t: tx } = useI18n();
  const [step, setStep] = useState<Step>('idle');
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (pin: string): Promise<void> => {
    setError(null);
    if (step === 'current') {
      setBusy(true);
      await nextFrame();
      try {
        const lock: LockState = await loadLock();
        if (secondsLeft(lock, Date.now()) > 0) {
          setError(tx('pin.tryLater'));
          return;
        }
        if (!checkPin(pin, rec)) {
          await saveLock(registerFail(lock, Date.now()));
          setError(tx('pin.wrongShort'));
          return;
        }
        await saveLock({ fails: 0, until: 0 });
        setStep('new');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (step === 'new') {
      if (!isValidPin(pin)) {
        setError(tx('pin.invalid'));
        return;
      }
      setFresh(pin);
      setStep('confirm');
      return;
    }
    if (pin !== fresh) {
      setFresh(null);
      setStep('new');
      setError(tx('pin.mismatch'));
      return;
    }
    setBusy(true);
    await nextFrame();
    try {
      const r = makePinRecord(pin);
      await savePin(r);
      onPinChanged(r);
      setFresh(null);
      setStep('idle');
      setDone(true);
    } catch {
      setError(tx('pin.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card kind="lights" title={tx('pin.manageTitle')} heading>
        <View style={{ gap: 12 }}>
          <Callout>
            <Txt>{tx('pin.explain')}</Txt>
          </Callout>
          {done ? <Txt variant="strong" accessibilityRole="alert">{tx('pin.changed')}</Txt> : null}
          {step === 'idle' ? (
            <>
              <Button
                icon="key"
                label={tx('pin.change')}
                onPress={() => {
                  setDone(false);
                  setStep('current');
                }}
              />
              <Button icon="lock" label={tx('money.lock')} variant="secondary" onPress={onLock} />
            </>
          ) : (
            <>
              <PinPad
                key={step}
                title={step === 'current' ? tx('pin.currentPrompt') : step === 'new' ? tx('pin.newPrompt') : tx('pin.confirmPrompt')}
                hint={step === 'current' ? undefined : tx('pin.lengthHint', { min: 4, max: 6 })}
                error={error}
                busy={busy}
                submitLabel={step === 'confirm' ? tx('btn.savePin') : tx('btn.next')}
                onSubmit={(p) => void submit(p)}
              />
              <Button
                icon="close"
                label={tx('btn.cancel')}
                variant="secondary"
                onPress={() => {
                  setStep('idle');
                  setFresh(null);
                  setError(null);
                }}
              />
            </>
          )}
        </View>
      </Card>
    </Screen>
  );
}
