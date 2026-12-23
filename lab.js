'use strict';
// Control Lab: PyFluff's controls in the browser. Shares send(), rnd() and the connection with index.html.
const el=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e};
const tell=t=>{$('labmsg').textContent=t};
const store={get(k,d){try{return JSON.parse(localStorage.getItem('furby-'+k))??d}catch(e){return d}},set(k,v){try{localStorage.setItem('furby-'+k,JSON.stringify(v))}catch(e){}}};
const ready=()=>{if(transferring){tell('Wait until the upload is finished.');return false}if(!wr){tell('Connect Furby first.');return false}return true};
const guard=fn=>async()=>{if(!ready())return;try{await fn()}catch(e){log(e.message);tell(e.message)}};
// Sends a command and resolves with the first reply that matches.
function ask(bytes,match,ms=5000){
  return new Promise((ok,no)=>{
    const t=setTimeout(()=>{waiters=waiters.filter(w=>w!==hear);no(new Error('Furby did not reply. Try again.'))},ms);
    const hear=v=>{if(!match(v))return false;clearTimeout(t);ok(v);return true};
    waiters.push(hear);send(...bytes);
  });
}
const starts=(...p)=>v=>p.every((b,i)=>v.byteLength>i&&v.getUint8(i)===b);

/* ---- tabs ---- */
const TABS={actions:'Actions',seq:'Sequence',music:'Music',mood:'Mood',device:'Device',sensors:'Sensors',dlc:'DLC',log:'Log'};
function openTab(id){
  for(const k in TABS){$('p-'+k).hidden=k!==id;const b=$('t-'+k);b.setAttribute('aria-selected',String(k===id));if(k===id)b.scrollIntoView({block:'nearest',inline:'nearest'})}
  tell(wr?'':'Furby is not connected.');
}
for(const[k,n]of Object.entries(TABS)){const b=el('button',{id:'t-'+k,textContent:n,onclick:()=>openTab(k)});b.setAttribute('role','tab');b.setAttribute('aria-controls','p-'+k);$('tabs').append(b)}
$('labopen').onclick=()=>{$('lab').showModal();openTab(Object.keys(TABS).find(k=>!$('p-'+k).hidden)||'actions')};
$('labclose').onclick=()=>$('lab').close();

/* ---- actions ---- */
const ALL=Object.entries(window.FURBY_ACTIONS||{}).flatMap(([cat,a])=>a.map(x=>({n:x.slice(0,4),text:x[4],cat})));
// Names above 128 (input 33) make the toy loop or crash, so they are never sent.
const unsafe=n=>n[0]===33&&(n[1]||n[2]||n[3]>128);
function play(n,label){
  if(!ready())return false;
  if(unsafe(n)){tell('Blocked: this number can crash Furby.');return false}
  stopChaos();send(0x13,0,...n);tell('Playing: '+(label||n.join(' / ')));return true;
}
let shown=50;
function draw(){
  const q=$('find').value.trim().toLowerCase(),c=$('cat').value;
  const hit=ALL.filter(a=>(!c||a.cat===c)&&(!q||a.text.toLowerCase().includes(q)||a.cat.toLowerCase().includes(q)||a.n.join(' ').startsWith(q.replace(/[^\d]+/g,' ').trim()||'-')));
  $('count').textContent=hit.length?hit.length+' actions':'Nothing found. Try another word, such as "yawn" or "dance".';
  $('list').replaceChildren(...hit.slice(0,shown).map(a=>{
    const p=el('button',{textContent:'▶',onclick:()=>play(a.n,a.text)}),q=el('button',{textContent:'+',onclick:()=>addSeq(a.n,a.text)});
    p.setAttribute('aria-label','Play '+a.text);q.setAttribute('aria-label','Add to sequence: '+a.text);
    return el('div',{className:'item'},el('div',{},a.text,el('small',{textContent:a.n.join(' / ')+' · '+a.cat})),p,q);
  }));
  $('more').hidden=hit.length<=shown;
}
$('cat').append(el('option',{value:'',textContent:'All categories'}),...Object.keys(window.FURBY_ACTIONS||{}).map(c=>el('option',{value:c,textContent:c})));
$('find').oninput=$('cat').onchange=()=>{shown=50;draw()};
$('more').onclick=()=>{shown+=50;draw()};
function numbers(){
  const n=[...$('nums').children].map(i=>i.value.trim()===''?NaN:Number(i.value));
  if(n.every(x=>Number.isInteger(x)&&x>=0&&x<=255))return n;
  tell('Each number must be from 0 to 255.');return null;
}
$('numplay').onclick=()=>{const n=numbers();if(n)play(n)};
$('numadd').onclick=()=>{const n=numbers();if(n)addSeq(n,'Custom action')};

