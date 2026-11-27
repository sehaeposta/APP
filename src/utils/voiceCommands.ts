import type { KaldiRecognizer, Model } from 'vosk-browser';

export type VoiceEngineMode = 'vosk' | 'webspeech';
export type VoiceActionCommand = 'basla' | 'cozdum' | 'tamam';

const BASE_URL = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
const VOSK_MODEL_URL = `${BASE_URL}models/vosk-model-small-tr-0.3.tar.gz`;
const TARGET_SAMPLE_RATE = 16000;

const VOICE_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};

// Keep decoding constrained to commands, subjects, [unk], and common Turkish distractors
// so WASM decoding finishes in a few milliseconds per chunk while absorbing non-command speech.
const VOSK_GRAMMAR_WORDS = [
  'başla',
  'başlat',
  'dur',
  'durdur',
  'çözdüm',
  'çözüldü',
  'çözdü',
  'çözdün',
  'tamam',
  'bitir',
  'bitti',
  'türkçe',
  'matematik',
  'fen',
  'bilimleri',
  'inkılap',
  'tarihi',
  'din',
  'kültürü',
  'sosyal',
  'bilgiler',
  'fizik',
  'kimya',
  'biyoloji',
  'ingilizce',
  'durum',
  'doğru',
  'yanlış',
  'soru',
  'cevap',
  'olur',
  'oldu',
  'tam',
  'bir',
  'iki',
  'üç',
  'bu',
  'şu',
  'o',
  'ne',
  'evet',
  'hayır',
  'değil',
  'ama',
  've',
  'ile',
  'için',
  'gibi',
  'kadar',
  'çok',
  'az',
  'var',
  'yok',
  'şimdi',
  'sonra',
  'hadi',
  'şey',
  'yani',
  'peki',
  'lütfen',
  'merhaba',
  '[unk]',
];

const VOSK_GRAMMAR_JSON = JSON.stringify(VOSK_GRAMMAR_WORDS);

function downsampleToTargetRate(
  input: Float32Array,
  sourceRate: number,
  targetRate: number
): Float32Array {
  if (input.length === 0 || sourceRate <= 0) return new Float32Array(0);
  if (sourceRate <= targetRate) return new Float32Array(input);

  const ratio = sourceRate / targetRate;
  const outLength = Math.floor(input.length / ratio);
  if (outLength <= 0) return new Float32Array(0);

  const result = new Float32Array(outLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < outLength) {
    const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += input[i];
      count++;
    }
    result[offsetResult] =
      count > 0 ? accum / count : input[Math.min(offsetBuffer, input.length - 1)];
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function concatFloat32Arrays(arrays: Float32Array[]): Float32Array {
  let totalLength = 0;
  for (const arr of arrays) {
    totalLength += arr.length;
  }
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const arr of arrays) {
    merged.set(arr, offset);
    offset += arr.length;
  }
  return merged;
}

const COMMAND_WORD_TO_ACTION: Record<string, VoiceActionCommand> = {
  başla: 'basla',
  başlat: 'basla',
  dur: 'cozdum',
  durdur: 'cozdum',
  çözdüm: 'cozdum',
  çözüldü: 'cozdum',
  çözdü: 'cozdum',
  çözdün: 'cozdum',
  tamam: 'tamam',
  bitir: 'tamam',
  bitti: 'tamam',
};

const MIN_WORD_CONFIDENCE: Record<string, number> = {
  dur: 0.82,
  tamam: 0.82,
  bitir: 0.78,
  bitti: 0.78,
  durdur: 0.75,
  çözdüm: 0.72,
  çözüldü: 0.72,
  çözdü: 0.74,
  çözdün: 0.74,
  başla: 0.75,
  başlat: 0.75,
};

// Distinctive multi-syllable commands can trigger quickly from partial results
// (after 2 consecutive ~64ms frames) while short "dur"/"tamam" wait for final result.
const PARTIAL_SAFE_WORDS = new Set([
  'çözdüm',
  'çözüldü',
  'çözdü',
  'çözdün',
  'durdur',
  'başla',
  'başlat',
  'bitir',
]);

