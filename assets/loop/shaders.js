const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
`;
const srgb = `vec3 lin(vec3 c){ return pow(clamp(c, 0., 1.), vec3(2.2)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s; }
`;

/* One lighting rig for everything made of paper: hemisphere, one shadowed key, three points, haze. */
const light = `
uniform vec3 uEye;
uniform vec3 uKeyDir, uKey, uSky, uFloor;
uniform vec4 uPt[3]; uniform vec3 uPtCol[3]; uniform vec4 uPool;
uniform vec4 uHaze;
uniform mat4 uShadowM; uniform sampler2DShadow uShadow; uniform float uShadowOn, uShadowPx;
float shadow(vec3 p, vec3 n){
  if (uShadowOn < .01) return 1.;
  vec4 s = uShadowM * vec4(p + n*uShadowPx*2.2, 1.); vec3 c = s.xyz/s.w*.5+.5;
  if (any(lessThan(c, vec3(.002))) || any(greaterThan(c, vec3(.998)))) return 1.;
  float a = hash(gl_FragCoord.xy)*6.283, r = 1.7/float(textureSize(uShadow,0).x), o = 0.;
  for (int i=0;i<6;i++){ float t = a + float(i)*2.39996; o += texture(uShadow, vec3(c.xy + vec2(cos(t),sin(t))*r*sqrt(float(i)+.5), c.z - .0008)); }
  return mix(1., o/6., uShadowOn);
}
vec3 lit(vec3 albedo, vec3 p, vec3 n, float ao, float gloss){
  vec3 v = normalize(uEye - p);
  // The key light is a lamp over the table, not a sun.
  vec3 fromPool = (p - uPool.xyz)/uPool.w;
  float k = max(dot(n, uKeyDir), 0.) * mix(.16, 1., exp(-dot(fromPool, fromPool))); if (k > .02) k *= shadow(p, n);
  vec3 e = mix(uFloor, uSky, n.y*.5+.5)*ao + uKey*k*(.35+.65*ao);
  vec3 spec = gloss > .01 ? uKey * k * pow(max(dot(reflect(-uKeyDir, n), v), 0.), 40.) * gloss * 2. : vec3(0.);
  for (int i=0;i<3;i++){
    vec3 l = uPt[i].xyz - p; float d2 = dot(l,l); l /= sqrt(d2);
    float a = 1./(1. + d2/(uPt[i].w*uPt[i].w));
    e += uPtCol[i] * a * (max(dot(n,l)*.8+.2, 0.)) * (.3+.7*ao);
    if (gloss > .01) spec += uPtCol[i] * a * pow(max(dot(reflect(-l, n), v), 0.), 40.) * gloss;
  }
  return albedo*e + spec;
}
vec3 haze(vec3 c, vec3 p){ return mix(c, uHaze.rgb, 1. - exp(-length(uEye - p)*uHaze.a)); }
`;

const paperVert = `
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aM; layout(location=4) in float aL;
#ifdef INSTANCED
layout(location=5) in vec4 iA; layout(location=6) in vec4 iB;
#endif
uniform mat4 uVP, uModel; uniform vec4 uBend;
out vec3 vP, vN; out vec4 vC, vM; out float vL;
void main(){
  vec3 p = aP, n = aN.xyz; vC = aC;
#ifdef BEND
  float k = smoothstep(.05, uBend.w, p.y); p += uBend.xyz*k*k;
#endif
#ifdef INSTANCED
  float s = sin(iB.w), c = cos(iB.w); mat3 r = mat3(c,0.,-s, 0.,1.,0., s,0.,c);
  p = r*p*iA.w + iA.xyz; n = r*n;
  if (iB.x >= 0. && aC.r > .98 && aC.g > .98 && aC.b > .98) vC.rgb = iB.rgb;
#endif
  vec4 w = uModel*vec4(p,1.); vP = w.xyz; vN = normalize(mat3(uModel)*n); vM = aM; vL = aL;
  gl_Position = uVP*w;
}`;
const paperFrag = `
in vec3 vP, vN; in vec4 vC, vM; in float vL; out vec4 o;
uniform float uGlow, uDim, uAlpha; uniform vec3 uTint;
void main(){
  vec3 n = normalize(vN);
  // Contour lines: along the top of every wall layer, and just inside the rim of every cap.
  float w = fwidth(vL), f = fract(vL), e = fwidth(vM.x);
  float wall = smoothstep(1.-.10-w*1.2, 1.-.10, f) * smoothstep(1., .45, w);
  float rim = (1. - smoothstep(.30-e, .30+e, vM.x)) * smoothstep(1.6, .5, e);
  float line = (abs(n.y) > .5 ? rim : wall) * vM.z;
  vec3 a = lin(vC.rgb*uTint);
  a = mix(a, a*1.5 + .055, line*.55);
  vec3 c = lit(a, vP, n, vM.y, vM.w) * uDim + a*vC.a*uGlow;
  o = vec4(haze(max(c, 0.), vP), uAlpha);
}`;

/* The hill. Each vertex knows its radius on the map and on the tree; uE blends the two. */
const treeVert = `
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB;
uniform mat4 uVP, uModel; uniform float uE, uRise; uniform vec4 uBend;
out vec3 vP, vN, vO; out vec4 vM; 
void main(){
  float th = aA.x, r = mix(aA.y, aA.z, uE), dr = mix(aB.x, aB.y, uE), k = aA.w, kind = aB.z;
  if (aB.w < 5.) r = max(0., r - aB.w);
  float top = kind > .5 ? 1. : 0.;
  vec2 d = vec2(cos(th), sin(th));
  vec3 p = vec3(d.x*r, (k + top)*${(2.75 / 49).toFixed(8)}*uRise + (k+1.)*.0007, d.y*r);
  // Boughs droop a little towards the tips.
  p.y -= uE*.05*pow(clamp(r,0.,1.), 2.)*step(2.5,k);
  vec2 g = normalize(d*max(r,.001) - vec2(-d.y, d.x)*dr);
  vec3 n = kind > 1.5 ? vec3(0.,1.,0.) : vec3(g.x, .0, g.y);
  vO = vec3(p.x, k, p.z);
  float b = smoothstep(.05, uBend.w, p.y); p += uBend.xyz*b*b;
  vec4 w = uModel*vec4(p,1.); vP = w.xyz; vN = normalize(mat3(uModel)*n); vM = vec4(k, top, kind, min(aB.w, .2));
  gl_Position = uVP*w;
}`;
const treeFrag = `
in vec3 vP, vN, vO; in vec4 vM; out vec4 o;
uniform float uE, uRise, uSnow, uLights, uDim, uAlpha; uniform sampler2D uOver;
const float TAU = 6.2831853;
void main(){
  float k = floor(vM.x+.5), u = k/49., t = k < 3. ? 0. : fract((k-3.)/9.);
  vec3 n = normalize(vN); bool cap = vM.z > 1.5;
  float th = atan(vO.z, vO.x), rho = length(vO.xz);
  float up = k + vM.y, speck = noise(vec2(th*14., rho*18.+up*1.6))*.7 + noise(vec2(th*30., rho*50.+up*3.1))*.5;
  float snowy = k < 3. ? 0. : smoothstep(uSnow-2., uSnow+2., k + (speck*2.4 - 1.4)*smoothstep(uSnow+3., uSnow, k));
  vec3 low = lin(vec3(.050,.225,.190)), high = lin(vec3(.15,.43,.31));
  vec3 base = k < 3. ? lin(vec3(.34,.23,.17)) : mix(low, high, clamp(u*.75 + .25*(1.-t) + (speck-.6)*.35, 0., 1.));
  float shade = mix(1., .38, smoothstep(.35, 1., t));
  vec3 snow = lin(vec3(.95,.975,1.));
  vec3 tree = mix(base*(cap ? 1.12 : 1.), snow, cap ? max(snowy, (k > 2. ? .5 : 0.)*smoothstep(.85,1.25,speck)*(1.-t)) : snowy*.92);
  vec3 map = mix(lin(vec3(.776,.878,.729)), vec3(1.), smoothstep(.18,.82,u));
  bool index = mod(k+1., 5.) < .5;
  float e = fwidth(vM.w), rim = cap ? 1.-smoothstep((index?.0085:.0036), (index?.0085:.0036)+e, vM.w) : 0.;
  float wl = fwidth(vM.y), wall = cap ? 0. : smoothstep(.86-wl, .86, vM.y);
  tree = mix(tree, mix(vec3(.22,.50,.36), vec3(1.), snowy), max(rim*.0+wall*(index?.7:.38), cap ? (1.-smoothstep(.006,.006+e,vM.w))*(index?.7:.4) : 0.));
  map = mix(map, lin(vec3(.60,.38,.20)), rim*(index?.95:.8));
  vec4 over = texture(uOver, vO.xz/2.5+.5); map = mix(map, over.rgb/max(over.a,.001), over.a);
  vec3 c = lit(mix(map, tree, uE), vP, n, mix(1., shade, uE), 0.);
  // Light spilling from the garland onto the boughs next to it.
  float level = clamp((vO.y - 3.4 + vM.y)/44.1, 0., 1.), nf = level*6.5 - (th - .4)/TAU, d = (nf - floor(nf+.5))*44.1/6.5;
  float spill = exp(-d*d*.16)*(.35+.65*(1.-t))*smoothstep(.0,.05,level);
  c += tree*vec3(1.,.62,.24)*spill*uLights*uE*2.6;
  o = vec4(haze(c*uDim, vP), uAlpha);
}`;

const sheetVert = `
layout(location=0) in vec2 aP; uniform mat4 uVP, uModel; uniform vec4 uRect; out vec3 vP; out vec2 vU;
void main(){ vU = aP*.5+.5; vec4 w = uModel*vec4(uRect.x + aP.x*uRect.z, .0, uRect.y + aP.y*uRect.w, 1.); vP = w.xyz; gl_Position = uVP*w; }`;
const sheetFrag = `
in vec3 vP; in vec2 vU; out vec4 o; uniform sampler2D uOver; uniform float uE, uDim, uLights;
void main(){
  vec4 t = texture(uOver, vU); vec3 a = t.rgb;
  float r = length(vU-.5)*2.5; 
  float ao = mix(1., mix(.32, 1., smoothstep(.25, 1.25, r)), uE);
  vec3 c = lit(a, vP, vec3(0.,1.,0.), ao, 0.);
  c += a*vec3(1.,.62,.26)*uLights*uE*.22*exp(-pow(r-.95,2.)*6.);
  o = vec4(haze(c*uDim, vP), 1.);
}`;

/* Reflections for glass and baubles: a tiny painted room with a fire, a cold window and strings of lamps. */
const env = `
uniform float uFire;
vec3 env(vec3 d){
  vec3 c = mix(vec3(.030,.022,.020), vec3(.035,.055,.090), d.y*.5+.5);
  c += vec3(1.8,.62,.16)*uFire*pow(max(dot(d, vec3(-.60,-.14,-.79)),0.), 40.);
  vec2 w = vec2(atan(d.x,-d.z), d.y); vec2 q = abs(w - vec2(.52,.20)) - vec2(.24,.19);
  float pane = smoothstep(.02,-.02,max(q.x,q.y)) * step(.012, abs(w.x-.52)) * step(.012, abs(w.y-.26));
  c += vec3(.30,.48,.95)*1.3*pane;
  vec2 b = abs(vec2(atan(d.x,d.z), d.y) - vec2(0.,.22)) - vec2(.24,.23);
  c += vec3(.34,.50,.90)*1.0*smoothstep(.03,-.03,max(b.x,b.y));
  c += vec3(1.,.9,.75)*2.2*smoothstep(.988,.993, dot(d, normalize(vec3(-.35,.85,.42))));
  return c;
}`;
const ballVert = `
layout(location=0) in vec3 aP; layout(location=5) in vec4 iA; layout(location=6) in vec4 iB;
uniform mat4 uVP, uModel; out vec3 vP, vN; out vec4 vC;
void main(){ vec4 w = uModel*vec4(aP*iA.w + iA.xyz, 1.); vP = w.xyz; vN = normalize(mat3(uModel)*aP); vC = iB; gl_Position = uVP*w; }`;
const ballFrag = `
in vec3 vP, vN; in vec4 vC; out vec4 o; uniform float uDim;
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vP), r = reflect(-v, n); float f = pow(1.-max(dot(n,v),0.), 4.);
  vec3 a = lin(vC.rgb);
  float band = fract(n.y*7.), w = fwidth(n.y*7.); a = mix(a, a*1.5+.05, smoothstep(.12+w,.12,band)*.45*smoothstep(.6,.2,w));
  vec3 c = lit(a, vP, n, .75, .9)*.75 + env(r)*mix(a*1.6+.02, vec3(1.), f)*1.1 + a*vC.a;
  o = vec4(haze(c*uDim, vP), 1.);
}`;

const eyeVert = `
layout(location=0) in vec3 aP; uniform mat4 uVP, uModel; out vec3 vP, vN, vO;
void main(){ vec4 w = uModel*vec4(aP,1.); vP = w.xyz; vO = aP; vN = normalize(mat3(uModel)*aP); gl_Position = uVP*w; }`;
const eyeFrag = `
in vec3 vP, vN, vO; out vec4 o;
uniform vec3 uGaze; uniform float uLid, uPupil, uDim, uShine, uAlpha; uniform vec3 uIris, uLidCol;
void main(){
  vec3 q = normalize(vO), g = normalize(uGaze), rx = normalize(cross(vec3(0.,1.,0.), g)), ry = cross(g, rx);
  float a = acos(clamp(dot(q,g),-1.,1.)); vec2 d = vec2(dot(q,rx), dot(q,ry));
  float R = .92, w = fwidth(a);
  // The iris is a contour map too: a crater around the pupil.
  float rings = a*22. + .9*sin(atan(d.y,d.x)*9. + a*5.)*.35, rw = fwidth(rings);
  vec3 iris = mix(uIris*1.25, uIris*vec3(.42,.52,.30), smoothstep(.25,.95,a));
  iris = mix(iris, iris*.45, smoothstep(.16+rw,.16,abs(fract(rings)-.5))*.7*smoothstep(1.,.3,rw));
  float slit = length(d/vec2(mix(.10,.52,uPupil), .66)) ; float pw = fwidth(slit);
  vec3 c = mix(iris, vec3(.004,.004,.006), smoothstep(1.+pw,1.-pw,slit));
  c = mix(c, vec3(.018,.012,.01), smoothstep(R-w,R+w,a));
  vec3 n = normalize(vN), v = normalize(uEye - vP), r = reflect(-v,n);
  c = c*(.42 + .5*uShine) + env(r)*.55*(.12 + .9*pow(1.-max(dot(n,v),0.),3.));
  float s1 = smoothstep(.17,.13,length(q.xy - normalize(vec3(.38,.46,1.)).xy)), s2 = smoothstep(.07,.045,length(q.xy - normalize(vec3(-.30,-.25,1.)).xy));
  c += vec3(1.)*(s1*1.5 + s2*.55);
  float lid = q.y - mix(.98 - .22*q.x*q.x, -.35, uLid), low = -q.y - mix(.97, .32, uLid);
  float L = max(lid, low), lw = fwidth(L), rows = fract(q.y*9.);
  vec3 skin = lit(lin(uLidCol)*mix(1.,.72,step(.82,rows)), vP, n, .9, 0.);
  c = mix(c, skin, smoothstep(-lw, lw, L)); c *= 1. - .75*smoothstep(-.16,0.,L)*(1.-step(0.,L));
  o = vec4(haze(c*uDim, vP), uAlpha);
}`;

/* The glass bauble: 0 the night sky seen from inside, 1 its far wall seen from outside, 2 the glass itself. */
const globeVert = `
layout(location=0) in vec3 aP; uniform mat4 uVP, uModel; out vec3 vP, vN, vO;
void main(){ vec4 w = uModel*vec4(aP,1.); vP = w.xyz; vO = aP; vN = normalize(mat3(uModel)*aP); gl_Position = uVP*w; }`;
const globeFrag = `
in vec3 vP, vN, vO; out vec4 o; uniform float uMode, uTime, uOpen, uRipple;
vec3 sky(vec3 d, out float cover){
  float h = d.y;
  vec3 c = mix(vec3(.075,.052,.105), vec3(.024,.060,.115), smoothstep(-.34,.10,h));
  c = mix(c, vec3(.006,.018,.045), smoothstep(.05,.85,h));
  c += vec3(.16,.07,.05)*exp(-pow((h+.30)*7.,2.));
  float az = atan(d.x,-d.z);
  // Aurora: folded curtains, also drawn as contour bands.
  float f = az*2.3 + .55*sin(az*3. + uTime*.13) + .25*sin(az*7.-uTime*.21), fold = fbm(vec2(f*2.2, uTime*.06));
  float lift = .30 + .14*sin(az*2.+1.) + .10*fold, y = (h - lift)/.30;
  float curtain = smoothstep(0.,.07,y)*exp(-max(y,0.)*3.0)*smoothstep(.36,.75,fold + .16*sin(f*9.));
  float bands = .72 + .28*smoothstep(.5,.8,fract(y*7.+fold*2.));
  c += mix(vec3(.08,.85,.42), vec3(.52,.16,.80), smoothstep(.05,.75,y))*curtain*bands*.62;
  vec2 g = vec2(az*26., h*26.); vec2 id = floor(g); float s = hash(id); vec2 q = fract(g)-.5-(vec2(hash(id+3.),hash(id+9.))-.5)*.7;
  c += vec3(.85,.92,1.)*smoothstep(.075,.0,length(q))*step(.86,s)*(.5+.5*sin(uTime*(1.+s*3.)+s*40.))*smoothstep(-.1,.25,h)*1.6;
  cover = mix(.30, .52, smoothstep(.0,-.32,h));
  return c;
}
void main(){
  vec3 d = normalize(vO); float cover;
  if (uMode < .5) { vec3 c = sky(d, cover); o = vec4(c, mix(1., cover, uOpen)); return; }
  if (uMode < 1.5) { vec3 c = sky(d, cover); o = vec4(c, 1.); return; }
  vec3 n = normalize(vN), v = normalize(uEye - vP), r = reflect(-v,n); float nv = max(dot(n,v),0.), f = .035 + .965*pow(1.-nv, 4.2);
  float frost = smoothstep(.45,1.,fbm(d.xy*5.+d.z*4.))*smoothstep(.62,.12,nv)*.35;
  vec3 c = env(r)*f*1.25 + vec3(.35,.5,.8)*frost*.35 + vec3(1.)*pow(max(dot(r, normalize(vec3(-.35,.8,.5))),0.), 500.)*5.;
  c += vec3(.6,.8,1.)*uRipple*pow(1.-nv,1.5)*.4;
  float edge = smoothstep(.30,.0,nv);
  o = vec4(c, edge*.45 + frost*.5);
}`;

/* Billboards. kind: 0 glow, 1 round flake, 2 fish, 3 fire, 4 smoke */
const spriteVert = `
layout(location=0) in vec2 aP; layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; layout(location=7) in vec4 iC;
uniform mat4 uVP; uniform vec3 uRight, uUp; out vec2 vU; out vec4 vC, vK;
void main(){ float s = sin(iC.y), c = cos(iC.y); vec2 q = mat2(c,s,-s,c)*(aP*vec2(1.,iC.z)); vU = aP; vC = iB; vK = iC; gl_Position = uVP*vec4(iA.xyz + (uRight*q.x + uUp*q.y)*iA.w, 1.); }`;
const spriteFrag = `
in vec2 vU; in vec4 vC, vK; out vec4 o; uniform float uTime;
void main(){
  float r = length(vU), k = vK.x; vec3 c = vC.rgb; float a = 0.;
  if (k < .5) { a = (exp(-r*r*7.)*.9 + exp(-r*r*90.)*2.5)*smoothstep(1.,.6,r); o = vec4(c*a*vC.a, 0.); return; }
  if (k < 1.5) a = smoothstep(1.,.35,r);
  else if (k < 2.5) {
    vec2 p = vU*vec2(1.15,1.6); p.y += .10*sin(p.x*4. + uTime*9. + vK.w*30.);
    float body = length(p*vec2(1.,2.0) - vec2(-.18,0.)) - .56, tail = max(abs(p.y) - (p.x-.28)*.75, p.x - .82); tail = max(tail, .28 - p.x);
    a = smoothstep(.05,-.05,min(body,tail)); c = mix(c, c*.45, smoothstep(.09,.05,length(p-vec2(-.48,.08)))); c *= .75+.25*step(.45,fract(p.x*6.));
  }
  else if (k < 3.5) {
    vec2 p = vU; float n = fbm(vec2(p.x*2.6+vK.w*7., p.y*1.7 - uTime*1.5)); float h = p.y*.5+.5;
    float w = (1.-h)*.95*(.55+.8*n); float body = smoothstep(.0,.35, w - abs(p.x + (n-.5)*.5*h)) * smoothstep(1.,.75,h) * smoothstep(0.,.08,h);
    float bands = floor(body*4.+n*.6)/4.; o = vec4(mix(vec3(1.,.16,.02), vec3(1.,.58,.14), bands)*bands*vC.a, 0.); return;
  }
  else a = smoothstep(1.,.0,r)*.55*(.55+.6*noise(vU*2.+vK.w*20.));
  a *= vC.a; o = vec4(c*a, a);
}`;

/* Snow lives in a unit cube that wraps around, clipped to a sphere. */
const snowVert = `
layout(location=0) in vec2 aP; layout(location=5) in vec4 iA;
uniform float uFloorY; uniform mat4 uVP; uniform vec3 uRight, uUp, uSize, uBoxC, uBoxH; uniform float uTime, uStir, uFish; uniform vec4 uBall; out vec2 vU; out vec4 vC, vK;
void main(){
  float a = iA.w*6.283, sp = .5 + iA.w;
  vec3 p = iA.xyz + vec3(.03*sin(uTime*.4*sp+a), -uTime*.022*sp, .03*cos(uTime*.33*sp+a));
  float sw = uStir*(1.+sp); p += .10*sw*vec3(sin(uTime*2.1+iA.y*17.), abs(sin(uTime*1.3+a)), cos(uTime*1.9+iA.x*13.));
  p = fract(p)*2.-1.; float r = length(p);
  float keep = step(r, .955)*smoothstep(.0,.05, p.y+uFloorY);
  vec3 w = p*uBall.w + uBall.xyz; vec3 bx = abs(w-uBoxC)-uBoxH; keep *= step(0., max(bx.x,max(bx.y,bx.z))); float size = uSize.x*(.45+iA.w*.9)*mix(1.,5.,uFish);
  vec4 c = uVP*vec4(w,1.); size = max(size, uSize.y*c.w); float cap = uSize.z*c.w*mix(1.,3.4,uFish), shrink = size > cap ? cap/size : 1.; size *= shrink;
  float s = sin(a + uTime*.6*(iA.w-.5)*(1.-uFish)), co = cos(a*(1.-uFish) + uTime*.6*(iA.w-.5)*(1.-uFish)); vec2 q = uFish > .5 ? aP*vec2(iA.w>.5?1.:-1.,1.) : mat2(co,s,-s,co)*aP;
  vU = aP; vK = vec4(1. + uFish, 0., 1., iA.w); vC = vec4(mix(vec3(.80,.90,1.), mix(vec3(1.,.55,.25), vec3(.45,.80,1.), step(.5,fract(iA.w*7.))), uFish), .85*keep*smoothstep(.0,.02,c.w));
  gl_Position = keep < .5 ? vec4(2.,2.,2.,1.) : uVP*vec4(w + (uRight*q.x + uUp*q.y)*size, 1.);
}`;

const full = `const vec2 V[3] = vec2[3](vec2(-1.,-1.),vec2(3.,-1.),vec2(-1.,3.)); out vec2 vU; void main(){ gl_Position = vec4(V[gl_VertexID],0.,1.); vU = V[gl_VertexID]*.5+.5; }`;
const down = `in vec2 vU; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst;
void main(){ vec4 s = texture(uTex,vU)*4.; for(int i=0;i<4;i++){ vec2 d = vec2(i&1, i>>1)*2.-1.; s += texture(uTex, vU + d*uPx)*1.; } s /= 8.;
  if (uFirst > .5) { float l = max(s.r,max(s.g,s.b)); s.rgb *= smoothstep(.75,1.8,l); s.rgb = min(s.rgb, vec3(9.)); } o = vec4(s.rgb,1.); }`;
const up = `in vec2 vU; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uGain;
void main(){ vec3 s = vec3(0.); for(int i=0;i<4;i++){ vec2 d = vec2(i&1, i>>1)*2.-1.; s += texture(uTex, vU + d*uPx*.5).rgb*2.; } s += texture(uTex, vU+vec2(uPx.x,0.)).rgb + texture(uTex, vU-vec2(uPx.x,0.)).rgb + texture(uTex, vU+vec2(0.,uPx.y)).rgb + texture(uTex, vU-vec2(0.,uPx.y)).rgb; o = vec4(s/12.*uGain,1.); }`;
/* Depth of field: everything is a tabletop model, so it should look like one. */
const blur = `in vec2 vU; out vec4 o; uniform sampler2D uTex, uDepth; uniform vec2 uPx, uClip; uniform float uFocus, uMax, uAper;
float coc(vec2 u){ float d = texture(uDepth,u).r, z = d > .99999 ? uClip.y : 2.*uClip.x*uClip.y/(uClip.y+uClip.x-(2.*d-1.)*(uClip.y-uClip.x)); float c = uAper*(1.-uFocus/z); return clamp(c > 0. ? max(0.,c-.10*uAper) : min(0.,c+.25*uAper), -1., 1.); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main(){ float c0 = coc(vU), a0 = hash(gl_FragCoord.xy)*6.283; vec3 s = texture(uTex,vU).rgb; s = min(s, vec3(6.)); float w = 1., m = abs(c0);
  for(int i=1;i<=26;i++){ float r = sqrt(float(i)/26.), a = float(i)*2.39996 + a0; vec2 u = vU + vec2(cos(a),sin(a))*r*uMax*uPx; float c = coc(u); 
    float k = c > c0 + .05 ? smoothstep(r-.18, r, abs(c0)) : smoothstep(r-.18, r, abs(c)); s += min(texture(uTex,u).rgb, vec3(6.))*k; w += k; m += abs(c)*k; }
  o = vec4(s/w, clamp(m/w*2.2,0.,1.)); }`;
const final = `in vec2 vU; out vec4 o; uniform sampler2D uTex, uBloom, uBlur; uniform float uTime, uFade, uUseBlur, uWarp, uAspect;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
vec3 grab(vec2 u){ vec3 c = texture(uTex,u).rgb; if (uUseBlur > .5) { vec4 b = texture(uBlur,u); c = mix(c, b.rgb, smoothstep(.08,.45,b.a)); } return c; }
void main(){ vec2 d = vU-.5; vec3 c = grab(vU);
  if (uWarp > .002) { vec2 k = d*dot(d,d)*uWarp; c = vec3(grab(vU - k).r, c.g, grab(vU + k).b); }
  c += texture(uBloom,vU).rgb*.85;
  c *= 1. - .62*smoothstep(.35,1.05, length(d*vec2(min(uAspect,1.6),1.1)));
  c = aces(c*1.12*uFade); c = pow(c, vec3(1./2.2)); c += (hash(gl_FragCoord.xy + fract(uTime)*91.)-.5)*.018; o = vec4(c,1.); }`;

const V = (body, defs = '') => HEAD + defs + body, F = (...parts) => HEAD + parts.join('\n');
export const PROGRAMS = {
  paper: [V(paperVert), F(srgb, light, paperFrag)],
  paperBend: [V(paperVert, '#define BEND\n'), F(srgb, light, paperFrag)],
  paperMany: [V(paperVert, '#define INSTANCED\n'), F(srgb, light, paperFrag)],
  tree: [V(treeVert), F(srgb, light, treeFrag)],
  sheet: [V(sheetVert), F(srgb, light, sheetFrag)],
  ball: [V(ballVert), F(srgb, light, env, ballFrag)],
  eye: [V(eyeVert), F(srgb, light, env, eyeFrag)],
  globe: [V(globeVert), F(srgb, 'uniform vec3 uEye;', env, globeFrag)],
  sprite: [V(spriteVert), F(srgb, spriteFrag)],
  snow: [V(snowVert), F(srgb, spriteFrag)],
  shade: [V(paperVert), HEAD + 'void main(){}'],
  shadeBend: [V(paperVert, '#define BEND\n'), HEAD + 'void main(){}'],
  shadeMany: [V(paperVert, '#define INSTANCED\n'), HEAD + 'void main(){}'],
  shadeTree: [V(treeVert), HEAD + 'void main(){}'],
  down: [V(full), F(down)], up: [V(full), F(up)], blur: [V(full), F(blur)], final: [V(full), F(final)],
};
