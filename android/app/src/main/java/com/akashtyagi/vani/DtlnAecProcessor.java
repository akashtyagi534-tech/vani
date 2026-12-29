package com.akashtyagi.vani;

import java.io.File;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import org.tensorflow.lite.Interpreter;

/**
 * Real Google LiteRT (TFLite API) dual-stage processor for official MIT DTLN-AEC
 * (breizhn/DTLN-aec, 16 kHz, block_len=512, block_shift=128).
 * Exact tensor ordering verified against upstream run_aec.py:
 *   stage1: in[0]=in_mag(1,1,257), in[1]=states_1(dynamic), in[2]=lpb_mag(1,1,257)
 *           out[0]=out_mask(1,1,257), out[1]=states_1
 *   stage2: in[0]=estimated(1,1,512), in[1]=states_2(dynamic), in[2]=lpb_time(1,1,512)
 *           out[0]=out_block(1,1,512), out[1]=states_2
 */
public class DtlnAecProcessor {
    public static final int BLOCK_LEN = 512;
    public static final int BLOCK_SHIFT = 128;
    public static final int BINS = 257;

    private Interpreter stage1;
    private Interpreter stage2;
    private int[] state1Shape = new int[0];
    private int[] state2Shape = new int[0];
    private float[] state1Flat = new float[0];
    private float[] state2Flat = new float[0];

    private final float[] inBuffer = new float[BLOCK_LEN];
    private final float[] lpbBuffer = new float[BLOCK_LEN];
    private final float[] outBuffer = new float[BLOCK_LEN];

    private final float[] micRe = new float[BLOCK_LEN];
    private final float[] micIm = new float[BLOCK_LEN];
    private final float[] micMag = new float[BINS];
    private final float[] lpbRe = new float[BLOCK_LEN];
    private final float[] lpbIm = new float[BLOCK_LEN];
    private final float[] lpbMag = new float[BINS];
    private final float[] maskOut = new float[BINS];
    private final float[] estimated = new float[BLOCK_LEN];
    private final float[] enhanced = new float[BLOCK_LEN];
    private final float[] workRe = new float[BLOCK_LEN];
    private final float[] workIm = new float[BLOCK_LEN];

    private ByteBuffer inMagBuf;
    private ByteBuffer lpbMagBuf;
    private ByteBuffer s1InBuf;
    private ByteBuffer maskOutBuf;
    private ByteBuffer s1OutBuf;

    private ByteBuffer estBuf;
    private ByteBuffer lpbTimeBuf;
    private ByteBuffer s2InBuf;
    private ByteBuffer enhOutBuf;
    private ByteBuffer s2OutBuf;

    private String lastError = "";

    private static ByteBuffer allocFloats(int count) {
        return ByteBuffer.allocateDirect(count * 4).order(ByteOrder.nativeOrder());
    }

    private static int product(int[] shape) {
        int p = 1;
        for (int v : shape) p *= Math.max(1, v);
        return p;
    }

    public synchronized boolean load(File stage1File, File stage2File) {
        close();
        if (stage1File == null || !stage1File.exists() || stage2File == null || !stage2File.exists()) {
            lastError = "Both DTLN-AEC stage 1 and stage 2 .tflite files are required.";
            return false;
        }
        try {
            Interpreter.Options opts = new Interpreter.Options();
            opts.setNumThreads(1);
            stage1 = new Interpreter(stage1File, opts);
            stage2 = new Interpreter(stage2File, opts);
            stage1.allocateTensors();
            stage2.allocateTensors();

            state1Shape = stage1.getInputTensor(1).shape();
            state2Shape = stage2.getInputTensor(1).shape();
            int s1Count = product(state1Shape);
            int s2Count = product(state2Shape);
            state1Flat = new float[s1Count];
            state2Flat = new float[s2Count];

            inMagBuf = allocFloats(BINS);
            lpbMagBuf = allocFloats(BINS);
            s1InBuf = allocFloats(s1Count);
            maskOutBuf = allocFloats(BINS);
            s1OutBuf = allocFloats(s1Count);

            estBuf = allocFloats(BLOCK_LEN);
            lpbTimeBuf = allocFloats(BLOCK_LEN);
            s2InBuf = allocFloats(s2Count);
            enhOutBuf = allocFloats(BLOCK_LEN);
            s2OutBuf = allocFloats(s2Count);

            reset();
            lastError = "";
            return true;
        } catch (Throwable t) {
            lastError = "LiteRT DTLN load failed: " + t.getMessage();
            close();
            return false;
        }
    }

    public synchronized boolean isLoaded() {
        return stage1 != null && stage2 != null;
    }

    public synchronized String getLastError() {
        return lastError;
    }

    public synchronized String getShapeSummary() {
        if (!isLoaded()) return "not loaded";
        return "s1=" + Arrays.toString(state1Shape) + " s2=" + Arrays.toString(state2Shape);
    }

    public synchronized void reset() {
        Arrays.fill(state1Flat, 0f);
        Arrays.fill(state2Flat, 0f);
        Arrays.fill(inBuffer, 0f);
        Arrays.fill(lpbBuffer, 0f);
        Arrays.fill(outBuffer, 0f);
    }

