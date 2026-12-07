const ids = ['faune','fun','souvenirs'];
const entries = {
  faune:[['Rougegorge familier',2],['Mésange',2],['Écureuil roux',3],['Héron cendré',2],['Canard colvert',1],['Geai des chênes',3],['Foulque macroule',2]],
  fun:[['Paréidolie',2],['Lunettes embuées',1],['Canard en plastique',1],['Meme personnalisé',2],['Pull de Noël moche',2],['Selfie avec une peluche',1]],
  souvenirs:[['Coucher de soleil',2],['Maison décorée',1],['Selfie stylé',1],['Photo prise dans un reflet',2],['Repas de groupe',1],['Illuminations nocturnes',2]]
};
export const demoContest={id:'demo',name:'Nouvel An · Édition démo',status:'open'};
export const demoSubjects=ids.flatMap(c=>entries[c].map(([title,points],i)=>({id:`${c}-${i}`,category:c,title,points,description:'Sujet de démonstration — remplace cette liste par le CSV du concours.'})));
export const demoMembers=[{user_id:'me',nickname:'Moi'},{user_id:'ami',nickname:'Ami·e'}];
export const demoSubmissions=[{id:'sample1',subject_id:'faune-0',user_id:'ami',status:'accepted',created_at:new Date().toISOString(),image_url:null}];
