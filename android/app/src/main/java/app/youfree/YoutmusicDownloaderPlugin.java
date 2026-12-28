package app.youfree;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;

/** Télécharge les flux vidéo et audio, les assemble sans réencodage et enregistre dans Téléchargements. */
@CapacitorPlugin(name = "YoutmusicDownloader")
public class YoutmusicDownloaderPlugin extends Plugin {

    private final java.util.Set<String> stopped = java.util.concurrent.ConcurrentHashMap.newKeySet();

    /** Arrête un téléchargement au prochain morceau ; ses fichiers temporaires sont effacés. */
    @PluginMethod
    public void cancel(PluginCall call) {
        stopped.add(call.getString("job", ""));
        call.resolve();
    }

    @PluginMethod
    public void download(PluginCall call) {
        String video = call.getString("video"), audio = call.getString("audio");
        String ext = call.getString("ext", "mp4");
        String title = cleanName(call.getString("title", "video"));
        String job = call.getString("job", "");
        new Thread(() -> {
            File v = null, a = null, out = null;
            try {
                // Fichiers propres à ce téléchargement : deux téléchargements en même temps ne se mélangent pas.
                v = File.createTempFile("dl_v", null, getContext().getCacheDir());
                a = File.createTempFile("dl_a", null, getContext().getCacheDir());
                out = File.createTempFile("dl_out", "." + ext, getContext().getCacheDir());
                java.util.List<String> vp = parts(call, "videoParts"), ap = parts(call, "audioParts");
                if (vp.isEmpty()) fetch(job, video, v, 0, 80);
                else fetchParts(job, vp, v, 0, 80);
                boolean apart = !ap.isEmpty() || (audio != null && !audio.isEmpty());
                if (!ap.isEmpty()) fetchParts(job, ap, a, 80, 95);
                else if (apart) fetch(job, audio, a, 80, 95);
                progress(job, 96, "Assemblage");
                // Fichier déjà complet (image et son ensemble) : copié tel quel.
                if (!apart && vp.isEmpty()) {
                    File swap = out;
                    out = v;
                    v = swap;
                } else mux(v, apart ? a : v, out, ext.equals("webm") ? MediaMuxer.OutputFormat.MUXER_OUTPUT_WEBM : MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
                String path = save(out, title + "." + ext, ext.equals("webm") ? "video/webm" : "video/mp4", call.getString("folder"));
                progress(job, 100, "Terminé");
                JSObject r = new JSObject();
                r.put("path", path);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Téléchargement impossible : " + e.getMessage());
            } finally {
                for (File f : new File[] { v, a, out }) if (f != null) f.delete();
            }
        }).start();
    }

    private static java.util.List<String> parts(PluginCall call, String key) throws Exception {
        java.util.List<String> l = new java.util.ArrayList<>();
        com.getcapacitor.JSArray a = call.getArray(key);
        for (int i = 0; a != null && i < a.length(); i++) l.add(a.getString(i));
        return l;
    }

    /** Morceaux d'une liste HLS, reçus à plusieurs et écrits dans l'ordre. */
    private void fetchParts(String job, java.util.List<String> urls, File dest, int from, int to) throws Exception {
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(4);
        java.util.ArrayDeque<java.util.concurrent.Future<byte[]>> wait = new java.util.ArrayDeque<>();
        int next = 0;
        try (OutputStream os = new FileOutputStream(dest)) {
            for (int done = 0; done < urls.size(); done++) {
                // Quelques morceaux d'avance seulement : la mémoire du téléphone est limitée.
                while (next < urls.size() && wait.size() < 6) {
                    String u = urls.get(next++);
                    wait.add(pool.submit(() -> part(u)));
                }
                os.write(wait.remove().get());
                progress(job, from + (to - from) * (done + 1) / urls.size(), "Téléchargement");
            }
        } catch (java.util.concurrent.ExecutionException e) {
            throw e.getCause() instanceof Exception ? (Exception) e.getCause() : e;
        } finally {
            pool.shutdownNow();
        }
    }

    private static byte[] part(String url) throws Exception {
        Exception last = null;
        for (int i = 0; i < 3; i++) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            try {
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                int code = c.getResponseCode();
                if (code >= 400) throw new Exception("HTTP " + code);
                java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
                try (InputStream is = c.getInputStream()) {
                    pour(is, b);
                }
                return b.toByteArray();
            } catch (Exception e) {
                last = e;
                Thread.sleep(500L * (i + 1));
            } finally {
                c.disconnect();
            }
        }
        throw last;
    }

