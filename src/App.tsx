import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { AppProvider, useApp } from './store/AppStore';
import { Splash } from './screens/Splash';
import { Onboarding } from './screens/Onboarding';
import { HomeScreen } from './screens/Home';
import { ChatScreen } from './screens/Chat';
import { PlayHub } from './screens/Play';
import { ChessGame, LudoGame, SnakeGame, CarromGame } from './screens/play/Games';
import { BrowserTool, CodeTool, ImagesTool, MarketTool, RelayTool, StudyTool, TerminalTool } from './screens/tools/Tools';
import { FilesTool, OcrTool, TranslateTool } from './screens/tools/ExtraTools';
import { WhiteboardTool } from './screens/tools/WhiteboardTool';
import { ReportsTool } from './screens/tools/ReportsTool';
import { VibesScreen } from './screens/VibesScreen';
import { RagKnowledgePage } from './screens/settings/EcosystemPages';
import { NotificationsScreen, ScanScreen, YaadeinScreen } from './screens/ReferenceScreens';
import { SettingsHub } from './screens/settings/SettingsHub';
import { SettingsPage } from './screens/settings/SettingsPage';
import { BottomNav } from './ui/BottomNav';
import { AppLockGate } from './ui/AppLockGate';

// Lazy-load heavy Vani Ultra modules on demand so cold startup stays lightweight.
const VoiceLabScreen = lazy(() =>
  import('./screens/VoiceLabScreen').then((m) => ({ default: m.VoiceLabScreen })),
);
const WakeWordStudioScreen = lazy(() =>
  import('./screens/WakeWordStudioScreen').then((m) => ({ default: m.WakeWordStudioScreen })),
);
const MarketingStudioScreen = lazy(() =>
  import('./screens/MarketingStudioScreen').then((m) => ({ default: m.MarketingStudioScreen })),
);
const AutomationCenterScreen = lazy(() =>
  import('./screens/AutomationCenterScreen').then((m) => ({ default: m.AutomationCenterScreen })),
);
const AvatarHudScreen = lazy(() =>
  import('./screens/AvatarHudScreen').then((m) => ({ default: m.AvatarHudScreen })),
);

function RouteLoading() {
  return (
    <div className="screen flex items-center justify-center tiny muted" role="status">
      Loading module…
    </div>
  );
}

const BOOT_MS = 1150;

function NotFound({ route }: { route: string }) {
  const { navigate } = useApp();
  return (
    <div className="screen flex flex-col items-center justify-center text-center">
      <div className="w-16 h-16 rounded-2xl grid place-items-center mb-4" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
        <Info size={28} />
      </div>
      <h2 className="h2">Ye page nahi mila</h2>
      <p className="sub mt-1.5 max-w-[30ch]">“{route}” ka koi route nahi hai. Wapas home chalo.</p>
      <button type="button" className="btn btn-primary mt-4" onClick={() => navigate('home', { replace: true })}>
        Home kholo
      </button>
    </div>
  );
}

function Router() {
  const { data, route, navigate } = useApp();
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const t = window.setTimeout(() => setBooting(false), BOOT_MS);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (booting) return;
    if (!data.onboardingDone && route !== 'onboarding') navigate('onboarding', { replace: true });
    else if (data.onboardingDone && route === 'onboarding') navigate('home', { replace: true });
  }, [booting, data.onboardingDone, route, navigate]);

  if (booting) {
    return (
      <>
        <div className="app-bg" />
        <div className="app-frame">
          <Splash />
        </div>
      </>
    );
  }

  const parts = route.split('/').filter(Boolean);
  const root = parts[0] ?? 'home';
  const sub = parts[1];
  let page: ReactNode;
  let showNav = false;

  if (!data.onboardingDone) {
    page = <Onboarding />;
  } else {
    switch (root) {
      case 'onboarding':
        page = <Onboarding />;
        break;
      case 'home':
      case '':
        page = <HomeScreen />;
        showNav = true;
        break;
      case 'scan':
        page = <ScanScreen />;
        showNav = true;
        break;
      case 'yaadein':
        page = <YaadeinScreen />;
        showNav = true;
        break;
      case 'notifications':
        page = <NotificationsScreen />;
        showNav = false;
        break;
      case 'vibes':
        page = <VibesScreen />;
        showNav = false;
        break;
      case 'wakeword-studio':
        page = (
          <Suspense fallback={<RouteLoading />}>
            <WakeWordStudioScreen />
          </Suspense>
        );
        showNav = false;
        break;
      case 'voice-studio':
        page = (
          <Suspense fallback={<RouteLoading />}>
            <VoiceLabScreen />
          </Suspense>
        );
        showNav = false;
        break;
      case 'marketing':
        page = (
          <Suspense fallback={<RouteLoading />}>
            <MarketingStudioScreen />
          </Suspense>
        );
        showNav = false;
        break;
      case 'automation':
        page = (
          <Suspense fallback={<RouteLoading />}>
            <AutomationCenterScreen />
          </Suspense>
        );
        showNav = false;
        break;
      case 'avatar':
        page = (
          <Suspense fallback={<RouteLoading />}>
            <AvatarHudScreen />
          </Suspense>
        );
        showNav = false;
        break;
      case 'chat':
        page = <ChatScreen />;
        showNav = true;
        break;
      case 'play':
        showNav = !sub;
        if (!sub) page = <PlayHub />;
        else if (sub === 'chess') page = <ChessGame />;
        else if (sub === 'snake') page = <SnakeGame />;
        else if (sub === 'ludo') page = <LudoGame />;
        else if (sub === 'carrom') page = <CarromGame />;
        else page = <NotFound route={route} />;
        break;
      case 'tools':
        showNav = false;
        if (sub === 'terminal') page = <TerminalTool />;
        else if (sub === 'market') page = <MarketTool />;
        else if (sub === 'browser') page = <BrowserTool />;
        else if (sub === 'study') page = <StudyTool />;
        else if (sub === 'images') page = <ImagesTool />;
        else if (sub === 'code') page = <CodeTool />;
        else if (sub === 'relay') page = <RelayTool />;
        else if (sub === 'rag') page = <RagKnowledgePage />;
        else if (sub === 'translate') page = <TranslateTool />;
        else if (sub === 'ocr') page = <OcrTool />;
        else if (sub === 'files') page = <FilesTool />;
        else if (sub === 'whiteboard') page = <WhiteboardTool />;
        else if (sub === 'reports') page = <ReportsTool />;
        else if (sub === 'reminders') page = (
          <Suspense fallback={<RouteLoading />}>
            <AutomationCenterScreen />
          </Suspense>
        );
        else page = <NotFound route={route} />;
        break;
      case 'settings':
        showNav = !sub;
        page = sub ? <SettingsPage pageId={sub} /> : <SettingsHub />;
        break;
      default:
        page = <NotFound route={route} />;
    }
  }

  return (
    <>
      <div className="app-bg" />
      <div className="app-frame">
        <AppLockGate>
          {page}
          {showNav && data.onboardingDone && <BottomNav />}
        </AppLockGate>
      </div>
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Router />
    </AppProvider>
  );
}
