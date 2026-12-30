package com.akashtyagi.vani;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Opt-in NotificationListenerService for Vani.
 * Keeps at most 40 recent notifications in memory only (never uploaded in the background).
 * Extracts standard Android RemoteInput actions so users can explicitly reply to messages.
 */
public class VaniNotificationListener extends NotificationListenerService {
    private static volatile boolean connected = false;
    private static volatile VaniNotificationListener instance;
    private static final int MAX_ITEMS = 40;
    private static final Deque<JSONObject> BUFFER = new ArrayDeque<>();
    private static final Map<String, Notification.Action> REPLY_ACTIONS = new HashMap<>();

    public static boolean isRunning() {
        return connected;
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        connected = true;
        instance = this;
    }

    @Override
    public void onListenerDisconnected() {
        connected = false;
        if (instance == this) instance = null;
        super.onListenerDisconnected();
    }

    @Override
    public void onDestroy() {
        connected = false;
        if (instance == this) instance = null;
        super.onDestroy();
    }

    private static Notification.Action findReplyAction(Notification notif) {
        if (notif == null || notif.actions == null) return null;
        for (Notification.Action a : notif.actions) {
            if (a != null && a.getRemoteInputs() != null && a.getRemoteInputs().length > 0 && a.actionIntent != null) {
                return a;
            }
        }
        return null;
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
        Notification.Action replyAction = findReplyAction(sbn.getNotification());
        try {
            JSONObject obj = new JSONObject();
            obj.put("key", sbn.getKey());
            obj.put("pkg", sbn.getPackageName());
            obj.put("title", title.length() > 120 ? title.substring(0, 120) : title);
            obj.put("text", text.length() > 300 ? text.substring(0, 300) : text);
            obj.put("ts", sbn.getPostTime());
            obj.put("canReply", replyAction != null);
            synchronized (BUFFER) {
                BUFFER.addFirst(obj);
                if (replyAction != null) {
                    REPLY_ACTIONS.put(sbn.getKey(), replyAction);
                } else {
                    REPLY_ACTIONS.remove(sbn.getKey());
                }
                while (BUFFER.size() > MAX_ITEMS) {
                    JSONObject dropped = BUFFER.removeLast();
                    String droppedKey = dropped.optString("key", "");
                    if (!droppedKey.isEmpty()) REPLY_ACTIONS.remove(droppedKey);
                }
            }
        } catch (Exception ignored) {
        }
    }

    public static boolean replyToNotification(String key, String message) {
        VaniNotificationListener svc = instance;
        if (svc == null || key == null || key.isEmpty() || message == null || message.trim().isEmpty()) {
            return false;
        }
        Notification.Action action;
        synchronized (BUFFER) {
            action = REPLY_ACTIONS.get(key);
        }
        if (action == null || action.getRemoteInputs() == null || action.actionIntent == null) {
            return false;
        }
        RemoteInput[] inputs = action.getRemoteInputs();
        Intent fillIn = new Intent();
        Bundle bundle = new Bundle();
        for (RemoteInput ri : inputs) {
            bundle.putCharSequence(ri.getResultKey(), message.trim());
        }
        RemoteInput.addResultsToIntent(inputs, fillIn, bundle);
        try {
            action.actionIntent.send(svc.getApplicationContext(), 0, fillIn);
            return true;
        } catch (PendingIntent.CanceledException e) {
            return false;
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
            REPLY_ACTIONS.clear();
        }
    }

    public static JSONObject getNowPlaying(Context ctx) {
        JSONObject out = new JSONObject();
        try {
            out.put("available", false);
            out.put("playing", false);
            VaniNotificationListener svc = instance;
            if (!connected || svc == null || ctx == null) return out;
            MediaSessionManager msm = (MediaSessionManager) ctx.getSystemService(Context.MEDIA_SESSION_SERVICE);
            if (msm == null) return out;
            ComponentName cn = new ComponentName(ctx.getPackageName(), VaniNotificationListener.class.getName());
            List<MediaController> controllers = msm.getActiveSessions(cn);
            if (controllers == null || controllers.isEmpty()) return out;
            MediaController picked = controllers.get(0);
            for (MediaController mc : controllers) {
                PlaybackState ps = mc.getPlaybackState();
                if (ps != null && ps.getState() == PlaybackState.STATE_PLAYING) {
                    picked = mc;
                    break;
                }
            }
            MediaMetadata md = picked.getMetadata();
            PlaybackState ps = picked.getPlaybackState();
            boolean isPlaying = ps != null && ps.getState() == PlaybackState.STATE_PLAYING;
            String title = md != null ? safeStr(md.getString(MediaMetadata.METADATA_KEY_TITLE)) : "";
            String artist = md != null ? safeStr(md.getString(MediaMetadata.METADATA_KEY_ARTIST)) : "";
            String album = md != null ? safeStr(md.getString(MediaMetadata.METADATA_KEY_ALBUM)) : "";
            out.put("available", !title.isEmpty() || !artist.isEmpty());
            out.put("playing", isPlaying);
            out.put("title", title);
            out.put("artist", artist);
            out.put("album", album);
            out.put("pkg", safeStr(picked.getPackageName()));
        } catch (SecurityException | RuntimeException ignored) {
            // Notification listener not granted or restricted on OEM ROM.
        } catch (Exception ignored) {
        }
        return out;
    }

    private static String safeStr(String s) {
        return s == null ? "" : s.trim();
    }
}
