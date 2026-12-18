import { config } from './config.js';
const url=config.supabaseUrl?.trim();
const key=config.supabaseAnonKey?.trim();
export const configured=Boolean(url && key);
// Le CDN n'est chargé qu'en mode connecté : la démo fonctionne sans réseau externe.
const supabaseModule=configured ? await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm') : null;
export const db=configured?supabaseModule.createClient(url,key,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}}):null;
const unwrap=({data,error})=>{if(error)throw error;return data;};
export async function getSession(){return (await db.auth.getSession()).data.session;}
export async function signIn(email,password){return unwrap(await db.auth.signInWithPassword({email,password}));}
export async function signUp(email,password){return unwrap(await db.auth.signUp({email,password}));}
export async function signOut(){return unwrap(await db.auth.signOut());}
// URL absolue de GitHub Pages : le lien de récupération ne doit jamais renvoyer vers localhost.
export async function requestPasswordReset(email){
  const redirect=new URL(window.location.pathname,window.location.origin);
  redirect.searchParams.set('reset-password','1');
  return unwrap(await db.auth.resetPasswordForEmail(email,{redirectTo:redirect.toString()}));
}
export async function updatePassword(password){
  return unwrap(await db.auth.updateUser({password}));
}
export async function joinContest(contestId,code,nickname){return unwrap(await db.rpc('join_contest',{p_contest_id:contestId,p_code:code,p_nickname:nickname}));}
export async function loadContests(){return unwrap(await db.from('contests').select('id,name,status,starts_at,ends_at,join_code,score_colors,vote_limit_per_subject,vote_bonus_points,vote_tie_bonus_points').order('created_at',{ascending:false}));}
export async function createContest(name,nickname,password){return unwrap(await db.rpc('create_contest',{p_name:name,p_nickname:nickname,p_password:password}));}
export async function joinByCode(code,password,nickname){return unwrap(await db.rpc('join_contest_by_code',{p_join_code:code,p_password:password,p_nickname:nickname}));}
export async function saveContest(id,changes){return unwrap(await db.from('contests').update(changes).eq('id',id).select('id,name,status,join_code,score_colors,vote_limit_per_subject,vote_bonus_points,vote_tie_bonus_points').single());}
export async function createCategory(item){return unwrap(await db.from('categories').insert(item).select().single());}
export async function updateCategory(contestId,slug,changes){return unwrap(await db.from('categories').update(changes).eq('contest_id',contestId).eq('slug',slug).select().single());}
export async function deleteCategory(contestId,slug){return unwrap(await db.from('categories').delete().eq('contest_id',contestId).eq('slug',slug));}
export async function reorderCategories(contestId,slugs){
  return unwrap(await db.rpc('reorder_contest_categories',{p_contest_id:contestId,p_slugs:slugs}));
}
export async function reorderSubjects(contestId,category,ids){
  return unwrap(await db.rpc('reorder_category_subjects',{p_contest_id:contestId,p_category:category,p_ids:ids}));
}
export async function importSubjects(subjects){return unwrap(await db.from('subjects').insert(subjects).select());}
export async function createSubject(subject){return unwrap(await db.from('subjects').insert(subject).select().single());}
export async function updateSubject(id,changes){return unwrap(await db.from('subjects').update(changes).eq('id',id).select().single());}
export async function deleteSubject(id){return unwrap(await db.from('subjects').delete().eq('id',id));}
// Un seul RPC sécurisé pour le montant individuel et le gagnant choisi par l’admin.
export async function setSubjectBonus(contestId,subjectId,points,winnerUserId){
  return unwrap(await db.rpc('admin_set_subject_bonus',{p_contest_id:contestId,p_subject_id:subjectId,p_bonus_points:points,p_winner_user_id:winnerUserId}));
}

export async function changeMemberRole(contestId,userId,role){return unwrap(await db.rpc('admin_set_member_role',{p_contest_id:contestId,p_user_id:userId,p_role:role}));}
export async function removeMember(contestId,userId){return unwrap(await db.rpc('admin_remove_member',{p_contest_id:contestId,p_user_id:userId}));}
export async function setContestPassword(contestId,password){return unwrap(await db.rpc('admin_set_password',{p_contest_id:contestId,p_password:password}));}
export async function rotateContestCode(contestId){return unwrap(await db.rpc('admin_rotate_code',{p_contest_id:contestId}));}
export async function removeMemberPhotos(paths){if(!paths.length)return;return unwrap(await db.storage.from('contest-photos').remove(paths));}

