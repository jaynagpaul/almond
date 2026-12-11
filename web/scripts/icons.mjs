// Renders the PNG icons from public/icons/icon.svg. Run after editing it:
//   node scripts/icons.mjs
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const svg = readFileSync('public/icons/icon.svg', 'utf8')
// iOS and Android mask icons themselves: give them a square, full-bleed
// background, and keep the almond inside the maskable safe zone.
const square = svg.replace('rx="112"', 'rx="0"')
const maskable = square.replace(/<path /g, '<path transform="translate(51 51) scale(0.8)" ')

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [name, source, size] of [
  ['icon-192.png', svg, 192],
  ['icon-512.png', svg, 512],
  ['maskable-512.png', maskable, 512],
  ['apple-touch-icon.png', square, 180],
]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`,
  )
  await page.locator('svg').screenshot({ path: `public/icons/${name}`, omitBackground: true })
}
await browser.close()
