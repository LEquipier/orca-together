import {createHash, randomBytes, createCipheriv, createDecipheriv, randomUUID} from 'node:crypto'
import {connect, brokers} from './relay.mjs'
import {lan, privateIP, interfaces} from './lan.mjs'

export function invitation(broker = 'e', endpoint = '') {
  if (!['e','h','l','w'].includes(broker)) throw Error('请选择中继')
  return 'tg1-' + broker + '-' + randomBytes(32).toString('base64url') + (endpoint ? '@' + endpoint : '')
}
export function parse(code) {
  const parts = /^tg1-([ehlw])-([A-Za-z0-9_-]{43})(?:@([^@\s]{1,200}))?$/.exec(code)
  if (!parts) throw Error('请粘贴完整的 Orca Together 邀请码')
  const key = Buffer.from(parts[2], 'base64url')
  if (key.toString('base64url') !== parts[2]) throw Error('邀请码格式错误')
  const topic = 'together/v1/' + createHash('sha256').update(key).digest('hex')
  const broker = parts[1], endpoint = parts[3] || ''
  if (broker === 'l') {
    if (!privateIP(endpoint)) throw Error('请输入局域网 IPv4 地址')
  } else if (broker === 'w') {
    if (!/^wss:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?(\/[A-Za-z0-9._~/-]*)?$/.test(endpoint) || !URL.canParse(endpoint))
      throw Error('请输入有效的 WSS 地址')
  } else if (!Object.hasOwn(brokers,broker) || endpoint) throw Error('邀请码格式错误')
  return {key, topic, broker, endpoint}
}
export function seal(key, value, domain = 'wire') {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from('together/v1/' + domain))
  const data = cipher.update(JSON.stringify(value), 'utf8')
  return Buffer.concat([iv, data, cipher.final(), cipher.getAuthTag()])
}
export function open(key, bytes, domain = 'wire') {
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0,12))
  decipher.setAAD(Buffer.from('together/v1/' + domain))
  decipher.setAuthTag(bytes.subarray(-16))
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]).toString())
}
const activities = ['online','coding','waiting','debug','away']
const reactions = ['👍','❤️','😂','🎉','🚀','👀']
const idOk = x => typeof x === 'string' && /^[a-f0-9-]{36}$/.test(x)
const validName = x => typeof x === 'string' && x.trim() && x.length <= 24
function content({text = '', image = '', quote = '', code = false}) {
  if (typeof text !== 'string' || text.length > 4000 || typeof image !== 'string' ||
    image.length > 88000 || (image && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image)) ||
    (!text.trim() && !image) || (quote && !idOk(quote))) throw Error('消息为空、过长或图片格式错误')
  return {text, image, quote:quote || '', code:!!code}
}
const size = rows => Buffer.byteLength(JSON.stringify(rows))

