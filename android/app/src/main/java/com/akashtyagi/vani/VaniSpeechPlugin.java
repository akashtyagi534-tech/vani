package com.akashtyagi.vani;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.ArrayList;
import java.util.Locale;

/**
 * VaniSpeech — on-device / system speech-to-text bridge built on Android's SpeechRecognizer.
 *
 *  - available(): reports whether a recognition service exists and whether on-device
 *    recognition is offered (Android 13+).
 *  - start({ lang, preferOffline, partialResults, maxResults }): begins one recognition session.
 *    Events go to "speechEvent" listeners:
 *      { type: "ready" } { type: "speech_start" } { type: "rms", value: 0..1 }
 *      { type: "partial", text } { type: "final", text }
 *      { type: "error", code, message } { type: "cancelled" }
 *  - stop(): asks the engine to finish and still deliver a final result (partial text is kept).
 *  - cancel(): immediately aborts the session, frees the microphone and emits "cancelled".
 *
 * RECORD_AUDIO is requested from JS through Capacitor's built-in checkPermissions /
 * requestPermissions methods (alias "microphone"). Sessions are invalidated with a monotonically
 * increasing id so stale callbacks from a destroyed recognizer can never leak into a new one.
 */
@CapacitorPlugin(
    name = "VaniSpeech",
    permissions = { @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }) }
)
public class VaniSpeechPlugin extends Plugin {

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private int sessionSeq = 0;
    private int activeSession = 0;
    private boolean listening = false;
    private boolean stopRequested = false;
    private boolean destroyed = false;
    private String activeTag = "";

    private JSObject event(String type) {
        JSObject o = new JSObject();
        o.put("type", type);
        return o;
    }

    private void emit(JSObject data, String tag) {
        if (destroyed) return;
        if (tag != null && !tag.isEmpty()) data.put("session", tag);
        notifyListeners("speechEvent", data);
    }

    private void runOnMain(Runnable action) {
        if (Looper.myLooper() == Looper.getMainLooper()) action.run();
        else mainHandler.post(action);
    }

    private boolean onDeviceAvailable(Context ctx) {
        if (Build.VERSION.SDK_INT < 33 || ctx == null) return false;
        try {
            return SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx);
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String safeMsg(Exception e) {
        String m = e.getMessage();
        return m == null || m.trim().isEmpty() ? e.getClass().getSimpleName() : m;
    }

    private static String extractText(Bundle bundle) {
        if (bundle == null) return "";
        try {
            ArrayList<String> list = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (list == null || list.isEmpty()) return "";
            String best = list.get(0);
            return best == null ? "" : best.trim();
        } catch (Exception ignored) {
            return "";
        }
    }

    private static String errorCodeFor(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO:
                return "audio";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "permission";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "network";
            case SpeechRecognizer.ERROR_NO_MATCH:
                return "no_match";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                return "busy";
            case SpeechRecognizer.ERROR_SERVER:
            case SpeechRecognizer.ERROR_SERVER_DISCONNECTED:
                return "server";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "speech_timeout";
            case SpeechRecognizer.ERROR_TOO_MANY_REQUESTS:
                return "rate_limit";
            case 12: // ERROR_LANGUAGE_NOT_SUPPORTED
            case 13: // ERROR_LANGUAGE_UNAVAILABLE
                return "language";
            case SpeechRecognizer.ERROR_CLIENT:
            default:
                return "unknown";
        }
    }

    private void releaseRecognizer() {
        SpeechRecognizer rec = recognizer;
        recognizer = null;
        if (rec != null) {
            try {
                rec.setRecognitionListener(null);
            } catch (Exception ignored) {}
            try {
                rec.destroy();
            } catch (Exception ignored) {}
        }
    }

    /** Invalidate the current session, cancel + destroy the recognizer. Main thread only. */
    private boolean abandonSession(boolean emitCancelled) {
        boolean wasListening = listening;
        String tag = activeTag;
        activeTag = "";
        activeSession = ++sessionSeq;
        listening = false;
        stopRequested = false;
        SpeechRecognizer rec = recognizer;
        recognizer = null;
        if (rec != null) {
            try {
                rec.cancel();
            } catch (Exception ignored) {}
            try {
                rec.setRecognitionListener(null);
            } catch (Exception ignored) {}
            try {
                rec.destroy();
            } catch (Exception ignored) {}
        }
        if (emitCancelled && wasListening) {
            emit(event("cancelled"), tag);
        }
        return wasListening;
    }

