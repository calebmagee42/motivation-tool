// Journeys: the robed figure on the trail, seen from just behind.
// The land ahead is ray-traced once per step of progress (a few rows a frame) with the same buildings, stones and lights
// as the world, then kept as a picture. Only the figure, the dust and the glow are redrawn after that.
'use strict';
const TRAIL_FS = HUB_COMMON + HUB_KIT + `
uniform float uD, uKind, uSize, uOff, uSeed, uLife, uDay, uDone; uniform vec3 uSun, uGlow, uSand; uniform vec4 uCamp[6];
const float F=1.15, CAM=5.2;
float way(float z){ float u=clamp((z-14.)/(uD-14.),0.,1.); return mix(-4.,.18*uD,u)+min(20.,uD*.06)*sin(u*9.+uSeed)*u*(1.-u)*4.; }
float land(vec2 p){
  float dx=abs(p.x-way(p.y)), side=smoothstep(2.+p.y*.02,16.+p.y*.14,dx), away=smoothstep(18.,70.,p.y);
  vec2 q=vec2(p.x+uSeed*37.,p.y+uOff); q+=vec2(ns(q*.017)*26.,ns(q*.013+40.)*34.);
  float f=fract(q.y*.017+q.x*.008), tri=f<.72?f/.72:(1.-f)/.28; tri=tri*tri*(3.-2.*tri)*.5+tri*.5;
  float h=side*away*(tri*(2.4+5.*ns(q*.009+11.))+(ns(q*.05)-.5)*.8)+away*(ns(q*.03+5.)-.5)*.9;
  h+=smoothstep(520.,1100.,p.y)*(ns(p*.0032+uSeed)*70.+ns(p*.011)*12.);
  return h; }
/* the gate at the end of the Long Walk, with the new dawn held between its pillars */
vec2 gate(vec3 q){ float w=mix(.10,.055,clamp(q.y,0.,1.)); float d=bx(vec3(abs(q.x)-.40-.05*q.y,q.y-.55,q.z),vec3(w,.56,w*1.2))*.9;
  d=min(d,bx(q-vec3(0.,.02,0.),vec3(.62,.035,.26))); d=min(d,to(q-vec3(0.,.50,0.),.30,.018)); return mn(vec2(d,1.),vec2(cy((q-vec3(0.,.50,0.)).xzy,.235,.012),14.)); }
float gHere=0.;
vec2 map(vec3 p){
  gHere=land(p.xz); vec2 r=vec2((p.y-gHere)*.6,0.);
  if(uKind>-.5){ vec3 q=p-vec3(way(uD),-.3,uD); float bd=length(q-vec3(0.,uSize*.5,0.))-uSize*.85; if(bd>2.) r=mn(r,vec2(bd,1.)); else { q.xz=rot(uKind>8.5?.1:.45)*q.xz; vec2 m=uKind>8.5?gate(q/uSize):minor(q/uSize,uKind,true); r=mn(r,vec2(m.x*uSize*.85,m.y>13.?14.:1.)); } }
  /* the camps: the loop only finds the closest one, and that one is drawn once after it (see the note at trace() in world.js) */
  { vec2 a=vec2(0.,1e4), f=vec2(0.); float b1=1e5, b2=1e5; for(int i=0;i<6;i++){ vec4 c=uCamp[i]; vec2 w=vec2(way(c.x)+4.6+c.x*.015,c.x); float d=length(p.xz-w)+step(c.x,1.)*1e4; bool near=d<b1; b2=min(b2,max(b1,d)); b1=min(b1,d); a=near?w:a; f=near?c.xy:f; }
    if(b1<5e3){ vec3 q=p-vec3(a.x,land(a),a.y); float bd=length(q)-4.5; if(bd>1.) r=mn(r,vec2(bd,2.)); else {
      vec3 t=q; t.xz=rot(.5)*t.xz; r=mn(r,vec2(max(abs(t.x)*.82+t.y*.57-1.25,abs(t.z)-1.5)*.9,2.)); r=mn(r,vec2(cy(q-vec3(-2.1,1.2,0.),.06,1.25),3.)); r=mn(r,vec2(length(q-vec3(-2.1,2.6,0.))-.26,f.y>.5?15.:3.)); }
      r=mn(r,vec2(max(max(b2-4.5,.3),(b2-b1)*.5),2.)); } }
  return r; }
vec3 dusk(vec3 c){ return mix(c*vec3(.62,.36,.40),c,smoothstep(0.,.75,uDay)); }
vec3 sky(vec3 rd){ float y=clamp(1.-rd.y/.42,0.,1.);
  vec3 c=mix(vec3(.17,.07,.07),vec3(.42,.17,.08),smoothstep(0.,.5,y)); c=mix(c,vec3(.80,.38,.15),smoothstep(.45,.85,y)); c=mix(c,vec3(1.,.62,.30),smoothstep(.8,1.,y));
  vec3 g=mix(vec3(.10,.27,.36),vec3(.40,.52,.48),smoothstep(0.,.6,y)); g=mix(g,vec3(.98,.74,.46),smoothstep(.55,1.,y)); c=dusk(mix(c,g,smoothstep(.15,1.,uLife)*.9));
  float a=acos(clamp(dot(rd,uSun),-1.,1.)); c+=vec3(1.,.58,.26)*(exp(-a*7.)*.55+exp(-a*2.4)*.22); c=mix(c,vec3(1.6,1.25,.85),smoothstep(.058,.052,a));
  float cl=smoothstep(.5,.78,fbm(vec2(rd.x*5.+uSeed,rd.y*24.)))*smoothstep(.02,.12,rd.y); return mix(c,dusk(vec3(.95,.52,.28)),cl*.35); }
vec3 shade(vec2 px){
  vec3 rd=normalize(vec3((px.x-uS.x*.5)/uS.y,(uHz*uS.y-px.y)/uS.y,F)), ro=vec3(0.,CAM,0.), bg=sky(rd), n=vec3(0.,1.,0.), acc=vec3(0.); float t=4., id=-1., e=0., c=-1.;
  /* the way in, then which way the surface faces, from one copy of map() */
  if(rd.y<.6) for(int i=0;i<234;i++){ bool go=c<-.5; if(go&&i>229) break; vec3 k=id<.5?vec3(c>.5&&c<1.5?2.:0.,0.,c>1.5?2.:0.):c<.5?vec3(1.,-1.,-1.):c<1.5?vec3(-1.,-1.,1.):c<2.5?vec3(-1.,1.,-1.):vec3(1.); vec3 q=ro+rd*t; vec2 h=map(q+(go?vec3(0.):k*e));
    if(go){ if(h.x<.0006*t+.003){ id=h.y; if(id>13.) break; c=0.; e=max(.02,.0012*t); } else { t+=h.x; if(t>1500.||(q.y>90.&&rd.y>0.)) break; } }
    else { acc+=id<.5?(c<.5?vec3(gHere):c<1.5?vec3(-gHere,0.,0.):vec3(0.,0.,-gHere)):k*h.x; c+=1.; if(c>(id<.5?2.5:3.5)) break; } }
  vec3 col=bg;
  if(id>13.) col=id>14.5?vec3(2.6,1.7,.8):uGlow*1.25;
  else if(id>-.5){ vec3 q=ro+rd*t; n=normalize(id<.5?vec3(acc.x,e*2.,acc.z):acc);
    if(id<.5){ vec2 rp=vec2(q.x,q.z+uOff); rp+=vec2(ns(rp*.35)*1.5,ns(rp*.22+9.)*2.2); float rip=cos(rp.y*4.2+rp.x*1.5+ns(rp*.12)*5.); n=normalize(n+vec3(.05,0.,.13)*rip*(1.-smoothstep(20.,110.,t))); }
    vec3 L=normalize(vec3(uSun.x,uSun.y*.9+.16,uSun.z)); float nl=max(dot(n,L),0.), sh=0., ao=0., s=1., st=.5; bool sun=nl>0.;
    for(int i=0;i<46;i++){ float m=map(q+(sun?n*max(.08,e*2.)+L*st:n*2.)).x; if(!sun){ ao=clamp(.45+m*.4,0.,1.); break; } s=min(s,12.*m/st); st+=clamp(m,.3,16.); if(s<.01||st>320.||i>42){ sh=clamp(s,0.,1.); sun=false; } }
    vec3 a=uSand*(.86+.28*ns((q.xz+vec2(0.,uOff))*.09));
    if(id<.5){ float dx=abs(q.x-way(q.z)); vec2 w=vec2(q.x,q.z+uOff); float veg=smoothstep(.0,.25,uLife*1.5-.35-ns(w*.05+70.)*.7-.3*smoothstep(3.5,1.5,dx)); a=mix(a,mix(vec3(.22,.44,.09),vec3(.58,.60,.14),ns(w*.09+33.))*(.7+.6*ns(w*2.3)),veg*.9);
      float tr=smoothstep(1.25+t*.004,.5,dx)*smoothstep(uD-4.,uD-26.,q.z); a=mix(a,uSand*1.35+.06,tr*.55); a*=1.-.35*tr*smoothstep(.55,.7,ns(vec2(q.x*2.6,(q.z+uOff)*1.5)))*(1.-smoothstep(25.,60.,t)); }
    else if(id<1.5) a=stone(0.,.3+uLife*.6)*(.7+.5*ns(vec2(dot(q.xz,vec2(.7)),q.y*.4)));
    else if(id<2.5) a=vec3(.80,.55,.36); else a=vec3(.16,.09,.06);
    col=a*(dusk(vec3(2.6,1.6,.85))*nl*sh+dusk(mix(vec3(.62,.36,.27),vec3(.55,.58,.56),uLife))*(.6+.4*n.y)*ao);
    col+=vec3(1.,.55,.25)*pow(1.-max(dot(n,-rd),0.),4.)*(.08+.5*sh)*(id<.5?.5:.8)*(.3+.7*uDay);
    if(id>.5&&id<1.5) col+=uGlow*a*.55*uDone;
    vec3 hz=mix(dusk(mix(vec3(.90,.46,.20),vec3(.92,.70,.45),uLife)),vec3(1.05,.66,.34),exp(-abs(rd.x/rd.z-uSun.x/uSun.z)*2.2)*(.25+.5*uDay));
    col=mix(col,hz,min(.93,1.-exp(-max(t-26.,0.)*.0052))); }
  col=1.-exp(-col*(1.+col*.6)*1.05); return mix(col,col*col*(3.-2.*col),.3);
}
void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=i==0?vec2(.375,.125):i==1?vec2(-.125,.375):i==2?vec2(-.375,-.125):vec2(.125,-.375); vec2 f=gl_FragCoord.xy+o; c+=shade(vec2(f.x/uK,uS.y-f.y/uK)); }
  gl_FragColor=vec4(c*.25+(texture2D(uN,gl_FragCoord.xy/256.).g-.5)*.012,1.); }`;

