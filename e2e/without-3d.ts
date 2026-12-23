import type { Page } from '@playwright/test'

/** Makes the browser behave as if it had no 3D graphics. */
export const without3D = (page: Page) => page.addInitScript(() => {
  const original = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
    return kind.startsWith('webgl') ? null : original.call(this, kind as '2d', ...(rest as []))
  } as typeof original
})
