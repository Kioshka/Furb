'use strict';
// Christmas mode: Furby sings Jingle Bells note by note, says "Ho Ho", shivers and talks about gifts.
// Notes are steps of Furby's own octave (input 71): 0 Do, 1 Re, 2 Mi, 3 Fa, 4 Sol. "-" is a short pause.
const JINGLE='2 2 2 - 2 2 2 - 2 4 0 1 2 - 3 3 3 3 3 2 2 2 2 1 1 2 1 - 4'.split(' ');
const SHOW=[['Ho Ho!',[55,2,15,2]],['song'],['Brrr, too cold!',[56,1,3,0]],['The gift of giving',[15,0,0,9]],['Christmas magic',[55,2,7,4]],['Brrr!',[56,1,3,1]],['We should give a gift too',[58,0,1,1]],['Stars!',[55,2,15,0]]];
const LIGHTS=[[255,0,0],[0,255,0],[255,255,255]],XMAS_MAX=300000;
const today=new Date(),season=today.getMonth()===11||(today.getMonth()===0&&today.getDate()<=6);
let xmasId=0;window.xmasOn=false;

function festive(on){
  document.body.classList.toggle('xmas',on);
  $('snow').replaceChildren(...(on?Array.from({length:26},()=>{
    const f=document.createElement('i'),d=3+Math.random()*5;
    f.style.cssText=`left:${Math.random()*100}%;width:${d}px;height:${d}px;animation-duration:${7+Math.random()*8}s;animation-delay:-${Math.random()*15}s`;return f;
  }):[]));
}
window.stopXmas=()=>{
  if(!xmasOn)return;window.xmasOn=false;xmasId=0;if(endCb)endCb();
  $('joy').hidden=true;$('tree').setAttribute('aria-pressed','false');festive(season);
  color('green');put('note','Merry Christmas! 🎄');online();
};
async function lights(id){ // a slow fade between red, green and white
  for(let k=0;xmasId===id;k++){
    const a=LIGHTS[k%3],b=LIGHTS[(k+1)%3];
    for(let i=0;i<6&&xmasId===id;i++){send(0x14,...a.map((x,j)=>Math.round(x+(b[j]-x)*i/6)));await wait(300)}
  }
}
async function line(n,max){
  const done=new Promise(r=>{endCb=r});
  await send(0x13,0,...n);await Promise.race([done,wait(max)]);
}
window.startXmas=async()=>{
  if(xmasOn||busy||!need())return;
  stopChaos();if(listening)stopListening(true);
  const id=xmasId=Date.now();window.xmasOn=true;
  festive(true);$('joy').hidden=false;$('tree').setAttribute('aria-pressed','true');put('big','🎄');status('feeling festive…');
  lights(id);
  for(let i=0;xmasId===id;i=(i+1)%SHOW.length){
    if(Date.now()-id>XMAS_MAX){stopXmas();return}
    const[text,n]=SHOW[i];
    $('joyt').textContent=n?'🎁 '+text:'🎵 Jingle Bells';
    if(n)await line(n,8000);
    else for(const x of JINGLE){if(xmasId!==id)return;if(x==='-')await wait(350);else await line([71,0,0,Number(x)],2500)}
    if(xmasId===id)await wait(500);
  }
};
$('tree').onclick=()=>xmasOn?stopXmas():startXmas();
$('joystop').onclick=()=>stopXmas();
if(season){
  festive(true);
  if(today.getMonth()===11&&today.getDate()<=25){
    const left=25-today.getDate();
    put('note',left?`🎄 ${left} ${left===1?'day':'days'} until Christmas`:'🎄 Merry Christmas!');
  }
}
