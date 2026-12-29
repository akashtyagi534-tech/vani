package com.akashtyagi.vani;

import java.io.File;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
import org.tensorflow.lite.DataType;
import org.tensorflow.lite.Interpreter;
import org.tensorflow.lite.Tensor;

/**
 * Pluggable wake-word classifier slot for Vani ("Hey Vani").
 * Supports both FLOAT32 and quantized INT8 / UINT8 TFLite models from
 * filesDir/vani_models/hey_vani_wakeword/model.tflite.
 * Includes configurable sensitivity threshold, consecutive-hit debouncing
 * (false-positive reduction), and trigger cooldown. Never fabricates detections.
 */
public class VaniWakeWordEngine {
    public static final float DEFAULT_THRESHOLD = 0.80f;
    public static final int DEFAULT_REQUIRED_HITS = 2;
    public static final long DEFAULT_COOLDOWN_MS = 1500L;

    private Interpreter interpreter;
    private int[] inputShape = new int[0];
    private DataType inputType = DataType.FLOAT32;
    private DataType outputType = DataType.FLOAT32;
    private float inScale = 1.0f;
    private int inZeroPoint = 0;
    private float outScale = 1.0f;
    private int outZeroPoint = 0;
    private int inputElementCount = 0;
    private ByteBuffer inputBuf;
    private ByteBuffer outputBuf;

    private volatile float threshold = DEFAULT_THRESHOLD;
    private volatile int requiredHits = DEFAULT_REQUIRED_HITS;
    private volatile long cooldownMs = DEFAULT_COOLDOWN_MS;
    private int consecutiveHits = 0;
    private long lastTriggerMs = 0L;
    private String lastError = "";

    public synchronized boolean load(File modelFile) {
        close();
        if (modelFile == null || !modelFile.exists() || modelFile.length() < 10_000) {
            lastError = "No trained Hey Vani .tflite model installed yet.";
            return false;
        }
        try {
            Interpreter.Options opts = new Interpreter.Options();
            opts.setNumThreads(1);
            interpreter = new Interpreter(modelFile, opts);
            interpreter.allocateTensors();

            Tensor inTensor = interpreter.getInputTensor(0);
            Tensor outTensor = interpreter.getOutputTensor(0);
            inputShape = inTensor.shape();
            inputType = inTensor.dataType();
            outputType = outTensor.dataType();

            Tensor.QuantizationParams inQ = inTensor.quantizationParams();
            inScale = inQ != null && inQ.getScale() > 0f ? inQ.getScale() : 1.0f;
            inZeroPoint = inQ != null ? inQ.getZeroPoint() : 0;

            Tensor.QuantizationParams outQ = outTensor.quantizationParams();
            outScale = outQ != null && outQ.getScale() > 0f ? outQ.getScale() : 1.0f;
            outZeroPoint = outQ != null ? outQ.getZeroPoint() : 0;

            int inCount = 1;
            for (int v : inputShape) inCount *= Math.max(1, v);
            inputElementCount = inCount;

            int outCount = 1;
            for (int v : outTensor.shape()) outCount *= Math.max(1, v);

            inputBuf = ByteBuffer.allocateDirect(inCount * inTensor.dataType().byteSize()).order(ByteOrder.nativeOrder());
            outputBuf = ByteBuffer.allocateDirect(outCount * outTensor.dataType().byteSize()).order(ByteOrder.nativeOrder());
            consecutiveHits = 0;
            lastError = "";
            return true;
        } catch (Throwable t) {
            lastError = "Wake-word model load failed: " + t.getMessage();
            close();
            return false;
        }
    }

    public void setSensitivity(float nextThreshold, int hits, long cooldown) {
        this.threshold = Math.max(0.50f, Math.min(0.98f, nextThreshold));
        this.requiredHits = Math.max(1, Math.min(5, hits));
        this.cooldownMs = Math.max(400L, Math.min(10_000L, cooldown));
    }

    public float getThreshold() {
        return threshold;
    }

    public synchronized boolean isLoaded() {
        return interpreter != null;
    }

    public synchronized String getStatusMessage() {
        if (isLoaded()) {
            return "custom-tflite (" + inputType + ") " + Arrays.toString(inputShape)
                + " thr=" + threshold + " hits=" + requiredHits;
        }
        return lastError.isEmpty()
            ? "No trained Hey Vani neural .tflite model installed; using SpeechRecognizer fallback while app is open."
            : lastError;
    }

    /** Pure quantization helper (unit-testable on desktop JVM). */
    public static int quantizeInt8(float value, float scale, int zeroPoint) {
        float s = scale > 0f ? scale : 1.0f;
        return Math.max(-128, Math.min(127, Math.round(value / s) + zeroPoint));
    }

    /** Pure unsigned quantization helper (unit-testable on desktop JVM). */
    public static int quantizeUInt8(float value, float scale, int zeroPoint) {
        float s = scale > 0f ? scale : 1.0f;
        return Math.max(0, Math.min(255, Math.round(value / s) + zeroPoint));
    }

    /** Pure dequantization helper (unit-testable on desktop JVM). */
    public static float dequantize(int qVal, float scale, int zeroPoint) {
        float s = scale > 0f ? scale : 1.0f;
        return (qVal - zeroPoint) * s;
    }

    public synchronized float score(float[] features) {
        if (interpreter == null || inputBuf == null || outputBuf == null || features == null) return 0f;
        inputBuf.rewind();
        int n = Math.min(inputElementCount, features.length);
        if (inputType == DataType.FLOAT32) {
            for (int i = 0; i < inputElementCount; i++) {
                inputBuf.putFloat(i < n ? features[i] : 0f);
            }
        } else if (inputType == DataType.INT8) {
            for (int i = 0; i < inputElementCount; i++) {
                float v = i < n ? features[i] : 0f;
                inputBuf.put((byte) quantizeInt8(v, inScale, inZeroPoint));
            }
        } else if (inputType == DataType.UINT8) {
            for (int i = 0; i < inputElementCount; i++) {
                float v = i < n ? features[i] : 0f;
                inputBuf.put((byte) quantizeUInt8(v, inScale, inZeroPoint));
            }
        } else {
            return 0f;
        }
        outputBuf.rewind();
        interpreter.run(inputBuf, outputBuf);
        outputBuf.rewind();
        float val;
        if (outputType == DataType.FLOAT32) {
            val = outputBuf.getFloat(0);
        } else if (outputType == DataType.INT8) {
            val = dequantize(outputBuf.get(0), outScale, outZeroPoint);
        } else if (outputType == DataType.UINT8) {
            val = dequantize(outputBuf.get(0) & 0xFF, outScale, outZeroPoint);
        } else {
            return 0f;
        }
        return Float.isFinite(val) ? val : 0f;
    }

    /** Run inference + false-positive debounce + cooldown check. */
    public synchronized boolean detect(float[] features, long nowMs) {
        float prob = score(features);
        if (prob >= threshold) {
            consecutiveHits += 1;
            if (consecutiveHits >= requiredHits && (nowMs - lastTriggerMs) >= cooldownMs) {
                consecutiveHits = 0;
                lastTriggerMs = nowMs;
                return true;
            }
        } else {
            consecutiveHits = 0;
        }
        return false;
    }

    public synchronized void close() {
        if (interpreter != null) {
            try {
                interpreter.close();
            } catch (Exception ignored) {
            }
            interpreter = null;
        }
        inputBuf = null;
        outputBuf = null;
        consecutiveHits = 0;
    }
}
