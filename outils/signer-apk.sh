#!/usr/bin/env bash
# Signe un APK avec la clé privée gardée dans les secrets GitHub.
#   signer-apk.sh <apk> [ancien-keystore alias mot-de-passe]
# Avec un ancien keystore : rotation de clé. L'ancienne clé (publique, donc compromise) atteste la
# nouvelle, et les applis installées se mettent à jour. À partir d'Android 9, un téléphone passé à
# la nouvelle clé refuse un APK signé seulement avec l'ancienne.
# Secrets : SIGN_KEYSTORE_BASE64 et SIGN_PASSWORD (créés par outils/nouvelle-cle.ps1).
set -euo pipefail
apk=$1
if [ -z "${SIGN_KEYSTORE_BASE64:-}" ] || [ -z "${SIGN_PASSWORD:-}" ]; then
  echo "::error::Secrets SIGN_KEYSTORE_BASE64 / SIGN_PASSWORD absents : rien n'est publié. Lancer outils/nouvelle-cle.ps1."
  exit 1
fi
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:?SDK Android introuvable}}
signer=$(ls -d "$sdk"/build-tools/*/apksigner | sort -V | tail -1)
umask 077; t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
printf %s "$SIGN_KEYSTORE_BASE64" | base64 -d > "$t/new.p12"
export SIGN_PASSWORD
new=(--ks "$t/new.p12" --ks-type PKCS12 --ks-key-alias applis --ks-pass env:SIGN_PASSWORD)
if [ $# -ge 4 ]; then
  export OLD_PASSWORD=$4
  old=(--ks "$2" --ks-key-alias "$3" --ks-pass env:OLD_PASSWORD --key-pass env:OLD_PASSWORD)
  "$signer" rotate --out "$t/lineage" --old-signer "${old[@]}" --new-signer "${new[@]}"
  "$signer" sign --out "$t/out.apk" --lineage "$t/lineage" --rotation-min-sdk-version 28 "${old[@]}" --next-signer "${new[@]}" "$apk"
else
  "$signer" sign --out "$t/out.apk" "${new[@]}" "$apk"
fi
# Contrôle : sur Android 9 et plus, c'est bien la nouvelle clé qui compte.
voulu=$(keytool -exportcert -keystore "$t/new.p12" -storetype PKCS12 -alias applis -storepass:env SIGN_PASSWORD 2>/dev/null | sha256sum | cut -d' ' -f1)
"$signer" verify --min-sdk-version 28 --print-certs "$t/out.apk" 2>/dev/null | grep -qi "SHA-256 digest: $voulu" || { echo "::error::Signature inattendue"; exit 1; }
cat "$t/out.apk" > "$apk"
echo "APK signé avec la nouvelle clé (SHA-256 $voulu)."
