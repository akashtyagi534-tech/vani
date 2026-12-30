package com.akashtyagi.vani;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * VaniTts — native Android TextToSpeech bridge.
 *
 *  - init(): starts the system TTS engine, resolves { ready, engine, voices }.
 *  - getVoices(): { voices: [{ name, label, locale, network }] } (capped, hi + en first).
 *  - speak({ text, id, lang, rate, pitch, voice }): QUEUE_FLUSH utterance, resolves { started }.
 *    Events go to "ttsEvent" listeners: { type: "start" | "done" | "error", id, code?, message? }.
 *  - stop(): stops the current utterance.
 *
 * Calls made while the engine is still binding are queued and answered as soon as onInit fires,
 * so JS never has to poll. Engine shutdown and TTS stopping happen when the app goes background.
 */
@CapacitorPlugin(name = "VaniTts")
public class VaniTtsPlugin extends Plugin {

    private interface Action {
        void run();
    }

    private static final class PendingOp {
        final PluginCall call;
        final Action action;

        PendingOp(PluginCall call, Action action) {
            this.call = call;
            this.action = action;
        }
    }

    private static final int MAX_VOICES = 80;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final List<PendingOp> pending = new ArrayList<>();
    private TextToSpeech tts;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private boolean ready = false;
    private boolean initFailed = false;
    private boolean destroyed = false;

