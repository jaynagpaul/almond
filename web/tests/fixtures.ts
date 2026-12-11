import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test as base, type BrowserContext } from '@playwright/test'

// Each test gets persistent browser profiles: WebKit, like Safari in
// private browsing, has no OPFS in the ephemeral contexts Playwright
// makes by default. `newContext` opens another, empty install.
export const test = base.extend<{ newContext: () => Promise<BrowserContext> }>({
  newContext: async ({ playwright, browserName, contextOptions, baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch }, use) => {
    const opened: BrowserContext[] = []
    await use(async () => {
      const dir = mkdtempSync(join(tmpdir(), 'almond-'))
      const context = await playwright[browserName].launchPersistentContext(dir, {
        ...contextOptions,
        baseURL,
        viewport,
        userAgent,
        deviceScaleFactor,
        isMobile: browserName === 'firefox' ? undefined : isMobile,
        hasTouch,
        acceptDownloads: true,
      })
      opened.push(context)
      return context
    })
    for (const c of opened) await c.close()
  },
  context: async ({ newContext }, use) => {
    await use(await newContext())
  },
  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()))
  },
})

export { expect } from '@playwright/test'
