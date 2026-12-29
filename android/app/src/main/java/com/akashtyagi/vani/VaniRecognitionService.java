package com.akashtyagi.vani;

import android.content.Intent;
import android.speech.RecognitionService;
import android.speech.SpeechRecognizer;

/** Minimal RecognitionService required for VoiceInteractionService registration. */
public class VaniRecognitionService extends RecognitionService {
    @Override
    protected void onStartListening(Intent recognizerIntent, Callback listener) {
        try {
            listener.error(SpeechRecognizer.ERROR_CLIENT);
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onCancel(Callback listener) {
        // Nothing active.
    }

    @Override
    protected void onStopListening(Callback listener) {
        // Nothing active.
    }
}
