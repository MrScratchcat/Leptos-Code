import type { Config, Hooks, PluginInput } from "@leptoscode/plugin"

// Auto-detect a locally running Ollama and register its installed models.
//
// If the Ollama daemon answers on its default port we enumerate the pulled
// models via /api/tags and splice an "ollama" provider into the config as an
// OpenAI-compatible endpoint (Ollama exposes /v1 for OpenAI compatibility).
// Nothing is added when Ollama isn't installed or isn't running, so this is a
// zero-config convenience: install Ollama, pull a model, and it shows up.

// Ollama honours OLLAMA_HOST; fall back to the daemon's default bind address.
const DEFAULT_HOST = "http://localhost:11434"
const DETECT_TIMEOUT_MS = 500

interface OllamaTag {
  name: string
  model?: string
  details?: {
    family?: string
    parameter_size?: string
  }
}

function ollamaHost(): string {
  let host = process.env["OLLAMA_HOST"]?.trim() || DEFAULT_HOST
  // OLLAMA_HOST is often bare "host:port" or ":port"; normalize to a URL.
  if (!/^https?:\/\//.test(host)) {
    host = host.startsWith(":") ? `http://localhost${host}` : `http://${host}`
  }
  return host.replace(/\/+$/, "")
}

export async function detectOllamaModels(host = ollamaHost()): Promise<OllamaTag[] | undefined> {
  try {
    const res = await fetch(`${host}/api/tags`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(DETECT_TIMEOUT_MS),
    })
    if (!res.ok) return undefined
    const body = (await res.json()) as { models?: OllamaTag[] }
    const models = body?.models
    if (!Array.isArray(models)) return undefined
    return models
  } catch {
    // Connection refused / timeout / DNS failure => Ollama isn't available.
    return undefined
  }
}

export async function OllamaPlugin(_input: PluginInput): Promise<Hooks> {
  return {
    async config(config: Config) {
      const host = ollamaHost()
      const models = await detectOllamaModels(host)
      if (!models || models.length === 0) return

      const cfg = config as Config & {
        provider?: Record<string, any>
      }
      cfg.provider ??= {}

      // Don't clobber an explicit user-defined ollama provider block.
      const existing = cfg.provider["ollama"] ?? {}
      const existingModels = existing.models ?? {}

      const detected: Record<string, any> = {}
      for (const tag of models) {
        const id = tag.name
        if (!id || existingModels[id]) continue
        const paramSize = tag.details?.parameter_size
        detected[id] = {
          name: paramSize ? `${id} (${paramSize})` : id,
          tool_call: true,
          modalities: { input: ["text"], output: ["text"] },
          // Conservative default; Ollama doesn't report a context window here
          // and users can override per-model in their config.
          limit: { context: 8192, output: 4096 },
        }
      }

      cfg.provider["ollama"] = {
        name: "Ollama (local)",
        npm: "@ai-sdk/openai-compatible",
        ...existing,
        options: {
          baseURL: `${host}/v1`,
          // Ollama ignores the key but the OpenAI-compatible SDK requires one.
          apiKey: "ollama",
          ...(existing.options ?? {}),
        },
        models: {
          ...detected,
          ...existingModels,
        },
      }
    },
  }
}
