package app.youfree;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

/** Widget d'écran d'accueil : reprendre la dernière vidéo, chercher (à la voix), Shorts, Musique. */
public class YoutmusicWidget extends AppWidgetProvider {

    static final String PREFS = "youtmusic_widget";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) mgr.updateAppWidget(id, views(ctx));
    }

    static void refresh(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, YoutmusicWidget.class));
        for (int id : ids) mgr.updateAppWidget(id, views(ctx));
    }

    private static RemoteViews views(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String title = p.getString("title", "");
        String sub = p.getString("subtitle", "");
        String route = p.getString("route", "");
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_youtmusic);
        v.setTextViewText(R.id.w_label, title.isEmpty() ? "Youtmusic" : "Reprendre" + (sub.isEmpty() ? "" : " · " + sub));
        v.setTextViewText(R.id.w_title, title.isEmpty() ? "Ouvrir l’appli" : title);
        v.setOnClickPendingIntent(R.id.w_resume, open(ctx, 1, route.isEmpty() ? "home" : route));
        v.setOnClickPendingIntent(R.id.w_search, open(ctx, 2, "voice"));
        v.setOnClickPendingIntent(R.id.w_shorts, open(ctx, 3, "shorts"));
        v.setOnClickPendingIntent(R.id.w_music, open(ctx, 4, "music"));
        return v;
    }

    private static PendingIntent open(Context ctx, int code, String route) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("youtmusic://" + route), ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
