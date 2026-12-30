package com.akashtyagi.vani;

import android.Manifest;
import android.app.WallpaperManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.nfc.NfcAdapter;
import android.os.Build;
import android.os.PowerManager;
import android.provider.AlarmClock;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;
import org.json.JSONObject;

/**
 * Native Android integration bridge for Vani.
 * Exposes real OS permission status, settings deep links, AccessibilityService macro actions,
 * NotificationListenerService buffer, MediaSession now-playing, ForegroundService controls,
 * torch, alarm/timer, share, app list, and lifecycle-safe VaniSystemEventsReceiver bridge.
 */
@CapacitorPlugin(name = "VaniAutomation")
public class VaniAutomationPlugin extends Plugin {
    private static volatile Ringtone activeFinderRing;
    private VaniSystemEventsReceiver dynamicEventsReceiver;

    @Override
    public void load() {
        super.load();
        Context ctx = getContext();
        if (ctx == null) return;
        VaniSystemEventsReceiver.setEventListener(payload -> {
            try {
                notifyListeners("systemEvent", new JSObject(payload.toString()));
            } catch (Exception ignored) {
            }
        });
        try {
            dynamicEventsReceiver = new VaniSystemEventsReceiver();
            ContextCompat.registerReceiver(
                ctx.getApplicationContext(),
                dynamicEventsReceiver,
                VaniSystemEventsReceiver.buildDynamicFilter(ctx),
                ContextCompat.RECEIVER_NOT_EXPORTED
            );
        } catch (Exception ignored) {
            dynamicEventsReceiver = null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        VaniSystemEventsReceiver.setEventListener(null);
        if (dynamicEventsReceiver != null && getContext() != null) {
            try {
                getContext().getApplicationContext().unregisterReceiver(dynamicEventsReceiver);
            } catch (Exception ignored) {
            }
            dynamicEventsReceiver = null;
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        Context ctx = getContext();
        JSObject out = new JSObject();
        out.put("mic", granted(ctx, Manifest.permission.RECORD_AUDIO));
        out.put("camera", granted(ctx, Manifest.permission.CAMERA));
        out.put("notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
        out.put("accessibility", VaniAccessibilityService.isRunning());
        out.put("notificationListener", VaniNotificationListener.isRunning());
        out.put("foregroundService", VaniForegroundService.isRunning());
        out.put("paymentGuard", VaniAccessibilityService.isPaymentGuardEnabled());
        out.put("assistantActive", VaniVoiceInteractionService.isActive());
        boolean overlay = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx);
        out.put("overlay", overlay);
        boolean batteryOk = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            batteryOk = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        }
        out.put("batteryUnrestricted", batteryOk);
        out.put("torchAvailable", findTorchCameraId(ctx) != null);
        SharedPreferences prefs = ctx.getSharedPreferences(VaniForegroundService.PREFS_NAME, Context.MODE_PRIVATE);
        out.put("autoStartOnBoot", prefs.getBoolean(VaniForegroundService.KEY_AUTO_BOOT, false));
        call.resolve(out);
    }

    private boolean granted(Context ctx, String perm) {
        return ContextCompat.checkSelfPermission(ctx, perm) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void openSystemSettings(PluginCall call) {
        String target = call.getString("target", "app");
        Context ctx = getContext();
        Intent intent;
        switch (target) {
            case "accessibility":
                intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
                break;
            case "notifications":
                intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
                break;
            case "overlay":
                intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + ctx.getPackageName()));
                break;
            case "battery":
                intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.getPackageName()));
                break;
            case "assistant":
                intent = new Intent(Settings.ACTION_VOICE_INPUT_SETTINGS);
                break;
            case "app_notifications":
                intent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName())
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.getPackageName()));
                break;
            default:
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.getPackageName()));
                break;
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(intent);
            JSObject out = new JSObject();
            out.put("opened", target);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Could not open Android settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setPaymentGuard(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        VaniAccessibilityService.setPaymentGuardEnabled(enabled);
        JSObject out = new JSObject();
        out.put("enabled", enabled);
        call.resolve(out);
    }

    @PluginMethod
    public void setAutoStartOnBoot(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        SharedPreferences prefs = getContext().getSharedPreferences(VaniForegroundService.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(VaniForegroundService.KEY_AUTO_BOOT, enabled).apply();
        JSObject out = new JSObject();
        out.put("enabled", enabled);
        call.resolve(out);
    }

    @PluginMethod
    public void startForegroundVoice(PluginCall call) {
        try {
            VaniForegroundService.startService(getContext());
            JSObject out = new JSObject();
            out.put("running", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Foreground service start failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopForegroundVoice(PluginCall call) {
        VaniForegroundService.stopService(getContext());
        JSObject out = new JSObject();
        out.put("running", false);
        call.resolve(out);
    }

    @PluginMethod
    public void startFloatingBubble(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(ctx)) {
            call.reject("Display over other apps permission chahiye.", "overlay_denied");
            return;
        }
        String style = "orb".equals(call.getString("style", "island")) ? "orb" : "island";
        try {
            VaniFloatingBubbleService.startBubble(ctx, style);
            JSObject out = new JSObject();
            out.put("running", true);
            out.put("style", style);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Floating bubble start failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopFloatingBubble(PluginCall call) {
        VaniFloatingBubbleService.stopBubble(getContext());
        JSObject out = new JSObject();
        out.put("running", false);
        call.resolve(out);
    }

    @PluginMethod
    public void getFloatingBubbleStatus(PluginCall call) {
        Context ctx = getContext();
        boolean permitted = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx);
        JSObject out = new JSObject();
        out.put("running", VaniFloatingBubbleService.isRunning());
        out.put("style", VaniFloatingBubbleService.getActiveStyle());
        out.put("permitted", permitted);
        call.resolve(out);
    }

    @PluginMethod
    public void readScreenText(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service disabled — enable Vani in Android Settings -> Accessibility.");
            return;
        }
        JSObject out = new JSObject();
        out.put("text", svc.readScreenText());
        call.resolve(out);
    }

    @PluginMethod
    public void tapScreenText(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service disabled.");
            return;
        }
        String text = call.getString("text", "");
        boolean ok = svc.tapByText(text);
        JSObject out = new JSObject();
        out.put("ok", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void typeScreenText(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service disabled.");
            return;
        }
        String text = call.getString("text", "");
        boolean ok = svc.typeText(text);
        JSObject out = new JSObject();
        out.put("ok", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void pressBack(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service disabled.");
            return;
        }
        JSObject out = new JSObject();
        out.put("ok", svc.goBack());
        call.resolve(out);
    }

    @PluginMethod
    public void pressHome(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service disabled.");
            return;
        }
        JSObject out = new JSObject();
        out.put("ok", svc.pressHome());
        call.resolve(out);
    }

    @PluginMethod
    public void openAppByLabel(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        String name = call.getString("name", "");
        boolean ok = svc != null && svc.openAppByName(name);
        JSObject out = new JSObject();
        out.put("ok", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void getNotifications(PluginCall call) {
        int limit = call.getInt("limit", 15);
        if (!VaniNotificationListener.isRunning()) {
            JSObject out = new JSObject();
            out.put("enabled", false);
            out.put("items", new JSArray());
            call.resolve(out);
            return;
        }
        JSObject out = new JSObject();
        out.put("enabled", true);
        try {
            out.put("items", new JSArray(VaniNotificationListener.getRecent(limit).toString()));
        } catch (Exception e) {
            out.put("items", new JSArray());
        }
        call.resolve(out);
    }

    @PluginMethod
    public void clearNotifications(PluginCall call) {
        VaniNotificationListener.clearBuffer();
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    @PluginMethod
    public void setTorch(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Context ctx = getContext();
        String camId = findTorchCameraId(ctx);
        if (camId == null) {
            call.reject("No flashlight camera found on this device.");
            return;
        }
        try {
            CameraManager cm = (CameraManager) ctx.getSystemService(Context.CAMERA_SERVICE);
            cm.setTorchMode(camId, enabled);
            JSObject out = new JSObject();
            out.put("enabled", enabled);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Torch toggle failed: " + e.getMessage());
        }
    }

    private String findTorchCameraId(Context ctx) {
        try {
            CameraManager cm = (CameraManager) ctx.getSystemService(Context.CAMERA_SERVICE);
            if (cm == null) return null;
            for (String id : cm.getCameraIdList()) {
                CameraCharacteristics ch = cm.getCameraCharacteristics(id);
                Boolean flash = ch.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                if (Boolean.TRUE.equals(flash)) return id;
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    @PluginMethod
    public void setAlarm(PluginCall call) {
        int hour = call.getInt("hour", 7);
        int minute = call.getInt("minute", 0);
        String message = call.getString("message", "Vani Alarm");
        Intent i = new Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_HOUR, Math.max(0, Math.min(23, hour)))
            .putExtra(AlarmClock.EXTRA_MINUTES, Math.max(0, Math.min(59, minute)))
            .putExtra(AlarmClock.EXTRA_MESSAGE, message)
            .putExtra(AlarmClock.EXTRA_SKIP_UI, false)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("No alarm app available: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setTimer(PluginCall call) {
        int seconds = Math.max(1, call.getInt("seconds", 60));
        String message = call.getString("message", "Vani Timer");
        Intent i = new Intent(AlarmClock.ACTION_SET_TIMER)
            .putExtra(AlarmClock.EXTRA_LENGTH, seconds)
            .putExtra(AlarmClock.EXTRA_MESSAGE, message)
            .putExtra(AlarmClock.EXTRA_SKIP_UI, false)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("No timer app available: " + e.getMessage());
        }
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text", "");
        String title = call.getString("title", "Share via Vani");
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        Intent chooser = Intent.createChooser(send, title);
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(chooser);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Share failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void listInstalledApps(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN, null);
        main.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> list = pm.queryIntentActivities(main, 0);
        JSArray arr = new JSArray();
        for (ResolveInfo ri : list) {
            JSObject obj = new JSObject();
            obj.put("label", ri.loadLabel(pm).toString());
            obj.put("pkg", ri.activityInfo.packageName);
            arr.put(obj);
        }
        JSObject out = new JSObject();
        out.put("apps", arr);
        call.resolve(out);
    }

    @PluginMethod
    public void scrollScreen(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service not enabled.");
            return;
        }
        String direction = call.getString("direction", "down");
        boolean ok = svc.scrollScreen(direction);
        JSObject out = new JSObject();
        out.put("ok", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void openRecents(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service not enabled.");
            return;
        }
        JSObject out = new JSObject();
        out.put("ok", svc.openRecents());
        call.resolve(out);
    }

    @PluginMethod
    public void openNotificationsShade(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service not enabled.");
            return;
        }
        JSObject out = new JSObject();
        out.put("ok", svc.openNotificationsShade());
        call.resolve(out);
    }

    @PluginMethod
    public void openQuickSettings(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service not enabled.");
            return;
        }
        JSObject out = new JSObject();
        out.put("ok", svc.openQuickSettings());
        call.resolve(out);
    }

    @PluginMethod
    public void takeScreenshot(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service not enabled.");
            return;
        }
        boolean ok = svc.takeScreenshot();
        JSObject out = new JSObject();
        out.put("ok", ok);
        if (!ok && Build.VERSION.SDK_INT < 30) {
            out.put("reason", "Screenshot action requires Android 11 (API 30) or higher.");
        }
        call.resolve(out);
    }

    @PluginMethod
    public void listVisibleActions(PluginCall call) {
        VaniAccessibilityService svc = VaniAccessibilityService.getInstance();
        if (svc == null) {
            call.reject("Accessibility service not enabled.");
            return;
        }
        JSObject out = new JSObject();
        try {
            out.put("actions", new JSArray(svc.listVisibleActions().toString()));
        } catch (Exception e) {
            out.put("actions", new JSArray());
        }
        call.resolve(out);
    }

    @PluginMethod
    public void stopAutomation(PluginCall call) {
        VaniAccessibilityService.stopAutomation();
        JSObject out = new JSObject();
        out.put("stopped", true);
        call.resolve(out);
    }

    @PluginMethod
    public void getNowPlaying(PluginCall call) {
        try {
            JSObject out = new JSObject(VaniNotificationListener.getNowPlaying(getContext()).toString());
            call.resolve(out);
        } catch (Exception e) {
            JSObject out = new JSObject();
            out.put("available", false);
            out.put("playing", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void getSystemEventPrefs(PluginCall call) {
        try {
            call.resolve(new JSObject(VaniSystemEventsReceiver.getPrefsJson(getContext()).toString()));
        } catch (Exception e) {
            call.reject("Could not read event prefs: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setSystemEventPrefs(PluginCall call) {
        try {
            VaniSystemEventsReceiver.updatePrefs(getContext(), new JSONObject(call.getData().toString()));
            call.resolve(new JSObject(VaniSystemEventsReceiver.getPrefsJson(getContext()).toString()));
        } catch (Exception e) {
            call.reject("Could not save event prefs: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getSystemEventHistory(PluginCall call) {
        JSObject out = new JSObject();
        try {
            out.put("items", new JSArray(VaniSystemEventsReceiver.getHistory(getContext()).toString()));
        } catch (Exception e) {
            out.put("items", new JSArray());
        }
        call.resolve(out);
    }

    @PluginMethod
    public void clearSystemEventHistory(PluginCall call) {
        VaniSystemEventsReceiver.clearHistory(getContext());
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    @PluginMethod
    public void replyNotification(PluginCall call) {
        String key = call.getString("key", "");
        String text = call.getString("text", "");
        if (!VaniNotificationListener.isRunning()) {
            call.reject("Notification listener permission not enabled.");
            return;
        }
        boolean ok = VaniNotificationListener.replyToNotification(key, text);
        JSObject out = new JSObject();
        out.put("ok", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void dialPhone(PluginCall call) {
        String raw = call.getString("number", "");
        String clean = raw == null ? "" : raw.replaceAll("[^0-9+#*]", "");
        if (clean.isEmpty()) {
            call.reject("Phone number missing.");
            return;
        }
        Intent i = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(clean)));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
            JSObject out = new JSObject();
            out.put("ok", true);
            out.put("number", clean);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Dialer unavailable: " + e.getMessage());
        }
    }

    @PluginMethod
    public void composeSms(PluginCall call) {
        String raw = call.getString("number", "");
        String body = call.getString("body", "");
        String clean = raw == null ? "" : raw.replaceAll("[^0-9+#*]", "");
        if (clean.isEmpty()) {
            call.reject("Phone number missing.");
            return;
        }
        Intent i = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(clean)));
        i.putExtra("sms_body", body == null ? "" : body);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("SMS app unavailable: " + e.getMessage());
        }
    }

    @PluginMethod
    public void composeEmail(PluginCall call) {
        String to = call.getString("to", "");
        String subject = call.getString("subject", "");
        String body = call.getString("body", "");
        if (to == null || to.trim().isEmpty()) {
            call.reject("Email address missing.");
            return;
        }
        Intent i = new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:" + Uri.encode(to.trim())));
        i.putExtra(Intent.EXTRA_SUBJECT, subject == null ? "" : subject);
        i.putExtra(Intent.EXTRA_TEXT, body == null ? "" : body);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Email app unavailable: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openDeviceSetting(PluginCall call) {
        String target = call.getString("target", "");
        String action;
        switch (target == null ? "" : target.toLowerCase()) {
            case "wifi": action = Settings.ACTION_WIFI_SETTINGS; break;
            case "wifi_panel":
                action = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q
                    ? Settings.Panel.ACTION_WIFI
                    : Settings.ACTION_WIFI_SETTINGS;
                break;
            case "volume_panel":
                action = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q
                    ? Settings.Panel.ACTION_VOLUME
                    : Settings.ACTION_SOUND_SETTINGS;
                break;
            case "bluetooth": action = Settings.ACTION_BLUETOOTH_SETTINGS; break;
            case "nfc": action = Settings.ACTION_NFC_SETTINGS; break;
            case "dnd": action = Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS; break;
            case "sound": action = Settings.ACTION_SOUND_SETTINGS; break;
            case "display":
            case "brightness": action = Settings.ACTION_DISPLAY_SETTINGS; break;
            case "date": action = Settings.ACTION_DATE_SETTINGS; break;
            case "battery": action = Settings.ACTION_BATTERY_SAVER_SETTINGS; break;
            case "apps": action = Settings.ACTION_APPLICATION_SETTINGS; break;
            case "location": action = Settings.ACTION_LOCATION_SOURCE_SETTINGS; break;
            case "privacy": action = Settings.ACTION_PRIVACY_SETTINGS; break;
            case "security": action = Settings.ACTION_SECURITY_SETTINGS; break;
            case "storage": action = Settings.ACTION_INTERNAL_STORAGE_SETTINGS; break;
            case "app_permissions":
                Intent appInfo = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
                appInfo.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    getContext().startActivity(appInfo);
                    JSObject okOut = new JSObject();
                    okOut.put("opened", "app_permissions");
                    call.resolve(okOut);
                } catch (Exception e) {
                    call.reject("Could not open app permissions: " + e.getMessage());
                }
                return;
            case "write_settings":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Intent ws = new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
                    ws.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    try {
                        getContext().startActivity(ws);
                        JSObject okOut = new JSObject();
                        okOut.put("opened", "write_settings");
                        call.resolve(okOut);
                    } catch (Exception e) {
                        call.reject("Could not open write settings: " + e.getMessage());
                    }
                    return;
                }
                action = Settings.ACTION_DISPLAY_SETTINGS;
                break;
            case "downloads":
                Intent dl = new Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS);
                dl.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    getContext().startActivity(dl);
                    JSObject okOut = new JSObject();
                    okOut.put("opened", "downloads");
                    call.resolve(okOut);
                } catch (Exception e) {
                    call.reject("Downloads app unavailable: " + e.getMessage());
                }
                return;
            case "accessibility": action = Settings.ACTION_ACCESSIBILITY_SETTINGS; break;
            case "notifications": action = Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS; break;
            default: action = Settings.ACTION_SETTINGS; break;
        }
        Intent i = new Intent(action);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
            JSObject out = new JSObject();
            out.put("opened", target == null || target.isEmpty() ? "settings" : target);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Could not open setting: " + e.getMessage());
        }
    }

    @PluginMethod
    public void findMyPhone(PluginCall call) {
        boolean stop = Boolean.TRUE.equals(call.getBoolean("stop", false));
        JSObject out = new JSObject();
        if (stop) {
            Ringtone r = activeFinderRing;
            activeFinderRing = null;
            if (r != null) {
                try { r.stop(); } catch (Exception ignored) {}
            }
            out.put("ringing", false);
            call.resolve(out);
            return;
        }
        try {
            if (activeFinderRing != null && activeFinderRing.isPlaying()) {
                out.put("ringing", true);
                call.resolve(out);
                return;
            }
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            Ringtone r = RingtoneManager.getRingtone(getContext().getApplicationContext(), uri);
            if (r == null) {
                call.reject("No alarm ringtone available.");
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                r.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                r.setLooping(true);
            }
            r.play();
            activeFinderRing = r;
            out.put("ringing", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Find my phone ring failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getHardwareCapabilities(PluginCall call) {
        Context ctx = getContext();
        NfcAdapter nfc = NfcAdapter.getDefaultAdapter(ctx);
        PackageManager pm = ctx.getPackageManager();
        boolean nfcSupported = nfc != null;
        boolean nfcEnabled = nfc != null && nfc.isEnabled();
        boolean hceSupported = pm.hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION);
        boolean liveWallpaperSupported = pm.hasSystemFeature(PackageManager.FEATURE_LIVE_WALLPAPER);
        boolean termuxInstalled = false;
        try {
            pm.getPackageInfo("com.termux", 0);
            termuxInstalled = true;
        } catch (PackageManager.NameNotFoundException ignored) {}
        SharedPreferences sp = ctx.getSharedPreferences(VaniForegroundService.PREFS_NAME, Context.MODE_PRIVATE);
        android.app.ActivityManager am = (android.app.ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
        boolean isLowRam = am != null && am.isLowRamDevice();
        JSObject out = new JSObject();
        out.put("nfcSupported", nfcSupported);
        out.put("nfcEnabled", nfcEnabled);
        out.put("hceSupported", hceSupported);
        out.put("nfcCardEnabled", sp.getBoolean(VaniHceService.KEY_NFC_ENABLED, false));
        out.put("nfcCardPayload", sp.getString(VaniHceService.KEY_NFC_PAYLOAD, ""));
        out.put("liveWallpaperSupported", liveWallpaperSupported);
        out.put("termuxInstalled", termuxInstalled);
        out.put("sdkInt", Build.VERSION.SDK_INT);
        out.put("android15Plus", Build.VERSION.SDK_INT >= 35);
        out.put("android16Plus", Build.VERSION.SDK_INT >= 36);
        out.put("hasBluetooth", pm.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH));
        out.put("hasMic", pm.hasSystemFeature(PackageManager.FEATURE_MICROPHONE));
        out.put("hasCamera", pm.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY));
        out.put("hasFlash", pm.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH));
        out.put("isLowRamDevice", isLowRam);
        call.resolve(out);
    }

    @PluginMethod
    public void openLiveWallpaperPicker(PluginCall call) {
        Intent i = new Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER);
        i.putExtra(
            WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT,
            new ComponentName(getContext(), VaniWallpaperService.class)
        );
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Live wallpaper picker unavailable: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setNfcCardPayload(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        String text = call.getString("text", "");
        String clean = text == null ? "" : text.trim();
        if (clean.length() > 180) clean = clean.substring(0, 180);
        SharedPreferences sp = getContext().getSharedPreferences(VaniForegroundService.PREFS_NAME, Context.MODE_PRIVATE);
        sp.edit()
            .putBoolean(VaniHceService.KEY_NFC_ENABLED, enabled)
            .putString(VaniHceService.KEY_NFC_PAYLOAD, clean)
            .apply();
        JSObject out = new JSObject();
        out.put("enabled", enabled);
        out.put("text", clean);
        call.resolve(out);
    }
}
