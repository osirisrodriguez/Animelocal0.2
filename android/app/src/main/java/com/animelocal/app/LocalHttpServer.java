package com.animelocal.app;

import android.content.Context;
import android.os.ParcelFileDescriptor;
import java.io.BufferedReader;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Servidor HTTP mínimo enlazado a 127.0.0.1 para que el WebView pueda mostrar
 * imágenes (portadas y fondos) leídas desde SAF sin exponerlas fuera del equipo.
 */
public final class LocalHttpServer {

    private static final int BUFFER_SIZE = 64 * 1024;

    private static ServerSocket serverSocket;
    private static String baseUrl = "";
    private static ExecutorService pool;

    private LocalHttpServer() {}

    public static synchronized String ensureStarted(Context context) {
        if (serverSocket != null && !serverSocket.isClosed()) {
            return baseUrl;
        }
        try {
            ServerSocket socket = new ServerSocket(
                0,
                50,
                InetAddress.getByName("127.0.0.1")
            );
            serverSocket = socket;
            baseUrl = "http://127.0.0.1:" + socket.getLocalPort();
            pool = Executors.newCachedThreadPool(runnable -> {
                Thread thread = new Thread(runnable, "AnimeLocalHttp");
                thread.setDaemon(true);
                return thread;
            });
            final Context appContext = context.getApplicationContext();
            Thread acceptThread = new Thread(
                () -> acceptLoop(appContext, socket),
                "AnimeLocalHttpAccept"
            );
            acceptThread.setDaemon(true);
            acceptThread.start();
            return baseUrl;
        } catch (Exception error) {
            return "";
        }
    }

    private static void acceptLoop(Context context, ServerSocket socket) {
        while (!socket.isClosed()) {
            try {
                final Socket client = socket.accept();
                pool.execute(() -> handle(client, context));
            } catch (Exception error) {
                if (socket.isClosed()) break;
            }
        }
    }

