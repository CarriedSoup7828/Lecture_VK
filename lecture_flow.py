"""Automatic board reading and chronological lecture editing, checkpointed per recording."""
import hashlib
import json
import math
import re
import tempfile
from pathlib import Path

import board
import local_model
from lecture_notes import EDIT, VISION, normalize_paragraphs, parse_observation, place_figures, stamp

SPAN = 90


def read(path):
    return json.loads(path.read_text('utf-8'))


def probe(media, ff):
    import subprocess
    p = subprocess.run([str(ff.with_name('ffprobe.exe')), '-v', 'error', '-show_entries',
                        'stream=codec_type:format=duration', '-of', 'json', str(media)],
                       capture_output=True, check=True, timeout=60, creationflags=subprocess.CREATE_NO_WINDOW)
    data = json.loads(p.stdout)
    duration = float(data['format']['duration'])
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError('Не удалось определить длительность записи.')
    return duration, any(s['codec_type'] == 'video' for s in data['streams'])


def identity(media):
    stat = media.stat()
    return f'{media.resolve()}|{stat.st_size}|{stat.st_mtime_ns}'


def pick_frames(samples, times):
    # Compare local tiles as well as the whole image so a small board edit can trigger a reading.
    if not times:
        return []
    width, height = 128, 72
    def distance(i, j):
        a = samples[i]
        b = samples[j]
        scores = []
        for y in range(0, height, 12):
            for x in range(0, width, 16):
                delta = 0
                for row in range(y, y + 12):
                    k = row * width + x
                    delta += sum(abs(v-w) for v, w in zip(a[k:k+16], b[k:k+16]))
                scores.append(delta / 192)
        return max(scores), sum(scores) / len(scores)
    selected = {0, len(times)-1}
    last = 0
    for i in range(1, len(times)):
        peak, mean = distance(i, last)
        if mean >= 12 and i > last+1:
            selected.add(i-1)  # Last view before a cut or erasure.
        if (times[i]-times[last] >= 6 and (peak >= 9 or mean >= 4)) or times[i]-times[last] >= 30:
            selected.add(i)
            last = i
    return sorted(selected)


def board_area(sample):
    """Crop only when a large, bright rectangular writing surface is detectable."""
    width,height = 128,72
    rows = [sum(pixel>=225 for pixel in sample[y*width:(y+1)*width]) for y in range(height)]
    runs = list(re.finditer('1+', ''.join('1' if n>=width*.55 else '0' for n in rows)))
    if not runs:
        return None
    top,bottom = max(runs,key=lambda m:m.end()-m.start()).span()
    if bottom-top<height*.55:
        return None
    columns = [sum(sample[y*width+x]>=225 for y in range(top,bottom)) for x in range(width)]
    hits = [x for x,n in enumerate(columns) if n>=(bottom-top)*.80]
    if not hits or hits[-1]-hits[0]<width*.52:
        return None
    left,right = max(0,hits[0]-2),min(width,hits[-1]+3)
    top,bottom = max(0,top-2),min(height,bottom+3)
    if (right-left)*(bottom-top)>width*height*.97:
        return None
    return [left/width,top/height,right/width,bottom/height]


def extract(media, start, length, dest, ff, tmp):
    select = "select='isnan(prev_selected_t)+gte(t-prev_selected_t,1.95)'"
    args = [ff, '-nostdin', '-hide_banner', '-ss', start, '-t', length, '-i', media]
    raw = tmp/'thumbs.gray'
    graph = ('[0:v:0]'+select+',split[thumb][full];[thumb]scale=128:72,format=gray,showinfo[small];'
             "[full]scale=w='min(iw,1920)':h=-2[image]")
    log = board.cmd(args+['-filter_complex', graph,'-map','[small]','-fps_mode','vfr','-f','rawvideo',raw,
                          '-map','[image]','-fps_mode','vfr','-q:v',2,tmp/'%04d.jpg'],900)
    times = [float(t) for t in re.findall(r'\bn:\s*\d+.*?\bpts_time:\s*([\d.eE+-]+)', log)]
    buf = raw.read_bytes()
    size = 128*72
    if len(buf) != len(times)*size:
        raise ValueError('Таймкоды кадров не совпали с числом миниатюр.')
    if not times:
        return []
    samples = [buf[i:i+size] for i in range(0, len(buf), size)]
    selected = pick_frames(samples, times)
    imgs = sorted(tmp.glob('*.jpg'))
    if len(imgs) != len(times):
        raise ValueError('Не удалось сопоставить выбранные кадры с видео.')
    cards = []
    for i in selected:
        img = imgs[i]
        img.replace(dest/img.name)
        cards.append({'at': start+times[i], 'file': img.name, 'area':board_area(samples[i])})
    return cards


