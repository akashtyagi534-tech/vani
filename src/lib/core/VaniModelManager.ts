/**
 * VaniModelManager — Unified catalog & licensing inspector covering both
 * on-device Android models (`src/lib/models/manager.ts`) and optional PC-bridge
 * Voice Lab models (`src/lib/voiceLab/catalog.ts`).
 *
 * ZERO large weights are auto-downloaded or bundled inside the APK.
 */

import {
  EXCLUDED_PROPRIETARY_ASSETS,
  OPEN_SOURCE_MODELS,
  formatBytes,
  type ModelCatalogEntry,
} from '../models/manager';
import {
  VOICE_LAB_MODEL_LIST,
  formatBytesGb,
  type VoiceLabModelSpec,
} from '../voiceLab/catalog';

export type UnifiedModelSummary = {
  id: string;
  name: string;
  placement: 'on-device-optional' | 'pc-bridge-only';
  license: string;
  nonCommercial: boolean;
  sizeBytes: number;
  sizeLabel: string;
  downloadOnDemandOnly: true;
};

export class VaniModelManager {
  listOnDeviceModels(): ModelCatalogEntry[] {
    return [...OPEN_SOURCE_MODELS];
  }

  listPcBridgeModels(): VoiceLabModelSpec[] {
    return [...VOICE_LAB_MODEL_LIST];
  }

  listAll(): UnifiedModelSummary[] {
    const onDevice: UnifiedModelSummary[] = OPEN_SOURCE_MODELS.map((m) => ({
      id: m.id,
      name: m.name,
      placement: 'on-device-optional',
      license: m.license,
      nonCommercial: /non-commercial|cc-by-nc/i.test(m.license),
      sizeBytes: m.bytes,
      sizeLabel: formatBytes(m.bytes),
      downloadOnDemandOnly: true,
    }));

    const pcOnly: UnifiedModelSummary[] = VOICE_LAB_MODEL_LIST.map((m) => ({
      id: m.id,
      name: m.name,
      placement: 'pc-bridge-only',
      license: m.license,
      nonCommercial: m.nonCommercial,
      sizeBytes: m.totalSizeBytes,
      sizeLabel: formatBytesGb(m.totalSizeBytes),
      downloadOnDemandOnly: true,
    }));

    return [...onDevice, ...pcOnly];
  }

  listExcludedProprietaryAssets() {
    return [...EXCLUDED_PROPRIETARY_ASSETS];
  }

  getSizeDisclosure(modelId: string): { found: boolean; label: string; nonCommercial: boolean } {
    const match = this.listAll().find((m) => m.id === modelId);
    if (!match) return { found: false, label: 'Unknown model', nonCommercial: false };
    return {
      found: true,
      label: `${match.name}: ${match.sizeLabel} (${match.placement}, ${match.license})`,
      nonCommercial: match.nonCommercial,
    };
  }
}
