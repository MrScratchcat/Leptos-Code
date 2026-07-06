import { afterEach, describe, expect, test } from "bun:test"
import { Option, Redacted } from "effect"
import { Flag } from "@leptoscode/core/flag/flag"
import { ServerAuth } from "../../src/server/auth"

const original = {
  LEPTOSCODE_SERVER_PASSWORD: Flag.LEPTOSCODE_SERVER_PASSWORD,
  LEPTOSCODE_SERVER_USERNAME: Flag.LEPTOSCODE_SERVER_USERNAME,
}

afterEach(() => {
  Flag.LEPTOSCODE_SERVER_PASSWORD = original.LEPTOSCODE_SERVER_PASSWORD
  Flag.LEPTOSCODE_SERVER_USERNAME = original.LEPTOSCODE_SERVER_USERNAME
})

describe("ServerAuth", () => {
  test("does not emit auth headers without a password", () => {
    Flag.LEPTOSCODE_SERVER_PASSWORD = undefined
    Flag.LEPTOSCODE_SERVER_USERNAME = "alice"

    expect(ServerAuth.header()).toBeUndefined()
    expect(ServerAuth.headers()).toBeUndefined()
  })

  test("defaults to the leptoscode username", () => {
    Flag.LEPTOSCODE_SERVER_PASSWORD = "secret"
    Flag.LEPTOSCODE_SERVER_USERNAME = undefined

    expect(ServerAuth.headers()).toEqual({
      Authorization: `Basic ${Buffer.from("leptoscode:secret").toString("base64")}`,
    })
  })

  test("uses the configured username", () => {
    Flag.LEPTOSCODE_SERVER_PASSWORD = "secret"
    Flag.LEPTOSCODE_SERVER_USERNAME = "alice"

    expect(ServerAuth.headers()).toEqual({
      Authorization: `Basic ${Buffer.from("alice:secret").toString("base64")}`,
    })
  })

  test("prefers explicit credentials", () => {
    Flag.LEPTOSCODE_SERVER_PASSWORD = "secret"
    Flag.LEPTOSCODE_SERVER_USERNAME = "alice"

    expect(ServerAuth.headers({ password: "cli-secret", username: "bob" })).toEqual({
      Authorization: `Basic ${Buffer.from("bob:cli-secret").toString("base64")}`,
    })
  })

  test("validates decoded credentials against effect config", () => {
    const config = { password: Option.some("secret"), username: "alice" }

    expect(ServerAuth.required(config)).toBe(true)
    expect(ServerAuth.authorized({ username: "alice", password: Redacted.make("secret") }, config)).toBe(true)
    expect(ServerAuth.authorized({ username: "leptoscode", password: Redacted.make("secret") }, config)).toBe(false)
  })
})
