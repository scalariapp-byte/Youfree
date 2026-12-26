package app.youfree;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;

/** Inscrit le titre et l'artiste dans un fichier M4A, pour que les autres lecteurs les affichent. */
final class Tags {

    private Tags() {}

    private static byte[] box(String type, byte[]... parts) {
        int n = 8;
        for (byte[] p : parts) n += p.length;
        ByteBuffer b = ByteBuffer.allocate(n).putInt(n).put(type.getBytes(StandardCharsets.ISO_8859_1));
        for (byte[] p : parts) b.put(p);
        return b.array();
    }

    private static byte[] text(String type, String value) {
        return box(type, box("data", new byte[] { 0, 0, 0, 1, 0, 0, 0, 0 }, value.getBytes(StandardCharsets.UTF_8)));
    }

    /**
     * L'index « moov » complété est ajouté à la fin et l'ancien devient un espace vide : le son ne bouge pas, ses positions restent justes.
     * Faux si le fichier n'a pas la forme attendue : il est alors laissé intact.
     */
    static boolean write(File f, String title, String artist) throws IOException {
        try (RandomAccessFile r = new RandomAccessFile(f, "rw")) {
            long len = r.length(), at = 0, moovAt = -1;
            int moovSize = 0;
            while (at < len) {
                if (len - at < 8) return false;
                r.seek(at);
                long size = r.readInt() & 0xffffffffL;
                byte[] t = new byte[4];
                r.readFully(t);
                String type = new String(t, StandardCharsets.ISO_8859_1);
                if (size == 1) size = r.readLong();
                if (size < 8 || at + size > len) return false;
                if (type.equals("moof")) return false;
                if (type.equals("moov")) {
                    if (moovAt >= 0 || size > (64 << 20)) return false;
                    moovAt = at;
                    moovSize = (int) size;
                }
                at += size;
            }
            if (moovAt < 0) return false;
            byte[] moov = new byte[moovSize];
            r.seek(moovAt);
            r.readFully(moov);
            ByteArrayOutputStream kept = new ByteArrayOutputStream();
            ByteBuffer b = ByteBuffer.wrap(moov);
            for (int i = 8; i < moovSize; ) {
                if (moovSize - i < 8) return false;
                int n = b.getInt(i);
                if (n < 8 || i + n > moovSize) return false;
                if (!new String(moov, i + 4, 4, StandardCharsets.ISO_8859_1).equals("udta")) kept.write(moov, i, n);
                i += n;
            }
            byte[] zero = new byte[4];
            byte[] hdlr = box("hdlr", zero, zero, "mdirappl".getBytes(StandardCharsets.ISO_8859_1), new byte[9]);
            byte[] ilst = box("ilst", text("\u00a9nam", title), text("\u00a9ART", artist));
            byte[] udta = box("udta", box("meta", zero, hdlr, ilst));
            r.seek(len);
            r.write(box("moov", kept.toByteArray(), udta));
            // En dernier : interrompu avant, l'ancien index sert encore.
            r.seek(moovAt + 4);
            r.write("free".getBytes(StandardCharsets.ISO_8859_1));
            return true;
        }
    }
}
