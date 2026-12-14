const {test}=require('node:test');
const assert=require('node:assert/strict');
const {StreamAudio,decodePacket}=require('../stream-audio.js');
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function box(type,body){const data=Buffer.alloc(8+body.length);data.writeUInt32BE(data.length);data.write(type,4);Buffer.from(body).copy(data,8);return data}
function setup(t,{decode}={}){
  const listeners=new Map(),nodes=[],errors=[];
  const video={currentTime:4.5,paused:false,seeking:false,readyState:4,playbackRate:1,
    addEventListener(type,fn){listeners.set(type,fn)},removeEventListener(type){listeners.delete(type)},
    emit(type){listeners.get(type)?.({type})}};
  const context={currentTime:10,state:'running',
    decodeAudioData:decode||(()=>Promise.resolve({duration:1,length:48000,numberOfChannels:1})),
    createBufferSource(){const node={playbackRate:{value:1},connect(gain){this.gain=gain},start(...args){this.startArgs=args},stop(){this.stopped=true},disconnect(){this.disconnected=true}};nodes.push(node);return node}};
  const audio=new StreamAudio(video,error=>errors.push(error));t.after(()=>audio.destroy());
  audio.activate(context,{name:'gain'});audio.captureInit({type:'audio',data:new ArrayBuffer(0)});
  const fragment=(start=4,end=5)=>audio.captureMedia({type:'audio',data:new Uint8Array([1,2,3,4]),info:{beginDts:start*1000,endDts:end*1000}});
  return {audio,video,context,nodes,errors,listeners,fragment};
}

test('fragment decode packets rebase both tfdt versions without changing MSE bytes',()=>{
  for(const version of [0,1]){
    const body=Buffer.alloc(version?12:8,127);body[0]=version;
    const media=box('moof',box('traf',box('tfdt',body))),original=Buffer.from(media),init=new Uint8Array([8,7,6]);
    const packet=new Uint8Array(decodePacket(init,media));
    assert.deepEqual([...packet.slice(0,3)],[8,7,6]);
    const at=3+8+8+8+4;
    assert.deepEqual([...packet.slice(at,at+(version?8:4))],Array(version?8:4).fill(0));
    assert.deepEqual(media,original,'native SourceBuffer input must remain untouched');
  }
});

test('late decoded audio starts at the current video offset, through its gain',async t=>{
  const h=setup(t);h.fragment();h.audio.setEnabled(true);await turn();
  assert.equal(h.nodes.length,1);
  const [when,offset,duration]=h.nodes[0].startArgs;
  assert.ok(Math.abs(when-10.025)<.0001);assert.ok(Math.abs(offset-.525)<.0001);assert.ok(Math.abs(duration-.475)<.0001);
  assert.equal(h.nodes[0].gain.name,'gain');
  h.audio.tick();assert.equal(h.nodes.length,1,'a fragment is not scheduled twice');
});

test('waiting stops PCM and never restarts it until the video plays again',async t=>{
  const h=setup(t);h.fragment();h.audio.setEnabled(true);await turn();
  h.video.emit('waiting');assert.equal(h.audio.sources.size,0);assert.ok(h.nodes[0].stopped);
  h.context.currentTime+=1;h.audio.tick();assert.equal(h.nodes.length,1);
  h.video.currentTime=4.7;h.video.emit('playing');assert.equal(h.nodes.length,2);
  assert.ok(h.nodes[1].startArgs[1]>.7);
});

test('mute, resume and live video jumps stop stale scheduled audio',async t=>{
  const h=setup(t);h.fragment();h.audio.setEnabled(true);await turn();
  h.audio.setEnabled(false);assert.equal(h.audio.sources.size,0);assert.ok(h.nodes[0].stopped);
  h.video.currentTime=4.6;h.audio.setEnabled(true);assert.equal(h.nodes.length,2);
  h.video.currentTime=9;h.audio.tick();assert.equal(h.audio.sources.size,0);assert.ok(h.nodes[1].stopped);
});

test('playback-rate changes reschedule PCM using the new video rate',async t=>{
  const h=setup(t);h.fragment();h.audio.setEnabled(true);await turn();
  h.video.playbackRate=2;h.video.emit('ratechange');
  assert.ok(h.nodes[0].stopped);assert.equal(h.nodes[1].playbackRate.value,2);
  assert.ok(Math.abs(h.nodes[1].startArgs[1]-.55)<.0001);
});

test('reconnect/removal discards a decode that finishes after destruction',async t=>{
  let finish;const h=setup(t,{decode:()=>new Promise(resolve=>finish=resolve)});
  h.fragment();h.audio.setEnabled(true);h.audio.destroy();
  finish({duration:1,length:48000,numberOfChannels:1});await turn();
  assert.equal(h.nodes.length,0);assert.equal(h.audio.entries.length,0);assert.equal(h.listeners.size,0);
});

test('bounded fragment retention and decode failure reporting',async t=>{
  const h=setup(t,{decode:()=>Promise.reject(Error('unsupported codec'))});
  for(let i=0;i<200;i++)h.fragment(4+i,5+i);
  assert.equal(h.audio.entries.length,160);
  h.audio.entries=[];
  for(let i=0;i<3;i++)h.fragment(4+i,5+i);
  h.audio.setEnabled(true);await turn();
  assert.equal(h.errors.length,1);assert.equal(h.audio.failed,true);assert.equal(h.audio.sources.size,0);
});

test('per-player adapter forwards video and audio data, then restores original hooks',t=>{
  const h=setup(t),received=[];
  const init=function(segment){received.push(segment)},media=function(segment){received.push(segment)};
  const controller={appendInitSegment:init,appendMediaSegment:media};
  const audio=StreamAudio.attach({_player_engine:{_mse_controller:controller}},h.video);t.after(()=>audio.destroy());
  controller.appendInitSegment({type:'audio',data:new ArrayBuffer(0)});
  controller.appendMediaSegment({type:'video',data:new Uint8Array([1]),info:{beginDts:0,endDts:1000}});
  controller.appendMediaSegment({type:'audio',data:new Uint8Array([2]),info:{beginDts:4000,endDts:5000}});
  assert.equal(received.length,3);assert.equal(audio.entries.length,1);
  audio.destroy();assert.equal(controller.appendInitSegment,init);assert.equal(controller.appendMediaSegment,media);
});
