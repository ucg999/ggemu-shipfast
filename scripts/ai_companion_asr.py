"""Short local microphone transcription. No recordings or transcripts are written."""
import base64
import io
import json
import re
import wave
from pathlib import Path
import numpy as np
from vosk import Model, KaldiRecognizer, SetLogLevel

class SpeechInput:
    def __init__(self, folder: Path):
        SetLogLevel(-1)
        try:
            self.model = Model(str(folder)) if folder.is_dir() else None
        except Exception:
            self.model = None

    def transcribe(self, encoded):
        if self.model is None:
            raise RuntimeError('Speech recognition model not ready')
        if not isinstance(encoded,str) or len(encoded)>800000:
            raise ValueError('Audio size')
        raw=base64.b64decode(encoded,validate=True)
        try:
            with wave.open(io.BytesIO(raw),'rb') as wav:
                if (wav.getframerate(),wav.getnchannels(),wav.getsampwidth(),wav.getcomptype())!=(16000,1,2,'NONE') or not 4800<=wav.getnframes()<=256000:
                    raise ValueError('Expected up to 16 seconds of 16kHz mono PCM')
                samples=wav.readframes(wav.getnframes())
        except (wave.Error,EOFError) as error:
            raise ValueError('Invalid WAV') from error
        if not samples or np.sqrt(np.mean((np.frombuffer(samples,dtype='<i2').astype(np.float32)/32768)**2))<.002:
            return {'text':'','error':'没听清，再按住说一句吧。'}
        recognizer=KaldiRecognizer(self.model,16000)
        parts=[]
        for offset in range(0,len(samples),8000):
            if recognizer.AcceptWaveform(samples[offset:offset+8000]):
                parts.append(json.loads(recognizer.Result()).get('text',''))
        parts.append(json.loads(recognizer.FinalResult()).get('text',''))
        text=re.sub(r'\s+','',''.join(parts))[:160]
        return {'text':text,'model':'vosk-model-small-cn-0.22','seconds':len(samples)/32000}
