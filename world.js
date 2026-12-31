// The world: the living 3D sky behind the whole app.
// startHub draws the land once (sun, shadows, monuments, water, trees) into textures, then animates light and air over it.
// startStars draws one star per habit. World (at the bottom) sizes everything to the screen and is what app.js talks to.
'use strict';
// the buildings, stones and lights, shared with the journeys (trail.js)
const HUB_KIT = `
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
float bx(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.); }
vec2 mn(vec2 a, vec2 b){ return a.x<b.x?a:b; }
float cy(vec3 p,float R,float hh){ vec2 d=vec2(length(p.xz)-R,abs(p.y)-hh); return length(max(d,0.))+min(max(d.x,d.y),0.); }
float to(vec3 p,float R,float t){ return length(vec2(length(p.xy)-R,p.z))-t; }
/* the kit of minor buildings, each in a unit box. 14 to 16 are lights in the colour of the category they serve */
vec2 minor(vec3 q, float k, bool on){
  float d=1e5; vec2 l=vec2(1e5,1.); float A=on?14.:1., B=on?15.:1., C=on?16.:1.;
  if(k<.5){ /* observatory */ vec3 o=q-vec3(0.,.34,0.); d=max(length(o)-.37,-o.y); d=max(d,-bx(o-vec3(-.03,.27,-.22),vec3(.055,.24,.34))); d=min(d,cy(q-vec3(0.,.16,0.),.35,.18)); d=min(d,cy(q-vec3(0.,.33,0.),.41,.022)); d=min(d,cy(q-vec3(0.,.02,0.),.47,.04)); l=vec2(max(length(o)-.29,-o.y),A); }
  else if(k<1.5){ /* ziggurat */ for(int i=0;i<4;i++){ float f=float(i); d=min(d,bx(q-vec3(0.,.09+.19*f,0.),vec3(.52-.125*f,.10,.52-.125*f))); } d=min(d,bx(vec3(q.x,q.y-.30,q.z+.36-q.y*.62),vec3(.075,.32,.06))); l=vec2(min(bx(q-vec3(0.,.375,0.),vec3(.283,.016,.283)),bx(q-vec3(0.,.79,0.),vec3(.10,.035,.10))),B); }
  else if(k<2.5){ /* stone circle */ float a=atan(q.z,q.x), n=6.2832/8.; float c=floor(a/n+.5); a-=c*n; float R=length(q.xz); vec3 o=vec3(R*cos(a)-.50,q.y-.30-.05*sin(c*2.4),R*sin(a)); d=bx(o,vec3(.05,.32,.085))-.015; vec3 o2=vec3(o.x,q.y-.66,R*sin(a)); if(abs(c)<2.5&&abs(c)>.5) d=min(d,bx(o2,vec3(.06,.035,.18))-.01); d=min(d,cy(q-vec3(0.,.02,0.),.16,.05)); l=vec2(length(q-vec3(0.,.24,0.))-.085,C); }
  else if(k<3.5){ /* library: serves two categories, so it carries both lights */ d=min(bx(q-vec3(0.,.03,0.),vec3(.62,.045,.40)),bx(q-vec3(0.,.09,0.),vec3(.56,.035,.35))); d=min(d,bx(q-vec3(0.,.62,0.),vec3(.56,.055,.35))); float w=.52*(1.-clamp((q.y-.67)/.17,0.,1.)); d=min(d,bx(q-vec3(0.,.74,0.),vec3(max(w,.02),.075,.31))*.7); float fx=q.x-clamp(floor(q.x/.16+.5),-3.,3.)*.16; d=min(d,cy(vec3(fx,q.y-.35,abs(q.z)-.28),.040,.24)); d=min(d,bx(q-vec3(0.,.35,0.),vec3(.36,.25,.13))); l=vec2(min(bx(q-vec3(0.,.545,0.),vec3(.50,.014,.22)),bx(q-vec3(0.,.668,0.),vec3(.572,.014,.362))),A); }
  else if(k<4.5){ /* gate */ vec3 o=vec3(abs(q.x)-.30,q.y-.40,q.z); float w=mix(.13,.085,clamp(q.y/.8,0.,1.)); d=bx(o,vec3(w,.42,w*1.1))*.9; d=min(d,bx(vec3(q.x,q.y-.86-.10*q.x*q.x,q.z),vec3(.56,.05,.13))*.9); d=min(d,bx(q-vec3(0.,.68,0.),vec3(.40,.032,.07))); l=vec2(bx(q-vec3(0.,.79,0.),vec3(.40,.014,.10)),B); }
  else if(k<5.5){ /* tiered shrine */ for(int i=0;i<4;i++){ float f=float(i), y=.20+.215*f, w=.42-.085*f; vec3 o=q-vec3(0.,y,0.); o.y-=.10*max(abs(o.x),abs(o.z))*max(abs(o.x),abs(o.z))/w; d=min(d,bx(o,vec3(w,.022,w))*.85); d=min(d,bx(q-vec3(0.,y-.10,0.),vec3(w*.58,.10,w*.58))); } l=vec2(min(length(q-vec3(0.,.97,0.))-.045,bx(q-vec3(0.,.33,0.),vec3(.202,.045,.07))),C); }
  else if(k<6.5){ /* armillary */ d=min(bx(q-vec3(0.,.05,0.),vec3(.24,.07,.24)),cy(q-vec3(0.,.17,0.),.05,.10)); vec3 o=q-vec3(0.,.62,0.); d=min(d,to(o,.37,.032)); vec3 u=o; u.xz=rot(1.25)*u.xz; d=min(d,to(u,.33,.026)); u=o; u.yz=rot(1.15)*u.yz; d=min(d,to(u,.345,.026)); l=vec2(length(o)-.105,A); }
  else if(k<7.5){ /* aqueduct */ d=bx(q-vec3(0.,.40,0.),vec3(.74,.40,.095)); float fx=mod(q.x+.245,.49)-.245; float ar=min(bx(vec3(fx,q.y-.22,q.z),vec3(.165,.26,.3)),length(vec2(fx,q.y-.46))-.165); d=max(d,-ar); d=min(d,bx(q-vec3(0.,.83,0.),vec3(.77,.04,.13))); l=vec2(bx(q-vec3(0.,.885,0.),vec3(.74,.018,.06)),B); }
  else { /* lantern shrine */ d=cy(vec3(abs(q.x)-.25,q.y-.38,abs(q.z)-.25),.038,.36); d=min(d,bx(q-vec3(0.,.03,0.),vec3(.38,.05,.38))); d=min(d,bx(q-vec3(0.,.76,0.),vec3(.40,.03,.40))); float w=.30*(1.-clamp((q.y-.78)/.24,0.,1.)); d=min(d,bx(q-vec3(0.,.88,0.),vec3(w+.01,.11,w+.01))*.6); l=vec2(length(q-vec3(0.,.42,0.))-.12,C); }
  return mn(vec2(d,1.),l);
}
/* the lights and stones a building can be given; 0 is the one it starts with */
vec3 lamp(float k){ return k<1.5?vec3(2.6,1.15,.42):k<2.5?vec3(2.6,2.,1.15):k<3.5?vec3(.62,1.7,1.95):k<4.5?vec3(2.5,.62,.95):k<5.5?vec3(1.35,.75,2.6):k<6.5?vec3(.5,2.1,1.):vec3(2.1,2.15,2.3); }
vec3 own(float r){ return r<.5?vec3(.62,1.7,1.95):r<1.5?vec3(2.6,1.15,.42):vec3(2.6,2.,1.15); }
vec3 stone(float k, float l){ return k<.5?mix(vec3(.50,.27,.165),vec3(.86,.70,.54),l):k<1.5?mix(vec3(.72,.58,.44),vec3(1.02,.95,.84),l):k<2.5?mix(vec3(.13,.10,.10),vec3(.22,.22,.25),l):k<3.5?mix(vec3(.56,.17,.08),vec3(.82,.36,.22),l):mix(vec3(.15,.27,.20),vec3(.32,.56,.44),l); }
`;
const HUB_LAND = HUB_COMMON + HUB_KIT + ROBE_KIT + `
uniform float uRobe;

uniform vec4 uRing, uPil, uSpi, uMan;
uniform vec3 uL, uRise, uLit, uSand; uniform float uWorld; uniform vec4 uLake; uniform float uLife;
#ifndef NSUB
#define NSUB 9
#endif
uniform vec4 uSub[NSUB]; uniform vec4 uSubR[NSUB]; uniform vec3 uMonS, uMonL; uniform vec3 uThird;
uniform float gMan, gSub[NSUB];   /* how high the sand is under the traveler and under each minor building (worked out in ground(), below) */
/* each category owns a third of the view: its own growth decides how green that third is */
float localLife(vec2 p){ float a=p.x/max(p.y,20.)*1.15*uS.y/uS.x+(ns(p*.05+17.)-.5)*.16+(ns(p*.016+4.)-.5)*.12; vec3 d=(vec3(a)-vec3(-.333,0.,.333))/.20; vec3 w=exp(-d*d)+.01; w/=w.x+w.y+w.z; return mix(uLife,dot(w,uThird),.62); }
#define WL mix(-6.,.45,smoothstep(.12,.42,uLife))
const float F=1.15;
const float CAM=9.;
float flatAt(vec2 p, vec4 m, float r){ return smoothstep(r*.5, r*1.6, length((p-m.xy)*vec2(1.,.8))); }
float land(vec2 p){
  vec2 q=p+vec2(ns(p*.017)*26., ns(p*.013+40.)*34.)+uWorld*vec2(61.,143.);
  float s=q.y*.021+q.x*.006, f=fract(s);
  float tri=f<.72? f/.72 : (1.-f)/.28;
  tri=tri*tri*(3.-2.*tri)*.5+tri*.5;
  float amp=2.+3.4*ns(p*.009+11.);
  float h=tri*amp + (ns(p*.05)-.5)*.7;
  h*=smoothstep(52.,120.,p.y);
  float far=smoothstep(420.,1000.,p.y);
  h+=far*(ns(p*.0032+3.)*34.+ns(p*.011)*7.);
  h+=1.5;
  float fl=min(min(flatAt(p,uRing,uRing.z*1.1),flatAt(p,uPil,uPil.z*.62)),flatAt(p,uSpi,uSpi.z*.38));
  float md=0.; { vec3 k=1.-uRise; float nn=.55+.9*ns(p*.06+5.);
    md+=k.x*uRing.z*.20*exp(-pow(length((p-uRing.xy)*vec2(1.,1.3))/(uRing.z*1.25),2.))*nn;
    md+=k.y*uPil.z*.10*exp(-pow(length(p-uPil.xy-vec2(uPil.z*.12,0.))/(uPil.z*.36),2.))*nn;
    md+=k.z*uSpi.z*.10*exp(-pow(length(p-uSpi.xy+vec2(uSpi.z*.08,0.))/(uSpi.z*.28),2.))*nn; }
  h=mix(1.5,h,fl)+md;
  float gs=smoothstep(.12,.62,uLife);
  float ld=length((p-uLake.xy)/(uLake.zw*(.35+.65*gs)))+(ns(p*.035+60.)-.5)*.55+(ns(p*.11+13.)-.5)*.16;
  h-=gs*8.*smoothstep(1.12,.45,ld);
  float zc=uMan.y+7.*sin(p.x*.045+1.)+3.*sin(p.x*.11);
  float d=p.y-zc;
  float w=d<0.? mix(1.-smoothstep(0.,1.,-d/34.),max(0.,1.+d/34.),.55) : mix(1.-smoothstep(0.,1.,d/15.),max(0.,1.-d/15.),.7);
  float dx=(p.x-uMan.x)/uRing.w; float crest=uMan.w*(1.+.10*sin(dx*2.+.6)-mix(.42*(1.-smoothstep(1.5,2.6,dx)),1.05,gs)*smoothstep(.25,1.1,dx)+.30*smoothstep(-.5,-1.5,dx));
  return h+w*crest;
}
vec2 objs(vec3 p){
  vec2 r=vec2(1e5,0.);
  { vec3 q=p-vec3(uRing.x,0.,uRing.y); float R=uRing.z; q.xy=rot(.13*(1.-uRise.x))*q.xy; q.y+=R*.66*(1.-uRise.x);
    float bd=length(q-vec3(0.,R*.8,0.))-R*1.35;
    if(bd>R*.3) r=mn(r,vec2(bd,1.)); else {
      q.y-=R*.86; q.xz=rot(.42)*q.xz;
      float a=atan(q.y,q.x), l=length(q.xy);
      float seg=abs(fract(a*24./6.2832)-.5);
      float g=smoothstep(.47,.5,seg)*.05*R*.35;
      vec2 c=abs(vec2(l-R,q.z))-vec2(R*.155-g,R*.13-g);
      float d=length(max(c,0.))+min(max(c.x,c.y),0.);
      vec2 c2=abs(vec2(l-R,q.z))-vec2(R*.205,R*.07);
      d=min(d,length(max(c2,0.))+min(max(c2.x,c2.y),0.));
      r=mn(r,vec2(d*.9,1.));
      vec2 e=vec2(l-R*.79,q.z); r=mn(r,vec2(length(e)-R*.018,4.));
      vec3 b=q+vec3(0.,R*.86,0.); b.x=abs(b.x)-R*.78;
      r=mn(r,vec2(bx(b,vec3(R*.22,R*.2,R*.27)),1.));
    } }
  { vec3 q=p-vec3(uPil.x,0.,uPil.y); float h=uPil.z; q.xy=rot(-.10*(1.-uRise.y))*q.xy; q.y+=h*.44*(1.-uRise.y);
    float bd=bx(q-vec3(0.,h*.5,0.),vec3(h*.42,h*.56,h*.42));
    if(bd>h*.15) r=mn(r,vec2(bd+.5,2.)); else {
      q.xz=rot(-.5)*q.xz;
      float d=bx(q-vec3(0.,h*.5,0.),vec3(h*.15,h*.5,h*.125));
      d=min(d,bx(q-vec3(-h*.05,h*.36,0.),vec3(h*.155,h*.36,h*.155)));
      float fx=mod(q.x+h*.04,h*.08)-h*.04;
      d=max(d,-bx(vec3(fx,q.y-h*.36,abs(q.z)-h*.165),vec3(h*.016,h*.26,h*.03)));
      d=max(d,-bx(q-vec3(h*.03,h*1.,0.),vec3(h*.03,h*.085,h*.3)));
      d=max(d,-bx(q-vec3(0.,h*.845,0.),vec3(h*.4,h*.006,h*.4)));
      d=min(d,bx(q-vec3(0.,h*.03,0.),vec3(h*.25,h*.05,h*.22)));
      d=min(d,bx(q-vec3(0.,0.,0.),vec3(h*.32,h*.035,h*.29)));
      r=mn(r,vec2(d,2.));
      r=mn(r,vec2(bx(q-vec3(0.,h*.845,0.),vec3(h*.1505,h*.006,h*.1255)),5.));
    } }
  { vec3 q=p-vec3(uSpi.x,0.,uSpi.y); float h=uSpi.z; q.xy=rot(.13*(1.-uRise.z))*q.xy; q.y+=h*.46*(1.-uRise.z);
    float bd=bx(q-vec3(0.,h*.52,0.),vec3(h*.24,h*.56,h*.24));
    if(bd>h*.12) r=mn(r,vec2(bd+.5,3.)); else {
      q.xz=rot(.62)*q.xz;
      float y=clamp(q.y/h,0.,1.);
      float w=h*mix(.095,.010,pow(y,.82));
      vec3 b=vec3(abs(q.x)-w*.62,q.y-h*.48,q.z);
      float d=bx(b,vec3(w*.46,h*.48,w*.95));
      float w2=h*mix(.15,.0,clamp(q.y/(h*.42),0.,1.));
      d=min(d,bx(vec3(q.x,q.y-h*.2,q.z),vec3(w2*.35,h*.2,w2+.01)));
      d=min(d,bx(q-vec3(0.,h*.02,0.),vec3(h*.15,h*.035,h*.15)));
      d=min(d,bx(q-vec3(0.,0.,0.),vec3(h*.195,h*.022,h*.195)));
      r=mn(r,vec2(d*.86,3.));
      r=mn(r,vec2(bx(q-vec3(0.,h*.63,0.),vec3(w*.13,h*.31,w*.5))*.86,6.));
      r=mn(r,vec2(length(q-vec3(0.,h*1.,0.))-h*.013,6.));
    } }
  /* the minor buildings. The loop only finds the closest one, and that one is drawn once after it: Windows writes every pass
     of a loop out in full, so drawing them inside it takes minutes to prepare */
  if(p.y<30.){ vec4 b=vec4(0.); float g=0., n=0., b1=1e5, b2=1e5; for(int i=0;i<NSUB;i++){ vec4 c=uSub[i]; float h=abs(c.z), bd=length(p-vec3(c.x,gSub[i]-.3+h*.5,c.y))-h*.82+step(h,.2)*1e5; bool near=bd<b1; b2=min(b2,max(b1,bd)); b1=min(b1,bd); b=near?c:b; g=near?gSub[i]:g; n=near?float(i):n; }
    if(b1>1.5) r=mn(r,vec2(b1,1.)); else { float h=abs(b.z), up=fract(b.w), k=floor(b.w); vec3 q=p-vec3(b.x,g-.3,b.y);
      q.y+=h*.62*(1.-up); q.xy=rot(.12*(1.-up)*(b.x>0.?1.:-1.))*q.xy; q.xz=rot(k<.5?.12:.5+b.x)*q.xz;
      vec2 m=minor(q/h,k,up>.42); m.y=m.y>13.5?5000.+2.*n+(q.x<0.?0.:1.):1000.+n;   /* which building this is, so it can have its own stone and light */
      r=mn(r,vec2(m.x*h*.9,m.y)); r=mn(r,vec2(max(b2>1.5?b2:.3,(b2-b1)*.5),1.)); } }   /* never step past the point where another becomes the closest */
  { float gy=gMan; vec3 q=p-vec3(uMan.x,gy,uMan.y-1.);
    float bd=length(q-vec3(0.,1.,0.))-1.6;
    if(bd>1.) r=mn(r,vec2(bd,7.)); else {
      r=mn(r,vec2(robe(q/1.9,1.2,0.,0.).x*1.7,7.));
    } }

  return r;
}
vec2 trees(vec3 p, float g){
  const float C=25.; vec2 c=floor(p.xz/C); vec2 f=p.xz-(c+.5)*C; vec2 w=C*.5-abs(f); float wall=min(w.x,w.y)+1.1;
  vec2 k=(c+.5)*C; vec4 h=texture2D(uN,(c+vec2(17.5,40.5))/256.);
  float dn=smoothstep(.22,1.,localLife(k))*.62; if(h.r>dn||k.y<74.||k.y>520.) return vec2(wall,8.);
  if(length((k-uLake.xy)/uLake.zw)<1.12||min(min(flatAt(k,uRing,uRing.z),flatAt(k,uPil,uPil.z*.42)),flatAt(k,uSpi,uSpi.z*.34))<.5) return vec2(wall,8.);
  for(int i=0;i<NSUB;i++) if(abs(uSub[i].z)>.2&&(length(k-uSub[i].xy)<17.||(k.y<uSub[i].y&&abs(k.x/k.y-uSub[i].x/uSub[i].y)<.028+9./k.y))) return vec2(wall,8.);
  float S=(5.2+5.*h.g)*smoothstep(h.r,h.r+.16,dn+.05); if(S<.8) return vec2(wall,8.);
  vec3 q=vec3(f.x-(h.b-.5)*5.,p.y-g,f.y-(h.a-.5)*5.);
  float tr=length(vec2(q.x-.12*q.y*(h.b-.5),q.z))-S*.045*(1.3-.6*clamp(q.y/S,0.,1.)); tr=max(tr,q.y-S*.95);
  float d;
  if(h.a>.45){ d=length((q-vec3(0.,S*1.02,0.))*vec3(1.,2.1,1.))-S*.78; d=min(d,length((q-vec3(S*.36,S*.80,S*.1))*vec3(1.,2.1,1.))-S*.46); d=min(d,length((q-vec3(-S*.40,S*.86,-S*.1))*vec3(1.,2.2,1.))-S*.42); d*=.5; }
  else { float y=clamp(q.y/(S*2.),0.,1.); d=(length(q.xz)-S*.27*sin(3.1416*pow(y,.62))-.05); d=max(d,abs(q.y-S*1.02)-S)*.8; if(q.y>S*1.85) d=max(d,length(q.xz)-.2); }
  d+=(ns(q.xy*1.3+c)+ns(q.zy*1.5+c.yx)-1.)*S*.085;
  vec2 r=mn(vec2(d,8.),vec2(tr,9.)); r.x*=.8; return r.x<wall?r:vec2(wall,8.);
}
float gHere=0.;   // the sand's height at the last point measured
vec2 map(vec3 p){ vec2 o=objs(p); float g=land(p.xz); gHere=g; o=mn(o,vec2((p.y-g)*.62,0.));
  if(uLife>.2&&p.z<530.&&p.z>60.) if(p.y<g+24.) o=mn(o,trees(p,g)); else o.x=min(o.x,max(1.,p.y-g-22.));
  return o; }
float water(vec3 ro, vec3 rd){ return rd.y<0.&&uLife>.13? (WL-ro.y)/rd.y : 1e6; }
vec3 corner(float c){ return c<.5?vec3(1.,-1.,-1.):c<1.5?vec3(-1.,-1.,1.):c<2.5?vec3(-1.,1.,-1.):vec3(1.); }
/* Windows prepares every copy of map() separately, and with eleven of them that took minutes. So there are only two: one loop here for
   finding what a ray hits and which way that surface faces, and one in lit() for its shadow and the soft shade in corners */
float trace(vec3 ro, vec3 rd, float t, float tm, out float id, out vec3 n){
  float e=0., c=-1.; vec3 acc=vec3(0.); id=0.; n=vec3(0.,1.,0.);
  for(int i=0;i<325;i++){ bool go=c<-.5; vec3 k=id<.5?vec3(c>.5&&c<1.5?2.:0.,0.,c>1.5?2.:0.):corner(c); vec2 h=map(ro+rd*t+(go?vec3(0.):k*e));
    if(go){ bool hit=h.x<.00035*t+.002; if(hit) id=h.y; else t+=h.x;
      if(hit||i>318){ c=0.; e=max(.02,.0011*t); } else if(t>tm||(ro.y+rd.y*(t-h.x)>140.&&rd.y>0.)){ id=-1.; break; } }
    else { acc+=id<.5?(c<.5?vec3(gHere):c<1.5?vec3(-gHere,0.,0.):vec3(0.,0.,-gHere)):k*h.x; c+=1.; if(c>(id<.5?2.5:3.5)) break; } }
  if(id>-.5) n=normalize(id<.5?vec3(acc.x,e*2.,acc.z):acc);
  return t; }
vec3 lit(vec3 q, vec3 rd, float id, float t, vec3 n){
  float sk=id<1.5?uMonS.x:id<2.5?uMonS.y:uMonS.z;
  if(id>4999.){ float n=floor((id-5000.)*.5+.01), sd=id-5000.-2.*n; vec4 b=vec4(0.); for(int i=0;i<NSUB;i++) if(abs(float(i)-n)<.5) b=uSubR[i]; return b.w>.5?lamp(b.w):own(sd<.5?b.x:b.y); }
  if(id>999.){ for(int i=0;i<NSUB;i++) if(abs(float(i)-id+1000.)<.5) sk=uSubR[i].z; id=1.; }
  float e=max(.02,.0011*t), veg=0.;
  if(id<.5){
    float ld=length((q.xz-uLake.xy)/uLake.zw); float nv=ns(q.xz*.045+70.)*.6+ns(q.xz*.16+8.)*.4;
    float ll=localLife(q.xz); veg=smoothstep(0.,.22,ll*1.75-.42-nv*.62-.16*max(0.,ld-1.)*(1.-ll))*smoothstep(WL+.10,WL+.7,q.y)*smoothstep(.55,.8,n.y);
    float nr=(1.-smoothstep(25.,150.,t));
    vec2 rp=q.xz+vec2(ns(q.xz*.35)*1.5,ns(q.xz*.22+9.)*2.2);
    float rip=cos(rp.y*4.6+rp.x*1.7+ns(q.xz*.12)*5.); rip=rip*.5+.5*rip*abs(rip);
    n=normalize(n+vec3(.05,0.,.115)*rip*nr*(1.-veg)*(.25+.75*smoothstep(.30,.62,ns(q.xz*.06+21.)))+vec3(ns(q.xz*9.)-.5,0.,ns(q.xz*9.+30.)-.5)*mix(.16*nr,.75*(1.-smoothstep(60.,260.,t)),veg));
  }
  float nl=max(dot(n,uL),0.); if(veg>.01||id>7.5) nl=mix(nl,max(0.,dot(n,uL)*.6+.4),id>7.5?.8:veg*.6);
  float sh=0., ao=0., w=1., st=.6, s=1., c=0.; bool sun=nl>0.; vec3 so=n*max(.08,e*2.)+uL*(id>7.5?1.2:0.);
  for(int i=0;i<75;i++){ float d=(c+1.)*(id<.5?1.1:1.3)+e; vec3 o=sun?so+uL*st:n*d; float m=map(q+o).x; c+=1.;
    if(sun){ s=min(s,14.*m/st); st+=clamp(m,.25,14.); if(s<.004||st>520.||q.y+o.y>130.||c>69.5){ sh=clamp(s,0.,1.); sun=false; c=0.; } }
    else { ao+=w*max(0.,d-m)/d; w*=.62; if(c>4.5) break; } }
  ao=clamp(1.-ao*.42,0.,1.);
  vec3 alb=uSand;
  if(id<.5){ alb*=.86+.28*ns(q.xz*.09); alb=mix(alb,vec3(.42,.25,.15),smoothstep(WL+.9,WL,q.y)*step(.13,uLife)*.8);
    float pt=ns(q.xz*.09+33.); vec3 gr=mix(vec3(.22,.46,.09),vec3(.60,.62,.14),pt)*(.72+.6*ns(q.xz*2.3)); float fl=step(.80,ns(q.xz*4.6+50.))*(1.-smoothstep(60.,170.,t))*smoothstep(.36,.62,ns(q.xz*.13+91.))*smoothstep(.6,.9,uLife); gr=mix(gr,ns(q.xz*.31+7.)>.5?vec3(1.3,.50,.52):vec3(1.35,1.05,.55),fl*.85); alb=mix(alb,gr,veg); }
  else if(id<3.5){
    float st=ns(vec2(dot(q.xz,vec2(.7,.7))*.9,q.y*.13)), gr=fbm(q.xy*.5+q.z*.3);
    alb=stone(sk,uLife*.9)*(.62+.5*st+.45*(gr-.4));
    float seam=smoothstep(.46,.5,abs(fract(q.y*.17)-.5)); alb*=1.-mix(.16,.35,uLife)*seam; alb*=mix(.74,1.,smoothstep(0.,.3,uLife));
    alb=mix(alb,uSand*vec3(1.,.95,.95),smoothstep(7.,0.,q.y)*.6*(1.-uLife));
    float iv=smoothstep(.0,.16,uLife*1.05-.46-.95*fbm(q.xy*.13+q.z*.12)-.0045*q.y+.12*n.y); alb=mix(alb,vec3(.20,.34,.08)*(.6+.9*ns(q.xy*1.1+q.z)),iv*.92);
  } else if(id>6.5&&id<7.5){ float hy1=q.y-gMan; alb=cloth(uRobe)*(uRobe<.5?.5:1.); if(uRobe>.5&&abs(hy1-.09)<.05) alb=thread(uRobe);
  }
  else if(id>8.5) alb=vec3(.24,.14,.08);
  else if(id>7.5) alb=mix(vec3(.19,.38,.08),vec3(.52,.56,.14),ns(q.xz*.05+q.y*.02))*(.6+.7*ns(q.xy*1.7+q.z));
  vec3 am=mix(vec3(.40,.20,.15),vec3(.46,.52,.54),uLife);
  vec3 col=alb*( mix(vec3(2.5,1.55,.80),vec3(3.1,2.35,1.40),uLife)*nl*sh + am*(.55+.45*n.y)*ao + mix(vec3(.42,.17,.06),vec3(.26,.22,.10),uLife)*max(0.,.4-.6*n.y)*ao );
  float fr=pow(1.-max(dot(n,-rd),0.),4.);
  col+=vec3(1.,.55,.25)*fr*(.10+.65*sh)*ao*(id<.5?.55*(1.-veg*.6):id>7.5?.25:.5);
  if(id<.5){ vec3 hv=normalize(uL-rd); col+=vec3(1.,.75,.45)*pow(max(dot(n,hv),0.),26.)*sh*.35*(1.-veg*.7); }
  vec3 off=vec3(.13,.075,.05);
  if(id>3.5&&id<4.5) col=mix(off,uMonL.x>.5?lamp(uMonL.x):own(0.),uLit.x);
  if(id>4.5&&id<5.5) col=mix(off,uMonL.y>.5?lamp(uMonL.y):own(1.),uLit.y);
  if(id>5.5&&id<6.5) col=mix(off,uMonL.z>.5?lamp(uMonL.z):own(2.),uLit.z);
  return clamp(col,0.,3.);
}
vec3 ray(vec2 p){ return normalize(vec3((p.x-uS.x*.5)/uS.y,(uHz*uS.y-p.y)/uS.y,F)); }
vec4 shade(vec2 p){
  vec3 rd=ray(p), ro=vec3(0.,CAM,0.); float id=-1., t=1e6, tw=water(ro,rd); vec3 n=vec3(0.,1.,0.);
  if(rd.y<.34) t=trace(ro,rd,6.,min(1500.,tw),id,n);
  if(id<-.5){ if(tw<1500.) return vec4(.16,.13,.10,min(tw/(tw+200.),.93)); return vec4(0.,0.,0.,1.); }
  return vec4(lit(ro+rd*t,rd,id,t,n),min(t/(t+200.),.93));
}
#ifdef MIRROR
void main(){
  vec3 rd=ray(vec2(gl_FragCoord.x/uK,uS.y-gl_FragCoord.y/uK)), ro=vec3(0.,CAM,0.); float tw=water(ro,rd), id;
  if(tw>1500.){ gl_FragColor=vec4(0.); return; }
  /* first out to the water: anything in front of it hides it. Then back up from there: what the water reflects */
  vec3 q=ro, n; float t=0., seen=1.; for(int k=0;k<2;k++){ t=trace(q,rd,k==0?6.:.3,k==0?tw:700.,id,n); if(k==0){ if(id>-.5){ seen=0.; break; } q=ro+rd*tw; rd.y=-rd.y; } }
  if(seen<.5) gl_FragColor=vec4(0.); else if(id<-.5) gl_FragColor=vec4(.42,.36,.30,1.);
  else gl_FragColor=vec4(sqrt(lit(q+rd*t,rd,id,tw+t,n)/3.),.5);
}
#else
void main(){
  vec4 a=vec4(0.); float w=0.;
  for(int i=0;i<4;i++){ vec2 o=i==0?vec2(.375,.125):i==1?vec2(-.125,.375):i==2?vec2(-.375,-.125):vec2(.125,-.375); vec2 fc=gl_FragCoord.xy+o;
    vec4 c=shade(vec2(fc.x/uK,uS.y-fc.y/uK)); float k=step(c.a,.96); a.rgb+=c.rgb*k; a.a+=c.a; w+=k; }
  gl_FragColor=vec4(sqrt(a.rgb/max(w,1.)/3.),a.a*.25);
}
#endif
`;
const HUB_AIR = HUB_COMMON + `
uniform sampler2D uG, uD, uM, uF, uB, uW, uX, uY; uniform float uLife, uTilt, uCalm; uniform sampler2D uC; uniform float uHaze; uniform vec2 uGift; uniform vec3 uNew; uniform float uT; uniform vec2 uP; uniform float uLw, uPan; uniform vec4 uSun, uMoon, uStar; uniform vec3 uHov, uVal; uniform vec4 uGl[3]; uniform vec3 uGc[3];
const float TAU=6.28318;
float hash(vec2 p){ return texture2D(uN,(floor(p)+.5)/256.).g; }
/* baked cloud noise: one lookup instead of sixteen, stored in two bytes so it stays smooth */
float fb(vec2 p){ vec4 v=texture2D(uF,p/16.); return v.r+v.g/255.; }
#define G uSun.w
vec3 grad(float y){
  vec3 c=mix(vec3(.070,.028,.040),vec3(.175,.062,.050),smoothstep(0.,.34,y));
  c=mix(c,vec3(.385,.140,.062),smoothstep(.28,.70,y));
  c=mix(c,vec3(.70,.320,.125),smoothstep(.66,.93,y));
  c=mix(c,vec3(.95,.60,.30),smoothstep(.87,1.02,y));
  vec3 d=mix(vec3(.030,.085,.150),vec3(.065,.225,.300),smoothstep(0.,.40,y));
  d=mix(d,vec3(.36,.47,.44),smoothstep(.34,.72,y)); d=mix(d,vec3(.90,.66,.42),smoothstep(.66,.93,y)); d=mix(d,vec3(1.02,.80,.54),smoothstep(.88,1.02,y));
  return mix(c,d,smoothstep(.15,1.,uLife)*.94);
}
float stars(vec2 p,float s,float th){ vec2 g=p/s, i=floor(g), f=fract(g)-.5; vec4 h=texture2D(uN,(i+.5)/256.);
  vec2 o=(h.rg-.5)*.7; float d=length(f-o)*s; float on=step(th,h.b);
  return on*(.45+.55*sin(uT*(.5+h.a*1.6)+h.r*40.))*smoothstep(1.25,.1,d)*(.35+.65*h.a); }
/* Moving the mouse moves the viewpoint. Near things slide further than far ones, so for each pixel this looks along the slide,
   nearest first, for whatever really lands there. Where a building has moved away, the view behind it fills the gap. */
float near(vec2 u){ vec4 v=texture2D(uD,clamp(u,.001,.999)); return v.r+v.g/255.; }
vec2 slide(vec2 uv, vec2 off){
  float s0=1., d0=near(uv+off);
  for(int i=1;i<=10;i++){ float s1=1.-.1*float(i), d1=near(uv+off*s1);
    if(abs(d1-d0)<.06){ if(d1>=s1) return uv+off*mix(s0,s1,clamp((s0-d0)/max(s0-d0+d1-s1,.0001),0.,1.)); }
    else { float c=max(d0,d1); if(c>=s1&&c<=s0&&near(uv+off*c)>mix(min(d0,d1),c,.4)) return uv+off*c;
      if(d1>=s1){ float e=s1; for(int k=0;k<4;k++){ float m=.5*(s0+e); if(near(uv+off*m)>=s1) e=m; else s0=m; }   // the outline, then the background carried on behind it
        /* whichever is further away: the nearer one would be a copy of some other object */
        vec2 lS=vec2(uLw,uS.y), w=normalize(off*lS)*1.6/(lS*uK); vec2 ed=uv+off*s0+w, mi=ed+off*(s0-min(d0,s0)); return near(mi)<near(ed)+.03?mi:ed; } }
    s0=s1; d0=d1; }
  return uv; }
void main(){
  vec2 p=vec2(gl_FragCoord.x/uK, uS.y-gl_FragCoord.y/uK-uTilt);
  float H=uS.y, hy=uHz*H, lx=p.x+uPan;   /* lx: how far along the land, which can be wider than the screen */
  vec2 uv0=gl_FragCoord.xy/(uS*uK), uv=vec2(lx/uLw,uv0.y+uTilt/uS.y), off=vec2(uP.x,-uP.y*.4)/vec2(uLw,uS.y), u2=uv;
  if(dot(uP,uP)>.00002&&uv.y<.64) u2=slide(uv,off*28.*vec2(smoothstep(0.,80.,min(lx,uLw-lx)),smoothstep(0.,60.,uv.y*H)));
  u2=clamp(u2,vec2(.001),vec2(.999));
  vec4 g=texture2D(uG,u2);
  vec4 mr=texture2D(uM,u2); float tl=200.*g.a/max(1.-g.a,.02); float wat=smoothstep(.12,.40,mr.a)*step(g.a,.96);
  float wv=0.; if(wat>0.){ float zz=1./max(p.y-hy,2.); vec2 wq=vec2((lx-uLw*.5)*zz*4.,zz*520.); wv=(ns(wq*vec2(1.6,6.)+vec2(uT*.25,uT*.5))-.5)+.5*(ns(wq*vec2(4.,14.)-vec2(uT*.3,uT*.8))-.5); wv*=clamp((p.y-hy)/(H*.10),.12,1.); mr=texture2D(uM,u2+vec2(wv*.006,wv*.016)); }
  vec2 sp=p+uP*3.; if(wat>.5) sp.y=max(2.*hy-sp.y-H*.02+wv*H*.075,0.);
  vec2 sd=sp-uSun.xy; float sr=length(sd);
  float y=max(sp.y,-H*.4)/hy;
  float glow=exp(-sr/G), wide=exp(-sr/(G*2.1));
  float isl=step(g.a,.96), an=atan(sd.y,sd.x), R=uSun.z, hv=uHov.x; vec3 sky=grad(y);
  vec4 sx=texture2D(uX,clamp(vec2(sp.x/uS.x,1.-(sp.y+uTilt)/H),.001,.999)), sy=texture2D(uY,uv0);   /* soft patterns, worked out small by HUB_SOFT */
  if(isl<.5||wat>0.){   /* land hides the sky, so only work it out where it can be seen */
  if(y<.72){ float mw=sx.b;
  float band=exp(-pow((sp.y-H*.20-(sp.x-uS.x*.5)*-.16)/(H*.15),2.));
  sky+=mix(vec3(.17,.055,.075),vec3(.05,.06,.09),uLife)*band*smoothstep(.34,.72,mw)*(1.-smoothstep(.3,.7,y));
  float sf=(1.-smoothstep(.30,.72,y))*(1.-.75*glow)*(1.-.35*uLife);
  sky+=vec3(1.,.87,.74)*sf*1.5*(stars(sp,19.,.80)*.55+stars(sp+91.,41.,.72)*.95+band*stars(sp*1.7+31.,17.,.55)*.35); }
  /* gift: the aurora */
  if(uGift.x>.5&&y<.86){ float am=1.-exp(-.75*uGift.x), x=(sp.x+uPan*.3)/H; vec3 au=vec3(0.);
    for(int i=0;i<3;i++){ float fi=float(i), b=.66-.15*fi+.05*sin(x*2.6+fi*2.1+uT*.07)+.16*(fb(vec2(x*1.7+fi*5.,uT*.018+fi))-.5), d=b-y; if(d<0.||d>.6) continue;
      float ry=ns(vec2(x*34.+fi*19.+d*3.,uT*.22+fi*7.))*.65+ns(vec2(x*9.-uT*.05,fi*13.))*.6, c=smoothstep(0.,.025,d)*exp(-d*7.5)*ry*ry;
      au+=mix(vec3(.10,.95,.62),vec3(.62,.28,1.),smoothstep(.02,.30,d))*c*(1.-.22*fi); }
    sky+=au*am*1.15*(1.-.8*glow)*(1.-.6*uHaze); }
  sky+=vec3(.95,.52,.22)*glow*.36+vec3(.50,.21,.08)*wide*.26;
  float cm=sx.r; vec3 cc=vec3(0.);
  if(cm>.002) cc=mix(grad(clamp(y+.02,0.,1.))*.80,mix(vec3(1.,.62,.31),vec3(1.05,.80,.62),uLife),clamp(sx.g*2.-1.+.12+glow*.85,0.,1.)*(.28+.72*wide));
  /* sun */
  if(sr<R*(1.+6.*(.76+.25*hv))){ float ray=ns(vec2(an*5.+20.,uT*.05))*.6+ns(vec2(an*13.+60.,uT*.08))*.4;
    ray=mix(ray,.5,max(smoothstep(2.7,3.14,abs(an)),uCalm*.85));
    float co=exp(-max(sr-R,0.)/(R*(.38+.38*ray+.25*hv)));
    sky+=vec3(1.,.60,.28)*co*(.40+.16*hv+.035*sin(uT*.8));
    float m=smoothstep(R+.8,R-.8,sr), z=sqrt(max(0.,1.-sr*sr/(R*R)));
    if(m>0.){ vec2 su=sd/R; su*=1.+.35*(1.-z);
    float gr=fb(su*4.+vec2(uT*.03,0.)), g2=fb(su*11.-vec2(uT*.05,gr*2.));
    vec3 sc=mix(vec3(1.,.60,.24),vec3(1.,.95,.80),pow(z,.55)); sc+=(gr*.6+g2*.5-.52)*vec3(.04,.16,.24)*(1.-.55*z);
    sky=mix(sky,sc,m); }
    float rr=R*1.36, tr=smoothstep(1.3,.3,abs(sr-rr)); float aa=fract((an+TAU*.25)/TAU);
    float on=smoothstep(.0,-.004,aa-uVal.x)*smoothstep(0.,.02,aa); float head=length(sd-rr*vec2(sin(uVal.x*TAU),-cos(uVal.x*TAU)));
    sky=mix(sky,vec3(1.,.93,.80),tr*mix(.20,.95,on)); sky+=vec3(1.,.72,.42)*on*exp(-abs(sr-rr)/5.)*.28;
    sky=mix(sky,vec3(1.,.97,.90),smoothstep(4.6,3.6,head)); sky+=vec3(1.,.7,.4)*exp(-head/7.)*.6;
  }
  /* moon */
  if(length(sp-uMoon.xy)<uMoon.z*4.){ vec2 d=sp-uMoon.xy; float M=uMoon.z, r=length(d); hv=uHov.y;
    sky+=vec3(.95,.60,.38)*(exp(-max(r-M,0.)/(M*.55))*(.15+.16*hv)+smoothstep(2.5,0.,abs(r-M*1.62))*.05*(1.-uCalm));
    if(r<M+1.){ vec2 u=d/M; float z=sqrt(max(0.,1.-dot(u,u))); vec3 n=vec3(u,z); float ca=2.*uVal.y-1.; vec3 L=vec3(-sqrt(1.-ca*ca),-.10,ca);
      vec4 mt=texture2D(uB,u*.49+.5); float h0=mt.r*3.-1.5, hd=mt.b-.5, ma=mt.g;
      float dl=dot(normalize(n+vec3(hd*.42*smoothstep(-.10,.25,dot(n,normalize(L))),0.,0.)),normalize(L)); float li=smoothstep(-.14,.42,dl);
      vec3 mc=vec3(1.,.83,.63)*(.70+.42*smoothstep(.62,.36,ma))*(1.+h0*.07);
      vec3 ds=sky*.70+vec3(.085,.035,.03)*(.6+ma);
      vec3 c=mix(ds,mc*(1.+.12*hv),li); c+=vec3(1.,.6,.35)*pow(1.-z,3.)*.22*smoothstep(.3,-.9,u.x);
      sky=mix(sky,c,smoothstep(M+.6,M-.8,r)); } }
  /* gift: small moons that circle the big one */
  if(uGift.y>.5&&length(sp-uMoon.xy)<uMoon.z*3.4) for(int i=0;i<6;i++){ float fi=float(i); if(fi>=uGift.y) break; float a=uT*(.045-.005*fi)+fi*2.4-.7, M=uMoon.z, rr=M*(1.75+.26*fi), m=M*(.19-.018*fi); vec2 d=sp-uMoon.xy-vec2(cos(a),sin(a)*.62)*rr; float r=length(d); if(r>m*4.) continue;
    vec2 u=d/m; float z=sqrt(max(0.,1.-dot(u,u))); vec3 c=mix(vec3(1.,.80,.62),vec3(.72,.86,1.),mod(fi,2.)); sky+=c*exp(-r/(m*.9))*.16; sky=mix(sky,c*(.22+.95*smoothstep(-.1,.7,dot(vec3(u,z),vec3(-.55,-.35,.75)))),smoothstep(m+.6,m-.6,r)); }
  /* clouds pass in front of the sun and moon */
  float veil=max(1.-smoothstep(R*1.0,R*1.5,sr),1.-smoothstep(uMoon.z,uMoon.z*1.3,length(sp-uMoon.xy)));
  sky=mix(sky,cc,cm*mix(.72,.30,veil));
  /* north star */
  if(length(sp-uStar.xy)<uStar.z*6.){ vec2 d=sp-uStar.xy; float S=uStar.z; hv=uHov.z; float r=length(d), tw=1.+.10*sin(uT*1.7)+.06*sin(uT*4.3+1.)+.35*hv;
    float a=.05*sin(uT*.12); vec2 e=mat2(cos(a),sin(a),-sin(a),cos(a))*d; vec2 f=mat2(.7071,.7071,-.7071,.7071)*e;
    float S0=S; S*=mix(1.,.42,uCalm); float s=exp(-abs(e.x)/(S*.62))/(1.+pow(abs(e.y)/1.25,1.7)) + exp(-abs(e.y)/(S*.95))/(1.+pow(abs(e.x)/1.25,1.7));
    s+=.45*(exp(-abs(f.x)/(S*.24))/(1.+pow(abs(f.y),1.8))+exp(-abs(f.y)/(S*.24))/(1.+pow(abs(f.x),1.8)));
    S=S0; float b=uVal.z*tw;
    sky+=vec3(1.,.90,.76)*s*.85*b+vec3(1.,.66,.40)*(exp(-r/(S*.32))*.42+exp(-r/(S*1.0))*.13)*b+vec3(1.)*exp(-r*r/(S*S*.006))*.9;
    sky+=vec3(.95,.55,.32)*smoothstep(1.6,.2,abs(r-S*1.05-2.*sin(uT*.6)))*.10*b*(1.-uCalm); }
  /* shooting star */
  if(y<.8&&fract(uT/9.)<.112){ float c=floor(uT/9.), f=fract(uT/9.)*9.; vec4 h=texture2D(uN,vec2(c*7.+.5,3.5)/256.); vec2 o=vec2(uS.x*(.25+.7*h.r),H*(.04+.12*h.g)), dir=normalize(vec2(-1.,.34+.2*h.b)); vec2 q=sp-(o+dir*f*620.);
    float al=dot(q,-dir), ac=abs(dot(q,vec2(dir.y,-dir.x))); sky+=vec3(1.,.9,.78)*step(0.,al)*exp(-al/70.)*smoothstep(1.4,.2,ac)*smoothstep(1.,.3,f)*.9; }
  /* the city: one building per finished goal */
  if(sp.y>hy-H*.24&&sp.y<hy+3.){ float x=sp.x+uP.x*2.+uPan; vec3 cy=texture2D(uC,vec2(clamp(x/uLw,0.,1.),(sp.y-(hy-H*.24))/(H*.24+3.))).rgb; float far=cy.r, sd1=1.-2.*cy.g, wn=cy.b*(.55+.45*sin(uT*.5+hash(floor(vec2(x,sp.y)/5.))*60.));
    vec3 sil=mix(sky*vec3(.56,.46,.43),sky*vec3(.60,.64,.72)+vec3(.03,.035,.04),uLife); sil+=vec3(.20,.12,.06)*smoothstep(.2,-1.,sd1);
    float fd=mix(.62,.92,uLife)*(1.-.60*smoothstep(hy-H*.085,hy,sp.y)*(1.-.4*uLife));
    sky=mix(sky,sil,far*fd)+vec3(1.,.72,.38)*wn*far*.34*(.6+.6*uLife);
    float nr1=length(vec2(x,sp.y)-uNew.xy); sky+=vec3(1.,.80,.52)*uNew.z*(exp(-nr1/7.)+.35*exp(-nr1/34.)); }
  /* birds */
  if(uLife>.5&&wat<.5&&p.y>H*.52&&p.y<H*.75) for(int i=0;i<6;i++){ float fi=float(i); vec2 c=vec2(mod(uT*13.+uS.x*.35-fi*17.*(1.+.2*sin(fi*9.)),uS.x*1.3)-uS.x*.1,H*.62-H*.05*sin(uT*.05)+abs(fi-2.)*8.+3.*sin(uT*.7+fi)); vec2 q=p-c; float fl=.35+.45*sin(uT*5.+fi*1.7); float d=abs(q.y+abs(q.x)*fl-1.5); sky=mix(sky,vec3(.13,.10,.10),smoothstep(1.3,.4,d)*step(abs(q.x),5.5)*smoothstep(.5,.65,uLife)*.85); }
  }
  vec3 haze=mix(vec3(.90,.44,.165),vec3(1.05,.70,.36),clamp(exp(-abs(sd.x)/(H*.42)),0.,1.)*.85); haze=mix(haze,mix(vec3(.80,.66,.50),vec3(1.05,.86,.60),clamp(exp(-abs(sd.x)/(H*.5)),0.,1.)),smoothstep(.15,1.,uLife)*.9);
  sky=mix(sky,haze,smoothstep(.86,1.01,y)*.62);
  /* land + air */
  vec3 col=sky; float t=200.*g.a/max(1.-g.a,.02);
  float n1=sy.r, n2=sx.a;
  if(isl>.5){
    vec3 c=g.rgb*g.rgb*3.; c=c/(1.+c*.32); c=pow(c,vec3(.80));
    float dens=mix(.0019,.00078,smoothstep(.1,1.,uLife))*(.50+1.05*n1), lift=smoothstep(hy-H*.24,hy+H*.05,p.y);
    if(wat>0.){ vec3 rc=mr.rgb*mr.rgb*3.; rc=rc/(1.+rc*.32); rc=pow(rc,vec3(.80)); float isS=smoothstep(.60,.90,mr.a); float ndv=clamp((p.y-hy)/(H*.22),0.,1.);
      vec3 wc=mix(rc*.86,sky*.93,isS); wc=mix(wc,mix(vec3(.16,.17,.13),vec3(.05,.36,.38),uLife),.10+.40*ndv); wc+=vec3(1.,.80,.50)*smoothstep(.40,.62,wv)*exp(-abs(p.x-uSun.x)/(H*.55))*.6; c=mix(c,wc,wat); }
    float fg=1.-exp(-max(t-30.,0.)*dens*mix(.55,1.35,lift));
    vec3 hz=mix(haze,grad(clamp(p.y/hy,0.,1.))*1.1,clamp((hy-p.y)/(H*.30),0.,.55));
    col=mix(c,hz,clamp(fg,0.,.965));
    float bl=sy.g*smoothstep(hy-4.,hy+30.,p.y);
    col+=vec3(.95,.50,.22)*bl*.17*(1.-uLife)*(1.-wat)*(1.-smoothstep(70.,380.,t)*.5);
  }
  /* light shafts */
  { float o=texture2D(uW,uv0).r;
    if(sr<G*6.&&sr>R){ float ar=mix(.55+.6*ns(vec2(an*7.+uT*.03,2.))*ns(vec2(an*17.-uT*.04,9.))*2.,.80,max(uCalm*.88,smoothstep(2.6,3.14,abs(an)))); col+=vec3(1.,.52,.20)*o*ar*exp(-sr/(G*1.4))*.155*smoothstep(R,R*2.2,sr); }
    col*=mix(1.,.72+.28*o,isl*.8); }
  /* ground mist in front of the monuments */
  if(abs(p.y-hy-H*.022)<H*.11){ float mist=smoothstep(.42,.82,n2)*exp(-pow((p.y-hy-H*.022)/(H*.042),2.)); col=mix(col,haze*1.02,mist*mix(.42,.20,uLife)*mix(1.,smoothstep(40.,190.,t),isl)); }
  for(int i=0;i<3;i++){ vec4 q=uGl[i]; vec2 d=p-q.xy; float r=length(d); if(q.w<.004||r>q.z*7.) continue; vec3 c=uGc[i]; float pu=.85+.15*sin(uT*(.7+.2*float(i))+float(i)*2.);
    col+=c*exp(-r/q.z)*q.w*pu; if(i==2) col+=c*pu*(exp(-abs(d.y)/1.6)*exp(-abs(d.x)/(q.z*2.2)))*.5*min(1.,q.w*1.4); }
  /* storm haze: thick, rolling, depth aware */
  if(uHaze>.004){ float q1=sy.b, q2=sy.a; float dn=.62+.62*q1+.34*(q2-.5);
    float am=isl>.5?1.-exp(-max(t-12.,0.)*.030*uHaze*dn*2.):clamp(uHaze*dn*1.02,0.,.95);
    vec3 dc=mix(vec3(.44,.215,.105),vec3(.68,.40,.20),clamp(q2*.9+exp(-sr/(G*1.2))*.55-.12,0.,1.))*mix(.62,1.05,clamp(y,0.,1.)); dc=mix(dc,dc*vec3(.86,.96,1.06)+.02,uLife*.5);
    col=mix(col,dc,clamp(am*(.25+.75*uHaze)*1.12,0.,.95)); col+=vec3(.9,.5,.24)*smoothstep(.56,.80,q2)*uHaze*.10; }
  /* foreground reeds */
  if(uLife>.42&&p.y>H*.84){ float gk=smoothstep(.42,.95,uLife); for(int l=0;l<3;l++){ float fl=float(l), cw=7.-fl*1.2; for(int o=-2;o<=2;o++){ float c=floor(lx/cw)+float(o); vec4 h=texture2D(uN,(vec2(c,fl*31.+90.)+.5)/256.); float cl3=smoothstep(.36,.72,ns(vec2(c*cw*.009+fl*9.,77.)));
      float ht=H*(.03+.095*h.r)*cl3*gk*(1.-.22*fl); if(ht<3.) continue; float f=(H+2.-p.y)/ht; if(f>1.) continue; float bx1=(c+.5+(h.g-.5)*.9)*cw+f*f*ht*((h.b-.5)*.8+.10*sin(uT*.9+c*.23+h.a*3.)); float wd=(1.-f)*1.9+.35;
      float a=smoothstep(wd+.6,wd-.4,abs(lx-bx1)); col=mix(col,mix(vec3(.05,.075,.03),mix(vec3(.30,.31,.09),vec3(.75,.55,.22),h.a*f),f*(.45+.35*fl/2.)),a); } } }
  vec2 v=uv0-.5; col*=1.-dot(v,v)*.46; col*=1.-mix(.30,.12,uLife)*smoothstep(hy+H*.06,H,p.y);
  col=1.-exp(-col*(1.+col*.9)*1.12); col=mix(col,col*col*(3.-2.*col),.30);
  col+=(hash(gl_FragCoord.xy)-.5)*.008;
  gl_FragColor=vec4(col,1.);
}`;