def recognize_board(cards, index, dest, speech, previous, ff):
    card = cards[index]
    at = card['at']
    nearby = ' '.join(s['text'] for s in speech if s['start']<at+12 and s['end']>at-15)
    content = f"Текущий кадр {stamp(at)}. Последние записи: {previous[-750:]}\nРечь: {nearby[:1400]}"
    with tempfile.TemporaryDirectory(dir=dest) as work:
        def frame(item, name):
            original = dest.parent/item.get('key',dest.name)/item['file']
            area = item.get('area')
            if not area:
                return original
            left,top,right,bottom = area
            crop = f'crop=iw*{right-left}:ih*{bottom-top}:iw*{left}:ih*{top}'
            target = Path(work)/name
            board.cmd([ff,'-v','error','-i',original,'-vf',crop,'-frames:v',1,target])
            return target
        current = frame(card, 'current.jpg')
        observation = parse_observation(local_model.chat(VISION,content,current,limit=600))
        if observation['status']=='unclear' and index+1<len(cards) and cards[index+1]['at']-at<=20:
            following = cards[index+1]
            comparison = f"\nВторой кадр на {stamp(following['at'])}. Сверь только запись текущего кадра."
            checked = parse_observation(local_model.chat(VISION,content+comparison,
                                                        (current,frame(following,'next.jpg')),limit=600))
            if checked['status']=='ok':
                observation = {**checked,'also_at':following['at']}
        return observation


def legacy_material(folder, media):
    notes = {}
    intervals = []
    for path in (folder/'board').glob('*/cards.json'):
        data = read(path)
        if 'length' not in data:
            continue
        signature = f"{identity(media)}|{data['start']}|{data['length']}"
        if hashlib.sha256(signature.encode()).hexdigest()[:20] != path.parent.name:
            continue
        intervals.append((data['start'], data['start']+data['length'], data['speech']))
        for c in data['cards']:
            if c.get('analysis'):
                notes[c['at']] = {**c, 'key': path.parent.name}
    return notes, intervals


def related_text(current, earlier):
    words = set(re.findall(r'[а-яёa-z]{4,}', current.lower()))
    def overlap(block):
        return len(words.intersection(block['terms']))
    relevant = sorted((b for b in earlier if overlap(b)),key=overlap,reverse=True)[:2]
    return '\n'.join(stamp(b['start'])+' '+b['excerpt'] for b in relevant)


def pack(items, budget=3400):
    # Split overlong individual observations too. Every source passage enters a request.
    parts, size = [], 0
    for time, label, text in items:
        for pos in range(0, len(text), budget-64):
            line = f'{stamp(time)} {label}: ' + text[pos:pos+budget-64]
            if parts and size + len(line) + 1 > budget:
                yield '\n'.join(parts)
                parts, size = [], 0
            parts.append(line)
            size += len(line)+1
    if parts:
        yield '\n'.join(parts)


def write_text(path, text):
    temp = path.with_suffix('.tmp')
    temp.write_text(text, 'utf-8')
    temp.replace(path)


