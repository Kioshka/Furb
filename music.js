'use strict';
// Music: plays melodies with the eight notes Furby can sing (input 71: Do Re Mi Fa Sol La Ti Do).
const STEPS=[0,2,4,5,7,9,11,12],KEYS=['Do','Re','Mi','Fa','Sol','La','Ti','Do'];
const HUES=[[255,0,0],[255,90,0],[255,200,0],[0,255,0],[0,200,255],[0,0,255],[140,0,255],[255,0,120]];
// Built-in tunes: "note:beats", all public domain.
const TUNES={
 'Jingle Bells':[160,'2 2 2:2 2 2 2:2 2 4 0:1.5 1:.5 2:4 3 3 3:1.5 3:.5 3 2 2 2:.5 2:.5 2 1 1 2 1:2 4:2'],
 'Ode to Joy':[120,'2 2 3 4 4 3 2 1 0 0 1 2 2:1.5 1:.5 1:2 2 2 3 4 4 3 2 1 0 0 1 2 1:1.5 0:.5 0:2'],
 'Twinkle Twinkle':[110,'0 0 4 4 5 5 4:2 3 3 2 2 1 1 0:2 4 4 3 3 2 2 1:2 4 4 3 3 2 2 1:2 0 0 4 4 5 5 4:2 3 3 2 2 1 1 0:2']};
const builtin=([bpm,t])=>{let at=0;return t.split(' ').map(x=>{const[k,b=1]=x.split(':');const n={t:at,k:Number(k)};at+=Number(b)*60/bpm;n.d=at-n.t;return n})};