/* clouds, nebula and fog are soft shapes: their patterns are worked out at half size and lit at full size above */
const HUB_SOFT = HUB_COMMON + `
uniform sampler2D uF; uniform float uT, uTilt, uHaze, uWhich, uLife, uPan; uniform vec2 uP; uniform vec4 uSun;
float fb(vec2 p){ vec4 v=texture2D(uF,p/16.); return v.r+v.g/255.; }
void main(){ vec2 p=vec2(gl_FragCoord.x/uK, uS.y-gl_FragCoord.y/uK-uTilt), sp=p+uP*3.; float H=uS.y, hy=uHz*H, y=max(sp.y,-H*.4)/hy;
  if(uWhich<.5){ float cm=0., li=.5, mw=0.;
    if(y<.74) mw=fb(sp*.0042+vec2(uT*.0025,3.));
    if(y>.12&&y<1.){ vec2 cq=vec2((sp.x+uPan*.3)*.0021-uT*.0045,sp.y*.0125), cw=vec2(0.,ns(cq*.7+uT*.004)*.9); float cl=fb(cq+cw), cl2=fb(cq-normalize(sp-uSun.xy+.01)*.09+cw); cm=smoothstep(.43,.70,cl)*smoothstep(.12,.40,y)*(1.-smoothstep(.80,1.,y)); li=clamp((cl-cl2)*2.5+.5,0.,1.); }
    gl_FragColor=vec4(cm,li,mw,p.y>hy-H*.14?fb(vec2((p.x+uPan)*.0052+uT*.013,p.y*.022+8.)):0.); }
  else { float n1=.5, bl=0., q1=0., q2=0.;
    if(p.y>hy-H*.32){ n1=fb(vec2((p.x+uPan)*.0030-uT*.022+uP.x*.02,p.y*.011+uT*.004)); if(uLife<.98&&p.y>hy-6.) bl=smoothstep(.56,.86,fb(vec2((p.x+uPan)*.006-uT*.16,p.y*.055+uT*.01))); }
    if(uHaze>.004){ q1=fb(vec2((p.x+uPan)*.0024-uT*.045,p.y*.0052+uT*.012)); q2=fb(vec2((p.x+uPan)*.0068-uT*.11,p.y*.013+q1*2.)); }
    gl_FragColor=vec4(n1,bl,q1,q2); } }`;
