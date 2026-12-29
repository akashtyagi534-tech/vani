import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OPEN_SOURCE_MODELS } from '../src/lib/models/manager';
import { TTS_ADAPTER_CATALOG } from '../src/lib/voice/ttsAdapter';

const root = process.cwd();

describe('v2.5.0 Offline Neural Piper TTS (Sherpa-ONNX 1.13.8) & AudioRecord Fixes', () => {
  it('registers 3 byte-verified MIT int8 Piper voice packs and marks Piper DEVICE TEST PENDING', () => {
    expect(OPEN_SOURCE_MODELS.length).toBe(11);
    const byId = Object.fromEntries(OPEN_SOURCE_MODELS.map((m) => [m.id, m]));
    expect(byId['piper_hi_priyamvada_int8']?.sha256).toBe('2997c7bbc211e524af83dfdffe7712942f10bd76c079a526af2e09d1f36a92f2');
    expect(byId['piper_hi_pratham_int8']?.sha256).toBe('20f568c56207c13b9a0d9478aec8b7d1449122e618aeebc7211f6abc942b58b7');
    expect(byId['piper_en_lessac_int8']?.sha256).toBe('f1c6d0295cf16087b05f80fdca5b44daca5cd78e2c425d419a42ba34929805f9');
    for (const id of ['piper_hi_priyamvada_int8', 'piper_hi_pratham_int8', 'piper_en_lessac_int8']) {
      expect(byId[id]?.license).toBe('MIT');
      expect(byId[id]?.category).toBe('tts');
      expect(byId[id]?.status).toBe('downloadable');
    }
    const piperCat = TTS_ADAPTER_CATALOG.find((c) => c.id === 'piper');
    expect(piperCat?.status).toBe('DEVICE TEST PENDING');
  });

  it('wires VaniNeuralTtsPlugin safely with Tar-Slip guard, AudioTrack PCM, and MainActivity registration', () => {
    const java = readFileSync(join(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniNeuralTtsPlugin.java'), 'utf8');
    expect(java).toContain('BZip2CompressorInputStream');
    expect(java).toContain('TarArchiveInputStream');
    expect(java).toContain('getCanonicalPath()');
    expect(java).toContain('Blocked unsafe tar entry path');
    expect(java).toContain('AudioTrack.MODE_STREAM');
    expect(java).toContain('public void deleteVoice(');

    const mainAct = readFileSync(join(root, 'android/app/src/main/java/com/akashtyagi/vani/MainActivity.java'), 'utf8');
    expect(mainAct).toContain('VaniNeuralTtsPlugin.class');

    const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
    expect(gradle).toContain('sherpa-onnx-static-1.13.8.aar');
    expect(gradle).toContain('commons-compress:1.28.0');
  });

  it('guards AudioRecord initialization and recording state in Vosk & SpeakerId plugins', () => {
    for (const f of ['VaniVoskPlugin.java', 'VaniSpeakerIdPlugin.java']) {
      const src = readFileSync(join(root, 'android/app/src/main/java/com/akashtyagi/vani/' + f), 'utf8');
      expect(src).toContain('AudioRecord.STATE_INITIALIZED');
      expect(src).toContain('AudioRecord.RECORDSTATE_RECORDING');
    }
  });

  it('uses Node 24 GitHub Actions and SHA-256 verified sherpa-onnx AAR download in CI', () => {
    const wf = readFileSync(join(root, '.github/workflows/android.yml'), 'utf8');
    expect(wf).toContain('pnpm/action-setup@v6');
    expect(wf).toContain('actions/upload-artifact@v7');
    expect(wf).toContain('b22c3fc1b6a45666d28892bb2f7694beeb77a8362d7ebd77c1a5431ec9435471');
    const gi = readFileSync(join(root, '.gitignore'), 'utf8');
    expect(gi).toContain('android/app/libs/*.aar');
  });
});
