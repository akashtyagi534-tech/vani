package com.akashtyagi.vani;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;

/**
 * Offline Hindi & Indian-English STT powered by Apache-2.0 `com.alphacephei:vosk-android`.
 * - Models are downloaded via VaniModelPlugin (SHA-256 verified) and extracted safely (Zip-Slip guarded).
 * - Explicit foreground-only microphone streaming (zero hidden recording).
 */
@CapacitorPlugin(name = "VaniVosk")
public class VaniVoskPlugin extends Plugin {
    private static final int SAMPLE_RATE = 16000;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean running = new AtomicBoolean(false);

    private Model loadedModel;
    private String loadedLang = "";

    private File modelBaseDir(String modelId) {
        return new File(getContext().getFilesDir(), "vani_models/" + modelId);
    }

    private File findExtractedModelDir(String modelId) {
        File base = modelBaseDir(modelId);
        if (!base.exists()) return null;
        File[] children = base.listFiles();
        if (children == null) return null;
        for (File c : children) {
            if (c.isDirectory() && new File(c, "conf").isDirectory()) return c;
        }
        if (new File(base, "conf").isDirectory()) return base;
        return null;
    }

    private String modelIdForLang(String lang) {
        if (lang != null && lang.toLowerCase().startsWith("en")) return "vosk_small_en_in";
        return "vosk_small_hi";
    }

    private String zipNameForLang(String lang) {
        if (lang != null && lang.toLowerCase().startsWith("en")) return "vosk-model-small-en-in-0.4.zip";
        return "vosk-model-small-hi-0.22.zip";
    }

