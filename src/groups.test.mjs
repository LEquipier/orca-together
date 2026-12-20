import assert from 'node:assert/strict'
import test from 'node:test'
import {Chat, invitation, parse} from './chat.mjs'
import {privateIP} from './lan.mjs'

test('room invitations constrain transport addresses', () => {
  for (const ip of ['127.0.0.1','10.1.300.1','169.254.169.254','::1','8.8.8.8']) assert(!privateIP(ip))
  assert.equal(parse(invitation('l','192.168.1.10')).endpoint,'192.168.1.10')
  assert.equal(parse(invitation('w','wss://example.com:9001/mqtt')).broker,'w')
  for (const url of ['ws://example.org','wss://user@example.org','file:///tmp','wss://example.org/?token=abc']) {
    assert.throws(() => parse(invitation('w',url)))
  }
})

test('participants share presence, receipts, replies and independent reactions', async t => {
  const wires = new Set()
  const dial = (broker, topic, callbacks) => {
    wires.add(callbacks)
    queueMicrotask(callbacks.ready)
    return {
      publish(envelope) {for (const peer of wires) peer.data(envelope)},
      stop() {wires.delete(callbacks)}
    }
  }
  const settle = () => new Promise(r => setImmediate(r))
  const clients = Array.from({length:3}, () => new Chat({
    secrets:{async set(){}}, storage:{async set(){},async delete(){}}, panels:{post(){}}
  },dial))
  const [a,b,c] = clients
  t.after(() => clients.forEach(x=>x.stop()))
  await a.join({name:'A',title:'Studio'})
  await b.join({name:'B',invite:a.pair.invite})
  await c.join({name:'C',invite:a.pair.invite})
  c.activity({id:'coding'})
  await settle()
  assert.equal(a.peers.get(c.pair.id).activity,'coding')
  assert(clients.every(x=>x.peers.size===2 && x.pair.title==='Studio'))
  await a.serial(()=>a.send({text:'Update'}))
  await settle()
  const id = a.rows[0].id
  assert.deepEqual(Object.values(a.rows[0].receipts).sort(),['B','C'])
  await b.serial(()=>b.react({id,emoji:'👍'}))
  await c.serial(()=>c.react({id,emoji:'🎉'}))
  await c.serial(()=>c.send({text:'Looks good',quote:id}))
  await settle()
  assert.equal(b.rows[1].quote,id)
  assert.equal(a.rows[0].responses[b.pair.id].emoji,'👍')
  assert.equal(a.rows[0].responses[c.pair.id].emoji,'🎉')
  c.stop()
  await settle()
  assert.equal(a.peers.size,1)
})
