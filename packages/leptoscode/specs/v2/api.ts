// @ts-nocheck

import { LeptosCode } from "@leptoscode/core"
import { ReadTool } from "@leptoscode/core/tools"

const leptoscode = LeptosCode.make({})

leptoscode.tool.add(ReadTool)

leptoscode.tool.add({
  name: "bash",
  schema: {
    type: "object",
    properties: {
      command: {
        type: "string",
        description: "The command to run.",
      },
    },
    required: ["command"],
  },
  execute(input, ctx) {},
})

leptoscode.auth.add({
  provider: "openai",
  type: "api",
  value: process.env.OPENAI_API_KEY,
})

leptoscode.agent.add({
  name: "build",
  permissions: [],
  model: {
    id: "gpt-5-5",
    provider: "openai",
    variant: "xhigh",
  },
})

const sessionID = await leptoscode.session.create({
  agent: "build",
})

leptoscode.subscribe((event) => {
  console.log(event)
})

await leptoscode.session.prompt({
  sessionID,
  text: "hey what is up",
})

await leptoscode.session.prompt({
  sessionID,
  text: "what is up with this",
  files: [
    {
      mime: "image/png",
      uri: "data:image/png;base64,xxxx",
    },
  ],
})

await leptoscode.session.wait()

console.log(await leptoscode.session.messages(sessionID))
