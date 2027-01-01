-- Base du site Bellecave. À passer une fois sur le projet Supabase.
-- Tout est préfixé bcv_ : rien d'existant n'est modifié.

create table public.bcv_equipe (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.bcv_pieces (
  id uuid primary key default gen_random_uuid(),
  titre text not null check (char_length(btrim(titre)) between 2 and 90),
  categorie text not null default 'autre' check (categorie in
    ('freinage','moteur','filtration','suspension','electricite','eclairage','carrosserie','autre')),
  etat text not null check (etat in ('neuf','occasion')),
  prix numeric(8,2) not null check (prix >= 0),
  marque text not null default '' check (char_length(marque) <= 60),
  reference text not null default '' check (char_length(reference) <= 80),
  vehicule text not null default '' check (char_length(vehicule) <= 160),
  notes text not null default '' check (char_length(notes) <= 800),
  photos text[] not null default '{}' check (coalesce(array_length(photos,1),0) <= 4),
  statut text not null default 'dispo' check (statut in ('dispo','reserve','vendu')),
  cree_le timestamptz not null default now(),
  vendu_le timestamptz
);
create index bcv_pieces_liste on public.bcv_pieces (statut, cree_le desc);

-- Nom et téléphone des garages : jamais lisibles par le public.
create table public.bcv_reservations (
  piece_id uuid primary key references public.bcv_pieces(id) on delete cascade,
  garage text not null check (char_length(garage) between 2 and 80),
  telephone text not null check (telephone ~ '^\+?[0-9]{9,15}$'),
  message text not null default '' check (char_length(message) <= 300),
  cree_le timestamptz not null default now()
);

create table public.bcv_depenses (
  id uuid primary key default gen_random_uuid(),
  libelle text not null check (char_length(btrim(libelle)) between 1 and 80),
  montant numeric(8,2) not null check (montant > 0),
  cree_le timestamptz not null default now()
);

create function public.bcv_est_equipe() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.bcv_equipe where user_id = (select auth.uid())) $$;

-- Vendue ou remise en vente : les coordonnées du garage sont effacées.
create function public.bcv_statut_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut <> 'reserve' then
    delete from public.bcv_reservations where piece_id = new.id;
  end if;
  new.vendu_le := case when new.statut = 'vendu' then now() end;
  return new;
end $$;
create trigger bcv_statut before update of statut on public.bcv_pieces
  for each row when (old.statut is distinct from new.statut)
  execute function public.bcv_statut_change();