    /** Enregistre un texte (export des données) dans Téléchargements/Youfree. */
    @PluginMethod
    public void saveText(PluginCall call) {
        try {
            File tmp = new File(getContext().getCacheDir(), "export.json");
            try (OutputStream os = new FileOutputStream(tmp)) {
                os.write(call.getString("text", "").getBytes("UTF-8"));
            }
            String path = save(tmp, call.getString("name", "youfree.json"), "application/json", call.getString("folder"));
            tmp.delete();
            JSObject r = new JSObject();
            r.put("path", path);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Export impossible : " + e.getMessage());
        }
    }

    // ---------- Musiques visibles dans les fichiers : Musique/Youfree/Artiste/Titre
    private static final String MUSIC = Environment.DIRECTORY_MUSIC + "/Youfree/";
    /** Dossier des versions qui s'appelaient Écrin : ses fichiers restent valables. */
    private static final String MUSIC_BEFORE = Environment.DIRECTORY_MUSIC + "/Ecrin/";
    private final java.util.concurrent.ExecutorService copies = java.util.concurrent.Executors.newSingleThreadExecutor();

    /** Reçoit une musique par morceaux (base64) ; au dernier, la range dans Musique/Youfree. */
    @PluginMethod
    public void saveAudio(PluginCall call) {
        copies.execute(() -> {
            File tmp = new File(getContext().getCacheDir(), "mus_" + call.getString("job", "").replaceAll("\\W", "")), clean = null;
            boolean last = Boolean.TRUE.equals(call.getBoolean("last", false));
            try {
                try (OutputStream os = new FileOutputStream(tmp, !Boolean.TRUE.equals(call.getBoolean("first", false)))) {
                    os.write(android.util.Base64.decode(call.getString("data", ""), android.util.Base64.DEFAULT));
                }
                JSObject r = new JSObject();
                if (last) {
                    String mime = call.getString("mime", "audio/mp4"), ext = mime.contains("webm") ? "webm" : mime.contains("aac") ? "aac" : "m4a";
                    File src = tmp;
                    // Fichier ordinaire, lisible par tous les lecteurs (les flux de YouTube sont découpés en fragments).
                    try {
                        clean = File.createTempFile("mus_out", null, getContext().getCacheDir());
                        String e = remuxAudio(tmp, clean);
                        if (e != null) {
                            ext = e;
                            if (e.equals("m4a")) Tags.write(clean, call.getString("title", ""), call.getString("artist", ""));
                            src = clean;
                        }
                    } catch (Exception ignored) {
                        /* gardé tel quel */
                    }
                    String type = ext.equals("m4a") ? "audio/mp4" : ext.equals("ogg") ? "audio/ogg" : ext.equals("aac") ? "audio/aac" : "audio/webm";
                    r.put("uri", publish(src, cleanName(call.getString("artist", "")), cleanName(call.getString("title", "")), ext, type));
                }
                call.resolve(r);
            } catch (Exception e) {
                last = true;
                call.reject("Copie impossible : " + e.getMessage());
            } finally {
                if (last) tmp.delete();
                if (clean != null) clean.delete();
            }
        });
    }

