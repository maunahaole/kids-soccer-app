import{use}from'./engine.js';
// Fundamentals pictures. Each skill plays the 3 steps of its tips. Side scenes bend a jointed player; top scenes move a shoe seen from above.
const GY=234,ease=u=>u*u*(3-2*u),mix=(a,b,u)=>typeof a==='number'?a+(b-a)*u:Array.isArray(a)?a.map((v,i)=>mix(v,b[i],u)):u<.5?a:b;
// Frames: [{t, ...values}]. A value left out keeps its last one. lin: move at an even pace into that frame.
const fill=fs=>{let l={};return fs.map(f=>l={lin:0,...Object.fromEntries(Object.entries(l).filter(([k])=>k!=='lin')),...f})};
const at=(fs,t)=>{let i=fs.length-1;while(i>0&&fs[i].t>t)i--;const a=fs[i],b=fs[i+1];if(!b||t<=a.t)return a;const v=(t-a.t)/(b.t-a.t),u=b.lin?v:ease(v),o={};for(const k in a)o[k]=k==='t'||k==='lin'?a[k]:mix(a[k],b[k],u);return o};
const SWING=[[46,26,-40,34],[-40,34,46,26]],STAND=[6,14,-8,12];
// n steps from x0 to x1: feet land in turn and stay put while the body passes over them. first: which foot lands first.
function walk(t0,t1,x0,x1,n,f=1,first='a',o={}){
  const out=[],S=(x1-x0)/n,L=S/2;let lead=first;
  for(let i=0;i<=n;i++){
    const x=x0+S*i,q=lead==='a'?'b':'a';// lead just landed ahead, q is behind
    if(i)out.push({t:t0+(t1-t0)*i/n,x,h:78,l:o.l??9,[lead]:[x+L*.9,0,0],[q]:[x-L*1.1,3,22],m:SWING[lead==='a'?1:0],f,lin:1,...o});
    if(i<n)out.push({t:t0+(t1-t0)*(i+.5)/n,x:x+S/2,h:83,l:o.l??9,[lead]:i||o.go?[x+L*.9,0,0]:[x+4,0,0],[q]:[x+S/2-4*f,15,16],m:[0,30,0,30],f,lin:1,...o});
    lead=q;
  }
  return out;
}
const stand=(x,f=1,o={})=>({t:0,x,h:87,l:0,a:[x+7*f,0,0],b:[x-7*f,0,0],f,m:STAND,k:0,...o});
export const SK={
dribbling:{T:12,cue:'Tiny touches!',rest:5.9,alt:'Seen from above, a foot touches the ball with the inside, the laces and the outside. The ball stays close.',steps:[[0,'Bend and lean over it'],[3,'Soft touch: inside'],[4.7,'Soft touch: laces'],[6.1,'Soft touch: outside'],[7.8,'One step away. Look up!']],n:[1,2,2,2,3],
 sc:[{v:'side',to:3,figures:[{c:'#ffd53d',w:0,fr:[stand(180),{t:.7},{t:1.7,h:69,l:20,a:[196,0,0],b:[168,0,0],m:[52,40,-52,30],k:14},{t:3}]}],ball:[{t:0,x:222,y:0}]},
  {v:'top',to:7.8,shoes:[{fr:[{t:3,x:292,y:128,r:0},{t:3.7,x:251,y:128},{t:3.95,x:240,y:128},{t:4.7,x:178,y:206,},{t:5.1,x:166,y:186},{t:5.35,x:166,y:176},{t:6.1,x:104,y:112},{t:6.6,x:112,y:112},{t:6.85,x:124,y:112},{t:7.8,x:126,y:124}],z:[[3,4.6,'zi'],[4.7,6,'zl'],[6.1,7.8,'zo']],k:.82}],
   ball:[{t:3,x:200,y:112},{t:3.75,x:200,y:112},{t:4.5,x:166,y:112},{t:5.15,x:166,y:112},{t:5.8,x:166,y:96},{t:6.65,x:166,y:96},{t:7.5,x:206,y:94}],lab:[]},
  {v:'side',to:12,figures:[{c:'#ffd53d',w:0,fr:[{t:7.8,x:40,h:80,l:9,a:[50,0,0],b:[30,0,0],f:1,m:[0,30,0,30],k:12},...walk(7.8,11.8,40,320,9),{t:12}],look:[[8.9,9.9],[10.6,11.8]]}],ball:[{t:7.8,x:76,y:0},...[0,1,2,3].flatMap(i=>[{t:8.2+i*.89,x:96+i*62,y:0,lin:1},{t:8.55+i*.89,x:138+i*62,y:0}]),{t:12,x:356,y:0}]}],
 still:{v:'top',shoes:[{at:[200,184,0],z:['zi','zl','zo'],k:.82}],ball:[200,92],lab:[[150,166,'Inside','end'],[252,166,'Outside','start'],[232,98,'Close by','start']]}},
stopping:{T:8.4,cue:'Foot on top of the ball.',alt:'A player steps past the rolling ball with one foot, balances, and puts the other foot on top of the ball.',steps:[[0,'Other foot past the ball'],[3,'Balance on that foot'],[5.2,'Foot on top. Stop!']],n:[1,2,3],
 sc:[{v:'side',to:9,figures:[{c:'#ffd53d',w:1,z:'bs',fr:[{t:0,x:40,h:80,l:9,a:[50,0,0],b:[30,0,0],f:1,m:[0,30,0,30],k:8},...walk(0,1.5,40,142,4,1,'b'),{t:2,x:176,h:80,l:4,a:[150,6,24],b:[184,18,8],k:16},{t:2.6,x:206,h:80,l:0,a:[166,8,26],b:[246,0,0]},{t:3.3,x:226,h:82,l:-2,a:[184,22,24],b:[246,0,0],m:[78,12,-78,-12]},{t:4.1,m:[70,20,-86,-6],l:3},{t:5,m:[82,8,-74,-14],l:-2,a:[188,30,14]},{t:5.8,x:222,h:80,l:-3,a:[222,42,-6],m:[60,20,-60,0]},{t:6.2,a:[222,33,-6]},{t:8.4}]}],ball:[{t:0,x:76,y:0},{t:.8,x:150,y:0,lin:1},{t:2.6,x:205,y:0},{t:6.1,x:226,y:0,lin:1},{t:8.4}]}],
 still:{t:7,lab:[[180,216,'Bottom of','end'],[180,237,'the foot','end']]}},
turning:{T:7.9,cue:'Step on it, pull it back!',alt:'A player puts the bottom of a foot on the ball, pulls it back, turns to follow it and speeds away.',steps:[[0,'Slow down, foot on the ball'],[3.4,'Pull it back and turn'],[5.8,'Speed up and go!']],n:[1,2,3],
 sc:[{v:'side',to:9,figures:[{c:'#ffd53d',w:2,z:'bs',fr:[{t:0,x:50,h:80,l:9,a:[60,0,0],b:[40,0,0],f:1,m:[0,30,0,30],k:8},...walk(0,1.6,50,178,4,1,'a'),{t:2.2,x:206,h:82,l:2,a:[222,46,-4],b:[204,0,0],m:[60,16,-60,0],k:14},{t:2.6,x:208,a:[234,33,-6]},{t:3.5},{t:4.3,x:200,h:78,l:-4,a:[176,33,8],b:[206,0,0]},{t:4.55,x:196,h:80,a:[176,20,8],f:.15},{t:4.85,x:190,h:82,l:3,f:-1,a:[172,0,0],b:[204,0,0],m:STAND,k:8},{t:5.8,x:176,h:76,l:12,a:[156,0,0],b:[192,3,22]},...walk(5.8,8,176,-60,5,-1,'a',{l:15,go:1,k:0}),{t:8.6}]}],ball:[{t:0,x:86,y:0},{t:1.1,x:190,y:0,lin:1},{t:2.2,x:234,y:0},{t:3.5},{t:4.3,x:180,y:0},{t:5.8,x:128,y:0},{t:8,x:-100,y:0,lin:1},{t:8.6}]}],
 still:{t:3,arr:[[205,224,142,224]],lab:[[134,230,'Pull back','end']]}},
shooting:{T:8.6,cue:'Toe down, hit it with your laces!',alt:'A player puts one foot next to the ball, swings the other toe down, and shoots with the laces into the goal.',steps:[[0,'Other foot by the ball'],[2.5,'Toe down, ankle tight'],[4.6,'Laces! Follow through']],n:[1,2,3],
 sc:[{v:'side',to:9,goal:334,figures:[{c:'#ffd53d',w:3,z:'bl',fr:[{t:0,x:28,h:80,l:9,a:[38,0,0],b:[18,0,0],f:1,m:[0,30,0,30],k:8},...walk(0,1.1,28,104,2,1,'b'),{t:1.6,x:142,h:80,l:2,a:[106,16,34],b:[172,0,0],m:[-44,10,56,24],k:16},{t:2.5},{t:3.2,h:77,l:-3,a:[98,40,66],m:[-56,6,66,24]},{t:4.6,a:[96,42,68]},{t:4.86,x:156,h:80,l:8,a:[164,8,44],m:[20,20,-20,20],lin:1},{t:5.15,x:164,h:84,l:-6,a:[222,46,0],m:[56,12,-56,0],k:4,lin:1},{t:5.9},{t:6.7,x:180,h:87,l:0,a:[190,0,0],b:[172,0,0],m:[122,24,-122,-24],k:0},{t:8.6}]}],ball:[{t:0,x:192,y:0},{t:4.84},{t:5.3,x:352,y:44,lin:1},{t:5.5,x:358,y:40},{t:6,x:350,y:0},{t:8.6}]}],
 still:{t:4.85,arr:[[216,214,312,196]],lab:[[262,234,'Laces','middle']]}},
passing:{T:8.6,cue:'Inside of your foot, toe up!',alt:'Seen from above, one foot points at a teammate next to the ball, and the inside of the other foot pushes the ball across.',steps:[[0,'Other foot points at them'],[2.8,'Toe up, ankle tight'],[4.9,'Push through the middle']],n:[1,2,3],
 sc:[{v:'top',to:9,shoes:[{left:1,k:.62,fr:[{t:0,x:44,y:92,r:90},{t:.5},{t:1.5,x:150,y:92,r:90},{t:8.6}],z:[]},{k:.62,fr:[{t:0,x:44,y:172,r:90},{t:1.4},{t:2,x:66,y:172},{t:2.9},{t:3.7,x:72,y:160,r:176},{t:4.9,x:62,y:160},{t:5.2,x:116,y:160,lin:1},{t:5.7,x:166,y:158,r:172},{t:6.6},{t:7.4,x:150,y:164,r:90},{t:8.6}],z:[[3,7,'zi']]},{k:.62,c:'mate',fr:[{t:0,x:352,y:190,r:0},{t:5.9},{t:6.35,x:352},{t:6.7,x:362},{t:8.6}],z:[]}],
   ball:[{t:0,x:156,y:174},{t:5.2},{t:6.35,x:309,y:176,lin:1},{t:6.7,x:319},{t:8.6}],arr:[[1.6,2.8,212,92,300,92]],lab:[[394,128,'Teammate','end']]}],
 still:{t:5.2,arr:[[192,174,296,174]],lab:[[394,128,'Teammate','end'],[118,226,'Inside','middle']]}},
receiving:{T:9,cue:'Soft foot to catch it.',alt:'Seen from above, a player moves in line with the ball, shows it the inside of a foot, and the foot gives as the ball arrives.',steps:[[0,'Get in line with the ball'],[2.7,'Show it the inside, toe up'],[4.8,'Let the foot give, then go']],n:[1,2,3],
 sc:[{v:'top',to:9,shoes:[{left:1,k:.62,fr:[{t:0,x:292,y:160,r:-90},{t:.6},{t:1,x:288,y:186},{t:1.3},{t:1.7,x:292,y:212},{t:2},{t:2.4,x:300,y:240},{t:6.6},{t:7.6,x:262,y:214,r:-78},{t:9}],z:[]},{k:.62,fr:[{t:0,x:284,y:84,r:-90},{t:.3},{t:.7,x:282,y:102},{t:1},{t:1.4,x:284,y:128},{t:1.7},{t:2.1,x:280,y:150},{t:2.7},{t:3.5,x:246,y:164,r:0},{t:4.8},{t:5.5,x:284,y:164},{t:6.2},{t:6.5,x:250,y:160,lin:1},{t:7.4,x:206,y:140,r:-24},{t:9}],z:[[2.9,9,'zi']]}],
   ball:[{t:0,x:-30,y:150},{t:1,x:-30},{t:4.8,x:201,y:158,lin:1},{t:5.5,x:239},{t:6.2},{t:6.5,x:203,y:142,lin:1},{t:7.7,x:92,y:100},{t:9}],arr:[[.4,3.4,30,150,170,150]],lab:[]}],
 still:{t:4.75,arr:[[40,150,170,150],[288,150,344,150]],lab:[[222,196,'Inside','end'],[316,134,'Give','middle']]}},
protecting:{T:10,cue:'Put your body between them and the ball!',alt:'A player turns sideways with the body between a defender and the ball, bends the knees and keeps the ball on the far foot.',steps:[[0,'Get your body in between'],[3.2,'Knees bent, arms out'],[5.8,'Ball on the far foot']],n:[1,2,3],
 sc:[{v:'side',to:10,figures:[{c:'#2b6fd6',w:1,fr:[{t:0,x:14,h:80,l:9,a:[24,0,0],b:[4,0,0],f:1,m:[0,30,0,30],k:0},...walk(.4,2.2,14,124,4,1,'a'),{t:2.7,x:128,h:84,l:4,a:[140,0,0],b:[118,0,0],m:STAND,k:8},{t:3.6},{t:4.1,a:[168,6,-8],l:-4},{t:4.6,a:[140,0,0],l:4},{t:6.2,x:130},{t:6.7,a:[172,6,-8],l:-4},{t:7.2,a:[142,0,0],l:4},{t:8.4,x:142,a:[154,0,0],b:[130,0,0]},{t:10}]},
   {c:'#ffd53d',w:3,fr:[{t:0,x:216,h:86,l:0,a:[206,0,0],b:[224,0,0],f:-1,m:STAND,k:8},{t:.9},{t:1.4,x:220,f:.12,h:80},{t:1.8,x:222,f:1,a:[240,0,0],b:[206,0,0],l:4,h:84},{t:3.2},{t:4,h:66,l:10,a:[254,0,0],b:[202,0,0],m:[70,14,-70,-14]},{t:5.8},{t:6.2,a:[264,29,-6]},{t:6.7,a:[284,29,-4]},{t:7.2,a:[262,29,-8]},{t:7.7,a:[286,29,-4]},{t:8.2,a:[266,29,-8],b:[202,0,0]},{t:8.7,x:232,a:[290,29,-4],b:[214,0,0]},{t:9.3,a:[270,29,-8]},{t:10}]}],
   ball:[{t:0,x:176,y:0},{t:.8},{t:1.9,x:268,y:0},{t:6.2},{t:6.7,x:288},{t:7.2,x:266},{t:7.7,x:290},{t:8.2,x:270},{t:8.7,x:294},{t:9.3,x:274},{t:10}]}],
 still:{t:4.05,lab:[[122,262,'Defender','middle'],[226,262,'You','middle'],[290,262,'Ball','middle']]}},
winning:{T:9.4,cue:'Get close, get low, be patient!',alt:'A player runs up, slows down with small steps, stays low an arm’s length away and pokes the ball when it gets loose.',steps:[[0,'Run fast, then slow down'],[3,'Sideways, low, wait'],[5.6,'Big touch? Poke it!']],n:[1,2,3],
 sc:[{v:'side',to:10,figures:[{c:'#2b6fd6',w:2,fr:[{t:0,x:352,h:80,l:9,a:[342,0,0],b:[362,0,0],f:-1,m:[0,30,0,30],k:8},...walk(0,3,352,322,4,-1,'a',{l:6}),{t:3.4,x:320,h:84,l:4,a:[310,0,0],b:[330,0,0],m:STAND,k:8},{t:4},{t:4.2,a:[300,4,0]},{t:4.5,a:[310,0,0]},{t:5.5},{t:5.75,a:[292,6,0]},{t:6.1,a:[308,0,0]},{t:6.9,l:-6,k:0,m:[30,40,-30,20]},{t:9.4}]},
   {c:'#ffd53d',w:0,fr:[{t:0,x:16,h:80,l:14,a:[26,0,0],b:[6,0,0],f:1,m:[0,30,0,30],k:0},...walk(0,1.2,16,138,3,1,'a',{l:15}),...walk(1.2,2.9,138,176,4,1,'b',{l:4}),{t:3.5,x:180,h:66,l:10,a:[208,0,0],b:[156,0,0],m:[58,20,-58,-6],k:8},{t:4.3,x:182,h:68},{t:5,x:180,h:66},{t:5.9},{t:6.2,x:190,h:70,l:2,a:[222,8,-4],lin:1},{t:6.45,a:[236,8,-2],lin:1},{t:6.9,x:200,a:[222,0,0],b:[176,0,0],m:STAND},{t:7.2},...walk(7.2,8.1,200,256,2,1,'b'),{t:8.6,h:87,l:2,a:[264,0,0],b:[248,0,0],m:STAND},{t:9.4}]}],
   ball:[{t:0,x:318,y:0},{t:2.8,x:284},{t:4.15},{t:4.7,x:276},{t:5.7},{t:6.3,x:247,y:0},{t:7.5,x:292,y:-20},{t:9.4,x:296,y:-20}],lab:[]}],
 still:{t:5,arr:[[60,150,132,150]],lab:[[96,140,'Fast','middle'],[180,262,'Low, wait','middle'],[326,262,'Dribbler','middle']]}}};
