'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,existsSync,statSync,readdirSync}=require('node:fs');
const {normalize,defaults,estimate,textVideo,matches,modelList,loadDraft,loadMode,storedDraft,DRAFT_VERSION}=require('./core');
const {server,run}=require('./cli');
const reels=require('./reels');
const raw={model:'sample',kind:'video',unit:'за секунду',fromRub:3,params:[{key:'input',type:'select',options:['image-to-video','text-to-video']},{key:'duration',type:'number',default:'5'},{key:'audio',type:'bool',default:false}],tiers:[{when:{duration:'5',audio:'true'},priceRub:31.25}]};
test('Видео и цены: итоговый тариф не умножается дважды',()=>{
 const [m]=normalize({models:[raw]});const opts=defaults(m,0);assert.equal(opts.input,'text-to-video');assert.equal(textVideo(m),true);assert.equal(defaults(m,1).input,'image-to-video');
 assert.deepEqual(estimate(m,opts),{rub:15,matched:false});assert.deepEqual(estimate(m,{...opts,audio:true}),{rub:31.25,matched:true});assert.equal(estimate(m,{}),null);
});
test('Условия и недоступные модели',()=>{
 assert.ok(matches({input:['image','video']},{input:'video'}));assert.ok(!matches({input:'image'},{input:'text'}));
 assert.equal(normalize({models:[raw],videoDisabled:true})[0].disabled,true);assert.throws(()=>normalize({models:[]}));assert.throws(()=>modelList({}));assert.deepEqual(modelList({data:[{id:'x'},{id:'x'}]}),['x']);
});
test('Не отправлять без явного подтверждения',async()=>{await assert.rejects(run(['send','job.json']),/confirm-paid/)});
test('Черновик переживает мусор, старую схему и чужой тип',()=>{
 const empty={v:DRAFT_VERSION,models:{},texts:{},opts:{}};
 assert.deepEqual(loadDraft(undefined),empty);assert.deepEqual(loadDraft(null),empty);
 assert.deepEqual(loadDraft('{"models":'),empty);assert.deepEqual(loadDraft('[]'),empty);assert.deepEqual(loadDraft('5'),empty);
 assert.deepEqual(loadDraft('{"models":{},"opts":{}}'),empty);
 const kept=loadDraft(JSON.stringify({models:{0:'pixverse-v6:pixel'},texts:{0:'кот'},opts:{},stars:['cats'],reel:'cats',mode:3}));
 assert.equal(kept.v,DRAFT_VERSION);
 assert.equal(loadDraft(JSON.stringify({v:0,texts:{0:'старое'}})).v,DRAFT_VERSION,'черновик v0 поднимается до текущей версии');
 assert.equal(kept.texts[0],'кот');assert.deepEqual(kept.stars,['cats']);assert.equal(kept.mode,3);
 assert.deepEqual(loadDraft(JSON.stringify({models:[],texts:'нет',opts:5,stars:7,reel:1})),empty);
});
test('Режим не выходит за пределы списка',()=>{
 assert.equal(loadMode(undefined,8),0);assert.equal(loadMode(99,8),0);assert.equal(loadMode(-1,8),0);
 assert.equal(loadMode('3',8),3);assert.equal(loadMode(7,8),7);assert.equal(loadMode(1.5,8),0);
});
test('Без localStorage черновик читается как пустой',()=>{assert.equal(storedDraft(),null)});