let cachedModel: Model | null = null;
let modelLoadPromise: Promise<Model> | null = null;

let activeSessionId = 0;
let activeStream: MediaStream | null = null;
let activeAudioContext: AudioContext | null = null;
let activeSource: MediaStreamAudioSourceNode | null = null;
let activeProcessor: ScriptProcessorNode | null = null;
let activeSilentGain: GainNode | null = null;
let activeRecognizer: KaldiRecognizer | null = null;

export function formatMicrophoneError(err: unknown): string {
  const name = (err as { name?: string })?.name ?? '';
  const message = (err as { message?: string })?.message ?? '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Mikrofon izni reddedildi. Tarayıcı adres çubuğundan mikrofon izni verin.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Cihazda kullanılabilir mikrofon bulunamadı.';
  }
  if (name === 'NotReadableError') {
    return 'Mikrofon şu anda başka bir uygulama tarafından kullanılıyor.';
  }
  if (message) {
    return message;
  }
  return 'Mikrofona erişilemedi.';
}

async function requestMicrophoneStream(): Promise<MediaStream> {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    throw new Error('Mikrofon erişimi için güvenli bağlantı (HTTPS veya localhost) gerekiyor.');
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Bu tarayıcı mikrofon erişimini (getUserMedia) desteklemiyor.');
  }
  return navigator.mediaDevices.getUserMedia({ audio: VOICE_AUDIO_CONSTRAINTS, video: false });
}

const VOSK_IDBFS_DB_NAME = '/vosk';
const VOSK_IDBFS_STORE_NAME = 'FILE_DATA';
const VOSK_MODEL_MARKER_KEY = `${VOSK_IDBFS_DB_NAME}/${VOSK_MODEL_URL.replace(/[\W]/g, '_')}/extracted.ok`;
const VOSK_CACHED_URL_STORAGE_KEY = 'studyflow_vosk_cached_url';

export type VoskCacheState = 'checking' | 'not-cached' | 'cached-loading' | 'ready';

const modelReadyListeners = new Set<() => void>();
let preloadPromise: Promise<boolean> | null = null;

export function isVoskModelCached(): boolean {
  return cachedModel !== null && cachedModel.ready;
}

export function subscribeVoskModelReady(listener: () => void): () => void {
  modelReadyListeners.add(listener);
  if (isVoskModelCached()) {
    listener();
  }
  return () => {
    modelReadyListeners.delete(listener);
  };
}

function markVoskModelReady(): void {
  try {
    localStorage.setItem(VOSK_CACHED_URL_STORAGE_KEY, VOSK_MODEL_URL);
  } catch {
    // Ignore storage quota errors
  }
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    void navigator.storage.persist().catch(() => {});
  }
  modelReadyListeners.forEach((listener) => listener());
}

export async function hasVoskPersistentCache(): Promise<boolean> {
  if (isVoskModelCached()) return true;
  if (typeof indexedDB === 'undefined') return false;

  try {
    if (typeof indexedDB.databases === 'function') {
      const dbs = await indexedDB.databases();
      if (!dbs.some((db) => db.name === VOSK_IDBFS_DB_NAME)) {
        return false;
      }
    } else if (
      typeof localStorage === 'undefined' ||
      localStorage.getItem(VOSK_CACHED_URL_STORAGE_KEY) !== VOSK_MODEL_URL
    ) {
      return false;
    }

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (value: boolean) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };

      const req = indexedDB.open(VOSK_IDBFS_DB_NAME);
      req.onupgradeneeded = () => {
        // Avoid creating an empty /vosk DB before Emscripten IDBFS initializes FILE_DATA.
        try {
          req.transaction?.abort();
        } catch {
          // Ignore abort errors
        }
        done(false);
      };
      req.onerror = () => done(false);
      req.onblocked = () => done(false);
      req.onsuccess = () => {
        const db = req.result;
        const finish = (value: boolean) => {
          try {
            db.close();
          } catch {
            // Ignore close errors
          }
          done(value);
        };
        try {
          if (!db.objectStoreNames.contains(VOSK_IDBFS_STORE_NAME)) {
            finish(false);
            return;
          }
          const tx = db.transaction([VOSK_IDBFS_STORE_NAME], 'readonly');
          const countReq = tx.objectStore(VOSK_IDBFS_STORE_NAME).count(VOSK_MODEL_MARKER_KEY);
          countReq.onsuccess = () => finish((countReq.result ?? 0) > 0);
          countReq.onerror = () => finish(false);
        } catch {
          finish(false);
        }
      };
    });
  } catch {
    return false;
  }
}