/* ---- sequence ---- */
let seq=store.get('seq',[]).filter(a=>a&&Array.isArray(a.n)&&a.n.length===4&&!unsafe(a.n)),run=0;
function drawSeq(at=-1){
  store.set('seq',seq);
  $('seqlist').replaceChildren(...(seq.length?seq.map((a,i)=>{
    const b=el('button',{textContent:'✕',onclick:()=>{stopSeq();seq.splice(i,1);drawSeq()}});b.setAttribute('aria-label','Remove '+a.text);
    return el('div',{className:'item'},el('div',{},(i===at?'▶ ':'')+(i+1)+'. '+a.text,el('small',{textContent:a.n.join(' / ')})),b);
  }):[el('p',{textContent:'The sequence is empty.'})]));
}
function addSeq(n,text){if(unsafe(n)){tell('Blocked: this number can crash Furby.');return}stopSeq();seq.push({n,text});drawSeq();tell('Added. The sequence has '+seq.length+(seq.length===1?' action.':' actions.'))}
function stopSeq(){if(!run)return;run=0;$('seqplay').disabled=false;$('seqstop').disabled=true;drawSeq();tell('Sequence stopped.')}
$('seqplay').onclick=async()=>{
  if(!ready()||run)return;if(!seq.length){tell('Add an action first.');return}
  const id=run=Date.now(),gap=Math.min(60,Math.max(.5,Number($('gap').value)||3))*1000,list=[...seq];
  $('seqplay').disabled=true;$('seqstop').disabled=false;
  for(let i=0;i<list.length;i++){
    if(run!==id||!play(list[i].n,list[i].text)){stopSeq();return}
    drawSeq(i);if(i<list.length-1)await wait(gap);
  }
  if(run===id){stopSeq();tell('Sequence finished.')}
};
$('seqstop').onclick=stopSeq;$('seqclear').onclick=()=>{stopSeq();seq=[];drawSeq()};

/* ---- mood ---- */
document.querySelectorAll('[data-mood]').forEach(s=>{
  const out=s.nextElementSibling;s.oninput=()=>{out.value=s.value};
  s.onchange=()=>{if(ready()){send(0x23,1,Number(s.dataset.mood),Number(s.value));tell('Mood set to '+s.value+'.')}};
});
document.querySelectorAll('[data-up]').forEach(b=>b.onclick=()=>{if(ready()){send(0x23,0,Number(b.dataset.up),10);tell('Raised by 10.')}});

/* ---- device ---- */
$('rgbset').onclick=()=>{if(ready()){stopChaos();const c=$('rgb').value;send(0x14,...[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)));tell('Antenna colour set.')}};
$('lcdon').onclick=()=>{if(ready()){send(0xcd,1);tell('Eyes on.')}};
$('lcdoff').onclick=()=>{if(ready()){send(0xcd,0);tell('Eyes off.')}};
$('debug').onclick=()=>{if(ready()){send(0xdb);tell("Look at Furby's eyes.")}};
const A=['Ah','Bee','Dah','Day','Dee','Doo','Kee','Loo','May','Noo','Tay','Toh','Way'],B=['Bay','Boh','Boo','Dah','Doh','Doo','Kah','Koh','Tah','Toh'];
const NAMES=A.flatMap(a=>B.map(b=>a+'-'+b)).filter(n=>n!=='Tay-Tah'); // 129 names, 0 to 128
$('name').append(...NAMES.map((n,i)=>el('option',{value:i,textContent:n})));
$('nameset').onclick=()=>{
  const i=Number($('name').value);if(!ready()||!(i>=0&&i<=128))return;
  stopChaos();send(0x21,i);send(0x13,0,0x21,0,0,i);tell('Name set to '+NAMES[i]+'.');
  if(dev)remember({name:NAMES[i]});
};
const INFO={manufacturer_name_string:'Manufacturer',model_number_string:'Model',hardware_revision_string:'Hardware',firmware_revision_string:'Firmware',software_revision_string:'Software'};
$('info').onclick=guard(async()=>{
  tell('Reading…');const rows=[];
  let d=null;try{d=await dev.gatt.getPrimaryService('device_information')}catch(e){log('Info: '+e.message)}
  for(const[k,n]of Object.entries(INFO)){
    let v='not available';
    if(d)try{await queue;const c=await d.getCharacteristic(k);v=new TextDecoder().decode(await c.readValue()).replace(/\0/g,'').trim()||'empty'}catch(e){log(n+': '+e.message)}
    rows.push([n,v]);if(n==='Firmware'&&v!=='not available')remember({firmware:v});
  }
  try{rows.push(['Main chip firmware',String((await ask([0xfe],starts(0xfe))).getUint8(1))])}catch(e){rows.push(['Main chip firmware','no reply'])}
  rows.push(['Serial number','hidden by the browser']);
  $('infolist').replaceChildren(...rows.flatMap(([a,b])=>[el('dt',{textContent:a}),el('dd',{textContent:b})]));tell('');
});
/* known Furbies: browsers hide the MAC address, so the list uses the browser's own device id */
let known=store.get('known',{});
function remember(extra={}){if(!dev||!dev.id)return;known[dev.id]={...known[dev.id],device:dev.name||'Furby',seen:Date.now(),...extra};store.set('known',known);drawKnown()}
async function reconnect(id){
  if(dev&&dev.gatt.connected){tell('Disconnect the current Furby first.');return}
  let d=dev&&dev.id===id?dev:null;
  if(!d&&navigator.bluetooth&&navigator.bluetooth.getDevices)d=(await navigator.bluetooth.getDevices()).find(x=>x.id===id);
  if(d)connect({device:d});else{tell('Pick it in the list to connect again.');connect()}
}
function drawKnown(){
  const l=Object.entries(known);
  $('known').replaceChildren(...(l.length?l.map(([id,k])=>{
    const x=el('button',{textContent:'✕',onclick:()=>{delete known[id];store.set('known',known);drawKnown()}});x.setAttribute('aria-label','Remove from list');
    return el('div',{className:'item'},el('div',{},k.name||k.device,el('small',{textContent:'Last seen '+new Date(k.seen).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})+(k.firmware?' · firmware '+k.firmware:'')})),el('button',{textContent:'Connect',onclick:()=>reconnect(id)}),x);
  }):[el('p',{textContent:'No Furbies yet. They appear here after you connect.'})]));
}
$('knownclear').onclick=()=>{known={};store.set('known',known);drawKnown()};
$('connall').onclick=()=>{if(dev&&dev.gatt.connected)tell('Disconnect the current Furby first.');else connect({all:true})};
$('quiet').checked=store.get('quiet',false);$('quiet').onchange=()=>store.set('quiet',$('quiet').checked);
window.onFurby=()=>{remember();tell('Furby is online.')};
window.onFurbyLost=()=>{stopSeq();waiters=[];if(failTransfer)failTransfer(new Error('Furby disconnected during the upload.'))};

