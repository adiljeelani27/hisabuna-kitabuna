package com.aadi.cashbook;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import java.util.Calendar;

// Automatic monthly PDF schedule: one alarm at 9:00 PM on the last day of
// each month opens the hidden AutoReportActivity. The web app catches up any
// missed month when the normal app opens, so a reboot or battery delay never
// loses a report. Notifications use one stable id per month, so a regenerated
// file replaces the earlier notice instead of stacking a duplicate.
final class MonthlyReportScheduler {

    static final String PREFS = "cashbook_monthly_report";
    static final String CHANNEL_ID = "cashbook_monthly_report";
    static final String EXTRA_AUTO_REPORT = "cashbook_auto_report";
    static final String ACTION_AUTO_REPORT = "com.aadi.cashbook.AUTO_REPORT";
    static final String ACTION_OPEN_REPORT = "com.aadi.cashbook.MONTHLY_REPORT_OPEN";
    static final int REPORT_HOUR = 21;
    static final int ALARM_REQUEST_CODE = 0x4d52;

    private MonthlyReportScheduler() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean enabled(Context context) {
        return prefs(context).getBoolean("enabled", true);
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Monthly report", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Saved monthly PDF reports");
        manager.createNotificationChannel(channel);
    }

    // Next 9:00 PM on the last day of a month strictly after `now`.
    static long nextDueAt(long now) {
        Calendar current = Calendar.getInstance();
        current.setTimeInMillis(now);
        int year = current.get(Calendar.YEAR);
        int month = current.get(Calendar.MONTH);
        for (int i = 0; i < 2; i++) {
            Calendar due = Calendar.getInstance();
            due.clear();
            due.set(year, month, 1, REPORT_HOUR, 0, 0);
            due.add(Calendar.MONTH, 1);
            due.add(Calendar.DAY_OF_MONTH, -1);
            if (due.getTimeInMillis() > now) return due.getTimeInMillis();
            month++;
            if (month > Calendar.DECEMBER) {
                month = Calendar.JANUARY;
                year++;
            }
        }
        return 0;
    }

    // Saves the on/off choice and arms exactly the next due evening. Always
    // cancels the old alarm first, so calling this repeatedly is safe.
    static long configure(Context context, boolean enabled) {
        prefs(context).edit().putBoolean("enabled", enabled).apply();
        cancel(context);
        if (!enabled) return 0;
        ensureChannel(context);
        long due = nextDueAt(System.currentTimeMillis());
        if (due > 0) schedule(context, due);
        return due;
    }

    static void restore(Context context) {
        configure(context, enabled(context));
    }

    private static PendingIntent autoReportIntent(Context context, int flags) {
        Intent intent = new Intent(context, AutoReportActivity.class);
        intent.setAction(ACTION_AUTO_REPORT);
        intent.putExtra(EXTRA_AUTO_REPORT, true);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS
                | Intent.FLAG_ACTIVITY_NO_ANIMATION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(context, ALARM_REQUEST_CODE, intent, flags);
    }

    private static void schedule(Context context, long at) {
        PendingIntent pending = autoReportIntent(context, PendingIntent.FLAG_UPDATE_CURRENT);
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
    }

    static void cancel(Context context) {
        PendingIntent pending = null;
        try {
            pending = autoReportIntent(context, PendingIntent.FLAG_NO_CREATE);
        } catch (Exception ignored) { }
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (pending != null && alarms != null) {
            alarms.cancel(pending);
            pending.cancel();
        }
    }

    static int notificationId(String month, String fileName) {
        String key = (month != null && !month.isEmpty()) ? month : String.valueOf(fileName);
        return ("cashbook-report-" + key).hashCode() & 0x7fffffff;
    }

    static boolean notifySaved(Context context, String fileName, String month, boolean updated) {
        ensureChannel(context);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        int id = notificationId(month, fileName);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;

        Intent open = new Intent(context, MainActivity.class);
        open.setAction(ACTION_OPEN_REPORT);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(context, id, open, flags);

        String title = updated ? "Monthly report updated" : "Monthly report saved";
        String body = fileName + " in Documents/Hisabuna Kitabuna";
        NotificationCompat.Builder builder =
                new NotificationCompat.Builder(context, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_cashbook)
                        .setContentTitle(title)
                        .setContentText(body)
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                        .setCategory(NotificationCompat.CATEGORY_STATUS)
                        .setOnlyAlertOnce(false)
                        .setAutoCancel(true)
                        .setContentIntent(contentIntent);
        try {
            NotificationManagerCompat.from(context).notify(id, builder.build());
            return true;
        } catch (SecurityException ignored) {
            return false;
        }
    }
}
