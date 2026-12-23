(()=>{
'use strict';
const scene=el('section');scene.id='scene';$('library').prepend(scene);
const row=(...children)=>{const n=el('div');n.className='row';n.append(...children);return n};
const videos=()=>assets.filter(a=>a.kind==='video');
const photos=()=>assets.filter(a=>a.kind==='image');
const recipes=new Map(), favorites=new Set(draft.stars||[]), looks=[];
let current=null;
function modal(title){const body=el('div');body.className='studio';show(title,body);return body}
function media(asset){const video=asset.kind==='video';const node=el(video?'video':'img');node.src=asset.url+(video?'#t=0.1':'');if(video){node.controls=true;node.muted=true;node.playsInline=true;node.preload='metadata'}else node.alt=asset.file.name;return node}
function pick(kind,next){const input=el('input');input.type='file';input.accept=kind+'/*';input.multiple=true;input.onchange=()=>{const offset=assets.length;add([...input.files].filter(f=>f.type.startsWith(kind+'/')));next(assets.slice(offset))};input.click()}
const sheetPrompt=`Create one photorealistic identity reference sheet based on Image1. Show exactly FIVE views of the SAME subject: ONE large face close-up PLUS FOUR full-body turnaround views. The portrait is additional; it must NOT replace any of the four full-body views.
LAYOUT: reserve the LEFT THIRD of the image for one large front-facing close-up portrait. Show the entire head, hair and chin with minimal shoulders; the face must fill most of this area with sharp, clearly readable details and a neutral expression. Faithfully preserve Image1's facial geometry, including nose length and shape, eye spacing, jawline, head proportions, skin texture, age, hair and facial hair. Do not elongate the nose, beautify, caricature or blend identities. Keep visible reference accessories unless a change is requested; do not invent facial details hidden in Image1.
In the RIGHT TWO THIRDS, place exactly four full-body views in one horizontal row, from left to right: FRONT VIEW, LEFT PROFILE, BACK VIEW, RIGHT PROFILE. Each body must be completely visible from the top of the head to the soles of both feet, with clear space between figures and margins above heads and below feet. Use the same relaxed neutral standing pose, arms naturally at the sides and hands visible outside pockets. Align all feet on one baseline and keep identical body scale, proportions, outfit and footwear across the four views.
Image1 alone defines identity. Additional images supply only explicitly requested clothing, accessories or details, never another person's face or body. Preserve Image1's outfit unless an outfit change is requested, and apply requested changes consistently in all five views. For an animal, include one large face close-up plus front, left, back and right complete-body views in its natural standing posture; preserve species, breed, fur markings and anatomy without humanizing it.
Use consistent soft studio lighting and a plain neutral gray background. Return ONE image containing all FIVE views of ONE subject, not five different characters or separate files. Keep the portrait large and all four full-body views present. No overlapping figures, cropped heads or feet, extra views, text, labels, watermarks or decorative borders.`;
const casts=new WeakMap();
const newRole=n=>({name:n===1?'Главный герой':'Персонаж '+n,look:null});
let roles=[newRole(1)],pending=null;
const modelLimit=m=>m?.params?.input_urls?.maxItems??(m?.id==='gpt-image-2:white'?16:m?.fields.input_urls?null:1);
function clearCastLinks(){
 for(const id of refDrafts.keys())if(JSON.parse(id)[1]===3)refDrafts.delete(id);
 if(mode===3)renderRefs();
}
function selectVideo(asset){
 if(!asset||asset.kind!=='video')return;
 if(asset!==current)clearCastLinks();
 current=asset;
 if(!casts.has(asset))casts.set(asset,[newRole(1)]);
 roles=casts.get(asset);
 if(mode!==3)setMode(3);
 if(!$('promptText').value.trim())write('Замени указанных персонажей, сохрани их движения, темп, свет, фон и положение камеры.');
 preview(asset);renderScene();
}
function renderScene(){
 if(current&&!assets.includes(current)){current=null;roles=[newRole(1)]}
 for(const role of roles)if(role.look&&!assets.includes(role.look))role.look=null;
 scene.replaceChildren();document.body.classList.toggle('casting',mode===3);
 if(mode!==3){
  scene.append(button('Замена персонажа →',()=>{setMode(3);if(selected?.kind==='video')selectVideo(selected);$('library').scrollTop=0}));
  if(pending)scene.append(button('Вернуться к персонажам',()=>{setMode(3);if(current)preview(current)}));
  return;
 }
 const reset=button('Начать заново',()=>{
  if(!confirm('Сбросить роли и текст замены? Файлы останутся в библиотеке.'))return;
  if(current)casts.delete(current);current=null;roles=[newRole(1)];pending=null;write('');preview();
  for(const id of refDrafts.keys())if(JSON.parse(id)[1]===3)refDrafts.delete(id);
  renderRefs();renderScene();
 });
 const cover=el('div');cover.className='cast-cover';
 cover.append(button('Видеошаблоны →',()=>{
  const body=modal('Выберите видео для замены'),grid=el('div');grid.className='grid';body.append(grid);
  for(const reel of reels){
   const tile=el('section'),v=el('video');v.src='clips/'+reel.id+'.webm';v.controls=true;v.muted=true;v.playsInline=true;
   const use=button('Взять видео',async()=>{
    use.disabled=true;
    try{
     let asset=videos().find(a=>a.reel===reel.id);
     if(!asset){
      const r=await fetch(v.src);if(!r.ok)throw Error();const blob=await r.blob();
      if(!$('popup').open||!tile.isConnected)return;
      add([new File([blob],reel.title+'.webm',{type:'video/webm'})]);asset=assets.at(-1);asset.reel=reel.id;
     }
     if(!casts.has(asset)&&reel.id==='cats')casts.set(asset,[{name:'Танцор слева',look:null},{name:'Танцор справа',look:null}]);
     $('popup').close();selectVideo(asset);
    }catch{use.disabled=false;tile.append(el('small','Откройте студию через npm start или загрузите видео из clips.'))}
   });tile.append(v,el('b',reel.title),use);grid.append(tile);
  }
 }));
 scene.append(row(el('b','Замена персонажа'),reset),cover);
 if(!current)scene.append(el('small','Выберите исходное видео и укажите, кого заменить.'));
 const source=el('div');source.className='cast-source';
 if(current){
  const clip=media(current),caption=el('small',current.file.name);
  clip.onloadedmetadata=()=>{if(Number.isFinite(clip.duration))caption.textContent=current.file.name+' · '+clip.duration.toFixed(1)+' с'};
  source.append(clip,caption);
 }
 source.append(button(current?'Сменить видео':'＋ Загрузить видео',()=>pick('video',items=>selectVideo(items[0]))));
 if(videos().length)source.append(button('Из медиабиблиотеки',()=>{
  const panel=modal('Выберите исходное видео');
  for(const a of videos())panel.append(button(a.file.name,()=>{$('popup').close();selectVideo(a)}));
 }));
 scene.append(source);
 if(!current)return;
 const total=roles.filter(r=>r.look).length;
 scene.append(row(el('b','Персонажи и референсы'),el('span',total+' / '+roles.length)));
 roles.forEach((role,i)=>{
  const card=el('div');card.className='role-card';
  if(role.look){card.classList.add('assigned');card.append(media(role.look),el('small',role.look.file.name))}
  const name=el('input');name.value=role.name;name.placeholder='Например, танцор слева';name.maxLength=140;name.oninput=()=>role.name=name.value;
  card.append(field('Кого заменить · '+(i+1),name),button(role.look?'Сменить образ':'Выбрать образ',()=>character(role)));
  if(roles.length>1)card.append(button('Убрать персонажа',()=>{roles.splice(i,1);renderScene()}));
  scene.append(card);
 });
 scene.append(button('＋ Добавить персонажа',()=>{roles.push(newRole(roles.length+1));renderScene();scene.querySelectorAll('.role-card input')[roles.length-1].focus()}));
 const max=active?.params?.input_urls?.maxItems??(active?.fields.input_urls?null:1);
 const hint=el('small',max&&roles.length>max?'У модели недостаточно полей для этих образов. Выберите другую справа.':'Для отправки укажите ссылки на видео и образы в порядке карточек. Перенос нескольких героев зависит от модели.');
 scene.append(hint);
}
function character(role){
 const chosen=new Set(),settings=el('details'),instructions=el('textarea');
 const labels=new Map([['seedream-5-0-pro','Seedream 5 Pro'],['seedream-5-0-flash','Seedream 5 Flash'],['seedream-4-5','Seedream 4.5'],['gpt-image-2','GPT Image 2'],['nano-banana-2','Nano Banana 2'],['nano-banana-pro','Nano Banana Pro']]);
 const base=m=>m.id.split(':')[0];
 const rank=m=>{const i=[...labels.keys()].indexOf(base(m));return i<0?labels.size:i};
 const models=catalog.filter(m=>!m.disabled&&m.type==='изображение'&&(m.fields.input_urls||m.fields.image_url)).sort((a,b)=>rank(a)-rank(b));
 const model=el('select');model.className='identity-model';
 for(const m of models){
  const limit=modelLimit(m),name=labels.get(base(m))||m.label||base(m);
  model.add(new Option(name+(limit?' · до '+limit+' фото':' · лимит не указан'),m.id));
 }
 const preferred=models.find(m=>m.id===draft.models[6])||models.find(m=>base(m)==='gpt-image-2');
 if(preferred)model.value=preferred.id;
 instructions.value=sheetPrompt;instructions.rows=6;
 const prompt=el('details');prompt.append(el('summary','Промпт · портрет и четыре ракурса'),instructions);
 instructions.setAttribute('aria-label','Промпт образа');
 settings.className='look-settings';settings.append(el('summary','Настройки образа'),field('Модель',model),prompt);
 function icon(name){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',name==='stars'?'M10 3 12 10 19 12 12 14 10 21 8 14 1 12 8 10Z M19 1V7 M16 4H22 M19 17V21 M17 19H21':'M13 4H5Q3 4 3 6V19Q3 21 5 21H18Q20 21 20 19V11 M3 17 9 11 13 15 16 12 20 16 M19 2V8 M16 5H22 M8 8H8.1');
  svg.append(path);return svg;
 }
 function assign(a){if(role.look!==a)clearCastLinks();role.look=a;if(!looks.includes(a))looks.push(a);if(role===pending?.role)pending=null;renderScene();$('popup').close()}
 function draw(ready=false,library=false){
  const body=modal('Образ персонажа');body.classList.add('identity');
  const tabs=row();for(const [i,title] of ['Создать по фото','Есть готовый образ'].entries()){
   const b=button(title,()=>{if(ready!==Boolean(i))draw(Boolean(i),Boolean(i))});b.prepend(icon(i?'photo':'stars'));b.setAttribute('aria-pressed',String(ready===Boolean(i)));tabs.append(b);
  }
  const m=models.find(x=>x.id===model.value),limit=modelLimit(m);
  const block=el('section'),msg=el('small'),counter=el('span'),grid=el('div');grid.className='portrait';msg.setAttribute('role','alert');
  const upload=el('input');upload.type='file';upload.accept='image/jpeg,image/png,image/webp';upload.multiple=!ready;upload.hidden=true;
  const load=button(ready?'Загрузить готовый образ':'Загрузить фотографии',()=>upload.click());load.className='drop';
  function receive(list){
   const items=Array.from(list);if(!items.length)return;
   if(items.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>10*1024*1024))return msg.textContent='Нужны JPG, PNG или WebP до 10 МБ каждый.';
   if((ready&&items.length>1)||(!ready&&limit&&chosen.size+items.length>limit))return msg.textContent='Слишком много фото для выбранной модели.';
   const first=assets.length;add(items);const batch=assets.slice(first);
   if(ready)return assign(batch[0]);batch.forEach(a=>chosen.add(a));draw(false,true);
  }
  upload.onchange=()=>receive(upload.files);load.ondrop=e=>{e.preventDefault();e.stopPropagation();receive(e.dataTransfer.files)};
  body.append(tabs,el('small','Для персонажа: '+role.name),block);
  load.prepend(icon('photo'));load.append(el('small','JPG, PNG или WebP · до 10 МБ'));
  const libraryButton=button('Выбрать фотографии из медиабиблиотеки',()=>draw(ready,true));libraryButton.prepend(icon('photo'));
  counter.setAttribute('aria-live','polite');
  block.append(row(el('b',ready?'Готовый образ':'Добавьте своё фото'),counter),el('small',ready?'Выберите один готовый лист или фото.':'Чёткое фото лица поможет сохранить вашу внешность в новом образе.'),upload,load,libraryButton,grid,msg);
  const footer=el('footer'),hint=el('small');
  function update(){
   counter.textContent=ready?'':chosen.size+' / '+(limit||'—');
   const problem=!m?'Нет доступных моделей для работы с фото.':!chosen.size?'Добавьте фото, чтобы создать образ.':limit&&chosen.size>limit?'Уберите лишние фото или смените модель.':!instructions.value.trim()?'Заполните промпт образа.':'';
   create.disabled=!!problem;hint.textContent=problem||'Первое фото задаёт внешность. На следующем шаге добавьте ссылки и подтвердите генерацию.';
  }
  const create=button('Создать образ',()=>{
   if(draft.texts[6]?.trim()&&draft.texts[6]!==instructions.value.trim()&&!confirm('Заменить черновик «Фото → Фото»?'))return;
   pending={role,files:[...chosen]};draft.models[6]=m.id;
   const prefs=draft.opts['6:'+m.id]??={};
   if(m.fields.aspect_ratio?.some(([v])=>v==='16:9'))prefs.aspect_ratio='16:9';
   if(m.fields.mode?.some(([v])=>v==='image-to-image'))prefs.mode='image-to-image';
   refDrafts.delete(JSON.stringify([origin,6,m.id]));setMode(6);tab(false);write(instructions.value.trim());preview(pending.files[0]);$('popup').close();
   const links=$('refs').querySelector('details');if(links)links.open=true;
   note('Лист из пяти видов. Добавьте HTTPS-ссылки в порядке: '+pending.files.map((a,i)=>`${i+1}. ${a.file.name}`).join(', ')+'. После генерации вернитесь и выберите готовый образ.');
  });create.className='primary';
  for(const a of new Set([...chosen,...(library?[...looks,...photos()]:[])])){
   if(!assets.includes(a))continue;
   const b=button('',()=>{
    if(!['image/jpeg','image/png','image/webp'].includes(a.file.type)||a.file.size>10*1024*1024)return msg.textContent='Выберите JPG, PNG или WebP до 10 МБ.';
    if(ready)return assign(a);
    if(chosen.has(a))chosen.delete(a);else if(!limit||chosen.size<limit)chosen.add(a);else return msg.textContent='Достигнут лимит модели.';
    draw(false,true);
   });
   b.setAttribute('aria-pressed',String(chosen.has(a)));b.append(media(a),el('span',(chosen.has(a)?([...chosen].indexOf(a)+1)+'. ':'')+a.file.name));grid.append(b);
  }
  if(library&&!grid.children.length)msg.textContent='В медиабиблиотеке пока нет фотографий.';
  if(!ready){
   model.onchange=()=>{draw(false,library);model.focus({preventScroll:true})};instructions.oninput=update;
   block.append(settings);create.prepend(icon('stars'));footer.append(hint,create);body.append(footer);update();
  }
 }
 draw();
}
buildScene=data=>{
 if(mode===6&&pending&&data.prompt.includes('FIVE views')&&(data.opts.input_urls?.length||Number(!!data.opts.image_url))!==pending.files.length)throw Error('Добавьте ссылки на все выбранные фото в порядке выбора.');
 if(mode!==3||!current)return;
 if(roles.some(r=>!r.look||!r.name.trim()))throw Error('Укажите роль и выберите образ для каждого персонажа.');
 const refs=data.opts.input_urls||data.opts.reference_image_urls||[data.opts.image_url].filter(Boolean);
 if(refs.length!==roles.length||data.opts.input_urls&&data.opts.image_url)throw Error('Укажите по одной ссылке на образ в порядке карточек. Для нескольких ролей используйте одно поле списка.');
 data.prompt+='\n'+roles.map((r,i)=>`Образ ${i+1}: ${r.name.trim()}.`).join('\n');
};
document.addEventListener('studio-settings',renderScene);
function apply(asset){
 const saved=recipes.get(asset);const prompt=saved?.text||'Замени главного героя видео персонажем с фотографии. Сохрани движение, темп, свет, фон и положение камеры.';
 if(draft.texts[3]?.trim()&&draft.texts[3]!==prompt&&!confirm('Заменить текущий промпт текстом шаблона?'))return;
 selectVideo(asset);if(saved&&Array.from($('model').options).some(o=>o.value===saved.model)){$('model').value=saved.model;$('model').onchange()}
 write(prompt);tab(false);preview(asset);renderScene();$('popup').close();openStudio();note('Выбран режим «Фото + Видео». Проверьте поддержку замены у модели. Для отправки заполните ссылки.');
}
const explore=$('explore');
let category='Все';
function section(name){
 for(const id of ['templates','projects','desk'])$(id).setAttribute('aria-pressed',String(id===name));
 for(const v of document.querySelectorAll('video,audio'))v.pause();
 explore.replaceChildren();explore.hidden=name==='desk';
 $('workspace').hidden=$('launch').hidden=!explore.hidden;
 window.scrollTo(0,0);
}
function openStudio(){section('desk')}
$('desk').onclick=openStudio;
$('projects').onclick=()=>{
 section('projects');
 explore.append(el('h1','Мои проекты'),el('p','Черновики сохраняются в этом браузере по одному на каждый режим. Материалы и монтаж доступны до закрытия вкладки.'));
 const list=el('div');list.className='drafts';explore.append(list);
 for(const [i,text] of Object.entries(draft.texts)){
  if(!text.trim()||!modes[i])continue;
  const b=button('',()=>{openStudio();setMode(+i);tab(false);$('promptText').focus()});
  b.append(el('b',modes[i][0]),el('span',text),el('i','Продолжить →'));list.append(b);
 }
 if(!list.children.length)list.append(button('Выбрать первый видеошаблон',()=>gallery()));
 explore.append(el('h2','Материалы этой вкладки · '+assets.length));
 const files=el('div');files.className='drafts';explore.append(files);
 for(const asset of assets){const b=button(asset.file.name,()=>{openStudio();preview(asset)});files.append(b)}
 files.append(button('＋ Добавить материалы',()=>{openStudio();$('attach').click()}));
};
function repeat(reel){
 if(draft.texts[0]?.trim()&&draft.texts[0]!==reel.prompt&&!confirm('Заменить текст текущего видеочерновика?'))return;
 draft.reel=reel.id;openStudio();setMode(0);tab(false);write(reel.prompt);preview();
 $('promptText').focus({preventScroll:true});
}
function gallery(filter=category){
 category=filter;section('templates');
 const title=el('div');title.className='intro';
 title.append(el('h1','Видеошаблоны'),button('＋ Своё видео',()=>pick('video',()=>gallery('video'))));
 const tabs=row();tabs.classList.add('genres');
 const grid=el('div');grid.className='reels';
 explore.append(title,tabs,grid);
 for(const [id,title] of [...['Все',...new Set(reels.map(x=>x.category)),'Избранное'].map(x=>[x,x]),['video','Мои видео']]){
  const tab=button(title,()=>{gallery(id);explore.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})});
  tab.setAttribute('aria-pressed',String(filter===id));tabs.append(tab);
 }
 const empty=el('p',filter==='Избранное'?'Добавьте видео в избранное кнопкой со звездой.':'Добавьте видео с компьютера. Файл останется в этой вкладке.');
 function card(id,name,url,tag,action){
  if(filter==='Избранное'&&!favorites.has(id))return;
  const tile=el('section'),v=el('video');v.muted=true;v.playsInline=true;v.loop=true;v.preload='metadata';v.controls=true;
  v.setAttribute('aria-label',name);v.src=url+'#t=0.15';
  v.onplay=()=>{for(const other of grid.querySelectorAll('video'))if(other!==v)other.pause()};
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   tile.onpointerenter=e=>{if(e.pointerType==='mouse')v.play().catch(()=>{})};
   tile.onpointerleave=e=>{if(e.pointerType==='mouse')v.pause()};
  }
  const star=button('',()=>{
   if(favorites.has(id))favorites.delete(id);else favorites.add(id);
   draft.stars=[...favorites].filter(x=>typeof x==='string');persist();
   if(filter==='Избранное')gallery(filter);else paint();
  });
  function paint(){star.textContent=favorites.has(id)?'★':'☆';star.setAttribute('aria-pressed',String(favorites.has(id)))}
  paint();star.setAttribute('aria-label','Избранное: '+name);star.className='star';
  const use=button('Повторить →',action);use.setAttribute('aria-label','Повторить: '+name);use.disabled=true;
  v.onloadeddata=()=>{use.disabled=false};
  v.onerror=()=>{tile.remove();if(!grid.children.length)grid.append(el('p','Не удалось воспроизвести видео. Проверьте формат и наличие файлов.'))};
  const copy=el('div');copy.append(el('small',tag),el('b',name));tile.append(v,star,row(copy,use));grid.append(tile);
 }
 if(filter!=='video')for(const reel of reels){
  if(!['Все','Избранное',reel.category].includes(filter))continue;
  card(reel.id,reel.title,'clips/'+reel.id+'.webm',reel.category+' · 4 с',()=>repeat(reel));
 }
 if(filter==='video'||filter==='Избранное')for(const a of videos())card(a,a.file.name,a.url,'Моё видео',()=>apply(a));
 if(!grid.children.length)grid.append(empty);
}
$('templates').onclick=()=>gallery();
if(!draft.texts[mode]?.trim())gallery();else openStudio();
$('popup').addEventListener('close',()=>{for(const v of $('content').querySelectorAll('video'))v.pause()});
new MutationObserver(()=>{renderScene();if(selected?.kind==='video'){
 const asset=selected;$('actions').append(button('Сохранить шаблон',()=>{recipes.set(asset,{text:$('promptText').value.trim(),model:active?.id});gallery('video')}))
}}).observe($('list'),{childList:true});renderScene();
})();