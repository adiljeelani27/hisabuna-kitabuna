package com.aadi.cashbook;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

// The "Yes, saved" notification action. Runs without opening the app, records
// the day and clears the remaining alarms for it.
public class CheckinActionReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        if (!CheckinScheduler.ACTION_SAVED.equals(intent.getAction())) return;
        CheckinScheduler.markSaved(context, intent.getStringExtra("date"));
    }
}
