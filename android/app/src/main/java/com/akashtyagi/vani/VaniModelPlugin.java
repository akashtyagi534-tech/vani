package com.akashtyagi.vani;

import android.os.StatFs;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * SHA-256 verified open-source model store (filesDir/vani_models/<id>/).
 * Supports HTTPS-only downloads, StatFs storage checks, up to 3 retries with backoff,
 * cancelation, leftover .part cleanup/recovery, atomic rename, .ok markers, and disk re-verification.
 */
@CapacitorPlugin(name = "VaniModels")
public class VaniModelPlugin extends Plugin {
    private static final int MAX_RETRIES = 3;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Set<String> cancelledIds = ConcurrentHashMap.newKeySet();

    private File modelsRoot() {
        File dir = new File(getContext().getFilesDir(), "vani_models");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    @PluginMethod
    public void getStorageInfo(PluginCall call) {
        File root = modelsRoot();
        StatFs fs = new StatFs(root.getAbsolutePath());
        JSObject out = new JSObject();
        out.put("freeBytes", fs.getAvailableBytes());
        out.put("usedBytes", folderSize(root));
        call.resolve(out);
    }

    private long folderSize(File f) {
        if (f == null || !f.exists()) return 0;
        if (f.isFile()) return f.length();
        long sum = 0;
        File[] children = f.listFiles();
        if (children != null) {
            for (File c : children) sum += folderSize(c);
        }
        return sum;
    }

    @PluginMethod
    public void listInstalled(PluginCall call) {
        File root = modelsRoot();
        JSArray arr = new JSArray();
        File[] dirs = root.listFiles();
        if (dirs != null) {
            for (File d : dirs) {
                if (!d.isDirectory()) continue;
                File ok = new File(d, ".ok");
                if (ok.exists()) {
                    JSObject item = new JSObject();
                    item.put("id", d.getName());
                    item.put("bytes", folderSize(d));
                    arr.put(item);
                }
            }
        }
        JSObject out = new JSObject();
        out.put("models", arr);
        call.resolve(out);
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        String id = sanitize(call.getString("id", ""));
        if (!id.isEmpty()) cancelledIds.add(id);
        JSObject out = new JSObject();
        out.put("cancelled", !id.isEmpty());
        call.resolve(out);
    }

    @PluginMethod
    public void verifyModel(PluginCall call) {
        String id = sanitize(call.getString("id", ""));
        String fileName = sanitizeFile(call.getString("fileName", ""));
        String expectedSha = call.getString("sha256", "").trim().toLowerCase();
        if (id.isEmpty() || fileName.isEmpty() || expectedSha.length() != 64) {
            call.reject("Invalid verify parameters.");
            return;
        }
        executor.execute(() -> {
            File dir = new File(modelsRoot(), id);
            File target = new File(dir, fileName);
            File ok = new File(dir, ".ok");
            if (!target.exists()) {
                JSObject out = new JSObject();
                out.put("ok", false);
                out.put("reason", "File missing on disk.");
                call.resolve(out);
                return;
            }
            try {
                String actual = sha256File(target);
                boolean match = actual.equals(expectedSha);
                if (!match && ok.exists()) ok.delete();
                JSObject out = new JSObject();
                out.put("ok", match);
                out.put("sha256", actual);
                out.put("bytes", target.length());
                if (!match) out.put("reason", "SHA-256 mismatch — file marked invalid.");
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Verify error: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void downloadModel(PluginCall call) {
        String id = sanitize(call.getString("id", ""));
        String urlStr = call.getString("url", "");
        String fileName = sanitizeFile(call.getString("fileName", ""));
        String expectedSha = call.getString("sha256", "").trim().toLowerCase();
        long expectedBytes = call.getLong("bytes", 0L);

        if (id.isEmpty() || fileName.isEmpty() || !urlStr.startsWith("https://") || expectedSha.length() != 64) {
            call.reject("Invalid model download parameters (HTTPS URL and 64-char SHA-256 required).");
            return;
        }
        File root = modelsRoot();
        StatFs fs = new StatFs(root.getAbsolutePath());
        long required = Math.max(expectedBytes * 2, 16L * 1024L * 1024L);
        if (fs.getAvailableBytes() < required) {
            call.reject("Insufficient storage space to download model safely.");
            return;
        }

        cancelledIds.remove(id);
        executor.execute(() -> {
            File modelDir = new File(root, id);
            if (!modelDir.exists()) modelDir.mkdirs();
            File part = new File(modelDir, fileName + ".part");
            File dest = new File(modelDir, fileName);
            File ok = new File(modelDir, ".ok");

            String lastErr = "Unknown error";
            for (int attempt = 1; attempt <= MAX_RETRIES; attempt++) {
                if (cancelledIds.contains(id)) {
                    if (part.exists()) part.delete();
                    call.reject("Download cancelled.");
                    return;
                }
                if (part.exists()) part.delete();
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(urlStr).openConnection();
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(60000);
                    conn.setInstanceFollowRedirects(true);
                    int status = conn.getResponseCode();
                    if (status < 200 || status >= 300) {
                        lastErr = "HTTP " + status;
                        throw new RuntimeException(lastErr);
                    }
                    long total = conn.getContentLengthLong() > 0 ? conn.getContentLengthLong() : expectedBytes;
                    MessageDigest md = MessageDigest.getInstance("SHA-256");
                    long downloaded = 0;
                    long lastEmit = 0;
                    try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(part)) {
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            if (cancelledIds.contains(id)) {
                                part.delete();
                                call.reject("Download cancelled.");
                                return;
                            }
                            fos.write(buf, 0, n);
                            md.update(buf, 0, n);
                            downloaded += n;
                            long now = System.currentTimeMillis();
                            if (now - lastEmit > 200 || (total > 0 && downloaded == total)) {
                                lastEmit = now;
                                JSObject ev = new JSObject();
                                ev.put("id", id);
                                ev.put("downloaded", downloaded);
                                ev.put("total", total);
                                ev.put("attempt", attempt);
                                notifyListeners("modelProgress", ev);
                            }
                        }
                    }
                    String actualSha = bytesToHex(md.digest());
                    if (!actualSha.equals(expectedSha)) {
                        part.delete();
                        // Do not retry checksum mismatch silently if server gave wrong bytes
                        call.reject("SHA-256 mismatch — file rejected for security.");
                        return;
                    }
                    if (dest.exists()) dest.delete();
                    if (!part.renameTo(dest)) {
                        part.delete();
                        call.reject("Failed to finalize model file.");
                        return;
                    }
                    try (FileOutputStream marker = new FileOutputStream(ok)) {
                        marker.write((actualSha + "\n").getBytes());
                    }
                    JSObject res = new JSObject();
                    res.put("id", id);
                    res.put("bytes", downloaded);
                    res.put("sha256", actualSha);
                    res.put("attempts", attempt);
                    call.resolve(res);
                    return;
                } catch (Exception e) {
                    if (part.exists()) part.delete();
                    lastErr = e.getMessage() != null ? e.getMessage() : "network error";
                    if (attempt < MAX_RETRIES) {
                        try {
                            Thread.sleep(800L * attempt);
                        } catch (InterruptedException ignored) {
                            break;
                        }
                    }
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
            call.reject("Model download failed after " + MAX_RETRIES + " attempts: " + lastErr);
        });
    }

    @PluginMethod
    public void deleteModel(PluginCall call) {
        String id = sanitize(call.getString("id", ""));
        if (id.isEmpty()) {
            call.reject("Invalid model id.");
            return;
        }
        deleteRecursive(new File(modelsRoot(), id));
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    private String sha256File(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (FileInputStream fis = new FileInputStream(f)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = fis.read(buf)) > 0) md.update(buf, 0, n);
        }
        return bytesToHex(md.digest());
    }

    private String sanitize(String s) {
        return s == null ? "" : s.replaceAll("[^a-zA-Z0-9_-]", "");
    }

    private String sanitizeFile(String s) {
        return s == null ? "" : s.replaceAll("[^a-zA-Z0-9._-]", "");
    }

    private void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        f.delete();
    }

    private String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02x", b));
        return sb.toString();
    }
}
