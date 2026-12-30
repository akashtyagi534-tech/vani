package com.akashtyagi.vani;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Path;
import android.os.Build;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Opt-in AccessibilityService for Vani.
 * Provides on-screen text reading, label lookup tapping, text entry and navigation
 * ONLY when the user explicitly enables Vani in Android Settings -> Accessibility.
 * Automatically pauses automation on common payment/banking apps when Payment Guard is on.
 */
public class VaniAccessibilityService extends AccessibilityService {
    private static volatile VaniAccessibilityService instance;
    private static volatile boolean paymentGuardEnabled = true;
    private static final AtomicBoolean automationCancelled = new AtomicBoolean(false);

    private static final Set<String> PAYMENT_PACKAGES = new HashSet<>(Arrays.asList(
        "com.google.android.apps.nbu.paisa.user",
        "com.phonepe.app",
        "net.one97.paytm",
        "in.org.npci.upiapp",
        "in.amazon.mShop.android.shopping",
        "com.csam.icici.bank.imobile",
        "com.sbi.lotusintouch",
        "com.axis.mobile",
        "com.snapwork.hdfc"
    ));

    public static boolean isRunning() {
        return instance != null;
    }

    public static VaniAccessibilityService getInstance() {
        return instance;
    }

    public static void setPaymentGuardEnabled(boolean enabled) {
        paymentGuardEnabled = enabled;
    }

    public static boolean isPaymentGuardEnabled() {
        return paymentGuardEnabled;
    }

    public static void stopAutomation() {
        automationCancelled.set(true);
    }

    public static void resetAutomationCancel() {
        automationCancelled.set(false);
    }

    public static boolean isAutomationCancelled() {
        return automationCancelled.get();
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // Passive only — no background scraping or logging. Actions run strictly on user/tool command.
    }

    @Override
    public void onInterrupt() {
        // No continuous action loop to interrupt.
    }

    @Override
    public boolean onUnbind(Intent intent) {
        if (instance == this) instance = null;
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        super.onDestroy();
    }

    private boolean isBlockedByPaymentGuard(AccessibilityNodeInfo root) {
        if (!paymentGuardEnabled || root == null || root.getPackageName() == null) return false;
        String pkg = root.getPackageName().toString();
        return PAYMENT_PACKAGES.contains(pkg);
    }

