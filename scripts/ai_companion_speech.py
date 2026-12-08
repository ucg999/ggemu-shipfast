"""CPU-only Kokoro speech shared by the local trial and companion chat.

Weights and cached speech stay outside website assets. Cache filenames contain
only hashes; no plaintext transcripts or microphone recordings are saved.
"""
import base64
import hashlib
import io
import json
import os
import re
import secrets
import time
import wave
from collections import OrderedDict

PERSONAS = {
    'xiaomei': {'name':'小美','style':'温柔俏皮，会关心玩家', 'voice':'zf_001.pt','intro':'我是小美，这局陪你一起玩，咱们慢慢打。'},
    'sangbiao': {'name':'丧彪','style':'爽朗讲义气，爱开玩笑，不骂人', 'voice':'zm_009.pt','intro':'我是丧彪，玩游戏嘛，咱们开心最重要。'},
    'agent1': {'name':'智能体1号','style':'一本正经的机器人，冷幽默，言简意赅', 'voice':'zm_009.pt','intro':'智能体一号已就位，快乐陪玩程序，开始执行。'},
}


def preview_text(value):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 80:
        raise ValueError('请输入1到80字的试听内容')
    text = ' '.join(value.split())
    if not text or any(ord(char) < 32 for char in text):
        raise ValueError('试听内容不正确')
    return text


class KokoroSpeech:
    def __init__(self, folder, cache_dir=None):
        import numpy as np
        import soundfile as sf
        from kokoro import KModel, KPipeline

        self.np, self.sf, self.folder = np, sf, folder
        model = KModel(repo_id='hexgrad/Kokoro-82M-v1.1-zh', config=str(folder/'config.json'), model=str(folder/'kokoro-v1_1-zh.pth')).to('cpu').eval()
        self.pipeline = KPipeline(lang_code='z', repo_id='hexgrad/Kokoro-82M-v1.1-zh', model=model, device='cpu')
        self.cache = OrderedDict()
        self.cache_dir = cache_dir
        with (folder/'kokoro-v1_1-zh.pth').open('rb') as model_file:
            self.model_identity = hashlib.file_digest(model_file,'sha256').hexdigest()
        self.voice_ids = {p:hashlib.sha256((folder/v['voice']).read_bytes()).hexdigest() for p,v in PERSONAS.items()}

    def disk_key(self, text, persona_id):
        identity={'format':1,'model':getattr(self,'model_identity','fixture'),'voice':getattr(self,'voice_ids',{}).get(persona_id,persona_id),'persona':persona_id,'rate':24000,'speed':.98 if persona_id=='sangbiao' else 1.02,'robotEffect':1,'text':text}
        return hashlib.sha256(json.dumps(identity,ensure_ascii=False,sort_keys=True).encode()).hexdigest()

    def read_disk(self, key):
        folder=getattr(self,'cache_dir',None)
        if folder is None:return None
        path=folder/(key+'.wav')
        try:
            if time.time()-path.stat().st_mtime>30*86400:raise ValueError('Expired cached audio')
            if not 44<path.stat().st_size<3000000:raise ValueError('Invalid cached size')
            audio=path.read_bytes()
            with wave.open(io.BytesIO(audio),'rb') as wav:
                if (wav.getframerate(),wav.getnchannels(),wav.getsampwidth(),wav.getcomptype())!=(24000,1,2,'NONE') or len(wav.readframes(wav.getnframes()))!=wav.getnframes()*2:raise ValueError('Invalid cached WAV')
                duration=wav.getnframes()/24000
            os.utime(path,None)
            return audio,duration
        except FileNotFoundError:return None
        except (OSError,ValueError,wave.Error,EOFError):
            try:path.unlink(missing_ok=True)
            except OSError:pass
            return None

    def save_disk(self, key, audio):
        folder=getattr(self,'cache_dir',None)
        if folder is None:return False
        temporary=None
        try:
            folder.mkdir(parents=True,exist_ok=True)
            path=folder/(key+'.wav');temporary=folder/(key+'.'+secrets.token_hex(6)+'.tmp')
            with temporary.open('xb') as output:output.write(audio)
            temporary.replace(path)
            entries=sorted((p for p in folder.iterdir() if re.fullmatch(r'[a-f0-9]{64}\.wav',p.name)),key=lambda p:p.stat().st_mtime,reverse=True)
            size=0
            for n,entry in enumerate(entries):
                size+=entry.stat().st_size
                if n>=256 or size>128*1024*1024 or time.time()-entry.stat().st_mtime>30*86400:entry.unlink(missing_ok=True)
            return path.is_file()
        except OSError:return False
        finally:
            if temporary:
                try:temporary.unlink(missing_ok=True)
                except OSError:pass

    def synthesize(self, text, persona_id, cache=False):
        if persona_id not in PERSONAS:
            raise ValueError('Unknown persona')
        persona = PERSONAS[persona_id]
        key = (persona_id, text)
        started = time.perf_counter()
        disk_key=self.disk_key(text,persona_id)
        persisted=False
        if cache and key in self.cache:
            wav, duration = self.cache.pop(key)
            self.cache[key] = (wav, duration)
            hit,cache_source = True,'memory'
            folder=getattr(self,'cache_dir',None)
            persisted=bool(folder and (folder/(disk_key+'.wav')).is_file())
            if persisted:
                try:os.utime(folder/(disk_key+'.wav'),None)
                except OSError:persisted=False
        elif cache and (saved:=self.read_disk(disk_key)) is not None:
            wav,duration=saved
            hit,cache_source,persisted=True,'disk',True
        else:
            chunks = [r.audio.numpy() for r in self.pipeline(text+'。', voice=str(self.folder/persona['voice']), speed=.98 if persona_id=='sangbiao' else 1.02) if r.audio is not None]
            if not chunks:
                raise ValueError('Voice synthesis empty')
            samples = self.np.concatenate(chunks)
            if persona_id == 'agent1':
                clock = self.np.arange(len(samples))/24000
                samples = self.np.tanh((samples*(.6+.4*self.np.cos(2*self.np.pi*72*clock)))*1.5)*.75
            output = io.BytesIO()
            self.sf.write(output, samples, 24000, format='WAV', subtype='PCM_16')
            wav, duration = output.getvalue(), len(samples)/24000
            hit,cache_source = False,'generated'
            if cache:persisted=self.save_disk(disk_key,wav)
        if cache:
            self.cache[key] = (wav, duration)
            while len(self.cache) > 8:self.cache.popitem(last=False)
        return {'audio':base64.b64encode(wav).decode(), 'sampleRate':24000, 'durationSeconds':round(duration,3), 'synthesisSeconds':round(time.perf_counter()-started,3), 'cacheHit':hit,'cacheSource':cache_source,'cachePersisted':persisted}
