export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}
import type { DeviceSpec } from '@/lib/device';

export interface EngineResult {
  text: string;
  engine: string;
}

const TIMEOUT_MS = 20000;

const SYSTEM_PROMPT = `Sen "NORA" adında Türkçe konuşan, yardımsever ve samimi bir yapay zekasın.
Kurallar:
- Her zaman Türkçe yanıt ver (kullanıcı başka dilde yazarsa o dilde yanıt verebilirsin).
- Yanıtlarını Markdown ile biçimlendir: madde işaretleri, **kalın** vurgular, gerektiğinde kod blokları kullan.
- Net, doğru ve yardımcı ol. Bilmediğin şeyde bunu dürüstçe söyle.
- Selamlamalara sıcak ve kişisel yanıt ver.`;

async function fetchWithTimeout(url: string, options: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- Layer 1-2: Cloud models (free, no key, no download) ---------- */

const OPENAI_COMPATIBLE_ENDPOINTS: Array<{ url: string; model: string; name: string }> = [
  {
    url: 'https://text.pollinations.ai/openai',
    model: 'openai-fast',
    name: 'Pollinations GPT (NORA Bulut)',
  },
];

async function tryOpenAiCompatible(
  endpoint: { url: string; model: string; name: string },
  messages: ChatMessage[],
): Promise<EngineResult | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(endpoint.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: endpoint.model,
          messages,
          temperature: 0.7,
          referrer: 'nora-ai-assistant',
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        const retryAfterSec = parseRetryAfter(body);
        if (retryAfterSec !== null && attempt === 0) {
          await sleep(Math.min(retryAfterSec * 1000 + 1500, 50000));
          continue;
        }
        return null;
      }
      const data = await res.json();
      const text: string | undefined = data?.choices?.[0]?.message?.content;
      if (!text || !text.trim()) return null;
      return { text: text.trim(), engine: endpoint.name };
    } catch {
      return null;
    }
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfter(body: string): number | null {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } };
    const msg = parsed?.error?.message ?? '';
    const match = msg.match(/Retry after (\d+)/);
    if (match) return Number(match[1]);
    if (/limit|unavailable/i.test(msg)) return 10;
    return null;
  } catch {
    return null;
  }
}

async function tryGetFallback(prompt: string): Promise<EngineResult | null> {
  try {
    const url = `https://text.pollinations.ai/${encodeURIComponent(prompt)}?referrer=nora-ai-assistant`;
    const res = await fetchWithTimeout(url, { method: 'GET' });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.trim() || text.trim().length < 2) return null;
    return { text: text.trim(), engine: 'Pollinations Simple' };
  } catch {
    return null;
  }
}

/* ---------- Layer 3: Local Turkish brain (works fully offline) ---------- */

type Intent =
  | 'greeting'
  | 'howareyou'
  | 'name'
  | 'thanks'
  | 'bye'
  | 'time'
  | 'date'
  | 'device'
  | 'capabilities'
  | 'joke'
  | 'math'
  | 'help'
  | 'weather'
  | 'identity';

function detectIntent(input: string): Intent | null {
  const t = input.toLowerCase().trim();
  if (/^(merhaba|selam|hey|günaydın|iyi akşamlar|iyi geceler|hello|hi)\b/.test(t)) return 'greeting';
  if (/(nasılsın|naber|ne haber|keyifler|iyi misin)/.test(t)) return 'howareyou';
  if (/(adın ne|ismin ne|kimsin|sen kimin|sen nesin|senin adın)/.test(t)) return 'name';
  if (/(teşekkür|sağ ?ol|saol|eyvallah|thanks)/.test(t)) return 'thanks';
  if (/(görüşürüz|hoşça kal|bay bay|bye|kendine iyi bak)/.test(t)) return 'bye';
  if (/(saat kaç|saat kac|what time)/.test(t)) return 'time';
  if (/(bugün ayın kaçı|hangi gün|tarih ne|bugün ne)/.test(t)) return 'date';
  if (/(telefonum|bilgisayarım|tabletim|cihazım|donanım|ram|işlemci|ekran kartı|pilim|şarjım)/.test(t)) return 'device';
  if (/(ne yapabilirsin|neler yapabilirsin|özelliklerin|yeteneklerin|kim olduğun|nasıl kullanırım)/.test(t)) return 'capabilities';
  if (/(şaka|fıkra|espri|gülme|komik)/.test(t)) return 'joke';
  if (/^[\s\d+\-*/().,^%]+$/.test(t) || /(kaç eder|hesapla|toplam|çarpım|çarp|topla|çıkar|böl)/.test(t)) return 'math';
  if (/(hava durumu|yağmur|sıcaklık|hava nasıl)/.test(t)) return 'weather';
  return null;
}

function safeMath(expr: string): string | null {
  const cleaned = expr
    .replace(/[x×]/gi, '*')
    .replace(/,/g, '.')
    .replace(/[^\d+\-*/().^%]/g, '');
  if (!cleaned || !/\d/.test(cleaned) || !/[+\-*/^%]/.test(cleaned)) return null;
  try {
    const jsExpr = cleaned.replace(/\^/g, '**');
    // eslint-disable-next-line no-new-func
    const result = Function(`"use strict"; return (${jsExpr});`)() as unknown;
    if (typeof result !== 'number' || !Number.isFinite(result)) return null;
    const rounded = Math.round(result * 1e10) / 1e10;
    return `${cleaned.replace(/\*\*/g, '^')} = **${rounded}**`;
  } catch {
    return null;
  }
}

