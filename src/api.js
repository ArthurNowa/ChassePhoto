import { config } from './config.js';
const url=config.supabaseUrl?.trim();
const key=config.supabaseAnonKey?.trim();
export const configured=Boolean(url && key);
// Le CDN n'est chargé qu'en mode connecté : la démo fonctionne sans réseau externe.
const supabaseModule=configured ? await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm') : null;
export const db=configured?supabaseModule.createClient(url,key,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}}):null;
const unwrap=({data,error})=>{if(error)throw error;return data;};
export async function getSession(){return (await db.auth.getSession()).data.session;}
export async function signIn(email){return unwrap(await db.auth.signInWithOtp({email,options:{emailRedirectTo:window.location.origin+window.location.pathname}}));}
export async function signOut(){return unwrap(await db.auth.signOut());}
export async function joinContest(contestId,code,nickname){return unwrap(await db.rpc('join_contest',{p_contest_id:contestId,p_code:code,p_nickname:nickname}));}
export async function loadContests(){return unwrap(await db.from('contests').select('id,name,status,starts_at,ends_at').order('created_at',{ascending:false}));}
export async function loadContest(contestId){
  const [subjects,members,submissions,votes]=await Promise.all([
    db.from('subjects').select('id,contest_id,category,title,points,description,sort_order').eq('contest_id',contestId).order('sort_order'),
    db.from('memberships').select('user_id,nickname').eq('contest_id',contestId),
    db.from('submissions').select('id,contest_id,subject_id,user_id,storage_path,status,created_at').eq('contest_id',contestId).order('created_at',{ascending:false}),
    db.from('votes').select('id,contest_id,subject_id,submission_id,voter_id').eq('contest_id',contestId)
  ]);
  return {subjects:unwrap(subjects),members:unwrap(members),submissions:unwrap(submissions),votes:unwrap(votes)};
}
export async function uploadPhoto({contestId,subjectId,userId,file}){
  const optimized=await resizeImage(file);
  const path=`${contestId}/${userId}/${crypto.randomUUID()}.webp`;
  unwrap(await db.storage.from('contest-photos').upload(path,optimized,{contentType:'image/webp',upsert:false}));
  try {return unwrap(await db.from('submissions').insert({contest_id:contestId,subject_id:subjectId,user_id:userId,storage_path:path}).select('id').single());}
  catch(e){await db.storage.from('contest-photos').remove([path]).catch(()=>{});throw e;}
}
export async function votePhoto({contestId,subjectId,submissionId,userId}){
  // Unique (contest_id, subject_id, voter_id) => change le vote plutôt que le dupliquer.
  return unwrap(await db.from('votes').upsert({contest_id:contestId,subject_id:subjectId,submission_id:submissionId,voter_id:userId},{onConflict:'contest_id,subject_id,voter_id'}));
}
export async function removeVote({contestId,subjectId,userId}){return unwrap(await db.from('votes').delete().eq('contest_id',contestId).eq('subject_id',subjectId).eq('voter_id',userId));}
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
