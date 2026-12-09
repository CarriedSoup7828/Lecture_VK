// Only the progress panel is repainted during a long-running job.
let timer, generation=0;
const pending=new Set();
const endpoint=(action,l)=>'/api/lecture-'+action+'/'+encodeURIComponent(l.id);
async function api(action,l,body){
 const options=body===undefined?{}:{method:'POST',headers:{'X-Lektoriya':'1'},body};
 const r=await fetch(endpoint(action,l),options);
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Откройте локальную студию через Start_Lektoriya.cmd.');
 const data=await r.json();
 if(!r.ok)throw Error(data.error||'Сервер не завершил запрос.');
 return data;
}
export function watch(l,services){
 clearTimeout(timer);
 const g=++generation, panel=document.querySelector('#lecture-flow');
 if(!panel)return;
 const valid=()=>g===generation&&panel.isConnected;
 const reset=()=>{panel.replaceChildren()};
 const line=(text)=>{const p=document.createElement('p');p.className='smallnote';p.textContent=text;panel.append(p)};
 const action=(label,handler,primary=false)=>{
   const b=document.createElement('button');b.className='btn '+(primary?'primary':'small');b.textContent=label;
   b.onclick=async()=>{b.disabled=true;try{await handler()}catch(e){if(valid()){line(e.message);b.disabled=false}}};
   panel.append(b);
 };
 const review=()=>{const a=document.createElement('a');a.className='btn small';a.href='/lecture-review#'+encodeURIComponent(l.id);a.textContent='Сверить текст с кадрами';panel.append(a)};
 async function start(rebuild=false){
   if(pending.has(l.id))return;
   pending.add(l.id);
   try{
     reset();line('Подготовка исходной записи…');
     const f=l.localFile||await services.getMedia(l.id);
     const meta={name:l.file,size:f?.size||0,modified:f?.modified||f?.lastModified||0,relative:l.localFile?.relative,rebuild};
     let d=await api('start',l,JSON.stringify(meta));
     if(d.upload){
       if(!f||l.localFile)throw Error('Исходный файл перемещён. Откройте актуальную запись из папки Videos.');
       if(valid())line('Копирование видео на локальный сервер…');
       await api('file',l,f);
     }
   }finally{pending.delete(l.id);if(valid())await poll()}
 }
 const canApply=()=>!l.flowApplied&&!l.sections.length&&(!l.edited||l.edited===l.source);
 async function apply(explicit=false){
   const r=await api('result',l);
   if(!valid())return;
   if(!explicit&&!canApply()){await poll();return}
   await services.apply(l,r);
 }
 async function poll(){
   if(!valid())return;
   try{
     const s=await api('state',l);
     if(!valid())return;
     reset();
     if(pending.has(l.id)){line('Подготовка видео…');timer=setTimeout(poll,1800);return}
     if(s.state==='done'){
       line('Автоматическая редакция сохранена в Web_Lectures/jobs/'+l.id+'/lecture/lecture.md. Ручные правки сохраняются в редакторе этой лекции.');
       if(canApply()){
         await apply();return;
       }
       if(!l.flowApplied||(s.narrative&&!l.narrative))
         action('Перенести в редактор с сохранением версии',()=>apply(true),true);
       if(!s.narrative)action('Собрать по правилам конспекта',()=>start(true));
       review();
       const a=document.createElement('a');a.className='btn small';a.href=endpoint('markdown',l);a.download=l.title+'.md';a.textContent='Скачать автоматическую редакцию';panel.append(a);
       return;
     }
     if(s.state==='running'){
       const seconds=s.since?Math.max(0,Math.floor(Date.now()/1000-s.since)):0;
       line(s.message+(seconds>=5?' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):''));
       if(s.partial)review();
       if(s.stopping)line('Пауза запрошена. Завершается текущая операция.');
       else action('Приостановить после текущей операции',async()=>{await api('stop',l,'{}');if(valid())line('Сохраняется текущая операция…')});
       timer=setTimeout(poll,2200);return;
     }
     if(s.state==='idle')line('Студия запустит Ollama, выберет кадры, сопоставит их с речью и сохранит текст на этапе «Редактор».');
     else line(s.message);
     if(s.partial)review();
     action(s.state==='idle'?'Собрать лекцию':'Продолжить',start,true);
     if(!/\.(mp3|wav|m4a|ogg|flac)$/i.test(l.file))action('Просмотреть интервал вручную',()=>services.manual(l));
   }catch(e){if(valid()){reset();line(e.message);action('Проверить снова',poll)}}
 }
 poll();
}
