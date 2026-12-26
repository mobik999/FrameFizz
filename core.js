(()=>{
'use strict';
// мост в общее пространство FF (ff.js): глобальных объявлений в файле нет
globalThis.FF=globalThis.FF||{};
for(const [k,g,s] of [
  ['plus',()=>plus],
  ['kinds',()=>kinds],
  ['isLink',()=>isLink],
  ['matches',()=>matches],
  ['normalize',()=>normalize],
  ['estimate',()=>estimate],
  ['defaults',()=>defaults],
  ['textVideo',()=>textVideo],
  ['modelList',()=>modelList],
  ['DRAFT_VERSION',()=>DRAFT_VERSION],
  ['loadDraft',()=>loadDraft],
  ['loadMode',()=>loadMode],
  ['storedDraft',()=>storedDraft],
])Object.defineProperty(globalThis.FF,k,{get:g,set:s,enumerable:true,configurable:true});
// Чистое ядро: каталог моделей, цены, черновик. Ни DOM, ни сети, ни FF.* — тестируется в Node.
const plus='https://plusvibeapi.ru';
const kinds={video:'видео',image:'изображение',audio:'аудио',music:'музыка','3d':'3D'};
const isLink=k=>/_urls?$|^imageUrls$/.test(k);
function matches(when,values){
 return Object.entries(when||{}).every(([k,allowed])=>[allowed].flat().some(v=>String(v)===String(values[k])));
}
function normalize(data){
 if(!Array.isArray(data?.models))throw Error('Нет медиакаталога');
 const result=[];
 for(const m of data.models){
  if(!m?.model||!Object.hasOwn(kinds,m.kind)||!Array.isArray(m.params))continue;
  const params=Object.create(null),fields=Object.create(null);
  for(const p of m.params){
   if(!p||!/^\w+$/.test(p.key)||['__proto__','prototype','constructor'].includes(p.key))continue;
   const choices=p.type==='bool'?['true','false']:Array.isArray(p.options)?p.options:[];
   params[p.key]=p;
   fields[p.key]=choices.map((v,i)=>[String(v),String(p.optionLabels?.[i]??(p.type==='bool'?(String(v)==='true'?'Да':'Нет'):v)),String(v)===String(p.default)]);
  }
  const id=m.variants?.[0]?.addressAs||m.model;
  result.push({id,label:m.label||id,type:kinds[m.kind],fields,params,unit:m.unit,price:m.priceUnavailable||data.pricesArePlaceholder?null:m.fromRub,tiers:data.pricesArePlaceholder?[]:m.tiers,disabled:!!(m.displayOnly||m.generationAvailable===false||(m.kind==='video'&&data.videoDisabled)),reason:m.unavailableReason});
 }
 if(!result.length)throw Error('Не удалось прочитать модели. Проверьте формат каталога.');
 return result;
}
function estimate(m,values){
 if(!m||m.disabled)return null;
 const tier=m.tiers?.find(t=>t.when&&matches(t.when,values));
 const price=Number(tier?.priceRub??m.price);
 if(!(price>0&&Number.isFinite(price)))return null;
 let n=1;
 if(m.unit==='за секунду'&&tier?.when.duration==null)n=Number(values.duration);
 else if(m.unit==='за изображение')n=Number(values.num_images||1);
 else if(!['за секунду','за ролик','за файл','за трек','за апскейл','за модель'].includes(m.unit))return null;
 return n>0&&Number.isFinite(n*price)?{rub:Math.round(n*price*100)/100,matched:!!tier}:null;
}
function defaults(m,i){
 const values={};
 for(const [k,a] of Object.entries(m.fields)){
  const v=a.find(x=>x[2])?.[0]??m.params?.[k]?.default??a[0]?.[0];
  if(v!==undefined)values[k]=String(v);
 }
 const choices=[['text-to-video','TEXT_2_VIDEO'],['image-to-video','first-frame-to-video'],['video-edit','edit','video'],['reference-to-video','image-to-video'],['transition','first-last-frame-to-video'],['text-to-image'],['image-to-image']][i]||[];
 for(const k of ['input','generationType','mode','video_input']){
  const val=(k==='video_input'?[i===3||i===2?'with-video':'without-video']:choices).find(v=>m.fields[k]?.some(x=>x[0]===v));
  if(val)values[k]=val;
 }
 if(m.id==='pixverse-v6:pixel'&&i===0)Object.assign(values,{duration:'5',quality:'720p',multi_clip:'false',audio:'false',aspect_ratio:'9:16'});
 return values;
}
function textVideo(m){return ['mode','input','generationType'].some(k=>m.fields[k]?.some(([v])=>['text-to-video','TEXT_2_VIDEO'].includes(v)))}
function modelList(data){
 if(!Array.isArray(data?.data))throw Error('Сервис не вернул список моделей');
 return [...new Set(data.data.map(x=>x?.id).filter(x=>typeof x==='string'&&x.trim()))];
}
const DRAFT_VERSION=1;
function loadDraft(raw){
 const empty={v:DRAFT_VERSION,models:{},texts:{},opts:{}};
 let saved;try{saved=JSON.parse(raw||'null')}catch{return empty}
 if(!saved||typeof saved!=='object'||Array.isArray(saved))return empty;
 const draft={v:DRAFT_VERSION,models:{},texts:{},opts:{}};
 for(const k of ['models','texts','opts']){const v=saved[k];if(v&&typeof v==='object'&&!Array.isArray(v))draft[k]=v}
 if(Array.isArray(saved.stars))draft.stars=saved.stars;
 if(typeof saved.reel==='string')draft.reel=saved.reel;
 if(saved.mode!==undefined)draft.mode=saved.mode;
 return draft;
}
function loadMode(value,count){const n=Number(value);return Number.isInteger(n)&&n>=0&&n<count?n:0}
function storedDraft(){
 try{return typeof localStorage==='undefined'?null:localStorage.getItem('frame1')}catch{return null}
}
if(typeof module!=='undefined')module.exports={plus,kinds,isLink,matches,normalize,estimate,defaults,textVideo,modelList,loadDraft,loadMode,storedDraft,DRAFT_VERSION};
})();
