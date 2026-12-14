const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildAudioFile,readBoxes}=require('../audio-file.js');
function words(...values){const b=Buffer.alloc(values.length*4);values.forEach((n,i)=>b.writeUInt32BE(n,i*4));return b}
function box(type,...parts){const b=Buffer.concat([Buffer.alloc(8),...parts]);b.writeUInt32BE(b.length);b.write(type,4);return b}
function fixture({version=0,defaults=false,aacConfig}={}){
  const mvhd=box('mvhd',words(0,0,0,1000,0)),mdhd=box('mdhd',words(0,0,0,48000,0));
  const tkhd=box('tkhd',words(7,0,0,1,0,0)),hdlr=box('hdlr',words(0,0),Buffer.from('soun'));
  const descriptor=(tag,data)=>Buffer.concat([Buffer.from([tag,data.length]),data]);
  const esds=aacConfig?box('esds',words(0),descriptor(3,Buffer.concat([Buffer.from([0,1,0]),descriptor(4,Buffer.concat([Buffer.from([64,21]),Buffer.alloc(11),descriptor(5,Buffer.from(aacConfig))])),descriptor(6,Buffer.from([2]))]))):Buffer.alloc(0);
  const stsd=box('stsd',words(0,1),box('mp4a',Buffer.alloc(28),esds));
  const stbl=box('stbl',stsd,box('stts',words(0,0)),box('stsc',words(0,0)),box('stsz',words(0,0,0)),box('stco',words(0,0)));
  const init=Buffer.concat([box('ftyp',Buffer.from('isom'),words(512),Buffer.from('isommp41')),box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,box('minf',stbl))),box('mvex',box('trex',words(0,1,1,0,0,0))))]);
  const tfdt=box('tfdt',version?words(0x01000000,123,456):words(0,0xffffff));
  const tfhd=defaults?box('tfhd',words(0x18,1,1024,4)):box('tfhd',words(0,1));
  const makeRun=offset=>defaults?box('trun',words(1,2,offset)):box('trun',words(0x301,2,offset,1024,4,1024,3));
  let moof=box('moof',box('mfhd',words(0,42)),box('traf',tfhd,tfdt,makeRun(0)));
  moof=box('moof',box('mfhd',words(0,42)),box('traf',tfhd,tfdt,makeRun(moof.length+8)));
  const payload=defaults?Buffer.from([1,2,3,4,5,6,7,8]):Buffer.from([1,2,3,4,5,6,7]);
  return {init,media:Buffer.concat([moof,box('mdat',payload)]),payload};
}
function find(data,parent,type){return readBoxes(data,parent?.body||0,parent?.end||data.length).find(item=>item.type===type)}
function table(data,type){let p=find(data,null,'moov');for(const name of ['trak','mdia','minf','stbl',type])p=find(data,p,name);return p}

test('AAC fragments become complete MP4 files with real sample tables and durations',()=>{
  for(const version of [0,1]){
    const f=fixture({version}),originalInit=Buffer.from(f.init),originalMedia=Buffer.from(f.media),data=new Uint8Array(buildAudioFile(f.init,f.media)),v=new DataView(data.buffer);
    assert.deepEqual(readBoxes(data).map(b=>b.type),['ftyp','moov','mdat']);
    const moov=find(data,null,'moov');assert.equal(find(data,moov,'mvex'),undefined);
    assert.equal(v.getUint32(table(data,'stsz').body+8),2);
    assert.deepEqual([v.getUint32(table(data,'stsz').body+12),v.getUint32(table(data,'stsz').body+16)],[4,3]);
    assert.equal(v.getUint32(table(data,'stts').body+4),1);assert.equal(v.getUint32(table(data,'stts').body+8),2);assert.equal(v.getUint32(table(data,'stts').body+12),1024);
    const mdat=find(data,null,'mdat');assert.equal(v.getUint32(table(data,'stco').body+8),mdat.body);
    assert.deepEqual([...data.slice(mdat.body,mdat.end)],[...f.payload]);
    const mvhd=find(data,moov,'mvhd');assert.equal(v.getUint32(mvhd.body+16),43);
    let mdia=find(data,find(data,moov,'trak'),'mdia');assert.equal(v.getUint32(find(data,mdia,'mdhd').body+16),2048);
    assert.deepEqual(f.init,originalInit);assert.deepEqual(f.media,originalMedia);
  }
});

test('tfhd default sample duration/size and typed-array offsets are honored',()=>{
  const f=fixture({defaults:true}),larger=Buffer.concat([Buffer.from([99,99]),f.media,Buffer.from([98])]);
  const data=new Uint8Array(buildAudioFile(f.init,larger.subarray(2,-1))),v=new DataView(data.buffer),stsz=table(data,'stsz');
  assert.equal(v.getUint32(stsz.body+12),4);assert.equal(v.getUint32(stsz.body+16),4);
});

test('incomplete or invalid fragments fail before invoking native audio decoding',()=>{
  const f=fixture();
  assert.throws(()=>buildAudioFile(f.init,f.media.subarray(0,-1)),/box size invalid/);
  assert.throws(()=>buildAudioFile(f.init,box('moof',box('traf'))),/missing audio payload/);
  assert.throws(()=>buildAudioFile(f.init,box('mdat',Buffer.from([1]))),/no complete audio samples/);
  assert.throws(()=>readBoxes(new Uint8Array([0,0,0])),/header truncated/);
});

test('MPEG audio with no MP4 header remains a complete independent byte copy',()=>{
  const original=new Uint8Array([255,251,4,2]);const packet=buildAudioFile(new ArrayBuffer(0),original);
  assert.deepEqual([...new Uint8Array(packet)],[...original]);new Uint8Array(packet)[2]=0;assert.equal(original[2],4);
});

test('source AAC-LC is not mislabeled with the MSE HE-AAC compatibility config',()=>{
  const f=fixture({aacConfig:[0x29,0x91,0x88,0]}),original=Buffer.from(f.init);
  const flat=Buffer.from(buildAudioFile(f.init,f.media,{codec:'mp4a.40.2'}));
  assert.ok(flat.includes(Buffer.from([5,2,0x11,0x90])));
  assert.equal(flat.includes(Buffer.from([5,4,0x29,0x91,0x88,0])),false);
  const actualHE=Buffer.from(buildAudioFile(f.init,f.media,{codec:'mp4a.40.5'}));
  assert.ok(actualHE.includes(Buffer.from([5,4,0x29,0x91,0x88,0])),'genuine HE-AAC must retain its codec config');
  assert.deepEqual(f.init,original);
});
