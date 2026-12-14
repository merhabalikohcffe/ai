const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const MAX_BYTES = 400_000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function fail(message: string, status = 400): Response {
  return json({ error: message }, status);
}

function extractJsonTag(html: string, tag: string): unknown {
  const m = html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripTags(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

interface DdgResult {
  title: string;
  url: string;
  snippet: string;
}

function parseDdgHtml(html: string): DdgResult[] {
  const results: DdgResult[] = [];
  const snips = [...html.matchAll(/<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)];
  let i = 0;
  for (const m of html.matchAll(/<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    if (i >= 8) break;
    let url = m[1];
    const uddg = url.match(/uddg=([^&]+)/);
    if (uddg) url = decodeURIComponent(uddg[1]);
    if (!/^https?:\/\//i.test(url)) continue;
    results.push({
      title: stripTags(m[2]).slice(0, 150),
      url,
      snippet: snips[i] ? stripTags(snips[i][1]).slice(0, 300) : "",
    });
    i++;
  }
  return results;
}

async function fetchWithLimit(url: string, headers: Record<string, string>): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(url, { headers, signal: controller.signal, redirect: "follow" });
  } finally {
    clearTimeout(timer);
  }
}

async function doSearch(query: string): Promise<Response> {
  const q = query.trim().slice(0, 300);
  if (!q) return fail("Arama sorgusu boş olamaz");

  const headers = {
    "User-Agent": BROWSER_UA,
    "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
  };

  let html: string;
  try {
    const res = await fetchWithLimit(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`,
      headers,
    );
    if (!res.ok) return fail(`DuckDuckGo ${res.status} döndü`, 502);
    html = await res.text();
  } catch {
    return fail("Arama motoruna ulaşılamadı", 502);
  }

  const results = parseDdgHtml(html);
  if (results.length === 0) {
    try {
      const lite = await fetchWithLimit(
        `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`,
        headers,
      );
      if (lite.ok) {
        const results2 = parseDdgHtml(await lite.text());
        if (results2.length > 0) return json({ results: results2 });
      }
    } catch {
      // fall through
    }
  }
  return json({ results });
}

function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(h)) {
    const parts = h.split(".").map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return true;
  return false;
}

async function doRead(url: string): Promise<Response> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return fail("Geçersiz adres");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return fail("Sadece http/https adresleri okunabilir");
  if (isPrivateHost(parsed.hostname)) return fail("Bu adres okunamıyor");

  let html: string;
  try {
    const res = await fetchWithLimit(parsed.href, {
      "User-Agent": BROWSER_UA,
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
    });
    if (!res.ok) return fail(`Sayfa ${res.status} döndü`, 502);
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/html|text\/plain|application\/xhtml/i.test(type)) return fail("Bu adres bir web sayfası değil");
    html = (await res.text()).slice(0, MAX_BYTES);
  } catch {
    return fail("Sayfaya ulaşılamadı", 502);
  }

  for (const tag of ["script", "style", "noscript", "svg", "iframe"]) {
    html = html.replace(new RegExp(`<${tag}[\\s\\S]*?</${tag}>`, "gi"), " ");
  }

  const title = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const bodyMatch =
    html.match(/<article[\s\S]*?<\/article>/i) ??
    html.match(/<main[\s\S]*?<\/main>/i) ??
    html.match(/<body[\s\S]*?<\/body>/i) ??
    html;
  const text = stripTags(bodyMatch[0]).slice(0, 6000);

  return json({ title, url: parsed.href, text });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return fail("Sadece POST", 405);

  let body: { action?: string; query?: string; url?: string };
  try {
    body = await req.json();
  } catch {
    return fail("Geçersiz istek gövdesi");
  }

  try {
    if (body.action === "search") return await doSearch(String(body.query ?? ""));
    if (body.action === "read") return await doRead(String(body.url ?? ""));
    return fail("Bilinmeyen işlem");
  } catch (err) {
    console.error("web-tool error:", err);
    return fail("Sunucuda bir sorun oluştu", 500);
  }
});
