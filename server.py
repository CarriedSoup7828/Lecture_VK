import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
import webbrowser
import board
import lecture_flow
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'studia-konspekt-2411' / 'dist'
DATA = ROOT / 'jobs'
VIDEOS = ROOT.parent / 'Videos'
BUZZ = Path(r'D:\Program Files\Buzz\_internal')
FF = BUZZ / 'ffmpeg.exe'
CLI = BUZZ / 'buzz/whisper_cpp/whisper-cli.exe'
MODELS = Path.home() / 'AppData/Local/Buzz/Buzz/Cache/models'
PORT = 4873
jobs = {}
gate = threading.Lock()
flows = {}
flow_guard = threading.Lock()


def flow_status(folder):
    with flow_guard:
        if folder.name in flows:
            job=flows[folder.name]
            return {**job['status'],'stopping':job['stop'].is_set()}
        path = folder/'lecture'/'state.json'
        if not path.exists():
            return {'state':'idle'}
        state = lecture_flow.read(path)
        if state['state'] == 'running':
            state.update(state='paused', message='Сервер был закрыт. Можно продолжить с сохранённого места.')
        return state


def start_flow(folder, media):
    output = folder/'lecture'
    output.mkdir(exist_ok=True)
    stop = threading.Event()
    active = {'state':'running','message':'Подготовка записи'}
    with flow_guard:
        flows[folder.name] = {'stop':stop,'status':active}
    def worker():
        def status(state, message):
            value = {'state':state,'message':message,'since':time.time()}
            board.save(output/'state.json', value)
            with flow_guard:
                flows[folder.name]['status'] = value
        def check():
            if stop.is_set():
                raise InterruptedError()
        try:
            status('running', 'Подготовка записи')
            lecture_flow.process(folder, media, FF, CLI, MODELS, ROOT.parent/'Transcription/Transcripts',
                                 lambda msg:status('running',msg), check)
            status('done', 'Текст и материалы сверки сохранены.')
        except InterruptedError:
            status('paused','Остановлено. Обработанные кадры и абзацы сохранены.')
        except Exception as exc:
            status('error',str(exc))
        finally:
            with flow_guard:
                flows.pop(folder.name,None)
            board.LOCK.release()
            gate.release()
    threading.Thread(target=worker,daemon=True).start()


def find_media(folder, meta):
    local = folder/'input.media'
    if local.is_file():
        return local
    return next((f for f in VIDEOS.rglob('*') if f.is_file() and f.name==meta.get('name')
                 and f.stat().st_size==meta.get('size')
                 and abs(f.stat().st_mtime*1000-meta.get('modified',0))<3
                 and (not meta.get('relative') or str(f.relative_to(VIDEOS))==meta['relative'])),None)


def receive_media(folder, stream, size):
    if size<=0 or size>shutil.disk_usage(folder).free:
        raise ValueError('Недостаточно места для копирования файла или файл пуст.')
    tmp=folder/'input.part'
    try:
        with tmp.open('wb') as out:
            while size:
                data=stream.read(min(size,1048576))
                if not data:
                    raise ValueError('Копирование прервано.')
                out.write(data)
                size-=len(data)
        path=folder/'input.media'
        tmp.replace(path)
        return path
    finally:
        tmp.unlink(missing_ok=True)