/* drawn once at the start: tileable cloud noise (mode 0) and the moon's surface (mode 1) */
const HUB_BAKE = HUB_COMMON + `
uniform float uMode, uSize;
float crater(vec2 u,float s){ vec2 g=u*s,i=floor(g),f=fract(g); float r=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(float(x),float(y)); vec4 h=texture2D(uN,(i+o+.5)/256.); float R=.12+.33*h.b*h.b; float d=length(o+h.rg-f)/R; r+=(smoothstep(1.,.75,d)*-.5+smoothstep(.25,0.,abs(d-1.))*.55)*step(.35,h.a); } return r; }
float np(vec2 x,float per,float o){ vec2 i=floor(x), f=x-i; f=f*f*(3.-2.*f); vec4 a=vec4(mod(i,per),mod(i+1.,per))+o+.5; a/=256.;
  return mix(mix(texture2D(uN,a.xy).r,texture2D(uN,a.zy).r,f.x),mix(texture2D(uN,a.xw).r,texture2D(uN,a.zw).r,f.x),f.y); }
vec2 two(float v){ v=clamp(v,0.,.999)*255.; return vec2(floor(v)/255.,fract(v)); }
void main(){ vec2 q=gl_FragCoord.xy/uSize;
  if(uMode<.5){ vec2 p=q*16.; float v=np(p,16.,0.)*.5+np(p*2.,32.,41.)*.25+np(p*4.,64.,83.)*.125+np(p*8.,128.,17.)*.0625; gl_FragColor=vec4(two(v),0.,1.); return; }
  vec2 u=(q-.5)/.49; float z=sqrt(max(0.,1.-dot(u,u))); vec2 tu=u*(1.+.5*(1.-z))+3., e=vec2(.035,0.);
  float h0=crater(tu,2.2)+.45*crater(tu+5.,5.)+.2*crater(tu+9.,11.), hx=crater(tu+e,2.2)+.45*crater(tu+5.+e,5.)+.2*crater(tu+9.+e,11.);
  gl_FragColor=vec4((h0+1.5)/3.,fbm(tu*2.3+4.),clamp(h0-hx,-.5,.5)+.5,1.); }`;
