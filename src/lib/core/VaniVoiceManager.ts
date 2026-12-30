/**
 * VaniVoiceManager — Single unified coordinator for ALL voice engines:
 * - Android System TTS & offline Sherpa-ONNX Piper (`activeTtsEngine()`)
 * - Voice Lab PC Bridge (Chatterbox MIT, VoxCPM2 Apache-2.0, gated OmniVoice)
 * - Existing Vosk offline STT & Wake-Word state awareness
 *
 * Uses `VaniResourceManager` so only ONE heavy voice engine is loaded at a time,
 * releasing the prior engine cleanly before activating the next one.
 */

import { loadTtsAdapterConfig } from '../voice/ttsAdapter';
import { activeTtsEngine, speakText, stopSpeaking } from '../voice/tts';
import type { TtsEngine } from '../voice/types';
import {
  addVoiceReference,
  deleteVoiceReference,
  generateWithVoiceLab,
  loadVoiceLibrary,
  type VoiceLabGenerateOptions,
  type VoiceLabGenerateResult,
  type VoiceLabReference,
} from '../voiceLab';
import type { VaniResourceManager } from './VaniResourceManager';

export type VoiceEngineId =
  | 'android-system-tts'
  | 'sherpa-piper-offline'
  | 'hunter-pc-bridge'
  | 'vosk-offline-stt'
  | 'hey-vani-wake-word';

export type UnifiedSpeakRequest = {
  text: string;
  id?: string;
  lang?: string;
  rate?: number;
  pitch?: number;
  voice?: string;
  engine?: TtsEngine;
};

export class VaniVoiceManager {
  private readonly resources: VaniResourceManager;
  private paused = false;

  constructor(resources: VaniResourceManager) {
    this.resources = resources;
  }

  getActiveEngineId(): string | null {
    return this.resources.getActiveVoiceEngine();
  }

  isPaused(): boolean {
    return this.paused;
  }

  async selectEngine(id: VoiceEngineId, onRelease?: () => void | Promise<void>) {
    return this.resources.acquireVoiceEngine(id, async () => {
      if (onRelease) await onRelease();
      stopSpeaking();
    });
  }

  async speak(req: UnifiedSpeakRequest): Promise<void> {
    this.paused = false;
    const mode = loadTtsAdapterConfig().mode;
    const targetId: VoiceEngineId =
      mode === 'hunter-tts-lab' || mode === 'openai-compat-server'
        ? 'hunter-pc-bridge'
        : mode === 'sherpa-piper-offline'
          ? 'sherpa-piper-offline'
          : 'android-system-tts';
    await this.selectEngine(targetId, () => {
      stopSpeaking();
    });
    if (req.engine) {
      await req.engine.speak({
        text: req.text,
        id: req.id ?? `vani-${Date.now()}`,
        lang: req.lang ?? 'hi-IN',
        rate: req.rate,
        pitch: req.pitch,
        voice: req.voice,
      });
      return;
    }
    await speakText({
      text: req.text,
      id: req.id ?? `vani-${Date.now()}`,
      lang: req.lang ?? 'hi-IN',
      rate: req.rate,
      pitch: req.pitch,
      voice: req.voice,
    });
  }

  async generateClonedOrFallback(opts: VoiceLabGenerateOptions): Promise<VoiceLabGenerateResult> {
    this.paused = false;
    const targetEngine: VoiceEngineId = opts.pcBridgeUrl?.trim() ? 'hunter-pc-bridge' : 'sherpa-piper-offline';
    await this.selectEngine(targetEngine, () => {
      stopSpeaking();
    });
    return generateWithVoiceLab(opts);
  }

  pause(): void {
    this.paused = true;
    stopSpeaking();
  }

  async resume(req: UnifiedSpeakRequest): Promise<void> {
    if (!this.paused) return;
    await this.speak(req);
  }

  stop(): void {
    this.paused = false;
    stopSpeaking();
  }

  async release(): Promise<boolean> {
    this.paused = false;
    stopSpeaking();
    return this.resources.releaseVoiceEngine();
  }

  getPlatformTtsKind(): TtsEngine['kind'] {
    return activeTtsEngine().kind;
  }

  listConsentedVoices(storage?: Storage): VoiceLabReference[] {
    return loadVoiceLibrary(storage);
  }

  addConsentedVoice(input: { name: string; wavBytes: Uint8Array; consentConfirmed: boolean }, storage?: Storage) {
    return addVoiceReference(input, storage);
  }

  removeConsentedVoice(id: string, storage?: Storage) {
    return deleteVoiceReference(id, storage);
  }
}
