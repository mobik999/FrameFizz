(()=>{
'use strict';
const scene=el('details');scene.id='scene';$('tools').before(scene);
const row=(...children)=>{const n=el('div');n.className='row';n.append(...children);return n};
const videos=()=>assets.filter(a=>a.kind==='video');
const photos=()=>assets.filter(a=>a.kind==='image');
const recipes=new Map(), favorites=new Set(), looks=[];
let current=null,hero=null;
const ideas=[
 ['Танцующие коты','Юмор','Два рыжих кота в спортивных куртках на крыше в лучах заката. На первый бас синхронно делают два шага вбок, один сбивается, косится на второго и мгновенно догоняет ритм. Общий план на уровне лап, финальная поза совпадает с начальной.'],
 ['Гигант в городе','Фантастика','В стекле высотки отражается огромный глаз. Камера отъезжает между домами: добродушный гигант наклонился, чтобы рассмотреть крошечный трамвай. Он машет пальцем, трамвай отвечает звонком. Вечернее солнце, реалистичный масштаб.'],
 ['Шампанское и салют','Праздник','Крупный план бутылки шампанского на фоне ночной набережной. В момент удара о борт яхты бутылка разбивается, золотые брызги замирают в замедлении. Фокус переходит за капли: над водой одновременно раскрываются золотые фейерверки.'],
 ['Поющие собаки','Юмор','Три корги у винтажного микрофона. Два по очереди пропевают короткие высокие ноты, самый маленький неожиданно отвечает глубоким басом. Остальные поворачиваются к нему. Тёплый сценический свет, движение пасти точно в такт.'],
 ['Город в чашке','Фантастика','Макросъёмка капучино. Из молочной пенки вырастает миниатюрный белый город. По ободку едет жёлтое такси, ложка делает один оборот и снова превращает город в пенку. Мягкое утреннее солнце.'],
 ['Свеча исполняет мечту','Праздник','Одна горящая свеча на маленьком торте. Пламя гаснет, дым превращается в стаю золотых бабочек. Камера следует за одной из них к окну, за которым загорается весь город.'],
 ['Хомяк за пультом','Юмор','Вид со сцены на огромную танцующую толпу. Камера облетает диджейский пульт и открывает крошечного хомяка в наушниках. Он двумя лапами нажимает кнопку, на басе взлетают конфетти.'],
 ['Океан за дверью','Фантастика','В обычной квартире приоткрывается дверь, за порогом плывёт огромный кит. Голубые блики скользят по стенам, вода не пересекает порог. Плавное приближение, кит подмигивает, дверь тихо закрывается.'],
 ['Сюрприз в коробке','Праздник','На столе дрожит маленькая подарочная коробка. Красная лента сама развязывается, крышка приподнимается, изнутри вылетает целое небо воздушных шаров. Камера взмывает вместе с ними.'],
 ['Ледяной лимонад','Реклама','Ломтик лайма падает в прозрачный куб льда. По нему расходятся трещинки, и в вихре холодных капель появляется банка лимонада. Контровой свет, кислотно-зелёный фон, последнюю секунду продукт неподвижен по центру.'],
 ...Object.entries(templates).map(([title,text])=>[title.split(' · ').pop(),title.startsWith('Реклама')?'Реклама':title.startsWith('Комедия')?'Юмор':'Кино',text])
];
const style=el('style',`
.studio .shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(224px,100%),1fr));gap:12px}
.studio .shelf button{padding:18px;text-align:left;white-space:normal;display:grid;gap:10px;align-content:start;border-radius:16px;background:radial-gradient(ellipse at 95% -35%,var(--glow),transparent 68%),#202226;border:1px solid #ffffff20}
.studio .shelf button:is(:hover,:focus-visible){border-color:var(--lime)}
.shelf b{font-size:18px;color:#fff;line-height:1.2}.shelf span{color:#d1d4db;font-size:14px;line-height:1.5;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.shelf .shelf-action{display:block;color:var(--lime);font-size:13px;line-height:1.3;font-weight:600;letter-spacing:.1px;overflow:visible}
.studio .row{flex-wrap:wrap}.studio .script{width:100%;box-sizing:border-box;font-family:inherit;font-size:16px;line-height:1.6;min-height:180px;padding:14px;color:white;border-radius:12px}
`);document.head.append(style);
const galleryButton=$('templates');galleryButton.textContent='Шаблоны видео';
const edits=new Map();
function browse(filter='Все'){
 const body=modal('Что снимем?');
 const grid=el('div');grid.className='shelf';
 const tabs=['Все',...new Set(ideas.map(i=>i[1]))].map(label=>{
  const b=button(label,()=>browse(label));b.classList.toggle('active',filter===label);b.setAttribute('aria-pressed',String(filter===label));return b;
 });
 body.append(row(...tabs,button('Мои видео',()=>gallery('video'))),el('small','Нажмите на идею — промпт откроется для проверки и правки.'),grid);
 for(const [title,category,text] of ideas){
  if(filter!=='Все'&&category!==filter)continue;
  const card=button('',()=>{
   const panel=modal(title),input=el('textarea');input.className='script';input.rows=8;
   input.value=edits.get(title)??('Короткий ролик. '+text+' Без надписей и водяных знаков.');
   const use=button('Вставить в редактор',()=>{
    const prompt=input.value.trim();if(!prompt)return input.focus();
    if(draft.texts[0]?.trim()&&draft.texts[0]!==prompt&&!confirm('Заменить текущий текст для видео?'))return;
    setMode(0);tab(false);write(prompt);$('popup').close();$('promptText').focus();note('Промпт вставлен. Проверьте модель и стоимость перед генерацией.');
   });use.className='primary';use.disabled=!input.value.trim();
   input.oninput=()=>{edits.set(title,input.value);use.disabled=!input.value.trim()};
   panel.append(field('Промпт · можно изменить',input),row(button('Назад',()=>browse(filter)),use));
   $('popup').scrollTop=0;
  });
  card.style.setProperty('--glow',({'Юмор':'#794527','Фантастика':'#43417c','Праздник':'#763b58','Реклама':'#245950'})[category]||'#344764');
  const action=el('span','Открыть промпт →');action.className='shelf-action';
  card.append(el('small',category),el('b',title),el('span',text),action);grid.append(card);
 }
 $('popup').scrollTop=0;
}
function modal(title){const body=el('div');body.className='studio';show(title,body);return body}
function media(asset){const video=asset.kind==='video';const node=el(video?'video':'img');node.src=asset.url+(video?'#t=0.1':'');if(video){node.controls=true;node.muted=true;node.playsInline=true;node.preload='metadata'}else node.alt=asset.file.name;return node}
function pick(kind,next){const input=el('input');input.type='file';input.accept=kind+'/*';input.multiple=true;input.onchange=()=>{const offset=assets.length;add([...input.files].filter(f=>f.type.startsWith(kind+'/')));next(assets.slice(offset))};input.click()}
function renderScene(){
 if(current&&!assets.includes(current))current=null;
 if(hero){hero.files=hero.files.filter(a=>assets.includes(a));if(!hero.files.length)hero=null}
 scene.replaceChildren(el('summary','Замена персонажа'+(current || hero ? ' · '+(Number(!!current)+Number(!!hero))+'/2' : '')));
 if(current && mode===3)scene.open=true;
 if(current){scene.append(el('small','Исходное видео'),media(current),el('small',current.file.name))}
 scene.append(button(current?'Сменить видео':'Выбрать видео',()=>gallery('video')));
 if(hero)scene.append(el('small','Главный герой · '+hero.files.length+' фото'),media(hero.files[0]),el('strong',hero.name));
 scene.append(button(hero?'Сменить образ':'Выбрать образ',()=>character(hero?'library':'photo')));
 if(current||hero){scene.append(el('small','Локальный подбор. Для API отдельно заполните ссылки ниже.'),button('Снять выбор',()=>{current=null;hero=null;renderScene()}))}
}
function apply(asset){
 if(!modes[3]||modes[3][0]!=='Фото + Видео → Видео')return;
 const saved=recipes.get(asset);const prompt=saved?.text||'Замени главного героя видео персонажем с фотографии. Сохрани движение, темп, свет, фон и положение камеры.';
 if($('promptText').value.trim()&&$('promptText').value!==prompt&&!confirm('Заменить текущий промпт текстом шаблона?'))return;
 current=asset;setMode(3);if(saved&&Array.from($('model').options).some(o=>o.value===saved.model)){$('model').value=saved.model;$('model').onchange()}
 write(prompt);tab(false);preview(asset);renderScene();$('popup').close();note('Выбран режим «Фото + Видео». Проверьте поддержку замены у модели. Для отправки заполните ссылки.');
}
function gallery(filter='all'){
 const body=modal('Тренды и шаблоны');
 const grid=el('div');grid.className='grid';
 const choices=[['all','Все'],['video','Мои видео · '+videos().length],['star','Избранное']];
 const tabs=choices.map(([id,name])=>{const b=button(name,()=>gallery(id));b.classList.toggle('active',filter===id);return b});
 body.append(row(...tabs,button('＋ Видео',()=>pick('video',()=>gallery('video')))),el('small','Загрузите свой пример. «Повторить» выберет ролик и подставит промпт. Видео и избранное доступны до закрытия страницы.'),grid);
 function card(id,name,description,clip,action){if(filter==='star'&&!favorites.has(id))return;
 const item=el('section');const fav=button(favorites.has(id)?'★':'☆',()=>{if(favorites.has(id))favorites.delete(id);else favorites.add(id);gallery(filter)});fav.setAttribute('aria-label','Избранное: '+name);fav.setAttribute('aria-pressed',String(favorites.has(id)));
 if(clip){const v=media(clip);item.append(v);if(!matchMedia('(prefers-reduced-motion: reduce)').matches){v.onmouseenter=()=>v.play().catch(()=>{});v.onmouseleave=()=>v.pause()}}
 else{const tag=el('span','ПРОМПТ');tag.className='accent';item.append(tag)}
 const use=button(clip?'Повторить':'Вставить',action);use.className='primary';item.append(el('b',name),el('small',description),row(use,fav));grid.append(item)}
 for(const a of videos())card(a,a.file.name,recipes.get(a)?.text||'Движение из видео · новый герой',a,()=>apply(a));
 if(filter!=='video')for(const [name,text] of Object.entries(templates))card(name,name,text,null,()=>{write(text);tab(false);$('popup').close()});
 if(!grid.children.length)grid.append(el('small',filter==='star'?'Отметьте звёздочкой нужные шаблоны.':'Добавьте исходное видео через «＋ Видео».'))
}
function character(page,chosen=new Set(),name=''){
 const body=modal('Образ персонажа');
 const tabs=[['photo','По фото'],['library','Готовые образы'],['create','По описанию']].map(([id,label])=>{const b=button(label,()=>character(id,chosen,name));b.classList.toggle('active',page===id);return b});body.append(row(...tabs));
 if(page==='create'){
 const text=el('textarea');text.placeholder='Опишите внешность, одежду и свет';text.rows=4;const model=el('select');for(const m of catalog.filter(m=>m.type==='изображение'))model.add(new Option(m.id,m.id));
 const submit=button('Подготовить генерацию фото',()=>{if(!text.value.trim())return text.focus();setMode(5);$('model').value=model.value;$('model').onchange();write(text.value.trim());tab(false);$('popup').close();note('Проверьте модель и отправьте запрос. Полученное фото можно добавить в образ.')});submit.className='primary';body.append(field('Модель изображения',model),field('Промпт для портрета',text),submit);return}
 if(page==='library'){
 const grid=el('div');grid.className='grid';body.append(grid);for(const look of looks){const files=look.files.filter(f=>assets.includes(f));if(!files.length)continue;const item=el('section');item.append(media(files[0]),el('b',look.name),button('Выбрать · '+files.length+' фото',()=>{hero={name:look.name,files};renderScene();$('popup').close()}));grid.append(item)}if(!grid.children.length)body.append(el('small','Пока нет образов. Соберите первый во вкладке «По фото».'));return}
 const title=el('input');title.value=name;title.placeholder='Например, Курьер';title.oninput=()=>name=title.value;
 const count=el('b'),grid=el('div');grid.className='portrait';const save=button('Сохранить и выбрать',()=>{hero={name:title.value.trim()||'Герой '+(looks.length+1),files:[...chosen]};looks.push(hero);renderScene();$('popup').close()});save.className='primary';
 function update(){count.textContent='Выбрано фото: '+chosen.size;save.disabled=!chosen.size}
 for(const a of photos()){const b=button('',()=>{if(chosen.has(a))chosen.delete(a);else chosen.add(a);b.classList.toggle('active',chosen.has(a));b.setAttribute('aria-pressed',String(chosen.has(a)));update()});b.classList.toggle('active',chosen.has(a));b.setAttribute('aria-pressed',String(chosen.has(a)));b.append(media(a),el('span',a.file.name));grid.append(b)}
 update();body.append(field('Имя образа',title),row(button('＋ Загрузить фото',()=>pick('image',items=>{items.forEach(a=>chosen.add(a));character('photo',chosen,name)})),count),el('small','Первое выбранное фото станет обложкой. Набор хранится в этой вкладке. Это не лимит модели.'),grid,save);
}
galleryButton.onclick=()=>browse();
if(!draft.texts[mode]?.trim()&&!assets.length)browse();
$('popup').addEventListener('close',()=>{for(const v of $('content').querySelectorAll('video'))v.pause()});
new MutationObserver(()=>{renderScene();if(selected?.kind==='video'){
 const asset=selected;$('actions').append(button('Сохранить шаблон',()=>{recipes.set(asset,{text:$('promptText').value.trim(),model:active?.id});gallery('video')}))
}}).observe($('list'),{childList:true});renderScene();
})();