package com.aadi.cashbook;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;

// Small alarm/schedule store shared by the plugin, the receiver and boot.
// Times and texts live in SharedPreferences so a reboot can restore them.
final class ReminderScheduler {

    static final String PREFS = "cashbook_reminders";
    static final String PREFIX = "s:";
    static final String CHANNEL_ID = "cashbook_reminders";
    static final String EXTRA_RECORD = "cashbook_record_id";

    private ReminderScheduler() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Due-date reminders", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Payables and receivables due today or overdue");
        manager.createNotificationChannel(channel);
    }

    private static String actionFor(String key) {
        return "com.aadi.cashbook.REMINDER." + key;
    }

    static PendingIntent broadcastIntent(Context context, String key, String title, String body,
                                         String recordId, int notificationId) {
        Intent intent = new Intent(context, ReminderReceiver.class);
        intent.setAction(actionFor(key));
        intent.putExtra("key", key);
        intent.putExtra("title", title);
        intent.putExtra("body", body);
        intent.putExtra("recordId", recordId);
        intent.putExtra("notificationId", notificationId);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, key.hashCode(), intent, flags);
    }

    static void schedule(Context context, String key, long at, String title, String body,
                         String recordId, int notificationId) {
        ensureChannel(context);
        PendingIntent pending = broadcastIntent(context, key, title, body, recordId, notificationId);
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        long fireAt = Math.max(at, System.currentTimeMillis() + 1000);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarms.canScheduleExactAlarms()) {
                alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, pending);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, pending);
            } else {
                alarms.setExact(AlarmManager.RTC_WAKEUP, fireAt, pending);
            }
        } catch (SecurityException denied) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, pending);
        }

        JSONObject row = new JSONObject();
        try {
            row.put("key", key);
            row.put("at", fireAt);
            row.put("title", title);
            row.put("body", body);
            row.put("recordId", recordId);
            row.put("notificationId", notificationId);
        } catch (JSONException ignored) {
            return;
        }
        prefs(context).edit().putString(PREFIX + key, row.toString()).apply();
    }

    static void cancel(Context context, String key) {
        Intent intent = new Intent(context, ReminderReceiver.class);
        intent.setAction(actionFor(key));
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getBroadcast(context, key.hashCode(), intent, flags);
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (pending != null && alarms != null) {
            alarms.cancel(pending);
            pending.cancel();
        }
        prefs(context).edit().remove(PREFIX + key).apply();
    }

    static void cancelAll(Context context) {
        SharedPreferences store = prefs(context);
        for (String stored : new ArrayList<>(store.getAll().keySet())) {
            if (stored.startsWith(PREFIX)) cancel(context, stored.substring(PREFIX.length()));
        }
        // Only this feature's prefs are cleared; nothing else lives in this file.
        store.edit().clear().apply();
    }
}
