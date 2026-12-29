import type { HttpTransport } from '../ai/transport';

export type PluginPermission = 'none' | 'network';

export type PluginToolResult = {
  ok: boolean;
  output: string;
};

export type PluginToolDef = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  sampleArgs: Record<string, unknown>;
  run: (args: Record<string, unknown>, transport?: HttpTransport) => Promise<PluginToolResult> | PluginToolResult;
};

export type PluginManifest = {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  license: 'MIT';
  sourceNote: string;
  permission: PluginPermission;
  platform: 'android-safe';
  tools: PluginToolDef[];
};

export type InstalledPluginState = {
  version: string;
  enabled: boolean;
  installedAt: number;
};
