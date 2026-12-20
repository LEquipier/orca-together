import {interfaces} from './lan.mjs'
import {Chat} from './chat.mjs'
import {capture} from './capture.mjs'
let chat
export default function activate(orca) {
  chat = new Chat(orca)
  const init = chat.serial(() => chat.start())
  const handlers = {
    state: () => {},
    join: input => chat.join(input),
    leave: () => chat.leave(),
    send: input => chat.send(input),
    react: input => chat.react(input),
    activity: input => chat.activity(input),
    retry: () => chat.reconnect()
  }
  for (const [name, fn] of Object.entries(handlers)) {
    orca.panels.handle(name, input => chat.serial(async () => {
      await init
      await fn(input)
      return chat.snapshot()
    }))
  }
  orca.panels.handle('interfaces', async () => interfaces())
  orca.panels.handle('capture', async () => chat.pair ? capture() : {cancelled:true})
  orca.panels.handle('invite', async () => ({invite:chat.pair?.invite || ''}))
}
export function deactivate() { chat?.stop() }
