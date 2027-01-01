// Lecture d'un code-barres, puis recherche de sa référence dans Scanette (lecture seule).
import { CONFIG } from './config.js?v=13';

// Familles de références reconnues : [débuts du code-barres, forme de la référence, marque, type de pièce, catégorie].
// Seulement les familles connues ; tout reste à relire avant de publier.
const BOSCH = ['4047023', '4047024', '4047025', '4047026', '316514'], NAPA = ['5056', '2000128'], PURFLUX = ['328606'], GATES = ['5414465', '5400608'], KYB = ['4909500', '4549762'];
const FAMILLES = [
  [BOSCH, /^0986(494|424|460)/, 'Bosch', 'Plaquettes de frein', 'freinage'], [BOSCH, /^0986(479|478)/, 'Bosch', 'Disque de frein', 'freinage'],
  [BOSCH, /^3397/, 'Bosch', 'Balai d’essuie-glace', 'carrosserie'], [BOSCH, /^0242/, 'Bosch', 'Bougie d’allumage', 'moteur'], [BOSCH, /^0250/, 'Bosch', 'Bougie de préchauffage', 'moteur'], [BOSCH, /./, 'Bosch'],
  [NAPA, /^NFA\d/, 'NAPA', 'Filtre à air', 'filtration'], [NAPA, /^NFO\d/, 'NAPA', 'Filtre à huile', 'filtration'], [NAPA, /^NFC\d/, 'NAPA', 'Filtre d’habitacle', 'filtration'], [NAPA, /^NFF\d/, 'NAPA', 'Filtre à carburant', 'filtration'],
  [NAPA, /^NBP\d/, 'NAPA', 'Plaquettes de frein', 'freinage'], [NAPA, /^NBD\d/, 'NAPA', 'Disque de frein', 'freinage'], [NAPA, /^N[A-Z]{2}\d/, 'NAPA'],
  [PURFLUX, /^AHC?\d/, 'Purflux', 'Filtre d’habitacle', 'filtration'], [PURFLUX, /^A\d/, 'Purflux', 'Filtre à air', 'filtration'], [PURFLUX, /^LS?\d/, 'Purflux', 'Filtre à huile', 'filtration'], [PURFLUX, /^(FC|FCS|C|CS)\d/, 'Purflux', 'Filtre à carburant', 'filtration'], [PURFLUX, /./, 'Purflux'],
  [GATES, /^\d+PK\d/, 'Gates', 'Courroie d’accessoires', 'moteur'], [GATES, /^\d{4}XS$/, 'Gates', 'Courroie de distribution', 'moteur'], [GATES, /./, 'Gates', '', 'moteur'],
  [KYB, /^SM\d/, 'KYB', 'Coupelle d’amortisseur', 'suspension'], [KYB, /^\d{6,7}$/, 'KYB', 'Amortisseur', 'suspension'], [KYB, /./, 'KYB', '', 'suspension'],
  [['0087295'], /./, 'NGK', '', 'moteur'], [['5012759'], /^TA\d/, 'Delphi', 'Rotule de direction', 'suspension'], [['5012759'], /^T[CDL]\d/, 'Delphi', '', 'suspension'], [['5012759'], /./, 'Delphi'], [['341352'], /./, 'SNR'],
];
export const famille = (code, ref) => {
  const c = code.replace(/^0+/, '').padStart(13, '0'), f = FAMILLES.find(([debuts, forme]) => debuts.some(x => c.startsWith(x)) && forme.test(ref));
  return f ? { marque: f[2], titre: f[3] || '', categorie: f[4] || '' } : {};
};
export const estCode = t => /^\d{12,14}$/.test(String(t).replace(/\s/g, ''));
export async function chercherCode(code, copie) { // Scanette d'abord, puis notre copie ; null si le code est inconnu
  const nu = code.replace(/^0+/, ''), formes = [...new Set([code, nu, nu.padStart(12, '0'), nu.padStart(13, '0')])];
  let panne = false;
  try {
  const r = await fetch(`${CONFIG.scanette.base}/rest/v1/catalog?select=ref&limit=1&code=in.(${formes.join(',')})`, { headers: { apikey: CONFIG.scanette.cle }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('scanette');
  const ref = (await r.json())[0]?.ref; if (ref) return ref;
  } catch { panne = true; }
  const ref = await copie(formes).catch(() => null);
  if (!ref && panne) throw new Error('scanette');
  return ref;
}

let flux = null, tour = 0;
export function arreter() { tour++; flux?.getTracks().forEach(t => t.stop()); flux = null; }
const charger = () => window.ZXing ? Promise.resolve() : new Promise((ok, non) => {
  const s = document.createElement('script'); s.src = 'zxing.js?v=13'; s.onload = ok; s.onerror = () => { s.remove(); non(new Error('lecteur')); }; document.head.append(s);
});
export async function scanner(video, trouve) { // appelle trouve(code) une seule fois
  arreter(); const moi = tour, pret = charger(); pret.catch(() => { });
  const f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  if (moi !== tour) return f.getTracks().forEach(t => t.stop());
  flux = f; video.srcObject = f; await Promise.all([video.play(), pret]);
  const Z = window.ZXing, F = Z.BarcodeFormat, lecteur = new Z.MultiFormatReader(), toile = document.createElement('canvas'), x = toile.getContext('2d', { willReadFrequently: true });
  lecteur.setHints(new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.UPC_A, F.EAN_8, F.CODE_128, F.ITF]], [Z.DecodeHintType.TRY_HARDER, true]]));
  let avant = '';
  const lire = () => {
    if (moi !== tour) return;
    let code = '';
    if (video.videoWidth) {
      const k = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
      toile.width = video.videoWidth * k; toile.height = video.videoHeight * k; x.drawImage(video, 0, 0, toile.width, toile.height);
      try { code = lecteur.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(toile)))).getText().trim(); } catch { }
    }
    if (/^\d{8,14}$/.test(code)) { // deux lectures identiques de suite, pour éviter une erreur
      if (code === avant) { arreter(); navigator.vibrate?.(60); return trouve(code); }
      avant = code;
    }
    setTimeout(lire, 120);
  };
  lire();
}
