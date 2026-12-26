(()=>{
'use strict';
const clips=[];
const timeline=FF.el('section');timeline.id='timeline';timeline.hidden=true;
const bar=FF.el('div');bar.className='row';
const rows=FF.el('div');rows.className='cuts';
const caption=FF.el('b','Монтаж');
const ratio=FF.el('select');ratio.setAttribute('aria-label','Размер экспорта');
for(const value of ['1280×720','720×1280','720×720'])ratio.add(new Option(value,value));
const start=FF.button('Экспорт видео',()=>renderMovie().catch(error=>FF.note(error.message)));
start.className='primary';
const result=FF.el('div');result.className='row';
const progress=FF.el('progress');progress.hidden=true;
const stop=FF.button('Отменить',()=>controller?.abort());stop.hidden=true;
let controller,output;
bar.append(caption,ratio,start,stop,progress);timeline.append(bar,rows,result);
FF.$('box').before(timeline);
const insert=FF.button('＋ В монтаж',()=>enqueue(FF.selected));
const toggle=FF.button('Монтаж',()=>{timeline.hidden=!timeline.hidden;refresh()});
FF.$('focusMode').before(toggle);FF.$('turn').before(insert);
function mediaReady(media,event,signal){return new Promise((resolve,reject)=>{
 const cleanup=()=>{clearTimeout(timer);media.removeEventListener(event,done);media.removeEventListener('error',fail);signal?.removeEventListener('abort',fail)};
 const done=()=>{cleanup();resolve()};const fail=()=>{cleanup();reject(Error(signal?.aborted?'Экспорт отменён':'Не удалось прочитать материал'))};
 const timer=setTimeout(fail,20000);media.addEventListener(event,done);media.addEventListener('error',fail);signal?.addEventListener('abort',fail);
 if(signal?.aborted)fail();
})}
async function enqueue(asset){
 if(!asset||asset.kind==='audio')return FF.note('Сначала выберите фото или видео в материалах.');
 let duration=3;
 if(asset.kind==='video'){
 const v=FF.el('video');v.preload='metadata';v.src=asset.url;
 try{await mediaReady(v,'loadedmetadata');duration=v.duration;if(!Number.isFinite(duration)||duration<=0)throw Error('Не удалось определить длительность')}catch(e){return FF.note(e.message)}finally{v.removeAttribute('src');v.load()}
 }
 clips.push({file:asset.file,video:asset.kind==='video',from:0,to:duration,max:duration});timeline.hidden=false;refresh();FF.note('Сцена добавлена. Исходник остаётся без изменений.');
}
function seconds(n){return Number(n.toFixed(3))}
function valid(c){return Number.isFinite(c.from)&&Number.isFinite(c.to)&&c.from>=0&&c.to-c.from>=0.05&&c.to<=(c.video?c.max:600)}
function totals(){const good=clips.length&&clips.every(valid);start.disabled=!good||!!controller;caption.textContent=good?'Монтаж · '+seconds(clips.reduce((sum,c)=>sum+c.to-c.from,0))+' с':'Монтаж';}
function refresh(){rows.replaceChildren();if(!clips.length)rows.append(FF.el('small','Выберите фото или видео слева и нажмите «В монтаж». Время задаётся в секундах.'));
 clips.forEach((c,i)=>{
 const row=FF.el('div');row.className='cut';const name=FF.el('span',(i+1)+'. '+c.file.name);name.title=c.file.name;row.append(name);
 for(const k of c.video?['from','to']:['to']){
 const input=FF.el('input');input.type='number';input.step='any';input.min='0';input.max=String(c.video?c.max:600);input.value=String(c[k]);
 input.oninput=()=>{c[k]=input.valueAsNumber;row.classList.toggle('invalid',!valid(c));totals()};row.append(FF.field(c.video?(k==='from'?'От, с':'До, с'):'Длина, с',input))}
 const up=FF.button('↑',()=>{[clips[i-1],clips[i]]=[clips[i],clips[i-1]];refresh()});up.disabled=i===0;up.title='Сдвинуть раньше';
 const down=FF.button('↓',()=>{[clips[i+1],clips[i]]=[clips[i],clips[i+1]];refresh()});down.disabled=i===clips.length-1;down.title='Сдвинуть позже';
 const remove=FF.button('×',()=>{clips.splice(i,1);refresh()});remove.title='Убрать сцену';row.append(up,down,remove);row.classList.toggle('invalid',!valid(c));rows.append(row)
 });totals()}
async function renderMovie(){
 if(controller||!clips.length||!clips.every(valid))return;
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream||!window.AudioContext)throw Error('Откройте редактор в актуальном Edge или Chrome');
 const mime=['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
 if(!mime)throw Error('Нет поддерживаемого кодека экспорта');
 const plan=clips.map(c=>({...c}));const canvas=FF.el('canvas');[canvas.width,canvas.height]=ratio.value.split('×').map(Number);const ctx=canvas.getContext('2d');
 const audio=new AudioContext();const audioOut=audio.createMediaStreamDestination();const stream=canvas.captureStream(30);stream.addTrack(audioOut.stream.getAudioTracks()[0]);
 const blobs=[];let recorder,failed=false,finished;
 controller=new AbortController();const signal=controller.signal;progress.hidden=stop.hidden=false;progress.max=plan.reduce((s,c)=>s+c.to-c.from,0);progress.value=0;totals();
 const hide=()=>{if(document.hidden)controller?.abort()};document.addEventListener('visibilitychange',hide);
 try{
 await audio.resume();recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});
 recorder.ondataavailable=e=>{if(e.data.size)blobs.push(e.data)};recorder.onerror=()=>{failed=true;controller?.abort()};finished=new Promise(resolve=>recorder.onstop=resolve);
 FF.note('Запись в реальном времени. Оставьте вкладку открытой. Изменения монтажа применятся при следующем экспорте.');
 let elapsed=0;
 for(const c of plan){
 const src=FF.el(c.video?'video':'img'),url=URL.createObjectURL(c.file);let source;
 try{
 if(c.video){src.playsInline=true;src.preload='auto'}src.src=url;
 await mediaReady(src,c.video?'loadeddata':'load',signal);
 if(c.video){if(c.from>0){src.currentTime=c.from;await mediaReady(src,'seeked',signal)}source=audio.createMediaElementSource(src);source.connect(audioOut)}
 const w=src.videoWidth||src.naturalWidth,h=src.videoHeight||src.naturalHeight,scale=Math.min(canvas.width/w,canvas.height/h);
 function draw(){ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(src,(canvas.width-w*scale)/2,(canvas.height-h*scale)/2,w*scale,h*scale)}
 draw();if(c.video)await src.play();if(signal.aborted)throw Error('Экспорт отменён');
 if(recorder.state==='inactive')recorder.start(1000);else recorder.resume();
 const began=performance.now(),length=c.to-c.from;
 await new Promise((resolve,reject)=>{
 function frame(){if(signal.aborted||src.error)return reject(Error(failed?'Ошибка кодирования':'Экспорт прерван'));
 const wall=(performance.now()-began)/1000,at=c.video?src.currentTime-c.from:wall;
 if(wall>length+10)return reject(Error('Видео не воспроизводится'));
 progress.value=elapsed+Math.min(length,at);draw();if(at>=length||src.ended)resolve();else requestAnimationFrame(frame)}frame()});
 recorder.pause();elapsed+=length;
 }finally{if(c.video){src.pause();source?.disconnect();src.removeAttribute('src');src.load()}URL.revokeObjectURL(url)}
 }
 recorder.stop();await finished;if(failed||!blobs.length)throw Error('Нет записанных кадров');
 const ext=mime.includes('mp4')?'mp4':'webm';const file=new File(blobs,['FRAME-',Date.now(),'.',ext].join(''),{type:mime.split(';')[0]});
 if(output)URL.revokeObjectURL(output);output=URL.createObjectURL(file);const link=FF.el('a','Скачать '+ext.toUpperCase());link.href=output;link.download=file.name;
 result.replaceChildren(link,FF.button('Открыть результат',()=>FF.add([file])));FF.note('Ролик записан. Скачайте его до закрытия вкладки.');
 }finally{document.removeEventListener('visibilitychange',hide);if(recorder&&recorder.state!=='inactive')recorder.stop();stream.getTracks().forEach(t=>t.stop());audio.close();controller=null;stop.hidden=progress.hidden=true;totals()}
}
refresh();
})();