package com.aadi.cashbook;

import android.Manifest;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

// Posts the daily check-in when its alarm fires. Tapping the body opens the app
// (which asks the same question in a sheet); the "Yes, saved" action confirms
// the day without opening the app.
public class CheckinReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;

        String key = intent.getStringExtra("key");
        if (key != null) {
            CheckinScheduler.prefs(context).edit()
                    .remove(CheckinScheduler.PREFIX + key).apply();
        }

        String date = intent.getStringExtra("date");
        if (date == null || date.isEmpty()) date = CheckinScheduler.today();

        // The user may have disabled the feature or already confirmed the day
        // between scheduling and this alarm.
        if (!CheckinScheduler.enabled(context) || CheckinScheduler.isSaved(context, date)) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            return;
        }

        CheckinScheduler.ensureChannel(context);

        int notificationId = CheckinScheduler.notificationId(date);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;

        Intent open = new Intent(context, MainActivity.class);
        open.setAction(CheckinScheduler.ACTION_OPEN);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra(CheckinScheduler.EXTRA_DATE, date);
        PendingIntent contentIntent = PendingIntent.getActivity(context, notificationId, open, flags);

        Intent saved = new Intent(context, CheckinActionReceiver.class);
        saved.setAction(CheckinScheduler.ACTION_SAVED);
        saved.putExtra("date", date);
        PendingIntent savedIntent = PendingIntent.getBroadcast(
                context, notificationId ^ 0x5a5a, saved, flags);

        int alertNumber = CheckinScheduler.usedAlerts(context, date) + 1;
        String body;
        if (alertNumber <= 1) {
            body = "Tap Yes, saved when today's entries are done. We will ask hourly up to 3 times.";
        } else if (alertNumber == 2) {
            body = "Still not confirmed. Tap Yes, saved once today's transactions are done.";
        } else {
            body = "Last reminder today. Tap Yes, saved once today's transactions are done.";
        }

        NotificationCompat.Builder builder =
                new NotificationCompat.Builder(context, CheckinScheduler.CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_cashbook)
                        .setContentTitle("Are today's transactions saved?")
                        .setContentText(body)
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                        .setPriority(NotificationCompat.PRIORITY_HIGH)
                        .setCategory(NotificationCompat.CATEGORY_REMINDER)
                        .setOnlyAlertOnce(false)
                        .setAutoCancel(true)
                        .setContentIntent(contentIntent)
                        .addAction(0, "Yes, saved", savedIntent);

        try {
            NotificationManagerCompat.from(context).notify(notificationId, builder.build());
            CheckinScheduler.bumpAlert(context, date);
        } catch (SecurityException ignored) {
            // Permission was revoked between the check and the post.
        }
    }
}
