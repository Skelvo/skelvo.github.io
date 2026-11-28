# Fiche protocole : TFT 800NK (CFDL26)

Source : la documentation et le code d'OpenCFLink (Android). Les valeurs ont été relevées sur de vraies
motos, dont une 800NK (CFDL26, logiciel `2.3.0.5`, `sdkVersion 1.1.2`). Cette fiche est réécrite avec
nos mots. Aucun code n'est copié. Ce qui reste à vérifier sur **ta** 2026 est marqué ⚠️.

## 1. Le QR code

Le TFT affiche une URL dont la requête contient les paramètres :

```
http://…/_sdk?modelid=37426&sn=XXXX&action=9&ssid=XXXX&pwd=XXXX&auth=wpa2-psk&mac=…&name=XXXX
```

| Paramètre | Rôle |
|---|---|
| `ssid`, `pwd`, `auth` | le Wi-Fi de la moto. Ces valeurs restent stables d'un scan à l'autre |
| `modelid` | `37426` pour la famille CFDL26 (800NK, 800MT, 1000 MT-X) |
| `action` | modes de connexion proposés (masque de bits) : bit 0 point d'accès, bit 1 point d'accès + Internet, bit 3 Wi-Fi Direct, bit 6 Bluetooth |
| `sn` | change à chaque affichage et ne sert pas à la connexion |

**Bonne nouvelle pour l'iPhone :** d'après OpenCFLink, la 800NK fonctionne en **mode point d'accès** (un
Wi-Fi WPA2 classique). L'iPhone devrait donc pouvoir le rejoindre via Réglages → Wi-Fi. L'étape 0 sert
à le confirmer ⚠️. Certaines autres motos utilisent un groupe Wi-Fi Direct (`DIRECT-…`). En général,
un iPhone peut aussi le rejoindre comme un Wi-Fi normal.

## 2. Topologie : c'est le téléphone qui est serveur

1. Le téléphone rejoint le Wi-Fi de la moto, qui n'a pas d'accès Internet. La moto est l'hôte `.1` du
   sous-réseau (`192.168.0.1` en point d'accès, `192.168.49.1` en Wi-Fi Direct).
2. Le téléphone **ouvre trois serveurs TCP** : `10920`, `10921` et `10922`.
3. Il se connecte **une fois** à `moto:10930`, envoie une « sonde », lit la réponse et ferme.
4. **La moto se connecte ensuite en retour** sur nos trois ports et mène la poignée de main.

| Port | Rôle | Format des trames |
|---|---|---|
| 10922 | contrôle (poignée de main, battements de cœur) | en-tête de 16 octets |
| 10921 | contrôle vidéo | en-tête de 8 octets |
| 10920 | données vidéo | en-tête de 8 octets, images envoyées brutes |
| 10930 | côté moto : sonde (+ annonce mDNS `_EasyConn._tcp`) | en-tête de 16 octets |

Côté iOS, il faut accepter l'autorisation **Réseau local**. Sinon les serveurs n'acceptent rien.

## 3. Trames de contrôle (16 octets, little-endian)

```
0   cmd       uint32
4   totalLen  uint32   = 16 + taille du contenu
8   magic     uint32   = cmd XOR totalLen   (trame rejetée si faux)
12  réservé   uint32   = 0
16… contenu (JSON le plus souvent)
```

**Règle générale : la réponse à `cmd` est `cmd + 1`, avec un contenu vide.**

### Déroulé

| # | Moto → téléphone | Téléphone → moto |
|---|---|---|
| 0 | (sur 10930) | `0x70000010` `{"phoneType":"Android","packageName":"com.cfmoto.cfmotointernational"}` |
| 0' | `0x70000011` `{"status":true}` | on ferme cette connexion |
| 1 | connexion n° 1 sur 10922 : `0x10000` (canal CAR_CTRL) | `0x10001` |
| 2 | `0x10010` CLIENT_INFO (JSON : `HUID`, `HUName`, `sdkVersion`, `version_name`…) | `0x10011` + notre CLIENT_INFO (voir ci-dessous) |
| 3 | `0x10690` `{"usbSpeed":…,"wifiSpeed":…}` | `0x10691` |
| 4 | connexion n° 2 sur 10922 : `0x20000` (canal CAR_DATA) | `0x20001` |
| 5 | rafale de notifications : `0x10780`, `0x103a0`, `0x10020`, `0x10040`, `0x10430`, `0x10450`, `0x10460`, puis `0x10600` toutes les ~2 s et `0x10750` | **acquitter chacune** (`cmd+1`). Sans ça, la moto n'ouvre jamais la vidéo |
| 6 | `0x103e0` CHECK_SN `{"client_set":"easy_conn","sn":"…"}` | `0x103e1`, puis `0x201c0` `{"isOk":true,"errCode":0,"errMsg":"","id":"<sn>","client_set":"easy_conn"}` |
| 7 | battement de cœur `0x70000000` | `0x70000001` |

Battement de cœur : certains TFT n'en envoient jamais et coupent la session au bout d'environ 7 s de
silence. L'appli en envoie donc un (`0x70000000`) toutes les 2 s tant que la moto ne le fait pas
elle-même. ⚠️ Il faut vérifier sur ta 800NK qui l'envoie.

### Notre CLIENT_INFO (réponse `0x10011`)

Ce sont les champs de l'appli officielle Android. La moto ne connaît pas d'autre client, donc on se
présente comme elle :

```json
{"pxcVersion":"1.0.2","phoneUUID":"<uuid>","phoneBrand":"Apple","phoneModel":"iPhoneXX,X",
 "phoneOsVersion":"35","phoneOs":"Android","package":"com.cfmoto.cfmotointernational",
 "versionCode":126,"token":0,"pubkey":"<clé publique RSA X.509, base64>",
 "encryptedHUID":"<HUID signé avec notre clé privée, base64>","bluetoothName":"MotoDash",
 "supportH264IFrame":true,"supportFunction":128,"supportScreenTouch":true,
 "appVersionFingerPrint":"motodash-ios"}
```

- La clé RSA fait 1024 bits et l'appli la génère à chaque lancement.
- `encryptedHUID` contient le HUID de la moto « chiffré » avec la clé privée, en PKCS#1 v1.5. Sur iOS,
  ça correspond à `SecKeyCreateSignature(.rsaSignatureDigestPKCS1v15Raw)`.
- `supportFunction` vaut `128` et `supportScreenTouch` vaut `true` pour les TFT récents
  (`sdkVersion` ≥ 1.x). Ils valent `0` et sont absents pour les anciens (0.9.x).
- `enableSockServerAuth=true` côté moto ne demande **rien d'autre** que `pubkey` + `encryptedHUID`.

⚠️ Il faut encore tester si la moto accepte `phoneBrand: "Apple"`. Sinon, on remplace par une marque
Android.

Une notification n'est **jamais** utilisée : `0x103a0` (identifiants du serveur FTP de mise à jour du
TFT). On l'acquitte et c'est tout. Écrire sur ce serveur peut endommager le tableau de bord.

