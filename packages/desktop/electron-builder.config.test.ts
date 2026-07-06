import { expect, test } from "bun:test"
import type { Configuration } from "electron-builder"

const legacyDesktopEntry = "resources/linux/leptoscode-desktop.desktop"

const channels = [
  { channel: "dev", appId: "ai.leptoscode.desktop.dev" },
  { channel: "beta", appId: "ai.leptoscode.desktop.beta" },
  { channel: "prod", appId: "ai.leptoscode.desktop" },
] as const

for (const channel of channels) {
  test(`uses one Linux desktop identity for ${channel.channel}`, async () => {
    const previous = process.env.LEPTOSCODE_CHANNEL
    process.env.LEPTOSCODE_CHANNEL = channel.channel

    const module = await import(`./electron-builder.config.ts?channel=${channel.channel}`)
    const config = module.default as Configuration

    if (previous === undefined) delete process.env.LEPTOSCODE_CHANNEL
    else process.env.LEPTOSCODE_CHANNEL = previous

    expect(config.appId).toBe(channel.appId)
    expect(config.extraMetadata?.desktopName).toBe(`${channel.appId}.desktop`)
    expect(config.linux?.executableName).toBe(channel.appId)
    expect(config.linux?.desktop?.entry?.StartupWMClass).toBe(channel.appId)
  })
}

test("keeps a hidden prod launcher for old Linux pins", async () => {
  const previous = process.env.LEPTOSCODE_CHANNEL
  process.env.LEPTOSCODE_CHANNEL = "prod"

  const module = await import("./electron-builder.config.ts?compat=prod")
  const config = module.default as Configuration

  if (previous === undefined) delete process.env.LEPTOSCODE_CHANNEL
  else process.env.LEPTOSCODE_CHANNEL = previous

  expect(config.deb?.fpm?.[0]).toEndWith(`${legacyDesktopEntry}=/usr/share/applications/leptoscode-desktop.desktop`)
  expect(config.rpm?.fpm?.[0]).toEndWith(`${legacyDesktopEntry}=/usr/share/applications/leptoscode-desktop.desktop`)

  const desktop = await Bun.file(legacyDesktopEntry).text()
  expect(desktop).toContain("Exec=/opt/LeptosCode/ai.leptoscode.desktop %U")
  expect(desktop).toContain("Icon=ai.leptoscode.desktop")
  expect(desktop).toContain("StartupWMClass=ai.leptoscode.desktop")
  expect(desktop).toContain("NoDisplay=true")
})
