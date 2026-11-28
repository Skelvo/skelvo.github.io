# MotoDash (iOS)

Appli iPhone personnelle qui envoie une image en H.264 sur l'écran TFT d'une moto compatible
« projection téléphone » par Wi-Fi, à la manière de CarPlay. Ce n'est **pas** Apple CarPlay, et l'appli
ne modifie rien sur la moto. Usage strictement personnel.

- Protocole : [`docs/PROTOCOLE.md`](docs/PROTOCOLE.md)
- Compilation : automatique sur un Mac de GitHub (`.github/workflows/moto-dash-ios.yml`)

## Où en est-on

| Version | Contenu | État |
|---|---|---|
| v0.1 | QR (scan ou collage), serveurs TCP, sonde, poignée de main, battement de cœur, écran Logs + « Copier » | écrit, **à tester sur la moto** |
| v0.2 | Mire de test H.264 (barres de couleur + « Salut Axoo » + heure qui défile) au format demandé par le TFT, qualité réglable | écrit, **à tester sur la moto** |
| v0.3 | Interface moto : carte, guidage, vitesse, musique/appels | à faire |
| v0.4 | Tactile du TFT + boutons du guidon (Bluetooth) | à faire |
| v1.0 | Reconnexion auto, mode nuit, tests sur route | à faire |

## Récupérer l'appli (sans Mac)

1. Sur GitHub : onglet **Actions** → workflow **MotoDash iOS** → dernier build vert.
2. Section **Artifacts** → télécharge `MotoDash-ipa` → dézippe → `MotoDash.ipa`.
3. Sur le PC : installe iTunes et iCloud **depuis le site d'Apple** (pas le Microsoft Store), puis
   Sideloadly.
4. Sur l'iPhone : Réglages → Confidentialité et sécurité → **Mode développeur** → activer.
5. Branche l'iPhone, puis « Faire confiance à cet ordinateur ».
6. Dans Sideloadly, glisse `MotoDash.ipa`, entre ton identifiant Apple et clique sur Start.
7. Sur l'iPhone : Réglages → Général → VPN et gestion de l'appareil → ton identifiant → **Faire confiance**.
8. Lance l'appli. Accepte **Caméra** (pour le QR) et **Réseau local** (pour la moto).

Avec un compte Apple gratuit, l'appli expire au bout de 7 jours. Il suffit de relancer Sideloadly.

## Tester sur la moto (à l'arrêt)

1. Mets le contact et ouvre le menu de connexion téléphone du TFT pour afficher le QR.
2. Dans l'appli, onglet **Moto** → « Scanner le QR du TFT ».
3. Réglages → Wi-Fi : rejoins le réseau indiqué par l'appli avec son mot de passe (bouton « Copier »).
4. Reviens dans l'appli → « Se connecter à la moto ».
5. Laisse tourner au moins 30 s, puis onglet **Logs** → **Copier** et colle le texte dans la conversation.

À observer :

- **v0.1 réussie** : les logs montrent `CLIENT_INFO`, `CHECK_SN`, et la connexion tient plus de 7 s.
- **v0.2 réussie** : la mire s'affiche sur le TFT et l'heure défile.
- Écran vert ou qui clignote : envoie les logs (c'est un problème d'images clés).
- Musique qui hache : baisse la qualité d'image.

## Développer

Le projet Xcode n'est pas versionné. Il est généré à partir de `project.yml` avec
[XcodeGen](https://github.com/yonaskolb/XcodeGen) :

```sh
cd moto-dash-ios
xcodegen generate
open MotoDash.xcodeproj   # sur un Mac, facultatif
```
