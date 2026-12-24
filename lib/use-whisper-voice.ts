'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

interface UseWhisperVoiceOptions {
  locale: string;
  onTranscript: (text: string) => void;
  onError: (message: string) => void;
  onStart?: () => void;
  onStop?: () => void;
}

/**
 * Microphone capture with local Whisper transcription.
 *
 * Records with MediaRecorder, decodes the audio in the browser to 16 kHz mono
 * PCM, and posts it to `/api/voice/transcribe`. This avoids the browser Web
 * Speech service, which fails with "network" errors in many environments, and
 * keeps the audio on this machine.
 */
export function useWhisperVoice({
  locale,
  onTranscript,
  onError,
  onStart,
  onStop,
}: UseWhisperVoiceOptions) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const silenceIntervalRef = useRef<number | null>(null);
  const maxTimeoutRef = useRef<number | null>(null);
  const discardRecordingRef = useRef(false);
  const requestIdRef = useRef(0);

  const localeRef = useRef(locale);
  localeRef.current = locale;
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onStartRef = useRef(onStart);
  onStartRef.current = onStart;
  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;

  const clearTimers = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (silenceIntervalRef.current !== null) {
      window.clearInterval(silenceIntervalRef.current);
      silenceIntervalRef.current = null;
    }
    if (maxTimeoutRef.current !== null) {
      window.clearTimeout(maxTimeoutRef.current);
      maxTimeoutRef.current = null;
    }
  }, []);

  const cleanupStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  }, []);

  const transcribeBlob = useCallback(async (blob: Blob, requestId: number) => {
    setTranscribing(true);
    let decodeCtx: AudioContext | null = null;
    try {
      const audioWindow = window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const AudioCtx = audioWindow.AudioContext || audioWindow.webkitAudioContext;
      if (!AudioCtx || typeof OfflineAudioContext === 'undefined') {
        throw new Error('Audio decoding is not supported in this browser. Try Chrome or Edge.');
      }
      let audioBuffer: AudioBuffer;
      try {
        decodeCtx = new AudioCtx();
        const raw = await blob.arrayBuffer();
        audioBuffer = await decodeCtx.decodeAudioData(raw);
      } catch {
        throw new Error('Could not process the recording. Please try again.');
      } finally {
        if (decodeCtx) {
          void decodeCtx.close().catch(() => undefined);
          decodeCtx = null;
        }
      }
      const duration = Math.min(audioBuffer.duration, 60);
      if (duration < 0.15) {
        throw new Error('Recording was too short. Tap the mic and speak, then stop.');
      }
      const length = Math.max(1, Math.ceil(duration * 16000));
      const offline = new OfflineAudioContext(1, length, 16000);
      const source = offline.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(offline.destination);
      source.start(0);
      const rendered = await offline.startRendering();
      const pcm = rendered.getChannelData(0).slice();
      const { data: sessionData } = await supabase.auth.getSession();
      const whisperLang = ['hi', 'bn', 'ta', 'te', 'es', 'fr', 'mr', 'ml', 'gu', 'pa'].includes(localeRef.current)
        ? localeRef.current
        : 'en';
      const res = await fetch(`/api/voice/transcribe?lang=${whisperLang}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            Authorization: `Bearer ${sessionData.session?.access_token ?? ''}`,
          },
          body: pcm.buffer,
        }
      );
      const payload = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(payload.error || 'Voice transcription failed.');
      if (requestId !== requestIdRef.current) return;
      const text = (payload.text || '').replace(/\s+/g, ' ').trim();
      if (!text) {
        onErrorRef.current('Did not catch any speech. Please try again and speak clearly.');
        return;
      }
      onTranscriptRef.current(text);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      onErrorRef.current(
        err instanceof Error ? err.message : 'Voice transcription failed. Please try again.'
      );
    } finally {
      if (requestId === requestIdRef.current) setTranscribing(false);
    }
  }, []);

  const cancel = useCallback(() => {
    requestIdRef.current += 1;
    clearTimers();
    discardRecordingRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Recorder already stopped.
      }
    }
    recorderRef.current = null;
    cleanupStream();
    chunksRef.current = [];
    setListening(false);
    setTranscribing(false);
  }, [clearTimers, cleanupStream]);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || listening || transcribing) return false;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onErrorRef.current('Voice input is not supported in this browser. Try Chrome or Edge.');
      return false;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      onErrorRef.current(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'Microphone permission was blocked. Allow microphone access for this site and try again.'
          : name === 'NotFoundError'
            ? 'No microphone was found. Connect or enable one and try again.'
            : 'Could not start the microphone. Check your audio device and try again.'
      );
      return false;
    }

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    chunksRef.current = [];
    discardRecordingRef.current = false;
    streamRef.current = stream;

    let recorder: MediaRecorder;
    try {
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(
        (candidate) =>
          typeof MediaRecorder.isTypeSupported === 'function' &&
          MediaRecorder.isTypeSupported(candidate)
      );
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      onErrorRef.current('Could not start voice recording in this browser. Try Chrome or Edge.');
      return false;
    }
    recorderRef.current = recorder;

    // Optional silence detection: stop automatically once the learner pauses
    // after speaking (maximum recording length is still 60 seconds).
    let analyserCtx: AudioContext | null = null;
    try {
      const audioWindow = window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const AudioCtx = audioWindow.AudioContext || audioWindow.webkitAudioContext;
      if (AudioCtx) {
        analyserCtx = new AudioCtx();
        audioCtxRef.current = analyserCtx;
        const analyser = analyserCtx.createAnalyser();
        analyser.fftSize = 1024;
        analyserCtx.createMediaStreamSource(stream).connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        let hasSpoken = false;
        let silenceSince: number | null = null;
        silenceIntervalRef.current = window.setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          let sum = 0;
          for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
          const rms = Math.sqrt(sum / samples.length);
          if (rms > 0.02) {
            hasSpoken = true;
            silenceSince = null;
          } else if (hasSpoken) {
            if (silenceSince === null) {
              silenceSince = Date.now();
            } else if (Date.now() - silenceSince > 1800) {
              silenceSince = null;
              const active = recorderRef.current;
              if (active && active.state !== 'inactive') active.stop();
            }
          }
        }, 200);
      }
    } catch {
      // Silence detection is optional; manual stop still works.
    }

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onerror = () => {
      onErrorRef.current('Microphone recording failed. Please try again.');
    };
    recorder.onstop = () => {
      clearTimers();
      stream.getTracks().forEach((track) => track.stop());
      if (streamRef.current === stream) streamRef.current = null;
      if (analyserCtx) {
        void analyserCtx.close().catch(() => undefined);
        if (audioCtxRef.current === analyserCtx) audioCtxRef.current = null;
      }
      if (recorderRef.current === recorder) recorderRef.current = null;
      setListening(false);
      onStopRef.current?.();

      const blob = new Blob(chunksRef.current, {
        type: recorder.mimeType || 'audio/webm',
      });
      chunksRef.current = [];
      if (discardRecordingRef.current || requestId !== requestIdRef.current) {
        discardRecordingRef.current = false;
        return;
      }
      if (blob.size < 500) {
        onErrorRef.current('Did not catch any audio. Please try again.');
        return;
      }
      void transcribeBlob(blob, requestId);
    };

    recorder.start();
    setListening(true);
    onStartRef.current?.();
    maxTimeoutRef.current = window.setTimeout(() => {
      const active = recorderRef.current;
      if (active && active.state !== 'inactive') active.stop();
    }, 60000);
    return true;
  }, [clearTimers, listening, transcribing, transcribeBlob]);

  // Stop recording and release the microphone when the component unmounts.
  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      clearTimers();
      discardRecordingRef.current = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Recorder already stopped.
        }
      }
      recorderRef.current = null;
      const stream = streamRef.current;
      if (stream) stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
        audioCtxRef.current = null;
      }
    };
  }, [clearTimers]);

  return { listening, transcribing, start, stop, cancel };
}
