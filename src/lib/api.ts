// Auth token held strictly in memory (never written to localStorage/sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, { credentials: 'include', ...options, headers });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(errMsg, res.status);
  }
  return data as T;
}

export interface StreamEventHandlers {
  onSession?: (data: { conversationId: string; title: string; userMessageId: string }) => void;
  onMeta?: (data: { agentUsed: string; intent: string }) => void;
  onTool?: (data: unknown) => void;
  onDelta?: (text: string) => void;
  onSources?: (data: unknown) => void;
  onDone?: (data: { message: unknown }) => void;
  onError?: (error: string) => void;
}

export async function streamChatMessage(
  body: {
    conversationId?: string;
    message: string;
    language?: 'en' | 'hi' | 'kn';
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  handlers: StreamEventHandlers,
  signal?: AbortSignal
): Promise<void> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    let errText = `Stream error (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errText = json.error;
    } catch {
      // ignore
    }
    throw new Error(errText);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() ?? '';

    for (const block of blocks) {
      const lines = block.split('\n');
      let eventName = 'message';
      let dataLine = '';
      for (const line of lines) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;
      try {
        const payload = JSON.parse(dataLine);
        if (eventName === 'session') handlers.onSession?.(payload);
        else if (eventName === 'meta') handlers.onMeta?.(payload);
        else if (eventName === 'tool') handlers.onTool?.(payload);
        else if (eventName === 'delta') handlers.onDelta?.(payload.text || '');
        else if (eventName === 'sources') handlers.onSources?.(payload);
        else if (eventName === 'done') handlers.onDone?.(payload);
        else if (eventName === 'error') handlers.onError?.(payload.error || 'Unknown streaming error');
      } catch {
        // skip malformed SSE frame
      }
    }
  }
}
