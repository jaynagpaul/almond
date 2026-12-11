import type { Haptic } from './types'

// Safari on iPhone has no vibration API, but toggling a switch control
// plays the system tick (iOS 18 and later). Elsewhere, vibrate if we can.
let tick: HTMLLabelElement | undefined

function pulse() {
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(8)
    return
  }
  if (!tick) {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    input.id = 'haptic-switch'
    tick = document.createElement('label')
    tick.htmlFor = input.id
    const box = document.createElement('div')
    box.setAttribute('aria-hidden', 'true')
    box.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none'
    box.append(input, tick)
    document.body.append(box)
  }
  tick.click()
}

export function haptic(kind: Haptic) {
  pulse()
  if (kind === 'Finished') setTimeout(pulse, 90)
}
