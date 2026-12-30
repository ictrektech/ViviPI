// Match only a complete read-only inbox request, never quoted text, drafts or mixed instructions.
export function inboxRequest(text) {
  const q=text.trim().toLowerCase().replace(/[？?。！!]+$/u,'').replace(/[ \t]+/g,' ')
  const match=/^(?:请|麻烦)?(?:帮我)?(?:看一下|查一下|查看|看看|检查|查查)?(?:我的?|我)? *(gmail|outlook) *(?:邮箱|收件箱)? *(?:有什么新的东西|有什么新邮件|有新邮件吗|最近的邮件|最新邮件|最新的邮件|有什么新消息|有哪些新邮件|新邮件)$/.exec(q)
    ?? /^(?:check|show|list|show me|what's new in|what is new in) (?:my )?(?:latest |recent |new )?(gmail|outlook)(?: inbox| messages| emails| mail)?$/.exec(q)
  return match?.[1]
}

const messages={
  setup:['Connect the mailbox in Apps → Mail first.','请先在「应用」中连接邮箱。','請先在「應用」中連接信箱。','アプリでメールを接続してください。','앱에서 메일을 연결하세요.','Подключите почту в приложениях.','Connectez la messagerie dans Applications.'],
  unavailable:['Could not refresh Mail. Check sign-in and the network in Mail.','邮箱刷新失败，请在「邮箱」检查登录状态和网络。','信箱重新整理失敗，請檢查登入和網路。','メールのログインと接続を確認してください。','메일 로그인과 네트워크를 확인하세요.','Проверьте вход в почту и сеть.','Vérifiez la connexion au compte et au réseau.'],
  recent:['Recent messages','最近邮件','最近郵件','最近のメール','최근 메일','Последние письма','Messages récents'],
  empty:['Inbox is empty','收件箱为空','收件匣為空','受信トレイは空です','받은 편지함이 비어 있습니다','Входящих нет','Boîte de réception vide'],
  model:['No active chat model. Enable a provider and select a model in ViviPI settings, then refresh.','没有可用的对话模型。请在 ViviPI 设置中启用提供方并选好模型，然后刷新。','請在 ViviPI 設定啟用供應商並選取模型，然後重新整理。','ViviPI 設定でプロバイダーとモデルを有効にし、更新してください。','ViviPI 설정에서 제공자와 모델을 활성화하고 새로 고침하세요.','Включите провайдера и модель в настройках ViviPI и обновите список.','Activez un fournisseur et un modèle dans ViviPI puis actualisez.']
}
const clean=value=>String(value??'').replace(/[\r\n\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,160).replace(/[\\*_`[\]<>|~]/g,'\\$&')
export function localTurn(agent,loadMail,allowed,language) {
  const lang=language.toLowerCase()
  const index=lang.startsWith('zh')?(/hant|tw|hk/.test(lang)?2:1):Math.max(0,['en','','','ja','ko','ru','fr'].indexOf(lang.split('-')[0]))
  const say=k=>messages[k][index]
  async function turn(state,text,signal,model,progress) {
    signal.throwIfAborted()
    if(!allowed())throw Error('blocked')
    const provider=inboxRequest(text)
    const answer=reply=>({...state,reply})
    if(provider){
      const name=provider==='gmail'?'Gmail':'Outlook'
      try {
        const mail=await loadMail()
        const rows=await mail.connectFromBot({action:'list'},allowed)
        const accounts=rows.filter(a=>a.provider===provider || (!a.provider&&provider==='gmail'&&/@(gmail|googlemail)\.com$/i.test(a.label)))
        if(!accounts.length)return answer(name+' · '+say('setup'))
        const sections=await Promise.all(accounts.map(async ({label})=>{
          signal.throwIfAborted()
          const page=await mail.recentInbox(label,allowed)
          const title=accounts.length===1?name:clean(label)
          if(page.failed.length||page.offline.length)return title+' · '+say('unavailable')
          if(!page.messages.length)return title+' · '+say('empty')
          return title+' · '+say('recent')+'\n\n'+page.messages.slice(0,5).map(m=>
            '- '+[m.date?.slice(0,10),m.from?.name||m.from?.address,m.subject].filter(Boolean).map(clean).join(' · ')).join('\n')
        }))
        signal.throwIfAborted()
        if(!allowed())throw Error('blocked')
        return answer(sections.join('\n\n'))
      } catch {
        signal.throwIfAborted()
        return answer(name+' · '+say('unavailable'))
      }
    }
    if(!model&&!state.id&&!(await agent.models()).length)return answer(say('model'))
    try{return await agent(state,text,signal,model,progress)}
    catch(e){if(e.code==='MODEL_NOT_CONFIGURED')return answer(say('model'));throw e}
  }
  turn.models=agent.models
  return turn
}
