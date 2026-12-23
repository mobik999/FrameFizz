'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {normalize,defaults,estimate,textVideo,matches,modelList}=require('./provider');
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
test('Встроенные шаблоны имеют видео и промпты',()=>{
 assert.equal(new Set(reels.map(r=>r.id)).size,13);for(const reel of reels){assert.ok(reel.prompt.length>40);assert.equal(readFileSync('clips/'+reel.id+'.webm').readUInt32BE(),0x1a45dfa3)}
});
test('Сервер отдаёт видео по диапазонам и не раскрывает рабочую папку',async t=>{
 const app=server();await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(()=>app.close());const base='http://127.0.0.1:'+app.address().port;
 const r=await fetch(base+'/clips/cats.webm',{headers:{Range:'bytes=0-20'}});assert.equal(r.status,206);assert.equal((await r.arrayBuffer()).byteLength,21);
 assert.equal((await fetch(base+'/.git/config')).status,404);assert.equal((await fetch(base+'/plus/api/media/generate',{method:'POST'})).status,403);assert.equal((await fetch(base+'/',{headers:{Origin:'https://example.org'}})).status,403);
});