export async function loadContest(contestId){
  const [categories,subjects,members,submissions,votes]=await Promise.all([
     db.from('categories').select('contest_id,slug,name,emoji,sort_order').eq('contest_id',contestId).order('sort_order').order('name'),
    db.from('subjects').select('id,contest_id,category,title,points,description,sort_order,bonus_override_points,bonus_winner_user_id').eq('contest_id',contestId).order('sort_order'),
    db.from('memberships').select('user_id,nickname,role').eq('contest_id',contestId),
    db.from('submissions').select('id,contest_id,subject_id,user_id,storage_path,status,created_at').eq('contest_id',contestId).order('created_at',{ascending:false}),
    db.from('votes').select('id,contest_id,subject_id,submission_id,voter_id').eq('contest_id',contestId)
  ]);
  return {categories:unwrap(categories),subjects:unwrap(subjects),members:unwrap(members),submissions:unwrap(submissions),votes:unwrap(votes)};
}
export async function uploadPhoto({contestId,subjectId,userId,file}){
  const optimized=await resizeImage(file);
  const path=`${contestId}/${userId}/${crypto.randomUUID()}.webp`;
  const storageResult=await db.storage.from('contest-photos').upload(path,optimized,{contentType:'image/webp',upsert:false});
  if(storageResult.error){
    const denied=/row.level security|permission denied|unauthorized|403/i.test(storageResult.error.message||'');
    throw new Error(denied
      ? 'Stockage Supabase : envoi refusé. Vérifie que la partie est ouverte, que tu en es membre et que la politique photos_insert autorise ce chemin. Détail : '+storageResult.error.message
      : 'Stockage Supabase : '+storageResult.error.message);
  }
  try {return unwrap(await db.from('submissions').insert({contest_id:contestId,subject_id:subjectId,user_id:userId,storage_path:path}).select('id').single());}
  catch(e){
    const {error:cleanupError}=await db.storage.from('contest-photos').remove([path]);
    if(cleanupError)console.warn('Photo orpheline non supprimée',cleanupError);
    throw new Error('Enregistrement en base (submissions) refusé : '+e.message+'. Vérifie la politique submissions_insert et le statut de la partie.');
  }
}
export async function votePhoto({contestId,subjectId,submissionId,userId}){
  return unwrap(await db.from('votes').insert({contest_id:contestId,subject_id:subjectId,submission_id:submissionId,voter_id:userId}));
}
export async function removeVote({contestId,subjectId,submissionId,userId}){return unwrap(await db.from('votes').delete().eq('contest_id',contestId).eq('subject_id',subjectId).eq('submission_id',submissionId).eq('voter_id',userId));}
export async function signedPhoto(path){const {data,error}=await db.storage.from('contest-photos').createSignedUrl(path,3600);if(error)throw error;return data.signedUrl;}
export async function removeSubmission(item){
  // Suppression en base d'abord ; la photo reste dans le stockage si l'utilisateur ferme la page au milieu.
  unwrap(await db.from('submissions').delete().eq('id',item.id));
  await db.storage.from('contest-photos').remove([item.storage_path]);
}
async function resizeImage(file){
  if(!file.type.startsWith('image/'))throw Error('Choisis une image.');
  if(file.size>20*1024*1024)throw Error('Image de plus de 20 Mo : trop volumineuse.');
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  try {
    const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.82));
    if(!blob)throw Error('Compression impossible.');
    return blob;
  }finally{bitmap.close();}
}

// Vérification de photo via RPC SECURITY DEFINER, réservée aux admins de la partie.
export async function reviewSubmission(contestId,submissionId,status){
  return unwrap(await db.rpc('admin_review_submission',{p_contest_id:contestId,p_submission_id:submissionId,p_status:status}));
}

// Informations du compte (l'email peut nécessiter une confirmation Supabase).
export async function updateAccountEmail(email){return unwrap(await db.auth.updateUser({email}));}
// Change le pseudo dans toutes les parties du joueur via une fonction sécurisée.
export async function updateAccountNickname(nickname){return unwrap(await db.rpc('set_my_nickname',{p_nickname:nickname}));}
