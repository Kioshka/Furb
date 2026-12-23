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
    let tick=0,run=0,name='';const open=new Map(),mine=[],prog={};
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
      if(kind===9&&b){off(ch,a);const n={a:tick,b:tick,p:a,ch,g:prog[ch]??0};open.set(ch*128+a,n);mine.push(n)}
      else if(kind===8||kind===9)off(ch,a);
      else if(kind===12)prog[ch]=a;
    }}catch(e){log('MIDI track '+(tr+1)+': '+e.message)}
    open.forEach(n=>{n.b=tick});
    for(const n of mine){const k=tr+'/'+n.ch;if(!parts.has(k))parts.set(k,{name:name||'Track '+(tr+1),ch:n.ch,prog:n.g,notes:[]});parts.get(k).notes.push(n)}
    tr++;o=end;
  }
  tempos.sort((x,y)=>x[0]-y[0]);
  // ticks -> seconds, following tempo changes
  const smpte=div&0x8000,perTick=smpte?1/((256-(div>>8))*(div&255)):0,marks=[[0,0,500000]];
  for(const[t,us]of tempos){const m=marks[marks.length-1];marks.push([t,m[1]+(t-m[0])*m[2]/1e6/div,us])}
  const sec=t=>{if(smpte)return t*perTick;let lo=0,hi=marks.length-1;while(lo<hi){const c=(lo+hi+1)>>1;if(marks[c][0]<=t)lo=c;else hi=c-1}const m=marks[lo];return m[1]+(t-m[0])*m[2]/1e6/div};
  const out=[...parts.values()].map(x=>({name:x.name,ch:x.ch,prog:x.prog,notes:x.notes.map(n=>({t:sec(n.a),d:sec(n.b)-sec(n.a),p:n.p}))})).filter(x=>x.notes.length);
  if(!out.length)throw new Error('No melody found in this file.');
  return out;
}
// Splits one track into the tune (highest notes) and the rest: chords, or an accompaniment in the same track,
// which stays close to the lower voice and far from the tune.
function split(raw){
  const n=[...raw].sort((a,b)=>a.t-b.t||b.p-a.p),groups=[],tune=[],rest=[];
  for(const x of n){const g=groups[groups.length-1];if(g&&x.t-g[0].t<.04)g.push(x);else groups.push([x])}
  let at=null;const lows=[];
  for(const g of groups){
    g.sort((a,b)=>b.p-a.p);const top=g[0];let back=false;
    if(at!==null&&lows.length&&top.p<at){
      const avg=lows.reduce((a,b)=>a+b,0)/lows.length;
      back=g.length===1?Math.min(...lows.map(l=>Math.abs(top.p-l)))<at-top.p:at-top.p>=12&&Math.abs(top.p-avg)<at-top.p;
    }
    const under=back?top:g[1];
    if(under){lows.push(under.p);if(lows.length>4)lows.shift()}
    if(!back){at=top.p;tune.push(top)}
    rest.push(...(back?g:g.slice(1)));
  }
  return{tune,rest};
}
const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1]||0;
// How much a track looks like a melody: fairly high, varied, moving in small steps, not too fast.
function tuneScore(p,most){
  if(p.drum)return -200;
  const n=p.notes,kinds=new Set(n.map(x=>x.p)).size,avg=n.reduce((a,x)=>a+x.p,0)/n.length,next=n.slice(1);
  const leap=next.reduce((a,x,i)=>a+Math.abs(x.p-n[i].p),0)/(next.length||1),pace=median(next.map((x,i)=>x.t-n[i].t));
  return(/melod|vocal|voice|lead|sing/i.test(p.name)?40:0)-(/bass|drum|perc/i.test(p.name)?60:0)-(p.back?60:0)
    +Math.min(avg,67)+4*Math.min(8,kinds)-(kinds<5?25:0)+20*Math.min(1,n.length/most*4)
    -4*Math.max(0,leap-3)-(pace<.2?20:0)-(pace>1.5?20:0);
}

// Judges one sound from its measurements: rows of [ms after onset, loudness, pitch or 0, clarity, brightness].
// Looks for a stretch of steady pitch near the beginning, because motors and short syllables hide the rest.
function judge(on,rows,floor=0){
  if(!on||rows.length<3)return[-1,0,0,0,0,0];
  const peak=Math.max(...rows.map(f=>f[1])),loud=rows.filter(f=>f[1]>=Math.max(peak*.1,Math.min(floor*1.2,peak*.15)));let run=[],bestRun=[];
  for(const f of loud){
    const p=run[run.length-1],ok=f[2]>0&&f[3]>=.7;
    if(ok&&p&&f[0]-p[0]<60&&Math.abs(f[2]-p[2])<.8)run.push(f);else run=ok?[f]:[];
    // consonants such as D ring at a high pitch for a moment: only a long high stretch is a real note (a whistle)
    if(run.length>bestRun.length&&run[0][0]<260&&(run[0][2]<80||run.length>=10))bestRun=[...run];
  }
  const long=bestRun.length>=3&&bestRun[bestRun.length-1][0]-bestRun[0][0]>=40,ms=bestRun.map(f=>f[2]),clear=bestRun.reduce((a,f)=>a+f[3],0)/(bestRun.length||1);
  const q=Math.round(100*clear*Math.min(1,.5+bestRun.length/12)),tail=rows.slice(-4).map(f=>f[1]);
  return[long?Math.round(median(ms)*100):0,Math.round(on),long?q:50,Math.round(median(loud.map(f=>f[4]))),Math.round(rows.find(f=>f[1]>=peak*.7)[0]),Math.round(100*Math.min(1,median(tail)/peak))];
}

