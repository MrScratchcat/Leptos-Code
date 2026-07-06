import { $ } from "bun"

await $`bun ./scripts/copy-icons.ts ${process.env.LEPTOSCODE_CHANNEL ?? "dev"}`

await $`cd ../leptoscode && bun script/build-node.ts`
