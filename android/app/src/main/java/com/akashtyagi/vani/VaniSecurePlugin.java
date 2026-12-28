package com.akashtyagi.vani;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * VaniSecure — tiny Android Keystore backed secret store for BYOK API keys.
 *
 * Values are encrypted with an AES-256-GCM key that lives inside the Android Keystore
 * (hardware backed where available) and can never be exported. Only the random IV and
 * ciphertext are written to app-private SharedPreferences. Nothing here is ever written
 * to the WebView's localStorage, logs, or cloud backups (allowBackup=false).
 */
@CapacitorPlugin(name = "VaniSecure")
public class VaniSecurePlugin extends Plugin {

    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "vani.secrets.v1";
    private static final String PREFS_NAME = "vani_secure";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_TAG_BITS = 128;

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private synchronized SecretKey getOrCreateKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);
        Key existing = keyStore.getKey(KEY_ALIAS, null);
        if (existing instanceof SecretKey) {
            return (SecretKey) existing;
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
        generator.init(
            new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return generator.generateKey();
    }

    @PluginMethod
    public void get(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty()) {
            call.reject("Missing key name", "bad_request");
            return;
        }
        try {
            String stored = prefs().getString(key, null);
            JSObject res = new JSObject();
            if (stored == null) {
                call.resolve(res);
                return;
            }
            String[] parts = stored.split(":", 2);
            if (parts.length != 2) {
                call.resolve(res);
                return;
            }
            byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
            byte[] cipherText = Base64.decode(parts[1], Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), new GCMParameterSpec(GCM_TAG_BITS, iv));
            byte[] plain = cipher.doFinal(cipherText);
            res.put("value", new String(plain, StandardCharsets.UTF_8));
            call.resolve(res);
        } catch (Exception ex) {
            // A value that can no longer be decrypted (for example, restored from another device)
            // is treated as absent instead of crashing the app.
            call.resolve(new JSObject());
        }
    }

    @PluginMethod
    public void set(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || key.isEmpty()) {
            call.reject("Missing key name", "bad_request");
            return;
        }
        if (value == null || value.isEmpty()) {
            removeInternal(key);
            call.resolve(new JSObject().put("ok", true));
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            byte[] cipherText = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            String encoded =
                Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(cipherText, Base64.NO_WRAP);
            boolean saved = prefs().edit().putString(key, encoded).commit();
            if (!saved) {
                call.reject("Could not save secret", "secure_storage_error");
                return;
            }
            call.resolve(new JSObject().put("ok", true));
        } catch (Exception ex) {
            call.reject("Could not encrypt secret", "secure_storage_error", ex);
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty()) {
            call.reject("Missing key name", "bad_request");
            return;
        }
        removeInternal(key);
        call.resolve(new JSObject().put("ok", true));
    }

    private void removeInternal(String key) {
        prefs().edit().remove(key).commit();
    }
}
