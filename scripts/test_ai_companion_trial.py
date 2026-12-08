import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from ai_companion_trial_server import build_trial, compact_audio


class Reply:
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def read(self,*args):return b'{"audio":"YQ==","persona":"xiaomei"}'


class TrialTests(unittest.TestCase):
    def test_public_audio_compression_preserves_duration_and_audible_samples(self):
        import base64, io
        import numpy as np
        import soundfile as sf
        samples=np.sin(np.arange(24000)/24000*2*np.pi*300).astype('float32')*.3
        raw=io.BytesIO();sf.write(raw,samples,24000,format='WAV',subtype='PCM_16')
        original={'audio':base64.b64encode(raw.getvalue()).decode(),'persona':'xiaomei','cacheSource':'disk'}
        compact=compact_audio(original)
        restored,rate=sf.read(io.BytesIO(base64.b64decode(compact['audio'])))
        self.assertEqual((rate,len(restored)),(24000,24000))
        self.assertGreater(np.max(np.abs(restored)),.1)
        self.assertLess(len(compact['audio']),len(original['audio'])/3)
        self.assertEqual(compact['cacheSource'],'disk')

    def setUp(self):
        self.folder=tempfile.TemporaryDirectory()
        self.server,self.config=build_trial(Path(self.folder.name)/'config.json',0)
        self.port=self.server.server_address[1]
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()

    def tearDown(self):
        self.server.shutdown();self.server.server_close();self.thread.join();self.folder.cleanup()

    def request(self,path=None,body=None,origin=None):
        client=http.client.HTTPConnection('127.0.0.1',self.port)
        headers={}
        if body is not None:headers={'Content-Type':'application/json','Origin':origin or f'http://127.0.0.1:{self.port}'}
        client.request('POST' if body is not None else 'GET',path or self.config['prefix']+'/api',body=json.dumps(body) if body is not None else None,headers=headers)
        response=client.getresponse();status=response.status;payload=response.read();client.close();return status,payload

    def test_only_capability_path_and_known_avatars_are_exposed(self):
        for path in ['/','/.dev.vars','/api/ai-companion','/api/ai-companion-voice','/scripts/dino-companion-local.py',self.config['prefix']+'/avatars/other.webp']:
            self.assertEqual(self.request(path)[0],404)
        status,html=self.request(self.config['prefix']+'/')
        self.assertEqual(status,200);self.assertIn('临时线上试玩'.encode(),html)
        self.assertNotIn(b'http://localhost:3000',html)
        self.assertEqual(self.request(self.config['prefix']+'/avatars/xiaomei.webp')[0],200)

    def test_chat_asr_long_inputs_unknown_voices_and_other_origins_never_proxy(self):
        with patch('ai_companion_trial_server.urllib.request.urlopen') as upstream:
            good={'event':'tts','persona':'xiaomei','text':'你好'}
            for changes in [{'event':'conversation'},{'event':'transcribe'},{'text':'字'*81},{'persona':'other'}]:
                self.assertEqual(self.request(body={**good,**changes})[0],400)
            self.assertEqual(self.request(body=good,origin='https://example.invalid')[0],403)
            upstream.assert_not_called()

    def test_proxy_has_fixed_loopback_target_and_only_whitelisted_fields(self):
        with patch('ai_companion_trial_server.urllib.request.urlopen',return_value=Reply()) as upstream:
            self.assertEqual(self.request(body={'event':'tts','persona':'xiaomei','text':' 你好 ','target':'https://example.invalid','memberId':'ignored'})[0],200)
            request=upstream.call_args[0][0]
            self.assertEqual(request.full_url,'http://127.0.0.1:8897/speak')
            self.assertEqual(json.loads(request.data),{'event':'tts','persona':'xiaomei','text':'你好'})

    def test_public_trial_has_small_per_client_generation_limit(self):
        with patch('ai_companion_trial_server.urllib.request.urlopen',return_value=Reply()) as upstream:
            body={'event':'tts','persona':'xiaomei','text':'你好'}
            for _ in range(6):self.assertEqual(self.request(body=body)[0],200)
            self.assertEqual(self.request(body=body)[0],429);self.assertEqual(upstream.call_count,6)


if __name__=='__main__':unittest.main()
