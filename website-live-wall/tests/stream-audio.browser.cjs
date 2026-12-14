const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'),fixture=process.argv[2];
(async()=>{
 let origin;const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi,(all,attrs)=>/src="\/(vendor\/mpegts.min.js|stream-audio.js|app.js)/.test(attrs)?all:'');
 const flv=fs.readFileSync(fixture);
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,origin);
  if(url.pathname==='/api/resolve'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({title:'FLV PCM integration',streams:[{type:'flv',url:origin+'/tone.flv',quality:'SD1'}]}));return}
  if(url.pathname==='/tone.flv'){res.writeHead(200,{'Content-Type':'video/x-flv','Content-Length':flv.length});let at=0;const timer=setInterval(()=>{res.write(flv.subarray(at,at+16384));at+=16384;if(at>=flv.length){clearInterval(timer);res.end()}},150);res.on('close',()=>clearInterval(timer));return}
  if(url.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return}
  const file=path.join(root,url.pathname.slice(1));if(fs.existsSync(file)&&fs.statSync(file).isFile()){res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/plain');res.end(fs.readFileSync(file))}else{res.writeHead(404);res.end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--autoplay-policy=no-user-gesture-required','--mute-audio','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 let page;
 try{
  const context=await browser.newContext({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.7 Safari/605.1.15'});
  await context.addInitScript(()=>{Object.defineProperty(navigator,'platform',{get:()=> 'MacIntel'});Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5});});
  page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await page.evaluate(()=>start(['douyin:12345']));
  await page.waitForFunction(()=>state.tiles[0]?.video.readyState>=2);
  await page.evaluate(()=>{setRoomVolume(state.tiles[0],100);window.audioAnalyser=mixerAudioContext.createAnalyser();audioAnalyser.fftSize=4096;state.tiles[0].audioGain.connect(audioAnalyser)});
  await page.waitForFunction(()=>{const data=new Float32Array(audioAnalyser.fftSize);audioAnalyser.getFloatTimeDomainData(data);return data.some(n=>Math.abs(n)>.03)});
  const measure=async volume=>{await page.evaluate(value=>setRoomVolume(state.tiles[0],value),volume);const before=await page.evaluate(()=>mixerAudioContext.currentTime);await page.waitForFunction(t=>mixerAudioContext.currentTime>t+.25,before);return page.evaluate(()=>{const data=new Float32Array(audioAnalyser.fftSize);audioAnalyser.getFloatTimeDomainData(data);return {rms:Math.sqrt(data.reduce((sum,n)=>sum+n*n,0)/data.length),nativeMuted:state.tiles[0].video.muted,videoTime:state.tiles[0].video.currentTime}})};
  const high=await measure(100),low=await measure(1),zero=await measure(0);
  assert.ok(high.rms>.03);assert.ok(low.rms/high.rms>.008&&low.rms/high.rms<.012);assert.ok(zero.rms<.00001);assert.ok(high.nativeMuted&&low.nativeMuted&&zero.nativeMuted);assert.deepEqual(errors,[]);
  await page.evaluate(()=>{setRoomVolume(state.tiles[0],100);state.tiles[0].video.pause()});await page.waitForTimeout(350);
  const paused=await page.evaluate(()=>({sources:state.tiles[0].streamAudio.sources.size,paused:state.tiles[0].video.paused}));assert.ok(paused.paused);assert.equal(paused.sources,0);
  await page.evaluate(()=>state.tiles[0].video.play());
  await page.waitForFunction(()=>state.tiles[0].streamAudio.sources.size>0);
  const resumed=await measure(100);assert.ok(resumed.rms>.03);
  await page.evaluate(()=>{window.oldStreamAudio=state.tiles[0].streamAudio;loadStream(state.tiles[0],state.tiles[0].selected)});
  await page.waitForFunction(()=>state.tiles[0].streamAudio.sources.size>0);
  const reconnected=await measure(100);assert.ok(reconnected.rms>.03);assert.ok(reconnected.nativeMuted);
  assert.equal(await page.evaluate(()=>oldStreamAudio.disposed&&oldStreamAudio.sources.size===0),true);
  await page.evaluate(()=>setMasterVolume(1));
  const masterLow=await measure(100);assert.ok(masterLow.rms/reconnected.rms>.008&&masterLow.rms/reconnected.rms<.012);
  const removed=await page.evaluate(()=>{const audio=state.tiles[0].streamAudio;removeTile(state.tiles[0]);return {rooms:state.tiles.length,disposed:audio.disposed,sources:audio.sources.size,entries:audio.entries.length}});
  assert.deepEqual(removed,{rooms:0,disposed:true,sources:0,entries:0});assert.deepEqual(errors,[]);
  console.log(JSON.stringify({browser:'Chromium with iPad identity',realFLV:true,realMpegts:true,independentPCM:true,high,low,zero,ratio:low.rms/high.rms,paused,resumed,reconnected,masterLow,removed,errors}));
 }catch(error){
  if(page){try{const detail=await page.evaluate(()=>{const s=state.tiles[0];return {context:mixerAudioContext?.state,clock:mixerAudioContext?.currentTime,status:s?.status.textContent,error:s?.errorEl.textContent,audioError:s?.audioError,video:s&&{time:s.video.currentTime,paused:s.video.paused,muted:s.video.muted,ready:s.video.readyState},gain:s?.audioGain?.gain.value,audio:s?.streamAudio&&{enabled:s.streamAudio.enabled,failed:s.streamAudio.failed,failures:s.streamAudio.failures,hasContext:!!s.streamAudio.context,sources:s.streamAudio.sources.size,entries:s.streamAudio.entries.map(e=>({start:e.start,end:e.end,buffer:e.buffer?.duration,failed:e.failed,scheduled:e.scheduled}))}}});console.log(JSON.stringify(detail))}catch{}}
  throw error;
 }
 finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);process.exitCode=1});
