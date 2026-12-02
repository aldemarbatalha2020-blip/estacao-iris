package com.estacaoiris.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class MainActivity extends Activity {
    private static final String GAME_HOST = "estacao-iris.onrender.com";
    private static final String GAME_URL = "https://" + GAME_HOST + "/";
    private static final int BACKGROUND = Color.rgb(21, 26, 22);
    private static final int GOLD = Color.rgb(239, 189, 108);
    private static final int MIC_REQUEST = 11;
    private WebView webView;
    private LinearLayout connectionMessage;
    private PermissionRequest pendingMicrophone;

    @Override
    protected void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        FrameLayout content = new FrameLayout(this);
        content.setBackgroundColor(BACKGROUND);
        webView = new WebView(this);
        webView.setBackgroundColor(BACKGROUND);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setHapticFeedbackEnabled(false);
        webView.setOnLongClickListener(view -> {
            WebView.HitTestResult hit = webView.getHitTestResult();
            return hit == null || hit.getType() != WebView.HitTestResult.EDIT_TEXT_TYPE;
        });

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportMultipleWindows(false);
        settings.setSupportZoom(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setUserAgentString(settings.getUserAgentString() + " EstacaoIrisAndroid/2.4");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    if (!isTrustedAudioRequest(request) || pendingMicrophone != null) {
                        request.deny();
                    } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                    } else {
                        pendingMicrophone = request;
                        requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC_REQUEST);
                    }
                });
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingMicrophone == request) pendingMicrophone = null;
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isGamePage(request.getUrl());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showConnectionMessage();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
                if (request.isForMainFrame() && error.getStatusCode() >= 400) showConnectionMessage();
            }
        });

        content.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        connectionMessage = makeConnectionMessage();
        content.addView(connectionMessage, new FrameLayout.LayoutParams(-1, -1));
        setContentView(content);
        immersive();
        openGame();
    }

    private boolean isTrustedAudioRequest(PermissionRequest request) {
        if (!isGamePage(request.getOrigin()) || webView == null || webView.getUrl() == null
                || !isGamePage(Uri.parse(webView.getUrl())) || isFinishing()) return false;
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return true;
        }
        return false;
    }

    private static boolean isGamePage(Uri url) {
        return url != null && "https".equals(url.getScheme()) && GAME_HOST.equals(url.getHost())
            && (url.getPort() == -1 || url.getPort() == 443);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != MIC_REQUEST || pendingMicrophone == null) return;
        PermissionRequest request = pendingMicrophone;
        pendingMicrophone = null;
        if (results.length == 1 && results[0] == PackageManager.PERMISSION_GRANTED
                && isTrustedAudioRequest(request)
                && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        } else request.deny();
    }

    private LinearLayout makeConnectionMessage() {
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setPadding(dp(22), dp(16), dp(22), dp(16));
        panel.setBackgroundColor(BACKGROUND);

        TextView title = new TextView(this);
        title.setText("O Sepulcro de Vharûn");
        title.setTextColor(GOLD);
        title.setTextSize(29);
        title.setGravity(Gravity.CENTER);
        panel.addView(title);

        TextView explanation = new TextView(this);
        explanation.setText("Não foi possível conectar. Confira a internet e tente novamente.");
        explanation.setTextColor(Color.rgb(244, 237, 217));
        explanation.setTextSize(15);
        explanation.setGravity(Gravity.CENTER);
        explanation.setPadding(0, dp(7), 0, dp(10));
        panel.addView(explanation);

        Button retry = new Button(this);
        retry.setText("Tentar novamente");
        retry.setOnClickListener(view -> openGame());
        panel.addView(retry);
        panel.setVisibility(View.GONE);
        return panel;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void showConnectionMessage() {
        connectionMessage.setVisibility(View.VISIBLE);
        webView.setVisibility(View.INVISIBLE);
    }

    private void openGame() {
        connectionMessage.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
        webView.loadUrl(GAME_URL);
    }

    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (pendingMicrophone != null) {
            pendingMicrophone.deny();
            pendingMicrophone = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
        }
        super.onDestroy();
    }
}
