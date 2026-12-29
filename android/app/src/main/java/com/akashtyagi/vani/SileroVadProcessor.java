package com.akashtyagi.vani;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import java.io.File;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * Real ONNX Runtime wrapper for official MIT Silero VAD (snakers4/silero-vad).
 * Matches upstream utils_vad.py OnnxWrapper exactly:
 *   - 16 kHz mono PCM, chunk = 512 samples (32 ms)
 *   - context = trailing 64 samples prepended -> input [1, 576] float32
 *   - state [2, 1, 128] float32
 *   - sr scalar int64 = 16000L
 *   - outputs: [0] probability [1, 1], [1] updated state [2, 1, 128]
 */
public class SileroVadProcessor {
    public static final int SAMPLE_RATE = 16000;
    public static final int CHUNK_SAMPLES = 512;
    public static final int CONTEXT_SAMPLES = 64;

    private OrtEnvironment env;
    private OrtSession session;
    private float[][][] state = new float[2][1][128];
    private float[] context = new float[CONTEXT_SAMPLES];
    private final float[] inputWindow = new float[CONTEXT_SAMPLES + CHUNK_SAMPLES];
    private String loadedPath = "";
    private String lastError = "";
    private boolean legacyV4 = false;
    private float[][][] hState = new float[2][1][64];
    private float[][][] cState = new float[2][1][64];

    public synchronized boolean load(File modelFile) {
        close();
        if (modelFile == null || !modelFile.exists() || modelFile.length() < 100_000) {
            lastError = "Silero VAD model file missing or incomplete.";
            return false;
        }
        try {
            env = OrtEnvironment.getEnvironment();
            OrtSession.SessionOptions opts = new OrtSession.SessionOptions();
            opts.setInterOpNumThreads(1);
            opts.setIntraOpNumThreads(1);
            session = env.createSession(modelFile.getAbsolutePath(), opts);
            legacyV4 = session.getInputNames().contains("h") && session.getInputNames().contains("c");
            reset();
            loadedPath = modelFile.getAbsolutePath();
            lastError = "";
            return true;
        } catch (Throwable t) {
            lastError = "ONNX load failed: " + t.getMessage();
            close();
            return false;
        }
    }

    public synchronized boolean isLoaded() {
        return session != null && env != null;
    }

    public synchronized String getLoadedPath() {
        return loadedPath;
    }

    public synchronized String getLastError() {
        return lastError;
    }

    public synchronized String getInputSignature() {
        if (session == null) return "not loaded";
        return String.join(", ", session.getInputNames()) + (legacyV4 ? " (v4)" : " (v5)");
    }

    public synchronized void reset() {
        state = new float[2][1][128];
        hState = new float[2][1][64];
        cState = new float[2][1][64];
        for (int i = 0; i < context.length; i++) context[i] = 0f;
    }

