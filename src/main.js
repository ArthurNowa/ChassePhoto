import {configured,db,getSession,signIn,signOut,joinContest,loadContests,loadContest,uploadPhoto,votePhoto,removeVote,signedPhoto,removeSubmission,signUp,createContest,joinByCode,saveContest,createSubject,updateSubject,deleteSubject,changeMemberRole,removeMember,setContestPassword,rotateContestCode,removeMemberPhotos,importSubjects,createCategory,updateCategory,deleteCategory,reorderCategories,reorderSubjects,reviewSubmission,requestPasswordReset,updatePassword,updateAccountEmail,updateAccountNickname,setSubjectBonus} from './api.js';
import {calculateScores,votesFor} from './scoring.js';
import {demoContest,demoSubjects,demoMembers,demoSubmissions} from './demo.js';

const app=document.querySelector('#app');
// Marqueur conservé pendant le retour depuis le lien Supabase (avant toute navigation).
let passwordRecovery= new URLSearchParams(location.search).get('reset-password')==='1';
let authRequestBusy=false;

let accountRefreshToken=0;
let accountItems=[];
const state={demo:!configured,contest:demoContest,contests:[],categories:[{slug:'faune',name:'Faune',emoji:'🦊',sort_order:0},{slug:'fun',name:'Fun',emoji:'🎭',sort_order:1},{slug:'souvenirs',name:'Souvenirs',emoji:'📸',sort_order:2}],subjects:demoSubjects,members:demoMembers,submissions:demoSubmissions,votes:[],userId:'me',tab:'rank',rankingExpanded:null,category:'all',search:'',pointsMode:'all',pointsExact:'',pointsMin:'',pointsMax:'',foundFilter:'all',huntSort:'category',detail:null,images:{},busy:false,session:null,adminSelectedCategory:null,reviewStatus:'pending',reviewPlayer:'all',reviewSort:'oldest',galleryCategory:'all',gallerySearch:'',galleryPointsMode:'all',galleryPointsExact:'',galleryPointsMin:'',galleryPointsMax:'',galleryFoundFilter:'all',gallerySort:'category',galleryPlayer:'all'};
// Palette propre à chaque partie ; les valeurs sont des couleurs CSS hexadécimales.
const DEFAULT_POINT_COLORS=Object.freeze({1:'#59BE75',2:'#BEDB83',3:'#F1C84E',4:'#F49A44',5:'#E76665'});
const pointColors=()=>({...DEFAULT_POINT_COLORS,...(state.contest?.score_colors||{})});
const voteLimit=()=>Number(state.contest?.vote_limit_per_subject??1);
const voteBonus=()=>Number(state.contest?.vote_bonus_points??2);
const voteTieBonus=()=>Number(state.contest?.vote_tie_bonus_points??0);
function pointBadge(value){
 const points=Number(value);
 const candidate=pointColors()[points];
 const hex=typeof candidate==='string'&&/^#[0-9a-f]{6}$/i.test(candidate)?candidate:(DEFAULT_POINT_COLORS[points]||DEFAULT_POINT_COLORS[1]);
 const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255.0);
 const linear=rgb.map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
 const luminance=linear[0]*0.2126+linear[1]*0.7152+linear[2]*0.0722;
 const foreground=luminance>0.38?'#18212E':'#FFFFFF';
 return `<span class="points point-badge" style="background-color:${hex};color:${foreground}" aria-label="${points} point${points>1?'s':''}">${points} pt${points>1?'s':''}</span>`;
}
const categoryInfo=slug=>state.categories.find(c=>c.slug===slug);
const categoryLabel=slug=>categoryInfo(slug)?.name||slug;
const categoryEmoji=slug=>categoryInfo(slug)?.emoji||'📷';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Icônes vectorielles intégrées : pas de police d'icônes ni de CDN supplémentaire.
// Les libellés accessibles sont portés par chaque bouton (aria-label et title).
const ACTION_ICONS=Object.freeze({
  pencil:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  hash:'<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="11" y1="3" x2="7" y2="21"/><line x1="17" y1="3" x2="13" y2="21"/>',
  'notebook-pen':'<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/><path d="M2 6h4M2 10h4M2 14h4M2 18h4"/><path d="M9 18h3"/><path d="m14 8 5-5a2.12 2.12 0 0 1 3 3l-5 5-4 1Z"/>',
  star:'<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01Z"/>',
  trophy:'<path d="M8 21h8M12 17v4M7 4h10v7a5 5 0 0 1-10 0V4ZM7 6H4v3a4 4 0 0 0 4 4M17 6h3v3a4 4 0 0 1-4 4"/>',
  'trash-2':'<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6M10 11v6M14 11v6"/>',
  grip:'<circle cx="9" cy="5" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="19" r="1"/>'
});
function actionIcon(name){return `<svg class="admin-action-svg" xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ACTION_ICONS[name]||''}</svg>`;}
function iconAction(label,icon,attributes,extraClass=''){
 return `<button type="button" class="ghost icon-action ${extraClass}" ${attributes} aria-label="${esc(label)}" title="${esc(label)}">${actionIcon(icon)}</button>`;
}

const ownFound=()=>new Set(state.submissions.filter(s=>s.user_id===state.userId&&s.status==='accepted').map(s=>s.subject_id));
const ownPrimaryPhoto=id=>state.submissions.filter(s=>s.subject_id===id&&s.user_id===state.userId)
 .sort((a,b)=>({accepted:0,pending:1,rejected:2}[a.status]??3)-({accepted:0,pending:1,rejected:2}[b.status]??3)||new Date(b.created_at)-new Date(a.created_at))[0]||null;
const photoSrc=s=>s?(state.images[s.id]||s.image_url||''):'';
// Agrandissement des photos : le composant est indépendant des re-rendus de l'application.
// La source provient exclusivement des images déjà accessibles à l'utilisateur.
let activeLightbox=null;
function closePhotoLightbox(){
 if(!activeLightbox)return;
 const {element,previousFocus}=activeLightbox;
 element.remove();activeLightbox=null;
 document.body.classList.remove('photo-lightbox-open');
 if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
}
function openPhotoLightbox(submissionId){
 const submission=state.submissions.find(s=>String(s.id)===String(submissionId));
 if(!submission)return;
 // Ne pas révéler les photos non validées à d'autres utilisateurs.
 if(submission.status!=='accepted' && submission.user_id!==state.userId && !canModerate())return;
 const src=photoSrc(submission);
 if(!src){notify('La photo est encore en cours de chargement.',true);return;}
 closePhotoLightbox();
 const subject=state.subjects.find(s=>s.id===submission.subject_id);
 const member=state.members.find(m=>m.user_id===submission.user_id);
 const title=subject?.title||'Photo du concours';
 const overlay=document.createElement('div');overlay.className='photo-lightbox';
 overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');
 overlay.setAttribute('aria-label','Photo agrandie : '+title);
 const image=document.createElement('img');image.className='photo-lightbox-image';image.src=src;
 image.alt='Photo de '+title;
 const close=document.createElement('button');close.type='button';close.className='photo-lightbox-close';
 close.setAttribute('aria-label','Fermer la photo agrandie');close.textContent='×';
 const caption=document.createElement('div');caption.className='photo-lightbox-caption';
 const name=document.createElement('strong');name.textContent=title;
 const who=document.createElement('span');who.textContent=' · '+(member?.nickname||'Participant');
 caption.append(name,who);overlay.append(close,image,caption);
 overlay.addEventListener('click',event=>{if(event.target===overlay)closePhotoLightbox();});
 close.addEventListener('click',closePhotoLightbox);
 const previousFocus=document.activeElement;
 activeLightbox={element:overlay,previousFocus};document.body.append(overlay);
 document.body.classList.add('photo-lightbox-open');close.focus({preventScroll:true});
}
// Délégation : reste active même quand la chasse/galerie se rechargent via Realtime.
document.addEventListener('click',event=>{
 const trigger=event.target.closest?.('[data-photo-zoom]');
 if(trigger){event.preventDefault();openPhotoLightbox(trigger.dataset.photoZoom);}
});
document.addEventListener('keydown',event=>{
 if(!activeLightbox)return;
 if(event.key==='Escape'){event.preventDefault();closePhotoLightbox();}
 if(event.key==='Tab'){
  // La croix est le seul contrôle focusable du visualiseur.
  event.preventDefault();activeLightbox.element.querySelector('.photo-lightbox-close')?.focus();
 }
});

const ownSubjectStatus=(id)=>{
 const own=state.submissions.filter(s=>s.user_id===state.userId&&s.subject_id===id);
 if(own.some(s=>s.status==='accepted'))return 'accepted';
 if(own.some(s=>s.status==='pending'))return 'pending';
 if(own.some(s=>s.status==='rejected'))return 'rejected';
 return 'missing';
};
const SUBMISSION_STATES={
 missing:{icon:'☐',label:'À trouver',css:'status-missing'},
 pending:{icon:'⌛',label:'En attente de validation',css:'status-awaiting'},
 accepted:{icon:'☑',label:'Trouvé',css:'status-accepted'},
 rejected:{icon:'✕',label:'Refusé',css:'status-rejected'}
};
function statusBadge(status){const item=SUBMISSION_STATES[status]||SUBMISSION_STATES.missing;
 return `<span class="hunt-status ${item.css}"><span aria-hidden="true">${item.icon}</span> ${item.label}</span>`;
}

const subjectsFor=()=>{
 const found=ownFound();
 const mode=state.pointsMode;
 const exact=state.pointsExact.trim()===''?null:Number(state.pointsExact);
 const min=state.pointsMin.trim()===''?null:Number(state.pointsMin);
 const max=state.pointsMax.trim()===''?null:Number(state.pointsMax);
 const orderedCats=[...state.categories].sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0));
 const catRank=new Map(orderedCats.map((c,i)=>[c.slug,i]));
 return state.subjects.filter(s=>{
   if(state.category!=='all'&&s.category!==state.category)return false;
   if(!s.title.toLocaleLowerCase().includes(state.search.toLocaleLowerCase().trim()))return false;
   if(state.foundFilter==='found'&&!found.has(s.id))return false;
   if(state.foundFilter==='missing'&&found.has(s.id))return false;
   const pts=Number(s.points)||0;
   if(mode==='exact'&&exact!==null&&(!Number.isFinite(exact)||pts!==exact))return false;
   if(mode==='range'&&((min!==null&&Number.isFinite(min)&&pts<min)||(max!==null&&Number.isFinite(max)&&pts>max)))return false;
   return true;
 }).sort((a,b)=>{
   if(state.huntSort==='alpha')return a.title.localeCompare(b.title,'fr',{sensitivity:'base'})||String(a.id).localeCompare(String(b.id));
   if(state.huntSort==='pointsAsc'||state.huntSort==='pointsDesc'){
     const sign=state.huntSort==='pointsAsc'?1:-1;
     return sign*(Number(a.points)-Number(b.points))||a.title.localeCompare(b.title,'fr',{sensitivity:'base'});
   }
   return (catRank.get(a.category)??999)-(catRank.get(b.category)??999)
      ||(Number(a.sort_order)||0)-(Number(b.sort_order)||0)
      ||a.title.localeCompare(b.title,'fr',{sensitivity:'base'});
 });
};
const you=()=>state.members.find(m=>m.user_id===state.userId);
const isAdmin=()=>you()?.role==='admin';
const isModerator=()=>you()?.role==='moderator';
const canModerate=()=>isAdmin()||isModerator();
function notify(msg,error=false){const el=document.createElement('div');el.className=`toast ${error?'bad':''}`;el.textContent=msg;document.body.append(el);setTimeout(()=>el.remove(),4000);}
function icon(name){return ({hunt:'◎',gallery:'▦',rank:'♛',account:'◉',admin:'⚙',content:'▤',review:'☑',invite:'✉',manage:'⚙'})[name]||'•';}
function mainTemplate(content){
 const scores=calculateScores(state),me=scores.find(p=>p.user_id===state.userId);const max=state.subjects.reduce((n,s)=>n+Number(s.points||0),0);
 const found=ownFound();
 const adminTabs=['review','content','admin','invite'];const inAdmin=canModerate()&&adminTabs.includes(state.tab);
 const primaryTabs=[['rank','Classement'],['hunt','Ma chasse'],['gallery','Galerie'],...(canModerate()?[['manage','Gérer la partie']]:[])];
 const secondaryTabs=[['review','Validation des photos'],...(isAdmin()?[['content','Sujets & Catégories'],['admin','Administration']]:[]),['invite','Inviter']];
 app.innerHTML=`<div class="shell"><header class="topbar"><div class="brand"><div class="brand-icon">📷</div><div><div class="eyebrow">CHASSE PHOTO</div><strong>${esc(state.contest.name)}</strong></div></div><div class="right"><button type="button" class="header-link" id="goHome" title="Accueil et choix de partie">⌂ <span>Accueil</span></button><button type="button" class="header-link" id="goAccount" title="Gérer mon compte">◉ <span>Mon compte</span></button><span class="pill ${state.demo?'':'live'}">${state.demo?'MODE DÉMO':'EN LIGNE'}</span><button class="small-icon" id="reload" title="Actualiser">↻</button></div></header>
 <section class="hero"><div><div class="eyebrow">MON TABLEAU DE BORD</div><h1>À toi de jouer <span>✦</span></h1><p>${state.contest.status==='closed'?'Partie terminée : les bonus de votes sont inclus dans le classement final.':'Partie en cours : le classement affiche uniquement les points des trouvailles validées.'}</p></div><div class="hero-score"><span>MON SCORE ${state.contest.status==='closed'?'FINAL':'PROVISOIRE'}</span><strong>${me?.score??0} <small>/ ${max}${state.contest.status==='closed'?' + bonus':''}</small></strong><div>${found.size} / ${state.subjects.length} sujets trouvés</div></div></section>
 <nav class="tabs" aria-label="Navigation principale">${primaryTabs.map(([t,l])=>`<button data-tab="${t}" class="${(t==='manage'?inAdmin:state.tab===t)?'active':''}"><span>${icon(t)}</span> ${l}</button>`).join('')}</nav>
 ${inAdmin?`<nav class="admin-subtabs" aria-label="Gestion de la partie">${secondaryTabs.map(([t,l])=>`<button data-tab="${t}" class="${state.tab===t?'active':''}">${l}${t==='review'?` <span class="pending-counter">${state.submissions.filter(s=>s.status==='pending').length}</span>`:''}</button>`).join('')}</nav>`:''}
 <main>${content}</main><footer>Chasse Photo · Projet personnel • ${state.demo?'Données fictives, enregistrées uniquement pour la démo':'Photos réservées aux membres du concours'}</footer></div>`;
 app.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.tab==='manage'?'review':b.dataset.tab;state.detail=null;render();});
 app.querySelector('#reload').onclick=refresh;
 app.querySelector('#goHome').onclick=()=>{stopLiveSync();state.contest=null;state.detail=null;state.tab='rank';if(state.demo){notify('L’accueil des parties est réservé au mode connecté.');state.contest=demoContest;return;}render();};
 app.querySelector('#goAccount').onclick=()=>{openAccount();};
}
function render(){if(passwordRecovery&&!state.demo){renderPasswordRecovery();return;}if(!state.session&&!state.demo){renderLogin();return;}
 if(state.tab==='account'){renderAccount();return;}
 if(!state.contest && !state.demo){renderLobby();return;}
 if(state.tab==='hunt')renderHunt();else if(state.tab==='gallery')renderGallery();else if(state.tab==='rank')renderRanking();else if(state.tab==='review'&&canModerate())renderPhotoReview();else if(state.tab==='invite'&&canModerate())renderInvite();else if((state.tab==='admin'||state.tab==='content')&&isAdmin())renderAdmin();else renderAccount();}
