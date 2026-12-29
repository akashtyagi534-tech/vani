package com.akashtyagi.vani;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Opt-in NotificationListenerService for Vani.
 * Keeps at most 40 recent notifications in memory only (never uploaded in the background).
 */
public class VaniNotificationListener extends NotificationListenerService {
    private static volatile boolean connected = false;
    private static final int MAX_ITEMS = 40;
    private static final Deque<JSONObject> BUFFER = new ArrayDeque<>();

    public static boolean isRunning() {
        return connected;
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        connected = true;
    }

    @Override
    public void onListenerDisconnected() {
        connected = false;
        super.onListenerDisconnected();
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        if (getPackageName().equals(sbn.getPackageName())) return;
        Bundle extras = sbn.getNotification().extras;
        if (extras == null) return;
        CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
        String title = titleCs != null ? titleCs.toString().trim() : "";
        String text = textCs != null ? textCs.toString().trim() : "";
        if (title.isEmpty() && text.isEmpty()) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("key", sbn.getKey());
            obj.put("pkg", sbn.getPackageName());
            obj.put("title", title.length() > 120 ? title.substring(0, 120) : title);
            obj.put("text", text.length() > 300 ? text.substring(0, 300) : text);
            obj.put("ts", sbn.getPostTime());
            synchronized (BUFFER) {
                BUFFER.addFirst(obj);
                while (BUFFER.size() > MAX_ITEMS) BUFFER.removeLast();
            }
        } catch (Exception ignored) {
        }
    }

    public static JSONArray getRecent(int limit) {
        JSONArray arr = new JSONArray();
        int max = Math.max(1, Math.min(MAX_ITEMS, limit));
        synchronized (BUFFER) {
            List<JSONObject> copy = new ArrayList<>(BUFFER);
            for (int i = 0; i < Math.min(max, copy.size()); i++) {
                arr.put(copy.get(i));
            }
        }
        return arr;
    }

    public static void clearBuffer() {
        synchronized (BUFFER) {
            BUFFER.clear();
        }
    }
}
