package com.akashtyagi.vani;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.filament.Filament;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * User-supplied CC0/CC-BY `.glb` avatar manager + Apache-2.0 Filament 1.82.0 runtime bridge.
 * Never bundles unlicensed 3D assets. Canvas 3D-shaded human bust stays default/fallback.
 */
@CapacitorPlugin(name = "VaniAvatar")
public class VaniAvatarPlugin extends Plugin {
    private static final int MAX_GLB_BYTES = 25 * 1024 * 1024;
    private static final int GLB_MAGIC = 0x46546C67; // "glTF" LE
    private static final int CHUNK_JSON = 0x4E4F534A; // "JSON" LE
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    static File glbFile(android.content.Context ctx) {
        return new File(new File(ctx.getFilesDir(), "vani_avatar"), "custom_avatar.glb");
    }

    private static String sha256Hex(byte[] data) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] d = md.digest(data);
        StringBuilder sb = new StringBuilder(d.length * 2);
        for (byte b : d) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private boolean isFilamentReady() {
        try {
            Filament.init();
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        File f = glbFile(getContext());
        boolean exists = f.exists() && f.length() >= 20;
        JSObject out = new JSObject();
        out.put("filamentAvailable", isFilamentReady());
        out.put("glbInstalled", exists);
        out.put("glbSizeBytes", exists ? f.length() : 0);
        if (exists) {
            try (FileInputStream fis = new FileInputStream(f)) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = fis.read(buf)) > 0) bos.write(buf, 0, n);
                out.put("glbSha256", sha256Hex(bos.toByteArray()));
            } catch (Exception ignored) {}
        }
        call.resolve(out);
    }

    @PluginMethod
    public void pickAndImportGlb(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "handleGlbPickResult");
    }

    @ActivityCallback
    private void handleGlbPickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("GLB selection cancelled.");
            return;
        }
        final Uri uri = result.getData().getData();
        executor.execute(() -> {
            File target = glbFile(getContext());
            File dir = target.getParentFile();
            if (dir != null && !dir.exists() && !dir.mkdirs()) {
                call.reject("Could not create avatar storage directory.");
                return;
            }
            try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
                if (in == null) {
                    call.reject("Could not open selected GLB file.");
                    return;
                }
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n, total = 0;
                while ((n = in.read(buf)) > 0) {
                    total += n;
                    if (total > MAX_GLB_BYTES) {
                        call.reject("GLB exceeds 25 MB mobile memory budget.");
                        return;
                    }
                    bos.write(buf, 0, n);
                }
                byte[] raw = bos.toByteArray();
                if (raw.length < 20) {
                    call.reject("GLB file too small (<20 bytes).");
                    return;
                }
                ByteBuffer bb = ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN);
                int magic = bb.getInt(0);
                int version = bb.getInt(4);
                int length = bb.getInt(8);
                int chunkLen = bb.getInt(12);
                int chunkType = bb.getInt(16);
                if (magic != GLB_MAGIC || version != 2 || length != raw.length || chunkType != CHUNK_JSON || 20 + chunkLen > raw.length) {
                    call.reject("Invalid binary glTF 2.0 (.glb) header.");
                    return;
                }
                try (FileOutputStream fos = new FileOutputStream(target)) {
                    fos.write(raw);
                }
                JSObject out = new JSObject();
                out.put("imported", true);
                out.put("sizeBytes", raw.length);
                out.put("sha256", sha256Hex(raw));
                out.put("filamentAvailable", isFilamentReady());
                call.resolve(out);
            } catch (Exception e) {
                call.reject("GLB import failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void openNativeViewer(PluginCall call) {
        if (!isFilamentReady()) {
            call.reject("Native Filament runtime unavailable on this device.");
            return;
        }
        File f = glbFile(getContext());
        if (!f.exists() || f.length() < 20) {
            call.reject("Import a CC0/CC-BY .glb avatar first.");
            return;
        }
        Intent i = new Intent(getContext(), VaniFilamentViewerActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve(new JSObject().put("opened", true));
    }

    @PluginMethod
    public void clearGlb(PluginCall call) {
        File f = glbFile(getContext());
        if (f.exists()) //noinspection ResultOfMethodCallIgnored
            f.delete();
        call.resolve(new JSObject().put("cleared", true));
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
