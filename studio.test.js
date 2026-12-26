'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {normalize,defaults,estimate,textVideo,matches,modelList,loadDraft,loadMode,storedDraft,DRAFT_VERSION}=require('./provider');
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
});
