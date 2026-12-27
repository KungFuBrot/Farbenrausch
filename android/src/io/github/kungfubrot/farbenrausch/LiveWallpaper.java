package io.github.kungfubrot.farbenrausch;

import android.annotation.TargetApi;
import android.app.Presentation;
import android.app.WallpaperColors;
import android.app.WallpaperInfo;
import android.app.WallpaperManager;
import android.content.Context;
import android.graphics.Color;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.service.wallpaper.WallpaperService;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * The moving wallpaper. A wallpaper only gets a bare surface to draw on, but the scenes are web pages. So the surface
 * becomes a display of its own, on which a window with the page is shown.
 */
public class LiveWallpaper extends WallpaperService {
    /** All that are being shown now: the wallpaper itself, and while choosing also the preview. Main thread only. */
    private static final List<Living> RUNNING = new ArrayList<>();

    // ---- what the app needs ----

    private static File config(Context context) {
        return new File(context.getFilesDir(), "live.json");
    }

    private static File photo(Context context) {
        return new File(context.getFilesDir(), "live.webp");
    }

    /** Keeps what the wallpaper is to show. `photo` may be null. */
    static boolean keep(Context context, String config, byte[] photo) {
        try {
            if (photo != null) write(photo(context), photo);
            write(config(context), config.getBytes(StandardCharsets.UTF_8));
            if (photo == null) photo(context).delete();
            return true;
        } catch (IOException error) {
            return false;
        }
    }

    /** Never leaves half a file behind for a wallpaper that reads at the same moment. */
    private static void write(File file, byte[] data) throws IOException {
        File fresh = new File(file.getPath() + ".new");
        try (FileOutputStream out = new FileOutputStream(fresh)) {
            out.write(data);
        }
        if (!fresh.renameTo(file)) throw new IOException("Cannot replace " + file.getName());
    }

    /** Whether this is already the wallpaper, on the home or the lock screen. */
    static boolean isActive(Context context) {
        try {
            WallpaperManager manager = WallpaperManager.getInstance(context);
            if (isOurs(context, manager.getWallpaperInfo())) return true;
            return Build.VERSION.SDK_INT >= 34 && (isOurs(context, manager.getWallpaperInfo(WallpaperManager.FLAG_SYSTEM))
                    || isOurs(context, manager.getWallpaperInfo(WallpaperManager.FLAG_LOCK)));
        } catch (RuntimeException refused) {
            // Then the preview comes once more, which does no harm.
            return false;
        }
    }

    private static boolean isOurs(Context context, WallpaperInfo info) {
        return info != null && context.getPackageName().equals(info.getPackageName());
    }

    /** Shows what was kept last. Main thread only. */
    static void refresh() {
        for (Living living : RUNNING) living.reload();
    }

    @Override
    public Engine onCreateEngine() {
        return new Living();
    }

    private class Living extends Engine {
        private VirtualDisplay display;
        private Presentation window;
        private WebView web;
        private int width, height;

        @Override
        public void onCreate(SurfaceHolder holder) {
            super.onCreate(holder);
            setTouchEventsEnabled(true);
            RUNNING.add(this);
        }

        @Override
        public void onSurfaceChanged(SurfaceHolder holder, int format, int newWidth, int newHeight) {
            super.onSurfaceChanged(holder, format, newWidth, newHeight);
            if (display != null && newWidth == width && newHeight == height) {
                display.setSurface(holder.getSurface());
                return;
            }
            width = newWidth;
            height = newHeight;
            tearDown();
            build(holder.getSurface());
        }

        @Override
        public void onSurfaceDestroyed(SurfaceHolder holder) {
            if (display != null) display.setSurface(null);
            super.onSurfaceDestroyed(holder);
        }

        private void build(Surface surface) {
            int density = getResources().getDisplayMetrics().densityDpi;
            display = getSystemService(DisplayManager.class).createVirtualDisplay("Farbenrausch", width, height, density, surface,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY);
            if (display == null) return;
            window = new Presentation(LiveWallpaper.this, display.getDisplay());
            window.getWindow().addFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
            web = new WebView(window.getContext());
            window.setContentView(web, new ViewGroup.LayoutParams(-1, -1));
            new Files().open(web, Pages.ADDRESS + "#/live");
            try {
                window.show();
            } catch (WindowManager.InvalidDisplayException gone) {
                tearDown();
                return;
            }
            if (!isVisible()) web.onPause();
        }

        private void tearDown() {
            if (window != null) window.dismiss();
            if (web != null) {
                if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
                web.destroy();
            }
            if (display != null) display.release();
            window = null;
            web = null;
            display = null;
        }

        void reload() {
            if (web != null) web.reload();
            if (Build.VERSION.SDK_INT >= 27) notifyColorsChanged();
        }

        /** Nothing is calculated while something covers the wallpaper or the screen is off. */
        @Override
        public void onVisibilityChanged(boolean visible) {
            if (web == null) return;
            if (visible) {
                web.onResume();
                web.evaluateJavascript("globalThis.farbenrausch && farbenrausch.woken && farbenrausch.woken()", null);
            } else {
                web.onPause();
            }
        }

        @Override
        public void onTouchEvent(MotionEvent event) {
            if (web == null) return;
            MotionEvent copy = MotionEvent.obtain(event);
            web.dispatchTouchEvent(copy);
            copy.recycle();
        }

        @Override
        public void onDestroy() {
            RUNNING.remove(this);
            tearDown();
            super.onDestroy();
        }

        /** Android tints its buttons after these, and chooses dark or light letters. */
        @TargetApi(27)
        @Override
        public WallpaperColors onComputeColors() {
            try (FileInputStream in = new FileInputStream(config(LiveWallpaper.this))) {
                byte[] data = new byte[(int) config(LiveWallpaper.this).length()];
                int length = 0;
                for (int n; length < data.length && (n = in.read(data, length, data.length - length)) > 0; ) length += n;
                JSONObject kept = new JSONObject(new String(data, 0, length, StandardCharsets.UTF_8));
                JSONArray theme = kept.getJSONArray("theme");
                Color[] colors = new Color[3];
                for (int i = 0; i < 3; i++) colors[i] = i < theme.length() ? Color.valueOf(Color.parseColor(theme.getString(i))) : null;
                if (colors[0] == null) return null;
                if (Build.VERSION.SDK_INT < 31) return new WallpaperColors(colors[0], colors[1], colors[2]);
                return new WallpaperColors(colors[0], colors[1], colors[2], kept.optBoolean("light") ? WallpaperColors.HINT_SUPPORTS_DARK_TEXT : 0);
            } catch (IOException | JSONException | IllegalArgumentException none) {
                return null;
            }
        }

        private class Files extends Pages {
            Files() {
                super(LiveWallpaper.this);
            }

            @Override
            WebResourceResponse special(String path) throws IOException {
                if (path.equals("/live/config.json")) return new WebResourceResponse("application/json", "utf-8", new FileInputStream(config(LiveWallpaper.this)));
                if (path.equals("/live/photo")) return new WebResourceResponse("image/webp", null, new FileInputStream(photo(LiveWallpaper.this)));
                return null;
            }

            /** The system ends the page's process when memory runs out. A little later there is room again. */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view != web) return true;
                tearDown();
                new Handler(Looper.getMainLooper()).postDelayed(() -> {
                    if (RUNNING.contains(Living.this) && display == null && getSurfaceHolder().getSurface().isValid()) build(getSurfaceHolder().getSurface());
                }, 3000);
                return true;
            }
        }
    }
}
