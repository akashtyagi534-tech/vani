import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { AppAction, AppData, ProviderId, Secrets, Settings } from './state';
import { loadData, reducer, saveData, takeLegacySecrets } from './state';
import { applyFont, applyMotion, applyOrbTint, applyRadius, applyScale, applyTheme, type FontChoice, type ThemeId } from '../lib/themes';
import type { OrbStyleId } from '../lib/orbs';
import type { MoodId } from '../lib/moods';
import { activeSecretBackend, clearSecrets, emptySecrets, migrateLegacySecrets, saveSecret, type SecretBackend } from '../lib/secrets';

type AppContextValue = {
  data: AppData;
  dispatch: React.Dispatch<AppAction>;
  route: string;
  navigate: (path: string, opts?: { replace?: boolean }) => void;
  back: () => void;
  tab: TabId;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** Persist a BYOK key in secure storage, then mirror it into in-memory state. Throws on failure. */
  setSecret: (provider: ProviderId, value: string) => Promise<void>;
  secretsReady: boolean;
  secretError: string | null;
  secretBackend: SecretBackend;
  setFlag: (id: string, value: boolean) => void;
  setValue: (id: string, value: string | number) => void;
  setPermission: (id: string, value: boolean) => void;
  setAgent: (id: string, value: boolean) => void;
  resetAll: () => void;
};

export type TabId = 'home' | 'scan' | 'yaadein' | 'chat' | 'play' | 'settings';

const AppContext = createContext<AppContextValue | null>(null);

function readHash(): string {
  if (typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace(/^#\/?/, '');
  return raw || 'home';
}

// Serialize secret-store bootstraps so React StrictMode's double effect cannot race
// a legacy-key migration against the initial read.
let bootstrapChain: Promise<unknown> = Promise.resolve();
function enqueueSecretsBootstrap(): Promise<Secrets> {
  const run = bootstrapChain.then(() => migrateLegacySecrets(takeLegacySecrets()));
  bootstrapChain = run.catch(() => undefined);
  return run;
}

function errorText(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'unknown error';
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, dispatch] = useReducer(reducer, undefined, loadData);
  const [secretsReady, setSecretsReady] = useState(false);
  const [secretError, setSecretError] = useState<string | null>(null);
  const [secretBackend] = useState<SecretBackend>(() => activeSecretBackend());
  const [route, setRoute] = useState<string>(() => readHash());
  const routeRef = useRef(route);
  routeRef.current = route;

  // Load BYOK keys from secure storage once on launch (migrating any Phase 1 keys out of localStorage).
  useEffect(() => {
    let active = true;
    enqueueSecretsBootstrap()
      .then((secrets) => {
        if (!active) return;
        dispatch({ type: 'HYDRATE_SECRETS', secrets });
        setSecretError(null);
      })
      .catch((err) => {
        if (!active) return;
        setSecretError(`API keys secure storage se load nahi hui: ${errorText(err)}. Brain me key dobara save karo.`);
        dispatch({ type: 'HYDRATE_SECRETS', secrets: emptySecrets() });
      })
      .finally(() => {
        if (active) setSecretsReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Debounced persistence (streaming replies update state on every token). saveData never writes keys.
  const dataRef = useRef(data);
  dataRef.current = data;
  useEffect(() => {
    const timer = window.setTimeout(() => saveData(data), 120);
    return () => window.clearTimeout(timer);
  }, [data]);
  useEffect(() => () => saveData(dataRef.current), []);

  // apply theme tokens whenever they change
  useEffect(() => {
    applyTheme(data.settings.theme);
    applyFont(data.settings.font);
    applyScale(data.settings.scale);
    applyRadius(data.settings.radius);
    applyMotion(data.settings.reduceMotion);
    applyOrbTint(data.settings.orbTint);
  }, [data.settings.theme, data.settings.font, data.settings.scale, data.settings.radius, data.settings.reduceMotion, data.settings.orbTint]);

  // keep route synced with the browser history so Android hardware back works
  useEffect(() => {
    const onPop = () => setRoute(readHash());
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('hashchange', onPop);
    };
  }, []);

  const navigate = useCallback((path: string, opts?: { replace?: boolean }) => {
    const clean = path.replace(/^#?\/?/, '') || 'home';
    if (typeof window !== 'undefined') {
      const url = `#/${clean}`;
      if (opts?.replace) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    }
    setRoute(clean);
  }, []);

  const back = useCallback(() => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
    } else {
      navigate('home', { replace: true });
    }
  }, [navigate]);

  const setSecret = useCallback(async (provider: ProviderId, value: string) => {
    const clean = value.trim();
    try {
      await saveSecret(provider, clean);
      dispatch({ type: 'SET_SECRET', provider, value: clean });
      setSecretError(null);
    } catch (err) {
      const message = `Key save nahi ho payi: ${errorText(err)}`;
      setSecretError(message);
      throw new Error(message);
    }
  }, []);

  const resetAll = useCallback(() => {
    void clearSecrets().catch((err) => setSecretError(`Purani keys clear nahi hui: ${errorText(err)}`));
    dispatch({ type: 'RESET_ALL' });
  }, []);

  const value = useMemo<AppContextValue>(() => {
    const tab: TabId = route.startsWith('settings')
      ? 'settings'
      : route.startsWith('play') || route.startsWith('tools')
        ? 'play'
        : route.startsWith('chat')
          ? 'chat'
          : route.startsWith('scan')
            ? 'scan'
            : route.startsWith('yaadein')
              ? 'yaadein'
              : 'home';
    return {
      data,
      dispatch,
      route,
      navigate,
      back,
      tab,
      setSetting: (key, val) => dispatch({ type: 'SET_SETTING', key, value: val } as AppAction),
      setSecret,
      secretsReady,
      secretError,
      secretBackend,
      setFlag: (id, val) => dispatch({ type: 'SET_FLAG', id, value: val }),
      setValue: (id, val) => dispatch({ type: 'SET_VALUE', id, value: val }),
      setPermission: (id, val) => dispatch({ type: 'SET_PERMISSION', id, value: val }),
      setAgent: (id, val) => dispatch({ type: 'SET_AGENT', id, value: val }),
      resetAll,
    };
  }, [data, route, navigate, back, setSecret, secretsReady, secretError, secretBackend, resetAll]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export type { ThemeId, OrbStyleId, MoodId, FontChoice };
