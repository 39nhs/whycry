package app.whycry;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** 앱 안에 든 화면을 띄우는 껍데기. 화면 파일은 전부 assets/www에서 읽고 네트워크는 쓰지 않는다. */
public class MainActivity extends Activity {
    private static final String HOST = "whycry.local", HOME = "https://" + HOST + "/index.html";
    private static final int MIC = 1, OPEN = 2, SAVE = 3;
    private WebView web;
    private PermissionRequest pendingMic;
    private ValueCallback<Uri[]> pendingFile;
    private boolean loaded;
    private String later;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(getColor(R.color.bg));
        box.addView(web);
        // 상태 막대와 아래쪽 단추, 자판에 가리지 않게 안쪽으로 들인다.
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            box.setOnApplyWindowInsetsListener((v, in) -> {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(box);
        lightBars();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Phone(), "Phone");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return asset(r.getUrl()); }
            @Override public void onPageFinished(WebView v, String url) { loaded = true; if (later != null) { v.evaluateJavascript(later, null); later = null; } }
            // 화면을 그리는 쪽이 메모리 부족으로 꺼지면 앱까지 죽지 않고 다시 연다.
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                boolean ours = HOST.equals(r.getOrigin().getHost()) && r.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0]);
                if (!ours) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { r.grant(r.getResources()); return; }
                pendingMic = r;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC);
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (pendingFile != null) pendingFile.onReceiveValue(null);
                pendingFile = cb;
                try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN); }
                catch (Exception e) { pendingFile = null; return false; }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
        web.loadUrl(HOME);
    }

    private void lightBars() {
        boolean dark = (getResources().getConfiguration().uiMode & 0x30) == 0x20;
        if (Build.VERSION.SDK_INT >= 30) {
            int m = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : m, m);
        } else if (!dark) {
            int f = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            getWindow().getDecorView().setSystemUiVisibility(f | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
        getWindow().setStatusBarColor(getColor(R.color.bg));
        getWindow().setNavigationBarColor(getColor(R.color.bg));
    }

    private WebResourceResponse asset(Uri u) {
        String p = u.getPath();
        if (HOST.equals(u.getHost()) && p != null && !p.contains("..")) try {
            String type = p.endsWith(".html") ? "text/html" : p.endsWith(".css") ? "text/css" : p.endsWith(".js") ? "text/javascript" : null;
            if (type != null) return new WebResourceResponse(type, "utf-8", getAssets().open("www" + p));
        } catch (IOException ignored) { }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
    }

    private void back() { web.evaluateJavascript("window.onBack?onBack():false", r -> { if (!"true".equals(r)) moveTaskToBack(true); }); }
    @Override public void onBackPressed() { back(); }
    @Override protected void onPause() { super.onPause(); if (pendingMic == null) web.evaluateJavascript("window.onHide&&onHide()", null); }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) {
        if (code != MIC || pendingMic == null) return;
        if (g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED) pendingMic.grant(pendingMic.getResources()); else pendingMic.deny();
        pendingMic = null;
    }

    @Override protected void onActivityResult(int code, int res, Intent d) {
        Uri u = res == RESULT_OK && d != null ? d.getData() : null;
        if (code == OPEN && pendingFile != null) { pendingFile.onReceiveValue(u == null ? null : new Uri[]{u}); pendingFile = null; }
        if (code == SAVE) {
            if (u != null) {
                boolean ok = false;
                try (InputStream i = new FileInputStream(draft()); OutputStream o = getContentResolver().openOutputStream(u, "wt")) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = i.read(buf)) > 0) o.write(buf, 0, n);
                    ok = true;
                } catch (Exception ignored) { }
                tell("onSaved(" + ok + ")");
            }
            draft().delete();
        }
    }

    /** 저장할 곳을 고르는 동안 앱이 꺼져도 백업 내용을 잃지 않게 잠깐 파일로 둔다. */
    private File draft() { return new File(getCacheDir(), "backup.json"); }
    private void tell(String js) { if (loaded) web.evaluateJavascript(js, null); else later = js; }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    private class Phone {
        @JavascriptInterface public void save(String name, String text) {
            runOnUiThread(() -> {
                try (OutputStream o = new FileOutputStream(draft())) { o.write(text.getBytes(StandardCharsets.UTF_8)); } catch (IOException e) { tell("onSaved(false)"); return; }
                try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), SAVE); }
                catch (Exception e) { tell("onSaved(false)"); }
            });
        }
    }
}