-- Seule porte ouverte au public : réserver une pièce encore disponible.
create function public.bcv_reserver(p_piece uuid, p_garage text, p_telephone text, p_message text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare tel text := regexp_replace(coalesce(p_telephone,''), '[^0-9+]', '', 'g');
begin
  if char_length(btrim(coalesce(p_garage,''))) not between 2 and 80
     or tel !~ '^\+?[0-9]{9,15}$' or char_length(coalesce(p_message,'')) > 300 then
    raise exception 'bcv_invalide';
  end if;
  -- Un seul passage à la fois, sinon des envois simultanés contournent les limites.
  perform pg_advisory_xact_lock(hashtext('bcv_reserver'));
  if (select count(*) from public.bcv_reservations where telephone = tel) >= 10
     or (select count(*) from public.bcv_reservations where cree_le > now() - interval '1 hour') >= 40 then
    raise exception 'bcv_trop';
  end if;
  update public.bcv_pieces set statut = 'reserve' where id = p_piece and statut = 'dispo';
  if not found then raise exception 'bcv_prise'; end if;
  insert into public.bcv_reservations (piece_id, garage, telephone, message)
    values (p_piece, btrim(p_garage), tel, btrim(coalesce(p_message,'')));
end $$;

alter table public.bcv_equipe enable row level security;
alter table public.bcv_pieces enable row level security;
alter table public.bcv_reservations enable row level security;
alter table public.bcv_depenses enable row level security;

create policy bcv_voir on public.bcv_pieces for select to anon, authenticated
  using (statut <> 'vendu' or (select public.bcv_est_equipe()));
create policy bcv_ajouter on public.bcv_pieces for insert to authenticated with check ((select public.bcv_est_equipe()));
create policy bcv_modifier on public.bcv_pieces for update to authenticated
  using ((select public.bcv_est_equipe())) with check ((select public.bcv_est_equipe()));
create policy bcv_retirer on public.bcv_pieces for delete to authenticated using ((select public.bcv_est_equipe()));
create policy bcv_resas on public.bcv_reservations for select to authenticated using ((select public.bcv_est_equipe()));
create policy bcv_depenses on public.bcv_depenses for all to authenticated
  using ((select public.bcv_est_equipe())) with check ((select public.bcv_est_equipe()));

revoke all on public.bcv_equipe, public.bcv_pieces, public.bcv_reservations, public.bcv_depenses from anon, authenticated;
grant select on public.bcv_pieces to anon;
grant select, insert, update, delete on public.bcv_pieces to authenticated;
grant select on public.bcv_reservations to authenticated;
grant select, insert, delete on public.bcv_depenses to authenticated;
revoke all on function public.bcv_est_equipe(), public.bcv_statut_change(), public.bcv_reserver(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.bcv_est_equipe(), public.bcv_reserver(uuid,text,text,text) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('bcv-photos', 'bcv-photos', true, 2000000, array['image/jpeg']);
create policy bcv_photos_lire on storage.objects for select to authenticated
  using (bucket_id = 'bcv-photos' and (select public.bcv_est_equipe()));
create policy bcv_photos_ajouter on storage.objects for insert to authenticated
  with check (bucket_id = 'bcv-photos' and (select public.bcv_est_equipe()));
create policy bcv_photos_effacer on storage.objects for delete to authenticated
  using (bucket_id = 'bcv-photos' and (select public.bcv_est_equipe()));

-- ---------- Mise à jour ----------
-- Réservation par nom et prénom, rappel du magasin, puis garde de 48 heures.
alter table public.bcv_pieces drop constraint bcv_pieces_vehicule_check;
alter table public.bcv_pieces add constraint bcv_pieces_vehicule_check check (char_length(vehicule) <= 800);
alter table public.bcv_reservations
  add column nom text not null default '' check (char_length(nom) <= 60),
  add column prenom text not null default '' check (char_length(prenom) <= 60),
  add column garde_jusqu timestamptz;

drop function public.bcv_reserver(uuid,text,text,text);
-- Seule porte ouverte au public : réserver une pièce encore disponible.
create function public.bcv_reserver(p_piece uuid, p_nom text, p_prenom text, p_garage text, p_telephone text, p_message text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare tel text := regexp_replace(coalesce(p_telephone,''), '[^0-9+]', '', 'g');
begin
  if char_length(btrim(coalesce(p_garage,''))) not between 2 and 80
     or char_length(btrim(coalesce(p_nom,''))) not between 1 and 60
     or char_length(btrim(coalesce(p_prenom,''))) not between 1 and 60
     or tel !~ '^\+?[0-9]{9,15}$' or char_length(coalesce(p_message,'')) > 300 then
    raise exception 'bcv_invalide';
  end if;
  -- Un seul passage à la fois, sinon des envois simultanés contournent les limites.
  perform pg_advisory_xact_lock(hashtext('bcv_reserver'));
  if (select count(*) from public.bcv_reservations where telephone = tel) >= 10
     or (select count(*) from public.bcv_reservations where cree_le > now() - interval '1 hour') >= 40 then
    raise exception 'bcv_trop';
  end if;
  update public.bcv_pieces set statut = 'reserve' where id = p_piece and statut = 'dispo';
  if not found then raise exception 'bcv_prise'; end if;
  insert into public.bcv_reservations (piece_id, nom, prenom, garage, telephone, message)
    values (p_piece, btrim(p_nom), btrim(p_prenom), btrim(p_garage), tel, btrim(coalesce(p_message,'')));
end $$;

-- L'équipe a rappelé le garage : la pièce est gardée 48 heures à partir de maintenant.
create function public.bcv_garder(p_piece uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.bcv_est_equipe() then raise exception 'bcv_interdit'; end if;
  update public.bcv_reservations set garde_jusqu = now() + interval '48 hours' where piece_id = p_piece;
  if not found then raise exception 'absent'; end if;
end $$;
revoke all on function public.bcv_reserver(uuid,text,text,text,text,text), public.bcv_garder(uuid) from public, anon, authenticated;
grant execute on function public.bcv_reserver(uuid,text,text,text,text,text) to anon, authenticated;
grant execute on function public.bcv_garder(uuid) to authenticated;

-- ---------- Mise à jour 2 ----------
-- Prix d'origine (pour afficher la réduction) et passage prévu par le garage.
alter table public.bcv_pieces add column prix_origine numeric(8,2) check (prix_origine > prix);
alter table public.bcv_reservations add column retrait timestamptz;

drop function public.bcv_reserver(uuid,text,text,text,text,text);
-- Seule porte ouverte au public : réserver une pièce encore disponible.
create function public.bcv_reserver(p_piece uuid, p_nom text, p_prenom text, p_garage text, p_telephone text, p_retrait timestamptz, p_message text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare tel text := regexp_replace(coalesce(p_telephone,''), '[^0-9+]', '', 'g');
begin
  if char_length(btrim(coalesce(p_garage,''))) not between 2 and 80
     or char_length(btrim(coalesce(p_nom,''))) not between 1 and 60
     or char_length(btrim(coalesce(p_prenom,''))) not between 1 and 60
     or tel !~ '^\+?[0-9]{9,15}$' or char_length(coalesce(p_message,'')) > 300 then
    raise exception 'bcv_invalide';
  end if;
  -- Passage dans les 48 heures, avec un peu de marge pour une page restée ouverte.
  if p_retrait is null or p_retrait < now() - interval '30 minutes' or p_retrait > now() + interval '48 hours 30 minutes' then
    raise exception 'bcv_heure';
  end if;
  -- Un seul passage à la fois, sinon des envois simultanés contournent les limites.
  perform pg_advisory_xact_lock(hashtext('bcv_reserver'));
  if (select count(*) from public.bcv_reservations where telephone = tel) >= 10
     or (select count(*) from public.bcv_reservations where cree_le > now() - interval '1 hour') >= 40 then
    raise exception 'bcv_trop';
  end if;
  update public.bcv_pieces set statut = 'reserve' where id = p_piece and statut = 'dispo';
  if not found then raise exception 'bcv_prise'; end if;
  insert into public.bcv_reservations (piece_id, nom, prenom, garage, telephone, retrait, message)
    values (p_piece, btrim(p_nom), btrim(p_prenom), btrim(p_garage), tel, p_retrait, btrim(coalesce(p_message,'')));
end $$;
revoke all on function public.bcv_reserver(uuid,text,text,text,text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.bcv_reserver(uuid,text,text,text,text,timestamptz,text) to anon, authenticated;

-- ---------- Mise à jour 3 ----------
-- Jours fériés : le passage peut tomber après 48 heures, la garde va alors jusqu'au passage prévu.
create or replace function public.bcv_reserver(p_piece uuid, p_nom text, p_prenom text, p_garage text, p_telephone text, p_retrait timestamptz, p_message text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare tel text := regexp_replace(coalesce(p_telephone,''), '[^0-9+]', '', 'g');
begin
  if char_length(btrim(coalesce(p_garage,''))) not between 2 and 80
     or char_length(btrim(coalesce(p_nom,''))) not between 1 and 60
     or char_length(btrim(coalesce(p_prenom,''))) not between 1 and 60
     or tel !~ '^\+?[0-9]{9,15}$' or char_length(coalesce(p_message,'')) > 300 then
    raise exception 'bcv_invalide';
  end if;
  -- Le site propose 48 heures, ou le jour ouvert suivant après un week-end prolongé ou une fermeture.
  if p_retrait is null or p_retrait < now() - interval '30 minutes' or p_retrait > now() + interval '12 days' then
    raise exception 'bcv_heure';
  end if;
  -- Un seul passage à la fois, sinon des envois simultanés contournent les limites.
  perform pg_advisory_xact_lock(hashtext('bcv_reserver'));
  if (select count(*) from public.bcv_reservations where telephone = tel) >= 10
     or (select count(*) from public.bcv_reservations where cree_le > now() - interval '1 hour') >= 40 then
    raise exception 'bcv_trop';
  end if;
  update public.bcv_pieces set statut = 'reserve' where id = p_piece and statut = 'dispo';
  if not found then raise exception 'bcv_prise'; end if;
  insert into public.bcv_reservations (piece_id, nom, prenom, garage, telephone, retrait, message)
    values (p_piece, btrim(p_nom), btrim(p_prenom), btrim(p_garage), tel, p_retrait, btrim(coalesce(p_message,'')));
end $$;

create or replace function public.bcv_garder(p_piece uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.bcv_est_equipe() then raise exception 'bcv_interdit'; end if;
  update public.bcv_reservations set garde_jusqu = greatest(now() + interval '48 hours', retrait + interval '2 hours') where piece_id = p_piece;
  if not found then raise exception 'absent'; end if;
end $$;

-- ---------- Mise à jour 4 ----------
-- Alertes sur les téléphones de l'équipe (fonction Supabase bcv-alerte, code dans alerte/index.ts, sans vérification JWT).
create table public.bcv_interne (nom text primary key, valeur text not null);
create table public.bcv_alertes (
  endpoint text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  user_id uuid not null references public.bcv_equipe(user_id) on delete cascade,
  cree_le timestamptz not null default now()
);
create index bcv_alertes_membre on public.bcv_alertes (user_id);
alter table public.bcv_interne enable row level security;
alter table public.bcv_alertes enable row level security;
revoke all on public.bcv_interne, public.bcv_alertes from anon, authenticated;
grant all on public.bcv_interne, public.bcv_alertes to service_role;
insert into public.bcv_interne values ('secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

-- Une panne d'alerte ne doit jamais empêcher une réservation.
create function public.bcv_prevenir(corps jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://aitbhskkwoqmoqfpogph.supabase.co/functions/v1/bcv-alerte',
    body := corps,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-bcv-secret', (select valeur from public.bcv_interne where nom = 'secret')),
    timeout_milliseconds := 20000);
exception when others then raise warning 'bcv_prevenir : %', sqlerrm;
end $$;
create function public.bcv_reservation_recue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bcv_prevenir(jsonb_build_object('piece', new.piece_id));
  return null;
end $$;
create trigger bcv_alerte after insert on public.bcv_reservations
  for each row execute function public.bcv_reservation_recue();

create function public.bcv_cle_alerte() returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.bcv_est_equipe() then raise exception 'bcv_interdit'; end if;
  return (select valeur::jsonb ->> 'publicKey' from public.bcv_interne where nom = 'vapid');
end $$;
-- p_essai : envoie tout de suite une alerte de confirmation à ce téléphone.
create function public.bcv_alerter(p_endpoint text, p_p256dh text, p_auth text, p_essai boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.bcv_est_equipe() then raise exception 'bcv_interdit'; end if;
  insert into public.bcv_alertes (endpoint, p256dh, auth, user_id) values (p_endpoint, p_p256dh, p_auth, auth.uid())
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id;
  if p_essai then
    perform public.bcv_prevenir(jsonb_build_object('abonnement', jsonb_build_object('endpoint', p_endpoint, 'p256dh', p_p256dh, 'auth', p_auth)));
  end if;
end $$;
create function public.bcv_taire(p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.bcv_est_equipe() then raise exception 'bcv_interdit'; end if;
  delete from public.bcv_alertes where endpoint = p_endpoint;
end $$;
revoke all on function public.bcv_prevenir(jsonb), public.bcv_reservation_recue(), public.bcv_cle_alerte(),
  public.bcv_alerter(text,text,text,boolean), public.bcv_taire(text) from public, anon, authenticated;
grant execute on function public.bcv_cle_alerte(), public.bcv_alerter(text,text,text,boolean), public.bcv_taire(text) to authenticated;

-- ---------- Mise à jour 5 ----------
-- Listes de véhicules copiées d'un catalogue : plus longues.
alter table public.bcv_pieces drop constraint bcv_pieces_vehicule_check;
alter table public.bcv_pieces add constraint bcv_pieces_vehicule_check check (char_length(vehicule) <= 6000);

-- ---------- Mise à jour 6 : remplissage des fiches par Claude ----------
-- Il faut aussi une ligne 'remplir_url' dans bcv_interne (adresse de la tâche Claude) ; la clé se range depuis l'espace équipe.
-- Copie des codes-barres de Scanette
create table public.bcv_catalogue (code text primary key check (char_length(code) <= 40), ref text not null check (char_length(ref) <= 80));
create index bcv_catalogue_ref on public.bcv_catalogue (ref);
alter table public.bcv_catalogue enable row level security;
revoke all on public.bcv_catalogue from anon, authenticated;
grant select on public.bcv_catalogue to authenticated;
create policy "equipe lit le catalogue" on public.bcv_catalogue for select to authenticated using ((select public.bcv_est_equipe()));

-- Fiches cherchées par Claude, une fois par référence
create table public.bcv_fiches (
  cle text primary key, ref text not null, marque text not null default '', code text not null default '',
  etat text not null default 'attente' check (etat in ('attente','fait','rien')),
  titre text not null default '', categorie text not null default '', vehicule text not null default '' check (char_length(vehicule) <= 6000),
  sure boolean not null default false, remarque text not null default '', sources text[] not null default '{}',
  essais int not null default 0, prise_le timestamptz, demande_le timestamptz not null default now(), fait_le timestamptz);
alter table public.bcv_fiches enable row level security;
revoke all on public.bcv_fiches from anon, authenticated;

create function public.bcv_reveiller() returns text language plpgsql security definer set search_path to '' as $$
declare j text; u text;
begin
  select trim(decrypted_secret) into j from vault.decrypted_secrets where name = 'bcv_remplir';
  select valeur into u from public.bcv_interne where nom = 'remplir_url';
  if coalesce(j, '') = '' or coalesce(u, '') = '' then return 'sans_cle'; end if;
  insert into public.bcv_interne (nom, valeur) values ('remplir_reveil', now()::text)
    on conflict (nom) do update set valeur = excluded.valeur where public.bcv_interne.valeur::timestamptz < now() - interval '4 minutes';
  if not found then return 'demande'; end if;
  perform net.http_post(url := u, headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || j, 'anthropic-version', '2023-06-01', 'anthropic-beta', 'experimental-cc-routine-2026-04-01'), body := '{}'::jsonb, timeout_milliseconds := 30000);
  return 'demande';
end $$;

create function public.bcv_fiche(p_ref text, p_marque text default '', p_code text default '', p_chercher boolean default false) returns jsonb language plpgsql security definer set search_path to '' as $$
declare r text := upper(regexp_replace(coalesce(p_ref, ''), '[^A-Za-z0-9]', '', 'g')); m text := upper(regexp_replace(coalesce(p_marque, ''), '[^A-Za-z0-9]', '', 'g')); c text := coalesce(p_code, ''); k text; f public.bcv_fiches; s text := 'demande';
begin
  if not public.bcv_est_equipe() then raise exception 'bcv_interdit'; end if;
  if char_length(r) < 3 or char_length(r) > 40 then return null; end if;
  if c !~ '^[0-9]{8,14}$' then c := ''; end if;
  k := r || '|' || m;
  select * into f from public.bcv_fiches where cle in (k, r || '|') or (c <> '' and code = c) order by (etat = 'fait') desc, (cle = k) desc limit 1;
  if p_chercher and (f.cle is null or (f.etat = 'rien' and f.fait_le < now() - interval '1 hour')) then
    if (select count(*) from public.bcv_fiches where demande_le > now() - interval '1 day') >= 80 then return jsonb_build_object('etat', 'trop'); end if;
    insert into public.bcv_fiches (cle, ref, marque, code) values (coalesce(f.cle, k), left(trim(p_ref), 80), left(trim(coalesce(p_marque, '')), 60), c)
      on conflict (cle) do update set etat = 'attente', essais = 0, prise_le = null, demande_le = now() returning * into f;
  end if;
  if f.cle is null then return null; end if;
  if f.etat = 'attente' then
    if f.essais >= 3 and f.prise_le < now() - interval '6 minutes' then update public.bcv_fiches set etat = 'rien', fait_le = now() where cle = f.cle returning * into f;
    else s := public.bcv_reveiller(); end if;
  end if;
  return jsonb_build_object('etat', f.etat, 'titre', f.titre, 'marque', f.marque, 'categorie', f.categorie, 'vehicule', f.vehicule, 'sure', f.sure, 'remarque', f.remarque, 'sources', f.sources, 'reveil', s);
end $$;

-- Pour la tâche Claude seulement
create function public.bcv_fiches_a_faire() returns json language plpgsql security definer set search_path to '' as $$
declare j json;
begin
  with p as (select cle from public.bcv_fiches where etat = 'attente' and essais < 3 and (prise_le is null or prise_le < now() - interval '6 minutes') order by demande_le limit 8 for update skip locked),
  u as (update public.bcv_fiches f set prise_le = now(), essais = f.essais + 1 from p where f.cle = p.cle returning f.cle, f.ref, f.marque, f.code)
  select json_agg(json_build_object('cle', cle, 'ref', ref, 'marque', marque, 'codes_barres', coalesce(nullif(code, ''), (select string_agg(c.code, ', ') from (select code from public.bcv_catalogue where bcv_catalogue.ref = u.ref limit 3) c)))) into j from u;
  return j;
end $$;
create function public.bcv_fiche_ranger(p_cle text, p_titre text, p_marque text, p_categorie text, p_vehicule text, p_sure boolean, p_remarque text, p_sources text[]) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.bcv_fiches set etat = case when coalesce(p_titre, '') = '' and coalesce(p_vehicule, '') = '' then 'rien' else 'fait' end,
    titre = left(coalesce(p_titre, ''), 90), marque = coalesce(nullif(left(p_marque, 60), ''), marque),
    categorie = case when p_categorie in ('freinage','moteur','filtration','suspension','electricite','eclairage','carrosserie') then p_categorie else '' end,
    vehicule = left(coalesce(p_vehicule, ''), 6000), sure = coalesce(p_sure, false), remarque = left(coalesce(p_remarque, ''), 500),
    sources = (select coalesce(array_agg(x), '{}') from (select x from unnest(p_sources) x where x ~ '^https://[^ "<>]+$' limit 5) q), fait_le = now()
  where cle = p_cle and etat = 'attente';
  return found;
end $$;

-- La clé qui réveille la tâche : rangée par l'équipe, jamais relue par l'appli
create function public.bcv_cle_remplir(p_cle text default null) returns boolean language plpgsql security definer set search_path to '' as $$
declare i uuid;
begin
  if not public.bcv_est_equipe() then raise exception 'bcv_interdit'; end if;
  select id into i from vault.secrets where name = 'bcv_remplir';
  if p_cle is null then return i is not null; end if;
  if trim(p_cle) !~ '^sk-ant-oat[0-9A-Za-z_-]+$' or char_length(trim(p_cle)) not between 30 and 400 then raise exception 'bcv_cle'; end if;
  if i is null then perform vault.create_secret(trim(p_cle), 'bcv_remplir'); else perform vault.update_secret(i, trim(p_cle)); end if;
  return true;
end $$;
revoke all on function public.bcv_reveiller(), public.bcv_fiches_a_faire(), public.bcv_fiche_ranger(text, text, text, text, text, boolean, text, text[]), public.bcv_fiche(text, text, text, boolean), public.bcv_cle_remplir(text) from public, anon, authenticated;
grant execute on function public.bcv_fiche(text, text, text, boolean), public.bcv_cle_remplir(text) to authenticated;

-- ---------- Mise à jour 7 ----------
-- Une fois par semaine : demander les codes de Scanette (lecture seule), puis les ranger dix minutes après.
create function public.bcv_catalogue_maj(p_etape text) returns text language plpgsql security definer set search_path to '' as $$
declare ids bigint[]; bons int; n int;
begin
  if p_etape = 'demander' then
    select array_agg(net.http_get(url := 'https://crlajjxiztvlkveitjpy.supabase.co/rest/v1/catalog?select=code,ref&order=code&limit=1000&offset=' || g, headers := '{"apikey":"sb_publishable_xxdT_igdGriNkQeM28vhzQ_6q3AI7SU"}'::jsonb, timeout_milliseconds := 30000)) into ids from generate_series(0, 24000, 1000) g;
    insert into public.bcv_interne (nom, valeur) values ('catalogue_demande', ids::text) on conflict (nom) do update set valeur = excluded.valeur;
    return 'demandé';
  end if;
  select valeur::bigint[] into ids from public.bcv_interne where nom = 'catalogue_demande';
  select count(*) into bons from net._http_response where id = any(ids) and status_code = 200;
  insert into public.bcv_catalogue (code, ref)
    select distinct on (trim(x ->> 'code')) trim(x ->> 'code'), trim(x ->> 'ref') from net._http_response r, jsonb_array_elements(r.content::jsonb) x
    where r.id = any(ids) and r.status_code = 200 and char_length(trim(x ->> 'code')) between 1 and 40 and char_length(trim(x ->> 'ref')) between 1 and 80 order by 1
    on conflict (code) do update set ref = excluded.ref where public.bcv_catalogue.ref is distinct from excluded.ref;
  get diagnostics n = row_count;
  insert into public.bcv_interne (nom, valeur) values ('catalogue_maj', now() || ' : ' || bons || ' pages lues, ' || n || ' codes nouveaux ou changés') on conflict (nom) do update set valeur = excluded.valeur;
  return bons || ' pages, ' || n || ' codes';
end $$;
revoke all on function public.bcv_catalogue_maj(text) from public, anon, authenticated;
select cron.schedule('bcv-catalogue-demander', '12 4 * * 1', $$select public.bcv_catalogue_maj('demander')$$);
select cron.schedule('bcv-catalogue-ranger', '22 4 * * 1', $$select public.bcv_catalogue_maj('ranger')$$);

-- Ensuite : créer le compte commun de l'équipe (Authentication > Users), puis
-- insert into public.bcv_equipe select id from auth.users where email = '…';
