// Version appli (GitHub Pages) : déverrouille les fichiers chiffrés avec le code d'Axoo
// et range ses coches dans le téléphone. Même interface que claude.ai pour index.html.
{
const oct = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const ecrire = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let cle, noms = {}, base = {}, modifs = lire("qdp-modifs", {});
// Case TikTok ajoutée le 24 décembre 2026 : une seule fois, les vidéos déjà postées la prennent à la date des autres réseaux
if (!lire("qdp-tiktok")) try {
  const m = structuredClone(modifs);
  for (const v of Object.values(m)) if (v?.poste && !v.poste.tiktok){ const d = [v.poste.instagram, v.poste.youtube].filter(Boolean).sort()[0]; if (d) v.poste = { ...v.poste, tiktok: d }; }
  ecrire("qdp-modifs", m); ecrire("qdp-tiktok", 1); modifs = m;
} catch {}
const abonnes = [];
// Les coches sont aussi envoyées, chiffrées avec le code, dans la table qdp_coches (Supabase) : Claude voit ce qui est posté.
// Le téléphone reste le maître : sans réseau, l'envoi est retenté plus tard. L'accès ci-dessous est public, il ne permet que d'écrire avec le bon code.
const RANGER = "https://aitbhskkwoqmoqfpogph.supabase.co/rest/v1/rpc/qdp_ranger", ACCES = "sb_publishable_84rSs3LwBpdWs4qbPd5zkA_dOh-ci4s";
let jeton, envoi = false, retard;
const enBase64 = b => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
async function envoyer(){
  if (!jeton || !cle || envoi) return;
  const t = JSON.stringify(modifs); if (lire("qdp-envoye") === t) return;
  envoi = true;
  try {
    let a = lire("qdp-appareil"); if (!a) ecrire("qdp-appareil", a = [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, "0")).join(""));
    const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cle, new TextEncoder().encode(t))), b = new Uint8Array(12 + c.length); b.set(iv); b.set(c, 12);
    const r = await fetch(RANGER, { method: "POST", headers: { apikey: ACCES, "Content-Type": "application/json" }, body: JSON.stringify({ p_jeton: jeton, p_appareil: a, p_contenu: enBase64(b) }) });
    if (r.ok && await r.json() === true) ecrire("qdp-envoye", t);
  } catch {} finally { envoi = false; }
}
// Les coches de Splitlings et de Remonte partent aussi à part, fermées avec la clé de Splitlings : Claude sait ce qui est posté sans avoir le code d'Axoo
// QDP Daily : seulement ce qui est coché « posté » (rappel TikTok), rien d'autre
const pourClaude = m => Object.fromEntries(Object.entries(m).flatMap(([k, v]) => /^reels\/(spl|rem|ver)-/.test(k) ? [[k, v]] : k.startsWith("reels/") && v?.poste ? [[k, { poste: v.poste }]] : []));
let envoi2 = false;
async function envoyerSplit(){
  if (!jeton || !cle2 || envoi2) return;
  const t = JSON.stringify(pourClaude(modifs)); if (lire("qdp-envoye2") === t) return;
  envoi2 = true;
  try {
    let a = lire("qdp-appareil"); if (!a) return;
    const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cle2, new TextEncoder().encode(t))), b = new Uint8Array(12 + c.length); b.set(iv); b.set(c, 12);
    const r = await fetch(RANGER, { method: "POST", headers: { apikey: ACCES, "Content-Type": "application/json" }, body: JSON.stringify({ p_jeton: jeton, p_appareil: "5b11" + a.slice(4), p_contenu: enBase64(b) }) });
    if (r.ok && await r.json() === true) ecrire("qdp-envoye2", t);
  } catch {} finally { envoi2 = false; }
}
const toutEnvoyer = async () => { await envoyer(); await envoyerSplit(); };
// Les coches se retrouvent partout (Safari, écran d'accueil, autre téléphone, mémoire vidée) : on relit la copie en ligne et on complète.
// _q garde l'heure de chaque champ changé : en cas de désaccord, le plus récent gagne ; sans heure, une coche présente gagne sur une absente.
const plat = v => { const p = {}; for (const [c, x] of Object.entries(v || {})) if (c !== "_q"){ if (c === "poste" || c === "quand") for (const [r, y] of Object.entries(x || {})) p[c + "." + r] = y; else p[c] = x; } return p; };
// Un champ qui reste vide n'est pas un changement : sans ça, l'envoi automatique qui coche YouTube effaçait la coche TikTok faite sur un autre appareil
function dater(avant, v, depart){
  if (!v) return v; const a = { ...plat(depart), ...plat(avant) }, n = plat(v), q = { ...avant?._q }, t = new Date().toISOString();
  for (const c in n) if (JSON.stringify(a[c] ?? "") !== JSON.stringify(n[c] ?? "")) q[c] = t; return { ...v, _q: q };
}
function reunir(ici, la){
  if (ici === null || la === null) return null; if (!ici || !la) return ici || la;
  const a = plat(ici), b = plat(la), qa = ici._q || {}, qb = la._q || {}, r = { _q: {} };
  for (const c of new Set([...Object.keys(a), ...Object.keys(b)])){
    const ta = qa[c] || "", tb = qb[c] || "", x = !(c in a) || tb > ta || tb === ta && !a[c] && c in b ? b[c] : a[c], [o, k] = c.split(".");
    if (k) (r[o] ??= {})[k] = x; else r[c] = x; if (ta || tb) r._q[c] = ta > tb ? ta : tb;
  }
  return r;
}
const range = v => JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
let lecture = false;
async function retrouver(){
  if (!jeton || !cle || lecture) return; lecture = true;
  try {
    const r = await fetch(RANGER.replace("qdp_ranger", "qdp_lire"), { method: "POST", headers: { apikey: ACCES, "Content-Type": "application/json" }, body: JSON.stringify({ p_jeton: jeton }), signal: AbortSignal.timeout(15000) });
    const l = r.ok && await r.json(); if (!Array.isArray(l)) return;
    const copies = []; for (const x of l) try { copies.push(JSON.parse(new TextDecoder().decode(await ouvrirOctets(oct(x))))); } catch {}
    const m = { ...modifs }; for (const c of copies) for (const k in c) m[k] = k in m ? reunir(m[k], c[k]) : c[k];
    if (range(m) !== range(modifs)){ ecrire("qdp-modifs", m); modifs = m; abonnes.forEach(f => f()); }
  } catch {} finally { lecture = false; }
}
// Envois automatiques (table qdp_publications) : l'appli lit leur état et transmet le oui ou le non d'Axoo, avec le même jeton
const demander = async (nom, corps) => { const r = await fetch(RANGER.replace("qdp_ranger", nom), { method: "POST", headers: { apikey: ACCES, "Content-Type": "application/json" }, body: JSON.stringify({ p_jeton: jeton, ...corps }), signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Error(r.status); return r.json(); };
window.envois = { lire: async () => { await ouvert; return demander("qdp_suivi"); }, stats: async () => { await ouvert; return demander("qdp_courbes"); }, commentaires: async () => { await ouvert; return demander("qdp_commentaires_lire"); }, commentairesRelire: () => demander("qdp_commentaires_relire"), commentaireVu: (id, vu) => demander("qdp_commentaire_vu", { p_id: id, p_vu: vu }), regler: (id, action, titre, texte, heure) => demander("qdp_suivi_regler", { p_id: id, p_action: action, p_titre: titre, p_texte: texte, ...(heure ? { p_heure: heure } : {}) }),
  // Splitlings : la musique d'Axoo, copiée par l'atelier son dans son espace fermé, est ouverte ici puis remise à l'outil d'envoi
  sons: async () => { await ouvert; nuage ??= await (await import("./nuage.js")).connexion(oct(lire("qdp-cle"))); return nuage.listerMix(); },
  ouvrirSon: async f => new Blob([await nuage.prendre(f)], { type: "audio/mp4" }),
  // Sa version, refaite ici : l'image de l'atelier (déjà en ligne) et son mélange
  assembler: async (image, f, suivi) => { const n = noms2["videos/spl-son-" + image + ".mp4"]; if (!n) throw Error("image absente");
    const [film, son, { poser }] = await Promise.all([window.fichier("videos/" + n.replace(".bin", ".mp4"), suivi), nuage.prendre(f), import("./ma-version.js")]);
    return new Blob([await poser(new Uint8Array(await film.arrayBuffer()), son)], { type: "video/mp4" }); },
  preparer: async corps => { const r = await fetch(MONTER, { method: "POST", headers: { apikey: ACCES, "Content-Type": "application/json" }, body: JSON.stringify({ jeton, ...corps }), signal: AbortSignal.timeout(60000) }); if (!r.ok) throw Error(await r.text()); return r.json(); },
  deposer: async (lien, blob) => { const r = await fetch(lien, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob, signal: AbortSignal.timeout(600000) }); if (!r.ok) throw Error("dépôt " + r.status); } };
let nuage; const MONTER = RANGER.replace(/rest.*/, "functions/v1/qdp-monter");
const synchroniser = async () => { await retrouver(); await toutEnvoyer(); };
const envoyerBientot = () => { clearTimeout(retard); retard = setTimeout(toutEnvoyer, 1500); };
const ouvrirOctets = (b, k = cle) => crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, k, b.slice(12));
// Deuxième compte (Splitlings) : textes dans comptes.json, fichiers dans f/, chiffrés avec une autre clé que Supabase ne donne qu'au bon jeton
let cle2, noms2 = {}, base2 = {};
async function telecharger(u, suivi = () => {}){
  const r = await fetch(u); if (!r.ok) throw Error(r.status);
  const l = r.body.getReader(), m = []; let n = 0;
  for (;;){ const { done, value } = await l.read(); if (done) break; m.push(value); suivi(n += value.length); }
  return new Uint8Array(await new Blob(m).arrayBuffer());
}
// Les vidéos sont sur la branche « videos » du dépôt (mises en ligne rapides), les miniatures à côté de l'appli ; chacun peut servir de secours à l'autre
const VIDEOS = "https://raw.githubusercontent.com/Skelvo/skelvo.github.io/videos/f/";
async function chercher(f, video, suivi){ const l = video ? [VIDEOS, "f/"] : ["f/", VIDEOS]; try { return await telecharger(l[0] + f, suivi); } catch { return telecharger(l[1] + f, suivi); } }
window.fichier = async (u, suivi) => {
  const f = u.replace(/^.*\/|\.\w+$/g, "") + ".bin";
  return new Blob([await ouvrirOctets(await chercher(f, u.endsWith(".mp4"), suivi), Object.values(noms2).includes(f) ? cle2 : cle)], { type: u.endsWith(".mp4") ? "video/mp4" : "image/jpeg" });
};
// Le chemin donné à la page porte l'empreinte du fichier : une vidéo remplacée n'est jamais confondue avec l'ancienne
const adresses = v => { const n = { ...v }; for (const c of ["video", "mini"]) { const f = noms[v[c]] || noms2[v[c]]; if (f) n[c] = v[c].replace(/[^/]+(?=\.\w+$)/, f.replace(".bin", "")); } return n; };
// modifs : { "reels/id": champs changés } ou null si retiré
const tout = () => { const t = {}; for (const k of new Set([...Object.keys(base), ...Object.keys(modifs)])) if (modifs[k] !== null && (base[k] || /\/\d{13}$/.test(k))) t[k] = adresses({ ...base[k], ...modifs[k] }); return t; };
const poser = (k, v) => { const avant = modifs[k]; modifs[k] = dater(avant, v, base[k]); try { ecrire("qdp-modifs", modifs); } catch (e) { modifs[k] = avant; throw e; } envoyerBientot(); abonnes.forEach(f => f()); };
const collection = c => ({
  doc: i => ({ update: async v => poser(c + "/" + i, { ...modifs[c + "/" + i], ...v }), delete: async () => poser(c + "/" + i, null) }),
  add: async v => poser(c + "/" + Date.now(), v),
  onSnapshot: f => { const g = () => f({ metadata: { fromCache: false }, docs: Object.entries(tout()).filter(([k]) => k.startsWith(c + "/")).map(([k, v]) => ({ id: k.slice(c.length + 1), data: () => v })) }); abonnes.push(g); g(); }
});
async function save({ filename, data }){
  const f = new File([data], filename, { type: data.type });
  if (navigator.canShare?.({ files: [f] }) && matchMedia("(pointer:coarse)").matches){
    try { await navigator.share({ files: [f] }); return; }
    catch (e) { throw { code: e.name === "NotAllowedError" ? "encore" : e.name === "AbortError" ? "declined" : "unavailable" }; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const prendreTexte = u => fetch(u, { cache: "no-cache" }).then(r => { if (!r.ok) throw Error(r.status); return r.text(); });
const version = async () => { const [a, b] = await Promise.all([prendreTexte("donnees.json"), prendreTexte("comptes.json").catch(() => "null")]); return JSON.stringify({ ...JSON.parse(a), comptes: JSON.parse(b) }); };
let texte, enCours; const paquet = () => enCours ??= version().then(t => JSON.parse(texte = t)).catch(e => { enCours = null; throw Object.assign(Error("pas de connexion"), { reseau: true, cause: e }); });   // réécrit à chaque construction : change donc à chaque mise à jour
async function ouvrirDonnees(p){ const d = JSON.parse(new TextDecoder().decode(await ouvrirOctets(oct(p.donnees)))); noms = d.noms; await ouvrirComptes(p.comptes); base = { ...d.base, ...base2 }; }
async function ouvrirComptes(c){
  if (!c) return;   // pas de réseau : on garde ce qu'on a
  for (const essai of [0, 1]) try {
    if (!cle2){
      let t = !essai && lire("qdp-cle2");
      if (!t){
        const r = await fetch(RANGER.replace("qdp_ranger", "qdp_cle_compte"), { method: "POST", headers: { apikey: ACCES, "Content-Type": "application/json" }, body: JSON.stringify({ p_jeton: jeton, p_compte: "splitlings" }), signal: AbortSignal.timeout(8000) });
        t = r.ok && await r.json(); if (!t) return;
      }
      cle2 = await crypto.subtle.importKey("raw", oct(t), "AES-GCM", false, ["decrypt", "encrypt"]); try { ecrire("qdp-cle2", t); } catch {}
    }
    const d = JSON.parse(new TextDecoder().decode(await ouvrirOctets(oct(c.donnees), cle2))); noms2 = d.noms; base2 = d.base; return;
  } catch { cle2 = null; }
}
async function essayer(brute){
  const p = await paquet();
  cle = await crypto.subtle.importKey("raw", brute, "AES-GCM", false, ["decrypt", "encrypt"]);
  const h = await crypto.subtle.digest("SHA-256", new Uint8Array([...brute, ...new TextEncoder().encode("qdp-ecriture")]));
  jeton = [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, "0")).join("");
  await ouvrirDonnees(p);
}
async function depuisCode(code){
  const p = await paquet(), e = p.enveloppe, k = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]);
  const b = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: oct((e || p).sel), iterations: (e || p).tours }, k, 256));
  return e ? new Uint8Array(await ouvrirOctets(oct(e.cle), await crypto.subtle.importKey("raw", b, "AES-GCM", false, ["decrypt"]))) : b;   // le code ouvre l'enveloppe, qui contient la clé (page-reels/code.mjs)
}
const ouvert = (async () => {
  await new Promise(r => document.readyState === "loading" ? addEventListener("DOMContentLoaded", r) : r());
  const garde = lire("qdp-cle"); if (garde) for (let d;;) try { await essayer(oct(garde)); d?.remove(); return; } catch (e) {
    if (!e.reseau){ d?.remove(); break; }   // sans internet, on ne redemande pas le code : on attend le réseau
    d ??= bandeau("Pas de connexion internet. Je réessaie tout seul…"); await new Promise(r => { addEventListener("online", r, { once: true }); setTimeout(r, 4000); });
  }
  document.body.classList.add("ferme");
  const f = document.createElement("section"), LONG = 6; f.className = "code"; f.setAttribute("aria-label", "Code");
  f.innerHTML = '<h1>Entre ton code</h1><div class="pts" aria-hidden="true">' + "<i></i>".repeat(LONG) + '</div><p role="status"></p><div class="pave">' +
    [1,2,3,4,5,6,7,8,9,"",0,"Effacer"].map(c => c === "" ? "<span></span>" : `<button type="button" data-c="${c}">${c}</button>`).join("") + "</div>";
  document.querySelector("header").after(f);
  await new Promise(ok => {
    let saisi = "", occupe = false; const p = f.querySelector("p"), pts = f.querySelector(".pts");
    const voir = () => [...pts.children].forEach((x, i) => x.className = i < saisi.length ? "on" : "");
    const rate = m => { p.textContent = m; saisi = ""; occupe = false; pts.classList.add("non"); setTimeout(() => { pts.classList.remove("non"); voir(); }, 450); };
    const touche = async c => {
      if (occupe) return;
      if (c === "Effacer") saisi = saisi.slice(0, -1); else { saisi += c; p.textContent = ""; }
      voir(); if (saisi.length < LONG) return;
      occupe = true; p.textContent = "Ouverture…";
      try { await paquet(); } catch { return rate("Pas de connexion internet. Réessaie dans un instant."); }
      try { const k = await depuisCode(saisi); await essayer(k); try { ecrire("qdp-cle", btoa(String.fromCharCode(...k))); } catch {} }
      catch (e) { return rate(e.reseau ? "Pas de connexion internet. Réessaie dans un instant." : "Ce n'est pas le bon code."); }
      removeEventListener("keydown", clavier); f.remove(); document.body.classList.remove("ferme"); ok();
    };
    const clavier = e => { if (/^\d$/.test(e.key)) touche(e.key); else if (e.key === "Backspace") touche("Effacer"); };
    addEventListener("keydown", clavier);
    f.querySelector(".pave").onclick = e => { const b = e.target.closest("button"); if (b) touche(b.dataset.c); };
  });
})();
// Contenu changé (vidéo, texte) : la liste se met à jour sur place, sans recharger.
// Appli changée : rechargée au retour sur l'appli si rien n'est en cours, sinon un message le propose.
let ecrit = () => null, avant = null; try { avant = JSON.parse(sessionStorage.getItem("qdp-ecrit")); sessionStorage.removeItem("qdp-ecrit"); } catch {}
let vue, cherche = false, minuteur;
const tape = () => document.activeElement?.matches("textarea,input:not([type=checkbox])");
const occupe = () => { const e = ecrit(); return tape() || !document.getElementById("lecteur").hidden || !!e && (!!e.idee || !!Object.keys(e.brouillons).length) || [...document.querySelectorAll("article .b")].some(b => b.disabled || b.textContent === "Prête, appuie encore"); };
async function verifier(retour){
  synchroniser();
  if (document.hidden || cherche || !texte || !cle || document.body.classList.contains("ferme")) return; cherche = true;
  try {
    const t = await version(), p = JSON.parse(t);
    if ((t !== texte || p.comptes && !cle2) && !tape()){ const deja = base; await ouvrirDonnees(p); texte = t; if (JSON.stringify(deja) !== JSON.stringify(base)) rafraichir(deja); }
    // une seule tentative par version : si la page et donnees.json ne donnent pas le même numéro, le message ne revient pas en boucle
    if (p.appli && p.appli !== window.QDP_APPLI && lire("qdp-essai") !== p.appli){
      if (retour && !occupe()){ essaye(p.appli); relancer(); }
      else if (vue !== p.appli){ vue = p.appli; annoncer(); }
    }
  } catch {} finally { cherche = false; }
}
function rafraichir(deja){
  // on garde sous les yeux la carte qu'Axoo regardait
  const repere = scrollY > 80 && [...document.querySelectorAll("article,.ideas")].find(e => e.getBoundingClientRect().bottom > 80), y = repere && repere.getBoundingClientRect().top;
  abonnes.forEach(f => f());
  if (repere?.isConnected) scrollBy({ top: repere.getBoundingClientRect().top - y, behavior: "instant" });
  const n = Object.keys(base).filter(k => k.startsWith("reels/") && !deja[k] && !base[k].aVenir);
  if (n.length) bandeau(n.length > 1 ? n.length + " nouvelles vidéos ajoutées" : "Nouvelle vidéo : " + base[n[0]].titre, true);
}
function essaye(v){ try { ecrire("qdp-essai", v); } catch {} }
function relancer(){ try { sessionStorage.setItem("qdp-ecrit", JSON.stringify({ ...ecrit(), y: scrollY })); } catch {} location.reload(); }
function bandeau(texte, bref){
  if (bref && document.querySelector(".neuf .r")) return;
  document.querySelector(".neuf")?.remove(); clearTimeout(minuteur);
  const d = document.createElement("div"), b = document.createElement("b"); d.className = "neuf"; d.setAttribute("role", "status"); b.textContent = texte; d.append(b); document.body.append(d);
  if (bref) minuteur = setTimeout(() => d.remove(), 5000);
  return d;
}
function annoncer(){
  const d = bandeau("Nouvelle version disponible");
  d.insertAdjacentHTML("beforeend", '<div class="r"><button type="button" class="b">Plus tard</button><button type="button" class="b go">Mettre à jour</button></div>');
  const [tard, go] = d.querySelectorAll("button");
  tard.onclick = () => d.remove();
  go.onclick = () => { go.disabled = true; go.textContent = "Mise à jour…"; essaye(vue); relancer(); };
}
addEventListener("visibilitychange", () => verifier(true)); addEventListener("pageshow", () => verifier(true)); addEventListener("online", () => verifier());
addEventListener("focusout", () => setTimeout(verifier, 500)); setInterval(verifier, 30000);
ouvert.then(() => { verifier(true); if (avant?.y) setTimeout(() => scrollTo({ top: avant.y, behavior: "instant" }), 300); });
navigator.storage?.persist?.();
window.claude = { hot: { snapshot: f => { ecrit = f; }, data: avant }, use: async n => { await ouvert; return n === "db" ? { collection } : n === "downloads" ? { save } : null; } };
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
}
