package com.aadi.cashbook;

import android.content.Context;
import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// JS bridge for the daily check-in. The actual alarms and notification live in
// CheckinScheduler / CheckinReceiver, so they keep working while the app is
// closed. A tap carries the check-in date back into the web app.
@CapacitorPlugin(name = "DailyCheckin")
public class DailyCheckinPlugin extends Plugin {

    private static String pendingDate = null;

    @Override
    public void load() {
        CheckinScheduler.ensureChannel(getContext());
        if (getActivity() == null) return;
        Intent intent = getActivity().getIntent();
        if (intent == null) return;
        String date = intent.getStringExtra(CheckinScheduler.EXTRA_DATE);
        if (date == null || date.isEmpty()) return;
        intent.removeExtra(CheckinScheduler.EXTRA_DATE);
        pendingDate = date;
    }

    // A notification tap while the app is already running.
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null) return;
        String date = intent.getStringExtra(CheckinScheduler.EXTRA_DATE);
        if (date == null || date.isEmpty()) return;
        intent.removeExtra(CheckinScheduler.EXTRA_DATE);
        pendingDate = date;
        JSObject data = new JSObject();
        data.put("date", date);
        notifyListeners("checkinTap", data);
    }

    @PluginMethod
    public void getLaunchCheckin(PluginCall call) {
        JSObject result = new JSObject();
        result.put("date", pendingDate == null ? "" : pendingDate);
        pendingDate = null;
        call.resolve(result);
    }

    @PluginMethod
    public void configure(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", Boolean.TRUE);
        String time = call.getString("time", CheckinScheduler.DEFAULT_TIME);
        int scheduled = CheckinScheduler.configure(
                getContext(), enabled == null || enabled, time);
        JSObject result = new JSObject();
        result.put("scheduled", scheduled);
        call.resolve(result);
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject(getContext()));
    }

    @PluginMethod
    public void markSaved(PluginCall call) {
        String date = call.getString("date", CheckinScheduler.today());
        CheckinScheduler.markSaved(getContext(), date);
        call.resolve(statusObject(getContext()));
    }

    private JSObject statusObject(Context context) {
        JSObject result = new JSObject();
        result.put("enabled", CheckinScheduler.enabled(context));
        result.put("time", CheckinScheduler.storedTime(context));
        result.put("today", CheckinScheduler.today());
        String savedDate = CheckinScheduler.prefs(context).getString("savedDate", "");
        result.put("savedDate", savedDate == null ? "" : savedDate);
        result.put("savedAt", CheckinScheduler.savedAt(context));
        result.put("saved", CheckinScheduler.isSaved(context, CheckinScheduler.today()));
        result.put("pending", CheckinScheduler.pendingCount(context));
        return result;
    }
}
