package com.akashtyagi.vani;

import android.text.TextUtils;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * VaniHttp — minimal native HTTP bridge so BYOK provider calls from the WebView never hit
 * CORS restrictions and API keys never travel through a browser fetch stack.
 *
 *  - request(): one-shot request, resolves with { status, headers, body } for any HTTP status.
 *  - stream(): line-by-line streaming (used for Server-Sent Events) via "httpEvent" listeners;
 *              emits start / line / done / error / aborted events tagged with the caller's id.
 *  - abort(): disconnects an active stream so the reply can be cancelled mid-flight.
 *
 * Only https (and http for local development) URLs are accepted; cleartext traffic is still
 * blocked app-wide by usesCleartextTraffic="false" in the manifest.
 */
@CapacitorPlugin(name = "VaniHttp")
public class VaniHttpPlugin extends Plugin {

    private static final int MAX_BODY_BYTES = 4 * 1024 * 1024;
    private static final int DEFAULT_CONNECT_TIMEOUT_MS = 15000;
    private static final int DEFAULT_READ_TIMEOUT_MS = 30000;
    private static final int DEFAULT_STREAM_READ_TIMEOUT_MS = 90000;

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Map<String, HttpURLConnection> activeStreams = new ConcurrentHashMap<>();
    private final Set<String> cancelled = Collections.newSetFromMap(new ConcurrentHashMap<String, Boolean>());

    @Override
    protected void handleOnDestroy() {
        for (HttpURLConnection conn : activeStreams.values()) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {}
        }
        activeStreams.clear();
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private static int optPositiveInt(PluginCall call, String name, int fallback) {
        Integer value = call.getInt(name);
        return value != null && value > 0 ? value : fallback;
    }

    private static String normalizeMethod(String method) {
        if (method == null || method.trim().isEmpty()) {
            return "GET";
        }
        return method.trim().toUpperCase(Locale.US);
    }

