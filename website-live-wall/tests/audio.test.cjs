const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

// Reproduce iPad's read-only media volume without a platform/user-agent mock.
function setup({fixedVolume=true,webAudio=true,legacy=false,ignoresVolume=fixedVolume,navigator={}}={}){
  const listeners={},elements=new Map(),contexts=[];
  function element(tag='div'){
    let volume=1;
    return {
      get volume(){return fixedVolume?1:volume},set volume(value){volume=value},
      muted:true,paused:true,textContent:'',value:'',dataset:{},style:{setProperty(){}},
      classList:{toggle(){},add(){},remove(){}},
      setAttribute(){},removeAttribute(){},replaceChildren(){},
      addEventListener(){},querySelector(){return null},
      pause(){this.paused=true},load(){},
    };
  }
  const document={hidden:false,body:element(),documentElement:element(),
    createElement:element,
    querySelector(selector){if(!elements.has(selector))elements.set(selector,element());return elements.get(selector)},
    addEventListener(event,fn){(listeners[event]??=[]).push(fn)},
  };
  class AudioContext{
    constructor(){this.state='suspended';this.destination={};this.sources=[];this.resumes=0;contexts.push(this)}
    createGain(){return {gain:{value:1},connect(){},disconnect(){this.disconnected=true}}}
    createMediaElementSource(video){
      assert.ok(!this.sources.some(source=>source.video===video),'a video can only have one source');
      const source={video,connect(gain){this.gain=gain},disconnect(){this.disconnected=true}};
      this.sources.push(source);return source;
    }
    resume(){this.resumes++;this.state='running';return Promise.resolve()}
  }
  const window=webAudio?{[legacy?'webkitAudioContext':'AudioContext']:AudioContext}:{};
  const context=vm.createContext({window,document,navigator,localStorage:{getItem(){return null},setItem(){}},
    ResizeObserver:class{observe(){}},CSS:{escape:String},URLSearchParams,location:{search:''},
    setInterval(){},setTimeout(){},clearTimeout(){},console});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../app.js'),'utf8'),context);
  const run=code=>vm.runInContext(code,context);
  const room=()=>({video:element('video'),muteButton:element('button'),tile:element(),volume:.65,muted:false});
  context.a=room();context.b=room();
  run('state.tiles=[a,b];state.masterMuted=false');
  // Measure the resulting signal amplitude, including the native volume and mute.
  const output=s=>run('appleMobileAudio')&&s.audioGain&&!s.nativeAudioFallback?s.audioGain.gain.value:s.video.muted?0:(ignoresVolume?1:s.video.volume)*(s.nativeAudioFallback?1:s.audioGain?.gain.value??1);
  return {run,context,contexts,listeners,output};
}

test('iPad sliders produce different signal levels and multiply room/master volume',()=>{
  const h=setup();
  h.run('setRoomVolume(a,20)');assert.equal(h.output(h.context.a),.2);
  h.run('setRoomVolume(a,80)');assert.equal(h.output(h.context.a),.8);
  h.run('setMasterVolume(50)');assert.equal(h.output(h.context.a),.4);
  assert.equal(h.output(h.context.b),.325,'other room retains its own level');
  assert.equal(h.contexts.length,1,'rooms share one AudioContext');
  assert.equal(h.contexts[0].sources.length,2,'one source per video');
});

