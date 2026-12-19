package app.youfree;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.speech.RecognizerIntent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/** Recherche vocale : ouvre la fenêtre de dictée d'Android et renvoie le texte reconnu. */
@CapacitorPlugin(name = "VoiceSearch", requestCodes = { VoiceSearchPlugin.REQ })
public class VoiceSearchPlugin extends Plugin {

    static final int REQ = 9702;
    private PluginCall pending;

    @PluginMethod
    public void listen(PluginCall call) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH);
        String lang = call.getString("lang");
        if (lang != null && !lang.isEmpty()) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", "Parlez maintenant"));
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        try {
            pending = call;
            getActivity().startActivityForResult(i, REQ);
        } catch (ActivityNotFoundException e) {
            pending = null;
            call.reject("Aucune dictée vocale sur ce téléphone (installez l'appli Google)");
        }
    }

    @Override
    protected void handleOnActivityResult(int requestCode, int resultCode, Intent data) {
        super.handleOnActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ || pending == null) return;
        PluginCall call = pending;
        pending = null;
        if (resultCode != Activity.RESULT_OK || data == null) {
            call.reject("CANCELLED");
            return;
        }
        ArrayList<String> res = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        JSObject out = new JSObject();
        out.put("text", res != null && !res.isEmpty() ? res.get(0) : "");
        call.resolve(out);
    }
}