    /** Recopie la piste sonore sans la réencoder. Renvoie l'extension, ou null si ce format ne s'y prête pas. */
    private String remuxAudio(File in, File out) throws Exception {
        MediaExtractor ex = new MediaExtractor();
        MediaMuxer m = null;
        try {
            ex.setDataSource(in.getAbsolutePath());
            for (int i = 0; i < ex.getTrackCount(); i++) {
                MediaFormat f = ex.getTrackFormat(i);
                String mime = f.getString(MediaFormat.KEY_MIME);
                boolean aac = MediaFormat.MIMETYPE_AUDIO_AAC.equals(mime);
                boolean opus = MediaFormat.MIMETYPE_AUDIO_OPUS.equals(mime) && Build.VERSION.SDK_INT >= 29;
                if (!aac && !opus) continue;
                ex.selectTrack(i);
                m = new MediaMuxer(out.getAbsolutePath(), aac ? MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4 : MediaMuxer.OutputFormat.MUXER_OUTPUT_OGG);
                int t = m.addTrack(f);
                m.start();
                copy(ex, m, t, f);
                m.stop();
                return aac ? "m4a" : "ogg";
            }
            return null;
        } finally {
            if (m != null) m.release();
            ex.release();
        }
    }

    private String publish(File src, String artist, String title, String ext, String mime) throws Exception {
        // Un nom de dossier ne finit pas par un point et ne commence pas par un point (dossier caché).
        String dir = "video".equals(artist) ? "" : artist.replaceAll("^[. ]+|[. ]+$", "");
        if (dir.isEmpty()) dir = "Artiste inconnu";
        String name = title.replaceAll("^[. ]+", "") + "." + ext;
        if (Build.VERSION.SDK_INT < 29) {
            File folder = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_MUSIC), "Youfree/" + dir);
            folder.mkdirs();
            File dest = new File(folder, name);
            try (InputStream is = new FileInputStream(src); OutputStream os = new FileOutputStream(dest)) {
                pour(is, os);
            }
            return Uri.fromFile(dest).toString();
        }
        android.content.ContentResolver cr = getContext().getContentResolver();
        ContentValues cv = new ContentValues();
        cv.put(MediaStore.Audio.Media.DISPLAY_NAME, name);
        cv.put(MediaStore.Audio.Media.MIME_TYPE, mime);
        cv.put(MediaStore.Audio.Media.RELATIVE_PATH, MUSIC + dir);
        cv.put(MediaStore.Audio.Media.IS_PENDING, 1);
        Uri uri = cr.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, cv);
        if (uri == null) throw new Exception("dossier Musique inaccessible");
        try (OutputStream os = cr.openOutputStream(uri); InputStream is = new FileInputStream(src)) {
            pour(is, os);
        } catch (Exception e) {
            // Stockage plein : pas de fichier incomplet.
            cr.delete(uri, null, null);
            throw e;
        }
        cv.clear();
        cv.put(MediaStore.Audio.Media.IS_PENDING, 0);
        cr.update(uri, cv, null, null);
        DevicePlugin.track(getContext(), uri);
        return uri.toString();
    }

    private static void pour(InputStream is, OutputStream os) throws Exception {
        byte[] b = new byte[1 << 16];
        int n;
        while ((n = is.read(b)) > 0) os.write(b, 0, n);
    }

    /** Le fichier est-il toujours là, et bien dans Musique/Youfree ? */
    private boolean musicThere(Uri u) {
        if ("file".equals(u.getScheme())) return new File(String.valueOf(u.getPath())).exists();
        if (Build.VERSION.SDK_INT < 29) return false;
        try (android.database.Cursor c = getContext().getContentResolver().query(u, new String[] { MediaStore.MediaColumns.RELATIVE_PATH }, null, null, null)) {
            return c != null && c.moveToFirst() && (String.valueOf(c.getString(0)).startsWith(MUSIC) || String.valueOf(c.getString(0)).startsWith(MUSIC_BEFORE));
        } catch (Exception e) {
            return false;
        }
    }

    /** Parmi ces fichiers, ceux qui n'existent plus (supprimés depuis une autre appli). */
    @PluginMethod
    public void missingAudio(PluginCall call) {
        copies.execute(() -> {
            com.getcapacitor.JSArray gone = new com.getcapacitor.JSArray();
            try {
                for (Object u : call.getArray("uris").toList()) if (!musicThere(Uri.parse(String.valueOf(u)))) gone.put(u);
                JSObject r = new JSObject();
                r.put("missing", gone);
                call.resolve(r);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void deleteAudio(PluginCall call) {
        copies.execute(() -> {
            try {
                Uri u = Uri.parse(call.getString("uri", ""));
                if (musicThere(u)) {
                    if ("file".equals(u.getScheme())) new File(String.valueOf(u.getPath())).delete();
                    else getContext().getContentResolver().delete(u, null, null);
                }
                call.resolve();
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    /** Nom de fichier accepté par Android : sans caractère interdit, 80 caractères au plus (255 octets maximum, jusqu’à 3 par caractère). */
    private static String cleanName(String s) {
        String n = s.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (n.length() > 80) {
            // La fin (« (1080p) ») est gardée ; on évite de couper un emoji en deux.
            int cut = Character.isHighSurrogate(n.charAt(68)) ? 68 : 69;
            n = n.substring(0, cut) + "…" + n.substring(n.length() - 8);
        }
        return n.isEmpty() ? "video" : n;
    }

    private void progress(String job, int p, String step) {
        if (p < 100 && stopped.remove(job)) throw new IllegalStateException("arrêté");
        JSObject o = new JSObject();
        o.put("job", job);
        o.put("percent", p);
        o.put("step", step);
        notifyListeners("progress", o);
    }

    /** Téléchargement par morceaux de 8 Mo (les serveurs vidéo limitent les requêtes trop longues). */
    private void fetch(String job, String url, File dest, int from, int to) throws Exception {
        long total = -1, done = 0, chunk = 8L << 20;
        try (OutputStream os = new FileOutputStream(dest)) {
            while (total < 0 || done < total) {
                long before = done;
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setRequestProperty("Range", "bytes=" + done + "-" + (done + chunk - 1));
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                int code = c.getResponseCode();
                if (code >= 400) throw new Exception("HTTP " + code);
                String cr = c.getHeaderField("Content-Range");
                if (cr != null && cr.contains("/")) total = Long.parseLong(cr.substring(cr.indexOf('/') + 1).trim());
                else if (total < 0) total = c.getContentLengthLong();
                try (InputStream is = c.getInputStream()) {
                    byte[] buf = new byte[1 << 16];
                    int n;
                    while ((n = is.read(buf)) > 0) {
                        os.write(buf, 0, n);
                        done += n;
                    }
                }
                c.disconnect();
                if (total > 0) progress(job, (int) (from + (to - from) * done / total), "Téléchargement");
                if (done == before) throw new Exception("réponse vide du serveur");
                if (code == 200) break; // serveur sans prise en charge des plages : tout est reçu
            }
        }
    }

    private void mux(File v, File a, File out, int format) throws Exception {
        MediaMuxer muxer = null;
        MediaExtractor ev = new MediaExtractor(), ea = new MediaExtractor();
        try {
            muxer = new MediaMuxer(out.getAbsolutePath(), format);
            ev.setDataSource(v.getAbsolutePath());
            ea.setDataSource(a.getAbsolutePath());
            int iv = track(ev, "video/"), ia = track(ea, "audio/");
            ev.selectTrack(iv);
            ea.selectTrack(ia);
            MediaFormat fv = ev.getTrackFormat(iv), fa = ea.getTrackFormat(ia);
            int tv = muxer.addTrack(fv), ta = muxer.addTrack(fa);
            muxer.start();
            // Les morceaux HLS ne commencent pas à zéro : même décalage retiré à l'image et au son.
            long zero = Math.max(0, Math.min(ev.getSampleTime(), ea.getSampleTime()));
            copy(ev, muxer, tv, fv, zero);
            copy(ea, muxer, ta, fa, zero);
            muxer.stop();
        } finally {
            // Libérés même en cas d'échec : sinon les téléchargements suivants échouent aussi.
            if (muxer != null) muxer.release();
            ev.release();
            ea.release();
        }
    }

    private static int track(MediaExtractor ex, String kind) throws Exception {
        for (int i = 0; i < ex.getTrackCount(); i++) if (String.valueOf(ex.getTrackFormat(i).getString(MediaFormat.KEY_MIME)).startsWith(kind)) return i;
        throw new Exception(kind.startsWith("video") ? "aucune image dans le fichier reçu" : "aucun son dans le fichier reçu");
    }

    private void copy(MediaExtractor ex, MediaMuxer m, int track, MediaFormat f) {
        copy(ex, m, track, f, 0);
    }

    private void copy(MediaExtractor ex, MediaMuxer m, int track, MediaFormat f, long zero) {
        // Images 4K : une image peut dépasser 4 Mo.
        int max = f.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE) ? f.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE) : 0;
        ByteBuffer buf = ByteBuffer.allocate(Math.max(4 << 20, max));
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        while (true) {
            int size = ex.readSampleData(buf, 0);
            if (size < 0) break;
            info.set(0, size, Math.max(0, ex.getSampleTime() - zero), (ex.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0 ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0);
            m.writeSampleData(track, buf, info);
            ex.advance();
        }
    }

    /** Choix d'un dossier (sélecteur Android) ; l'accès est conservé pour les prochaines fois. */
    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "onFolder");
    }

    @ActivityCallback
    private void onFolder(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Annulé");
            return;
        }
        Uri tree = result.getData().getData();
        getContext().getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        JSObject r = new JSObject();
        r.put("uri", tree.toString());
        String id = DocumentsContract.getTreeDocumentId(tree);
        r.put("label", id.contains(":") ? id.substring(id.indexOf(':') + 1) : id);
        call.resolve(r);
    }

    /** « Exporter vers… » : l'utilisateur choisit l'emplacement et le nom du fichier. */
    @PluginMethod
    public void saveTextAs(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json");
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "youfree.json"));
        startActivityForResult(call, i, "onCreateDoc");
    }

    @ActivityCallback
    private void onCreateDoc(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Annulé");
            return;
        }
        Uri uri = result.getData().getData();
        try (OutputStream os = getContext().getContentResolver().openOutputStream(uri)) {
            os.write(call.getString("text", "").getBytes("UTF-8"));
            JSObject r = new JSObject();
            r.put("path", uri.getLastPathSegment());
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Export impossible : " + e.getMessage());
        }
    }

    private String save(File src, String name, String mime, String folder) throws Exception {
        if (folder != null && !folder.isEmpty()) {
            // Dossier choisi par l'utilisateur.
            Uri tree = Uri.parse(folder);
            Uri dir = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            Uri doc = DocumentsContract.createDocument(getContext().getContentResolver(), dir, mime, name);
            if (doc == null) throw new Exception("dossier choisi inaccessible, choisis-le à nouveau");
            try (OutputStream os = getContext().getContentResolver().openOutputStream(doc); InputStream is = new FileInputStream(src)) {
                byte[] b = new byte[1 << 16];
                int n;
                while ((n = is.read(b)) > 0) os.write(b, 0, n);
            }
            DevicePlugin.track(getContext(), doc);
            String id = DocumentsContract.getTreeDocumentId(tree);
            return (id.contains(":") ? id.substring(id.indexOf(':') + 1) : id) + "/" + name;
        }
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
            cv.put(MediaStore.Downloads.MIME_TYPE, mime);
            cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Youfree");
            Uri uri = getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) throw new Exception("dossier Téléchargements inaccessible");
            try (OutputStream os = getContext().getContentResolver().openOutputStream(uri); InputStream is = new FileInputStream(src)) {
                byte[] b = new byte[1 << 16];
                int n;
                while ((n = is.read(b)) > 0) os.write(b, 0, n);
            } catch (Exception e) {
                // Copie interrompue (stockage plein…) : pas de fichier incomplet laissé dans Téléchargements.
                getContext().getContentResolver().delete(uri, null, null);
                throw e;
            }
            DevicePlugin.track(getContext(), uri);
            return "Téléchargements/Youfree/" + name;
        }
        File dir = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_MOVIES), "Youfree");
        dir.mkdirs();
        File dest = new File(dir, name);
        try (InputStream is = new FileInputStream(src); OutputStream os = new FileOutputStream(dest)) {
            byte[] b = new byte[1 << 16];
            int n;
            while ((n = is.read(b)) > 0) os.write(b, 0, n);
        }
        return dest.getAbsolutePath();
    }
}
