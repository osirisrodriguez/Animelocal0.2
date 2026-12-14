package com.animelocal.app;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;

/** Escanea carpetas y documentos obtenidos mediante Storage Access Framework. */
public final class SafScanner {

    public static final class ScanResult {

        public final String rootName;
        public final List<LibraryStore.Entry> entries;

        ScanResult(String rootName, List<LibraryStore.Entry> entries) {
            this.rootName = rootName;
            this.entries = entries;
        }
    }

    private static final String[] DOC_PROJECTION = {
        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE,
        DocumentsContract.Document.COLUMN_SIZE,
        DocumentsContract.Document.COLUMN_LAST_MODIFIED,
    };

    private SafScanner() {}

    private static final class DirNode {

        final String documentId;
        final List<String> parts;

        DirNode(String documentId, List<String> parts) {
            this.documentId = documentId;
            this.parts = parts;
        }
    }

    public static ScanResult scanTree(Context context, Uri treeUri) {
        ContentResolver resolver = context.getContentResolver();
        String rootDocumentId = DocumentsContract.getTreeDocumentId(treeUri);
        String rootName = queryDisplayName(resolver, treeUri, rootDocumentId);
        if (rootName == null || rootName.trim().isEmpty()) rootName = "Biblioteca";

        List<String> rootParts = new ArrayList<>();
        rootParts.add(rootName);

        List<LibraryStore.Entry> entries = new ArrayList<>();
        AtomicInteger counter = new AtomicInteger(0);
        Deque<DirNode> pending = new ArrayDeque<>();
        pending.push(new DirNode(rootDocumentId, rootParts));

        while (!pending.isEmpty()) {
            DirNode node = pending.pop();
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(
                treeUri,
                node.documentId
            );
            Cursor cursor = null;
            try {
                cursor = resolver.query(childrenUri, DOC_PROJECTION, null, null, null);
                if (cursor == null) continue;
                int idIndex = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
                int nameIndex = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                int mimeIndex = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                int sizeIndex = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
                int modifiedIndex = cursor.getColumnIndex(
                    DocumentsContract.Document.COLUMN_LAST_MODIFIED
                );

                while (cursor.moveToNext()) {
                    String documentId = idIndex >= 0 ? cursor.getString(idIndex) : null;
                    if (documentId == null) continue;
                    String displayName = nameIndex >= 0 ? cursor.getString(nameIndex) : null;
                    if (displayName == null) displayName = "Sin nombre";
                    String mimeType = mimeIndex >= 0 ? cursor.getString(mimeIndex) : null;
                    boolean isDirectory =
                        DocumentsContract.Document.MIME_TYPE_DIR.equals(mimeType);
                    long size = sizeIndex >= 0 && !cursor.isNull(sizeIndex)
                        ? cursor.getLong(sizeIndex)
                        : 0L;
                    long lastModified = modifiedIndex >= 0 && !cursor.isNull(modifiedIndex)
                        ? cursor.getLong(modifiedIndex)
                        : 0L;

                    List<String> childParts = new ArrayList<>(node.parts);
                    childParts.add(displayName);

                    if (isDirectory) {
                        pending.push(new DirNode(documentId, childParts));
                        continue;
                    }

                    String kind = kindForName(displayName, mimeType);
                    if (kind == null) continue;

                    Uri fileUri = DocumentsContract.buildDocumentUriUsingTree(
                        treeUri,
                        documentId
                    );
                    if (size <= 0) size = statSize(resolver, fileUri);
                    entries.add(
                        makeEntry(
                            "f" + counter.getAndIncrement(),
                            displayName,
                            joinPath(childParts),
                            kind,
                            size,
                            lastModified,
                            fileUri
                        )
                    );
                }
            } catch (Exception ignored) {
                // Una carpeta ilegible no debe abortar el escaneo completo.
            } finally {
                if (cursor != null) {
                    try {
                        cursor.close();
                    } catch (Exception ignored) {}
                }
            }
        }

        return new ScanResult(rootName, entries);
    }

