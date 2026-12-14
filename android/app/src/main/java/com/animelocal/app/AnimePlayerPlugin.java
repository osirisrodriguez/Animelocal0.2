package com.animelocal.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;

/**
 * Acceso a la biblioteca local mediante Storage Access Framework y reproducción
 * con ExoPlayer. Las películas pueden estar en la memoria interna o en un
 * pendrive USB-C montado por Android.
 */
@CapacitorPlugin(name = "AnimePlayer")
public class AnimePlayerPlugin extends Plugin {

    private static final String PREFS = "anime_local";
    private static final String KEY_TREE = "treeUri";
    private static final String KEY_FILES = "fileUris";
    private static final Object SCAN_LOCK = new Object();

    private static volatile AnimePlayerPlugin instance;

    private volatile JSObject pendingFinished;

    @Override
    public void load() {
        instance = this;
        LibraryStore.setBaseUrl(LocalHttpServer.ensureStarted(getContext()));
    }

    static AnimePlayerPlugin getInstance() {
        return instance;
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private boolean hasPersistedRead(Uri uri) {
        try {
            for (UriPermission permission : getContext()
                .getContentResolver()
                .getPersistedUriPermissions()) {
                if (permission.isReadPermission() && permission.getUri().equals(uri)) {
                    return true;
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    private void takeReadPermission(Uri uri) {
        try {
            getContext()
                .getContentResolver()
                .takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) {}
    }

    // ---------------------------------------------------------------------
    // Selección de carpeta / archivos
    // ---------------------------------------------------------------------

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        startActivityForResult(call, intent, "folderPicked");
    }

    @ActivityCallback
    private void folderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.reject("Selección cancelada", "cancelled");
            return;
        }
        Uri treeUri = data.getData();
        takeReadPermission(treeUri);
        prefs().edit().putString(KEY_TREE, treeUri.toString()).remove(KEY_FILES).apply();
        scanTreeAsync(call, treeUri);
    }

    @PluginMethod
    public void pickFiles(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        startActivityForResult(call, intent, "filesPicked");
    }

    @ActivityCallback
    private void filesPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            call.reject("Selección cancelada", "cancelled");
            return;
        }

        List<Uri> uris = new ArrayList<>();
        ClipData clipData = data.getClipData();
        if (clipData != null) {
            for (int index = 0; index < clipData.getItemCount(); index++) {
                Uri uri = clipData.getItemAt(index).getUri();
                if (uri != null) uris.add(uri);
            }
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }

        if (uris.isEmpty()) {
            call.reject("No se seleccionaron archivos", "empty");
            return;
        }

        for (Uri uri : uris) takeReadPermission(uri);
        JSONArray stored = new JSONArray();
        for (Uri uri : uris) stored.put(uri.toString());
        prefs().edit().putString(KEY_FILES, stored.toString()).remove(KEY_TREE).apply();
        scanDocumentsAsync(call, uris);
    }

    // ---------------------------------------------------------------------
    // Reanudar la última biblioteca
    // ---------------------------------------------------------------------

    @PluginMethod
    public void loadLast(PluginCall call) {
        Thread thread = new Thread(() -> {
            try {
                SharedPreferences prefs = prefs();
                String tree = prefs.getString(KEY_TREE, null);
                if (tree != null) {
                    Uri uri = Uri.parse(tree);
                    if (hasPersistedRead(uri)) {
                        scanAndResolve(call, SafScanner.scanTree(getContext(), uri));
                        return;
                    }
                }
                String storedFiles = prefs.getString(KEY_FILES, null);
                if (storedFiles != null) {
                    JSONArray array = new JSONArray(storedFiles);
                    List<Uri> uris = new ArrayList<>();
                    for (int index = 0; index < array.length(); index++) {
                        Uri uri = Uri.parse(array.getString(index));
                        if (hasPersistedRead(uri)) uris.add(uri);
                    }
                    if (!uris.isEmpty()) {
                        scanAndResolve(call, SafScanner.scanDocuments(getContext(), uris));
                        return;
                    }
                }
                call.resolve(emptyResult());
            } catch (Exception error) {
                call.resolve(emptyResult());
            }
        }, "AnimeLocalLoadLast");
        thread.setDaemon(true);
        thread.start();
    }

    private void scanTreeAsync(PluginCall call, Uri treeUri) {
        Thread thread = new Thread(() -> {
            try {
                scanAndResolve(call, SafScanner.scanTree(getContext(), treeUri));
            } catch (Exception error) {
                call.reject("No se pudo leer la carpeta", error);
            }
        }, "AnimeLocalScanFolder");
        thread.setDaemon(true);
        thread.start();
    }

