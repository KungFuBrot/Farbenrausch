package io.github.kungfubrot.farbenrausch;

import android.Manifest;
import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
import android.app.WallpaperManager;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.graphics.Insets;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.DisplayCutout;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Collections;
import java.util.Locale;

/** Shows the website from the files inside the app, and lends it what a page cannot do: gallery, wallpaper, sharing. */
public class MainActivity extends Activity {
    /** A made-up address. Everything under it is answered from the app, nothing goes to the network. */
    private static final String HOST = "appassets.androidplatform.net";
    private static final int ASK_STORAGE = 1, PICK = 2;
    /** Longest side of a picture that is handed to the page. */
    private static final int LONGEST = 2048;

    private WebView web;
    private byte[] waiting;
    private String waitingName;
    private Runnable afterSaving;
    private Uri last;
    private String lastName;
    private volatile byte[] picked;
    private volatile String pickedType;
    private int pickedCount;
    private boolean ready;
    private String unsaid = "";
    private String insets = "";

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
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
        // Larger system letters are respected as far as the controls have room for them.
        settings.setTextZoom(Math.min(115, Math.round(100 * getResources().getConfiguration().fontScale)));
        web.addJavascriptInterface(new Bridge(), "FarbenrauschApp");
        web.setWebViewClient(new Files());
        web.setOnApplyWindowInsetsListener((view, all) -> {
            keepInsets(all);
            return all;
        });
        setContentView(web, new ViewGroup.LayoutParams(-1, -1));
        hideBars();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        web.loadUrl("https://" + HOST + "/index.html");
    }

    // ---- the window ----

    @SuppressWarnings("deprecation")
    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars != null) {
                bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                bars.hide(WindowInsets.Type.systemBars());
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    /** Tells the page how much room the camera hole takes. */
    private void keepInsets(WindowInsets all) {
        int left = 0, top = 0, right = 0, bottom = 0;
        if (Build.VERSION.SDK_INT >= 30) {
            Insets cut = all.getInsets(WindowInsets.Type.displayCutout());
            left = cut.left; top = cut.top; right = cut.right; bottom = cut.bottom;
        } else if (Build.VERSION.SDK_INT >= 28) {
            DisplayCutout cut = all.getDisplayCutout();
            if (cut != null) {
                left = cut.getSafeInsetLeft(); top = cut.getSafeInsetTop();
                right = cut.getSafeInsetRight(); bottom = cut.getSafeInsetBottom();
            }
        }
        float density = getResources().getDisplayMetrics().density;
        insets = String.format(Locale.ROOT, "for (const [k, v] of Object.entries({t: %.1f, r: %.1f, b: %.1f, l: %.1f}))"
                + " document.documentElement.style.setProperty('--app-' + k, v + 'px');", top / density, right / density, bottom / density, left / density);
        web.evaluateJavascript(insets, null);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideBars();
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    /** Android 12 and older. */
    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        goBack();
    }

    private void goBack() {
        web.evaluateJavascript("!!globalThis.farbenrausch && farbenrausch.back()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    // ---- the files of the page ----

    private class Files extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri address = request.getUrl();
            String path = address.getPath();
            if (HOST.equals(address.getHost()) && path != null && path.startsWith("/picked/") && picked != null) {
                return new WebResourceResponse(pickedType, null, new ByteArrayInputStream(picked));
            }
            if (HOST.equals(address.getHost()) && path != null && !path.contains("..")) {
                try {
                    return new WebResourceResponse(typeOf(path), "utf-8", getAssets().open("web" + path));
                } catch (IOException missing) {
                    // Falls through to "not found".
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        private String typeOf(String path) {
            switch (path.substring(path.lastIndexOf('.') + 1)) {
                case "html": return "text/html";
                case "js": return "text/javascript";
                case "css": return "text/css";
                case "svg": return "image/svg+xml";
                case "png": return "image/png";
                case "webp": return "image/webp";
                case "webmanifest": return "application/manifest+json";
                default: return "application/octet-stream";
            }
        }

        /** The app shows its own page and no other. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOST.equals(request.getUrl().getHost());
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            ready = true;
            view.evaluateJavascript(insets + unsaid, null);
            unsaid = "";
        }

        /** The system may end the page's process when memory runs out: start afresh instead of closing the app. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recreate();
            return true;
        }
    }

    // ---- what the page may call ----

    private class Bridge {
        /** Keeps a PNG in the gallery. The page hears about it through farbenrausch.saved(). */
        @JavascriptInterface
        public void save(String base64, String name) {
            keep(Base64.decode(base64, Base64.DEFAULT), clean(name), null);
        }

        /** Keeps the picture, unless that has already been done, and hands it to another app. */
        @JavascriptInterface
        public void share(String base64, String name) {
            String safe = clean(name);
            if (last != null && safe.equals(lastName)) runOnUiThread(MainActivity.this::sendLast);
            else keep(Base64.decode(base64, Base64.DEFAULT), safe, MainActivity.this::sendLast);
        }

        /** Sets a PNG as wallpaper. The page hears about it through farbenrausch.wallpaperSet(). */
        @JavascriptInterface
        public void wallpaper(String base64, boolean home, boolean lock) {
            // Takes a second or two, during which the page must not stand still.
            new Thread(() -> {
                boolean done = false;
                try {
                    WallpaperManager manager = WallpaperManager.getInstance(MainActivity.this);
                    int where = (home ? WallpaperManager.FLAG_SYSTEM : 0) | (lock ? WallpaperManager.FLAG_LOCK : 0);
                    done = where != 0 && manager.isWallpaperSupported() && manager.isSetWallpaperAllowed()
                            && manager.setStream(new ByteArrayInputStream(Base64.decode(base64, Base64.DEFAULT)), null, true, where) != 0;
                } catch (IOException | RuntimeException error) {
                    // Some devices forbid it. The page says so.
                }
                tell("wallpaperSet(" + done + ")");
            }).start();
        }

        /** Lets the user choose a picture. The page gets its address through farbenrausch.picked(). */
        @JavascriptInterface
        public void pick() {
            runOnUiThread(() -> {
                Intent choose = Build.VERSION.SDK_INT >= 33
                        ? new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
                        : new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
                try {
                    startActivityForResult(choose, PICK);
                } catch (ActivityNotFoundException missing) {
                    tell("picked('/picked/none')");
                }
            });
        }

        /** While painting, strokes that begin at the rim belong to the picture and not to the back gesture. */
        @JavascriptInterface
        public void wholeScreen(boolean on) {
            if (Build.VERSION.SDK_INT < 29) return;
            runOnUiThread(() -> web.setSystemGestureExclusionRects(on
                    ? Collections.singletonList(new Rect(0, 0, 20000, 20000)) : Collections.emptyList()));
        }

        private String clean(String name) {
            return name.replaceAll("[^A-Za-z0-9._-]", "_");
        }
    }

    /** Calls a function of the page, or as soon as the page is there. */
    private void tell(String call) {
        runOnUiThread(() -> {
            String code = "farbenrausch." + call + ";";
            if (ready) web.evaluateJavascript(code, null);
            else unsaid += code;
        });
    }

    // ---- a picture of the user ----

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        Uri chosen = code == PICK && result == RESULT_OK && data != null ? data.getData() : null;
        if (chosen == null) return;
        new Thread(() -> {
            String address = "/picked/none";
            try {
                Bitmap picture = Build.VERSION.SDK_INT >= 28 ? decode(chosen) : decodeOld(chosen);
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                boolean clear = picture.hasAlpha();
                picture.compress(clear ? Bitmap.CompressFormat.PNG : Bitmap.CompressFormat.JPEG, 93, out);
                picture.recycle();
                pickedType = clear ? "image/png" : "image/jpeg";
                picked = out.toByteArray();
                address = "/picked/" + ++pickedCount;
            } catch (IOException | RuntimeException | OutOfMemoryError error) {
                // The page gets an address without a picture and says that it cannot be opened.
                picked = null;
            }
            tell("picked('" + address + "')");
        }).start();
    }

    /** Also turns photos upright. */
    @TargetApi(28)
    private Bitmap decode(Uri uri) throws IOException {
        return ImageDecoder.decodeBitmap(ImageDecoder.createSource(getContentResolver(), uri), (decoder, info, source) -> {
            int width = info.getSize().getWidth(), height = info.getSize().getHeight();
            float scale = Math.min(1f, (float) LONGEST / Math.max(width, height));
            decoder.setTargetSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
        });
    }

    /** Android 8, where all of that has to be done by hand. */
    private Bitmap decodeOld(Uri uri) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            BitmapFactory.decodeStream(in, null, options);
        }
        options.inJustDecodeBounds = false;
        options.inSampleSize = 1;
        while (Math.max(options.outWidth, options.outHeight) / (options.inSampleSize * 2) >= LONGEST) options.inSampleSize *= 2;
        Bitmap picture;
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            picture = BitmapFactory.decodeStream(in, null, options);
        }
        if (picture == null) throw new IOException("Not a picture");
        int turn = 0;
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in != null) {
                switch (new ExifInterface(in).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    case ExifInterface.ORIENTATION_ROTATE_90: turn = 90; break;
                    case ExifInterface.ORIENTATION_ROTATE_180: turn = 180; break;
                    case ExifInterface.ORIENTATION_ROTATE_270: turn = 270; break;
                    default: break;
                }
            }
        }
        if (turn == 0) return picture;
        Matrix matrix = new Matrix();
        matrix.postRotate(turn);
        return Bitmap.createBitmap(picture, 0, 0, picture.getWidth(), picture.getHeight(), matrix, true);
    }

    // ---- pictures for the gallery ----

    /** Stores the picture, after asking for permission where Android 8 and 9 want that, and then runs `after`. */
    private void keep(byte[] picture, String name, Runnable after) {
        if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            runOnUiThread(() -> {
                waiting = picture;
                waitingName = name;
                afterSaving = after;
                requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, ASK_STORAGE);
            });
            return;
        }
        finish(store(picture, name), after);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code != ASK_STORAGE || waiting == null) return;
        byte[] picture = waiting;
        waiting = null;
        boolean allowed = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        finish(allowed && store(picture, waitingName), afterSaving);
    }

    private void finish(boolean ok, Runnable after) {
        tell("saved(" + ok + ")");
        if (ok && after != null) runOnUiThread(after);
    }

    private void sendLast() {
        Intent send = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, last)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivity(Intent.createChooser(send, null));
    }

    @SuppressWarnings("deprecation")
    private boolean store(byte[] picture, String name) {
        ContentValues entry = new ContentValues();
        entry.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        entry.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
        Uri images = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                entry.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Farbenrausch");
                entry.put(MediaStore.Images.Media.IS_PENDING, 1);
                Uri place = getContentResolver().insert(images, entry);
                if (place == null) return false;
                try (OutputStream out = getContentResolver().openOutputStream(place)) {
                    if (out == null) throw new IOException("No stream");
                    out.write(picture);
                } catch (IOException | RuntimeException error) {
                    getContentResolver().delete(place, null, null);
                    return false;
                }
                entry.clear();
                entry.put(MediaStore.Images.Media.IS_PENDING, 0);
                getContentResolver().update(place, entry, null, null);
                last = place;
            } else {
                File folder = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Farbenrausch");
                if (!folder.isDirectory() && !folder.mkdirs()) return false;
                File file = new File(folder, name);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(picture);
                }
                entry.put(MediaStore.Images.Media.DATA, file.getAbsolutePath());
                last = getContentResolver().insert(images, entry);
            }
            lastName = name;
            return last != null;
        } catch (IOException | RuntimeException error) {
            return false;
        }
    }
}
