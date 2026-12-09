import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, View } from 'react-native';
import { Alert } from './src/alert';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeResult, describeSticker, errorText, parseLink, runCommand, runScene, runSticker, statusOf, type Action } from './src/api';
import { isConfigured, loadConfig, saveConfig, type Config } from './src/config';
import { DataProvider, useData } from './src/data';
import { useAppFonts } from './src/fonts';
import { LangProvider } from './src/i18n/LangContext';
import { tr } from './src/i18n';
import { userLabel } from './src/format';
import { NavContext, type NavApi, type SubId, type TabId } from './src/nav';
import { nfcSupported } from './src/nfc';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { EconomyScreen } from './src/screens/EconomyScreen';
import { EmergencyScreen } from './src/screens/EmergencyScreen';
import { LightsScreen } from './src/screens/LightsScreen';
import { MealsScreen } from './src/screens/MealsScreen';
import { MoreScreen } from './src/screens/MoreScreen';
import { NewsScreen } from './src/screens/NewsScreen';
import { PanelScreen } from './src/screens/PanelScreen';
import { SchoolScreen } from './src/screens/SchoolScreen';
import { SecurityScreen } from './src/screens/SecurityScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { StickersScreen } from './src/screens/StickersScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { WallFrameProvider } from './src/wallframe';
import { SideRail, TabBar } from './src/TabBar';
import { useLayoutClass } from './src/hooks';
import { ThemeProvider, useTheme } from './src/ThemeContext';
import type { Status } from './src/types';
import { StatusBanner } from './src/ui';

export default function App() {
  const fonts = useAppFonts();
  if (!fonts.ready) return null;
  return (
    <SafeAreaProvider>
      <LangProvider>
        <ThemeProvider fontsOk={fonts.ok}>
          <WallFrameProvider>
            <Root />
          </WallFrameProvider>
        </ThemeProvider>
      </LangProvider>
    </SafeAreaProvider>
  );
}

const IDLE: Status = { kind: 'idle', text: '' };

// Versión de prueba (EXPO_PUBLIC_DEMO=1): cartel permanente y botón de opinión. Sin la variable es null y el módulo no entra en el build.
const DemoBanner = process.env.EXPO_PUBLIC_DEMO === '1' ? (require('./src/demo/DemoUi') as typeof import('./src/demo/DemoUi')).DemoBanner : null;

