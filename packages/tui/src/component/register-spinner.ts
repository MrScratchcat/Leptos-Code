import { getComponentCatalogue } from "@opentui/solid/components"
import { registerSpinner } from "opentui-spinner/solid"

export function registerLeptoscodeSpinner() {
  if (!getComponentCatalogue().spinner) registerSpinner()
}
