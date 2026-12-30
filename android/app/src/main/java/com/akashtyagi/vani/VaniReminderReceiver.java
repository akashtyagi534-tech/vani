package com.akashtyagi.vani;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Fires Vani local reminders scheduled by VaniToolsPlugin. The reminder is removed from the
 * SharedPreferences list and posted as a notification when notification permission allows it.
 */
public class VaniReminderReceiver extends BroadcastReceiver {

    public static final String ACTION_FIRE = "com.akashtyagi.vani.action.FIRE_REMINDER";
    public static final String CHANNEL_ID = "vani_reminders";
    private static final String PREFS = "vani_tools_reminders";
    private static final String KEY = "items";

    public static JSONArray readAll(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY, "[]");
        try {
            JSONArray parsed = new JSONArray(raw == null ? "[]" : raw);
            return parsed == null ? new JSONArray() : parsed;
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static void writeAll(Context ctx, JSONArray items) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY, items == null ? "[]" : items.toString()).apply();
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String id = intent.getStringExtra("id");
        if (id == null || id.trim().isEmpty()) return;

        String title = "Vani reminder";
        String body = "";
        try {
            JSONArray items = readAll(context);
            JSONArray remaining = new JSONArray();
            for (int i = 0; i < items.length(); i++) {
                JSONObject o = items.optJSONObject(i);
                if (o == null) continue;
                if (id.equals(o.optString("id"))) {
                    String t = o.optString("title", "");
                    if (!t.trim().isEmpty()) title = t;
                    body = o.optString("body", "");
                } else {
                    remaining.put(o);
                }
            }
            writeAll(context, remaining);
        } catch (Exception ignored) {
            // still try to notify with the fallback title
        }

        VaniSystemEventsReceiver.recordExternalEvent(
            context,
            "reminder_fired",
            title,
            body.isEmpty() ? ("Reminder: " + title) : (title + " — " + body)
        );

        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Vani reminders",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Reminders set through Vani");
            nm.createNotificationChannel(channel);

            if (Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                return;
            }

            Intent open = new Intent(context, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
            PendingIntent contentIntent = PendingIntent.getActivity(context, id.hashCode(), open, piFlags);

            Notification.Builder builder = new Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body.isEmpty() ? title : body))
                .setAutoCancel(true)
                .setContentIntent(contentIntent)
                .setCategory(Notification.CATEGORY_REMINDER);
            nm.notify(id.hashCode(), builder.build());
        } catch (Exception ignored) {
            // Notification failures must never crash the receiver.
        }
    }
}
