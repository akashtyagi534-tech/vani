package com.akashtyagi.vani;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.regex.Pattern;

/**
 * Explicit-authorization Termux IPC bridge (`com.termux.RUN_COMMAND`).
 * NEVER executes arbitrary commands silently:
 *   - Requires `com.termux` installed AND `com.termux.permission.RUN_COMMAND` granted.
 *   - Requires `confirmed: true` from the user confirmation dialog.
 *   - Blocks dangerous system patterns defensively in native Java as well as JS.
 */
@CapacitorPlugin(name = "VaniTermux")
public class VaniTermuxPlugin extends Plugin {
    private static final String TERMUX_PKG = "com.termux";
    private static final String RUN_CMD_PERM = "com.termux.permission.RUN_COMMAND";
    private static final String RUN_CMD_ACTION = "com.termux.RUN_COMMAND";
    private static final String TERMUX_SERVICE = "com.termux.app.RunCommandService";

    private static final Pattern[] BLOCKED = new Pattern[]{
        Pattern.compile("\\brm\\s+-[a-z]*r[a-z]*f\\s+/?(\\s|$|\\*)", Pattern.CASE_INSENSITIVE),
        Pattern.compile("\\bmkfs\\b", Pattern.CASE_INSENSITIVE),
        Pattern.compile("\\bdd\\s+if=", Pattern.CASE_INSENSITIVE),
        Pattern.compile("\\bchmod\\s+(-R\\s+)?777\\s+/", Pattern.CASE_INSENSITIVE),
        Pattern.compile(":\\(\\)\\s*\\{\\s*:\\|:&\\s*\\}\\s*;:"),
        Pattern.compile("\\b(curl|wget)\\b[^|]*\\|\\s*(sh|bash|zsh)\\b", Pattern.CASE_INSENSITIVE),
        Pattern.compile("\\b(reboot|shutdown|poweroff)\\b", Pattern.CASE_INSENSITIVE),
        Pattern.compile("\\bsu\\s+-c\\b", Pattern.CASE_INSENSITIVE),
    };

    private boolean isTermuxInstalled(Context ctx) {
        try {
            ctx.getPackageManager().getPackageInfo(TERMUX_PKG, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        Context ctx = getContext();
        boolean installed = isTermuxInstalled(ctx);
        boolean perm = ContextCompat.checkSelfPermission(ctx, RUN_CMD_PERM) == PackageManager.PERMISSION_GRANTED;
        JSObject out = new JSObject();
        out.put("installed", installed);
        out.put("permissionGranted", perm);
        call.resolve(out);
    }

    private static final String[] ALLOW_PREFIXES = new String[]{
        "echo ", "echo", "ls", "ls ", "pwd", "date", "whoami", "uname", "uname ",
        "cat ", "head ", "tail ", "wc ", "grep ", "df", "df ", "free", "free ",
        "uptime", "python3 --version", "node -v", "pnpm -v", "git status", "git log",
        "termux-battery-status", "termux-wifi-connectioninfo", "pkg list-installed"
    };

    private static final Pattern SHELL_CHAIN = Pattern.compile("[;|`]|\\$\\(|&&|\\|\\|");

    private static boolean isAllowlisted(String cmd) {
        if (SHELL_CHAIN.matcher(cmd).find()) return false;
        for (String p : ALLOW_PREFIXES) {
            if (cmd.equals(p.trim()) || cmd.startsWith(p)) return true;
        }
        return false;
    }

    @PluginMethod
    public void runCommand(PluginCall call) {
        Context ctx = getContext();
        if (!Boolean.TRUE.equals(call.getBoolean("confirmed", false))) {
            call.reject("Explicit user confirmation is required before running any Termux command.");
            return;
        }
        boolean strictAllowlist = !Boolean.FALSE.equals(call.getBoolean("strictAllowlist", true));
        String cmd = call.getString("command", "");
        if (cmd == null || cmd.trim().isEmpty()) {
            call.reject("Command is empty.");
            return;
        }
        String clean = cmd.trim();
        if (clean.length() > 500) {
            call.reject("Command too long (>500 chars).");
            return;
        }
        for (Pattern p : BLOCKED) {
            if (p.matcher(clean).find()) {
                call.reject("Dangerous command blocked by Vani security policy.");
                return;
            }
        }
        if (strictAllowlist && !isAllowlisted(clean)) {
            call.reject("Command is not in Vani's strict safe Termux allowlist.");
            return;
        }
        if (!isTermuxInstalled(ctx)) {
            call.reject("Termux app is not installed.");
            return;
        }
        if (ContextCompat.checkSelfPermission(ctx, RUN_CMD_PERM) != PackageManager.PERMISSION_GRANTED) {
            call.reject("com.termux.permission.RUN_COMMAND permission not granted.");
            return;
        }
        Intent intent = new Intent(RUN_CMD_ACTION);
        intent.setClassName(TERMUX_PKG, TERMUX_SERVICE);
        intent.putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash");
        intent.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[]{"-lc", clean});
        intent.putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home");
        intent.putExtra("com.termux.RUN_COMMAND_BACKGROUND", false);
        try {
            ctx.startService(intent);
            JSObject out = new JSObject();
            out.put("dispatched", true);
            out.put("command", clean);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Termux IPC dispatch failed: " + e.getMessage());
        }
    }
}
