// Accès aux données : Supabase si config.js est rempli, sinon mode essai (navigateur).
import { CONFIG } from './config.js?v=13';
export const ESSAI = !CONFIG.base || new URLSearchParams(location.search).has('essai'); // ?essai : démonstration sans compte
if (ESSAI && CONFIG.base) document.querySelectorAll('a[href="./"],a[href="equipe.html"]').forEach(a => { a.href += '?essai'; });
export const CATEGORIES = { freinage: 'Freinage', moteur: 'Moteur', filtration: 'Filtration', suspension: 'Suspension', electricite: 'Électricité', eclairage: 'Éclairage', carrosserie: 'Carrosserie', autre: 'Autre' };
export const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const euros = n => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: n % 1 ? 2 : 0 }).format(n);
export const reduction = p => p.prix_origine > p.prix ? Math.floor((1 - p.prix / p.prix_origine) * 100) : 0;
export const vehicules = p => p.vehicule.split('\n').map(v => v.trim()).filter(Boolean);
export const sansAccent = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const DESSINS = {
  freinage: '<circle cx="50" cy="50" r="38"/><circle cx="50" cy="50" r="17"/><circle cx="50" cy="50" r="28" stroke-dasharray="0 11" stroke-width="5"/><circle cx="50" cy="50" r="6"/>',
  moteur: '<path d="M28 14h44v34H28zM28 22h44M28 30h44M43 48v10l-4 20h22l-4-20V48"/><circle cx="50" cy="80" r="11"/>',
  filtration: '<ellipse cx="50" cy="22" rx="28" ry="9"/><path d="M22 22v56c0 5 12 9 28 9s28-4 28-9V22M34 32v52M44 33v53M56 33v53M66 32v52"/>',
  suspension: '<path d="M50 6v12M30 18h40M32 26l36 10-36 10 36 10-36 10 36 10M30 82h40M50 82v12"/>',
  electricite: '<path d="M14 32h72v50H14zM24 32v-9h14v9M62 32v-9h14v9M26 50h12M62 50h12M68 44v12"/>',
  eclairage: '<path d="M50 14c-22 0-34 14-34 36s12 36 34 36V14zM62 28h24M62 43h24M62 58h24M62 73h24"/>',
  carrosserie: '<path d="M18 24h48c12 0 18 8 18 20s-6 22-18 22H34c-10 0-16-8-16-18zM44 66v12h22v10M30 34h34"/>',
  autre: '<circle cx="50" cy="50" r="26"/><circle cx="50" cy="50" r="10"/><circle cx="50" cy="50" r="33" stroke-dasharray="13 12.9" stroke-width="12"/>',
};
export const dessin = c => `<svg class="dessin" viewBox="0 0 100 100" aria-hidden="true">${DESSINS[c] || DESSINS.autre}</svg>`;
export const urlPhoto = p => /^exemples\/[a-z]+\.jpg$/.test(p) ? p : ESSAI ? (/^data:image\/jpeg;base64,/.test(p) ? p : '') : `${CONFIG.base}/storage/v1/object/public/bcv-photos/${encodeURIComponent(p)}`;
export const visuel = (p, i = 0) => p.photos[i] ? `<img src="${esc(urlPhoto(p.photos[i]))}" alt="${esc(p.titre)}" loading="lazy" decoding="async">` : dessin(p.categorie);

