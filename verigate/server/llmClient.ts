import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

const GROQ_FALLBACK_MODELS = [
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'allam-2-7b',
  'openai/gpt-oss-120b',
];

function getGeminiKey(): string | undefined {
  const key = process.env['GEMINI_API_KEY']?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return undefined;
  return key;
}

function getGroqKey(): string | undefined {
  const key = process.env['GROQ_API_KEY']?.trim();
  if (!key || key === 'your_groq_api_key_here') return undefined;
  return key;
}

function getClient(): GoogleGenAI {
  const key = getGeminiKey();
  if (!key) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY (or GROQ_API_KEY) to .env or verigate/.env.',
    );
  }
  if (!cachedClient || cachedKey !== key) {
    cachedKey = key;
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function compactInput(text: string, maxChars = 3600): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n...[truncated for token limit]`;
}

async function runGroqChat(params: {
  systemInstruction: string;
  input: string;
  jsonMode?: boolean;
}): Promise<string> {
  const groqKey = getGroqKey();
  if (!groqKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY (or GROQ_API_KEY) to .env or verigate/.env.',
    );
  }

  const configured = process.env['GROQ_MODEL']?.trim();
  const candidates = Array.from(
    new Set([...(configured ? [configured] : []), ...GROQ_FALLBACK_MODELS]),
  );

  const boundedInput = compactInput(params.input, 3600);
  let lastError: Error | null = null;

  for (const model of candidates) {
    // allam-2-7b does not support json_object response_format on some endpoints;
    // only pass response_format for models that support it reliably.
    const useJsonFormat = Boolean(params.jsonMode && model !== 'allam-2-7b');
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: 420,
        temperature: 0.1,
        ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: boundedInput },
        ],
        ...(useJsonFormat ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (response.status === 429 || response.status === 404) {
      const errText = await response.text().catch(() => '');
      lastError = new Error(`Groq API error (${response.status}): ${errText || response.statusText}`);
      continue;
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Groq API error (${response.status}): ${errText || response.statusText}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      lastError = new Error(`Groq model ${model} returned an empty response.`);
      continue;
    }
    return text;
  }

  throw lastError ?? new Error('All Groq models were rate-limited or unavailable.');
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

export async function runTextInteraction(params: {
  systemInstruction: string;
  input: string;
}): Promise<string> {
  const preferGroq = process.env['LLM_PROVIDER']?.toLowerCase() === 'groq';
  if ((preferGroq || !getGeminiKey()) && getGroqKey()) {
    return runGroqChat({
      systemInstruction: params.systemInstruction,
      input: params.input,
    });
  }

  try {
    const ai = getClient();
    const model = process.env['GEMINI_MODEL']?.trim() || 'gemini-2.5-flash';
    const response = await ai.models.generateContent({
      model,
      contents: compactInput(params.input, 6000),
      config: {
        systemInstruction: params.systemInstruction,
        maxOutputTokens: 360,
        temperature: 0.1,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Model returned an empty response.');
    }
    return text;
  } catch (err) {
    if (getGroqKey()) {
      return runGroqChat({
        systemInstruction: params.systemInstruction,
        input: params.input,
      });
    }
    throw err;
  }
}

export async function runJsonInteraction<T>(params: {
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
}): Promise<T> {
  let raw: string | undefined;
  const preferGroq = process.env['LLM_PROVIDER']?.toLowerCase() === 'groq';

  if ((preferGroq || !getGeminiKey()) && getGroqKey()) {
    raw = await runGroqChat({
      systemInstruction: `${params.systemInstruction}\nRespond ONLY with valid JSON matching this schema: ${JSON.stringify(params.schema)}`,
      input: params.input,
      jsonMode: true,
    });
  } else {
    try {
      const ai = getClient();
      const model = process.env['GEMINI_MODEL']?.trim() || 'gemini-2.5-flash';
      const response = await ai.models.generateContent({
        model,
        contents: compactInput(params.input, 6000),
        config: {
          systemInstruction: params.systemInstruction,
          maxOutputTokens: 360,
          temperature: 0.1,
          thinkingConfig: { thinkingBudget: 0 },
          responseMimeType: 'application/json',
          responseJsonSchema: params.schema,
        },
      });
      raw = response.text?.trim();
    } catch (err) {
      if (getGroqKey()) {
        raw = await runGroqChat({
          systemInstruction: `${params.systemInstruction}\nRespond ONLY with valid JSON matching this schema: ${JSON.stringify(params.schema)}`,
          input: params.input,
          jsonMode: true,
        });
      } else {
        throw err;
      }
    }
  }

  if (!raw) {
    throw new Error('Model returned an empty JSON response.');
  }

  try {
    return JSON.parse(extractJsonObject(raw)) as T;
  } catch (error) {
    throw new Error('Model returned invalid structured JSON for ActionProposal.', {
      cause: error,
    });
  }
}
