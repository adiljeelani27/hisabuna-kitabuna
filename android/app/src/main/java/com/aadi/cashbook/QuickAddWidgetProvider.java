package com.aadi.cashbook;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.widget.RemoteViews;

// 1x1 "Quick Add" home-screen widget. Tapping it opens the translucent
// QuickAddActivity with the same Quick Add popup over the home screen. No
// permissions and no network are involved.
public class QuickAddWidgetProvider extends AppWidgetProvider {

    static final String EXTRA_WIDGET = "quickAddWidget";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) update(context, manager, id);
    }

    @Override
    public void onEnabled(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, QuickAddWidgetProvider.class));
        for (int id : ids) update(context, manager, id);
    }

    static void update(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_add);
        Intent intent = new Intent(context, QuickAddActivity.class);
        intent.setAction("com.aadi.cashbook.QUICK_ADD_WIDGET");
        intent.putExtra(EXTRA_WIDGET, true);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getActivity(context, 4201, intent, flags);
        views.setOnClickPendingIntent(R.id.widget_root, pending);
        manager.updateAppWidget(appWidgetId, views);
    }
}
