// One place for every Claude call the agent makes.
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'

export const MODEL = 'claude-opus-5-5'

const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface Usage {
  input: number
  output: number
}

/** A failure worth showing to the user as is. */
export class AgentError extends Error {}

interface Call {
  system: string
  prompt: string
  /** Opus 5.5 defaults to medium; set per step. Higher is slower, and Edge Functions have a time limit. */
  effort: Effort
  tools?: Anthropic.Beta.BetaToolUnion[]
  /** JSON schema the answer must follow (structured outputs). Can't be combined with web search citations. */
  schema?: Record<string, unknown>
  maxTokens?: number
}

/**
 * Sends one request, streaming so long answers don't hit HTTP timeouts. Server tools such as web
 * search can pause a turn; the paused answer is sent back unchanged so the server resumes it.
 */
export async function callClaude(call: Call, usage: Usage): Promise<Anthropic.Beta.BetaMessage> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: call.prompt }]
  let container: string | undefined
  for (let attempt = 0; ; attempt++) {
    const message = await client.beta.messages
      .stream({
        model: MODEL,
        max_tokens: call.maxTokens ?? 32000,
        // If a safety check declines the request, the API retries it on a suitable model in the same call
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: {
          effort: call.effort,
          ...(call.schema ? { format: { type: 'json_schema', schema: call.schema } } : {}),
        },
        system: call.system,
        messages,
        ...(call.tools ? { tools: call.tools } : {}),
        ...(container ? { container } : {}),
      })
      .finalMessage()

    const u = message.usage
    usage.input += u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
    usage.output += u.output_tokens
    container = message.container?.id ?? container

    if (message.stop_reason === 'pause_turn') {
      if (attempt >= 4) throw new AgentError('The research took too many steps. Try again.')
      messages.push({ role: 'assistant', content: message.content })
      continue
    }
    if (message.stop_reason === 'refusal') {
      throw new AgentError('Claude declined this request. Try rewording your brief or brand kit.')
    }
    if (message.stop_reason === 'max_tokens') {
      throw new AgentError('The answer was cut off because it was too long. Try fewer dates.')
    }
    return message
  }
}

export function textOf(message: Anthropic.Beta.BetaMessage) {
  return message.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim()
}

/** Calls Claude with a JSON schema and returns the parsed answer. */
export async function callStructured<T>(call: Call & { schema: Record<string, unknown> }, usage: Usage): Promise<T> {
  const text = textOf(await callClaude(call, usage))
  try {
    return JSON.parse(text) as T
  } catch {
    throw new AgentError('The agent returned an answer in the wrong format. Try again.')
  }
}

/** The pages Claude used: search results it cited first, then the other results. */
export function sourcesOf(message: Anthropic.Beta.BetaMessage, limit = 15) {
  const found = new Map<string, string>()
  for (const block of message.content) {
    if (block.type === 'text') {
      for (const c of block.citations ?? []) {
        if (c.type === 'web_search_result_location' && !found.has(c.url)) found.set(c.url, c.title ?? c.url)
      }
    }
  }
  for (const block of message.content) {
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      for (const r of block.content) if (!found.has(r.url)) found.set(r.url, r.title)
    }
  }
  return [...found].slice(0, limit).map(([url, title]) => ({ url, title }))
}

/** Text to keep in the database when a run fails. Internal details stay in the logs. */
export function failureMessage(e: unknown) {
  if (e instanceof AgentError) return e.message
  if (e instanceof Anthropic.AuthenticationError) return 'The Anthropic API key is missing or wrong. Check the function secrets.'
  if (e instanceof Anthropic.RateLimitError) return 'Too many requests to Claude right now. Wait a minute and try again.'
  if (e instanceof Anthropic.BadRequestError) {
    // The API's own reason, e.g. a parameter it doesn't accept. It holds no secrets.
    const body = e.error as { error?: { message?: unknown } } | undefined
    const reason = typeof body?.error?.message === 'string' ? body.error.message : e.message
    return `Claude rejected the request (400): ${reason.slice(0, 300)}`
  }
  if (e instanceof Anthropic.APIError) return `Claude returned an error (${e.status ?? 'network'}). Try again.`
  return 'Something went wrong. Try again.'
}