function Root() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [cfg, setCfg] = useState<Config | null>(null);
  const [draft, setDraft] = useState<Config>({ backendUrl: '', apiKey: '' });
  const [showSettings, setShowSettings] = useState(false);
  const [tab, setTab] = useState<TabId>('panel');
  const [sub, setSub] = useState<SubId | null>(null);
  // true mientras una pantalla tiene cambios sin guardar (ficha, horario, comidas…)
  const dirtyRef = useRef(false);
  const [status, setStatus] = useState<Status>(IDLE);
  const [nfcOk, setNfcOk] = useState(true);
  const lastLink = useRef<{ url: string; at: number } | null>(null);
  const initialHandled = useRef(false);

  useEffect(() => {
    loadConfig().then((c) => {
      setCfg(c);
      setDraft(c);
      setShowSettings(!isConfigured(c));
    });
    nfcSupported().then(setNfcOk);
  }, []);

  const configured = cfg !== null && isConfigured(cfg);

  // Los avisos de «hecho» y de error se cierran solos
  useEffect(() => {
    if (status.kind !== 'ok' && status.kind !== 'error') return;
    // El aviso con «Deshacer» dura más para que dé tiempo a pulsarlo
    const id = setTimeout(() => setStatus(IDLE), status.kind === 'error' ? 8000 : status.undo ? 7000 : 4000);
    return () => clearTimeout(id);
  }, [status]);

  const runSceneNow = useCallback(
    async (id: string, label?: string) => {
      if (!cfg) return;
      setStatus({ kind: 'busy', text: tr('run.scene', { label: label ?? tr('run.sceneDefault') }) });
      try {
        await runScene(cfg, id);
        setStatus({ kind: 'ok', text: label ? tr('run.doneLabel', { label }) : tr('common.done') });
      } catch (e) {
        setStatus({ kind: 'error', text: errorText(e) });
      }
    },
    [cfg],
  );

  const runCommandNow = useCallback(
    async (action: Action, ids: string[]) => {
      if (!cfg) return;
      setStatus({ kind: 'busy', text: tr('run.running') });
      try {
        setStatus(describeResult(await runCommand(cfg, action, ids), ids.length));
      } catch (e) {
        setStatus({ kind: 'error', text: errorText(e) });
      }
    },
    [cfg],
  );

  const runStickerNow = useCallback(
    async (code: string) => {
      if (!cfg) return;
      setStatus({ kind: 'busy', text: tr('run.sticker') });
      try {
        setStatus(describeSticker(await runSticker(cfg, code)));
      } catch (e) {
        setStatus({ kind: 'error', text: statusOf(e) === 404 ? tr('run.stickerRevoked') : errorText(e) });
      }
    },
    [cfg],
  );

  // Pegatina tocada -> lar://s/<código> (o lucesnfc://s/<código>; también los enlaces antiguos lucesnfc://cmd/… y lucesnfc://run/…)
  useEffect(() => {
    if (!cfg || !isConfigured(cfg)) return;
    const handle = (url: string | null) => {
      if (!url) return;
      const parsed = parseLink(url);
      if (!parsed) return;
      const now = Date.now();
      const last = lastLink.current;
      if (last && last.url === url && now - last.at < 3000) return; // evita doble disparo
      lastLink.current = { url, at: now };
      if (parsed.type === 'sticker') runStickerNow(parsed.code);
      else if (parsed.type === 'scene') runSceneNow(parsed.id);
      else runCommandNow(parsed.action, parsed.ids);
    };
    // El enlace con el que se abrió la app se consume una sola vez (no se repite al guardar ajustes)
    if (!initialHandled.current) {
      initialHandled.current = true;
      Linking.getInitialURL().then(handle);
    }
    const sub = Linking.addEventListener('url', (e) => handle(e.url));
    return () => sub.remove();
  }, [cfg, runSceneNow, runCommandNow, runStickerNow]);

  const save = async () => {
    await saveConfig(draft);
    const c = await loadConfig();
    setCfg(c);
    setShowSettings(!isConfigured(c));
  };

  /** Ejecuta la salida; si hay cambios sin guardar, antes pide confirmación (no se pierde nada por un toque sin querer). */
  const guarded = useCallback((leave: () => void) => {
    if (!dirtyRef.current) {
      leave();
      return;
    }
    Alert.alert(tr('guard.title'), tr('guard.body'), [
      { text: tr('guard.stay'), style: 'cancel' },
      {
        text: tr('guard.leave'),
        style: 'destructive',
        onPress: () => {
          dirtyRef.current = false;
          leave();
        },
      },
    ]);
  }, []);

  // Botón atrás de Android: cierra ajustes, vuelve de una pantalla de «Más» a su lista o vuelve al Panel
  useEffect(() => {
    if (Platform.OS === 'web') return undefined; // en navegador no hay botón atrás de Android
    const sub2 = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showSettings && configured) {
        setShowSettings(false);
        return true;
      }
      if (configured && sub !== null) {
        guarded(() => setSub(null));
        return true;
      }
      if (configured && tab !== 'panel') {
        guarded(() => {
          setSub(null);
          setTab('panel');
        });
        return true;
      }
      return false;
    });
    return () => sub2.remove();
  }, [showSettings, configured, tab, sub, guarded]);

  const nav = useMemo<NavApi>(
    () => ({
      tab,
      sub,
      go: (next) =>
        guarded(() => {
          setShowSettings(false);
          setSub(null);
          setTab(next);
        }),
      open: (next) => {
        setShowSettings(false);
        setTab(next === 'economy' ? 'panel' : 'more');
        setSub(next);
      },
      back: () => guarded(() => setSub(null)),
      openSettings: () => guarded(() => setShowSettings(true)),
      openEvents: () =>
        guarded(() => {
          setShowSettings(false);
          setSub(null);
          setTab('calendar');
        }),
      setDirty: (d) => {
        dirtyRef.current = d;
      },
    }),
    [tab, sub, guarded],
  );

  if (cfg === null) {
    return <View style={{ flex: 1, backgroundColor: t.colors.bg }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
      {DemoBanner ? <DemoBanner /> : null}
      <NavContext.Provider value={nav}>
        {configured ? (
          <DataProvider key={`${cfg.backendUrl}|${cfg.apiKey}`} cfg={cfg} onStatus={setStatus}>
            <Shell
              cfg={cfg}
              tab={tab}
              sub={sub}
              onTab={nav.go}
              showSettings={showSettings}
              onCloseSettings={() => setShowSettings(false)}
              draft={draft}
              onDraft={setDraft}
              onSave={save}
              nfcOk={nfcOk}
              status={status}
              onStatus={setStatus}
              onRunScene={runSceneNow}
            />
          </DataProvider>
        ) : (
          <SettingsScreen draft={draft} onDraft={setDraft} onSave={save} onClose={null} configured={false} nfcOk={nfcOk} user={null} />
        )}
      </NavContext.Provider>
    </View>
  );
}

