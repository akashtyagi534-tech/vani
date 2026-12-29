package com.akashtyagi.vani;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native OS BiometricPrompt plugin (API 28+, zero external dependencies).
 * Provides honest hardware biometric/device-credential verification for Vani App Lock.
 * Note: custom ML FaceNet/ArcFace recognition weights are NOT bundled.
 */
@CapacitorPlugin(name = "VaniBiometric")
public class VaniBiometricPlugin extends Plugin {
    @PluginMethod
    public void isAvailable(PluginCall call) {
        Context ctx = getContext();
        KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
        boolean secure = km != null && km.isDeviceSecure();
        JSObject out = new JSObject();
        out.put("available", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && secure);
        out.put("deviceSecure", secure);
        out.put("sdkSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P);
        call.resolve(out);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            call.reject("BiometricPrompt requires Android 9 (API 28) or higher.");
            return;
        }
        String title = call.getString("title", "Unlock Vani");
        String subtitle = call.getString("subtitle", "Verify with fingerprint, face or PIN");
        getActivity().runOnUiThread(() -> {
            try {
                BiometricPrompt.Builder b = new BiometricPrompt.Builder(getActivity())
                    .setTitle(title)
                    .setSubtitle(subtitle);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    b.setAllowedAuthenticators(
                        android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK
                            | android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
                    );
                } else {
                    b.setNegativeButton("Cancel", ContextCompat.getMainExecutor(getActivity()),
                        (DialogInterface d, int w) -> call.reject("Cancelled by user."));
                }
                CancellationSignal sig = new CancellationSignal();
                b.build().authenticate(sig, ContextCompat.getMainExecutor(getActivity()),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            JSObject out = new JSObject();
                            out.put("authenticated", true);
                            call.resolve(out);
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, CharSequence errString) {
                            call.reject(errString != null ? errString.toString() : "Authentication failed.");
                        }
                    });
            } catch (Exception e) {
                call.reject("Biometric prompt failed: " + e.getMessage());
            }
        });
    }
}
