package com.akashtyagi.vani;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import java.io.File;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.util.HashMap;
import java.util.Map;

/**
 * Real ONNX Runtime wrapper for Apache-2.0 NVIDIA NeMo SpeakerNet
 * (`nemo_en_speakerverification_speakernet.onnx`, 16 kHz, [B, 64, T] + length [B] -> embs [B, 256]).
 */
public final class SpeakerNetVerifier implements AutoCloseable {
    public static final int EMBEDDING_DIM = 256;
    private final OrtEnvironment env;
    private final OrtSession session;

    public SpeakerNetVerifier(File modelFile) throws OrtException {
        this.env = OrtEnvironment.getEnvironment();
        OrtSession.SessionOptions opts = new OrtSession.SessionOptions();
        opts.setIntraOpNumThreads(2);
        this.session = env.createSession(modelFile.getAbsolutePath(), opts);
    }

    public float[] computeEmbedding(float[] pcm16k) throws OrtException {
        int[] framesOut = new int[1];
        float[] feats = MelFilterbank.extract(pcm16k, framesOut);
        int frames = framesOut[0];
        if (frames < 10) {
            throw new IllegalArgumentException("Audio clip too short for SpeakerNet (<100ms).");
        }
        long[] featShape = new long[]{1, MelFilterbank.NUM_MELS, frames};
        long[] lenShape = new long[]{1};
        try (
            OnnxTensor audioTensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(feats), featShape);
            OnnxTensor lenTensor = OnnxTensor.createTensor(env, LongBuffer.wrap(new long[]{frames}), lenShape)
        ) {
            Map<String, OnnxTensor> inputs = new HashMap<>();
            inputs.put("audio_signal", audioTensor);
            inputs.put("length", lenTensor);
            try (OrtSession.Result res = session.run(inputs)) {
                Object embVal = res.get("embs").orElseThrow(() -> new OrtException("Missing embs output")).getValue();
                float[] raw;
                if (embVal instanceof float[][]) {
                    raw = ((float[][]) embVal)[0];
                } else if (embVal instanceof float[]) {
                    raw = (float[]) embVal;
                } else {
                    throw new OrtException("Unexpected embs tensor type.");
                }
                return l2Normalize(raw);
            }
        }
    }

    public static float[] l2Normalize(float[] v) {
        double sumSq = 0.0;
        for (float x : v) sumSq += (double) x * x;
        double norm = Math.sqrt(sumSq);
        float[] out = new float[v.length];
        if (norm <= 1e-12) return out;
        for (int i = 0; i < v.length; i++) out[i] = (float) (v[i] / norm);
        return out;
    }

    public static float cosineSimilarity(float[] a, float[] b) {
        if (a == null || b == null || a.length != b.length || a.length == 0) return 0f;
        double dot = 0.0;
        double na = 0.0;
        double nb = 0.0;
        for (int i = 0; i < a.length; i++) {
            dot += (double) a[i] * b[i];
            na += (double) a[i] * a[i];
            nb += (double) b[i] * b[i];
        }
        double denom = Math.sqrt(na) * Math.sqrt(nb);
        return denom > 1e-12 ? (float) (dot / denom) : 0f;
    }

    @Override
    public void close() {
        try {
            session.close();
        } catch (Exception ignored) {
        }
    }
}