/* how far each point slides when the viewpoint moves: 85 over its distance, as an eye would see it. Outlines are widened by a pixel
   so a building's soft edge always travels with the building and never stays behind */
const HUB_NEAR = `precision highp float; uniform sampler2D uG; uniform vec2 uR;
void main(){ float a=1., lo=1., me=texture2D(uG,gl_FragCoord.xy/uR).a; for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ float b=texture2D(uG,(gl_FragCoord.xy+vec2(float(x),float(y)))/uR).a; lo=min(lo,b); if(x*x<2&&y*y<2) a=min(a,b); }
  if(lo<a-.04&&me>a+.02) a=me;   // the neighbour was itself a soft edge pixel: neither near nor far, so ignore it
  float v=a>.96?0.:min(.999,.425*(1.-a)/max(a,.01))*255.; gl_FragColor=vec4(floor(v)/255.,fract(v),0.,1.); }`;
/* how much sun reaches each point past the monuments. Soft by nature, so it is worked out small and spread */
const HUB_SHAFT = `precision highp float; uniform sampler2D uG; uniform vec2 uR, uTo, uMap; uniform float uUp;
void main(){ vec2 uv=gl_FragCoord.xy/uR; uv=vec2(uv.x*uMap.x+uMap.y,uv.y+uUp); vec2 st=(uTo-uv)/20.; float o=0.; vec2 q=uv+st*.5; for(int i=0;i<20;i++){ o+=smoothstep(.93,.97,texture2D(uG,q).a); q+=st; } gl_FragColor=vec4(o/20.); }`;

const HUB_COPY = `precision highp float; uniform sampler2D uA, uN; uniform vec2 uR, uQ; uniform float uG;
void main(){ vec3 c=texture2D(uA,min(gl_FragCoord.xy/uR*uQ,uQ-.75/uR)).rgb; float g=texture2D(uN,(mod(gl_FragCoord.xy+uG*vec2(37.,17.),256.)+.5)/256.).g; gl_FragColor=vec4(c+(g-.5)*.026,1.); }`;

/* constellation lines and stars, drawn as small quads over the finished sky */
const HUB_LINES = [`attribute vec4 aP; attribute vec4 aQ; attribute vec4 aC; uniform vec2 uS, uO; varying vec4 q, c; varying vec2 w; void main(){ q=aQ; c=aC; w=aP.xy; vec2 p=aP.xy+uO; gl_Position=vec4(p.x/uS.x*2.-1.,1.-p.y/uS.y*2.,0.,1.); }`,
`precision highp float; varying vec4 q, c; varying vec2 w; uniform float uA, uPx; uniform vec4 uH[6];
void main(){ float a=c.a*uA, e=.6/uPx;
  if(q.z<1.5){ a*=smoothstep(q.w+e,max(0.,q.w-e),abs(q.x)); if(q.z>.5){ float d=mod(q.y,9.); a*=smoothstep(0.,e,d)*smoothstep(2.+e,2.,d); } for(int i=0;i<6;i++) if(uH[i].z>0.) a*=smoothstep(.62,1.,length((w-uH[i].xy)/uH[i].zw)); }
  else { float r=length(q.xy); a*=q.z<2.5?max(0.,1.-r):smoothstep(1.+e/q.w,1.-e/q.w,r); }
  gl_FragColor=vec4(c.rgb,a); }`];

/* the sand of each new world; the first is the one everyone starts in */
const SANDS=[[.74,.40,.20],[.76,.37,.35],[.88,.72,.53],[.30,.21,.21],[.47,.53,.40]];
/* Getting the drawing programs ready can take several seconds on Windows. This only asks for it, so the page stays usable meanwhile.
   ready() says when they are done, and startHub takes over from there. The browser remembers the result, so later visits are quick */