/* ---- sound bank: what Furby can sing. m = pitch (MIDI number), on = ms from command to sound, q = clarity ---- */
const keyOf=n=>n.join();
store.set('sounds',null); // results of the first scanner version were unreliable
let sounds=store.get('sounds2',{}),traces=store.get('traces',{}); // traces: raw measurements, so that a scan can be judged again later
const rejudge=()=>{for(const[k,[on,floor,rows]]of Object.entries(traces||{}))sounds[k]=judge(on,rows,floor)}; // the rules may have improved since the scan
const builtIn=window.FURBY_SOUNDS||{}; // sounds.js: a map measured on a real Furby
sounds={...builtIn,...(sounds||{})};traces=traces||{};rejudge(); // "input,index,sub,specific" -> [pitch*100 (0 = noise, -1 = not usable), onset ms, clarity 0-100, brightness Hz, attack ms, sustain 0-100]
const TEXTS=new Map(ALL.map(a=>[keyOf(a.n),a.text]));
const DO=55,BASE=STEPS.map((x,k)=>[71,0,0,k]);
// Which kind of Furby sound plays a MIDI instrument.
const AS={voice:'Singing voice',keys:'Piano: short sounds',organ:'Organ: long sounds',bass:'Bass: low sounds'};
function family(g,name=''){
  if(/bass|fretless/i.test(name)||(g>=32&&g<40))return'bass';
  return g<16||(g>=24&&g<32)||(g>=104&&g<120)?'keys':(g>=16&&g<24)||(g>=40&&g<56)||(g>=88&&g<104)?'organ':'voice';
}
const NOISY=/fart|burp|crunch|munch|cough|hiccup|snort|raspberr|spit|gargle|growl|rumbl|click|cymbal|drum|beat|sneez|smack|chew|puk|vomit|snor/i;
let bank=[],noises=[],kit={kick:[],snare:[],hat:[]};
const drumOf=p=>[35,36,41,43,64,66].includes(p)?'kick':[42,44,46,49,51,52,53,54,55,57,59,69,70,82].includes(p)?'hat':'snare';
// Notes that sound bad on a real Furby, checked by ear: C#3 D#3 E3 F3 G#3 A#3 F4 C5.
const SKIP=new Set([49,51,52,53,56,58,65,72]);
function buildBank(){
  const got=Object.entries(sounds).filter(([,v])=>Array.isArray(v)&&v.length===6).map(([k,v])=>({n:k.split(',').map(Number),m:v[0]/100,on:v[1],q:v[2]/100,hz:v[3],at:v[4],hold:v[5]/100})).filter(v=>v.n.length===4&&!unsafe(v.n));
  const tones=got.filter(v=>v.m>0&&v.on<700&&!SKIP.has(Math.round(v.m))),isBase=v=>v.n[0]===71;
  // Measured on a real Furby: its scale is G major, Do = G, and a note is heard about 0.35 s after the command.
  const base=BASE.map((n,k)=>tones.find(v=>keyOf(v.n)===keyOf(n)&&Math.abs(v.m-DO-STEPS[k])<1)||{n,m:DO+STEPS[k],on:345,q:1,at:20,hold:.4});
  const heard=tones.some(v=>!isBase(v));
  bank=[...base,...tones.filter(v=>!isBase(v))].map(v=>({...v,base:isBase(v)})).sort((a,b)=>a.m-b.m);
  // how badly each sound suits a role: 0 is perfect, 1 is poor
  const low=bank.length?bank[0].m:60,lim=x=>Math.max(0,Math.min(1,x));
  for(const v of bank){const at=lim(((v.at??40)-30)/120),hold=v.hold??.8;v.role={voice:v.base?0:.6,keys:lim(at*.5+hold*.7-.1),organ:lim((1-hold)*1.2),bass:lim((v.m-low)/14)}}
  // drums: dark noises are kicks, bright ones hats, the rest snares; the quickest sounds come first
  noises=got.filter(v=>v.m===0&&v.on>250&&v.on<450).sort((a,b)=>a.hz-b.hz);
  const t=Math.ceil(noises.length/3),like=v=>{const t=TEXTS.get(keyOf(v.n))||'';return v.on+v.at-(/beat ?box/i.test(t)?700:NOISY.test(t)?200:0)},pick=a=>(a.length?a:noises).slice().sort((x,y)=>like(x)-like(y)).slice(0,4);
  kit={kick:pick(noises.slice(0,t)),snare:pick(noises.slice(t,noises.length-t)),hat:pick(noises.slice(-t))};
  const names=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],nm=m=>{const r=Math.round(m);return names[((r%12)+12)%12]+(Math.floor(r/12)-1)};
  const different=new Set(bank.map(v=>Math.round(v.m)));
  $('bankinfo').textContent='Furby has '+bank.length+' singing sounds on '+different.size+' different notes'+(heard?', '+nm(bank[0].m)+' to '+nm(bank[bank.length-1].m):'')+(noises.length?', and '+noises.length+' sounds for drums.':'.');
  $('pads').replaceChildren(...(noises.length?Object.entries({kick:'Kick',snare:'Snare',hat:'Hat'}).map(([k,n])=>el('button',{type:'button',className:'btn',textContent:n,onclick:()=>{if(ready()){stopChaos();singVoice(kit[k][Math.floor(Math.random()*kit[k].length)],0)}}})):[]));
  // piano: one key per different note, the clearest sound on each
  const best=new Map();for(const v of bank){const r=Math.round(v.m),o=best.get(r);if(!o||(v.base&&!o.base)||(v.base===o.base&&v.q>o.q))best.set(r,v)}
  $('keys').replaceChildren(...[...best].sort((a,b)=>a[0]-b[0]).map(([m,v])=>{
    const b=el('button',{type:'button',textContent:!heard?KEYS[v.n[3]]:nm(m),onclick:()=>{if(!ready())return;stopChaos();singVoice(v);lightKey(m);setTimeout(()=>{if(!music)lightKey(-1)},250)}});b.dataset.m=m;return b;
  }));
}
function lightKey(m){for(const b of $('keys').children)b.classList.toggle('on',Number(b.dataset.m)===m)}

