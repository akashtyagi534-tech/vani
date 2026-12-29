/**
 * VaniCore — Single central engine hub connecting all 9 unified Vani Ultra managers.
 *
 * Zero duplicate engines, zero competing agents, single active heavy voice engine
 * enforced via `VaniResourceManager`.
 */

import { VaniAgentManager } from './VaniAgentManager';
import { VaniMarketingManager } from './VaniMarketingManager';
import { VaniModelManager } from './VaniModelManager';
import { VaniPluginManager } from './VaniPluginManager';
import { VaniRAGManager } from './VaniRAGManager';
import { VaniResourceManager, type StorageReport } from './VaniResourceManager';
import { VaniSkillManager } from './VaniSkillManager';
import { VaniVoiceManager } from './VaniVoiceManager';

export type VaniSystemSnapshot = {
  activeVoiceEngine: string | null;
  skillsCount: number;
  pluginsCount: number;
  ragDocsCount: number;
  marketingDraftsCount: number;
  tasksCount: number;
  awaitingApprovalCount: number;
  modelsCount: number;
  storage: StorageReport;
};

export class VaniCore {
  readonly resources: VaniResourceManager;
  readonly models: VaniModelManager;
  readonly voice: VaniVoiceManager;
  readonly skills: VaniSkillManager;
  readonly plugins: VaniPluginManager;
  readonly rag: VaniRAGManager;
  readonly marketing: VaniMarketingManager;
  readonly agent: VaniAgentManager;

  constructor(storage?: Storage) {
    this.resources = new VaniResourceManager();
    this.models = new VaniModelManager();
    this.voice = new VaniVoiceManager(this.resources);
    this.skills = new VaniSkillManager(storage);
    this.plugins = new VaniPluginManager(storage);
    this.rag = new VaniRAGManager();
    this.marketing = new VaniMarketingManager(this.voice, storage);
    this.agent = new VaniAgentManager({
      skills: this.skills,
      plugins: this.plugins,
      rag: this.rag,
      storage,
    });
  }

  getSystemSnapshot(storage?: Storage): VaniSystemSnapshot {
    const tasks = this.agent.listTasks();
    return {
      activeVoiceEngine: this.voice.getActiveEngineId(),
      skillsCount: this.skills.list().length,
      pluginsCount: this.plugins.list().length,
      ragDocsCount: this.rag.listDocs().length,
      marketingDraftsCount: this.marketing.listDrafts().length,
      tasksCount: tasks.length,
      awaitingApprovalCount: tasks.filter((t) => t.status === 'awaiting_approval').length,
      modelsCount: this.models.listAll().length,
      storage: this.resources.getStorageReport(storage),
    };
  }

  async disposeAll(): Promise<void> {
    await this.resources.disposeAll();
  }
}

export const vaniCore = new VaniCore();
