"""Local-only dynamic voice preview. Models stay outside public/ and release bundles."""
import json
import re
import threading
import time
from difflib import SequenceMatcher
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import torch
from ai_companion_speech import KokoroSpeech, PERSONAS, preview_text
from ai_companion_prompts import build_messages, ground_advice
from ai_companion_reactions import REACTIONS

torch.set_num_threads(2)
torch.set_num_interop_threads(2)
root = Path('E:/game/.tools')
model_dir = root / 'qwen-companion-05'
voice_dir = root / 'kokoro-model-cache/zh-v11'
tokenizer = model = speech_input = None
speech = KokoroSpeech(voice_dir,root/'cache/ai-companion-speech-v1')
lock = threading.Lock()
asr_lock = threading.Lock()
origins = {'http://localhost:3000', 'http://127.0.0.1:3000', 'https://ucg999.com', 'https://www.ucg999.com'}
personas = PERSONAS


def load_chat():
    global tokenizer, model
    if model is None:
        from transformers import AutoModelForCausalLM, AutoTokenizer
        loaded_tokenizer = AutoTokenizer.from_pretrained(model_dir, local_files_only=True)
        loaded_model = AutoModelForCausalLM.from_pretrained(model_dir, local_files_only=True).eval()
        tokenizer, model = loaded_tokenizer, loaded_model


def transcribe(data):
    global speech_input
    if speech_input is None:
        from ai_companion_asr import SpeechInput
        speech_input = SpeechInput(root/'asr/vosk-model-small-cn-0.22')
    return speech_input.transcribe(data.get('audio'))