/* ---- arranging: many tracks, one voice ---- */
let parts=[],line=[],shift=0,lead=0,star=0,music=0,audio=null,voices=[],raf=0;
const COLS=['#ffd21f','#ff7ad9','#5ad1ff','#7dff8a','#ff9f5a','#b79bff','#ff6b6b','#4df0d0','#e6e6e6','#c8a2ff'];
const WHO={furby:'🎤 Furby',phone:'📱 Phone',off:'🔇 Off'};
// Cost of singing pitch p with voice v, k octaves away.
const octave=.8,missCost=d=>d<=.35?d*.3:.1+(d-.35)*3;
function usable(as,isLead){
  const mode=$('voice2').value,b=mode==='pure'?bank.filter(v=>v.base):bank;
  return b.map(v=>({v,oct:as==='bass'?.3:octave,extra:(1-v.q)*.3+v.on/1500+(mode==='pure'?0:v.role[as]*(mode==='wild'?.25:.6)+(!isLead&&v.base&&as!=='voice'?.25:0))}));
}
function options(p,set){
  const out=[];
  for(const{v,extra,oct}of set){const k=Math.round((p-v.m)/12);out.push({v,c:missCost(Math.abs(p-12*k-v.m))+oct*Math.abs(k)+extra})}
  return out.sort((a,b)=>a.c-b.c);
}
function findShift(){
  const hist=new Map();
  parts.forEach((p,i)=>{if(!p.drum&&p.who!=='off')for(const n of p.notes)hist.set(n.p,(hist.get(n.p)||0)+(i===lead?4:p.who==='furby'?1:0))});
  const set=usable('voice',true).map(x=>x.v),total=[...hist.values()].reduce((a,b)=>a+b,0)||1,step=bank.some(v=>v.m%1)?.25:1;let best=null;
  for(let s=-36;s<=36;s+=step){
    let c=Math.abs(s)*.002;
    for(const[p,w]of hist){let m=9;for(const v of set){const k=Math.round((p+s-v.m)/12),x=missCost(Math.abs(p+s-12*k-v.m))+octave*Math.abs(k);if(x<m)m=x}c+=m*w/total}
    if(!best||c<best.c)best={c,s};
  }
  return best.s;
}
function arrange(){
  if(!parts.length)return;
  const rate=100/Number($('speed').value);shift=findShift();
  const rank=i=>i===lead?0:parts[i].as==='bass'&&!parts[i].drum?1:parts[i].drum?2:3;
  const order=parts.map((p,i)=>i).filter(i=>parts[i].who==='furby'&&(!parts[i].drum||noises.length)).sort((a,b)=>rank(a)-rank(b)||parts[b].score-parts[a].score);
  // The melody goes in first, then bass and drums, then the rest. They fill the time while it rests or holds a long note.
  line=[];
  // Kicks and snares come before the chords, hi-hats only fill what is left at the very end.
  const passes=order.map(i=>({i,notes:parts[i].drum?parts[i].notes.filter(n=>drumOf(n.p)!=='hat'):parts[i].notes,gap:i===lead?.15:parts[i].drum?.45:.2}));
  for(const i of order)if(parts[i].drum)passes.push({i,notes:parts[i].notes.filter(n=>drumOf(n.p)==='hat'),gap:.4});
  for(const{i,notes,gap}of passes){
    const placed=line,add=[];let j=0,prev=null;
    for(const n of notes){
      while(j<placed.length&&placed[j].t<=n.t)j++;
      const a=placed[j-1],b=placed[j],t=n.t;
      if(prev&&(t-prev.t)*rate<gap)continue;
      if(a&&(t-a.t)*rate<(a.part===lead?.3:.2))continue;
      if(b&&(b.t-t)*rate<.2)continue;
      prev={t,d:n.d,p:n.p,part:i};add.push(prev);
    }
    line=[...placed,...add].sort((x,y)=>x.t-y.t);
  }
  const sets={},memo=new Map(),wild=$('voice2').value==='wild';let good=0,tones=0,lastV=null;const used=new Set();
  line.forEach((e,i)=>{
    if(parts[e.part].drum){const k=kit[drumOf(e.p)];e.v=k[wild?i%k.length:e.p%Math.min(2,k.length)]}
    else{
      const isLead=e.part===lead,as=parts[e.part].as,id=as+isLead,k=e.p+'/'+id;sets[id]??=usable(as,isLead);let o=memo.get(k);if(!o){o=options(e.p+shift,sets[id]);memo.set(k,o)}
      const near=o.filter(x=>x.c<=o[0].c+(wild?.45:.08)),pool=near.filter(x=>x.v!==lastV);
      e.v=wild&&pool.length?pool[(i*7)%pool.length].v:o[0].v;tones++;
      const d=Math.abs(e.p+shift-e.v.m);if(Math.abs(d-12*Math.round(d/12))<=.5)good++;
    }
    lastV=e.v;used.add(e.v);
  });
  const all=parts.reduce((a,p)=>a+(p.who==='furby'?p.notes.length:0),0);
  $('fit').textContent=line.length?'Furby sings '+line.length+' of '+all+' notes with '+used.size+' different sounds. '+(tones?Math.round(good/tones*100)+'% are in tune.':'')+($('speed').dataset.slow?' Slowed down so Furby can keep up.':''):'Give Furby at least one track.';
  $('syncrow').hidden=!parts.some(p=>p.who==='phone');
  roll(0);
}
function setParts(list){
  stopMusic();const most=Math.max(1,...list.filter(p=>!p.drum).map(p=>p.notes.length));
  list.forEach(p=>{p.score=tuneScore(p,most)});
  star=lead=list.reduce((b,p,i)=>p.score>list[b].score?i:b,0);if($('band').value==='own')$('band').value='all';
  // Start at the first note of the song and shorten silences in which nobody plays.
  const all=list.flatMap(p=>p.notes).sort((a,b)=>a.t-b.t);let cut=0,end=null;
  for(const n of all){if(end===null)cut=n.t;else if(n.t-end>2.5)cut+=n.t-end-2;end=Math.max(end??0,n.t+Math.min(n.d,4));n.at=n.t-cut}
  list.forEach((p,i)=>{p.notes=p.notes.map(n=>({t:n.at,d:n.d,p:n.p}));p.col=COLS[i%COLS.length]});
  parts=list;
  const l=parts[lead].notes,gaps=l.slice(1).map((n,i)=>n.t-l[i].t).sort((a,b)=>a-b),g=gaps[Math.floor(gaps.length*.2)]||1;
  const sp=Math.max(20,Math.min(100,Math.floor(g/.3*20)*5));$('speed').value=sp;$('speedv').value=sp+'%';$('speed').dataset.slow=sp<100?'1':'';
  preset();
}
function preset(){
  const b=$('band').value;
  if(b!=='own')parts.forEach((p,i)=>{p.who=i===star?'furby':b==='all'?'furby':b==='duo'?'phone':'off'});
  else parts.forEach((p,i)=>{p.who=p.who||(i===star?'furby':'off')});
  drawTracks();arrange();
}
function drawTracks(){
  // The most tune-like track that Furby sings leads the arrangement.
  lead=parts.reduce((b,p,i)=>p.who==='furby'&&(b<0||p.score>parts[b].score)?i:b,-1);if(lead<0)lead=star;
  $('tracks').replaceChildren(...parts.map((p,i)=>{
    const dot=el('i');dot.style.background=dot.style.color=p.col;
    const b=el('button',{type:'button',textContent:WHO[p.who],onclick:()=>{
      stopMusic();const k=Object.keys(WHO);p.who=k[(k.indexOf(p.who)+1)%3];$('band').value='own';drawTracks();arrange();
    }});b.setAttribute('aria-label',p.name+': '+p.who+'. Change');
    const row=el('div',{className:'trk'},dot,el('div',{},p.name+(i===lead?' ★':''),el('small',{textContent:(p.drum?'Drums':'Channel '+(p.ch+1))+' · '+p.notes.length+' notes'+(p.drum&&!noises.length?' · scan Furby’s sounds to use drums':'')}),...(p.drum?[]:[role(p)])),b);
    p.row=row;return row;
  }));
}
function role(p){
  const s=el('select',{onchange:()=>{stopMusic();p.as=s.value;arrange()}},...Object.entries(AS).map(([k,n])=>el('option',{value:k,textContent:n,selected:k===p.as})));
  s.setAttribute('aria-label','Sound of '+p.name);return s;
}
function roll(at){ // the notes around the current moment; bright = sung by Furby
  const c=$('roll'),w=c.clientWidth||340,r=window.devicePixelRatio||1;if(c.width!==Math.round(w*r)){c.width=Math.round(w*r);c.height=120*r}
  const g=c.getContext('2d'),span=8,x0=at-1.5;g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,120);
  const seen=parts.filter(p=>p.who!=='off'&&!p.drum).flatMap(p=>[p.lo??=Math.min(...p.notes.map(n=>n.p)),p.hi??=Math.max(...p.notes.map(n=>n.p))]);
  if(!seen.length)return;const lo=Math.min(...seen)-2,hi=Math.max(...seen)+2,y=p=>114-(p-lo)/(hi-lo)*108,X=t=>(t-x0)/span*w;
  const draw=(n,col,a,h)=>{if(n.t+n.d<x0||n.t>x0+span)return;g.globalAlpha=a;g.fillStyle=col;g.fillRect(X(n.t),y(n.p)-h/2,Math.max(3,n.d/span*w-1),h)};
  for(const p of parts)if(p.who!=='off'&&!p.drum)for(const n of p.notes)draw(n,p.col,.3,3);
  for(const e of line)if(!parts[e.part].drum)draw({...e,d:Math.min(e.d,.4)},parts[e.part].col,1,5);
  g.globalAlpha=.8;g.fillStyle='#fff';g.fillRect(X(at),0,1.5,120);g.globalAlpha=1;
}

