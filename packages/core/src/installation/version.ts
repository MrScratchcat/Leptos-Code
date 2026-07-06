declare global {
  const LEPTOSCODE_VERSION: string
  const LEPTOSCODE_CHANNEL: string
}

export const InstallationVersion = typeof LEPTOSCODE_VERSION === "string" ? LEPTOSCODE_VERSION : "local"
export const InstallationChannel = typeof LEPTOSCODE_CHANNEL === "string" ? LEPTOSCODE_CHANNEL : "local"
export const InstallationLocal = InstallationChannel === "local"
