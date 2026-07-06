import type { Hooks, PluginInput } from "@leptoscode/plugin"
import { OAUTH_DUMMY_KEY } from "../auth"
import { InstallationVersion } from "@leptoscode/core/installation/version"
import { promises as fs } from "fs"
import os from "os"
import path from "path"

// Reuse an existing Claude Code (Claude Pro / Max) login instead of an API key.
//
// Claude Code stores its OAuth session on disk at ~/.claude/.credentials.json.
// This plugin reads that session, injects the OAuth bearer token into every
// Anthropic request, and transparently refreshes the token when it is close to
// expiring — so a user who is already logged into Claude Code can drive the
// Anthropic models here without ever pasting an API key.

// Public OAuth client id that Anthropic ships for the Claude Code CLI. This is
// the same client the `claude` CLI itself uses, so the refresh_token stored in
// ~/.claude/.credentials.json is only redeemable against it.
const CLAUDE_CODE_CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e"
const TOKEN_URL = "https://console.anthropic.com/v1/oauth/token"

// Anthropic gates subscription (OAuth) credentials behind these beta flags.
// `oauth-2025-04-20` enables the bearer token; `claude-code-20250219` is what
// bills the request against the Claude Pro/Max *subscription* pool instead of
// the pay-as-you-go "extra usage" pool — omitting it makes a subscriber with a
// full quota get "You're out of extra usage". Both are exactly what the real
// `claude` CLI sends (verified against its bundle).
const OAUTH_BETA = "oauth-2025-04-20"
const CLAUDE_CODE_BETA = "claude-code-20250219"

// The real Claude Code CLI tags every request with these so Anthropic routes it
// to subscription billing. Kept in lockstep with what `claude` sends.
const CLAUDE_CODE_APP = "cli"
const CLAUDE_CLI_USER_AGENT = "claude-cli/2.1.201 (external, cli)"

// Anthropic only honours a Claude Code OAuth token when the request presents
// itself as Claude Code. The first system block must be exactly this string.
const CLAUDE_CODE_IDENTITY = "You are Claude Code, Anthropic's official CLI for Claude."

// Refresh a little before the real deadline so a single long tool call doesn't
// have to recover from a mid-flight 401.
const ACCESS_TOKEN_REFRESH_SKEW_MS = 120_000

interface ClaudeCredentials {
  accessToken: string
  refreshToken: string
  expiresAt: number
  scopes?: string[]
  subscriptionType?: string
}

// Claude Code honours CLAUDE_CONFIG_DIR, otherwise defaults to ~/.claude.
function credentialsPath(): string {
  const dir = process.env["CLAUDE_CONFIG_DIR"]?.trim() || path.join(os.homedir(), ".claude")
  return path.join(dir, ".credentials.json")
}

export async function readClaudeCredentials(): Promise<ClaudeCredentials | undefined> {
  try {
    const raw = await fs.readFile(credentialsPath(), "utf8")
    const parsed = JSON.parse(raw)
    const oauth = parsed?.claudeAiOauth
    if (!oauth?.accessToken || !oauth?.refreshToken) return undefined
    return {
      accessToken: String(oauth.accessToken),
      refreshToken: String(oauth.refreshToken),
      expiresAt: Number(oauth.expiresAt ?? 0),
      scopes: Array.isArray(oauth.scopes) ? oauth.scopes.map(String) : undefined,
      subscriptionType: oauth.subscriptionType ? String(oauth.subscriptionType) : undefined,
    }
  } catch {
    return undefined
  }
}

// Persist a refreshed token back into Claude Code's own store so the `claude`
// CLI and this tool keep sharing one live session. Best-effort: a write failure
// leaves the in-memory token valid for the current turn.
async function writeClaudeCredentials(next: ClaudeCredentials): Promise<void> {
  const file = credentialsPath()
  let root: Record<string, unknown> = {}
  try {
    root = JSON.parse(await fs.readFile(file, "utf8"))
  } catch {}
  const existing = (root["claudeAiOauth"] as Record<string, unknown> | undefined) ?? {}
  root["claudeAiOauth"] = {
    ...existing,
    accessToken: next.accessToken,
    refreshToken: next.refreshToken,
    expiresAt: next.expiresAt,
    ...(next.scopes ? { scopes: next.scopes } : {}),
    ...(next.subscriptionType ? { subscriptionType: next.subscriptionType } : {}),
  }
  await fs.writeFile(file, JSON.stringify(root, null, 2), { mode: 0o600 }).catch(() => {})
}

interface TokenResponse {
  access_token: string
  refresh_token?: string
  expires_in?: number
}

async function refreshAccessToken(refreshToken: string): Promise<ClaudeCredentials> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": `leptoscode/${InstallationVersion}`,
    },
    body: JSON.stringify({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: CLAUDE_CODE_CLIENT_ID,
    }),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => "")
    throw new Error(`Claude Code token refresh failed (${response.status})${detail ? `: ${detail}` : ""}`)
  }
  const tokens = (await response.json()) as TokenResponse
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token || refreshToken,
    expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
  }
}

function isExpiring(creds: ClaudeCredentials): boolean {
  if (!creds.expiresAt) return false
  return creds.expiresAt - Date.now() <= ACCESS_TOKEN_REFRESH_SKEW_MS
}

