package com.aadi.cashbook;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationManagerCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

// Daily "are today's transactions saved?" check-in. Three slots (the chosen
// time, +1 hour, +2 hours) are armed for the next two weeks so the reminder
// still fires when the app has not been opened. A tap on "Yes, saved" marks the
// date, cancels that day's remaining slots and dismisses the notification.
final class CheckinScheduler {

    static final String PREFS = "cashbook_checkin";
    static final String PREFIX = "a:";
    static final String COUNTER_PREFIX = "used:";
    static final String CHANNEL_ID = "cashbook_checkin";
    static final String EXTRA_DATE = "cashbook_checkin_date";
    static final String ACTION_OPEN = "com.aadi.cashbook.CHECKIN_OPEN";
    static final String ACTION_SAVED = "com.aadi.cashbook.CHECKIN_SAVED";
    static final String DEFAULT_TIME = "18:00";
    static final int SLOTS = 3;
    static final int DAYS_AHEAD = 14;

    private static final long HOUR = 60L * 60L * 1000L;

    private CheckinScheduler() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Daily check-in", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Asks once a day whether today's transactions are saved");
        manager.createNotificationChannel(channel);
    }

    static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    static int notificationId(String date) {
        return ("cashbook-checkin-" + date).hashCode() & 0x7fffffff;
    }

    static boolean enabled(Context context) {
        return prefs(context).getBoolean("enabled", true);
    }

    static String storedTime(Context context) {
        return prefs(context).getString("time", DEFAULT_TIME);
    }

    static boolean isSaved(Context context, String date) {
        return date != null && date.equals(prefs(context).getString("savedDate", ""));
    }

    static long savedAt(Context context) {
        return prefs(context).getLong("savedAt", 0);
    }

    static int pendingCount(Context context) {
        int count = 0;
        for (String key : prefs(context).getAll().keySet()) {
            if (key.startsWith(PREFIX)) count++;
        }
        return count;
    }

    // How many notifications were actually posted for this date. The cap is
    // three, so reopening the app cannot create extra reminders.
    static int usedAlerts(Context context, String date) {
        return prefs(context).getInt(COUNTER_PREFIX + date, 0);
    }

    static void bumpAlert(Context context, String date) {
        int used = usedAlerts(context, date);
        prefs(context).edit().putInt(COUNTER_PREFIX + date, used + 1).apply();
    }

    // Saves the choice and re-arms every future slot from now. Calling this
    // repeatedly is safe: the old alarms are cancelled first.
    static int configure(Context context, boolean enabled, String time) {
        if (time == null || !time.matches("\\d{2}:\\d{2}")) time = DEFAULT_TIME;
        prefs(context).edit()
                .putBoolean("enabled", enabled)
                .putString("time", time)
                .apply();
        cancelAll(context);
        pruneCounters(context);
        if (!enabled) return 0;
        ensureChannel(context);
        return arm(context, time, System.currentTimeMillis());
    }

    private static void pruneCounters(Context context) {
        SharedPreferences store = prefs(context);
        String today = today();
        for (String key : new ArrayList<>(store.getAll().keySet())) {
            if (!key.startsWith(COUNTER_PREFIX)) continue;
            String date = key.substring(COUNTER_PREFIX.length());
            if (date.compareTo(today) < 0) store.edit().remove(key).apply();
        }
    }

    // After a reboot or an app update the alarms are gone; put them back.
    static void restore(Context context) {
        configure(context, enabled(context), storedTime(context));
    }

    private static int arm(Context context, String time, long now) {
        int hour = Integer.parseInt(time.substring(0, 2));
        int minute = Integer.parseInt(time.substring(3, 5));
        SimpleDateFormat dateFormat = new SimpleDateFormat("yyyy-MM-dd", Locale.US);

        Calendar base = Calendar.getInstance();
        base.set(Calendar.HOUR_OF_DAY, hour);
        base.set(Calendar.MINUTE, minute);
        base.set(Calendar.SECOND, 0);
        base.set(Calendar.MILLISECOND, 0);

        int count = 0;
        Calendar day = (Calendar) base.clone();
        for (int d = 0; d < DAYS_AHEAD; d++) {
            String date = dateFormat.format(day.getTime());
            // A confirmed day needs no more reminders; skip its slots entirely.
            if (!isSaved(context, date)) {
                long baseAt = day.getTimeInMillis();
                int remaining = SLOTS - usedAlerts(context, date);
                int scheduled = 0;
                for (int slot = 0; slot < SLOTS && scheduled < remaining; slot++) {
                    long at = baseAt + slot * HOUR;
                    if (at <= now) continue;
                    String key = date + "#" + slot;
                    schedule(context, key, date, slot, at);
                    scheduled++;
                    count++;
                }
            }
            day.add(Calendar.DAY_OF_MONTH, 1);
        }
        return count;
    }

    private static String actionFor(String key) {
        return "com.aadi.cashbook.CHECKIN." + key;
    }

    private static PendingIntent broadcastIntent(Context context, String key, String date, int slot) {
        Intent intent = new Intent(context, CheckinReceiver.class);
        intent.setAction(actionFor(key));
        intent.putExtra("key", key);
        intent.putExtra("date", date);
        intent.putExtra("slot", slot);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, key.hashCode(), intent, flags);
    }

    private static void schedule(Context context, String key, String date, int slot, long at) {
        PendingIntent pending = broadcastIntent(context, key, date, slot);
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
            row.put("date", date);
            row.put("slot", slot);
            row.put("at", fireAt);
        } catch (JSONException ignored) {
            return;
        }
        prefs(context).edit().putString(PREFIX + key, row.toString()).apply();
    }

    static void cancel(Context context, String key) {
        Intent intent = new Intent(context, CheckinReceiver.class);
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
    }

    // Confirming the day cancels its remaining slots, so no further reminder
    // can arrive after the user has answered.
    static void markSaved(Context context, String date) {
        if (date == null || date.isEmpty()) date = today();
        prefs(context).edit()
                .putString("savedDate", date)
                .putLong("savedAt", System.currentTimeMillis())
                .apply();
        cancelForDate(context, date);
        NotificationManagerCompat.from(context).cancel(notificationId(date));
    }

    private static void cancelForDate(Context context, String date) {
        SharedPreferences store = prefs(context);
        for (String stored : new ArrayList<>(store.getAll().keySet())) {
            if (!stored.startsWith(PREFIX)) continue;
            try {
                JSONObject row = new JSONObject(store.getString(stored, "{}"));
                if (!date.equals(row.optString("date"))) continue;
                cancel(context, stored.substring(PREFIX.length()));
            } catch (JSONException ignored) {
                // A corrupt entry should not block the others.
            }
        }
    }
}
