import {translator,localize} from './locale.js'
import {controls,highlight} from './controls.js'
const locale = orca.locale || 'en'
const t = translator(locale)
document.documentElement.lang = locale
localize(t)
const $ = id => document.getElementById(id)
const rpc = (name, data = {}) => orca.plugin.request(name, data)
let state, quote = '', picture = '', joining = false, busy = false, timer
controls($,t,rpc,elem)
const box = $('text')
orca.on('theme', theme => document.documentElement.style.colorScheme = theme.colorScheme)
function toast(message) {
  clearTimeout(timer)
  $('toast').textContent = message
  $('toast').hidden = false
  timer = setTimeout(() => $('toast').hidden = true, 4500)
}
function warn(e) { toast(t(e.message) || t('操作未完成，请重试')) }
function mode(join) {
  joining = join
  $('join').classList.toggle('active',join)
  $('create').classList.toggle('active',!join)
  $('relayBox').hidden = join
  $('inviteBox').hidden = !join
  $('roomName').hidden=join
  $('endpoint').required=!join && !$('endpointBox').hidden
  $('invite').required = join
  $('enter').textContent = join ? t('加入房间') : t('创建房间')
}
$('join').onclick = () => mode(true)
$('create').onclick = () => mode(false)
$('setup').onsubmit = async e => {
  e.preventDefault()
  $('enter').disabled = true
  try {
    const data = {name:$('name').value.trim(), broker:$('relay').value,title:$('roomTitle').value,endpoint:$('endpoint').value.trim()}
    if (joining) data.invite = $('invite').value.trim()
    render(await rpc('join',data))
    $('invite').value = ''
    $('target').textContent = ''
    if (!joining) settings(true)
  } catch (e) {warn(e)}
  finally { $('enter').disabled = false }
}
async function reveal() {
  try {
    $('token').textContent = (await rpc('invite')).invite
    $('secret').hidden = false
    $('reveal').hidden = true
  } catch { $('reveal').textContent = t('重试') }
}
function settings(show = false) {
  $('details').showModal()
  if (show) reveal()
}
$('settings').onclick = () => settings()
$('show').onclick = () => settings(true)
$('reveal').onclick = reveal
$('close').onclick = () => $('details').close()
$('details').onclose = () => {
  $('token').textContent = ''
  $('secret').hidden = true
  $('reveal').hidden = false
  $('copy').textContent = t('复制邀请码')
  $('leave').textContent = t('离开并清除本机记录')
}
$('copy').onclick = async () => {
  const selection = window.getSelection()
  selection.selectAllChildren($('token'))
  try {
    if (!document.execCommand('copy')) await navigator.clipboard.writeText($('token').textContent)
    $('copy').textContent = t('已复制')
  } catch { $('copy').textContent = t('已选中，请按 Ctrl+C') }
}
$('leave').onclick = async () => {
  if ($('leave').textContent !== t('确认清除并离开')) {
    $('leave').textContent = t('确认清除并离开')
    return
  }
  try {
    const result = await rpc('leave')
    $('details').close()
    $('messages').replaceChildren()
    $('full').removeAttribute('src')
    clearDraft()
    render(result)
  } catch(e) { $('details').close(); warn(e) }
}
$('retry').onclick = () => rpc('retry').then(render).catch(warn)
function elem(tag, cls, text) {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text || ''
  return el
}
function preview(row) {
  return row ? row.name + ' · ' + (row.text || t('[图片]')).slice(0,100) : t('原消息已不在本机记录中')
}
function zoom(src) {
  $('full').src = src
  $('zoom').showModal()
}
$('zoom').onclick = () => $('zoom').close()
function message(m, index) {
  const article = elem('article',m.mine ? 'mine' : '')
  const head = elem('div','row meta')
  const date = new Date(m.at)
  const when = date.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})
  const time = elem('span','', date.toDateString() === new Date().toDateString() ? when :
    (date.getMonth()+1) + '/' + date.getDate() + ' ' + when)
  time.title = date.toLocaleString()
  head.append(elem('b','ellipsis',m.name),time)
  if (m.mine) {
    const names = Object.values(m.receipts || {})
    const label=elem('span',m.pending?'':'accent',m.pending?t('待送达'):'✓ '+names.length)
    label.title=t('已送达成员')+' · '+names.join(', ')
    head.append(label)
  }
  if (!m.pending) {
    const react = elem('button','ghost reply','☺+')
    react.title=t('回应')
    react.onclick=()=>tray('react',m)
    head.append(react)
  }
  const reply = elem('button','ghost reply',t('引用'))
  reply.onclick = () => {
    quote = m.id
    $('ref').hidden = false
    $('quoted').textContent = preview(m)
    box.focus()
  }
  head.append(reply)
  const bubble = elem('div','bubble')
  if (m.quote) bubble.append(elem('div','quote ellipsis',preview(index.get(m.quote))))
  if (m.code && m.text) {
    const pre=elem('pre','')
    highlight(pre,m.text,elem)
    const copy=elem('button','ghost reply',t('复制代码'))
    copy.onclick=()=>{
      const sel=window.getSelection()
      sel.selectAllChildren(pre)
      copy.textContent=t(document.execCommand('copy')?t('已复制'):t('已选中，请按 Ctrl+C'))
    }
    bubble.append(pre,copy)
  } else if(m.text) bubble.append(elem('div','',m.text))
  if (m.image) {
    const img = elem('img','')
    img.alt = t('聊天图片')
    img.src = m.image
    img.onclick = () => zoom(m.image)
    bubble.append(img)
  }
  article.append(head,bubble)
  const reactions=elem('div','reactions')
  const counts=new Map()
  for(const item of [...Object.values(m.responses || {}), {emoji:m.emoji,name:state.name}]) {
    if(item.emoji) counts.set(item.emoji,[...(counts.get(item.emoji)||[]),item.name])
  }
  for(const [emoji,names] of counts){
    const b=elem('button',m.emoji===emoji?'on':'',emoji+' '+names.length)
    b.title=names.join(', ')
    b.onclick=()=>reactTo(m.id,emoji)
    reactions.append(b)
  }
  if(counts.size)article.append(reactions)
  return article
}
function bottom() {
  $('log').scrollTop = $('log').scrollHeight
  $('new').hidden = true
  unread=0
}
$('new').onclick = bottom
function render(s) {
  const prev = state
  state = s
  $('loading').hidden = true
  $('home').hidden = !!s.name
  $('room').hidden = !s.name
  if (!s.name) {chatTray.hidden=true;return}
  const broker = ({e:'EMQX',h:'HiveMQ',l:'LAN',w:'WSS'})[s.broker]
  const count = s.members.length
  $('title').textContent = s.title || t('开发小组')
  $('initial').textContent = Array.from($('title').textContent)[0].toUpperCase()
  $('dot').classList.toggle('online',s.status==='ready')
  $('status').textContent = (s.status==='ready' ? (count+1)+' '+t('在线') : t(s.status==='retry'?t('断线，自动重连中'):t('正在连接…')))+' · '+broker+' ⌄'
  $('retry').hidden = s.status !== 'retry'
  $('identity').textContent = s.name+' · '+(s.endpoint || broker)+' · '+t('端到端加密')
  $('empty').hidden = !!s.rows.length
  $('activity').textContent = activities[s.activity]+' ⌄'
  $('welcome').textContent = count ? t('朋友已上线') : t('等待成员上线')
  $('hint').textContent = s.status==='retry' ? t('连接中断，请检查地址或更换中继') : count ? t('发条消息，聊聊今天的进展吧。') : t('私下分享邀请码，邀请朋友加入群聊。')
  $('show').hidden = false
  if (!chatTray.hidden && chatTray.dataset.kind==='members') tray('members',null,true)
  const log = $('log')
  const last = s.rows.at(-1)
  const added = prev?.rows.at(-1)?.id !== last?.id
  const follow = !prev?.name || (added && last?.mine) || log.scrollHeight-log.scrollTop-log.clientHeight < 65
  const index = new Map(s.rows.map(r => [r.id,r]))
  $('messages').replaceChildren(...s.rows.map(r => message(r,index)))
  if (follow && (!document.hidden || !prev || last?.mine)) {
    bottom()
    for (const img of log.querySelectorAll('img')) img.onload = bottom
  } else if (added) { $('new').textContent=t('↓ 有新消息')+' · '+(++unread); $('new').hidden=false }
}
function textChanged() {
  box.style.height = 'auto'
  box.style.height = Math.min(135,Math.max(52,box.scrollHeight)) + 'px'
  $('send').disabled = busy || !(box.value.trim() || picture)
}
box.oninput = textChanged
$('unquote').onclick = () => { quote = ''; $('ref').hidden = true; $('quoted').textContent = '' }
$('remove').onclick = () => {
  picture = ''
  $('attachment').hidden = true
  $('preview').removeAttribute('src')
  textChanged()
}
$('code').onclick = () => {
  $('code').classList.toggle('on')
  box.classList.toggle('mono')
  box.focus()
}
$('pick').onclick = () => $('file').click()
$('preview').onclick = () => zoom(picture)
async function attach(file) {
  if (!file || busy) return
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 16000000)
    return toast('请选择 16 MB 以内的 PNG、JPEG 或 WebP')
  const room = state.name
  try {
    const img = await createImageBitmap(file)
    try {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      for (let scale = Math.min(1,1440/Math.max(img.width,img.height)); scale > 0.003; scale *= .78) {
        canvas.width = Math.max(1,Math.round(img.width * scale))
        canvas.height = Math.max(1,Math.round(img.height * scale))
        ctx.fillStyle = 'white'
        ctx.fillRect(0,0,canvas.width,canvas.height)
        ctx.drawImage(img,0,0,canvas.width,canvas.height)
        const src = canvas.toDataURL('image/jpeg',.82)
        if (src.length <= 88000 && state.name === room) {
          picture = src
          $('preview').src = src
          $('attachment').hidden = false
          textChanged()
          box.focus()
          return
        }
      }
    } finally {img.close()}
  } catch {}
  toast('图片解码失败，请尝试其他截图')
}
$('file').onchange = e => {attach(e.target.files[0]); e.target.value = ''}
document.addEventListener('paste',e => {
  if (!state?.name || $('details').open) return
  const image = Array.from(e.clipboardData.files).find(f => f.type.startsWith('image/'))
  if (image) {e.preventDefault(); attach(image)}
})
function clearDraft() {
  box.value = ''
  $('unquote').click()
  $('remove').click()
  box.classList.remove('mono')
  $('code').classList.remove('on')
}
async function send() {
  if ($('send').disabled || busy) return
  busy = true
  box.readOnly = true
  textChanged()
  try {
    render(await rpc('send',{text:box.value, code:box.classList.contains('mono'), image:picture, quote}))
    clearDraft()
  } catch(e){ warn(e) }
  finally {busy = false;box.readOnly = false;textChanged();box.focus()}
}
$('send').onclick = send
box.onkeydown = e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault()
    send()
  }
}
async function refresh(force = false) {
  try {
    const s = await rpc('state')
    if (force || !state || s.revision !== state.revision || s.status !== state.status || s.name !== state.name) render(s)
  } catch(e) {
    $('loading').textContent = t('暂时无法加载插件，正在重试…')
    if (state?.name) $('status').textContent = t('后台连接中断，正在重试')
    warn(e)
  }
}
orca.plugin.on('changed',() => refresh(true))
orca.plugin.on('warning',e => toast(t(e.message)))
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(true) })
// A visible panel resumes the Orca worker if it was stopped while idle.
setInterval(() => { if (!document.hidden) refresh() }, 20000)

