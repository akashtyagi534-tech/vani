package com.akashtyagi.vani;

import android.service.voice.VoiceInteractionService;

/** Registers Vani as a selectable Android Digital Assistant. */
public class VaniVoiceInteractionService extends VoiceInteractionService {
    private static volatile boolean active = false;

    public static boolean isActive() {
        return active;
    }

    @Override
    public void onReady() {
        super.onReady();
        active = true;
    }

    @Override
    public void onShutdown() {
        active = false;
        super.onShutdown();
    }
}