export async function preloadCachedVoskModel(
  onStateChange?: (state: VoskCacheState) => void
): Promise<boolean> {
  if (isVoskModelCached()) {
    onStateChange?.('ready');
    return true;
  }

  onStateChange?.('checking');
  const hasCache = await hasVoskPersistentCache();
  if (!hasCache) {
    try {
      localStorage.removeItem(VOSK_CACHED_URL_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    onStateChange?.('not-cached');
    return false;
  }

  onStateChange?.('cached-loading');
  if (!preloadPromise) {
    preloadPromise = loadVoskModel()
      .then(() => true)
      .catch(() => false)
      .finally(() => {
        preloadPromise = null;
      });
  }

  const loaded = await preloadPromise;
  onStateChange?.(loaded && isVoskModelCached() ? 'ready' : 'not-cached');
  return loaded;
}

export async function loadVoskModel(): Promise<Model> {
  if (cachedModel && cachedModel.ready) {
    return cachedModel;
  }
  if (modelLoadPromise) {
    return modelLoadPromise;
  }

  modelLoadPromise = (async () => {
    const Vosk = await import('vosk-browser');
    const model = new Vosk.Model(VOSK_MODEL_URL, -1);

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timeoutId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          model.terminate();
        } catch {
          // Ignore terminate failure on timeout
        }
        reject(new Error('Vosk modeli zaman aşımına uğradı.'));
      }, 90000);

      model.on('load', (message) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        if (message.event === 'load' && message.result) {
          resolve();
        } else {
          reject(new Error('Vosk modeli yüklenemedi.'));
        }
      });

      model.on('error', (message) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        const errText = message.event === 'error' ? message.error : 'Vosk model hatası.';
        reject(new Error(`Vosk model hatası: ${errText}`));
      });
    });

    cachedModel = model;
    markVoskModelReady();
    return model;
  })();

  try {
    return await modelLoadPromise;
  } catch (err) {
    modelLoadPromise = null;
    cachedModel = null;
    throw err;
  }
}

function createAudioContextForVosk(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  try {
    return new AudioCtx({ sampleRate: 16000 });
  } catch {
    return new AudioCtx();
  }
}