    /** Process one 128-sample (8 ms) hop and return enhanced 128-sample output. */
    public synchronized float[] processHop128(float[] mic128, float[] lpb128, float[] out128) {
        if (!isLoaded()) {
            System.arraycopy(mic128, 0, out128, 0, BLOCK_SHIFT);
            return out128;
        }
        System.arraycopy(inBuffer, BLOCK_SHIFT, inBuffer, 0, BLOCK_LEN - BLOCK_SHIFT);
        System.arraycopy(mic128, 0, inBuffer, BLOCK_LEN - BLOCK_SHIFT, BLOCK_SHIFT);

        System.arraycopy(lpbBuffer, BLOCK_SHIFT, lpbBuffer, 0, BLOCK_LEN - BLOCK_SHIFT);
        if (lpb128 != null) {
            System.arraycopy(lpb128, 0, lpbBuffer, BLOCK_LEN - BLOCK_SHIFT, BLOCK_SHIFT);
        } else {
            Arrays.fill(lpbBuffer, BLOCK_LEN - BLOCK_SHIFT, BLOCK_LEN, 0f);
        }

        Fft512.rfft(inBuffer, micRe, micIm, micMag);
        Fft512.rfft(lpbBuffer, lpbRe, lpbIm, lpbMag);

        writeFloats(inMagBuf, micMag);
        writeFloats(lpbMagBuf, lpbMag);
        writeFloats(s1InBuf, state1Flat);
        maskOutBuf.rewind();
        s1OutBuf.rewind();

        Object[] in1 = new Object[]{inMagBuf, s1InBuf, lpbMagBuf};
        Map<Integer, Object> out1 = new HashMap<>();
        out1.put(0, maskOutBuf);
        out1.put(1, s1OutBuf);
        stage1.runForMultipleInputsOutputs(in1, out1);

        readFloats(maskOutBuf, maskOut);
        readFloats(s1OutBuf, state1Flat);

        Fft512.applyMaskAndIrfft(micRe, micIm, maskOut, estimated, workRe, workIm);

        writeFloats(estBuf, estimated);
        writeFloats(lpbTimeBuf, lpbBuffer);
        writeFloats(s2InBuf, state2Flat);
        enhOutBuf.rewind();
        s2OutBuf.rewind();

        Object[] in2 = new Object[]{estBuf, s2InBuf, lpbTimeBuf};
        Map<Integer, Object> out2 = new HashMap<>();
        out2.put(0, enhOutBuf);
        out2.put(1, s2OutBuf);
        stage2.runForMultipleInputsOutputs(in2, out2);

        readFloats(enhOutBuf, enhanced);
        readFloats(s2OutBuf, state2Flat);

        System.arraycopy(outBuffer, BLOCK_SHIFT, outBuffer, 0, BLOCK_LEN - BLOCK_SHIFT);
        Arrays.fill(outBuffer, BLOCK_LEN - BLOCK_SHIFT, BLOCK_LEN, 0f);
        for (int i = 0; i < BLOCK_LEN; i++) {
            float v = enhanced[i];
            if (Float.isFinite(v)) outBuffer[i] += v;
        }
        System.arraycopy(outBuffer, 0, out128, 0, BLOCK_SHIFT);
        return out128;
    }

    public synchronized SelfTestResult runSelfTest() {
        SelfTestResult out = new SelfTestResult();
        if (!isLoaded()) {
            out.ok = false;
            out.error = lastError.isEmpty() ? "DTLN-AEC models not loaded." : lastError;
            return out;
        }
        try {
            reset();
            float[] mic = new float[BLOCK_SHIFT];
            float[] lpb = new float[BLOCK_SHIFT];
            float[] res = new float[BLOCK_SHIFT];
            long t0 = System.nanoTime();
            double inEnergy = 0;
            double outEnergy = 0;
            for (int blk = 0; blk < 4; blk++) {
                for (int i = 0; i < BLOCK_SHIFT; i++) {
                    int idx = blk * BLOCK_SHIFT + i;
                    float echo = (float) (0.35 * Math.sin(2.0 * Math.PI * 500.0 * idx / 16000.0));
                    lpb[i] = echo;
                    mic[i] = echo;
                    inEnergy += mic[i] * mic[i];
                }
                processHop128(mic, lpb, res);
                for (float v : res) outEnergy += v * v;
            }
            out.latencyMs = (System.nanoTime() - t0) / 4_000_000.0;
            out.inRms = Math.sqrt(inEnergy / (4.0 * BLOCK_SHIFT));
            out.outRms = Math.sqrt(outEnergy / (4.0 * BLOCK_SHIFT));
            out.shapes = getShapeSummary();
            reset();
            out.ok = true;
            return out;
        } catch (Throwable t) {
            out.ok = false;
            out.error = t.getMessage();
            return out;
        }
    }

    private void writeFloats(ByteBuffer buf, float[] src) {
        buf.rewind();
        buf.asFloatBuffer().put(src);
        buf.rewind();
    }

    private void readFloats(ByteBuffer buf, float[] dst) {
        buf.rewind();
        buf.asFloatBuffer().get(dst);
        buf.rewind();
    }

    public synchronized void close() {
        if (stage1 != null) {
            try {
                stage1.close();
            } catch (Exception ignored) {
            }
            stage1 = null;
        }
        if (stage2 != null) {
            try {
                stage2.close();
            } catch (Exception ignored) {
            }
            stage2 = null;
        }
    }

    public static class SelfTestResult {
        public boolean ok;
        public double latencyMs;
        public double inRms;
        public double outRms;
        public String shapes = "";
        public String error = "";
    }
}