function buildHub(canvas, nsub){
  const gl=canvas.getContext('webgl',{antialias:false,alpha:false,preserveDrawingBuffer:false,powerPreference:'high-performance'});
  if(!gl) return null;
  const ext=gl.getExtension('KHR_parallel_shader_compile'), VS='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}', all=[];
  const mk=(fs,vs)=>{ const p=gl.createProgram(), sh=[[gl.VERTEX_SHADER,vs||VS],[gl.FRAGMENT_SHADER,fs]].map(([t,s])=>{ const o=gl.createShader(t); gl.shaderSource(o,s); gl.compileShader(o); gl.attachShader(p,o); return o; });
    if(vs) ['aP','aQ','aC'].forEach((n,i)=>gl.bindAttribLocation(p,i+1,n)); else gl.bindAttribLocation(p,0,'a'); gl.linkProgram(p); all.push([p,sh]); const c={}; return {p,u:(n)=>n in c?c[n]:(c[n]=gl.getUniformLocation(p,n))}; };
  const DEF='#define NSUB '+nsub+'\n', progs={ land:mk(DEF+HUB_LAND), mir:mk(DEF+'#define MIRROR\n'+HUB_LAND), air:mk(HUB_AIR), copy:mk(HUB_COPY), shaft:mk(HUB_SHAFT), bake:mk(HUB_BAKE), soft:mk(HUB_SOFT), wires:mk(HUB_LINES[1],HUB_LINES[0]), depth:mk(HUB_NEAR) };
  gl.flush();
  return { canvas, gl, nsub, progs,
    ready:()=>!ext||gl.isContextLost()||all.every(([p])=>gl.getProgramParameter(p,ext.COMPLETION_STATUS_KHR)),
    check:()=>{ if(gl.isContextLost()) throw new Error('the graphics card stopped answering'); for(const [p,sh] of all) if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(sh.map((o)=>gl.getShaderInfoLog(o)).join('')||gl.getProgramInfoLog(p)||'link'); },
    drop:()=>{ const x=gl.getExtension('WEBGL_lose_context'); if(x) x.loseContext(); } };
}
function startHub(built, cfg){
  const { canvas, gl, nsub }=built, { land, mir, air, copy, shaft, bake, soft, wires, depth }=built.progs; built.check();
  const W=cfg.w,H=cfg.h,LW=cfg.lw||W,F=1.15,CAM=9;   // LW: the land's own width. On a phone it is wider than the screen, and a swipe moves along it
  const K=Math.min(window.devicePixelRatio||1,cfg.maxK||1.25);
  canvas.width=Math.round(W*K); canvas.height=Math.round(H*K);
  const quad=gl.createBuffer(), wbuf=gl.createBuffer(); let wv=new Float32Array(12*6*512);
  gl.bindBuffer(gl.ARRAY_BUFFER,quad); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  let s=20491; const rnd=()=>{ s=(s*1664525+1013904223)>>>0; return s/4294967296; };
  const nd=new Uint8Array(256*256*4); for(let i=0;i<nd.length;i++) nd[i]=Math.floor(rnd()*256);
  const tex=(unit,w,h,data,rep)=>{ const t=gl.createTexture(); gl.activeTexture(gl.TEXTURE0+unit); gl.bindTexture(gl.TEXTURE_2D,t); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,data); for(const q of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,q,rep?gl.REPEAT:gl.CLAMP_TO_EDGE); for(const q of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,q,gl.LINEAR); return t; };
  tex(0,256,256,nd,true);
  { const pk=new Uint8Array(256*256*4), at=(a,b)=>nd[(((b&255)<<8)+(a&255))*4]; for(let y=0;y<256;y++) for(let x=0;x<256;x++){ const o=(y*256+x)*4; pk[o]=at(x,y); pk[o+1]=at(x+1,y); pk[o+2]=at(x,y+1); pk[o+3]=at(x+1,y+1); } tex(7,256,256,pk,true); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST); }
  const KL=Math.min(K,2600/LW), LX=Math.round(LW*KL), LY=Math.round(H*KL), w2=Math.round(LX*.6), h2=Math.round(LY*.6);
  const buf=(u)=>{ const o={u}; o.g=tex(u,LX,LY,null,false); o.m=tex(u+1,w2,h2,null,false); const f=(t)=>{ const b=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,b); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0); return b; }; o.fg=f(o.g); o.fm=f(o.m); return o; };
  let front=buf(1), back=buf(3);
  const target=(u,w,h,rep)=>{ const t=tex(u,w,h,null,rep), b=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,b); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0); return b; };
  /* baked once: cloud noise and the moon */
  [[8,1024,0,true],[10,512,1,false]].forEach(([u,z,m,rep])=>{ const b=target(u,z,z,rep); gl.useProgram(bake.p); gl.uniform1i(bake.u('uN'),0); gl.uniform1i(bake.u('uV'),7); gl.uniform1f(bake.u('uMode'),m); gl.uniform1f(bake.u('uSize'),z); gl.bindFramebuffer(gl.FRAMEBUFFER,b); gl.viewport(0,0,z,z); gl.drawArrays(gl.TRIANGLES,0,3); });
  const sw=Math.round(canvas.width/5), sh=Math.round(canvas.height/5), sfb=target(9,sw,sh,false);
  const afb=target(6,canvas.width,canvas.height,false);
  const xw=Math.round(canvas.width/2), xh=Math.round(canvas.height/2), xf=target(11,xw,xh,false), yf=target(12,xw,xh,false);
  const df=target(13,LX,LY,false); for(const f of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,f,gl.NEAREST);
  const Q=cfg.q;   /* 1 = full resolution. It only ever drops on a device that can't keep up, never during a move */
  /* screen px -> world */
  const wx=(px,z)=>(px-LW/2)/H*z/F, wh=(px,z)=>px/(F*H)*z, sy=(h,z)=>cfg.hz*H-(h-CAM)/z*F*H;
  const M=cfg.monuments, put=(m,k)=>[wx(m.x,m.z),m.z,wh(m.px,m.z)*k,cfg.dune||22];
  const ring=put(M.ring,.5), pil=put(M.pillar,1), spi=put(M.spire,1);
  const man=[wx(cfg.man.x,cfg.man.z),cfg.man.z,cfg.man.y,cfg.man.crest];
  const Lr=cfg.light, ll=Math.hypot(...Lr), L=Lr.map(v=>v/ll);
  const lake=[wx(cfg.lake.x,cfg.lake.z),cfg.lake.z,cfg.lake.rx,cfg.lake.rz];
  /* the same sand as land() in HUB_LAND, for the few places something stands on: keep the two alike */
  const cl=(v)=>Math.max(0,Math.min(1,v)), sst=(a,b,v)=>{ v=cl((v-a)/(b-a)); return v*v*(3-2*v); }, mix=(a,b,k)=>a+(b-a)*k;
  const ns=(x,y)=>{ const i=Math.floor(x), j=Math.floor(y), at=(a,b)=>nd[(((b&255)<<8)+(a&255))*4]/255; let f=x-i, g=y-j; f=f*f*(3-2*f); g=g*g*(3-2*g); return mix(mix(at(i,j),at(i+1,j),f),mix(at(i,j+1),at(i+1,j+1),f),g); };
  const ground=(x,z,job)=>{ const qx=x+ns(x*.017,z*.017)*26+job.world*61, qz=z+ns(x*.013+40,z*.013+40)*34+job.world*143, s=qz*.021+qx*.006, f=s-Math.floor(s);
    let t=f<.72?f/.72:(1-f)/.28; t=t*t*(3-2*t)*.5+t*.5; let h=t*(2+3.4*ns(x*.009+11,z*.009+11))+(ns(x*.05,z*.05)-.5)*.7; h*=sst(52,120,z); h+=sst(420,1000,z)*(ns(x*.0032+3,z*.0032+3)*34+ns(x*.011,z*.011)*7)+1.5;
    const flat=(m,r)=>sst(r*.5,r*1.6,Math.hypot(x-m[0],(z-m[1])*.8)), fl=Math.min(flat(ring,ring[2]*1.1),flat(pil,pil[2]*.62),flat(spi,spi[2]*.38));
    const nn=.55+.9*ns(x*.06+5,z*.06+5), heap=(m,i,k,dx,sz,r)=>(1-job.rise[i])*m[2]*k*Math.exp(-Math.pow(Math.hypot(x-m[0]-dx,(z-m[1])*sz)/(m[2]*r),2))*nn;
    h=mix(1.5,h,fl)+heap(ring,0,.20,0,1.3,1.25)+heap(pil,1,.10,pil[2]*.12,1,.36)+heap(spi,2,.10,-spi[2]*.08,1,.28);
    const gs=sst(.12,.62,job.life), ld=Math.hypot((x-lake[0])/(lake[2]*(.35+.65*gs)),(z-lake[1])/(lake[3]*(.35+.65*gs)))+(ns(x*.035+60,z*.035+60)-.5)*.55+(ns(x*.11+13,z*.11+13)-.5)*.16; h-=gs*8*(1-sst(.45,1.12,ld));
    const d=z-(man[1]+7*Math.sin(x*.045+1)+3*Math.sin(x*.11)), w=d<0?mix(1-sst(0,1,-d/34),Math.max(0,1+d/34),.55):mix(1-sst(0,1,d/15),Math.max(0,1-d/15),.7);
    const dx=(x-man[0])/ring[3]; return h+w*man[3]*(1+.10*Math.sin(dx*2+.6)-mix(.42*(1-sst(1.5,2.6,dx)),1.05,gs)*sst(.25,1.1,dx)+.30*(1-sst(-1.5,-.5,dx))); };
  const common=(o,k,w)=>{ gl.useProgram(o.p); gl.uniform1i(o.u('uN'),0); gl.uniform1i(o.u('uV'),7); gl.uniform2f(o.u('uS'),w||W,H); gl.uniform1f(o.u('uK'),k); gl.uniform1f(o.u('uHz'),cfg.hz); };
  /* everything the scene shows comes from this state */
  let hovAt=0, want=null, job=null, now0=null, strip=0, hold=0, act=0;
  /* the land is drawn in small tiles so no single frame gets a big job; the top is empty sky, done in one go */
  const tiles=[[0,.62,1,.38]], TX=Math.round(4*LW/W); for(let y=0;y<62;y++) for(let x=0;x<TX;x++) tiles.push([x/TX,y/100,1/TX,.01]);
  const clamp01=(v)=>Math.max(0,Math.min(1,v)), ss=(a,b,v)=>{ v=clamp01((v-a)/(b-a)); return v*v*(3-2*v); };
  const derive=(s)=>({ robe:s.robe||0, world:s.world||0, mons:s.mons||{ s:[0,0,0], l:[0,0,0] }, subs:s.subs||[], third:s.third, life:s.life, rise:s.rise.map(clamp01), lit:s.rise.map((v)=>ss(.18,.72,v)) });
  const setLand=(o,k)=>{ common(o,k,LW); gl.uniform4fv(o.u('uRing'),ring); gl.uniform4fv(o.u('uPil'),pil); gl.uniform4fv(o.u('uSpi'),spi); gl.uniform4fv(o.u('uMan'),man); gl.uniform4fv(o.u('uLake'),lake); gl.uniform3fv(o.u('uL'),L); gl.uniform3fv(o.u('uRise'),job.rise); gl.uniform3fv(o.u('uLit'),job.lit); gl.uniform3fv(o.u('uThird'),job.third); if(!job.gr) job.gr=[ground(man[0],man[1],job),Array.from({length:nsub},(_,i)=>{ const m=job.subs[i]; return m?ground(wx(m.x,m.z),m.z,job):0; })]; gl.uniform1f(o.u('gMan'),job.gr[0]); gl.uniform1fv(o.u('gSub[0]'),job.gr[1]); { const a=[], b=[]; for(let i=0;i<nsub;i++){ const m=job.subs[i]; if(m){ a.push(wx(m.x,m.z),m.z,wh(m.px,m.z),m.type+Math.min(.98,.12+.86*m.rise)); b.push(m.ra,m.rb,m.stone||0,m.light||0); } else { a.push(0,300,0,0); b.push(0,0,0,0); } } gl.uniform4fv(o.u('uSub[0]'),a); gl.uniform4fv(o.u('uSubR[0]'),b); gl.uniform3fv(o.u('uMonS'),job.mons.s); gl.uniform3fv(o.u('uMonL'),job.mons.l); } gl.uniform1f(o.u('uRobe'),job.robe); gl.uniform1f(o.u('uLife'),job.life); gl.uniform1f(o.u('uWorld'),job.world); gl.uniform3fv(o.u('uSand'),SANDS[job.world%SANDS.length]); };
  const pass=(o,fb,w,h)=>{ setLand(o,w/LW); gl.bindFramebuffer(gl.FRAMEBUFFER,fb); gl.viewport(0,0,w,h); const q=tiles[strip], x0=Math.floor(w*q[0]), x1=Math.ceil(w*(q[0]+q[2])), y0=Math.floor(h*q[1]), y1=Math.ceil(h*(q[1]+q[3])); gl.enable(gl.SCISSOR_TEST); gl.scissor(x0,y0,x1-x0,y1-y0); gl.drawArrays(gl.TRIANGLES,0,3); gl.disable(gl.SCISSOR_TEST); };
  const drawStrip=()=>{ pass(land,back.fg,LX,LY); pass(mir,back.fm,w2,h2); strip++; if(strip>=tiles.length){ const t=front; front=back; back=t; now0=job; job=null; glows(); gl.useProgram(depth.p); gl.uniform1i(depth.u('uG'),front.u); gl.uniform2f(depth.u('uR'),LX,LY); gl.bindFramebuffer(gl.FRAMEBUFFER,df); gl.viewport(0,0,LX,LY); gl.drawArrays(gl.TRIANGLES,0,3); } };
  const st={px:0,py:0,tx:0,ty:0,h:[0,0,0],th:[0,0,0],f:[0,1,2].map((i)=>i===cfg.focus?1:0),to:cfg.focus==null?-1:cfg.focus,v:cfg.focus>=0?1:0,ring:null,pulse:[0,0,0],pan:0,pt:0,pv:0,drag:false};
  let touched=false; const far=LW-W; st.pt=far*(cfg.pan==null?.5:cfg.pan); st.pan=st.pt;
  const panTo=(x)=>{ st.pt=Math.max(0,Math.min(far,x)); st.pv=0; act=performance.now()+1500; };
  const GLOW=[[1,.50,.18],[1,.82,.50],[.30,.78,.90],[1,.36,.52],[.62,.42,1],[.30,.95,.52],[.86,.90,1]], OWN=[2,0,1];
  let gls=[]; const at=(m,o,ang)=>{ const c=Math.cos(ang), n=Math.sin(ang); const x=c*o[0]+n*o[1], y=-n*o[0]+c*o[1]; return [LW/2+(m[0]+x)/m[1]*F*H, sy(y,m[1])]; };
  const glows=()=>{ const [a,b,c]=now0.rise, l=now0.lit; const M=cfg.monuments;
    const p1=at(ring,[0,ring[2]*(.86-.66*(1-a))],.13*(1-a)), p2=at(pil,[0,pil[2]*(.845-.44*(1-b))],-.10*(1-b)), p3=at(spi,[0,spi[2]*(1-.46*(1-c))],.13*(1-c));
    gls=[[p1[0],p1[1],M.ring.px*.42,.20*l[0],M.ring.z],[p2[0],p2[1],M.pillar.px*.16,.26*l[1],M.pillar.z],[p3[0],p3[1],M.spire.px*.085,.75*l[2],M.spire.z]]; };
  /* city: every goal gets a plot, with no upper limit. The skyline is painted once into a texture, so its size costs nothing per frame. */
  const CW=2048, CH=256, mkc=()=>{ const c=document.createElement('canvas'); c.width=CW; c.height=CH; return c; };
  const base=mkc(), live=mkc(), bx=base.getContext('2d'), lx=live.getContext('2d'); const plots=[]; let builds=cfg.state.builds||[], q0=771; const rr=()=>{ q0=(q0*16807)%2147483647; return q0/2147483647; };
  const plot=(i)=>{ const cs=cfg.city; while(plots.length<=i){ const k=plots.length, c=cs.at[k%cs.at.length], sp=cs.spread*(.24+.15*Math.sqrt(k)); let x=c+(rr()*2-1)*sp; x=((x+10)%(LW+20)+LW+20)%(LW+20)-10; const near=1-Math.min(1,Math.abs(x-c)/(cs.spread*1.1)); const h=cs.s*(26+rr()*42+near*52)*(1+.10*Math.log2(1+k/14)); plots.push({ i:k, x, w:cs.s*(4.5+rr()*5.5), h:Math.min(h,H*.20), k:Math.floor(rr()*5), f:.72+rr()*.28, sd:Math.floor(rr()*1e6) }); } return plots[i]; };
  const paint=(c,b,g,win)=>{ const v0=builds[b.i]||0, kd=v0%100, ruin=v0>=100, X=CW/LW, Y=CH/(H*.24+3), gy=CH-1, h=b.h*[.78,.85,.5,.62,.8,1,.9,.6,.72][kd]*(ruin?.5:1)*g*Y, w=b.w*[1,1.15,1.6,1.9,1.35,1.1,1.2,2.2,1.15][kd]*X, x0=b.x*X; if(h<1) return; const R=Math.round(255*b.f); const gr=c.createLinearGradient(x0-w,0,x0+w,0); gr.addColorStop(0,'rgb('+R+',235,0)'); gr.addColorStop(.45,'rgb('+R+',90,0)'); gr.addColorStop(1,'rgb('+R+',20,0)'); c.fillStyle=gr;
    const box=(a,z,k)=>c.fillRect(x0-w*k,gy-h*z,w*2*k,h*(z-a)+1);
    /* the outline of each building, in the same order as KINDS in app.js */
    const poly=(...p)=>{ c.beginPath(); p.forEach(([u,v],i)=>c[i?'lineTo':'moveTo'](x0+u*w,gy+1-v*h)); c.fill(); }, col=(u,z,k)=>c.fillRect(x0+(u-k)*w,gy-h*z,w*2*k,h*z+1);
    if(kd===0){ box(0,.5,1); c.beginPath(); c.ellipse(x0,gy-h*.5,w*.9,h*.5,0,Math.PI,0); c.fill(); }
    else if(kd===1){ box(0,.28,1); box(.28,.54,.76); box(.54,.78,.52); box(.78,1,.26); }
    else if(kd===2){ for(const u of [-.85,-.42,.42,.85]) col(u,.9,.13); box(.82,1,.55); }
    else if(kd===3){ box(0,.1,1); for(const u of [-.8,-.4,0,.4,.8]) col(u,.68,.1); poly([-1,.66],[0,1],[1,.66]); box(0,.6,.55); }
    else if(kd===4){ col(-.6,.85,.24); col(.6,.85,.24); box(.82,1,1); box(.62,.7,.7); }
    else if(kd===5){ box(0,.9,.36); for(let i=0;i<4;i++){ const y=.2+.21*i, k=1-.2*i; poly([-k,y],[-k*.5,y+.09],[k*.5,y+.09],[k,y]); } box(.9,1,.06); }
    else if(kd===6){ box(0,.12,.6); box(0,.3,.1); c.strokeStyle=gr; c.lineWidth=Math.max(1.6,w*.16); c.beginPath(); c.ellipse(x0,gy-h*.64,w*.82,h*.34,0,0,7); c.ellipse(x0,gy-h*.64,w*.3,h*.34,0,0,7); c.stroke(); }
    else if(kd===7){ box(.62,1,1); for(const u of [-.88,-.3,.3,.88]) col(u,.7,.12); }
    else { box(0,.06,1); col(-.7,.7,.1); col(.7,.7,.1); poly([-1,.68],[0,1],[1,.68]); box(.2,.42,.22); }
    if(ruin){ c.fillStyle='#000'; for(let i=0;i<4;i++){ const u=((b.sd>>(i*3))%9)/4.5-1; c.beginPath(); c.moveTo(x0+u*w-w*.42,gy-h-2); c.lineTo(x0+u*w+w*.38,gy-h-2); c.lineTo(x0+u*w+w*.1*(i-1),gy-h*(.42+.12*i)); c.fill(); } }
    if(win&&!ruin){ let s=b.sd; const n=()=>{ s=(s*16807+11)%2147483647; return s/2147483647; }; for(let yy=gy-h*.92;yy<gy-6;yy+=5.4) for(let xx=x0-w+3;xx<x0+w-3;xx+=4.2) if(n()>.80&&Math.abs(xx-x0)<w*(yy<gy-h*.5?.42:.8)){ c.fillStyle='rgb('+R+',120,255)'; c.fillRect(xx,yy,2,2.6); } } };
  const wipe=(c)=>{ c.fillStyle='#000'; c.fillRect(0,0,CW,CH); }; wipe(bx);
  const ct=tex(5,CW,CH,null,false); let goals=0, settled=0, grow=[], spark=0, sparkAt=0, dirty=true;
  const upload=(c)=>{ gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D,ct); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c); };
  const setGoals=(n,quick)=>{ if(n<goals||quick){ wipe(bx); for(let i=0;i<n;i++) paint(bx,plot(i),1,true); settled=n; grow=[]; dirty=true; } else for(let i=goals;i<n;i++) grow.push({ i, g:0 }); goals=n; };
  const city=()=>{ if(grow.length){ for(const e of grow) e.g+=(1-e.g)*(still?1:.035)+.002; while(grow.length&&grow[0].g>=.995){ paint(bx,plot(grow[0].i),1,true); grow.shift(); settled++; } lx.drawImage(base,0,0); for(const e of grow) paint(lx,plot(e.i),Math.min(1,e.g),false); upload(live); dirty=!grow.length; } else if(dirty){ upload(base); dirty=false; } };
  let haze=0, hazeTo=0, gift=cfg.state.gifts||[0,0];
  const ez=(k)=>k*k*k*(k*(k*6-15)+10);
  const draw=(t)=>{ { const a=ez(st.f[0]), o=Math.max(0,st.v-a), tl=st.v*cfg.tilt, x=cfg.sun[0]+(cfg.head[0]-cfg.sun[0])*a, y=cfg.sun[1]+(cfg.head[1]-cfg.sun[1])*a-tl-o*H*.75;
      gl.useProgram(shaft.p); gl.uniform1i(shaft.u('uG'),front.u); gl.uniform2f(shaft.u('uR'),sw,sh); gl.uniform2f(shaft.u('uTo'),(x+st.pan)/LW,(H-y)/H); gl.uniform2f(shaft.u('uMap'),W/LW,st.pan/LW); gl.uniform1f(shaft.u('uUp'),tl/H); gl.bindFramebuffer(gl.FRAMEBUFFER,sfb); gl.viewport(0,0,sw,sh); gl.drawArrays(gl.TRIANGLES,0,3);
      common(soft,xw/W); gl.uniform1f(soft.u('uPan'),st.pan); gl.uniform1i(soft.u('uF'),8); gl.uniform1f(soft.u('uT'),t); gl.uniform1f(soft.u('uTilt'),tl); gl.uniform1f(soft.u('uHaze'),Math.max(haze,hazeTo)); gl.uniform1f(soft.u('uLife'),now0.life); gl.uniform2f(soft.u('uP'),st.px,st.py); gl.uniform4f(soft.u('uSun'),x,y,0,0);
      gl.viewport(0,0,xw,xh); gl.uniform1f(soft.u('uWhich'),0); gl.bindFramebuffer(gl.FRAMEBUFFER,xf); gl.drawArrays(gl.TRIANGLES,0,3); gl.uniform1f(soft.u('uWhich'),1); gl.bindFramebuffer(gl.FRAMEBUFFER,yf); gl.drawArrays(gl.TRIANGLES,0,3); }
    const aw=Math.round(canvas.width*Q.all), ah=Math.round(canvas.height*Q.all); gl.bindFramebuffer(gl.FRAMEBUFFER,afb); gl.viewport(0,0,aw,ah); common(air,aw/W); gl.uniform1f(air.u('uLw'),LW); gl.uniform1f(air.u('uPan'),st.pan);
    gl.uniform1i(air.u('uG'),front.u); gl.uniform1i(air.u('uD'),13); gl.uniform1i(air.u('uM'),front.u+1); gl.uniform1f(air.u('uLife'),now0.life); gl.uniform1f(air.u('uT'),t); gl.uniform2f(air.u('uP'),st.px,st.py);
    const v=st.v, tl=v*cfg.tilt, full=(st.ring=st.ring===null?cfg.values[0]:st.ring+(cfg.values[0]-st.ring)*(still?1:.07)); gl.uniform1f(air.u('uTilt'),tl); gl.uniform1f(air.u('uCalm'),cfg.wide?0:1);
    [['uSun',cfg.sun],['uMoon',cfg.moon],['uStar',cfg.star]].forEach(([n,b],i)=>{ const a=ez(st.f[i]), o=Math.max(0,v-a), h=cfg.head, mx=(p,q)=>p+(q-p)*a; gl.uniform4f(air.u(n),mx(b[0],h[0]),mx(b[1],h[1])-tl-o*H*.75,mx(b[2],h[2]*[1,1.12,1.05][i]),i?0:mx(b[3],b[3]*(.60+.30*full+.75*Math.pow(full,6)))); });
    gl.uniform1i(air.u('uF'),8); gl.uniform1i(air.u('uW'),9); gl.uniform1i(air.u('uB'),10); gl.uniform1i(air.u('uX'),11); gl.uniform1i(air.u('uY'),12); city(); gl.uniform1i(air.u('uC'),5); haze+=(hazeTo-haze)*(still?1:.022); gl.uniform1f(air.u('uHaze'),haze); gl.uniform2fv(air.u('uGift'),gift);
    spark*=.992; if(goals>0){ const nb=plot(sparkAt), gg=grow.find((e)=>e.i===sparkAt); gl.uniform3f(air.u('uNew'),nb.x,cfg.hz*H+2-nb.h*(gg?Math.min(1,gg.g):1),spark); } else gl.uniform3f(air.u('uNew'),0,0,0);
    gl.uniform3f(air.u('uHov'),st.h[0]*(1-v)+ez(st.f[0])*(full*.6+1.9*Math.pow(full,8)),st.h[1]*(1-v),st.h[2]*(1-v)); gl.uniform3f(air.u('uVal'),st.ring,cfg.values[1],cfg.values[2]); for(let i=0;i<3;i++) st.pulse[i]*=.965; gl.uniform3fv(air.u('uGc[0]'),now0.mons.l.flatMap((k,i)=>GLOW[k>0?k-1:OWN[i]])); gl.uniform4fv(air.u('uGl[0]'),gls.flatMap((q,i)=>[q[0]-st.pan-st.px*2380/q[4],q[1]-st.py*952/q[4],q[2]*(1+st.pulse[i]*.8),q[3]+st.pulse[i]*(i===2?1.1:.62)])); gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,canvas.width,canvas.height); gl.useProgram(copy.p); gl.uniform1i(copy.u('uA'),6); gl.uniform1i(copy.u('uN'),0); gl.uniform2f(copy.u('uR'),canvas.width,canvas.height); gl.uniform2f(copy.u('uQ'),aw/canvas.width,ah/canvas.height); gl.uniform1f(copy.u('uG'),still?0:Math.floor(t*14)%64); gl.drawArrays(gl.TRIANGLES,0,3); };
  const constellations=(now,fr)=>{ const al=Math.max(0,1-st.v*1.7)*Math.max(.12,1-1.1*haze); if(!cfg.sky||al<.004) return; let n=0;
    const put=(x,y,u,v,k,h,c,a)=>{ if(n+12>wv.length){ const b=new Float32Array(wv.length*2); b.set(wv); wv=b; } wv[n++]=x; wv[n++]=y; wv[n++]=0; wv[n++]=1; wv[n++]=u; wv[n++]=v; wv[n++]=k; wv[n++]=h; wv[n++]=c[0]; wv[n++]=c[1]; wv[n++]=c[2]; wv[n++]=a; };
    const box=(p,k,h,c,a)=>{ for(const i of [0,1,2,2,1,3]) put(p[i][0],p[i][1],p[i][2],p[i][3],k,h,c,a); };
    cfg.sky.paint(now,fr,(x0,y0,x1,y1,w,c,a,v,dash)=>{ const l=Math.hypot(x1-x0,y1-y0)||1, m=w/2+1.5, nx=-(y1-y0)/l*m, ny=(x1-x0)/l*m; box([[x0+nx,y0+ny,m,v],[x0-nx,y0-ny,-m,v],[x1+nx,y1+ny,m,v+l],[x1-nx,y1-ny,-m,v+l]],dash?1:0,w/2,c,a); },
      (x,y,r,c,a,soft)=>{ const g=soft?1:1+1.5/r, m=r*g; box([[x-m,y-m,-g,-g],[x+m,y-m,g,-g],[x-m,y+m,-g,g],[x+m,y+m,g,g]],soft?2:3,r,c,a); });
    if(!n) return; gl.useProgram(wires.p); gl.uniform2f(wires.u('uS'),W,H); gl.uniform2f(wires.u('uO'),-st.px*3,-st.py*3+st.v*cfg.tilt); gl.uniform1f(wires.u('uA'),al); gl.uniform1f(wires.u('uPx'),canvas.width/W);
    const hs=[]; for(let i=0;i<6;i++) hs.push(...(cfg.holes[i]||[0,0,0,0])); gl.uniform4fv(wires.u('uH[0]'),hs);
    gl.bindBuffer(gl.ARRAY_BUFFER,wbuf); gl.bufferData(gl.ARRAY_BUFFER,wv.subarray(0,n),gl.DYNAMIC_DRAW); gl.disableVertexAttribArray(0); for(let i=0;i<3;i++){ gl.enableVertexAttribArray(i+1); gl.vertexAttribPointer(i+1,4,gl.FLOAT,false,48,i*16); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES,0,n/12); gl.disable(gl.BLEND);
    for(let i=1;i<4;i++) gl.disableVertexAttribArray(i); gl.bindBuffer(gl.ARRAY_BUFFER,quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0); };
  const still=!!cfg.still;
  let was=false, gn=0, gs=0, gw=0; let raf=0,dead=false,seen=true,t0=null,shown=false,last=0;
  const io=window.IntersectionObserver?new IntersectionObserver(e=>{ seen=e[e.length-1].isIntersecting; }):null; if(io) io.observe(canvas);
  const tick=(now)=>{ if(dead) return; raf=requestAnimationFrame(tick);
    const moving=[0,1,2].some((i)=>st.f[i]!==(st.to===i?1:0)), hov=st.th.some((v)=>v>0), held=moving||now<hold||(now0&&hov&&now-hovAt<1500), lively=held||hov||now<act;
    if(!held||!now0){ if(want){ job=want; want=null; strip=0; } if(job){ for(let i=0;i<(now0?1:12)&&job;i++) drawStrip(); } } if(!now0) return;
    if(t0===null) t0=now; if((!seen&&shown)||(!lively&&now-last<30)) return;   /* full speed whenever something moves, gentle otherwise */
    const raw=(now-last)/1000, dt=Math.min(was?.05:.017,raw), fr=Math.min(2.5,raw*30); last=now;
    if(moving){ if(!was){ gn=0; gs=0; gw=0; } else if(++gn>3){ gs+=raw; gw=Math.max(gw,raw); } }
    else if(was&&gn>12){ const a=gs/(gn-3); if(a>.0215&&Q.all>.7){ Q.all=Math.max(.7,Q.all*Math.max(.8,Math.sqrt(.0175/a))); if(cfg.onQ) cfg.onQ(Q); } if(cfg.onFps) cfg.onFps(Math.round(1/a),Math.round(gw*1000)); }
    was=moving;
    const e1=1-Math.pow(.90,fr), e2=1-Math.pow(.95,fr); for(let i=0;i<3;i++) st.h[i]+=(st.th[i]-st.h[i])*e1; st.px+=(st.tx-st.px)*e2; st.py+=(st.ty-st.py)*e2;
    if(far&&!st.drag){ if(st.pv){ st.pt+=st.pv*raw; st.pv*=Math.pow(.02,raw); if(Math.abs(st.pv)<8||st.pt<0||st.pt>far) st.pv=0; } st.pt=Math.max(0,Math.min(far,st.pt)); st.pan+=(st.pt-st.pan)*(still?1:1-Math.pow(.84,fr)); if(Math.abs(st.pt-st.pan)<.2&&!st.pv) st.pan=st.pt; else act=Math.max(act,now+200); }
    { let m=0; for(let i=0;i<3;i++){ const to=st.to===i?1:0, d=to-st.f[i]; st.f[i]+=Math.sign(d)*Math.min(Math.abs(d),still?1:dt/1.35); m=Math.max(m,ez(st.f[i])); } st.v=m; }
    draw(still?12:12+(now-t0)/1000); constellations(now,fr);
    if(!shown){ shown=true; canvas.style.opacity='1'; canvas.dataset.ready='1'; if(cfg.onReady) cfg.onReady();
      if(cfg.glide&&far&&!still){ const x=st.pt, go=(d)=>{ if(!dead&&!touched&&st.to<0) panTo(x+d); }; setTimeout(()=>go(Math.min(far*.2,64)),2400); setTimeout(()=>go(0),3500); } } };   /* until the first swipe, a small nudge shows that the land moves */
  want=derive(cfg.state); setGoals(cfg.state.goals,true); haze=hazeTo=cfg.state.haze||0; if(cfg.state.values) cfg.values=cfg.state.values;
  raf=requestAnimationFrame(tick);
  let key='';
  return { set:(s)=>{ const c2=(v)=>Math.round(v*100)/100, k=JSON.stringify([s.robe,s.world,c2(s.life),s.rise.map(c2),s.third.map(c2),s.subs,s.mons]); if(k!==key){ key=k; want=derive(s); } if(s.goals>goals&&shown){ spark=1; sparkAt=s.goals-1; if(far){ const x=plot(sparkAt).x; if(x-st.pt<W*.1||x-st.pt>W*.9) panTo(x-W/2); } } { const b=s.builds||[], swap=builds.slice(0,goals).some((k,i)=>i<b.length&&b[i]!==k); builds=b; if(s.goals!==goals||swap) setGoals(s.goals,!shown||swap); } hazeTo=s.haze||0; gift=s.gifts||[0,0]; if(s.values) cfg.values=s.values; },
    focus:(i)=>{ st.to=i; }, hit:(i)=>{ st.pulse[i]=1; act=performance.now()+1200; }, hold:(ms)=>{ hold=performance.now()+ms; }, anchor:(i)=>gls[i]?[gls[i][0]-st.pt,gls[i][1]+st.v*cfg.tilt]:[W/2,H],
    /* along the land. look: bring monuments into view; drag: follow a finger; let go with a speed and it glides */
    pan:()=>far?st.pt/far:.5, look:(ks)=>{ if(!far) return; touched=true; const x=ks.filter((k)=>gls[k]).map((k)=>gls[k][0]); if(x.length&&x.some((v)=>v-st.pt<W*.14||v-st.pt>W*.86)) panTo(x.reduce((a,b)=>a+b,0)/x.length-W/2); }, step:(d)=>{ touched=true; panTo(st.pt+d*W*.4); },
    drag:(dx)=>{ if(!st.drag){ touched=true; st.drag=true; st.from=st.pan; st.pv=0; } const x=st.from-dx; st.pan=st.pt=Math.max(0,Math.min(far,x)); hold=act=performance.now()+400; }, drop:(v)=>{ st.drag=false; st.pv=still?0:Math.max(-2400,Math.min(2400,-v)); act=performance.now()+1500; },
    busy:()=>!!(job||want), point:(x,y)=>{ if(!still){ st.tx=x; st.ty=y; act=performance.now()+1500; } }, hover:(i,on)=>{ if(st.th[i]!==(on?1:0)){ if(on) hovAt=performance.now(); st.th[i]=on?1:0; act=performance.now()+1500; } }, pause:()=>{ dead=true; cancelAnimationFrame(raf); }, stop:()=>{ dead=true; cancelAnimationFrame(raf); if(io) io.disconnect(); const x=gl.getExtension('WEBGL_lose_context'); if(x) x.loseContext(); } };
}

