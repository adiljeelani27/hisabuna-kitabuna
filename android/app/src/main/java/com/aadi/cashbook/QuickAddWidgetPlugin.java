package com.aadi.cashbook;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// JS bridge for the Quick Add widget: pin it from Settings and let the web app
// know whether it was opened from the widget (so it only shows the popup).
@CapacitorPlugin(name = "QuickAddWidget")
public class QuickAddWidgetPlugin extends Plugin {

    private static boolean isWidgetIntent(Activity activity) {
        if (activity == null) return false;
        android.content.Intent intent = activity.getIntent();
        return intent != null && intent.getBooleanExtra(QuickAddWidgetProvider.EXTRA_WIDGET, false);
    }

    @PluginMethod
    public void getLaunchMode(PluginCall call) {
        JSObject result = new JSObject();
        result.put("mode", isWidgetIntent(getActivity()) ? "widget" : "app");
        call.resolve(result);
    }

    @PluginMethod
    public void isPinSupported(PluginCall call) {
        Context context = getContext();
        boolean supported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && AppWidgetManager.getInstance(context) != null
                && AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported();
        JSObject result = new JSObject();
        result.put("supported", supported);
        call.resolve(result);
    }

    @PluginMethod
    public void requestPin(PluginCall call) {
        Context context = getContext();
        boolean supported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && AppWidgetManager.getInstance(context) != null
                && AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported();
        if (!supported) {
            JSObject result = new JSObject();
            result.put("requested", false);
            result.put("supported", false);
            call.resolve(result);
            return;
        }
        boolean requested = AppWidgetManager.getInstance(context).requestPinAppWidget(
                new ComponentName(context, QuickAddWidgetProvider.class), null, null);
        JSObject result = new JSObject();
        result.put("requested", requested);
        result.put("supported", true);
        call.resolve(result);
    }

    @PluginMethod
    public void close(PluginCall call) {
        Activity activity = getActivity();
        call.resolve();
        if (activity != null) activity.finish();
    }
}
