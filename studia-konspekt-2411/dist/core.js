const steps=['Загрузка','Расшифровка','Редактирование','Структурирование','Проверка полноты','Экспорт'];
const stepIcons=['upload','wave','edit','network','shield','download'];
const titles=['Фазовые переходы второго рода','Уравнения Максвелла','Основы квантовой механики'];
const topics=['Термодинамика','Электродинамика','Квантовая физика'];
const demoText=[
`Что меняется при фазовом переходе второго рода? Ну, э-э, вблизи критической температуры у системы возникает упорядоченное состояние. Его удобно описывать параметром порядка. Для ферромагнетика таким параметром служит спонтанная намагниченность.

Как ведёт себя намагниченность вблизи точки Кюри? Выше критической температуры при отсутствии внешнего поля равновесная намагниченность равна нулю. При охлаждении ниже точки Кюри она непрерывно возрастает по модулю. Поэтому по поведению намагниченности можно проследить возникновение порядка.

Почему измеряют теплоёмкость? Э-э, теплоёмкость связана со второй производной термодинамического потенциала по температуре. В точке непрерывного перехода эта производная может испытывать скачок или расходиться. Таким образом, измерение теплоёмкости помогает обнаружить переход даже при отсутствии скрытой теплоты.`,
`Что описывает закон Гаусса? Поток электрического поля через замкнутую поверхность связан с суммарным зарядом внутри неё. Выбор поверхности особенно важен при сферической или цилиндрической симметрии.

Как связаны электрическое и магнитное поля? Изменение магнитного потока порождает вихревое электрическое поле. Направление индуцированного тока определяется правилом Ленца.

Зачем нужен ток смещения? Слагаемое с производной электрического поля по времени обеспечивает согласованность уравнения Ампера с законом сохранения заряда. Это можно проследить на примере заряжающегося конденсатора.`,
`Как описывают состояние частицы? В координатном представлении чистое состояние описывается волновой функцией. Квадрат её модуля задаёт плотность вероятности обнаружить частицу в окрестности заданной точки.

Как определить вероятность для интервала? Для этого плотность вероятности интегрируют по выбранному интервалу. Условие нормировки требует, чтобы интеграл по всему пространству равнялся единице.

Как связаны измерение и оператор? Наблюдаемой величине сопоставляют самосопряжённый оператор. Его собственные значения задают возможные результаты измерения. Для дискретного невырожденного спектра вероятности результатов определяются квадратами модулей амплитуд в собственном базисе.`];
function wc(t){return (t.match(/[\p{L}\p{N}]+/gu)||[]).length}
function clean(raw){
 return raw.split(/\n/).map(line=>line
 .replace(/(?<![\p{L}\p{N}])(?:э(?:-э)+|э{2,}|эм-м+|м-м-м+|эмм+)(?![\p{L}\p{N}])[, ]*/giu,'')
 .replace(/(^|[.!?]\s+)(?:ну[, ]+)(?=\p{L})/giu,'$1')
 .replace(/(?<!\p{L})([\p{L}]{3,}(?:\s+[\p{L}]{2,}){0,3})(?:,\s*|\s+)\1(?!\p{L})/giu,'$1')
 .replace(/ {2,}/g,' ').replace(/\s+([,.;!?])/g,'$1').replace(/(^|[.!?]\s+)([а-яё])(?=[а-яё]{2})/gu,(_,a,b)=>a+b.toLocaleUpperCase('ru')).trim()).join('\n').trim();
}
function subtitle(raw, name=''){
 let t=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 if(!/\.(srt|vtt)$/i.test(name)&&!/^WEBVTT|^\d{1,2}:\d{2}.*-->|^\d+\s*\n.*-->/.test(t))return t;
 return t.split(/\n\s*\n/).flatMap(part=>{const lines=part.split('\n');const idx=lines.findIndex(l=>l.includes('-->'));if(idx<0)return [];return [lines.slice(idx+1).join(' ').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').trim()]}).filter(Boolean).join('\n');
}
const stop=new Set('этот этого таком того этом таким при для что как если затем далее или между есть после также здесь почему тогда чтобы через может нам так они эти этой неё него его её все нас иметь является можно например это своей него чем или где какие этих поэтому который которые'.split(' '));
function tokens(s){return (s.toLowerCase().replaceAll('ё','е').match(/[\p{L}\d]+/gu)||[]).filter(w=>!stop.has(w)&&(w.length>2||/\d/.test(w))).map(w=>w.length>6?w.slice(0,-2):w)}
function sentences(s){return (s.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|[.!?…](?!\s|$)[^.!?…]*)*|[.!?…]+/gu)||[]).map(x=>x.trim()).filter(Boolean)}
function shortTitle(p){
 const first=sentences(p)[0]||p;
 if(first.endsWith('?')&&first.length<95)return first;
 const before=first.split(/\s+[—–]\s+| является | называют | описывает | определяется /i)[0].trim();
 if(before!==first&&before.length<80)return before;
 const words=first.replace(/[.!?;:,]+$/,'').split(/\s+/);
 return words.length>9?words.slice(0,8).join(' ')+'…':words.join(' ');
}
function structure(t){
 const blocks=t.split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean);
 const groups=[];
 for(const block of blocks){
  if(/^\[\d+:[0-5]\d\]/.test(block)||(block.length<=1000&&block.split('\n').length<7)){groups.push(block);continue}
  let group='',seen=new Set();
  for(const s of sentences(block)){
   const k=tokens(s),overlap=k.filter(w=>seen.has(w)).length;
   if(group.length>280&&(s.endsWith('?')||!overlap||group.length>680)){groups.push(group);group='';seen=new Set()}
   group+=(group?' ':'')+s;k.forEach(w=>seen.add(w));
  }
  if(group)groups.push(group);
 }
 return groups.map(p=>{
  const prose=p.replace(/^\[\d+:[0-5]\d\]\s*/,'').replace(/^\[\[График \d+\.\d{3}\]\]\s*$/gm,'');
  const ss=sentences(prose), freq=new Map();
  for(const w of tokens(p))freq.set(w,(freq.get(w)||0)+1);
  const ranked=ss.map((s,i)=>({s,i,score:tokens(s).reduce((a,w)=>a+(freq.get(w)||0),0)/Math.sqrt(Math.max(wc(s),1))+(i===0?1:0)})).filter(x=>!x.s.endsWith('?')).sort((a,b)=>b.score-a.score);
  const summary=ranked.slice(0,Math.max(1,Math.ceil(ranked.length/3))).sort((a,b)=>a.i-b.i).map(x=>x.s).join(' ')||ss[0]||prose;
  const title=shortTitle(prose),qa=[];
  ss.forEach((s,i)=>{if(s.endsWith('?')){let end=i+1;while(end<ss.length&&!ss[end].endsWith('?'))end++;qa.push({q:s,a:ss.slice(i+1,end).join(' ')})}});
  if(!qa.length)qa.push({q:'Какова основная мысль раздела «'+title+'»?',a:summary});
  return {title,body:p,summary,qa};
 });
}
function coverage(src,sections){
 const kept=new Set(tokens(sections.map(x=>x.body).join(' ')));
 const chunks=src.split(/\n\s*\n/).filter(x=>x.trim()).flatMap(p=>p.length>1100?sentences(p):[p]);
 return chunks.map(p=>{const keys=[...new Set(tokens(clean(p)))];return {text:p,frac:keys.length?keys.filter(w=>kept.has(w)).length/keys.length:1}});
}
function snapshot(lec){
 const {versions,...s}=lec;return JSON.parse(JSON.stringify(s));
}
function version(lec,label){
 const v=snapshot(lec);lec.versions.push({id:crypto.randomUUID(),at:Date.now(),label,data:v});
}
function seed(){
 const now=Date.now();
 return titles.map((title,i)=>{
 const raw=demoText[i],edited=clean(raw);const date=now-[0,86400000,3*86400000][i];
 const l={id:'example-'+(i+1),title,subject:topics[i],source:raw,edited,sections:i?structure(edited):[],stage:[2,3,5][i],kind:'text',file:['Фазовые переходы.txt','Уравнения Максвелла.txt','Квантовая механика.txt'][i],updated:date,created:date,reviewed:i===2,demo:true,versions:[]};
 const d=snapshot(l);d.stage=1;d.edited=raw;d.sections=[];d.reviewed=false;
 l.versions.push({id:crypto.randomUUID(),at:date-60000,label:'Исходный текст',data:d});
 l.versions.push({id:crypto.randomUUID(),at:date,label:['Редактирование текста','Темы выделены','Лекция проверена'][i],data:snapshot(l)});return l;
 });
}
export {steps,stepIcons,wc,clean,subtitle,structure,coverage,version,seed,snapshot};

