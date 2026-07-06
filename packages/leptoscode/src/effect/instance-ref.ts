import { Context } from "effect"
import type { InstanceContext } from "@/project/instance-context"
import type { WorkspaceV2 } from "@leptoscode/core/workspace"

export const InstanceRef = Context.Reference<InstanceContext | undefined>("~leptoscode/InstanceRef", {
  defaultValue: () => undefined,
})

export const WorkspaceRef = Context.Reference<WorkspaceV2.ID | undefined>("~leptoscode/WorkspaceRef", {
  defaultValue: () => undefined,
})
