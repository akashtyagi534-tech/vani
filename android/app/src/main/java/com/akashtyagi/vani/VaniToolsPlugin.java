package com.akashtyagi.vani;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.KeyEvent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * VaniTools — real on-device phone capabilities for the AI tool runner.
 *
 *  - deviceStatus(): battery, charging, network, ringer mode, media volume, device model.
 *  - setVolume({ level? , action? }): adjust media volume (0..100 or up/down/mute/max).
 *  - setRinger({ mode }): normal / silent / vibrate (may be blocked by Do Not Disturb policy).
 *  - mediaControl({ action }): play / pause / toggle / next / previous via media key events.
 *  - vibrate({ ms }): short haptic pulse (clamped 10..2000 ms).
 *  - openApp({ name }): opens a known app by alias (youtube, whatsapp, maps, settings, …).
 *  - openUrl({ url }): opens an http(s) link in the browser.
 *  - reminderAdd / reminderList / reminderCancel / reminderCancelAll: AlarmManager-backed local
 *    reminders. Firing posts a notification through VaniReminderReceiver.
 *
 * POST_NOTIFICATIONS is requested from JS with Capacitor's checkPermissions / requestPermissions
 * (alias "notifications") on Android 13+; older versions do not need it.
 */
@CapacitorPlugin(
    name = "VaniTools",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class VaniToolsPlugin extends Plugin {

    private static final int MAX_REMINDERS = 50;
    private static final long MAX_REMINDER_AHEAD_MS = 30L * 24L * 60L * 60L * 1000L;

    private static final Map<String, String[]> APP_ALIASES = new HashMap<>();
    static {
        APP_ALIASES.put("youtube", new String[] { "com.google.android.youtube" });
        APP_ALIASES.put("whatsapp", new String[] { "com.whatsapp" });
        APP_ALIASES.put("telegram", new String[] { "org.telegram.messenger", "org.telegram.messenger.web" });
        APP_ALIASES.put("imo", new String[] { "com.imo.android.imoim" });
        APP_ALIASES.put("maps", new String[] { "com.google.android.apps.maps" });
        APP_ALIASES.put("google maps", new String[] { "com.google.android.apps.maps" });
        APP_ALIASES.put("settings", new String[] { "com.android.settings" });
        APP_ALIASES.put("spotify", new String[] { "com.spotify.music" });
        APP_ALIASES.put("gmail", new String[] { "com.google.android.gm" });
        APP_ALIASES.put("chrome", new String[] { "com.android.chrome" });
        APP_ALIASES.put("phone", new String[] { "com.google.android.dialer", "com.android.dialer" });
        APP_ALIASES.put("dialer", new String[] { "com.google.android.dialer", "com.android.dialer" });
        APP_ALIASES.put("messages", new String[] { "com.google.android.apps.messaging", "com.android.mms" });
        APP_ALIASES.put("sms", new String[] { "com.google.android.apps.messaging", "com.android.mms" });
        APP_ALIASES.put("clock", new String[] { "com.google.android.deskclock", "com.android.deskclock" });
        APP_ALIASES.put("calendar", new String[] { "com.google.android.calendar" });
        APP_ALIASES.put("play store", new String[] { "com.android.vending" });
        APP_ALIASES.put("playstore", new String[] { "com.android.vending" });
        APP_ALIASES.put("instagram", new String[] { "com.instagram.android" });
        APP_ALIASES.put("camera", new String[] { "com.android.camera2", "com.google.android.GoogleCamera", "com.sec.android.app.camera" });
    }

    private static String ringerName(int mode) {
        if (mode == AudioManager.RINGER_MODE_SILENT) return "silent";
        if (mode == AudioManager.RINGER_MODE_VIBRATE) return "vibrate";
        return "normal";
    }

    private static int ringerMode(String name) {
        String m = name == null ? "" : name.trim().toLowerCase();
        if (m.equals("silent") || m.equals("mute")) return AudioManager.RINGER_MODE_SILENT;
        if (m.equals("vibrate")) return AudioManager.RINGER_MODE_VIBRATE;
        return AudioManager.RINGER_MODE_NORMAL;
    }

    @PluginMethod
    public void deviceStatus(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        JSObject res = new JSObject();

        int battery = -1;
        boolean charging = false;
        try {
            IntentFilter filter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
            Intent batteryIntent = ctx.registerReceiver(null, filter);
            if (batteryIntent != null) {
                int level = batteryIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = batteryIntent.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                if (level >= 0 && scale > 0) battery = Math.round(level * 100f / scale);
                int status = batteryIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                int plugged = batteryIntent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                    || status == BatteryManager.BATTERY_STATUS_FULL
                    || plugged != 0;
            }
        } catch (Exception ignored) {
            // fall through to BatteryManager property below
        }
        if (battery < 0) {
            try {
                BatteryManager bm = (BatteryManager) ctx.getSystemService(Context.BATTERY_SERVICE);
                if (bm != null) battery = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
            } catch (Exception ignored) {
                battery = -1;
            }
        }
        res.put("battery", Math.max(0, Math.min(100, battery)));
        res.put("charging", charging);

        String network = "none";
        boolean online = false;
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                Network active = cm.getActiveNetwork();
                NetworkCapabilities caps = active == null ? null : cm.getNetworkCapabilities(active);
                if (caps != null && (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    || caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))) {
                    online = true;
                    if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) network = "wifi";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) network = "cellular";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) network = "ethernet";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) network = "vpn";
                    else network = "other";
                }
            }
        } catch (Exception ignored) {
            network = "unknown";
        }
        res.put("online", online);
        res.put("network", network);

        try {
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                int cur = am.getStreamVolume(AudioManager.STREAM_MUSIC);
                int max = Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
                res.put("volume", cur);
                res.put("maxVolume", max);
                res.put("volumePercent", Math.round(cur * 100f / max));
                res.put("ringer", ringerName(am.getRingerMode()));
            }
        } catch (Exception ignored) {
            // leave optional audio fields out
        }

        res.put("sdk", Build.VERSION.SDK_INT);
        res.put("model", Build.MODEL == null ? "Android" : Build.MODEL);
        call.resolve(res);
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        try {
            Context ctx = getContext().getApplicationContext();
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) {
                call.reject("Audio service available nahi hai", "unavailable");
                return;
            }
            int max = Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
            int current = am.getStreamVolume(AudioManager.STREAM_MUSIC);
            String action = call.getString("action", "");
            action = action == null ? "" : action.trim().toLowerCase();
            int target;
            if (action.equals("mute")) {
                target = 0;
            } else if (action.equals("max")) {
                target = max;
            } else if (action.equals("up")) {
                int step = Math.max(1, Math.round(max * 0.15f));
                target = Math.min(max, current + step);
            } else if (action.equals("down")) {
                int step = Math.max(1, Math.round(max * 0.15f));
                target = Math.max(0, current - step);
            } else {
                Integer level = call.getInt("level");
                if (level == null) {
                    call.reject("level (0-100) ya action (up/down/mute/max) do", "bad_request");
                    return;
                }
                target = Math.round(Math.max(0, Math.min(100, level)) * max / 100f);
            }
            target = Math.max(0, Math.min(max, target));
            am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0);
            int now = am.getStreamVolume(AudioManager.STREAM_MUSIC);
            JSObject res = new JSObject();
            res.put("level", now);
            res.put("max", max);
            res.put("percent", Math.round(now * 100f / max));
            call.resolve(res);
        } catch (SecurityException e) {
            call.reject("Android ne volume change allow nahi kiya", "not_allowed", e);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Volume change nahi hua" : e.getMessage(), "failed", e);
        }
    }

    @PluginMethod
    public void setRinger(PluginCall call) {
        try {
            Context ctx = getContext().getApplicationContext();
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) {
                call.reject("Audio service available nahi hai", "unavailable");
                return;
            }
            int wanted = ringerMode(call.getString("mode", "normal"));
            am.setRingerMode(wanted);
            int now = am.getRingerMode();
            if (now != wanted) {
                call.reject("Android ne ringer mode change block kiya — Do Not Disturb access check karo", "not_allowed");
                return;
            }
            JSObject res = new JSObject();
            res.put("ringer", ringerName(now));
            call.resolve(res);
        } catch (SecurityException e) {
            call.reject("Android ne ringer mode change block kiya — Do Not Disturb access check karo", "not_allowed", e);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Ringer change nahi hua" : e.getMessage(), "failed", e);
        }
    }

    @PluginMethod
    public void mediaControl(PluginCall call) {
        try {
            Context ctx = getContext().getApplicationContext();
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) {
                call.reject("Audio service available nahi hai", "unavailable");
                return;
            }
            String action = call.getString("action", "toggle");
            action = action == null ? "toggle" : action.trim().toLowerCase();
            int keyCode;
            switch (action) {
                case "play":
                    keyCode = KeyEvent.KEYCODE_MEDIA_PLAY;
                    break;
                case "pause":
                    keyCode = KeyEvent.KEYCODE_MEDIA_PAUSE;
                    break;
                case "next":
                case "next_track":
                    keyCode = KeyEvent.KEYCODE_MEDIA_NEXT;
                    break;
                case "previous":
                case "prev":
                case "previous_track":
                    keyCode = KeyEvent.KEYCODE_MEDIA_PREVIOUS;
                    break;
                default:
                    keyCode = am.isMusicActive() ? KeyEvent.KEYCODE_MEDIA_PAUSE : KeyEvent.KEYCODE_MEDIA_PLAY;
                    action = "toggle";
                    break;
            }
            long now = SystemClock.uptimeMillis();
            am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0));
            am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, keyCode, 0));
            JSObject res = new JSObject();
            res.put("action", action);
            res.put("ok", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Media control nahi chala", "failed", e);
        }
    }

    @PluginMethod
    public void vibrate(PluginCall call) {
        try {
            Context ctx = getContext().getApplicationContext();
            Integer raw = call.getInt("ms");
            int ms = raw == null ? 120 : raw;
            ms = Math.max(10, Math.min(2000, ms));
            Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= 31) {
                VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm == null ? null : vm.getDefaultVibrator();
            } else {
                vibrator = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) {
                call.reject("Is device me vibrator nahi hai", "unavailable");
                return;
            }
            vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
            JSObject res = new JSObject();
            res.put("ms", ms);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Vibrate nahi ho paya", "failed", e);
        }
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        try {
            String raw = call.getString("name", "");
            String name = raw == null ? "" : raw.trim().toLowerCase();
            if (name.isEmpty()) {
                call.reject("App ka naam do (jaise youtube, whatsapp, settings)", "bad_request");
                return;
            }
            String[] candidates;
            if (APP_ALIASES.containsKey(name)) {
                candidates = APP_ALIASES.get(name);
            } else if (name.matches("[a-z0-9_]+(\\.[a-z0-9_]+)+")) {
                candidates = new String[] { name };
            } else {
                call.reject("Ye app is build me supported nahi hai: " + name, "app_not_found");
                return;
            }
            Context ctx = getContext().getApplicationContext();
            Intent launch = null;
            for (String pkg : candidates) {
                launch = ctx.getPackageManager().getLaunchIntentForPackage(pkg);
                if (launch != null) break;
            }
            if (launch == null) {
                call.reject("App install nahi hai ya open nahi ho sakta: " + name, "app_not_found");
                return;
            }
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(launch);
            JSObject res = new JSObject();
            res.put("opened", name);
            call.resolve(res);
        } catch (ActivityNotFoundException e) {
            call.reject("App open nahi ho paya", "app_not_found", e);
        } catch (Exception e) {
            call.reject("App open nahi ho paya", "failed", e);
        }
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        try {
            String raw = call.getString("url", "");
            String url = raw == null ? "" : raw.trim();
            String lower = url.toLowerCase();
            if (!(lower.startsWith("https://") || lower.startsWith("http://")) || url.length() < 9) {
                call.reject("Sirf http(s) URL khul sakta hai", "bad_request");
                return;
            }
            Context ctx = getContext().getApplicationContext();
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(view);
            JSObject res = new JSObject();
            res.put("url", url);
            call.resolve(res);
        } catch (ActivityNotFoundException e) {
            call.reject("Koi browser install nahi mila", "unavailable", e);
        } catch (Exception e) {
            call.reject("Link open nahi ho paya", "failed", e);
        }
    }

    @PluginMethod
    public void reminderAdd(PluginCall call) {
        try {
            Context ctx = getContext().getApplicationContext();
            String title = call.getString("title", "");
            title = title == null ? "" : title.trim();
            if (title.isEmpty()) {
                call.reject("Reminder ka title zaroori hai", "bad_request");
                return;
            }
            if (title.length() > 80) title = title.substring(0, 80);
            String body = call.getString("body", "");
            body = body == null ? "" : body.trim();
            if (body.length() > 160) body = body.substring(0, 160);
            Long triggerAt = call.getLong("triggerAt");
            if (triggerAt == null) {
                call.reject("Reminder ka time (triggerAt in epoch ms) do", "bad_request");
                return;
            }
            long now = System.currentTimeMillis();
            if (triggerAt < now - 1000) {
                call.reject("Ye time beet chuka hai — aage ka time do", "bad_time");
                return;
            }
            if (triggerAt > now + MAX_REMINDER_AHEAD_MS) {
                call.reject("Reminder 30 din se zyada aage nahi rakh sakte", "bad_time");
                return;
            }
            String id = call.getString("id", "");
            if (id == null || id.trim().isEmpty()) id = "rem-" + now;
            id = id.trim();

            JSONArray items = VaniReminderReceiver.readAll(ctx);
            JSONArray next = new JSONArray();
            for (int i = 0; i < items.length(); i++) {
                JSONObject o = items.optJSONObject(i);
                if (o != null && !id.equals(o.optString("id"))) next.put(o);
            }
            if (next.length() >= MAX_REMINDERS) {
                call.reject("Reminder list full hai (max " + MAX_REMINDERS + ") — kuch cancel karo", "limit");
                return;
            }
            JSONObject reminder = new JSONObject();
            reminder.put("id", id);
            reminder.put("title", title);
            reminder.put("body", body);
            reminder.put("triggerAt", triggerAt.longValue());
            next.put(reminder);
            VaniReminderReceiver.writeAll(ctx, next);
            scheduleReminder(ctx, id, triggerAt.longValue());
            JSObject res = new JSObject();
            res.put("reminder", reminder);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Reminder save nahi hua", "failed", e);
        }
    }

    @PluginMethod
    public void reminderList(PluginCall call) {
        try {
            JSONArray items = VaniReminderReceiver.readAll(getContext().getApplicationContext());
            JSObject res = new JSObject();
            res.put("reminders", items);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Reminders load nahi hue", "failed", e);
        }
    }

    @PluginMethod
    public void reminderCancel(PluginCall call) {
        try {
            String id = call.getString("id", "");
            if (id == null || id.trim().isEmpty()) {
                call.reject("Reminder id do", "bad_request");
                return;
            }
            Context ctx = getContext().getApplicationContext();
            JSONArray items = VaniReminderReceiver.readAll(ctx);
            JSONArray next = new JSONArray();
            boolean removed = false;
            for (int i = 0; i < items.length(); i++) {
                JSONObject o = items.optJSONObject(i);
                if (o == null) continue;
                if (id.equals(o.optString("id"))) removed = true;
                else next.put(o);
            }
            VaniReminderReceiver.writeAll(ctx, next);
            cancelAlarm(ctx, id);
            JSObject res = new JSObject();
            res.put("cancelled", removed);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Reminder cancel nahi hua", "failed", e);
        }
    }

    @PluginMethod
    public void reminderCancelAll(PluginCall call) {
        try {
            Context ctx = getContext().getApplicationContext();
            JSONArray items = VaniReminderReceiver.readAll(ctx);
            for (int i = 0; i < items.length(); i++) {
                JSONObject o = items.optJSONObject(i);
                if (o != null) cancelAlarm(ctx, o.optString("id"));
            }
            VaniReminderReceiver.writeAll(ctx, new JSONArray());
            JSObject res = new JSObject();
            res.put("cancelled", items.length());
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Reminders cancel nahi hue", "failed", e);
        }
    }

    private static void scheduleReminder(Context ctx, String id, long triggerAt) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = reminderIntent(ctx, id);
        // setAndAllowWhileIdle needs no exact-alarm special access and still fires in Doze.
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
    }

    private static void cancelAlarm(Context ctx, String id) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = reminderIntent(ctx, id);
        am.cancel(pi);
        pi.cancel();
    }

    private static PendingIntent reminderIntent(Context ctx, String id) {
        Intent intent = new Intent(ctx, VaniReminderReceiver.class);
        intent.setAction(VaniReminderReceiver.ACTION_FIRE);
        intent.putExtra("id", id);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(ctx, id.hashCode(), intent, flags);
    }
}