/* Jours fériés de France, calculés pour n'importe quelle année (Pâques : méthode de Meeus). */
const cleJour = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function ferie(d) {
  const a = d.getFullYear(), g = a % 19, c = Math.floor(a / 100), b = a % 100;
  const h = (19 * g + c - Math.floor(c / 4) - Math.floor((c - Math.floor((c + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (c % 4) + 2 * Math.floor(b / 4) - h - b % 4) % 7, m = Math.floor((g + 11 * h + 22 * l) / 451), x = h + l - 7 * m + 114;
  const apres = n => cleJour(new Date(a, Math.floor(x / 31) - 1, x % 31 + 1 + n)), j = cleJour(d);
  return ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].includes(j.slice(5)) || [apres(1), apres(39), apres(50)].includes(j);
}
export const fermeture = d => ferie(d) ? 'Férié' : (CONFIG.fermetures || []).includes(cleJour(d)) ? 'Fermé' : '';

const ERREURS = {
  bcv_cle: 'Cette clé n’a pas la bonne forme. Elle commence par sk-ant-oat.',
  bcv_prise: 'Cette pièce vient d’être réservée par un autre garage.',
  bcv_trop: 'Trop de réservations en cours. Appelez le comptoir.',
  bcv_heure: 'Cette heure de passage n’est plus possible. Choisissez-en une autre.',
  bcv_invalide: 'Vérifiez les noms et le téléphone.',
};
const dire = code => Object.assign(Error(ERREURS[code] || 'Ça n’a pas marché. Vérifiez la connexion et réessayez.'), { code });

/* ---------- Supabase ---------- */
const CLE_SESSION = 'bcv-session';
let session = null;
try { session = JSON.parse(localStorage.getItem(CLE_SESSION)); } catch { }
const garder = s => {
  session = s && { jeton: s.access_token, suite: s.refresh_token, fin: Date.now() + s.expires_in * 1000 };
  try { session ? localStorage.setItem(CLE_SESSION, JSON.stringify(session)) : localStorage.removeItem(CLE_SESSION); } catch { }
};
const brut = async (chemin, o = {}, jeton) => {
  let r;
  try {
    r = await fetch(`${CONFIG.base}/${chemin}`, { ...o, signal: AbortSignal.timeout(30000), headers: { apikey: CONFIG.cle, ...(jeton && { Authorization: `Bearer ${jeton}` }), ...(typeof o.body === 'string' && { 'Content-Type': 'application/json' }), ...o.headers } });
  } catch { throw dire('reseau'); }
  const texte = await r.text();
  let d = null; try { d = texte ? JSON.parse(texte) : null; } catch { }
  if (!r.ok) throw Object.assign(dire(d?.message), { http: r.status });
  return d;
};
let rafraichi = null;
const jeton = async () => {
  if (!session) throw Object.assign(Error('Reconnectez-vous.'), { code: 'session' });
  if (session.fin - Date.now() < 60000) {
    rafraichi ??= brut('auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.suite }) })
      .then(garder, e => { if (e.http) { garder(null); throw Object.assign(Error('Reconnectez-vous.'), { code: 'session' }); } throw e; })
      .finally(() => { rafraichi = null; });
    await rafraichi;
  }
  return session.jeton;
};
const prive = async (c, o) => brut(c, o, await jeton());
// PostgREST rend 1 000 lignes au plus : on lit page par page.
const tout = async (lire, chemin) => {
  const r = [];
  for (let n = 0; ; n += 1000) { const l = await lire(`${chemin}&limit=1000&offset=${n}`); r.push(...l); if (l.length < 1000) return r; }
};
const propre = p => ({ ...p, prix: Number(p.prix), prix_origine: p.prix_origine == null ? null : Number(p.prix_origine) });
const rend = { Prefer: 'return=representation' };
const exiger = l => { if (!l?.length) throw dire('absent'); return l; };

const nuage = {
  connecte: () => !!session,
  async connexion(email, password) {
    try { garder(await brut('auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) })); }
    catch (e) { throw e.http && e.http < 500 && e.http !== 429 ? Error('Adresse ou mot de passe incorrect.') : e; }
    if (!await prive('rest/v1/rpc/bcv_est_equipe', { method: 'POST', body: '{}' })) { garder(null); throw Error('Ce compte ne fait pas partie de l’équipe.'); }
  },
  deconnexion() { garder(null); },
  pieces: async () => (await tout(brut, 'rest/v1/bcv_pieces?select=*&statut=neq.vendu&order=cree_le.desc,id')).map(propre),
  reserver: (id, r) => brut('rest/v1/rpc/bcv_reserver', { method: 'POST', body: JSON.stringify({ p_piece: id, p_nom: r.nom, p_prenom: r.prenom, p_garage: r.garage, p_telephone: r.telephone, p_retrait: r.retrait, p_message: r.message }) }),
  garder: id => prive('rest/v1/rpc/bcv_garder', { method: 'POST', body: JSON.stringify({ p_piece: id }) }),
  cleAlerte: () => prive('rest/v1/rpc/bcv_cle_alerte', { method: 'POST', body: '{}' }),
  alerter: (a, essai) => prive('rest/v1/rpc/bcv_alerter', { method: 'POST', body: JSON.stringify({ p_endpoint: a.endpoint, p_p256dh: a.keys.p256dh, p_auth: a.keys.auth, p_essai: essai }) }),
  fiche: (ref, marque, code, chercher) => prive('rest/v1/rpc/bcv_fiche', { method: 'POST', body: JSON.stringify({ p_ref: ref, p_marque: marque, p_code: code || '', p_chercher: !!chercher }) }),
  cleRemplir: cle => prive('rest/v1/rpc/bcv_cle_remplir', { method: 'POST', body: JSON.stringify({ p_cle: cle ?? null }) }),
  referenceDe: async formes => (await prive(`rest/v1/bcv_catalogue?select=ref&limit=1&code=in.(${formes.join(',')})`))[0]?.ref || null,
  taire: endpoint => prive('rest/v1/rpc/bcv_taire', { method: 'POST', body: JSON.stringify({ p_endpoint: endpoint }) }),
  async equipe() {
    const [pieces, reservations, depenses] = await Promise.all([
      tout(prive, 'rest/v1/bcv_pieces?select=*&order=cree_le.desc,id'), tout(prive, 'rest/v1/bcv_reservations?select=*&order=cree_le,piece_id'), tout(prive, 'rest/v1/bcv_depenses?select=*&order=cree_le.desc,id')]);
    return { pieces: pieces.map(propre), reservations, depenses: depenses.map(d => ({ ...d, montant: Number(d.montant) })) };
  },
  async enregistrer(piece, id) {
    exiger(await prive('rest/v1/bcv_pieces' + (id ? `?id=eq.${id}` : ''), { method: id ? 'PATCH' : 'POST', headers: rend, body: JSON.stringify(piece) }));
  },
  async statut(id, de, vers) { exiger(await prive(`rest/v1/bcv_pieces?id=eq.${id}&statut=eq.${de}`, { method: 'PATCH', headers: rend, body: JSON.stringify({ statut: vers }) })); },
  async supprimer(p) { exiger(await prive(`rest/v1/bcv_pieces?id=eq.${p.id}`, { method: 'DELETE', headers: rend })); await this.effacerPhotos(p.photos).catch(() => { }); },
  async photo(blob) {
    const nom = crypto.randomUUID() + '.jpg';
    await prive(`storage/v1/object/bcv-photos/${nom}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'cache-control': 'max-age=31536000' }, body: blob });
    return nom;
  },
  effacerPhotos: async l => { if (l.length) await prive('storage/v1/object/bcv-photos', { method: 'DELETE', body: JSON.stringify({ prefixes: l }) }); },
  depenser: d => prive('rest/v1/bcv_depenses', { method: 'POST', body: JSON.stringify(d) }),
  annulerDepense: id => prive(`rest/v1/bcv_depenses?id=eq.${id}`, { method: 'DELETE' }),
};

/* ---------- Mode essai ---------- */
const CLE_ESSAI = 'bcv-essai-4';
const PHOTOS = ['disque', 'alternateur', 'retroviseur', 'filtre', 'amortisseur', 'phare', 'courroie'];
const ORIGINES = [62, 180, 74, 14, null, 145, 38];
const exemples = () => {
  const l = [
    ['Disque de frein avant', 'freinage', 'neuf', 25, 'Exemple A', 'EX-1001', 'Citadine essence, 2012 à 2018\nCitadine diesel, 2013 à 2018\nDiamètre 280 mm uniquement', 'Carton abîmé, disque jamais monté.'],
    ['Alternateur', 'electricite', 'occasion', 40, 'Exemple B', 'EX-2044', 'Berline diesel 1.5, 2012 à 2018\nUtilitaire diesel 1.5, 2014 à 2018', 'Démonté sur un véhicule qui roulait.'],
    ['Rétroviseur électrique', 'carrosserie', 'occasion', 15, '', 'EX-3310', 'Berline 5 portes', 'Glace intacte, moteur testé.'],
    ['Filtre à huile', 'filtration', 'neuf', 8, 'Exemple A', 'EX-4007', 'Citadine essence 1.2\nBerline essence 1.2', ''],
    ['Amortisseur arrière', 'suspension', 'neuf', 18, 'Exemple C', 'EX-5120', 'Utilitaire', 'Vendu seul, erreur de commande.'],
    ['Phare avant', 'eclairage', 'occasion', 30, '', 'EX-6098', 'Citadine, 2015 à 2019', 'Une petite rayure sur la vitre.'],
    ['Courroie de distribution', 'moteur', 'neuf', 12, 'Exemple B', 'EX-7201', 'Diesel 1.6', 'Jamais montée, emballage perdu.'],
  ];
  const pieces = l.map(([titre, categorie, etat, prix, marque, reference, vehicule, notes], i) => ({ id: 'ex' + i, titre, categorie, etat, prix, prix_origine: ORIGINES[i], marque, reference, vehicule, notes, photos: [`exemples/${PHOTOS[i]}.jpg`], statut: i === 4 ? 'reserve' : 'dispo', cree_le: new Date(Date.now() - i * 7e7).toISOString(), vendu_le: null }));
  return { pieces, reservations: [{ piece_id: 'ex4', nom: 'Exemple', prenom: 'Camille', garage: 'Garage exemple', telephone: '0555555555', message: 'Je passe demain matin.', garde_jusqu: null, retrait: new Date(Math.ceil(Date.now() / 18e5) * 18e5 + 36e5).toISOString(), cree_le: new Date().toISOString() }], depenses: [] };
};
const lireEssai = () => { try { const d = JSON.parse(localStorage.getItem(CLE_ESSAI)); if (d?.pieces) return d; } catch { } return exemples(); };
const change = f => {
  const d = lireEssai(); const r = f(d);
  try { localStorage.setItem(CLE_ESSAI, JSON.stringify(d)); } catch { throw Error('Mode essai : la mémoire du navigateur est pleine. Mettez moins de photos.'); }
  return r;
};
const trouve = (d, id) => d.pieces.find(p => p.id === id) || (() => { throw dire('absent'); })();
const essai = {
  connecte: () => true, connexion: async () => { }, deconnexion() { },
  pieces: async () => lireEssai().pieces.filter(p => p.statut !== 'vendu'),
  reserver: async (id, r) => change(d => {
    const p = trouve(d, id); if (p.statut !== 'dispo') throw dire('bcv_prise');
    p.statut = 'reserve'; d.reservations.push({ piece_id: id, ...r, garde_jusqu: null, cree_le: new Date().toISOString() });
  }),
  garder: async id => change(d => { const r = d.reservations.find(r => r.piece_id === id); if (!r) throw dire('absent'); r.garde_jusqu = new Date(Math.max(Date.now() + 48 * 36e5, r.retrait ? +new Date(r.retrait) + 72e5 : 0)).toISOString(); }),
  equipe: async () => lireEssai(),
  enregistrer: async (piece, id) => change(d => { if (id) Object.assign(trouve(d, id), piece); else d.pieces.unshift({ id: crypto.randomUUID(), statut: 'dispo', cree_le: new Date().toISOString(), vendu_le: null, ...piece }); }),
  statut: async (id, de, vers) => change(d => { const p = trouve(d, id); if (p.statut !== de) throw dire('absent'); p.statut = vers; p.vendu_le = vers === 'vendu' ? new Date().toISOString() : null; d.reservations = d.reservations.filter(r => r.piece_id !== id); }),
  supprimer: async p => change(d => { d.pieces = d.pieces.filter(x => x.id !== p.id); d.reservations = d.reservations.filter(r => r.piece_id !== p.id); }),
  photo: blob => new Promise((ok, non) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = non; r.readAsDataURL(blob); }),
  effacerPhotos: async () => { },
  fiche: async () => null, cleRemplir: async () => false, referenceDe: async () => null,
  depenser: async x => change(d => { d.depenses.unshift({ id: crypto.randomUUID(), cree_le: new Date().toISOString(), ...x }); }),
  annulerDepense: async id => change(d => { d.depenses = d.depenses.filter(x => x.id !== id); }),
};
export const api = ESSAI ? essai : nuage;