// Rewrite the outbound Messages API body so the first system block identifies as
// Claude Code, which Anthropic requires before it will accept a subscription
// OAuth token. Leaves the caller's real system prompt intact, just after ours.
function injectClaudeCodeIdentity(body: string | undefined): string | undefined {
  if (typeof body !== "string" || body.length === 0) return body
  let json: any
  try {
    json = JSON.parse(body)
  } catch {
    return body
  }
  if (!json || typeof json !== "object") return body

  const identityBlock = { type: "text", text: CLAUDE_CODE_IDENTITY }
  const current = json.system
  const startsWithIdentity = (text: unknown) => typeof text === "string" && text.startsWith(CLAUDE_CODE_IDENTITY)

  if (current === undefined || current === null) {
    json.system = [identityBlock]
  } else if (typeof current === "string") {
    json.system = startsWithIdentity(current) ? current : [identityBlock, { type: "text", text: current }]
  } else if (Array.isArray(current)) {
    const first = current[0]
    const firstText = typeof first === "string" ? first : first?.text
    json.system = startsWithIdentity(firstText) ? current : [identityBlock, ...current]
  } else {
    json.system = [identityBlock, current]
  }

  return JSON.stringify(json)
}

export async function ClaudeCodePlugin(input: PluginInput): Promise<Hooks> {
  // Single-flight refresh shared across concurrent requests from this loaded
  // provider so a rotating refresh_token isn't replayed in parallel.
  let refreshPromise: Promise<ClaudeCredentials> | undefined

  async function currentCredentials(): Promise<ClaudeCredentials | undefined> {
    const creds = await readClaudeCredentials()
    if (!creds) return undefined
    if (!isExpiring(creds)) return creds
    if (!refreshPromise) {
      refreshPromise = refreshAccessToken(creds.refreshToken)
        .then(async (refreshed) => {
          const merged: ClaudeCredentials = {
            ...refreshed,
            scopes: creds.scopes,
            subscriptionType: creds.subscriptionType,
          }
          await writeClaudeCredentials(merged)
          await input.client.auth
            .set({
              path: { id: "anthropic" },
              body: {
                type: "oauth",
                access: merged.accessToken,
                refresh: merged.refreshToken,
                expires: merged.expiresAt,
              },
            })
            .catch(() => {})
          return merged
        })
        .finally(() => {
          refreshPromise = undefined
        })
    }
    return refreshPromise
  }

  return {
    auth: {
      provider: "anthropic",
      async loader(getAuth) {
        const stored = await getAuth().catch(() => undefined)
        // Only take over Anthropic requests when this plugin is the active auth
        // method. If the user pasted a plain API key, leave that path untouched.
        if (stored && stored.type !== "oauth") return {}

        return {
          apiKey: OAUTH_DUMMY_KEY,
          async fetch(requestInput: RequestInfo | URL, init?: RequestInit) {
            const creds = await currentCredentials()
            if (!creds) return fetch(requestInput, init)

            // The AI SDK may call this as fetch(url, init) OR fetch(Request).
            // Normalize both: the body/headers can live on either the Request
            // object or in `init`, so read from whichever carries them.
            const req = requestInput instanceof Request ? requestInput : undefined
            const url = req ? req.url : requestInput

            const headers = new Headers(req ? req.headers : undefined)
            if (init?.headers) {
              const entries =
                init.headers instanceof Headers
                  ? init.headers.entries()
                  : Array.isArray(init.headers)
                    ? init.headers
                    : Object.entries(init.headers as Record<string, string | undefined>)
              for (const [key, value] of entries) {
                if (value !== undefined) headers.set(key, String(value))
              }
            }

            // Drop the API-key auth the AI SDK injects; use the OAuth bearer.
            headers.delete("x-api-key")
            headers.set("authorization", `Bearer ${creds.accessToken}`)

            // Present as the Claude Code CLI so Anthropic bills the subscription.
            headers.set("x-app", CLAUDE_CODE_APP)
            headers.set("user-agent", CLAUDE_CLI_USER_AGENT)

            // Merge the required subscription betas ahead of any the provider
            // already set (interleaved thinking, fine-grained streaming), deduped
            // and order-preserving with claude-code first — matching the real CLI.
            const existingBetas = (headers.get("anthropic-beta") ?? "")
              .split(",")
              .map((b) => b.trim())
              .filter(Boolean)
            const betas: string[] = []
            for (const beta of [CLAUDE_CODE_BETA, OAUTH_BETA, ...existingBetas]) {
              if (!betas.includes(beta)) betas.push(beta)
            }
            headers.set("anthropic-beta", betas.join(","))

            // Recover the raw JSON body from init OR the Request, then inject the
            // Claude Code identity as the first system block. This is what makes
            // Anthropic bill the subscription instead of pay-as-you-go usage.
            let rawBody: string | undefined
            if (typeof init?.body === "string") rawBody = init.body
            else if (init?.body == null && req) rawBody = await req.clone().text().catch(() => undefined)

            const method = init?.method ?? req?.method ?? "POST"
            const body = rawBody !== undefined ? injectClaudeCodeIdentity(rawBody) : init?.body

            // Always send a fresh (url, init) call so our rewritten body/headers
            // win — passing the original Request would keep its old body.
            return fetch(url, { ...init, method, headers, body })
          },
        }
      },
      methods: [
        {
          type: "oauth",
          label: "Claude Code (use your Claude Pro/Max login — no API key)",
          async authorize() {
            const creds = await readClaudeCredentials()
            return {
              url: "",
              method: "auto" as const,
              instructions: creds
                ? `Found a Claude Code login (${creds.subscriptionType ?? "subscription"}). Connecting Anthropic without an API key.`
                : "No Claude Code login found. Run `claude login` first, then re-run this to connect.",
              async callback() {
                const fresh = await readClaudeCredentials()
                if (!fresh) return { type: "failed" as const }
                return {
                  type: "success" as const,
                  provider: "anthropic",
                  refresh: fresh.refreshToken,
                  access: fresh.accessToken,
                  expires: fresh.expiresAt,
                }
              },
            }
          },
        },
        {
          type: "api",
          label: "Manually enter API Key",
        },
      ],
    },
  }
}