    public String readScreenText() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return "";
        if (isBlockedByPaymentGuard(root)) {
            return "[Payment Guard] Financial app open hai — screen reading paused.";
        }
        StringBuilder sb = new StringBuilder();
        collectText(root, sb, 0);
        return sb.toString().trim();
    }

    private void collectText(AccessibilityNodeInfo node, StringBuilder out, int depth) {
        if (node == null || depth > 24 || out.length() > 8000) return;
        if (!node.isPassword()) {
            CharSequence t = node.getText();
            CharSequence d = node.getContentDescription();
            if (t != null && t.length() > 0) {
                out.append(t).append('\n');
            } else if (d != null && d.length() > 0) {
                out.append(d).append('\n');
            }
        }
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) collectText(child, out, depth + 1);
        }
    }

    public JSONArray listVisibleActions() {
        JSONArray arr = new JSONArray();
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || isBlockedByPaymentGuard(root)) return arr;
        collectActions(root, arr, 0);
        return arr;
    }

    private void collectActions(AccessibilityNodeInfo node, JSONArray out, int depth) {
        if (node == null || depth > 20 || out.length() >= 40) return;
        if (!node.isPassword() && (node.isClickable() || node.isScrollable() || node.isEditable()) && node.isEnabled()) {
            CharSequence t = node.getText();
            CharSequence d = node.getContentDescription();
            String label = (t != null && t.length() > 0) ? t.toString().trim()
                : (d != null && d.length() > 0) ? d.toString().trim() : "";
            if (!label.isEmpty() && label.length() <= 80) {
                JSONObject o = new JSONObject();
                try {
                    o.put("label", label);
                    o.put("kind", node.isEditable() ? "input" : node.isScrollable() ? "scroll" : "tap");
                    out.put(o);
                } catch (Exception ignored) {
                }
            }
        }
        int count = node.getChildCount();
        for (int i = 0; i < count && out.length() < 40; i++) {
            collectActions(node.getChild(i), out, depth + 1);
        }
    }

    public boolean tapByText(String label) {
        if (label == null || label.trim().isEmpty()) return false;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || isBlockedByPaymentGuard(root)) return false;
        String target = label.trim().toLowerCase(Locale.ROOT);
        List<AccessibilityNodeInfo> candidates = new ArrayList<>();
        findNodesByLabel(root, target, candidates, 0);
        for (AccessibilityNodeInfo node : candidates) {
            AccessibilityNodeInfo clickable = findClickableParent(node);
            if (clickable != null && clickable.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
                return true;
            }
        }
        return false;
    }

    private void findNodesByLabel(AccessibilityNodeInfo node, String target, List<AccessibilityNodeInfo> out, int depth) {
        if (node == null || depth > 24) return;
        String t = node.getText() != null ? node.getText().toString().toLowerCase(Locale.ROOT) : "";
        String d = node.getContentDescription() != null ? node.getContentDescription().toString().toLowerCase(Locale.ROOT) : "";
        if (t.equals(target) || d.equals(target)) {
            out.add(0, node);
        } else if ((!t.isEmpty() && t.contains(target)) || (!d.isEmpty() && d.contains(target))) {
            out.add(node);
        }
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            findNodesByLabel(node.getChild(i), target, out, depth + 1);
        }
    }

    private AccessibilityNodeInfo findClickableParent(AccessibilityNodeInfo node) {
        AccessibilityNodeInfo cur = node;
        int guard = 0;
        while (cur != null && guard < 8) {
            if (cur.isClickable() && cur.isEnabled()) return cur;
            cur = cur.getParent();
            guard++;
        }
        return node;
    }

    public boolean typeText(String text) {
        if (text == null) return false;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || isBlockedByPaymentGuard(root)) return false;
        AccessibilityNodeInfo target = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (target == null || !target.isEditable()) {
            target = findFirstEditable(root, 0);
        }
        if (target == null) return false;
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        return target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
    }

    private AccessibilityNodeInfo findFirstEditable(AccessibilityNodeInfo node, int depth) {
        if (node == null || depth > 24) return null;
        if (node.isEditable() && node.isEnabled()) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo found = findFirstEditable(node.getChild(i), depth + 1);
            if (found != null) return found;
        }
        return null;
    }

    public boolean goBack() {
        return performGlobalAction(GLOBAL_ACTION_BACK);
    }

    public boolean pressHome() {
        return performGlobalAction(GLOBAL_ACTION_HOME);
    }

    public boolean openRecents() {
        return performGlobalAction(GLOBAL_ACTION_RECENTS);
    }

    public boolean openNotificationsShade() {
        return performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS);
    }

    public boolean openQuickSettings() {
        return performGlobalAction(GLOBAL_ACTION_QUICK_SETTINGS);
    }

    public boolean takeScreenshot() {
        if (Build.VERSION.SDK_INT >= 30) {
            return performGlobalAction(GLOBAL_ACTION_TAKE_SCREENSHOT);
        }
        return false;
    }

    public boolean scrollScreen(String direction) {
        if (automationCancelled.getAndSet(false)) return false;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || isBlockedByPaymentGuard(root)) return false;
        String dir = direction == null ? "down" : direction.trim().toLowerCase(Locale.ROOT);
        if ("left".equals(dir) || "right".equals(dir)) {
            return dispatchHorizontalSwipe("left".equals(dir));
        }
        boolean forward = !"up".equals(dir) && !"backward".equals(dir);
        int action = forward ? AccessibilityNodeInfo.ACTION_SCROLL_FORWARD : AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD;
        AccessibilityNodeInfo scroller = findFirstScrollable(root, action, 0);
        if (scroller != null && scroller.performAction(action)) {
            return true;
        }
        return dispatchVerticalSwipe(forward);
    }

    private boolean dispatchHorizontalSwipe(boolean scrollLeft) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        float y = dm.heightPixels * 0.5f;
        float startX = scrollLeft ? dm.widthPixels * 0.80f : dm.widthPixels * 0.20f;
        float endX = scrollLeft ? dm.widthPixels * 0.20f : dm.widthPixels * 0.80f;
        Path path = new Path();
        path.moveTo(startX, y);
        path.lineTo(endX, y);
        GestureDescription.StrokeDescription stroke = new GestureDescription.StrokeDescription(path, 0, 260);
        return dispatchGesture(new GestureDescription.Builder().addStroke(stroke).build(), null, null);
    }

    private boolean dispatchVerticalSwipe(boolean scrollDown) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        float x = dm.widthPixels * 0.5f;
        float startY = scrollDown ? dm.heightPixels * 0.72f : dm.heightPixels * 0.30f;
        float endY = scrollDown ? dm.heightPixels * 0.28f : dm.heightPixels * 0.72f;
        Path path = new Path();
        path.moveTo(x, startY);
        path.lineTo(x, endY);
        GestureDescription.StrokeDescription stroke = new GestureDescription.StrokeDescription(path, 0, 280);
        return dispatchGesture(new GestureDescription.Builder().addStroke(stroke).build(), null, null);
    }

    private AccessibilityNodeInfo findFirstScrollable(AccessibilityNodeInfo node, int action, int depth) {
        if (node == null || depth > 24) return null;
        if (node.isScrollable() && node.isEnabled()) {
            if (node.getActionList() != null) {
                for (AccessibilityNodeInfo.AccessibilityAction act : node.getActionList()) {
                    if (act.getId() == action) return node;
                }
            }
            return node;
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo found = findFirstScrollable(node.getChild(i), action, depth + 1);
            if (found != null) return found;
        }
        return null;
    }

    public boolean openAppByName(String appName) {
        if (appName == null || appName.trim().isEmpty()) return false;
        String wanted = appName.trim().toLowerCase(Locale.ROOT);
        PackageManager pm = getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN, null);
        main.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> apps = pm.queryIntentActivities(main, 0);
        ResolveInfo partial = null;
        for (ResolveInfo ri : apps) {
            String label = ri.loadLabel(pm).toString().toLowerCase(Locale.ROOT);
            if (label.equals(wanted)) {
                Intent launch = pm.getLaunchIntentForPackage(ri.activityInfo.packageName);
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(launch);
                    return true;
                }
            } else if (partial == null && label.contains(wanted)) {
                partial = ri;
            }
        }
        if (partial != null) {
            Intent launch = pm.getLaunchIntentForPackage(partial.activityInfo.packageName);
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(launch);
                return true;
            }
        }
        return false;
    }
}
