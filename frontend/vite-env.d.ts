/// <reference types="vite/client" />

// `~icons/lucide/<name>` components, resolved at build time by frappe-ui's lucide plugin.
declare module '~icons/lucide/*' {
  import type { FunctionalComponent, SVGAttributes } from 'vue'
  const component: FunctionalComponent<SVGAttributes>
  export default component
}

// Lets TS understand `*.vue` imports and Vite's `import.meta.env` / `?`-suffixed
// asset imports once components start using `<script lang="ts">`.
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}