test('Список статики, Tauri и reels.js не расходятся',()=>{
 const studioFiles=JSON.parse(readFileSync('studio-files.json','utf8'));
 for(const file of studioFiles)assert.ok(existsSync(file),'нет файла '+file);
 const conf=JSON.parse(readFileSync('src-tauri/tauri.conf.json','utf8'));
 const expected={};for(const file of studioFiles)expected['../'+file]='studio/'+file;expected['../clips/*.webm']='studio/clips/';
 assert.deepEqual(conf.bundle.resources,expected,'tauri.conf.json разошёлся со studio-files.json');
 const fromJson=JSON.parse(readFileSync('reels.json','utf8'));
 assert.deepEqual(fromJson,reels,'reels.js не соответствует reels.json');
 const wrapper=readFileSync('reels.js','utf8').replace(/\r\n/g,'\n');
 assert.ok(wrapper.includes(JSON.stringify(fromJson,null,2)),'reels.js собран не генератором');
});
test('Каталог: id из интерфейса на месте, цены и поля корректны',()=>{
 const src=readFileSync('catalog.js','utf8');
 const from=src.indexOf('const catalog=');assert.ok(from>0,'catalog.js: нет объявления const catalog');
 const catalog=JSON.parse(src.slice(src.indexOf('[',from),src.indexOf('];',from)+1));
 assert.ok(catalog.length>100,'каталог подозрительно мал');
 assert.equal(new Set(catalog.map(m=>m.id)).size,catalog.length,'дубликаты id');
 for(const m of catalog){assert.ok(Number.isFinite(+m.price)&&+m.price>=0,'цена: '+m.id);assert.ok(m.fields&&Object.keys(m.fields).length>0,'нет полей: '+m.id)}
 const ids=new Set(catalog.map(m=>m.id));
 for(const id of ['pixverse-v6:pixel','seedance-2.0:white','gpt-image-2:white'])assert.ok(ids.has(id),'в каталоге нет модели '+id);
});
test('Whitelist .gitignore покрывает все файлы студии',()=>{
 const ignore=readFileSync('.gitignore','utf8').split('\n').map(line=>line.trim());
 for(const file of JSON.parse(readFileSync('studio-files.json','utf8')))assert.ok(ignore.includes('!/'+file),'.gitignore: нет !/'+file);
});

