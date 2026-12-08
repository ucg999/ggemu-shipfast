import base64
import io
import unittest
import wave
import tempfile
from collections import OrderedDict
from types import SimpleNamespace

import numpy as np
import soundfile as sf
from ai_companion_speech import KokoroSpeech, preview_text


class SpeechTests(unittest.TestCase):
    def engine(self):
        engine=object.__new__(KokoroSpeech)
        from pathlib import Path
        engine.folder=Path('.')
        engine.np,engine.sf,engine.cache=np,sf,OrderedDict()
        self.calls=[]
        def pipeline(text, **kwargs):
            self.calls.append((text,kwargs))
            samples=np.sin(np.arange(4800)/24000*2*np.pi*300).astype('float32')*.3
            return [SimpleNamespace(audio=SimpleNamespace(numpy=lambda:samples))]
        engine.pipeline=pipeline
        return engine

    def test_preview_text_bounds_before_inference(self):
        for value in [None,{},'', ' '*10, '字'*81, '你好\x00']:
            with self.assertRaises(ValueError):preview_text(value)
        self.assertEqual(preview_text('  你好\n世界  '),'你好 世界')

    def test_cache_reuses_speech_and_never_reuses_another_personas_voice(self):
        engine=self.engine()
        first=engine.synthesize('一起玩吧','xiaomei',cache=True)
        cached=engine.synthesize('一起玩吧','xiaomei',cache=True)
        second=engine.synthesize('一起玩吧','sangbiao',cache=True)
        self.assertFalse(first['cacheHit']);self.assertTrue(cached['cacheHit']);self.assertFalse(second['cacheHit'])
        self.assertEqual(first['audio'],cached['audio']);self.assertEqual(len(self.calls),2)
        self.assertNotEqual(self.calls[0][1]['voice'],self.calls[1][1]['voice'])

    def test_cache_evicts_old_requests(self):
        engine=self.engine()
        for n in range(10):engine.synthesize(str(n),'xiaomei',cache=True)
        self.assertEqual(len(engine.cache),8)
        self.assertFalse(engine.synthesize('0','xiaomei',cache=True)['cacheHit'])

    def test_output_is_real_pcm_wav_and_robot_uses_distinct_samples(self):
        engine=self.engine()
        male=engine.synthesize('一起玩','sangbiao')
        robot=engine.synthesize('一起玩','agent1')
        self.assertNotEqual(male['audio'],robot['audio'])
        with wave.open(io.BytesIO(base64.b64decode(robot['audio'])),'rb')as wav:
            self.assertEqual((wav.getframerate(),wav.getnchannels(),wav.getsampwidth()),(24000,1,2))
            pcm=np.frombuffer(wav.readframes(wav.getnframes()),dtype='<i2')
            self.assertGreater(np.max(np.abs(pcm)),100)

    def test_private_generated_dialogue_is_not_cached_by_default(self):
        engine=self.engine()
        engine.synthesize('这句对话不缓存','xiaomei')
        self.assertEqual(len(engine.cache),0)
        with self.assertRaises(ValueError):engine.synthesize('你好','unknown')

    def test_persistent_speech_survives_a_new_engine_without_plaintext_files(self):
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder:
            first=self.engine();first.cache_dir=Path(folder)
            made=first.synthesize('这句声音重启后还能听','xiaomei',cache=True)
            self.assertTrue(made['cachePersisted'])
            second=self.engine();second.cache_dir=Path(folder)
            restored=second.synthesize('这句声音重启后还能听','xiaomei',cache=True)
            self.assertTrue(restored['cacheHit']);self.assertEqual(restored['cacheSource'],'disk')
            self.assertEqual(restored['audio'],made['audio']);self.assertEqual(self.calls,[])
            paths=list(Path(folder).iterdir());self.assertEqual(len(paths),1)
            self.assertRegex(paths[0].name,r'^[a-f0-9]{64}\.wav$')

    def test_bad_cache_is_regenerated_and_model_changes_do_not_reuse_old_audio(self):
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder:
            first=self.engine();first.cache_dir=Path(folder)
            first.synthesize('测试缓存','xiaomei',cache=True)
            next(Path(folder).iterdir()).write_bytes(b'broken')
            second=self.engine();second.cache_dir=Path(folder)
            result=second.synthesize('测试缓存','xiaomei',cache=True)
            self.assertFalse(result['cacheHit']);self.assertTrue(result['cachePersisted'])
            third=self.engine();third.cache_dir=Path(folder);third.model_identity='different-model'
            self.assertFalse(third.synthesize('测试缓存','xiaomei',cache=True)['cacheHit'])

    def test_unwritable_cache_never_prevents_live_speech(self):
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder:
            blocked=Path(folder)/'file';blocked.write_text('not a directory')
            engine=self.engine();engine.cache_dir=blocked
            result=engine.synthesize('缓存失败也能说话','xiaomei',cache=True)
            self.assertFalse(result['cachePersisted']);self.assertFalse(result['cacheHit'])
            self.assertGreater(len(result['audio']),1000)


if __name__=='__main__':unittest.main()
