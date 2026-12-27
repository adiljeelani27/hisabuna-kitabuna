package com.aadi.cashbook;

import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// JS bridge for the automatic monthly PDF. The alarm and notification live in
// MonthlyReportScheduler; the hidden AutoReportActivity tells the web app to
// save the report and finish itself here.
@CapacitorPlugin(name = "MonthlyReport")
public class MonthlyReportPlugin extends Plugin {

    @Override
    public void load() {
        MonthlyReportScheduler.ensureChannel(getContext());
    }

    @PluginMethod
    public void configure(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", Boolean.TRUE);
        boolean on = enabled == null || enabled;
        long nextAt = MonthlyReportScheduler.configure(getContext(), on);
        JSObject result = new JSObject();
        result.put("enabled", on);
        result.put("nextAt", nextAt);
        call.resolve(result);
    }

    @PluginMethod
    public void getLaunchMode(PluginCall call) {
        String mode = "app";
        if (getActivity() != null) {
            Intent intent = getActivity().getIntent();
            if (intent != null && (intent.getBooleanExtra(MonthlyReportScheduler.EXTRA_AUTO_REPORT, false)
                    || MonthlyReportScheduler.ACTION_AUTO_REPORT.equals(intent.getAction()))) {
                mode = "scheduled";
            }
        }
        JSObject result = new JSObject();
        result.put("mode", mode);
        call.resolve(result);
    }

    @PluginMethod
    public void notifySaved(PluginCall call) {
        String fileName = call.getString("fileName", "Report.pdf");
        String month = call.getString("month", "");
        boolean updated = Boolean.TRUE.equals(call.getBoolean("updated", false));
        boolean posted = MonthlyReportScheduler.notifySaved(getContext(), fileName, month, updated);
        JSObject result = new JSObject();
        result.put("notified", posted);
        call.resolve(result);
    }

    @PluginMethod
    public void finish(PluginCall call) {
        call.resolve();
        if (getActivity() != null) getActivity().finish();
    }
}
