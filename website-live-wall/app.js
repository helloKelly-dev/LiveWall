'use strict';
const DEMO_ROOMS=['douyin:944858259435','douyin:595216696467','douyin:338283080359','douyin:979458660958'];
const state={titlesHidden:false,addPanelOpen:true,tiles:[],history:loadHistory(),historyOpen:false,sizes:loadSizes(),audio:loadAudio(),mixerOpen:false,masterVolume:1,masterMuted:true,toastTimer:null};
if(Number.isFinite(Number(state.audio.masterVolume)))state.masterVolume=Math.max(0,Math.min(1,Number(state.audio.masterVolume)));
if(typeof state.audio.masterMuted==='boolean')state.masterMuted=state.audio.masterMuted;
const $=s=>document.querySelector(s);
function loadHistory(){
  try{
    const saved=localStorage.getItem('pel-watch-history-v2');
    const entries=JSON.parse(saved??localStorage.getItem('pel-watch-history-v1')??'[]');
    if(!Array.isArray(entries))return [];
    const rooms=new Map();
    for(const item of entries){
      if(!item||typeof item!=='object')continue;
      const ids=saved===null?(Array.isArray(item.ids)?item.ids:[]):[item.key];
      for(const id of ids){const key=roomRef(id);if(key&&!rooms.has(key))rooms.set(key,{key,name:typeof item.name==='string'?item.name:'',at:item.at||''})}
    }
    return [...rooms.values()].slice(0,30);
  }catch{return []}
}
function loadSizes(){try{const value=JSON.parse(localStorage.getItem('pel-watch-sizes-v1')||'{}');return Object.fromEntries(Object.entries(value||{}).filter(([,width])=>Number.isFinite(width)&&width>=300&&width<=1200))}catch{return{}}}
function storeLocal(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{toast('本机记录未能保存，当前页面仍可使用')}}
function loadAudio(){try{const value=JSON.parse(localStorage.getItem('pel-watch-audio-v1')||'{}');return value&&typeof value==='object'?value:{}}catch{return{}}}
function saveHistory(){state.history=state.history.slice(0,30);storeLocal('pel-watch-history-v2',state.history);renderHistory()}
function saveSizes(){storeLocal('pel-watch-sizes-v1',state.sizes)}
function saveAudio(){const rooms={};state.tiles.forEach(s=>{rooms[s.key]={volume:s.volume,muted:s.muted}});state.audio.rooms={...state.audio.rooms,...rooms};state.audio.masterVolume=state.masterVolume;state.audio.masterMuted=state.masterMuted;storeLocal('pel-watch-audio-v1',state.audio)}
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('show'),2200)}
const PLATFORM_LABELS={douyin:'抖音',douyu:'斗鱼',huya:'虎牙',kuaishou:'快手'};
function roomRef(value){
  const text=String(value||'').trim();
  let m=text.match(/^(douyin|douyu|huya|kuaishou)[:：]([A-Za-z0-9_-]{1,80})$/i);
  if(m){const platform=m[1].toLowerCase();return platform==='douyin'&&!/^\d{4,20}$/.test(m[2])?'':`${platform}:${m[2]}`}
  if(/^\d{4,20}$/.test(text))return `douyin:${text}`;
  let url;try{url=new URL(/^https?:\/\//i.test(text)?text:`https://${text}`)}catch{return ''}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port)return '';
  const hosts={'live.douyin.com':'douyin','douyin.com':'douyin','www.douyin.com':'douyin','www.douyu.com':'douyu','douyu.com':'douyu','www.huya.com':'huya','huya.com':'huya','m.huya.com':'huya','live.kuaishou.com':'kuaishou','live.kuaishou.cn':'kuaishou'};
  const platform=hosts[url.hostname];if(!platform)return '';
  const pattern=platform==='douyin'?/^\/(?:follow\/live\/)?(\d{4,20})\/?$/:platform==='kuaishou'?/^\/u\/([A-Za-z0-9_-]{1,80})\/?$/:/^\/([A-Za-z0-9_-]{1,80})\/?$/;
  const match=url.pathname.match(pattern);
  if(!match||platform==='douyin'&&!/^\d{4,20}$/.test(match[1]))return '';
  return `${platform}:${match[1]}`;
}
function refParts(value){const text=String(value||'');const m=text.match(/^(douyu|douyin|huya|kuaishou):(.*)$/i);return m?{platform:m[1].toLowerCase(),room:m[2],key:`${m[1].toLowerCase()}:${m[2]}`}:{platform:'douyin',room:text,key:`douyin:${text}`}}
function idsFromInput(){return [...new Set($('#roomInput').value.split(/[,，\s]+/).map(roomRef).filter(Boolean))]}
function refLabel(key){const ref=refParts(key);return `${PLATFORM_LABELS[ref.platform]} ${ref.room}`}
function remember(ids){
  if(!ids.length)return;
  const at=new Date().toISOString();
  state.history=[...ids.map(key=>({...state.history.find(item=>item.key===key),key,at})),...state.history.filter(item=>!ids.includes(item.key))];saveHistory();
}
function rememberAnchor(s,name){
  const item=state.history.find(item=>item.key===s.key);
  if(item&&name&&item.name!==name){item.name=name;saveHistory()}
}
function widthFor(s){
  if(s.customWidth)return s.width;
  const available=$('#grid').clientWidth||300;
  const gap=parseFloat(getComputedStyle($('#grid')).columnGap)||0;
  const columns=Math.max(1,Math.min(3,Math.floor((available+gap)/(300+gap))));
  return Math.floor((available-(columns-1)*gap)/columns);
}
function applyWidth(s,showLabel=false){s.width=Math.max(300,Math.min(1200,Math.round(s.width)));s.tile.style.setProperty('width',`${s.width}px`,'important');if(showLabel){s.sizeLabel.textContent=`${Math.round(s.tile.getBoundingClientRect().width)}px`;s.sizeLabel.hidden=false}}
function fitTiles(){state.tiles.forEach(s=>{if(!s.customWidth)s.width=widthFor(s);applyWidth(s)})}
function updateDesk(){const count=state.tiles.length;$('#roomCount').textContent=`${count} 路`;$('#emptyState').hidden=count>0;renderHistory();renderMixer()}
function safeTitle(value){return String(value||'公开直播间').replace(/[<>]/g,'')}
function renderAnchor(s,value){
  const anchor=value.anchor||{},name=String(anchor.name||'').trim();
  rememberAnchor(s,name);
  s.anchorName.textContent=name||'主播信息暂不可用';s.anchorName.title=name||`房间 ${s.room}`;
  const title=safeTitle(value.title);s.name.textContent=title===name?`${PLATFORM_LABELS[s.platform]} · 房间 ${s.room}`:title;s.name.title=s.name.textContent;
  s.avatarFallback.textContent=name?[...name][0]:'播';
  s.avatar.hidden=true;s.avatar.removeAttribute('src');
  let avatar;try{avatar=new URL(anchor.avatar)}catch{return}
  if(avatar.protocol!=='https:')return;
  s.avatar.onload=()=>{s.avatar.hidden=false};s.avatar.onerror=()=>{s.avatar.hidden=true};s.avatar.src=avatar.href;
}
function setStatus(s,label,kind=''){s.status.textContent=label;s.status.className='status '+kind;s.loader.hidden=!(label==='连接中'||label==='解析中');if(state.mixerOpen)syncMixer()}
// iOS can echo an assigned volume without changing the audible output.
// Desktop-mode iPads identify as Macs, so include the touch-capable Mac case.
const appleMobileAudio=/iPad|iPhone|iPod/.test(navigator.userAgent||'')||
  ((navigator.platform==='MacIntel'||/Macintosh/.test(navigator.userAgent||''))&&navigator.maxTouchPoints>1);
const needsAudioGain=appleMobileAudio||(()=>{const video=document.createElement('video');video.volume=.5;return video.volume!==.5})();
let mixerAudioContext=null;
function resumeMixerAudio(){
  if(mixerAudioContext&&mixerAudioContext.state!=='running'&&mixerAudioContext.state!=='closed')mixerAudioContext.resume().catch(()=>{});
}
function ensureAudioGain(s){
  if(!needsAudioGain||s.audioGain||s.audioGainFailed||s.disposed)return;
  const AudioContext=window.AudioContext||window.webkitAudioContext;
  if(!AudioContext)return;
  try{
    mixerAudioContext=mixerAudioContext||new AudioContext();
    const gain=mixerAudioContext.createGain();
    gain.gain.value=0;
    const source=appleMobileAudio?null:mixerAudioContext.createMediaElementSource(s.video);
    source?.connect(gain);gain.connect(mixerAudioContext.destination);
    s.audioSource=source;s.audioGain=gain;
  }catch{
    s.audioGainFailed=true;
    toast('当前浏览器未能启用音量调节，请刷新页面重试');
  }
}
function releaseAudioGain(s){
  s.audioSource?.disconnect();s.audioGain?.disconnect();
  s.audioSource=null;s.audioGain=null;
}
// Safari may suspend Web Audio after returning from the background.
for(const event of ['pointerdown','touchend','keydown'])document.addEventListener(event,resumeMixerAudio,{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)resumeMixerAudio()});
function effectiveVolume(s){return Math.max(0,Math.min(1,s.volume*state.masterVolume))}
function applyAudio(s){
  if(!s?.video||s.disposed)return;
  const volume=effectiveVolume(s),muted=Boolean(state.masterMuted||s.muted);
  if(!muted&&volume>0&&!s.nativeAudioFallback)ensureAudioGain(s);
  if(s.audioGain){
    // Apply the combined gain once; the media element must stay at unity.
    s.video.volume=1;
    s.audioGain.gain.value=muted||s.nativeAudioFallback?0:volume;
    if(appleMobileAudio){s.streamAudio?.activate(mixerAudioContext,s.audioGain);s.streamAudio?.setEnabled(!muted&&volume>0&&!s.nativeAudioFallback)}
    if(!muted&&volume>0)resumeMixerAudio();
  }else s.video.volume=volume;
  // Zero must also silence browsers that ignore media volume setters.
  // Safari's native MSE output must remain muted; only decoded PCM may sound.
  s.video.muted=(appleMobileAudio&&!s.nativeAudioFallback)||muted||volume===0;
  s.muteButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m11 5-5 4H3v6h3l5 4Z"/>'+(muted?'<path d="m3 3 18 18"/>':'<path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>')+'</svg>';s.muteButton.setAttribute('aria-pressed',String(muted));s.muteButton.title=state.masterMuted?'开启声音（同时解除总静音）':s.muted?'开启这路声音':'静音这路';s.muteButton.setAttribute('aria-label',s.muteButton.title);s.tile.classList.toggle('audio-muted',muted);
}
function syncMixer(){const panel=$('#mixerList');if(!panel)return;state.tiles.forEach(s=>{const row=panel.querySelector(`[data-room-key="${CSS.escape(s.key)}"]`);if(!row)return;const muted=state.masterMuted||s.muted;const displayedVolume=muted?0:Math.round(s.volume*100);row.querySelector('.mixer-range').value=String(displayedVolume);row.querySelector('.mixer-number').value=String(displayedVolume);row.querySelector('.mixer-range').disabled=Boolean(s.nativeAudioFallback);row.querySelector('.mixer-number').disabled=Boolean(s.nativeAudioFallback);row.querySelector('.mixer-mute').textContent=muted?'开声':'静音';row.querySelector('.mixer-identity strong').textContent=s.anchorName.textContent==='正在获取主播…'?`${PLATFORM_LABELS[s.platform]} · 房间 ${s.room}`:s.anchorName.textContent;row.querySelector('.mixer-status').textContent=s.audioError||s.status.textContent;});const displayedMasterVolume=state.masterMuted?0:Math.round(state.masterVolume*100);const master=$('#master-range');if(master)master.value=String(displayedMasterVolume);const masterNumber=$('#master-number');if(masterNumber)masterNumber.value=String(displayedMasterVolume);const masterMute=$('#master-mute');if(masterMute)masterMute.textContent=state.masterMuted?'全部开声':'总静音';}
function toggleRoomMute(s){s.muted=!(state.masterMuted||s.muted);if(!s.muted)state.masterMuted=false;state.tiles.forEach(applyAudio);saveAudio();syncMixer()}
function setRoomVolume(s,value){s.volume=Math.max(0,Math.min(1,(Number(value)||0)/100));if(s.volume>0){s.muted=false;state.masterMuted=false}state.tiles.forEach(applyAudio);saveAudio();syncMixer()}
function syncTitles(){document.body.classList.toggle('titles-hidden',state.titlesHidden);const button=$('#titlesToggle');button.textContent=state.titlesHidden?'显示标题栏':'隐藏标题栏';button.title=state.titlesHidden?'显示所有直播间标题栏':'隐藏所有直播间标题栏';button.setAttribute('aria-pressed',String(state.titlesHidden))}
function toggleTitles(){state.titlesHidden=!state.titlesHidden;syncTitles()}
function syncAddPanel(){const button=$('#addToggle');$('#add-form').hidden=!state.addPanelOpen;button.setAttribute('aria-expanded',String(state.addPanelOpen));button.title=state.addPanelOpen?'收起添加区域':'展开添加区域';button.setAttribute('aria-label',button.title)}
function toggleAddPanel(){const focusInside=$('#add-form').contains(document.activeElement);state.addPanelOpen=!state.addPanelOpen;syncAddPanel();if(state.addPanelOpen)$('#roomInput').focus();else if(focusInside)$('#addToggle').focus()}
function toggleMixer(force){state.mixerOpen=force===undefined?!state.mixerOpen:Boolean(force);if(state.mixerOpen){state.historyOpen=false;document.body.classList.remove('history-open');$('#historyPanel').hidden=true;$('#historyToggle').setAttribute('aria-expanded','false')}document.body.classList.toggle('mixer-open',state.mixerOpen);$('#mixerPanel').hidden=!state.mixerOpen;$('#mixerToggle').setAttribute('aria-expanded',String(state.mixerOpen));if(state.mixerOpen)syncMixer()}
function toggleHistory(force){state.historyOpen=force===undefined?!state.historyOpen:Boolean(force);if(state.historyOpen){state.mixerOpen=false;document.body.classList.remove('mixer-open');$('#mixerPanel').hidden=true;$('#mixerToggle').setAttribute('aria-expanded','false')}renderHistory()}
function setMasterVolume(value){state.masterVolume=Math.max(0,Math.min(1,(Number(value)||0)/100));if(state.masterVolume>0)state.masterMuted=false;state.tiles.forEach(applyAudio);saveAudio();syncMixer()}
function toggleMasterMute(){state.masterMuted=!state.masterMuted;state.tiles.forEach(applyAudio);saveAudio();syncMixer()}
function renderMixer(){const list=$('#mixerList');if(!list)return;list.replaceChildren();state.tiles.forEach(s=>{const row=document.createElement('div');row.className='mixer-row';row.dataset.roomKey=s.key;const head=document.createElement('div');head.className='mixer-row-head';const identity=document.createElement('div');identity.className='mixer-identity';const index=document.createElement('span');index.className='mixer-index';index.textContent=String(s.index+1).padStart(2,'0');const title=document.createElement('strong');title.textContent=s.anchorName.textContent==='正在获取主播…'?`${PLATFORM_LABELS[s.platform]} · 房间 ${s.room}`:s.anchorName.textContent;title.title=title.textContent;const status=document.createElement('span');status.className='mixer-status';status.textContent=s.status.textContent;identity.append(index,title,status);const mute=document.createElement('button');mute.type='button';mute.className='mixer-mute';mute.textContent=s.muted?'开声':'静音';mute.onclick=()=>toggleRoomMute(s);head.append(identity,mute);const controls=document.createElement('div');controls.className='mixer-row-controls';const range=document.createElement('input');range.className='mixer-range';range.type='range';range.min='0';range.max='100';range.step='1';range.value=String(Math.round(s.volume*100));range.setAttribute('aria-label',`音量 ${title.textContent}`);const number=document.createElement('input');number.className='mixer-number';number.type='number';number.min='0';number.max='100';number.step='1';number.value=String(Math.round(s.volume*100));number.setAttribute('aria-label',`音量百分比 ${title.textContent}`);const applyValue=value=>setRoomVolume(s,value);range.oninput=e=>applyValue(e.target.value);number.onchange=e=>applyValue(e.target.value);number.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();number.blur()}};controls.append(range,number);row.append(head,controls);list.append(row)});syncMixer()}
function cancelResolve(s){s.request?.abort();s.request=null}
function disposeTile(s){s.disposed=true;cancelResolve(s);stopTile(s);releaseAudioGain(s)}
function stopTile(s){s.playbackError=false;clearTimeout(s.controlsTimer);s.streamAudio?.destroy();s.streamAudio=null;try{s.engine?.destroy()}catch{}s.engine=null;s.video.pause();s.video.removeAttribute('src');s.video.load();s.lastTime=0;s.frames=0;s.consecutive=0}
function setupResize(s){
  let start=null;const handle=s.resizeHandle;
  handle.addEventListener('pointerdown',event=>{event.preventDefault();start={x:event.clientX,width:s.tile.getBoundingClientRect().width};s.customWidth=true;s.tile.classList.add('resizing');document.body.classList.add('dragging');handle.setPointerCapture?.(event.pointerId);});
  handle.addEventListener('pointermove',event=>{if(!start)return;s.width=start.width+(event.clientX-start.x);applyWidth(s,true)});
  const finish=event=>{if(!start)return;start=null;s.tile.classList.remove('resizing');document.body.classList.remove('dragging');handle.releasePointerCapture?.(event.pointerId);state.sizes[s.key]=s.width;saveSizes();toast(`窗口大小 ${s.width}px`);setTimeout(()=>{s.sizeLabel.hidden=true},900)};
  handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);
}
function syncPlaybackButton(s){
  const paused=s.video.paused;
  const label=paused?'播放':'暂停';
  s.pauseButton.innerHTML=paused?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3"/></svg>';
  s.pauseButton.title=label;s.pauseButton.setAttribute('aria-label',label);
  s.tile.classList.toggle('is-paused',paused);
}
function togglePlayback(s){
  resumeMixerAudio();
  if(s.video.paused){s.video.play().then(()=>setStatus(s,'等待画面')).catch(()=>toast('暂时无法播放，请尝试重连'))}
  else{s.video.pause();setStatus(s,'已暂停')}
}
function setupFloatingControls(s){
  const wrap=s.tile.querySelector('.video-wrap'),controls=s.tile.querySelector('.controls');
  const pinned=()=>s.video.paused||wrap.matches(':focus-visible')||controls.querySelector(':focus-visible,select:focus')||(matchMedia('(hover:hover)').matches&&controls.matches(':hover'));
  const hide=()=>{clearTimeout(s.controlsTimer);if(!pinned())s.tile.classList.remove('controls-visible')};
  const show=()=>{clearTimeout(s.controlsTimer);s.tile.classList.add('controls-visible');s.controlsTimer=setTimeout(hide,2200)};
  wrap.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')show()});
  wrap.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')show()});
  wrap.addEventListener('pointerleave',event=>{if(event.pointerType!=='touch')hide()});
  wrap.addEventListener('focusin',show);wrap.addEventListener('focusout',show);
  controls.addEventListener('pointerenter',()=>clearTimeout(s.controlsTimer));controls.addEventListener('pointerleave',show);
  controls.addEventListener('pointermove',()=>clearTimeout(s.controlsTimer));
  s.video.addEventListener('play',()=>{syncPlaybackButton(s);show()});
  s.video.addEventListener('pause',()=>{syncPlaybackButton(s);show()});
  s.video.addEventListener('pointerdown',event=>{if(event.pointerType==='touch')s.touchControlsVisible=s.tile.classList.contains('controls-visible')});
  s.video.addEventListener('click',event=>{if(event.pointerType==='touch'){if(s.touchControlsVisible)hide();else show()}else{togglePlayback(s);show()}});
  wrap.addEventListener('keydown',event=>{
    if(event.target!==wrap&&event.target!==s.video)return;
    if(event.code==='Space'){event.preventDefault();togglePlayback(s);show()}
  });
  s.showControls=show;syncPlaybackButton(s);show();
}
function createTile(key,index){const ref=refParts(key);
  const tile=document.createElement('article');tile.className='tile';tile.innerHTML=`<div class="tilebar"><span class="tile-index">0${index+1}</span><span class="platform">${PLATFORM_LABELS[ref.platform]}</span><a class="anchor-profile" target="_blank" rel="noopener" aria-label="打开主播原直播间"><span class="avatar-fallback" aria-hidden="true">播</span><img class="anchor-avatar" alt="" referrerpolicy="no-referrer" hidden></a><div class="room-identity"><a class="anchor-name" target="_blank" rel="noopener">正在获取主播…</a><span class="room-name">公开直播间</span></div><span class="status">解析中</span><button class="refresh icon-control" type="button" title="重新连接" aria-label="重新连接"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5"/></svg></button><button class="close" title="移除这个窗口" aria-label="移除这个窗口">×</button></div><div class="video-wrap" tabindex="0" aria-label="直播画面，空格播放或暂停"><video playsinline muted></video><div class="video-overlay"><span class="loader"></span><span class="tile-error" hidden></span></div><div class="controls" role="group" aria-label="播放器操作"><button class="primary-control pause icon-control" type="button" aria-label="播放"></button><button class="mute icon-control" type="button" aria-label="开启声音"></button><span class="control-spacer"></span><select class="quality-select" aria-label="清晰度"><option>等待解析</option></select><a class="interaction-link" target="_blank" rel="noopener" title="在新标签页打开原直播间">原站互动 ↗</a><button class="fullscreen icon-control" type="button" title="全屏" aria-label="全屏"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg></button></div></div><span class="size-label" hidden></span><span class="resize-handle" role="button" tabindex="0" aria-label="调整窗口大小"></span>`;
  $('#grid').append(tile);
  const remembered=state.audio.rooms?.[key]||{};
  const s={key,room:ref.room,platform:ref.platform,index,tile,video:tile.querySelector('video'),name:tile.querySelector('.room-name'),anchorName:tile.querySelector('.anchor-name'),avatar:tile.querySelector('.anchor-avatar'),avatarFallback:tile.querySelector('.avatar-fallback'),status:tile.querySelector('.status'),loader:tile.querySelector('.loader'),errorEl:tile.querySelector('.tile-error'),quality:tile.querySelector('.quality-select'),pauseButton:tile.querySelector('.pause'),muteButton:tile.querySelector('.mute'),resizeHandle:tile.querySelector('.resize-handle'),sizeLabel:tile.querySelector('.size-label'),width:state.sizes[key]||widthFor({customWidth:false}),customWidth:Boolean(state.sizes[key]),volume:Number.isFinite(remembered.volume)?Math.max(0,Math.min(1,remembered.volume)):.65,muted:remembered.muted!==false,streams:[],selected:null,engine:null,lastTime:0,frames:0,consecutive:0};
  applyWidth(s);setupResize(s);applyAudio(s);setupFloatingControls(s);
  const original={douyu:`https://www.douyu.com/${ref.room}`,douyin:`https://live.douyin.com/${ref.room}`,huya:`https://www.huya.com/${ref.room}`,kuaishou:`https://live.kuaishou.com/u/${ref.room}`}[ref.platform];tile.querySelector('.interaction-link').href=original;s.anchorName.href=original;tile.querySelector('.anchor-profile').href=original;tile.querySelector('.platform').title=`${PLATFORM_LABELS[ref.platform]} · 房间 ${ref.room}`;s.name.textContent=`房间 ${ref.room}`;
  tile.querySelector('.close').onclick=()=>removeTile(s);
  tile.querySelector('.pause').onclick=()=>{togglePlayback(s);s.showControls()};
  tile.querySelector('.mute').onclick=()=>toggleRoomMute(s);
  s.quality.onchange=()=>{const next=s.streams.find(x=>x.id===s.quality.value);if(next)loadStream(s,next)};
  tile.querySelector('.refresh').onclick=()=>resolveTile(s,true);
  tile.querySelector('.fullscreen').onclick=()=>{if(document.fullscreenElement===tile)document.exitFullscreen();else tile.requestFullscreen?.()};
  return s;
}
function removeTile(s){disposeTile(s);state.tiles=state.tiles.filter(x=>x!==s);s.tile.remove();state.tiles.forEach((x,i)=>{x.index=i;x.tile.querySelector('.tile-index').textContent=`0${i+1}`});saveAudio();updateDesk();toast('已移除')}
function populateQuality(s){s.quality.replaceChildren(...s.streams.map(x=>{const o=document.createElement('option');o.value=x.id;o.textContent=labelQuality(x.quality);return o;}))}
function labelQuality(q){return ({SD1:'标清',HD1:'高清',FULL_HD1:'超清',ORIGIN:'原画',sd:'标清',hd:'高清'})[q]||q}
function chooseStream(streams,preferred){return streams.find(x=>x.quality===preferred)||streams.find(x=>x.quality==='SD1')||streams.find(x=>x.quality==='HD1')||streams[0]}
async function resolveTile(s,refresh=false){
  cancelResolve(s);
  const request=new AbortController();s.request=request;
  setStatus(s,'解析中');s.errorEl.hidden=true;s.quality.title='读取公开页…';
  try{
    const response=await fetch(`/api/resolve?platform=${encodeURIComponent(s.platform)}&room=${encodeURIComponent(s.room)}${refresh?'&refresh=1':''}`,{signal:request.signal});
    const value=await response.json();
    if(request.signal.aborted||s.disposed||s.request!==request)return;
    if(!response.ok)throw Error(value.error||'公开页面暂时不可访问');
    renderAnchor(s,value);
    s.streams=(value.streams||[]).filter(x=>x.type==='flv').map((x,i)=>({...x,id:`${s.platform}-${i}`}));
    if(!s.streams.length)throw Error('没有可用播放源');
    populateQuality(s);const chosen=chooseStream(s.streams,s.selected?.quality);
    loadStream(s,chosen);s.quality.title=`${s.streams.length} 档 · ${chosen.host||'CDN'}`;
  }catch(error){
    if(request.signal.aborted||s.disposed||s.request!==request)return;
    stopTile(s);
    if(s.anchorName.textContent==='正在获取主播…')s.anchorName.textContent='主播信息暂不可用';
    s.errorEl.textContent=error.message;s.errorEl.hidden=false;s.quality.title='解析失败';setStatus(s,'暂不可用');
  }finally{if(s.request===request)s.request=null}
}
function loadStream(s,stream){
  stopTile(s);s.audioError='';s.nativeAudioFallback=false;s.selected=stream;s.quality.value=stream.id;s.errorEl.hidden=true;setStatus(s,'连接中');
  const v=s.video;v.muted=true;
  if(!window.mpegts?.getFeatureList().mseLivePlayback)throw Error('浏览器不支持 FLV');
  const engine=mpegts.createPlayer({type:'flv',isLive:true,url:stream.url,cors:true},{enableWorker:true,enableWorkerForMSE:false,enableStashBuffer:false,lazyLoad:false});
  s.engine=engine;
  engine.on(mpegts.Events.ERROR,(_type,detail)=>{
    if(s.engine!==engine||s.disposed)return;
    s.playbackError=true;s.errorEl.textContent=`播放中断：${detail}`;s.errorEl.hidden=false;setStatus(s,'连接中断');
  });
  engine.attachMediaElement(v);
  if(appleMobileAudio){
    s.streamAudio=LiveStreamAudio.attach(engine,v,error=>{s.nativeAudioFallback=true;s.audioError='兼容调音失败，已切回原声（'+(s.streamAudio?.lastError?.name||error?.name||'DecodeError')+' / '+(s.streamAudio?.lastError?.codec||s.streamAudio?.codec||'未知编码')+'）';applyAudio(s);s.showControls?.();toast('此直播暂用原声，请点播放；音量使用 iPad 音量键调整');syncMixer()});
    applyAudio(s);
  }
  engine.load();
  engine.play().then(()=>{
    if(s.engine!==engine||s.disposed)return;
    applyAudio(s);syncPlaybackButton(s);
  }).catch(()=>{
    if(s.engine!==engine||s.disposed)return;
    applyAudio(s);syncPlaybackButton(s);if(!s.playbackError)setStatus(s,'点击播放');
  });
}
function sample(){
  for(const s of state.tiles){
    if(!s.engine||s.request)continue;
    const v=s.video,quality=v.getVideoPlaybackQuality?.();
    const time=v.currentTime||0,frames=quality?.totalVideoFrames||v.webkitDecodedFrameCount||0;
    v.dataset.decodedFrames=String(frames);
    const advancing=!v.paused&&v.readyState>=2&&time>s.lastTime&&frames>s.frames;
    s.consecutive=advancing?s.consecutive+1:0;s.lastTime=time;s.frames=frames;
    if(advancing){s.playbackError=false;s.errorEl.hidden=true;setStatus(s,'播放中','playing')}
    else if(v.ended){setStatus(s,'连接中断');s.quality.title='播放源已结束，请重连';continue}
    else if(!s.playbackError)setStatus(s,v.paused?'已暂停':'正在缓冲');
    syncPlaybackButton(s);
    s.quality.title=`${v.videoWidth||'—'}×${v.videoHeight||'—'} · ${time.toFixed(1)}s · ${s.consecutive>2?'稳定':'缓冲'}`;
  }
}
function start(ids){const unique=[...new Set(ids)];if(!unique.length){toast('请输入有效房间号');return}state.tiles.forEach(disposeTile);state.tiles=[];$('#grid').replaceChildren();unique.forEach((key,index)=>state.tiles.push(createTile(key,index)));updateDesk();remember(unique);unique.forEach(key=>resolveTile(state.tiles.find(s=>s.key===key)));toast(`已添加 ${unique.length} 路`)}
function addRooms(ids){
  const added=[...new Set(ids)].filter(key=>!state.tiles.some(s=>s.key===key));
  if(!added.length){toast('直播间已在当前画面中');return}
  added.forEach(key=>state.tiles.push(createTile(key,state.tiles.length)));
  remember(added);updateDesk();
  added.forEach(key=>resolveTile(state.tiles.find(s=>s.key===key)));toast(`已添加 ${added.length} 路`);
}
function addRoom(){const ids=idsFromInput();if(!ids.length){toast('请粘贴抖音、斗鱼、虎牙或快手的完整直播间链接；纯数字默认按抖音');return}addRooms(ids)}
function clearAll(){
  $('#roomInput').value='';
  toast('已清空输入框');
  $('#roomInput').focus();
}
function removeHistory(key){state.history=state.history.filter(item=>item.key!==key);saveHistory();toast('已删除这条观看历史')}
function renderHistory(){
  const panel=$('#historyPanel'),list=$('#historyList');list.replaceChildren();
  const visible=Boolean(state.history.length&&state.historyOpen);
  panel.hidden=!visible;
  document.body.classList.toggle('history-open',visible);
  $('#historyToggle').setAttribute('aria-expanded',String(visible));
  for(const item of state.history){
    const ref=refParts(item.key),active=state.tiles.some(s=>s.key===item.key);
    const row=document.createElement('div');row.className='history-item';
    const platform=document.createElement('span');platform.className='history-platform';platform.textContent=PLATFORM_LABELS[ref.platform];
    const identity=document.createElement('div');identity.className='history-identity';
    const name=document.createElement('strong');name.className='history-name';name.textContent=item.name||'主播名暂不可用';name.title=name.textContent;
    const room=document.createElement('small');room.textContent=`房间 ${ref.room}`;room.title=room.textContent;
    identity.append(name,room);
    const button=document.createElement('button');button.type='button';button.textContent=active?'已添加':'+ 添加';button.disabled=active;
    button.setAttribute('aria-label',`${active?'已添加':'添加'}${PLATFORM_LABELS[ref.platform]}直播间：${item.name||ref.room}`);
    button.onclick=()=>addRooms([item.key]);
    const remove=document.createElement('button');remove.type='button';remove.className='history-remove';remove.textContent='×';remove.title='删除这条观看历史';remove.setAttribute('aria-label',`删除${PLATFORM_LABELS[ref.platform]}观看历史：${item.name||ref.room}`);remove.onclick=()=>removeHistory(item.key);
    row.append(platform,identity,button,remove);list.append(row);
  }
}
function syncFullscreenButton(){state.tiles.forEach(s=>{const button=s.tile.querySelector('.fullscreen'),active=document.fullscreenElement===s.tile;button.title=active?'退出全屏':'全屏';button.setAttribute('aria-label',button.title);button.classList.toggle('is-fullscreen',active);s.showControls?.()});const button=$('#fullscreenAll');if(!button)return;const active=Boolean(document.fullscreenElement);button.textContent=active?'退出全屏':'全屏';button.setAttribute('aria-label',active?'退出全屏':'进入全屏')}
$('#titlesToggle').onclick=toggleTitles;syncTitles();
$('#addToggle').onclick=toggleAddPanel;syncAddPanel();
$('#add-form').onsubmit=e=>{e.preventDefault();addRoom()};$('#clearAll').onclick=clearAll;$('#mixerToggle').onclick=()=>toggleMixer();$('#mixerClose').onclick=()=>toggleMixer(false);$('#master-range').oninput=e=>setMasterVolume(e.target.value);$('#master-number').onchange=e=>setMasterVolume(e.target.value);$('#master-mute').onclick=toggleMasterMute;$('#historyToggle').onclick=()=>{if(!state.history.length){toast('还没有观看历史，添加直播间后会保存在这里');return}toggleHistory()};$('#historyClose').onclick=()=>toggleHistory(false);$('#fullscreenAll').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.()};document.addEventListener('fullscreenchange',syncFullscreenButton);syncFullscreenButton();$('#clearHistory').onclick=()=>{state.history=[];saveHistory();toast('已清除全部观看历史')};
$('#master-number').addEventListener('input',e=>setMasterVolume(e.target.value));$('#mixerList').addEventListener('input',e=>{if(!e.target.classList.contains('mixer-number'))return;const row=e.target.closest('.mixer-row'),room=state.tiles.find(s=>s.key===row?.dataset.roomKey);if(room)setRoomVolume(room,e.target.value)});
new ResizeObserver(()=>document.documentElement.style.setProperty('--header-height',`${Math.ceil($('header').getBoundingClientRect().height)}px`)).observe($('header'));new ResizeObserver(()=>document.documentElement.style.setProperty('--footer-height',`${Math.ceil($('footer').getBoundingClientRect().height)}px`)).observe($('footer'));
new ResizeObserver(fitTiles).observe($('#grid'));setInterval(sample,1000);renderHistory();renderMixer();const query=new URLSearchParams(location.search).get('rooms');if(query){const ids=query.split(',').map(roomRef).filter(Boolean);$('#roomInput').value=ids.join(',');if(ids.length)start(ids)}
document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;if(state.mixerOpen){toggleMixer(false);event.stopPropagation()}else if(state.historyOpen){toggleHistory(false);event.stopPropagation()}});
