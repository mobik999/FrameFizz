(()=>{
'use strict';
// мост в общее пространство FF (ff.js): глобальных объявлений в файле нет
globalThis.FF=globalThis.FF||{};
for(const [k,g,s] of [['plus',()=>plus],['kinds',()=>kinds],['isLink',()=>isLink],['matches',()=>matches],['normalize',()=>normalize],['estimate',()=>estimate],['defaults',()=>defaults],['textVideo',()=>textVideo],['modelList',()=>modelList],['DRAFT_VERSION',()=>DRAFT_VERSION],['loadDraft',()=>loadDraft],['loadMode',()=>loadMode],['storedDraft',()=>storedDraft],['baseline',()=>baseline,v=>{baseline=v}],['values',()=>values,v=>{values=v}],['textModels',()=>textModels,v=>{textModels=v}],['buildScene',()=>buildScene,v=>{buildScene=v}],['enabled',()=>enabled],['renderModels',()=>renderModels],['priceLabel',()=>priceLabel],['renderFields',()=>renderFields],['task',()=>task],['emptyPreview',()=>emptyPreview],['endpoint',()=>endpoint],['connect',()=>connect],['initProvider',()=>initProvider]])Object.defineProperty(globalThis.FF,k,{get:g,set:s,enumerable:true,configurable:true});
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
if(typeof module!=='undefined')module.exports={normalize,estimate,defaults,textVideo,matches,modelList,loadDraft,loadMode,storedDraft,DRAFT_VERSION,plus};
let baseline,values={},textModels=[],buildScene=null;
function enabled(k){return matches(FF.active?.params?.[k]?.availableWhen,values)}
function renderModels(){
 const [,kind,...rules]=FF.modes[FF.mode],q=FF.$('search').value.trim().toLowerCase();
 const list=FF.catalog.filter(m=>m.type===kind&&`${m.label||''} ${m.id}`.toLowerCase().includes(q)&&
  (FF.mode!==0||textVideo(m))&&rules.every(rule=>rule.split('|').some(k=>Object.hasOwn(m.fields,k))));
 const preferred=FF.mode===0?'pixverse-v6:pixel':FF.mode===3?'seedance-2.0:white':FF.mode===6?'gpt-image-2:white':'';
 const available=list.filter(x=>!x.disabled);
 const choice=available.find(x=>x.id===FF.draft.models[FF.mode])||available.find(x=>x.id===preferred)||available[0];
 FF.$('total').textContent=String(list.length);
 FF.$('model').replaceChildren(...list.map(m=>{const o=new Option((m.label||m.id)+(m.disabled?' · недоступна':''),m.id);o.disabled=!!m.disabled;return o}));
 FF.$('model').value=choice?.id||'';renderFields();
}
function priceLabel(){
 const total=estimate(FF.active,values);
 if(!FF.active)return 'Выберите модель';
 if(!total)return 'Итоговая цена не указана';
 return (total.matched?'Оценка ≈ ':'Базовая цена от ')+total.rub.toLocaleString('ru-RU',{minimumFractionDigits:2})+' ₽';
}
function renderFields(keep=false){
 FF.active=FF.catalog.find(m=>m.id===FF.$('model').value&&!m.disabled);
 FF.$('settings').replaceChildren();FF.$('extras').replaceChildren();FF.$('generate').disabled=!FF.active;
 FF.$('generate').textContent=FF.mode<=4?'Создать видео':FF.mode<=6?'Создать фото':'Создать';
 FF.$('info').textContent=FF.active?.id||'Нет доступных моделей. Измените поиск или режим.';
 FF.$('rate').textContent='';FF.$('source').textContent=FF.key?`Каталог: ${new URL(FF.origin).hostname} · ${FF.catalog.length} медиа. Итоговую цену определяет сервис.`:'Локальный прайс · 29.11.2026. Подключите ключ для обновления.';
 if(!FF.active){FF.$('advanced').open=true;FF.renderRefs();document.dispatchEvent(new Event('studio-settings'));return}
 const prefs=FF.draft.opts[FF.mode+':'+FF.active.id]??={};
 const base=defaults(FF.active,FF.mode);
 if(!keep){values={...base};for(const [k,options] of Object.entries(FF.active.fields))if(options.some(o=>o[0]===prefs[k]))values[k]=prefs[k]}
 const locked=new Set();
 for(const k of ['mode','input','generationType','video_input'])if(FF.mode===0&&['TEXT_2_VIDEO','text-to-video','without-video'].includes(base[k])){values[k]=base[k];locked.add(k)}
 for(let pass=0;pass<3;pass++)for(const [k,a] of Object.entries(FF.active.fields)){
  if(!a.length)continue;
  const choices=a.filter((_,i)=>matches(FF.active.params?.[k].optionAvailability?.[i],values));
  if(!choices.some(x=>x[0]===values[k]))values[k]=choices[0]?.[0]??'';
 }
 for(const [k,a] of Object.entries(FF.active.fields)){
  if(isLink(k)||!enabled(k))continue;
  const p=FF.active.params?.[k],control=FF.el(a.length?'select':'input');control.dataset.key=k;
  if(a.length){
   a.forEach(([v,t],i)=>{if(matches(p?.optionAvailability?.[i],values))control.add(new Option(t,v))});
   control.value=values[k];control.onchange=()=>{
    const id=FF.active.id;values[k]=prefs[k]=control.value;FF.persist();renderFields(true);
    if(id===FF.active?.id){const next=document.querySelector(`[data-key="${k}"]`);(next?.hidden?next.nextElementSibling:next)?.focus({preventScroll:true})}
   };
  }else{
   if(p?.type==='number'){control.type='number';control.step='any';if(p.min!=null)control.min=p.min;if(p.max!=null)control.max=p.max}
   control.placeholder=p?.type==='array'?'Массив JSON':'Не задано';control.value=values[k]??'';
   control.oninput=()=>{values[k]=control.value;FF.$('rate').textContent=priceLabel()};
  }
  if(locked.has(k)){control.hidden=true;FF.$('settings').append(control);continue}
  const sound=FF.active.type==='видео'?FF.soundSwitch(k,control):null;
  if(sound)FF.$('settings').append(control,sound);
  else {
   const primary=['duration','resolution','quality','aspect_ratio','size','tier'].includes(k)||p?.required;
   FF.$(primary?'settings':'extras').append(FF.field(p?.label||FF.names[k]||k,control));
  }
 }
 FF.renderRefs();FF.$('rate').textContent=priceLabel();
 document.dispatchEvent(new Event('studio-settings'));
}
function task(){
 if(!FF.active)throw Error('Выберите модель');
 const opts={};
 for(const input of document.querySelectorAll('[data-ref],[data-key]')){
  const k=input.dataset.ref||input.dataset.key,p=FF.active.params?.[k],v=input.value.trim();
  try{
   if(!v){if(p?.required)throw Error('Заполните поле: '+(p.label||k));continue}
   if(!input.checkValidity())throw Error('Проверьте значение: '+(p?.label||k));
   if(input.dataset.ref){const links=FF.parseLinks(k,v);if(links.length>p?.maxItems||links.length<p?.minItems)throw Error('Проверьте количество ссылок: '+p.label);opts[k]=/urls$/i.test(k)?links:links[0]}
   else if(p?.type==='array'){try{opts[k]=JSON.parse(v)}catch{}if(!Array.isArray(opts[k]))throw Error('Нужен массив JSON: '+p.label)}
   else if(p?.type==='number')opts[k]=Number(v);
   else if(p?.type==='bool'||(!p&&['true','false'].includes(v)))opts[k]=v==='true';
   else opts[k]=!p&&/^-?(0|[1-9]\d*)(\.\d+)?$/.test(v)?Number(v):v;
  }catch(e){const d=input.closest('details');if(d)d.open=true;input.focus();throw e}
 }
 const data={model:FF.active.id,prompt:FF.$('promptText').value.trim(),opts};
 if(buildScene)buildScene(data);return data;
}
function emptyPreview(){
 const area=FF.$('screen');area.replaceChildren();const item=FF.mode===0&&FF.reels.find(x=>x.id===FF.draft.reel);
 if(item){const v=FF.el('video');v.controls=true;v.muted=true;v.loop=true;v.playsInline=true;v.src='clips/'+item.id+'.webm';const badge=FF.el('span','Пример · '+item.title);badge.className='badge';area.append(v,badge);return}
 area.append(FF.mode===0?FF.button('Выбрать видеошаблон',()=>FF.$('templates').click()):FF.mode===5?FF.el('p','Опишите изображение ниже'):FF.button('＋ Выбрать материалы',()=>FF.$('attach').click()));
}
function endpoint(host,path){
 return host===plus&&location.hostname==='127.0.0.1'&&path.startsWith('/api/')?'/plus'+path:host+path;
}
async function connect(host,token,signal){
 async function get(path,auth){
  const r=await fetch(endpoint(host,path),{headers:auth?{Authorization:'Bearer '+token}:{},credentials:'omit',redirect:'error',signal});
  if(!r.ok)throw Error(r.status===401||r.status===403?'Ключ не принят':`Ошибка каталога: ${r.status}`);
  return r.json();
 }
 const ids=modelList(await get('/v1/models',true));
 const media=normalize(await get('/api/media-catalog',host!==plus));
 const mediaIds=new Set(media.flatMap(m=>[m.id,m.id.split(':')[0]]));
 return {media,ids:ids.filter(id=>!mediaIds.has(id)&&!mediaIds.has(id.split(':')[0]))};
}
function initProvider(){
 baseline=FF.catalog.slice();
 FF.$('provider').onclick=()=>{
  const url=FF.el('input'),token=FF.el('input'),model=FF.el('select'),status=FF.el('p');status.setAttribute('role','alert');
  const controller=new AbortController();const popup=FF.$('popup');
  popup.addEventListener('close',()=>{controller.abort();token.value=''}, {once:true});
  url.value=FF.origin;token.type='password';token.autocomplete='off';token.placeholder=FF.key?'Оставьте пустым для обновления':'Введите ключ';
  model.add(new Option('Выберите текстовую модель',''));for(const id of textModels)model.add(new Option(id,id));model.value=FF.chatModel;
  model.onchange=()=>{FF.chatModel=model.value};
  const select=FF.field('Модель режиссёра',model);select.hidden=!FF.key;
  const disconnect=FF.button('Отключить',()=>{FF.key='';FF.origin=plus;FF.chatModel='';textModels=[];FF.refDrafts.clear();FF.catalog.splice(0,FF.catalog.length,...baseline);FF.$('provider').textContent='Подключить ключ';FF.setMode(FF.mode);popup.close()});disconnect.hidden=!FF.key;
  const submit=FF.button(FF.key?'Обновить модели':'Подключить',async()=>{
   let target;try{const u=new URL(url.value);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error();target=u.origin}catch{status.textContent='Укажите HTTPS-адрес без пути.';return}
   const secret=token.value.trim()||(FF.origin===target?FF.key:'');if(!secret){status.textContent='Введите ключ этого сервиса.';return}
   if(target!==plus&&!confirm('Передать ключ сервису '+target+'?'))return;
   submit.disabled=url.disabled=token.disabled=disconnect.disabled=true;status.textContent='Получаем модели и настройки…';
   try{
    const result=await connect(target,secret,AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]));
    if(controller.signal.aborted)return;
    if(FF.origin!==target||FF.key!==secret)FF.refDrafts.clear();
    FF.origin=target;FF.key=secret;token.value='';token.placeholder='Оставьте пустым для обновления';textModels=result.ids;
    FF.catalog.splice(0,FF.catalog.length,...result.media);
    model.replaceChildren(new Option('Выберите текстовую модель',''),...textModels.map(id=>new Option(id,id)));
    if(!textModels.includes(FF.chatModel))FF.chatModel='';model.value=FF.chatModel;select.hidden=disconnect.hidden=false;
    FF.$('provider').textContent='● '+new URL(FF.origin).hostname;submit.textContent='Обновить модели';FF.setMode(FF.mode);
    status.textContent=`Подключено. Медиамоделей: ${FF.catalog.length}, других моделей API: ${textModels.length}. Настройки обновлены.`;
   }catch(e){status.textContent=e instanceof TypeError||e.name==='TimeoutError'?'Каталог недоступен. Запустите через npm start и проверьте соединение.':e.message}
   finally{submit.disabled=url.disabled=token.disabled=disconnect.disabled=false}
  });submit.className='primary';
  FF.show('Подключение моделей',FF.el('small','Ключ действует до перезагрузки. Для синхронизации нужны /v1/models и медиакаталог PlusVibe. Платных запросов при подключении нет.'),FF.field('Сервис',url),FF.field('API-ключ',token),select,status,submit,disconnect);
 };
}
})();