    private RecognitionListener createListener(final int session, final String tag) {
        return new RecognitionListener() {
            private boolean isActive() {
                return !destroyed && session == activeSession && listening;
            }

            @Override
            public void onReadyForSpeech(Bundle params) {
                if (isActive()) emit(event("ready"), tag);
            }

            @Override
            public void onBeginningOfSpeech() {
                if (isActive()) emit(event("speech_start"), tag);
            }

            @Override
            public void onRmsChanged(float rmsdB) {
                if (!isActive()) return;
                float level = (rmsdB + 2f) / 12f;
                if (level < 0f) level = 0f;
                if (level > 1f) level = 1f;
                JSObject ev = event("rms");
                ev.put("value", (double) level);
                emit(ev, tag);
            }

            @Override
            public void onBufferReceived(byte[] buffer) {
                // Not needed: partial/final transcripts are enough.
            }

            @Override
            public void onEndOfSpeech() {
                // The engine follows up with onResults or onError.
            }

            @Override
            public void onError(int error) {
                if (!isActive()) return;
                listening = false;
                stopRequested = false;
                activeSession = ++sessionSeq;
                releaseRecognizer();
                JSObject ev = event("error");
                ev.put("code", errorCodeFor(error));
                ev.put("message", "");
                emit(ev, tag);
            }

            @Override
            public void onResults(Bundle results) {
                if (!isActive()) return;
                String text = extractText(results);
                listening = false;
                stopRequested = false;
                activeSession = ++sessionSeq;
                releaseRecognizer();
                JSObject ev = event("final");
                ev.put("text", text);
                emit(ev, tag);
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                if (!isActive()) return;
                String text = extractText(partialResults);
                if (text.isEmpty()) return;
                JSObject ev = event("partial");
                ev.put("text", text);
                emit(ev, tag);
            }

            @Override
            public void onEvent(int eventType, Bundle params) {
                // Reserved for engine-specific events.
            }
        };
    }

    @PluginMethod
    public void available(PluginCall call) {
        Context ctx = getContext();
        boolean avail = false;
        try {
            avail = ctx != null && SpeechRecognizer.isRecognitionAvailable(ctx);
        } catch (Exception ignored) {}
        JSObject res = new JSObject();
        res.put("available", avail);
        res.put("onDevice", onDeviceAvailable(ctx));
        call.resolve(res);
    }

    private boolean hasMicPermission() {
        Context ctx = getContext();
        if (ctx != null && ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED) {
            return true;
        }
        return getPermissionState("microphone") == PermissionState.GRANTED;
    }

    @PluginMethod
    @Override
    public void checkPermissions(PluginCall call) {
        if (hasMicPermission()) {
            JSObject res = new JSObject();
            res.put("microphone", "granted");
            call.resolve(res);
            return;
        }
        super.checkPermissions(call);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (!hasMicPermission()) {
            call.reject("Microphone permission granted nahi hai", "permission_denied");
            return;
        }
        final String tag = call.getString("id", "");
        final String lang = call.getString("lang", "hi-IN");
        final boolean preferOffline = Boolean.TRUE.equals(call.getBoolean("preferOffline", false));
        final boolean partialResults = !Boolean.FALSE.equals(call.getBoolean("partialResults", true));
        Integer rawMax = call.getInt("maxResults", 1);
        final int maxResults = Math.max(1, Math.min(5, rawMax == null ? 1 : rawMax));

        runOnMain(() -> {
            if (destroyed) {
                call.reject("Speech plugin destroyed", "unavailable");
                return;
            }
            Context ctx = getContext();
            if (ctx == null) {
                call.reject("No Android context", "unavailable");
                return;
            }
            boolean recognitionAvailable;
            try {
                recognitionAvailable = SpeechRecognizer.isRecognitionAvailable(ctx);
            } catch (Exception e) {
                recognitionAvailable = false;
            }
            if (!recognitionAvailable) {
                call.reject("Speech recognition service nahi mila", "unavailable");
                return;
            }
            // Tear down any previous session silently; its listener is already invalidated.
            abandonSession(false);
            releaseRecognizer();
            final int session = ++sessionSeq;
            boolean useOnDevice = preferOffline && onDeviceAvailable(ctx);
            try {
                SpeechRecognizer rec = null;
                if (useOnDevice) {
                    try {
                        rec = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx);
                    } catch (Exception ignored) {
                        useOnDevice = false;
                        rec = null;
                    }
                }
                if (rec == null) {
                    useOnDevice = false;
                    rec = SpeechRecognizer.createSpeechRecognizer(ctx);
                }
                if (rec == null) {
                    call.reject("Speech recognizer ban nahi paya", "unavailable");
                    return;
                }
                recognizer = rec;
                activeSession = session;
                activeTag = tag == null ? "" : tag;
                listening = true;
                stopRequested = false;
                rec.setRecognitionListener(createListener(session, activeTag));

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                if (lang != null && !lang.trim().isEmpty()) {
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
                }
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, partialResults);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, maxResults);
                if (useOnDevice) {
                    intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
                }
                rec.startListening(intent);

                JSObject res = new JSObject();
                res.put("started", true);
                res.put("onDevice", useOnDevice);
                call.resolve(res);
            } catch (Exception e) {
                abandonSession(false);
                call.reject("Speech recognition start nahi ho paya: " + safeMsg(e), "unavailable", e);
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        runOnMain(() -> {
            if (recognizer != null && listening) {
                stopRequested = true;
                try {
                    recognizer.stopListening();
                } catch (Exception ignored) {}
            }
            JSObject res = new JSObject();
            res.put("stopped", true);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        runOnMain(() -> {
            abandonSession(true);
            JSObject res = new JSObject();
            res.put("cancelled", true);
            call.resolve(res);
        });
    }

    @Override
    protected void handleOnStop() {
        mainHandler.post(() -> abandonSession(true));
        super.handleOnStop();
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.post(() -> {
            destroyed = true;
            activeSession = ++sessionSeq;
            activeTag = "";
            listening = false;
            stopRequested = false;
            SpeechRecognizer rec = recognizer;
            recognizer = null;
            if (rec != null) {
                try {
                    rec.cancel();
                } catch (Exception ignored) {}
                try {
                    rec.destroy();
                } catch (Exception ignored) {}
            }
        });
        super.handleOnDestroy();
    }
}
