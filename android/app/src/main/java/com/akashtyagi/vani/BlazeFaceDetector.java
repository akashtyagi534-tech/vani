package com.akashtyagi.vani;

import android.graphics.Bitmap;
import java.io.File;
import java.io.FileInputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.MappedByteBuffer;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.tensorflow.lite.Interpreter;

/**
 * Real MediaPipe BlazeFace Short-Range LiteRT detector (`blaze_face_short_range.tflite`, Apache-2.0).
 * Input:  [1, 128, 128, 3] float32 normalized to [-1, 1].
 * Output: regressors [1, 896, 16], classificators [1, 896, 1].
 * Note: Detects face *presence* only — NOT identity recognition.
 */
public final class BlazeFaceDetector implements AutoCloseable {
    public static final int INPUT_SIZE = 128;
    public static final int NUM_ANCHORS = 896;

    public static final class FaceBox {
        public final float xMin, yMin, xMax, yMax, score;

        public FaceBox(float xMin, float yMin, float xMax, float yMax, float score) {
            this.xMin = xMin;
            this.yMin = yMin;
            this.xMax = xMax;
            this.yMax = yMax;
            this.score = score;
        }
    }

    private final Interpreter interpreter;
    private final float[] anchorX = new float[NUM_ANCHORS];
    private final float[] anchorY = new float[NUM_ANCHORS];

    public BlazeFaceDetector(File modelFile) throws Exception {
        MappedByteBuffer buf;
        try (FileInputStream fis = new FileInputStream(modelFile); FileChannel ch = fis.getChannel()) {
            buf = ch.map(FileChannel.MapMode.READ_ONLY, 0, ch.size());
        }
        Interpreter.Options opts = new Interpreter.Options();
        opts.setNumThreads(2);
        this.interpreter = new Interpreter(buf, opts);
        initShortRangeAnchors();
    }

    /** Standard MediaPipe BlazeFace short-range anchor grid: 16x16x2 (512) + 8x8x6 (384) = 896. */
    private void initShortRangeAnchors() {
        int idx = 0;
        // Stride 8 -> 16x16, 2 anchors each
        for (int y = 0; y < 16; y++) {
            for (int x = 0; x < 16; x++) {
                float cx = (x + 0.5f) / 16.0f;
                float cy = (y + 0.5f) / 16.0f;
                for (int a = 0; a < 2; a++) {
                    anchorX[idx] = cx;
                    anchorY[idx] = cy;
                    idx++;
                }
            }
        }
        // Stride 16 -> 8x8, 6 anchors each
        for (int y = 0; y < 8; y++) {
            for (int x = 0; x < 8; x++) {
                float cx = (x + 0.5f) / 8.0f;
                float cy = (y + 0.5f) / 8.0f;
                for (int a = 0; a < 6; a++) {
                    anchorX[idx] = cx;
                    anchorY[idx] = cy;
                    idx++;
                }
            }
        }
    }

    public List<FaceBox> detect(Bitmap src, float scoreThreshold, float nmsIou) {
        Bitmap scaled = Bitmap.createScaledBitmap(src, INPUT_SIZE, INPUT_SIZE, true);
        int[] pixels = new int[INPUT_SIZE * INPUT_SIZE];
        scaled.getPixels(pixels, 0, INPUT_SIZE, 0, 0, INPUT_SIZE, INPUT_SIZE);
        if (scaled != src) scaled.recycle();

        ByteBuffer input = ByteBuffer.allocateDirect(INPUT_SIZE * INPUT_SIZE * 3 * 4).order(ByteOrder.nativeOrder());
        for (int px : pixels) {
            float r = ((px >> 16) & 0xFF) / 127.5f - 1.0f;
            float g = ((px >> 8) & 0xFF) / 127.5f - 1.0f;
            float b = (px & 0xFF) / 127.5f - 1.0f;
            input.putFloat(r);
            input.putFloat(g);
            input.putFloat(b);
        }
        input.rewind();

        float[][][] boxes = new float[1][NUM_ANCHORS][16];
        float[][][] scores = new float[1][NUM_ANCHORS][1];
        Map<Integer, Object> outputs = new HashMap<>();
        outputs.put(0, boxes);
        outputs.put(1, scores);
        interpreter.runForMultipleInputsOutputs(new Object[]{input}, outputs);

        List<FaceBox> candidates = new ArrayList<>();
        for (int i = 0; i < NUM_ANCHORS; i++) {
            float logit = Math.max(-20f, Math.min(20f, scores[0][i][0]));
            float prob = (float) (1.0 / (1.0 + Math.exp(-logit)));
            if (prob < scoreThreshold) continue;
            float cx = boxes[0][i][0] / INPUT_SIZE + anchorX[i];
            float cy = boxes[0][i][1] / INPUT_SIZE + anchorY[i];
            float w = boxes[0][i][2] / INPUT_SIZE;
            float h = boxes[0][i][3] / INPUT_SIZE;
            candidates.add(new FaceBox(
                Math.max(0f, cx - w * 0.5f),
                Math.max(0f, cy - h * 0.5f),
                Math.min(1f, cx + w * 0.5f),
                Math.min(1f, cy + h * 0.5f),
                prob
            ));
        }
        return nonMaxSuppression(candidates, nmsIou);
    }

    private static List<FaceBox> nonMaxSuppression(List<FaceBox> list, float iouThreshold) {
        Collections.sort(list, Comparator.comparingDouble((FaceBox b) -> -b.score));
        List<FaceBox> keep = new ArrayList<>();
        for (FaceBox cand : list) {
            boolean suppressed = false;
            for (FaceBox prev : keep) {
                if (iou(cand, prev) > iouThreshold) {
                    suppressed = true;
                    break;
                }
            }
            if (!suppressed) keep.add(cand);
        }
        return keep;
    }

    private static float iou(FaceBox a, FaceBox b) {
        float x1 = Math.max(a.xMin, b.xMin);
        float y1 = Math.max(a.yMin, b.yMin);
        float x2 = Math.min(a.xMax, b.xMax);
        float y2 = Math.min(a.yMax, b.yMax);
        float inter = Math.max(0f, x2 - x1) * Math.max(0f, y2 - y1);
        float areaA = Math.max(0f, a.xMax - a.xMin) * Math.max(0f, a.yMax - a.yMin);
        float areaB = Math.max(0f, b.xMax - b.xMin) * Math.max(0f, b.yMax - b.yMin);
        float union = areaA + areaB - inter;
        return union > 1e-6f ? inter / union : 0f;
    }

    @Override
    public void close() {
        interpreter.close();
    }
}
