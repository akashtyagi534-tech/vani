package com.akashtyagi.vani;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.k2fsa.sherpa.onnx.GeneratedAudio;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;

/**
 * Offline neural TTS powered by Apache-2.0 `sherpa-onnx` (statically linked ONNX Runtime)
 * and MIT-licensed downloadable Piper VITS int8 Hindi/English voice packs.
 *
 * - Zero APK bloat for 20 MB voice models (downloaded via VaniModelPlugin, SHA-256 verified).
 * - Tar-Slip guarded `.tar.bz2` extraction via Apache Commons Compress.
 * - Direct `AudioTrack` PCM playback with immediate barge-in interruption.
 */
@CapacitorPlugin(name = "VaniNeuralTts")
public class VaniNeuralTtsPlugin extends Plugin {
    public static final String[] VOICE_IDS = new String[]{
        "piper_hi_priyamvada_int8",
        "piper_hi_pratham_int8",
        "piper_en_lessac_int8",
    };

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicLong speakSeq = new AtomicLong(0);
    private final Object pauseLock = new Object();

    private OfflineTts tts;
    private String loadedVoiceId = "";
    private volatile AudioTrack activeTrack;
    private volatile boolean paused = false;
    private volatile boolean pausedByFocusLoss = false;
    private volatile String activeUtteranceId = "";
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;

