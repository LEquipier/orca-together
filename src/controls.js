// Localized, keyboard-accessible connection picker. An invite never selects a hidden address.
export function controls($,t,rpc,elem) {
  const selector = $('relay'), menu = $('options')
  const choices = [
    ['e','EMQX','broker.emqx.io', '默认','M4 6h16v4H4zm0 8h16v4H4zM7 8h1m-1 8h1'],
    ['h','HiveMQ','broker.hivemq.com','备用','M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10'],
    ['l','局域网直连','LAN · TCP 49381','','M8 3h8v6H8zM2 16h7v5H2zm13 0h7v5h-7zM12 9v4m-7 3v-3h14v3'],
    ['w','自托管中继','MQTT · WSS','','M7 18a5 5 0 1 1 0-10 6 6 0 0 1 11 2 4 4 0 0 1 0 8Z']
  ]
  const note = document.querySelector('#home .note')
  const original = note.textContent
  function label(button,choice,full) {
    const [,name,url,tag,path] = choice
    const icon = elem('span','provider')
    // Paths are fixed icon constants above, never message or invite input.
    icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
    const text = elem('span','grow',t(name))
    if (full) text.append(elem('small','',url))
    button.replaceChildren(icon,text)
    if (tag) button.append(elem('span','tag',t(tag)))
  }
  function close() {
    menu.hidden = true
    selector.setAttribute('aria-expanded','false')
  }
  async function choose(choice) {
    close()
    const id = selector.value = choice[0]
    label(selector,choice,false)
    for (const b of menu.children) b.setAttribute('aria-selected',String(b.value===id))
    $('endpointBox').hidden = id !== 'l' && id !== 'w'
    $('endpoint').required = !$('endpointBox').hidden && !$('relayBox').hidden
    $('endpoint').value = ''
    $('endpointLabel').textContent = id === 'l' ? t('本机地址') : 'MQTT · WSS'
    $('endpoint').placeholder = id === 'l' ? '192.168.1.10' : 'wss://example.com/mqtt'
    $('endpointHint').textContent = t(id === 'l' ? '仅同一网络，房主在线时可连接。' : '只连接你信任的服务器')
    note.textContent = $('endpointBox').hidden ? original : t('房间密钥保存在本机，请私下分享邀请码。')
    if(id === 'l'){
      const list = await rpc('interfaces').catch(()=>[])
      if(selector.value==='l' && !$('endpoint').value) $('endpoint').value = list[0] || ''
    }
  }
  for(const choice of choices){
    const b = elem('button','')
    b.type='button'
    b.setAttribute('role','option')
    b.value=choice[0]
    label(b,choice,true)
    b.onclick=()=>{choose(choice);selector.focus()}
    menu.append(b)
  }
  function show(){
    const r=selector.getBoundingClientRect()
    menu.hidden=false
    menu.classList.toggle('up',innerHeight-r.bottom<menu.offsetHeight+8 && r.top>innerHeight-r.bottom)
    selector.setAttribute('aria-expanded','true')
    menu.querySelector('[aria-selected=true]').focus({preventScroll:true})
  }
  selector.onclick=()=>menu.hidden ? show() : close()
  $('relayBox').addEventListener('keydown',e=>{
    if(e.target === $('endpoint')) return
    if(e.key==='Escape'){e.preventDefault();close();selector.focus()}
    if(['ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault()
      if(menu.hidden) return show()
      const i=Array.from(menu.children).indexOf(e.target)
      menu.children[(i+(e.key==='ArrowDown'?1:3))%4].focus()
    }
  })
  for(const event of ['pointerdown','focusin']) document.addEventListener(event,e=>{
    if(!menu.contains(e.target)&&!selector.contains(e.target))close()
  })
  choose(choices[0])
  $('create').addEventListener('click',()=>note.textContent=$('endpointBox').hidden ? original : t('房间密钥保存在本机，请私下分享邀请码。'))
  $('join').addEventListener('click',()=> $('invite').oninput())
  $('invite').oninput=()=>{
    note.textContent=original
    const value=$('invite').value.trim()
    const choice=choices.find(c=>value.startsWith('tg1-'+c[0]+'-'))
    const endpoint=value.split('@')[1]
    if (endpoint) note.textContent=t('房间密钥保存在本机，请私下分享邀请码。')
    $('target').textContent=choice ? t(choice[1])+' · '+(endpoint ? endpoint+' · '+t('只连接你信任的服务器') : choice[2]) : ''
  }
}
export function highlight(el, text, elem) {
  const parts = text.split(/(\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:const|let|var|function|if|else|return|true|false|null|for|while|class|new|def|import|from|async|await|try|catch|throw|export|type|interface|fn|pub|in|None|True|False|int|void|public|private|static|[0-9]+)\b)/g)
  parts.forEach((p,i)=>{
    if(i%2===0) el.append(document.createTextNode(p))
    else el.append(elem('span',/^[#\/]/.test(p)?'comment':/^['"]/.test(p)?'str':/^\d/.test(p)?'num':'kw',p))
  })
}
