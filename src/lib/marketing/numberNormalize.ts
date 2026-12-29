/**
 * TTS number normalization for Hindi/Marathi (Devanagari) and English/Hinglish.
 *
 * Adapted from `akashtyagi534-tech/ghost-creator-vani`
 * (`modules/tts_number_normalize.py`, MIT, commit 4bb92f30cea295151e4bbca1a0529b89448c8f01).
 */

const HINDI_0_99: readonly string[] = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैतालीस', 'चौवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्नासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सतासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सतानवे', 'अट्ठानवे', 'निन्यानवे',
];

const EN_ONES: readonly string[] = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];

const EN_TENS: readonly string[] = [
  '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
];

export function devanagariIndianCardinal(n: number): string {
  const num = Math.trunc(n);
  if (!Number.isFinite(num)) return String(n);
  if (num < 0) return `ऋण ${devanagariIndianCardinal(-num)}`;
  if (num < 100) return HINDI_0_99[num];

  const parts: string[] = [];
  let rem = num;
  if (rem >= 10_000_000) {
    const crore = Math.floor(rem / 10_000_000);
    rem %= 10_000_000;
    parts.push(`${devanagariIndianCardinal(crore)} करोड़`);
  }
  if (rem >= 100_000) {
    const lakh = Math.floor(rem / 100_000);
    rem %= 100_000;
    parts.push(`${devanagariIndianCardinal(lakh)} लाख`);
  }
  if (rem >= 1_000) {
    const thousand = Math.floor(rem / 1_000);
    rem %= 1_000;
    parts.push(`${devanagariIndianCardinal(thousand)} हज़ार`);
  }
  if (rem >= 100) {
    const hundred = Math.floor(rem / 100);
    rem %= 100;
    parts.push(`${HINDI_0_99[hundred]} सौ`);
  }
  if (rem > 0) parts.push(HINDI_0_99[rem]);
  return parts.join(' ');
}

function enUnder1000(n: number): string {
  if (n < 20) return EN_ONES[n];
  if (n < 100) {
    const t = Math.floor(n / 10);
    const o = n % 10;
    return o ? `${EN_TENS[t]} ${EN_ONES[o]}` : EN_TENS[t];
  }
  const h = Math.floor(n / 100);
  const rem = n % 100;
  return rem ? `${EN_ONES[h]} hundred ${enUnder1000(rem)}` : `${EN_ONES[h]} hundred`;
}

export function englishCardinal(n: number): string {
  const num = Math.trunc(n);
  if (!Number.isFinite(num)) return String(n);
  if (num < 0) return `minus ${englishCardinal(-num)}`;
  if (num < 1_000) return enUnder1000(num);

  const scales: Array<[number, string]> = [
    [1_000_000_000, 'billion'],
    [1_000_000, 'million'],
    [1_000, 'thousand'],
  ];
  const parts: string[] = [];
  let rem = num;
  for (const [value, label] of scales) {
    if (rem >= value) {
      const chunk = Math.floor(rem / value);
      rem %= value;
      parts.push(`${enUnder1000(chunk)} ${label}`);
    }
  }
  if (rem > 0) parts.push(enUnder1000(rem));
  return parts.join(' ');
}

export function expandNumbersInText(text: string, lang: string = 'hi'): string {
  if (!text) return '';
  const normLang = (lang || 'hi').trim().toLowerCase();
  let out = text;

  // Strip thousand separators between digits (e.g. 1,00,000 -> 100000).
  let prev = '';
  while (prev !== out) {
    prev = out;
    out = out.replace(/(\d),(?=\d)/g, '$1');
  }

  const intWords = (n: number): string => {
    if (normLang === 'hi' || normLang === 'mr') return devanagariIndianCardinal(n);
    return englishCardinal(n);
  };

  // Decimals first so 3.14 doesn't collapse separately.
  out = out.replace(/\b(\d+)\.(\d+)\b/g, (_m, whole: string, frac: string) => {
    const w = intWords(Number(whole));
    if (normLang === 'hi' || normLang === 'mr') {
      const digits = frac.split('').map((d) => HINDI_0_99[Number(d)]).join(' ');
      return `${w} दशमलव ${digits}`;
    }
    const digits = frac.split('').map((d) => EN_ONES[Number(d)]).join(' ');
    return `${w} point ${digits}`;
  });

  // Integers up to 12 digits.
  out = out.replace(/\b\d{1,12}\b/g, (raw) => {
    const n = Number(raw);
    if (!Number.isSafeInteger(n) || n < 0) return raw;
    return intWords(n);
  });

  return out;
}
