package com.akashtyagi.vani;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.KeyEvent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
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
        APP_ALIASES.put("calculator", new String[] { "com.google.android.calculator", "com.android.calculator2" });
        APP_ALIASES.put("contacts", new String[] { "com.google.android.contacts", "com.android.contacts" });
        APP_ALIASES.put("gallery", new String[] { "com.google.android.apps.photos", "com.sec.android.gallery3d" });
        APP_ALIASES.put("photos", new String[] { "com.google.android.apps.photos" });
        APP_ALIASES.put("youtube music", new String[] { "com.google.android.apps.youtube.music" });
        APP_ALIASES.put("yt music", new String[] { "com.google.android.apps.youtube.music" });
        APP_ALIASES.put("music", new String[] { "com.spotify.music", "com.google.android.apps.youtube.music" });
    }

    private static String batteryHealthName(int health) {
        switch (health) {
            case BatteryManager.BATTERY_HEALTH_GOOD: return "good";
            case BatteryManager.BATTERY_HEALTH_OVERHEAT: return "overheat";
            case BatteryManager.BATTERY_HEALTH_DEAD: return "dead";
            case BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE: return "over_voltage";
            case BatteryManager.BATTERY_HEALTH_COLD: return "cold";
            default: return "unknown";
        }
    }

    private static String batteryStatusName(int status) {
        switch (status) {
            case BatteryManager.BATTERY_STATUS_CHARGING: return "charging";
            case BatteryManager.BATTERY_STATUS_DISCHARGING: return "discharging";
            case BatteryManager.BATTERY_STATUS_FULL: return "full";
            case BatteryManager.BATTERY_STATUS_NOT_CHARGING: return "not_charging";
            default: return "unknown";
        }
    }

    private static String pluggedSourceName(int plugged) {
        if (plugged == BatteryManager.BATTERY_PLUGGED_AC) return "ac";
        if (plugged == BatteryManager.BATTERY_PLUGGED_USB) return "usb";
        if (plugged == BatteryManager.BATTERY_PLUGGED_WIRELESS) return "wireless";
        return "none";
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
                int tempTenths = batteryIntent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1000);
                if (tempTenths > -500) res.put("temperatureC", Math.round(tempTenths) / 10.0);
                int voltage = batteryIntent.getIntExtra(BatteryManager.EXTRA_VOLTAGE, -1);
                if (voltage > 0) res.put("voltageMv", voltage);
                res.put("health", batteryHealthName(batteryIntent.getIntExtra(BatteryManager.EXTRA_HEALTH, -1)));
                res.put("batteryStatus", batteryStatusName(status));
                res.put("pluggedSource", pluggedSourceName(plugged));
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
                res.put("isMusicActive", am.isMusicActive());
                int aMax = Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_ALARM));
                res.put("alarmVolumePercent", Math.round(am.getStreamVolume(AudioManager.STREAM_ALARM) * 100f / aMax));
                int rMax = Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_RING));
                res.put("ringVolumePercent", Math.round(am.getStreamVolume(AudioManager.STREAM_RING) * 100f / rMax));
            }
        } catch (Exception ignored) {
            // leave optional audio fields out
        }

        try {
            StatFs stat = new StatFs(Environment.getDataDirectory().getPath());
            long totalMb = stat.getTotalBytes() / (1024L * 1024L);
            long freeMb = stat.getAvailableBytes() / (1024L * 1024L);
            res.put("storageTotalMb", totalMb);
            res.put("storageFreeMb", freeMb);
        } catch (Exception ignored) {
        }

        try {
            int rawBr = Settings.System.getInt(ctx.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, -1);
            if (rawBr >= 0) res.put("brightness", Math.round(Math.max(0, Math.min(255, rawBr)) * 100f / 255f));
            res.put("canWriteSettings", Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.System.canWrite(ctx));
        } catch (Exception ignored) {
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
            String streamName = call.getString("stream", "music");
            streamName = streamName == null ? "music" : streamName.trim().toLowerCase(Locale.ROOT);
            int streamType = AudioManager.STREAM_MUSIC;
            if ("alarm".equals(streamName)) streamType = AudioManager.STREAM_ALARM;
            else if ("ring".equals(streamName) || "ringer".equals(streamName)) streamType = AudioManager.STREAM_RING;
            else if ("notification".equals(streamName)) streamType = AudioManager.STREAM_NOTIFICATION;
            else streamName = "music";

            int max = Math.max(1, am.getStreamMaxVolume(streamType));
            int current = am.getStreamVolume(streamType);
            String action = call.getString("action", "");
            action = action == null ? "" : action.trim().toLowerCase(Locale.ROOT);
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
            am.setStreamVolume(streamType, target, 0);
            int now = am.getStreamVolume(streamType);
            JSObject res = new JSObject();
            res.put("level", now);
            res.put("max", max);
            res.put("percent", Math.round(now * 100f / max));
            res.put("stream", streamName);
            call.resolve(res);
        } catch (SecurityException e) {
            call.reject("Android ne volume change allow nahi kiya (DND access check karo)", "not_allowed", e);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Volume change nahi hua" : e.getMessage(), "failed", e);
        }
    }

    @PluginMethod
    public void setBrightness(PluginCall call) {
        try {
            Context ctx = getContext().getApplicationContext();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.System.canWrite(ctx)) {
                Intent panel = new Intent(Settings.ACTION_DISPLAY_SETTINGS);
                panel.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try { ctx.startActivity(panel); } catch (Exception ignored) {}
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("needsPermission", true);
                res.put("opened", "display");
                call.resolve(res);
                return;
            }
            int currentRaw = Settings.System.getInt(ctx.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, 128);
            int currentPct = Math.round(Math.max(0, Math.min(255, currentRaw)) * 100f / 255f);
            String action = call.getString("action", "");
            action = action == null ? "" : action.trim().toLowerCase(Locale.ROOT);
            int targetPct;
            if ("up".equals(action)) targetPct = Math.min(100, currentPct + 20);
            else if ("down".equals(action)) targetPct = Math.max(5, currentPct - 20);
            else if ("max".equals(action)) targetPct = 100;
            else if ("min".equals(action) || "low".equals(action)) targetPct = 10;
            else {
                Integer level = call.getInt("level");
                if (level == null) {
                    call.reject("level (0-100) ya action (up/down/max/min) do", "bad_request");
                    return;
                }
                targetPct = Math.max(5, Math.min(100, level));
            }
            int rawTarget = Math.round(targetPct * 255f / 100f);
            Settings.System.putInt(ctx.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL);
            Settings.System.putInt(ctx.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, rawTarget);
            int actualRaw = Settings.System.getInt(ctx.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, rawTarget);
            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("brightness", Math.round(actualRaw * 100f / 255f));
            call.resolve(res);
        } catch (SecurityException e) {
            call.reject("Modify system settings permission off hai — Display Settings kholo", "not_allowed", e);
        } catch (Exception e) {
            call.reject("Brightness change nahi ho paya", "failed", e);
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
                case "resume":
                    keyCode = KeyEvent.KEYCODE_MEDIA_PLAY;
                    action = "play";
                    break;
                case "pause":
                    keyCode = KeyEvent.KEYCODE_MEDIA_PAUSE;
                    break;
                case "stop":
                    keyCode = KeyEvent.KEYCODE_MEDIA_STOP;
                    break;
                case "next":
                case "next_track":
                    keyCode = KeyEvent.KEYCODE_MEDIA_NEXT;
                    action = "next";
                    break;
                case "previous":
                case "prev":
                case "previous_track":
                    keyCode = KeyEvent.KEYCODE_MEDIA_PREVIOUS;
                    action = "previous";
                    break;
                case "seek_forward":
                case "forward":
                    keyCode = KeyEvent.KEYCODE_MEDIA_FAST_FORWARD;
                    action = "seek_forward";
                    break;
                case "seek_backward":
                case "rewind":
                case "backward":
                    keyCode = KeyEvent.KEYCODE_MEDIA_REWIND;
                    action = "seek_backward";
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
    public void openCamera(PluginCall call) {
        try {
            String facing = call.getString("facing", "back");
            String mode = call.getString("mode", "photo");
            boolean isVideo = "video".equalsIgnoreCase(mode);
            boolean isFront = "front".equalsIgnoreCase(facing) || "selfie".equalsIgnoreCase(facing);
            Intent intent = new Intent(isVideo ? MediaStore.INTENT_ACTION_VIDEO_CAMERA : MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA);
            if (isFront) {
                intent.putExtra("android.intent.extras.CAMERA_FACING", 1);
                intent.putExtra("android.intent.extras.LENS_FACING_FRONT", 1);
                intent.putExtra("android.intent.extra.USE_FRONT_CAMERA", true);
            } else {
                intent.putExtra("android.intent.extras.CAMERA_FACING", 0);
                intent.putExtra("android.intent.extra.USE_FRONT_CAMERA", false);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().getApplicationContext().startActivity(intent);
            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("facing", isFront ? "front" : "back");
            res.put("mode", isVideo ? "video" : "photo");
            call.resolve(res);
        } catch (ActivityNotFoundException e) {
            try {
                Intent fallback = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().getApplicationContext().startActivity(fallback);
                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("facing", "default");
                res.put("mode", "photo");
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Camera app nahi mila", "unavailable", ex);
            }
        } catch (Exception e) {
            call.reject("Camera open nahi hua", "failed", e);
        }
    }

    @PluginMethod
    public void copyToClipboard(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("Copy karne ke liye text do", "bad_request");
            return;
        }
        try {
            ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) {
                call.reject("Clipboard service unavailable", "unavailable");
                return;
            }
            cm.setPrimaryClip(ClipData.newPlainText("Vani", text.trim()));
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Copy nahi ho paya", "failed", e);
        }
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        try {
            String raw = call.getString("name", "");
            String name = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
            if (name.isEmpty()) {
                call.reject("App ka naam do (jaise youtube, whatsapp, settings)", "bad_request");
                return;
            }
            Context ctx = getContext().getApplicationContext();

            // Standard category / action intents for built-in Android apps (works without Accessibility).
            Intent categoryIntent = null;
            if ("downloads".equals(name) || "download".equals(name)) {
                categoryIntent = new Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS);
            } else if ("files".equals(name) || "file manager".equals(name)) {
                categoryIntent = new Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS);
            } else if ("gallery".equals(name) || "photos".equals(name)) {
                categoryIntent = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_GALLERY);
            } else if ("calculator".equals(name) || "calc".equals(name)) {
                categoryIntent = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_CALCULATOR);
            } else if ("contacts".equals(name)) {
                categoryIntent = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_CONTACTS);
            } else if ("calendar".equals(name)) {
                categoryIntent = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_CALENDAR);
            } else if ("music".equals(name)) {
                categoryIntent = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_MUSIC);
            } else if ("browser".equals(name)) {
                categoryIntent = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_BROWSER);
            }

            if (categoryIntent != null) {
                categoryIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    ctx.startActivity(categoryIntent);
                    JSObject res = new JSObject();
                    res.put("opened", name);
                    call.resolve(res);
                    return;
                } catch (Exception ignored) {
                    // fall through to explicit package / label lookup
                }
            }

            String[] candidates = null;
            if (APP_ALIASES.containsKey(name)) {
                candidates = APP_ALIASES.get(name);
            } else if (name.matches("[a-z0-9_]+(\\.[a-z0-9_]+)+")) {
                candidates = new String[] { name };
            }
            Intent launch = null;
            if (candidates != null) {
                for (String pkg : candidates) {
                    launch = ctx.getPackageManager().getLaunchIntentForPackage(pkg);
                    if (launch != null) break;
                }
            }
            // Fallback: match visible launcher app labels dynamically (no Accessibility needed).
            if (launch == null) {
                PackageManager pm = ctx.getPackageManager();
                Intent main = new Intent(Intent.ACTION_MAIN, null);
                main.addCategory(Intent.CATEGORY_LAUNCHER);
                List<ResolveInfo> apps = pm.queryIntentActivities(main, 0);
                ResolveInfo partial = null;
                for (ResolveInfo ri : apps) {
                    String label = ri.loadLabel(pm).toString().toLowerCase(Locale.ROOT);
                    if (label.equals(name)) {
                        launch = pm.getLaunchIntentForPackage(ri.activityInfo.packageName);
                        break;
                    } else if (partial == null && label.contains(name)) {
                        partial = ri;
                    }
                }
                if (launch == null && partial != null) {
                    launch = pm.getLaunchIntentForPackage(partial.activityInfo.packageName);
                }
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