function renderHunt(){
 const found=ownFound(),display=subjectsFor();
 const sortedCategories=[...state.categories].sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0));
 const cats=[['all','Tous'],...sortedCategories.map(c=>[c.slug,c.emoji+' '+c.name])];
 const grouped=state.huntSort==='category';
 const row=s=>`<tr class="hunt-item ${found.has(s.id)?'is-found':''}">
  <td><button type="button" class="hunt-subject-link" data-subject="${esc(s.id)}">${esc(s.title)}</button>${s.description?`<span class="hunt-description" title="${esc(s.description)}">${esc(s.description)}</span>`:''}</td>
  ${grouped?'':`<td class="hunt-cat-name">${esc(categoryEmoji(s.category))} ${esc(categoryLabel(s.category))}</td>`}
  <td class="hunt-pts">${pointBadge(s.points)}</td>
  <td>${statusBadge(ownSubjectStatus(s.id))}</td>
  <td class="hunt-photo-cell"><div class="hunt-photo-actions"><button type="button" class="hunt-add" data-subject="${esc(s.id)}" aria-label="${ownPrimaryPhoto(s.id)?'Voir mes photos de':'Ajouter une photo pour'} ${esc(s.title)}">${ownPrimaryPhoto(s.id)?'Voir':'+'}</button>${ownPrimaryPhoto(s.id)?`<button type="button" class="hunt-thumb" data-subject="${esc(s.id)}" title="Voir ma photo de ${esc(s.title)}" aria-label="Voir la photo de ${esc(s.title)}">${photoSrc(ownPrimaryPhoto(s.id))?`<img loading="lazy" src="${esc(photoSrc(ownPrimaryPhoto(s.id)))}" alt="Miniature de ma photo"/>`:'<span aria-hidden="true">▧</span>'}</button>`:''}</div></td>
 </tr>`;
 const table=(items)=>`<div class="hunt-table-wrap"><table class="hunt-table"><thead><tr><th>Sujet</th>${grouped?'':'<th>Catégorie</th>'}<th>Points</th><th>Statut</th><th class="hunt-action-title">Photo</th></tr></thead><tbody>${items.map(row).join('')}</tbody></table></div>`;
 let content='';
 if(grouped){
   const orderedSlugs=[...sortedCategories.map(c=>c.slug),...new Set(display.map(s=>s.category).filter(slug=>!sortedCategories.some(c=>c.slug===slug)))];
   content=orderedSlugs.map(slug=>{
     const items=display.filter(s=>s.category===slug);
     if(!items.length)return '';
     const pts=items.reduce((sum,s)=>sum+(Number(s.points)||0),0);
     return `<section class="hunt-category"><div class="hunt-category-head"><h3>${esc(categoryEmoji(slug))} ${esc(categoryLabel(slug))}</h3><span>${items.length} sujet${items.length>1?'s':''} · ${pts} pts affichés</span></div>${table(items)}</section>`;
   }).join('');
 }else content=display.length?table(display):'';
 mainTemplate(`<div class="sectionhead"><div><h2>Les sujets à photographier</h2><p>Une trouvaille compte une seule fois, mais tu peux proposer plusieurs clichés.</p></div><span class="count">${state.subjects.length} défis</span></div>
 <section class="hunt-controls" aria-label="Filtres de la chasse">
 <div class="hunt-category-filter"><strong>Catégories</strong><div class="chips">${cats.map(([k,label])=>`<button data-cat="${esc(k)}" class="chip ${state.category===k?'chosen':''}" aria-pressed="${state.category===k}">${esc(label)}</button>`).join('')}</div></div>
 <div class="hunt-control-grid">
  <label class="hunt-control hunt-search-control"><span>Rechercher un sujet</span><input id="search" class="search" type="search" placeholder="Nom du sujet..." value="${esc(state.search)}" /></label>
  <label class="hunt-control"><span>Trouvailles</span><select id="foundFilter"><option value="all" ${state.foundFilter==='all'?'selected':''}>Tous les sujets</option><option value="found" ${state.foundFilter==='found'?'selected':''}>Trouvés uniquement</option><option value="missing" ${state.foundFilter==='missing'?'selected':''}>Non trouvés uniquement</option></select></label>
  <label class="hunt-control"><span>Barème</span><select id="pointsMode"><option value="all" ${state.pointsMode==='all'?'selected':''}>Tous les points</option><option value="exact" ${state.pointsMode==='exact'?'selected':''}>Score exact</option><option value="range" ${state.pointsMode==='range'?'selected':''}>Fourchette</option></select></label>
  <label class="hunt-control"><span>Trier par</span><select id="huntSort"><option value="category" ${state.huntSort==='category'?'selected':''}>Ordre des catégories</option><option value="alpha" ${state.huntSort==='alpha'?'selected':''}>Ordre alphabétique</option><option value="pointsAsc" ${state.huntSort==='pointsAsc'?'selected':''}>Points croissants</option><option value="pointsDesc" ${state.huntSort==='pointsDesc'?'selected':''}>Points décroissants</option></select></label>
 </div>
 ${state.pointsMode==='exact'?`<div class="hunt-points-fields"><label>Nombre de points <input id="pointsExact" type="number" min="1" max="5" step="1" placeholder="Ex : 2" value="${esc(state.pointsExact)}" /></label></div>`:''}
 ${state.pointsMode==='range'?`<div class="hunt-points-fields"><label>Minimum <input id="pointsMin" type="number" min="1" max="5" step="1" placeholder="Min." value="${esc(state.pointsMin)}" /></label><label>Maximum <input id="pointsMax" type="number" min="1" max="5" step="1" placeholder="Max." value="${esc(state.pointsMax)}" /></label></div>`:''}
 <div class="hunt-filter-footer"><span>${display.length} sujet${display.length>1?'s':''} affiché${display.length>1?'s':''} · ${display.reduce((sum,s)=>sum+(Number(s.points)||0),0)} points potentiels</span><button type="button" class="ghost" id="resetHuntFilters">Réinitialiser les filtres</button></div>
 </section>
 <div class="hunt-results">${content||'<p class="empty">Aucun sujet ne correspond aux filtres choisis.</p>'}</div>
 ${state.detail?detailHtml():''}`);
 app.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{state.category=b.dataset.cat;render();});
 const search=app.querySelector('#search');
 search.oninput=e=>{const cursor=e.target.selectionStart;state.search=e.target.value;render();const f=app.querySelector('#search');if(f){f.focus();f.setSelectionRange(cursor,cursor);}};
 for(const [id,key] of [['foundFilter','foundFilter'],['pointsMode','pointsMode'],['huntSort','huntSort']])app.querySelector('#'+id).onchange=e=>{state[key]=e.target.value;render();};
 for(const [id,key] of [['pointsExact','pointsExact'],['pointsMin','pointsMin'],['pointsMax','pointsMax']]){
   const input=app.querySelector('#'+id);if(!input)continue;
   // Changer le tableau sans recréer le champ à chaque frappe (saisie de nombres négatifs/intermédiaires).
   input.oninput=e=>{state[key]=e.target.value;const scroll=window.scrollY;render();const again=app.querySelector('#'+id);if(again)again.focus();window.scrollTo(0,scroll);};
 }
 app.querySelector('#resetHuntFilters').onclick=()=>{Object.assign(state,{category:'all',search:'',pointsMode:'all',pointsExact:'',pointsMin:'',pointsMax:'',foundFilter:'all',huntSort:'category'});render();};
 app.querySelectorAll('[data-subject]').forEach(b=>b.onclick=()=>{state.detail=b.dataset.subject;render();});
 attachDetail();
 if(!state.demo)hydratePhotos();
}
// Les politiques RLS interdisent les photos si la partie n'est pas ouverte ou hors dates.
function photoUploadBlockReason(){
 if(state.demo)return '';
 if(!state.contest)return 'Aucune partie sélectionnée.';
 if(state.contest.status==='draft')return 'Cette partie est encore en brouillon. Pour publier une photo, ouvre-la dans Administration → Paramètres de la partie.';
 if(state.contest.status==='closed')return 'Cette partie est terminée : les nouvelles photos ne sont plus acceptées.';
 if(state.contest.status!=='open')return 'La partie n’est pas ouverte aux photos.';
 const now=Date.now();
 if(state.contest.starts_at&&new Date(state.contest.starts_at).getTime()>now)return 'Le concours n’a pas encore commencé : vérifie sa date de début dans Administration.';
 if(state.contest.ends_at&&new Date(state.contest.ends_at).getTime()<now)return 'La période de jeu est terminée : vérifie la date de fin dans Administration.';
 return '';
}
function detailHtml(){const subject=state.subjects.find(s=>s.id===state.detail);if(!subject)return '';
 const own=state.submissions.filter(s=>s.subject_id===subject.id&&s.user_id===state.userId);
 return `<div class="overlay" id="overlay"><section class="dialog" role="dialog" aria-modal="true"><button class="close" id="close" aria-label="Fermer">×</button><div class="eyebrow">${esc(categoryLabel(subject.category))} · ${pointBadge(subject.points)}</div><h2>${esc(subject.title)}</h2><p>${esc(subject.description||'Publie une photo prise pendant le concours.')}</p><div class="note">${ownSubjectStatus(subject.id)==='accepted'?'✓ Sujet trouvé et points crédités. Les photos supplémentaires ne donnent pas de points de trouvaille en plus.':'Les points sont crédités uniquement après validation par un administrateur.'}</div>
 ${photoUploadBlockReason()?`<p class="note" role="status">⚠️ ${esc(photoUploadBlockReason())}</p>`:''}
 <div class="uploadlabel">📸 Ajouter une photo</div>
 <div class="photo-source-actions">
   <button id="chooseExistingPhoto" type="button" class="ghost" ${photoUploadBlockReason()?'disabled':''}>🖼️ Choisir une photo existante</button>
   <button id="takeNewPhoto" type="button" class="ghost" ${photoUploadBlockReason()?'disabled':''}>📷 Prendre une photo</button>
 </div>
 <input id="photo" class="visually-hidden-file" type="file" accept="image/*" aria-label="Choisir une photo existante" ${photoUploadBlockReason()?'disabled':''}/>
 <input id="photoCamera" class="visually-hidden-file" type="file" accept="image/*" capture="environment" aria-label="Prendre une nouvelle photo" ${photoUploadBlockReason()?'disabled':''}/>
 <div id="selectedPhotoPreview" class="selected-photo-preview" hidden><img id="selectedPhotoImage" alt="Aperçu de la photo sélectionnée"/><div><strong id="selectedPhotoName"></strong><small>Photo prête à être envoyée</small></div></div>
 <button id="submitPhoto" class="primary wide" disabled>Envoyer la photo</button>
 <div class="subhead">Mes photos (${own.length})</div>${own.length?`<div class="my-photo-grid">${[...own].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)).map(s=>`<article class="my-photo-card"><div class="my-photo-preview">${photoSrc(s)?`<button type="button" class="photo-zoom-trigger" data-photo-zoom="${esc(s.id)}" title="Agrandir cette photo" aria-label="Agrandir ma photo pour ${esc(subject.title)}"><img loading="lazy" src="${esc(photoSrc(s))}" alt="Ma photo pour ${esc(subject.title)}"/></button>`:'<div class="placeholder-photo">📷<small>Chargement…</small></div>'}</div><div class="my-photo-info">${statusBadge(s.status)}<span class="muted">${new Date(s.created_at).toLocaleDateString('fr-FR')}</span><button data-delete="${esc(s.id)}" class="ghost">Supprimer</button></div></article>`).join('')}</div>`:'<p class="muted">Aucune photo envoyée.</p>'}</section></div>`;}