const WHO=[['#5b3a21','#f3c9a5'],['#1e1b1b','#8a5a3c'],['#d9a441','#f3c9a5'],['#1e1b1b','#c98f65']];
for(const k in SK)for(const s of SK[k].sc){for(const g of [...s.figures||[],...s.shoes||[]])g.fr=fill(g.fr);if(s.ball)s.ball=fill(s.ball)}
const LG=40,rot=(n,a,x=0,y=0)=>`<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(1)})">${n}</g>`;
// One leg from the hip (0,0) to an ankle, bending at the knee.
function leg(dx,dy,ang,zone){
  const d=Math.min(Math.hypot(dx,dy),LG*2-.5),p=Math.atan2(dx,dy),c=Math.acos(d/(2*LG)),A=p+c,kx=LG*Math.sin(A),ky=LG*Math.cos(A),B=p-c,ax=kx+LG*Math.sin(B),ay=ky+LG*Math.cos(B),D=180/Math.PI;
  return rot(use('sh'),-B*D,kx,ky)+rot(use('bt')+(zone?use(zone):''),ang,ax,ay)+rot(use('th'),-A*D);
}
const arm=(u,f,x,y)=>rot(use('ua')+rot(use('fa'),-f,0,18),-u,x,y);
function figure(g,t){
  const q=at(g.fr,t),s=q.f<0?-1:1,[h,c]=WHO[g.w],hy=GY-12-q.h,look=(g.look||[]).some(([a,b])=>t>=a&&t<b);
  const L=(p,z)=>leg((p[0]-q.x)*s,GY-12-p[1]-hy,p[2],z);
  return`<g transform="translate(${q.x.toFixed(1)} ${GY})">${use('sd')}</g><g transform="translate(${q.x.toFixed(1)} ${hy.toFixed(1)}) scale(${q.f} 1)" style="--j:${g.c};--h:${h};--s:${c}">${rot(arm(q.m[2]+q.l,q.m[3],3,-44),q.l)}${L(q.b)}${rot(use('to'),q.l)}${L(q.a,g.z)}${rot(rot(rot(use('tl'),6+Math.sin(q.x/9)*9,-19,-33)+use('hd'),(look?-12:q.k)-q.l*.5,1,-47)+arm(q.m[0]+q.l,q.m[1],-3,-44),q.l)}</g>`;
}
function shoe(o,q,z){return`<g transform="translate(${q.x.toFixed(1)} ${q.y.toFixed(1)}) rotate(${q.r.toFixed(1)}) scale(${o.left?-o.k:o.k} ${o.k})">${use('top')}${z.map(n=>use(n)).join('')}</g>`}
const lb=([x,y,t,a])=>`<text x="${x}" y="${y}" text-anchor="${a}" font-size="21" fill="#10271a" stroke="#fff" stroke-width="5" paint-order="stroke" stroke-linejoin="round">${t}</text>`;
const arr=(x,y,X,Y,u=1)=>{const n=Math.hypot(X-x,Y-y)*u,a=Math.atan2(Y-y,X-x)*180/Math.PI;return u<=0?'':`<g transform="translate(${x} ${y}) rotate(${a})" fill="none" stroke="#10271a" stroke-width="4"><path d="M0 0Q${n/2} -3 ${n} 0M${n-12} -8L${n} 0L${n-12} 8"/></g>`};
const strip=(t,n)=>`${use('strip')}${n?use('num')+`<text x="27.500" y="33.500" text-anchor="middle" font-size="21" fill="#10231a">${n}</text>`:''}<text x="${n?50:200}" y="34" text-anchor="${n?'start':'middle'}" font-size="${n?23:Math.min(23,756/(t.length+2)).toFixed(1)}" fill="#10231a">${n?t:'“'+t+'”'}</text>`;
export const skill=k=>`<svg viewBox="0 0 400 270" role="img" aria-label="${SK[k].alt}" data-k="${k}" class="drill skill"><g></g><g></g></svg>`;
// Draw one moment. t < 0 is the resting picture with its labels.
export function skillAt(svg,t){
  const S=SK[svg.dataset.k],R=S.still,rest=t<0,q=rest?R.t??0:t,c=rest&&R.v?R:S.sc.find(s=>q<s.to)||S.sc[S.sc.length-1];
  let i=S.steps.length-1;while(i&&S.steps[i][0]>q)i--;
  const v=c.v==='top',bq=rest&&R.v?{x:c.ball[0],y:c.ball[1]}:at(c.ball,q),r=v?21:16;
  if(svg._v!==v){svg._v=v;svg.children[0].innerHTML=use(v?'tbg':'sbg')+use('tuft',v?'':' clip-path="url(#low)"')}
  const ball=`<g transform="translate(${bq.x.toFixed(1)} ${(v?bq.y:GY-r+1-bq.y).toFixed(1)}) scale(${r/12}) rotate(${((bq.x+(v?bq.y:0))*57.3/r%360).toFixed(1)})">${use('ball')}</g>`;
  svg.children[1].innerHTML=(v?ball+c.shoes.map(o=>shoe(o,o.at?{x:o.at[0],y:o.at[1],r:o.at[2]}:at(o.fr,q),o.at?o.z:o.z.filter(z=>q>=z[0]&&q<z[1]).map(z=>z[2]))).join('')
    :(c.goal?`<g transform="translate(${c.goal} ${GY+2})">${use('goal')}</g>`:'')+c.figures.map(g=>figure(g,q)).join('')+ball)
    +(rest?(R.arr||[]).map(a=>arr(...a)).join('')+R.lab.map(lb).join('')+strip(S.cue):(c.arr||[]).map(([a,b,...p])=>q<a||q>b?'':arr(...p,Math.min(1,(q-a)/.6))).join('')+(c.lab||[]).map(lb).join('')+strip(S.steps[i][1],S.n[i]));
  return rest?0:S.n[i];
}
