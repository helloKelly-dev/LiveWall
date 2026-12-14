const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const input={value:''};
const context=vm.createContext({URL,$:()=>input});
vm.runInContext(source.slice(source.indexOf('function roomRef('),source.indexOf('function refLabel(')),context);
const roomRef=context.roomRef;

test('Douyin follow links use the room path, independent of anchor and tracking parameters',()=>{
  for(const url of [
    'https://www.douyin.com/follow/live/705555843294?anchor_id=2573280428165104',
    'https://www.douyin.com/follow/live/705555843294/?anchor_id=999999&from=follow#live',
    'douyin.com/follow/live/705555843294',
  ])assert.equal(roomRef(url),'douyin:705555843294');
});

test('existing supported room formats still resolve',()=>{
  for(const [value,expected] of [
    ['705555843294','douyin:705555843294'],
    ['douyin:705555843294','douyin:705555843294'],
    ['https://live.douyin.com/705555843294','douyin:705555843294'],
    ['https://douyin.com/705555843294','douyin:705555843294'],
    ['https://www.douyu.com/12345','douyu:12345'],
    ['https://www.huya.com/example','huya:example'],
    ['https://live.kuaishou.com/u/example','kuaishou:example'],
    ['https://live.kuaishou.cn/u/example','kuaishou:example'],
  ])assert.equal(roomRef(value),expected,value);
});

test('unrelated pages, malformed room paths and untrusted hosts remain rejected',()=>{
  for(const value of [
    'https://www.douyin.com/follow?anchor_id=2573280428165104',
    'https://www.douyin.com/follow/live/abc?anchor_id=2573280428165104',
    'https://www.douyin.com/follow/live/705555843294/extra',
    'https://www.douyin.com.evil.example/follow/live/705555843294',
    'https://user@www.douyin.com/follow/live/705555843294',
    'https://www.douyin.com:8892/follow/live/705555843294',
  ])assert.equal(roomRef(value),'',value);
});

test('mixed input deduplicates follow and standard links for the same room',()=>{
  input.value='https://www.douyin.com/follow/live/705555843294?anchor_id=2573280428165104，https://live.douyin.com/705555843294 https://www.huya.com/example';
  assert.deepEqual(Array.from(context.idsFromInput()),['douyin:705555843294','huya:example']);
});