/* ---- playing ---- */
// Resolves true once Furby accepts the note (20 0c). If it says it is busy (20 07), stop it and try once more.
let turn=0;
async function singVoice(v,hue=((Math.round(v.m)%12)+12)%12){
  const mine=++turn;
  for(let go=0;go<2&&mine===turn;go++){
    let hear;const reply=new Promise(ok=>{hear=x=>{const m=x.getUint8(0)===0x20&&x.byteLength>1?x.getUint8(1):0;if(m!==0x0c&&m!==0x07)return false;ok(m===0x0c);return true};waiters.push(hear)});
    perform(...v.n);if(!go&&$('glow').checked)send(0x14,...HUES[STEPS.findLastIndex(x=>x<=hue)]);
    const ok=await Promise.race([reply,wait(400)]);waiters=waiters.filter(w=>w!==hear);
    if(ok)return true;
    log(ok===undefined?'Note: no answer from Furby':'Note: Furby is busy');
  }
  return false;
}
const sing=k=>singVoice(bank.find(v=>v.base&&v.n[3]===k)||{n:BASE[k],m:DO+STEPS[k]},STEPS[k]); // k: 0 to 7, Do to Do
function beep(m,d,at,drum,loud){
  const g=audio.createGain(),t=Math.max(audio.currentTime,at);d=Math.max(.08,Math.min(2,d));let o;
  if(drum){o=audio.createBufferSource();o.buffer=beep.noise??=(()=>{const b=audio.createBuffer(1,4410,44100),x=b.getChannelData(0);for(let i=0;i<4410;i++)x[i]=(Math.random()*2-1)*(1-i/4410);return b})();d=.1}
  else{o=audio.createOscillator();o.type='triangle';o.frequency.value=440*2**((m-69)/12)}
  g.gain.setValueAtTime(loud,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+d);
  voices.push(o);o.onended=()=>{voices=voices.filter(x=>x!==o)};
}
window.stopMusic=()=>{
  if(!music)return;const phone=$('mstop').dataset.phone;music=0;turn++;cancelAnimationFrame(raf);if(!phone)hush();
  voices.forEach(o=>{try{o.stop()}catch(e){}});voices=[];parts.forEach(p=>p.row&&p.row.classList.remove('on'));
  $('mplay').disabled=$('mtest').disabled=false;$('mstop').disabled=true;lightKey(-1);if(!phone&&wr&&$('glow').checked)color('green');
};
async function playTune(phone){
  if(music||scanning||!phone&&!ready())return;if(!line.length&&!parts.some(p=>p.who==='phone')){tell('Give Furby or the phone at least one track.');return}
  stopChaos();stopSeq();if(listening)stopListening(true);
  const id=music=Date.now(),rate=100/Number($('speed').value),sync=Number($('sync').value),lookahead=150;
  const band=parts.flatMap((p,i)=>p.who==='phone'?p.notes.map(n=>({...n,part:i,band:true})):[]);
  if(phone||band.length){audio=audio||new AudioContext();await audio.resume()}
  // Furby needs time from command to sound, so each command leaves early by the measured delay.
  const list=[...line.map(e=>({...e,go:e.t*1000*rate-(phone?lookahead:e.v.on-sync)})),...band.map(e=>({...e,go:e.t*1000*rate-lookahead}))].sort((a,b)=>a.go-b.go);
  $('mplay').disabled=$('mtest').disabled=true;$('mstop').disabled=false;$('mstop').dataset.phone=phone?'1':'';tell(phone?'Playing on the phone.':'Furby is singing.');
  const start=performance.now()+800,clock=()=>performance.now()-start;let missed=0,lastSend=-1e9;
  const last=Math.max(...list.map(e=>e.t));
  const frame=()=>{if(music!==id)return;roll(clock()/1000/rate);raf=requestAnimationFrame(frame)};frame();
  const flash=(e,delay)=>setTimeout(()=>{if(music!==id)return;const p=parts[e.part];if(e.v&&!p.drum)lightKey(Math.round(e.v.m));if(p.row){p.row.classList.add('on');clearTimeout(p.off);p.off=setTimeout(()=>p.row.classList.remove('on'),160)}},Math.max(0,delay));
  for(const e of list){
    const early=e.go-clock();if(early>0)await wait(early);
    if(music!==id)return;
    const inMs=e.t*1000*rate-clock(),drum=parts[e.part].drum;flash(e,inMs);
    if(e.band)beep(e.p+shift,e.d*rate,audio.currentTime+inMs/1000,drum,.07);
    else if(phone)beep(e.v.m,Math.min(.6,e.d*rate),audio.currentTime+inMs/1000,drum,.2);
    else if(clock()-lastSend>120){lastSend=clock();singVoice(e.v,((Math.round(e.p+shift)%12)+12)%12).then(ok=>{if(!ok&&music===id)missed++})}
  }
  await wait(1800);if(music!==id)return; // let the last note ring
  stopMusic();tell('Finished.'+(missed?' Furby missed '+missed+' notes.':''));
}
$('mplay').onclick=()=>playTune(false);$('mtest').onclick=()=>playTune(true);$('mstop').onclick=()=>{stopMusic();tell('Stopped.')};

