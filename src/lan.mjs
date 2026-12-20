// Optional direct transport. Only the creator listens, on one explicit private IPv4 interface.
import {createServer, createConnection, isIPv4} from 'node:net'
import {networkInterfaces} from 'node:os'
const PORT = 49381

export function privateIP(ip) {
  return isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
}
export function interfaces() {
  return Object.values(networkInterfaces()).flat().filter(i=>!i.internal && privateIP(i.address)).map(i=>i.address)
}
export function lan(address, host, {ready,data,lost}, authenticate) {
  if (!privateIP(address) || (host && !interfaces().includes(address))) throw Error('LAN')
  let server, done = false
  const active = new Set()
  const sockets = new Set()
  function stop() {
    done = true
    for (const s of sockets) s.destroy()
    server?.close()
  }
  function failed() {
    if (done) return
    stop()
    lost()
  }
  function add(s) {
    if (host && (!privateIP(s.remoteAddress) || sockets.size >= 63)) return s.destroy()
    sockets.add(s)
    let buf = Buffer.alloc(0)
    s.setNoDelay()
    s.setTimeout(10000,()=>s.destroy())
    s.on('error',()=>s.destroy())
    s.on('close',()=>{
      sockets.delete(s)
      active.delete(s)
      if (!host) failed()
    })
    s.on('data', chunk=>{
      if (done) return
      buf = Buffer.concat([buf,chunk])
      while (buf.length >= 4) {
        const n = buf.readUInt32BE()
        if (n < 29 || n > 110000) return s.destroy()
        if (buf.length < n+4) break
        const bytes = buf.subarray(4,4+n)
        buf = buf.subarray(4+n)
        if (!active.has(s)) {
          if (!authenticate(bytes)) return s.destroy()
          active.add(s)
          s.setTimeout(50000)
        }
        if (host) broadcast(bytes,s)
        data(bytes)
      }
    })
  }
  if (host) {
    server = createServer(add)
    server.on('error',failed)
    server.listen(PORT,address,()=>{ if(!done) ready() })
  } else {
    const s = createConnection(PORT,address)
    add(s)
    s.on('connect',()=>{
      if (done) return
      active.add(s)
      s.setTimeout(50000)
      ready()
    })
  }
  function broadcast(bytes, skip) {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(bytes.length)
    const packet = Buffer.concat([length,bytes])
    for (const s of active) if (s !== skip && s.writableLength < 512000) s.write(packet)
    return active.size > 0
  }
  return {
    stop,
    publish: bytes => broadcast(bytes)
  }
}
