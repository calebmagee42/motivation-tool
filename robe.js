// The traveler's robe: the one everyone starts in, and the ones that Aurora Nova gives.
// ROBE_KIT holds the cloth, shared with the sky (world.js). Robe draws the traveler up close for the journeys (trail.js).
'use strict';
// shared by every shader in the app
const HUB_COMMON = `
precision highp float;
uniform sampler2D uN, uV; uniform vec2 uS; uniform float uK, uHz;
float ns(vec2 x){ vec2 i=floor(x), f=x-i; f=f*f*(3.-2.*f); vec4 v=texture2D(uV,(mod(i,256.)+.5)/256.); return mix(mix(v.r,v.g,f.x),mix(v.b,v.a,f.x),f.y); }   // blended here, not by the chip: phones round that too coarsely
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*ns(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
`;
const ROBE_KIT = `
float cap(vec3 p, vec3 a, vec3 b, float r0, float r1){ vec3 d=b-a; float h=clamp(dot(p-a,d)/dot(d,d),0.,1.); return length(p-a-d*h)-mix(r0,r1,h); }
float sm(float a, float b, float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float ell(vec3 p, vec3 r){ float k=length(p/r); return (k-1.)*min(r.x,min(r.y,r.z)); }
float side(vec3 q){ return atan(q.x,-q.z); }
vec2 robe(vec3 q, float t, float w, float st){          // one unit tall, seen from behind; y: 1 robe, 2 mantle, 3 hood
  float y=clamp(q.y,0.,.84), k=y/.84, dn=(1.-k)*(1.-k);
  q.x+=dn*(.085+.018*sin(t*2.1)+.012*sin(t*3.7+1.))-w*dn*.05*sin(st); q.z-=w*dn*.03*sin(st*2.);
  float a=side(q), fo=sin(a*9.+1.6*sin(a*2.+.6)+k*1.4+.25*sin(t*1.3))*.5+.5*sin(a*15.+k*2.);
  float r=mix(.185,.082,pow(k,.72))+.028*exp(-y*9.)+fo*.017*(1.-k*.75); float d=(length(q.xz*vec2(1.,1.12))-r)*.62;
  d=max(d,-q.y+.004+.010*sin(a*5.+t*1.7)); d=max(d,q.y-.84);
  float mk=clamp((q.y-.44)/.40,0.,1.), ed=.50-.10*cos(a)+.012*sin(a*5.+.6), mr=mix(.150,.066,pow(mk,1.25))+.012*(sin(a*8.+.8+k)*.6+.4*sin(a*13.))*(1.-mk*.9); float m=max((length(q.xz*vec2(1.,1.18))-mr)*.65,max(ed-q.y,q.y-.835));
  vec3 h=q-vec3(0.,.900,.004); float hd=ell(h,vec3(.068,.094,.078)); hd=sm(hd,cap(q,vec3(0.,.955,-.015),vec3(.004,.83,-.085),.040,.022),.06); hd=sm(hd,ell(q-vec3(0.,.800,-.004),vec3(.092,.055,.082)),.07); hd+=.0035*sin(q.y*120.+cos(a)*5.)*smoothstep(.86,.80,q.y);
  vec2 o=vec2(d,1.); if(m<o.x) o=vec2(m,2.); if(hd<o.x) o=vec2(hd,3.); o.x=min(o.x,sm(m,hd,.05)); return o; }
/* the robes: 1 ivory, 2 midnight, 3 crimson. 0 is the traveler's first one */
vec3 cloth(float r){ return r<.5?vec3(.34,.165,.10):r<1.5?vec3(1.30,1.20,1.04):r<2.5?vec3(.085,.15,.42):vec3(.50,.045,.05); }
vec3 thread(float r){ return r<1.5?vec3(.95,.50,.12):r<2.5?vec3(.86,.88,.96):vec3(1.,.66,.24); }
`;

