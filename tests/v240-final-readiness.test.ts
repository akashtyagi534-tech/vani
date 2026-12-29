import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();

describe('v2.4.0 Production Readiness, Security, Licensing & Tooling', () => {
  it('ships THIRD_PARTY_NOTICES.md and MODEL_LICENSES.md with strict code/weight separation', () => {
    const tpn = readFileSync(join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
    expect(tpn).toContain('onnxruntime-android');
    expect(tpn).toContain('vosk-android');
    expect(tpn).toContain('LICENSE_BLAZEFACE_APACHE2.txt');

    const ml = readFileSync(join(root, 'MODEL_LICENSES.md'), 'utf8');
    expect(ml).toContain('LICENSE BLOCKED');
    expect(ml).toMatch(/OmniVoice/i);
    expect(ml).toMatch(/ArcFace/i);
    expect(ml).toMatch(/FaceNet/i);
    expect(ml).toMatch(/CC-BY-4\.0/);
    expect(ml).toMatch(/Piper/i);
    expect(ml).toContain('7c50a10866889f0ac21d912c20537a055a597ed09fc1d3e5bcd798f9f0017e48');
    expect(ml).toContain('20663dcac4d5cb783a579c54d98339344a688e4ec6e1b4a4b059fd1235454cc7');
  });

  it('enforces Android network_security_config, allowBackup=false, and Frost config', () => {
    const nsc = readFileSync(join(root, 'android/app/src/main/res/xml/network_security_config.xml'), 'utf8');
    expect(nsc).toContain('cleartextTrafficPermitted="false"');
    expect(nsc).toContain('<certificates src="system" />');

    const manifest = readFileSync(join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain('android:usesCleartextTraffic="false"');
    expect(manifest).toContain('android:networkSecurityConfig="@xml/network_security_config"');

    const cap = readFileSync(join(root, 'capacitor.config.ts'), 'utf8');
    expect(cap).toContain("allowMixedContent: false");
    expect(cap).toContain("webContentsDebuggingEnabled: false");
    expect(cap).toContain("'#E6EEF8'");
  });

  it('includes v2.4.0 hardening in Vosk, SpeakerId, and FaceSecurity native plugins', () => {
    const vosk = readFileSync(join(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniVoskPlugin.java'), 'utf8');
    expect(vosk).toContain('public void deleteModel(');
    expect(vosk).toContain('getCanonicalFile()');

    const spk = readFileSync(join(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniSpeakerIdPlugin.java'), 'utf8');
    expect(spk).toContain('computeRms');
    expect(spk).toContain('maxAbs');

    const face = readFileSync(join(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniFaceSecurityPlugin.java'), 'utf8');
    expect(face).toContain('inJustDecodeBounds');
    expect(face).toContain('inSampleSize');
    expect(face).toContain('11_000_000');
  });

  it('ships valid Python syntax for wake-word training pipeline & Hunter PC bridge plus QA checklist', () => {
    for (const rel of ['scripts/wakeword/train_hey_vani.py', 'scripts/hunter-tts-bridge.py']) {
      expect(existsSync(join(root, rel))).toBe(true);
    }
    expect(existsSync(join(root, 'scripts/wakeword/README.md'))).toBe(true);
    expect(existsSync(join(root, 'docs/qa/DEVICE_QA_CHECKLIST_V24.md'))).toBe(true);

    const out = execFileSync('python3', [
      '-c',
      "import ast; [ast.parse(open(p).read(), p) for p in ('scripts/wakeword/train_hey_vani.py','scripts/hunter-tts-bridge.py')]; print('AST_OK')",
    ], { cwd: root, encoding: 'utf8' });
    expect(out.trim()).toBe('AST_OK');
  });

  it('keeps zero hardcoded secrets or unsafe DOM sinks across src/', () => {
    const check = execFileSync('node', [
      '-e',
      `const fs=require('fs'),p=require('path');
       const bad=[];
       const walk=d=>{for(const f of fs.readdirSync(d)){const fp=p.join(d,f);
         if(fs.statSync(fp).isDirectory()) walk(fp);
         else if(/\\.(ts|tsx|js|jsx)$/.test(f)){const s=fs.readFileSync(fp,'utf8');
           if(/dangerouslySetInnerHTML|innerHTML|outerHTML|\\beval\\(|document\\.write/.test(s)) bad.push(fp);
           if(/AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/.test(s)) bad.push('SECRET:'+fp);
         }}};
       walk('src'); console.log(JSON.stringify(bad));`,
    ], { cwd: root, encoding: 'utf8' });
    expect(JSON.parse(check.trim())).toEqual([]);
  });
});
