// Render only plain text in a closed shadow tree in the isolated preload.
let host, shadow, active
function render(item) {
  active = item
  if (!host) {
    host = document.createElement('aside')
    shadow = host.attachShadow({ mode: 'closed' })
    document.body.append(host)
  }
  shadow.replaceChildren()
  host.hidden = !item
  if (!item) return
  const { zh, phase, mail, id } = item
  const add = (tag, text = '') => {
    const element = document.createElement(tag)
    element.textContent = text
    shadow.append(element)
    return element
  }
  add('style', `
    :host { position:fixed; right:18px; bottom:18px; z-index:2147483646;
      width:min(460px,90vw);max-height:80vh;overflow:auto;box-sizing:border-box;
      padding:20px;border-radius:16px;box-shadow:0 8px 50px #0003;
      font:14px/1.6 system-ui;color-scheme:light dark;color:CanvasText;background:Canvas;
      border:1px solid #8885;overflow-wrap:anywhere; -webkit-app-region:no-drag }
    strong {display:block;font-size:16px;margin-bottom:12px}
    pre {white-space:pre-wrap;font:inherit;border-block:1px solid #8884;padding:12px 0}
    button,input {font:inherit;border:1px solid #8886;border-radius:8px;padding:6px 14px;background:transparent;color:inherit}
    input {width:100%;box-sizing:border-box;margin:12px 0}
    button {cursor:pointer;margin-right:8px}button:last-child {background:#2362c2;color:white}
  `)
  const labels = {writing:['正在起草','Writing'],review:['请核对后发送','Review before sending'],
    sending:['正在发送','Sending'],sent:['已发送','Sent'],cancelled:['已取消发送','Cancelled'],
    failed:['发送结果未知，请检查已发送邮件','Send unconfirmed. Check Sent.'],
    credentials:['请在本机输入邮箱授权码或密码','Enter the app password on this device']}
  add('strong','Agent · '+labels[phase][zh?0:1])
  let password
  if (mail) {
    add('div',(zh?'发件人　':'From  ')+item.from)
    for (const [key,label] of [['to',zh?'收件人':'To'],['cc',zh?'抄送':'Cc']])
      if (mail[key].length) add('div',label+'　'+mail[key].map(a=>a.address).join(', '))
    add('b',mail.subject)
    add('pre',mail.bodyText)
  } else {
    const actions = {'accounts:add':['添加账户','Add account'],'accounts:test':['测试连接','Test connection'],'accounts:updatePassword':['更新密码','Update password']}
    add('div',actions[item.action][zh?0:1]+' · '+item.addr)
    for (const s of [item.imap,item.smtp]) add('div',s.host+' : '+s.port+' · '+s.encryption.toUpperCase())
    password = add('input')
    password.type = 'password'
    password.autocomplete = 'off'
    password.focus()
  }
  const answer = result => {
    if (password) password.value = ''
    void ipcRenderer.invoke('mail:answer',id,result)
  }
  if (id) {
    add('button',zh?'取消':'Cancel').onclick = () => answer(null)
    add('button',password?(zh?'继续':'Continue'):(zh?'确认发送':'Send')).onclick = () => {
      if (!password || password.value) answer(password ? password.value : true)
    }
  } else add('button',zh?'收起':'Hide').onclick = () => {
    shadow.replaceChildren(shadow.querySelector('style'))
    add('button',zh?'查看邮件':'Show message').onclick = () => render(active)
  }
}
window.addEventListener('DOMContentLoaded', () => {
  ipcRenderer.on('mail:language', (_, zh) => {
    if (!active) return
    const secret = shadow.querySelector('input')?.value
    render({...active,zh})
    if (secret) shadow.querySelector('input').value = secret
  })
  ipcRenderer.on('mail:changed', (_, item) => render(item))
  void ipcRenderer.invoke('mail:preview').then(render)
})
