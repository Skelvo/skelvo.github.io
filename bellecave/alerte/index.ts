// Fonction Supabase « bcv-alerte » : prévient les téléphones de l'équipe à chaque réservation.
// Appelée seulement par la base (bcv_prevenir), avec un secret que personne d'autre ne connaît.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const rend = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
type Abonnement = { endpoint: string; p256dh: string; auth: string };

async function reglages() {
  const { data, error } = await db.from("bcv_interne").select("nom,valeur");
  if (error) throw error;
  return Object.fromEntries(data.map((l) => [l.nom, l.valeur])) as Record<string, string>;
}

Deno.serve(async (req) => {
  try {
    let r = await reglages();
    if (!r.secret || req.headers.get("x-bcv-secret") !== r.secret) return rend({ erreur: "interdit" }, 403);
    if (!r.vapid) { // premier appel : les clés sont créées ici et ne sortent jamais de la base
      const k = webpush.generateVAPIDKeys();
      await db.from("bcv_interne").upsert({ nom: "vapid", valeur: JSON.stringify(k) }, { onConflict: "nom", ignoreDuplicates: true });
      r = await reglages();
    }
    const cles = JSON.parse(r.vapid);
    webpush.setVapidDetails("https://skelvo.fr", cles.publicKey, cles.privateKey);

    const corps = await req.json().catch(() => ({}));
    let message: Record<string, string>, abonnes: Abonnement[];
    if (corps.abonnement) { // un téléphone vient d'activer les alertes : on le lui confirme
      message = { titre: "Alertes activées", texte: "Ce téléphone sera prévenu à chaque réservation.", tag: "essai" };
      abonnes = [corps.abonnement];
    } else if (corps.piece) {
      const { data: v, error } = await db.from("bcv_reservations").select("garage,retrait,bcv_pieces(titre)").eq("piece_id", corps.piece).maybeSingle();
      if (error) throw error;
      if (!v) return rend({ absent: true });
      const quand = v.retrait
        ? new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(v.retrait))
        : "";
      const piece = (v.bcv_pieces as unknown as { titre: string }).titre;
      message = { titre: `Réservation : ${piece}`, texte: `${v.garage}${quand ? `, passage prévu ${quand}` : ""}. À rappeler.`, tag: corps.piece };
      const l = await db.from("bcv_alertes").select("endpoint,p256dh,auth");
      if (l.error) throw l.error;
      abonnes = l.data;
    } else return rend({ pret: true });

    const bilan = { envoyes: 0, retires: 0, rates: [] as number[] };
    await Promise.all(abonnes.map(async (a) => {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify(message), { TTL: 86400, urgency: "high", timeout: 15000 });
        bilan.envoyes++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode ?? 0;
        const motif = String((e as { body?: string }).body ?? (e as Error).message);
        if (code === 404 || code === 410 || (code === 400 && /BadWebPushToken|BadDeviceToken/.test(motif))) { // appli supprimée du téléphone
          await db.from("bcv_alertes").delete().eq("endpoint", a.endpoint);
          bilan.retires++;
        } else { bilan.rates.push(code); console.log("envoi", code, motif); }
      }
    }));
    return rend(bilan);
  } catch (e) {
    console.log("erreur", (e as Error).message);
    return rend({ erreur: "interne" }, 500);
  }
});
