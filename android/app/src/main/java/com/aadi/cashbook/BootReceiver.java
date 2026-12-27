package com.aadi.cashbook;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;

// Alarms do not survive a reboot or an app update. This receiver puts every
// stored schedule back, with a one-minute delay for anything already due.
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            return;
        }
        // The daily check-in owns its own prefs/alarms; rebuild it from the
        // saved time instead of replaying slot rows (which may already be past).
        CheckinScheduler.restore(context);
        // Re-arm the monthly report alarm for the next month end unless off.
        MonthlyReportScheduler.restore(context);

        SharedPreferences store = ReminderScheduler.prefs(context);
        for (String stored : new ArrayList<>(store.getAll().keySet())) {
            if (!stored.startsWith(ReminderScheduler.PREFIX)) continue;
            try {
                JSONObject row = new JSONObject(store.getString(stored, "{}"));
                long at = row.optLong("at", 0);
                if (at <= System.currentTimeMillis()) at = System.currentTimeMillis() + 60_000;
                ReminderScheduler.schedule(
                        context,
                        row.optString("key"),
                        at,
                        row.optString("title"),
                        row.optString("body"),
                        row.optString("recordId"),
                        row.optInt("notificationId", 1));
            } catch (JSONException ignored) {
                // A corrupt entry should not block the others.
            }
        }
    }
}