const activities = {online:'🟢 '+t('在线'),coding:'💻 '+t('开发中'),waiting:'⏳ '+t('等 Agent'),debug:'🐛 '+t('调试中'),away:'☕ '+t('休息中')}
let unread = 0
const chatTray=$('tray')
function reactTo(id,emoji) {
  chatTray.hidden=true
  rpc('react',{id,emoji}).then(render).catch(warn)
}
function tray(kind,row,force=false) {
  const same = chatTray.dataset.kind===kind && chatTray.dataset.id===(row?.id||'')
  if(!force && same && !chatTray.hidden) {chatTray.hidden=true;return}
  chatTray.hidden=false
  chatTray.dataset.kind=kind
  chatTray.dataset.id=row?.id||''
  const title=elem('div','row')
  const close=elem('button','ghost',t('收起'))
  close.onclick=()=>chatTray.hidden=true
  title.append(elem('b','grow',t(({members:'在线成员',activity:'我的状态',react:'回应',emoji:'表情'})[kind])),close)
  chatTray.replaceChildren(title)
  if(kind==='members'){
    for(const p of [{name:state.name,activity:state.activity},...state.members]){
      const entry=elem('div','entry ghost row')
      entry.append(elem('span','grow ellipsis',p.name),elem('small','',activities[p.activity]))
      chatTray.append(entry)
    }
  } else if(kind==='activity') {
    for(const [id,label] of Object.entries(activities)){
      const b=elem('button','entry ghost'+(state.activity===id?' on':''),label)
      b.onclick=()=>{chatTray.hidden=true;rpc('activity',{id}).then(render).catch(warn)}
      chatTray.append(b)
    }
  } else {
    const choices='👍 ❤️ 😂 🎉 🚀 👀 😄 😅 😎 🤔 🙌 ✨ 🔥 ✅ 💡 👏 🤝 🫡 🐛 🐳 💻 🧑‍💻 ☕ 💪 😭 😍 🤣 🤩 🙏 👌 🥳 🌙 💯 🫶 🤗 👋'.split(' ')
    for(const emoji of choices.slice(0,row?6:36)){
      const b=elem('button','emoji ghost'+(row?.emoji===emoji?' on':''),emoji)
      b.onclick=()=>{
        if(row) return reactTo(row.id,emoji)
        if(box.value.length+emoji.length<=4000) box.setRangeText(emoji,box.selectionStart,box.selectionEnd,'end')
        textChanged()
        box.focus()
      }
      chatTray.append(b)
    }
  }
}
$('members').onclick=()=>tray('members')
$('activity').onclick=()=>tray('activity')
$('emojis').onclick=()=>tray('emoji')
document.addEventListener('keydown',e=>{if(e.key==='Escape')chatTray.hidden=true})
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#tray,#activity,#members,#emojis,.reply'))chatTray.hidden=true
})
$('capture').onclick=async()=>{
  const button=$('capture')
  button.disabled=true
  try{
    const shot = await orca.plugin.request('capture',{}, {timeoutMs:100000})
    if(shot.cancelled)return
    if(!shot.data)throw Error()
    const bytes=Uint8Array.from(atob(shot.data),c=>c.charCodeAt(0))
    await attach(new Blob([bytes],{type:'image/jpeg'}))
  } catch {toast(t('截图未完成，请使用系统截图后粘贴'))}
  finally {button.disabled=false}
}
refresh()