def process(folder, media, ff, cli, models, subs, report, check):
    output = folder/'lecture'
    output.mkdir(exist_ok=True)
    signature = identity(media)
    info_path = output/'source.json'
    if info_path.exists() and read(info_path)['signature'] != signature:
        raise ValueError('Исходная запись изменилась. Создайте для неё новую лекцию.')
    duration, video = probe(media, ff)
    board.save(info_path, {'signature': signature, 'file': media.name})
    def notify(message):
        check()
        report(message)
    local_model.ensure(notify)
    previous = ''
    previous_board = ''
    notes, prior_speech = legacy_material(folder, media)
    blocks = []
    memory = []
    indexed = len(read(output/'index.json')['blocks']) if (output/'index.json').exists() else 0
    for start in range(0, math.ceil(duration), SPAN):
        check()
        length = min(SPAN, duration-start)
        key = hashlib.sha256(f'auto-v1|{signature}|{start}'.encode()).hexdigest()[:20]
        dest = folder/'board'/key
        dest.mkdir(parents=True, exist_ok=True)
        manifest = dest/'cards.json'
        where = f'{stamp(start)}–{stamp(start+length)} из {stamp(duration)}'
        if manifest.exists():
            data = read(manifest)
        else:
            with tempfile.TemporaryDirectory(dir=dest) as tmpdir:
                tmp = Path(tmpdir)
                notify('Речь и таймкоды · '+where)
                speech = board.stored_speech(folder/'timings', start, start+length)
                if speech is None:
                    speech = next((cues for a,b,cues in prior_speech if a<=start and b>=start+length),None)
                if speech is None:
                    speech = board.read_speech(media, start, length, ff, cli, models, subs, tmp)
                notify('Отбор кадров · '+where)
                cards = extract(media, start, length, dest, ff, tmp) if video else []
            # Include already reviewed manual frames with their original image and time.
            for at, old in notes.items():
                if start <= at < start+length:
                    cards = [c for c in cards if abs(c['at']-at) > .25]
                    saved={k:old[k] for k in ('at', 'key', 'file')}
                    cards.append(saved)
            data = {'key':key, 'start':start, 'end':start+length, 'cards':sorted(cards,key=lambda c:c['at']),
                    'speech':[s for s in speech if s['end']>start and s['start']<start+length]}
            board.save(manifest, data)
        cards = data['cards']
        for index, card in enumerate(cards):
            if 'observation' not in card:
                notify(f'Чтение доски · {where} · кадр {index+1}/{len(cards)}')
                card['observation'] = recognize_board(cards,index,dest,data['speech'],previous_board,ff)
                card['analysis'] = card['observation']['text']
                board.save(manifest, data)
            if 'без изменений' != card['analysis'].strip().lower().rstrip('.'):
                previous_board = (previous_board+'\n'+card['analysis']).strip()[-750:]
        blocks.append(data)
        if not data.get('narrative_ready'):
            items = [(s['start'],'речь',s['text']) for s in data['speech'] if s['start']>=start or start==0]
            items.extend((c['at'],'доска',c['analysis']) for c in cards
                         if c['analysis'].strip().lower().rstrip('.')!='без изменений')
            pieces = data.setdefault('narrative_paragraphs', [])
            for i, part in enumerate(pack(sorted(items, key=lambda row:row[0]))):
                if i < len(pieces):
                    continue
                notify('Редактура по речи и доске · '+where)
                context = (previous+'\n'+'\n'.join(pieces))[-1050:]
                related = related_text(part, memory[:-1])
                response = local_model.chat(EDIT, 'Ранее в лекции: '+related+'\nПредыдущий текст: '
                                            +context+'\nТекущий материал:\n'+part, limit=850)
                pieces.append(normalize_paragraphs(response,part))
                board.save(manifest, data)
            data['text'] = '\n\n'.join(pieces) or f'[{stamp(start)}] Примечание: нет новых записей или разборчивой речи.'
            data['narrative_ready'] = True
            board.save(manifest, data)
        previous = (previous+'\n'+data['text'])[-1050:]
        formulas = re.findall(r'\$[^$\n]{1,240}\$', data['text'])
        excerpt = (' '.join(formulas)[:350]+' '+data['text'][:400]).strip()
        memory.append({'terms':set(re.findall(r'[а-яёa-z]{4,}',data['text'].lower())),
                       'start':start,'excerpt':excerpt})
        if len(blocks)>indexed:
            index = {'blocks':[{'key':b['key'],'start':b['start'],'end':b['end'],
                                'count':len(b['cards'])} for b in blocks]}
            board.save(output/'index.json',index)
    edited,figures = place_figures(blocks)
    raw = '\n'.join(s['text'] for b in blocks for s in b['speech'] if s['start']>=b['start'])
    write_text(output/'lecture.md', edited+'\n')
    board.save(output/'figures.json',figures)
    write_text(output/'speech.txt', raw)

