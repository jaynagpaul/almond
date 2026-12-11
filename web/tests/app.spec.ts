import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

// Shown with a failing test's output.
test.beforeEach(({ page }) => {
  page.on('console', (m) => console.log(`console.${m.type()}: ${m.text()}`))
  page.on('pageerror', (e) => console.log(`pageerror: ${e.message}`))
})

test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus && !page.isClosed()) {
    console.log(`screen: ${await page.locator('main').innerText().catch(() => '(none)')}`)
  }
})

async function addCards(page: Page, cards: [string, string][]) {
  await page.getByRole('button', { name: 'Add cards' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add cards' })
  for (const [front, back] of cards) {
    await sheet.getByLabel('Front').fill(front)
    await sheet.getByLabel('Back').fill(back)
    await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  }
  await expect(sheet.getByText(`${cards.length} card`)).toBeVisible()
  await sheet.getByRole('button', { name: 'Done' }).click()
}

const due = (page: Page) => page.locator('.count')

test('add cards, study them, and keep the progress across launches', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByText('All caught up')).toBeVisible()

  await addCards(page, [
    ['gato', 'cat'],
    ['perro', 'dog'],
  ])
  await expect(due(page)).toHaveText('2')

  await page.getByRole('button', { name: 'Study now' }).click()
  await expect(page.getByText('gato')).toBeVisible()
  await expect(page.getByText('2 cards left')).toBeVisible()
  await expect(page.getByText('cat')).toHaveCount(0)

  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.getByText('cat')).toBeVisible()
  await page.getByRole('button', { name: /^Easy/ }).click()

  await expect(page.getByText('perro')).toBeVisible()
  await page.getByText('perro').click() // tapping the card reveals it too
  await page.getByRole('button', { name: /^Again/ }).click()
  // Again brings the card back in the same session.
  await expect(page.getByText('perro')).toBeVisible()
  await expect(page.getByText('1 card left')).toBeVisible()

  // Undo puts the last rating back.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('dog')).toBeVisible()
  await page.getByRole('button', { name: /^Good/ }).click()
  await expect(page.getByText('2 cards reviewed')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('All caught up')).toBeVisible()

  // Relaunch: the reviews were saved, so nothing is due.
  await page.reload()
  await expect(page.getByText('All caught up')).toBeVisible()
  await addCards(page, [['casa', 'house']])
  await expect(due(page)).toHaveText('1')
})

test('opens and works with no network after the first visit', async ({
  page,
  context,
  browserName,
}) => {
  // Playwright's WebKit fails any reload while offline, service worker or
  // not (microsoft/playwright#9065); the next test covers WebKit instead.
  test.skip(browserName === 'webkit', 'offline emulation is broken in Playwright WebKit')
  await page.goto('./')
  await expect(page.getByText('All caught up')).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('All caught up')).toBeVisible()
  await addCards(page, [['libro', 'book']])
  await page.getByRole('button', { name: 'Study now' }).click()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await page.getByRole('button', { name: /^Good/ }).click()
  await expect(page.getByText('1 card reviewed')).toBeVisible()
})

test('every file the app loads is in the offline cache', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByText('All caught up')).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  // Reload under the service worker, then compare what loaded with what it cached.
  await page.reload()
  await expect(page.getByText('All caught up')).toBeVisible()
  const { controlled, missing } = await page.evaluate(async () => {
    const loaded = [
      location.href,
      ...performance.getEntriesByType('resource').map((e) => e.name),
    ].filter((url) => new URL(url).origin === location.origin && !url.endsWith('/sw.js'))
    const cached = new Set<string>()
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) cached.add(request.url)
    }
    const strip = (url: string) => url.split(/[?#]/)[0]
    return {
      controlled: !!navigator.serviceWorker.controller,
      missing: loaded.map(strip).filter((url) => !cached.has(url)),
    }
  })
  expect(controlled).toBe(true)
  expect(missing).toEqual([])
})

test('a backup restores cards and reviews into a fresh install', async ({ page, newContext }) => {
  await page.goto('./')
  await addCards(page, [
    ['uno', 'one'],
    ['dos', 'two'],
  ])
  await page.getByRole('button', { name: 'Study now' }).click()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await page.getByRole('button', { name: /^Easy/ }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(due(page)).toHaveText('1')

  await page.getByRole('button', { name: 'Backup' }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save backup' }).click()
  const backup = await (await downloading).path()

  const fresh = (await newContext()).pages()[0]
  await fresh.goto('./')
  await expect(fresh.getByText('All caught up')).toBeVisible()
  await fresh.getByRole('button', { name: 'Backup' }).click()
  const choosing = fresh.waitForEvent('filechooser')
  await fresh.getByRole('button', { name: 'Restore from backup' }).click()
  await (await choosing).setFiles(backup)
  await expect(fresh.getByText('Restored 2 cards and 1 review.')).toBeVisible()
  // "uno" was rated Easy, so only "dos" is due.
  await expect(due(fresh)).toHaveText('1')

  // Restoring the same file again adds nothing.
  await fresh.getByRole('button', { name: 'Backup' }).click()
  const again = fresh.waitForEvent('filechooser')
  await fresh.getByRole('button', { name: 'Restore from backup' }).click()
  await (await again).setFiles(backup)
  await expect(fresh.getByText('Nothing new in that backup.')).toBeVisible()
})

test('a file that is not a backup is refused', async ({ page }) => {
  await page.goto('./')
  await addCards(page, [['uno', 'one']])
  await page.getByRole('button', { name: 'Backup' }).click()
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Restore from backup' }).click()
  await (await choosing).setFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') })
  await expect(
    page.getByText('Couldn’t restore: this file is not an Almond backup.'),
  ).toBeVisible()
  await expect(due(page)).toHaveText('1')
})

test('a second window waits for the first to close', async ({ page, context }) => {
  await page.goto('./')
  await expect(page.getByText('All caught up')).toBeVisible()
  const second = await context.newPage()
  await second.goto('./')
  await expect(second.getByText('Almond is open in another window')).toBeVisible()
  await page.close()
  await expect(second.getByText('All caught up')).toBeVisible()
})
