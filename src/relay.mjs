// Minimal MQTT 3.1.1 client: one non-retained QoS 0 topic over WSS.
import {randomBytes} from 'node:crypto'

export const brokers = {
  e: 'wss://broker.emqx.io:8084/mqtt',
  h: 'wss://broker.hivemq.com:8884/mqtt'
}
const MAX = 192 * 1024
function string(value) {
  const bytes = Buffer.from(value)
  return Buffer.concat([Buffer.from([bytes.length >> 8, bytes.length & 255]), bytes])
}
export function frame(header, ...parts) {
  const head = [header]
  let n = parts.reduce((sum, bytes) => sum + bytes.length, 0)
  if (n > MAX) throw Error('Message too large')
  do {
    const digit = n % 128
    n = Math.floor(n / 128)
    head.push(digit | (n ? 128 : 0))
  } while (n)
  return Buffer.concat([Buffer.from(head), ...parts])
}
// WebSocket messages can hold partial or multiple MQTT packets.
export function decoder(receive) {
  let pending = Buffer.alloc(0)
  return bytes => {
    if (pending.length + bytes.length > 2 * MAX) throw Error('Frame overflow')
    pending = Buffer.concat([pending, bytes])
    while (pending.length > 1) {
      let offset = 1, length = 0, scale = 1
      for (;;) {
        if (offset >= pending.length) return
        if (offset > 4) throw Error('Malformed length')
        const n = pending[offset++]
        length += (n & 127) * scale
        if (length > MAX) throw Error('Packet overflow')
        if (!(n & 128)) break
        scale *= 128
      }
      if (pending.length < offset + length) return
      const packet = pending.subarray(0, offset + length)
      pending = pending.subarray(packet.length)
      receive(packet[0], packet.subarray(offset))
    }
  }
}
export function connect(broker, topic, {ready, data, lost}) {
  const socket = new WebSocket(brokers[broker] || broker, 'mqtt')
  socket.binaryType = 'arraybuffer'
  const channel = string(topic)
  let done = false, online = false, last = Date.now()
  const timer = setInterval(() => {
    if (Date.now() - last > (online ? 44000 : 14000)) return close(true)
    if (online) send(frame(0xc0))
  }, 10000)
  function close(retry = false) {
    if (done) return
    done = true
    clearInterval(timer)
    try { socket.close() } catch {}
    if (retry) lost()
  }
  function send(buf) {
    if (done || socket.readyState !== 1 || socket.bufferedAmount > 512000) return false
    try { socket.send(buf); return true } catch { close(true); return false }
  }
  const feed = decoder((header, body) => {
    if (done) return
    last = Date.now()
    if (header === 0x20 && !online) {
      if (body.length !== 2 || body[1] !== 0) return close(true)
      send(frame(0x82, Buffer.from([0,1]), channel, Buffer.from([0])))
    } else if (header === 0x90 && !online) {
      if (!body.equals(Buffer.from([0,1,0]))) return close(true)
      online = true
      ready()
    } else if (online && header === 0x30 && body.subarray(0,channel.length).equals(channel)) {
      data(body.subarray(channel.length))
    }
  })
  socket.onopen = () => send(frame(0x10, string('MQTT'), Buffer.from([4,2,0,40]),
    string('tg' + randomBytes(10).toString('hex'))))
  socket.onmessage = e => { try { feed(Buffer.from(e.data)) } catch { close(true) } }
  socket.onerror = socket.onclose = () => close(true)
  return { publish: p => online && send(frame(0x30, channel, p)), stop: () => close() }
}
