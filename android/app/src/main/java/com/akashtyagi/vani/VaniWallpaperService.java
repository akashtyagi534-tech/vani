package com.akashtyagi.vani;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.os.Handler;
import android.os.Looper;
import android.service.wallpaper.WallpaperService;
import android.view.SurfaceHolder;

/**
 * Real, battery-friendly Android Live Wallpaper for Vani.
 * Renders a soft glowing ice-blue ambient orb at ~30 fps ONLY while visible on screen;
 * cancels callbacks immediately when hidden or when the screen turns off.
 */
public class VaniWallpaperService extends WallpaperService {
    @Override
    public Engine onCreateEngine() {
        return new OrbEngine();
    }

    private final class OrbEngine extends Engine {
        private final Handler handler = new Handler(Looper.getMainLooper());
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private boolean visible = false;
        private float phase = 0f;

        private final Runnable frame = this::drawFrame;

        @Override
        public void onVisibilityChanged(boolean isVisible) {
            visible = isVisible;
            if (visible) {
                handler.removeCallbacks(frame);
                handler.post(frame);
            } else {
                handler.removeCallbacks(frame);
            }
        }

        @Override
        public void onSurfaceDestroyed(SurfaceHolder holder) {
            visible = false;
            handler.removeCallbacks(frame);
            super.onSurfaceDestroyed(holder);
        }

        @Override
        public void onDestroy() {
            visible = false;
            handler.removeCallbacks(frame);
            super.onDestroy();
        }

        private void drawFrame() {
            if (!visible) return;
            SurfaceHolder holder = getSurfaceHolder();
            Canvas c = null;
            try {
                c = holder.lockCanvas();
                if (c != null) {
                    int w = c.getWidth();
                    int h = c.getHeight();
                    float cx = w * 0.5f + (float) Math.sin(phase * 0.7f) * w * 0.025f;
                    float cy = h * 0.45f + (float) Math.cos(phase * 0.5f) * h * 0.02f;
                    float baseR = Math.min(w, h) * 0.32f;
                    float r = baseR * (1.0f + 0.06f * (float) Math.sin(phase * 1.4f));

                    // Soft ice-blue frost background matching Vani default theme.
                    c.drawColor(Color.parseColor("#E6EEF8"));

                    // Outer ambient glow
                    paint.setShader(new RadialGradient(
                        cx, cy, r * 1.55f,
                        new int[]{Color.argb(120, 46, 134, 245), Color.argb(0, 230, 238, 248)},
                        new float[]{0f, 1f},
                        Shader.TileMode.CLAMP
                    ));
                    c.drawCircle(cx, cy, r * 1.55f, paint);

                    // Core luminous orb
                    paint.setShader(new RadialGradient(
                        cx - r * 0.25f, cy - r * 0.25f, r * 1.15f,
                        new int[]{Color.parseColor("#FFFFFF"), Color.parseColor("#5BB2FF"), Color.parseColor("#2E86F5")},
                        new float[]{0f, 0.48f, 1f},
                        Shader.TileMode.CLAMP
                    ));
                    c.drawCircle(cx, cy, r, paint);
                    paint.setShader(null);
                }
            } catch (Exception ignored) {
            } finally {
                if (c != null) {
                    try { holder.unlockCanvasAndPost(c); } catch (Exception ignored) {}
                }
            }
            phase += 0.045f;
            if (visible) handler.postDelayed(frame, 33); // ~30 fps
        }
    }
}