/* Works out where every star and line is. The sky draws them itself (see HUB_LINES), so there is no extra layer to blend. */
function startStars(cfg){
  const tint=['190,232,240','255,214,176','255,240,206'], rgb=tint.map((t)=>t.split(',').map((v)=>v/255)), still=!!cfg.still;
  let stars=[], cross=[], links={}, on={}, n=0, dead=false, raf=0, sparks=[], fxOn=false;
  const seeds=[3,4,5].map((c)=>{ let q=c*7919; return ()=>{ q=(q*16807)%2147483647; return q/2147483647; }; }), spots=[[],[],[]];
  /* a new habit always gets the emptiest place in its patch of sky, however many there are */
  const spot=(c,i)=>{ const f=seeds[c], out=spots[c]; while(out.length<=i){ let best=null, bd=-1; for(let k=0;k<30;k++){ const a=f()*6.283, u=Math.sqrt(f()), p=[Math.cos(a)*u,Math.sin(a)*u]; let d=9; for(const o of out) d=Math.min(d,Math.hypot(o[0]-p[0],o[1]-p[1])); if(!out.length) d=1-u; if(d>bd){ bd=d; best=p; } } out.push(best); } return out[i]; };
  const set=(habits)=>{ const c=[0,0,0]; stars=habits.map((h,i)=>{ const p=spot(h.cat,c[h.cat]++), o=stars[i]; return { id:i, cat:h.cat, p, goal:h.goal, r:h.r, m:h.m||0, a:o?o.a:0, born:o?o.born:performance.now(), ph:i*2.4 }; });
    cross=[]; for(let i=0;i<stars.length;i++) for(let j=i+1;j<stars.length;j++) if(stars[i].goal>=0&&stars[i].goal===stars[j].goal&&stars[i].cat!==stars[j].cat) cross.push([i,j]); n=0; };
  const join=()=>{ on={}; const key=(a,b)=>Math.min(a.id,b.id)+'-'+Math.max(a.id,b.id);
    for(let c=0;c<3;c++){ const m=stars.filter((q)=>q.cat===c); if(m.length<2) continue; const inn=[m[0]], out=m.slice(1);
      while(out.length){ let b=null, d=1e9; for(const p of inn) for(const q of out){ const e=Math.hypot(p.x-q.x,p.y-q.y)*(links[key(p,q)]?.82:1); if(e<d){ d=e; b=[p,q]; } } on[key(b[0],b[1])]=1; inn.push(b[1]); out.splice(out.indexOf(b[1]),1); }
      if(m.length>3){ const e=inn[inn.length-1]; let b=null, d=1e9; for(const q of m){ if(q===e||on[key(q,e)]) continue; const l=Math.hypot(q.x-e.x,q.y-e.y)*(links[key(q,e)]?.8:1); if(l<d){ d=l; b=key(q,e); } } if(b) on[b]=1; } }
    for(const k in on) if(!(k in links)) links[k]=0; };
  /* calls line(x0,y0,x1,y1,width,colour,alpha,along,dashed) and dot(x,y,radius,colour,alpha,soft) for everything in the sky */
  const paint=(now,fr,line,dot)=>{ const t=now/1000, e=1-Math.pow(.97,fr), e2=1-Math.pow(.975,fr);
    for(const s of stars){ const z=cfg.zones[s.cat], a=(still?0:t*.010)*(s.cat===1?-1:1), c=Math.cos(a), k=Math.sin(a); s.x=z[0]+(s.p[0]*c-s.p[1]*k)*z[2]+(still?0:Math.sin(t*.21+s.ph)*z[2]*.06); s.y=z[1]+(s.p[0]*k+s.p[1]*c)*z[3]+(still?0:Math.cos(t*.17+s.ph*1.3)*z[3]*.06); s.a=still?1:s.a+(1-s.a)*e; }
    if(n++%12===0) join();
    for(const k in links){ links[k]+=((on[k]?1:0)-links[k])*(still?1:e2); const d=k.indexOf('-'), p=stars[+k.slice(0,d)], q=stars[+k.slice(d+1)]; if((!on[k]&&links[k]<.01)||!p||!q||p.cat!==q.cat){ delete links[k]; continue; } line(p.x,p.y,q.x,q.y,1,rgb[p.cat],.46*links[k]*Math.min(p.a,q.a),0,false); }
    /* habits in different categories that feed the same goal */
    for(const [i,j] of cross){ const p=stars[i], q=stars[j]; if(!p||!q) continue; const al=Math.min(p.a,q.a), mx=(p.x+q.x)/2, my=Math.min(p.y,q.y)-Math.abs(q.x-p.x)*cfg.arc, at=(u)=>{ const w=1-u; return [w*w*p.x+2*w*u*mx+u*u*q.x,w*w*p.y+2*w*u*my+u*u*q.y]; };
      let a=at(0), v=still?0:-t*5%9; for(let m=1;m<=28;m++){ const b=at(m/28), l=Math.hypot(b[0]-a[0],b[1]-a[1]); line(a[0],a[1],b[0],b[1],1.3,[1,.804,.549],.42*al,v,true); v+=l; a=b; }
      if(!still){ const u=(t*.07+i*.31)%1, b=at(u); dot(b[0],b[1],1.7,[1,.925,.804],.9*al*Math.sin(u*3.1416),false); } }
    for(const s of stars){ const tw=still?1:.78+.22*Math.sin(t*1.3+s.ph*2), age=(now-s.born)/1000, fl=age<2.4&&now>4000?Math.max(0,1-age/2.4):0, R=s.r*cfg.sz; dot(s.x,s.y,R*(5+fl*14),rgb[s.cat],.55*tw*s.a+fl*.4,true); dot(s.x,s.y,R,[1,.98,.94],tw*s.a,false);
      if(s.m){ const l=R*(3.2+Math.min(6,s.m)*1.1), f=(x,y,a)=>{ line(s.x,s.y,s.x+x,s.y+y,1,[1,.95,.86],a*tw*s.a,0,false); }; for(const d of [1,-1]){ f(l*d,0,.5); f(0,l*d,.5); if(s.m>2){ f(l*.5*d,l*.5*d,.32); f(-l*.5*d,l*.5*d,.32); } }
        for(let i=0;i<s.m;i++){ const q=(still?0:t*.42/(1+i*.35))+s.ph+i*2.1, rr=R*(4.2+i*1.9); dot(s.x+Math.cos(q)*rr,s.y+Math.sin(q)*rr*.8,Math.max(.9,R*.42),rgb[s.cat],.95*s.a,false); } } } };
  const counts=()=>[0,1,2].map((c)=>stars.filter((q)=>q.cat===c).length);
  /* sparks fly on their own layer in front of everything: a bright head, a long tail, and a burst where they land */
  const K=1, fc=cfg.fx, f=fc&&fc.getContext('2d'); if(f){ fc.width=cfg.w*K; fc.height=cfg.h*K; }
  const flySparks=(now)=>{ if(!f){ sparks.forEach((k)=>k.done()); sparks=[]; return; } f.setTransform(K,0,0,K,0,0); f.clearRect(0,0,cfg.w,cfg.h); f.globalCompositeOperation='lighter';
    const blob=(px,py,rad,c,a)=>{ const g=f.createRadialGradient(px,py,0,px,py,rad); g.addColorStop(0,'rgba('+c+','+a.toFixed(3)+')'); g.addColorStop(.35,'rgba('+c+','+(a*.45).toFixed(3)+')'); g.addColorStop(1,'rgba('+c+',0)'); f.fillStyle=g; f.beginPath(); f.arc(px,py,rad,0,7); f.fill(); };
    sparks=sparks.filter((k)=>{ const u=(now-k.t0)/k.d, c=tint[k.c], S=Math.max(1,cfg.sz);
      if(u<1){ const at=(w)=>{ w=Math.max(0,w); const e=w*w*(3-2*w), z=1-e, cx=k.a[0]*.4+k.b[0]*.6, cy=k.a[1]-110; return [z*z*k.a[0]+2*z*e*cx+e*e*k.b[0], z*z*k.a[1]+2*z*e*cy+e*e*k.b[1]]; };
        for(let i=26;i>0;i--){ const p=at(u-i*.011), q=1-i/27; blob(p[0],p[1],(3+9*q)*S,c,.42*q*q); }
        const p=at(u); blob(p[0],p[1],34*S,c,.75); blob(p[0],p[1],9*S,'255,252,244',1); return true; }
      if(!k.hit){ k.hit=true; k.done(); }
      const v=(now-k.t0-k.d)/(k.big?2600:850); if(v>=1) return false; const e=1-Math.pow(1-v,3), a=1-v;
      if(k.big){ blob(k.b[0],k.b[1],(120+190*e)*S,c,.75*a*a); blob(k.b[0],k.b[1],60*S*(1-e*.4),'255,250,238',.9*a);
        for(let i=0;i<3;i++){ const w=Math.max(0,Math.min(1,v*1.5-i*.16)); if(!w) continue; f.strokeStyle='rgba('+c+','+(.6*(1-w)).toFixed(3)+')'; f.lineWidth=2.2*(1-w)+.3; f.beginPath(); f.arc(k.b[0],k.b[1],(1-Math.pow(1-w,2.4))*300*S,0,7); f.stroke(); }
        for(let i=0;i<16;i++){ const g=i*.3927+.1, r0=(26+120*e)*S, r1=r0+(i%2?70:130)*S*(1-v)*Math.min(1,v*6); f.strokeStyle='rgba(255,236,208,'+(.55*a).toFixed(3)+')'; f.lineWidth=1.4; f.beginPath(); f.moveTo(k.b[0]+Math.cos(g)*r0,k.b[1]+Math.sin(g)*r0); f.lineTo(k.b[0]+Math.cos(g)*r1,k.b[1]+Math.sin(g)*r1); f.stroke(); }
        for(let i=0;i<34;i++){ const g=i*2.4, m=(30+((i*53)%210)*e)*S; blob(k.b[0]+Math.cos(g)*m,k.b[1]+Math.sin(g)*m*.85+70*v*v*S,(1.6+(i%3))*S*1.4,i%3?c:'255,246,226',.95*a*(.6+.4*Math.sin(i+now/90))); } return true; }
      blob(k.b[0],k.b[1],(50+70*e)*S,c,.7*a*a); f.strokeStyle='rgba('+c+','+(.8*a).toFixed(3)+')'; f.lineWidth=2*a+.4; f.beginPath(); f.arc(k.b[0],k.b[1],(8+66*e)*S,0,7); f.stroke();
      for(let i=0;i<10;i++){ const g=i*.628+k.t0%6, m=(14+(58+(i*37%23))*e)*S; blob(k.b[0]+Math.cos(g)*m,k.b[1]+Math.sin(g)*m*.8+18*v*v*S,(2.2+3*a)*S,c,.9*a); } return true; });
    f.globalCompositeOperation='source-over'; fxOn=sparks.length>0; if(!fxOn) fc.style.display='none'; };
  const tick=(now)=>{ if(dead||!(sparks.length||fxOn)){ raf=0; return; } raf=requestAnimationFrame(tick); flySparks(now); };
  set(cfg.habits);
  return { set, paint, counts, spark:(a,b,c,done,big)=>{ if(still){ done(); return; } sparks.push({ a, b, c, done, big, t0:performance.now(), d:1300 }); fxOn=true; if(fc) fc.style.display=''; if(!raf) raf=requestAnimationFrame(tick); }, stop:()=>{ dead=true; cancelAnimationFrame(raf); } };
}