    private HttpURLConnection openConnection(
        String url,
        String method,
        JSObject headers,
        String body,
        int connectTimeoutMs,
        int readTimeoutMs
    ) throws IOException {
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
            throw new IOException("Unsupported URL");
        }
        URL parsed = new URL(url);
        HttpURLConnection conn = (HttpURLConnection) parsed.openConnection();
        conn.setRequestMethod(method);
        conn.setConnectTimeout(connectTimeoutMs);
        conn.setReadTimeout(readTimeoutMs);
        conn.setInstanceFollowRedirects(true);
        conn.setUseCaches(false);
        conn.setDoInput(true);
        if (headers != null) {
            Iterator<String> keys = headers.keys();
            while (keys.hasNext()) {
                String name = keys.next();
                String value = headers.optString(name, null);
                if (value == null) {
                    continue;
                }
                try {
                    conn.setRequestProperty(name, value);
                } catch (IllegalArgumentException ignored) {
                    // Restricted header (for example Host or Content-Length) — never allow overrides.
                }
            }
        }
        if (body != null && !"GET".equals(method) && !"HEAD".equals(method)) {
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            conn.setDoOutput(true);
            conn.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(bytes);
                out.flush();
            }
        }
        return conn;
    }

    private static String readLimited(InputStream in, int maxBytes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int total = 0;
        int read;
        while ((read = in.read(buffer)) != -1) {
            int keep = Math.min(read, maxBytes - total);
            if (keep > 0) {
                out.write(buffer, 0, keep);
                total += keep;
            }
            if (total >= maxBytes) {
                break;
            }
        }
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private static JSObject collectHeaders(HttpURLConnection conn) {
        JSObject responseHeaders = new JSObject();
        Map<String, List<String>> fields = conn.getHeaderFields();
        if (fields != null) {
            for (Map.Entry<String, List<String>> entry : fields.entrySet()) {
                if (entry.getKey() != null && entry.getValue() != null && !entry.getValue().isEmpty()) {
                    responseHeaders.put(entry.getKey(), TextUtils.join(", ", entry.getValue()));
                }
            }
        }
        return responseHeaders;
    }

    @PluginMethod
    public void request(PluginCall call) {
        final String url = call.getString("url");
        final String method = normalizeMethod(call.getString("method"));
        final JSObject headers = call.getObject("headers");
        final String body = call.getString("body");
        final int timeoutMs = optPositiveInt(call, "timeoutMs", DEFAULT_READ_TIMEOUT_MS);
        final int connectTimeoutMs = optPositiveInt(call, "connectTimeoutMs", Math.min(DEFAULT_CONNECT_TIMEOUT_MS, timeoutMs));
        if (url == null || url.isEmpty()) {
            call.reject("Missing url", "bad_request");
            return;
        }
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openConnection(url, method, headers, body, connectTimeoutMs, timeoutMs);
                int status = conn.getResponseCode();
                InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                String text = stream == null ? "" : readLimited(stream, MAX_BODY_BYTES);
                JSObject responseHeaders = collectHeaders(conn);
                JSObject res = new JSObject();
                res.put("status", status);
                res.put("headers", responseHeaders);
                res.put("body", text);
                call.resolve(res);
            } catch (SocketTimeoutException ex) {
                call.reject("Request timed out", "timeout");
            } catch (Exception ex) {
                String detail = ex.getMessage() == null ? ex.getClass().getSimpleName() : ex.getMessage();
                call.reject("Network error: " + detail, "network");
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void stream(PluginCall call) {
        final String id = call.getString("id");
        final String url = call.getString("url");
        final String method = normalizeMethod(call.getString("method"));
        final JSObject headers = call.getObject("headers");
        final String body = call.getString("body");
        final int timeoutMs = optPositiveInt(call, "timeoutMs", DEFAULT_STREAM_READ_TIMEOUT_MS);
        final int connectTimeoutMs = optPositiveInt(call, "connectTimeoutMs", Math.min(DEFAULT_CONNECT_TIMEOUT_MS, timeoutMs));
        if (id == null || id.isEmpty() || url == null || url.isEmpty()) {
            call.reject("Missing id or url", "bad_request");
            return;
        }
        JSObject ack = new JSObject();
        ack.put("started", true);
        call.resolve(ack);
        executor.execute(() -> runStream(id, url, method, headers, body, connectTimeoutMs, timeoutMs));
    }

    private void emit(String id, JSObject payload) {
        payload.put("id", id);
        notifyListeners("httpEvent", payload);
    }

    private void runStream(
        String id,
        String url,
        String method,
        JSObject headers,
        String body,
        int connectTimeoutMs,
        int readTimeoutMs
    ) {
        HttpURLConnection conn = null;
        boolean finished = false;
        try {
            if (cancelled.contains(id)) {
                emit(id, new JSObject().put("type", "aborted"));
                finished = true;
                return;
            }
            conn = openConnection(url, method, headers, body, connectTimeoutMs, readTimeoutMs);
            activeStreams.put(id, conn);
            int status = conn.getResponseCode();
            JSObject start = new JSObject();
            start.put("type", "start");
            start.put("status", status);
            start.put("headers", collectHeaders(conn));
            emit(id, start);

            InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            if (status >= 400) {
                String errorBody = stream == null ? "" : readLimited(stream, MAX_BODY_BYTES);
                JSObject done = new JSObject();
                done.put("type", "done");
                done.put("status", status);
                done.put("errorBody", errorBody);
                emit(id, done);
                finished = true;
                return;
            }
            if (stream != null) {
                BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8));
                String line;
                while ((line = reader.readLine()) != null) {
                    if (cancelled.contains(id)) {
                        emit(id, new JSObject().put("type", "aborted"));
                        finished = true;
                        return;
                    }
                    JSObject event = new JSObject();
                    event.put("type", "line");
                    event.put("line", line);
                    emit(id, event);
                }
            }
            if (cancelled.contains(id)) {
                emit(id, new JSObject().put("type", "aborted"));
                finished = true;
                return;
            }
            JSObject done = new JSObject();
            done.put("type", "done");
            done.put("status", status);
            emit(id, done);
            finished = true;
        } catch (SocketTimeoutException ex) {
            if (cancelled.contains(id)) {
                emit(id, new JSObject().put("type", "aborted"));
            } else {
                JSObject event = new JSObject();
                event.put("type", "error");
                event.put("code", "timeout");
                event.put("message", "Request timed out");
                emit(id, event);
            }
            finished = true;
        } catch (Exception ex) {
            if (cancelled.contains(id)) {
                emit(id, new JSObject().put("type", "aborted"));
            } else {
                JSObject event = new JSObject();
                event.put("type", "error");
                event.put("code", "network");
                event.put("message", ex.getMessage() == null ? "Network error" : ex.getMessage());
                emit(id, event);
            }
            finished = true;
        } finally {
            activeStreams.remove(id);
            cancelled.remove(id);
            if (conn != null) {
                conn.disconnect();
            }
            if (!finished) {
                emit(id, new JSObject().put("type", "aborted"));
            }
        }
    }

    @PluginMethod
    public void abort(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("Missing id", "bad_request");
            return;
        }
        cancelled.add(id);
        HttpURLConnection conn = activeStreams.get(id);
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {}
        }
        call.resolve(new JSObject().put("aborted", true));
    }
}
