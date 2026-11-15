import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capgo/capacitor-speech-recognition';
import type { Language } from '../types';
import { translations } from '../i18n/translations';

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onresult:
    | ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void)
    | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

// The best match for what was heard among the names in a list: the whole phrase
// inside a name first, then any longer word of it. Undefined when nothing fits.
export function matchSpoken<T>(
  spoken: string,
  items: T[],
  nameOf: (item: T) => string,
): T | undefined {
  const heard = spoken.trim().toLocaleLowerCase();
  if (!heard) return undefined;
  return (
    items.find((item) => nameOf(item).toLocaleLowerCase().includes(heard)) ??
    items.find((item) =>
      heard
        .split(/\s+/)
        .some(
          (word) =>
            word.length > 2 && nameOf(item).toLocaleLowerCase().includes(word),
        ),
    )
  );
}

// Speak-to-fill for one field. In the Android app the browser's speech API does not
// exist, so the phone's own recogniser is used through a plugin, which also asks for
// the microphone permission. In a browser the Web Speech API is used.
export function useVoiceInput(lang: Language, onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const web = useRef<Recognition | null>(null);
  // True while the permission prompt is up or the phone is listening
  const busy = useRef(false);
  const gone = useRef(false);
  // Always call the newest callback, not the one from the render that started listening
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const native = Capacitor.isNativePlatform();
  const t = translations[lang];

  const stop = () => {
    if (native) {
      if (busy.current) SpeechRecognition.stop().catch(() => {});
    } else if (web.current) {
      const recognition = web.current;
      recognition.onstart =
        recognition.onend =
        recognition.onerror =
        recognition.onresult =
          null;
      recognition.abort();
      web.current = null;
    }
    busy.current = false;
    setListening(false);
  };

  useEffect(() => {
    // In development React mounts, unmounts and mounts again; without this the first
    // unmount left the screen marked as gone, and the microphone button did nothing
    gone.current = false;
    return () => {
      gone.current = true;
      stop();
    };
  }, []);

  const deliver = (text: string) => {
    const heard = text.trim();
    if (heard && !gone.current) onTextRef.current(heard);
  };

  const startNative = async () => {
    busy.current = true;
    setError('');
    try {
      let permission = await SpeechRecognition.checkPermissions();
      if (permission.speechRecognition !== 'granted') {
        permission = await SpeechRecognition.requestPermissions();
      }
      if (permission.speechRecognition !== 'granted') {
        setError(t.voiceMicDenied);
        return;
      }
      const { available } = await SpeechRecognition.available();
      if (!available) {
        setError(t.voiceNotSupported);
        return;
      }
      if (gone.current || !busy.current) return;
      setListening(true);
      const result = await SpeechRecognition.start({
        language: lang === 'ta' ? 'ta-IN' : 'en-IN',
        maxResults: 1,
        partialResults: false,
        popup: false,
      });
      if (busy.current) deliver(result.matches?.[0] ?? '');
    } catch (err) {
      // Stopping by hand or hearing nothing also ends up here; neither is worth a message
      const message = String((err as { message?: string })?.message ?? err);
      if (busy.current && !/no match|cancel|stop|speech timeout/i.test(message)) {
        setError(t.voiceFailed);
      }
    } finally {
      busy.current = false;
      if (!gone.current) setListening(false);
    }
  };

  const startWeb = async () => {
    const speechWindow = window as SpeechWindow;
    const Constructor =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Constructor) {
      setError(t.voiceNotSupported);
      return;
    }
    // Ask for the microphone first so a refusal gets a clear message
    if (navigator.mediaDevices?.getUserMedia) {
      busy.current = true;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Let go of it straight away so the recogniser can have the microphone
        stream.getTracks().forEach((track) => track.stop());
      } catch {
        setError(t.voiceMicDenied);
        return;
      } finally {
        busy.current = false;
      }
      if (gone.current) return;
    }
    try {
      const recognition = new Constructor();
      recognition.lang = lang === 'ta' ? 'ta-IN' : 'en-IN';
      recognition.continuous = recognition.interimResults = false;
      recognition.onstart = () => setListening(true);
      recognition.onend = () => {
        setListening(false);
        web.current = null;
      };
      recognition.onerror = (event) => {
        setListening(false);
        if (event?.error === 'no-speech' || event?.error === 'aborted') return;
        setError(
          event?.error === 'not-allowed' ? t.voiceMicNeeded : t.voiceFailed,
        );
      };
      recognition.onresult = (event) => deliver(event.results[0][0].transcript);
      web.current = recognition;
      setError('');
      setListening(true);
      recognition.start();
    } catch {
      stop();
      setError(t.voiceFailed);
    }
  };

  const toggle = () => {
    if (listening || web.current) {
      stop();
      return;
    }
    if (busy.current) return;
    void (native ? startNative() : startWeb());
  };

  return { listening, error, toggle, stop };
}