const JOKES = [
  'Bir programıcı sabah kalkmış, kahvesini içmiş, günaydın demiş… sonra fark etmiş ki dün gece kodu derlemeyi unutmuş. 🙂',
  'İki byte birbirine çarpmış. Biri sormuş: "Napıyorsun?" Diğeri: "Bit bit çekiliyorum."',
  'Bilgisayarım bana küstü. Sebebini sordum, "404: Duygu bulunamadı" dedi.',
  'Matematik kitabı bile psikoloğa gitmiş. Çünkü içinde fazla problem varmış.',
  'Adam denize düşmüş, balıklar kurtarmış. Balıklar "suda dikkatli ol" demiş.',
];

function pickJoke(seed: number): string {
  return JOKES[seed % JOKES.length];
}

export function localBrain(
  input: string,
  deviceSpec: DeviceSpec | null,
  deviceSummaryText: string,
): EngineResult | null {
  const intent = detectIntent(input);
  if (!intent) return null;

  switch (intent) {
    case 'greeting':
      return {
        engine: 'Yerel Beyin',
        text: 'Merhaba! Ben NORA. Seninle sohbet etmek için buradayım. Bugün nasıl yardımcı olabilirim?',
      };
    case 'howareyou':
      return {
        engine: 'Yerel Beyin',
        text: 'Teşekkür ederim, iyiyim! Sunucularda nefes alıyorum, sen nasılsın? Anlatmak istediğin bir şey var mı?',
      };
    case 'name':
      return {
        engine: 'Yerel Beyin',
        text: 'Benim adım **NORA**. Tarayıcının içinde yaşayan, internete bağlanabilen ama hiçbir şey indirmeyen bir yapay zekayım.',
      };
    case 'thanks':
      return { engine: 'Yerel Beyin', text: 'Ne demek, her zaman! Başka bir konuda yardımcı olabilir miyim?' };
    case 'bye':
      return { engine: 'Yerel Beyin', text: 'Görüşmek üzere! Kendine iyi bak, ihtiyacın olduğunda buradayım.' };
    case 'time': {
      const now = new Date();
      return {
        engine: 'Yerel Beyin',
        text: `Şu an saat **${now.toLocaleTimeString('tr-TR')}**.`,
      };
    }
    case 'date':
      return {
        engine: 'Yerel Beyin',
        text: `Bugün **${new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })}**.`,
      };
    case 'device':
      return {
        engine: 'Yerel Beyin',
        text: deviceSpec
          ? `Cihazını otomatik olarak şu şekilde tanıdım:\n\n${deviceSummaryText}`
          : 'Cihaz bilgilerini henüz okuyamadım, sayfayı yenilersen tekrar deneyeceğim.',
      };
    case 'capabilities':
      return {
        engine: 'Yerel Beyin',
        text: `Yapabildiklerim:\n\n- **Sohbet**: her konuda Türkçe konuşabilirim\n- **Cihaz tanıma**: telefon, bilgisayar ya da tabletini otomatik tanırım\n- **Matematik**: "12 * 45 + 3" gibi hesaplar yaparım\n- **Saat ve tarih**: anında söyleyebilirim\n- **Şakalar**: ruh halini iyi etmek için buradayım\n- **Kod ve bilgi**: internete bağlanabildiğim zaman daha geniş konularda yanıtlarım`,
      };
    case 'joke':
      return { engine: 'Yerel Beyin', text: pickJoke(Date.now()) };
    case 'math': {
      const nums = input.replace(/[^\d+\-*/().,^%xX]/g, ' ');
      const result = safeMath(nums || input);
      if (result) return { engine: 'Yerel Beyin', text: `Hesapladım: ${result}` };
      return { engine: 'Yerel Beyin', text: 'Hesaplamaya çalıştım ama ifadeyi anlayamadım. Örneğin "12 * 45 + 3" gibi yazabilirsin.' };
    }
    case 'weather':
      return {
        engine: 'Yerel Beyin',
        text: 'Canlı hava durumu verisi çekemiyorum çünkü hiçbir şey indirmeden ve anahtar kullanmadan çalışıyorum. Ama cihazındaki tarayıcıda "hava durumu" araması yaparsan anında bulabilirsin. Başka nasıl yardımcı olabilirim?',
      };
    default:
      return null;
  }
}

/* ---------- Public API: layered, self-healing engine ---------- */

export async function askAI(
  prompt: string,
  history: ChatMessage[],
  deviceSpec: DeviceSpec | null,
  deviceSummaryText: string,
): Promise<EngineResult> {
  const local = localBrain(prompt, deviceSpec, deviceSummaryText);
  if (local) return local;

  const messages: ChatMessage[] = [{ role: 'system', content: SYSTEM_PROMPT }];
  if (deviceSpec) {
    messages.push({
      role: 'system',
      content: `Kullanıcının cihazı (otomatik algılandı):\n${deviceSummaryText}`,
    });
  }
  messages.push(...history.slice(-10));
  messages.push({ role: 'user', content: prompt });

  for (const endpoint of OPENAI_COMPATIBLE_ENDPOINTS) {
    const result = await tryOpenAiCompatible(endpoint, messages);
    if (result) return result;
  }

  const simple = await tryGetFallback(`${SYSTEM_PROMPT}\n\nKullanıcı: ${prompt}\nNORA:`);
  if (simple) return simple;

  return {
    engine: 'Yerel Beyin (çevrimdışı)',
    text: 'Şu anda internet tabanlı modellerime ulaşamadım, bu yüzden yerel beynimle yanıt verdim ama bu soruyu tam anlayamadım. Lütfen sorunuzu biraz farklı ifade eder misin? Örneğin "hava durumu", "saat kaç", "12*45 hesapla" ya da genel bir sohbet sorusu sorabilirsin.',
  };
}

export async function generateTitle(firstMessage: string): Promise<string> {
  const words = firstMessage.trim().split(/\s+/).slice(0, 6).join(' ');
  return words.length > 0 ? words : 'Yeni sohbet';
}
