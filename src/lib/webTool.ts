export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface WebPageContent {
  title: string;
  url: string;
  text: string;
}

export interface ToolCall {
  tool: 'search' | 'read' | 'terminal';
  summary: string;
  detail?: string;
}

type EdgeResponse = { results?: WebSearchResult[]; title?: string; url?: string; text?: string; error?: string };

async function callWebTool(payload: Record<string, string>): Promise<EdgeResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/web-tool`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = (await res.json()) as EdgeResponse;
    if (!res.ok) throw new Error(data?.error || `İstek başarısız (${res.status})`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function webSearch(query: string): Promise<WebSearchResult[]> {
  const q = query.trim();
  if (!q) throw new Error('Arama sorgusu boş');
  const data = await callWebTool({ action: 'search', query: q });
  if (!Array.isArray(data.results)) throw new Error('Arama yanıtı beklenmeyen biçimde');
  return data.results;
}

export async function webRead(url: string): Promise<WebPageContent> {
  const data = await callWebTool({ action: 'read', url });
  if (!data.title || !data.text) throw new Error('Sayfa içeriği okunamadı');
  return { title: data.title, url: data.url ?? url, text: data.text };
}

export function formatSearchForModel(results: WebSearchResult[]): string {
  if (results.length === 0) return '[web_search] Sonuç bulunamadı.';
  return `[web_search sonucu]\n${results
    .map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`)
    .join('\n')}`;
}

export function formatPageForModel(page: WebPageContent): string {
  return `[web_read: ${page.title}] ${page.url}\n${page.text}`;
}