/* ---- sensors ---- */
window.showSensors=v=>{
  const a=v.getUint8(1),b=v.getUint8(2),o=v.getUint8(4),yes=x=>x?'touched':'-';
  const ant=(b&0xc0)===0xc0?'pressed':b&0x40?'forward':b&0x80?'back':a&2?'left':a&1?'right':'centre';
  const pos=o&1?'upright':o&2?'upside down':o&4?'on its right side':o&8?'on its left side':o&0x20?'leaning back':o&0x40?'tilted right':o&0x80?'tilted left':'moving';
  const rows={Antenna:ant,Position:pos,'Back of head':yes(b&1),Belly:yes(b&2),'Right side':yes(b&4),'Left side':yes(b&8),Tail:b&16?'pulled':'-',Tongue:b&32?'pressed':'-','Raw data':hex(v)};
  $('senslist').replaceChildren(...Object.entries(rows).flatMap(([k,x])=>[el('dt',{textContent:k}),el('dd',{textContent:x})]));
};

/* ---- DLC ---- */
let failTransfer=null;
const sizeText=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.round(n/1024)+' KB';
async function readSlots(){
  tell('Reading slots…');
  const v=await ask([0x72],x=>x.getUint8(0)===0x72&&x.byteLength>=9),filled=v.getUint16(3),active=v.getUint16(7),out=[];
  for(let i=0;i<14;i++){
    if(!((filled|active)>>i&1))continue;
    let name='unknown',size=0;
    try{const s=await ask([0x73,i],x=>starts(0x73,i)(x)&&x.byteLength>=13);name=new TextDecoder().decode(new Uint8Array(s.buffer,s.byteOffset+2,8)).replace(/[\0_]/g,'')||name;size=s.getUint32(9)&0xffffff}catch(e){log('Slot '+i+': '+e.message)}
    out.push({i,name,size,active:!!(active>>i&1)});
  }
  const cmd=(label,i,bytes,done,sure)=>el('button',{textContent:label,onclick:guard(async()=>{
    if(sure&&!confirm(sure))return;await send(...bytes);await wait(600);await readSlots();tell(done);
  })});
  $('slotlist').replaceChildren(...(out.length?out.map(s=>el('div',{},
    el('div',{className:'item'},el('div',{},'Slot '+s.i+': '+s.name,el('small',{textContent:sizeText(s.size)+(s.active?' · active':' · not active')}))),
    el('div',{className:'row'},
      ...[cmd('Load',s.i,[0x60,s.i],'Slot '+s.i+' loaded. Now tap Activate.'),cmd('Activate',s.i,[0x61],'Activation sent.'),cmd('Deactivate',s.i,[0x62,s.i],'Slot '+s.i+' deactivated.'),cmd('Delete',s.i,[0x74,s.i],'Slot '+s.i+' deleted.','Delete the DLC in slot '+s.i+' ('+s.name+')? This cannot be undone.')].map(b=>(b.className='btn',b))))):[el('p',{textContent:'All slots are empty.'})]));
  tell('');return out;
}
$('slots').onclick=guard(readSlots);
const dlcName=n=>{const base=n.replace(/\.dlc$/i,'').replace(/[^A-Za-z0-9_]/g,'').toUpperCase().slice(0,8);return(base+'.DLC').padStart(12,'_')};
async function upload(file,slot){
  const data=new Uint8Array(await file.arrayBuffer()),n=data.length;
  if(!n||n>0x200000)throw new Error('The file must be between 1 byte and 2 MB.');
  if(!ready())return;
  stopChaos();stopSeq();if(listening)stopListening(true);
  const fw=await svc.getCharacteristic(U('0758')),nw=await svc.getCharacteristic(U('0757')),nl=await svc.getCharacteristic(U('0756'));
  let backlog=0;const ack=e=>{const v=e.target.value;if(v.getUint8(0)===0x09&&v.byteLength>1)backlog=v.getUint8(1);else if(v.getUint8(0)===0x0a){backlog=99;log('Furby asked to slow down')}};
  nl.addEventListener('characteristicvaluechanged',ack);await nl.startNotifications();
  let result=null,started=false;
  const over=new Promise((ok,no)=>{failTransfer=no;result=ok});over.catch(()=>{});
  const hear=v=>{
    if(v.getUint8(0)!==0x24||v.byteLength<2)return false;const m=v.getUint8(1);
    if(m===2)started=true;else if(m===5)result();else if(m===1)failTransfer(new Error('Furby already has a file with this name. Delete that slot first.'));
    else if(m===3)failTransfer(new Error('The upload timed out.'));else if(m===6)failTransfer(new Error('Furby rejected the file.'));
    return m!==2&&m!==4;
  };
  const deadline=(p,ms,text)=>{let t;return Promise.race([p,new Promise((_,no)=>{t=setTimeout(()=>no(new Error(text)),ms)})]).finally(()=>clearTimeout(t))};
  const bar=$('dlcprog');bar.hidden=false;bar.max=n;bar.value=0;
  let failed=null;over.catch(e=>{failed=e});
  try{
    await send(0xcd,0);await send(0x14,0,0,0);await queue;
    transferring=true;waiters.push(hear);
    await nw.writeValue(new Uint8Array([9,1,0]));
    await wr.writeValue(new Uint8Array([0x50,0,n>>16&255,n>>8&255,n&255,slot,...new TextEncoder().encode(dlcName(file.name)),0,0]));
    for(let i=0;!started&&!failed;i++){if(i>100)throw new Error('Furby did not accept the upload.');await wait(100)}
    let errors=0;
    for(let at=0;at<n;){
      if(failed)throw failed;
      for(let i=0;backlog>10&&!failed;i++){if(i>50){backlog=0;break}await wait(100)}
      try{await fw.writeValue(data.slice(at,at+20));at+=20;errors=0}catch(e){if(++errors>5)throw new Error('Sending failed: '+e.message);await wait(50)}
      if(at%2000===0||at>=n){bar.value=Math.min(at,n);tell('Uploading '+Math.min(100,Math.round(at/n*100))+'%. Keep the phone close.');await wait(1)}
    }
    tell('Waiting for Furby to confirm…');await deadline(over,60000,'Furby did not confirm the upload.');
  }finally{
    transferring=false;failTransfer=null;waiters=waiters.filter(w=>w!==hear);nl.removeEventListener('characteristicvaluechanged',ack);bar.hidden=true;
    if(wr){try{await nw.writeValue(new Uint8Array([9,0,0]))}catch(e){log(e.message)}await send(0xcd,1);await color('green')}
  }
}
$('dlcup').onclick=guard(async()=>{
  const f=$('dlcfile').files[0],slot=Number($('dlcslot').value);
  if(!f){tell('Choose a DLC file first.');return}
  if(!Number.isInteger(slot)||slot<0||slot>13){tell('The slot must be from 0 to 13.');return}
  if(!confirm('Upload '+f.name+' ('+sizeText(f.size)+') to Furby? A bad file can make it stop working.'))return;
  $('dlcup').disabled=true;
  try{await upload(f,slot);try{await readSlots()}catch(e){log(e.message)}tell('Upload finished. Tap Load, then Activate.')}finally{$('dlcup').disabled=false}
});

/* ---- log ---- */
$('logclear').onclick=()=>{$('log').textContent=''};
$('logcopy').onclick=async()=>{try{await navigator.clipboard.writeText($('log').textContent);tell('Log copied.')}catch(e){tell('Could not copy. Select the text instead.')}};
draw();drawSeq();drawKnown();
