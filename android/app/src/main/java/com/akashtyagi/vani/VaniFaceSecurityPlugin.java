package com.akashtyagi.vani;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.List;

/**
 * Foreground-only face presence detector backed by bundled Apache-2.0 BlazeFace Short-Range.
 * - Zero hidden camera capture or background surveillance.
 * - Detects face presence in user-picked images ONLY (NOT FaceNet/ArcFace identity recognition).
 */
@CapacitorPlugin(name = "VaniFaceSecurity")
public class VaniFaceSecurityPlugin extends Plugin {
    private static final String ASSET_PATH = "models/blaze_face_short_range.tflite";
    private static final String MODEL_FILE = "blaze_face_short_range.tflite";
    private BlazeFaceDetector detector;

    private File ensureModelUnpacked() throws Exception {
        File dir = new File(getContext().getFilesDir(), "vani_models/blazeface_short_range");
        if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("Cannot create model dir");
        File out = new File(dir, MODEL_FILE);
        if (!out.exists() || out.length() < 100_000L) {
            try (InputStream is = getContext().getAssets().open(ASSET_PATH);
                 FileOutputStream fos = new FileOutputStream(out)) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = is.read(buf)) > 0) fos.write(buf, 0, n);
            }
        }
        return out;
    }

    private BlazeFaceDetector getDetector() throws Exception {
        if (detector == null) {
            detector = new BlazeFaceDetector(ensureModelUnpacked());
        }
        return detector;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject out = new JSObject();
        out.put("blazeFaceBundled", true);
        out.put("identityRecognition", false);
        out.put("backgroundCameraAllowed", false);
        out.put("note", "BlazeFace detects face presence in user-picked images only. FaceNet/ArcFace identity recognition is NOT implemented; use OS BiometricPrompt for app lock.");
        call.resolve(out);
    }

    @PluginMethod
    public void detectFacesInImage(PluginCall call) {
        String raw = call.getString("base64", "");
        if (raw == null || raw.trim().isEmpty()) {
            call.reject("Provide a base64 image string.");
            return;
        }
        float threshold = call.getFloat("threshold", 0.55f);
        try {
            String clean = raw.contains(",") ? raw.substring(raw.indexOf(',') + 1) : raw;
            if (clean.length() > 11_000_000) {
                call.reject("Image too large (>8 MB encoded). Pick a smaller image.");
                return;
            }
            byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                call.reject("Could not decode image dimensions.");
                return;
            }
            int sample = 1;
            int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
            while (maxDim / sample > 2048) sample *= 2;
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            if (bmp == null) {
                call.reject("Could not decode image.");
                return;
            }
            List<BlazeFaceDetector.FaceBox> boxes = getDetector().detect(bmp, threshold, 0.35f);
            bmp.recycle();
            JSArray arr = new JSArray();
            for (BlazeFaceDetector.FaceBox b : boxes) {
                JSObject item = new JSObject();
                item.put("xMin", b.xMin);
                item.put("yMin", b.yMin);
                item.put("xMax", b.xMax);
                item.put("yMax", b.yMax);
                item.put("score", b.score);
                arr.put(item);
            }
            JSObject out = new JSObject();
            out.put("count", boxes.size());
            out.put("faces", arr);
            out.put("detector", "BlazeFace Short-Range (Apache-2.0, LiteRT)");
            out.put("identityMatched", false);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Face detection failed: " + e.getMessage());
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (detector != null) {
            detector.close();
            detector = null;
        }
        super.handleOnDestroy();
    }
}
