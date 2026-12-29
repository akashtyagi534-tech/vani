package com.akashtyagi.vani;

import android.Manifest;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.NoiseSuppressor;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Live 16 kHz mono PCM Audio Engine bridging:
 *   AudioRecord -> hardware AEC/NS -> DtlnAecProcessor (LiteRT) -> SileroVadProcessor (ONNX Runtime)
 *   -> VaniWakeWordEngine (custom TFLite slot, honest fallback report when absent).
 *
 * Also supports acoustic barge-in monitoring (`bargeInMonitor: true`) during TTS playback,
 * and automatically unpacks the bundled MIT upstream models from `assets/models/` on first use
 * so Silero VAD and DTLN-AEC run offline out of the box.
 */
@CapacitorPlugin(name = "VaniAudioEngine")
public class VaniAudioEnginePlugin extends Plugin {
    public static final int SAMPLE_RATE = 16000;
    public static final int VAD_CHUNK = 512;
    public static final int DTLN_HOP = 128;

    private final SileroVadProcessor sileroVad = new SileroVadProcessor();
    private final DtlnAecProcessor dtlnAec = new DtlnAecProcessor();
    private final VaniWakeWordEngine wakeEngine = new VaniWakeWordEngine();

    private final AtomicBoolean streaming = new AtomicBoolean(false);
    private Thread captureThread;
    private volatile boolean useDtln = true;
    private volatile boolean useVad = true;
    private volatile boolean bargeInMonitor = false;
    private volatile boolean bundledReady = false;
    private volatile float vadThreshold = 0.5f;
    private volatile boolean hwAecActive = false;
    private volatile boolean hwNsActive = false;
    private volatile long framesProcessed = 0;
    private volatile long droppedFrames = 0;
    private volatile float lastRms = 0f;
    private volatile float lastVadProb = 0f;
    private volatile boolean lastIsSpeech = false;
    private volatile float noiseFloor = 0.04f;
    private volatile double avgLatencyMs = 0.0;
    private volatile String lastError = "";

    private File modelFile(String id, String fileName) {
        return new File(new File(getContext().getFilesDir(), "vani_models/" + id), fileName);
    }

    private boolean isModelVerified(String id, String fileName) {
        File dir = new File(getContext().getFilesDir(), "vani_models/" + id);
        return new File(dir, ".ok").exists() && new File(dir, fileName).exists();
    }

    private synchronized void ensureBundledModels() {
        boolean allOk = true;
        allOk &= unpackBundledAsset("models/silero_vad.onnx", "silero_vad_onnx", "silero_vad.onnx");
        allOk &= unpackBundledAsset("models/dtln_aec_128_1.tflite", "dtln_aec_stage1", "dtln_aec_128_1.tflite");
        allOk &= unpackBundledAsset("models/dtln_aec_128_2.tflite", "dtln_aec_stage2", "dtln_aec_128_2.tflite");
        bundledReady = allOk;
    }