def generate(data):
    persona_id = data.get('persona','xiaomei')
    if persona_id not in personas:
        raise ValueError('Unknown persona')
    if data.get('event') == 'tts':
        text = preview_text(data.get('text'))
        result = speech.synthesize(text, persona_id, cache=True)
        return {'text':text,'persona':persona_id,'source':'Kokoro-82M-v1.1-zh','mode':'speech-preview',**result}
    persona = personas[persona_id]
    messages, topic, tip_id = build_messages({**data, 'persona':persona_id})
    conversation = data.get('event')=='conversation'
    started = time.perf_counter()
    reference, reference_used = ground_advice(data, '', tip_id)
    memory=data.get('memory') or {}
    recent=memory.get('history') if isinstance(memory.get('history'),list) else []
    if data.get('event') == 'insufficient':
        line = '游戏币不够啦，补充后再帮我投一个吧。' if persona_id!='agent1' else '余额不足，投币未执行，请补充游戏币。'
    elif data.get('event') == 'preview':
        line = persona['intro']
    elif data.get('event') in REACTIONS:
        variant=data.get('variant',0)
        if type(variant) is not int or not 0<=variant<3:raise ValueError('Reaction variant')
        line=REACTIONS[data['event']][persona_id][variant]
    elif reference_used:
        line = reference
    else:
        load_chat()
        # Avoid copying complete chunks from the recent speech.
        # These are generated-token constraints, not substitute canned replies.
        forbidden=[]
        for text in recent[-4:]:
            if isinstance(text,str):
                tokens=tokenizer.encode(text[:80],add_special_tokens=False)
                forbidden.extend(tokens[i:i+8] for i in range(0,len(tokens)-7,4))
        with torch.inference_mode():
            inputs = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=True, return_tensors='pt', return_dict=True)
            output = model.generate(**inputs, max_new_tokens=56 if conversation else 40, do_sample=True, temperature=.78 if conversation or topic=='coach' else .95, top_p=.92, repetition_penalty=1.15, bad_words_ids=forbidden or None, pad_token_id=tokenizer.eos_token_id)
        line = tokenizer.decode(output[0][inputs['input_ids'].shape[1]:], skip_special_tokens=True).strip()
    line = re.sub(r'^.*?[:：]', '', line, count=1).strip(' \n\"“”「」')
    line = re.sub(r'[（(【\[].*?[）)】\]]', '', line)
    sentences = re.split(r'(?<=[。！？!?])', line.split('\n')[0].strip())
    line = ''.join(sentences[:2]).strip()[:(60 if conversation else 50)]
    line, reference_used = ground_advice(data, line, tip_id)
    if len(re.findall(r'[\u4e00-\u9fff]', line)) < 2:
        raise ValueError('Model did not produce a usable Chinese sentence')
    if not conversation and data.get('event') not in ('preview','insufficient',*REACTIONS):
        normalize=lambda text:re.sub(r'[^\w]', '',text)
        if any(isinstance(old,str) and SequenceMatcher(None,normalize(line),normalize(old)).ratio()>.86 for old in recent[-6:]):
            return {'persona':persona_id,'skip':True,'reason':'recent-repeat','topic':topic}
    inference = time.perf_counter()-started
    audio = speech.synthesize(line, persona_id, cache=True)
    origin = 'native-hit-reaction' if data.get('event') in REACTIONS else 'preset-system-message' if data.get('event') in ('preview','insufficient') else 'verified-game-controls' if reference_used else 'Qwen2.5-0.5B-Instruct'
    return {'text':line, 'persona':persona_id, 'topic':topic, 'tipId':tip_id, 'controlReferenceUsed':reference_used, **audio, 'source':origin+' + Kokoro-82M-v1.1-zh', 'generationSeconds':round(inference,3), 'totalSeconds':round(time.perf_counter()-started,3)}

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Do not log utterances or account-linked play memory.

    def reply(self, code, data):
        payload = json.dumps(data,ensure_ascii=False).encode()
        self.send_response(code)
        origin = self.headers.get('Origin')
        if origin in origins:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        try:
            self.wfile.write(payload)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_OPTIONS(self):
        if self.headers.get('Origin') not in origins:
            return self.reply(403, {'error':'origin'})
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
        self.send_header('Access-Control-Allow-Methods','POST, GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers','Content-Type')
        self.end_headers()

    def do_GET(self):
        self.reply(200 if self.path=='/health' else 404, {'ready':True,'mode':'local-generated','ttsModel':'Kokoro-82M-v1.1-zh','device':'cpu','threads':2,'chatLoaded':model is not None,'speechLoaded':speech_input is not None,'personas':list(personas),'speechToText':(root/'asr/vosk-model-small-cn-0.22').is_dir()} if self.path=='/health' else {})

    def do_POST(self):
        if self.path not in ('/speak','/transcribe') or self.headers.get('Origin') not in origins:
            return self.reply(403, {'error':'origin or path'})
        try:
            length = int(self.headers.get('Content-Length','0'))
            if not 0 < length <= (810000 if self.path=='/transcribe' else 8192):
                return self.reply(413, {'error':'size'})
            data = json.loads(self.rfile.read(length))
            if not isinstance(data,dict) or any(not isinstance(data.get(k,{}),dict) for k in ('scene','memory','game')):
                return self.reply(400, {'error':'schema'})
        except (ValueError, TypeError):
            return self.reply(400, {'error':'json'})
        if self.path=='/transcribe':
            if not asr_lock.acquire(blocking=False):
                return self.reply(429,{'error':'识别正忙，请稍后重试。'})
            try:
                self.reply(200,transcribe(data))
            except ValueError:
                self.reply(400,{'error':'语音格式不正确，请重新录一句。'})
            except Exception:
                self.reply(503,{'error':'语音识别暂不可用，请稍后重试。'})
            finally:
                asr_lock.release()
            return
        acquired=lock.acquire(timeout=16) if data.get('event')=='conversation' else lock.acquire(blocking=False)
        if not acquired:
            return self.reply(429, {'error':'语音正在准备，请稍后再试。'})
        try:
            self.reply(200, generate(data))
        except ValueError as error:
            self.reply(400, {'error':str(error) if data.get('event')=='tts' else '语音内容不正确'})
        except Exception as error:
            print('Generation failed:',type(error).__name__,str(error),flush=True)
            self.reply(503, {'error':'generation failed'})
        finally:
            lock.release()

print('Dynamic companion ready at http://127.0.0.1:8897',flush=True)
ThreadingHTTPServer(('127.0.0.1',8897),Handler).serve_forever()
