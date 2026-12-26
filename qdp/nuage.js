// Morceaux qui suivent Axoo partout : fermés avec la clé de l'appli, puis rangés dans l'espace privé « qdp-musiques » (Supabase).
// Le nom du fichier porte, lui aussi fermé, le titre du morceau : la liste s'affiche sans rien télécharger.
const S='https://aitbhskkwoqmoqfpogph.supabase.co/',A='sb_publishable_84rSs3LwBpdWs4qbPd5zkA_dOh-ci4s',B='qdp-musiques',H={apikey:A,Authorization:'Bearer '+A};
export const GARDES=30,MAX=15e6;
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join(''),enc=t=>new TextEncoder().encode(t);
const b64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),unb64=t=>Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const fermer=async(k,d)=>{const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,d)),r=new Uint8Array(12+c.length);r.set(iv);r.set(c,12);return r};
const ouvrir=async(k,d)=>new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:d.slice(0,12)},k,d.slice(12)));
const appel=async(u,o={},ms=20000)=>{const r=await fetch(S+u,{...o,headers:{...H,...o.headers},signal:AbortSignal.timeout(ms)});if(!r.ok)throw Object.assign(Error('nuage '+r.status+' '+(await r.text().catch(()=>'')).slice(0,160)),{code:r.status});return r};
const J={'Content-Type':'application/json'};
export async function connexion(brute,dossier){
  const cle=await crypto.subtle.importKey('raw',brute,'AES-GCM',false,['encrypt','decrypt']);
  if(!dossier){const jeton=hex(await crypto.subtle.digest('SHA-256',new Uint8Array([...brute,...enc('qdp-ecriture')])));dossier=await(await appel('rest/v1/rpc/qdp_dossier_musiques',{method:'POST',headers:J,body:JSON.stringify({p_jeton:jeton})})).json();if(!dossier)throw Error('nuage fermé')}
  const id=async nom=>hex(await crypto.subtle.digest('SHA-256',new Uint8Array([...brute,...enc('musique:'+nom)]))).slice(0,32),chemin=n=>'storage/v1/object/'+B+'/'+dossier+'/'+n;
  const toutLister=async()=>{const l=await(await appel('storage/v1/object/list/'+B,{method:'POST',headers:J,body:JSON.stringify({prefix:dossier,limit:100,sortBy:{column:'created_at',order:'desc'}})})).json(),r=[];
    for(const x of l){const [i,t]=x.name.split('.');if(!t)continue;try{r.push({...JSON.parse(new TextDecoder().decode(await ouvrir(cle,unb64(t)))),id:i,fichier:x.name,le:Date.parse(x.created_at),taille:x.metadata?.size||0})}catch(e){}}
    return r.sort((a,b)=>b.le-a.le)},lister=async()=>(await toutLister()).filter(x=>!x.mix),listerMix=async()=>(await toutLister()).filter(x=>x.mix);
  // vidéo finie : seul son mélange (1 Mo environ) est rangé, l'image est déjà en ligne ; un seul par fiche, le plus récent
  const envoyerMix=async(fiche,nom,fait,credit,data)=>{const avant=(await listerMix()).filter(x=>x.mix===fiche);if(avant.some(x=>x.fait>=fait))return;let n=nom;while(enc(n).length>150)n=n.slice(0,-1);
    const t=b64(await fermer(cle,enc(JSON.stringify({mix:fiche,nom:n,fait,credit:(credit||'').slice(0,150)}))));await appel(chemin((await id('mix:'+fiche+fait))+'.'+t),{method:'POST',headers:{'Content-Type':'application/octet-stream','x-upsert':'false'},body:await fermer(cle,data)},300000);await effacer(avant.map(x=>x.fichier))};
  const effacer=async f=>{if(f.length)await appel('storage/v1/object/'+B,{method:'DELETE',headers:J,body:JSON.stringify({prefixes:f.map(n=>dossier+'/'+n)})})};
  const envoyer=async(nom,type,data,servie=()=>false)=>{if(data.byteLength>MAX)throw Error('trop lourd');const l=await lister(),i=await id(nom);if(l.some(x=>x.id===i))return;
    const trop=l.length-GARDES+1;if(trop>0)await effacer([...l.filter(x=>servie(x.nom)).reverse(),...l.filter(x=>!servie(x.nom)).reverse()].slice(0,trop).map(x=>x.fichier));   // les musiques déjà utilisées laissent la place d'abord, puis les plus anciennes
    let n=nom;while(enc(n).length>150)n=n.slice(0,-1);const t=b64(await fermer(cle,enc(JSON.stringify({nom:n===nom?nom:n+(nom.match(/\.\w+$/)||[''])[0],type}))));
    await appel(chemin(i+'.'+t),{method:'POST',headers:{'Content-Type':'application/octet-stream','x-upsert':'false'},body:await fermer(cle,data)},300000)};
  const prendre=async(f,suivi=()=>{})=>{const r=await appel(chemin(f).replace('/object/','/object/authenticated/'),{},300000),l=r.body.getReader(),m=[],tot=+r.headers.get('content-length')||0;let n=0;for(;;){const {done,value}=await l.read();if(done)break;m.push(value);suivi((n+=value.length)/(tot||n))}return ouvrir(cle,new Uint8Array(await new Blob(m).arrayBuffer()))};
  return {id,lister,listerMix,envoyerMix,effacer,envoyer,prendre};
}
