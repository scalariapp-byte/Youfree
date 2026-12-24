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
                fetch(job, video, v, 0, 80);
                fetch(job, audio, a, 80, 95);
                progress(job, 96, "Assemblage");
                mux(v, a, out, ext.equals("webm") ? MediaMuxer.OutputFormat.MUXER_OUTPUT_WEBM : MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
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

    /** Enregistre un texte (export des données) dans Téléchargements/Vidzik. */
    @PluginMethod
    public void saveText(PluginCall call) {
        try {
            File tmp = new File(getContext().getCacheDir(), "export.json");
            try (OutputStream os = new FileOutputStream(tmp)) {
                os.write(call.getString("text", "").getBytes("UTF-8"));
            }
            String path = save(tmp, call.getString("name", "vidzik.json"), "application/json", call.getString("folder"));
            tmp.delete();
            JSObject r = new JSObject();
            r.put("path", path);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Export impossible : " + e.getMessage());
        }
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
            ev.selectTrack(0);
            ea.selectTrack(0);
            MediaFormat fv = ev.getTrackFormat(0), fa = ea.getTrackFormat(0);
            int tv = muxer.addTrack(fv), ta = muxer.addTrack(fa);
            muxer.start();
            copy(ev, muxer, tv, fv);
            copy(ea, muxer, ta, fa);
            muxer.stop();
        } finally {
            // Libérés même en cas d'échec : sinon les téléchargements suivants échouent aussi.
            if (muxer != null) muxer.release();
            ev.release();
            ea.release();
        }
    }

    private void copy(MediaExtractor ex, MediaMuxer m, int track, MediaFormat f) {
        // Images 4K : une image peut dépasser 4 Mo.
        int max = f.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE) ? f.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE) : 0;
        ByteBuffer buf = ByteBuffer.allocate(Math.max(4 << 20, max));
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        while (true) {
            int size = ex.readSampleData(buf, 0);
            if (size < 0) break;
            info.set(0, size, ex.getSampleTime(), (ex.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0 ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0);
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
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "vidzik.json"));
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
            cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Vidzik");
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
            return "Téléchargements/Vidzik/" + name;
        }
        File dir = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_MOVIES), "Vidzik");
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