    private void unzipSafely(File zipFile, File targetDir) throws IOException {
        String targetCanonical = targetDir.getCanonicalPath() + File.separator;
        byte[] buf = new byte[16384];
        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                File dest = new File(targetDir, entry.getName());
                String destCanonical = dest.getCanonicalPath();
                if (!destCanonical.startsWith(targetCanonical)) {
                    throw new IOException("Blocked unsafe zip entry path: " + entry.getName());
                }
                if (entry.isDirectory()) {
                    if (!dest.exists() && !dest.mkdirs()) {
                        throw new IOException("Failed to create dir: " + dest);
                    }
                } else {
                    File parent = dest.getParentFile();
                    if (parent != null && !parent.exists() && !parent.mkdirs()) {
                        throw new IOException("Failed to create parent dir: " + parent);
                    }
                    try (FileOutputStream fos = new FileOutputStream(dest)) {
                        int n;
                        while ((n = zis.read(buf)) > 0) fos.write(buf, 0, n);
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private void emitEvent(String type, String text, String lang) {
        JSObject ev = new JSObject();
        ev.put("type", type);
        if (text != null) ev.put("text", text);
        if (lang != null) ev.put("lang", lang);
        notifyListeners("voskEvent", ev);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject out = new JSObject();
        out.put("runtimeAvailable", true);
        out.put("hiZipDownloaded", new File(modelBaseDir("vosk_small_hi"), "vosk-model-small-hi-0.22.zip").exists());
        out.put("hiReady", findExtractedModelDir("vosk_small_hi") != null);
        out.put("enInZipDownloaded", new File(modelBaseDir("vosk_small_en_in"), "vosk-model-small-en-in-0.4.zip").exists());
        out.put("enInReady", findExtractedModelDir("vosk_small_en_in") != null);
        out.put("listening", running.get());
        out.put("loadedLang", loadedLang);
        call.resolve(out);
    }

    @PluginMethod
    public void extractModel(PluginCall call) {
        String lang = call.getString("lang", "hi-IN");
        String modelId = modelIdForLang(lang);
        String zipName = zipNameForLang(lang);
        File base = modelBaseDir(modelId);
        File zipFile = new File(base, zipName);
        if (!zipFile.exists()) {
            call.reject("Download " + modelId + " in Voice Models first.");
            return;
        }
        executor.execute(() -> {
            try {
                File existing = findExtractedModelDir(modelId);
                if (existing == null) {
                    unzipSafely(zipFile, base);
                }
                File ready = findExtractedModelDir(modelId);
                if (ready == null) {
                    call.reject("Extracted Vosk archive missing conf/ directory.");
                    return;
                }
                JSObject out = new JSObject();
                out.put("ready", true);
                out.put("modelId", modelId);
                out.put("path", ready.getName());
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Vosk extraction failed: " + e.getMessage());
            }
        });
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void startListening(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            call.reject("Microphone permission (RECORD_AUDIO) is required.");
            return;
        }
        if (running.getAndSet(true)) {
            call.resolve(new JSObject().put("listening", true));
            return;
        }
        String lang = call.getString("lang", "hi-IN");
        String modelId = modelIdForLang(lang);
        File modelDir = findExtractedModelDir(modelId);
        if (modelDir == null) {
            running.set(false);
            call.reject("Vosk model not extracted yet for " + modelId + ". Download & extract first.");
            return;
        }
        call.resolve(new JSObject().put("listening", true).put("modelId", modelId));
        executor.execute(() -> {
            AudioRecord ar = null;
            Recognizer rec = null;
            try {
                if (loadedModel == null || !modelId.equals(loadedLang)) {
                    if (loadedModel != null) {
                        loadedModel.close();
                        loadedModel = null;
                    }
                    loadedModel = new Model(modelDir.getAbsolutePath());
                    loadedLang = modelId;
                }
                rec = new Recognizer(loadedModel, SAMPLE_RATE);
                int minBuf = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                ar = new AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    Math.max(minBuf * 2, 8192)
                );
                if (ar.getState() != AudioRecord.STATE_INITIALIZED) {
                    emitEvent("error", "AudioRecord failed to initialize (mic busy or unsupported 16 kHz).", lang);
                    return;
                }
                byte[] buf = new byte[4096];
                ar.startRecording();
                if (ar.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                    emitEvent("error", "AudioRecord did not enter recording state.", lang);
                    return;
                }
                emitEvent("state", "listening", lang);
                while (running.get()) {
                    int n = ar.read(buf, 0, buf.length);
                    if (n <= 0) continue;
                    if (rec.acceptWaveForm(buf, n)) {
                        String text = new JSONObject(rec.getResult()).optString("text", "").trim();
                        if (!text.isEmpty()) emitEvent("final", text, lang);
                    } else {
                        String partial = new JSONObject(rec.getPartialResult()).optString("partial", "").trim();
                        if (!partial.isEmpty()) emitEvent("partial", partial, lang);
                    }
                }
                String tail = new JSONObject(rec.getFinalResult()).optString("text", "").trim();
                if (!tail.isEmpty()) emitEvent("final", tail, lang);
            } catch (Exception e) {
                emitEvent("error", e.getMessage() != null ? e.getMessage() : "Vosk error", lang);
            } finally {
                running.set(false);
                if (ar != null) {
                    try { ar.stop(); } catch (Exception ignored) {}
                    try { ar.release(); } catch (Exception ignored) {}
                }
                if (rec != null) {
                    try { rec.close(); } catch (Exception ignored) {}
                }
                emitEvent("state", "stopped", lang);
            }
        });
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        running.set(false);
        call.resolve(new JSObject().put("listening", false));
    }

    private void deleteRecursively(File target) {
        if (target == null || !target.exists()) return;
        if (target.isDirectory()) {
            File[] children = target.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursively(c);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        target.delete();
    }

    @PluginMethod
    public void deleteModel(PluginCall call) {
        String lang = call.getString("lang", "hi-IN");
        String modelId = modelIdForLang(lang);
        if (running.get() && modelId.equals(loadedLang)) {
            running.set(false);
        }
        if (loadedModel != null && modelId.equals(loadedLang)) {
            try { loadedModel.close(); } catch (Exception ignored) {}
            loadedModel = null;
            loadedLang = "";
        }
        executor.execute(() -> {
            try {
                File root = new File(getContext().getFilesDir(), "vani_models").getCanonicalFile();
                File target = modelBaseDir(modelId).getCanonicalFile();
                if (!target.getPath().startsWith(root.getPath() + File.separator)) {
                    call.reject("Blocked unsafe delete path.");
                    return;
                }
                deleteRecursively(target);
                JSObject out = new JSObject();
                out.put("deleted", true);
                out.put("modelId", modelId);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Failed to delete Vosk model: " + e.getMessage());
            }
        });
    }

    @Override
    protected void handleOnPause() {
        // Never record silently in background.
        running.set(false);
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        running.set(false);
        if (loadedModel != null) {
            try { loadedModel.close(); } catch (Exception ignored) {}
            loadedModel = null;
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