/* ---- choosing a song ---- */
let file=null;
function pickSong(){
  if($('song').value==='file'){if(file)setParts(file.map(p=>({...p})));return}
  setParts([{name:'Melody',ch:0,as:'voice',notes:builtin(TUNES[$('song').value]).map(n=>({t:n.t,d:n.d,p:60+STEPS[n.k]}))}]);
}
$('song').append(...Object.keys(TUNES).map(n=>el('option',{value:n,textContent:n})));
$('song').onchange=pickSong;$('band').onchange=()=>{stopMusic();preset()};
$('speed').oninput=()=>{$('speedv').value=$('speed').value+'%'};$('speed').onchange=()=>{$('speed').dataset.slow='';stopMusic();arrange()};
$('sync').oninput=()=>{$('syncv').value=$('sync').value+' ms'};$('sync').onchange=()=>store.set('sync',$('sync').value);
$('sync').value=store.get('sync',0);$('syncv').value=$('sync').value+' ms';
$('voice2').value=store.get('voice','mix');if(!$('voice2').value)$('voice2').value='mix';
$('voice2').onchange=()=>{stopMusic();store.set('voice',$('voice2').value);arrange()};
$('midi').onchange=async()=>{
  const f=$('midi').files[0];if(!f)return;
  try{
    if(f.size>5e6)throw new Error('The file is too large. MIDI files are usually under 1 MB.');
    const raw=parseMidi(await f.arrayBuffer());file=[];
    for(const p of raw){
      const part={name:p.name,ch:p.ch,drum:p.ch===9,as:family(p.prog,p.name)};
      if(part.drum){file.push({...part,notes:p.notes});continue}
      const{tune,rest}=split(p.notes),two=rest.length>p.notes.length*.1;
      file.push({...part,notes:tune,name:p.name+(two?' (top)':'')});
      if(two)file.push({...part,notes:rest,name:p.name+' (chords)',back:true});
    }
    let o=$('song').querySelector('[value=file]');if(!o){o=el('option',{value:'file'});$('song').prepend(o)}
    o.textContent=f.name;$('song').value='file';pickSong();tell('MIDI file ready: '+raw.length+(raw.length===1?' track.':' tracks.'));
  }catch(e){tell(e.message);log('MIDI: '+e.message)}
};

