"""Bounded requests to the lecture studio's local Ollama service."""
import base64
import json
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

MODEL = 'qwen2.5vl:3b'
API = 'http://127.0.0.1:11434/api/'
CLIENT = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def request(route, body=None, timeout=5):
    data = json.dumps(body).encode() if body is not None else None
    return CLIENT.open(urllib.request.Request(API + route, data, {'Content-Type': 'application/json'}), timeout=timeout)


def tags():
    with request('tags') as response:
        return {item['name'] for item in json.load(response)['models']}


def ensure(report):
    report('Подключение к Ollama')
    try:
        models = tags()
    except OSError:
        exe = shutil.which('ollama') or Path(os.environ.get('LOCALAPPDATA', '')) / 'Programs/Ollama/ollama.exe'
        if not Path(exe).is_file():
            raise ValueError('Не найдено приложение Ollama для Windows. Установите его и нажмите «Продолжить».')
        report('Запуск Ollama')
        env = dict(os.environ, OLLAMA_HOST='127.0.0.1:11434')
        proc = subprocess.Popen([str(exe), 'serve'], env=env, creationflags=subprocess.CREATE_NO_WINDOW,
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            time.sleep(.5)
            try:
                models = tags()
                break
            except OSError:
                if proc.poll() is not None:
                    raise ValueError('Ollama завершилась при запуске. Проверьте доступ к порту 11434.')
        else:
            raise ValueError('Ollama не ответила за 30 секунд.')
    if MODEL in models:
        return
    report('Загрузка модели ' + MODEL)
    with request('pull', {'model': MODEL, 'stream': True}, timeout=180) as response:
        for line in response:
            item = json.loads(line)
            if item.get('error'):
                raise ValueError(item['error'])
            percent = int(100 * item.get('completed', 0) / item['total']) if item.get('total') else None
            report('Загрузка модели ' + (str(percent) + ' %' if percent is not None else str(item.get('status', ''))))
    if MODEL not in tags():
        raise ValueError('Загрузка модели не завершена. Нажмите «Продолжить».')


def chat(instruction, content, image=None, limit=350):
    message = {'role': 'user', 'content': content}
    if image:
        message['images'] = [base64.b64encode(image.read_bytes()).decode('ascii')]
    payload = {'model': MODEL, 'stream': False, 'messages': [
        {'role': 'system', 'content': instruction}, message],
        'options': {'temperature': 0, 'num_ctx': 8192, 'num_predict': limit, 'repeat_penalty': 1.12}}
    try:
        with request('chat', payload, timeout=480) as response:
            answer = json.load(response)
    except urllib.error.HTTPError as exc:
        raise ValueError('Ollama: ' + exc.read(800).decode('utf-8', 'replace')) from exc
    text = answer['message']['content'].strip()
    if not text:
        raise ValueError('Модель вернула пустой ответ. Сохранённые фрагменты доступны для продолжения.')
    if answer.get('done_reason') == 'length':
        text += ' [Сверить с источником: ответ модели прерван.]'
    return text