function cleanupAudioGraph(): void {
  if (activeProcessor) {
    activeProcessor.onaudioprocess = null;
    try {
      activeProcessor.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    activeProcessor = null;
  }
  if (activeSource) {
    try {
      activeSource.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    activeSource = null;
  }
  if (activeSilentGain) {
    try {
      activeSilentGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    activeSilentGain = null;
  }
  if (activeRecognizer) {
    try {
      activeRecognizer.remove();
    } catch {
      // Ignore recognizer cleanup errors
    }
    activeRecognizer = null;
  }
  if (activeStream) {
    activeStream.getTracks().forEach((track) => track.stop());
    activeStream = null;
  }
  if (activeAudioContext) {
    const ctx = activeAudioContext;
    activeAudioContext = null;
    if (ctx.state !== 'closed') {
      ctx.close().catch(() => {});
    }
  }
}

function normalizeTokens(rawText: string): string[] {
  return rawText
    .toLocaleLowerCase('tr-TR')
    .replace(/[.,!?;:'"()]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0 && token !== '[unk]');
}

function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / samples.length);
}

export async function startVoskVoiceListening(options: {
  onCommand: (command: VoiceActionCommand) => void;
  onSubjectText?: (text: string) => void;
  onStatus?: (text: string) => void;
  onError?: (message: string) => void;
}): Promise<void> {
  const { onCommand, onSubjectText, onStatus, onError } = options;
  await stopVoskVoiceListening();
  const sessionId = ++activeSessionId;

  let stream: MediaStream | null = null;
  try {
    const micPromise = requestMicrophoneStream();
    if (isVoskModelCached()) {
      onStatus?.('Vosk başlatılıyor...');
    } else {
      onStatus?.('Vosk önbelleği kontrol ediliyor...');
      void hasVoskPersistentCache().then((persisted) => {
        if (sessionId !== activeSessionId || isVoskModelCached()) return;
        onStatus?.(
          persisted
            ? 'Kayıtlı Türkçe Vosk modeli önbellekten yükleniyor...'
            : 'Türkçe Vosk modeli indiriliyor (yalnızca ilk sefer ~35 MB)...'
        );
      });
    }

    const [micStream, model] = await Promise.all([micPromise, loadVoskModel()]);
    stream = micStream;

    if (sessionId !== activeSessionId) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    const audioContext = createAudioContextForVosk();
    if (audioContext.state === 'suspended') {
      await audioContext.resume();
    }

    if (sessionId !== activeSessionId) {
      stream.getTracks().forEach((t) => t.stop());
      audioContext.close().catch(() => {});
      return;
    }

    const recognizerSampleRate =
      audioContext.sampleRate >= TARGET_SAMPLE_RATE
        ? TARGET_SAMPLE_RATE
        : audioContext.sampleRate;
    // Closed Turkish grammar with [unk] and common distractors keeps per-chunk WASM decoding
    // under a few milliseconds while absorbing non-command speech instead of collapsing onto "dur".
    const recognizer = new model.KaldiRecognizer(recognizerSampleRate, VOSK_GRAMMAR_JSON);
    recognizer.setWords(true);

    let pendingPartialWord: string | null = null;
    let utteranceTriggered = false;
    const maxPendingSamples = recognizerSampleRate;
    let inFlightChunks = 0;
    let lastChunkSentAt = 0;
    let pendingSamples: Float32Array[] = [];
    let pendingSampleCount = 0;
    let pendingFinalize = false;

    const enqueuePending = (chunk: Float32Array) => {
      if (chunk.length === 0) return;
      pendingSamples.push(chunk);
      pendingSampleCount += chunk.length;
      while (pendingSampleCount > maxPendingSamples && pendingSamples.length > 1) {
        const dropped = pendingSamples.shift();
        if (dropped) {
          pendingSampleCount -= dropped.length;
        }
      }
    };

    const flushAudioQueue = (forceFinalize = false) => {
      if (sessionId !== activeSessionId || !activeRecognizer) return;
      if (forceFinalize) {
        pendingFinalize = true;
      }
      const now = Date.now();
      if (inFlightChunks > 0 && now - lastChunkSentAt > 1500) {
        inFlightChunks = 0;
      }
      if (inFlightChunks > 0) return;

      if (pendingSamples.length > 0) {
        const merged =
          pendingSamples.length === 1 ? pendingSamples[0] : concatFloat32Arrays(pendingSamples);
        pendingSamples = [];
        pendingSampleCount = 0;
        inFlightChunks += 1;
        lastChunkSentAt = now;
        activeRecognizer.acceptWaveformFloat(merged, recognizerSampleRate);
        return;
      }

      if (pendingFinalize) {
        pendingFinalize = false;
        activeRecognizer.retrieveFinalResult();
      }
    };

    recognizer.on('partialresult', (message) => {
      if (sessionId !== activeSessionId || message.event !== 'partialresult') return;
      inFlightChunks = Math.max(0, inFlightChunks - 1);
      flushAudioQueue();
      if (utteranceTriggered) return;

      const tokens = normalizeTokens(message.result?.partial ?? '');
      if (tokens.length !== 1) {
        pendingPartialWord = null;
        return;
      }

      const token = tokens[0];
      if (!PARTIAL_SAFE_WORDS.has(token)) {
        pendingPartialWord = null;
        return;
      }

      if (pendingPartialWord === token) {
        const command = COMMAND_WORD_TO_ACTION[token];
        if (command) {
          utteranceTriggered = true;
          pendingPartialWord = null;
          onCommand(command);
        }
      } else {
        pendingPartialWord = token;
      }
    });

    recognizer.on('result', (message) => {
      if (sessionId !== activeSessionId || message.event !== 'result') return;
      inFlightChunks = Math.max(0, inFlightChunks - 1);
      flushAudioQueue();
      const wasTriggered = utteranceTriggered;
      utteranceTriggered = false;
      pendingPartialWord = null;

      if (wasTriggered) return;

      const tokens = normalizeTokens(message.result?.text ?? '');
      if (tokens.length === 0 || tokens.length > 3) {
        return;
      }

      if (tokens.length === 1) {
        const token = tokens[0];
        const command = COMMAND_WORD_TO_ACTION[token];
        if (command) {
          const wordInfos = Array.isArray(message.result?.result) ? message.result.result : [];
          const matchedInfo = wordInfos.find(
            (w) => w.word.toLocaleLowerCase('tr-TR') === token
          );
          const minConf = MIN_WORD_CONFIDENCE[token] ?? 0.75;
          if (!matchedInfo || typeof matchedInfo.conf !== 'number' || matchedInfo.conf >= minConf) {
            onCommand(command);
          }
          return;
        }
      }

      onSubjectText?.(tokens.join(' '));
    });

    recognizer.on('error', (message) => {
      if (sessionId !== activeSessionId) return;
      inFlightChunks = Math.max(0, inFlightChunks - 1);
      flushAudioQueue();
      if (message.event === 'error') {
        onError?.(message.error || 'Vosk ses tanıma hatası.');
      }
    });

    const source = audioContext.createMediaStreamSource(stream);
    const bufferSize = audioContext.sampleRate <= 24000 ? 2048 : 4096;
    const processor = audioContext.createScriptProcessor(bufferSize, 1, 1);
    const silentGain = audioContext.createGain();
    silentGain.gain.value = 0;

    // Adaptive RMS voice-activity gate with a 2-chunk pre-roll buffer (~170-256ms) and
    // 380ms hangover so final results finalize rapidly while filtering ambient noise.
    const preRoll: Float32Array[] = [];
    let noiseFloorRms = 0.006;
    let lastSpeechAt = 0;
    let gateOpen = false;

    processor.onaudioprocess = (event) => {
      if (sessionId !== activeSessionId || !activeRecognizer) return;
      try {
        const input = event.inputBuffer.getChannelData(0);
        const rms = computeRms(input);
        const now = Date.now();
        const threshold = Math.max(0.01, noiseFloorRms * 2.6);

        if (rms < threshold && !gateOpen) {
          noiseFloorRms = Math.min(0.05, Math.max(0.002, noiseFloorRms * 0.92 + rms * 0.08));
        }

        if (rms >= threshold) {
          lastSpeechAt = now;
          if (!gateOpen) {
            gateOpen = true;
            pendingFinalize = false;
            for (const buffered of preRoll) {
              enqueuePending(buffered);
            }
            preRoll.length = 0;
          }
        }

        const pcm = downsampleToTargetRate(input, audioContext.sampleRate, recognizerSampleRate);
        if (gateOpen) {
          if (now - lastSpeechAt <= 380) {
            enqueuePending(pcm);
            flushAudioQueue();
          } else {
            gateOpen = false;
            pendingPartialWord = null;
            flushAudioQueue(true);
          }
        } else {
          preRoll.push(pcm);
          if (preRoll.length > 2) {
            preRoll.shift();
          }
        }
      } catch (err) {
        console.warn('Vosk waveform processing error:', err);
      }
    };

    activeStream = stream;
    activeAudioContext = audioContext;
    activeSource = source;
    activeProcessor = processor;
    activeSilentGain = silentGain;
    activeRecognizer = recognizer;

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(audioContext.destination);

    onStatus?.('Vosk çevrimdışı ses tanıma aktif');
  } catch (err) {
    if (stream && activeStream !== stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
    if (sessionId === activeSessionId) {
      cleanupAudioGraph();
    }
    const msg = formatMicrophoneError(err);
    onError?.(msg);
    throw err;
  }
}

export async function stopVoskVoiceListening(): Promise<void> {
  activeSessionId++;
  cleanupAudioGraph();
}
