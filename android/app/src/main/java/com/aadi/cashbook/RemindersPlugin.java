package com.aadi.cashbook;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;

// Local, offline reminders backed by AlarmManager. No network, no third-party
// notification service. JS schedules one alarm per due day; the receiver posts
// the notification and the tap carries the record id back into the app.
@CapacitorPlugin(
        name = "Reminders",
        permissions = {
                @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
        })
public class RemindersPlugin extends Plugin {

    private static String pendingRecordId = null;

    @Override
    public void load() {
        ReminderScheduler.ensureChannel(getContext());
    }

    // Called for a notification tap while the app is alive, and for the launch
    // intent on a cold start (the id is also kept for getLaunchRecord).
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null) return;
        String recordId = intent.getStringExtra(ReminderScheduler.EXTRA_RECORD);
        if (recordId == null || recordId.isEmpty()) return;
        intent.removeExtra(ReminderScheduler.EXTRA_RECORD);
        pendingRecordId = recordId;
        JSObject data = new JSObject();
        data.put("recordId", recordId);
        notifyListeners("notificationTap", data);
    }

    @PluginMethod
    public void getLaunchRecord(PluginCall call) {
        JSObject result = new JSObject();
        result.put("recordId", pendingRecordId);
        pendingRecordId = null;
        call.resolve(result);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        String key = call.getString("key");
        Long at = call.getLong("at");
        if (key == null || key.isEmpty() || at == null || at <= 0) {
            call.reject("key and at are required");
            return;
        }
        String title = call.getString("title", "Hisabuna Kitabuna");
        String body = call.getString("body", "");
        String recordId = call.getString("recordId", "");
        Integer notificationId = call.getInt("notificationId", key.hashCode());
        ReminderScheduler.schedule(getContext(), key, at, title, body, recordId,
                notificationId == null ? key.hashCode() : notificationId);
        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty()) {
            call.reject("key is required");
            return;
        }
        ReminderScheduler.cancel(getContext(), key);
        call.resolve();
    }

    @PluginMethod
    public void cancelAll(PluginCall call) {
        ReminderScheduler.cancelAll(getContext());
        call.resolve();
    }

    // Diagnostics: the alarms currently stored (also used by tests).
    @PluginMethod
    public void pending(PluginCall call) {
        JSArray items = new JSArray();
        for (String key : ReminderScheduler.prefs(getContext()).getAll().keySet()) {
            if (!key.startsWith(ReminderScheduler.PREFIX)) continue;
            String raw = ReminderScheduler.prefs(getContext()).getString(key, null);
            if (raw == null) continue;
            try {
                items.put(new JSObject(raw));
            } catch (Exception ignored) {
                // skip corrupt entries
            }
        }
        JSObject result = new JSObject();
        result.put("items", items);
        result.put("count", items.length());
        call.resolve(result);
    }

    @PluginMethod
    public void permissionState(PluginCall call) {
        JSObject result = new JSObject();
        result.put("display", getPermissionState("notifications").toString());
        call.resolve(result);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("display", "granted");
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("notifications", call, "permissionsCallback");
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        JSObject result = new JSObject();
        result.put("display", getPermissionState("notifications").toString());
        call.resolve(result);
    }

    // Opens this app's notification settings, for a permission the user denied
    // permanently (the system dialog will not show again).
    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context context = getContext();
        Intent intent;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
        } else {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", context.getPackageName(), null));
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        call.resolve();
    }
}
