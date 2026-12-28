import { useEffect, useState } from 'react';
import { getTtsSnapshot, subscribeTts, type TtsSnapshot } from './tts';

/** React binding for the shared TTS playback state (who is speaking, errors, active engine). */
export function useTts(): TtsSnapshot {
  const [snapshot, setSnapshot] = useState<TtsSnapshot>(() => getTtsSnapshot());
  useEffect(() => subscribeTts(setSnapshot), []);
  return snapshot;
}