function attachDetail(){const dialog=app.querySelector('#overlay');if(!dialog)return;app.querySelector('#close').onclick=()=>{state.detail=null;render();};dialog.onclick=e=>{if(e.target===dialog){state.detail=null;render();}};
 const file=app.querySelector('#photo'),cameraFile=app.querySelector('#photoCamera'),send=app.querySelector('#submitPhoto');
 const preview=app.querySelector('#selectedPhotoPreview'),previewImage=app.querySelector('#selectedPhotoImage'),previewName=app.querySelector('#selectedPhotoName');
 let selectedFile=null,previewUrl=null;
 const clearPreviewUrl=()=>{if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}};
 const selectPhoto=(chosen,other)=>{
   if(!chosen.files?.length)return;const candidate=chosen.files[0];
   if(!candidate.type.startsWith('image/')){notify('Choisis un fichier image valide.',true);chosen.value='';return;}
   selectedFile=candidate;other.value='';clearPreviewUrl();previewUrl=URL.createObjectURL(candidate);
   previewImage.src=previewUrl;previewName.textContent=candidate.name||'Nouvelle photo';preview.hidden=false;
   send.disabled=Boolean(photoUploadBlockReason());
 };
 app.querySelector('#chooseExistingPhoto').onclick=()=>file.click();
 app.querySelector('#takeNewPhoto').onclick=()=>cameraFile.click();
 file.onchange=()=>selectPhoto(file,cameraFile);cameraFile.onchange=()=>selectPhoto(cameraFile,file);
 const originalClose=app.querySelector('#close').onclick;
 app.querySelector('#close').onclick=()=>{clearPreviewUrl();originalClose();};
 send.onclick=async()=>{if(!selectedFile)return;const blocked=photoUploadBlockReason();if(blocked){notify(blocked,true);return;}if(state.busy)return;state.busy=true;send.disabled=true;send.textContent='Envoi...';
 try{if(!state.demo){const {data:sessionInfo}=await db.auth.getUser();if(!sessionInfo?.user||sessionInfo.user.id!==state.userId)throw Error('Session expirée ou compte différent : déconnecte-toi puis reconnecte-toi.');}if(state.demo){const s={id:crypto.randomUUID(),user_id:state.userId,subject_id:state.detail,status:'pending',created_at:new Date().toISOString(),image_url:URL.createObjectURL(selectedFile)};state.submissions.unshift(s);}
 else{await uploadPhoto({contestId:state.contest.id,subjectId:state.detail,userId:state.userId,file:selectedFile});await fetchData();}
 notify('Photo envoyée : elle attend la validation d’un administrateur.');clearPreviewUrl();state.detail=null;render();}catch(e){notify(e.message,true);send.disabled=!selectedFile||Boolean(photoUploadBlockReason());send.textContent='Réessayer';}finally{state.busy=false;}};
 app.querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('Supprimer cette photo ? Les votes associés disparaîtront.'))return;
 try{const item=state.submissions.find(s=>s.id===b.dataset.delete);if(state.demo){state.submissions=state.submissions.filter(s=>s.id!==item.id);state.votes=state.votes.filter(v=>v.submission_id!==item.id);if(item.image_url?.startsWith('blob:'))URL.revokeObjectURL(item.image_url);}
 else{await removeSubmission(item);await fetchData();}notify('Photo supprimée.');render();}catch(e){notify(e.message,true);}});}
function galleryCard(s){
 const member=state.members.find(m=>m.user_id===s.user_id);
 const selected=state.votes.some(v=>v.submission_id===s.id&&v.voter_id===state.userId);
 const own=s.user_id===state.userId;
 const limit=voteLimit(),used=state.votes.filter(v=>v.subject_id===s.subject_id&&v.voter_id===state.userId).length;
 const blocked=own||(!selected&&used>=limit);
 const title=own?'Impossible de voter pour sa propre photo':blocked?`Tu as utilisé tes ${limit} vote(s) pour ce sujet`:selected?'Retirer mon vote':'Voter pour cette photo';
 return `<div class="photo-card"><div class="photo-box">${photoSrc(s)?`<button type="button" class="photo-zoom-trigger" data-photo-zoom="${esc(s.id)}" title="Agrandir cette photo" aria-label="Agrandir la photo de ${esc(member?.nickname||'Participant')}"><img loading="lazy" src="${esc(photoSrc(s))}" alt="Photo participante"/></button>`:'<div class="placeholder-photo">📷<small>Image en chargement</small></div>'}</div><div class="photo-meta"><span>${esc(member?.nickname||'Participant')}</span><button class="vote ${selected?'selected':''}" data-vote="${s.id}" aria-pressed="${selected}" title="${esc(title)}" ${blocked?'disabled':''}>⭐ ${votesFor(s.id,state.votes)}</button></div></div>`;
}
function renderGallery(){
 const valid=state.submissions.filter(s=>s.status==='accepted');
 const ownFoundIds=ownFound();
 const orderedCats=[...state.categories].sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0));
 const rank=new Map(orderedCats.map((c,i)=>[c.slug,i]));
 const exact=state.galleryPointsExact.trim()===''?null:Number(state.galleryPointsExact);
 const min=state.galleryPointsMin.trim()===''?null:Number(state.galleryPointsMin);
 const max=state.galleryPointsMax.trim()===''?null:Number(state.galleryPointsMax);
 const groups=state.subjects.map(subject=>({...subject,photos:valid.filter(s=>s.subject_id===subject.id && (state.galleryPlayer==='all'||s.user_id===state.galleryPlayer))}))
  .filter(subject=>{
   if(!subject.photos.length)return false;
   if(state.galleryCategory!=='all'&&subject.category!==state.galleryCategory)return false;
   if(!subject.title.toLocaleLowerCase().includes(state.gallerySearch.toLocaleLowerCase().trim()))return false;
   if(state.galleryFoundFilter==='found'&&!ownFoundIds.has(subject.id))return false;
   if(state.galleryFoundFilter==='missing'&&ownFoundIds.has(subject.id))return false;
   const pts=Number(subject.points)||0;
   if(state.galleryPointsMode==='exact'&&exact!==null&&(!Number.isFinite(exact)||pts!==exact))return false;
   if(state.galleryPointsMode==='range'&&((min!==null&&Number.isFinite(min)&&pts<min)||(max!==null&&Number.isFinite(max)&&pts>max)))return false;
   return true;
  }).sort((a,b)=>{
   if(state.gallerySort==='alpha')return a.title.localeCompare(b.title,'fr',{sensitivity:'base'});
   if(state.gallerySort==='pointsAsc'||state.gallerySort==='pointsDesc'){
    const sign=state.gallerySort==='pointsAsc'?1:-1;
    return sign*(Number(a.points)-Number(b.points))||a.title.localeCompare(b.title,'fr',{sensitivity:'base'});
   }
   return (rank.get(a.category)??999)-(rank.get(b.category)??999)
    ||(Number(a.sort_order)||0)-(Number(b.sort_order)||0)
    ||a.title.localeCompare(b.title,'fr',{sensitivity:'base'});
  });
 const cats=[['all','Toutes'],...orderedCats.map(c=>[c.slug,c.emoji+' '+c.name])];
 const photoCount=groups.reduce((sum,g)=>sum+g.photos.length,0);
 const voteNotice=`${voteLimit()} vote${voteLimit()>1?'s':''} maximum par joueur et par sujet · ${voteBonus()} point${voteBonus()>1?'s':''} de bonus pour la photo gagnante · ${voteTieBonus()} point${voteTieBonus()>1?'s':''} par auteur en cas d’égalité en tête`;
 const cardGroup=g=>`<section class="gallery-group"><div class="group-head"><h3>${esc(g.title)} ${pointBadge(g.points)}</h3><span>${g.photos.length} photo${g.photos.length>1?'s':''} · ${new Set(g.photos.map(p=>p.user_id)).size} joueur(s) · Mes votes : ${state.votes.filter(v=>v.subject_id===g.id&&v.voter_id===state.userId).length}/${voteLimit()}</span></div><div class="photo-grid">${g.photos.map(galleryCard).join('')}</div></section>`;
 let content='';
 if(state.gallerySort==='category'){
  const slugs=[...orderedCats.map(c=>c.slug),...new Set(groups.map(g=>g.category).filter(slug=>!orderedCats.some(c=>c.slug===slug)))];
  content=slugs.map(slug=>{const items=groups.filter(g=>g.category===slug);if(!items.length)return '';
   return `<section class="gallery-category"><div class="gallery-category-head"><h3>${esc(categoryEmoji(slug))} ${esc(categoryLabel(slug))}</h3><span>${items.length} sujets · ${items.reduce((n,g)=>n+g.photos.length,0)} photos</span></div><div class="gallery-category-body">${items.map(cardGroup).join('')}</div></section>`;
  }).join('');
 }else content=groups.map(g=>`<div class="gallery-flat-group"><div class="gallery-subject-category">${esc(categoryEmoji(g.category))} ${esc(categoryLabel(g.category))}</div>${cardGroup(g)}</div>`).join('');
 mainTemplate(`<div class="sectionhead"><div><h2>Galerie du concours</h2><p>Seules les photos validées sont visibles. ${esc(voteNotice)}. Impossible de voter pour ses propres photos.</p></div><span class="count">${valid.length} photos validées</span></div>
 <section class="hunt-controls gallery-controls" aria-label="Filtres de la galerie">
 <div class="hunt-category-filter"><strong>Catégories</strong><div class="chips">${cats.map(([k,label])=>`<button type="button" data-gallery-cat="${esc(k)}" class="chip ${state.galleryCategory===k?'chosen':''}" aria-pressed="${state.galleryCategory===k}">${esc(label)}</button>`).join('')}</div></div>
 <div class="hunt-control-grid gallery-control-grid">
  <label class="hunt-control hunt-search-control"><span>Rechercher un sujet</span><input id="gallerySearch" class="search" type="search" placeholder="Nom du sujet..." value="${esc(state.gallerySearch)}" /></label>
  <label class="hunt-control"><span>Mes trouvailles</span><select id="galleryFoundFilter"><option value="all" ${state.galleryFoundFilter==='all'?'selected':''}>Tous les sujets</option><option value="found" ${state.galleryFoundFilter==='found'?'selected':''}>Déjà trouvés par moi</option><option value="missing" ${state.galleryFoundFilter==='missing'?'selected':''}>Non trouvés par moi</option></select></label>
  <label class="hunt-control"><span>Joueur</span><select id="galleryPlayer"><option value="all">Tous les joueurs</option>${[...state.members].sort((a,b)=>a.nickname.localeCompare(b.nickname,'fr')).map(m=>`<option value="${esc(m.user_id)}" ${state.galleryPlayer===m.user_id?'selected':''}>${esc(m.nickname)}</option>`).join('')}</select></label>
  <label class="hunt-control"><span>Barème</span><select id="galleryPointsMode"><option value="all" ${state.galleryPointsMode==='all'?'selected':''}>Tous les points</option><option value="exact" ${state.galleryPointsMode==='exact'?'selected':''}>Score exact</option><option value="range" ${state.galleryPointsMode==='range'?'selected':''}>Fourchette</option></select></label>
  <label class="hunt-control"><span>Trier par</span><select id="gallerySort"><option value="category" ${state.gallerySort==='category'?'selected':''}>Ordre des catégories</option><option value="alpha" ${state.gallerySort==='alpha'?'selected':''}>Ordre alphabétique</option><option value="pointsAsc" ${state.gallerySort==='pointsAsc'?'selected':''}>Points croissants</option><option value="pointsDesc" ${state.gallerySort==='pointsDesc'?'selected':''}>Points décroissants</option></select></label>
 </div>
 ${state.galleryPointsMode==='exact'?`<div class="hunt-points-fields"><label>Nombre de points <input id="galleryPointsExact" type="number" min="1" max="5" step="1" placeholder="Ex : 2" value="${esc(state.galleryPointsExact)}" /></label></div>`:''}
 ${state.galleryPointsMode==='range'?`<div class="hunt-points-fields"><label>Minimum <input id="galleryPointsMin" type="number" min="1" max="5" step="1" placeholder="Min." value="${esc(state.galleryPointsMin)}" /></label><label>Maximum <input id="galleryPointsMax" type="number" min="1" max="5" step="1" placeholder="Max." value="${esc(state.galleryPointsMax)}" /></label></div>`:''}
 <div class="hunt-filter-footer"><span>${groups.length} sujet${groups.length>1?'s':''} · ${photoCount} photo${photoCount>1?'s':''} affichée${photoCount>1?'s':''}</span><button type="button" class="ghost" id="resetGalleryFilters">Réinitialiser les filtres</button></div>
 </section>
 <div class="gallery-groups">${content||'<div class="empty">Aucune photo validée ne correspond aux filtres.</div>'}</div>`);
 app.querySelectorAll('[data-gallery-cat]').forEach(b=>b.onclick=()=>{state.galleryCategory=b.dataset.galleryCat;render();});
 const search=app.querySelector('#gallerySearch');
 search.oninput=e=>{const cursor=e.target.selectionStart;state.gallerySearch=e.target.value;render();const f=app.querySelector('#gallerySearch');if(f){f.focus();f.setSelectionRange(cursor,cursor);}};
 for(const [id,key] of [['galleryFoundFilter','galleryFoundFilter'],['galleryPlayer','galleryPlayer'],['galleryPointsMode','galleryPointsMode'],['gallerySort','gallerySort']])app.querySelector('#'+id).onchange=e=>{state[key]=e.target.value;render();};
 for(const id of ['galleryPointsExact','galleryPointsMin','galleryPointsMax']){
  const input=app.querySelector('#'+id);if(!input)continue;
  input.oninput=e=>{state[id]=e.target.value;const scroll=window.scrollY;render();const again=app.querySelector('#'+id);if(again)again.focus();window.scrollTo(0,scroll);};
 }
 app.querySelector('#resetGalleryFilters').onclick=()=>{Object.assign(state,{galleryCategory:'all',gallerySearch:'',galleryPointsMode:'all',galleryPointsExact:'',galleryPointsMin:'',galleryPointsMax:'',galleryFoundFilter:'all',gallerySort:'category',galleryPlayer:'all'});render();};
 app.querySelectorAll('[data-vote]').forEach(b=>b.onclick=async()=>{
  const sub=state.submissions.find(s=>s.id===b.dataset.vote);
  if(!sub||sub.status!=='accepted')return;
  const mine=state.votes.find(v=>v.submission_id===sub.id&&v.voter_id===state.userId);
  const used=state.votes.filter(v=>v.subject_id===sub.subject_id&&v.voter_id===state.userId).length;
  if(!mine&&used>=voteLimit()){notify('Tu as atteint le maximum de votes pour ce sujet.',true);return;}
  if(sub.user_id===state.userId){notify('Tu ne peux pas voter pour ta propre photo.',true);return;}
  b.disabled=true;
  try{
   if(state.demo){
    if(mine)state.votes=state.votes.filter(v=>v.id!==mine.id);
    else state.votes.push({id:crypto.randomUUID(),contest_id:'demo',subject_id:sub.subject_id,submission_id:sub.id,voter_id:state.userId});
   }else{
    if(mine)await removeVote({contestId:state.contest.id,subjectId:sub.subject_id,submissionId:sub.id,userId:state.userId});
    else await votePhoto({contestId:state.contest.id,subjectId:sub.subject_id,submissionId:sub.id,userId:state.userId});
    await fetchData();
   }
   render();
  }catch(e){b.disabled=false;notify('Vote impossible : '+e.message,true);}
 });
 if(!state.demo)hydratePhotos();}
