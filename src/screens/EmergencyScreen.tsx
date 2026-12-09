// Ficha de emergencia: datos de salud y contactos con la marca «visible en el enlace de invitado» por campo,
// y gestión del enlace de invitado (crear, mostrar una sola vez, listar y revocar).
// PRIVACIDAD: nada de esta pantalla se guarda en el móvil (ni SecureStore ni archivos) ni se escribe en logs.
// La ficha y el enlace recién creado viven solo en el estado de esta pantalla y desaparecen al salir de ella.
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '../alert';
import { shareText } from '../shareText';
import {
  BLOOD_TYPES,
  createGuestLink,
  EMERGENCY_LIMITS,
  emptyContact,
  emptyPerson,
  fetchEmergency,
  fetchGuestLinks,
  revokeGuestLink,
  saveEmergency,
  type EContact,
  type EField,
  type Emergency,
  type GuestLink,
} from '../api';
import { useData } from '../data';
import { dateTimeShort, durationText, userLabel } from '../format';
import { useI18n } from '../i18n/LangContext';
import { useNav } from '../nav';
import { useTheme } from '../ThemeContext';
import { Button, Callout, Card, CheckRow, Chip, ErrorNote, Field, Loading, Screen, ScreenHeader, Txt } from '../ui';

const HOUR_PRESETS = [1, 4, 12, 24, 48];

/** Lo que se envía y se compara: sin updatedAt ni updatedBy. */
function core(e: Emergency): string {
  return JSON.stringify({ people: e.people, contacts: e.contacts, doctors: e.doctors, insurance: e.insurance, notes: e.notes });
}

/** ¿Parece un número largo (póliza, DNI, teléfono) en un campo que no es de teléfono? Solo se avisa: el servidor decide si lo rechaza. */
function looksLikeLongNumber(v: string): boolean {
  return /\d{6,}/.test(v.replace(/[\s.-]/g, ''));
}

type EFProps = {
  label: string;
  a11y: string;
  field: EField;
  onChange: (f: EField) => void;
  maxLength: number;
  phone?: boolean;
  multiline?: boolean;
  returnKeyType?: 'next' | 'done';
};

/** Campo de la ficha con su marca de «visible en el enlace de invitado». */
function EF({ label, a11y, field, onChange, maxLength, phone = false, multiline = false, returnKeyType = 'next' }: EFProps) {
  const t = useTheme();
  const { t: tx } = useI18n();
  const warn = !phone && looksLikeLongNumber(field.value);
  return (
    <View style={{ gap: 4 }}>
      <Field
        label={label}
        accessibilityLabel={a11y}
        value={field.value}
        onChangeText={(v) => onChange({ ...field, value: v })}
        maxLength={maxLength}
        keyboardType={phone ? 'phone-pad' : 'default'}
        autoCapitalize={phone ? 'none' : 'sentences'}
        multiline={multiline}
        style={multiline ? { minHeight: 96, textAlignVertical: 'top' } : undefined}
        returnKeyType={multiline ? undefined : returnKeyType}
        // Sin autocompletado ni sugerencias del teclado: son datos de salud
        autoCorrect={false}
        autoComplete="off"
        importantForAutofill="no"
      />
      {warn ? (
        <Txt accessibilityRole="alert" color={t.colors.bad}>
          {tx('emergency.digitsWarn')}
        </Txt>
      ) : null}
      <CheckRow
        label={tx('emergency.share')}
        accessibilityLabel={tx('emergency.shareOf', { field: a11y })}
        checked={field.share}
        onChange={(v) => onChange({ ...field, share: v })}
      />
    </View>
  );
}

