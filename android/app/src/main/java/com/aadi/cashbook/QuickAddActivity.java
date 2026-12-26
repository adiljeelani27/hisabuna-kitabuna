package com.aadi.cashbook;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

// Translucent host for the home-screen widget. It loads the same offline web
// app; app.js sees the widget extra and shows only the Quick Add popup over
// whatever is behind the activity (the launcher).
public class QuickAddActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(QuickAddWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
        }
        android.view.View content = findViewById(android.R.id.content);
        if (content != null) content.setBackgroundColor(Color.TRANSPARENT);
    }

    // BridgeActivity resets the activity theme to AppTheme.NoActionBar; keep
    // this host translucent so the home screen stays visible behind the sheet.
    @Override
    public void setTheme(int resid) {
        if (resid == R.style.AppTheme_NoActionBar) {
            super.setTheme(R.style.AppTheme_Translucent);
        } else {
            super.setTheme(resid);
        }
    }
}