    private static void handle(Socket client, Context context) {
        try {
            client.setSoTimeout(15000);
            BufferedReader reader = new BufferedReader(
                new InputStreamReader(client.getInputStream(), StandardCharsets.UTF_8)
            );
            String requestLine = reader.readLine();
            if (requestLine == null) return;

            String[] requestParts = requestLine.split(" ");
            if (requestParts.length < 2) return;
            String method = requestParts[0].toUpperCase(Locale.ROOT);
            String target = requestParts[1];

            Map<String, String> headers = new HashMap<>();
            String headerLine;
            while ((headerLine = reader.readLine()) != null && !headerLine.isEmpty()) {
                int colon = headerLine.indexOf(':');
                if (colon > 0) {
                    headers.put(
                        headerLine.substring(0, colon).trim().toLowerCase(Locale.ROOT),
                        headerLine.substring(colon + 1).trim()
                    );
                }
            }

            OutputStream output = client.getOutputStream();

            if ("OPTIONS".equals(method)) {
                writeCors(output);
                output.write(
                    "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nConnection: close\r\n\r\n".getBytes(
                            StandardCharsets.US_ASCII
                        )
                );
                output.flush();
                return;
            }

            if (!"GET".equals(method) && !"HEAD".equals(method)) {
                writeStatus(output, 405, "Method Not Allowed");
                return;
            }

            String path = target;
            int queryIndex = path.indexOf('?');
            if (queryIndex >= 0) path = path.substring(0, queryIndex);

            if (!path.startsWith("/f/")) {
                writeStatus(output, 404, "Not Found");
                return;
            }

            String id = URLDecoder.decode(path.substring(3), "UTF-8");
            LibraryStore.Entry entry = LibraryStore.get(id);
            if (entry == null) {
                writeStatus(output, 404, "Not Found");
                return;
            }

            ParcelFileDescriptor descriptor = null;
            FileInputStream input = null;
            try {
                descriptor = context.getContentResolver().openFileDescriptor(entry.uri, "r");
                if (descriptor == null) {
                    writeStatus(output, 404, "Not Found");
                    return;
                }
                input = new FileInputStream(descriptor.getFileDescriptor());

                long total = entry.size > 0 ? entry.size : descriptor.getStatSize();
                String range = headers.get("range");

                long start = 0;
                long end = total > 0 ? total - 1 : -1;
                boolean partial = false;

                if (range != null && range.toLowerCase(Locale.ROOT).startsWith("bytes=") && total > 0) {
                    String spec = range.substring(6).split(",")[0].trim();
                    int dash = spec.indexOf('-');
                    try {
                        if (dash > 0) {
                            start = Long.parseLong(spec.substring(0, dash).trim());
                            String endPart = spec.substring(dash + 1).trim();
                            end = endPart.isEmpty() ? total - 1 : Long.parseLong(endPart);
                        } else if (dash == 0) {
                            long suffix = Long.parseLong(spec.substring(1).trim());
                            start = Math.max(0, total - suffix);
                        }
                        if (start < 0) start = 0;
                        if (end >= total) end = total - 1;
                        partial = true;
                    } catch (NumberFormatException ignored) {
                        start = 0;
                        end = total - 1;
                        partial = false;
                    }
                }

                if (total > 0 && end < start) {
                    output.write(
                        "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */".getBytes(
                                StandardCharsets.US_ASCII
                            )
                    );
                    output.write(String.valueOf(total).getBytes(StandardCharsets.US_ASCII));
                    output.write("\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
                    output.flush();
                    return;
                }

                long length = total > 0 ? end - start + 1 : -1;

                StringBuilder response = new StringBuilder();
                response
                    .append("HTTP/1.1 ")
                    .append(partial ? "206 Partial Content" : "200 OK")
                    .append("\r\n");
                response.append("Content-Type: ").append(contentTypeFor(entry)).append("\r\n");
                response.append("Accept-Ranges: bytes\r\n");
                if (length >= 0) {
                    response.append("Content-Length: ").append(length).append("\r\n");
                }
                if (partial) {
                    response
                        .append("Content-Range: bytes ")
                        .append(start)
                        .append('-')
                        .append(end)
                        .append('/')
                        .append(total)
                        .append("\r\n");
                }
                response
                    .append("Access-Control-Allow-Origin: *\r\n")
                    .append("Access-Control-Allow-Headers: Range\r\n")
                    .append(
                        "Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n"
                    )
                    .append("Cache-Control: no-store\r\n")
                    .append("Connection: close\r\n\r\n");
                output.write(response.toString().getBytes(StandardCharsets.US_ASCII));

                if ("HEAD".equals(method)) {
                    output.flush();
                    return;
                }

                if (start > 0) {
                    boolean positioned = false;
                    try {
                        input.getChannel().position(start);
                        positioned = true;
                    } catch (IOException ignored) {
                        positioned = false;
                    }
                    if (!positioned) skipFully(input, start);
                }

                byte[] buffer = new byte[BUFFER_SIZE];
                long remaining = length;
                while (remaining != 0) {
                    int toRead = remaining > 0
                        ? (int) Math.min(buffer.length, remaining)
                        : buffer.length;
                    int read = input.read(buffer, 0, toRead);
                    if (read <= 0) break;
                    output.write(buffer, 0, read);
                    if (remaining > 0) remaining -= read;
                }
                output.flush();
            } finally {
                if (input != null) {
                    try {
                        input.close();
                    } catch (Exception ignored) {}
                }
                if (descriptor != null) {
                    try {
                        descriptor.close();
                    } catch (Exception ignored) {}
                }
            }
        } catch (Exception ignored) {
        } finally {
            try {
                client.close();
            } catch (Exception ignored) {}
        }
    }

    private static String contentTypeFor(LibraryStore.Entry entry) {
        String mime = entry.mime;
        if (mime != null && !mime.isEmpty() && !"application/octet-stream".equals(mime)) {
            return mime;
        }
        return SafScanner.mimeForName(entry.name);
    }

    private static void writeStatus(OutputStream output, int code, String text) throws IOException {
        writeCors(output);
        output.write(
            (
                "HTTP/1.1 " + code + " " + text + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            ).getBytes(StandardCharsets.US_ASCII)
        );
        output.flush();
    }

    private static void writeCors(OutputStream output) throws IOException {
        output.write(
            ("Access-Control-Allow-Origin: *\r\n").getBytes(StandardCharsets.US_ASCII)
        );
    }

    private static void skipFully(FileInputStream input, long bytes) throws IOException {
        long remaining = bytes;
        while (remaining > 0) {
            long skipped = input.skip(remaining);
            if (skipped <= 0) {
                if (input.read() < 0) return;
                remaining -= 1;
            } else {
                remaining -= skipped;
            }
        }
    }
}