    /** Process exactly 512 mono 16 kHz float samples in [-1, 1]; returns speech probability [0, 1]. */
    public synchronized float processChunk512(float[] chunk512) throws OrtException {
        if (session == null || env == null) return 0f;
        if (legacyV4) {
            return runV4(chunk512);
        }
        System.arraycopy(context, 0, inputWindow, 0, CONTEXT_SAMPLES);
        System.arraycopy(chunk512, 0, inputWindow, CONTEXT_SAMPLES, CHUNK_SAMPLES);
        System.arraycopy(inputWindow, CHUNK_SAMPLES, context, 0, CONTEXT_SAMPLES);

        long[] inShape = new long[]{1, CONTEXT_SAMPLES + CHUNK_SAMPLES};
        long[] stateShape = new long[]{2, 1, 128};
        float[] flatState = flatten(state);

        try (
            OnnxTensor inTensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(inputWindow), inShape);
            OnnxTensor stateTensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(flatState), stateShape);
            OnnxTensor srTensor = OnnxTensor.createTensor(env, LongBuffer.wrap(new long[]{SAMPLE_RATE}), new long[]{})
        ) {
            Map<String, OnnxTensor> inputs = new HashMap<>();
            inputs.put("input", inTensor);
            inputs.put("state", stateTensor);
            inputs.put("sr", srTensor);
            try (OrtSession.Result res = session.run(inputs)) {
                float[][] probOut = (float[][]) res.get(0).getValue();
                float[][][] nextState = (float[][][]) res.get(1).getValue();
                if (nextState != null) state = nextState;
                float p = (probOut != null && probOut.length > 0 && probOut[0].length > 0) ? probOut[0][0] : 0f;
                return Math.max(0f, Math.min(1f, Float.isFinite(p) ? p : 0f));
            }
        }
    }

    private float runV4(float[] chunk512) throws OrtException {
        long[] inShape = new long[]{1, CHUNK_SAMPLES};
        long[] hcShape = new long[]{2, 1, 64};
        try (
            OnnxTensor inTensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(chunk512), inShape);
            OnnxTensor hTensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(flatten(hState)), hcShape);
            OnnxTensor cTensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(flatten(cState)), hcShape);
            OnnxTensor srTensor = OnnxTensor.createTensor(env, LongBuffer.wrap(new long[]{SAMPLE_RATE}), new long[]{})
        ) {
            Map<String, OnnxTensor> inputs = new HashMap<>();
            inputs.put("input", inTensor);
            inputs.put("h", hTensor);
            inputs.put("c", cTensor);
            inputs.put("sr", srTensor);
            try (OrtSession.Result res = session.run(inputs)) {
                float[][] probOut = (float[][]) res.get(0).getValue();
                float[][][] nextH = (float[][][]) res.get(1).getValue();
                float[][][] nextC = (float[][][]) res.get(2).getValue();
                if (nextH != null) hState = nextH;
                if (nextC != null) cState = nextC;
                float p = (probOut != null && probOut.length > 0 && probOut[0].length > 0) ? probOut[0][0] : 0f;
                return Math.max(0f, Math.min(1f, Float.isFinite(p) ? p : 0f));
            }
        }
    }

    /** Executes real ONNX inference on silence and a 440 Hz tone to verify runtime health. */
    public synchronized SelfTestResult runSelfTest() {
        SelfTestResult out = new SelfTestResult();
        if (!isLoaded()) {
            out.ok = false;
            out.error = lastError.isEmpty() ? "Silero VAD not loaded." : lastError;
            return out;
        }
        try {
            reset();
            float[] silence = new float[CHUNK_SAMPLES];
            float[] tone = new float[CHUNK_SAMPLES];
            for (int i = 0; i < CHUNK_SAMPLES; i++) {
                tone[i] = (float) (0.5 * Math.sin(2.0 * Math.PI * 440.0 * i / SAMPLE_RATE));
            }
            long t0 = System.nanoTime();
            out.silenceProb = processChunk512(silence);
            out.toneProb = processChunk512(tone);
            out.latencyMs = (System.nanoTime() - t0) / 2_000_000.0;
            out.signature = getInputSignature();
            reset();
            out.ok = true;
            return out;
        } catch (Throwable t) {
            out.ok = false;
            out.error = t.getMessage();
            return out;
        }
    }

    private float[] flatten(float[][][] arr) {
        int d0 = arr.length;
        int d1 = arr[0].length;
        int d2 = arr[0][0].length;
        float[] flat = new float[d0 * d1 * d2];
        int p = 0;
        for (int i = 0; i < d0; i++) {
            for (int j = 0; j < d1; j++) {
                System.arraycopy(arr[i][j], 0, flat, p, d2);
                p += d2;
            }
        }
        return flat;
    }

    public synchronized void close() {
        if (session != null) {
            try {
                session.close();
            } catch (Exception ignored) {
            }
            session = null;
        }
        loadedPath = "";
    }

    public static class SelfTestResult {
        public boolean ok;
        public float silenceProb;
        public float toneProb;
        public double latencyMs;
        public String signature = "";
        public String error = "";
    }

    /** Prevent unused import warning while keeping API tidy. */
    private static final Map<String, Object> _UNUSED = Collections.emptyMap();
}
