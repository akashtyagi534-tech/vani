package com.akashtyagi.vani;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.bluetooth.BluetoothDevice;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import androidx.core.content.ContextCompat;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Lifecycle-safe Android BroadcastReceiver for battery, charging, headset and Bluetooth events.
 * - Static manifest registration covers exempt power/battery broadcasts only.
 * - Dynamic registration (in VaniAutomationPlugin) covers BATTERY_CHANGED, HEADSET_PLUG and
 *   BLUETOOTH_ACL_* while active — zero polling loops and zero permanent background service.
 */
public class VaniSystemEventsReceiver extends BroadcastReceiver {

    public static final String PREFS_NAME = "vani_system_events";
    public static final String CHANNEL_ID = "vani_system_events";
    private static final String KEY_HISTORY = "event_history";
    private static final String KEY_LAST_CHARGING = "last_charging";
    private static final String KEY_LAST_FULL = "last_full";
    private static final String KEY_LAST_LOW = "last_low";
    private static final String KEY_LAST_CRITICAL = "last_critical";
    private static final String KEY_LAST_TS_PREFIX = "last_ts_";
    private static final int MAX_HISTORY = 30;

    public interface EventListener {
        void onSystemEvent(JSONObject payload);
    }

    private static volatile EventListener listener;

    public static void setEventListener(EventListener l) {
        listener = l;
    }

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static IntentFilter buildDynamicFilter(Context ctx) {
        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_BATTERY_CHANGED);
        filter.addAction(Intent.ACTION_HEADSET_PLUG);
        boolean canReadBt = Build.VERSION.SDK_INT < Build.VERSION_CODES.S
            || ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT)
                == PackageManager.PERMISSION_GRANTED;
        if (canReadBt) {
            filter.addAction(BluetoothDevice.ACTION_ACL_CONNECTED);
            filter.addAction(BluetoothDevice.ACTION_ACL_DISCONNECTED);
        }
        return filter;
    }

    public static JSONObject getPrefsJson(Context ctx) {
        SharedPreferences sp = prefs(ctx);
        JSONObject out = new JSONObject();
        try {
            out.put("userName", sp.getString("userName", "Akash"));
            out.put("chargerConnected", sp.getBoolean("chargerConnected", true));
            out.put("chargerDisconnected", sp.getBoolean("chargerDisconnected", true));
            out.put("batteryLow", sp.getBoolean("batteryLow", true));
            out.put("batteryCritical", sp.getBoolean("batteryCritical", true));
            out.put("batteryFull", sp.getBoolean("batteryFull", true));
            out.put("headphonesIn", sp.getBoolean("headphonesIn", false));
            out.put("headphonesOut", sp.getBoolean("headphonesOut", false));
            out.put("btConnect", sp.getBoolean("btConnect", false));
            out.put("btDisconnect", sp.getBoolean("btDisconnect", false));
            out.put("speakNativeFallback", sp.getBoolean("speakNativeFallback", false));
            out.put("cooldownSec", sp.getInt("cooldownSec", 120));
        } catch (Exception ignored) {
        }
        return out;
    }

    public static void updatePrefs(Context ctx, JSONObject patch) {
        if (patch == null) return;
        SharedPreferences.Editor ed = prefs(ctx).edit();
        if (patch.has("userName")) {
            String n = patch.optString("userName", "Akash").trim();
            if (n.isEmpty()) n = "Akash";
            if (n.length() > 32) n = n.substring(0, 32);
            ed.putString("userName", n);
        }
        String[] boolKeys = new String[] {
            "chargerConnected", "chargerDisconnected", "batteryLow", "batteryCritical",
            "batteryFull", "headphonesIn", "headphonesOut", "btConnect", "btDisconnect",
            "speakNativeFallback"
        };
        for (String k : boolKeys) {
            if (patch.has(k)) ed.putBoolean(k, patch.optBoolean(k, false));
        }
        if (patch.has("cooldownSec")) {
            int c = Math.max(10, Math.min(7200, patch.optInt("cooldownSec", 120)));
            ed.putInt("cooldownSec", c);
        }
        ed.apply();
    }

    public static JSONArray getHistory(Context ctx) {
        String raw = prefs(ctx).getString(KEY_HISTORY, "[]");
        try {
            JSONArray arr = new JSONArray(raw == null ? "[]" : raw);
            return arr == null ? new JSONArray() : arr;
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static void clearHistory(Context ctx) {
        prefs(ctx).edit().putString(KEY_HISTORY, "[]").apply();
    }

    public static void recordExternalEvent(Context ctx, String type, String title, String message) {
        if (ctx == null) return;
        JSONObject payload = buildPayload(type, title, message, -1, "", false);
        appendHistory(ctx, payload);
        EventListener l = listener;
        if (l != null) {
            try { l.onSystemEvent(payload); } catch (Exception ignored) {}
        }
    }

    private static JSONObject buildPayload(
        String type,
        String title,
        String message,
        int batteryPct,
        String source,
        boolean shouldSpeak
    ) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("type", type);
            obj.put("title", title);
            obj.put("message", message);
            obj.put("ts", System.currentTimeMillis());
            if (batteryPct >= 0) obj.put("battery", batteryPct);
            if (source != null && !source.isEmpty()) obj.put("source", source);
            obj.put("shouldSpeak", shouldSpeak);
        } catch (Exception ignored) {
        }
        return obj;
    }

    private static void appendHistory(Context ctx, JSONObject payload) {
        SharedPreferences sp = prefs(ctx);
        JSONArray existing = getHistory(ctx);
        JSONArray next = new JSONArray();
        next.put(payload);
        for (int i = 0; i < existing.length() && next.length() < MAX_HISTORY; i++) {
            JSONObject item = existing.optJSONObject(i);
            if (item != null) next.put(item);
        }
        sp.edit().putString(KEY_HISTORY, next.toString()).apply();
    }

    private static boolean passCooldown(Context ctx, String key, long minGapMs) {
        SharedPreferences sp = prefs(ctx);
        long now = System.currentTimeMillis();
        long prev = sp.getLong(KEY_LAST_TS_PREFIX + key, 0L);
        if (now - prev < minGapMs) return false;
        sp.edit().putLong(KEY_LAST_TS_PREFIX + key, now).apply();
        return true;
    }

    private static String pluggedName(int plugged) {
        if (plugged == BatteryManager.BATTERY_PLUGGED_AC) return "AC charger";
        if (plugged == BatteryManager.BATTERY_PLUGGED_USB) return "USB";
        if (plugged == BatteryManager.BATTERY_PLUGGED_WIRELESS) return "Wireless charger";
        return "none";
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        SharedPreferences sp = prefs(context);
        String name = sp.getString("userName", "Akash");
        if (name == null || name.trim().isEmpty()) name = "Akash";
        long cooldownMs = Math.max(10, Math.min(7200, sp.getInt("cooldownSec", 120))) * 1000L;

        switch (action) {
            case Intent.ACTION_POWER_CONNECTED: {
                if (!passCooldown(context, "power_on", 3000L)) return;
                boolean enabled = sp.getBoolean("chargerConnected", true);
                String msg = name + ", phone charging par lag gaya hai.";
                sp.edit().putBoolean(KEY_LAST_CHARGING, true).apply();
                dispatchEvent(context, "charger_connected", "Charging Connected", msg, -1, "", enabled);
                break;
            }
            case Intent.ACTION_POWER_DISCONNECTED: {
                if (!passCooldown(context, "power_off", 3000L)) return;
                boolean enabled = sp.getBoolean("chargerDisconnected", true);
                String msg = name + ", charging disconnect ho gayi hai.";
                sp.edit()
                    .putBoolean(KEY_LAST_CHARGING, false)
                    .putBoolean(KEY_LAST_FULL, false)
                    .apply();
                dispatchEvent(context, "charger_disconnected", "Charging Disconnected", msg, -1, "", enabled);
                break;
            }
            case Intent.ACTION_BATTERY_LOW: {
                if (!passCooldown(context, "batt_low", cooldownMs)) return;
                boolean enabled = sp.getBoolean("batteryLow", true);
                String msg = name + ", battery kam ho gayi hai — charger laga lo.";
                dispatchEvent(context, "battery_low", "Low Battery", msg, -1, "", enabled);
                break;
            }
            case Intent.ACTION_BATTERY_OKAY: {
                sp.edit()
                    .putBoolean(KEY_LAST_LOW, false)
                    .putBoolean(KEY_LAST_CRITICAL, false)
                    .apply();
                break;
            }
            case Intent.ACTION_BATTERY_CHANGED: {
                int level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                int status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                int plugged = intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                if (level < 0 || scale <= 0) return;
                int pct = Math.round(level * 100f / scale);
                boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                    || status == BatteryManager.BATTERY_STATUS_FULL
                    || plugged != 0;
                String src = pluggedName(plugged);

                boolean hadPrev = sp.contains(KEY_LAST_CHARGING);
                boolean prevCharging = sp.getBoolean(KEY_LAST_CHARGING, charging);
                if (hadPrev && charging != prevCharging) {
                    sp.edit().putBoolean(KEY_LAST_CHARGING, charging).apply();
                    if (charging && passCooldown(context, "power_on", 3000L)) {
                        boolean enabled = sp.getBoolean("chargerConnected", true);
                        String msg = name + ", phone charging par lag gaya hai"
                            + (plugged != 0 ? " (" + src + ")." : ".");
                        dispatchEvent(context, "charging_started", "Charging Started", msg, pct, src, enabled);
                    } else if (!charging && passCooldown(context, "power_off", 3000L)) {
                        boolean enabled = sp.getBoolean("chargerDisconnected", true);
                        sp.edit().putBoolean(KEY_LAST_FULL, false).apply();
                        String msg = name + ", charging disconnect ho gayi hai.";
                        dispatchEvent(context, "charging_stopped", "Charging Stopped", msg, pct, src, enabled);
                    }
                } else if (!hadPrev) {
                    sp.edit().putBoolean(KEY_LAST_CHARGING, charging).apply();
                }

                // Battery Full (100%)
                if (charging && (pct >= 100 || status == BatteryManager.BATTERY_STATUS_FULL)) {
                    if (!sp.getBoolean(KEY_LAST_FULL, false) && passCooldown(context, "batt_full", cooldownMs)) {
                        sp.edit().putBoolean(KEY_LAST_FULL, true).apply();
                        boolean enabled = sp.getBoolean("batteryFull", true);
                        String msg = name + ", phone fully charged ho gaya hai.";
                        dispatchEvent(context, "battery_full", "Battery Full", msg, pct, src, enabled);
                    }
                } else if (pct < 96) {
                    sp.edit().putBoolean(KEY_LAST_FULL, false).apply();
                }

                // Battery Critical (<= 10%)
                if (!charging && pct <= 10) {
                    if (!sp.getBoolean(KEY_LAST_CRITICAL, false) && passCooldown(context, "batt_crit", cooldownMs)) {
                        sp.edit().putBoolean(KEY_LAST_CRITICAL, true).putBoolean(KEY_LAST_LOW, true).apply();
                        boolean enabled = sp.getBoolean("batteryCritical", true);
                        String msg = name + ", battery sirf " + pct + " percent reh gayi hai — turant charge karo!";
                        dispatchEvent(context, "battery_critical", "Battery Critical", msg, pct, src, enabled);
                    }
                } else if (!charging && pct <= 20) {
                    if (!sp.getBoolean(KEY_LAST_LOW, false) && passCooldown(context, "batt_low", cooldownMs)) {
                        sp.edit().putBoolean(KEY_LAST_LOW, true).apply();
                        boolean enabled = sp.getBoolean("batteryLow", true);
                        String msg = name + ", battery " + pct + " percent reh gayi hai.";
                        dispatchEvent(context, "battery_low", "Battery Low", msg, pct, src, enabled);
                    }
                } else if (pct > 25) {
                    sp.edit().putBoolean(KEY_LAST_LOW, false).putBoolean(KEY_LAST_CRITICAL, false).apply();
                }
                break;
            }
            case Intent.ACTION_HEADSET_PLUG: {
                if (isInitialStickyBroadcast()) return;
                int state = intent.getIntExtra("state", -1);
                if (state == 1) {
                    boolean enabled = sp.getBoolean("headphonesIn", false);
                    String msg = name + ", headphones connect ho gaye hain.";
                    dispatchEvent(context, "headphones_connected", "Headphones Connected", msg, -1, "", enabled);
                } else if (state == 0) {
                    boolean enabled = sp.getBoolean("headphonesOut", false);
                    String msg = name + ", headphones disconnect ho gaye hain.";
                    dispatchEvent(context, "headphones_disconnected", "Headphones Disconnected", msg, -1, "", enabled);
                }
                break;
            }
            case BluetoothDevice.ACTION_ACL_CONNECTED: {
                String devName = safeBtName(context, intent);
                boolean enabled = sp.getBoolean("btConnect", false);
                String msg = devName.isEmpty()
                    ? name + ", Bluetooth device connect ho gaya hai."
                    : name + ", " + devName + " connect ho gaya hai.";
                dispatchEvent(context, "bluetooth_connected", "Bluetooth Connected", msg, -1, devName, enabled);
                break;
            }
            case BluetoothDevice.ACTION_ACL_DISCONNECTED: {
                String devName = safeBtName(context, intent);
                boolean enabled = sp.getBoolean("btDisconnect", false);
                String msg = devName.isEmpty()
                    ? name + ", Bluetooth device disconnect ho gaya hai."
                    : name + ", " + devName + " disconnect ho gaya hai.";
                dispatchEvent(context, "bluetooth_disconnected", "Bluetooth Disconnected", msg, -1, devName, enabled);
                break;
            }
            default:
                break;
        }
    }

    private static String safeBtName(Context ctx, Intent intent) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                && ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT)
                    != PackageManager.PERMISSION_GRANTED) {
                return "";
            }
            BluetoothDevice dev = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice.class)
                : intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
            if (dev != null && dev.getName() != null) return dev.getName().trim();
        } catch (Exception ignored) {
        }
        return "";
    }

    private void dispatchEvent(
        Context context,
        String type,
        String title,
        String message,
        int batteryPct,
        String source,
        boolean shouldAnnounce
    ) {
        JSONObject payload = buildPayload(type, title, message, batteryPct, source, shouldAnnounce);
        appendHistory(context, payload);

        EventListener l = listener;
        if (l != null) {
            try { l.onSystemEvent(payload); } catch (Exception ignored) {}
        }
        if (!shouldAnnounce) return;

        postNotification(context, type.hashCode(), title, message);

        // Opt-in one-shot native TTS fallback only when the WebView listener is not active.
        if (l == null && prefs(context).getBoolean("speakNativeFallback", false)) {
            speakOneShot(context.getApplicationContext(), message);
        }
    }

    private static void postNotification(Context ctx, int notifId, String title, String message) {
        try {
            if (Build.VERSION.SDK_INT >= 33
                && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                return;
            }
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Vani Battery & Device Alerts",
                    NotificationManager.IMPORTANCE_DEFAULT
                );
                ch.setDescription("Charger, battery, headset and Bluetooth announcements from Vani");
                nm.createNotificationChannel(ch);
            }
            Intent open = new Intent(ctx, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(ctx, notifId, open, piFlags);
            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(ctx, CHANNEL_ID)
                : new Notification.Builder(ctx);
            b.setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(message)
                .setAutoCancel(true)
                .setContentIntent(pi);
            nm.notify(notifId, b.build());
        } catch (Exception ignored) {
        }
    }

    private void speakOneShot(Context appCtx, String message) {
        final PendingResult pr = goAsync();
        final Handler main = new Handler(Looper.getMainLooper());
        final TextToSpeech[] holder = new TextToSpeech[1];
        final boolean[] finished = new boolean[] { false };
        final Runnable cleanup = () -> {
            if (finished[0]) return;
            finished[0] = true;
            try {
                if (holder[0] != null) {
                    holder[0].stop();
                    holder[0].shutdown();
                }
            } catch (Exception ignored) {}
            try { pr.finish(); } catch (Exception ignored) {}
        };
        main.postDelayed(cleanup, 6500L);
        try {
            holder[0] = new TextToSpeech(appCtx, status -> {
                if (status != TextToSpeech.SUCCESS || holder[0] == null || finished[0]) {
                    cleanup.run();
                    return;
                }
                try {
                    holder[0].setLanguage(new Locale("hi", "IN"));
                    holder[0].setPitch(1.12f);
                    holder[0].setSpeechRate(0.96f);
                    holder[0].setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String id) {}
                        @Override public void onDone(String id) { main.post(cleanup); }
                        @Override public void onError(String id) { main.post(cleanup); }
                    });
                    holder[0].speak(message, TextToSpeech.QUEUE_FLUSH, null, "vani-sys-" + System.currentTimeMillis());
                } catch (Exception e) {
                    cleanup.run();
                }
            });
        } catch (Exception e) {
            cleanup.run();
        }
    }
}