    private final AudioManager.OnAudioFocusChangeListener focusListener = change -> {
        if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT || change == AudioManager.AUDIOFOCUS_LOSS) {
            if (!paused && activeTrack != null) {
                pausedByFocusLoss = true;
                setPausedInternal(true);
            }
        } else if (change == AudioManager.AUDIOFOCUS_GAIN) {
            if (pausedByFocusLoss) {
                pausedByFocusLoss = false;
                setPausedInternal(false);
            }
        }
    };

    private void ensureAudioManager() {
        if (audioManager == null) {
            audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        }
    }

    private void requestFocus() {
        ensureAudioManager();
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (focusRequest == null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build();
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(attrs)
                    .setOnAudioFocusChangeListener(focusListener)
                    .setWillPauseWhenDucked(false)
                    .build();
            }
            audioManager.requestAudioFocus(focusRequest);
        } else {
            audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
        }
    }

    private void abandonFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                audioManager.abandonAudioFocusRequest(focusRequest);
            } else {
                audioManager.abandonAudioFocus(focusListener);
            }
        } catch (Exception ignored) {}
    }

    private void setPausedInternal(boolean value) {
        synchronized (pauseLock) {
            paused = value;
            AudioTrack t = activeTrack;
            if (t != null) {
                try {
                    if (value) t.pause();
                    else t.play();
                } catch (Exception ignored) {}
            }
            if (!value) pauseLock.notifyAll();
        }
        String id = activeUtteranceId;
        if (id != null && !id.isEmpty()) {
            emitEvent(value ? "paused" : "resumed", id, loadedVoiceId);
        }
    }

    private File modelBaseDir(String id) {
        return new File(getContext().getFilesDir(), "vani_models/" + id);
    }

    private String archiveNameFor(String id) {
        if ("piper_hi_priyamvada_int8".equals(id)) return "vits-piper-hi_IN-priyamvada-medium-int8.tar.bz2";
        if ("piper_hi_pratham_int8".equals(id)) return "vits-piper-hi_IN-pratham-medium-int8.tar.bz2";
        if ("piper_en_lessac_int8".equals(id)) return "vits-piper-en_US-lessac-medium-int8.tar.bz2";
        return null;
    }

    private File findExtractedVoiceDir(String id) {
        File base = modelBaseDir(id);
        if (!base.exists()) return null;
        if (findOnnxFile(base) != null && new File(base, "tokens.txt").exists()) return base;
        File[] children = base.listFiles();
        if (children == null) return null;
        for (File c : children) {
            if (c.isDirectory() && findOnnxFile(c) != null && new File(c, "tokens.txt").exists()) {
                return c;
            }
        }
        return null;
    }

    private File findOnnxFile(File dir) {
        File[] files = dir.listFiles();
        if (files == null) return null;
        for (File f : files) {
            if (f.isFile() && f.getName().endsWith(".onnx")) return f;
        }
        return null;
    }

    private void extractTarBz2Safely(File archive, File targetDir) throws IOException {
        String targetCanonical = targetDir.getCanonicalPath() + File.separator;
        byte[] buf = new byte[16384];
        try (
            FileInputStream fis = new FileInputStream(archive);
            BufferedInputStream bis = new BufferedInputStream(fis);
            BZip2CompressorInputStream bzis = new BZip2CompressorInputStream(bis);
            TarArchiveInputStream tis = new TarArchiveInputStream(bzis)
        ) {
            TarArchiveEntry entry;
            while ((entry = tis.getNextEntry()) != null) {
                File dest = new File(targetDir, entry.getName());
                String destCanonical = dest.getCanonicalPath();
                if (!destCanonical.startsWith(targetCanonical)) {
                    throw new IOException("Blocked unsafe tar entry path: " + entry.getName());
                }
                if (entry.isDirectory()) {
                    if (!dest.exists() && !dest.mkdirs()) {
                        throw new IOException("Failed to create dir: " + dest);
                    }
                } else if (entry.isFile()) {
                    File parent = dest.getParentFile();
                    if (parent != null && !parent.exists() && !parent.mkdirs()) {
                        throw new IOException("Failed to create parent dir: " + parent);
                    }
                    try (FileOutputStream fos = new FileOutputStream(dest)) {
                        int n;
                        while ((n = tis.read(buf)) > 0) fos.write(buf, 0, n);
                    }
                }
            }
        }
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

    private void emitEvent(String type, String id, String message) {
        JSObject ev = new JSObject();
        ev.put("type", type);
        if (id != null) ev.put("id", id);
        if (message != null) ev.put("message", message);
        notifyListeners("neuralTtsEvent", ev);
    }

    private OfflineTts ensureVoiceLoaded(String voiceId) throws Exception {
        if (tts != null && voiceId.equals(loadedVoiceId)) return tts;
        File dir = findExtractedVoiceDir(voiceId);
        if (dir == null) {
            throw new IllegalStateException("Voice pack " + voiceId + " not extracted yet. Download & extract in Voice Models.");
        }
        File onnx = findOnnxFile(dir);
        File tokens = new File(dir, "tokens.txt");
        File espeak = new File(dir, "espeak-ng-data");
        if (onnx == null || !tokens.exists()) {
            throw new IllegalStateException("Voice pack missing .onnx or tokens.txt.");
        }
        if (tts != null) {
            try { tts.release(); } catch (Exception ignored) {}
            tts = null;
            loadedVoiceId = "";
        }
        OfflineTtsVitsModelConfig vits = new OfflineTtsVitsModelConfig();
        vits.setModel(onnx.getAbsolutePath());
        vits.setTokens(tokens.getAbsolutePath());
        vits.setDataDir(espeak.isDirectory() ? espeak.getAbsolutePath() : "");
        vits.setNoiseScale(0.667f);
        vits.setNoiseScaleW(0.8f);
        vits.setLengthScale(1.0f);

        OfflineTtsModelConfig modelCfg = new OfflineTtsModelConfig();
        modelCfg.setVits(vits);
        modelCfg.setNumThreads(2);
        modelCfg.setDebug(false);
        modelCfg.setProvider("cpu");

        OfflineTtsConfig cfg = new OfflineTtsConfig();
        cfg.setModel(modelCfg);
        cfg.setMaxNumSentences(1);

        tts = new OfflineTts(null, cfg);
        loadedVoiceId = voiceId;
        return tts;
    }

    private void stopTrackImmediate() {
        synchronized (pauseLock) {
            paused = false;
            pausedByFocusLoss = false;
            pauseLock.notifyAll();
        }
        AudioTrack t = activeTrack;
        activeTrack = null;
        if (t != null) {
            try { t.pause(); } catch (Exception ignored) {}
            try { t.flush(); } catch (Exception ignored) {}
            try { t.stop(); } catch (Exception ignored) {}
            try { t.release(); } catch (Exception ignored) {}
        }
        abandonFocus();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject voices = new JSObject();
        for (String id : VOICE_IDS) {
            JSObject entry = new JSObject();
            String arc = archiveNameFor(id);
            entry.put("downloaded", arc != null && new File(modelBaseDir(id), arc).exists());
            entry.put("ready", findExtractedVoiceDir(id) != null);
            voices.put(id, entry);
        }
        JSObject out = new JSObject();
        out.put("runtimeAvailable", true);
        out.put("runtime", "sherpa-onnx-1.13.8 (static ONNX Runtime, Apache-2.0)");
        out.put("loadedVoiceId", loadedVoiceId);
        out.put("voices", voices);
        call.resolve(out);
    }

    @PluginMethod
    public void extractVoice(PluginCall call) {
        String voiceId = call.getString("id", "piper_hi_priyamvada_int8");
        String arcName = archiveNameFor(voiceId);
        if (arcName == null) {
            call.reject("Unknown Piper voice ID: " + voiceId);
            return;
        }
        File base = modelBaseDir(voiceId);
        File arc = new File(base, arcName);
        if (!arc.exists()) {
            call.reject("Download " + voiceId + " in Voice Models first.");
            return;
        }
        executor.execute(() -> {
            try {
                if (findExtractedVoiceDir(voiceId) == null) {
                    extractTarBz2Safely(arc, base);
                }
                File ready = findExtractedVoiceDir(voiceId);
                if (ready == null) {
                    call.reject("Extracted archive missing .onnx or tokens.txt.");
                    return;
                }
                JSObject out = new JSObject();
                out.put("ready", true);
                out.put("id", voiceId);
                out.put("dir", ready.getName());
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Voice extraction failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "").trim();
        if (text.isEmpty()) {
            call.reject("Text is empty.");
            return;
        }
        String voiceId = call.getString("voiceId", "piper_hi_priyamvada_int8");
        if (archiveNameFor(voiceId) == null) voiceId = "piper_hi_priyamvada_int8";
        String utteranceId = call.getString("id", "ntts-" + System.currentTimeMillis());
        float speed = Math.min(2.0f, Math.max(0.5f, call.getFloat("speed", 1.0f)));
        boolean append = "add".equals(call.getString("queue", "flush"));
        final String targetVoice = voiceId;
        final long mySeq = append ? speakSeq.get() : speakSeq.incrementAndGet();
        if (!append) stopTrackImmediate();
        call.resolve(new JSObject().put("started", true).put("id", utteranceId));

        executor.execute(() -> {
            try {
                if (speakSeq.get() != mySeq) return;
                OfflineTts engine = ensureVoiceLoaded(targetVoice);
                if (speakSeq.get() != mySeq) return;
                GeneratedAudio audio = engine.generate(text, 0, speed);
                if (speakSeq.get() != mySeq) return;
                float[] samples = audio.getSamples();
                int sampleRate = audio.getSampleRate();
                if (samples == null || samples.length == 0 || sampleRate <= 0) {
                    emitEvent("error", utteranceId, "Empty neural TTS waveform.");
                    return;
                }
                short[] pcm16 = new short[samples.length];
                for (int i = 0; i < samples.length; i++) {
                    float v = Math.max(-1.0f, Math.min(1.0f, samples[i]));
                    pcm16[i] = (short) (v * 32767.0f);
                }
                int minBuf = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
                AudioTrack track = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build())
                    .setAudioFormat(new AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build())
                    .setBufferSizeInBytes(Math.max(minBuf * 2, 8192))
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .build();
                activeTrack = track;
                activeUtteranceId = utteranceId;
                requestFocus();
                emitEvent("start", utteranceId, targetVoice);
                track.play();
                int pos = 0;
                int chunk = 2048;
                while (pos < pcm16.length && speakSeq.get() == mySeq) {
                    synchronized (pauseLock) {
                        while (paused && speakSeq.get() == mySeq) {
                            try {
                                pauseLock.wait(250);
                            } catch (InterruptedException ie) {
                                Thread.currentThread().interrupt();
                                break;
                            }
                        }
                    }
                    if (speakSeq.get() != mySeq) break;
                    int n = Math.min(chunk, pcm16.length - pos);
                    int written = track.write(pcm16, pos, n);
                    if (written <= 0) break;
                    pos += written;
                }
                if (activeTrack == track) {
                    activeTrack = null;
                    activeUtteranceId = "";
                    try { track.stop(); } catch (Exception ignored) {}
                    try { track.release(); } catch (Exception ignored) {}
                    abandonFocus();
                }
                if (speakSeq.get() == mySeq) emitEvent("done", utteranceId, targetVoice);
            } catch (Exception e) {
                abandonFocus();
                if (speakSeq.get() == mySeq) {
                    emitEvent("error", utteranceId, e.getMessage() != null ? e.getMessage() : "Neural TTS failed.");
                }
            }
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        if (activeTrack == null) {
            call.resolve(new JSObject().put("paused", false));
            return;
        }
        pausedByFocusLoss = false;
        setPausedInternal(true);
        abandonFocus();
        call.resolve(new JSObject().put("paused", true));
    }

    @PluginMethod
    public void resume(PluginCall call) {
        if (activeTrack == null) {
            call.resolve(new JSObject().put("resumed", false));
            return;
        }
        pausedByFocusLoss = false;
        requestFocus();
        setPausedInternal(false);
        call.resolve(new JSObject().put("resumed", true));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        speakSeq.incrementAndGet();
        stopTrackImmediate();
        call.resolve(new JSObject().put("stopped", true));
    }

    @PluginMethod
    public void deleteVoice(PluginCall call) {
        String voiceId = call.getString("id", "");
        if (archiveNameFor(voiceId) == null) {
            call.reject("Unknown Piper voice ID.");
            return;
        }
        if (voiceId.equals(loadedVoiceId)) {
            speakSeq.incrementAndGet();
            stopTrackImmediate();
            if (tts != null) {
                try { tts.release(); } catch (Exception ignored) {}
                tts = null;
            }
            loadedVoiceId = "";
        }
        executor.execute(() -> {
            try {
                File root = new File(getContext().getFilesDir(), "vani_models").getCanonicalFile();
                File target = modelBaseDir(voiceId).getCanonicalFile();
                if (!target.getPath().startsWith(root.getPath() + File.separator)) {
                    call.reject("Blocked unsafe delete path.");
                    return;
                }
                deleteRecursively(target);
                call.resolve(new JSObject().put("deleted", true).put("id", voiceId));
            } catch (Exception e) {
                call.reject("Delete failed: " + e.getMessage());
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        speakSeq.incrementAndGet();
        stopTrackImmediate();
        if (tts != null) {
            try { tts.release(); } catch (Exception ignored) {}
            tts = null;
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
