// Drill pictures. DR.parts are hand-drawn pieces (Excalidraw), DR.d the drills. A picture rests on its setup; Play moves it.
// A player: w = [time, x, y, facing?] stops, p = [from, to, pose]. A ball or cone: starts at a place or at a player, then steps [until, x, y] or [until, 'g' or 'h', player]. A fourth value keeps a rolling ball at one speed, for a curve.
import { make, safe } from './make';
import DR from './pictures.json';

for(const k in DR.d)if(DR.d[k].base)DR.d[k]={...DR.d[DR.d[k].base],...DR.d[k]};
// A coach's own drill has a name that says how to draw it.
const scene=k=>DR.d[k]??(DR.d[k]=make(JSON.parse(k.slice(5)),DR.d));
const lerp=(a,b,u)=>a+(b-a)*u;
function girlAt(g,t){
  const w=g.w;let i=0,f=g.f||1,far=0;
  while(i<w.length-1&&t>=w[i+1][0]){const dx=w[i+1][1]-w[i][1];far+=Math.hypot(dx,w[i+1][2]-w[i][2]);if(w[i][3])f=w[i][3];if(Math.abs(dx)>6)f=Math.sign(dx);i++}
  const a=w[i],b=w[i+1];if(a[3]&&t>=a[0])f=a[3];
  let x=a[1],y=a[2],v=0;
  if(b&&t>a[0]){const u=(t-a[0])/(b[0]-a[0]),dx=b[1]-a[1],n=Math.hypot(dx,b[2]-a[2]);x=lerp(a[1],b[1],u);y=lerp(a[2],b[2],u);v=n/(b[0]-a[0]);far+=n*u;if(Math.abs(dx)>6)f=Math.sign(dx)}
  const p=(g.p||[]).find(q=>t>=q[0]&&t<q[1]);
  return{x,y,f,v,far,pose:v>4?'':p?p[2]:'',at:p?t-p[0]:0};
}
function thingAt(o,G,t){
  const near=(m,i,q)=>{const g=girlAt(G[i],q),p=g.pose;return m==='h'?[g.x+g.f*20,g.y-16]:p==='foot'||p==='taps'?[g.x+g.f*19,g.y-1]:p==='elbow'||p==='knee'?[g.x+g.f*24,g.y-1]:[g.x+g.f*(27+(g.v>4?7*Math.abs(Math.sin(g.far/26)):0)),g.y-1]};
  let at=o[1],pos=typeof at[0]==='string'?at[0]==='c'?[152,84]:near(at[0],at[1],0):at,from=0;
  if(!o[2].length)return typeof at[0]==='string'?near(at[0],at[1],t):pos;
  for(const s of o[2]){
    const q=Math.min(t,s[0]);let r;
    if(s[1]==='c')r=pos;
    else if(typeof s[1]==='string'){const n=near(s[1],s[2],q),u=Math.min(1,(q-from)/.18);r=[lerp(pos[0],n[0],u),lerp(pos[1],n[1],u)]}
    else{const v=(q-from)/(s[0]-from),u=s[3]?v:1-(1-v)**1.5;r=[lerp(pos[0],s[1],u),lerp(pos[1],s[2],u)]}
    if(t<=s[0])return r;pos=r;from=s[0];
  }
  return pos;
}
export const use=(n,a='')=>`<use href="#x-${n}"${a}/>`;
// The things on the field, back to front. Poles and nets are the same in every drill, and so are the nets' names:
// Goal A is always on the left and Goal B on the right, so a coach can call out "shoot at B" in any drill.
const GOAL=(x,n)=>`<g class="goal" role="img" aria-label="Goal ${n}" transform="translate(${x} 228)"><circle r="19" fill="#fff" stroke="#1f2a24" stroke-width="3"/><text y="10" text-anchor="middle" font-size="29" font-weight="700" fill="#10231a">${n}</text></g>`;
const POST=[[70,95],[730,95],[70,535],[730,535]];
export function drill(k,alt){
  const D=scene(k);let n=0;
  const items=[...POST.map(p=>['pole',p,[]]),...D.act].map(a=>a[0]==='g'?`<g data-g="${n++}" style="--j:${a[1].c};--h:${a[1].h};--s:${a[1].s}"><g>${use('l0')}${use('body')}${a[1].fin?use('fin'):''}</g>${a[1].n?`<text y="-34" text-anchor="middle" font-size="25" fill="${a[1].c==='#ffd53d'?'#10231a':'#fff'}" stroke="${a[1].c==='#ffd53d'?'#10231a':'#fff'}" stroke-width=".9">${a[1].n}</text>`:''}</g>`:`<g>${use(a[0])}</g>`).join('');
  return`<svg viewBox="24 0 752 564" role="img" aria-label="${alt||D.alt}" data-k="${safe(k)}" class="drill">${use('field')}${D.st}<g class="nets"><g><g transform="translate(70 315)">${use('net')}</g>${GOAL(49,'A')}</g><g><g transform="translate(730 315) scale(-1 1)">${use('net')}</g>${GOAL(751,'B')}</g></g><g class="ar">${D.ar.map(a=>`<g>${a[1].map(d=>`<path transform="${a[0]}" d="${d}" pathLength="100"/>`).join('')}<path transform="${a[2][0]}" d="${a[2][1]}"/></g>`).join('')}</g>${D.lab}<g class="on">${items}</g><g class="say"></g></svg>`;
}
const dash=(n,u)=>{if(!n)return u>=1?'none':`${100*u} 300`;const s=100/(n-.42);let o='',at=0;while(at<100*u){const l=Math.min(s*.58,100*u-at);o+=`${l} ${s*.42} `;at+=s}return o+'0 300'};
// Draw one moment. t < 0 is the resting picture: start places, every arrow, and what to do.
export function moment(svg,t){
  const D=scene(svg.dataset.k),rest=t<0,q=Math.max(t,0),G=D.act.filter(a=>a[0]==='g').map(a=>a[1]);
  const all=[...POST.map(p=>['pole',p,[]]),...D.act],on=svg.querySelector('.on'),el=svg._el||(svg._el=[...on.children]),ys=[];
  const pop=u=>u<0?0:u<.25?1.25*u/.25:u<.4?1.25-.25*(u-.25)/.15:1;
  all.forEach((a,i)=>{const e=el[i];
    if(a[0]==='g'){
      const g=girlAt(a[1],q),s=.85,[fig,num]=e.children;let r=0,sy=1,up=0,leg=0;
      if(g.v>4)leg=Math.floor(g.far/(g.v>120?19:15))%2+1;
      if(g.v>4)up=leg===1?2:0;
      if(!rest){if(g.pose==='foot')leg=3;if(g.pose==='taps')leg=Math.floor(g.at*4)%2?3:0;if(g.pose==='elbow'){r=34;sy=.86}if(g.pose==='knee'){r=10;sy=.74}if(g.pose==='jump')up=Math.abs(Math.sin(g.at*5.2))*20;if(g.pose==='sway')r=Math.sin(g.at*3.4)*13}
      if(e._leg!==leg){e._leg=leg;fig.firstChild.setAttribute('href','#x-l'+leg)}
      e.setAttribute('transform',`translate(${g.x.toFixed(1)} ${(g.y-up).toFixed(1)}) scale(${s})`);
      fig.setAttribute('transform',`scale(${g.f} ${sy}) rotate(${r.toFixed(1)})`);
      if(num)num.setAttribute('transform',`scale(1 ${sy}) rotate(${(r*g.f).toFixed(1)})`);
      ys.push([g.y,i]);
    }else{
      const[x,y]=thingAt(a,G,q);let r=0,s=1,dy=0;
      if(a[0]==='ball'){r=(x*2.6+y)%360;dy=-9;s=.95}
      if(a[0]==='pole'){s=.88;if(D.pop&&!rest)s*=pop(q-.4-i*.45)}
      if(a[0]==='tall'&&a[3]&&q>a[3]&&!rest){r=Math.min(1,(q-a[3])/.22)*(x<400||a[2].length&&a[2][0][1]>a[1][0]?82:-82);dy=-9}
      e.setAttribute('transform',`translate(${x.toFixed(1)} ${(y+dy).toFixed(1)}) scale(${s.toFixed(3)}) rotate(${r.toFixed(1)})`);
      ys.push([y+(a[0]==='ball'?3:0),i]);
    }});
  const order=ys.sort((a,b)=>a[0]-b[0]).map(y=>y[1]).join();
  if(svg._order!==order){svg._order=order;for(const y of ys)on.append(el[y[1]])}
  if(D.pop)[...svg.querySelector('.nets').children].forEach((e,i)=>{e.style.opacity=rest||q>3.2+i*.6?1:0});
  [...svg.querySelector('.ar').children].forEach((e,i)=>{const a=D.ar[i],u=rest||!a[4]?1:Math.min(1,(q-a[3])/(a[4]-a[3])),old=!rest&&a[4]&&q>a[4]+1.6;
    e.style.opacity=u<=0||old?0:1;const p=[...e.children],h=p.pop();for(const x of p)x.style.strokeDasharray=dash(a[5],Math.max(0,u));h.style.opacity=u>=.97?1:0});
  const s=rest?D.say[0]:D.say.filter(s=>s[0]<=q).pop();
  if(svg._say!==s){svg._say=s;const w=s[2]+34,c=s[3]||'#fff';
    svg.querySelector('.say').innerHTML=`<g transform="translate(${D.sx||0} 0)"><g transform="translate(118 90) scale(.86)">${use('coach')}</g><path d="M166 14Q${166+w/2} 10 ${160+w} 14Q${172+w} 15 ${172+w} 28L${171+w} 52Q${172+w} 66 ${158+w} 66L${166+w/2} 68L170 66Q157 67 157 54L143 46L156 38L156 26Q156 14 166 14Z" fill="${c}" stroke="#1f2a24" stroke-width="2.500" stroke-linejoin="round"/><text x="173" y="50" font-size="29" fill="#10231a">${s[1]}</text></g>`}
}

export const parts=Object.entries(DR.parts).map(([k,v])=>`<g id="x-${k}" stroke-linecap="round" stroke-linejoin="round">${v}</g>`).join('');
export const length=k=>scene(k).T;
