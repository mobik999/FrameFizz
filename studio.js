(()=>{
'use strict';
// мост в общее пространство FF (ff.js): глобальных объявлений в файле нет
globalThis.FF=globalThis.FF||{};
for(const [k,g,s] of [['$',()=>$],['el',()=>el],['button',()=>button],['note',()=>note],['show',()=>show],['field',()=>field],['modes',()=>modes],['names',()=>names],['assets',()=>assets],['draft',()=>draft],['selected',()=>selected,v=>{selected=v}],['active',()=>active,v=>{active=v}],['agent',()=>agent,v=>{agent=v}],['key',()=>key,v=>{key=v}],['origin',()=>origin,v=>{origin=v}],['chatModel',()=>chatModel,v=>{chatModel=v}],['mode',()=>mode,v=>{mode=v}],['persist',()=>persist],['refDrafts',()=>refDrafts],['roleNames',()=>roleNames],['parseLinks',()=>parseLinks],['inputRows',()=>inputRows],['showCapacity',()=>showCapacity],['renderRefs',()=>renderRefs],['soundSwitch',()=>soundSwitch],['setMode',()=>setMode],['write',()=>write],['assetFilter',()=>assetFilter,v=>{assetFilter=v}],['filterAssets',()=>filterAssets],['preview',()=>preview],['add',()=>add],['capture',()=>capture],['choose',()=>choose],['tab',()=>tab],['request',()=>request],['review',()=>review]])Object.defineProperty(globalThis.FF,k,{get:g,set:s,enumerable:true,configurable:true});
const $=id=>document.getElementById(id), el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n},button=(text,fn)=>{const n=el('button',text);n.onclick=fn;return n},note=text=>{const n=$('notice');n.textContent=text;n.hidden=!text};
function show(title,...nodes){$('heading').textContent=title;$('content').replaceChildren(...nodes);$('popup').showModal()}
function field(name,input){const label=el('label',name);label.append(input);return label}
const modes=[['Текст → Видео','видео'],['Фото → Видео','видео','image_url|first_frame_url|input_urls'],['Видео → Видео','видео','video_url|reference_video_urls'],['Замена персонажа · Фото + Видео','видео','image_url|input_urls|reference_image_urls|reference_image','video_url|reference_video_urls'],['Первый и последний кадр','видео','end_image_url|last_frame_url'],['Текст → Фото','изображение'],['Фото → Фото','изображение','image_url|input_urls|reference_image'],...Array.from(new Set(FF.catalog.map(m=>m.type))).filter(t=>!['видео','изображение'].includes(t)).map(t=>[t,t])];
const names={tier:'Тариф',input:'Тип входа',web_search:'Поиск в интернете',multi_clip:'Несколько сцен',video_input:'Исходное видео',duration:'Длительность, с',resolution:'Разрешение',aspect_ratio:'Формат кадра',quality:'Качество',generate_audio:'Создавать звук',audio:'Звук',mode:'Режим',size:'Размер',image_url:'Ссылка на фото',video_url:'Ссылка на видео',audio_url:'Ссылка на звук',negative_prompt:'Исключить',input_urls:'Ссылки на материалы',seed:'Seed',num_images:'Число изображений',style:'Стиль',camera_move:'Камера'};
const assets=[],draft=FF.loadDraft(FF.storedDraft());let selected,active,agent=false,key='',origin='https://plusvibeapi.ru',chatModel='',mode=FF.loadMode(draft.mode,modes.length);
function persist(){try{localStorage.setItem('frame1',JSON.stringify(draft))}catch{note('Черновик не сохранён: хранилище браузера недоступно. Скопируйте промпт вручную.')}}
addEventListener('error',e=>{try{note('Сбой: '+(e.message||'ошибка скрипта'))}catch{}});
addEventListener('unhandledrejection',e=>{try{note('Сбой: '+((e.reason&&e.reason.message)||'неизвестная ошибка'))}catch{}});
const refDrafts=new Map();
const roleNames={first_frame_url:'Первый кадр',last_frame_url:'Последний кадр',end_image_url:'Последний кадр',reference_video_urls:'Видео',reference_audio_urls:'Аудио',reference_image_url:'Фото',image_url:'Фото',video_url:'Видео',audio_url:'Аудио',input_urls:'Материалы',mask_url:'Маска',target_audio_url:'Целевое аудио',first_clip_url:'Первый клип'};
function parseLinks(k,text){
 const links=text.trim().split(/\s+/).filter(Boolean);
 if(!/urls$/i.test(k)&&links.length>1)throw Error('В это поле можно вставить одну ссылку');
 for(const link of links){let u;try{u=new URL(link)}catch{}if(!u||u.protocol!=='https:'||!link.toLowerCase().startsWith('https://')||u.username||u.password)throw Error('Нужна HTTPS-ссылка без логина и пароля')}
 return links;
}
function inputRows(fields,state,library){
 const keys=Object.keys(fields);
 const types=[['Фото','image',/^(?:(?:first|last)_frame|(?:\w+_)?image)_url$/],['Видео','video',/^(video_url|first_clip_url|reference_video_urls)$/],['Аудио','audio',/^(audio_url|target_audio_url|reference_audio_urls)$/]];
 if(keys.includes('input_urls'))types.push(['Общие ссылки',null,/^input_urls$/]);
 return types.map(([label,kind,pattern])=>{
  const inputs=keys.filter(k=>pattern.test(k));let count=0,invalid=false;
  for(const k of inputs){try{count+=parseLinks(k,state[k]||'').length}catch{invalid=true}}
  const local=kind?library.filter(a=>a.kind===kind).length:'—';
  const multi=inputs.some(k=>k.endsWith('urls'));
  const limit=inputs.length===1?active?.params?.[inputs[0]]?.maxItems:null;
  const status=invalid?'Ошибка ссылки':!inputs.length?'Нет поля':multi?count+(limit?' / '+limit:' · лимит не указан'):count+' / '+inputs.length;
  return {label,local,status};
 });
}
function showCapacity(state={}){
 const box=$('capacity');box.replaceChildren();if(!active)return;
 const rows=inputRows(Object.fromEntries(Object.entries(active.fields).filter(([k])=>FF.enabled(k))),state,assets);
 for(const values of [['Тип','Файлы','Ссылки'],...rows.map(r=>[r.label,r.local,r.status])]){
  const line=el('div');for(const value of values)line.append(el('span',String(value)));box.append(line);
 }
 box.append(el('small','В облако идут только ссылки. Дробь показывает заполненные поля, не лимит модели.'));
}
function renderRefs(){
 const visible=active&&mode!==0&&Object.keys(active.fields).some(k=>FF.isLink(k)&&FF.enabled(k));
 $('refs').parentNode.hidden=!visible;
 $('refs').replaceChildren();
 if(!visible)return;
 showCapacity();
 const panel=el('details');
 const toggle=el('summary','Ссылки для отправки');
 panel.append(toggle);
 $('refs').replaceChildren(panel);
 if(!active){panel.append(el('small','Выберите модель'));return}
 const keys=Object.keys(active.fields).filter(k=>FF.isLink(k)&&FF.enabled(k));
 panel.append(el('small',active.id));
 if(!keys.length){panel.append(el('small','В прайсе нет полей для ссылок.'));return}
 const id=JSON.stringify([origin,mode,active.id]);if(!refDrafts.has(id))refDrafts.set(id,{});const state=refDrafts.get(id);
 const summary=el('small');panel.append(summary);
 const groups=modes[mode].slice(2).map(r=>r.split('|').filter(k=>keys.includes(k)));
 function update(){
 showCapacity(state);
 const total=keys.reduce((n,key)=>n+(state[key]?.trim().split(/\s+/).filter(Boolean).length||0),0);
 toggle.textContent='Ссылки для отправки'+(total?' · '+total:'');
 const missing=groups.filter(g=>g.length&&!g.some(k=>state[k]?.trim()));summary.textContent=missing.length?'Нужно для режима: '+missing.map(g=>g.map(k=>roleNames[k]||k).join(' или ')).join(', '):'Общий лимит и сочетания не указаны';}
 for(const k of keys){const many=/urls$/i.test(k),input=el(many?'textarea':'input'),status=el('small');input.dataset.ref=k;input.value=state[k]||'';input.autocomplete='off';input.placeholder=many?'HTTPS-ссылки через пробел':'https://…';if(many)input.rows=2;
 const label=field(active.params?.[k]?.label||roleNames[k]||k,input);label.title=k;
 function sync(){state[k]=input.value;try{const links=parseLinks(k,input.value);const max=active.params?.[k]?.maxItems;if(max&&links.length>max)throw Error('Максимум: '+max);status.textContent=many?'Ссылок: '+links.length+(max?' / '+max:' · лимит не указан'):links.length+' / 1 ссылка в поле';status.className='';input.setAttribute('aria-invalid','false')}catch(e){status.textContent=e.message;status.className='warn';input.setAttribute('aria-invalid','true')}update()}
 input.oninput=sync;sync();panel.append(label,status)}
 panel.append(button('Очистить ссылки',()=>{refDrafts.delete(id);renderRefs()}));
}
function soundSwitch(key,select){
 const captions={audio:'Звук',generate_audio:'Создать звук',keep_original_sound:'Сохранить исходный звук',keep_audio:'Сохранить исходный звук',save_audio:'Сохранить звук',backgroundMusic:'Фоновая музыка',preserve_speech:'Сохранить речь'};
 if(!Object.hasOwn(captions,key)||select.options?.length!==2)return null;
 const states=Array.from(select.options,o=>{
  for(const item of [o.value,o.text]){
   const word=String(item).trim().toLowerCase();
   if(['true','1','on','yes','enabled','enable','да','вкл','вкл.','включено','со звуком','звук включён'].includes(word))return true;
   if(['false','0','off','no','disabled','disable','нет','выкл','выкл.','выключено','без звука','звук выключен'].includes(word))return false;
  }
 });
 if(!states.includes(true)||!states.includes(false))return null;
 const control=el('button');control.type='button';control.className='sound-switch';control.setAttribute('role','switch');control.setAttribute('aria-label',captions[key]);
 const status=el('span');control.append(el('span',captions[key]),status);
 function sync(){const on=states[select.selectedIndex];control.setAttribute('aria-checked',String(on));status.textContent=on?'Вкл':'Выкл'}
 control.onclick=()=>{select.selectedIndex=1-select.selectedIndex;select.dispatchEvent(new Event('change',{bubbles:true}));sync()};
 select.hidden=true;sync();return control;
}
function setMode(i){if(!modes[i])i=0;mode=i;draft.mode=i;$('mode').value=String(i);$('search').value='';note('');$('promptText').value=draft.texts[i]||'';FF.renderModels();persist();if(!selected)FF.emptyPreview()}
modes.forEach(([label],i)=>$('mode').add(new Option(label,i)));$('mode').onchange=e=>setMode(+e.target.value);$('search').oninput=FF.renderModels;$('model').onchange=()=>{draft.models[mode]=$('model').value;persist();FF.renderFields()};$('promptText').oninput=()=>{draft.texts[mode]=$('promptText').value;persist()};FF.initProvider();setMode(mode);
function write(text){$('promptText').value=text;$('promptText').oninput()}
let assetFilter='all';
function filterAssets(kind){
 assetFilter=kind;
 for(const b of $('filters').children)b.setAttribute('aria-pressed',String(b.value===kind));
 Array.from($('list').children).forEach((b,i)=>b.hidden=kind!=='all'&&assets[i].kind!==kind);
}
for(const [kind,title] of Object.entries({all:'Все',image:'Фото',video:'Видео',audio:'Аудио'})){
 const b=button(title,()=>filterAssets(kind));b.value=kind;$('filters').append(b);
}
function preview(a){selected=a;
 $('filters').hidden=assets.length<2;
 for(const b of $('filters').children)b.hidden=b.value!=='all'&&!assets.some(x=>x.kind===b.value);
 $('still').hidden=a?.kind!=='video';
 queueMicrotask(()=>filterAssets(a?.kind===assetFilter?assetFilter:'all'));
 showCapacity(Object.fromEntries(Array.from($('refs').querySelectorAll('[data-ref]'),n=>[n.dataset.ref,n.value])));$('emptyProject').hidden=Boolean(assets.length);const area=$('screen');area.replaceChildren();$('actions').replaceChildren();$('count').textContent=assets.length;$('list').replaceChildren(...assets.map(x=>{const b=button(x.file.name,()=>preview(x));b.title=x.file.name;if(x.kind==='image'){const img=el('img');img.src=x.url;img.loading='lazy';b.prepend(img)}else if(x.kind==='video'){const v=el('video');v.muted=true;v.preload='metadata';v.playsInline=true;v.src=x.url+'#t=0.1';b.prepend(v,el('span','▶ '))}else{const icon=el('span','♪ Аудио');icon.className='sound';b.prepend(icon)}if(x===a)b.className='active';return b}));if(!a)return FF.emptyPreview();const media=el(a.kind==='image'?'img':a.kind);media.controls=true;media.src=a.url;media.onerror=()=>note('Не удалось открыть формат. Выберите другой файл.');area.append(media);const link=el('a','Скачать');link.href=a.url;link.download=a.file.name;$('actions').append(link,button('Убрать из проекта',()=>{URL.revokeObjectURL(a.url);assets.splice(assets.indexOf(a),1);preview(assets.at(-1))}));if(a.kind==='video')$('actions').append(button('Взять кадр',capture))}
function add(files){for(const file of files){const kind=file.type.split('/')[0];if(!['image','video','audio'].includes(kind)||file.type==='image/svg+xml'){note('Неподдерживаемый файл: '+file.name);continue}assets.push({file,kind,url:URL.createObjectURL(file)})}preview(assets.at(-1))}
function capture(){const v=$('screen').querySelector('video');if(!v||v.readyState<2)return note('Выберите видео и остановитесь на нужном кадре.');const c=el('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);c.toBlob(b=>b?add([new File([b],'frame-'+Date.now()+'.png',{type:'image/png'})]):note('Кадр не сохранился. Остановитесь на другом моменте и повторите.'))}
$('still').onclick=capture;preview();function choose(accept){$('file').accept=accept;$('file').click()}document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>choose(b.dataset.kind+'/*'));$('attach').onclick=()=>choose('image/*,video/*,audio/*');$('file').onchange=e=>{add(e.target.files);e.target.value=''};document.ondragover=e=>e.preventDefault();document.ondrop=e=>{e.preventDefault();add(e.dataTransfer.files)};document.onpaste=e=>{if(e.clipboardData.files.length)add(e.clipboardData.files)};
$('focusMode').onclick=()=>document.body.classList.toggle('focus');$('full').onclick=()=>$('screen').requestFullscreen().catch(()=>note('Браузер не дал полноэкранный режим. Нажмите F11.'));$('copy').onclick=()=>navigator.clipboard.writeText($('promptText').value).then(()=>note('Скопировано'),()=>note('Выделите текст и нажмите Ctrl+C'));
$('turn').onclick=()=>{const n=el('select'),grid=el('div');grid.id='angles';[4,8,12,16,18].forEach(v=>n.add(new Option(v,v)));function angles(){const count=+n.value,base=count===18?16:count;grid.replaceChildren(...Array.from({length:count},(_,i)=>{const angle=i<base?`${i*360/base}°`:i===16?'сверху':'снизу';return button(angle,()=>{setMode(6);write('Покажи объект с исходной фотографии, ракурс '+angle+'. Сохрани форму, детали, фон и освещение.');$('popup').close();note('Добавьте ссылку на исходное фото в настройках модели.')})}))}n.onchange=angles;angles();show('Ракурсы',field('Число позиций',n),el('small','Выберите один ракурс для промпта. Пакет не отправляется.'),grid)};
$('save').onclick=()=>{try{const link=el('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(FF.task(),null,2)],{type:'application/json'}));link.download='frame-task.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)}catch(e){note(e.message)}};
function tab(value){agent=value;$('director').classList.toggle('active',value);$('promptTab').classList.toggle('active',!value);$('ask').textContent=value?'Предложить сценарий':'Улучшить текст'}$('director').onclick=()=>tab(true);$('promptTab').onclick=()=>tab(false);
async function request(path,data){const r=await fetch(FF.endpoint(origin,path),{method:data?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('Ответ сервиса: '+r.status);return r.json()}
function review(path,data,onResult){if(!data.prompt&&!data.messages?.[1].content){$('promptText').focus();return note('Добавьте описание')}if(!key){$('provider').click();return}const code=el('pre',JSON.stringify(data,null,2));code.style.whiteSpace='pre-wrap';code.style.overflowWrap='anywhere';const target=origin;const details=el('details');details.append(el('summary','Данные запроса'),code);show('Подтвердить запрос',el('b',data.model),el('p',data.prompt||data.messages[1].content),el('p',data.opts?$('rate').textContent:'Стоимость по тарифу текстовой модели'),el('small','Возможны списания. Получатель: '+target+path+'. Локальные файлы не передаются.'),details,button('Отправить один раз',async e=>{e.target.disabled=true;$('popup').close();note('Ожидаем ответ…');try{const result=await request(path,data);if(target===origin)onResult(result)}catch(err){note(err.message+'. Перед повтором проверьте историю у провайдера.')}}))}
$('ask').onclick=()=>{if(!chatModel){note('Укажите ID модели режиссёра.');$('provider').click();return}review('/v1/chat/completions',{model:chatModel,messages:[{role:'system',content:agent?'Предложи короткую раскадровку на русском с длительностями сцен.':'Улучши промпт для создания медиа, верни только промпт на русском.'},{role:'user',content:$('promptText').value.trim()}]},r=>{const text=r.choices?.[0]?.message?.content;if(!text)return note('Модель вернула пустой ответ. Повторите запрос или проверьте ID модели.');note('Получен ответ');show('Режиссёр',el('p',text),button('Вставить в промпт',()=>{write(text);tab(false);$('popup').close()}))})};
$('generate').onclick=()=>{try{if(document.body.classList.contains('focus'))document.body.classList.remove('focus');const data=FF.task();for(const rule of modes[mode].slice(2))if(!rule.split('|').some(k=>data.opts[k])){const details=$('refs').querySelector('details');if(!details)throw Error('Выберите другой режим входа или модель.');details.open=true;const input=Array.from(details.querySelectorAll('[data-ref]')).find(n=>rule.split('|').includes(n.dataset.ref));input?.focus();throw Error('Добавьте ссылку для выбранного режима.');}const host=origin;review('/api/media/generate',data,r=>{if(!r.jobId)return note('Нет jobId. Проверьте кабинет провайдера.');const id=String(r.jobId);note('Задание принято: '+id);$('jobs').prepend(button('Статус · '+id,async()=>{if(host!==origin)return note('Переключитесь на '+host);try{const result=await request('/api/media/jobs/'+encodeURIComponent(id));show('Ответ провайдера',el('p',JSON.stringify(result)))}catch(e){note(e.message)}}))})}catch(e){note(e.message)}};

$('popup').querySelector('.dialog-close').onclick=()=>$('popup').close();
// Последний рубеж: без этих обработчиков любая ошибка оставляет человека перед мёртвой кнопкой.
// Слушаем только необработанные ошибки скрипта (не ошибки загрузки картинок/видео).
addEventListener('error',event=>note('Сбой в студии: '+(event.message||'неизвестная ошибка')+'. Перезагрузите страницу — промпт и настройки сохранены.'));
addEventListener('unhandledrejection',()=>note('Запрос не завершился. Проверьте соединение и повторите действие.'));
})();
