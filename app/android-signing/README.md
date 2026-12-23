Signature de l'APK de test : la clé n'est PAS dans le dépôt.
Elle est lue depuis le secret GitHub `ANDROID_DEBUG_KEYSTORE` (fichier keystore encodé en base64,
alias androiddebugkey, mot de passe standard des clés debug). Avec ce secret, chaque nouvelle
version s'installe par-dessus la précédente. Sans lui, chaque compilation a une clé différente.
Pour le Play Store : créer une clé de production distincte, gardée uniquement dans les secrets.
