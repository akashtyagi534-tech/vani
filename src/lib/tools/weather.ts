import { getTransport, type HttpTransport, type HttpRequest } from '../ai/transport';

export type WeatherReport = {
  place: string;
  country: string;
  admin: string;
  latitude: number;
  longitude: number;
  tempC: number;
  feelsC: number | null;
  humidity: number | null;
  windKph: number | null;
  condition: string;
  code: number;
  maxC: number | null;
  minC: number | null;
  rainChance: number | null;
  summary: string;
};

type Json = Record<string, unknown>;

const WMO_CODES: Record<number, string> = {
  0: 'clear sky',
  1: 'mainly clear',
  2: 'partly cloudy',
  3: 'overcast',
  45: 'fog',
  48: 'freezing fog',
  51: 'light drizzle',
  53: 'drizzle',
  55: 'heavy drizzle',
  56: 'freezing drizzle',
  57: 'heavy freezing drizzle',
  61: 'light rain',
  63: 'rain',
  65: 'heavy rain',
  66: 'freezing rain',
  67: 'heavy freezing rain',
  71: 'light snow',
  73: 'snow',
  75: 'heavy snow',
  77: 'snow grains',
  80: 'light rain showers',
  81: 'rain showers',
  82: 'violent rain showers',
  85: 'snow showers',
  86: 'heavy snow showers',
  95: 'thunderstorm',
  96: 'thunderstorm with hail',
  99: 'heavy thunderstorm with hail',
};

export function weatherCondition(code: number): string {
  return WMO_CODES[code] ?? 'unknown conditions';
}

function asObj(v: unknown): Json | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null;
}

function asNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function fmtTemp(n: number | null): string {
  if (n === null) return '—';
  return `${Math.round(n * 10) / 10}°C`;
}

async function getJson(transport: HttpTransport, url: string, signal?: AbortSignal): Promise<unknown> {
  const req: HttpRequest = { url, method: 'GET', headers: { Accept: 'application/json' }, timeoutMs: 20_000 };
  let res;
  try {
    res = await transport.request(req, signal);
  } catch (err) {
    if (err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError') throw err;
    throw new Error('Weather service tak pahunch nahi paya — internet check karke dobara try karo.');
  }
  if (res.status >= 400) {
    throw new Error(`Weather service ne error diya (HTTP ${res.status}). Thodi der baad try karo.`);
  }
  try {
    return JSON.parse(res.body) as unknown;
  } catch {
    throw new Error('Weather service se galat jawab aaya. Dobara try karo.');
  }
}

const cache = new Map<string, { at: number; report: WeatherReport }>();
const CACHE_MS = 10 * 60 * 1000;

/** Test helper: forget cached forecasts. */
export function clearWeatherCache(): void {
  cache.clear();
}

export async function fetchWeather(
  rawPlace: string,
  opts: { transport?: HttpTransport; signal?: AbortSignal; now?: () => number } = {},
): Promise<WeatherReport> {
  const place = rawPlace.trim();
  if (!place) throw new Error('Jagah ka naam do (jaise Delhi, Mumbai, London).');
  const now = opts.now ?? Date.now;
  const key = place.toLowerCase();
  const hit = cache.get(key);
  if (hit && now() - hit.at < CACHE_MS) return hit.report;

  const transport = opts.transport ?? getTransport();
  const geoUrl =
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}` +
    '&count=1&language=en&format=json';
  const geo = asObj(await getJson(transport, geoUrl, opts.signal));
  const results = Array.isArray(geo?.results) ? geo!.results : [];
  const first = asObj(results[0]);
  if (!first) throw new Error(`“${place}” naam ki koi jagah nahi mili — city ka naam thoda clear likho.`);
  const lat = asNum(first.latitude);
  const lon = asNum(first.longitude);
  if (lat === null || lon === null) throw new Error(`“${place}” ki location nahi mili.`);
  const name = typeof first.name === 'string' ? first.name : place;
  const country = typeof first.country === 'string' ? first.country : '';
  const admin = typeof first.admin1 === 'string' ? first.admin1 : '';

  const forecastUrl =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=auto&forecast_days=1';
  const forecast = asObj(await getJson(transport, forecastUrl, opts.signal));
  const current = asObj(forecast?.current) ?? {};
  const daily = asObj(forecast?.daily) ?? {};
  const tempC = asNum(current.temperature_2m);
  if (tempC === null) throw new Error('Weather service ne temperature nahi diya. Dobara try karo.');
  const code = Math.round(asNum(current.weather_code) ?? -1);
  const feelsC = asNum(current.apparent_temperature);
  const humidity = asNum(current.relative_humidity_2m);
  const windKph = asNum(current.wind_speed_10m);
  const maxArr = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max : [];
  const minArr = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min : [];
  const rainArr = Array.isArray(daily.precipitation_probability_max) ? daily.precipitation_probability_max : [];
  const maxC = asNum(maxArr[0]);
  const minC = asNum(minArr[0]);
  const rainChance = asNum(rainArr[0]);
  const condition = weatherCondition(code);

  const bits: string[] = [];
  bits.push(`${name}${country ? `, ${country}` : ''}: ${fmtTemp(tempC)}`);
  if (feelsC !== null && Math.abs(feelsC - tempC) >= 1) bits.push(`feels ${fmtTemp(feelsC)}`);
  bits.push(condition);
  if (windKph !== null) bits.push(`wind ${Math.round(windKph)} km/h`);
  if (maxC !== null && minC !== null) bits.push(`aaj ${fmtTemp(minC)} se ${fmtTemp(maxC)}`);
  if (rainChance !== null) bits.push(`baarish ${Math.round(rainChance)}%`);
  if (humidity !== null) bits.push(`humidity ${Math.round(humidity)}%`);
  const summary = bits.join(', ') + '.';

  const report: WeatherReport = {
    place: name,
    country,
    admin,
    latitude: lat,
    longitude: lon,
    tempC,
    feelsC,
    humidity,
    windKph,
    condition,
    code,
    maxC,
    minC,
    rainChance,
    summary,
  };
  cache.set(key, { at: now(), report });
  return report;
}

export { round1 };
