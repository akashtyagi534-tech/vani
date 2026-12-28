import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { AppAction, AppData, ProviderId, Settings } from './state';
import { loadData, reducer, saveData } from './state';
import { applyFont, applyMotion, applyOrbTint, applyRadius, applyScale, applyTheme, type FontChoice, type ThemeId } from '../lib/themes';
import type { OrbStyleId } from '../lib/orbs';
import type { MoodId } from '../lib/moods';

type AppContextValue = {
  data: AppData;
  dispatch: React.Dispatch<AppAction>;
  route: string;
  navigate: (path: string, opts?: { replace?: boolean }) => void;
  back: () => void;
  tab: TabId;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  setSecret: (provider: ProviderId, value: string) => void;
  setFlag: (id: string, value: boolean) => void;
  setValue: (id: string, value: string | number) => void;
  setPermission: (id: string, value: boolean) => void;
  setAgent: (id: string, value: boolean) => void;
  resetAll: () => void;
};

export type TabId = 'home' | 'chat' | 'play' | 'settings';

const AppContext = createContext<AppContextValue | null>(null);

function readHash(): string {
  if (typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace(/^#\/?/, '');
  return raw || 'home';
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, dispatch] = useReducer(reducer, undefined, loadData);
  const [route, setRoute] = useState<string>(() => readHash());
  const routeRef = useRef(route);
  routeRef.current = route;

  // persist
  useEffect(() => {
    saveData(data);
  }, [data]);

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
      const fallback = routeRef.current.includes('/') ? 'home' : 'home';
      navigate(fallback, { replace: true });
    }
  }, [navigate]);

  const value = useMemo<AppContextValue>(() => {
    const tab: TabId = route.startsWith('settings')
      ? 'settings'
      : route.startsWith('play') || route.startsWith('tools')
        ? 'play'
        : route.startsWith('chat')
          ? 'chat'
          : 'home';
    return {
      data,
      dispatch,
      route,
      navigate,
      back,
      tab,
      setSetting: (key, val) => dispatch({ type: 'SET_SETTING', key, value: val } as AppAction),
      setSecret: (provider, val) => dispatch({ type: 'SET_SECRET', provider, value: val }),
      setFlag: (id, val) => dispatch({ type: 'SET_FLAG', id, value: val }),
      setValue: (id, val) => dispatch({ type: 'SET_VALUE', id, value: val }),
      setPermission: (id, val) => dispatch({ type: 'SET_PERMISSION', id, value: val }),
      setAgent: (id, val) => dispatch({ type: 'SET_AGENT', id, value: val }),
      resetAll: () => dispatch({ type: 'RESET_ALL' }),
    };
  }, [data, route, navigate, back]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export type { ThemeId, OrbStyleId, MoodId, FontChoice };
