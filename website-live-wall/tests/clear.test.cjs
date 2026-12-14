const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function setup(){
  const elements=new Map(),saved=new Map();
  function element(){return {
    value:'',textContent:'',volume:1,muted:true,children:[],style:{setProperty(){}},
    classList:{toggle(){},add(){},remove(){}},
    setAttribute(){},removeAttribute(){},addEventListener(){},
    replaceChildren(...children){this.children=children},
    append(...children){this.children.push(...children)},
    querySelector(){return null},focus(){this.focused=true},
    pause(){this.paused=true},load(){this.loaded=true},
  }}
  const document={body:element(),documentElement:element(),createElement:element,
    querySelector(selector){if(!elements.has(selector))elements.set(selector,element());return elements.get(selector)},
    addEventListener(){},
  };
  document.querySelector('#roomCount').textContent='0 路';
  const context=vm.createContext({document,window:{},navigator:{},
    localStorage:{getItem(key){return saved.get(key)??null},setItem(key,value){saved.set(key,value)}},
    URL,URLSearchParams,location:{search:''},ResizeObserver:class{observe(){}},
    setInterval(){},setTimeout(){},clearTimeout(){},console,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../app.js'),'utf8'),context);
  return {context,document,element,run:code=>vm.runInContext(code,context)};
}

test('clear button empties pasted input even when no streams have been added',()=>{
  const h=setup();
  h.document.querySelector('#roomInput').value='https://www.douyin.com/follow/live/705555843294?anchor_id=2573280428165104';
  h.document.querySelector('#clearAll').onclick();
  assert.equal(h.document.querySelector('#roomInput').value,'');
  assert.equal(h.run('state.tiles.length'),0);
  assert.equal(h.document.querySelector('#roomCount').textContent,'0 路');
});

test('clear preserves players, pending requests, mixer and viewing history',()=>{
  const h=setup();
  const calls=[];
  h.context.rooms=[0,1].map(i=>({key:`douyin:${12345+i}`,video:h.element(),
    request:{abort(){calls.push(`abort${i}`)}},engine:{destroy(){calls.push(`engine${i}`)}},
    streamAudio:{destroy(){calls.push(`audio${i}`)}},audioGain:{disconnect(){calls.push(`gain${i}`)}},
  }));
  h.run("state.tiles=rooms;state.history=[{key:'douyin:12345',name:'主播',at:'2026-12-14'}]");
  h.document.querySelector('#grid').append(...h.context.rooms);
  const mixerRow=h.element();
  h.document.querySelector('#mixerList').append(mixerRow);
  h.document.querySelector('#roomCount').textContent='2 路';
  h.document.querySelector('#roomInput').value='12345 12346';
  h.document.querySelector('#clearAll').onclick();
  assert.equal(h.document.querySelector('#roomInput').value,'');
  assert.equal(h.run('state.tiles'),h.context.rooms);
  assert.deepEqual(h.document.querySelector('#grid').children,h.context.rooms);
  assert.deepEqual(h.document.querySelector('#mixerList').children,[mixerRow]);
  assert.equal(h.document.querySelector('#roomCount').textContent,'2 路');
  assert.equal(h.run('state.history.length'),1);
  for(const room of h.context.rooms){assert.equal(room.disposed,undefined);assert.equal(room.video.paused,undefined);assert.equal(room.video.loaded,undefined)}
  assert.deepEqual(calls,[]);
  assert.equal(h.document.querySelector('#roomInput').focused,true);
  assert.doesNotThrow(()=>h.document.querySelector('#clearAll').onclick());
});
