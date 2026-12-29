package com.akashtyagi.vani;

import java.io.File;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
import org.tensorflow.lite.Interpreter;

/**
 * Pluggable wake-word classifier slot for Vani.
 * Loads a user-supplied trained "Hey Vani" TFLite model from
 * filesDir/vani_models/hey_vani_wakeword/model.tflite if present.
 * Never fabricates detections or impersonates another wake word when no model exists.
 */
public class VaniWakeWordEngine {
    private Interpreter interpreter;
    private int[] inputShape = new int[0];
    private ByteBuffer inputBuf;
    private ByteBuffer outputBuf;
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
            inputShape = interpreter.getInputTensor(0).shape();
            int inCount = 1;
            for (int v : inputShape) inCount *= Math.max(1, v);
            int[] outShape = interpreter.getOutputTensor(0).shape();
            int outCount = 1;
            for (int v : outShape) outCount *= Math.max(1, v);
            inputBuf = ByteBuffer.allocateDirect(inCount * 4).order(ByteOrder.nativeOrder());
            outputBuf = ByteBuffer.allocateDirect(outCount * 4).order(ByteOrder.nativeOrder());
            lastError = "";
            return true;
        } catch (Throwable t) {
            lastError = "Wake-word model load failed: " + t.getMessage();
            close();
            return false;
        }
    }

    public synchronized boolean isLoaded() {
        return interpreter != null;
    }

    public synchronized String getStatusMessage() {
        if (isLoaded()) return "custom-tflite loaded " + Arrays.toString(inputShape);
        return lastError.isEmpty()
            ? "No trained Hey Vani neural .tflite model installed; using SpeechRecognizer fallback while app is open."
            : lastError;
    }

    public synchronized float score(float[] features) {
        if (interpreter == null || inputBuf == null || outputBuf == null) return 0f;
        inputBuf.rewind();
        int cap = inputBuf.capacity() / 4;
        int n = Math.min(cap, features.length);
        inputBuf.asFloatBuffer().put(features, 0, n);
        outputBuf.rewind();
        interpreter.run(inputBuf, outputBuf);
        outputBuf.rewind();
        float val = outputBuf.asFloatBuffer().get(0);
        return Float.isFinite(val) ? val : 0f;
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
    }
}
