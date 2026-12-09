"""Integration check using real video and deterministic model responses."""
import json
import sys
import tempfile
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import board
import lecture_flow as flow
import local_model
import server


def route(method, path, body=b''):
    handler = server.Handler.__new__(server.Handler)
    handler.path = path
    handler.headers = {'Host':'127.0.0.1:4873', 'X-Lektoriya':'1', 'Content-Length':str(len(body))}
    handler.rfile = BytesIO(body)
    answer = {}
    handler.reply = lambda data,status=200,ctype=None:answer.update(status=status,data=data)
    getattr(handler,method)()
    return answer


def check(source):
    with tempfile.TemporaryDirectory() as work:
        base = Path(work)
        folder = base/'sample'
        folder.mkdir()
        media = folder/'input.media'
        board.cmd([server.FF,'-v','error','-i',source,'-map','0:v:0','-t',23,'-c','copy','-f','matroska',media])
        (base/'input.srt').write_text('1\n00:00:00,000 --> 00:00:04,000\nПараметр порядка.\n\n'
                                       '2\n00:00:09,000 --> 00:00:15,000\nТемпература перехода.\n','utf-8')
        calls = []
        def inference(prompt,content,image=None,limit=350):
            assert len(content)<6600 and limit<=850
            calls.append((image,content))
            if len(calls)==2:
                raise InterruptedError()
            if isinstance(image, tuple):
                return json.dumps({'status':'ok','formulas':['M']})
            if image and len(calls)==3:
                return json.dumps({'status':'unclear','drawings':['Формула дописывается.']})
            if image:
                return json.dumps({'status':'ok','formulas':['M'],'graph':{
                    'x_label':'T','y_label':'M','origin':[0.1,0.1],
                    'curves':[{'points':[[0.1,0.8],[0.5,0.1],[0.9,0.1]]}]}})
            return '[99:59] Текст с доски $M$.'
        with patch.object(local_model,'ensure',lambda report:None), patch.object(local_model,'chat',inference), patch.object(flow,'SPAN',10):
            args = folder,media,server.FF,server.CLI,server.MODELS,base,lambda msg:None,lambda:None
            try:
                flow.process(*args)
            except InterruptedError:
                pass
            else:
                raise AssertionError('Test interruption expected')
            assert flow.read(next((folder/'board').glob('*/cards.json')))['cards'][0]['analysis']
            count = len(calls)
            flow.process(*args)
            assert all('Последние записи: \n' not in content for image,content in calls[count:] if image)
            assert any(isinstance(image,tuple) and 'Второй кадр' in content for image,content in calls)
            count = len(calls)
            flow.process(*args)
            assert len(calls)==count
        index = flow.read(folder/'lecture'/'index.json')
        assert len(index['blocks'])==3
        assert (folder/'lecture'/'speech.txt').read_text('utf-8').count('перехода')==1
        assert (folder/'lecture'/'lecture.md').read_text('utf-8').count('Текст с доски')==3
        lecture=(folder/'lecture'/'lecture.md').read_text('utf-8')
        assert '99:59' not in lecture and '[[График ' in lecture
        assert list(flow.read(folder/'lecture'/'figures.json').values())[0]['y_label']=='M'
        with patch.object(server,'DATA',base):
            board.save(folder/'lecture'/'state.json',{'state':'running','message':'...'})
            assert route('do_GET','/api/lecture-state/sample')['data']['state']=='paused'
            assert route('do_GET','/api/lecture-result/sample')['status']==409
            board.save(folder/'lecture'/'state.json',{'state':'done','message':'Готово'})
            result=route('do_GET','/api/lecture-result/sample')['data']
            assert result['text']==lecture.strip() and result['narrative'] and result['figures']
            assert route('do_POST','/api/lecture-start/sample',b'{}')['data']['state']=='done'
            for b in index['blocks']:
                data=route('do_GET','/api/lecture-block/sample/'+b['key'])['data']
                assert data['cards']
                for card in data['cards']:
                    image=route('do_GET','/board-frame/sample/'+b['key']+'/'+card['file'])['data']
                    assert image[:2]==b'\xff\xd8'
            for path in ['/','/lecture-review','/lecture-flow.js','/app.js']:
                assert route('do_GET',path)['status']==200
        packed=list(flow.pack([(0,'речь','я'*12000)]))
        assert max(map(len,packed))<=3400 and sum(x.count('я') for x in packed)==12000
        selected=flow.pick_frames([bytes(9216)]*4+[bytes([90])*9216]*15,list(range(0,38,2)))
        assert {0,3,4,18}.issubset(selected)
        print('OK: real FFmpeg frames, timeline, resume, prompts, file output and HTTP handlers.')
        print('Video seconds:', flow.probe(media,server.FF)[0], 'blocks:',len(index['blocks']),
              'frames:',sum(b['count'] for b in index['blocks']))


if __name__=='__main__':
    check(Path(sys.argv[1]))

