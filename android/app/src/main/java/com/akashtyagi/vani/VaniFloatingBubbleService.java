package com.akashtyagi.vani;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * Draggable system overlay floating assistant bubble / top camera-cutout island.
 * Adapted from MIT-licensed Maya-ai-automation-android (FloatingBubbleService.kt).
 *
 * Requires explicit SYSTEM_ALERT_WINDOW grant (Settings.canDrawOverlays).
 * Never launches silently; always shows a persistent notification with a "Band karo" action.
 */
public class VaniFloatingBubbleService extends Service {
    public static final String CHANNEL_ID = "vani_floating_bubble";
    public static final int NOTIF_ID = 4702;
    public static final String ACTION_START = "com.akashtyagi.vani.action.START_BUBBLE";
    public static final String ACTION_STOP = "com.akashtyagi.vani.action.STOP_BUBBLE";
    public static final String EXTRA_STYLE = "style"; // "orb" | "island"

    private static volatile boolean running = false;
    private static volatile String activeStyle = "island";

    private WindowManager windowManager;
    private View floatingView;
    private WindowManager.LayoutParams layoutParams;

    private int initialX = 0;
    private int initialY = 0;
    private float initialTouchX = 0f;
    private float initialTouchY = 0f;

    public static boolean isRunning() {
        return running;
    }

    public static String getActiveStyle() {
        return activeStyle;
    }

    public static void startBubble(Context ctx, String style) {
        Intent i = new Intent(ctx, VaniFloatingBubbleService.class);
        i.setAction(ACTION_START);
        i.putExtra(EXTRA_STYLE, "orb".equals(style) ? "orb" : "island");
        ContextCompat.startForegroundService(ctx, i);
    }

    public static void stopBubble(Context ctx) {
        Intent i = new Intent(ctx, VaniFloatingBubbleService.class);
        i.setAction(ACTION_STOP);
        ctx.stopService(i);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannel();
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            removeBubble();
            running = false;
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        String style = intent != null ? intent.getStringExtra(EXTRA_STYLE) : "island";
        activeStyle = "orb".equals(style) ? "orb" : "island";

        Notification notif = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIF_ID, notif);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            running = false;
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        showBubble(activeStyle);
        running = true;
        return START_STICKY;
    }

    @Override
    public void onTimeout(int startId, int fgsType) {
        removeBubble();
        running = false;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf(startId);
    }

    @Override
    public void onDestroy() {
        removeBubble();
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
        ));
    }

    private void removeBubble() {
        if (floatingView != null && windowManager != null) {
            try {
                windowManager.removeView(floatingView);
            } catch (Exception ignored) {}
            floatingView = null;
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private void showBubble(String style) {
        removeBubble();
        if (windowManager == null) return;

        int overlayType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        View view;
        int startGravity;
        int startX;
        int startY;

        if ("orb".equals(style)) {
            TextView tv = new TextView(this);
            int size = dp(56);
            GradientDrawable bg = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[] { Color.parseColor("#9C27B0"), Color.parseColor("#2196F3") }
            );
            bg.setShape(GradientDrawable.OVAL);
            bg.setStroke(dp(2), Color.parseColor("#00BCD4"));
            tv.setBackground(bg);
            tv.setText("V");
            tv.setTextColor(Color.WHITE);
            tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
            tv.setTypeface(Typeface.DEFAULT_BOLD);
            tv.setGravity(Gravity.CENTER);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                tv.setElevation(dp(8));
            }
            view = tv;
            layoutParams = new WindowManager.LayoutParams(
                size, size, overlayType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT
            );
            startGravity = Gravity.TOP | Gravity.START;
            startX = dp(18);
            startY = dp(180);
        } else {
            LinearLayout pill = new LinearLayout(this);
            pill.setOrientation(LinearLayout.HORIZONTAL);
            pill.setGravity(Gravity.CENTER_VERTICAL);
            pill.setPadding(dp(12), dp(7), dp(14), dp(7));
            GradientDrawable bg = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[] { Color.parseColor("#E60A0A0F"), Color.parseColor("#E61A1A2E") }
            );
            bg.setCornerRadius(dp(999));
            bg.setStroke(dp(1), Color.parseColor("#9C27B0"));
            pill.setBackground(bg);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                pill.setElevation(dp(10));
            }

            View dot = new View(this);
            GradientDrawable dotBg = new GradientDrawable();
            dotBg.setShape(GradientDrawable.OVAL);
            dotBg.setColor(Color.parseColor("#00BCD4"));
            dot.setBackground(dotBg);
            LinearLayout.LayoutParams dotLp = new LinearLayout.LayoutParams(dp(9), dp(9));
            dotLp.setMarginEnd(dp(8));
            pill.addView(dot, dotLp);

            TextView label = new TextView(this);
            label.setText("Vani · Ready");
            label.setTextColor(Color.WHITE);
            label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            label.setTypeface(Typeface.DEFAULT_BOLD);
            pill.addView(label);

            view = pill;
            layoutParams = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                overlayType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT
            );
            startGravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            startX = 0;
            startY = dp(12);
        }

        layoutParams.gravity = startGravity;
        layoutParams.x = startX;
        layoutParams.y = startY;
        floatingView = view;

        view.setOnTouchListener((v, event) -> {
            switch (event.getAction()) {
                case MotionEvent.ACTION_DOWN:
                    initialX = layoutParams.x;
                    initialY = layoutParams.y;
                    initialTouchX = event.getRawX();
                    initialTouchY = event.getRawY();
                    return true;
                case MotionEvent.ACTION_MOVE:
                    layoutParams.x = initialX + (int) (event.getRawX() - initialTouchX);
                    layoutParams.y = initialY + (int) (event.getRawY() - initialTouchY);
                    try {
                        windowManager.updateViewLayout(floatingView, layoutParams);
                    } catch (Exception ignored) {}
                    return true;
                case MotionEvent.ACTION_UP:
                    if (Math.abs(event.getRawX() - initialTouchX) < 12 && Math.abs(event.getRawY() - initialTouchY) < 12) {
                        openVani();
                    }
                    return true;
                default:
                    return false;
            }
        });

        try {
            windowManager.addView(floatingView, layoutParams);
        } catch (Exception ignored) {
            floatingView = null;
            running = false;
        }
    }

    private void openVani() {
        Intent open = new Intent(this, MainActivity.class);
        open.setAction("com.akashtyagi.vani.action.OPEN_VOICE");
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        try {
            startActivity(open);
        } catch (Exception ignored) {}
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Vani Floating Bubble",
                NotificationManager.IMPORTANCE_LOW
            );
            ch.setDescription("Shows while Vani floating bubble or island overlay is active.");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(
            this, 10, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Intent stop = new Intent(this, VaniFloatingBubbleService.class);
        stop.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(
            this, 11, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Vani floating bubble active")
            .setContentText("Tap bubble to open Vani, or Band karo to hide.")
            .setOngoing(true)
            .setContentIntent(openPi)
            .addAction(0, "Band karo", stopPi)
            .build();
    }
}
