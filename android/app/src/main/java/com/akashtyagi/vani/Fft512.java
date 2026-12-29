package com.akashtyagi.vani;

/**
 * In-place Radix-2 Cooley-Tukey 512-point FFT / real-FFT helper.
 * Matches numpy.fft.rfft / numpy.fft.irfft conventions used by DTLN-AEC (N=512, bins=257).
 */
public final class Fft512 {
    public static final int N = 512;
    public static final int BINS = N / 2 + 1; // 257

    private static final float[] COS_TABLE = new float[N / 2];
    private static final float[] SIN_TABLE = new float[N / 2];
    private static final int[] BIT_REV = new int[N];

    static {
        for (int i = 0; i < N / 2; i++) {
            double ang = -2.0 * Math.PI * i / N;
            COS_TABLE[i] = (float) Math.cos(ang);
            SIN_TABLE[i] = (float) Math.sin(ang);
        }
        int bits = 9; // log2(512)
        for (int i = 0; i < N; i++) {
            int rev = 0;
            int x = i;
            for (int b = 0; b < bits; b++) {
                rev = (rev << 1) | (x & 1);
                x >>>= 1;
            }
            BIT_REV[i] = rev;
        }
    }

    private Fft512() {}

    /** Forward complex FFT (length 512). */
    public static void fft(float[] re, float[] im) {
        for (int i = 0; i < N; i++) {
            int j = BIT_REV[i];
            if (j > i) {
                float tr = re[i];
                re[i] = re[j];
                re[j] = tr;
                float ti = im[i];
                im[i] = im[j];
                im[j] = ti;
            }
        }
        for (int size = 2; size <= N; size <<= 1) {
            int half = size >>> 1;
            int step = N / size;
            for (int i = 0; i < N; i += size) {
                int k = 0;
                for (int j = 0; j < half; j++) {
                    int even = i + j;
                    int odd = even + half;
                    float wr = COS_TABLE[k];
                    float wi = SIN_TABLE[k];
                    float tr = wr * re[odd] - wi * im[odd];
                    float ti = wr * im[odd] + wi * re[odd];
                    re[odd] = re[even] - tr;
                    im[odd] = im[even] - ti;
                    re[even] += tr;
                    im[even] += ti;
                    k += step;
                }
            }
        }
    }

    /** Inverse complex FFT (length 512), normalized by 1/N. */
    public static void ifft(float[] re, float[] im) {
        for (int i = 0; i < N; i++) im[i] = -im[i];
        fft(re, im);
        float invN = 1.0f / N;
        for (int i = 0; i < N; i++) {
            re[i] *= invN;
            im[i] = -im[i] * invN;
        }
    }

    /** Real forward FFT producing 257 bins + magnitudes. */
    public static void rfft(float[] time512, float[] outRe512, float[] outIm512, float[] outMag257) {
        System.arraycopy(time512, 0, outRe512, 0, N);
        for (int i = 0; i < N; i++) outIm512[i] = 0f;
        fft(outRe512, outIm512);
        for (int i = 0; i < BINS; i++) {
            float r = outRe512[i];
            float m = outIm512[i];
            outMag257[i] = (float) Math.sqrt(r * r + m * m);
        }
    }

    /** Apply real magnitude mask to 257 rfft bins, mirror Hermitian conjugate, and invert. */
    public static void applyMaskAndIrfft(float[] specRe512, float[] specIm512, float[] mask257, float[] outTime512, float[] workRe, float[] workIm) {
        for (int i = 0; i < BINS; i++) {
            float g = mask257[i];
            if (!Float.isFinite(g)) g = 0f;
            float r = specRe512[i] * g;
            float m = specIm512[i] * g;
            workRe[i] = r;
            workIm[i] = m;
            if (i > 0 && i < N / 2) {
                workRe[N - i] = r;
                workIm[N - i] = -m;
            }
        }
        // Nyquist & DC imaginary parts must stay 0 for real signal
        workIm[0] = 0f;
        workIm[N / 2] = 0f;
        ifft(workRe, workIm);
        System.arraycopy(workRe, 0, outTime512, 0, N);
    }
}