/* ---- MIDI file -> parts, each a list of {t, d, p}: start and length in seconds, pitch ---- */
function parseMidi(buf){
  const v=new DataView(buf),tag=o=>String.fromCharCode(...new Uint8Array(buf,o,4));let o=0;
  if(buf.byteLength<22)throw new Error('This is not a MIDI file.');
  if(tag(0)==='RIFF')o=20; // .rmi wrapper
  if(tag(o)!=='MThd')throw new Error('This is not a MIDI file.');
  const div=v.getUint16(o+12);o+=8+v.getUint32(o+4);
  const tempos=[],parts=new Map();let tr=0;
  while(o+8<=buf.byteLength){
    const id=tag(o),end=Math.min(buf.byteLength,o+8+v.getUint32(o+4));o+=8;
    if(id!=='MTrk'){o=end;continue}
    let tick=0,run=0,name='';const open=new Map(),mine=[];
    const num=()=>{let n=0,b,c=0;do{b=v.getUint8(o++);n=n*128+(b&127)}while(b&128&&++c<4);return n};
    const off=(ch,p)=>{const k=ch*128+p,n=open.get(k);if(n){n.b=tick;open.delete(k)}};
    try{while(o<end){
      tick+=num();let st=v.getUint8(o);
      if(st&128)o++;else st=run;
      if(st===0xff){const type=v.getUint8(o++),len=num();
        if(type===0x51&&len===3)tempos.push([tick,v.getUint8(o)<<16|v.getUint16(o+1)]);
        if(type===3&&!name)name=new TextDecoder().decode(new Uint8Array(buf,o,Math.min(len,end-o))).replace(/[^\p{L}\p{N} .,'()&#-]/gu,'').trim();
        o+=len;if(type===0x2f)break;continue}
      if(st===0xf0||st===0xf7){o+=num();continue}
      if(st<128)throw new Error('damaged track');
      run=st;const kind=st>>4,ch=st&15,a=v.getUint8(o++),b=kind===12||kind===13?0:v.getUint8(o++);
      if(kind===9&&b){off(ch,a);const n={a:tick,b:tick,p:a,ch};open.set(ch*128+a,n);mine.push(n)}
      else if(kind===8||kind===9)off(ch,a);
    }}catch(e){log('MIDI track '+(tr+1)+': '+e.message)}
    open.forEach(n=>{n.b=tick});
    for(const n of mine)if(n.ch!==9){const k=tr+'/'+n.ch;if(!parts.has(k))parts.set(k,{name:name||'Track '+(tr+1),ch:n.ch,notes:[]});parts.get(k).notes.push(n)}
    tr++;o=end;
  }
  tempos.sort((x,y)=>x[0]-y[0]);
  // ticks -> seconds, following tempo changes
  const smpte=div&0x8000,perTick=smpte?1/((256-(div>>8))*(div&255)):0,marks=[[0,0,500000]];
  for(const[t,us]of tempos){const m=marks[marks.length-1];marks.push([t,m[1]+(t-m[0])*m[2]/1e6/div,us])}
  const sec=t=>{if(smpte)return t*perTick;let lo=0,hi=marks.length-1;while(lo<hi){const c=(lo+hi+1)>>1;if(marks[c][0]<=t)lo=c;else hi=c-1}const m=marks[lo];return m[1]+(t-m[0])*m[2]/1e6/div};
  const out=[...parts.values()].map(x=>({name:x.name,ch:x.ch,notes:x.notes.map(n=>({t:sec(n.a),d:sec(n.b)-sec(n.a),p:n.p}))})).filter(x=>x.notes.length);
  if(!out.length)throw new Error('No melody found in this file.');
  return out;
}
// Furby has one voice. From notes that start together keep the highest one. With "solo" on, also drop
// accompaniment played in the same track: it stays close to the lower voice and far from the tune.
function melody(raw,solo){
  const n=[...raw].sort((a,b)=>a.t-b.t||b.p-a.p),groups=[],out=[];
  for(const x of n){const g=groups[groups.length-1];if(g&&x.t-g[0].t<.04)g.push(x);else groups.push([x])}
  let tune=null,low=null;const lows=[];
  for(const g of groups){
    g.sort((a,b)=>b.p-a.p);const top=g[0],avg=lows.length?lows.reduce((a,b)=>a+b,0)/lows.length:null;let back=false;
    if(solo&&tune!==null&&low!==null&&top.p<tune)
      back=g.length===1?Math.min(...lows.map(l=>Math.abs(top.p-l)))<tune-top.p:tune-top.p>=12&&Math.abs(top.p-avg)<tune-top.p;
    const under=back?top:g[1];
    if(under){low=under.p;lows.push(low);if(lows.length>4)lows.shift()}
    if(!back){tune=top.p;out.push({...top})}
  }
  return out;
}
// Tries all twelve keys. Furby's range is one octave, so other octaves are folded into it.
// The best key has the fewest notes outside the scale, then the fewest places where the tune has to jump.
function fit(notes){
  let best=null;
  for(let s=0;s<12;s++){
    let off=0,jumps=0,prev=null;const ks=[];
    notes.forEach((n,i)=>{
      let p=(n.p+s)%12;if(!STEPS.includes(p)){off++;p--}
      if(prev!==null){
        const want=n.p-notes[i-1].p;
        if(p===0&&Math.abs(12-prev-want)<Math.abs(-prev-want))p=12;
        if(Math.abs(p-prev-want)>2)jumps++;
      }
      prev=p;ks.push(STEPS.indexOf(p));
    });
    const cost=off*3+jumps;if(!best||cost<best.cost)best={cost,off,jumps,ks};
  }
  return{share:1-best.off/notes.length,jumps:best.jumps,notes:notes.map((n,i)=>({t:n.t,d:n.d,k:best.ks[i]}))};
}
// Picks the part that looks most like a melody: fairly high, varied, moving in small steps, not too fast.
function guess(parts){
  const most=Math.max(...parts.map(p=>p.notes.length)),mid=a=>[...a].sort((x,y)=>x-y)[a.length>>1]||0;
  const score=p=>{
    const n=melody(p.notes,true),avg=n.reduce((a,x)=>a+x.p,0)/n.length,next=n.slice(1);
    const leap=next.reduce((a,x,i)=>a+Math.abs(x.p-n[i].p),0)/(next.length||1),pace=mid(next.map((x,i)=>x.t-n[i].t));
    return(/melod|vocal|voice|lead|sing/i.test(p.name)?40:0)-(/bass|drum|perc/i.test(p.name)?60:0)
      +Math.min(avg,67)+3*Math.min(8,new Set(n.map(x=>x.p)).size)+20*Math.min(1,n.length/most*4)
      -6*Math.max(0,leap-3)-(pace<.2?20:0)-(pace>1.5?20:0);
  };
  const all=parts.map(score);return all.indexOf(Math.max(...all));
}

let cal=store.get('cal',null); // {len: seconds one note lasts, stop: whether notes can be stopped early}
const CANCEL=[0x20,0x0b]; // answered with SequenceCancelled (20 0d); its real effect is measured by the speed test
const noteLen=()=>!cal?.8:cal.stop&&$('timing').value==='early'?.35:cal.len;
let parts=null,tune=[],music=0,audio=null,voices=[];
function setTune(notes,text){
  stopMusic();
  // Start at the first note and shorten long silences, where other instruments play, to 2 seconds.
  let cutOut=notes[0].t;tune=notes.map((n,i)=>{const gap=i?n.t-notes[i-1].t:0;if(gap>2.5)cutOut+=gap-2;return{...n,t:n.t-cutOut}});
  // Start at a speed where most notes are at least as far apart as Furby needs.
  const gaps=tune.slice(1).map((n,i)=>n.t-tune[i].t).sort((a,b)=>a-b),g=gaps[Math.floor(gaps.length*.2)]||1;
  const sp=Math.max(40,Math.min(100,Math.floor(g/noteLen()*20)*5));
  $('speed').value=sp;$('speedv').value=sp+'%';$('mbar').value=0;
  $('fit').textContent=text+(sp<100?' Slowed to '+sp+'% so Furby can keep up.':'');
}
function pickPart(){const n=melody(parts[Number($('part').value)].notes,$('solo').checked),f=fit(n);setTune(f.notes,n.length+' notes, '+Math.round(f.share*100)+'% in key'+(f.jumps?', '+f.jumps+(f.jumps===1?' octave jump.':' octave jumps.'):'.'))}
function pickSong(){if($('song').value==='file'){if(parts){$('partrow').hidden=$('solorow').hidden=false;pickPart()}return}$('partrow').hidden=$('solorow').hidden=true;const n=builtin(TUNES[$('song').value]);setTune(n,n.length+' notes.')}
$('song').append(...Object.keys(TUNES).map(n=>el('option',{value:n,textContent:n})));
$('song').onchange=pickSong;$('part').onchange=$('solo').onchange=pickPart;$('speed').oninput=()=>{$('speedv').value=$('speed').value+'%'};
$('midi').onchange=async()=>{
  const f=$('midi').files[0];if(!f)return;
  try{
    if(f.size>5e6)throw new Error('The file is too large. MIDI files are usually under 1 MB.');
    parts=parseMidi(await f.arrayBuffer());
    $('part').replaceChildren(...parts.map((p,i)=>el('option',{value:i,textContent:p.name+' (channel '+(p.ch+1)+', '+p.notes.length+' notes)'})));
    $('part').value=guess(parts);
    let o=$('song').querySelector('[value=file]');if(!o){o=el('option',{value:'file'});$('song').prepend(o)}
    o.textContent=f.name;$('song').value='file';pickSong();tell('MIDI file ready.');
  }catch(e){tell(e.message);log('MIDI: '+e.message)}
};
const lightKey=k=>[...$('keys').children].forEach((b,i)=>b.classList.toggle('on',i===k));
function sing(k){send(0x13,0,71,0,0,k);if($('glow').checked)send(0x14,...HUES[k])}
KEYS.forEach((n,k)=>{const b=el('button',{type:'button',textContent:n,onclick:()=>{if(!ready())return;stopChaos();sing(k);lightKey(k);setTimeout(()=>{if(!music)lightKey(-1)},250)}});if(k===7)b.setAttribute('aria-label','High Do');$('keys').append(b)});
window.stopMusic=()=>{
  if(!music)return;music=0;if(endCb)endCb();voices.forEach(o=>{try{o.stop()}catch(e){}});voices=[];
  $('mplay').disabled=$('mtest').disabled=false;$('mstop').disabled=true;lightKey(-1);if(wr&&$('glow').checked)color('green');
};
function beep(k,d){
  const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;o.type='triangle';o.frequency.value=261.63*2**(STEPS[k]/12);
  g.gain.setValueAtTime(.25,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(audio.destination);o.start();o.stop(t+d);voices=[...voices.slice(-8),o];
}
async function playTune(phone){
  if(music||!phone&&!ready())return;
  stopChaos();stopSeq();if(listening)stopListening(true);
  if(phone){audio=audio||new AudioContext();await audio.resume()}
  const id=music=Date.now(),notes=tune,rate=100/Number($('speed').value),mode=phone?'beat':$('timing').value;
  $('mplay').disabled=$('mtest').disabled=true;$('mstop').disabled=false;$('mbar').max=notes.length;tell(phone?'Playing on the phone.':'Furby is singing.');
  let start=performance.now()+100,last=-1e9,skipped=0,playing=false,ended=Promise.resolve();
  for(let i=0;i<notes.length;i++){
    const n=notes[i],due=start+n.t*1000*rate;
    if(mode==='beat'&&due-last<90){skipped++;continue} // faster than Bluetooth can deliver
    if(mode==='every'){await ended;if(music!==id)return}
    const early=due-performance.now();if(early>0)await wait(early);
    if(music!==id)return;
    if(mode==='early'&&playing){send(...CANCEL);await Promise.race([ended,wait(200)]);if(music!==id)return}
    if(mode!=='beat')start+=Math.max(0,performance.now()-due); // no note is dropped, the rest of the song moves instead
    last=due;lightKey(n.k);$('mbar').value=i+1;
    if(phone)beep(n.k,Math.max(.15,Math.min(1.5,n.d*rate)));
    else if(mode==='beat')sing(n.k);
    else{
      const me=playing={};const done=new Promise(r=>{endCb=r});sing(n.k);
      ended=Promise.race([done,wait(cal?cal.len*1500+300:2000)]).then(()=>{if(playing===me)playing=false});
    }
  }
  await wait(600);if(music!==id)return;
  stopMusic();tell('Finished.'+(skipped?' Skipped '+skipped+' notes that were too fast.':''));
}
// Measures how long one note lasts and whether CANCEL really frees Furby for the next note.
async function calibrate(){
  if(music||!ready())return;
  stopChaos();stopSeq();if(listening)stopListening(true);
  const id=music=Date.now(),t0=performance.now(),at=()=>performance.now()-t0,ends=[];
  $('mplay').disabled=$('mtest').disabled=$('mcal').disabled=true;$('mstop').disabled=false;$('calres').textContent='';tell('Testing. Furby will sing a few notes.');
  const hear=v=>{if(v.getUint8(0)===0x20&&v.byteLength>1){log('Test '+Math.round(at())+' ms: '+hex(v));if(v.getUint8(1)===0x0e)ends.push(at())}return false};
  waiters.push(hear);
  const note=k=>{log('Test '+Math.round(at())+' ms: note '+KEYS[k]);return send(0x13,0,71,0,0,k)};
  const lastEnd=async(from,ms)=>{await wait(ms);const e=ends.filter(x=>x>from);return e.length?(e[e.length-1]-from)/1000:0};
  try{
    await wait(1500);const one=[];
    for(const k of [0,2,4]){if(music!==id)return;const a=at();await note(k);const e=await lastEnd(a,2600);if(e)one.push(e)}
    if(music!==id)return;
    if(!one.length){tell('Furby did not report when a note ends. Copy the Log tab and send it.');return}
    one.sort((a,b)=>a-b);const len=one[one.length>>1];let freed=0;
    for(const k of [0,4]){
      if(music!==id)return;
      const a=at();await note(k);await wait(Math.min(250,len*400));log('Test '+Math.round(at())+' ms: cancel');await send(...CANCEL);await wait(60);await note(k+2);
      // If the first note was stopped, the second one is sung too and the end comes later.
      if(await lastEnd(a,len*2000+1200)>len+.18)freed++;
    }
    if(music!==id)return;
    cal={len:Math.round(len*100)/100,stop:freed===2};store.set('cal',cal);$('timing').value=cal.stop?'early':'every';store.set('timing',$('timing').value);
    showCal();log('Test result: note '+cal.len+' s, can stop early: '+cal.stop);
    if($('song').value==='file')pickPart();else pickSong();tell('Test finished.');
  }finally{waiters=waiters.filter(w=>w!==hear);$('mcal').disabled=false;showCal();if(music===id)stopMusic()}
}
function showCal(){$('calres').textContent=cal?'One note takes '+cal.len+' s. '+(cal.stop?'Furby can stop early.':'Furby cannot stop early.'):''}
$('mcal').onclick=calibrate;
$('timing').value=store.get('timing','every');if(!$('timing').value)$('timing').value='every';
$('timing').onchange=()=>{store.set('timing',$('timing').value);if($('song').value==='file')pickPart();else pickSong()};
$('mplay').onclick=()=>playTune(false);$('mtest').onclick=()=>playTune(true);$('mstop').onclick=()=>{stopMusic();tell('Stopped.')};
showCal();pickSong();
