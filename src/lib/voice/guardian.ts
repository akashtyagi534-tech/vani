/**
 * Clean-room acoustic Voice Guardian for Vani.
 * Uses real RMS audio energy levels (from VaniSpeechPlugin / Web Speech fallback)
 * for noise-floor estimation, speech/silence gating, clipping & short-utterance feedback,
 * with clean-room guidance text in English, Hindi, and Bengali.
 */

export type GuideLang = 'en' | 'hi' | 'bn';

export type GuardianVerdict =
  | 'ok'
  | 'too_quiet'
  | 'too_loud'
  | 'too_short'
  | 'noisy_background';

export const VOICE_GUIDE_COPY: Record<GuideLang, Record<GuardianVerdict, string>> = {
  en: {
    ok: 'Clear speech detected.',
    too_quiet: 'Voice was very soft — speak slightly closer to the microphone.',
    too_loud: 'Audio is clipping — move slightly back from the mic.',
    too_short: 'Speech was too short — hold your thought for at least 1 second.',
    noisy_background: 'Background noise is high — move to a quieter spot or turn on echo cancel.',
  },
  hi: {
    ok: 'Awaaz bilkul saaf mili.',
    too_quiet: 'Awaaz bahut dheemi thi — mic ke thoda paas se bolo.',
    too_loud: 'Awaaz bahut tez / clip ho rahi hai — mic se halka peeche hato.',
    too_short: 'Sentence bahut chhota tha — kam se kam 1 second tak bolo.',
    noisy_background: 'Aas-paas shor zyada hai — shaant jagah ya echo cancel try karo.',
  },
  bn: {
    ok: 'Kotha porishkar shona geche.',
    too_quiet: 'Awaaz khub aste chhilo — mic-er kache ese bolun.',
    too_loud: 'Awaaz khub jore hoyeche — mic theke ektu dure soroon.',
    too_short: 'Kotha khub chhoto chhilo — kompokkhe 1 second bolun.',
    noisy_background: 'Pichone shobdo beshi — shanto jaygay try korun.',
  },
};

export function resolveGuideLang(bcp47: string): GuideLang {
  const lower = bcp47.toLowerCase();
  if (lower.startsWith('bn')) return 'bn';
  if (lower.startsWith('hi')) return 'hi';
  return 'en';
}

export function evaluateVoiceSample(sample: {
  rmsValues: number[];
  durationMs: number;
  noiseFloor?: number;
}): {
  verdict: GuardianVerdict;
  avgRms: number;
  peakRms: number;
  noiseFloor: number;
  snrRatio: number;
} {
  const vals = sample.rmsValues.filter((v) => Number.isFinite(v) && v >= 0);
  if (sample.durationMs < 500 || vals.length === 0) {
    return { verdict: 'too_short', avgRms: 0, peakRms: 0, noiseFloor: sample.noiseFloor ?? 0.08, snrRatio: 0 };
  }
  const sorted = [...vals].sort((a, b) => a - b);
  const floor = sample.noiseFloor ?? sorted[Math.floor(sorted.length * 0.2)] ?? 0.08;
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const peak = sorted[sorted.length - 1];
  const snr = floor > 0.001 ? avg / floor : avg * 100;

  let verdict: GuardianVerdict = 'ok';
  if (peak >= 0.96 && avg >= 0.72) verdict = 'too_loud';
  else if (avg < 0.06 && peak < 0.14) verdict = 'too_quiet';
  else if (floor >= 0.42 && snr < 1.35) verdict = 'noisy_background';

  return {
    verdict,
    avgRms: Number(avg.toFixed(3)),
    peakRms: Number(peak.toFixed(3)),
    noiseFloor: Number(floor.toFixed(3)),
    snrRatio: Number(snr.toFixed(2)),
  };
}
