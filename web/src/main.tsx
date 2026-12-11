import { render } from 'preact'
import { App } from './app'
import './style.css'

render(<App />, document.getElementById('app')!)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js')
}
// Ask the browser not to clear Almond's data under storage pressure.
// Installed home-screen apps are usually granted this.
navigator.storage?.persist?.()
