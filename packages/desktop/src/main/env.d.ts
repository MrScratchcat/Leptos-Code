interface ImportMetaEnv {
  readonly LEPTOSCODE_CHANNEL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module "virtual:leptoscode-server" {
  export namespace Server {
    export const listen: typeof import("../../../leptoscode/dist/types/src/node").Server.listen
    export type Listener = import("../../../leptoscode/dist/types/src/node").Server.Listener
  }
  export namespace Config {
    export const get: typeof import("../../../leptoscode/dist/types/src/node").Config.get
    export type Info = import("../../../leptoscode/dist/types/src/node").Config.Info
  }
  export const bootstrap: typeof import("../../../leptoscode/dist/types/src/node").bootstrap
}
