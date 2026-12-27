package io.github.kungfubrot.farbenrausch;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

/** Answers all requests of a page with files from the app. The app and the moving wallpaper both use it. */
class Pages extends WebViewClient {
    /** A made-up address. Everything under it is answered from the app, nothing goes to the network. */
    private static final String HOST = "appassets.androidplatform.net";
    static final String ADDRESS = "https://" + HOST + "/index.html";

    private final Context context;

    Pages(Context context) {
        this.context = context;
    }

    @SuppressLint("SetJavaScriptEnabled")
    void open(WebView web, String address) {
        web.setBackgroundColor(Color.rgb(12, 10, 18));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setHapticFeedbackEnabled(false);
        web.setLongClickable(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        web.setWebViewClient(this);
        web.loadUrl(address);
    }

    /** For addresses that are not files of the page. Null: there is nothing. */
    WebResourceResponse special(String path) throws IOException {
        return null;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri address = request.getUrl();
        String path = address.getPath();
        if (HOST.equals(address.getHost()) && path != null && !path.contains("..")) {
            try {
                WebResourceResponse special = special(path);
                return special != null ? special : new WebResourceResponse(typeOf(path), "utf-8", context.getAssets().open("web" + path));
            } catch (IOException missing) {
                // Falls through to "not found".
            }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static String typeOf(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1)) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "webp": return "image/webp";
            default: return "application/octet-stream";
        }
    }

    /** The app shows its own page and no other. */
    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return !HOST.equals(request.getUrl().getHost());
    }
}