    private void scanDocumentsAsync(PluginCall call, List<Uri> uris) {
        Thread thread = new Thread(() -> {
            try {
                scanAndResolve(call, SafScanner.scanDocuments(getContext(), uris));
            } catch (Exception error) {
                call.reject("No se pudieron leer los archivos", error);
            }
        }, "AnimeLocalScanFiles");
        thread.setDaemon(true);
        thread.start();
    }

    private void scanAndResolve(PluginCall call, SafScanner.ScanResult result) {
        synchronized (SCAN_LOCK) {
            LibraryStore.setBaseUrl(LocalHttpServer.ensureStarted(getContext()));
            LibraryStore.clear();
            for (LibraryStore.Entry entry : result.entries) {
                LibraryStore.put(entry);
            }
        }
        JSObject response = new JSObject();
        response.put("baseUrl", LibraryStore.getBaseUrl());
        JSArray files = new JSArray();
        for (LibraryStore.Entry entry : result.entries) {
            JSObject item = new JSObject();
            item.put("id", entry.id);
            item.put("name", entry.name);
            item.put("path", entry.path);
            item.put("mime", entry.mime);
            item.put("size", entry.size);
            item.put("lastModified", entry.lastModified);
            item.put("kind", entry.kind);
            item.put("url", entry.url);
            item.put("uri", entry.uri.toString());
            files.put(item);
        }
        response.put("files", files);
        call.resolve(response);
    }

    private JSObject emptyResult() {
        JSObject response = new JSObject();
        response.put("baseUrl", LibraryStore.getBaseUrl());
        response.put("files", new JSArray());
        return response;
    }

    // ---------------------------------------------------------------------
    // Duraciones
    // ---------------------------------------------------------------------

    @PluginMethod
    public void getDurations(PluginCall call) {
        JSArray ids = call.getArray("ids");
        if (ids == null) {
            call.reject("Faltan ids");
            return;
        }

        final List<String> requested = new ArrayList<>();
        for (int index = 0; index < ids.length(); index++) {
            String id = ids.optString(index, null);
            if (id != null) requested.add(id);
        }

        Thread thread = new Thread(() -> {
            JSObject durations = new JSObject();
            for (String id : requested) {
                LibraryStore.Entry entry = LibraryStore.get(id);
                double seconds = 0;
                if (entry != null && "video".equals(entry.kind)) {
                    MediaMetadataRetriever retriever = new MediaMetadataRetriever();
                    try {
                        retriever.setDataSource(getContext(), entry.uri);
                        String raw = retriever.extractMetadata(
                            MediaMetadataRetriever.METADATA_KEY_DURATION
                        );
                        if (raw != null) {
                            long millis = Long.parseLong(raw);
                            if (millis > 0) seconds = millis / 1000.0;
                        }
                    } catch (Exception ignored) {
                    } finally {
                        try {
                            retriever.release();
                        } catch (Exception ignored) {}
                    }
                }
                durations.put(id, seconds);
            }
            JSObject response = new JSObject();
            response.put("durations", durations);
            call.resolve(response);
        }, "AnimeLocalDurations");
        thread.setDaemon(true);
        thread.start();
    }

    // ---------------------------------------------------------------------
    // Reproducción nativa
    // ---------------------------------------------------------------------

    @PluginMethod
    public void play(PluginCall call) {
        JSArray items = call.getArray("items");
        if (items == null || items.length() == 0) {
            call.reject("No hay elementos para reproducir");
            return;
        }

        Intent intent = new Intent(getContext(), PlayerActivity.class);
        intent.putExtra("items", items.toString());
        intent.putExtra("startId", call.getString("startId", ""));
        Double startSeconds = call.getDouble("startSeconds", 0.0);
        Double speed = call.getDouble("speed", 1.0);
        Boolean autoNext = call.getBoolean("autoNext", true);
        intent.putExtra("startSeconds", startSeconds == null ? 0.0 : startSeconds);
        intent.putExtra("speed", speed == null ? 1.0 : speed);
        intent.putExtra("autoNext", autoNext == null ? true : autoNext);
        intent.putExtra("title", call.getString("title", "Anime Local"));

        PlayerActivity.finishCurrent();
        getActivity().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        PlayerActivity.finishCurrent();
        call.resolve();
    }

    @PluginMethod
    public void consumeFinished(PluginCall call) {
        JSObject finished = pendingFinished;
        pendingFinished = null;
        JSObject response = new JSObject();
        if (finished != null) response.put("finished", finished);
        call.resolve(response);
    }

    void emitFinished(JSObject data) {
        if (data == null) return;
        pendingFinished = data;
        try {
            notifyListeners("finished", data, true);
        } catch (Exception ignored) {}
    }
}
