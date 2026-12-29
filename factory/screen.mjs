// The full-screen terminal: draws the pure view of tui.mjs and feeds typed lines to whoever asks.
// It offers the same two things as the line terminal, say and ask, so one command loop serves both.
import { start, press, frame, keys, rows } from './tui.mjs'
// The prompt of the command loop itself. A question in the middle of a command looks different.
const atRest = (label) => /^\[[^\]]*\] > $/.test(label)
export function screen({ input = process.stdin, output = process.stdout } = {}) {
  let s = start(),
    waiting,
    hooks = {},
    closed = false
  const queue = []
  const size = () => [output.columns || 80, output.rows || 24]
  const paint = () => {
    if (!closed) output.write('\x1b[H' + frame(s, ...size()).join('\r\n'))
  }
  const refresh = async () => {
    if (!hooks.refresh) return
    try {
      const x = await hooks.refresh()
      s = { ...s, ...x }
      s.at = Math.min(s.at, Math.max(0, rows(s).length - 1))
      paint()
    } catch {}
  }
  const deliver = (text) => {
    if (!waiting) return queue.push(text)
    const { resolve, label } = waiting
    waiting = undefined
    s = { ...s, log: [...s.log, label + text].slice(-2000) }
    resolve(text)
  }
  const act = (effect) => {
    if (effect.do === 'quit') {
      hooks.quit?.()
      const pending = waiting
      waiting = undefined
      pending?.resolve(null)
    } else if (effect.do === 'submit') deliver(effect.text)
    else if (effect.do === 'open') {
      // A conversation is changed only between commands, never as an answer to a question in wait.
      if (waiting && atRest(waiting.label)) deliver('/open ' + effect.id)
      else s = { ...s, note: 'Vastaa ensin kysymykseen tai odota, että käynnissä oleva komento päättyy.' }
    } else if (effect.do === 'read')
      Promise.resolve(hooks.read?.(effect.name))
        .then((text) => {
          if (typeof text === 'string') s = { ...s, view: { name: effect.name, lines: text.split('\n'), top: 0 }, focus: 'main' }
        })
        .catch((e) => {
          s = { ...s, note: 'Tiedostoa ei voitu lukea: ' + e.message }
        })
        .finally(paint)
  }
  const onData = (chunk) => {
    for (const key of keys(String(chunk))) {
      const [next, effect] = press(s, key, ...size())
      s = next
      if (effect) act(effect)
    }
    paint()
  }
  const onResize = () => {
    output.write('\x1b[2J')
    paint()
  }
  input.setRawMode?.(true)
  input.resume()
  input.on('data', onData)
  output.on('resize', onResize)
  // The other screen buffer: what was in the terminal before comes back when this ends.
  output.write('\x1b[?1049h\x1b[?25l\x1b[2J')
  paint()
  return {
    attach(given) {
      hooks = given
    },
    say(text) {
      // New output is always in sight: an open file gives way to it.
      s = { ...s, log: [...s.log, String(text)].slice(-2000), back: 0, view: null, focus: s.view && s.focus === 'main' ? 'input' : s.focus }
      paint()
    },
    ask(label) {
      s = { ...s, prompt: label }
      if (closed) return Promise.resolve(null)
      const asked = new Promise((resolve) => (waiting = { resolve, label }))
      if (queue.length) deliver(queue.shift())
      else if (atRest(label)) void refresh()
      paint()
      return asked
    },
    close() {
      if (closed) return
      closed = true
      input.off('data', onData)
      output.off('resize', onResize)
      input.setRawMode?.(false)
      input.pause()
      output.write('\x1b[?25h\x1b[?1049l')
    },
  }
}
