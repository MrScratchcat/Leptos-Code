import { addons, types } from "storybook/manager-api"
import { ThemeTool } from "./theme-tool"

addons.register("leptoscode/theme-toggle", () => {
  addons.add("leptoscode/theme-toggle/tool", {
    type: types.TOOL,
    title: "Theme",
    match: ({ viewMode }) => viewMode === "story" || viewMode === "docs",
    render: ThemeTool,
  })
})
