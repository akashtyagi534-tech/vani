package com.akashtyagi.vani;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.security.KeyStore;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Offline Speaker Identification plugin backed by ONNX Runtime SpeakerNet.
 * - Requires explicit user trigger & consent flag (`consent: true`).
 * - Zero hidden/background microphone recording.
 * - Encrypts the averaged 256-dim voiceprint with Android Keystore AES-256-GCM.
 * - Distinct from OS BiometricPrompt hardware authentication.
 */
@CapacitorPlugin(name = "VaniSpeakerId")
public class VaniSpeakerIdPlugin extends Plugin {
    private static final String MODEL_ID = "nemo_speakernet_onnx";
    private static final String MODEL_FILE = "nemo_en_speakerverification_speakernet.onnx";
    private static final String PREFS = "vani_speaker_id_v1";
    private static final String KEY_EMB_CT = "voiceprint_ct";
    private static final String KEY_EMB_IV = "voiceprint_iv";
    private static final String KEY_SAMPLES = "sample_count";
    private static final String KEY_ALIAS = "VaniSpeakerIdAesKey";
    private static final int SAMPLE_RATE = 16000;
    private static final int CAPTURE_SECONDS = 3;
    private static final float DEFAULT_THRESHOLD = 0.65f;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private SpeakerNetVerifier verifier;

    private File modelFile() {
        return new File(new File(getContext().getFilesDir(), "vani_models/" + MODEL_ID), MODEL_FILE);
    }

    private boolean isModelReady() {
        File f = modelFile();
        return f.exists() && f.length() > 10_000_000L;
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return kg.generateKey();
    }

    private void saveVoiceprint(float[] emb, int count) throws Exception {
        ByteBuffer bb = ByteBuffer.allocate(emb.length * 4).order(ByteOrder.LITTLE_ENDIAN);
        for (float v : emb) bb.putFloat(v);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
        byte[] ct = c.doFinal(bb.array());
        prefs().edit()
            .putString(KEY_EMB_CT, Base64.encodeToString(ct, Base64.NO_WRAP))
            .putString(KEY_EMB_IV, Base64.encodeToString(c.getIV(), Base64.NO_WRAP))
            .putInt(KEY_SAMPLES, count)
            .apply();
    }

