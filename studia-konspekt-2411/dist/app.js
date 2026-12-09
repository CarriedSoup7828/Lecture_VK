import {watch as watchLecture} from './lecture-flow.js';
import {ico} from './icons.js';
import {steps,wc,clean,subtitle,structure,coverage,version,seed,snapshot} from './core.js';
import {all,save,getMedia} from './db.js';
import {wave} from './wave.js';
import {exportLectureSource,exportText,comparison} from './output.js';
const app=document.getElementById('app'),overlay=document.getElementById('overlay');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=s=>document.querySelector(s);
const attr=(k,v)=>` data-${k}="${esc(v)}"`;
const button=(act,label,icon='',cls='btn',more='')=>`<button type="button" class="${cls}" data-act="${act}"${more}>${icon?ico(icon,16):''}${label}</button>`;
const tile=(icon,c='',s=20)=>`<span class="tile ${c}">${ico(icon,s)}</span>`;
const statuses=['Материал','Расшифровка','В редактуре','Структура','Проверка','Готово'];
const stageLabels=['Материал','Расшифровка','Редактор','Темы','Проверка','Экспорт'];
const hue=l=>l.id==='example-2'?'violet':l.id==='example-3'?'mint':l.kind==='video'?'violet':'';
let lectures=[],view='home',lec=null,step=0,pathId='',q='',filter='all',mobile=false,tab='lecture',historyId='',compareId='',modelJob=null,observer=null,mediaUrl='',renderSeq=0,importDraft=null,toastTimer,modalKind='',focusBefore;
let exportType='lecture',format='md';
function sorted(){return lectures.slice().sort((a,b)=>b.updated-a.updated)}
function date(t,time=false){return new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',...(time?{hour:'2-digit',minute:'2-digit'}:{year:'numeric'})}).format(t).replace(' г.','')}
function day(t){const d=new Date(t),n=new Date();if(d.toDateString()===n.toDateString())return 'Сегодня';n.setDate(n.getDate()-1);if(d.toDateString()===n.toDateString())return 'Вчера';return date(t)}
function notice(text){const n=$('#notices');n.innerHTML='<div class="toast">'+esc(text)+'</div>';clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.innerHTML='',3500)}
function readRoute(){const [page,id,st]=location.hash.replace(/^#\/?/,'').split('/');view=['library','history','lecture'].includes(page)?page:'home';pathId=id||'';lec=lectures.find(x=>x.id===id)||null;if(view==='lecture'&&!lec)view='home';step=lec?Math.max(0,Math.min(5,st!==undefined&&/^[0-5]$/.test(st)?Number(st):lec.stage)):0;if(view==='history')historyId=id||'';}
function go(hash){if(location.hash==='#/'+hash){readRoute();render()}else location.hash='/'+hash}
function openL(l,s=l.stage){go('lecture/'+l.id+'/'+s)}
function brand(){return `<button class="brand" data-act="home"><img src="./logo.svg" width="42" height="42" alt=""><span><strong>Лектория</strong><small>Студия лекций</small></span></button>`}
function navbtn(action,label,icon,count=''){return button(action,`${label}${count!==''?`<span class="count">${count}</span>`:''}`,icon,'navbtn '+(view===action?'on':''))}
function shell(content){
 const list=sorted(),name={home:'Обзор',library:'Мои лекции',history:'История версий',lecture:lec?.title}[view];
 return `<div class="scrim ${mobile?'show':''}" data-act="menu"></div><aside class="leftbar ${mobile?'open':''}" aria-label="Навигация">${brand()}<nav class="nav-group"><div class="kicker">Рабочее пространство</div>${navbtn('home','Обзор','grid')}${navbtn('library','Мои лекции','books',list.length)}${navbtn('history','История версий','history')}</nav>
 <div class="nav-recent"><div class="kicker">Недавние лекции</div>${list.slice(0,3).map((l,i)=>`<button class="recentlink" data-act="open"${attr('id',l.id)} title="${esc(l.title)}"><i class="dot c${i}"></i><span>${esc(l.title)}</span></button>`).join('')}</div>
 <div class="device"><span class="device-icon">${ico('monitor',19)}</span><div><b>Моё устройство</b><small>Локальное хранилище</small></div></div></aside>
 <main class="shell"><header class="topbar"><div class="crumbs">${button('menu','','menu','iconbtn mobile-toggle',' aria-label="Меню"')}<button data-act="home">Студия</button><span class="sep">${ico('chevron',13)}</span>${view==='lecture'?`<button data-act="library">Мои лекции</button><span class="sep">${ico('chevron',13)}</span>`:''}<span class="last">${esc(name)}</span></div><span class="local"><i></i>Локальный режим</span></header><div class="workspace">${content}</div></main>`;
}
function pagehead(title,sub,action=''){return `<div class="heading-row"><div><h1>${esc(title)}</h1>${sub?`<p class="sub">${esc(sub)}</p>`:''}</div>${action}</div>`}
const newButton=()=>button('new','<span>Новая лекция</span>','plus','btn primary newbtn',' aria-label="Новая лекция"');
function dropzone(){return `<button type="button" class="dropzone" data-act="choose"><span class="up-ico">${ico('cloudup',25)}</span><strong>Перетащите файл или <span class="linkish">выберите его</span></strong><span class="hint">MP4, WebM, MP3, WAV, TXT, SRT, VTT</span></button>`}
function dashboard(){
 const list=sorted(),l=list.find(x=>!x.demo&&x.stage<5)||list.find(x=>x.stage<5)||list[0];
 const hero=l?`<section class="hero"><div class="hero-art" aria-hidden="true"><canvas></canvas></div><div class="hero-copy"><div class="hero-label">${ico('wave',15)} Текущая лекция</div><h2>${esc(l.title)}</h2><div class="meta"><span>${ico('book',15)}${esc(l.subject||(l.kind==='video'?'Видеоматериал':'Расшифровка'))}</span><span class="mid">·</span><span>${ico('edit',14)}${steps[l.stage]}</span></div>${button('open','Продолжить работу','play','btn hero-cta',attr('id',l.id))}</div></section>`:'';
 return pagehead('Рабочая область','Ваши материалы, лекции и этапы подготовки.',newButton())+hero+
 `<div class="twocol"><section class="panel toolcard"><div class="panel-title">${tile('upload')}<h2>Добавить материал</h2></div>${dropzone()}<div class="import-foot">${button('paste','Вставить текст расшифровки','text','textbtn')}</div></section>
 <section class="panel toolcard"><div class="panel-title">${tile('network','violet')}<h2>Рабочий процесс</h2></div><ol class="flow-list">${['Загрузка материала','Расшифровка','Редактирование','Темы и вопросы','Проверка полноты','Экспорт лекции'].map((s,i)=>`<li><span class="stepnum">${i+1}</span>${s}</li>`).join('')}</ol><div class="flow-note">${ico('shield',15)} Материалы обрабатываются на устройстве</div></section></div>
 <div class="section-head"><h2>Недавние лекции</h2>${button('library','Все лекции','','textbtn')}</div>${table(list.slice(0,4))}`;
}
function table(list){return `<div class="panel tablewrap"><table class="lecture-table"><thead><tr><th scope="col">Название лекции</th><th scope="col">Этап работы</th><th scope="col">Изменено</th><th scope="col" aria-label="Открыть"></th></tr></thead><tbody>${list.map(l=>`<tr><td><button class="row-title" data-act="open"${attr('id',l.id)}>${tile(l.kind==='video'?'video':l.id==='example-2'?'wave':l.id==='example-3'?'book':'file',hue(l)+' lg',19)}<span><strong>${esc(l.title)}</strong><small>${esc(l.subject||(l.kind==='video'?'Видеоматериал':'Текстовая расшифровка'))}</small></span></button></td><td><span class="status s${l.stage}">${statuses[l.stage]}</span></td><td class="datecell">${day(l.updated)}</td><td>${button('open','','chevron','iconbtn rowopen',attr('id',l.id)+' aria-label="Открыть лекцию"')}</td></tr>`).join('')}</tbody></table>${list.length?'':'<div class="empty">Подходящих лекций пока нет.</div>'}</div>`}
function libraryItems(){const s=q.trim().toLocaleLowerCase('ru');return sorted().filter(l=>(filter==='all'||(filter==='done'?l.stage===5:l.stage<5))&&[l.title,l.subject,l.file].join(' ').toLowerCase().includes(s))}
function library(){return pagehead('Мои лекции','Материалы и сохранённые лекции на этом устройстве.',newButton())+
 `<div class="library-tools"><div class="tabs">${[['all','Все'],['work','В работе'],['done','Готовые']].map(([v,n])=>button('filter',n,'',filter===v?'active':'',attr('value',v))).join('')}</div><label class="searchbox">${ico('search',16)}<input id="search" aria-label="Найти лекцию" placeholder="Найти лекцию" value="${esc(q)}"></label></div><div id="library-list">${table(libraryItems())}</div>`}
function history(){
 const items=lectures.filter(l=>!historyId||l.id===historyId).flatMap(l=>l.versions.map(v=>({l,v}))).sort((a,b)=>b.v.at-a.v.at);
 return pagehead('История версий','Откройте сохранённую редакцию, чтобы просмотреть или восстановить её.')+`<label class="field" style="max-width:360px;margin:0 0 16px">Лекция<select id="history-filter"><option value="">Все лекции</option>${sorted().map(l=>`<option value="${esc(l.id)}" ${l.id===historyId?'selected':''}>${esc(l.title)}</option>`).join('')}</select></label><section class="panel">${items.map(({l,v})=>`<div class="history-item">${tile('history',hue(l))}<div class="grow wraph"><b>${esc(l.title)}</b><small>${esc(v.label)} · ${date(v.at,true)}</small></div>${button('version-view','Посмотреть','','btn small',attr('id',l.id)+attr('vid',v.id))}</div>`).join('')||'<div class="empty">Сохранённых версий пока нет.</div>'}</section>`;
}
function stagebar(){return `<nav class="panel stagebar" aria-label="Этапы подготовки">${stageLabels.map((n,i)=>`<button data-act="step" data-value="${i}" class="${i===step?'active':i<lec.stage?'past':''}" ${i===step?'aria-current="step"':''}><span class="stepnum">${i<lec.stage?ico('check',11):i+1}</span>${n}</button>`).join('')}</nav>`}
function endbar(next,label,extra='',note=''){return `<div class="editor-foot"><div class="saved-note">${ico('disk',15)}${note||'На этом устройстве'}</div><div class="actions">${extra}${next===null?'':button('advance',label,'','btn primary',attr('value',next))}</div></div>`}
function edhead(title,sub,buttons=''){return `<div class="editor-head"><div><h2>${title}</h2>${sub?`<p class="sub">${sub}</p>`:''}</div><div class="actions">${buttons}</div></div>`}
function unavailable(msg,target,label){return `<div class="resultbox"><p>${esc(msg)}</p><div class="vspace">${button('step',label,'','btn',attr('value',target))}</div></div>`}
function editor(){
 const l=lec;
 const head=pagehead(l.title,(l.demo?'Учебный пример · ':'')+(l.subject|| (l.kind==='video'?'Видеоматериал':'Текстовый материал')),`<div class="header-actions">${button('rename','','edit','iconbtn',' aria-label="Изменить название" title="Изменить название"')}${button('lecture-history','Версии','history','btn small')}</div>`);
 let data='';
 if(step===0)data=edhead('Материал лекции','Исходный файл и сведения о лекции.')+`<div class="uploadmeta">${tile(l.kind==='video'?'video':'file',hue(l)+' lg')}<div class="wraph"><b>${esc(l.file||'Вставленный текст')}</b><small>${l.kind==='video'?'Медиафайл':wc(l.source)+' слов в исходнике'}</small></div></div>${l.kind==='video'?'<div id="media-preview"></div>':''}`+endbar(1,'К расшифровке');
 if(step===1){
 data=edhead('Расшифровка',l.kind==='video'?'Речь распознаётся на устройстве. Используется модель на вашем компьютере.':'Исходный текст доступен для сверки на следующих этапах.');
 if(l.source)data+=`<div class="overview-line">${wc(l.source)} слов · Исходный текст</div><textarea class="editor readonly" aria-label="Исходный текст" readonly>${esc(l.source)}</textarea>`+endbar(2,'Перейти к редактуре');
 else data+=`<div id="asr-state">${asrState(l)}</div><div class="smallnote vspace">Если у вас уже есть расшифровка этого файла, её можно добавить вручную.</div><div class="vspace">${button('attach-text','Добавить расшифровку','text','btn')}</div>`;
 }
 if(step===2){data=edhead('Редактирование','Очистите речевые повторы и сверьте формулировки с исходником.',l.source?button('compare','Сравнить','split','btn small'):'');
 if(!l.source&&!l.edited)data+=unavailable('Здесь появится текст после обработки записи.',1,'К расшифровке');
 else data+=`<div class="actions">${l.narrative?button('download-tex','Скачать LaTeX','download','btn small'):button('clean','Очистить текст','wand','btn small')}<span class="overview-line" id="word-count">${wc(l.edited)} слов</span></div><label class="field">Редактируемый текст<textarea class="editor" data-edit="edited" placeholder="Введите текст лекции">${esc(l.edited)}</textarea></label>`+endbar(3,'К темам',button('save-version','Сохранить версию','save','btn'));
 }
 if(step===3){data=edhead('Темы и вопросы','Проверьте границы тем, основные мысли и ответы по материалу.',l.sections.length?button('rebuild','Выделить темы заново','network','btn small'):'');
 if(!l.edited.trim())data+=unavailable('Для выделения тем нужен отредактированный текст.',2,'Открыть редактор');
 else if(!l.sections.length)data+=`<div class="resultbox"><p>Выделите темы по тексту. Для каждой темы появятся конспект и вопросы с ответами.</p><div class="vspace">${button('build','Выделить темы','network','btn primary')}</div></div>`;
 else data+=(l.stale?'<div class="alert">Исходная редакция изменилась. Сверьте темы или выделите их заново.</div>':'')+`<div class="tabs">${[['lecture','Лекция'],['notes','Конспект'],['qa','Вопросы и ответы']].map(([v,n])=>button('topic-tab',n,'',tab===v?'active':'',attr('value',v))).join('')}</div>${l.sections.map((s,i)=>topicEditor(s,i)).join('')}`+endbar(4,'Проверить полноту',button('save-version','Сохранить версию','save','btn'));}
 if(step===4){data=edhead('Проверка полноты','Сопоставьте исходные фрагменты с текстом полной лекции.');
 if(!l.sections.length)data+=unavailable('Сначала выделите темы лекции.',3,'Перейти к темам');
 else {const covered=coverage(l.source,l.sections);const hits=covered.filter(p=>p.frac>=.85).length;data+=`<div class="resultbox"><h3>Совпадение ключевых слов</h3><p>В ${hits} из ${covered.length} фрагментов сохранено не менее 85 % значимых слов.</p><p class="smallnote">Оценка лексическая. Проверьте отдельно формулы, отрицания и связи между выводами.</p></div>${covered.map((p,i)=>`<details class="review-detail"><summary>Фрагмент ${i+1} · ${Math.round(p.frac*100)} % совпадений</summary><p class="article">${esc(p.text)}</p></details>`).join('')}<div class="actions vspace">${button('compare-final','Сравнить с полной лекцией','split','btn')}</div><label class="checkrow"><input id="reviewed" type="checkbox" ${l.reviewed?'checked':''}><span>Я сверил темы, вопросы и выводы с исходным материалом</span></label>`+endbar(5,'К экспорту');}}
 if(step===5){data=edhead('Экспорт лекции','Выберите содержание и формат итогового файла.');
 if(!l.sections.length)data+=unavailable('Для экспорта сформируйте структуру лекции.',3,'Перейти к темам');
 else if(!l.reviewed)data+=unavailable('Завершите сверку с исходником перед экспортом.',4,'Открыть проверку');
 else data+=`<div class="formgrid"><label class="field">Содержание<select id="export-type">${[['lecture','Полная лекция'],['notes','Краткий конспект'],['qa','Вопросы и ответы']].map(([v,n])=>`<option value="${v}" ${exportType===v?'selected':''}>${n}</option>`).join('')}</select></label><label class="field">Формат<select id="format">${[['md','Markdown (.md)'],['txt','Обычный текст (.txt)'],['tex','LaTeX (.tex)']].map(([v,n])=>`<option value="${v}" ${format===v?'selected':''}>${n}</option>`).join('')}</select></label></div><div class="export-preview">${esc(exportText(l,exportType,'txt'))}</div>`+endbar(null,'',button('download','Скачать файл','download','btn primary'));}
 if(l.kind==='video' && [1,2].includes(step)) data='<section class="resultbox"><h3>Лекция по записи</h3><div id="lecture-flow" role="status">Проверка сохранённых фрагментов…</div></section>'+data;
 return head+stagebar()+`<section class="panel editor-panel">${data}</section>`;
}
function topicEditor(s,i){
 const input=(field,label,val,area=false,j=null)=>`<label class="field">${label}${area?`<textarea`:`<input type="text"`} data-sec="${i}"${attr('key',field)}${j===null?'':attr('qa',j)} ${area?`rows="3">${esc(val)}</textarea>`:`value="${esc(val)}">`}</label>`;
 return `<section class="topicbox"><div class="kicker">Тема ${i+1}</div>${tab==='lecture'?input('title','Заголовок',s.title)+input('body','Текст лекции',s.body,true):`<h3 class="vspace">${esc(s.title)}</h3>`}${tab==='notes'?input('summary','Краткий конспект',s.summary,true):''}${tab==='qa'?s.qa.map((p,j)=>input('q','Вопрос',p.q,false,j)+input('a','Ответ из материала',p.a,true,j)).join(''):''}</section>`;
}
function render(){renderSeq++;observer?.disconnect();if(mediaUrl){URL.revokeObjectURL(mediaUrl);mediaUrl=''}app.innerHTML=shell(view==='home'?dashboard():view==='library'?library():view==='history'?history():editor());if(view==='home')observer=wave($('.hero-art canvas'));if(view==='lecture'&&step===0&&lec.kind==='video')showMedia(lec.id,renderSeq);watchLecture(lec,{getMedia,apply:applyLecture,manual:manualBoard})}
async function showMedia(id,seq){const blob=await getMedia(id);if(seq!==renderSeq||!blob)return;mediaUrl=URL.createObjectURL(blob);const el=document.createElement(blob.type.startsWith('audio/')?'audio':'video');el.controls=true;el.preload='metadata';el.className='mediaelement';el.src=mediaUrl;$('#media-preview')?.append(el)}
const allowedFiles='.mp4,.webm,.mov,.m4v,.mkv,.mp3,.wav,.m4a,.ogg,.flac,.txt,.md,.srt,.vtt';
function modal(kind,title,html,wide=false){
 if(!modalKind)focusBefore=document.activeElement;
 modalKind=kind;overlay.innerHTML=`<div class="overlay-back"><section class="dialog ${wide?'wide':''}" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${button('close','','x','iconbtn',' aria-label="Закрыть"')}</div>${html}</section></div>`;
 document.body.style.overflow='hidden';requestAnimationFrame(()=>overlay.querySelector('input:not([type=file]), textarea, button')?.focus());
}
function closeModal(){modalKind='';overlay.innerHTML='';document.body.style.overflow='';if(focusBefore?.isConnected)focusBefore.focus();focusBefore=null;}
function errorText(msg){const el=$('#modal-error');if(el){el.innerHTML=msg?`<div class="alert" role="alert">${esc(msg)}</div>`:''}else notice(msg)}
async function projectVideos(){
 const r=await fetch('/api/videos');if(!r.ok)throw Error();const videos=await r.json();
 modal('project','Видео из папки Videos',`<label class="field">Запись<select id="project-video">${videos.map((f,i)=>`<option value="${i}">${esc(f.relative)}</option>`).join('')}</select></label><p class="smallnote">Видео будет прочитано с диска без копирования в браузер.</p><div class="dialog-foot">${button('close','Отмена')}<button id="use-project-video" class="btn primary" ${videos.length?'':'disabled'}>Открыть для расшифровки</button></div>`);
 $('#use-project-video').onclick=async e=>{e.target.disabled=true;try{const f=videos[+$('#project-video').value];let l=lectures.find(x=>x.localFile?.relative===f.relative&&x.localFile.modified===f.modified&&x.localFile.size===f.size);if(!l){const now=Date.now();l={id:crypto.randomUUID(),title:f.name.replace(/\.[^.]+$/,''),file:f.name,kind:'video',subject:'',source:'',edited:'',sections:[],reviewed:false,stage:1,created:now,updated:now,versions:[],demo:false,localFile:f};version(l,'Материал добавлен');await save(l);lectures.push(l)}closeModal();openL(l,1)}catch{notice('Не удалось сохранить лекцию.');e.target.disabled=false}};
}
function renderImport(){
 const d=importDraft;const paste=d.mode==='paste';
 modal('import','Новая лекция',`<div class="tabs">${button('import-mode','Из файла','upload',paste?'':'active',attr('value','file'))}${button('import-mode','Вставить текст','text',paste?'active':'',attr('value','paste'))}</div>
 ${paste?`<label class="field">Исходная расшифровка<textarea id="paste-text" rows="6" placeholder="Вставьте текст учебной записи">${esc(d.text)}</textarea></label>`:
 d.file?`<div class="filechosen">${ico('file',19)}<span class="grow">${esc(d.file.name)}</span>${button('choose','Сменить','','textbtn')}</div>`:dropzone()}
 <label class="field">Название лекции<input id="new-title" maxlength="180" placeholder="Например, фазовые переходы" value="${esc(d.title)}"></label>
 ${!paste?button('project-videos','Выбрать из папки Videos','folder','textbtn vspace'):''}<div id="modal-error"></div><div class="dialog-foot">${button('close','Отмена')}${button('create','Создать лекцию','plus','btn primary')}</div>`);
}
function startImport(mode='file',file=null){importDraft={mode,file,text:'',title:file?file.name.replace(/\.[^.]+$/,''):''};renderImport()}
function readDraft(){if(!importDraft)return;if($('#new-title'))importDraft.title=$('#new-title').value;if($('#paste-text'))importDraft.text=$('#paste-text').value;}
function chooseFile(attach=false){
 const inp=document.createElement('input');inp.type='file';inp.accept=attach?'.txt,.srt,.vtt,.md':allowedFiles;inp.className='file-input';document.body.append(inp);inp.onchange=async()=>{const f=inp.files?.[0];inp.remove();if(!f)return;try{if(attach){const s=subtitle(await f.text(),f.name);$('#manual-text').value=s;return}await selectFile(f)}catch{errorText('Файл не удалось прочитать. Выберите его повторно.')}};inp.oncancel=()=>inp.remove();inp.click();
}
async function selectFile(f){
 if(!allowedFiles.split(',').includes('.'+f.name.split('.').pop().toLowerCase())){notice('Выберите учебное видео, аудио или текстовый файл поддерживаемого формата.');return}
 if(modalKind==='import'){readDraft();if(!importDraft.title||importDraft.title===importDraft.file?.name.replace(/\.[^.]+$/,''))importDraft.title=f.name.replace(/\.[^.]+$/,'');importDraft.mode='file';importDraft.file=f;renderImport()}else startImport('file',f);
}
let creating=false;
async function createLecture(){
 if(creating)return;readDraft();const d=importDraft,f=d.mode==='file'?d.file:null;
 if(d.mode==='file'&&!f)return errorText('Выберите файл с материалом.');
 const media=!!(f&&!/\.(txt|md|srt|vtt)$/i.test(f.name));creating=true;
 try{const source=media?'':f?subtitle(await f.text(),f.name):d.text.trim();
 if(!media&&!source.trim())return errorText('Добавьте текст расшифровки.');
 const now=Date.now();const l={id:crypto.randomUUID(),title:d.title.trim()||f?.name.replace(/\.[^.]+$/,'')||source.split(/\s+/).slice(0,7).join(' '),file:f?.name||'Вставленный текст',kind:media?'video':'text',subject:'',source,edited:source,sections:[],reviewed:false,stage:media?0:1,created:now,updated:now,versions:[],demo:false};
 version(l,'Материал добавлен');await save(l,media?f:null);lectures.push(l);closeModal();openL(l);notice('Лекция создана');
 }catch(e){errorText(e.name==='QuotaExceededError'?'Недостаточно места на устройстве для этого файла.':'Не удалось сохранить материал. Проверьте доступное место и разрешение на хранение данных.')}finally{creating=false}
}
const timers=new Map(),queues=new Map();
function persist(l){const copy=structuredClone(l);const task=(queues.get(l.id)||Promise.resolve()).catch(()=>{}).then(()=>save(copy));queues.set(l.id,task);return task}
function record(l,label){clearTimeout(timers.get(l.id));timers.delete(l.id);l.updated=Date.now();version(l,label);return persist(l)}
function draft(l){
 l.updated=Date.now();clearTimeout(timers.get(l.id));const last=l.versions.at(-1);
 if(last?.label==='Автосохранение'&&Date.now()-last.at<60000){last.data=snapshot(l);last.at=l.updated}else version(l,'Автосохранение');
 const n=$('.saved-note');if(n)n.textContent='Сохранение…';
 const task=persist(l);task.then(()=>{if(n?.isConnected&&queues.get(l.id)===task)n.innerHTML=ico('check',15)+' Сохранено на устройстве'}).catch(()=>notice('Не удалось сохранить правки на устройстве. Проверьте свободное место.'));
}
function editText(value){
 const l=lec;l.edited=value;l.reviewed=false;l.stale=!!l.sections.length;l.stage=Math.min(2,l.stage);draft(l);const el=$('#word-count');if(el)el.textContent=wc(value)+' слов';
}
function editSection(el){const l=lec,s=l.sections[Number(el.dataset.sec)],key=el.dataset.key;
 if(el.hasAttribute('data-qa'))s.qa[Number(el.dataset.qa)][key]=el.value;else s[key]=el.value;l.reviewed=false;l.stage=Math.min(l.stage,3);draft(l)}
function compare(final=false){const l=lec,edited=final?l.sections.map(s=>s.body).join('\n\n'):l.edited;const [a,b]=comparison(l.source,edited);
 modal('compare','Сравнение текстов',`<p class="smallnote">Красным выделены удалённые слова, зелёным — добавленные.</p><div class="split vspace"><div class="comparecol"><h3>Исходная расшифровка</h3><p>${a}</p></div><div class="comparecol"><h3>${final?'Полная лекция':'После редактирования'}</h3><p>${b}</p></div></div>`,true);
}
function versionView(id,vid){const l=lectures.find(x=>x.id===id),v=l?.versions.find(x=>x.id===vid);if(!v)return;const d=v.data;
 modal('version',v.label,`<div class="smallnote">${esc(l.title)} · ${date(v.at,true)}</div><div class="comparecol vspace"><h3>${esc(d.title)}</h3><p>${esc(d.sections.length?exportText(d,'lecture','txt'):d.edited||d.source||d.file)}</p></div><p class="smallnote vspace">При восстановлении текущая редакция также останется в истории.</p><div class="dialog-foot">${button('close','Закрыть')}${button('restore','Восстановить версию','history','btn primary',attr('id',id)+attr('vid',vid))}</div>`,true);
}
async function restore(id,vid){const l=lectures.find(x=>x.id===id),v=l?.versions.find(x=>x.id===vid);if(!v)return;
 version(l,'До восстановления');Object.assign(l,{figures:{},narrative:false},structuredClone(v.data));await record(l,'Восстановлена версия');closeModal();openL(l);notice('Версия восстановлена');
}
async function buildTopics(){if(!lec.edited.trim())return notice('Для выделения тем нужен текст.');version(lec,'До выделения тем');lec.sections=structure(lec.edited);lec.reviewed=false;lec.stale=false;lec.stage=3;await record(lec,'Темы выделены');tab='lecture';closeModal();render()}
async function advance(s){const l=lec;if(s===2&&!l.source.trim())return notice('Сначала добавьте расшифровку.');if(s===3&&!l.edited.trim())return notice('Текст для структурирования пуст.');
 if(s===4&&(!l.sections.length||l.sections.some(x=>!x.title.trim()||!x.body.trim())))return notice('Заполните заголовки и текст всех тем.');
 if(s===5&&!l.reviewed)return notice('Подтвердите сверку материала перед экспортом.');
 if(s===3&&!l.sections.length){l.sections=structure(l.edited);l.stale=false}
 l.stage=Math.max(l.stage,s);await record(l,'Переход к этапу «'+steps[s]+'»');openL(l,s);
}
function asrState(l){if(modelJob?.id===l.id)return `<div class="progress-msg" role="status">${esc(modelJob.msg)}</div>${button('asr-cancel','Остановить распознавание','','btn small')}`;return `<div class="resultbox"><h3>Локальный Whisper Medium</h3><p class="smallnote">Студия использует модель из установленного Buzz. Готовый текст сохраняется каждые три минуты записи.</p><div class="vspace">${button('asr','Начать расшифровку','wave','btn primary')}</div></div>`}
function showJob(){if(view==='lecture'&&step===1&&$('#asr-state'))$('#asr-state').innerHTML=asrState(lec)}
async function transcribe(l){
 if(modelJob)return notice('Расшифровка уже открыта.');
 const job={id:l.id,msg:'Подключение к локальному движку…'};modelJob=job;showJob();
 const endpoint=action=>'/api/'+action+'/'+encodeURIComponent(l.id);
 const post=async(act,body)=>{const res=await fetch(endpoint(act),{method:'POST',headers:{'X-Lektoriya':'1'},body});const d=await res.json();if(!res.ok||d.error)throw Error(d.error||'Ошибка локального сервера');return d};
 job.cancel=()=>post('stop').catch(()=>notice('Не удалось передать остановку серверу.'));
 const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
 try{
 if(location.protocol==='file:')throw Error('Закройте эту вкладку и запустите Start_Lektoriya.cmd в папке Web_Lectures.');
 const status=async()=>{const r=await fetch(endpoint('status'),{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Локальный сервер недоступен');return r.json()};
 let s=await status();
 if(!s.done&&(!s.stage||s.error)){
 const file=l.localFile||await getMedia(l.id);if(!file)throw Error('Файл отсутствует в хранилище браузера.');
 let d=await post('start',JSON.stringify({name:l.file,size:file.size,modified:file.modified||file.lastModified||0}));
 if(d.upload){if(l.localFile)throw Error('Исходный файл перемещён или изменён. Выберите его заново.');job.msg='Копирование файла на локальный сервер…';showJob();await post('file',file)}
 s=await status();
 }
 let began=Date.now();while(!s.done){
 if(s.error)throw Error(s.error);if(!s.stage)throw Error('Процесс прерван. Запустите снова для продолжения.');
 job.msg=`${s.stage} · сохранено ${stamp(s.seconds||0)}${s.pid?' · PID '+s.pid:''}${s.stage==='Whisper Medium'?' · фрагмент '+stamp(s.seconds)+'–'+stamp(s.seconds+s.span)+' · '+s.percent+'%':''} · прошло ${stamp((Date.now()-began)/1000)}`;showJob();
 await new Promise(ok=>setTimeout(ok,1500));s=await status();
 }
 l.source=l.edited=s.text;l.stage=1;l.sections=[];l.reviewed=false;await record(l,'Речь распознана локально');modelJob=null;render();notice('Расшифровка готова');
 }catch(e){modelJob=null;showJob();showAsrError(l,e.message)}
}
function showAsrError(l,msg){if(view==='lecture'&&lec?.id===l.id&&$('#asr-state'))$('#asr-state').insertAdjacentHTML('afterbegin',`<div class="alert" role="alert">${esc(msg)}</div>`);else notice(msg)}
function manualText(){modal('attach','Добавить расшифровку',`${button('pick-text','Выбрать текстовый файл','file','btn small')}<label class="field">Исходный текст<textarea id="manual-text" rows="8" placeholder="Вставьте расшифровку этой записи"></textarea></label><div id="modal-error"></div><div class="dialog-foot">${button('close','Отмена')}${button('save-attached','Добавить текст','','btn primary')}</div>`)}
function download(asSource=false){
 const data=asSource?exportLectureSource(lec):exportText(lec,exportType,format);
 const blob=new Blob([data],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 const suffix=asSource?' — конспект.tex':' — '+({lecture:'лекция',notes:'конспект',qa:'вопросы'}[exportType])+'.'+format;
 a.href=url;a.download=(lec.title.replace(/[\\/:*?"<>|]/g,' ').slice(0,120)||'Лекция')+suffix;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);notice('Файл подготовлен к скачиванию');
}
async function manualBoard(lec){const f=lec.localFile||await getMedia(lec.id);const params=new URLSearchParams({id:lec.id,name:lec.file,size:f?.size||0,modified:f?.modified||f?.lastModified||0});location.assign('/board#'+params);}
async function applyLecture(l,result){
 version(l,'До редактуры по доске и речи');
 if(!l.source)l.source=result.source;
 l.edited=result.text;l.figures=result.figures||{};l.narrative=!!result.narrative;
 l.flowApplied=true;l.stale=!!l.sections.length;l.reviewed=false;l.stage=2;
 await record(l,'Лекция собрана по доске и речи');
 if(lec?.id===l.id){openL(l,2);notice('Текст сохранён в редакторе')}
}
async function act(el){const {act:a,id,value,vid}=el.dataset;
 switch(a){
 case 'home':case 'library':case 'history':q='';filter='all';mobile=false;go(a==='home'?'':a);break;
 case 'menu':mobile=!mobile;$('.leftbar')?.classList.toggle('open',mobile);$('.scrim')?.classList.toggle('show',mobile);break;
 case 'open':mobile=false;tab='lecture';{const l=lectures.find(x=>x.id===id);if(l)openL(l)}break;
 case 'project-videos':await projectVideos();break;case 'new':startImport();break;case 'paste':startImport('paste');break;case 'choose':chooseFile();break;
 case 'import-mode':readDraft();importDraft.mode=value;renderImport();break;case 'create':await createLecture();break;
 case 'close':closeModal();break;case 'filter':filter=value;render();break;case 'step':openL(lec,+value);break;
 case 'advance':await advance(+value);break;case 'compare':compare(false);break;case 'compare-final':compare(true);break;
 case 'save-version':await record(lec,'Сохранено вручную');notice('Версия сохранена');break;
 case 'clean':{const t=clean(lec.edited);if(t===lec.edited){notice('Явных речевых повторов не найдено');break}version(lec,'До очистки текста');lec.edited=t;lec.stale=!!lec.sections.length;lec.reviewed=false;lec.stage=2;await record(lec,'Текст очищен');render();notice('Текст очищен. Правки доступны в сравнении.');break}
 case 'rename':modal('rename','Название лекции',`<label class="field">Название<input id="rename-input" maxlength="180" value="${esc(lec.title)}"></label><div id="modal-error"></div><div class="dialog-foot">${button('close','Отмена')}${button('save-name','Сохранить','','btn primary')}</div>`);break;
 case 'save-name':{const title=$('#rename-input').value.trim();if(!title)return errorText('Введите название.');lec.title=title;await record(lec,'Название изменено');closeModal();render();break}
 case 'lecture-history':go('history/'+lec.id);break;case 'version-view':versionView(id,vid);break;case 'restore':await restore(id,vid);break;
 case 'build':await buildTopics();break;
 case 'rebuild':modal('rebuild','Заново выделить темы?',`<p>Будут заново составлены разделы, конспект и вопросы. Текущий вариант сохранится в истории версий.</p><div class="dialog-foot">${button('close','Отмена')}${button('build','Выделить заново','','btn primary')}</div>`);break;
 case 'topic-tab':tab=value;render();break;case 'download':download();break;case 'download-tex':download(true);break;case 'asr':await transcribe(lec);break;
 case 'asr-cancel':modelJob?.cancel();notice('Передана команда остановки');break;
 case 'attach-text':manualText();break;case 'pick-text':chooseFile(true);break;
 case 'save-attached':{const t=$('#manual-text').value.trim();if(!t)return errorText('Добавьте текст расшифровки.');if(modelJob?.id===lec.id){modelJob.cancel();modelJob=null}lec.source=t;lec.edited=t;lec.stage=1;await record(lec,'Расшифровка добавлена');closeModal();render();break}
 }
}
document.addEventListener('click',e=>{if(e.target.classList.contains('overlay-back')){closeModal();return}const el=e.target.closest('[data-act]');if(el)act(el).catch(()=>notice('Действие не завершено. Проверьте доступное место и повторите попытку.'))});
document.addEventListener('input',e=>{const el=e.target;if(el.id==='search'){q=el.value;$('#library-list').innerHTML=table(libraryItems())}else if(el.dataset.edit==='edited')editText(el.value);else if(el.hasAttribute('data-sec'))editSection(el)});
document.addEventListener('change',async e=>{const el=e.target;try{
 if(el.id==='history-filter')go(el.value?'history/'+el.value:'history');
 if(el.id==='reviewed'){lec.reviewed=el.checked;if(!el.checked)lec.stage=Math.min(lec.stage,4);await record(lec,el.checked?'Полнота проверена':'Требуется проверка')}
 if(el.id==='export-type'){exportType=el.value;render()}if(el.id==='format'){format=el.value;render()}
 }catch{notice('Не удалось сохранить изменение на устройстве.')}});
for(const name of ['dragover','dragleave','drop'])document.addEventListener(name,e=>{if(!e.dataTransfer?.types.includes('Files'))return;e.preventDefault();const zone=e.target.closest('.dropzone');if(!zone)return;zone.classList.toggle('over',name==='dragover');if(name==='drop'&&e.dataTransfer.files[0])selectFile(e.dataTransfer.files[0])});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(modalKind)closeModal();else if(mobile){mobile=false;render()}}if(modalKind&&e.key==='Tab'){const els=[...overlay.querySelectorAll('button:not(:disabled),input:not([type=file]),textarea,select')];if(!els.length)return;if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0].focus()}}});
window.addEventListener('hashchange',()=>{closeModal();mobile=false;readRoute();render();window.scrollTo(0,0)});
async function init(){try{lectures=await all();if(!lectures.length){lectures=seed();await Promise.all(lectures.map(l=>save(l)))}readRoute();render()}catch{app.innerHTML='<main class="errbox"><h1>Хранилище недоступно</h1><p>Разрешите сайту сохранять данные в этом браузере и обновите страницу.</p></main>'}}
init();
