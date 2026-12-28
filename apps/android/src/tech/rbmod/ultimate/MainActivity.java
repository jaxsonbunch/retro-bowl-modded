package tech.rbmod.ultimate;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Locale;
import java.util.Map;

/**
 * The game in a full-screen web view, served from the phone's own copy. The
 * address is "https://localhost", which never reaches the network, so saves
 * stay put and the game plays with no connection.
 */
public class MainActivity extends Activity {
    private static final int PICK = 1, SAVE = 2;
    private static final int PURPLE = Color.rgb(59, 40, 80);

    private Updater updater;
    private WebView web;
    private Map<String, String> files;
    private ValueCallback<Uri[]> picking;
    private byte[] saving;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        updater = new Updater(new File(getFilesDir(), "game"));
        if (updater.installed()) start();
        else install();
    }

    /** First launch: fetch the game once. */
    private void install() {
        final TextView status = label("DOWNLOADING THE GAME");
        final Button retry = new Button(this);
        retry.setText("TRY AGAIN");
        retry.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { install(); }
        });
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setGravity(Gravity.CENTER);
        page.setBackgroundColor(PURPLE);
        page.addView(status);
        page.addView(retry, new LinearLayout.LayoutParams(-2, -2));
        setContentView(page);
        new Thread() {
            @Override public void run() {
                try {
                    updater.install(new Updater.Progress() {
                        public void bytes(long soFar) {
                            show(status, "DOWNLOADING THE GAME\n\n" + soFar / 1000000 + " MB OF ABOUT 110");
                        }
                    });
                    runOnUiThread(new Runnable() { public void run() { start(); } });
                } catch (IOException e) {
                    runOnUiThread(new Runnable() {
                        public void run() {
                            status.setText("THE DOWNLOAD DID NOT FINISH.\nCHECK YOUR CONNECTION AND FREE SPACE.\n");
                            retry.setVisibility(View.VISIBLE);
                        }
                    });
                }
            }
        }.start();
    }

    private TextView label(String text) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextColor(Color.WHITE);
        t.setTextSize(16);
        t.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        t.setGravity(Gravity.CENTER);
        return t;
    }
    private void show(final TextView where, final String text) {
        runOnUiThread(new Runnable() { public void run() { where.setText(text); } });
    }

    private void start() {
        updater.tidy();
        // Fixed for this run: an update lands on the next launch.
        files = updater.index();
        web = new WebView(this);
        web.setBackgroundColor(PURPLE);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " RBUApp");
        web.addJavascriptInterface(new Saver(), "RBUApp");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                return "localhost".equals(url.getHost()) ? serve(url.getPath()) : null;
            }
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { // Android 7+
                Uri url = request.getUrl();
                if ("localhost".equals(url.getHost())) return false;
                // Discord and other links open in the phone's own apps.
                try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                catch (RuntimeException ignored) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = result;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(pick, PICK); }
                catch (RuntimeException e) { picking = null; return false; }
                return true;
            }
        });
        FrameLayout screen = new FrameLayout(this);
        screen.setBackgroundColor(Color.BLACK);
        screen.addView(web);
        clearOfCutout(screen);
        setContentView(screen);
        hideBars();
        web.loadUrl("https://localhost/index.html");
        new Thread() {
            @Override public void run() {
                try { updater.update(); }
                catch (Exception ignored) { /* offline: keep what is installed */ }
            }
        }.start();
    }

    /** Android 15 draws apps under the camera cutout; keep the game beside it. */
    private void clearOfCutout(View screen) {
        if (Build.VERSION.SDK_INT < 28) return;
        screen.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                // Looked up by name so the app still builds against an old SDK.
                try {
                    Object cutout = WindowInsets.class.getMethod("getDisplayCutout").invoke(insets);
                    view.setPadding(edge(cutout, "Left"), edge(cutout, "Top"), edge(cutout, "Right"), edge(cutout, "Bottom"));
                } catch (Exception ignored) { }
                return insets;
            }
        });
    }
    private static int edge(Object cutout, String side) throws Exception {
        return cutout == null ? 0 : (Integer) cutout.getClass().getMethod("getSafeInset" + side).invoke(cutout);
    }

    private WebResourceResponse serve(String path) {
        String file = path == null || path.length() <= 1 ? "index.html" : path.substring(1);
        String id = files.get(file);
        if (id != null) {
            try { return new WebResourceResponse(type(file), null, new FileInputStream(updater.blob(id))); }
            catch (IOException ignored) { }
        }
        WebResourceResponse missing = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        missing.setStatusCodeAndReasonPhrase(404, "Not Found");
        return missing;
    }

    private static String type(String file) {
        String end = file.substring(file.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        if (end.equals("html")) return "text/html";
        if (end.equals("js")) return "text/javascript";
        if (end.equals("css")) return "text/css";
        if (end.equals("json")) return "application/json";
        if (end.equals("png")) return "image/png";
        if (end.equals("jpg") || end.equals("jpeg")) return "image/jpeg";
        if (end.equals("svg")) return "image/svg+xml";
        if (end.equals("mp3")) return "audio/mpeg";
        if (end.equals("ogg")) return "audio/ogg";
        if (end.equals("wav")) return "audio/wav";
        if (end.equals("ttf")) return "font/ttf";
        if (end.equals("otf")) return "font/otf";
        if (end.equals("woff2")) return "font/woff2";
        if (end.equals("csv") || end.equals("txt")) return "text/plain";
        return "application/octet-stream";
    }

    /** Lets the game's save backup reach a file the player chooses. */
    private final class Saver {
        @JavascriptInterface public void save(final String name, final String base64) {
            runOnUiThread(new Runnable() {
                public void run() {
                    saving = Base64.decode(base64, Base64.DEFAULT);
                    Intent make = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, name);
                    try { startActivityForResult(make, SAVE); }
                    catch (RuntimeException e) { toast("This phone cannot save files."); }
                }
            });
        }
    }

    private void toast(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        Uri chosen = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == PICK && picking != null) {
            picking.onReceiveValue(chosen == null ? null : new Uri[] { chosen });
            picking = null;
        }
        if (request == SAVE && saving != null) {
            if (chosen != null) {
                try (OutputStream out = getContentResolver().openOutputStream(chosen)) {
                    out.write(saving);
                    toast("Saved.");
                } catch (Exception e) { toast("The file could not be saved."); }
            }
            saving = null;
        }
    }

    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideBars();
    }
    @Override protected void onPause() {
        super.onPause();
        if (web != null) { web.onPause(); web.pauseTimers(); }
    }
    @Override protected void onResume() {
        super.onResume();
        if (web != null) { web.resumeTimers(); web.onResume(); }
    }
    /** A stray back swipe must not drop a game in progress. */
    @Override public void onBackPressed() { moveTaskToBack(true); }
}
