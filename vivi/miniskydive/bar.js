(() => {
  const {send,listen} = window.viviBar;
  const get = id => document.getElementById(id);
  const controls = document.querySelector('.controls');
  const title = document.querySelector('.brand span');
  title.textContent = '⠿  ' + window.barInfo.name;
  const mode = document.createElement('span');
  mode.id = 'mode';
  mode.className = 'live';
  title.after(mode);
  const labels = [];
  const control = (id, icon, cn, en, click) => {
    const button = document.createElement('button');
    button.id = id;
    button.textContent = icon;
    button.onclick = click;
    labels.push([button,cn,en]);
    controls.append(button);
    return button;
  };
  const tools = new Map();
  function choose(tool) {
    for (const [id,button] of tools) button.setAttribute('aria-pressed',String(id === tool));
    send('tool',tool);
  }
  for (const [id,icon,cn,en] of [['pen','✎','画笔','Draw'],['arrow','↗','箭头','Arrow'],['circle','◯','圈选','Circle']]) {
    const button = control(id,icon,cn,en,()=>choose(button.getAttribute('aria-pressed') === 'true' ? 'off' : id));
    tools.set(id,button);
  }
  control('erase','⌫','清除标注','Clear',()=>{ choose('off'); get('inkSvg').replaceChildren(); send('clear'); });
  const preview = control('preview','▣','切换调试预览','Toggle preview',()=>{
    choose('off');
    const active = document.body.classList.toggle('preview');
    preview.setAttribute('aria-pressed',String(active));
    send('preview',active);
    if (!active) get('screenImg').removeAttribute('src');
  });
  control('quit','×','结束会话','End session',()=>send('quit'));
  labels.push([get("micBtn"),"切换语音","Start Voice"],[get("stopBtn"),"中断当前任务 (Esc)","Stop"]);
  const paths = {
    micBtn:'M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4',
    stopBtn:'M6 6h12v12H6Z', pen:'m4 16 13-13 4 4-13 13-5 1ZM14 6l4 4',
    arrow:'M4 20 20 4M7 4h13v13', circle:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
    erase:'M8 20 2 14 14 2l8 8-10 10ZM7 9l8 8m-4 3h10',
    preview:'M3 4h18v16H3ZM14 4v16', quit:'M5 5l14 14M5 19 19 5',
  };
  for (const [button] of labels) {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns,'svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    const path = document.createElementNS(ns,'path');
    path.setAttribute('d',paths[button.id]);
    icon.append(path);
    button.replaceChildren(icon);
    if (button.id === 'micBtn') {
      // The runtime replaces the microphone label when listening changes.
      new MutationObserver(() => {
        if (!button.contains(icon)) button.replaceChildren(icon);
        button.setAttribute('aria-pressed',String(button.classList.contains('mic-on')));
      }).observe(button,{childList:true,attributes:true,attributeFilter:['class']});
    }
  }
  const translate = () => {
    const lang = document.documentElement.lang;
    const zh = lang.startsWith('zh');
    mode.textContent = zh ? '实控' : 'Live';
    for (const [button,cn,en] of labels) {
      button.title = window.controlText(lang,en,zh ? cn : en);
      button.setAttribute('aria-label',button.title);
    }
  };
  translate();
  new MutationObserver(translate).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  listen(data => { if (data.reset) choose('off'); });
  const resume = () => { choose('off'); send('blur'); };
  get('sendBtn').addEventListener('click',resume,true);
  get('promptInput').addEventListener('keydown',e=>{if(e.key==='Enter' && !e.isComposing) resume();},true);
  get('micBtn').addEventListener('click',resume,true);
  get('stopBtn').addEventListener('click',()=>{choose('off');send('clear');});
  window.addEventListener('keydown',e=>{if(e.key==='Escape') {choose('off');send('clear');}});
  const ink = get('inkSvg'), caption = get('captionBox');
  function sync() {
    const annotations = Array.from(ink.children).slice(-100).filter(el=>el.style.opacity !== '0')
      .map(el=>[el.localName,Array.from(el.attributes,a=>[a.name,a.value]),el.textContent]);
    send('paint',JSON.stringify({annotations,text:caption.style.display === 'block' ? caption.textContent : ''}));
  }
  for (const el of [ink,caption]) new MutationObserver(sync).observe(el,{attributes:true,childList:true,subtree:true});
  const log = get('logBox');
  new MutationObserver(()=>{
    const item = log.lastElementChild;
    if (item?.classList.contains('error')) showCaption(item.lastChild.textContent,10000);
  }).observe(log,{childList:true});
})();