window.Robe = (() => {
  const FS = HUB_COMMON + ROBE_KIT + `
uniform vec2 uO, uB; uniform vec3 uSun, uAt; uniform float uDay, uLife, uT, uWalk, uStep, uSit, uRobe;
const float F=1.15, CAM=5.2, S=3.5;
vec3 seat(vec3 p){ p/=S; p.y/=mix(1.,.66,uSit); p.xz/=mix(1.,1.30,uSit); return p; }
vec2 map(vec3 p){ float bd=length((p-vec3(0.,1.8,0.))*vec3(1.,.55,1.))-1.35; if(bd>.6) return vec2(bd,1.); vec2 r=robe(seat(p),uT,uWalk,uStep); r.x*=S*mix(1.,.66,uSit); return r; }
float shade(vec3 o, vec3 d){ float s=1.,t=.12; for(int i=0;i<34;i++){ float h=map(o+d*t).x; s=min(s,9.*h/t); t+=clamp(h,.05,1.2); if(s<.02||t>14.) break; } return clamp(s,0.,1.); }
vec3 dusk(vec3 c){ return mix(c*vec3(.62,.36,.40),c,smoothstep(0.,.75,uDay)); }
void main(){
  vec2 px=uO+vec2(gl_FragCoord.x,uB.y-gl_FragCoord.y)/uK; vec3 rd=normalize(vec3((px.x-uS.x*.5)/uS.y,(uHz*uS.y-px.y)/uS.y,F)), ro=vec3(0.,CAM,0.)-uAt;
  vec3 L=normalize(vec3(uSun.x,uSun.y*.9+.16,uSun.z)); float t=8., near=1e3, nt=0., gt=rd.y<0.?-ro.y/rd.y:1e5, pix=1./(uS.y*uK*F); bool hit=false; vec2 h;
  for(int i=0;i<90;i++){ h=map(ro+rd*t); float c=h.x/(t*pix); if(c<near){ near=c; nt=t; } if(h.x<.0006*t*.5){ hit=true; break; } t+=h.x; if(t>24.||t>gt+.05) break; }
  float cov=hit?1.:clamp(1.-near,0.,1.); vec4 o=vec4(0.);
  if(gt<40.){ vec3 g=ro+rd*gt; float e=length(g.xz*vec2(.8,1.)); if(e<11.){ float s=shade(g+vec3(0.,.02,0.),L), ao=0.; ao=clamp(1.-map(g+vec3(0.,.12,0.)).x*2.2,0.,1.); o=vec4(.15,.05,.035,1.)*max((1.-s)*.50*smoothstep(11.,3.,e),ao*.55); } }
  if(cov>0.){ t=hit?t:nt; vec3 q=ro+rd*t; h=map(q); vec2 k=vec2(1.,-1.); float e=.012; vec3 n=normalize(k.xyy*map(q+k.xyy*e).x+k.yyx*map(q+k.yyx*e).x+k.yxy*map(q+k.yxy*e).x+k.xxx*map(q+k.xxx*e).x), a; float sp=0., glo=0.;
    { vec3 u=seat(q); float an=side(u), g=0.; a=cloth(uRobe)*(.96+.08*ns(u.xy*140.));
      if(uRobe>.5){ float w=.005;
        if(h.y<1.5){ g=max(smoothstep(w,0.,abs(u.y-.030)-.008),.8*smoothstep(w*.6,0.,abs(u.y-.056)-.0015)); if(uRobe>1.5&&uRobe<2.5) glo=step(.972,ns(vec2(an*17.,u.y*60.)))*smoothstep(.08,.2,u.y); }
        else if(h.y<2.5){ float ed=.50-.10*cos(an)+.012*sin(an*5.+.6); g=smoothstep(w,0.,abs(u.y-ed-.007)-.005); }
        a=mix(a,thread(uRobe),g); sp=g; }
      }
    float nl=max(dot(n,L),0.), sh=nl>0.?shade(q+n*.05,L):0., ao=clamp(.55+map(q+n*.35).x*1.3,0.,1.)*mix(.55,1.,smoothstep(0.,.7,q.y));
    vec3 am=dusk(mix(vec3(.70,.42,.31),vec3(.58,.60,.57),uLife));
    vec3 c=a*(dusk(vec3(3.,1.85,1.))*nl*sh+am*(.62+.38*n.y)*ao+dusk(vec3(.55,.24,.10))*max(0.,.35-.6*n.y)*ao);
    float fr=pow(1.-max(dot(n,-rd),0.),3.); c+=vec3(1.,.56,.25)*fr*smoothstep(-.5,.7,dot(n,L))*(.35+.9*sh)*(.35+.65*uDay);
    c+=thread(uRobe)*sp*(.10+.8*pow(max(dot(n,normalize(L-rd)),0.),12.)); c+=vec3(.8,.9,1.2)*glo*(.7+.3*sin(uT*2.+q.y*30.));
    c=1.-exp(-c*(1.+c*.6)*1.05); c=mix(c,c*c*(3.-2.*c),.3); o=mix(o,vec4(c,1.),cov); }
  gl_FragColor=o; }`;
  let cv=null, gl=null, prog=null, dead=false, U={};
  function setup(){
    if(gl||dead) return !!gl;
    try {
      cv=document.createElement('canvas'); gl=cv.getContext('webgl',{ antialias:false, alpha:true, premultipliedAlpha:true, preserveDrawingBuffer:true }); if(!gl) throw 0;
      prog=gl.createProgram();
      for(const [t,s] of [[gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'],[gl.FRAGMENT_SHADER,FS]]){ const o=gl.createShader(t); gl.shaderSource(o,s); gl.compileShader(o); if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)||'shader'); gl.attachShader(prog,o); }
      gl.bindAttribLocation(prog,0,'a'); gl.linkProgram(prog); if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw new Error('link'); gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      let s=20491; const nd=new Uint8Array(65536), pk=new Uint8Array(262144); for(let i=0;i<65536;i++){ s=(s*1664525+1013904223)>>>0; nd[i]=s>>>24; }
      for(let y=0;y<256;y++) for(let x=0;x<256;x++){ const o=(y*256+x)*4, at=(a,b)=>nd[((b&255)<<8)+(a&255)]; pk[o]=at(x,y); pk[o+1]=at(x+1,y); pk[o+2]=at(x,y+1); pk[o+3]=at(x+1,y+1); }
      gl.bindTexture(gl.TEXTURE_2D,gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,pk); for(const f of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,f,gl.NEAREST);
      U={}; cv.addEventListener('webglcontextlost',(e)=>{ e.preventDefault(); gl=null; });
      return true;
    } catch(e){ gl=null; dead=true; if(e) console.warn('Robe: no 3D here,',e.message||e); return false; }
  }
  const u=(n)=>n in U?U[n]:(U[n]=gl.getUniformLocation(prog,n));
  return {
    /* draws onto x (a 2D canvas) at the traveler's place. o: { W, H, K, hz, at:[x,y,z], sun, day, life, t, step, walk, sit, robe }; false if it can't */
    draw(x,o){
      if(!setup()) return false; const F=1.15, CAM=5.2, un=F*o.H/o.at[2], fx=o.W/2+o.at[0]*un, fy=o.hz*o.H+CAM*un;
      const x0=Math.max(0,Math.floor(fx-un*11)), x1=Math.min(o.W,Math.ceil(fx+un*1.7)), y0=Math.max(0,Math.floor(fy-un*3.9)), y1=Math.min(o.H,Math.ceil(fy+un*4)); if(x1<=x0||y1<=y0) return true;
      const k=Math.min(2,o.K*1.35), w=Math.round((x1-x0)*k), h=Math.round((y1-y0)*k); if(cv.width!==w||cv.height!==h){ cv.width=w; cv.height=h; }
      gl.viewport(0,0,w,h); gl.uniform1i(u('uV'),0); gl.uniform2f(u('uS'),o.W,o.H); gl.uniform1f(u('uK'),k); gl.uniform1f(u('uHz'),o.hz); gl.uniform2f(u('uO'),x0,y0); gl.uniform2f(u('uB'),w,h); gl.uniform3fv(u('uSun'),o.sun); gl.uniform3fv(u('uAt'),o.at);
      for(const [a,b] of [['uDay',o.day],['uLife',o.life],['uT',o.t],['uWalk',o.walk],['uStep',o.step],['uSit',o.sit],['uRobe',o.robe]]) gl.uniform1f(u(a),b);
      gl.drawArrays(gl.TRIANGLES,0,3); x.drawImage(cv,x0,y0,x1-x0,y1-y0); return true; },
  };
})();
