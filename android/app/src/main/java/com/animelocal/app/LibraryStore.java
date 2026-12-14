package com.animelocal.app;

import android.net.Uri;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Registro en memoria de los archivos detectados con SAF. El servidor HTTP
 * local y el reproductor nativo consultan este registro por id.
 */
public final class LibraryStore {

    public static final class Entry {

        public final String id;
        public final String name;
        public final String path;
        public final String mime;
        public final String kind;
        public final long size;
        public final long lastModified;
        public final Uri uri;
        public final String url;

        public Entry(
            String id,
            String name,
            String path,
            String mime,
            String kind,
            long size,
            long lastModified,
            Uri uri,
            String url
        ) {
            this.id = id;
            this.name = name;
            this.path = path;
            this.mime = mime;
            this.kind = kind;
            this.size = size;
            this.lastModified = lastModified;
            this.uri = uri;
            this.url = url;
        }
    }

    private static final Map<String, Entry> ENTRIES = new ConcurrentHashMap<>();
    private static volatile String baseUrl = "";

    private LibraryStore() {}

    public static void clear() {
        ENTRIES.clear();
    }

    public static void put(Entry entry) {
        if (entry != null && entry.id != null) {
            ENTRIES.put(entry.id, entry);
        }
    }

    public static Entry get(String id) {
        return id == null ? null : ENTRIES.get(id);
    }

    public static int size() {
        return ENTRIES.size();
    }

    public static String getBaseUrl() {
        return baseUrl;
    }

    public static void setBaseUrl(String value) {
        baseUrl = value == null ? "" : value;
    }
}
