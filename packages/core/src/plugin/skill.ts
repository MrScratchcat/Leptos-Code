/// <reference path="../markdown.d.ts" />

export * as SkillPlugin from "./skill"

import { define } from "./internal"
import { Effect } from "effect"
import { AbsolutePath } from "../schema"
import { SkillV2 } from "../skill"
import customizeLeptoscodeContent from "./skill/customize-leptoscode.md" with { type: "text" }

export const CustomizeLeptoscodeContent = customizeLeptoscodeContent

export const Plugin = define({
  id: "skill",
  effect: Effect.fn(function* (ctx) {
    yield* ctx.skill.transform((draft) => {
      draft.source(
        SkillV2.EmbeddedSource.make({
          type: "embedded",
          skill: SkillV2.Info.make({
            name: "customize-leptoscode",
            description:
              "Use ONLY when the user is editing or creating leptoscode's own configuration: leptoscode.json, leptoscode.jsonc, files under .leptoscode/, or files under ~/.config/leptoscode/. Also use when creating or fixing leptoscode agents, subagents, commands, skills, plugins, MCP servers, or permission rules. Do not use for the user's own application code, or for any project that is not configuring leptoscode itself.",
            location: AbsolutePath.make("/builtin/customize-leptoscode.md"),
            content: CustomizeLeptoscodeContent,
          }),
        }),
      )
    })
  }),
})
