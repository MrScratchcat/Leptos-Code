import { run as runTui, type TuiInput } from "@leptoscode/tui"
import { Global } from "@leptoscode/core/global"
import { AppNodeBuilder } from "@leptoscode/core/effect/app-node-builder"
import { Effect } from "effect"

export function run(input: TuiInput) {
  return runTui(input).pipe(Effect.provide(AppNodeBuilder.build(Global.node)))
}
