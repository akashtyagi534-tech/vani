package com.akashtyagi.vani;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/**
 * Re-starts Vani foreground voice service on device boot ONLY if the user opted in.
 */
public class VaniBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        SharedPreferences prefs = context.getSharedPreferences(VaniForegroundService.PREFS_NAME, Context.MODE_PRIVATE);
        if (prefs.getBoolean(VaniForegroundService.KEY_AUTO_BOOT, false)) {
            try {
                VaniForegroundService.startService(context);
            } catch (Exception ignored) {
            }
        }
    }
}