test('Интерфейс без инлайн-кода и без инлайн-стилей (требование CSP)',()=>{
 const html=readFileSync('index.html','utf8');
 assert.ok(!html.includes('<style'),'в index.html остался инлайн <style>');
 assert.equal((html.match(/<script(?![^>]*\bsrc=)/g)||[]).length,0,'в index.html остался инлайн <script>');
 assert.ok(!/\sstyle="/.test(html),'в index.html остался атрибут style="...');
 const files=JSON.parse(readFileSync('studio-files.json','utf8'));
 assert.ok(files.includes('studio.js'),'studio.js не в списке статики');
 assert.ok(readFileSync('studio.js','utf8').length>10000,'studio.js подозрительно мал');
});

test('Доступность и гигиена: один h1, шрифтовой стек, один !important, пины CI',()=>{
 const html=readFileSync('index.html','utf8');
 assert.equal((html.match(/<h1[\s>]/g)||[]).length,1,'должен быть ровно один h1');
 assert.ok(/<h1[^>]*>[\s\S]*?FrameFizz[\s\S]*?<\/h1>/.test(html),'h1 без названия');
 const css=readFileSync('studio.css','utf8');
 assert.ok(css.includes('system-ui')&&css.includes('-apple-system'),'нет системного шрифтового стека');
 const marks=[...css.matchAll(/([^{}]+)\{[^}]*!important[^}]*\}/g)].map(m=>m[1].trim());
 assert.deepEqual(marks,['[hidden]'],'лишние !important: '+marks.join(', '));
 const workflow=readFileSync('.github/workflows/rust.yml','utf8');
 for(const line of workflow.split('\n').filter(l=>l.includes('uses:'))){
  assert.match(line, /uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40}/, 'действие не запинено по SHA: '+line.trim());
 }
});
test('Логи: оценка печатается одинаково в Node и Rust и не попадает в stdout',()=>{
 const node=readFileSync('cli.js','utf8'), rust=readFileSync('src/main.rs','utf8');
 assert.match(node, /console\.error\('оценка: rub='\+cost\.rub\.toFixed\(2\)\)/, 'Node печатает оценку в другом формате');
 assert.match(rust, /eprintln!\("оценка: rub=\{:\.2\}", price \* factor\)/, 'Rust печатает оценку в другом формате');
 assert.ok(!/console\.log\([^)]*rub/.test(node), 'цена не должна уходить в stdout (Node)');
 assert.ok(!/(?<!e)println!\("[^"]*rub/.test(rust), 'цена не должна уходить в stdout (Rust)');
});
test('Модули: FF — известный глобал, неизвестных свободных имён нет',()=>{
 const {GLOBALS,analyze}=require('./tools/scope.cjs');
 assert.ok(GLOBALS.has('FF'),'FF не заведён в известные глобалы: отчёт покажет его как неизвестное');
 const files=JSON.parse(readFileSync('studio-files.json','utf8')).filter(f=>f.endsWith('.js'));
 for(const file of files){
  const free=[...new Set(analyze(readFileSync(file,'utf8')).free.map(item=>item.name))];
  assert.deepEqual(free,[],file+': неизвестные имена '+free.join(' '));
 }
});
test('Git: файлы тестов и команд из package.json не выпадают из-под контроля версий',()=>{
 // .gitignore начинается с «*» и перечисляет исключения: новый файл легко забыть,
 // и тогда тесты молча не попадают в CI (так чуть не уехал cli.test.js).
 const {execFileSync}=require('node:child_process');
 const tracked=new Set(execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n'));
 const pkg=JSON.parse(readFileSync('package.json','utf8'));
 const fromScripts=[...JSON.stringify(pkg.scripts).matchAll(/([\w./-]+\.(?:js|cjs))/g)].map(m=>m[1]);
 const needed=[...new Set(['studio.test.js','core.test.js','cli.test.js','desktop.test.cjs',...fromScripts])];
 for(const file of needed) assert.ok(tracked.has(file),file+' не отслеживается git — добавьте !/'+file+' в .gitignore');
});
test('Документация: команды в README существуют, ссылки ведут на файлы',()=>{
 const readme=readFileSync('README.md','utf8');
 const pkg=JSON.parse(readFileSync('package.json','utf8'));
 const commands=[...readme.matchAll(/npm (?:run )?([a-z][a-z:-]*)/g)].map(m=>m[1]);
 for(const name of new Set(commands)){
  assert.ok(pkg.scripts[name]||['start','test','ci','i'].includes(name),'README упоминает команду без скрипта: npm run '+name);
 }
 const links=[...readme.matchAll(/`((?:docs\/)?[A-Za-z0-9_-]+\.(?:md|cjs|js|json))`/g)].map(m=>m[1]);
 for(const file of new Set(links)) assert.ok(existsSync(file),'README ссылается на отсутствующий файл: '+file);
});
test('Десктопный self-test: канал отчёта не перебивается продуктом',()=>{
 const files=JSON.parse(readFileSync('studio-files.json','utf8')).filter(f=>f.endsWith('.js'));
 for(const file of files){
  assert.ok(!/document\.title\s*=/.test(readFileSync(file,'utf8')),file+': присваивает document.title — по нему Tauri читает self-test');
 }
 const desktop=readFileSync('desktop.test.cjs','utf8');
 assert.match(desktop,/document\.title = titles\[status\]/,'заголовок должен ставиться только через signal()');
 assert.match(desktop,/window\.__selfTest = status/,'результат должен дублироваться в window.__selfTest');
 const rust=readFileSync('src-tauri/src/main.rs','utf8');
 for(const status of ['pass','gallery','video','repeat','range','dialog','script']){
  assert.ok(desktop.includes("'"+status+"'"),'desktop.test.cjs не знает статус '+status);
  assert.ok(rust.includes('"FrameFizz self-test: '+status+'"'),'main.rs не разбирает заголовок '+status);
 }
});
test('Каталог: дата снимка есть и не в будущем (возраст — информационно)',(t)=>{
 const src=readFileSync('catalog.js','utf8');
 const found=/Снимок каталога PlusVibe от (\d{2})\.(\d{2})\.(\d{4})/.exec(src);
 assert.ok(found,'в catalog.js нет строки с датой снимка');
 const date=new Date(`${found[3]}-${found[2]}-${found[1]}T00:00:00Z`);
 assert.ok(!Number.isNaN(date.getTime()),'дата снимка не разбирается: '+found[0]);
 assert.ok(date.getTime()<=Date.now(),'дата снимка в будущем: '+found[0]);
 t.diagnostic('снимок каталога от '+found[1]+'.'+found[2]+'.'+found[3]+', возраст '+Math.floor((Date.now()-date.getTime())/86400000)+' дн.');
});
test('Бюджет размера: разметка, код студии, данные и клипы не растут незаметно',()=>{
 const files=JSON.parse(readFileSync('studio-files.json','utf8'));
 const size=file=>statSync(file).size;
 const kb=(bytes)=>(bytes/1024).toFixed(1)+' КБ';
 const html=size('index.html');
 const code=files.filter(f=>f.endsWith('.js')&&f!=='catalog.js'&&f!=='reels.js').reduce((n,f)=>n+size(f),0);
 const data=size('catalog.js')+size('reels.js');
 // цели из master-plan.md (Ф8): разметка <= 12 КБ, клип <= 250 КБ.
 // Код студии цель 60 КБ пока не выполняет — потолок стоит по факту, чтобы рост был виден.
 assert.ok(html<=12*1024,'index.html вырос до '+kb(html)+' (цель 12 КБ)');
 assert.ok(code<=75*1024,'код студии вырос до '+kb(code)+' (потолок 75 КБ)');
 assert.ok(data<=220*1024,'данные выросли до '+kb(data)+' (потолок 220 КБ)');
 const clips=readdirSync('clips').map(f=>[f,size('clips/'+f)]).sort((a,b)=>b[1]-a[1]);
 assert.ok(clips.length>0,'нет клипов для ленты');
 const heavy=clips.filter(([,bytes])=>bytes>400*1024);
 assert.deepEqual(heavy.map(([f])=>f),[],'клип тяжелее 400 КБ: '+heavy.map(([f,b])=>f+' '+kb(b)).join(', '));
});
test('Модули: единственное общее имя — FF, глобальных объявлений нет',()=>{
 const {analyze}=require('./tools/scope.cjs');
 const files=JSON.parse(readFileSync('studio-files.json','utf8')).filter(f=>f.endsWith('.js'));
 assert.ok(files.includes('ff.js'),'ff.js не в списке статики');
 const bridges=new Map(),used=new Set();
 for(const file of files){
  const code=readFileSync(file,'utf8');
  const {declared,free,wrapped}=analyze(code);
  // мост FF: имена из него не должны быть чужими, а всё, что кто-то читает как FF.x,
  // должно быть кем-то объявлено — иначе имя молча теряется (так пропал initProvider)
  const bridge=/for\(const \[k,g,s\] of \[([\s\S]*?)\]\)Object\.defineProperty/.exec(code)?.[1]||'';
  const exported=[...bridge.matchAll(/\['([^']+)',/g)].map(m=>m[1]);
  bridges.set(file,exported);
  for(const name of exported)assert.ok(declared.some(d=>d.name===name),file+': в мосте FF лишнее имя '+name);
  for(const m of code.matchAll(/\bFF\.([A-Za-z_$][\w$]*)/g))used.add(m[1]);
  if(file==='ff.js')continue;
  assert.ok(wrapped,file+': не обёрнут в IIFE, объявления снова станут глобальными');
  const outside=[...new Set(free.map(item=>item.name))].filter(name=>name!=='FF');
  assert.deepEqual(outside,[],file+': свободные имена вне FF: '+outside.join(' '));
 }
 // каждый FF.x, который кто-то читает или пишет, обязан быть в чьём-то мосте
 // (или заведён в ff.js: FF.hooks, FF.on, FF.emit)
 const all=new Set([...bridges.values()].flat());
 for(const m of readFileSync('ff.js','utf8').matchAll(/\bFF\.([A-Za-z_$][\w$]*)\s*=/g))all.add(m[1]);
 const missing=[...used].filter(name=>!all.has(name));
 assert.deepEqual(missing,[],'читается, но никем не экспортируется: '+missing.join(' '));
});
test('Связи модулей явные: хуки и шина вместо скрытых мутаций',()=>{
 const ff=readFileSync('ff.js','utf8'),provider=readFileSync('provider.js','utf8'),scene=readFileSync('scene.js','utf8');
 assert.match(ff,/FF\.hooks\s*=\s*\{\}/,'ff.js не заводит FF.hooks');
 assert.match(ff,/FF\.on\s*=/,'ff.js не заводит FF.on');
 assert.match(scene,/FF\.hooks\.scene=\{build:/,'scene.js не регистрирует хук сцены');
 assert.match(scene,/FF\.on\('settings'/,'scene.js не подписан на FF.on(settings)');
 assert.match(provider,/FF\.hooks\.scene\?\.build\(/,'provider.js не зовёт хук сцены');
 assert.ok(!/buildScene/.test(provider),'в provider.js остался изменяемый слот buildScene');
 assert.ok(!/studio-settings/.test(ff+provider+scene),'осталось событие document studio-settings');
});
test('Одна версия во всех манифестах',()=>{
 const pkg=JSON.parse(readFileSync('package.json','utf8')).version;
 const cargo=/^version\s*=\s*"([^"]+)"/m.exec(readFileSync('Cargo.toml','utf8'))?.[1];
 const desktop=/^version\s*=\s*"([^"]+)"/m.exec(readFileSync('src-tauri/Cargo.toml','utf8'))?.[1];
 const tauri=JSON.parse(readFileSync('src-tauri/tauri.conf.json','utf8')).version;
 assert.deepEqual({package:pkg,cargo,tauri}, {package:pkg,cargo:pkg,tauri:pkg}, 'версии разошлись: package '+pkg+', Cargo '+cargo+', tauri '+tauri);
});
test('Прокси: заголовки, контракт тела задания и ограничение частоты',async t=>{
 const app=server();await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.address().port;
 const page=await fetch(base+'/');
 assert.match(page.headers.get('permissions-policy')||'',/camera=\(\)/,'нет Permissions-Policy');
 assert.equal(page.headers.get('cross-origin-opener-policy'),'same-origin','нет COOP');
 const send=body=>fetch(base+'/plus/api/media/generate',{method:'POST',headers:{Origin:base,'Content-Type':'application/json',Authorization:'Bearer test'},body});
 for(const [body,why] of [['не json','не JSON'],['[]','объект'],['{"model":"m"}','prompt'],['{"model":"","prompt":"x","opts":{}}','model'],['{"model":"m","prompt":"x","opts":[]}','opts'],['{"model":"m","prompt":"'+'x'.repeat(20001)+'","opts":{}}','prompt']]){
  const r=await send(body);
  assert.equal(r.status,400,'должно быть 400: '+why);
  assert.match(await r.text(),new RegExp(why),'причина 400');
 }
 const ok=await send(JSON.stringify({model:'m',prompt:'x',opts:{}}));
 assert.notEqual(ok.status,400,'корректное задание не должно отбиваться контрактом');
});
test('Прокси: 60 запросов в минуту на процесс, дальше 429 с Retry-After',async t=>{
 const app=server({limit:2,windowMs:60000});await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.address().port;
 assert.notEqual((await fetch(base+'/plus/api/media-catalog')).status,429);
 assert.notEqual((await fetch(base+'/plus/api/media-catalog')).status,429);
 const limited=await fetch(base+'/plus/api/media-catalog');
 assert.equal(limited.status,429,'третий запрос должен быть отбит');
 assert.ok(Number(limited.headers.get('retry-after'))>0,'нет Retry-After');
 assert.notEqual((await fetch(base+'/studio.js')).status,429,'статика не должна попадать под лимит');
});
test('Встроенные шаблоны имеют видео и промпты',()=>{
 assert.equal(new Set(reels.map(r=>r.id)).size,13);for(const reel of reels){assert.ok(reel.prompt.length>40);assert.equal(readFileSync('clips/'+reel.id+'.webm').readUInt32BE(),0x1a45dfa3)}
});
test('Сервер отдаёт видео по диапазонам и не раскрывает рабочую папку',async t=>{
 const app=server();await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(()=>app.close());const base='http://127.0.0.1:'+app.address().port;
 const r=await fetch(base+'/clips/cats.webm',{headers:{Range:'bytes=0-20'}});assert.equal(r.status,206);assert.equal((await r.arrayBuffer()).byteLength,21);
 assert.equal((await fetch(base+'/.git/config')).status,404);assert.equal((await fetch(base+'/plus/api/media/generate',{method:'POST'})).status,403);assert.equal((await fetch(base+'/',{headers:{Origin:'https://example.org'}})).status,403);
 const head=await fetch(base+'/',{method:'HEAD'});assert.equal(head.status,200);assert.equal((await head.arrayBuffer()).byteLength,0);assert.ok(head.headers.get('etag'));
 const full=await fetch(base+'/clips/cats.webm');assert.equal(full.status,200);const etag=full.headers.get('etag');assert.ok(etag);
 assert.equal((await fetch(base+'/clips/cats.webm',{headers:{'If-None-Match':etag}})).status,304);
 assert.equal((await fetch(base+'/clips/cats.webm',{method:'HEAD',headers:{Range:'bytes=0-20'}})).status,200);
 const page=await fetch(base+'/');const csp=page.headers.get('content-security-policy')||'';
 assert.ok(csp.includes("default-src 'self'"),'нет default-src');
 assert.ok(csp.includes("script-src 'self'"),'нет script-src');
 assert.ok(csp.includes("frame-ancestors 'none'"),'нет frame-ancestors');
 assert.equal(page.headers.get('referrer-policy'),'no-referrer');
 assert.equal((await fetch(base+'/studio.js')).status,200);
});
