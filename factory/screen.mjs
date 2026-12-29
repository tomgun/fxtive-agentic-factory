// The full-screen terminal: draws the pure view of tui.mjs and feeds typed lines to whoever asks.
// It offers the same two things as the line terminal, say and ask, so one command loop serves both.
import { start, press, frame, keys, rows } from './tui.mjs'
// The prompt of the command loop itself. A question in the middle of a command looks different.
const atRest = (label) => /^\[[^\]]*\] > $/.test(label)
// A question that only yes or no answers. It is answered with one key.
const yesNo = (label) => /(?:^|\s)kyllä > $/.test(label) && !label.includes('=')
export function screen({ input = process.stdin, output = process.stdout } = {}) {
  let s = start(),
    waiting,
    hooks = {},
    closed = false,
    since = Date.now(),
    tick = 0
  const queue = []
  // A command is running whenever nobody waits for a line. The mark moves a few times a second.
  const timer = setInterval(() => {
    if (closed) return
    const busy = waiting ? null : { tick: ++tick, seconds: Math.floor((Date.now() - since) / 1000) }
    if (busy || s.busy) {
      s = { ...s, busy }
      paint()
    }
  }, 120)
  timer.unref?.()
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
    since = Date.now()
    // What was typed stays in the conversation as the person's own line. An empty Enter leaves no trace.
    if (text) s = { ...s, log: [...s.log, label + text].slice(-2000) }
    resolve(text)
  }
  const act = (effect) => {
    if (effect.do === 'quit') {
      hooks.quit?.()
      const pending = waiting
      waiting = undefined
      pending?.resolve(null)
    } else if (effect.do === 'submit') deliver(effect.text)
    else if (effect.do === 'open' || effect.do === 'command' || effect.do === 'attach') {
      // A choice from the lists is taken only between commands, never as an answer to a question in wait.
      if (waiting && atRest(waiting.label)) {
        deliver(effect.do === 'open' ? '/open ' + effect.id : effect.do === 'attach' ? '/add ' + effect.name : effect.text)
        if (effect.do === 'attach') s = { ...s, note: 'Liitetty seuraavaan viestiin: ' + effect.name }
      } else s = { ...s, note: 'Vastaa ensin kysymykseen tai odota, että käynnissä oleva komento päättyy.' }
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
    // A message of the conversation, drawn with its writer and its formatting.
    message(m) {
      s = { ...s, log: [...s.log, m].slice(-2000), back: 0, view: null, focus: s.view && s.focus === 'main' ? 'input' : s.focus }
      paint()
    },
    // Another conversation starts from an empty pane.
    clear() {
      s = { ...s, log: [], back: 0, view: null }
      paint()
    },
    ask(label) {
      s = { ...s, prompt: label, busy: null, confirm: yesNo(label) }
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
      clearInterval(timer)
      input.off('data', onData)
      output.off('resize', onResize)
      input.setRawMode?.(false)
      input.pause()
      output.write('\x1b[?25h\x1b[?1049l')
    },
  }
}