const failedPhotoLoads=new Set();
let photoHydrationActive=false;
async function hydratePhotos(){
 if(photoHydrationActive)return;
 const toLoad=state.submissions.filter(s=>s.storage_path&&!state.images[s.id]&&!failedPhotoLoads.has(s.id));
 if(!toLoad.length)return;
 photoHydrationActive=true;let loaded=0;
 try{await Promise.all(toLoad.map(async s=>{try{state.images[s.id]=await signedPhoto(s.storage_path);loaded++;}catch{failedPhotoLoads.add(s.id);}}));}
 finally{photoHydrationActive=false;}
 if(loaded && ['hunt','gallery','review'].includes(state.tab))renderGalleryIfReady();
}
let hydration=false;
function renderGalleryIfReady(){if(hydration)return;hydration=true;setTimeout(()=>{hydration=false;if(state.tab==='gallery')renderGallery();else if(state.tab==='review')renderPhotoReview();else if(state.tab==='hunt')renderHunt();},0);}
function renderPhotoReview(){
 if(!canModerate()){state.tab='rank';render();return;}
 const matching=state.submissions.filter(s=>s.status===state.reviewStatus && (state.reviewPlayer==='all'||s.user_id===state.reviewPlayer))
  .sort((a,b)=>{const d=new Date(a.created_at)-new Date(b.created_at);return (state.reviewSort==='oldest'?d:-d)||a.id.localeCompare(b.id);});
 const countPending=state.submissions.filter(s=>s.status==='pending').length;
 const options=[['pending','⌛ En attente de validation'],['accepted','☑ Trouvé'],['rejected','✕ Refusé']];
 const rows=matching.map(s=>{
  const subject=state.subjects.find(x=>x.id===s.subject_id);
  const player=state.members.find(m=>m.user_id===s.user_id);
  const pic=state.images[s.id]||s.image_url;
  return `<article class="review-card" data-review-id="${esc(s.id)}">
   <div class="review-photo">${pic?`<button type="button" class="photo-zoom-trigger" data-photo-zoom="${esc(s.id)}" title="Agrandir pour examiner la photo" aria-label="Agrandir la photo proposée pour ${esc(subject?.title||'un sujet')}"><img src="${esc(pic)}" loading="lazy" alt="Photo proposée pour ${esc(subject?.title||'un sujet')}"/></button>`:'<div class="placeholder-photo">📷<small>Chargement de la photo…</small></div>'}</div>
   <div class="review-info"><h3>${esc(subject?.title||'Sujet supprimé')} ${subject?pointBadge(subject.points):''}</h3>
    <div><strong>Joueur :</strong> ${esc(player?.nickname||'Participant')}</div>
    <div><strong>Envoyée :</strong> ${new Date(s.created_at).toLocaleString('fr-FR')}</div>
    <div>${statusBadge(s.status)}</div>
    ${subject?.description?`<p class="muted"><strong>Critères :</strong> ${esc(subject.description)}</p>`:''}
    <div class="review-actions">
     <button type="button" class="review-approve" data-review-action="accepted" data-review-id="${esc(s.id)}" ${s.status==='accepted'?'disabled':''} title="Valider cette photo">👍 Valider</button>
     <button type="button" class="review-reject" data-review-action="rejected" data-review-id="${esc(s.id)}" ${s.status==='rejected'?'disabled':''} title="Refuser cette photo">👎 Refuser</button>
     ${s.status!=='pending'?`<button type="button" class="ghost" data-review-action="pending" data-review-id="${esc(s.id)}">↶ Remettre en attente</button>`:''}
    </div>
   </div>
  </article>`;
 }).join('');
 mainTemplate(`<div class="sectionhead"><div><h2>Validation des photos</h2><p>Vérifie les propositions avant de leur attribuer les points et de les publier dans la galerie.</p></div><span class="count">${countPending} en attente</span></div>
 <section class="review-filters" aria-label="Filtres de validation">
 <label>Statut<select id="reviewStatus">${options.map(([value,label])=>`<option value="${value}" ${state.reviewStatus===value?'selected':''}>${label}</option>`).join('')}</select></label>
 <label>Joueur<select id="reviewPlayer"><option value="all">Tous les joueurs</option>${[...state.members].sort((a,b)=>a.nickname.localeCompare(b.nickname,'fr')).map(m=>`<option value="${esc(m.user_id)}" ${state.reviewPlayer===m.user_id?'selected':''}>${esc(m.nickname)}</option>`).join('')}</select></label>
 <label>Date de publication<select id="reviewSort"><option value="oldest" ${state.reviewSort==='oldest'?'selected':''}>Plus anciennes d’abord</option><option value="newest" ${state.reviewSort==='newest'?'selected':''}>Plus récentes d’abord</option></select></label>
 </section><div class="review-list">${rows||'<div class="empty">Aucune photo ne correspond à ces filtres.</div>'}</div>`);
 for(const field of ['reviewStatus','reviewPlayer','reviewSort'])app.querySelector('#'+field).onchange=e=>{state[field]=e.target.value;render();};
 app.querySelectorAll('[data-review-action]').forEach(button=>button.onclick=async()=>{
  if(state.busy)return;
  const item=state.submissions.find(s=>s.id===button.dataset.reviewId);if(!item)return;
  const target=button.dataset.reviewAction;
  if(item.status==='accepted' && target!=='accepted' && !confirm('Retirer la validation ? Cette photo quittera la galerie, ses votes seront supprimés et ses points pourront être recalculés.'))return;
  try{
   state.busy=true;button.disabled=true;
   if(state.demo){item.status=target;if(target!=='accepted')state.votes=state.votes.filter(v=>v.submission_id!==item.id);}
   else{await reviewSubmission(state.contest.id,item.id,target);await fetchData();}
   render();notify(target==='accepted'?'Photo validée et points actualisés.':target==='rejected'?'Photo refusée.':'Photo remise en attente.');
  }catch(e){button.disabled=false;notify('Validation impossible : '+e.message,true);}finally{state.busy=false;}
 });
 if(!state.demo)hydratePhotos();
}
function renderRanking(){
 const scores=calculateScores(state);
 const ended=state.contest.status==='closed';
 const max=state.subjects.reduce((n,s)=>n+Number(s.points||0),0);
 const catOrder=[...state.categories].sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0));
 const details=(m)=>{
  const photos=state.submissions.filter(x=>x.user_id===m.user_id);
  const accepted=photos.filter(x=>x.status==='accepted');
  const validated=new Set(accepted.map(x=>x.subject_id));
  const pending=new Set(photos.filter(x=>x.status==='pending').map(x=>x.subject_id));
  const refused=new Set(photos.filter(x=>x.status==='rejected').map(x=>x.subject_id));
  const categories=catOrder.map(c=>{
    const group=state.subjects.filter(s=>s.category===c.slug);
    const done=group.filter(s=>validated.has(s.id));
    const catScore=done.reduce((sum,s)=>sum+Number(s.points||0),0);
    const potential=group.reduce((sum,s)=>sum+Number(s.points||0),0);
    return `<div class="ranking-category"><div><strong>${esc(c.emoji)} ${esc(c.name)}</strong><small>${done.length}/${group.length} sujets trouvés</small></div><strong>${catScore} / ${potential} pts</strong></div>`;
  }).join('');
  return `<div class="ranking-details" id="ranking-details-${esc(m.user_id)}"><div class="ranking-summary"><span>☑ ${validated.size} trouvé${validated.size>1?'s':''}</span>${canModerate()||m.user_id===state.userId?`<span>⌛ ${[...pending].filter(id=>!validated.has(id)).length} en attente</span><span>✕ ${[...refused].filter(id=>!validated.has(id)&&!pending.has(id)).length} refusé${refused.size>1?'s':''}</span>`:''}</div>${categories||'<p class="muted">Aucune catégorie.</p>'}<p class="muted">${m.base} / ${max} points de trouvaille.${ended?` Bonus votes : +${m.bonus} pts.`:' Les bonus des votes seront ajoutés à la clôture du concours.'}</p></div>`;
 };
 mainTemplate(`<div class="sectionhead"><div><h2>${ended?'Classement final':'Classement provisoire'}</h2><p>${ended?'Partie terminée : points de trouvaille et bonus des votes sont comptabilisés.':'Seules les trouvailles validées rapportent des points. Les bonus des votes seront ajoutés lorsque la partie sera terminée.'}</p></div></div><div class="leaderboard">${scores.map((m,i)=>`<div class="ranking-entry"><button type="button" class="leader leader-toggle ${m.user_id===state.userId?'mine':''}" data-expand-player="${esc(m.user_id)}" aria-expanded="${state.rankingExpanded===m.user_id?'true':'false'}"><span class="position">${['🥇','🥈','🥉'][i]||'#'+(i+1)}</span><div class="leader-name"><strong>${esc(m.nickname)}</strong><small>${m.found} sujets · ${m.base} points de trouvaille${ended?` + ${m.bonus} bonus`:''}</small></div><strong class="leader-points">${m.score} pts</strong><span class="ranking-chevron">${state.rankingExpanded===m.user_id?'⌃':'⌄'}</span></button>${state.rankingExpanded===m.user_id?details(m):''}</div>`).join('')}</div>${!ended?'<div class="note">Les bonus ne sont pas encore pris en compte. Le classement peut évoluer lorsque la partie sera clôturée.</div>':''}`);
 app.querySelectorAll('[data-expand-player]').forEach(btn=>btn.onclick=()=>{const id=btn.dataset.expandPlayer;state.rankingExpanded=state.rankingExpanded===id?null:id;renderRanking();});
}
function accountLayout(content){
 app.innerHTML=`<div class="shell"><header class="topbar"><div class="brand"><div class="brand-icon">📷</div><div><div class="eyebrow">CHASSE PHOTO</div><strong>Mon compte</strong></div></div><div class="right"><button type="button" class="header-link" id="accountHome">⌂ <span>Accueil</span></button></div></header><main class="account-main">${content}</main><footer>ChassePhoto · Gestion de ton compte</footer></div>`;
 app.querySelector('#accountHome').onclick=()=>{state.contest=null;state.tab='rank';render();};
}
function accountContestStatus(status){return ({draft:'Brouillon',open:'Ouverte',closed:'Terminée'})[status]||status||'Inconnu';}
function accountStatusClass(status){return ({draft:'account-draft',open:'account-open',closed:'account-closed'})[status]||'';}
async function openAccount(){
 state.tab='account';state.detail=null;stopLiveSync();
 const token=++accountRefreshToken;
 accountLayout('<div class="sectionhead"><h2>Mon compte</h2></div><div class="account-card"><p class="muted">Chargement de tes concours…</p></div>');
 if(state.demo){accountItems=[];renderAccount();return;}
 try{
  await getAllContests();
  const results=await Promise.all(state.contests.map(async contest=>{
   try{
    const data=await loadContest(contest.id);
    const players=calculateScores({...data,contest});
    const index=players.findIndex(p=>p.user_id===state.userId);
    const own=players[index];
    return {contest,position:index<0?null:index+1,score:own?.score??null,found:own?.found??null,total:data.subjects.length};
   }catch(error){console.warn('Récapitulatif indisponible',contest.id,error);return {contest,error:true};}
  }));
  if(token!==accountRefreshToken||state.tab!=='account')return;
  accountItems=results;renderAccount();
 }catch(error){if(token!==accountRefreshToken)return;accountItems=[];renderAccount();notify('Impossible de charger les concours : '+error.message,true);}
}
function renderAccount(){
 const session=state.session,meta=session?.user?.user_metadata||{};
 const pseudo=String(meta.nickname||state.members.find(m=>m.user_id===state.userId)?.nickname||'');
 const cards=accountItems.length?accountItems.map(({contest:c,position,score,found,total,error})=>`<button type="button" class="account-contest" data-account-contest="${esc(c.id)}"><div class="account-contest-head"><strong>${esc(c.name)}</strong><span class="account-status ${accountStatusClass(c.status)}">${esc(accountContestStatus(c.status))}</span></div>${error?'<p class="muted">Récapitulatif indisponible. Tu peux tout de même ouvrir la partie.</p>':`<div class="account-contest-stats"><span><b>${position?`#${position}`:'—'}</b><small>Classement</small></span><span><b>${score??'—'}</b><small>Points${c.status==='closed'?' finaux':' provisoires'}</small></span><span><b>${found??'—'} / ${total}</b><small>Sujets trouvés</small></span></div>`}<span class="account-open">Ouvrir la partie →</span></button>`).join(''):'<p class="muted">Aucun concours pour le moment. Rejoins ou crée une partie depuis l’accueil.</p>';
 accountLayout(`<div class="sectionhead"><div><h2>Mon compte</h2><p>Retrouve tes concours et gère tes informations personnelles.</p></div></div>
 <section class="account-card"><div class="account-card-title"><h3>Mes concours</h3><button type="button" class="ghost" id="accountReload">Actualiser</button></div><div class="account-contest-list">${state.demo?'<p class="note">Récapitulatifs disponibles en mode connecté.</p>':cards}</div></section>
 <section class="account-card"><h3>Gestion du compte</h3>${state.demo?'<p class="note">Les paramètres du compte sont disponibles en mode connecté.</p>':`
 <div class="account-setting"><div><strong>Pseudo</strong><small>${esc(pseudo||'Non défini')} · affiché dans tes concours</small></div><button type="button" class="ghost" data-account-edit="nickname">Modifier</button></div>
 <div class="account-setting"><div><strong>Adresse email</strong><small>${esc(session?.user?.email||'Non renseignée')}</small></div><button type="button" class="ghost" data-account-edit="email">Modifier</button></div>
 <div class="account-setting"><div><strong>Mot de passe</strong><small>••••••••</small></div><button type="button" class="ghost" data-account-edit="password">Modifier</button></div>
 <div id="accountEditor"></div><button type="button" id="accountLogout" class="ghost danger account-logout">Se déconnecter</button>`}</section>`);
 app.querySelector('#accountReload')?.addEventListener('click',openAccount);
 app.querySelectorAll('[data-account-contest]').forEach(button=>button.onclick=async()=>{
  const c=state.contests.find(x=>x.id===button.dataset.accountContest);if(!c)return;
  ++accountRefreshToken;state.contest=c;state.tab='rank';state.category='all';
  try{await fetchData();render();}catch(e){state.contest=null;state.tab='account';renderAccount();notify('Impossible d’ouvrir cette partie : '+e.message,true);}
 });
 app.querySelectorAll('[data-account-edit]').forEach(button=>button.onclick=()=>renderAccountEditor(button.dataset.accountEdit,pseudo));
 app.querySelector('#accountLogout')?.addEventListener('click',async()=>{try{await signOut();++accountRefreshToken;stopLiveSync();state.session=null;state.contest=null;state.tab='rank';accountItems=[];render();}catch(e){notify(e.message,true);}});
}
function renderAccountEditor(kind,currentNickname){
 const zone=app.querySelector('#accountEditor');if(!zone)return;
 const email=state.session?.user?.email||'';
 const fields={
  nickname:`<label>Nouveau pseudo</label><input name="nickname" maxlength="30" minlength="2" value="${esc(currentNickname)}" required autocomplete="nickname"/>`,
  email:`<label>Nouvelle adresse email</label><input name="email" type="email" value="${esc(email)}" required autocomplete="email"/>`,
  password:`<label>Nouveau mot de passe</label><div class="account-password-line"><input name="password" type="password" minlength="8" required autocomplete="new-password"/><button type="button" class="ghost" data-reveal="password" aria-label="Afficher le mot de passe">👁</button></div><label>Confirmer le mot de passe</label><div class="account-password-line"><input name="confirm" type="password" minlength="8" required autocomplete="new-password"/><button type="button" class="ghost" data-reveal="confirm" aria-label="Afficher la confirmation">👁</button></div>`
 };
 zone.innerHTML=`<form class="account-edit-form" id="accountForm"><h4>${{nickname:'Modifier mon pseudo',email:'Modifier mon email',password:'Changer mon mot de passe'}[kind]}</h4>${fields[kind]}<div class="account-form-actions"><button class="primary" type="submit">Enregistrer</button><button type="button" class="ghost" id="accountCancel">Annuler</button></div></form>`;
 zone.querySelector('#accountCancel').onclick=()=>zone.replaceChildren();
 zone.querySelectorAll('[data-reveal]').forEach(button=>button.onclick=()=>{const input=zone.querySelector(`[name="${button.dataset.reveal}"]`);input.type=input.type==='password'?'text':'password';button.setAttribute('aria-label',input.type==='text'?'Masquer':'Afficher');});
 zone.querySelector('#accountForm').onsubmit=async e=>{
  e.preventDefault();const f=e.currentTarget,submit=f.querySelector('[type=submit]');submit.disabled=true;
  try{
   if(kind==='nickname'){
    const nickname=f.elements.namedItem('nickname').value.trim();if(nickname.length<2)throw Error('Le pseudo doit contenir au moins deux caractères.');
    await updateAccountNickname(nickname);
    // Conserver également la valeur au niveau Auth pour le prochain affichage.
    const result=await db.auth.updateUser({data:{nickname}});if(result.error)console.warn('Métadonnées du pseudo non mises à jour',result.error);
    if(state.session?.user){state.session.user.user_metadata={...state.session.user.user_metadata,nickname};}
    state.members=state.members.map(m=>m.user_id===state.userId?{...m,nickname}:m);
    notify('Pseudo mis à jour sur tous tes concours.');
   }else if(kind==='email'){
    const email=f.elements.namedItem('email').value.trim();if(!email)throw Error('Renseigne une adresse email.');
    await updateAccountEmail(email);
    notify('Demande envoyée. Vérifie tes emails pour confirmer le changement d’adresse.');
   }else{
    if(f.elements.namedItem('password').value!==f.elements.namedItem('confirm').value)throw Error('Les mots de passe ne correspondent pas.');
    await updatePassword(f.elements.namedItem('password').value);notify('Mot de passe mis à jour.');
   }
   renderAccount();
  }catch(error){notify(error.message,true);submit.disabled=false;}
 };
}