window.Trail = (() => {
  const F=1.15, CAM=5.2, HZ=.46, AT=14, LEN=374, NEAR=62;          // the figure stands 14 away; the whole road is 374 long
  const lerp=(a,b,t)=>a+(b-a)*t, clamp=(v)=>Math.max(0,Math.min(1,v)), ss=(a,b,v)=>{ v=clamp((v-a)/(b-a)); return v*v*(3-2*v); };
  let view=null, box=null, cfg=null, W=0, H=0, K=1, gl=null, glc=null, prog=null, U={}, dead=false;
  let pic=null, was=null, job=null, baked='', fade=1, walk=false, raf=0, last=0, t0=performance.now(), info={};
  const dist=(p)=>NEAR+14+LEN*(1-p);
  const way=(z,D,seed)=>{ const u=clamp((z-14)/(D-14)); return lerp(-4,.18*D,u)+Math.min(20,D*.06)*Math.sin(u*9+seed)*u*(1-u)*4; };
  const scr=(x,y,z)=>[W/2+x/z*F*H, HZ*H+(CAM-y)/z*F*H];

  /* true: ready. false: no 3D here. null: still getting ready, which can take several seconds on Windows, so nothing waits for it */
  let linking=null;
  function setup(){
    if(gl||dead) return !!gl;
    try {
      if(!linking){
        glc=document.createElement('canvas'); const g=glc.getContext('webgl',{ antialias:false, alpha:false, preserveDrawingBuffer:true }); if(!g) throw 0;
        prog=g.createProgram(); const sh=[[g.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'],[g.FRAGMENT_SHADER,TRAIL_FS]].map(([t,s])=>{ const o=g.createShader(t); g.shaderSource(o,s); g.compileShader(o); g.attachShader(prog,o); return o; });
        g.bindAttribLocation(prog,0,'a'); g.linkProgram(prog); g.flush(); linking={ g, sh, ext:g.getExtension('KHR_parallel_shader_compile') };
      }
      const { g, sh, ext }=linking; if(g.isContextLost()) throw new Error('the graphics card stopped answering'); if(ext&&!g.getProgramParameter(prog,ext.COMPLETION_STATUS_KHR)) return null;
      linking=null; if(!g.getProgramParameter(prog,g.LINK_STATUS)) throw new Error(sh.map((o)=>g.getShaderInfoLog(o)).join('')||'link'); gl=g; gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      let s=20491; const nd=new Uint8Array(256*256*4); for(let i=0;i<nd.length;i++){ s=(s*1664525+1013904223)>>>0; nd[i]=Math.floor(s/4294967296*256); }
      const pk=new Uint8Array(nd.length), at=(a,b)=>nd[(((b&255)<<8)+(a&255))*4]; for(let y=0;y<256;y++) for(let x=0;x<256;x++){ const o=(y*256+x)*4; pk[o]=at(x,y); pk[o+1]=at(x+1,y); pk[o+2]=at(x,y+1); pk[o+3]=at(x+1,y+1); }
      [nd,pk].forEach((d,i)=>{ gl.activeTexture(gl.TEXTURE0+i); gl.bindTexture(gl.TEXTURE_2D,gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,d); for(const f of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,f,gl.NEAREST); });
      U={}; glc.addEventListener('webglcontextlost',(e)=>{ e.preventDefault(); gl=null; job=null; baked=''; });
      return true;
    } catch(e){ gl=null; linking=null; dead=true; if(e) console.warn('Journeys: no 3D here,',e.message||e); return false; }
  }
  const u=(n)=>n in U?U[n]:(U[n]=gl.getUniformLocation(prog,n));

  // what the land looks like for this journey right now
  function plan(){
    const c=cfg, D=dist(c.p), el=lerp(.012,.165,c.sun), l=Math.hypot(.24,el,.6);
    const camps=c.camps.map((m)=>({ z:AT+6+LEN*(m.f-c.p), lit:m.done })).filter((m)=>m.z>11&&m.z<D-24).sort((a,b)=>a.z-b.z).slice(0,6);
    return { c, D, sun:[.24/l,el/l,.6/l], camps, x:way(AT,D,c.seed), dx:way(D,D,c.seed), size:c.kind===9?33:27 };
  }
  let soon=0;
  function begin(){
    const key=JSON.stringify([W,H,K,cfg.key,Math.round(cfg.p*400),cfg.surprise&&!cfg.done?-1:cfg.kind,Math.round(cfg.sun*20),Math.round(cfg.life*20),cfg.camps,cfg.done,cfg.glow,cfg.world]);
    if(key===baked) return; baked=key; job=null; const P=plan();
    const ok=setup(); if(ok===null){ baked=''; clearTimeout(soon); soon=setTimeout(()=>{ if(cfg&&box&&box.isConnected){ begin(); wake(); } },80); return; }
    if(!ok){ flat(P); return; }
    glc.width=Math.round(W*K); glc.height=Math.round(H*K); job={ P, row:0 };
    gl.useProgram(prog); gl.uniform1i(u('uN'),0); gl.uniform1i(u('uV'),1); gl.uniform2f(u('uS'),W,H); gl.uniform1f(u('uK'),K); gl.uniform1f(u('uHz'),HZ);
    gl.uniform1f(u('uD'),P.D); gl.uniform1f(u('uKind'),cfg.surprise&&!cfg.done?-1:cfg.kind); gl.uniform1f(u('uSize'),P.size); gl.uniform1f(u('uOff'),LEN*cfg.p); gl.uniform1f(u('uSeed'),cfg.seed); gl.uniform1f(u('uLife'),cfg.life); gl.uniform1f(u('uDay'),cfg.sun); gl.uniform1f(u('uDone'),cfg.done?1:0);
    gl.uniform3fv(u('uSun'),P.sun); gl.uniform3fv(u('uGlow'),cfg.glow); gl.uniform3fv(u('uSand'),SANDS[(cfg.world||0)%SANDS.length]); const a=[]; for(let i=0;i<6;i++){ const m=P.camps[i]; a.push(m?m.z:0,m&&m.lit?1:0,0,0); } gl.uniform4fv(u('uCamp[0]'),a);
    gl.viewport(0,0,glc.width,glc.height);
  }
  const ROWS=24;
  function step(){
    if(!job||!gl) return; const y0=Math.floor(glc.height*job.row/ROWS), y1=Math.floor(glc.height*(job.row+1)/ROWS);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0,y0,glc.width,y1-y0); gl.drawArrays(gl.TRIANGLES,0,3); gl.disable(gl.SCISSOR_TEST);
    if(++job.row<ROWS) return;
    const c=document.createElement('canvas'); c.width=glc.width; c.height=glc.height; c.getContext('2d').drawImage(glc,0,0); landed(c,job.P); job=null;
  }
  function landed(c,P){
    const on=info.c&&info.c.key===P.c.key&&P.c.p>info.c.p+.001;        // further along the same road: walk there
    was=pic; pic=c; info=P; fade=was&&!cfg.still?0:1; walk=on&&!P.c.haze;
  }
  // no 3D: a plain painted dusk, so the page still reads
  function flat(P){
    const c=document.createElement('canvas'); c.width=Math.round(W*K); c.height=Math.round(H*K); const x=c.getContext('2d'); x.scale(K,K);
    let g=x.createLinearGradient(0,0,0,H*HZ); g.addColorStop(0,'#5A2414'); g.addColorStop(1,'#F0A05A'); x.fillStyle=g; x.fillRect(0,0,W,H);
    [['#C4682F',0],['#A84F20',.12],['#86390F',.3]].forEach(([k,o],i)=>{ x.fillStyle=k; x.beginPath(); x.moveTo(0,H); for(let i2=0;i2<=40;i2++){ const X=W*i2/40; x.lineTo(X,H*(HZ+o)+Math.sin(i2*.21*(i+1)+P.c.seed+i)*H*.02); } x.lineTo(W,H); x.fill(); });
    if(!(P.c.surprise&&!P.c.done)){ const [a,b]=scr(P.dx,0,P.D), h=P.size/P.D*F*H; x.fillStyle='#6A2C12'; x.fillRect(a-h*.3,b-h,h*.6,h); }
    landed(c,P);
  }

  function glow(x,X,Y,r,c,a){ const g=x.createRadialGradient(X,Y,0,X,Y,r); g.addColorStop(0,`rgba(${c},${a})`); g.addColorStop(.35,`rgba(${c},${a*.35})`); g.addColorStop(1,`rgba(${c},0)`); x.fillStyle=g; x.fillRect(X-r,Y-r,r*2,r*2); }
  const rgb=(v)=>v.map((n)=>Math.round(clamp(n/2.6)*175+80)).join(',');
  // without 3D, a painted robed figure, from behind: hood, cloak, and a hem that the wind pulls to the left
  function figure(x,t,mode){
    const [fx,fy]=scr(info.x,0,AT), s=3.5/AT*F*H, day=info.c.sun, go=mode==='walk', sit=mode==='rest', ph=t*5.2;
    x.save(); x.translate(fx,fy);
    x.save(); x.transform(1,0,-.55-(1-day)*.7,.30+(1-day)*.18,0,0); x.fillStyle='rgba(40,12,8,.42)'; x.beginPath(); x.ellipse(0,s*.45,s*.15,s*(sit?.32:.52),0,0,7); x.fill(); x.restore();
    if(go) x.translate(0,-Math.abs(Math.sin(ph))*s*.022); const h=sit?s*.62:s, w=sit?s*.24:s*.17, br=go?0:Math.sin(t*1.7)*s*.004;
    const wind=(k)=>(Math.sin(t*2.1+k)+.5*Math.sin(t*3.7+k*2.3))*s*.018, sway=go?Math.sin(ph)*s*.035:0;
    const cloak=()=>{ x.beginPath(); x.moveTo(0,-h*.86-br);
      x.bezierCurveTo(w*.75,-h*.84-br, w*.92,-h*.52, w*1.02+sway*.5,-h*.03);
      x.quadraticCurveTo(w*.5,h*.025, w*.1+sway,-h*.005); x.quadraticCurveTo(-w*.5,h*.03,-w*1.15+wind(1),-h*.02);
      x.quadraticCurveTo(-w*1.6+wind(2),-h*.05,-w*2.05+wind(3)*1.6,-h*.09+wind(4));
      x.bezierCurveTo(-w*1.35+wind(5),-h*.26,-w*.95,-h*.55,-w*.72,-h*.74); x.quadraticCurveTo(-w*.45,-h*.85,0,-h*.86-br); x.closePath(); };
    const g=x.createLinearGradient(-w*1.2,0,w,0); g.addColorStop(0,'#1A0906'); g.addColorStop(.62,'#2C120B'); g.addColorStop(1,'#5A2613'); x.fillStyle=g; cloak(); x.fill();
    x.save(); cloak(); x.clip(); x.lineWidth=s*.012; x.strokeStyle='rgba(8,2,2,.55)'; for(let i=0;i<4;i++){ const k=-.7+i*.42; x.beginPath(); x.moveTo(w*k*.35,-h*.74); x.quadraticCurveTo(w*k*.7,-h*.4,w*k*1.15+wind(i)-(i<2?w*.35:0),0); x.stroke(); } x.restore();
    x.fillStyle=g; x.beginPath(); x.moveTo(-w*.52,-h*.78); x.bezierCurveTo(-w*.62,-h*.95,-w*.28,-h*1.03-br,w*.06,-h*1.02-br); x.bezierCurveTo(w*.46,-h*1.0,w*.56,-h*.88,w*.5,-h*.77); x.quadraticCurveTo(0,-h*.70,-w*.52,-h*.78); x.fill();
    x.strokeStyle=`rgba(255,190,120,${.35+.5*day})`; x.lineWidth=Math.max(1,s*.014); x.lineCap='round';
    x.beginPath(); x.moveTo(w*.06,-h*1.02-br); x.bezierCurveTo(w*.46,-h*1.0,w*.56,-h*.88,w*.5,-h*.78); x.bezierCurveTo(w*.84,-h*.66,w*.94,-h*.4,w*1.0+sway*.5,-h*.06); x.stroke();
    x.restore();
  }
  function draw(now){
    const x=view.getContext('2d'), t=cfg.still?2:(now-t0)/1000; x.setTransform(K,0,0,K,0,0);
    if(!pic){ const g=x.createLinearGradient(0,0,0,H); g.addColorStop(0,'#6B2A14'); g.addColorStop(.46,'#E8924A'); g.addColorStop(.47,'#B9632E'); g.addColorStop(1,'#7A3414'); x.fillStyle=g; x.fillRect(0,0,W,H); return; }
    const e=ss(0,1,fade), P=info, c=P.c, [dx,dy]=scr(P.dx,0,P.D), dh=P.size/P.D*F*H;
    x.globalAlpha=1; if(e<1&&was){ const z=1+(walk?.10*e:0); x.drawImage(was,(1-z)*dx,(1-z)*HZ*H,W*z,H*z); }
    x.globalAlpha=e; x.drawImage(pic,0,0,W,H);
    x.globalCompositeOperation='lighter';
    for(const m of P.camps) if(m.lit){ const [a,b]=scr(way(m.z,P.D,c.seed)+2.5+m.z*.015,2.6,m.z); glow(x,a,b,Math.max(6,120/m.z*(H/270)*5),'255,190,110',.5+.1*Math.sin(t*3+m.z)); }
    const pu=.85+.15*Math.sin(t*1.1);
    if(!c.surprise||c.done) glow(x,dx,dy-dh*(c.kind===9?.5:.55),dh*(c.kind===9?1.5:.9)+8,rgb(c.glow),(c.done?.42:c.kind===9?.36:.2)*pu);
    x.globalCompositeOperation='source-over';
    if(c.surprise&&!c.done){                                             // something stands there, wrapped in blowing sand
      const near=1-(P.D-60)/LEN; for(let i=0;i<9;i++){ const a=t*.35+i*.7, r=dh*(.34+.10*Math.sin(i*2.1)); x.save(); x.translate(dx+Math.sin(a+i)*dh*.10,dy-dh*(.08+i*.105)); x.scale(1+.25*Math.sin(i*1.7),.62); glow(x,0,0,r*(1.25-i*.06)+3,i%3?'214,140,86':'246,190,130',.62-.02*i); x.restore(); }
      x.globalCompositeOperation='lighter'; glow(x,dx,dy-dh*.45,dh*.42+5,rgb(c.glow),(.28+.3*near)*pu); x.globalCompositeOperation='source-over';
    }
    x.globalAlpha=1; const going=e<1&&walk&&!c.haze;
    if(!Robe.draw(x,{ W, H, K, hz:HZ, at:[P.x,0,AT], sun:P.sun, day:c.sun, life:c.life, t, step:t*5.2, walk:going?ss(0,.12,e)*ss(1,.88,e):0, sit:c.haze?1:0, robe:c.robe||0 })) figure(x,t,c.haze?'rest':going?'walk':'stand');
    if(c.haze){ const n=8; for(let i=0;i<n;i++){ const k=((i/n+t*.018*(1+i%3*.4))%1), X=lerp(W*1.35,-W*.35,k), Y=H*(.30+.62*((i*.37)%1)); x.save(); x.translate(X,Y); x.scale(2.6,1); glow(x,0,0,H*.42,'196,112,62',.30+.30*c.haze); x.restore(); } x.fillStyle=`rgba(170,88,46,${.16+.26*c.haze})`; x.fillRect(0,0,W,H); }
    x.fillStyle='rgba(255,226,196,.55)'; for(let i=0;i<12;i++){ const k=(i*.137+t*(.05+i%4*.014)*(c.haze?2.4:1))%1; x.globalAlpha=.55*Math.sin(k*3.14); x.fillRect(W*(1.05-k*1.1),H*(.52+.42*((i*.29)%1))+Math.sin(t+i)*3,1.2+i%2,1.1); } x.globalAlpha=1;
  }
  function tick(now){
    raf=0; if(!view||!view.isConnected||!cfg) return;
    if(job) step(); if(document.hidden) return;
    const busy=job||fade<1; if(busy||!cfg.still) raf=requestAnimationFrame(tick);
    if(fade>=1&&now-last<32&&!cfg.still) return;
    const dt=Math.min(.05,(now-last)/1000); last=now; if(fade<1) fade=Math.min(1,fade+dt/(walk?2.4:.7)); draw(now);
  }
  const wake=()=>{ if(!raf) raf=requestAnimationFrame(tick); };
  function size(){ if(!box||!view) return; const w=Math.round(box.clientWidth), h=Math.round(box.clientHeight); if(!w||!h) return; const k=Math.min(1.5,window.devicePixelRatio||1);
    if(w!==W||h!==H||k!==K){ W=w; H=h; K=k; view.width=Math.round(W*K); view.height=Math.round(H*K); was=null; if(pic){ info=plan(); } } begin(); wake(); }
  const ro=window.ResizeObserver?new ResizeObserver(()=>{ if(box&&box.isConnected) size(); }):null;
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) wake(); });
  return {
    // el: the empty box to draw in. c: { key, p, kind, surprise, done, sun, life, haze, glow, seed, camps:[{f, done}], still, robe }
    show(el,c){ if(!view){ view=document.createElement('canvas'); view.setAttribute('aria-hidden','true'); } cfg=c; if(info.c&&info.c.key===c.key) info.c={ ...info.c, haze:c.haze, still:c.still, robe:c.robe };
      if(box!==el){ if(ro){ ro.disconnect(); ro.observe(el); } box=el; el.prepend(view); } size(); },
    ready:()=>!!pic&&!job&&fade>=1,
  };
})();
