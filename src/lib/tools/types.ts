import type { HttpTransport } from '../ai/transport';
import type { InstalledSkillState } from '../skills/types';
import type { InstalledPluginState } from '../plugins/types';
import type { DeviceBridge } from './device';

export type DecisionKind = 'action' | 'blocked' | 'info';

/** One persisted trace entry shown in Settings → Decision log. */
export type DecisionEntry = {
  id: string;
  ts: number;
  kind: DecisionKind;
  title: string;
  why: string;
  /** Tool name when the entry came from a tool call. */
  tool?: string;
};

export type StudyCard = {
  id: string;
  question: string;
  answer: string;
  known: boolean;
  createdAt: number;
};

export type ToolAgent = 'core' | 'phone' | 'music' | 'reminder' | 'weather' | 'memory' | 'study';

export type ToolOutcome = {
  ok: boolean;
  /** Short Hinglish text sent back to the model and logged in the decision log. */
  summary: string;
  data?: unknown;
  /** True when the owning sub-agent is switched off. */
  blocked?: boolean;
};

export type ToolContext = {
  agentEnabled: (id: string) => boolean;
  saveMemory: (text: string, tag: string) => void;
  addStudyCard: (question: string, answer: string) => void;
  device: DeviceBridge;
  transport?: HttpTransport;
  now?: () => number;
  installedSkills?: Record<string, InstalledSkillState>;
  installedPlugins?: Record<string, InstalledPluginState>;
  ragSearch?: (query: string, limit?: number) => string;
  ragAddNote?: (title: string, text: string) => void;
  memories?: string[];
};

export type ToolDefinition = {
  name: string;
  agent: ToolAgent;
  /** Tiny label used on chat trace chips. */
  label: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolOutcome>;
};