function renderInvite(){
 if(!canModerate()){state.tab='rank';render();return;}
 const code=state.contest.join_code||'Partie ancienne — pas de code court';
 mainTemplate(`<div class="sectionhead"><div><h2>Inviter</h2><p>Partage le code pour inviter des joueurs.</p></div></div>
 <section class="admin-panel"><h3>🔗 Code de la partie</h3><div class="share-code">${esc(code)} <button id="copyCode" class="ghost">Copier</button></div><p class="muted">Le code permet de trouver la partie. Le mot de passe facultatif est à communiquer séparément par l'administrateur. La partie doit être <b>ouverte</b> pour accueillir des joueurs.</p>
 ${isAdmin()?'<button class="ghost" id="rotateCode">Générer un nouveau code</button>':''}</section>`);
 document.querySelector('#copyCode').onclick=async()=>{try{await navigator.clipboard.writeText(code);notify('Code copié !');}catch{notify('Sélectionne le code et copie-le manuellement.',true);}};
 const rotate=document.querySelector('#rotateCode');
 if(rotate)rotate.onclick=async()=>{if(!confirm('L’ancien code ne fonctionnera plus. Continuer ?'))return;try{await rotateContestCode(state.contest.id);await getAllContests();await fetchData();render();notify('Nouveau code généré');}catch(e){notify(e.message,true);}};
}