def run_job(j, folder, media):
    state = jobs[j]
    wav = folder / 'chunk.wav'
    output = folder / 'chunk'
    checkpoint = folder / 'progress.json'
    try:
        model = next(MODELS.rglob('ggml-medium.bin'), None)
        if not model or not CLI.exists() or not FF.exists():
            raise ValueError('Не найдены локальные FFmpeg, Whisper или ggml-medium.bin.')
        progress = json.loads(checkpoint.read_text('utf-8')) if checkpoint.exists() else {'seconds':0,'text':''}
        def execute(args, stage):
            if state.get('cancel'): raise InterruptedError()
            with (folder / 'engine.log').open('a', encoding='utf-8') as log:
                with subprocess.Popen([str(x) for x in args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding='utf-8', errors='replace', creationflags=subprocess.CREATE_NO_WINDOW) as proc:
                    state.update(pid=proc.pid, stage=stage, process=proc, percent=0)
                    if state.get('cancel'): proc.terminate()
                    last=''
                    for line in proc.stdout:
                        last=line.strip() or last
                        log.write(line); log.flush()
                        match=re.search(r'progress =\s*(\d+)%',line)
                        if match: state['percent']=int(match[1])
                    rc=proc.wait()
                    state.pop('process',None)
                    if state.get('cancel'): raise InterruptedError()
                    if rc: raise ValueError(stage+' — '+last)
        import wave
        while True:
            start=progress['seconds']
            state['seconds']=start
            execute([FF,'-nostdin','-hide_banner','-loglevel','error','-y','-ss',str(start),'-i',media,'-map','0:a:0','-t','180','-ac','1','-ar','16000','-c:a','pcm_s16le',wav],'Извлечение звука')
            with wave.open(str(wav),'rb') as f: length=f.getnframes()/f.getframerate()
            if not length: break
            state['span']=length
            execute(board.whisper_args(CLI, model, wav, output, text=True), 'Whisper Medium')
            timing=board.cues(output.with_suffix('.srt').read_text('utf-8-sig'),start)
            segments=folder/'timings'
            segments.mkdir(exist_ok=True)
            board.save(segments/f'{int(start)}.json',{'start':start,'end':start+length,'cues':timing})
            part=output.with_suffix('.txt').read_text('utf-8-sig').strip()
            progress={'text':(progress['text']+'\n'+part).strip(),'seconds':start+length}
            tmp=checkpoint.with_suffix('.tmp');tmp.write_text(json.dumps(progress,ensure_ascii=False),'utf-8');tmp.replace(checkpoint)
            if length<179.999: break
        if not progress['text']: raise ValueError('Речь не обнаружена.')
        (folder/'transcript.txt').write_text(progress['text'],'utf-8')
        state.update(stage='Готово',done=True,seconds=progress['seconds'])
    except InterruptedError: state.update(error='Остановлено. Готовые фрагменты сохранены.')
    except Exception as e: state.update(error=str(e))
    finally:
        state.pop('process',None);state['pid']=None
        wav.unlink(missing_ok=True);output.with_suffix('.txt').unlink(missing_ok=True);output.with_suffix('.srt').unlink(missing_ok=True)
        gate.release()

class Handler(BaseHTTPRequestHandler):
    def reply(self,data,status=200,ctype='application/json'):
        b=json.dumps(data,ensure_ascii=False).encode() if ctype=='application/json' else data
        self.send_response(status);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(b)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(b)
    def allowed(self):
        return self.headers.get('Host')==f'127.0.0.1:{PORT}' and self.headers.get('Origin',f'http://127.0.0.1:{PORT}')==f'http://127.0.0.1:{PORT}'
    def do_GET(self):
        if not self.allowed(): return self.reply({},403)
        p=urlsplit(self.path).path
        flow = re.fullmatch(r'/api/lecture-(state|result|index|block|markdown)/([a-zA-Z0-9-]{1,80})(?:/([0-9a-f]{20}))?',p)
        if flow:
            action,j,key=flow.groups()
            folder=DATA/j
            output=folder/'lecture'
            if action=='state':
                return self.reply({**flow_status(folder),'partial':(output/'index.json').is_file(),
                                   'narrative':(output/'figures.json').is_file()})
            if not (output/'index.json').exists():
                return self.reply({'error':'Результат ещё не готов.'},404)
            if action in ('result','markdown'):
                if flow_status(folder)['state']!='done':
                    return self.reply({'error':'Редактура ещё выполняется.'},409)
                if action=='markdown':
                    return self.reply((output/'lecture.md').read_bytes(),ctype='text/plain; charset=utf-8')
                figures = output/'figures.json'
                return self.reply({'text':(output/'lecture.md').read_text('utf-8').strip(),
                                   'source':(output/'speech.txt').read_text('utf-8'),
                                   'figures':lecture_flow.read(figures) if figures.is_file() else {},
                                   'narrative':figures.is_file(),
                                   'path':str(output/'lecture.md')})
            idx=lecture_flow.read(output/'index.json')
            if action=='index':
                return self.reply(idx)
            if key in {b['key'] for b in idx['blocks']}:
                return self.reply(lecture_flow.read(folder/'board'/key/'cards.json'))
            return self.reply({},404)
        if p=='/lecture-review':
            return self.reply((ROOT/'lecture-review.html').read_bytes(),ctype='text/html; charset=utf-8')
        if p=='/board':
            return self.reply((ROOT/'board.html').read_bytes(),ctype='text/html; charset=utf-8')
        if p=='/board-example':
            return self.reply((board.PILOT/'review.html').read_bytes(),ctype='text/html; charset=utf-8')
        pic=re.fullmatch(r'/board-frame/([a-zA-Z0-9-]{1,80})/([0-9a-f]{20})/(\d{4}\.jpg)',p)
        if pic:
            j,key,name=pic.groups()
            f=DATA/j/'board'/key/name
            return self.reply(f.read_bytes(),ctype='image/jpeg') if f.is_file() else self.reply({},404)
        if p=='/api/videos':
            files=[{'name':f.name,'relative':str(f.relative_to(VIDEOS)),'size':f.stat().st_size,'modified':f.stat().st_mtime_ns//1000000} for f in VIDEOS.rglob('*') if f.is_file() and f.suffix.lower() in ('.mp4','.mkv','.mov','.webm','.wav','.mp3','.m4a')]
            return self.reply(sorted(files,key=lambda f:f['relative'].casefold()))
        if p.startswith('/api/status/'):
            j=p.split('/')[-1]
            if not re.fullmatch('[a-zA-Z0-9-]{1,80}',j):return self.reply({},400)
            state={k:v for k,v in jobs.get(j,{}).items() if k!='process'}
            out=DATA/j/'transcript.txt'
            if out.exists():state.update(done=True,text=out.read_text('utf-8'))
            return self.reply(state)
        if p in ['/'+n for n in ('index.html','style.css','logo.svg','app.js','lecture-flow.js','core.js','db.js','icons.js','wave.js','output.js')] or p=='/':
            f=DIST/(p.lstrip('/') or 'index.html')
            return self.reply(f.read_bytes(),ctype={'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml'}[f.suffix])
        return self.reply({},404)
    def do_POST(self):
        if not self.allowed() or self.headers.get('X-Lektoriya')!='1':return self.reply({},403)
        try:
            _,api,action,j=self.path.split('/')
            if api!='api' or not re.fullmatch('[a-zA-Z0-9-]{1,80}',j):return self.reply({},400)
            folder=DATA/j;folder.mkdir(parents=True,exist_ok=True)
            if action=='lecture-stop':
                with flow_guard:
                    if j in flows:
                        flows[j]['stop'].set()
                return self.reply({})
            if action in ('lecture-start','lecture-file'):
                st=flow_status(folder)
                if st['state']=='running':
                    return self.reply(st)
                size=int(self.headers['Content-Length'])
                info={}
                if action=='lecture-start':
                    if not 0<size<=4096:
                        raise ValueError('Неверное описание записи.')
                    info=json.loads(self.rfile.read(size))
                if (st['state']=='done' and (not info.get('rebuild') or
                        (folder/'lecture'/'figures.json').is_file())):
                    return self.reply(st)
                if not gate.acquire(False):
                    return self.reply({'error':'Сейчас обрабатывается другая запись или выполняется расшифровка.'},409)
                if not board.LOCK.acquire(False):
                    gate.release()
                    return self.reply({'error':'Сейчас выполняется чтение доски.'},409)
                launched=False
                try:
                    if action=='lecture-start':
                        media=find_media(folder,info)
                        if media is None and st['state']=='done':
                            raise ValueError('Исходное видео недоступно для повторной сборки.')
                        if media is None:
                            return self.reply({'upload':True})
                    else:
                        media=receive_media(folder,self.rfile,size)
                    start_flow(folder,media)
                    launched=True
                    return self.reply({'state':'running'})
                finally:
                    if not launched:
                        board.LOCK.release()
                        gate.release()
            if action in ('board','describe'):
                size=int(self.headers['Content-Length'])
                if not 0<size<=4096:return self.reply({},400)
                info=json.loads(self.rfile.read(size))
                if not board.LOCK.acquire(False):return self.reply({'error':'Другой фрагмент ещё обрабатывается.'},409)
                try:
                    if action=='describe':
                        key=str(info['key'])
                        if not re.fullmatch(r'[0-9a-f]{20}',key):return self.reply({},400)
                        return self.reply({'text':board.describe(folder/'board'/key,int(info['index']))})
                    start,length=int(info['start']),int(info['length'])
                    if start<0 or not 1<=length<=900:raise ValueError('Выберите интервал до 15 минут.')
                    media=folder/'input.media'
                    if not media.exists():
                        meta=info.get('media') or {}
                        media=next((f for f in VIDEOS.rglob('*') if f.is_file() and f.name==meta.get('name') and f.stat().st_size==meta.get('size') and abs(f.stat().st_mtime*1000-meta.get('modified',0))<3),None)
                    if not media:raise ValueError('Выберите исходную запись через «Новая лекция → Выбрать из папки Videos» или завершите импорт видео через расшифровку.')
                    result=board.prepare(media,start,length,folder/'board',FF,CLI,MODELS,ROOT.parent/'Transcription/Transcripts')
                    return self.reply(result)
                finally:board.LOCK.release()
            if action=='stop':
                state=jobs.get(j,{})
                state['cancel']=True
                if state.get('process'):state['process'].terminate()
                return self.reply({})
            if action not in ('start','file'):return self.reply({},404)
            if not gate.acquire(False):return self.reply({'error':'Другая расшифровка уже выполняется.'},409)
            try:
                size=int(self.headers['Content-Length'])
                if action=='start':
                    if size>4096:raise ValueError('Неверный запрос')
                    info=json.loads(self.rfile.read(size));name=Path(info['name']).name
                    media=next((p for p in VIDEOS.rglob('*') if p.is_file() and p.name==name and p.stat().st_size==info['size'] and abs(p.stat().st_mtime*1000-info['modified'])<3),None)
                    if not media and (folder/'input.media').exists():media=folder/'input.media'
                    if not media:
                        gate.release();return self.reply({'upload':True})
                else:
                    media=receive_media(folder,self.rfile,size)
                jobs[j]={'stage':'Запуск','seconds':0}
                threading.Thread(target=run_job,args=(j,folder,media),daemon=True).start()
            except Exception:
                gate.release();raise
            self.reply({'ok':True})
        except Exception as e:self.reply({'error':str(e)},400)

if __name__=='__main__':
    url=f'http://127.0.0.1:{PORT}/'
    try:server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    except OSError:
        print('Порт уже занят. Если студия запущена, откройте '+url);sys.exit(1)
    print('Лектория: '+url+' — оставьте это окно открытым.',flush=True)
    if '--no-browser' not in sys.argv:webbrowser.open(url)
    server.serve_forever()

