import type { KaldiRecognizer, Model } from 'vosk-browser';

export type VoiceEngineMode = 'vosk' | 'webspeech';
export type VoiceActionCommand = 'basla' | 'cozdum' | 'tamam';

const BASE_URL = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
const VOSK_MODEL_URL = `${BASE_URL}models/vosk-model-small-tr-0.3.tar.gz`;

const VOICE_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};

const COMMAND_WORD_TO_ACTION: Record<string, VoiceActionCommand> = {
  başla: 'basla',
  başlat: 'basla',
  dur: 'cozdum',
  durdur: 'cozdum',
  çözdüm: 'cozdum',
  tamam: 'tamam',
  bitir: 'tamam',
};

const MIN_WORD_CONFIDENCE: Record<string, number> = {
  dur: 0.82,
  tamam: 0.82,
  bitir: 0.80,
  durdur: 0.78,
  çözdüm: 0.75,
  başla: 0.75,
  başlat: 0.75,
};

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

export function isVoskModelCached(): boolean {
  return cachedModel !== null && cachedModel.ready;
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
    onStatus?.(
      isVoskModelCached()
        ? 'Vosk başlatılıyor...'
        : 'Türkçe Vosk modeli hazırlanıyor (ilk sefer ~35 MB)...'
    );

    const [micStream, model] = await Promise.all([requestMicrophoneStream(), loadVoskModel()]);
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

    // Use open-vocabulary Turkish recognition rather than a closed grammar list so
    // non-command speech and ambient noises are not force-mapped onto commands.
    // Only act on finalized results for standalone command words with high confidence.
    const recognizer = new model.KaldiRecognizer(audioContext.sampleRate);
    recognizer.setWords(true);

    recognizer.on('result', (message) => {
      if (sessionId !== activeSessionId || message.event !== 'result') return;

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
      if (message.event === 'error') {
        onError?.(message.error || 'Vosk ses tanıma hatası.');
      }
    });

    const source = audioContext.createMediaStreamSource(stream);
    const bufferSize = audioContext.sampleRate <= 24000 ? 2048 : 4096;
    const processor = audioContext.createScriptProcessor(bufferSize, 1, 1);
    const silentGain = audioContext.createGain();
    silentGain.gain.value = 0;

    // Adaptive RMS voice-activity gate with a 3-chunk pre-roll buffer and fast 550ms
    // hangover so finalized results arrive promptly while ignoring ambient sounds.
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
            for (const buffered of preRoll) {
              activeRecognizer.acceptWaveformFloat(buffered, audioContext.sampleRate);
            }
            preRoll.length = 0;
          }
        }

        if (gateOpen) {
          if (now - lastSpeechAt <= 550) {
            activeRecognizer.acceptWaveformFloat(input, audioContext.sampleRate);
          } else {
            gateOpen = false;
            activeRecognizer.retrieveFinalResult();
          }
        } else {
          preRoll.push(new Float32Array(input));
          if (preRoll.length > 3) {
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