window.World = (() => {
  let hub=null, stars=null, L=null, state=null, habits=[], names=['MIND','BODY','SPIRIT'], focus=-1, q=null, fps=0, worst=0, nsub=8, next=null, pan=.5, still=false, failed='', onLayout=()=>{};
  const el=(i)=>document.getElementById(i);
  function layout(){
    const W=Math.max(320,window.innerWidth), H=Math.max(320,window.innerHeight), wide=W>=760&&W/H>.95;
    const s=wide?Math.min(1.15,H/900,W/1240):Math.min(1.35,H/844,W/370), a=W/H, top=wide?0:0;
    const o={ w:W, h:H, wide, s, hz:wide?.785:.80, light:wide?[-.62,.34,.60]:[-.62,.36,.60], maxK:wide?1.6:2, lw:wide?W:Math.round(W*1.85) }; o.dune=Math.max(9,o.lw/H*13.7);
    /* phones: where each place on the old one-screen land sits on the wide one, with room around every monument */
    const at=(f)=>{ const p=[[0,0],[.185,.235],[.543,.52],[.836,.76],[1,1]]; let i=0; while(i<3&&f>p[i+1][0]) i++; const [a0,b0]=p[i], [a1,b1]=p[i+1]; return b0+(b1-b0)*(f-a0)/(a1-a0); }, X=(f)=>o.lw*at(f);
    if(wide){ const c=W/2, d=Math.min(340*s*1.05,W*.27); o.sun=[c-d,H*.333,66*s,255*s]; o.moon=[c,H*.357,74*s]; o.star=[c+d,H*.333,62*s]; const k=Math.max(0,Math.min(1,(H-700)/300)); o.head=[c,64+64*k,32+18*k]; o.tilt=H*.228; o.doorY=H*(.455+.016*k); }
    else { const x=Math.max(68*s,(W-430*s)/2+68*s); o.sun=[x,H*.310,33*s,120*s]; o.moon=[x,H*.455,34*s]; o.star=[x,H*.595,28*s]; o.head=[W/2,Math.max(104,112*s),33*s]; o.tilt=H*.14; }
    const m=wide?s*(H<760?.92:1):s*.98; o.monuments=wide?{ ring:{x:W*.174,z:330,px:196*m}, pillar:{x:W*.628,z:170,px:215*m}, spire:{x:W*.858,z:235,px:262*m} }:{ ring:{x:X(.185),z:330,px:108*m}, pillar:{x:X(.543),z:170,px:108*m}, spire:{x:X(.836),z:235,px:140*m} };
    o.man={x:wide?W*.389:X(.36),z:wide?46:50,y:0,crest:3.6}; o.lake={x:wide?W*.80:X(.80),z:wide?98:94,rx:wide?38.7*a:66*a,rz:wide?50:46};
    o.city={ at:wide?[W*.326,W*.757,W*.451]:[X(.38),X(.70),X(.07),X(.95)], spread:wide?W*.104:W*.19, s:(wide?1:.72)*s };
    o.slots=wide?[[[.281,215,62],[.057,205,62],[.105,262,50]],[[.535,178,66],[.715,205,66],[.455,270,54]],[[.779,195,64],[.955,200,70],[.907,275,52]]]:[[[.338,215,28],[.055,205,28],[.27,262,22]],[[.462,200,28],[.656,200,28],[.60,275,22]],[[.749,200,30],[.933,205,32],[.887,275,20]]];
    o.pair={ '01':[[.361,250,60],[.42,285,48]], '12':[[.70,285,52],[.76,240,48]], '02':[[.31,300,48],[.80,300,48]] };
    if(!wide){ o.slots=o.slots.map((l)=>l.map(([f,z,p])=>[at(f),z,p*1.25])); for(const k in o.pair) o.pair[k]=o.pair[k].map(([f,z,p])=>[at(f),z,p]); }
    o.stars=wide?{ w:W,h:H,labels:H>560,sz:s,arc:.05,zones:[[W/2-555*s,H*.2,96*s,66*s],[W/2-180*s,H*.147,62*s,58*s],[W/2+545*s,H*.207,92*s,66*s]],holes:[[W/2,115*s,150*s,105*s],[o.sun[0],o.sun[1],120*s,120*s],[o.moon[0],o.moon[1],96*s,96*s],[o.star[0],o.star[1],60*s,60*s],[W-105,58,90,40],[108,58,90,30]] }
      :{ w:W,h:H,labels:false,sz:.8*s,arc:.05,zones:[[W*.16,H*.145,42*s,36*s],[W*.826,H*.133,44*s,32*s],[W*.872,H*.256,32*s,38*s]],holes:[[W/2,H*.142,76*s,68*s],[o.sun[0],o.sun[1],56*s,56*s]] };
    return o;
  }
  /* a place on the land for each minor building, near the monument it belongs to */
  function place(list){
    const n=[0,0,0], pn={}; let q=99; const rr=()=>{ q=(q*16807)%2147483647; return q/2147483647; };
    return (list||[]).map((m)=>{ const k=[m.ra,m.rb].sort().join(''), two=m.ra!==m.rb&&L.pair[k]; let p;
      if(two){ const i=pn[k]=(pn[k]||0); pn[k]++; p=two[i%two.length]; if(i>=two.length) p=[p[0]+(rr()-.5)*.08,p[1]+rr()*60,p[2]*.9]; }
      else { const i=n[m.ra]++, sl=L.slots[m.ra]; p=i<sl.length?sl[i]:[m.ra/3+.03+rr()*.27,235+rr()*110,(L.wide?48:22)*(.8+rr()*.4)]; }
      return { x:p[0]*L.lw, z:p[1], px:p[2]*(two&&!L.wide?.55:1)*L.s, type:m.type, ra:m.ra, rb:m.rb, stone:m.stone, light:m.light, rise:Math.round(m.rise*50)/50 }; });
  }
  /* the three small constellation names, on wide screens */
  function label(){ const box=el('world'); if(!box||!L) return; let d=box.querySelector('.stars'); if(!d){ d=document.createElement('div'); d.className='stars'; box.appendChild(d); } const z=L.stars.zones, n=stars?stars.counts():[0,0,0];
    const html=L.stars.labels?n.map((v,i)=>v?`<span style="left:${z[i][0]}px;top:${z[i][1]+z[i][3]*1.12+10}px">${names[i].replace(/[<&]/g,'')}, ${v} ${v===1?'HABIT':'HABITS'}</span>`:'').join(''):''; if(d.dataset.t!==html){ d.dataset.t=html; d.innerHTML=html; } }   // never re-added: that would skip its fade
  const full=(s)=>Object.assign({},s,{ subs:place(s.subs) });
  /* room for this many minor buildings. In steps of eight, so that adding one rarely means getting everything ready again */
  const room=(n)=>Math.max(1,Math.ceil(n/8))*8;
  /* asks for a new sky. What is on screen stays, still or moving, until the new one can take over */
  function start(){
    L=layout(); const box=el('world'); if(!box||!state) return;
    if(next&&next.nsub===nsub) return;   // already on its way: it takes its size from L when it starts
    if(next) next.drop(); next=null; failed='';
    try { next=buildHub(document.createElement('canvas'),nsub); } catch(e){ stuck(e); return; }
    if(!next){ if(!hub) failed='This browser has 3D graphics turned off, so the sky is a still picture here.'; label(); return; }
    const b=next, wait=()=>{ if(next!==b) return; if(!b.ready()){ setTimeout(wait,60); return; } next=null; L=layout(); swap(b); onLayout(); }; setTimeout(wait,0);
  }
  const stuck=(e)=>{ failed='The 3D sky couldn’t start here: '+String(e&&e.message||e).slice(0,140); };
  function swap(built){
    const old=hub, box=el('world'); if(old){ pan=old.pan(); old.pause(); } hub=null; if(stars){ stars.stop(); stars=null; }
    /* the last picture stays up, stretched to fit, until the new one is ready */
    const prev=[...box.querySelectorAll('canvas')]; prev.forEach((c)=>{ if(!old) c.remove(); else { c.style.width=L.w+'px'; c.style.height=L.h+'px'; } });
    const clear=()=>{ prev.forEach((c)=>c.remove()); if(old) old.stop(); };
    const cv=built.canvas; cv.style.cssText='position:absolute;left:0;top:0;width:'+L.w+'px;height:'+L.h+'px;opacity:0;transition:opacity 1.2s ease'; box.appendChild(cv);
    let fx=el('fx'); if(!fx){ fx=document.createElement('canvas'); fx.id='fx'; fx.setAttribute('aria-hidden','true'); document.body.appendChild(fx); } fx.style.width=L.w+'px'; fx.style.height=L.h+'px'; fx.style.display='none';
    try { stars=startStars(Object.assign({},L.stars,{ habits, still, fx })); } catch(e){ stars=null; } label();
    try {
      hub=startHub(built,Object.assign({},L,{ q, still, focus, sky:stars, holes:L.stars.holes, pan, glide:!old&&!swiped(), values:state.values, state:full(state),
        onReady:()=>{ document.body.classList.add('worldready'); setTimeout(clear,old?1300:0); },
        onQ:(v)=>{ try{ sessionStorage.setItem('omt-q3',v.all); }catch(e){} }, onFps:(v,w)=>{ fps=v; worst=w; } }));
      cv.addEventListener('webglcontextlost',(e)=>{ e.preventDefault(); });
    } catch(e){ hub=null; clear(); cv.remove(); built.drop(); stuck(e); }
  }
  /* Windows often settle a moment after launch (toolbars, bookmarks bar, a phone's status bar), sometimes without saying so.
     So the size is watched directly and re-checked in the first seconds. Only a phone's address bar sliding away is ignored. */
  let rz=0; const born=performance.now(), touch=window.matchMedia('(hover: none)').matches;
  const check=()=>{ if(!L) return; const w=window.innerWidth, h=window.innerHeight, dw=w-L.w, dh=h-L.h; if(!dw&&!dh) return;
    const a=document.activeElement; if(touch&&!dw&&a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;   // the keyboard, not the window
    if(touch&&!dw&&Math.abs(dh)<130&&performance.now()-born>4000&&dh<0) return;
    start(); onLayout(); };
  const soon=()=>{ clearTimeout(rz); rz=setTimeout(check,160); };
  window.addEventListener('resize',soon); window.addEventListener('orientationchange',soon); window.addEventListener('pageshow',soon);
  if(window.visualViewport) window.visualViewport.addEventListener('resize',soon);
  if(window.ResizeObserver) new ResizeObserver(soon).observe(document.documentElement);
  [80,350,900,2000,3800].forEach((t)=>setTimeout(check,t));
  window.addEventListener('pointermove',(e)=>{ if(hub&&e.pointerType==='mouse') hub.point((e.clientX/window.innerWidth-.5)*2,(e.clientY/window.innerHeight-.5)*2); });
  /* on a phone the land is wider than the screen: a sideways swipe on the sky moves along it */
  const swiped=()=>{ try { return !!localStorage.getItem('omt-swiped'); } catch(e){ return true; } };
  let g=null, cut=0; const open=()=>hub&&L&&L.lw>L.w&&document.body.dataset.view==='home';
  window.addEventListener('pointerdown',(e)=>{ if(!e.isPrimary){ if(g&&g.on) hub&&hub.drop(0); g=null; return; } if(e.button||!open()||e.target.closest('.sheet,.topbar,#peek,#mile,#dawn,#toast')) return; if(e.clientX<18||e.clientX>L.w-18) return;   // the edges belong to the browser's own back swipe
    g={ id:e.pointerId, x:e.clientX, y:e.clientY, on:false, p:[[e.timeStamp,e.clientX]] }; });
  window.addEventListener('pointermove',(e)=>{ if(!g||e.pointerId!==g.id||!hub) return; const dx=e.clientX-g.x, dy=e.clientY-g.y;
    if(!g.on){ if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){ g=null; return; } if(Math.abs(dx)<9) return; g.on=true; g.x=e.clientX; try { localStorage.setItem('omt-swiped','1'); } catch(_){} }
    g.p.push([e.timeStamp,e.clientX]); if(g.p.length>6) g.p.shift(); hub.drag(e.clientX-g.x); });
  const letGo=(e)=>{ if(!g||e.pointerId!==g.id) return; if(g.on&&hub){ const a=g.p[0], b=g.p[g.p.length-1], dt=(b[0]-a[0])/1000; hub.drop(e.type==='pointerup'&&dt>.008&&e.timeStamp-b[0]<70?(b[1]-a[1])/dt:0); cut=performance.now(); } g=null; };
  window.addEventListener('pointerup',letGo); window.addEventListener('pointercancel',letGo);
  window.addEventListener('click',(e)=>{ if(performance.now()-cut<350&&e.detail){ cut=0; e.preventDefault(); e.stopPropagation(); } },true);   // the end of a swipe is not a tap
  window.addEventListener('keydown',(e)=>{ if(open()&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&/^Arrow(Left|Right)$/.test(e.key)&&!document.querySelector('.sheet:not([hidden])')) hub.step(e.key==='ArrowLeft'?-1:1); });
  document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible'&&state&&!hub&&!next&&!failed) start(); });
  q={ all:1 }; try { localStorage.removeItem('omt-q2'); const v=Number(sessionStorage.getItem('omt-q3')); if(v>=.3&&v<=1) q.all=v; } catch(e){}
  return {
    layout:()=>L||(L=layout()), problem:()=>failed, running:()=>!!hub, quality:()=>q, fps:()=>fps, worst:()=>worst,
    boot(o){ still=!!o.still; focus=o.focus; state=o.state; habits=o.habits; names=o.names; nsub=room((state.subs||[]).length); onLayout=o.onLayout; start(); },
    update(s,hs,nm){ state=s; const hk=JSON.stringify(hs); if(stars&&hk!==JSON.stringify(habits)) stars.set(hs); habits=hs; names=nm; label();
      const n=(s.subs||[]).length; if(hub) hub.set(full(s)); if(n>nsub){ nsub=room(n); start(); } },
    focus(i){ if(i===focus) return; focus=i; if(hub) hub.focus(i); },
    still(v){ if(v!==still){ still=v; start(); } },
    hover(i,on){ if(hub) hub.hover(i,on); },
    /* a spark leaves a habit and lands on its monument */
    pan:()=>hub?hub.pan():pan,
    settled:()=>!hub||!hub.busy(),
    /* a streak milestone: true if the sky could show it */
    milestone(x,y,root){ if(!stars||still) return false; stars.spark([x,y],[L.w/2,L.h*(L.wide?.36:.34)],root,()=>{},true); return true; },
    spark(x,y,root){ if(!stars||!hub||still) return; hub.hold(2300); hub.look(root); for(const k of root) { const a=hub.anchor(k); stars.spark([x,y],a,k,()=>hub&&hub.hit(k)); } },
  };
})();