    public static ScanResult scanDocuments(Context context, List<Uri> uris) {
        ContentResolver resolver = context.getContentResolver();
        List<LibraryStore.Entry> entries = new ArrayList<>();
        AtomicInteger counter = new AtomicInteger(0);

        for (Uri uri : uris) {
            String displayName = queryOpenableName(resolver, uri);
            if (displayName == null || displayName.trim().isEmpty()) {
                displayName = uri.getLastPathSegment();
            }
            if (displayName == null) displayName = "Archivo";
            String mime = resolver.getType(uri);
            String kind = kindForName(displayName, mime);
            if (kind == null) continue;
            long size = queryOpenableSize(resolver, uri);
            if (size <= 0) size = statSize(resolver, uri);
            entries.add(
                makeEntry(
                    "f" + counter.getAndIncrement(),
                    displayName,
                    displayName,
                    kind,
                    size,
                    0L,
                    uri
                )
            );
        }

        return new ScanResult("Archivos", entries);
    }

    private static LibraryStore.Entry makeEntry(
        String id,
        String name,
        String path,
        String kind,
        long size,
        long lastModified,
        Uri uri
    ) {
        String mime = mimeForName(name);
        String url = LibraryStore.getBaseUrl() + "/f/" + id;
        return new LibraryStore.Entry(
            id,
            name,
            path,
            mime,
            kind,
            size,
            lastModified,
            uri,
            url
        );
    }

    private static String joinPath(List<String> parts) {
        StringBuilder builder = new StringBuilder();
        for (int i = 0; i < parts.size(); i++) {
            if (i > 0) builder.append('/');
            builder.append(parts.get(i));
        }
        return builder.toString();
    }

    private static String queryDisplayName(
        ContentResolver resolver,
        Uri treeUri,
        String documentId
    ) {
        Uri documentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, documentId);
        Cursor cursor = null;
        try {
            cursor = resolver.query(
                documentUri,
                new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME },
                null,
                null,
                null
            );
            if (cursor != null && cursor.moveToFirst()) {
                return cursor.getString(0);
            }
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (Exception ignored) {}
            }
        }
        return null;
    }

    private static String queryOpenableName(ContentResolver resolver, Uri uri) {
        Cursor cursor = null;
        try {
            cursor = resolver.query(
                uri,
                new String[] { OpenableColumns.DISPLAY_NAME },
                null,
                null,
                null
            );
            if (cursor != null && cursor.moveToFirst()) return cursor.getString(0);
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (Exception ignored) {}
            }
        }
        return null;
    }

    private static long queryOpenableSize(ContentResolver resolver, Uri uri) {
        Cursor cursor = null;
        try {
            cursor = resolver.query(
                uri,
                new String[] { OpenableColumns.SIZE },
                null,
                null,
                null
            );
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) {
                return cursor.getLong(0);
            }
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (Exception ignored) {}
            }
        }
        return 0L;
    }

    private static long statSize(ContentResolver resolver, Uri uri) {
        ParcelFileDescriptor descriptor = null;
        try {
            descriptor = resolver.openFileDescriptor(uri, "r");
            return descriptor == null ? 0L : descriptor.getStatSize();
        } catch (Exception ignored) {
            return 0L;
        } finally {
            if (descriptor != null) {
                try {
                    descriptor.close();
                } catch (Exception ignored) {}
            }
        }
    }

    public static String kindForName(String name, String mimeType) {
        String lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (
            lower.endsWith(".mp4") ||
            lower.endsWith(".mkv") ||
            lower.endsWith(".webm") ||
            lower.endsWith(".m4v") ||
            lower.endsWith(".mov") ||
            lower.endsWith(".avi") ||
            lower.endsWith(".ogv") ||
            lower.endsWith(".ts") ||
            (mimeType != null && mimeType.startsWith("video/"))
        ) {
            return "video";
        }
        if (lower.endsWith(".srt") || lower.endsWith(".vtt")) return "subtitle";
        if (
            lower.endsWith(".jpg") ||
            lower.endsWith(".jpeg") ||
            lower.endsWith(".png") ||
            lower.endsWith(".webp") ||
            lower.endsWith(".gif")
        ) {
            return "image";
        }
        return null;
    }

    public static String mimeForName(String name) {
        String lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".mp4") || lower.endsWith(".m4v")) return "video/mp4";
        if (lower.endsWith(".mkv")) return "video/x-matroska";
        if (lower.endsWith(".webm")) return "video/webm";
        if (lower.endsWith(".mov")) return "video/quicktime";
        if (lower.endsWith(".avi")) return "video/x-msvideo";
        if (lower.endsWith(".ogv")) return "video/ogg";
        if (lower.endsWith(".ts")) return "video/mp2t";
        if (lower.endsWith(".srt")) return "application/x-subrip";
        if (lower.endsWith(".vtt")) return "text/vtt";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        return "application/octet-stream";
    }
}