    private float[] loadVoiceprint() {
        String ctB64 = prefs().getString(KEY_EMB_CT, null);
        String ivB64 = prefs().getString(KEY_EMB_IV, null);
        if (ctB64 == null || ivB64 == null) return null;
        try {
            byte[] ct = Base64.decode(ctB64, Base64.NO_WRAP);
            byte[] iv = Base64.decode(ivB64, Base64.NO_WRAP);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, getOrCreateKey(), new GCMParameterSpec(128, iv));
            byte[] pt = c.doFinal(ct);
            ByteBuffer bb = ByteBuffer.wrap(pt).order(ByteOrder.LITTLE_ENDIAN);
            float[] out = new float[pt.length / 4];
            for (int i = 0; i < out.length; i++) out[i] = bb.getFloat();
            return out;
        } catch (Exception e) {
            return null;
        }
    }

    private SpeakerNetVerifier ensureVerifier() throws Exception {
        if (verifier == null) {
            verifier = new SpeakerNetVerifier(modelFile());
        }
        return verifier;
    }

    @SuppressLint("MissingPermission")
    private float[] capture3SecPcm() {
        int total = SAMPLE_RATE * CAPTURE_SECONDS;
        int minBuf = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        int bufSize = Math.max(minBuf * 2, SAMPLE_RATE);
        AudioRecord ar = new AudioRecord(
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            bufSize
        );
        if (ar.getState() != AudioRecord.STATE_INITIALIZED) {
            try { ar.release(); } catch (Exception ignored) {}
            return new float[0];
        }
        short[] chunk = new short[1600];
        float[] out = new float[total];
        int filled = 0;
        try {
            ar.startRecording();
            if (ar.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                return new float[0];
            }
            while (filled < total) {
                int n = ar.read(chunk, 0, Math.min(chunk.length, total - filled));
                if (n <= 0) break;
                for (int i = 0; i < n; i++) out[filled + i] = chunk[i] / 32768.0f;
                filled += n;
            }
        } finally {
            try { ar.stop(); } catch (Exception ignored) {}
            try { ar.release(); } catch (Exception ignored) {}
        }
        if (filled < SAMPLE_RATE) return new float[0];
        if (filled == total) return out;
        float[] trimmed = new float[filled];
        System.arraycopy(out, 0, trimmed, 0, filled);
        return trimmed;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject out = new JSObject();
        int samples = prefs().getInt(KEY_SAMPLES, 0);
        boolean hasPrint = prefs().contains(KEY_EMB_CT);
        out.put("modelInstalled", isModelReady());
        out.put("modelId", MODEL_ID);
        out.put("enrolled", hasPrint && samples >= 1);
        out.put("sampleCount", samples);
        out.put("recommendedSamples", 3);
        out.put("encrypted", true);
        call.resolve(out);
    }

    private static float computeRms(float[] pcm) {
        double sum = 0.0;
        for (float s : pcm) sum += (double) s * s;
        return (float) Math.sqrt(sum / Math.max(1, pcm.length));
    }

    private static float maxAbs(float[] pcm) {
        float peak = 0f;
        for (float s : pcm) {
            float a = Math.abs(s);
            if (a > peak) peak = a;
        }
        return peak;
    }

    @PluginMethod
    public void enrollSample(PluginCall call) {
        if (!Boolean.TRUE.equals(call.getBoolean("consent", false))) {
            call.reject("Explicit user consent is required to enroll a voiceprint.");
            return;
        }
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            call.reject("Microphone permission (RECORD_AUDIO) is required.");
            return;
        }
        if (!isModelReady()) {
            call.reject("Download nemo_speakernet_onnx (22.3 MB, Apache-2.0) in Voice Models first.");
            return;
        }
        executor.execute(() -> {
            try {
                float[] pcm = capture3SecPcm();
                if (pcm.length < SAMPLE_RATE) {
                    call.reject("Insufficient audio captured. Speak clearly for 3 seconds.");
                    return;
                }
                float rms = computeRms(pcm);
                if (rms < 0.008f) {
                    call.reject("Audio too quiet or silent (RMS " + String.format("%.4f", rms) + "). Speak closer to mic.");
                    return;
                }
                if (maxAbs(pcm) > 0.99f && rms > 0.6f) {
                    call.reject("Audio heavily clipped/distorted. Lower volume or reduce noise.");
                    return;
                }
                float[] emb = ensureVerifier().computeEmbedding(pcm);
                float[] prev = loadVoiceprint();
                int prevCount = prev != null ? prefs().getInt(KEY_SAMPLES, 0) : 0;
                int newCount = prevCount + 1;
                float[] merged = new float[emb.length];
                if (prev != null && prev.length == emb.length && prevCount > 0) {
                    for (int i = 0; i < emb.length; i++) {
                        merged[i] = (prev[i] * prevCount + emb[i]) / newCount;
                    }
                    merged = SpeakerNetVerifier.l2Normalize(merged);
                } else {
                    merged = emb;
                }
                saveVoiceprint(merged, newCount);
                JSObject out = new JSObject();
                out.put("enrolled", true);
                out.put("sampleCount", newCount);
                out.put("encrypted", true);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Enrollment failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void verifyAudio(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            call.reject("Microphone permission (RECORD_AUDIO) is required.");
            return;
        }
        if (!isModelReady()) {
            call.reject("Download nemo_speakernet_onnx in Voice Models first.");
            return;
        }
        float[] stored = loadVoiceprint();
        if (stored == null) {
            call.reject("No encrypted voiceprint enrolled yet.");
            return;
        }
        float threshold = call.getFloat("threshold", DEFAULT_THRESHOLD);
        executor.execute(() -> {
            try {
                float[] pcm = capture3SecPcm();
                if (pcm.length < SAMPLE_RATE) {
                    call.reject("Insufficient audio captured.");
                    return;
                }
                float rms = computeRms(pcm);
                if (rms < 0.008f) {
                    call.reject("Audio too quiet or silent — verification aborted.");
                    return;
                }
                float[] emb = ensureVerifier().computeEmbedding(pcm);
                float score = SpeakerNetVerifier.cosineSimilarity(stored, emb);
                JSObject out = new JSObject();
                out.put("matched", score >= threshold);
                out.put("score", score);
                out.put("threshold", threshold);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Speaker verification failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void deleteVoiceprint(PluginCall call) {
        prefs().edit().clear().apply();
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            if (ks.containsAlias(KEY_ALIAS)) ks.deleteEntry(KEY_ALIAS);
        } catch (Exception ignored) {
        }
        JSObject out = new JSObject();
        out.put("deleted", true);
        call.resolve(out);
    }

    @Override
    protected void handleOnDestroy() {
        if (verifier != null) {
            verifier.close();
            verifier = null;
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
