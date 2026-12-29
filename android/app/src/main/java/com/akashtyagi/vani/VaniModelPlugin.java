package com.akashtyagi.vani;

import android.os.StatFs;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * SHA-256 verified open-source model store (filesDir/vani_models/<id>/).
 * Downloads use HTTPS only, check free space first, write to .part, verify SHA-256,
 * atomically rename, and drop a .ok marker so models remain available offline.
 */
@CapacitorPlugin(name = "VaniModels")
public class VaniModelPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private File modelsRoot() {
        File dir = new File(getContext().getFilesDir(), "vani_models");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    @PluginMethod
    public void getStorageInfo(PluginCall call) {
        File root = modelsRoot();
        StatFs fs = new StatFs(root.getAbsolutePath());
        long free = fs.getAvailableBytes();
        long used = folderSize(root);
        JSObject out = new JSObject();
        out.put("freeBytes", free);
        out.put("usedBytes", used);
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
    public void downloadModel(PluginCall call) {
        String id = call.getString("id", "").replaceAll("[^a-zA-Z0-9_-]", "");
        String urlStr = call.getString("url", "");
        String fileName = call.getString("fileName", "").replaceAll("[^a-zA-Z0-9._-]", "");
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

        executor.execute(() -> {
            File modelDir = new File(root, id);
            if (!modelDir.exists()) modelDir.mkdirs();
            File part = new File(modelDir, fileName + ".part");
            File dest = new File(modelDir, fileName);
            File ok = new File(modelDir, ".ok");
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(urlStr).openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(60000);
                conn.setInstanceFollowRedirects(true);
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("HTTP " + status + " while downloading model.");
                    return;
                }
                long total = conn.getContentLengthLong() > 0 ? conn.getContentLengthLong() : expectedBytes;
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                long downloaded = 0;
                long lastEmit = 0;
                try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(part)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        fos.write(buf, 0, n);
                        md.update(buf, 0, n);
                        downloaded += n;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit > 250 || (total > 0 && downloaded == total)) {
                            lastEmit = now;
                            JSObject ev = new JSObject();
                            ev.put("id", id);
                            ev.put("downloaded", downloaded);
                            ev.put("total", total);
                            notifyListeners("modelProgress", ev);
                        }
                    }
                }
                String actualSha = bytesToHex(md.digest());
                if (!actualSha.equals(expectedSha)) {
                    part.delete();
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
                call.resolve(res);
            } catch (Exception e) {
                if (part.exists()) part.delete();
                call.reject("Model download failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void deleteModel(PluginCall call) {
        String id = call.getString("id", "").replaceAll("[^a-zA-Z0-9_-]", "");
        if (id.isEmpty()) {
            call.reject("Invalid model id.");
            return;
        }
        File dir = new File(modelsRoot(), id);
        deleteRecursive(dir);
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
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
