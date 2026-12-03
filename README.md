# Лектория

Локальная студия для Windows. Whisper расшифровывает речь из видео или аудио, а Ollama помогает прочитать доску и собрать текст лекции.

# Что скачать

1. [Python для Windows](https://www.python.org/downloads/windows/). При установке включите добавление Python в `PATH`, чтобы работала команда `python`.
2. [FFmpeg](https://ffmpeg.org/download.html#build-windows). Скачайте сборку для Windows и распакуйте её. Понадобятся `ffmpeg.exe` и `ffprobe.exe` из одной папки `bin`.
3. [whisper.cpp на GitHub](https://github.com/ggml-org/whisper.cpp/releases). Скачайте архив для Windows x64 и распакуйте его целиком. Скачайте [`ggml-medium.bin`](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium.bin) и положите в папку моделей. Для русской речи нужна многоязычная модель `medium`.
4. [Ollama для Windows](https://ollama.com/download/windows) для чтения доски и сборки лекции. При первом нажатии «Собрать лекцию» студия запустит Ollama и скачает модель [`qwen2.5vl:3b`](https://ollama.com/library/qwen2.5vl:3b), если её ещё нет.

## Как подключить и запустить

В начале файла [server.py](server.py) укажите свои пути. `MODELS` — папка, в которой лежит `ggml-medium.bin`.

```python
FF = Path(r'C:\Tools\ffmpeg\bin\ffmpeg.exe')
CLI = Path(r'C:\Tools\whisper\whisper-cli.exe')
MODELS = Path(r'C:\Tools\whisper\models')
```

Откройте PowerShell в папке проекта и запустите сервер:

```powershell
python -B server.py
```

Откройте [Лекторию](http://127.0.0.1:4873/) и добавьте запись. Кнопка «Выбрать из папки Videos» ищет файлы в папке `Videos` рядом с папкой проекта. Готовый текст открывается в редакторе и сохраняется в `jobs/<ID>/lecture/lecture.md`.
