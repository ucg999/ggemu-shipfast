export type LocalConfig={mode:'off'|'bridge'|'openai';localOnly:boolean;bridge:string;chat:string;chatModel:string;tts:string;ttsModel:string;asr:string;asrModel:string;voices:Record<string,string>};
export const LOCAL_CONFIG_KEY:string;
export const localDefaults:LocalConfig;
export function loadLocalConfig():LocalConfig;
export function saveLocalConfig(input:LocalConfig):LocalConfig;
export function localVoiceEnabled():boolean;
export function localMicEnabled():boolean;
export function requestLocalSpeech(data:Record<string,unknown>,signal?:AbortSignal):Promise<{audio:string;text:string;persona:string;cacheHit?:boolean}>;