for(const device of [
  {name:'iPad desktop mode',userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',platform:'MacIntel',maxTouchPoints:5},
  {name:'iPad mobile mode',userAgent:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15',platform:'iPad',maxTouchPoints:5},
  {name:'iPhone',userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',platform:'iPhone',maxTouchPoints:5},
])test(`${device.name}: a writable volume property does not prove audible volume control`,()=>{
  // Safari can echo the assigned value while the hardware output stays at unity.
  const h=setup({fixedVolume:false,ignoresVolume:true,navigator:device});
  h.run('setRoomVolume(a,20)');assert.equal(h.output(h.context.a),.2);
  h.run('setRoomVolume(a,80)');assert.equal(h.output(h.context.a),.8);
  h.run('setMasterVolume(50)');assert.equal(h.output(h.context.a),.4);
  assert.equal(h.contexts.length,1);
  assert.equal(h.context.a.video.muted,true,'Safari native MSE output must always remain silent');
  assert.equal(h.contexts[0].sources.length,0,'Safari must not rely on MediaElementAudioSourceNode');
});

test('zero, room mute and master mute silence and restore independent levels',()=>{
  const h=setup();
  h.run('setRoomVolume(a,80);setMasterVolume(50);toggleRoomMute(a)');
  assert.equal(h.output(h.context.a),0);assert.equal(h.output(h.context.b),.325);
  h.run('toggleRoomMute(a)');assert.equal(h.output(h.context.a),.4);
  h.run('toggleMasterMute()');assert.equal(h.output(h.context.a),0);assert.equal(h.output(h.context.b),0);
  h.run('toggleMasterMute();setMasterVolume(0)');assert.equal(h.output(h.context.a),0);
  h.run('setMasterVolume(50);setRoomVolume(a,0)');assert.equal(h.output(h.context.a),0);
  h.run('setRoomVolume(a,20)');assert.equal(h.output(h.context.a),.1);
});

test('desktop media volume keeps working without Web Audio or double attenuation',()=>{
  const h=setup({fixedVolume:false});
  h.run('setRoomVolume(a,80);setMasterVolume(50)');
  assert.equal(h.output(h.context.a),.4);assert.equal(h.contexts.length,0);
  h.run('setRoomVolume(a,0)');assert.equal(h.output(h.context.a),0);
});

test('muted startup creates no audio context; legacy Safari can unlock on first change',()=>{
  const h=setup({legacy:true});
  h.run('state.masterMuted=true;applyAudio(a)');assert.equal(h.contexts.length,0);
  h.run('setRoomVolume(a,25)');assert.equal(h.output(h.context.a),.25);
  assert.equal(h.contexts[0].state,'running');
});

test('touch and foreground recovery resume a suspended or interrupted context',()=>{
  const h=setup();h.run('applyAudio(a)');
  for(const event of ['pointerdown','touchend','keydown','visibilitychange']){
    h.contexts[0].state='interrupted';
    h.listeners[event].forEach(fn=>fn({key:'a'}));
    assert.equal(h.contexts[0].state,'running',event);
  }
});

test('reconnect retains the source; removal disconnects only the removed room',()=>{
  const h=setup();h.run('applyAudio(a);applyAudio(b)');
  const source=h.context.a.audioSource,gain=h.context.a.audioGain;
  h.run('stopTile(a);applyAudio(a)');
  assert.equal(h.context.a.audioSource,source);assert.equal(h.context.a.audioGain,gain);
  assert.equal(h.contexts[0].sources.length,2);
  h.run('disposeTile(a);applyAudio(a)');
  assert.ok(source.disconnected);assert.ok(gain.disconnected);
  assert.equal(h.context.a.audioGain,null);assert.equal(h.output(h.context.b),.65);
  assert.equal(h.contexts[0].state,'running');
});

test('zero remains silent if Web Audio is unavailable and media volume is ignored',()=>{
  const h=setup({webAudio:false});
  h.run('setRoomVolume(a,0)');assert.equal(h.output(h.context.a),0);
  h.run('setRoomVolume(a,80);setMasterVolume(0)');assert.equal(h.output(h.context.a),0);
});

test('Safari decode failure restores native audio while PCM, zero and mute stay controlled',()=>{
  const h=setup({fixedVolume:false,ignoresVolume:true,navigator:{userAgent:'iPad'}});
  h.run('setRoomVolume(a,80);a.streamAudio={activate(){},setEnabled(value){this.enabled=value}};a.nativeAudioFallback=true;applyAudio(a)');
  assert.equal(h.context.a.video.muted,false);assert.equal(h.context.a.audioGain.gain.value,0);
  assert.equal(h.context.a.streamAudio.enabled,false);assert.equal(h.output(h.context.a),1);
  h.run('setRoomVolume(a,0)');assert.equal(h.output(h.context.a),0);
  h.run('setRoomVolume(a,100);toggleRoomMute(a)');assert.equal(h.output(h.context.a),0);
});