/* ---- scan: Furby makes sounds, the phone measures the pitch of their beginnings ---- */
let scanning=0;
// Pitch of a short piece of sound (McLeod method). Returns {f, c}: frequency and clarity from 0 to 1.
function pitch(x,rate){
  const n=x.length>>1,y=new Float32Array(n);for(let i=0;i<n;i++)y[i]=(x[2*i]+x[2*i+1])/2;
  const sr=rate/2,lo=Math.floor(sr/2000),hi=Math.min(n>>1,Math.ceil(sr/130)),d=new Float32Array(hi+2);
  for(let l=lo-1;l<=hi+1;l++){let a=0,m=1e-9;for(let i=0;i+l<n;i++){a+=y[i]*y[i+l];m+=y[i]*y[i]+y[i+l]*y[i+l]}d[l]=2*a/m}
  let top=0;const peaks=[];
  for(let l=lo,up=false;l<=hi;l++){if(d[l]<=0)up=true;if((up||l>lo)&&d[l]>d[l-1]&&d[l]>=d[l+1]&&d[l]>0){peaks.push(l);top=Math.max(top,d[l])}}
  const l=peaks.find(p=>d[p]>=top*.9);if(!l)return{f:0,c:0};
  const a=d[l-1],b=d[l],c=d[l+1],s=(a-c)/(2*(a-2*b+c)||1);return{f:sr/(l+s),c:b};
}
const QUICK=/\b(la|do|doo|dee|de|da|ooh+|ooo+h?|oh|ah+|aa+h?|woo+h?|hey|wee+|whee|hmm+|mmm*|yee+|sing|singing|whistling|scatting|meow|hum|squeak|yippie|toot|beatbox)\b/i;
function scanList(full){
  const skip=n=>unsafe(n)||n[0]===28||n[0]===75||n[0]===74||(n[0]===27&&n[1]===3)||(n[0]===30&&n[1]===3);
  const rest=ALL.filter(a=>!skip(a.n)&&a.n[0]!==71);
  const chosen=full?rest:[...rest.filter(a=>QUICK.test(a.text)).sort((a,b)=>a.text.length-b.text.length).slice(0,120),...rest.filter(a=>a.n[0]===19),...rest.filter(a=>a.n[0]!==19&&NOISY.test(a.text)&&!QUICK.test(a.text)).sort((a,b)=>a.text.length-b.text.length).slice(0,45)];
  return[...BASE,...chosen.map(a=>a.n)].filter(n=>!(sounds[keyOf(n)]?.[0]>=0)); // silent sounds get another try
}
// Furby's answer to an action: accepted, busy or none.
function waitReply(){
  let hear;const p=new Promise(ok=>{hear=x=>{const m=x.getUint8(0)===0x20&&x.byteLength>1?x.getUint8(1):0;if(m!==0x0c&&m!==0x07)return false;ok(m===0x0c?'accepted':'busy');return true};waiters.push(hear)});
  return Promise.race([p,wait(1500).then(()=>'none')]).finally(()=>{waiters=waiters.filter(w=>w!==hear)});
}
async function scan(full){
  if(scanning||music||!ready())return;
  const list=scanList(full);if(!list.length){tell('Everything in this scan is already measured.');return}
  stopChaos();stopSeq();if(listening)stopListening(true);
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})}
  catch(e){tell(e.name==='NotAllowedError'?'Allow this page to use the microphone.':'The microphone is not available: '+e.message);return}
  const id=scanning=Date.now(),ctx=new AudioContext();await ctx.resume();
  const an=ctx.createAnalyser(),src=ctx.createMediaStreamSource(stream);an.fftSize=2048;src.connect(an);
  // the pitch is measured on a filtered copy without motor hum and hiss
  const an2=ctx.createAnalyser(),hp=ctx.createBiquadFilter(),lp=ctx.createBiquadFilter();an2.fftSize=2048;hp.type='highpass';hp.frequency.value=150;lp.type='lowpass';lp.frequency.value=2500;src.connect(hp).connect(lp).connect(an2);const clean=new Float32Array(2048);
  const buf=new Float32Array(2048),spec=new Float32Array(1024);an.smoothingTimeConstant=0;
  const bright=()=>{an.getFloatFrequencyData(spec);let a=0,b=1e-12;for(let i=6;i<700;i++){const p=10**(spec[i]/10);a+=p*i;b+=p}return a/b*ctx.sampleRate/2048};
  const level=()=>{an.getFloatTimeDomainData(buf);let e=0;for(const x of buf)e+=x*x;return Math.sqrt(e/2048)};
  $('scanq').disabled=$('scanf').disabled=$('mplay').disabled=$('mtest').disabled=true;$('scanstop').disabled=false;$('scanbar').hidden=false;$('scanbar').max=list.length;
  const t0=performance.now();let i=0,found=0,drums=0,silent=0,why='';
  try{
    await wait(400);
    for(;i<list.length&&scanning===id;i++){
      if(!wr){why='Furby disconnected.';break}
      if(document.hidden){why='The scan stops when the page is in the background.';break}
      const n=list[i];let on=0,rows=[],floor=0;
      for(let go=0;go<2&&!on&&scanning===id&&wr;go++){ // a silent sound gets a second chance
        hush();await wait(300);floor=0;for(let k=0;k<4;k++){await wait(15);floor=Math.max(floor,level())}
        const answer=waitReply();await perform(...n);const began=performance.now();rows=[];
        while(performance.now()-began<1200&&scanning===id){
          await wait(10);const t=performance.now()-began-21,r=level(); // 21 ms: middle of the measured window
          if(t<130){floor=Math.max(floor,Math.min(r,floor*2));continue} // Furby is never this fast: that is motor noise
          if(!on){if(r>Math.max(floor*2.2,.004))on=t;else continue}
          an2.getFloatTimeDomainData(clean);const p=pitch(clean,ctx.sampleRate);
          rows.push([Math.round(t-on),+r.toFixed(4),p.f>0?+(69+12*Math.log2(p.f/440)).toFixed(2):0,+p.c.toFixed(2),Math.round(bright())]);
          if(t-on>450)break;
        }
        const code=await answer;if(!on)log('Scan '+keyOf(n)+': silent, reply '+code);
      }
      if(scanning!==id)break;
      const rec=judge(on,rows,floor);if(rec[0]>0)found++;else if(rec[0]===0)drums++;
      if(on){silent=0;traces[keyOf(n)]=[Math.round(on),+floor.toFixed(4),rows]}else silent++;
      // Many silent sounds in a row mean that the phone cannot hear Furby: do not save them as unusable.
      if(on||silent<4)sounds[keyOf(n)]=rec;
      if(silent>=8){for(let k=Math.max(0,i-8);k<=i;k++)if(sounds[keyOf(list[k])]?.[0]===-1)delete sounds[keyOf(list[k])];why='The phone cannot hear Furby. Move it closer and try again.';break}
      if(i%10===9){store.set('sounds2',sounds);store.set('traces',traces)}
      $('scanbar').value=i+1;const left=(performance.now()-t0)/(i+1)*(list.length-i-1)/1000;
      $('scaninfo').textContent=(i+1)+' of '+list.length+', '+found+' notes and '+drums+' drum sounds found. About '+(left<90?Math.round(left)+' seconds':Math.round(left/60)+' minutes')+' left.';
    }
  }finally{
    const stopped=scanning!==id;scanning=0;hush();stream.getTracks().forEach(t=>t.stop());ctx.close();store.set('sounds2',sounds);store.set('traces',traces);
    $('scanq').disabled=$('scanf').disabled=$('mplay').disabled=$('mtest').disabled=false;$('scanstop').disabled=true;$('scanbar').hidden=true;
    buildBank();if(parts.length){drawTracks();arrange()}
    $('scaninfo').textContent=why||(stopped?'Stopped. The results so far are saved, and the next scan continues from here.':'Scan finished: '+found+' notes and '+drums+' drum sounds.');tell(why||'');
  }
}
$('scanq').onclick=()=>scan(false);$('scanf').onclick=()=>scan(true);$('scanstop').onclick=()=>{scanning=0};
$('scanq').textContent='Quick scan, about 5 min';$('scanf').textContent='Full scan, about 40 min';
$('mapsave').onclick=()=>{
  if(!Object.keys(traces).length){tell('Nothing to save yet. Run a scan first.');return}
  const a=el('a',{href:URL.createObjectURL(new Blob([JSON.stringify({furbySounds:2,sounds,traces})],{type:'application/json'})),download:'furby-sounds.json'});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);tell('Sound map saved.');
};
$('mapload').onclick=()=>$('mapfile').click();
$('mapfile').onchange=async()=>{
  const f=$('mapfile').files[0];$('mapfile').value='';if(!f)return;
  try{const d=JSON.parse(await f.text());if(!d||typeof d.sounds!=='object')throw 0;
    if(d.furbySounds!==2){tell('This map is from the first scanner version. Please scan again.');return}
    if(d.traces&&typeof d.traces==='object')for(const[k,v]of Object.entries(d.traces))if(/^\d{1,3}(,\d{1,3}){3}$/.test(k)&&Array.isArray(v)&&Array.isArray(v[2]))traces[k]=v;
    store.set('traces',traces);
    for(const[k,v]of Object.entries(d.sounds))if(/^\d{1,3}(,\d{1,3}){3}$/.test(k)&&Array.isArray(v)&&v.length===6&&v.every(Number.isFinite))sounds[k]=v;
    rejudge();store.set('sounds2',sounds);buildBank();drawTracks();arrange();tell('Sound map loaded.');
  }catch(e){tell('This is not a Furby sound map.')}
};
$('mapclear').onclick=()=>{if(!confirm('Forget your own measurements and use the built-in map?'))return;sounds={...builtIn};traces={};store.set('traces',traces);store.set('sounds2',sounds);buildBank();drawTracks();arrange();tell('Sound map cleared.')};
buildBank();pickSong();
