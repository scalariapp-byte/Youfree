package app.youfree;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.IntentSender;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

/**
 * Connexion au compte Google du téléphone (écran de choix de compte natif) pour obtenir
 * un jeton d'accès YouTube : aimer une vidéo, commenter. Aucun mot de passe ne passe par l'appli.
 */
@CapacitorPlugin(name = "GoogleAccount", requestCodes = { GoogleAccountPlugin.REQ })
public class GoogleAccountPlugin extends Plugin {

    static final int REQ = 9701;
    private static final String SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
    private PluginCall pending;

    @PluginMethod
    public void authorize(PluginCall call) {
        final boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", true));
        AuthorizationRequest req = AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(SCOPE))).build();
        Identity.getAuthorizationClient(getActivity())
            .authorize(req)
            .addOnSuccessListener((AuthorizationResult r) -> {
                if (r.hasResolution()) {
                    if (!interactive) {
                        call.reject("NEEDS_CONSENT");
                        return;
                    }
                    PendingIntent pi = r.getPendingIntent();
                    if (pi == null) {
                        call.reject("Google : écran de connexion indisponible");
                        return;
                    }
                    try {
                        pending = call;
                        getActivity().startIntentSenderForResult(pi.getIntentSender(), REQ, null, 0, 0, 0);
                    } catch (IntentSender.SendIntentException e) {
                        pending = null;
                        call.reject("Google : " + e.getMessage());
                    }
                } else {
                    resolveToken(call, r);
                }
            })
            .addOnFailureListener((Exception e) -> call.reject(message(e)));
    }

    @Override
    protected void handleOnActivityResult(int requestCode, int resultCode, Intent data) {
        super.handleOnActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ || pending == null) return;
        PluginCall call = pending;
        pending = null;
        if (resultCode != Activity.RESULT_OK) {
            call.reject("Connexion annulée");
            return;
        }
        try {
            AuthorizationResult r = Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(data);
            resolveToken(call, r);
        } catch (ApiException e) {
            call.reject(message(e));
        }
    }

    /** Oublie le jeton (déconnexion) : le prochain accès redemandera le compte. */
    @PluginMethod
    public void clearToken(PluginCall call) {
        final String token = call.getString("token");
        new Thread(() -> {
            try {
                if (token != null && !token.isEmpty()) GoogleAuthUtil.clearToken(getContext(), token);
            } catch (Exception ignored) {
                // déjà expiré ou révoqué
            }
            call.resolve();
        }).start();
    }

    private void resolveToken(PluginCall call, AuthorizationResult r) {
        String token = r.getAccessToken();
        if (token == null || token.isEmpty()) {
            call.reject("Google n'a pas renvoyé d'accès YouTube");
            return;
        }
        JSObject o = new JSObject();
        o.put("accessToken", token);
        call.resolve(o);
    }

    private String message(Exception e) {
        if (e instanceof ApiException) {
            int code = ((ApiException) e).getStatusCode();
            // 10 = DEVELOPER_ERROR : identifiant OAuth Android absent ou empreinte SHA-1 différente.
            if (code == 10) return "CONFIG: identifiant Google non configuré (code 10)";
            return "Google : erreur " + code;
        }
        return "Google : " + e.getMessage();
    }
}
