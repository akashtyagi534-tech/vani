package com.akashtyagi.vani;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * User-controlled foreground service keeping Vani alive for voice sessions
 * when explicitly enabled by the user. Transparent persistent notification with Stop button.
 */
public class VaniForegroundService extends Service {
    public static final String CHANNEL_ID = "vani_voice_fg";
    public static final int NOTIF_ID = 4701;
    public static final String ACTION_START = "com.akashtyagi.vani.action.START_VOICE_FG";
    public static final String ACTION_STOP = "com.akashtyagi.vani.action.STOP_VOICE_FG";
    public static final String PREFS_NAME = "vani_native_prefs";
    public static final String KEY_AUTO_BOOT = "fg_auto_boot";

    private static volatile boolean running = false;

    public static boolean isRunning() {
        return running;
    }

    public static void startService(Context ctx) {
        Intent i = new Intent(ctx, VaniForegroundService.class);
        i.setAction(ACTION_START);
        ContextCompat.startForegroundService(ctx, i);
    }

    public static void stopService(Context ctx) {
        Intent i = new Intent(ctx, VaniForegroundService.class);
        ctx.stopService(i);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            running = false;
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        Notification notif = buildNotification();
        boolean hasMic = ContextCompat.checkSelfPermission(this, android.Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            int type = hasMic
                ? (ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE | ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
                : ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
            try {
                startForeground(NOTIF_ID, notif, type);
            } catch (Exception e) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            }
        } else {
            startForeground(NOTIF_ID, notif);
        }
        running = true;
        return START_STICKY;
    }

    @Override
    public void onTimeout(int startId, int fgsType) {
        // Android 15+ (API 35+) dataSync timeout safeguard: stop cleanly instead of throwing FGS timeout crash.
        running = false;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf(startId);
    }

    @Override
    public void onDestroy() {
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Vani Voice Service",
                NotificationManager.IMPORTANCE_LOW
            );
            ch.setDescription("Shows while Vani foreground voice mode is enabled.");
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(
            this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Intent resume = new Intent(this, MainActivity.class);
        resume.setAction("com.akashtyagi.vani.action.OPEN_VOICE");
        resume.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent resumePi = PendingIntent.getActivity(
            this, 2, resume, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Intent stop = new Intent(this, VaniForegroundService.class);
        stop.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(
            this, 1, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Vani")
            .setContentText("Background me ready hai — 'Chalu karo' tap karo ya 'Hey Vani' bolo.")
            .setOngoing(true)
            .setContentIntent(openPi)
            .addAction(0, "Chalu karo", resumePi)
            .addAction(0, "Band karo", stopPi)
            .build();
    }
}
