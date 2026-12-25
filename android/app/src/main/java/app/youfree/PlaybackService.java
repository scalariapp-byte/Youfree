package app.youfree;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Service de premier plan : Android ne coupe pas la lecture quand l'appli est fermée ou l'écran éteint.
 * Il publie aussi un vrai lecteur système (MediaSession) : bandeau avec pochette en haut de l'écran, écran verrouillé,
 * montre, casque Bluetooth. Un seul bouton sert à lire et à mettre en pause.
 */
public class PlaybackService extends Service {
    static final String CHANNEL = "lecture";
    /** Ce qui est joué, donné par la page. */
    static String title = "Vidzik", text = "", art = "";
    static boolean playing = false, queue = false;
    static long position = 0, duration = 0;

    // Android fait planter l'appli si le service est arrêté entre startForegroundService() et startForeground() :
    // un arrêt demandé trop tôt est donc remis juste après l'affichage de la notification.
    private static int pending = 0;
    private static boolean stopWanted = false;
    private static PlaybackService live;

    private final Handler main = new Handler(Looper.getMainLooper());
    private MediaSession session;
    private PowerManager.WakeLock wake;
    private Bitmap cover;
    private String coverUrl = "";
    /** Casque débranché : pause, au lieu de continuer sur le haut-parleur. */
    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (playing) BackgroundPlaybackPlugin.emit("toggle");
        }
    };

    static synchronized void starting() {
        pending++;
        stopWanted = false;
    }

    /** Démarrage terminé (ou refusé) ; exécute l'arrêt demandé entre-temps. */
    static synchronized void started(Service s) {
        if (pending > 0) pending--;
        if (pending == 0 && stopWanted) {
            stopWanted = false;
            if (s != null) s.stopSelf();
        }
    }

    static synchronized boolean canStopNow() {
        if (pending == 0) return true;
        stopWanted = true;
        return false;
    }

    /** Service déjà en route : mise à jour directe (Android interdit de le redémarrer quand l'appli est fermée). */
    static boolean refreshLive() {
        PlaybackService s = live;
        if (s == null) return false;
        s.main.post(() -> {
            if (live == s) s.show();
        });
        return true;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        live = this;
        session = new MediaSession(this, "Vidzik");
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                if (!playing) BackgroundPlaybackPlugin.emit("toggle");
            }

            @Override
            public void onPause() {
                if (playing) BackgroundPlaybackPlugin.emit("toggle");
            }

            @Override
            public void onSkipToNext() {
                BackgroundPlaybackPlugin.emit("next");
            }

            @Override
            public void onSkipToPrevious() {
                BackgroundPlaybackPlugin.emit("prev");
            }

            @Override
            public void onSeekTo(long pos) {
                position = pos;
                state();
                BackgroundPlaybackPlugin.emit("seek", pos);
            }

            @Override
            public void onStop() {
                close();
            }

            @Override
            public void onCustomAction(String a, Bundle extras) {
                if ("close".equals(a)) close();
            }
        });
        session.setActive(true);
        wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vidzik:lecture");
        wake.setReferenceCounted(false);
        IntentFilter f = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisy, f);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (action != null && !action.equals("show")) {
            if (action.equals("close")) close();
            else BackgroundPlaybackPlugin.emit(action);
            return START_NOT_STICKY;
        }
        show();
        started(this);
        return START_NOT_STICKY;
    }

    /** Tout s'arrête : son, bandeau, et la page gardée en vie si la fenêtre était fermée. */
    private void close() {
        BackgroundPlaybackPlugin.emit("close");
        playing = false;
        main.postDelayed(() -> {
            MainActivity.dropKept();
            stopSelf();
        }, 300);
    }

    private void state() {
        long can = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP;
        if (queue) can |= PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS;
        if (duration > 0) can |= PlaybackState.ACTION_SEEK_TO;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(can)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, position, playing ? 1f : 0f)
            .addCustomAction("close", "Fermer", android.R.drawable.ic_menu_close_clear_cancel)
            .build());
    }

    private void show() {
        MediaMetadata.Builder m = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, text);
        if (duration > 0) m.putLong(MediaMetadata.METADATA_KEY_DURATION, duration);
        boolean same = art.equals(coverUrl);
        if (same && cover != null) m.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, cover);
        session.setMetadata(m.build());
        state();

        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null)
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Lecture", NotificationManager.IMPORTANCE_LOW));
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Notification.Builder b = (Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this))
            .setSmallIcon(R.drawable.ic_stat_vidzik)
            .setContentTitle(title)
            .setContentText(text)
            .setShowWhen(false)
            .setOngoing(playing)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setDeleteIntent(act("close"))
            .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE));
        if (same && cover != null) b.setLargeIcon(cover);
        Notification.MediaStyle style = new Notification.MediaStyle().setMediaSession(session.getSessionToken());
        if (queue) b.addAction(android.R.drawable.ic_media_previous, "Précédent", act("prev"));
        b.addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Pause" : "Lecture", act("toggle"));
        if (queue) b.addAction(android.R.drawable.ic_media_next, "Suivant", act("next"));
        b.addAction(android.R.drawable.ic_menu_close_clear_cancel, "Fermer", act("close"));
        if (queue) style.setShowActionsInCompactView(0, 1, 2);
        else style.setShowActionsInCompactView(0, 1);
        b.setStyle(style);
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, b.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(1, b.build());
        } catch (RuntimeException e) {
            // Refusé par Android (appli en arrière-plan) : la lecture continue sans notification.
            stopSelf();
            return;
        }
        // Processeur gardé éveillé pendant la lecture : sans lui, le titre suivant ne se chargeait pas écran éteint.
        if (playing) wake.acquire(4 * 60 * 60 * 1000L);
        else if (wake.isHeld()) wake.release();
        if (!same) loadCover(art);
    }

    private void loadCover(String url) {
        coverUrl = url;
        cover = null;
        if (!url.startsWith("https://")) return;
        new Thread(() -> {
            Bitmap got = null;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                try (InputStream in = c.getInputStream()) {
                    got = BitmapFactory.decodeStream(in);
                } finally {
                    c.disconnect();
                }
                // Une image trop grande fait échouer la notification entière.
                int max = got == null ? 0 : Math.max(got.getWidth(), got.getHeight());
                if (max > 512) got = Bitmap.createScaledBitmap(got, got.getWidth() * 512 / max, got.getHeight() * 512 / max, true);
            } catch (Exception | OutOfMemoryError e) {
                // Pas de pochette : le bandeau reste utilisable.
            }
            Bitmap done = got;
            main.post(() -> {
                if (live != this || done == null || !url.equals(coverUrl) || !url.equals(art)) return;
                cover = done;
                show();
            });
        }).start();
    }

    private PendingIntent act(String a) {
        Intent i = new Intent(this, PlaybackService.class).setAction(a);
        return PendingIntent.getService(this, a.hashCode(), i, PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onDestroy() {
        if (live == this) live = null;
        playing = false;
        unregisterReceiver(noisy);
        if (wake.isHeld()) wake.release();
        session.setActive(false);
        session.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }
}