function renderAdmin(){
 if(!isAdmin()){state.tab='rank';render();return;}
 const c=state.contest, code=c.join_code||'Partie ancienne — pas de code court',total=state.subjects.reduce((n,s)=>n+s.points,0);
 const selectedCategory=state.categories.find(x=>x.slug===state.adminSelectedCategory);
 const selectedSubjects=selectedCategory?state.subjects.filter(s=>s.category===selectedCategory.slug):[];
 const subjectRows=selectedSubjects.map(s=>`<div class="admin-line sortable-row subject-admin-row" data-sub-row="${esc(s.id)}"><button type="button" class="drag-handle" data-drag-sub aria-label="Déplacer ${esc(s.title)}" title="Glisser pour déplacer">${actionIcon('grip')}</button><div class="row-details subject-display"><strong>${esc(s.title)}</strong><small>${pointBadge(s.points)} <span class="subject-description">${s.description?'· '+esc(s.description):'· Aucune description'}</span> <span class="subject-bonus-hint">· Bonus : ${s.bonus_override_points==null?'général':esc(String(s.bonus_override_points))+' pt(s)'}${s.bonus_winner_user_id?' · 🏆 '+esc(state.members.find(m=>m.user_id===s.bonus_winner_user_id)?.nickname||'Joueur désigné'):''}</span></small></div><div class="line-actions subject-actions">${iconAction('Renommer le sujet','pencil',`data-edit-sub-field="title" data-subject-id="${esc(s.id)}"`)}${iconAction('Modifier le barème','hash',`data-edit-sub-field="points" data-subject-id="${esc(s.id)}"`)}${iconAction('Modifier la description','notebook-pen',`data-edit-sub-field="description" data-subject-id="${esc(s.id)}"`)}${iconAction('Modifier les points bonus','star',`data-bonus-sub="${esc(s.id)}"`,s.bonus_override_points==null?'':'icon-action--custom')}${iconAction('Choisir le gagnant du bonus','trophy',`data-winner-sub="${esc(s.id)}"`,s.bonus_winner_user_id?'icon-action--custom':'')}${iconAction('Supprimer le sujet','trash-2',`data-del-sub="${esc(s.id)}"`,'danger icon-action--delete')}</div></div>`).join('');
 const playerRows=state.members.map(m=>`<div class="admin-line"><div><strong>${esc(m.nickname)}</strong><small>${m.role==='admin'?'Administrateur':m.role==='moderator'?'Modérateur':'Joueur'} · ${esc(m.user_id.slice(0,8))}</small></div><div>${m.user_id!==state.userId?`<label class="role-picker-label">Rôle <select class="role-picker" data-role="${esc(m.user_id)}" aria-label="Rôle de ${esc(m.nickname)}"><option value="player" ${m.role==='player'?'selected':''}>Joueur</option><option value="moderator" ${m.role==='moderator'?'selected':''}>Modérateur</option><option value="admin" ${m.role==='admin'?'selected':''}>Administrateur</option></select></label> <button class="ghost danger" data-kick="${esc(m.user_id)}">Retirer</button>`:'<span class="muted">Toi</span>'}</div></div>`).join('');
 mainTemplate(`<div class="sectionhead"><div><h2>${state.tab==='content'?'Sujets & Catégories':state.tab==='invite'?'Inviter':'Administration'}</h2><p>${state.tab==='content'?'Gère les catégories, les sujets et leurs barèmes.':state.tab==='invite'?'Partage le code pour inviter des joueurs.':'Gère les paramètres, les joueurs et les imports.'}</p></div><span class="count">${state.subjects.length} sujets · ${total} pts</span></div>
 <section class="admin-panel" data-section="invite"><h3>🔗 Inviter des joueurs</h3><div class="share-code">${esc(code)} <button id="copyCode" class="ghost">Copier</button></div><p class="muted">Le code permet de trouver la partie. Le mot de passe facultatif est à communiquer séparément. La partie doit être <b>ouverte</b> pour accueillir des joueurs.</p><button class="ghost" id="rotateCode">Générer un nouveau code</button></section>
 <section class="admin-panel" data-section="admin"><h3>⚙️ Paramètres de la partie</h3><form id="contestSettings" class="admin-form"><label>Nom</label><input name="name" value="${esc(c.name)}" required minlength="3" maxlength="80"/><label>État</label><select name="status"><option value="draft" ${c.status==='draft'?'selected':''}>Brouillon (inscriptions fermées)</option><option value="open" ${c.status==='open'?'selected':''}>Ouverte (photos et votes actifs)</option><option value="closed" ${c.status==='closed'?'selected':''}>Terminée (lecture seule)</option></select><button class="primary">Enregistrer</button></form><form id="passwordSettings" class="admin-form"><label>Modifier le mot de passe d'invitation</label><input type="password" name="password" placeholder="Vide = aucun mot de passe"/><button class="ghost">Définir / retirer le mot de passe</button></form></section>
 <section class="admin-panel" data-section="admin"><h3>⭐ Règles des votes</h3>
 <p class="muted">Pour chaque sujet, un joueur peut soutenir plusieurs photos différentes, mais jamais la sienne. Une photo ne peut recevoir qu’un vote par joueur. Le bonus de victoire revient au seul cliché premier. En cas d’égalité en tête, les auteurs ex æquo reçoivent le bonus d’égalité défini ci-dessous. Dans les deux cas, deux participants distincts doivent avoir des photos validées et au moins un vote doit être exprimé.</p>
 <form id="voteSettings" class="admin-form"><label>Nombre maximum de votes par joueur et par sujet</label><input type="number" name="vote_limit_per_subject" min="1" max="20" step="1" value="${voteLimit()}" required/><label>Bonus en points pour la photo gagnante</label><input type="number" name="vote_bonus_points" min="0" max="100" step="1" value="${voteBonus()}" required/><label>Bonus par joueur en cas d’égalité en tête</label><input type="number" name="vote_tie_bonus_points" min="0" max="100" step="1" value="${voteTieBonus()}" required/><button class="primary">Enregistrer les règles de vote</button></form></section>
 <section class="admin-panel" data-section="admin"><h3>🎨 Couleurs des barèmes</h3>
 <p class="muted">Personnalise les couleurs affichées pour les sujets de 1 à 5 points. Le réglage est partagé avec tous les joueurs de cette partie.</p>
 <form id="pointColorsForm" class="admin-form point-colors-form"><div class="point-colors-grid">${[1,2,3,4,5].map(points=>`<label class="point-color-setting"><span>${pointBadge(points)}</span><input type="color" name="color${points}" value="${esc(pointColors()[points])}" aria-label="Couleur pour ${points} point${points>1?'s':''}"/></label>`).join('')}</div><div class="form-buttons"><button type="submit" class="primary">Enregistrer les couleurs</button><button type="button" class="ghost" id="resetPointColors">Rétablir les couleurs par défaut</button></div></form></section>
 <section class="admin-panel" data-section="content"><h3>🗂️ Catégories (${state.categories.length})</h3>
 <p class="muted">Crée tes catégories, puis glisse ☰ pour modifier leur ordre. Clique sur une catégorie pour afficher ses sujets.</p>
 <form id="categoryForm" class="admin-form">
 <label>Catégorie</label><div class="category-name-field"><div class="emoji-control"><button type="button" id="categoryEmojiButton" class="emoji-trigger" aria-label="Choisir un emoji" aria-expanded="false">📷</button><div id="categoryEmojiPopover" class="emoji-popover" hidden></div></div><input name="categoryName" required maxlength="60" placeholder="Ex : Architecture"/><input type="hidden" name="categoryEmoji" value="📷"/></div>
 <div class="form-buttons"><button class="primary" id="saveCategory">Ajouter la catégorie</button></div></form>
 <div class="category-total-summary"><strong>🏆 Score potentiel total de la partie</strong><span>${total} point${total!==1?'s':''} · ${state.subjects.length} sujet${state.subjects.length!==1?'s':''}</span></div>
 <div class="admin-list sortable-list" id="categoryList">${state.categories.map(x=>{const subjects=state.subjects.filter(s=>s.category===x.slug);const maxScore=subjects.reduce((sum,s)=>sum+Number(s.points||0),0);return `<div class="admin-line sortable-row ${selectedCategory?.slug===x.slug?'selected-row':''}" data-cat-row="${esc(x.slug)}"><button type="button" class="drag-handle" data-drag-cat aria-label="Déplacer ${esc(x.name)}" title="Glisser pour déplacer">${actionIcon('grip')}</button><div class="emoji-control"><button type="button" class="emoji-trigger row-emoji" data-row-emoji="${esc(x.slug)}" aria-label="Changer l’emoji de ${esc(x.name)}" title="Changer l’emoji">${esc(x.emoji)}</button></div><button type="button" class="category-select row-details" data-select-cat="${esc(x.slug)}"><strong>${esc(x.name)}</strong><small>${subjects.length} sujet${subjects.length!==1?'s':''} · ${maxScore} point${maxScore!==1?'s':''} potentiels</small></button><div class="line-actions">${iconAction('Renommer la catégorie','pencil',`data-rename-cat="${esc(x.slug)}"`)}${iconAction('Supprimer la catégorie','trash-2',`data-del-cat="${esc(x.slug)}"`,'danger icon-action--delete')}</div></div>`;}).join('')||'<p class="muted">Aucune catégorie. Crée la première ci-dessus.</p>'}</div></section>
 <section class="admin-panel" data-section="content" id="subjectsPanel"><h3>📷 Sujets et barèmes</h3>${selectedCategory?`<div class="selected-category-heading"><h4>${esc(selectedCategory.emoji)} ${esc(selectedCategory.name)}</h4><span>${selectedSubjects.length} sujets · ${selectedSubjects.reduce((sum,s)=>sum+s.points,0)} points</span></div>`:'<p class="note">Sélectionne une catégorie ci-dessus pour consulter et gérer ses sujets.</p>'}
 ${selectedCategory?`<p class="muted">Glisse la poignée ⠿ devant un sujet pour changer son ordre dans cette catégorie.</p><div class="admin-list sortable-list" id="subjectList">${subjectRows||'<p class="muted">Aucun sujet dans cette catégorie.</p>'}</div><div class="subject-form-section"><h4>➕ Ajouter un sujet</h4><form id="subjectForm" class="admin-form"><label>Sujet</label><input name="title" required maxlength="120" placeholder="Ex : Foulque macroule"/><label>Catégorie</label><select name="category" required>${state.categories.map(x=>`<option value="${esc(x.slug)}" ${x.slug===selectedCategory.slug?'selected':''}>${esc(x.emoji)} ${esc(x.name)}</option>`).join('')}</select><label>Points (de 1 à 5)</label><input type="number" name="points" min="1" max="5" value="1" required/><label>Précisions / critères de validation</label><textarea name="description" rows="2" maxlength="500"></textarea><div class="form-buttons"><button class="primary" id="saveSubject">Ajouter le sujet</button><button type="reset" class="ghost">Effacer</button></div></form></div>`:''}
 </section>
 <section class="admin-panel" data-section="admin"><h3>📥 Import CSV</h3><p class="muted">Importe des sujets dans des catégories existantes. Format : category;title;points;description</p><div class="admin-form"><label for="csvImport">Fichier CSV</label><input id="csvImport" type="file" accept=".csv,text/csv"/><button id="importCsv" class="ghost" type="button">Importer le fichier CSV</button></div></section>
 <section class="admin-panel" data-section="admin"><h3>👥 Joueurs (${state.members.length})</h3><p class="muted">Modérateur : accès à la validation des photos et aux invitations uniquement. Administrateur : accès complet. Retirer un membre supprime ses photos et ses votes.</p><div class="admin-list">${playerRows}</div></section>`);
 document.querySelector('#copyCode').onclick=async()=>{try{await navigator.clipboard.writeText(code);notify('Code copié !');}catch{notify('Sélectionne le code et copie-le manuellement.',true);}};
 document.querySelector('#rotateCode').onclick=async()=>{if(!confirm('L’ancien code ne fonctionnera plus. Continuer ?'))return;try{await rotateContestCode(c.id);await getAllContests();await fetchData();render();notify('Nouveau code généré');}catch(e){notify(e.message,true);}};
 document.querySelector('#contestSettings').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;try{const next=f.status.value;if(next==='closed'&&!confirm('Clôturer : les joueurs ne pourront plus envoyer ni voter. Continuer ?'))return;await saveContest(c.id,{name:f.elements.namedItem('name').value.trim(),status:next});await getAllContests();await fetchData();render();notify('Partie mise à jour');}catch(e){notify(e.message,true);}};
 document.querySelector('#voteSettings').onsubmit=async e=>{
  e.preventDefault();const f=e.currentTarget;
  const limit=Number(f.elements.namedItem('vote_limit_per_subject').value);
  const bonus=Number(f.elements.namedItem('vote_bonus_points').value);
  const tieBonus=Number(f.elements.namedItem('vote_tie_bonus_points').value);
  if(!Number.isInteger(limit)||limit<1||limit>20||!Number.isInteger(bonus)||bonus<0||bonus>100||!Number.isInteger(tieBonus)||tieBonus<0||tieBonus>100){notify('Valeurs de vote invalides.',true);return;}
  try{
   if(state.demo){state.contest={...state.contest,vote_limit_per_subject:limit,vote_bonus_points:bonus,vote_tie_bonus_points:tieBonus};}
   else{await saveContest(c.id,{vote_limit_per_subject:limit,vote_bonus_points:bonus,vote_tie_bonus_points:tieBonus});await getAllContests();await fetchData();}
   render();notify('Règles de vote enregistrées.');
  }catch(err){notify('Règles non enregistrées : '+err.message,true);}
 };
 document.querySelector('#passwordSettings').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;if(!f.password.value&&!confirm('Supprimer le mot de passe de la partie ?'))return;try{await setContestPassword(c.id,f.password.value);f.reset();notify('Mot de passe d’invitation mis à jour');}catch(e){notify(e.message,true);}};
 const pointColorsForm=document.querySelector('#pointColorsForm');
 const savePointColors=async colors=>{
   if(state.demo){state.contest={...state.contest,score_colors:colors};render();notify('Couleurs modifiées pour la démo');return;}
   await saveContest(c.id,{score_colors:colors});await getAllContests();await fetchData();render();notify('Couleurs enregistrées pour la partie');
 };
 pointColorsForm.onsubmit=async e=>{
   e.preventDefault();
   const colors=Object.fromEntries([1,2,3,4,5].map(p=>[p,pointColorsForm.elements.namedItem('color'+p).value.toUpperCase()]));
   try{await savePointColors(colors);}catch(error){notify(error.message,true);}
 };
 document.querySelector('#resetPointColors').onclick=async()=>{
   try{await savePointColors({...DEFAULT_POINT_COLORS});}catch(error){notify(error.message,true);}
 };
 const categoryForm=document.querySelector('#categoryForm');
 const emojiButton=document.querySelector('#categoryEmojiButton');
 const emojiPopover=document.querySelector('#categoryEmojiPopover');
 const updateEmojiButton=(emoji)=>{categoryForm.categoryEmoji.value=emoji;emojiButton.textContent=emoji;};
 let emojiForCategory=null;
 const closeEmoji=()=>{emojiPopover.hidden=true;emojiButton.setAttribute('aria-expanded','false');};
 const openEmoji=async(target,slug=null)=>{
   if(emojiPopover.parentElement!==target.parentElement){emojiPopover.hidden=true;target.parentElement.append(emojiPopover);}
   emojiForCategory=slug;
   if(!emojiPopover.hidden){closeEmoji();return;}
   emojiPopover.hidden=false;emojiButton.setAttribute('aria-expanded','true');
   if(emojiPopover.dataset.loaded)return;
   emojiPopover.textContent='Chargement des emojis…';
   try{
     await import('https://cdn.jsdelivr.net/npm/emoji-picker-element@1/index.js');
     emojiPopover.innerHTML='<emoji-picker locale="fr"></emoji-picker>';
     emojiPopover.querySelector('emoji-picker').addEventListener('emoji-click',async event=>{
       const selected=event.detail.unicode;const categorySlug=emojiForCategory;closeEmoji();
       if(categorySlug){
         try{await updateCategory(c.id,categorySlug,{emoji:selected});await fetchData();render();notify('Emoji modifié');}
         catch(error){notify(error.message,true);}
       }else updateEmojiButton(selected);
     });
     emojiPopover.dataset.loaded='1';
   }catch(error){emojiPopover.textContent='Sélecteur indisponible : vérifie la connexion Internet.';}
 };
 emojiButton.onclick=()=>openEmoji(emojiButton);
 document.querySelectorAll('[data-row-emoji]').forEach(button=>button.onclick=()=>openEmoji(button,button.dataset.rowEmoji));
 document.addEventListener('pointerdown',function outsideEmoji(event){
   if(!emojiPopover.isConnected){document.removeEventListener('pointerdown',outsideEmoji);return;}
   if(!event.target.closest('.emoji-control'))closeEmoji();
 });
 const resetCategoryForm=()=>{categoryForm.reset();updateEmojiButton('📷');closeEmoji();};
 categoryForm.onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;try{
   const changes={name:f.categoryName.value.trim(),emoji:f.categoryEmoji.value.trim()||'📷'};
   if(!changes.name||changes.name.length>60)throw Error('Nom invalide');
   await createCategory({...changes,sort_order:Math.max(-1,...state.categories.map(x=>x.sort_order||0))+1,contest_id:c.id,slug:'c_'+crypto.randomUUID().replaceAll('-','').slice(0,20)});
   await fetchData();render();notify('Catégorie ajoutée');
 }catch(e){notify(e.message,true);}};
 document.querySelectorAll('[data-select-cat]').forEach(b=>b.onclick=()=>{state.adminSelectedCategory=b.dataset.selectCat;render();document.querySelector('#subjectsPanel')?.scrollIntoView({block:'start',behavior:'smooth'});});
 // Renommage en ligne : l'identifiant et l'emoji de catégorie ne changent pas.
 document.querySelectorAll('[data-rename-cat]').forEach(button=>button.onclick=()=>{
   const slug=button.dataset.renameCat,x=categoryInfo(slug);
   const row=button.closest('[data-cat-row]');
   const display=row?.querySelector('[data-select-cat]');
   if(!x||!row||!display)return;
   // Annule l'éventuel renommage en cours avant d'en ouvrir un autre.
   document.querySelector('[data-cancel-category-rename]')?.click();
   const original=display;
   const editor=document.createElement('form');
   editor.className='category-inline-rename row-details';
   editor.setAttribute('aria-label','Renommer '+x.name);
   const field=document.createElement('input');
   field.type='text';field.name='name';field.value=x.name;field.maxLength=60;field.required=true;
   field.setAttribute('aria-label','Nouveau nom de la catégorie');
   const actions=document.createElement('div');actions.className='inline-rename-actions';
   const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Enregistrer';
   const cancel=document.createElement('button');cancel.type='button';cancel.className='ghost';cancel.textContent='Annuler';cancel.dataset.cancelCategoryRename='';
   actions.append(save,cancel);editor.append(field,actions);
   const restore=()=>{if(editor.isConnected)editor.replaceWith(original);button.disabled=false;};
   cancel.onclick=restore;
   field.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();restore();}});
   editor.onsubmit=async e=>{
     e.preventDefault();const name=field.value.trim();
     if(!name||name.length>60){notify('Le nom doit contenir entre 1 et 60 caractères.',true);field.focus();return;}
     if(name===x.name){restore();return;}
     if(state.categories.some(cat=>cat.slug!==slug&&cat.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase())){
       notify('Une catégorie porte déjà ce nom.',true);field.focus();return;
     }
     save.disabled=true;cancel.disabled=true;field.disabled=true;
     try{await updateCategory(c.id,slug,{name});await fetchData();render();notify('Catégorie renommée');}
     catch(error){save.disabled=false;cancel.disabled=false;field.disabled=false;notify(error.message,true);field.focus();}
   };
   original.replaceWith(editor);button.disabled=true;field.focus();field.select();
 });
 document.querySelectorAll('[data-del-cat]').forEach(b=>b.onclick=async()=>{const x=categoryInfo(b.dataset.delCat);if(!x)return;const count=state.subjects.filter(s=>s.category===x.slug).length;if(count){notify('Déplace ou supprime les '+count+' sujets de cette catégorie avant de la supprimer.',true);return;}if(!confirm('Supprimer la catégorie « '+x.name+' » ?'))return;try{await deleteCategory(c.id,x.slug);await fetchData();if(state.adminSelectedCategory===x.slug)state.adminSelectedCategory=null;render();notify('Catégorie supprimée');}catch(e){notify(e.message,true);}});
 const form=document.querySelector('#subjectForm');
 if(form){
   form.addEventListener('reset',()=>{setTimeout(()=>{form.elements.namedItem('category').value=state.adminSelectedCategory;},0);});
   form.onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;const save=f.querySelector('#saveSubject');try{
     if(!state.categories.some(cat=>cat.slug===f.elements.namedItem('category').value))throw Error('Crée d’abord une catégorie.');
     const values={title:f.elements.namedItem('title').value.trim(),category:f.elements.namedItem('category').value,points:Number(f.elements.namedItem('points').value),description:f.elements.namedItem('description').value.trim()};
     if(!values.title)throw Error('Le nom du sujet est obligatoire.');
     if(!Number.isInteger(values.points)||values.points<1||values.points>5)throw Error('Le barème doit être un entier de 1 à 5 points.');
     save.disabled=true;
     await createSubject({...values,contest_id:c.id,sort_order:Math.max(-1,...state.subjects.filter(s=>s.category===values.category).map(x=>x.sort_order||0))+1});
     await fetchData();state.adminSelectedCategory=values.category;render();notify('Sujet ajouté');
   }catch(e){save.disabled=false;notify(e.message,true);}};
 }
 document.querySelector('#importCsv').onclick=async()=>{const file=document.querySelector('#csvImport').files[0];if(!file)return notify('Choisis un CSV.',true);try{const input=await file.text();const lines=input.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());const separator=(lines[0].includes(';')?';':',');const parse=line=>{const out=[];let current='',quote=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quote&&line[i+1]==='"'){current+='"';i++;}else quote=!quote;}else if(ch===separator&&!quote){out.push(current.trim());current='';}else current+=ch;}out.push(current.trim());return out;};const header=parse(lines.shift()).map(x=>x.toLowerCase());const required=['category','title','points'];if(!required.every(x=>header.includes(x)))throw Error('En-têtes attendus : category;title;points;description');const items=lines.map((line,i)=>{const a=parse(line);const get=key=>a[header.indexOf(key)]||'';const rawCategory=get('category').trim(),matchingCategory=state.categories.find(c=>c.slug===rawCategory.toLowerCase()||c.name.toLowerCase()===rawCategory.toLowerCase()),category=matchingCategory?.slug,points=Number(get('points')),title=get('title');if(!matchingCategory||!title||!Number.isInteger(points)||points<1||points>5)throw Error('Ligne '+(i+2)+' invalide');return {contest_id:c.id,category,title,points,description:get('description'),sort_order:state.subjects.length+i};});if(!items.length)throw Error('Aucun sujet trouvé');if(!confirm(`Importer ${items.length} sujets ? Les intitulés déjà présents seront refusés.`))return;await importSubjects(items);await fetchData();render();notify(items.length+' sujets importés');}catch(e){notify(e.message,true);}};
 // Bonus de sujet et attribution manuelle : panneaux en ligne, indépendants du formulaire d'ajout.
 document.querySelectorAll('[data-bonus-sub],[data-winner-sub]').forEach(button=>button.onclick=()=>{
   const s=state.subjects.find(x=>x.id===(button.dataset.bonusSub||button.dataset.winnerSub));
   const row=button.closest('[data-sub-row]');
   const display=row?.querySelector('.subject-display');
   if(!s||!row||!display)return;
   document.querySelector('[data-cancel-subject-bonus]')?.click();
   const original=display,editor=document.createElement('form');
   editor.className='subject-inline-editor row-details';
   const manual=button.hasAttribute('data-winner-sub');
   const eligibleIds=new Set(state.submissions.filter(x=>x.subject_id===s.id&&x.status==='accepted').map(x=>x.user_id));
   const players=state.members.filter(m=>eligibleIds.has(m.user_id));
   if(manual){
     const label=document.createElement('label');label.textContent='Bénéficiaire du bonus (prioritaire sur les votes)';
     const select=document.createElement('select');select.name='winner';
     select.innerHTML='<option value="">Automatique selon les votes</option>';
     for(const m of players){const opt=document.createElement('option');opt.value=m.user_id;opt.textContent=m.nickname;select.append(opt);}
     select.value=s.bonus_winner_user_id||'';
     label.append(select);editor.append(label);
     if(!players.length){const note=document.createElement('p');note.className='muted';note.textContent='Aucun joueur avec une photo validée pour ce sujet. Valide une photo avant de désigner son auteur.';editor.append(note);}
   }else{
     const label=document.createElement('label');label.textContent='Bonus du sujet : 0 à 10 points';
     const select=document.createElement('select');select.name='points';
     select.innerHTML='<option value="">Utiliser le bonus général ('+voteBonus()+' pts)</option>';
     for(let n=0;n<=10;n++){const opt=document.createElement('option');opt.value=String(n);opt.textContent=n+' point'+(n>1?'s':'');select.append(opt);}
     select.value=s.bonus_override_points==null?'':String(s.bonus_override_points);
     label.append(select);editor.append(label);
     const note=document.createElement('p');note.className='muted';note.textContent='Ce montant remplace le bonus de victoire pour ce sujet ; en cas d’égalité sans gagnant manuel, le bonus d’égalité général reste applicable.';editor.append(note);
   }
   const buttons=document.createElement('div');buttons.className='inline-rename-actions';
   const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Enregistrer';
   const cancel=document.createElement('button');cancel.type='button';cancel.className='ghost';cancel.textContent='Annuler';cancel.dataset.cancelSubjectBonus='';
   buttons.append(save,cancel);editor.append(buttons);
   const actions=[...row.querySelectorAll('.subject-actions button')];
   const restore=()=>{if(editor.isConnected)editor.replaceWith(original);actions.forEach(b=>b.disabled=false);};
   cancel.onclick=restore;
   editor.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();restore();}});
   editor.onsubmit=async e=>{
     e.preventDefault();save.disabled=true;
     const points=manual?s.bonus_override_points:(editor.elements.namedItem('points').value===''?null:Number(editor.elements.namedItem('points').value));
     const winner=manual?(editor.elements.namedItem('winner').value||null):s.bonus_winner_user_id;
     try{
       if(state.demo){s.bonus_override_points=points;s.bonus_winner_user_id=winner;}
       else await setSubjectBonus(c.id,s.id,points,winner);
       if(!state.demo)await fetchData();render();notify('Bonus du sujet mis à jour');
     }catch(error){save.disabled=false;notify(error.message,true);}
   };
   original.replaceWith(editor);actions.forEach(b=>b.disabled=true);editor.querySelector('select')?.focus();
 });
 // Édition ponctuelle directement dans la ligne : le formulaire du bas ne sert qu'à créer.
 document.querySelectorAll('[data-edit-sub-field]').forEach(button=>button.onclick=()=>{
   const fieldName=button.dataset.editSubField;
   const subject=state.subjects.find(s=>s.id===button.dataset.subjectId);
   const row=button.closest('[data-sub-row]');
   const display=row?.querySelector('.subject-display');
   if(!subject||!display||!['title','points','description'].includes(fieldName))return;
   document.querySelector('[data-cancel-subject-edit]')?.click();
   const original=display;
   const editor=document.createElement('form');
   editor.className='subject-inline-editor row-details';
   editor.setAttribute('aria-label',`Modifier ${fieldName==='title'?'le nom':fieldName==='points'?'le barème':'la description'} de ${subject.title}`);
   const label=document.createElement('label');
   label.textContent=fieldName==='title'?'Nom du sujet':fieldName==='points'?'Barème (1 à 5 points)':'Description / critères de validation';
   let field;
   if(fieldName==='description'){
     field=document.createElement('textarea');field.rows=3;field.maxLength=500;
   }else{
     field=document.createElement('input');field.type=fieldName==='points'?'number':'text';
     if(fieldName==='points'){field.min='1';field.max='5';field.step='1';}
     else {field.maxLength=120;field.required=true;}
   }
   field.name=fieldName;
   field.value=String(subject[fieldName]??'');
   label.append(field);
   const actions=document.createElement('div');actions.className='inline-rename-actions';
   const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Enregistrer';
   const cancel=document.createElement('button');cancel.type='button';cancel.className='ghost';cancel.textContent='Annuler';cancel.dataset.cancelSubjectEdit='';
   actions.append(save,cancel);editor.append(label,actions);
   const rowButtons=[...row.querySelectorAll('.subject-actions button')];
   const restore=()=>{if(editor.isConnected)editor.replaceWith(original);rowButtons.forEach(b=>b.disabled=false);};
   cancel.onclick=restore;
   editor.addEventListener('keydown',event=>{
     if(event.key==='Escape'){event.preventDefault();restore();}
     // Dans la description, Entrée permet un retour à la ligne ; Ctrl+Entrée enregistre.
     if(fieldName==='description'&&event.key==='Enter'&&(event.ctrlKey||event.metaKey)){
       event.preventDefault();editor.requestSubmit();
     }
   });
   editor.onsubmit=async event=>{
     event.preventDefault();
     const raw=field.value.trim();let value=raw;
     if(fieldName==='title'&&(!raw||raw.length>120)){notify('Le nom du sujet doit contenir de 1 à 120 caractères.',true);field.focus();return;}
     if(fieldName==='points'){
       value=Number(raw);
       if(!Number.isInteger(value)||value<1||value>5){notify('Le barème doit être un entier de 1 à 5.',true);field.focus();return;}
     }
     if(fieldName==='description'&&raw.length>500){notify('La description ne doit pas dépasser 500 caractères.',true);field.focus();return;}
     if(value===(subject[fieldName]??'')){restore();return;}
     if(fieldName==='title'&&state.subjects.some(s=>s.id!==subject.id&&s.title.trim().toLocaleLowerCase()===raw.toLocaleLowerCase())){
       notify('Un autre sujet porte déjà ce nom dans cette partie.',true);field.focus();return;
     }
     save.disabled=true;cancel.disabled=true;field.disabled=true;
     try{
       await updateSubject(subject.id,{[fieldName]:value});
       await fetchData();render();notify(fieldName==='title'?'Sujet renommé':fieldName==='points'?'Barème modifié':'Description modifiée');
     }catch(error){save.disabled=false;cancel.disabled=false;field.disabled=false;notify(error.message,true);field.focus();}
   };
   original.replaceWith(editor);
   rowButtons.forEach(b=>b.disabled=true);
   field.focus();if(fieldName==='title')field.select();
 });
 document.querySelectorAll('[data-del-sub]').forEach(b=>b.onclick=async()=>{if(!confirm('Supprimer définitivement ce sujet ? (Impossible s’il possède des photos.)'))return;try{await deleteSubject(b.dataset.delSub);await fetchData();render();notify('Sujet supprimé');}catch(e){notify(e.message,true);}});
 // Réordonnancement avec poignée, compatible souris et tactile.
 attachSortable(document.querySelector('#categoryList'),'data-cat-row','[data-drag-cat]',async ids=>{
   await reorderCategories(c.id,ids);
 });
 attachSortable(document.querySelector('#subjectList'),'data-sub-row','[data-drag-sub]',async ids=>{
   await reorderSubjects(c.id,state.adminSelectedCategory,ids);
 });
 document.querySelectorAll('[data-role]').forEach(select=>select.onchange=async()=>{
  const m=state.members.find(x=>x.user_id===select.dataset.role);
  const role=select.value;
  if(!m||role===m.role)return;
  if(!confirm(`Attribuer le rôle « ${role==='moderator'?'Modérateur':role==='admin'?'Administrateur':'Joueur'} » à ${m.nickname} ?`)){select.value=m.role;return;}
  select.disabled=true;
  try{await changeMemberRole(c.id,m.user_id,role);await fetchData();render();notify('Rôle de '+m.nickname+' mis à jour.');}
  catch(e){select.disabled=false;select.value=m.role;notify('Changement de rôle impossible : '+e.message,true);}
 });
 document.querySelectorAll('[data-kick]').forEach(b=>b.onclick=async()=>{const m=state.members.find(x=>x.user_id===b.dataset.kick);if(!confirm(`Retirer ${m.nickname} ? Ses photos et votes seront supprimés définitivement.`))return;try{const paths=state.submissions.filter(s=>s.user_id===m.user_id).map(s=>s.storage_path).filter(Boolean);if(paths.length)await removeMemberPhotos(paths);await removeMember(c.id,m.user_id);await fetchData();render();notify('Joueur retiré');}catch(e){notify('Suppression partielle possible : '+e.message,true);}});
 document.querySelectorAll('[data-section]').forEach(section=>{if(section.dataset.section!==state.tab)section.remove();});
}
function attachSortable(list,attribute,handleSelector,save){
 if(!list||list.querySelectorAll('['+attribute+']').length<2)return;
 let dragging=null,startY=0,moved=false,originOrder=[];
 const rows=()=>[...list.querySelectorAll('['+attribute+']')];
 const ids=()=>rows().map(row=>row.getAttribute(attribute));
 list.addEventListener('pointerdown',event=>{
   const handle=event.target.closest(handleSelector);
   if(!handle)return;
   dragging=handle.closest('['+attribute+']');if(!dragging)return;
   startY=event.clientY;moved=false;originOrder=ids();
   handle.setPointerCapture(event.pointerId);
   dragging.classList.add('dragging');
   event.preventDefault();
 });
 list.addEventListener('pointermove',event=>{
   if(!dragging)return;
   if(Math.abs(event.clientY-startY)>5)moved=true;
   if(!moved)return;
   const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('['+attribute+']');
   if(!target||target===dragging||target.parentElement!==list)return;
   const mid=target.getBoundingClientRect().top+target.offsetHeight/2;
   list.insertBefore(dragging,event.clientY<mid?target:target.nextSibling);
 });
 const done=async()=>{
   if(!dragging)return;
   dragging.classList.remove('dragging');dragging=null;
   const next=ids();if(!moved||next.every((id,i)=>id===originOrder[i]))return;
   list.classList.add('saving-order');
   try{await save(next);await fetchData();render();notify('Nouvel ordre enregistré');}
   catch(error){notify('Ordre non enregistré : '+error.message,true);await refresh();}
   finally{list.classList.remove('saving-order');}
 };
 list.addEventListener('pointerup',done);
 list.addEventListener('pointercancel',()=>{if(dragging){dragging.classList.remove('dragging');dragging=null;render();}});
}
function renderLogin(){
 app.innerHTML=`<div class="authbox"><div class="brand-icon">📷</div><h1>Chasse Photo</h1><p>Connecte-toi avec ton email et ton mot de passe. Ta connexion est conservée sur cet appareil, sauf si tu te déconnectes ou effaces les données du site.</p>
 <form id="login"><label>Email</label><input type="email" name="email" required autocomplete="email"/><label>Mot de passe</label><input type="password" name="password" required minlength="6" autocomplete="current-password"/><button class="primary wide" name="mode" value="login">Se connecter</button><button class="ghost wide" name="mode" value="signup">Créer un compte</button></form>
 <button id="forgotPasswordLink" type="button" class="auth-text-button">Mot de passe oublié ?</button>
 <p class="muted">Selon ta configuration Supabase, une confirmation d'email peut être nécessaire à la première inscription.</p></div>`;
 app.querySelector('#login').onsubmit=async e=>{
  e.preventDefault();if(authRequestBusy)return;
  const f=e.currentTarget,submit=e.submitter;authRequestBusy=true;
  try{const mode=submit?.value||'login';if(mode==='signup'){
   const res=await signUp(f.email.value.trim(),f.password.value);
   if(!res.session)notify('Compte créé : confirme ton email si demandé.');else await openLoggedIn();
  }else{await signIn(f.email.value.trim(),f.password.value);await openLoggedIn();}}
  catch(err){notify(err.message,true);}finally{authRequestBusy=false;}
 };
 app.querySelector('#forgotPasswordLink').onclick=()=>renderForgotPassword();
}
function renderForgotPassword(){
 app.innerHTML=`<div class="authbox"><div class="brand-icon">🔑</div><h1>Mot de passe oublié</h1><p>Indique l’adresse email de ton compte. Si elle est enregistrée, tu recevras un lien pour choisir un nouveau mot de passe.</p>
 <form id="forgotPassword"><label>Email du compte</label><input type="email" name="email" required autocomplete="email"/><button class="primary wide" type="submit">Envoyer le lien</button></form><button class="auth-text-button" id="backToLogin" type="button">Retour à la connexion</button></div>`;
 app.querySelector('#backToLogin').onclick=renderLogin;
 app.querySelector('#forgotPassword').onsubmit=async e=>{
  e.preventDefault();if(authRequestBusy)return;
  const form=e.currentTarget,button=form.querySelector('button[type="submit"]');authRequestBusy=true;button.disabled=true;
  try{
   await requestPasswordReset(form.email.value.trim());
   app.innerHTML=`<div class="authbox"><div class="brand-icon">✉️</div><h1>Vérifie tes emails</h1><p>Si un compte correspond à cette adresse, un lien de réinitialisation va arriver. Vérifie aussi les spams.</p><p class="muted">Le lien ouvre ChassePhoto pour choisir un nouveau mot de passe.</p><button id="backToLogin" class="ghost wide" type="button">Retour à la connexion</button></div>`;
   app.querySelector('#backToLogin').onclick=renderLogin;
  }catch(err){notify('Envoi impossible : '+err.message,true);button.disabled=false;}
  finally{authRequestBusy=false;}
 };
}
function renderPasswordRecovery(){
 const hasSession=Boolean(state.session);
 app.innerHTML=`<div class="authbox"><div class="brand-icon">🔐</div><h1>Définir un nouveau mot de passe</h1>
 ${hasSession?`<p>Choisis un nouveau mot de passe pour ton compte ChassePhoto.</p><form id="newPassword"><label>Nouveau mot de passe</label><input name="password" type="password" autocomplete="new-password" minlength="8" required/><label>Confirmer le mot de passe</label><input name="confirm" type="password" autocomplete="new-password" minlength="8" required/><button type="submit" class="primary wide">Enregistrer le mot de passe</button></form>`:`<p>Le lien de récupération est en cours de vérification ou a expiré. Si l'écran ne change pas, demande un nouveau lien.</p><button id="restartRecovery" class="ghost wide" type="button">Demander un nouveau lien</button>`}
 </div>`;
 if(!hasSession){app.querySelector('#restartRecovery').onclick=()=>{endPasswordRecovery();renderForgotPassword();};return;}
 app.querySelector('#newPassword').onsubmit=async e=>{
  e.preventDefault();if(authRequestBusy)return;
  const f=e.currentTarget,password=f.elements.namedItem('password').value,confirm=f.elements.namedItem('confirm').value;
  if(password!==confirm){notify('Les deux mots de passe ne correspondent pas.',true);return;}
  authRequestBusy=true;const button=f.querySelector('button[type="submit"]');button.disabled=true;
  try{await updatePassword(password);endPasswordRecovery();await openLoggedIn();notify('Mot de passe mis à jour. Tu es connecté !');}
  catch(err){notify('Impossible de modifier le mot de passe : '+err.message,true);button.disabled=false;}
  finally{authRequestBusy=false;}
 };
}
function endPasswordRecovery(){
 passwordRecovery=false;
 const url=new URL(location.href);url.searchParams.delete('reset-password');url.hash='';
 history.replaceState(null,'',url.pathname+url.search);
}
async function openLoggedIn(){stopLiveSync();state.session=await getSession();state.userId=state.session?.user?.id;await getAllContests();state.contest=null;state.tab='rank';render();}
function renderLobby(){app.innerHTML=`<div class="authbox lobby"><div class="brand-icon">📷</div><button type="button" class="ghost" id="lobbyAccount">◉ Mon compte</button><h1>Mes parties</h1><p>Rejoins une partie existante ou crée ton propre concours photo.</p><div class="contests">${state.contests.map(c=>`<button data-open="${c.id}" class="contest-option">${esc(c.name)} · ${esc(c.status)}</button>`).join('')||'<p class="muted">Tu ne participes encore à aucune partie.</p>'}</div>
 <h2>Rejoindre une partie</h2><form id="join"><label>Code de partie</label><input name="code" required maxlength="10" placeholder="Ex : A1B2C3D4E5"/><label>Mot de passe (facultatif)</label><input name="password" type="password"/><label>Ton pseudo</label><input name="nickname" required minlength="2" maxlength="30"/><button class="primary wide">Rejoindre</button></form>
 <h2>Créer une partie</h2><form id="create"><label>Nom du concours</label><input name="name" required minlength="3" maxlength="80" placeholder="Nouvel An 2027"/><label>Ton pseudo</label><input name="nickname" required minlength="2" maxlength="30"/><label>Mot de passe d'invitation (facultatif, 6 caractères minimum)</label><input name="password" type="password"/><button class="primary wide">Créer et devenir administrateur</button></form><button id="logoutLobby" class="ghost wide">Se déconnecter</button></div>`;
 app.querySelectorAll('[data-open]').forEach(b=>b.onclick=async()=>{try{state.contest=state.contests.find(c=>c.id===b.dataset.open);await fetchData();state.tab='rank';state.category='all';render();}catch(e){notify(e.message,true);}});
 app.querySelector('#join').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;try{const id=await joinByCode(f.code.value,f.password.value,f.nickname.value);await getAllContests();state.contest=state.contests.find(c=>c.id===id);if(!state.contest)throw Error('Partie jointe mais non visible : actualise.');await fetchData();render();}catch(e){notify(e.message,true);}};
 app.querySelector('#create').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;try{const created=await createContest(f.elements.namedItem('name').value,f.nickname.value,f.password.value);await getAllContests();state.contest=state.contests.find(c=>c.id===created.id);if(!state.contest)throw Error('Partie créée mais non visible : actualise.');await fetchData();state.tab='admin';state.category='all';render();notify('Partie créée ! Ouvre-la aux joueurs quand elle sera prête.');}catch(e){notify(e.message,true);}};
 app.querySelector('#lobbyAccount').onclick=openAccount;
 app.querySelector('#logoutLobby').onclick=async()=>{stopLiveSync();await signOut();state.session=null;render();};
}
// Synchronisation automatique : notifications Realtime + relecture de secours.
// La relecture est importante : suivant les politiques RLS, un joueur ne reçoit pas
// nécessairement l'événement UPDATE qui retire une photo de la galerie.
let liveChannel=null;
let liveContestId=null;
let liveTimer=null;
let liveDebounce=null;
let liveLoading=false;
let liveAgain=false;
let liveQueuedRender=false;
const LIVE_POLL_MS=15000;
const trackedKeys=['categories','subjects','members','submissions','votes'];
function stopLiveSync(){
 if(liveTimer!==null){clearInterval(liveTimer);liveTimer=null;}
 if(liveDebounce!==null){clearTimeout(liveDebounce);liveDebounce=null;}
 if(liveChannel&&db){db.removeChannel(liveChannel);liveChannel=null;}
 liveContestId=null;liveAgain=false;liveQueuedRender=false;
}
function startLiveSync(){
 if(state.demo||!state.session||!state.contest||!db)return;
 const id=state.contest.id;
 if(liveContestId===id)return;
 stopLiveSync();liveContestId=id;
 // Ne pas faire confiance au payload de notification : les requêtes habituelles
 // restent la source de vérité, avec RLS et calcul des points habituels.
 liveChannel=db.channel('chassephoto-live-'+id)
  .on('postgres_changes',{event:'*',schema:'public',table:'submissions',filter:'contest_id=eq.'+id},scheduleLiveSync)
  .on('postgres_changes',{event:'*',schema:'public',table:'votes',filter:'contest_id=eq.'+id},scheduleLiveSync)
  .subscribe();
 liveTimer=setInterval(()=>{
  if(!document.hidden)scheduleLiveSync();
 },LIVE_POLL_MS);
}
function scheduleLiveSync(){
 if(!state.contest||!state.session||state.demo)return;
 if(liveDebounce!==null)clearTimeout(liveDebounce);
 liveDebounce=setTimeout(()=>{liveDebounce=null;syncLiveData();},300);
}
function mayInterruptEditing(){
 if(state.busy||state.detail)return false;
 const el=document.activeElement;
 // Ne pas détruire un brouillon ou une saisie en cours.
 if(el&&app.contains(el)&&['INPUT','TEXTAREA','SELECT'].includes(el.tagName))return false;
 if(app.querySelector('.subject-inline-editor, .category-inline-rename, .dragging'))return false;
 return true;
}
function renderLiveIfPossible(){
 if(!liveQueuedRender)return;
 if(!mayInterruptEditing())return;
 liveQueuedRender=false;
 const y=window.scrollY;
 render();
 window.scrollTo(0,y);
}
async function syncLiveData(){
 const id=liveContestId;
 if(!id||!state.contest||state.contest.id!==id||!state.session)return;
 if(liveLoading){liveAgain=true;return;}
 if(state.busy){liveAgain=true;return;}
 liveLoading=true;
 try{
  const [data,contests]=await Promise.all([loadContest(id),loadContests()]);
  if(!state.contest||state.contest.id!==id||!state.session)return;
  const latestContest=contests.find(c=>c.id===id);
  const changed=trackedKeys.some(key=>JSON.stringify(state[key])!==JSON.stringify(data[key])) || JSON.stringify(state.contest)!==JSON.stringify(latestContest);
  if(changed){
   Object.assign(state,data);
   state.contests=contests;
   if(latestContest)state.contest=latestContest;
   liveQueuedRender=true;
   renderLiveIfPossible();
  }
 }catch(error){
  // Panne réseau momentanée : le prochain événement ou polling réessaiera.
  console.warn('Synchronisation ChassePhoto :',error);
 }finally{
  liveLoading=false;
  if(liveAgain){liveAgain=false;scheduleLiveSync();}
 }
}
// Quand une saisie est terminée, afficher les changements reçus en attendant.
document.addEventListener('focusout',()=>{if(liveQueuedRender)setTimeout(renderLiveIfPossible,0);});
document.addEventListener('pointerup',()=>{if(liveQueuedRender)setTimeout(renderLiveIfPossible,0);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleLiveSync();});
window.addEventListener('focus',scheduleLiveSync);
async function getAllContests(){state.contests=await loadContests();}
async function fetchData(){
 if(state.demo)return;
 const id=state.contest.id;
 const data=await loadContest(id);
 if(state.contest?.id!==id)return;
 Object.assign(state,data);
 const updated=state.contests.find(c=>c.id===id);
 if(updated)state.contest=updated;
 startLiveSync();
}
async function refresh(){if(state.demo){notify('Mode démo : rien à synchroniser.');return;}try{await fetchData();render();notify('Données actualisées.');}catch(e){notify(e.message,true);}}
async function start(){
 if(configured){
  // S'abonner avant getSession : Supabase peut signaler PASSWORD_RECOVERY pendant l'initialisation.
  db.auth.onAuthStateChange((event,session)=>{
   if(event==='PASSWORD_RECOVERY')passwordRecovery=true;
   // Laisser le SDK finir ses opérations internes avant de redessiner l'interface.
   queueMicrotask(()=>{
    const previous=state.session?.user?.id;
    state.session=session;
    state.userId=session?.user?.id||null;
    if(!session){stopLiveSync();state.contest=null;state.contests=[];}
    if(passwordRecovery || (!session&&previous))render();
   });
  });
  try{
   state.session=await getSession();state.userId=state.session?.user?.id||null;
   if(state.session&&!passwordRecovery){await getAllContests();state.contest=null;}
  }catch(e){notify('Initialisation impossible : '+e.message,true);state.contest=null;}
 }
 render();
}
start();

