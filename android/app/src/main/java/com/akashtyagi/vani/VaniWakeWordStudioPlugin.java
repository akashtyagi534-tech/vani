package com.akashtyagi.vani;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Phone-only "Hey Vani" Wake-Word Recording Studio & SAF `.tflite` Model Importer.
 *
 * - Captures real 16 kHz mono PCM16 WAV clips (explicit user trigger + consent flag).
 * - Uses the exact same deterministic SHA-256 speaker-disjoint split as
 *   `scripts/wakeword/collect_dataset.py` (seed=42, <75 train, <88 val, else test).
 * - Exports a ready-to-upload ZIP via Android FileProvider share sheet.
 * - Imports user-supplied trained `model.tflite` via Android SAF, checking TFL3 magic,
 *   20 MB cap, SHA-256, and live TFLite Interpreter tensor dtype/shape validation.
 */
@CapacitorPlugin(name = "VaniWakeWordStudio")
public class VaniWakeWordStudioPlugin extends Plugin {
    private static final int SAMPLE_RATE = 16000;
    private static final int MAX_MODEL_BYTES = 20 * 1024 * 1024;
    private static final int MIN_MODEL_BYTES = 10_000;
    private static final int DEFAULT_SEED = 42;
    private static final double MIN_RMS_SPEECH = 0.008;
    private static final double MIN_RMS_NOISE = 0.0005;
    private static final double MAX_CLIP_FRAC = 0.05;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private File datasetRoot() {
        return new File(getContext().getFilesDir(), "vani_wakeword_dataset");
    }

    private File manifestFile() {
        return new File(datasetRoot(), "dataset_manifest.json");
    }

    private File wakeModelDir() {
        return new File(getContext().getFilesDir(), "vani_models/hey_vani_wakeword");
    }

    private File wakeModelFile() {
        return new File(wakeModelDir(), "model.tflite");
    }

