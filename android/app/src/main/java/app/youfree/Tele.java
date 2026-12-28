package app.youfree;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.MulticastSocket;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Télé du même réseau (Chromecast, Google TV, « Cast ») : recherche, commandes, et petit serveur
 * qui lui donne la vidéo. Même fonctionnement que macos/tele.mjs. Aucune dépendance à Android.
 */
final class Tele {
    static final class Tv {
        String id = "", name = "", model = "", host = "";
        int port;
        InetAddress me;
    }

    interface Out {
        void state(JSONObject s);
    }

    /** Essais seulement : une adresse de plus acceptée comme source. */
    static String testSource = null;

    // ---------- Recherche (mDNS) : une question sur le réseau local, chaque appareil répond
    private static final String SERVICE = "_googlecast._tcp.local";

    static byte[] question() {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        for (int x : new int[] { 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0 }) b.write(x);
        for (String p : SERVICE.split("\\.")) {
            b.write(p.length());
            b.write(p.getBytes(StandardCharsets.UTF_8), 0, p.length());
        }
        // 0x80 : réponse demandée directement à ce programme.
        for (int x : new int[] { 0, 0, 12, 0x80, 1 }) b.write(x);
        return b.toByteArray();
    }

    private static int u16(byte[] b, int at) {
        return ((b[at] & 255) << 8) | (b[at + 1] & 255);
    }

    /** Nom à cette position ; `end[0]` reçoit la position qui suit. */
    private static String readName(byte[] b, int at, int[] end) {
        StringBuilder s = new StringBuilder();
        int after = -1;
        for (int i = 0; i < 60; i++) {
            int n = b[at] & 255;
            if (n >= 0xc0) {
                if (after < 0) after = at + 2;
                at = u16(b, at) & 0x3fff;
                continue;
            }
            if (n == 0) {
                end[0] = after < 0 ? at + 1 : after;
                return s.toString();
            }
            if (s.length() > 0) s.append('.');
            s.append(new String(b, at + 1, n, StandardCharsets.UTF_8));
            at += n + 1;
        }
        throw new IllegalArgumentException("nom sans fin");
    }

    /** Appareil décrit par une réponse, ou null. */
    static Tv readAnswer(byte[] b, String from) {
        int[] end = { 0 };
        int at = 12;
        for (int i = u16(b, 4); i > 0; i--) {
            readName(b, at, end);
            at = end[0] + 4;
        }
        int total = u16(b, 6) + u16(b, 8) + u16(b, 10);
        Tv d = new Tv();
        d.host = from;
        for (int i = 0; i < total; i++) {
            String name = readName(b, at, end);
            int type = u16(b, end[0]);
            int data = end[0] + 10;
            at = data + u16(b, end[0] + 8);
            if (at > b.length) throw new IllegalArgumentException("réponse coupée");
            if (!name.endsWith(SERVICE)) continue;
            if (type == 33) d.port = u16(b, data + 4);
            if (type == 16) for (int p = data; p < at; p += (b[p] & 255) + 1) {
                String kv = new String(b, p + 1, b[p] & 255, StandardCharsets.UTF_8);
                if (kv.startsWith("id=")) d.id = kv.substring(3);
                if (kv.startsWith("fn=")) d.name = kv.substring(3);
                if (kv.startsWith("md=")) d.model = kv.substring(3);
            }
        }
        if (d.port == 0 || d.name.isEmpty()) return null;
        if (d.id.isEmpty()) d.id = from + ":" + d.port;
        return d;
    }