// Bouton œil accessible sur tous les formulaires de mot de passe (connexion, récupération et invitations).
// Les formulaires sont recréés fréquemment ; l'observateur applique le bouton aux nouveaux champs.
function enhancePasswordInputs(root=document){
 root.querySelectorAll('input[type="password"]:not([data-eye-ready])').forEach(input=>{
  input.dataset.eyeReady='1';
  const wrapper=document.createElement('span');wrapper.className='password-eye-field';
  input.parentNode.insertBefore(wrapper,input);wrapper.appendChild(input);
  const eye=document.createElement('button');eye.type='button';eye.className='password-eye-toggle';
  eye.setAttribute('aria-label','Afficher le mot de passe');eye.setAttribute('aria-pressed','false');
  eye.textContent='👁';eye.title='Afficher le mot de passe';wrapper.appendChild(eye);
  eye.onclick=()=>{
   const visible=input.type==='password';input.type=visible?'text':'password';
   eye.setAttribute('aria-label',visible?'Masquer le mot de passe':'Afficher le mot de passe');
   eye.setAttribute('aria-pressed',String(visible));eye.title=eye.getAttribute('aria-label');
   eye.textContent=visible?'🙈':'👁';
  };
 });
}
const eyeObserver=new MutationObserver(()=>enhancePasswordInputs(app));
eyeObserver.observe(app,{childList:true,subtree:true});
enhancePasswordInputs(app);
