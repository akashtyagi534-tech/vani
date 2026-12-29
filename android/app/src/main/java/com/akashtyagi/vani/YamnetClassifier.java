package com.akashtyagi.vani;

import java.io.File;
import java.io.FileInputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.MappedByteBuffer;
import java.nio.channels.FileChannel;
import java.util.Arrays;
import org.tensorflow.lite.Interpreter;

/**
 * Real Google LiteRT 1.4.0 audio classifier running the official Apache-2.0
 * MediaPipe / AudioSet YAMNet float32 model (`assets/models/yamnet.tflite`).
 * Sums AudioSet laughter classes [13..18] (Laughter, Baby laughter, Giggle, Snicker, Belly laugh, Chuckle).
 */
public class YamnetClassifier {
    public static final int WINDOW_SAMPLES = 15600; // 0.975s at 16 kHz mono
    private static final int NUM_CLASSES = 521;
    private static final int[] LAUGH_INDICES = {13, 14, 15, 16, 17, 18};

    private Interpreter interpreter;
    private final float[] ring = new float[WINDOW_SAMPLES];
    private int ringPos = 0;
    private int samplesSeen = 0;
    private int[] inputShape = new int[0];
    private int[] outputShape = new int[0];
    private volatile boolean loaded = false;
    private volatile String lastError = "";

    public synchronized boolean load(File modelFile) {
        close();
        if (modelFile == null || !modelFile.exists() || modelFile.length() < 100_000) {
            lastError = "YAMNet model file missing.";
            return false;
        }
        try (FileInputStream fis = new FileInputStream(modelFile);
             FileChannel ch = fis.getChannel()) {
            MappedByteBuffer buf = ch.map(FileChannel.MapMode.READ_ONLY, 0, ch.size());
            Interpreter.Options opts = new Interpreter.Options();
            opts.setNumThreads(2);
            interpreter = new Interpreter(buf, opts);
            inputShape = interpreter.getInputTensor(0).shape();
            outputShape = interpreter.getOutputTensor(0).shape();
            loaded = true;
            lastError = "";
            reset();
            return true;
        } catch (Throwable t) {
            lastError = "YAMNet load failed: " + t.getMessage();
            close();
            return false;
        }
    }

    public boolean isLoaded() {
        return loaded;
    }

    public String getLastError() {
        return lastError;
    }

    public String getShapeSummary() {
        if (!loaded) return "not loaded";
        return "in=" + Arrays.toString(inputShape) + " out=" + Arrays.toString(outputShape);
    }

    public synchronized void reset() {
        Arrays.fill(ring, 0f);
        ringPos = 0;
        samplesSeen = 0;
    }

    /** Push PCM samples in [-1, 1]; returns true once the 0.975s rolling window is full. */
    public synchronized boolean pushSamples(float[] samples) {
        for (float s : samples) {
            ring[ringPos] = Math.max(-1f, Math.min(1f, s));
            ringPos = (ringPos + 1) % WINDOW_SAMPLES;
            if (samplesSeen < WINDOW_SAMPLES) samplesSeen++;
        }
        return samplesSeen >= WINDOW_SAMPLES;
    }

    /** Runs YAMNet on the current ring window and returns combined laughter probability [0..1]. */
    public synchronized float classifyLaughter() {
        if (!loaded || interpreter == null || samplesSeen < WINDOW_SAMPLES) return 0f;
        try {
            ByteBuffer inBuf = ByteBuffer.allocateDirect(WINDOW_SAMPLES * 4).order(ByteOrder.nativeOrder());
            for (int i = 0; i < WINDOW_SAMPLES; i++) {
                inBuf.putFloat(ring[(ringPos + i) % WINDOW_SAMPLES]);
            }
            inBuf.rewind();

            int frames = 1;
            int classes = NUM_CLASSES;
            if (outputShape.length >= 2) {
                frames = Math.max(1, outputShape[0]);
                classes = Math.max(1, outputShape[1]);
            }
            float[][] out = new float[frames][classes];
            interpreter.run(inBuf, out);

            float maxScore = 0f;
            for (int f = 0; f < frames; f++) {
                float sum = 0f;
                for (int idx : LAUGH_INDICES) {
                    if (idx < classes) sum += out[f][idx];
                }
                if (sum > maxScore) maxScore = sum;
            }
            return Math.min(1f, Math.max(0f, maxScore));
        } catch (Throwable t) {
            lastError = "YAMNet classify error: " + t.getMessage();
            return 0f;
        }
    }

    public static final class SelfTestResult {
        public final boolean ok;
        public final float laughterScore;
        public final double latencyMs;
        public final String shapes;
        public final String error;

        SelfTestResult(boolean ok, float laughterScore, double latencyMs, String shapes, String error) {
            this.ok = ok;
            this.laughterScore = laughterScore;
            this.latencyMs = latencyMs;
            this.shapes = shapes;
            this.error = error;
        }
    }

    public synchronized SelfTestResult runSelfTest() {
        if (!loaded || interpreter == null) {
            return new SelfTestResult(false, 0f, 0.0, "not loaded", lastError);
        }
        reset();
        float[] zeros = new float[WINDOW_SAMPLES];
        pushSamples(zeros);
        long t0 = System.nanoTime();
        float score = classifyLaughter();
        double ms = (System.nanoTime() - t0) / 1_000_000.0;
        reset();
        return new SelfTestResult(lastError.isEmpty(), score, ms, getShapeSummary(), lastError);
    }

    public synchronized void close() {
        loaded = false;
        if (interpreter != null) {
            try { interpreter.close(); } catch (Exception ignored) {}
            interpreter = null;
        }
    }
}
