package com.akashtyagi.vani;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register the local Capacitor plugins before the bridge is created in super.onCreate().
        registerPlugin(VaniHttpPlugin.class);
        registerPlugin(VaniSecurePlugin.class);
        registerPlugin(VaniSpeechPlugin.class);
        registerPlugin(VaniTtsPlugin.class);
        registerPlugin(VaniToolsPlugin.class);
        registerPlugin(VaniAutomationPlugin.class);
        registerPlugin(VaniModelPlugin.class);
        registerPlugin(VaniAudioEnginePlugin.class);
        registerPlugin(VaniTermuxPlugin.class);
        registerPlugin(VaniBiometricPlugin.class);
        registerPlugin(VaniVoskPlugin.class);
        registerPlugin(VaniSpeakerIdPlugin.class);
        registerPlugin(VaniFaceSecurityPlugin.class);
        registerPlugin(VaniNeuralTtsPlugin.class);
        registerPlugin(VaniWakeWordStudioPlugin.class);
        registerPlugin(VaniAvatarPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().setBackgroundColor(Color.parseColor("#E6EEF8"));
        }
        WindowInsetsControllerCompat controller =
            new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(true);
        controller.setAppearanceLightNavigationBars(true);
    }
}
