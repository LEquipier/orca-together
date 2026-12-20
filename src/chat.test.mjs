import test from 'node:test'
import assert from 'node:assert/strict'
import {Chat, invitation, parse, seal, open} from './chat.mjs'
import {frame, decoder} from './relay.mjs'

function mock() {
  const items = new Map()
  const store = {
    async get(k) {return items.get(k)},
    async set(k,v) {items.set(k,v)},
    async delete(k) {items.delete(k)}
  }
  return {secrets:store,storage:store,panels:{post(){}}}
}
function link() {
  const sockets = new Set()
  const dial = (broker, topic, callbacks) => {
    const s = {topic,callbacks}
    sockets.add(s)
    queueMicrotask(callbacks.ready)
    return {
      publish(bytes) {
        for (const other of sockets) if (other.topic === topic) {
          other.callbacks.data(bytes)
          other.callbacks.data(bytes) // simulate duplicate deliveries
        }
      },
      stop() {sockets.delete(s)}
    }
  }
  return dial
}
const settle = () => new Promise(r => setImmediate(r))

test('invitations and authenticated encryption', () => {
  const a = parse(invitation())
  assert.throws(() => parse('not-a-room'))
  const packet = seal(a.key,{text:'你好'})
  assert.equal(open(a.key,packet).text,'你好')
  assert.throws(() => open(a.key,packet,'local'))
  assert.throws(() => open(parse(invitation()).key,packet))
  packet[13] ^= 1
  assert.throws(() => open(a.key,packet))
})
test('streaming MQTT parsing handles fragmented and concatenated packets', () => {
  const result = []
  const feed = decoder((h,b) => result.push([h,b.length]))
  const data = Buffer.concat([frame(48,Buffer.alloc(89000)),frame(208)])
  for(let i=0;i<data.length;i+=1391) feed(data.subarray(i,i+1391))
  assert.deepEqual(result,[[48,89000],[208,0]])
  assert.throws(() => feed(Buffer.from([48,255,255,255,255,255])))
})
test('durable queue, reconnect, quote, delivery receipts and leave',async t=>{
  const dial=link(), local=mock()
  const a=new Chat(local,dial), b=new Chat(mock(),dial), c=new Chat(local,dial)
  t.after(()=>{a.stop();b.stop();c.stop()})
  await a.join({name:'A'})
  await a.send({text:'hello'})
  assert(a.rows[0].pending)
  assert(!String(await local.storage.get('timeline')).includes('hello'))
  await b.join({name:'B',invite:a.pair.invite})
  await settle()
  assert.equal(a.snapshot().members[0].name,'B')
  assert.equal(b.rows.length,1)
  assert.equal(a.rows[0].pending,false)
  await b.send({text:'reply',quote:b.rows[0].id,code:true})
  await settle()
  assert.equal(a.rows[1].quote,a.rows[0].id)
  assert(a.rows[1].code)
  a.stop()
  await settle()
  await b.send({text:'missed'})
  await c.start()
  await settle()
  assert.equal(c.rows.length,3)
  assert.equal(c.rows[2].text,'missed')
  assert.equal(b.rows[2].pending,false)
  await assert.rejects(c.send({text:'x'.repeat(4001)}))
  await assert.rejects(c.send({image:'https://example.org/track'}))
  await c.leave()
  assert(!await local.secrets.get('pair'))
  assert(!await local.storage.get('timeline'))
})