## 4. Trames média (8 octets, little-endian)

```
0  cmdType  int16
2  cmdLen   uint16
4  token    int32   (0 dans nos réponses)
8… corps (cmdLen octets)
```

| cmdType | Sens | Réponse |
|---|---|---|
| 16 CONFIG_CAPTURE | moto → tél. (10921) | 17 : `encodeur i32` · `largeur u16` · `hauteur u16` · `ext u8` |
| 48 GET_VERSION | moto → tél. | 49 : `3 i32`, `1 i32` |
| 64 HEARTBEAT | moto → tél. | 65 (vide) |
| 96 CONFIG_CAPTURE_EXTEND | moto → tél. | 97 `{"state":0}` |
| 112 DATA_START | moto → tél. | 113 (vide). **La vidéo démarre** |
| 114 DATA_NEXT | moto → tél. (10920) | une image, **brute** (voir ci-dessous) |
| 128 START_H264 | moto → tél. | 129 (vide) |
| 32 TACTILE | moto → tél. | aucune. Corps : `action u16` (2 appui, 3 glisse, 1 relâche) · `x u16` · `y u32` · … |

CONFIG_CAPTURE (corps) : `largeur s16 @0`, `hauteur s16 @2`, `fps i32 @4`, `encodeur i32 @8` (2 = H.264),
… `ext u8 @29`, puis le HUID chiffré à partir de `@32`.

La **800NK demande 720 × 712**. On répond avec des dimensions arrondies au multiple de 16 inférieur :
**720 × 704**.

### Envoi des images (port 10920)

La moto envoie `114` (corps vide) et attend **une** image. Quand elle l'a reçue, elle redemande. La
réponse n'a **pas** d'en-tête média :

```
[ taille : uint32 LE ][ unité H.264 Annex B : 00 00 00 01 + NAL … ]
```

⚠️ OpenCFLink indique que ce format est « déduit », mais il marche en pratique.

## 5. Vidéo attendue

- H.264 **Baseline**, sans B-frames, en Annex B.
- **SPS + PPS recollés devant chaque image clé.** La toute première image envoyée doit être une image
  clé, sinon l'écran reste noir.
- Environ 24 images/s (le rythme auquel la moto les réclame). Une image clé toutes les 5 s suffit,
  puisque le transport est TCP.
- Il faut produire des images **en continu**, même si rien ne bouge. Sans image pendant ~9 s, la moto
  coupe.
- Si la moto prend du retard, on vide la file d'attente et on force une image clé. Si on saute des
  images sans le faire, l'écran clignote en vert.
- Le Wi-Fi et le Bluetooth partagent la bande 2,4 GHz. Trop de débit fait hacher le son dans le casque.
  L'appli propose donc trois réglages : 600 kbit/s, 1,2 Mbit/s et 2,5 Mbit/s.

## 6. Hors Wi-Fi

- **Boutons du guidon** : ils n'arrivent pas par ce protocole. Ils arrivent en Bluetooth comme des
  touches média (lecture/pause, piste suivante, volume). → v0.4
- **Son** : comme d'habitude, iPhone → Bluetooth → moto → casque.
- Le BLE de la moto (verrouillage, télémétrie) n'est **pas** nécessaire pour l'affichage, et on n'y
  touche pas.

## 7. Correspondance dans le code

| Sujet | Fichier |
|---|---|
| Trames de 16 et 8 octets, numéros de commande | `MotoDash/Link/PxcFrame.swift` |
| Serveurs, sonde, poignée de main, envoi des images | `MotoDash/Link/BikeLink.swift` |
| Clé RSA, signature du HUID | `MotoDash/Link/RsaIdentity.swift` |
| Lecture du QR | `MotoDash/Link/QrInfo.swift` |
| Adresse de la moto (`.1` du sous-réseau) | `MotoDash/Link/LocalNetwork.swift` |
| Mire H.264 (VideoToolbox) | `MotoDash/Video/TestPatternEncoder.swift` |
