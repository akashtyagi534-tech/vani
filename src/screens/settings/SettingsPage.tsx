import { Info } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { PAGES } from './registry';
import { SettingsPageShell } from './Page';
import { AgentsPage, AppearancePage, BrainPage, MemoryPage, PersonalPage, VoicePage } from './pages';
import { AboutPage, BackupPage, ConnectorsPage, DecisionLogPage, PermissionsPage, SecretPage } from './pages2';
import { PluginMarketplacePage, RagKnowledgePage, SecurityOwnershipPage, SkillsMarketplacePage } from './EcosystemPages';
import { AutomationMacrosPage, ModelManagerPage, SystemStatusPage } from './RecoveryPages';
import { MessagesSettingsPage, PersonaPage } from '../ReferenceScreens';
import { UltraFeaturesPage } from '../UltraPage';
import { GenericSettingsPage } from './GenericPage';
import { MitLicencesPage } from './MitLicences';
import { AppLockPage } from './AppLockPage';
import { StudyModePage } from './StudyModePage';
import { AdvancedHubPage, BehaviourPage, OptionalIntegrationsPage } from './MayaParityPages';

const CUSTOM: Record<string, () => React.ReactNode> = {
  personal: PersonalPage,
  applock: AppLockPage,
  study: StudyModePage,
  persona: PersonaPage,
  ultra: UltraFeaturesPage,
  messages: MessagesSettingsPage,
  brain: BrainPage,
  voice: VoicePage,
  models: ModelManagerPage,
  memory: MemoryPage,
  agents: AgentsPage,
  skills: SkillsMarketplacePage,
  plugins: PluginMarketplacePage,
  rag: RagKnowledgePage,
  macros: AutomationMacrosPage,
  appearance: AppearancePage,
  advanced: AdvancedHubPage,
  optional: OptionalIntegrationsPage,
  behaviour: BehaviourPage,
  permissions: PermissionsPage,
  'decision-log': DecisionLogPage,
  connectors: ConnectorsPage,
  status: SystemStatusPage,
  security: SecurityOwnershipPage,
  backup: BackupPage,
  about: AboutPage,
  'mit-licences': MitLicencesPage,
  secret: SecretPage,
};

export function SettingsPage({ pageId }: { pageId: string }) {
  const { navigate } = useApp();
  const Cmp = CUSTOM[pageId];
  if (Cmp) return <Cmp />;

  const meta = PAGES.find((p) => p.id === pageId);
  if (meta) return <GenericSettingsPage pageId={pageId} />;

  return (
    <SettingsPageShell title="Not found">
      <div className="card text-center py-8">
        <Info size={26} className="accent mx-auto" />
        <h2 className="h2 mt-3">Ye settings page nahi mila</h2>
        <p className="sub mt-1.5">“{pageId}” naam ka koi page nahi hai.</p>
        <button type="button" className="btn btn-primary mt-4" onClick={() => navigate('settings', { replace: true })}>
          Settings kholo
        </button>
      </div>
    </SettingsPageShell>
  );
}