    static List<Tv> search(int ms) throws InterruptedException {
        Map<String, Tv> found = new ConcurrentHashMap<>();
        List<Thread> all = new ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.isPointToPoint()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (!(a instanceof Inet4Address)) continue;
                    Thread t = new Thread(() -> ask(n, a, ms, found));
                    all.add(t);
                    t.start();
                }
            }
        } catch (IOException e) {
            // Pas de réseau : aucune télé.
        }
        for (Thread t : all) t.join(ms + 1000);
        return new ArrayList<>(found.values());
    }

    private static void ask(NetworkInterface n, InetAddress me, int ms, Map<String, Tv> found) {
        try (MulticastSocket s = new MulticastSocket(new InetSocketAddress(me, 0))) {
            s.setNetworkInterface(n);
            s.setSoTimeout(250);
            byte[] q = question();
            DatagramPacket out = new DatagramPacket(q, q.length, InetAddress.getByName("224.0.0.251"), 5353);
            long start = System.nanoTime();
            int asked = 0;
            byte[] buf = new byte[9000];
            while (true) {
                long at = (System.nanoTime() - start) / 1000000;
                if (at > ms) return;
                if (asked == 0 || (asked == 1 && at > 700)) {
                    asked++;
                    s.send(out);
                }
                DatagramPacket in = new DatagramPacket(buf, buf.length);
                try {
                    s.receive(in);
                    Tv d = readAnswer(Arrays.copyOf(buf, in.getLength()), in.getAddress().getHostAddress());
                    if (d != null) {
                        d.me = me;
                        found.put(d.id, d);
                    }
                } catch (SocketTimeoutException | RuntimeException e) {
                    // Rien pour l'instant, ou réponse d'un autre appareil.
                }
            }
        } catch (IOException e) {
            // Carte réseau sans diffusion.
        }
    }

    // ---------- Messages Cast v2 : longueur sur 4 octets, puis un petit message protobuf
    private static final String LINK = "urn:x-cast:com.google.cast.tp.connection", BEAT = "urn:x-cast:com.google.cast.tp.heartbeat",
        TV = "urn:x-cast:com.google.cast.receiver", MEDIA = "urn:x-cast:com.google.cast.media", PLAYER = "CC1AD845";

    private static void field(ByteArrayOutputStream o, int k, String text) {
        byte[] b = text.getBytes(StandardCharsets.UTF_8);
        o.write((k << 3) | 2);
        int n = b.length;
        do {
            o.write((n & 0x7f) | (n > 0x7f ? 0x80 : 0));
            n >>>= 7;
        } while (n > 0);
        o.write(b, 0, b.length);
    }

    static byte[] encode(String to, String ns, String json) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        for (int i = 0; i < 4; i++) o.write(0);
        o.write(8);
        o.write(0);
        field(o, 2, "sender-youfree");
        field(o, 3, to);
        field(o, 4, ns);
        o.write(0x28);
        o.write(0);
        field(o, 6, json);
        byte[] b = o.toByteArray();
        int n = b.length - 4;
        for (int i = 0; i < 4; i++) b[i] = (byte) (n >>> (24 - 8 * i));
        return b;
    }

    /** {expéditeur, destinataire, canal, texte} */
    static String[] decode(byte[] b) {
        String[] f = new String[7];
        int[] at = { 0 };
        while (at[0] < b.length) {
            int tag = num(b, at);
            if ((tag & 7) == 0) num(b, at);
            else if ((tag & 7) == 2) {
                int n = num(b, at);
                if (n < 0 || n > b.length - at[0]) return null;
                if (tag >>> 3 < 7) f[tag >>> 3] = new String(b, at[0], n, StandardCharsets.UTF_8);
                at[0] += n;
            } else return null;
        }
        return new String[] { f[2], f[3], f[4], f[6] };
    }

    private static int num(byte[] b, int[] at) {
        int r = 0;
        for (int shift = 0; at[0] < b.length; shift += 7) {
            int x = b[at[0]++];
            r |= (x & 0x7f) << shift;
            if ((x & 0x80) == 0) break;
        }
        return r;
    }

    // ---------- La vidéo, servie à la télé
    private static final int CHUNK = 1 << 20;

    static boolean allowed(String url) {
        try {
            if (testSource != null && url.startsWith(testSource)) return true;
            URI u = new URI(url);
            return "https".equals(u.getScheme()) && u.getHost() != null && u.getHost().endsWith(".googlevideo.com") && u.getUserInfo() == null;
        } catch (Exception e) {
            return false;
        }
    }

    private static final class Item {
        String url, mime;
        byte[] bytes;
        long size;
        /** Vidéo en morceaux : liste principale, sous-listes, et adresse de chaque morceau. */
        String master;
        final List<String> lists = new ArrayList<>();
        final List<String> segs = new ArrayList<>();
        final Map<String, Integer> index = new HashMap<>();

        synchronized int seg(String u) {
            Integer i = index.get(u);
            if (i == null) {
                i = segs.size();
                segs.add(u);
                index.put(u, i);
            }
            return i;
        }

        synchronized String at(int i) {
            return i < segs.size() ? segs.get(i) : null;
        }
    }

    private static HttpURLConnection get(String url, String range) throws IOException {
        for (int i = 0; ; i++) {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(10000);
                c.setReadTimeout(20000);
                if (range != null) c.setRequestProperty("Range", range);
                int s = c.getResponseCode();
                if (s != (range == null ? 200 : 206)) throw new IOException("HTTP " + s);
                return c;
            } catch (IOException e) {
                if (c != null) c.disconnect();
                if (i == 2) throw e;
                try {
                    Thread.sleep(400L * (i + 1));
                } catch (InterruptedException x) {
                    throw e;
                }
            }
        }
    }

    private static byte[] all(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
        return o.toByteArray();
    }

    private static byte[] part(Item it, long from, long to) throws IOException {
        if (it.bytes != null) return Arrays.copyOfRange(it.bytes, (int) from, (int) Math.min(to + 1, it.bytes.length));
        HttpURLConnection c = get(it.url, "bytes=" + from + "-" + to);
        try (InputStream in = c.getInputStream()) {
            String r = c.getHeaderField("Content-Range");
            if (it.size == 0 && r != null && r.contains("/")) {
                try {
                    it.size = Long.parseLong(r.substring(r.indexOf('/') + 1).trim());
                } catch (NumberFormatException e) {
                    // Taille non annoncée.
                }
            }
            return all(in);
        } finally {
            c.disconnect();
        }
    }

    private static final Pattern URI_ATTR = Pattern.compile("URI=\"([^\"]*)\"");
    private static final Pattern ROUTE = Pattern.compile("(/[0-9a-f]{32})(?:/([ls])/(\\d{1,7}))?");
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d{1,15})-(\\d{0,15})");

    /** Sous-liste réécrite : la télé demande chaque morceau à ce téléphone. */
    private static String list(Item it, String route, int n) throws IOException {
        String url = it.lists.get(n);
        HttpURLConnection c = get(url, null);
        String text;
        try (InputStream in = c.getInputStream()) {
            text = new String(all(in), StandardCharsets.UTF_8);
        } finally {
            c.disconnect();
        }
        URL base = new URL(url);
        StringBuilder o = new StringBuilder();
        for (String l : text.split("\\r?\\n")) {
            if (l.isEmpty()) continue;
            if (!l.startsWith("#")) l = route + "/s/" + it.seg(new URL(base, l).toString());
            else {
                Matcher m = URI_ATTR.matcher(l);
                if (m.find()) l = l.substring(0, m.start(1)) + route + "/s/" + it.seg(new URL(base, m.group(1)).toString()) + l.substring(m.end(1));
            }
            o.append(l).append('\n');
        }
        return o.toString();
    }

    private static void head(OutputStream o, String status, String mime, long length, String more) throws IOException {
        o.write(("HTTP/1.1 " + status + "\r\nConnection: close\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: *\r\nAccess-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\nCache-Control: no-store\r\n"
            + (mime == null ? "" : "Content-Type: " + mime + "\r\n") + (length < 0 ? "" : "Content-Length: " + length + "\r\n") + more + "\r\n").getBytes(StandardCharsets.UTF_8));
    }

    private void serve(Socket s) {
        try (Socket sock = s) {
            sock.setSoTimeout(20000);
            sock.setTcpNoDelay(true);
            InputStream in = sock.getInputStream();
            StringBuilder q = new StringBuilder();
            while (q.length() < 16384 && q.indexOf("\r\n\r\n") < 0) {
                int c = in.read();
                if (c < 0) return;
                q.append((char) c);
            }
            String[] lines = q.toString().split("\r\n");
            String[] first = lines[0].split(" ");
            String range = null;
            for (String l : lines) if (l.regionMatches(true, 0, "range:", 0, 6)) range = l.substring(6).trim();
            OutputStream o = sock.getOutputStream();
            Matcher r = ROUTE.matcher(first.length > 1 ? first[1] : "");
            Item it;
            synchronized (items) {
                it = r.matches() ? items.get(r.group(1)) : null;
            }
            String verb = first[0];
            if (it == null || !(verb.equals("GET") || verb.equals("HEAD") || verb.equals("OPTIONS"))) {
                head(o, "404 Not Found", null, 0, "");
                return;
            }
            if (verb.equals("OPTIONS")) {
                head(o, "204 No Content", null, -1, "");
                return;
            }
            boolean only = verb.equals("HEAD");
            try {
                if (it.master != null) pieces(it, r, o, only);
                else file(it, range, o, only);
            } catch (Late e) {
                // Réponse déjà commencée : la coupure la signale à la télé.
            } catch (IOException | RuntimeException e) {
                head(o, "502 Bad Gateway", null, 0, "");
            }
        } catch (IOException e) {
            // La télé a raccroché.
        }
    }

    private static final class Late extends IOException {
        Late(IOException e) {
            super(e);
        }
    }

    private static void pieces(Item it, Matcher r, OutputStream o, boolean only) throws IOException {
        String kind = r.group(2);
        int n = kind == null ? 0 : Integer.parseInt(r.group(3));
        if (!"s".equals(kind)) {
            if (kind != null && n >= it.lists.size()) {
                head(o, "404 Not Found", null, 0, "");
                return;
            }
            byte[] b = (kind == null ? it.master : list(it, r.group(1), n)).getBytes(StandardCharsets.UTF_8);
            head(o, "200 OK", "application/vnd.apple.mpegurl", b.length, "");
            if (!only) o.write(b);
            return;
        }
        String url = it.at(n);
        if (url == null || !allowed(url)) {
            head(o, "404 Not Found", null, 0, "");
            return;
        }
        HttpURLConnection c = get(url, null);
        try (InputStream in = c.getInputStream()) {
            String mime = c.getContentType();
            head(o, "200 OK", mime == null || !mime.matches("[\\w.+/-]+") ? "video/mp2t" : mime, c.getContentLength(), "");
            if (only) return;
            byte[] b = new byte[65536];
            try {
                for (int k; (k = in.read(b)) > 0; ) o.write(b, 0, k);
            } catch (IOException e) {
                throw new Late(e);
            }
        } finally {
            c.disconnect();
        }
    }

    private static void file(Item it, String range, OutputStream o, boolean only) throws IOException {
        Matcher m = RANGE.matcher(range == null ? "" : range);
        boolean some = m.matches();
        long from = some ? Long.parseLong(m.group(1)) : 0;
        byte[] ready = null;
        if (it.size == 0) {
            // Taille inconnue : le premier morceau la donne.
            ready = part(it, from, from + CHUNK - 1);
            if (it.size == 0) throw new IOException("taille inconnue");
        }
        if (from >= it.size) {
            head(o, "416 Range Not Satisfiable", null, 0, "Content-Range: bytes */" + it.size + "\r\n");
            return;
        }
        long end = it.size - 1;
        if (some && !m.group(2).isEmpty()) end = Math.min(end, Long.parseLong(m.group(2)));
        head(o, some ? "206 Partial Content" : "200 OK", it.mime, end - from + 1, "Accept-Ranges: bytes\r\n" + (some ? "Content-Range: bytes " + from + "-" + end + "/" + it.size + "\r\n" : ""));
        if (only) return;
        try {
            for (long at = from; at <= end; ) {
                byte[] b = ready != null ? ready : part(it, at, Math.min(at + CHUNK - 1, end));
                ready = null;
                if (b.length == 0) throw new IOException("morceau vide");
                int n = (int) Math.min(b.length, end - at + 1);
                o.write(b, 0, n);
                at += n;
            }
        } catch (IOException e) {
            throw new Late(e);
        }
    }

    // ---------- Une télé connectée
    private static final class Now {
        String key, url, state = "BUFFERING", idle = "";
        int session = -1, load;
        double time, wantTime = -1, rate = 1;
        boolean wantPlay;
    }

    private final LinkedHashMap<String, Item> items = new LinkedHashMap<>();
    private final ExecutorService pool = Executors.newCachedThreadPool();
    /** Les ordres partent d'un seul fil : Android interdit le réseau sur le fil de l'interface. */
    private final ExecutorService sender = Executors.newSingleThreadExecutor();
    private final CountDownLatch launched = new CountDownLatch(1);
    private final Tv tv;
    private final Out out;
    private SSLSocket sock;
    private OutputStream wire;
    private ServerSocket server;
    private String base;
    private int ids;
    private String app, transport;
    private Now cur;
    private boolean over;
    private volatile long heard = System.nanoTime();
    private double volume = 1;

    Tele(Tv tv, Out out) {
        this.tv = tv;
        this.out = out;
    }

    /** Connexion et démarrage du lecteur de la télé (bloquant). */
    void open() throws IOException {
        try {
            // Certificat propre à chaque appareil, comme pour toutes les applis Cast : on reste sur le réseau local.
            SSLContext c = SSLContext.getInstance("TLS");
            c.init(null, new TrustManager[] { new X509TrustManager() {
                @Override
                public void checkClientTrusted(X509Certificate[] a, String b) {}

                @Override
                public void checkServerTrusted(X509Certificate[] a, String b) {}

                @Override
                public X509Certificate[] getAcceptedIssuers() {
                    return new X509Certificate[0];
                }
            } }, null);
            sock = (SSLSocket) c.getSocketFactory().createSocket();
            if (tv.me != null) sock.bind(new InetSocketAddress(tv.me, 0));
            sock.connect(new InetSocketAddress(tv.host, tv.port), 6000);
            sock.setSoTimeout(6000);
            sock.startHandshake();
            sock.setSoTimeout(0);
            sock.setTcpNoDelay(true);
            wire = sock.getOutputStream();
            server = new ServerSocket(0, 50, sock.getLocalAddress());
            base = "http://" + sock.getLocalAddress().getHostAddress() + ":" + server.getLocalPort();
        } catch (Exception e) {
            close("");
            throw new IOException(tv.name + " ne répond pas");
        }
        pool.execute(() -> {
            while (true) {
                try {
                    Socket s = server.accept();
                    pool.execute(() -> serve(s));
                } catch (IOException | RuntimeException e) {
                    return;
                }
            }
        });
        pool.execute(this::listen);
        pool.execute(this::beat);
        send("receiver-0", LINK, json("type", "CONNECT"));
        ask("receiver-0", TV, json("type", "GET_STATUS"));
        ask("receiver-0", TV, json("type", "LAUNCH", "appId", PLAYER));
        boolean ok;
        try {
            ok = launched.await(15, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            ok = false;
        }
        synchronized (this) {
            if (ok && !over) return;
        }
        close("");
        throw new IOException(tv.name + " n’a pas démarré la lecture");
    }

    private static JSONObject json(Object... kv) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        return o;
    }

    private synchronized void send(String to, String ns, JSONObject j) {
        if (over) return;
        byte[] b = encode(to, ns, j.toString());
        sender.execute(() -> {
            try {
                wire.write(b);
                wire.flush();
            } catch (IOException e) {
                close("Connexion à la télé perdue");
            }
        });
    }

    private synchronized int ask(String to, String ns, JSONObject j) {
        int id = ++ids;
        try {
            j.put("requestId", id);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        send(to, ns, j);
        return id;
    }

    private synchronized void media(Object... kv) {
        if (transport == null || cur == null || cur.session < 0) return;
        JSONObject j = json(kv);
        try {
            j.put("mediaSessionId", cur.session);
        } catch (JSONException e) {
            return;
        }
        ask(transport, MEDIA, j);
    }

    private void listen() {
        try {
            DataInputStream in = new DataInputStream(sock.getInputStream());
            while (true) {
                int n = in.readInt();
                if (n < 0 || n > 1_000_000) throw new IOException("message trop long");
                byte[] b = new byte[n];
                in.readFully(b);
                heard = System.nanoTime();
                String[] m = decode(b);
                if (m == null || m[3] == null) continue;
                JSONObject j;
                try {
                    j = new JSONObject(m[3]);
                } catch (JSONException e) {
                    continue;
                }
                got(m[0], m[2], j);
            }
        } catch (IOException | RuntimeException e) {
            close("Connexion à la télé perdue");
        }
    }

    private synchronized void got(String from, String ns, JSONObject j) {
        String type = j.optString("type");
        if (BEAT.equals(ns) && type.equals("PING")) send(from, BEAT, json("type", "PONG"));
        else if (type.equals("RECEIVER_STATUS")) tvStatus(j.optJSONObject("status"));
        else if (type.equals("MEDIA_STATUS")) mediaStatus(j.optJSONArray("status"));
        else if (type.equals("LOAD_FAILED") && cur != null && j.optInt("requestId") == cur.load) say("La télé refuse cette vidéo");
        else if (type.equals("LAUNCH_ERROR")) close("Le lecteur de la télé n’a pas démarré");
        else if (LINK.equals(ns) && type.equals("CLOSE") && from != null && from.equals(transport)) close("Diffusion arrêtée sur la télé");
    }

    private void tvStatus(JSONObject s) {
        if (s == null) return;
        JSONObject v = s.optJSONObject("volume");
        if (v != null && v.has("level")) {
            volume = v.optDouble("level", volume);
            out.state(json("connected", true, "volume", volume));
        }
        JSONArray l = s.optJSONArray("applications");
        JSONObject a = l == null ? null : l.optJSONObject(0);
        if (app != null) {
            if (a == null || !app.equals(a.optString("sessionId"))) close(a != null && !a.optBoolean("isIdleScreen") ? "Une autre appli utilise la télé" : "Diffusion arrêtée sur la télé");
        } else if (a != null && PLAYER.equals(a.optString("appId")) && !a.optString("transportId").isEmpty()) {
            app = a.optString("sessionId");
            transport = a.optString("transportId");
            send(transport, LINK, json("type", "CONNECT"));
            launched.countDown();
        }
    }

    private void mediaStatus(JSONArray l) {
        for (int i = 0; l != null && i < l.length() && cur != null; i++) {
            JSONObject s = l.optJSONObject(i);
            if (s == null) continue;
            JSONObject m = s.optJSONObject("media");
            int id = s.optInt("mediaSessionId", -1);
            if (cur.session < 0 && m != null && cur.url.equals(m.optString("contentId"))) {
                cur.session = id;
                // Ordres donnés pendant que la télé préparait la vidéo.
                if (cur.wantTime >= 0) media("type", "SEEK", "currentTime", cur.wantTime);
                if (!cur.wantPlay) media("type", "PAUSE");
                if (cur.rate != 1) media("type", "SET_PLAYBACK_RATE", "playbackRate", cur.rate);
            }
            if (id != cur.session) continue;
            String st = s.optString("playerState");
            if (!st.isEmpty()) cur.state = st;
            cur.idle = st.equals("IDLE") ? s.optString("idleReason") : "";
            if (s.has("currentTime")) cur.time = s.optDouble("currentTime", cur.time);
            say(cur.idle.equals("ERROR") ? "La télé n’arrive pas à lire cette vidéo" : null);
        }
    }

    private void say(String error) {
        JSONObject o = json("connected", true, "key", cur.key, "state", cur.state, "idle", cur.idle, "time", cur.time, "volume", volume);
        try {
            if (error != null) o.put("error", error);
        } catch (JSONException e) {
            return;
        }
        out.state(o);
    }

    private void beat() {
        try {
            for (int i = 1; ; i++) {
                Thread.sleep(1000);
                synchronized (this) {
                    if (over) return;
                    // La télé n'annonce que les changements : sa position exacte est redemandée régulièrement.
                    if (i % 4 == 0 && cur != null && cur.state.equals("PLAYING")) media("type", "GET_STATUS");
                    if (i % 5 == 0) {
                        if (System.nanoTime() - heard > 20_000_000_000L) close("Connexion à la télé perdue");
                        else send("receiver-0", BEAT, json("type", "PING"));
                    }
                }
            }
        } catch (InterruptedException e) {
            // Fin de la diffusion.
        }
    }

    synchronized void close(String why) {
        if (over) return;
        over = true;
        launched.countDown();
        // Laisse partir « STOP » avant de raccrocher.
        sender.execute(() -> {
            try {
                if (sock != null) sock.close();
            } catch (IOException e) {
                // Déjà fermée.
            }
        });
        sender.shutdown();
        pool.shutdownNow();
        try {
            if (server != null) server.close();
        } catch (IOException e) {
            // Déjà fermé.
        }
        out.state(json("connected", false, "why", why));
    }

    /** Envoie une vidéo ou un son. `o` : key, url | hls {master, lists}, mime, title, artist, art, time, playing, rate, live, fmp4. */
    synchronized void load(JSONObject o, byte[] bytes) throws IOException {
        if (over || transport == null) throw new IOException("Aucune télé connectée");
        String mime = o.optString("mime");
        if (!mime.matches("(audio|video|application)/[\\w.+-]+")) throw new IOException("Format refusé");
        Item it = new Item();
        it.mime = mime;
        JSONObject hls = o.optJSONObject("hls");
        if (hls != null) {
            it.master = hls.optString("master");
            JSONArray l = hls.optJSONArray("lists");
            for (int i = 0; l != null && i < l.length(); i++) it.lists.add(l.optString(i));
            for (String u : it.lists) if (!allowed(u)) throw new IOException("Adresse refusée");
        } else if (bytes != null) {
            it.bytes = bytes;
            it.size = bytes.length;
        } else {
            it.url = o.optString("url");
            if (!allowed(it.url)) throw new IOException("Adresse refusée");
        }
        byte[] r = new byte[16];
        new SecureRandom().nextBytes(r);
        StringBuilder route = new StringBuilder("/");
        for (byte b : r) route.append(String.format("%02x", b & 255));
        if (it.master != null) it.master = it.master.replace("{base}", route);
        synchronized (items) {
            // La vidéo précédente reste un instant : la télé peut encore la lire.
            Iterator<String> old = items.keySet().iterator();
            while (items.size() > 1) {
                old.next();
                old.remove();
            }
            items.put(route.toString(), it);
        }
        Now n = new Now();
        n.key = o.optString("key");
        n.url = base + route;
        n.time = Math.max(0, o.optDouble("time", 0));
        n.wantPlay = o.optBoolean("playing");
        n.rate = o.optDouble("rate", 1);
        cur = n;
        boolean live = o.optBoolean("live"), image = mime.startsWith("video/") || hls != null;
        JSONArray art = new JSONArray();
        if (o.optString("art").startsWith("https://")) art.put(json("url", o.optString("art")));
        JSONObject meta = json("metadataType", image ? 0 : 3, "title", o.optString("title"), image ? "subtitle" : "artist", o.optString("artist"), "images", art);
        JSONObject media = json("contentId", n.url, "contentType", mime, "streamType", live ? "LIVE" : "BUFFERED", "metadata", meta);
        JSONObject j = json("type", "LOAD", "sessionId", app, "autoplay", n.wantPlay, "media", media);
        try {
            if (!live) j.put("currentTime", n.time);
            if (hls != null) {
                boolean f = o.optBoolean("fmp4");
                media.put("hlsSegmentFormat", f ? "fmp4" : "ts_aac");
                media.put("hlsVideoSegmentFormat", f ? "fmp4" : "mpeg2_ts");
            }
        } catch (JSONException e) {
            throw new IOException(e);
        }
        n.load = ask(transport, MEDIA, j);
    }

    synchronized void play(boolean on) {
        if (cur == null) return;
        cur.wantPlay = on;
        media("type", on ? "PLAY" : "PAUSE");
    }

    synchronized void seek(double t) {
        if (cur == null || !(t >= 0)) return;
        if (cur.session < 0) cur.wantTime = t;
        else media("type", "SEEK", "currentTime", t);
    }

    synchronized void rate(double r) {
        if (cur == null || !(r > 0)) return;
        cur.rate = r;
        media("type", "SET_PLAYBACK_RATE", "playbackRate", r);
    }

    synchronized void volume(double level) {
        if (level >= 0 && level <= 1) ask("receiver-0", TV, json("type", "SET_VOLUME", "volume", json("level", level)));
    }

    synchronized void stop() {
        if (over) return;
        if (app != null) ask("receiver-0", TV, json("type", "STOP", "sessionId", app));
        close("");
    }
}