    private boolean unpackBundledAsset(String assetPath, String id, String fileName) {
        if (isModelVerified(id, fileName)) return true;
        File dir = new File(getContext().getFilesDir(), "vani_models/" + id);
        if (!dir.exists() && !dir.mkdirs()) return false;
        File dest = new File(dir, fileName);
        File part = new File(dir, fileName + ".part");
        try (InputStream in = getContext().getAssets().open(assetPath);
             FileOutputStream out = new FileOutputStream(part)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) >= 0) {
                if (n > 0) out.write(buf, 0, n);
            }
            out.flush();
            if (!part.renameTo(dest)) return false;
            try (FileOutputStream ok = new FileOutputStream(new File(dir, ".ok"))) {
                ok.write("bundled-mit\n".getBytes());
            }
            return true;
        } catch (Exception e) {
            // Asset not bundled or I/O error — clean up partial file.
            if (part.exists()) //noinspection ResultOfMethodCallIgnored
                part.delete();
            return false;
        }
    }

    private synchronized JSObject loadAllInstalledModels() {
        ensureBundledModels();
        JSObject out = new JSObject();
        File silero = modelFile("silero_vad_onnx", "silero_vad.onnx");
        boolean vadOk = isModelVerified("silero_vad_onnx", "silero_vad.onnx") && sileroVad.load(silero);
        File d1 = modelFile("dtln_aec_stage1", "dtln_aec_128_1.tflite");
        File d2 = modelFile("dtln_aec_stage2", "dtln_aec_128_2.tflite");
        boolean dtlnOk = isModelVerified("dtln_aec_stage1", "dtln_aec_128_1.tflite")
            && isModelVerified("dtln_aec_stage2", "dtln_aec_128_2.tflite")
            && dtlnAec.load(d1, d2);
        File wake = modelFile("hey_vani_wakeword", "model.tflite");
        boolean wakeOk = isModelVerified("hey_vani_wakeword", "model.tflite") && wakeEngine.load(wake);

        out.put("vadLoaded", vadOk);
        out.put("vadSignature", sileroVad.getInputSignature());
        out.put("vadError", sileroVad.getLastError());
        out.put("dtlnLoaded", dtlnOk);
        out.put("dtlnShapes", dtlnAec.getShapeSummary());
        out.put("dtlnError", dtlnAec.getLastError());
        out.put("wakeLoaded", wakeOk);
        out.put("wakeStatus", wakeEngine.getStatusMessage());
        return out;
    }

    @PluginMethod
    public void loadModels(PluginCall call) {
        call.resolve(loadAllInstalledModels());
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        ensureBundledModels();
        JSObject out = new JSObject();
        out.put("streaming", streaming.get());
        out.put("bundledModelsReady", bundledReady);
        out.put("sampleRate", SAMPLE_RATE);
        out.put("vadLoaded", sileroVad.isLoaded());
        out.put("vadSignature", sileroVad.getInputSignature());
        out.put("vadInstalled", isModelVerified("silero_vad_onnx", "silero_vad.onnx"));
        out.put("dtlnLoaded", dtlnAec.isLoaded());
        out.put("dtlnShapes", dtlnAec.getShapeSummary());
        out.put("dtlnInstalled",
            isModelVerified("dtln_aec_stage1", "dtln_aec_128_1.tflite")
            && isModelVerified("dtln_aec_stage2", "dtln_aec_128_2.tflite"));
        out.put("wakeLoaded", wakeEngine.isLoaded());
        out.put("wakeMode", wakeEngine.isLoaded() ? "custom-tflite" : "speech-recognizer-fallback");
        out.put("wakeStatus", wakeEngine.getStatusMessage());
        out.put("hwAecActive", hwAecActive);
        out.put("hwNsActive", hwNsActive);
        out.put("framesProcessed", framesProcessed);
        out.put("droppedFrames", droppedFrames);
        out.put("rms", lastRms);
        out.put("vadProb", lastVadProb);
        out.put("isSpeech", lastIsSpeech);
        out.put("noiseFloor", noiseFloor);
        out.put("avgLatencyMs", avgLatencyMs);
        out.put("lastError", lastError);
        out.put("foregroundActive", VaniForegroundService.isRunning());
        call.resolve(out);
    }

    @PluginMethod
    public void runDiagnostics(PluginCall call) {
        loadAllInstalledModels();
        JSObject out = new JSObject();
        SileroVadProcessor.SelfTestResult vr = sileroVad.runSelfTest();
        JSObject vadObj = new JSObject();
        vadObj.put("ok", vr.ok);
        vadObj.put("silenceProb", vr.silenceProb);
        vadObj.put("toneProb", vr.toneProb);
        vadObj.put("latencyMs", vr.latencyMs);
        vadObj.put("signature", vr.signature);
        vadObj.put("error", vr.error);
        out.put("sileroVad", vadObj);

        DtlnAecProcessor.SelfTestResult dr = dtlnAec.runSelfTest();
        JSObject dtlnObj = new JSObject();
        dtlnObj.put("ok", dr.ok);
        dtlnObj.put("inRms", dr.inRms);
        dtlnObj.put("outRms", dr.outRms);
        dtlnObj.put("latencyMs", dr.latencyMs);
        dtlnObj.put("shapes", dr.shapes);
        dtlnObj.put("error", dr.error);
        out.put("dtlnAec", dtlnObj);

        out.put("wakeLoaded", wakeEngine.isLoaded());
        out.put("wakeStatus", wakeEngine.getStatusMessage());
        call.resolve(out);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED) {
            call.reject("RECORD_AUDIO permission not granted.");
            return;
        }
        useDtln = Boolean.TRUE.equals(call.getBoolean("useDtln", true));
        useVad = Boolean.TRUE.equals(call.getBoolean("useVad", true));
        bargeInMonitor = Boolean.TRUE.equals(call.getBoolean("bargeInMonitor", false));
        Double thr = call.getDouble("vadThreshold", 0.5);
        vadThreshold = thr != null ? Math.max(0.1f, Math.min(0.95f, thr.floatValue())) : 0.5f;

        if (streaming.get()) {
            JSObject out = new JSObject();
            out.put("streaming", true);
            call.resolve(out);
            return;
        }

        loadAllInstalledModels();
        int minBuf = AudioRecord.getMinBufferSize(
            SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT
        );
        if (minBuf <= 0) {
            call.reject("AudioRecord unsupported at 16 kHz mono on this device.");
            return;
        }
        int bufSize = Math.max(minBuf, VAD_CHUNK * 4 * 2);
        final AudioRecord recorder;
        try {
            recorder = new AudioRecord(
                MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                bufSize
            );
        } catch (SecurityException se) {
            call.reject("Mic permission denied: " + se.getMessage());
            return;
        }
        if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
            recorder.release();
            call.reject("AudioRecord failed to initialize.");
            return;
        }

        AcousticEchoCanceler aec = null;
        NoiseSuppressor ns = null;
        int sessionId = recorder.getAudioSessionId();
        if (AcousticEchoCanceler.isAvailable()) {
            try {
                aec = AcousticEchoCanceler.create(sessionId);
                if (aec != null) {
                    aec.setEnabled(true);
                    hwAecActive = aec.getEnabled();
                }
            } catch (Exception ignored) {
            }
        }
        if (NoiseSuppressor.isAvailable()) {
            try {
                ns = NoiseSuppressor.create(sessionId);
                if (ns != null) {
                    ns.setEnabled(true);
                    hwNsActive = ns.getEnabled();
                }
            } catch (Exception ignored) {
            }
        }

        streaming.set(true);
        framesProcessed = 0;
        droppedFrames = 0;
        lastError = "";
        final AcousticEchoCanceler finalAec = aec;
        final NoiseSuppressor finalNs = ns;

        captureThread = new Thread(() -> runLoop(recorder, finalAec, finalNs), "VaniAudioEngine");
        captureThread.start();

        JSObject out = new JSObject();
        out.put("streaming", true);
        out.put("vadLoaded", sileroVad.isLoaded());
        out.put("dtlnLoaded", dtlnAec.isLoaded());
        out.put("hwAecActive", hwAecActive);
        out.put("hwNsActive", hwNsActive);
        call.resolve(out);
    }

    private void runLoop(AudioRecord recorder, AcousticEchoCanceler aec, NoiseSuppressor ns) {
        short[] pcmBuf = new short[VAD_CHUNK];
        float[] floatBuf = new float[VAD_CHUNK];
        float[] zeroLpb = new float[DTLN_HOP];
        float[] hopIn = new float[DTLN_HOP];
        float[] hopOut = new float[DTLN_HOP];
        long lastEmit = 0;
        long lastBargeEmit = 0;
        int consecutiveSpeech = 0;
        double latAccum = 0;
        long latCount = 0;

        try {
            recorder.startRecording();
            sileroVad.reset();
            dtlnAec.reset();

            while (streaming.get()) {
                int read = recorder.read(pcmBuf, 0, VAD_CHUNK);
                if (read < 0) {
                    droppedFrames++;
                    lastError = "AudioRecord read error: " + read;
                    continue;
                }
                if (read < VAD_CHUNK) {
                    Arrays.fill(pcmBuf, read, VAD_CHUNK, (short) 0);
                }
                for (int i = 0; i < VAD_CHUNK; i++) {
                    floatBuf[i] = pcmBuf[i] / 32768.0f;
                }

                long t0 = System.nanoTime();
                boolean ranDtln = false;
                if (useDtln && dtlnAec.isLoaded()) {
                    for (int off = 0; off < VAD_CHUNK; off += DTLN_HOP) {
                        System.arraycopy(floatBuf, off, hopIn, 0, DTLN_HOP);
                        dtlnAec.processHop128(hopIn, zeroLpb, hopOut);
                        System.arraycopy(hopOut, 0, floatBuf, off, DTLN_HOP);
                    }
                    ranDtln = true;
                }

                double sumSq = 0.0;
                for (float s : floatBuf) sumSq += s * s;
                float rms = (float) Math.sqrt(sumSq / VAD_CHUNK);
                lastRms = rms;
                noiseFloor = noiseFloor * 0.96f + Math.min(rms, noiseFloor * 1.4f) * 0.04f;

                boolean ranVad = false;
                float prob = 0f;
                if (useVad && sileroVad.isLoaded()) {
                    try {
                        prob = sileroVad.processChunk512(floatBuf);
                        ranVad = true;
                    } catch (Throwable t) {
                        lastError = "Silero VAD inference error: " + t.getMessage();
                    }
                } else {
                    // Honest acoustic energy estimate when Silero ONNX model is not installed
                    prob = rms > Math.max(0.05f, noiseFloor * 2.2f) ? 0.65f : 0.05f;
                }

                double elapsedMs = (System.nanoTime() - t0) / 1_000_000.0;
                latAccum += elapsedMs;
                latCount++;
                avgLatencyMs = latAccum / latCount;
                lastVadProb = prob;
                lastIsSpeech = prob >= vadThreshold;
                framesProcessed++;

                long now = System.currentTimeMillis();
                if (bargeInMonitor) {
                    if (lastIsSpeech && rms > Math.max(0.035f, noiseFloor * 1.8f)) {
                        consecutiveSpeech++;
                        // ~3 frames x 32 ms = ~96 ms of confirmed speech to trigger acoustic barge-in
                        if (consecutiveSpeech >= 3 && now - lastBargeEmit >= 900) {
                            lastBargeEmit = now;
                            consecutiveSpeech = 0;
                            JSObject bev = new JSObject();
                            bev.put("vadProb", prob);
                            bev.put("rms", rms);
                            bev.put("vadNeural", ranVad);
                            notifyListeners("bargeIn", bev);
                        }
                    } else {
                        consecutiveSpeech = 0;
                    }
                }
                if (now - lastEmit >= 120) {
                    lastEmit = now;
                    JSObject ev = new JSObject();
                    ev.put("rms", rms);
                    ev.put("vadProb", prob);
                    ev.put("isSpeech", lastIsSpeech);
                    ev.put("vadNeural", ranVad);
                    ev.put("dtlnActive", ranDtln);
                    ev.put("hwAec", hwAecActive);
                    ev.put("hwNs", hwNsActive);
                    ev.put("noiseFloor", noiseFloor);
                    ev.put("avgLatencyMs", avgLatencyMs);
                    ev.put("framesProcessed", framesProcessed);
                    ev.put("droppedFrames", droppedFrames);
                    notifyListeners("audioTelemetry", ev);
                }
            }
        } catch (Throwable t) {
            lastError = "Audio loop crashed: " + t.getMessage();
        } finally {
            streaming.set(false);
            try {
                recorder.stop();
            } catch (Exception ignored) {
            }
            recorder.release();
            if (aec != null) aec.release();
            if (ns != null) ns.release();
            hwAecActive = false;
            hwNsActive = false;
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopCapture();
        JSObject out = new JSObject();
        out.put("streaming", false);
        call.resolve(out);
    }

    private void stopCapture() {
        streaming.set(false);
        bargeInMonitor = false;
        Thread t = captureThread;
        captureThread = null;
        if (t != null) {
            try {
                t.join(800);
            } catch (InterruptedException ignored) {
            }
        }
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        // Safe foreground lifecycle: pause mic capture when app leaves screen unless foreground service is explicitly running.
        if (!VaniForegroundService.isRunning() && streaming.get()) {
            stopCapture();
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopCapture();
        sileroVad.close();
        dtlnAec.close();
        wakeEngine.close();
        super.handleOnDestroy();
    }
}
