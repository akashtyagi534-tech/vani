package com.akashtyagi.vani;

import android.content.SharedPreferences;
import android.nfc.cardemulation.HostApduService;
import android.os.Bundle;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Opt-in Android NFC Host Card Emulation (HCE) service for Vani.
 * Shares a user-configured UTF-8 contact/note card ONLY when explicitly enabled.
 * Hardware support is checked honestly via NfcAdapter.getDefaultAdapter().
 */
public class VaniHceService extends HostApduService {
    public static final String KEY_NFC_ENABLED = "nfc_hce_enabled";
    public static final String KEY_NFC_PAYLOAD = "nfc_hce_payload";

    // SELECT AID APDU prefix for custom AID F056414E4901 ("VANI" + 01)
    private static final byte[] SELECT_VANI_APDU = new byte[]{
        (byte) 0x00, (byte) 0xA4, (byte) 0x04, (byte) 0x00,
        (byte) 0x06,
        (byte) 0xF0, (byte) 0x56, (byte) 0x41, (byte) 0x4E, (byte) 0x49, (byte) 0x01
    };
    private static final byte[] SW_OK = new byte[]{(byte) 0x90, (byte) 0x00};
    private static final byte[] SW_DISABLED = new byte[]{(byte) 0x69, (byte) 0x85};
    private static final byte[] SW_UNKNOWN = new byte[]{(byte) 0x6A, (byte) 0x82};

    @Override
    public byte[] processCommandApdu(byte[] commandApdu, Bundle extras) {
        if (commandApdu == null || commandApdu.length < SELECT_VANI_APDU.length) return SW_UNKNOWN;
        byte[] prefix = Arrays.copyOfRange(commandApdu, 0, SELECT_VANI_APDU.length);
        if (!Arrays.equals(prefix, SELECT_VANI_APDU)) return SW_UNKNOWN;

        SharedPreferences sp = getSharedPreferences(VaniForegroundService.PREFS_NAME, MODE_PRIVATE);
        if (!sp.getBoolean(KEY_NFC_ENABLED, false)) return SW_DISABLED;

        String payload = sp.getString(KEY_NFC_PAYLOAD, "Vani Card");
        if (payload == null) payload = "Vani Card";
        byte[] data = truncateUtf8(payload, 240);
        byte[] resp = Arrays.copyOf(data, data.length + 2);
        resp[data.length] = SW_OK[0];
        resp[data.length + 1] = SW_OK[1];
        return resp;
    }

    /** Truncate UTF-8 safely on a character boundary so Devanagari never exceeds short APDU limits. */
    static byte[] truncateUtf8(String text, int maxBytes) {
        byte[] full = text.getBytes(StandardCharsets.UTF_8);
        if (full.length <= maxBytes) return full;
        int end = maxBytes;
        while (end > 0 && (full[end] & 0xC0) == 0x80) end--;
        return Arrays.copyOf(full, end);
    }

    @Override
    public void onDeactivated(int reason) {
        // Nothing persisted across NFC sessions.
    }
}
