package com.aadi.cashbook;

import android.os.Bundle;

import androidx.activity.EdgeToEdge;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Registered before the bridge loads so notification taps work on a
        // cold start as well as while the app is running.
        registerPlugin(RemindersPlugin.class);
        registerPlugin(DailyCheckinPlugin.class);
        registerPlugin(FileSaverPlugin.class);
        registerPlugin(QuickAddWidgetPlugin.class);
        registerPlugin(MonthlyReportPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