    private static String sha256Hex(byte[] data) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] d = md.digest(data);
        StringBuilder sb = new StringBuilder(d.length * 2);
        for (byte b : d) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private static String speakerSplit(String speakerId) throws Exception {
        String digest = sha256Hex((DEFAULT_SEED + ":" + speakerId).getBytes(StandardCharsets.UTF_8));
        long bucket = Long.parseLong(digest.substring(0, 8), 16) % 100L;
        if (bucket < 75L) return "train";
        if (bucket < 88L) return "val";
        return "test";
    }

    private JSONObject loadManifest() {
        File mf = manifestFile();
        if (!mf.exists()) {
            try {
                return new JSONObject().put("items", new JSONArray());
            } catch (Exception e) {
                return new JSONObject();
            }
        }
        try (FileInputStream fis = new FileInputStream(mf)) {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = fis.read(buf)) > 0) bos.write(buf, 0, n);
            return new JSONObject(bos.toString("UTF-8"));
        } catch (Exception e) {
            try {
                return new JSONObject().put("items", new JSONArray());
            } catch (Exception ignored) {
                return new JSONObject();
            }
        }
    }

    private void saveManifest(JSONObject manifest) throws IOException {
        File root = datasetRoot();
        if (!root.exists() && !root.mkdirs()) throw new IOException("Could not create dataset directory.");
        String json;
        try {
            json = manifest.toString(2);
        } catch (Exception e) {
            json = manifest.toString();
        }
        try (FileOutputStream fos = new FileOutputStream(manifestFile())) {
            fos.write(json.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static byte[] buildWavBytes(short[] pcm) {
        int dataBytes = pcm.length * 2;
        ByteBuffer bb = ByteBuffer.allocate(44 + dataBytes).order(ByteOrder.LITTLE_ENDIAN);
        bb.put("RIFF".getBytes(StandardCharsets.US_ASCII));
        bb.putInt(36 + dataBytes);
        bb.put("WAVE".getBytes(StandardCharsets.US_ASCII));
        bb.put("fmt ".getBytes(StandardCharsets.US_ASCII));
        bb.putInt(16);           // PCM chunk size
        bb.putShort((short) 1);  // PCM format
        bb.putShort((short) 1);  // mono
        bb.putInt(SAMPLE_RATE);
        bb.putInt(SAMPLE_RATE * 2);
        bb.putShort((short) 2);  // block align
        bb.putShort((short) 16); // bits per sample
        bb.put("data".getBytes(StandardCharsets.US_ASCII));
        bb.putInt(dataBytes);
        for (short s : pcm) bb.putShort(s);
        return bb.array();
    }

    private JSObject buildStatusObject() {
        JSONObject manifest = loadManifest();
        JSONArray items = manifest.optJSONArray("items");
        if (items == null) items = new JSONArray();
        int pos = 0, neg = 0, noise = 0;
        Set<String> trainSpk = new HashSet<>();
        Set<String> valSpk = new HashSet<>();
        Set<String> testSpk = new HashSet<>();
        JSArray recent = new JSArray();

        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null) continue;
            String lbl = it.optString("label", "");
            if ("pos".equals(lbl)) pos++;
            else if ("neg".equals(lbl)) neg++;
            else if ("noise".equals(lbl)) noise++;
            String sp = it.optString("split", "train");
            String spk = it.optString("speaker", "");
            if ("val".equals(sp)) valSpk.add(spk);
            else if ("test".equals(sp)) testSpk.add(spk);
            else trainSpk.add(spk);
        }
        for (int i = Math.max(0, items.length() - 8); i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it != null) recent.put(it);
        }
        Set<String> ov1 = new HashSet<>(trainSpk); ov1.retainAll(valSpk);
        Set<String> ov2 = new HashSet<>(trainSpk); ov2.retainAll(testSpk);
        Set<String> ov3 = new HashSet<>(valSpk); ov3.retainAll(testSpk);
        int overlap = ov1.size() + ov2.size() + ov3.size();

        File mf = wakeModelFile();
        boolean installed = mf.exists() && mf.length() >= MIN_MODEL_BYTES;
        VaniWakeWordEngine eng = VaniWakeWordEngine.getShared();
        JSObject model = new JSObject();
        model.put("installed", installed);
        model.put("loaded", eng.isLoaded());
        model.put("sizeBytes", installed ? mf.length() : 0);
        model.put("inputType", eng.getInputTypeName());
        model.put("outputType", eng.getOutputTypeName());
        model.put("inputShape", eng.getInputShapeSummary());
        model.put("threshold", eng.getThreshold());
        model.put("statusMessage", eng.getStatusMessage());
        if (installed) {
            try (FileInputStream fis = new FileInputStream(mf)) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = fis.read(buf)) > 0) bos.write(buf, 0, n);
                model.put("sha256", sha256Hex(bos.toByteArray()));
            } catch (Exception ignored) {}
        }

        JSObject out = new JSObject();
        out.put("pos", pos);
        out.put("neg", neg);
        out.put("noise", noise);
        out.put("speakerOverlap", overlap);
        out.put("readyForTraining", pos >= 200 && neg >= 500 && overlap == 0);
        out.put("recent", recent);
        out.put("model", model);
        return out;
    }

    @PluginMethod
    public void getDatasetStatus(PluginCall call) {
        executor.execute(() -> call.resolve(buildStatusObject()));
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void recordClip(PluginCall call) {
        if (!Boolean.TRUE.equals(call.getBoolean("consentConfirmed", false))) {
            call.reject("Explicit speaker consent checkbox is required before recording.");
            return;
        }
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            call.reject("Microphone permission (RECORD_AUDIO) is required.");
            return;
        }
        String rawLabel = call.getString("label", "pos");
        final String label = ("neg".equals(rawLabel) || "noise".equals(rawLabel)) ? rawLabel : "pos";
        String rawSpeaker = call.getString("speaker", "spk01").trim();
        if (rawSpeaker.isEmpty()) rawSpeaker = "spk01";
        final String accent = call.getString("accent", "hi-IN");
        int durationMs = Math.max(800, Math.min(3500, call.getInt("durationMs", 1500)));
        final int targetSamples = (SAMPLE_RATE * durationMs) / 1000;
        final String finalRawSpeaker = rawSpeaker;

        executor.execute(() -> {
            AudioRecord ar = null;
            try {
                String spkHash = "s" + sha256Hex(finalRawSpeaker.toLowerCase().getBytes(StandardCharsets.UTF_8)).substring(0, 8);
                int minBuf = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                ar = new AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    Math.max(minBuf * 2, 8192)
                );
                if (ar.getState() != AudioRecord.STATE_INITIALIZED) {
                    call.reject("AudioRecord failed to initialize (mic busy or unsupported 16 kHz).");
                    return;
                }
                ar.startRecording();
                if (ar.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                    call.reject("AudioRecord did not enter recording state.");
                    return;
                }
                short[] pcm = new short[targetSamples];
                int readTotal = 0;
                while (readTotal < targetSamples) {
                    int n = ar.read(pcm, readTotal, Math.min(1024, targetSamples - readTotal));
                    if (n < 0) break;
                    readTotal += n;
                }
                if (readTotal < SAMPLE_RATE / 2) {
                    call.reject("Captured clip too short (<0.5s). Try again.");
                    return;
                }
                double sumSq = 0.0;
                int clipped = 0;
                for (int i = 0; i < readTotal; i++) {
                    double v = pcm[i] / 32768.0;
                    sumSq += v * v;
                    if (Math.abs(pcm[i]) >= 32760) clipped++;
                }
                double rms = Math.sqrt(sumSq / readTotal);
                double clipFrac = clipped / (double) readTotal;
                double minRms = "noise".equals(label) ? MIN_RMS_NOISE : MIN_RMS_SPEECH;
                if (rms < minRms) {
                    call.reject(String.format("Clip too quiet / silent (RMS=%.4f). Speak closer to the mic.", rms));
                    return;
                }
                if (clipFrac > MAX_CLIP_FRAC) {
                    call.reject(String.format("Clip heavily distorted/clipped (%.1f%%). Move slightly back.", clipFrac * 100.0));
                    return;
                }

                short[] trimmed = new short[readTotal];
                System.arraycopy(pcm, 0, trimmed, 0, readTotal);
                byte[] wav = buildWavBytes(trimmed);
                String sha = sha256Hex(wav);
                String split = speakerSplit(spkHash);
                String relPath = label + "/" + label + "_" + spkHash + "_" + sha.substring(0, 10) + ".wav";
                File dest = new File(datasetRoot(), relPath);
                File parent = dest.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) {
                    call.reject("Failed to create label folder.");
                    return;
                }
                try (FileOutputStream fos = new FileOutputStream(dest)) {
                    fos.write(wav);
                }

                JSONObject manifest = loadManifest();
                JSONArray items = manifest.optJSONArray("items");
                if (items == null) items = new JSONArray();
                JSONObject entry = new JSONObject();
                entry.put("file", relPath);
                entry.put("label", label);
                entry.put("speaker", spkHash);
                entry.put("accent", accent);
                entry.put("consent", true);
                entry.put("split", split);
                entry.put("duration_s", Math.round((readTotal / (double) SAMPLE_RATE) * 1000.0) / 1000.0);
                entry.put("rms", Math.round(rms * 10000.0) / 10000.0);
                entry.put("sha256", sha);
                items.put(entry);
                manifest.put("items", items);
                saveManifest(manifest);

                JSObject out = buildStatusObject();
                out.put("savedFile", relPath);
                out.put("rms", entry.optDouble("rms"));
                out.put("split", split);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Recording failed: " + e.getMessage());
            } finally {
                if (ar != null) {
                    try { ar.stop(); } catch (Exception ignored) {}
                    try { ar.release(); } catch (Exception ignored) {}
                }
            }
        });
    }

    @PluginMethod
    public void deleteClip(PluginCall call) {
        String rel = call.getString("file", "").trim();
        if (rel.isEmpty()) {
            call.reject("Missing clip path.");
            return;
        }
        executor.execute(() -> {
            try {
                File root = datasetRoot().getCanonicalFile();
                File target = new File(root, rel).getCanonicalFile();
                if (!target.getPath().startsWith(root.getPath() + File.separator)) {
                    call.reject("Blocked unsafe delete path.");
                    return;
                }
                if (target.exists()) //noinspection ResultOfMethodCallIgnored
                    target.delete();
                JSONObject manifest = loadManifest();
                JSONArray items = manifest.optJSONArray("items");
                JSONArray kept = new JSONArray();
                if (items != null) {
                    for (int i = 0; i < items.length(); i++) {
                        JSONObject it = items.optJSONObject(i);
                        if (it != null && !rel.equals(it.optString("file"))) kept.put(it);
                    }
                }
                manifest.put("items", kept);
                saveManifest(manifest);
                call.resolve(buildStatusObject());
            } catch (Exception e) {
                call.reject("Delete failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void exportDatasetZip(PluginCall call) {
        executor.execute(() -> {
            try {
                File root = datasetRoot();
                File mf = manifestFile();
                if (!mf.exists()) {
                    call.reject("No recorded clips to export yet.");
                    return;
                }
                File outDir = new File(getContext().getCacheDir(), "exports");
                if (!outDir.exists() && !outDir.mkdirs()) {
                    call.reject("Could not create export directory.");
                    return;
                }
                File zipFile = new File(outDir, "hey_vani_dataset.zip");
                byte[] buf = new byte[16384];
                int count = 0;
                try (ZipOutputStream zos = new ZipOutputStream(new BufferedOutputStream(new FileOutputStream(zipFile)))) {
                    count += addFileToZip(zos, mf, "dataset_manifest.json", buf);
                    JSONObject manifest = loadManifest();
                    JSONArray items = manifest.optJSONArray("items");
                    if (items != null) {
                        for (int i = 0; i < items.length(); i++) {
                            JSONObject it = items.optJSONObject(i);
                            if (it == null) continue;
                            String rel = it.optString("file", "");
                            File wav = new File(root, rel);
                            if (wav.isFile()) count += addFileToZip(zos, wav, rel, buf);
                        }
                    }
                }
                Uri contentUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    zipFile
                );
                Intent share = new Intent(Intent.ACTION_SEND);
                share.setType("application/zip");
                share.putExtra(Intent.EXTRA_STREAM, contentUri);
                share.putExtra(Intent.EXTRA_SUBJECT, "Hey Vani Consented Training Dataset");
                share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent chooser = Intent.createChooser(share, "Export Hey Vani Training ZIP");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(chooser);

                JSObject out = new JSObject();
                out.put("exported", true);
                out.put("entries", count);
                out.put("sizeBytes", zipFile.length());
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Export failed: " + e.getMessage());
            }
        });
    }

    private int addFileToZip(ZipOutputStream zos, File f, String entryName, byte[] buf) throws IOException {
        zos.putNextEntry(new ZipEntry(entryName));
        try (FileInputStream fis = new FileInputStream(f)) {
            int n;
            while ((n = fis.read(buf)) > 0) zos.write(buf, 0, n);
        }
        zos.closeEntry();
        return 1;
    }

    @PluginMethod
    public void pickAndImportModel(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "handleModelPickResult");
    }

    @ActivityCallback
    private void handleModelPickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Model selection cancelled.");
            return;
        }
        final Uri uri = result.getData().getData();
        executor.execute(() -> {
            File dir = wakeModelDir();
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("Failed to create model directory.");
                return;
            }
            File dest = wakeModelFile();
            File okMarker = new File(dir, ".ok");
            File temp = new File(dir, "model.tflite.part");
            try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
                if (in == null) {
                    call.reject("Could not read selected file.");
                    return;
                }
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                int total = 0;
                while ((n = in.read(buf)) > 0) {
                    total += n;
                    if (total > MAX_MODEL_BYTES) {
                        call.reject("Model exceeds 20 MB mobile wake-word cap.");
                        return;
                    }
                    bos.write(buf, 0, n);
                }
                byte[] raw = bos.toByteArray();
                if (raw.length < MIN_MODEL_BYTES) {
                    call.reject("File too small (<10 KB) to be a trained TFLite wake-word model.");
                    return;
                }
                if (raw[4] != 'T' || raw[5] != 'F' || raw[6] != 'L' || raw[7] != '3') {
                    call.reject("Invalid TFLite file (missing TFL3 flatbuffer header).");
                    return;
                }
                String sha = sha256Hex(raw);
                try (FileOutputStream fos = new FileOutputStream(temp)) {
                    fos.write(raw);
                }
                if (!temp.renameTo(dest)) {
                    call.reject("Failed to move validated model into private storage.");
                    return;
                }
                VaniWakeWordEngine eng = VaniWakeWordEngine.getShared();
                if (!eng.load(dest)) {
                    // Revert atomically if TFLite interpreter rejects the model.
                    //noinspection ResultOfMethodCallIgnored
                    dest.delete();
                    //noinspection ResultOfMethodCallIgnored
                    okMarker.delete();
                    call.reject("TFLite load rejected model: " + eng.getStatusMessage());
                    return;
                }
                try (FileOutputStream ok = new FileOutputStream(okMarker)) {
                    ok.write((sha + "\n").getBytes(StandardCharsets.UTF_8));
                }
                JSObject out = buildStatusObject();
                out.put("imported", true);
                out.put("sha256", sha);
                call.resolve(out);
            } catch (Exception e) {
                if (temp.exists()) //noinspection ResultOfMethodCallIgnored
                    temp.delete();
                call.reject("Model import failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void testModel(PluginCall call) {
        double thr = call.getDouble("threshold", (double) VaniWakeWordEngine.DEFAULT_THRESHOLD);
        int hits = call.getInt("requiredHits", VaniWakeWordEngine.DEFAULT_REQUIRED_HITS);
        executor.execute(() -> {
            VaniWakeWordEngine eng = VaniWakeWordEngine.getShared();
            eng.setSensitivity((float) thr, hits, VaniWakeWordEngine.DEFAULT_COOLDOWN_MS);
            if (!eng.isLoaded() && wakeModelFile().exists()) {
                eng.load(wakeModelFile());
            }
            if (!eng.isLoaded()) {
                call.reject("No valid Hey Vani .tflite model loaded yet.");
                return;
            }
            float[] zeros = new float[Math.max(1, eng.getInputElementCount())];
            float score = eng.score(zeros);
            JSObject out = new JSObject();
            out.put("ok", true);
            out.put("zeroInputScore", score);
            out.put("inputType", eng.getInputTypeName());
            out.put("outputType", eng.getOutputTypeName());
            out.put("inputShape", eng.getInputShapeSummary());
            out.put("threshold", eng.getThreshold());
            out.put("statusMessage", eng.getStatusMessage());
            call.resolve(out);
        });
    }

    @PluginMethod
    public void clearModel(PluginCall call) {
        executor.execute(() -> {
            VaniWakeWordEngine.getShared().close();
            File f = wakeModelFile();
            if (f.exists()) //noinspection ResultOfMethodCallIgnored
                f.delete();
            File ok = new File(wakeModelDir(), ".ok");
            if (ok.exists()) //noinspection ResultOfMethodCallIgnored
                ok.delete();
            call.resolve(buildStatusObject());
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
