import { emptyAnswers, PHOTO_ROLES, INTENTS, TONES, THEMES, validateStep, suggestedQuestion } from './contract.js';
export class FormError extends Error {
  constructor(status, code, message, fields = []) { super(message); this.status=status;this.code=code;this.fields=fields; }
}
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const ASSET_ID = /^asset-[a-f0-9]{32}$/;
function object(value, keys, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k=>!keys.includes(k))) throw new FormError(400,'invalid_answers','Format bahan tidak valid.',[path]);
}
export function validateIntake(raw, final = false) {
  const a=emptyAnswers();
  object(raw,[...Object.keys(a),'photos'],'answers');
  if(raw.version!==1)throw new FormError(400,'invalid_version','Versi form tidak didukung.');
  const choices={interfaceLocale:['id','en'],contentLanguage:['id','en','id-en'],intent:INTENTS,letterMode:['assist','own'],tone:TONES,theme:THEMES};
  for(const[k,options]of Object.entries(choices)){if(!options.includes(raw[k]))throw new FormError(400,'invalid_answers','Pilihan form tidak valid.',[k]);a[k]=raw[k];}
  const groups={people:{sender:120,recipient:120,nickname:120,relationship:40,whatsapp:60},story:{beginning:12000,ownText:60000,brief:60000},music:{title:200,artist:200},ending:{question:2000,yes:100,no:100,yesBody:12000,noBody:12000}};
  for(const[group,fields]of Object.entries(groups)){
    const extra=group==='story'?['reasons','allowPolish']:group==='music'?['assetId']:[];
    object(raw[group],[...Object.keys(fields),...extra],group);
    for(const[k,max]of Object.entries(fields)){
      if(typeof raw[group][k]!=='string'||raw[group][k].length>max)throw new FormError(400,'invalid_answers','Isi terlalu panjang atau formatnya tidak valid.',[group+'.'+k]);
      a[group][k]=raw[group][k];
    }
  }
  if(!['new','friends','getting-close','partners','other'].includes(a.people.relationship))throw new FormError(400,'invalid_answers','Pilihan hubungan tidak valid.',['people.relationship']);
  if(!Array.isArray(raw.story.reasons)||raw.story.reasons.length!==3||raw.story.reasons.some(x=>typeof x!=='string'||x.length>2000))throw new FormError(400,'invalid_answers','Isi alasan tidak valid.',['story.reasons']);
  a.story.reasons=[...raw.story.reasons];
  if(typeof raw.story.allowPolish!=='boolean'||typeof raw.reusePhoto!=='boolean')throw new FormError(400,'invalid_answers','Pilihan form tidak valid.');
  a.story.allowPolish=raw.story.allowPolish;a.reusePhoto=raw.reusePhoto;
  for(const[k,max]of Object.entries({deadline:16,notes:12000})){
    if(typeof raw[k]!=='string'||raw[k].length>max)throw new FormError(400,'invalid_answers','Isi form tidak valid.',[k]);a[k]=raw[k];
  }
  if(a.deadline){const d=Date.parse(a.deadline+'+07:00');if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(a.deadline)||!Number.isFinite(d)||new Date(d+7*3600000).toISOString().slice(0,16)!==a.deadline)throw new FormError(400,'invalid_deadline','Tanggal atau jam tidak valid.',['deadline']);}
  a.photos={puzzle:null,cover:null,memory:null,reasons:null};
  if(raw.photos!==undefined){object(raw.photos,PHOTO_ROLES,'photos');for(const role of PHOTO_ROLES){const id=raw.photos[role];if(id!==null&&!ASSET_ID.test(id||''))throw new FormError(400,'invalid_media','Pilihan foto tidak valid.',['photos.'+role]);a.photos[role]=id;}}
  const song=raw.music.assetId??null;if(song!==null&&!ASSET_ID.test(song))throw new FormError(400,'invalid_media','Pilihan MP3 tidak valid.',['music.assetId']);a.music.assetId=song;
  if(a.reusePhoto&&PHOTO_ROLES.some(r=>a.photos[r]!==a.photos.puzzle))throw new FormError(400,'invalid_media','Pilihan pakai foto yang sama tidak konsisten.',['photos']);
  if(final){const errors=[1,2,4].flatMap(s=>validateStep(a,s));if(errors.length)throw new FormError(400,'incomplete_answers','Lengkapi bagian wajib sebelum mengirim.',errors);}
  return a;
}
export function prepareIntake(a, assets) {
  const get=id=>id?assets.get(id):null;
  const warnings=[];if(a.letterMode==='assist')warnings.push('letter_needs_writing');if(a.story.reasons.filter(x=>x.trim()).length<3)warnings.push('reasons_need_review');
  const projectFields={sender:a.people.sender,recipient:a.people.recipient,locale:a.contentLanguage==='en'?'en':'id',theme:a.theme,puzzle:{photo:get(a.photos.puzzle)?.url||''},cover:{photo:get(a.photos.cover)?.url||''},memory:{photo:get(a.photos.memory)?.url||'',body:a.story.beginning},reasons:{photo:get(a.photos.reasons)?.url||'',items:[...a.story.reasons]},question:{title:a.ending.question||suggestedQuestion(a.intent,a.contentLanguage==='en'),yes:a.ending.yes||(a.contentLanguage==='en'?'Yes, let’s try!':'Iya, mau!'),no:a.ending.no||(a.contentLanguage==='en'?'Not yet':'Belum dulu')}};
  if(a.letterMode==='own')projectFields.letter={body:a.story.ownText};
  for(const k of ['yes','no','yesBody','noBody'])if(a.ending[k])projectFields.question[k]=a.ending[k];
  const song=get(a.music.assetId);if(song)projectFields.music={url:song.url,title:a.music.title,artist:a.music.artist,coverUrl:'',source:'upload'};
  return{version:1,projectFields,warnings,productionNotes:{contentLanguage:a.contentLanguage,tone:a.tone,nickname:a.people.nickname,brief:a.story.brief,allowPolish:a.story.allowPolish,deadline:a.deadline,notes:a.notes}};
}