type ShellProps = {
  cfg: Config;
  tab: TabId;
  sub: SubId | null;
  onTab: (t: TabId) => void;
  showSettings: boolean;
  onCloseSettings: () => void;
  draft: Config;
  onDraft: (c: Config) => void;
  onSave: () => void;
  nfcOk: boolean;
  status: Status;
  onStatus: (s: Status) => void;
  onRunScene: (id: string, label?: string) => void;
};

/** Pantallas y barra de pestañas; vive dentro de DataProvider. */
function Shell(p: ShellProps) {
  const d = useData();
  const tablet = useLayoutClass() === 'tablet';
  const refresh = useRef(d.refreshStale);
  refresh.current = d.refreshStale;

  // Al cambiar de pestaña se actualiza lo que lleve más de 30 s sin refrescarse
  useEffect(() => {
    refresh.current(30000);
  }, [p.tab]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBanner status={p.status} onDismiss={() => p.onStatus(IDLE)} />
      <View style={{ flex: 1, flexDirection: tablet ? 'row' : 'column' }}>
        {tablet && !p.showSettings ? <SideRail active={p.tab} onChange={p.onTab} /> : null}
        <View style={{ flex: 1 }}>
        {p.showSettings ? (
          <SettingsScreen
            draft={p.draft}
            onDraft={p.onDraft}
            onSave={p.onSave}
            onClose={p.onCloseSettings}
            configured
            nfcOk={p.nfcOk}
            user={d.me.data ? userLabel(d.me.data.user) : null}
          />
        ) : p.sub === 'economy' ? (
          <EconomyScreen />
        ) : p.tab === 'panel' ? (
          <PanelScreen />
        ) : p.tab === 'lights' ? (
          <LightsScreen />
        ) : p.tab === 'tasks' ? (
          <TasksScreen />
        ) : p.tab === 'calendar' ? (
          <CalendarScreen />
        ) : p.tab === 'shop' ? (
          <ShopScreen />
        ) : p.sub === 'school' ? (
          <SchoolScreen />
        ) : p.sub === 'meals' ? (
          <MealsScreen />
        ) : p.sub === 'emergency' ? (
          <EmergencyScreen />
        ) : p.sub === 'stickers' ? (
          <StickersScreen cfg={p.cfg} nfcOk={p.nfcOk} onStatus={p.onStatus} onRunScene={p.onRunScene} />
        ) : p.sub === 'security' ? (
          <SecurityScreen />
        ) : p.sub === 'news' ? (
          <NewsScreen />
        ) : (
          <MoreScreen />
        )}
        </View>
      </View>
      {p.showSettings || tablet ? null : <TabBar active={p.tab} onChange={p.onTab} />}
    </KeyboardAvoidingView>
  );
}
