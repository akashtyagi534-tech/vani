package com.akashtyagi.vani;

/**
 * 64-bin log-Mel filterbank extractor matching NVIDIA NeMo SpeakerNet ONNX metadata:
 * sample_rate=16000, feat_dim=64, window_size_ms=20 (320 samples),
 * window_stride_ms=10 (160 samples), window_type=hann, feature_normalize_type=per_feature.
 */
public final class MelFilterbank {
    public static final int SAMPLE_RATE = 16000;
    public static final int NUM_MELS = 64;
    public static final int WIN_LENGTH = 320; // 20 ms @ 16 kHz
    public static final int HOP_LENGTH = 160; // 10 ms @ 16 kHz
    private static final float PREEMPH = 0.97f;
    private static final float EPS = 1e-5f;
    private static final float LOG_FLOOR = 1e-10f;

    private static final float[] HANN = new float[WIN_LENGTH];
    private static final float[][] MEL_FILTERS = new float[NUM_MELS][Fft512.BINS];

    static {
        for (int i = 0; i < WIN_LENGTH; i++) {
            HANN[i] = (float) (0.5 * (1.0 - Math.cos(2.0 * Math.PI * i / (WIN_LENGTH - 1))));
        }
        buildSlaneyFilterbank();
    }

    private MelFilterbank() {}

    private static double hzToMel(double hz) {
        // HTK formula (matches standard NeMo AudioToMelSpectrogramPreprocessor mel_scale="htk")
        return 2595.0 * Math.log10(1.0 + hz / 700.0);
    }

    private static double melToHz(double mel) {
        return 700.0 * (Math.pow(10.0, mel / 2595.0) - 1.0);
    }

    private static void buildSlaneyFilterbank() {
        double fMin = 0.0;
        double fMax = SAMPLE_RATE / 2.0;
        double melMin = hzToMel(fMin);
        double melMax = hzToMel(fMax);
        double[] melPts = new double[NUM_MELS + 2];
        for (int i = 0; i < melPts.length; i++) {
            melPts[i] = melToHz(melMin + (melMax - melMin) * i / (NUM_MELS + 1));
        }
        double[] fftFreqs = new double[Fft512.BINS];
        for (int k = 0; k < Fft512.BINS; k++) {
            fftFreqs[k] = (SAMPLE_RATE * 0.5) * k / (Fft512.BINS - 1);
        }
        for (int m = 0; m < NUM_MELS; m++) {
            double left = melPts[m];
            double center = melPts[m + 1];
            double right = melPts[m + 2];
            for (int k = 0; k < Fft512.BINS; k++) {
                double f = fftFreqs[k];
                double w = 0.0;
                if (f >= left && f <= center && center > left) {
                    w = (f - left) / (center - left);
                } else if (f > center && f <= right && right > center) {
                    w = (right - f) / (right - center);
                }
                MEL_FILTERS[m][k] = (float) w;
            }
        }
    }

    /**
     * Converts normalized mono 16 kHz PCM samples [-1, 1] into a flat [NUM_MELS * frames]
     * tensor (layout [1, 64, T]) with per-feature zero-mean unit-variance normalization.
     */
    public static float[] extract(float[] pcm, int[] outFrames) {
        if (pcm == null || pcm.length < WIN_LENGTH) {
            outFrames[0] = 0;
            return new float[0];
        }
        int frames = 1 + (pcm.length - WIN_LENGTH) / HOP_LENGTH;
        if (frames <= 0) {
            outFrames[0] = 0;
            return new float[0];
        }
        outFrames[0] = frames;

        float[] pre = new float[pcm.length];
        pre[0] = pcm[0];
        for (int i = 1; i < pcm.length; i++) {
            pre[i] = pcm[i] - PREEMPH * pcm[i - 1];
        }

        float[] out = new float[NUM_MELS * frames];
        float[] frame512 = new float[Fft512.N];
        float[] re = new float[Fft512.N];
        float[] im = new float[Fft512.N];
        float[] mag = new float[Fft512.BINS];

        for (int t = 0; t < frames; t++) {
            int offset = t * HOP_LENGTH;
            for (int i = 0; i < Fft512.N; i++) {
                frame512[i] = i < WIN_LENGTH ? pre[offset + i] * HANN[i] : 0f;
            }
            Fft512.rfft(frame512, re, im, mag);
            for (int m = 0; m < NUM_MELS; m++) {
                float energy = 0f;
                float[] w = MEL_FILTERS[m];
                for (int k = 0; k < Fft512.BINS; k++) {
                    float p = mag[k] * mag[k];
                    energy += w[k] * p;
                }
                out[m * frames + t] = (float) Math.log(Math.max(energy, LOG_FLOOR));
            }
        }

        // Per-feature normalization (zero mean, unit std across time axis T per mel bin)
        for (int m = 0; m < NUM_MELS; m++) {
            int base = m * frames;
            double sum = 0.0;
            for (int t = 0; t < frames; t++) sum += out[base + t];
            double mean = sum / frames;
            double var = 0.0;
            for (int t = 0; t < frames; t++) {
                double d = out[base + t] - mean;
                var += d * d;
            }
            double std = Math.sqrt(var / Math.max(1, frames - 1)) + EPS;
            for (int t = 0; t < frames; t++) {
                out[base + t] = (float) ((out[base + t] - mean) / std);
            }
        }
        return out;
    }
}
