// Version appli (GitHub Pages) : déverrouille les fichiers chiffrés avec le code d'Axoo
// et range ses coches dans le téléphone. Même interface que claude.ai pour index.html.
{
const oct = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const ecrire = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let cle, noms = {}, base = {}, modifs = lire("qdp-modifs", {});
const abonnes = [];
const ouvrirOctets = b => crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, cle, b.slice(12));
async function telecharger(u, suivi = () => {}){
  const r = await fetch(u); if (!r.ok) throw Error(r.status);
  const l = r.body.getReader(), m = []; let n = 0;
  for (;;){ const { done, value } = await l.read(); if (done) break; m.push(value); suivi(n += value.length); }
  return new Uint8Array(await new Blob(m).arrayBuffer());
}
window.fichier = async (u, suivi) => {
  const f = noms[u]; if (!f) throw Error("fichier inconnu");
  return new Blob([await ouvrirOctets(await telecharger("f/" + f, suivi))], { type: u.endsWith(".mp4") ? "video/mp4" : "image/jpeg" });
};
// modifs : { "reels/id": champs changés } ou null si retiré
const tout = () => { const t = {}; for (const k of new Set([...Object.keys(base), ...Object.keys(modifs)])) if (modifs[k] !== null && (base[k] || /\/\d{13}$/.test(k))) t[k] = { ...base[k], ...modifs[k] }; return t; };
const poser = (k, v) => { const avant = modifs[k]; modifs[k] = v; try { ecrire("qdp-modifs", modifs); } catch (e) { modifs[k] = avant; throw e; } abonnes.forEach(f => f()); };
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
const version = () => fetch("donnees.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw Error(r.status); return r.text(); });
let texte; const paquet = version().then(t => JSON.parse(texte = t));   // réécrit à chaque construction : sert aussi de numéro de version
async function essayer(brute){
  const p = await paquet;
  cle = await crypto.subtle.importKey("raw", brute, "AES-GCM", false, ["decrypt"]);
  const d = JSON.parse(new TextDecoder().decode(await ouvrirOctets(oct(p.donnees)))); noms = d.noms; base = d.base;
}
async function depuisCode(code){
  const p = await paquet, k = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: oct(p.sel), iterations: p.tours }, k, 256));
}
const ouvert = (async () => {
  await new Promise(r => document.readyState === "loading" ? addEventListener("DOMContentLoaded", r) : r());
  const garde = lire("qdp-cle"); if (garde) try { await essayer(oct(garde)); return; } catch {}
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
      try { await paquet; } catch { return rate("Pas de connexion. Recharge la page."); }
      try { const k = await depuisCode(saisi); await essayer(k); try { ecrire("qdp-cle", btoa(String.fromCharCode(...k))); } catch {} }
      catch { return rate("Ce n'est pas le bon code."); }
      removeEventListener("keydown", clavier); f.remove(); document.body.classList.remove("ferme"); ok();
    };
    const clavier = e => { if (/^\d$/.test(e.key)) touche(e.key); else if (e.key === "Backspace") touche("Effacer"); };
    addEventListener("keydown", clavier);
    f.querySelector(".pave").onclick = e => { const b = e.target.closest("button"); if (b) touche(b.dataset.c); };
  });
})();
// Nouvelle version en ligne : un message propose de recharger. Ce qui était en train d'être écrit est remis après.
let ecrit = () => null, avant = null; try { avant = JSON.parse(sessionStorage.getItem("qdp-ecrit")); sessionStorage.removeItem("qdp-ecrit"); } catch {}
let vue, cherche = false;
async function verifier(){
  if (document.hidden || cherche || !texte) return; cherche = true;
  try { const t = await version(); if (t !== texte && t !== vue && JSON.parse(t).donnees){ vue = t; annoncer(); } } catch {} finally { cherche = false; }
}
function annoncer(){
  document.querySelector(".neuf")?.remove();
  const d = document.createElement("div"); d.className = "neuf"; d.setAttribute("role", "status");
  d.innerHTML = '<b>Nouvelle version disponible</b><div><button type="button" class="b">Plus tard</button><button type="button" class="b go">Mettre à jour</button></div>';
  const [tard, go] = d.querySelectorAll("button");
  tard.onclick = () => d.remove();
  go.onclick = () => { go.disabled = true; go.textContent = "Mise à jour…"; try { sessionStorage.setItem("qdp-ecrit", JSON.stringify(ecrit())); } catch {} location.reload(); };
  document.body.append(d);
}
addEventListener("visibilitychange", verifier); addEventListener("pageshow", verifier); addEventListener("online", verifier); setInterval(verifier, 60000);
navigator.storage?.persist?.();
window.claude = { hot: { snapshot: f => { ecrit = f; }, data: avant }, use: async n => { await ouvert; return n === "db" ? { collection } : n === "downloads" ? { save } : null; } };
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
}