export class Chat {
  constructor(api, dial = connect) {
    this.api = api
    this.dial = dial
    this.chain = Promise.resolve()
    this.peers = new Map()
    this.rows = []
    this.status = 'idle'
    this.handle = null
    this.tries = 0
    this.revision = 0
  }
  serial(fn) {
    const job = this.chain.then(fn)
    this.chain = job.catch(() => {})
    return job
  }
  async start() {
    const saved = await this.api.secrets.get('pair')
    if (!saved) return
    const pair = JSON.parse(saved)
    const {key} = parse(pair.invite)
    const local = await this.api.storage.get('timeline')
    if (local) this.rows = open(key, Buffer.from(local,'base64'), 'local')
    this.begin(pair)
  }
  begin(pair) {
    this.activityId = 'online'
    this.pair = pair
    this.room = parse(pair.invite)
    this.timer = setInterval(() => this.tick(), 12000)
    this.reconnect()
  }
  async join({invite, name, broker, endpoint, title = ''}) {
    if (this.pair) throw Error('请先离开当前房间')
    if (typeof invite !== 'undefined' && !/^tg1-[ehlw]-[A-Za-z0-9_-]{43}(@[^@\s]+)?$/.test(invite)) throw Error('请粘贴完整的 Orca Together 邀请码')
    if (!validName(name)) throw Error('请填写昵称')
    const host = invite === undefined
    if (host) invite = invitation(broker,endpoint)
    const room = parse(invite)
    if (host && room.broker === 'l' && !interfaces().includes(room.endpoint)) throw Error('请输入局域网 IPv4 地址')
    const pair = {invite, host, title:host ? String(title).trim().slice(0,32) : '', name:name.trim(), id:randomUUID()}
    await this.api.storage.delete('timeline')
    await this.api.secrets.set('pair', JSON.stringify(pair))
    this.begin(pair)
  }
  async leave() {
    await this.api.storage.delete('timeline')
    await this.api.secrets.delete('pair')
    this.stop()
    this.pair = this.room = null
    this.rows = []
    this.status = 'idle'
    this.changed()
  }
  stop() {
    if (this.status === 'ready') this.emit({kind:'bye'})
    clearTimeout(this.retry)
    clearInterval(this.timer)
    this.handle?.stop()
    this.handle = null
    this.status = 'idle'
    this.peers.clear()
    this.generation = null
  }
  snapshot() {
    return {endpoint:this.room?.endpoint || '',name:this.pair?.name || '', broker:this.room?.broker || '', status:this.status,
      activity:this.activityId || 'online', members:[...this.peers.values()], title:this.pair?.title || '',
      rows:this.rows, revision:this.revision}
  }
  changed() {
    this.revision++
    this.api.panels.post('changed', {revision:this.revision})
  }
  reconnect() {
    if (!this.pair) return
    clearTimeout(this.retry)
    this.handle?.stop()
    this.peers.clear()
    const gen = this.generation = Symbol()
    this.status = 'connecting'
    this.changed()
    const lost = () => {
      if (gen !== this.generation) return
      this.status = 'retry'
      this.peers.clear()
      this.changed()
      this.retry = setTimeout(() => this.reconnect(), Math.min(30000, 1500 * 2 ** this.tries++))
    }
    try {
      const callbacks = {
        lost,
        ready: () => {
          if (gen !== this.generation) return
          this.status = 'ready'
          this.tries = 0
          this.changed()
          this.emit({kind:'hello'})
        },
        data: bytes => {
          if (gen !== this.generation || bytes.length > 110000) return
          let p
          try { p = open(this.room.key,bytes) } catch { return }
          if (!p || p.from === this.pair.id || !idOk(p.from) || !validName(p.name) ||
              !Number.isSafeInteger(p.time) || Math.abs(Date.now()-p.time) > 120000) return
          this.serial(() => gen === this.generation && this.receive(p)).catch(() => {
            this.api.panels.post('warning', {message:'未能保存消息，请检查本地存储。'})
          })
        }
      }
      const {broker,endpoint,topic,key} = this.room
      const authenticate = bytes => {
        try {
          const msg = open(key,bytes)
          return msg.kind === 'hello' && idOk(msg.from) && Math.abs(Date.now() - msg.time) < 120000
        } catch {return false}
      }
      this.handle = broker === 'l' ? lan(endpoint,this.pair.host,callbacks,authenticate)
        : this.dial(endpoint || broker,topic,callbacks)
    } catch { lost() }
  }
  emit(packet) {
    if (this.status !== 'ready') return
    this.handle.publish(seal(this.room.key, {...packet, roomTitle:this.pair.title, activity:this.activityId, from:this.pair.id, name:this.pair.name, time:Date.now()}))
  }
  tick() {
    if (this.status !== 'ready') return
    for (const [id,p] of this.peers) if (Date.now() - p.at > 38000) {
      this.peers.delete(id)
      this.changed()
    }
    this.emit({kind:'ping'})
    this.flush()
  }
  flush() {
    if (!this.peers.size) return
    this.flushReactions()
    for (const row of this.rows.filter(x => x.pending).slice(0,5)) this.deliver(row)
  }
  deliver(row) {
    this.emit({kind:'msg', id:row.id, sent:row.at, ...content(row)})
  }
  async receive(p) {
    if (!['hello','ping','bye','msg','ack','react','reactAck'].includes(p.kind)) return
    if (p.kind === 'bye') {
      this.peers.delete(p.from)
      this.changed()
      return
    }
    const prev = this.peers.get(p.from)
    const fresh = !prev
    if (fresh && this.peers.size >= 63) return
    if (!this.pair.host && !this.pair.title && typeof p.roomTitle === 'string' && p.roomTitle) {
      this.pair.title = p.roomTitle.slice(0,32)
      await this.api.secrets.set('pair', JSON.stringify(this.pair))
    }
    const activity = activities.includes(p.activity) ? p.activity : 'online'
    const update = fresh || prev.activity !== activity || prev.name !== p.name
    this.peers.set(p.from,{name:p.name, id:p.from, at:Date.now(), activity})
    if (update) this.changed()
    if (fresh || p.kind === 'hello') {
      this.emit({kind:'ping'})
      this.flush()
    }
    if (!idOk(p.id)) return
    if (p.kind === 'react' && Number.isSafeInteger(p.rev) && (p.emoji === '' || reactions.includes(p.emoji))) {
      const found = this.rows.find(x => x.id === p.id)
      if (found && p.rev > (found.responses?.[p.from]?.rev || 0)) {
        await this.commit(this.rows.map(x => x !== found ? x : {...x,responses:{...x.responses,[p.from]:{name:p.name,rev:p.rev,emoji:p.emoji}}}))
      }
      this.emit({kind:'reactAck',to:p.from,id:p.id,rev:p.rev})
      return
    }
    if (p.kind === 'reactAck' && this.rows.some(x => x.id === p.id && x.reacting && x.rev === p.rev && p.to === this.pair.id)) {
      await this.commit(this.rows.map(x => x.id !== p.id ? x : {...x,reacting:false}))
    }
    if (p.kind === 'ack' && p.to === this.pair.id && this.rows.some(x => x.mine && x.id === p.id && !x.receipts?.[p.from])) {
      await this.commit(this.rows.map(x => x.id === p.id ? {...x,pending:false,receipts:{...x.receipts,[p.from]:p.name}} : x))
    }
    if (p.kind === 'msg' && Number.isSafeInteger(p.sent) && p.sent > 0 && p.sent <= Date.now()+120000) {
      if (!this.rows.some(x => x.id === p.id)) {
        const row = {...content(p), name:p.name, at:p.sent, id:p.id, mine:false}
        await this.commit([...this.rows,row])
      }
      this.emit({kind:'ack', to:p.from, id:p.id})
    }
  }
  activity({id}) {
    if (!this.pair || !activities.includes(id)) return
    this.activityId = id
    this.emit({kind:'ping'})
    this.changed()
  }
  async react({id,emoji}) {
    const row = this.rows.find(r => r.id === id)
    if (!row || row.pending || !reactions.includes(emoji)) return
    const next = {...row,emoji:row.emoji === emoji ? '' : emoji, rev:(row.rev || 0)+1, reacting:true}
    await this.commit(this.rows.map(x => x === row ? next : x))
    this.flushReactions()
  }
  flushReactions() {
    if (!this.peers.size) return
    for (const x of this.rows.filter(r => r.reacting).slice(0,6))
      this.emit({kind:'react',id:x.id,rev:x.rev,emoji:x.emoji})
  }
  async send(input) {
    if (!this.pair) throw Error('尚未进入房间')
    const row = {...content(input), mine:true, pending:true, at:Date.now(), id:randomUUID(),name:this.pair.name}
    await this.commit([...this.rows,row])
    if (this.peers.size) this.deliver(row)
  }
  async commit(rows) {
    // Keep responses and encrypted storage below the bridge limit. Never evict pending messages.
    while (rows.length > 120 || size(rows) > 465000) {
      const i = rows.findIndex(x => !x.pending)
      if (i < 0 || i === rows.length - 1) throw Error('待发送消息过多，请等待送达')
      rows.splice(i,1)
    }
    await this.api.storage.set('timeline',seal(this.room.key,rows,'local').toString('base64'))
    this.rows = rows
    this.changed()
  }
}
