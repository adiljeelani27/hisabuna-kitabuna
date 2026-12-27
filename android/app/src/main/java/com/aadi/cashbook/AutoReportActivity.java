package com.aadi.cashbook;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.BridgeActivity;

// Hidden translucent host opened by the monthly alarm. It loads the same
// offline web app; app.js sees the scheduled launch mode, saves the month's
// PDF, then finishes this activity without ever showing the app.
public class AutoReportActivity extends BridgeActivity {

    private static final long SAFETY_FINISH_MS = 60_000L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable finishTask = new Runnable() {
        @Override
        public void run() {
            if (!isFinishing()) finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(MonthlyReportPlugin.class);
        registerPlugin(FileSaverPlugin.class);
        super.onCreate(savedInstanceState);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
        }
        android.view.View content = findViewById(android.R.id.content);
        if (content != null) content.setBackgroundColor(Color.TRANSPARENT);
        handler.postDelayed(finishTask, SAFETY_FINISH_MS);
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(finishTask);
        super.onDestroy();
    }

    // BridgeActivity resets the activity theme to AppTheme.NoActionBar; keep
    // this host translucent and invisible.
    @Override
    public void setTheme(int resid) {
        if (resid == R.style.AppTheme_NoActionBar) {
            super.setTheme(R.style.AppTheme_Translucent);
        } else {
            super.setTheme(resid);
        }
    }
}