    private final AudioManager.OnAudioFocusChangeListener focusListener = change -> {
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            onMain(() -> {
                if (tts != null && ready) {
                    try {
                        tts.stop();
                    } catch (Exception ignored) {}
                }
            });
        }
    };

    private void requestFocus() {
        try {
            if (audioManager == null) {
                audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            }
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
                        .build();
                }
                audioManager.requestAudioFocus(focusRequest);
            } else {
                audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
            }
        } catch (Exception ignored) {}
    }

    private void abandonFocus() {
        try {
            if (audioManager == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                audioManager.abandonAudioFocusRequest(focusRequest);
            } else {
                audioManager.abandonAudioFocus(focusListener);
            }
        } catch (Exception ignored) {}
    }

    private final UtteranceProgressListener progressListener = new UtteranceProgressListener() {
        @Override
        public void onStart(String utteranceId) {
            emit("start", utteranceId, null);
        }

        @Override
        public void onDone(String utteranceId) {
            abandonFocus();
            emit("done", utteranceId, null);
        }

        @Override
        public void onError(String utteranceId) {
            abandonFocus();
            emit("error", utteranceId, "tts_failed");
        }

        @Override
        public void onError(String utteranceId, int errorCode) {
            abandonFocus();
            emit("error", utteranceId, "tts_failed");
        }

        @Override
        public void onStop(String utteranceId, boolean interrupted) {
            // QUEUE_FLUSH / stop() can end an utterance without onDone — let JS clear its state.
            if (!interrupted) abandonFocus();
            emit("done", utteranceId, null);
        }
    };

    private void onMain(Runnable r) {
        if (Looper.myLooper() == Looper.getMainLooper()) r.run();
        else mainHandler.post(r);
    }

    private void emit(String type, String id, String code) {
        if (destroyed) return;
        JSObject ev = new JSObject();
        ev.put("type", type);
        if (id != null) ev.put("id", id);
        if (code != null) ev.put("code", code);
        notifyListeners("ttsEvent", ev);
    }

    private static String safeMsg(Exception e) {
        String m = e.getMessage();
        return m == null || m.trim().isEmpty() ? e.getClass().getSimpleName() : m;
    }

    private void rejectPending(String message, Exception ex) {
        List<PendingOp> ops = new ArrayList<>(pending);
        pending.clear();
        for (PendingOp op : ops) {
            if (ex != null) op.call.reject(message, "tts_unavailable", ex);
            else op.call.reject(message, "tts_unavailable");
        }
    }

    private void initEngine() {
        initFailed = false;
        try {
            tts = new TextToSpeech(getContext().getApplicationContext(), status -> onMain(() -> {
                if (destroyed) return;
                if (status == TextToSpeech.SUCCESS && tts != null) {
                    ready = true;
                    initFailed = false;
                    try {
                        tts.setLanguage(Locale.forLanguageTag("hi-IN"));
                        Voice fem = pickPreferredFemaleVoice(Locale.forLanguageTag("hi-IN"));
                        if (fem != null) tts.setVoice(fem);
                    } catch (Exception ignored) {}
                    try {
                        tts.setOnUtteranceProgressListener(progressListener);
                    } catch (Exception ignored) {}
                    List<PendingOp> ops = new ArrayList<>(pending);
                    pending.clear();
                    for (PendingOp op : ops) {
                        try {
                            op.action.run();
                        } catch (Exception e) {
                            op.call.reject("Awaaz nahi nikli: " + safeMsg(e), "tts_failed", e);
                        }
                    }
                } else {
                    ready = false;
                    initFailed = true;
                    tts = null;
                    rejectPending("TTS engine start nahi hua", null);
                }
            }));
        } catch (Exception e) {
            ready = false;
            initFailed = true;
            tts = null;
            rejectPending("TTS engine start nahi hua: " + safeMsg(e), e);
        }
    }

    private void withTts(PluginCall call, final Action action) {
        onMain(() -> {
            if (destroyed) {
                call.reject("TTS plugin destroyed", "tts_unavailable");
                return;
            }
            if (ready) {
                action.run();
                return;
            }
            if (initFailed) {
                // Allow a retry if the engine may now be installed / available.
                initFailed = false;
            }
            pending.add(new PendingOp(call, action));
            if (tts == null) initEngine();
        });
    }

    private static int femaleVoiceScore(Voice v, Locale target) {
        if (v == null) return -1000;
        Locale loc = v.getLocale();
        String lang = loc != null && loc.getLanguage() != null ? loc.getLanguage().toLowerCase(Locale.ROOT) : "";
        String tLang = target != null && target.getLanguage() != null ? target.getLanguage().toLowerCase(Locale.ROOT) : "hi";
        String country = loc != null && loc.getCountry() != null ? loc.getCountry().toUpperCase(Locale.ROOT) : "";
        String name = v.getName() == null ? "" : v.getName().toLowerCase(Locale.ROOT);

        int score = 0;
        if (lang.equals(tLang)) score += 60;
        else if (lang.equals("hi")) score += 50;
        else if (lang.equals("en") && country.equals("IN")) score += 35;
        else if (lang.equals("en")) score += 15;
        else return -500;

        if (country.equals("IN")) score += 15;
        if (!v.isNetworkConnectionRequired()) score += 10;

        // Google Android TTS & OEM female voice markers
        if (name.matches(".*(female|woman|girl|swara|heera|kalpana|priya|neerja|lekha|aditi|kajal|ananya|samantha|zira|aria|jenny|sonia|karen|susan|aoede|despina|leda|sulafat).*")) {
            score += 80;
        }
        if (name.matches(".*(-hia-|-hie-|-hic-|-hif-|-ena-|-enc-|-ene-|-bna-|-bnc-).*")) {
            score += 70;
        }
        // Known male voice markers — deprioritize strongly when auto-picking default girl voice
        if (name.matches(".*(male|man|boy|rishi|madhav|prabhat|david|mark|george|daniel|ryan|guy|venom|asur|kaal).*")
            && !name.contains("female")) {
            score -= 100;
        }
        if (name.matches(".*(-hid-|-hig-|-enb-|-end-|-bnd-).*")) {
            score -= 80;
        }
        return score;
    }

    private Voice pickPreferredFemaleVoice(Locale target) {
        if (tts == null) return null;
        Set<Voice> installed;
        try {
            installed = tts.getVoices();
        } catch (Exception ignored) {
            return null;
        }
        if (installed == null || installed.isEmpty()) return null;
        Voice best = null;
        int bestScore = -400;
        for (Voice v : installed) {
            int sc = femaleVoiceScore(v, target);
            if (sc > bestScore) {
                bestScore = sc;
                best = v;
            }
        }
        return best;
    }

    private static int localeRank(Locale locale) {
        if (locale == null) return 9;
        String lang = locale.getLanguage() == null ? "" : locale.getLanguage().toLowerCase(Locale.ROOT);
        String country = locale.getCountry() == null ? "" : locale.getCountry().toUpperCase(Locale.ROOT);
        if (lang.equals("hi")) return 0;
        if (lang.equals("bn")) return 1;
        if (lang.equals("en") && country.equals("IN")) return 2;
        if (lang.equals("en")) return 3;
        return 4;
    }

    private JSArray collectVoices() {
        JSArray arr = new JSArray();
        if (tts == null) return arr;
        Set<Voice> voices;
        try {
            voices = tts.getVoices();
        } catch (Exception ignored) {
            return arr;
        }
        if (voices == null || voices.isEmpty()) return arr;
        List<Voice> list = new ArrayList<>();
        for (Voice v : voices) {
            if (v != null) list.add(v);
        }
        Collections.sort(list, (a, b) -> {
            int ra = localeRank(a.getLocale());
            int rb = localeRank(b.getLocale());
            if (ra != rb) return ra - rb;
            String ta = a.getLocale() != null ? a.getLocale().toLanguageTag() : "";
            String tb = b.getLocale() != null ? b.getLocale().toLanguageTag() : "";
            int c = ta.compareToIgnoreCase(tb);
            if (c != 0) return c;
            String na = a.getName() == null ? "" : a.getName();
            String nb = b.getName() == null ? "" : b.getName();
            return na.compareToIgnoreCase(nb);
        });
        int count = 0;
        for (Voice v : list) {
            if (count >= MAX_VOICES) break;
            JSObject o = new JSObject();
            String name = v.getName() == null ? "" : v.getName();
            Locale locale = v.getLocale();
            String tag = locale != null ? locale.toLanguageTag() : "";
            String display = locale != null ? locale.getDisplayName(Locale.ENGLISH) : tag;
            o.put("name", name);
            o.put("locale", tag);
            o.put("label", display + " · " + name);
            o.put("network", v.isNetworkConnectionRequired());
            arr.put(o);
            count++;
        }
        return arr;
    }

    @PluginMethod
    public void init(PluginCall call) {
        withTts(call, () -> {
            JSObject res = new JSObject();
            res.put("ready", true);
            String engine = "";
            try {
                engine = tts.getDefaultEngine();
            } catch (Exception ignored) {}
            res.put("engine", engine == null ? "" : engine);
            res.put("voices", collectVoices());
            call.resolve(res);
        });
    }

    @PluginMethod
    public void getVoices(PluginCall call) {
        withTts(call, () -> {
            JSObject res = new JSObject();
            res.put("voices", collectVoices());
            call.resolve(res);
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String rawText = call.getString("text", "");
        if (rawText == null || rawText.trim().isEmpty()) {
            call.reject("Text khaali hai", "bad_request");
            return;
        }
        final String text = rawText.trim();
        String rawId = call.getString("id");
        final String id = rawId == null || rawId.isEmpty() ? "u" + System.currentTimeMillis() : rawId;
        final String lang = call.getString("lang", "hi-IN");
        Float rawRate = call.getFloat("rate", 1.0f);
        Float rawPitch = call.getFloat("pitch", 1.0f);
        final float rate = Math.max(0.3f, Math.min(3.0f, rawRate == null ? 1.0f : rawRate));
        final float pitch = Math.max(0.3f, Math.min(2.5f, rawPitch == null ? 1.0f : rawPitch));
        final String voiceName = call.getString("voice", null);
        final String queueMode = call.getString("queue", "flush");
        final int androidQueue = "add".equalsIgnoreCase(queueMode) ? TextToSpeech.QUEUE_ADD : TextToSpeech.QUEUE_FLUSH;

        withTts(call, () -> {
            int result;
            try {
                if (tts == null) {
                    call.reject("TTS engine taiyaar nahi hai", "tts_unavailable");
                    return;
                }
                tts.setSpeechRate(rate);
                tts.setPitch(pitch);
                boolean voiceSet = false;
                if (voiceName != null && !voiceName.isEmpty()) {
                    try {
                        Set<Voice> installed = tts.getVoices();
                        if (installed != null) {
                            for (Voice v : installed) {
                                if (v != null && voiceName.equals(v.getName())) {
                                    voiceSet = tts.setVoice(v) == TextToSpeech.SUCCESS;
                                    break;
                                }
                            }
                        }
                    } catch (Exception ignored) {}
                }
                if (!voiceSet) {
                    Locale locale = Locale.forLanguageTag(lang == null || lang.isEmpty() ? "hi-IN" : lang);
                    int avail = tts.setLanguage(locale);
                    if (avail == TextToSpeech.LANG_MISSING_DATA || avail == TextToSpeech.LANG_NOT_SUPPORTED) {
                        locale = new Locale("en", "IN");
                        int fallback = tts.setLanguage(locale);
                        if (fallback == TextToSpeech.LANG_MISSING_DATA || fallback == TextToSpeech.LANG_NOT_SUPPORTED) {
                            locale = Locale.US;
                            tts.setLanguage(locale);
                        }
                    }
                    // Auto-pick a sweet female voice whenever no explicit voice was forced and pitch isn't deep male (Venom/Asur/Kaal).
                    if (pitch >= 0.92f) {
                        Voice fem = pickPreferredFemaleVoice(locale);
                        if (fem != null) {
                            try {
                                tts.setVoice(fem);
                            } catch (Exception ignored) {}
                        }
                    }
                }
                requestFocus();
                result = tts.speak(text, androidQueue, null, id);
            } catch (Exception e) {
                abandonFocus();
                call.reject("Awaaz nahi nikli: " + safeMsg(e), "tts_failed", e);
                return;
            }
            if (result == TextToSpeech.SUCCESS) {
                JSObject res = new JSObject();
                res.put("started", true);
                call.resolve(res);
            } else {
                abandonFocus();
                call.reject("Awaaz nahi nikli", "tts_failed");
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        onMain(() -> {
            if (tts != null && ready) {
                try {
                    tts.stop();
                } catch (Exception ignored) {}
            }
            abandonFocus();
            JSObject res = new JSObject();
            res.put("stopped", true);
            call.resolve(res);
        });
    }

    @Override
    protected void handleOnStop() {
        // Keep TTS playback alive while Background Voice Mode foreground service is explicitly running.
        if (!VaniForegroundService.isRunning()) {
            onMain(() -> {
                if (tts != null && ready) {
                    try {
                        tts.stop();
                    } catch (Exception ignored) {}
                }
                abandonFocus();
            });
        }
        super.handleOnStop();
    }

    @Override
    protected void handleOnDestroy() {
        onMain(() -> {
            destroyed = true;
            pending.clear();
            abandonFocus();
            TextToSpeech engine = tts;
            tts = null;
            ready = false;
            if (engine != null) {
                try {
                    engine.stop();
                } catch (Exception ignored) {}
                try {
                    engine.shutdown();
                } catch (Exception ignored) {}
            }
        });
        super.handleOnDestroy();
    }
}
