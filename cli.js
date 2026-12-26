#!/usr/bin/env node
'use strict';
const http=require('node:http');
const {readFile,stat}=require('node:fs/promises');
const path=require('node:path');
// Чистые функции и адрес сервиса живут в core.js: provider.js — браузерный файл,
// в Node он ничего не экспортирует (require('./provider') вернёт пустой объект).
const {plus,normalize,estimate,defaults,modelList}=require('./core');
const reels=require('./reels.json');
const studioFiles=require('./studio-files.json');
const publicFiles=new Set([...studioFiles,...reels.map(r=>'clips/'+r.id+'.webm')]);
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.webm':'video/webm'};
// Частота: не больше 60 запросов к прокси за минуту на процесс — защита от цикла в UI,
// который выкачивает квоту провайдера. Значения можно сузить в тестах через server({limit}).
const RATE={limit:60,windowMs:60000};
function rateGate({limit,windowMs}){
 let start=Date.now(),count=0;
 return()=>{
  const now=Date.now();
  if(now-start>=windowMs){start=now;count=0}
  count+=1;
  return count<=limit?0:Math.ceil((start+windowMs-now)/1000);
 };
}
// Контракт тела: только задание модели. Размер уже ограничен 1 МБ, здесь — типы и длины,
// чтобы мусор не уходил провайдеру (и не списывал деньги за отказ).
function taskProblem(text){
 let payload;
 try{payload=JSON.parse(text)}catch{return 'тело запроса — не JSON'}
 if(!payload||typeof payload!=='object'||Array.isArray(payload))return 'ожидался объект';
 const {model,prompt,opts}=payload;
 if(typeof model!=='string'||!model.trim()||model.length>200)return 'model: строка 1..200';
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>20000)return 'prompt: строка 1..20000';
 if(!opts||typeof opts!=='object'||Array.isArray(opts))return 'opts: объект';
 if(JSON.stringify(opts).length>100000)return 'opts: не больше 100 КБ';
 return '';
}
function bad(res,code,message){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify({error:message}))}
async function handle(req,res,take){
 const host='127.0.0.1:'+req.socket.localPort;
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Cross-Origin-Resource-Policy','same-origin');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' blob: https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('X-XSS-Protection','0');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()');
 res.setHeader('Cross-Origin-Opener-Policy','same-origin');
 if(req.headers.host!==host||(req.headers.origin&&req.headers.origin!=='http://'+host))return res.writeHead(403).end();
 const file=req.url==='/'?'index.html':req.url.slice(1);
 const head=req.method==='HEAD';
 if((req.method==='GET'||head)&&publicFiles.has(file)){
  const full=path.join(__dirname,file);
  let data,info;
  try{[data,info]=await Promise.all([readFile(full),stat(full)])}catch{return res.writeHead(500).end()}
  const etag='"'+info.size.toString(16)+'-'+Math.floor(info.mtimeMs).toString(16)+'"';
  const cache={'ETag':etag,'Last-Modified':info.mtime.toUTCString(),'Cache-Control':'no-cache','Accept-Ranges':'bytes'};
  const range=head?null:req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  if(range&&file.endsWith('.webm')){
   const start=+range[1],end=range[2]?Math.min(+range[2],data.length-1):data.length-1;
   if(start>end)return res.writeHead(416).end();
   return res.writeHead(206,{...cache,'Content-Type':types[path.extname(file)],'Content-Range':`bytes ${start}-${end}/${data.length}`,'Content-Length':end-start+1}).end(data.subarray(start,end+1));
  }
  if(req.headers['if-none-match']===etag)return res.writeHead(304,{'ETag':etag,'Cache-Control':'no-cache'}).end();
  res.writeHead(200,{...cache,'Content-Type':types[path.extname(file)],'Content-Length':data.length});
  return head?res.end():res.end(data);
 }
 const catalog=req.method==='GET'&&req.url==='/plus/api/media-catalog';
 const submit=req.method==='POST'&&req.url==='/plus/api/media/generate';
 const job=req.method==='GET'&&/^\/plus\/api\/media\/jobs\/[\w-]+$/.test(req.url);
 if(!catalog&&!submit&&!job)return res.writeHead(404).end();
 const wait=take();
 if(wait)return res.writeHead(429,{'Retry-After':String(wait),'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify({error:'слишком часто'}));
 const headers={};let body;
 if(!catalog){
  if(!/^Bearer \S+$/.test(req.headers.authorization||'')||req.headers['sec-fetch-site']==='cross-site')return res.writeHead(403).end();
  headers.Authorization=req.headers.authorization;
 }
 if(submit){
  if(req.headers['content-type']!=='application/json'||req.headers.origin!=='http://'+host)return res.writeHead(403).end();
  const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>1048576)return res.writeHead(413).end();chunks.push(chunk)}
  body=Buffer.concat(chunks);
  const problem=taskProblem(body.toString('utf8'));
  if(problem)return bad(res,400,problem);
  headers['Content-Type']='application/json';
 }
 const r=await fetch(plus+req.url.slice(5),{headers,body,method:req.method,redirect:'error',signal:AbortSignal.timeout(85000)});
 const response=await r.text();res.writeHead(r.status,{'Content-Type':r.headers.get('content-type')||'application/json','Cache-Control':'no-store'}).end(response);
}
function server({limit=RATE.limit,windowMs=RATE.windowMs}={}){
 const take=rateGate({limit,windowMs});
 return http.createServer((req,res)=>handle(req,res,take).catch(()=>res.writeHead(502).end()));
}
async function api(route,body){
 const headers={};if(route!=='/api/media-catalog'){
  if(!process.env.PLUSVIBE_API_KEY)throw Error('Задайте PLUSVIBE_API_KEY');headers.Authorization='Bearer '+process.env.PLUSVIBE_API_KEY;
 }
 if(body)headers['Content-Type']='application/json';
 const r=await fetch(plus+route,{headers,method:body?'POST':'GET',body,redirect:'error',signal:AbortSignal.timeout(90000)});
 if(!r.ok)throw Error('Ответ сервиса: '+r.status);return r.json();
}
async function run([cmd,arg,flag]){
 if(cmd==='serve'||!cmd){
  const port=Number(arg??8791);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Неверный порт');
  const app=server();app.on('error',()=>{console.error('Порт недоступен. Укажите другой порт.');process.exitCode=1});
  app.listen(port,'127.0.0.1',()=>console.log(`FrameFizz: http://127.0.0.1:${port}/`));return;
 }
 if(cmd==='templates')return console.log(reels.map(r=>[r.id,r.title,r.category].join('\t')).join('\n'));
 if(cmd==='models'){
  const rows=normalize(await api('/api/media-catalog'));
  if(arg){const m=rows.find(m=>m.id===arg);if(!m)throw Error('Модель не найдена');return console.log(JSON.stringify(m.params,null,2))}
  return console.log(rows.map(m=>[m.id,m.type,m.disabled?'недоступна':m.label].join('\t')).join('\n'));
 }
 if(cmd==='account')return console.log(modelList(await api('/v1/models')).join('\n'));
 if(cmd==='task'){
  const reel=reels.find(x=>x.id===arg);if(!reel)throw Error('Неверный шаблон');
  const m=normalize(await api('/api/media-catalog')).find(x=>x.id==='pixverse-v6:pixel'&&!x.disabled);
  if(!m)throw Error('PixVerse V6 недоступна');
  const opts=defaults(m,0);for(const k of Object.keys(opts))if(m.params[k]?.type==='bool')opts[k]=opts[k]==='true';const cost=estimate(m,opts);if(cost)console.error('оценка: rub='+cost.rub.toFixed(2));
  return console.log(JSON.stringify({model:m.id,prompt:reel.prompt,opts},null,2));
 }
 if(cmd==='send'){
  if(!arg||flag!=='--confirm-paid')throw Error('Требуется файл и подтверждение --confirm-paid');
  const {model,prompt,opts}=JSON.parse((await readFile(arg,'utf8')).replace(/^\uFEFF/,''));
  if(typeof model!=='string'||!model.trim()||typeof prompt!=='string'||!prompt.trim()||!opts||typeof opts!=='object'||Array.isArray(opts))throw Error('Неверное задание');
  const r=await api('/api/media/generate',JSON.stringify({model,prompt,opts}));console.log(r.jobId||'Проверьте кабинет сервиса');return;
 }
 if(cmd==='status'&&arg&&/^[\w-]+$/.test(arg))return console.log(JSON.stringify(await api('/api/media/jobs/'+arg),null,2));
 console.log('framefizz serve [порт] | templates | models [ID] | account | task ID | send FILE --confirm-paid | status JOB');
 if(!['help','--help','-h'].includes(cmd))process.exitCode=1;
}
if(require.main===module)run(process.argv.slice(2)).catch(e=>{console.error(e instanceof SyntaxError?'Некорректный JSON':e.message);process.exitCode=1});
module.exports={server,run};