export function EmergencyScreen() {
  const d = useData();
  const nav = useNav();
  const { t: tx, lang } = useI18n();
  const cfg = d.cfg;
  // El texto de los errores usa el idioma del momento, pero cambiar de idioma no debe volver a pedir la ficha (se perderían los cambios)
  const txRef = useRef(tx);
  txRef.current = tx;

  const [server, setServer] = useState<Emergency | null>(null);
  const [draft, setDraft] = useState<Emergency | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // Enlace de invitado
  const [linksEnabled, setLinksEnabled] = useState<boolean | null>(null);
  const [links, setLinks] = useState<GuestLink[]>([]);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [hours, setHours] = useState('24');
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<GuestLink | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setLoadError(null);
    try {
      const r = await fetchEmergency(cfg);
      setServer(r.emergency);
      setDraft(r.emergency);
      setLinksEnabled((v) => v ?? r.guestEnabled);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : txRef.current('common.somethingFailed'));
    } finally {
      setLoading(false);
    }
  }, [cfg]);

  const loadLinks = useCallback(async (): Promise<void> => {
    try {
      const r = await fetchGuestLinks(cfg);
      setLinks(r.links);
      setLinksEnabled(r.enabled);
      setLinksError(null);
      setNowMs(Date.now());
    } catch (e) {
      setLinksError(e instanceof Error ? e.message : txRef.current('common.somethingFailed'));
    }
  }, [cfg]);

  useEffect(() => {
    void load();
    void loadLinks();
  }, [load, loadLinks]);

  const dirty = draft !== null && server !== null && core(draft) !== core(server);
  const setDirty = nav.setDirty;
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);

  const edit = (fn: (e: Emergency) => Emergency): void => setDraft((e) => (e ? fn(e) : e));

  const save = async (): Promise<void> => {
    if (!draft || !dirty || saving) return;
    setSaving(true);
    try {
      const out = await saveEmergency(cfg, draft);
      setServer(out);
      setDraft(out);
      d.notify({ kind: 'ok', text: tx('emergency.saved') });
    } catch (e) {
      d.report(e); // texto del servidor tal cual (por ejemplo, «No escribas números de póliza…»)
    } finally {
      setSaving(false);
    }
  };

  const hoursNum = Number(hours);
  const hoursOk = /^\d{1,2}$/.test(hours.trim()) && hoursNum >= 1 && hoursNum <= 48;

  const create = async (): Promise<void> => {
    if (!hoursOk || creating) return;
    setCreating(true);
    try {
      const link = await createGuestLink(cfg, hoursNum);
      setFresh(link);
      await loadLinks();
    } catch (e) {
      d.report(e);
    } finally {
      setCreating(false);
    }
  };

  const shareFresh = async (): Promise<void> => {
    if (!fresh?.url) return;
    try {
      await shareText(fresh.url);
    } catch (e) {
      d.report(e);
    }
  };

  const revoke = (link: GuestLink, n: number): void => {
    Alert.alert(tx('guest.revokeTitle'), tx('guest.revokeBody', { n }), [
      { text: tx('btn.cancel'), style: 'cancel' },
      {
        text: tx('btn.revoke'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await revokeGuestLink(cfg, link.id);
              await loadLinks();
              d.notify({ kind: 'ok', text: tx('guest.revoked', { n }) });
            } catch (e) {
              d.report(e);
            }
          })();
        },
      },
    ]);
  };

  const L = EMERGENCY_LIMITS;

  const contactBlock = (kind: 'contacts' | 'doctors', list: EContact[], max: number) => (
    <Card kind="lights" title={tx(kind === 'contacts' ? 'emergency.contacts' : 'emergency.doctors')} heading>
      <View style={{ gap: 14 }}>
        {kind === 'doctors' ? <Txt variant="label">{tx('emergency.doctorsHint')}</Txt> : null}
        {list.map((c, i) => {
          const title = tx(kind === 'contacts' ? 'emergency.contactN' : 'emergency.doctorN', { n: i + 1 });
          return (
            <View key={i} style={{ gap: 8 }}>
              <Txt variant="strong" accessibilityRole="header">
                {title}
              </Txt>
              <EF
                label={tx('emergency.name')}
                a11y={`${title}, ${tx('emergency.name')}`}
                field={c.name}
                maxLength={L.contactName}
                onChange={(f) => edit((e) => ({ ...e, [kind]: e[kind].map((x, j) => (j === i ? { ...x, name: f } : x)) }))}
              />
              <EF
                label={tx('emergency.phone')}
                a11y={`${title}, ${tx('emergency.phone')}`}
                field={c.phone}
                phone
                maxLength={L.phone + 8}
                returnKeyType="done"
                onChange={(f) => edit((e) => ({ ...e, [kind]: e[kind].map((x, j) => (j === i ? { ...x, phone: f } : x)) }))}
              />
              <View style={{ alignItems: 'flex-start' }}>
                <Button
                  icon="trash"
                  label={tx('btn.removeEntry')}
                  variant="secondary"
                  accessibilityHint={title}
                  onPress={() => edit((e) => ({ ...e, [kind]: e[kind].filter((_, j) => j !== i) }))}
                />
              </View>
            </View>
          );
        })}
        <Button
          icon="plus"
          label={tx(kind === 'contacts' ? 'btn.addContact' : 'btn.addDoctor')}
          variant="secondary"
          disabled={list.length >= max}
          onPress={() => edit((e) => ({ ...e, [kind]: [...e[kind], emptyContact()] }))}
        />
        {list.length >= max ? <Txt variant="label">{tx('emergency.max', { max })}</Txt> : null}
      </View>
    </Card>
  );

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={tx('emergency.title')} subtitle={tx('emergency.subtitle')} />
      <Screen>
        {loading && draft === null ? <Loading /> : null}
        {loadError !== null && draft === null ? <ErrorNote message={loadError} onRetry={() => void load()} /> : null}
        {draft !== null ? (
          <>
            <Callout>
              <Txt variant="strong">{tx('emergency.healthTitle')}</Txt>
              <Txt>{tx('emergency.healthNote')}</Txt>
            </Callout>

            <Card kind="lights">
              <View style={{ gap: 10 }}>
                {server?.updatedAt ? (
                  <Txt variant="label">
                    {server.updatedBy
                      ? tx('emergency.updatedBy', { when: dateTimeShort(server.updatedAt, lang), by: userLabel(server.updatedBy) })
                      : tx('emergency.updated', { when: dateTimeShort(server.updatedAt, lang) })}
                  </Txt>
                ) : (
                  <Txt variant="label">{tx('emergency.neverSaved')}</Txt>
                )}
                {dirty ? (
                  <Txt variant="label" accessibilityLiveRegion="polite">
                    {tx('common.unsaved')}
                  </Txt>
                ) : null}
                <Button icon="save" label={tx('btn.saveSheet')} busy={saving} disabled={!dirty} onPress={() => void save()} />
              </View>
            </Card>

            <Card kind="lights" title={tx('emergency.people')} heading>
              <View style={{ gap: 16 }}>
                {draft.people.length === 0 ? <Txt sub>{tx('emergency.peopleEmpty')}</Txt> : null}
                {draft.people.map((p, i) => {
                  const title = p.name.value.trim() || tx('emergency.personN', { n: i + 1 });
                  const set = (patch: Partial<typeof p>) => edit((e) => ({ ...e, people: e.people.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
                  return (
                    <View key={i} style={{ gap: 8 }}>
                      <Txt variant="display" size={22} accessibilityRole="header">
                        {title}
                      </Txt>
                      <EF label={tx('emergency.name')} a11y={`${title}, ${tx('emergency.name')}`} field={p.name} maxLength={L.name} onChange={(f) => set({ name: f })} />
                      <EF label={tx('emergency.allergies')} a11y={`${title}, ${tx('emergency.allergies')}`} field={p.allergies} maxLength={L.allergies} onChange={(f) => set({ allergies: f })} />
                      <EF label={tx('emergency.medication')} a11y={`${title}, ${tx('emergency.medication')}`} field={p.medication} maxLength={L.medication} onChange={(f) => set({ medication: f })} />
                      <View style={{ gap: 6 }}>
                        <Txt variant="label">{tx('emergency.blood')}</Txt>
                        <View accessibilityRole="radiogroup" accessibilityLabel={`${title}, ${tx('emergency.blood')}`} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          {BLOOD_TYPES.map((b) => (
                            <Chip
                              key={b || 'none'}
                              label={b || tx('emergency.bloodNone')}
                              accessibilityLabel={b ? tx('emergency.bloodA11y', { type: b }) : tx('emergency.bloodNone')}
                              selected={p.blood.value === b}
                              onPress={() => set({ blood: { ...p.blood, value: b } })}
                            />
                          ))}
                        </View>
                        <CheckRow
                          label={tx('emergency.share')}
                          accessibilityLabel={tx('emergency.shareOf', { field: `${title}, ${tx('emergency.blood')}` })}
                          checked={p.blood.share}
                          onChange={(v) => set({ blood: { ...p.blood, share: v } })}
                        />
                      </View>
                      <View style={{ alignItems: 'flex-start' }}>
                        <Button
                          icon="trash"
                          label={tx('btn.removeEntry')}
                          variant="secondary"
                          accessibilityHint={title}
                          onPress={() => edit((e) => ({ ...e, people: e.people.filter((_, j) => j !== i) }))}
                        />
                      </View>
                    </View>
                  );
                })}
                <Button
                  icon="plus"
                  label={tx('btn.addPerson')}
                  variant="secondary"
                  disabled={draft.people.length >= L.people}
                  onPress={() => edit((e) => ({ ...e, people: [...e.people, emptyPerson()] }))}
                />
                {draft.people.length >= L.people ? <Txt variant="label">{tx('emergency.max', { max: L.people })}</Txt> : null}
              </View>
            </Card>

            {contactBlock('contacts', draft.contacts, L.contacts)}
            {contactBlock('doctors', draft.doctors, L.doctors)}

            <Card kind="lights" title={tx('emergency.insurance')} heading>
              <View style={{ gap: 12 }}>
                <Callout>
                  <Txt variant="strong">{tx('emergency.policyWarn')}</Txt>
                </Callout>
                <EF
                  label={tx('emergency.company')}
                  a11y={tx('emergency.company')}
                  field={draft.insurance.company}
                  maxLength={L.company}
                  onChange={(f) => edit((e) => ({ ...e, insurance: { ...e.insurance, company: f } }))}
                />
                <EF
                  label={tx('emergency.paperLocation')}
                  a11y={tx('emergency.paperLocation')}
                  field={draft.insurance.paperLocation}
                  maxLength={L.paperLocation}
                  returnKeyType="done"
                  onChange={(f) => edit((e) => ({ ...e, insurance: { ...e.insurance, paperLocation: f } }))}
                />
              </View>
            </Card>

            <Card kind="lights" title={tx('emergency.notes')} heading>
              <EF
                label={tx('emergency.notesLabel')}
                a11y={tx('emergency.notes')}
                field={draft.notes}
                multiline
                maxLength={L.notes}
                onChange={(f) => edit((e) => ({ ...e, notes: f }))}
              />
            </Card>

            <Card kind="lights" title={tx('guest.title')} heading>
              <View style={{ gap: 12 }}>
                <Txt>{tx('guest.explain')}</Txt>

                {linksEnabled === false ? (
                  <Callout>
                    <Txt>{tx('guest.off')}</Txt>
                  </Callout>
                ) : null}

                {linksEnabled === true ? (
                  <View style={{ gap: 10 }}>
                    <Txt variant="label">{tx('guest.hoursLabel')}</Txt>
                    <View accessibilityRole="radiogroup" accessibilityLabel={tx('guest.hoursLabel')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {HOUR_PRESETS.map((h) => (
                        <Chip key={h} label={tx('guest.hoursChip', { n: h })} selected={hours.trim() === String(h)} onPress={() => setHours(String(h))} />
                      ))}
                    </View>
                    <Field
                      label={tx('guest.hoursField')}
                      value={hours}
                      onChangeText={(v) => setHours(v.replace(/[^0-9]/g, '').slice(0, 2))}
                      keyboardType="number-pad"
                      returnKeyType="done"
                      maxLength={2}
                    />
                    {hours.length > 0 && !hoursOk ? <Txt accessibilityRole="alert">{tx('guest.hoursBad')}</Txt> : null}
                    <Button icon="link" label={tx('btn.createLink')} busy={creating} disabled={!hoursOk} onPress={() => void create()} />
                  </View>
                ) : null}

                {fresh?.url ? (
                  <Callout alert>
                    <Txt variant="strong">{tx('guest.onceTitle')}</Txt>
                    <Txt>{tx('guest.onceBody')}</Txt>
                    <Txt selectable variant="strong" style={{ marginVertical: 6 }}>
                      {fresh.url}
                    </Txt>
                    <View style={{ gap: 8 }}>
                      <Button icon="share" label={tx('btn.shareLink')} onPress={() => void shareFresh()} />
                      <Button icon="check" label={tx('btn.linkShared')} variant="secondary" onPress={() => setFresh(null)} accessibilityHint={tx('guest.sharedHint')} />
                    </View>
                  </Callout>
                ) : null}

                {linksError ? <ErrorNote message={linksError} onRetry={() => void loadLinks()} /> : null}

                {(linksEnabled === true || links.length > 0) && !linksError ? (
                  <View style={{ gap: 8 }}>
                    <Txt variant="strong" accessibilityRole="header">
                      {tx('guest.active')}
                    </Txt>
                    {links.length === 0 ? <Txt sub>{tx('guest.none')}</Txt> : null}
                    {links.map((l, i) => {
                      const left = (Date.parse(l.expiresAt) - nowMs) / 60000;
                      return (
                        <View key={l.id} style={{ gap: 4, paddingVertical: 6 }}>
                          <Txt variant="strong" accessibilityRole="header">
                            {tx('guest.linkN', { n: i + 1 })}
                          </Txt>
                          <Txt variant="label">{tx('guest.created', { when: dateTimeShort(l.createdAt, lang), by: userLabel(l.by) })}</Txt>
                          <Txt variant="label">{left > 0 ? tx('guest.expires', { when: dateTimeShort(l.expiresAt, lang), left: durationText(left, lang) }) : tx('guest.expired')}</Txt>
                          <View style={{ alignItems: 'flex-start', paddingTop: 4 }}>
                            <Button icon="ban" label={tx('guest.revokeN', { n: i + 1 })} variant="secondary" onPress={() => revoke(l, i + 1)} />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            </Card>
          </>
        ) : null}
      </Screen>
    </View>
  );
}
