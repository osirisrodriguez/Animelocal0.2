package com.animelocal.app;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Reproductor nativo con ExoPlayer. Soporta playlists, subtítulos SRT/VTT,
 * auto-siguiente y reporta el progreso al terminar para que el WebView lo
 * guarde aunque haya estado en segundo plano.
 */
public class PlayerActivity extends AppCompatActivity {

    private static final float[] SPEEDS = { 0.75f, 1f, 1.25f, 1.5f, 2f };
    private static final String[] SPEED_LABELS = { "0.75x", "1x", "1.25x", "1.5x", "2x" };
    private static final long PROGRESS_INTERVAL_MS = 2000L;

    private static volatile PlayerActivity current;

    private ExoPlayer player;
    private PlayerView playerView;
    private TextView titleView;
    private TextView speedButton;

    private final Map<String, long[]> progressMap = new LinkedHashMap<>();
    private final Handler handler = new Handler(Looper.getMainLooper());

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            recordCurrent(false);
            handler.postDelayed(this, PROGRESS_INTERVAL_MS);
        }
    };

    private boolean finished = false;
    private boolean suppress = false;
    private boolean autoNext = true;
    private int baseIndex = 0;
    private int speedIndex = 1;
    private String seriesTitle = "Anime Local";
    private double startSeconds = 0;

    static void finishCurrent() {
        PlayerActivity activity = current;
        if (activity != null) {
            activity.suppress = true;
            activity.runOnUiThread(() -> {
                if (!activity.isFinishing()) activity.finish();
            });
        }
    }

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        current = this;

        Intent intent = getIntent();
        String itemsJson = intent.getStringExtra("items");
        String startId = intent.getStringExtra("startId");
        startSeconds = intent.getDoubleExtra("startSeconds", 0);
        autoNext = intent.getBooleanExtra("autoNext", true);
        float initialSpeed = (float) intent.getDoubleExtra("speed", 1.0);
        String incomingTitle = intent.getStringExtra("title");
        if (incomingTitle != null && !incomingTitle.isEmpty()) seriesTitle = incomingTitle;

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        controller.hide(WindowInsetsCompat.Type.systemBars());
        controller.setSystemBarsBehavior(
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        );

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        playerView = new PlayerView(this);
        playerView.setLayoutParams(
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        root.addView(playerView);

        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP
        );
        root.addView(buildTopBar(), barParams);

        setContentView(root);

        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    finishWith("closed", null);
                }
            }
        );

        speedIndex = closestSpeedIndex(initialSpeed);
        buildPlayer(itemsJson, startId, initialSpeed);
    }

    private void buildPlayer(String itemsJson, String startId, float initialSpeed) {
        List<MediaItem> mediaItems = new ArrayList<>();
        List<String> ids = new ArrayList<>();
        int startIndex = 0;

        try {
            JSONArray array = new JSONArray(itemsJson == null ? "[]" : itemsJson);
            for (int index = 0; index < array.length(); index++) {
                JSONObject item = array.optJSONObject(index);
                if (item == null) continue;
                String id = item.optString("id", "");
                LibraryStore.Entry entry = LibraryStore.get(id);
                if (entry == null || !"video".equals(entry.kind)) continue;
                String subtitleId = item.optString("subtitleId", "");
                if (startId != null && startId.equals(id)) startIndex = mediaItems.size();
                mediaItems.add(buildMediaItem(entry, subtitleId));
                ids.add(id);
            }
        } catch (Exception ignored) {}

        if (mediaItems.isEmpty()) {
            finishWith("error", "No se encontraron archivos de vídeo para reproducir.");
            return;
        }

        player = new ExoPlayer.Builder(this).build();
        playerView.setPlayer(player);
        playerView.setControllerShowTimeoutMs(3000);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        player.setPlaybackSpeed(SPEEDS[speedIndex]);
        updateSpeedLabel();

        player.addListener(
            new Player.Listener() {
                @Override
                public void onMediaItemTransition(
                    @Nullable MediaItem mediaItem,
                    int reason
                ) {
                    if (
                        reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO &&
                        lastCurrentId != null
                    ) {
                        long[] saved = progressMap.get(lastCurrentId);
                        if (saved != null && saved[1] > 0) saved[0] = saved[1];
                    }
                    lastCurrentId = mediaItem != null ? mediaItem.mediaId : null;
                    if (
                        lastCurrentId != null &&
                        !progressMap.containsKey(lastCurrentId)
                    ) {
                        progressMap.put(lastCurrentId, new long[] { 0, 0 });
                    }
                    updateTitle();
                }

                @Override
                public void onPlaybackStateChanged(int state) {
                    if (state == Player.STATE_ENDED) {
                        finishWith("ended", null);
                    }
                }

                @Override
                public void onIsPlayingChanged(boolean isPlaying) {
                    if (!isPlaying) recordCurrent(false);
                }

                @Override
                public void onPlayerError(PlaybackException error) {
                    String message = error == null ? null : error.getMessage();
                    if (message == null && error != null) message = error.getErrorCodeName();
                    finishWith("error", message);
                }
            }
        );

        long startMs = Math.max(0L, (long) (startSeconds * 1000));
        if (autoNext) {
            player.setMediaItems(mediaItems, startIndex, startMs);
            baseIndex = 0;
        } else {
            player.setMediaItem(mediaItems.get(startIndex), startMs);
            baseIndex = startIndex;
        }

        lastCurrentId = ids.get(startIndex);
        progressMap.put(lastCurrentId, new long[] { startMs, 0 });
        updateTitle();

        player.prepare();
        player.setPlayWhenReady(true);
        handler.post(tick);
    }

    private MediaItem buildMediaItem(LibraryStore.Entry entry, String subtitleId) {
        MediaItem.Builder builder = new MediaItem.Builder()
            .setUri(entry.uri)
            .setMediaId(entry.id);

        LibraryStore.Entry subtitle = LibraryStore.get(subtitleId);
        if (subtitle != null) {
            String lower = subtitle.name.toLowerCase(Locale.ROOT);
            String mime = lower.endsWith(".vtt")
                ? MimeTypes.TEXT_VTT
                : MimeTypes.APPLICATION_SUBRIP;
            try {
                MediaItem.SubtitleConfiguration configuration =
                    new MediaItem.SubtitleConfiguration.Builder(subtitle.uri)
                        .setMimeType(mime)
                        .setLanguage("es")
                        .setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                        .build();
                builder.setSubtitleConfigurations(
                    Collections.singletonList(configuration)
                );
            } catch (Exception ignored) {}
        }

        return builder.build();
    }

    private LinearLayout buildTopBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(8), dp(10), dp(8), dp(12));
        bar.setBackground(
            new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[] { 0xE6000000, 0x00000000 }
            )
        );

        TextView close = makeButton("✕");
        close.setOnClickListener(view -> finishWith("closed", null));

        titleView = new TextView(this);
        titleView.setText(seriesTitle);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        titleView.setSingleLine(true);
        titleView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        titleView.setPadding(dp(10), 0, dp(10), 0);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
            0,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            1f
        );
        titleView.setLayoutParams(titleParams);

        TextView prev = makeButton("⏮");
        prev.setOnClickListener(view -> {
            if (player == null) return;
            if (player.hasPreviousMediaItem()) {
                recordCurrent(false);
                player.seekToPreviousMediaItem();
                player.play();
            }
        });

        speedButton = makeButton(SPEED_LABELS[speedIndex]);
        speedButton.setOnClickListener(view -> cycleSpeed());

        TextView next = makeButton("⏭");
        next.setOnClickListener(view -> {
            if (player == null) return;
            if (player.hasNextMediaItem()) {
                recordCurrent(false);
                player.seekToNextMediaItem();
                player.play();
            }
        });

        bar.addView(close);
        bar.addView(titleView);
        bar.addView(prev);
        bar.addView(speedButton);
        bar.addView(next);
        return bar;
    }

    private TextView makeButton(String text) {
        TextView button = new TextView(this);
        button.setText(text);
        button.setTextColor(Color.WHITE);
        button.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        button.setGravity(Gravity.CENTER);
        button.setMinWidth(dp(46));
        button.setMinHeight(dp(44));
        button.setPadding(dp(10), dp(6), dp(10), dp(6));
        button.setClickable(true);
        button.setFocusable(true);
        return button;
    }

    private int dp(int value) {
        return Math.round(
            TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
            )
        );
    }

    private int closestSpeedIndex(float value) {
        int best = 1;
        float bestDistance = Float.MAX_VALUE;
        for (int index = 0; index < SPEEDS.length; index++) {
            float distance = Math.abs(SPEEDS[index] - value);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = index;
            }
        }
        return best;
    }

    private void cycleSpeed() {
        if (player == null) return;
        speedIndex = (speedIndex + 1) % SPEEDS.length;
        player.setPlaybackSpeed(SPEEDS[speedIndex]);
        updateSpeedLabel();
    }

    private void updateSpeedLabel() {
        if (speedButton != null) speedButton.setText(SPEED_LABELS[speedIndex]);
    }

    private void updateTitle() {
        if (titleView == null) return;
        String id = player != null && player.getCurrentMediaItem() != null
            ? player.getCurrentMediaItem().mediaId
            : null;
        LibraryStore.Entry entry = LibraryStore.get(id);
        titleView.setText(entry != null ? entry.name : seriesTitle);
    }

    private void recordCurrent(boolean atEnd) {
        if (player == null) return;
        MediaItem item = player.getCurrentMediaItem();
        if (item == null) return;
        String id = item.mediaId;
        if (id == null) return;

        long duration = player.getDuration();
        long[] stored = progressMap.get(id);
        if (stored == null) stored = new long[] { 0, 0 };
        if (duration <= 0 && stored[1] > 0) duration = stored[1];

        long position = Math.max(0L, player.getCurrentPosition());
        if (atEnd && duration > 0) position = duration;

        if (position > stored[0]) stored[0] = position;
        if (duration > 0) stored[1] = duration;
        progressMap.put(id, stored);
        lastCurrentId = id;
    }

    private String lastCurrentId;

    private void finishWith(String reason, String message) {
        if (finished) return;
        finished = true;
        recordCurrent("ended".equals(reason));

        handler.removeCallbacks(tick);

        JSObject data = new JSObject();
        data.put("reason", reason);
        data.put(
            "index",
            baseIndex + (player != null ? player.getCurrentMediaItemIndex() : 0)
        );
        data.put("speed", (double) (player != null ? player.getPlaybackParameters().speed : 1.0));
        if (message != null && !message.isEmpty()) data.put("message", message);
        data.put("at", System.currentTimeMillis());

        JSArray items = new JSArray();
        for (Map.Entry<String, long[]> entry : progressMap.entrySet()) {
            JSObject item = new JSObject();
            item.put("id", entry.getKey());
            item.put("position", entry.getValue()[0] / 1000.0);
            item.put("duration", entry.getValue()[1] / 1000.0);
            items.put(item);
        }
        data.put("items", items);

        AnimePlayerPlugin plugin = AnimePlayerPlugin.getInstance();
        if (plugin != null) plugin.emitFinished(data);

        if (player != null) {
            try {
                player.pause();
            } catch (Exception ignored) {}
        }
        finish();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (!finished && player != null) {
            recordCurrent(false);
            player.pause();
        }
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(tick);
        if (!finished) {
            finished = true;
            if (!suppress) {
                recordCurrent(true);
                JSObject data = new JSObject();
                data.put("reason", "closed");
                data.put(
                    "index",
                    baseIndex + (player != null ? player.getCurrentMediaItemIndex() : 0)
                );
                data.put(
                    "speed",
                    (double) (player != null ? player.getPlaybackParameters().speed : 1.0)
                );
                data.put("at", System.currentTimeMillis());
                JSArray items = new JSArray();
                for (Map.Entry<String, long[]> entry : progressMap.entrySet()) {
                    JSObject item = new JSObject();
                    item.put("id", entry.getKey());
                    item.put("position", entry.getValue()[0] / 1000.0);
                    item.put("duration", entry.getValue()[1] / 1000.0);
                    items.put(item);
                }
                data.put("items", items);
                AnimePlayerPlugin plugin = AnimePlayerPlugin.getInstance();
                if (plugin != null) plugin.emitFinished(data);
            }
        }

        if (player != null) {
            try {
                player.release();
            } catch (Exception ignored) {}
            player = null;
        }
        if (current == this) current = null;
        super.onDestroy();
    }
}
