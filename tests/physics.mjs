// Pure numerical checks. Run with "node tests/physics.mjs" without a browser or npm.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const page = name => readFileSync(new URL('../'+name+'/index.html', import.meta.url), 'utf8');
const journey=page('falling'), atlas=page('orbits');
const catalogue = html => html.split('const RAW=`')[1].split('`;')[0];
assert.equal(catalogue(journey),catalogue(atlas),'Pages must use the same measured elements');
assert.equal(createHash('sha256').update(catalogue(journey)).digest('hex'),
  '39f8027fdebcd565040e801732e9cef48935c5555dc0da015a89efcf0fef1e2d',
  'The original 39-star catalogue changed');

function section(html,from,to){
 const i=html.indexOf(from),j=html.indexOf(to,i+from.length);
 assert(i>=0&&j>i,'Missing source section '+from);
 return html.slice(i,j)
}
function near(x,y,tolerance,name){
 assert(Math.abs(x-y)<tolerance,`${name}: ${x} vs ${y} ± ${tolerance}`)
}
// Evaluate both implementations directly, including their own unit conversions,
// Newton solves, orientation, velocities, light delay and data-panel formatting.
function model(html){
 const code=section(html,'const TAU=','async function noise3D(')+section(html,' const dateOf=y=>',' const fmtSpan=');
 return runInNewContext(code+';({STARS,kepE,Eof,orbitAtE,seen,KMS,RS_KM,RS_YR,AU,clockRate,einsteinShift,passDate'+
   (html===journey?',shadowDeg,fallingShadow,radialFall,thrustG,tidalG,dripU,UNIT_S,orbitalMass,horizonTide,spectrumAt,BR_GAMMA,kerrISCO,kerrCritical,kerrClock,nullPath,connectLight':'')+'})',{}, {timeout:1500})
}
const j=model(journey),a=model(atlas),TAU=Math.PI*2;
const periodTests=[-2,-1,-.67,-.5,-.001,-1e-7,0,1e-7,.001,.25,.5,.94,1,2,8];
for(const [name,sim] of [['Journey',j],['Atlas',a]]){
 const {STARS,AU,KMS,RS_KM,seen,Eof,kepE,orbitAtE,clockRate,einsteinShift,passDate}=sim;
 assert.equal(STARS.length,39);
 assert.equal(new Set(STARS.map(s=>s.n)).size,39);
 assert(RS_KM>12580000&&RS_KM<12590000);
 for(const star of STARS){
  assert(star.P>0&&star.e>=0&&star.e<1);
  const epochs=[1995,2018.379,2034.4,2100,...periodTests.map(f=>star.tP+star.P*f)];
  for(const t of epochs){
   const M=TAU*(t-star.tP)/star.P,wrapped=M-Math.floor(M/TAU)*TAU;
   for(const [E,m] of [[kepE(wrapped,star.e),wrapped],[Eof(star,t),M]]){
    near(E-star.e*Math.sin(E),m,1e-10,name+' Kepler residual '+star.n+' at '+t)
   }
   for(const local of sim===j?[true,false]:[false]){
    const v=new Float64Array(7);
    seen(star,t,v,local);
    assert(v.every(Number.isFinite),'Non-finite orbit for '+star.n);
    const distance=Math.hypot(...v.slice(0,3));
    assert(distance>=star.a*(1-star.e)-1e-6&&distance<=star.a*(1+star.e)+1e-6);
    near(t-v[6],(local?distance:v[2])*sim.RS_YR,1e-10,'Light delay '+star.n);
    if(sim===a){
     const expected=new Float64Array(7);
     j.seen(j.STARS.find(s=>s.n===star.n),t,expected,false);
     assert.deepEqual(v,expected,'Journey/Atlas disagreement for '+star.n)
    }
   }
  }
  const next=passDate(star,2046.38);
  if(star.P>100)assert.equal(next,'~2046');else assert.equal(next,'May 2046')
 }
 const s2=STARS.find(s=>s.n==='S2'),v=new Float64Array(7);
 orbitAtE(s2,0,s2.tP,v);
 const r=Math.hypot(...v.slice(0,3)),speed=Math.hypot(...v.slice(3,6))*KMS;
 assert(r/AU>118&&r/AU<120);
 near(speed,7738,1,'S2 pericentre speed');
 near(einsteinShift(r,speed),206,2,'S2 relativistic redshift in km/s');
 near(s2.dw*10800/Math.PI,12.16,.05,'S2 Schwarzschild advance in arcminutes');
 near(60/clockRate(4.2),68.74,.01,'Distant seconds per local minute at 4.2 Rₛ');
 assert(v[1]<0,'Pericentre lies south of the centre');
 orbitAtE(s2,Math.PI,s2.tP+s2.P/2,v);
 assert(v[1]>0&&Math.abs(v[0])<v[1],'Apocentre lies north of the centre');
 let peak=-Infinity;
 for(let i=-4096;i<=4096;i++){
  const E=i*Math.PI/4096,t=s2.tP+(E-s2.e*Math.sin(E))/s2.n2;
  orbitAtE(s2,E,t,v);
  peak=Math.max(peak,v[5]*KMS)
 }
 near(peak,3967,1,'S2 maximum receding velocity in km/s');
 const copy=sim===j?journey:atlas;
 const speedText='about '+(100*Math.round(speed/100)).toLocaleString('en-US')+' km/s';
 assert.equal(copy.split(speedText).length-1,sim===j?2:1,name+' and Field Guide must use the model speed');
 assert.doesNotMatch(copy,/7,650 km\/s|grows to fill your sky|at 7,700 km\/s/);
 assert.match(copy,/simulated (disk of )?glowing gas/);
 console.log(name+' · 39 orbits, Kepler residuals < 1e-10, S2 '+speed.toFixed(1)+' km/s, peak line of sight +'+peak.toFixed(1)+' km/s')
}

const {STARS,shadowDeg,fallingShadow,radialFall,UNIT_S,tidalG,thrustG,dripU}=j;
const s2=STARS[1],mass=j.orbitalMass(s2),emit=new Float64Array(7);
near(s2.a/j.AU,1031.3158086,1e-6,'S2 semimajor axis from distance and angle');
near(mass,4.261e6,500,'Kepler inversion at the precision of the published fit');
near(j.horizonTide(4.261e6),tidalG(1),1e-13,'Tidal normalization');
near(j.horizonTide(10)/tidalG(1),(4.261e6/10)**2,.001,'Horizon tidal ratio');
near(j.horizonTide(10),2*299792458**2/(29532.5008**2*9.80665),.01,'Stellar-mass horizon, two metres');
j.orbitAtE(s2,0,s2.tP,emit);
const line=j.spectrumAt(emit);
near(j.BR_GAMMA,2.1661,1e-10,'Rest wavelength');
near(line.radial,2219.191,.001,'Receding speed at pericentre');
near(line.einstein,206.002,.001,'Einstein contribution');
near(line.gravity+line.transverse,line.einstein,1e-10,'Gravity and transverse Doppler decomposition');
near(line.gravity,106,1,'Gravitational redshift');
near(line.transverse,100,1,'Transverse Doppler with gravitational cross term');
near(line.total,2426.72,.01,'Combined equivalent velocity, including cross term');
near(line.wavelength,2.1836338412,1e-9,'Observed Brackett-γ in May 2018');
const arrival=s2.tP+emit[2]*j.RS_YR;
j.seen(s2,arrival,emit,false);
near(j.spectrumAt(emit).wavelength,line.wavelength,1e-7,'Light-delayed line');
j.orbitAtE(s2,Math.PI,s2.tP+s2.P/2,emit);
assert(j.spectrumAt(emit).wavelength<j.BR_GAMMA,'Blue on the approaching leg');
console.log('S2 · '+Math.round(mass)+' solar masses, '+line.wavelength.toFixed(6)+' μm, +'+line.einstein.toFixed(1)+' km/s · tidal ratio '+(j.horizonTide(10)/tidalG(1)).toExponential(4));

for(const [spin,isco,pro,retro] of [
 [0,3,Math.sqrt(27)/2,-Math.sqrt(27)/2],
 [.5,2.116501264765,2.048133329357,-3.069077862358],
 [.9,1.160441520881,1.422210701738,-3.416159615223],
 [.94,1.011796552350,1.320753920722,-3.449819402973],
 [1,.5,1,-3.5]
]){
 const k=j.kerrCritical(spin),a=spin/2;
 near(j.kerrISCO(spin),isco,1e-10,'Prograde ISCO '+spin);
 near(k.bPro,pro,1e-10,'Prograde impact '+spin);
 near(k.bRetro,retro,1e-10,'Retrograde impact '+spin);
 near(j.kerrClock(19.5,spin,1),Math.sqrt(1-19.5/(19.5**2+a*a)),1e-12,'Polar clock '+spin);
 near(j.kerrClock(19.5,spin,0),Math.sqrt((19.5**2-19.5+a*a)/(19.5**2+a*a+a*a/19.5)),1e-12,'Equatorial clock '+spin);
 for(const [r,b] of [[k.pro,k.bPro],[k.retro,k.bRetro]]){
  // Check both the Kerr radial potential and its derivative at the double root.
  near((r*r+a*a-a*b)**2-(r*r-r+a*a)*(b-a)**2,0,1e-10,'Critical R');
  near(4*r*(r*r+a*a-a*b)-(2*r-1)*(b-a)**2,0,1e-10,'Critical R prime')
 }
}
for(const [degrees,target] of [[168,5.5],[175.56142619,5.5],[184.43857381,5.5],[192,5.5],[524,8]]){
 const phi=degrees*Math.PI/180,b=j.connectLight(19.5,phi,target),path=[];
 j.nullPath(b,19.5,phi,path);
 near(path.at(-1)[0],target,1e-5,'Returning photon at emitter');
 near(path.at(-1)[1],phi,1e-9,'Swept angle');
 assert(path.every(([r])=>r>1.5));
 if(target===8){
  near(b,2.60,.003,'Grazing ray');
  near(Math.min(...path.map(([r])=>r)),1.5,.05,'Turning point near photon sphere');
  const close=path.filter(([r])=>r<2),sweep=close.at(-1)[1]-close[0][1];
  assert(sweep>1.5*Math.PI&&sweep<TAU,'One near-critical loop')
 }
 for(let i=1;i<path.length-1;i++){
  const u=1/path[i][0],du=(1/path[i+1][0]-1/path[i-1][0])/(path[i+1][1]-path[i-1][1]);
  near(du*du+u*u*(1-u),1/b**2,1e-5,'Conserved null impact')
 }
}
const captured=[];
j.nullPath(2.50,19.5,TAU,captured);
assert.equal(captured.at(-1)[0],1);
assert(captured.every(([r],i)=>!i||r<captured[i-1][0]),'Captured ray turns inward without a bounce');
console.log('Kerr ISCO and both critical limbs at five spins, disk, grazing and captured null rays passed');
near(shadowDeg(1.5),90,.025,'Photon sphere');
assert(shadowDeg(1.1)>90&&shadowDeg(3)<90);
near(Math.sin(shadowDeg(100000)*Math.PI/180)*100000,Math.sqrt(27)/2,.0001,'Distant shadow');
near(tidalG(1),.00011575,1e-8,'Horizon tidal stretch over two metres in g');
near(thrustG(4.2),23650,1,'Stationary thrust in g');
assert.equal(thrustG(1),Infinity);
near(tidalG(.1)/tidalG(1),1000,1e-9,'Inverse-cube tidal scaling');
near(STARS[1].L,1800,.001,'S2 V-band solar luminosities');
for(const star of STARS.filter(s=>s.sp==='l')){
 const scale=star.L/1800*10**(.4*(star.mK-13.95));
 assert(scale>.005&&scale<.02,'Cool giants must be much fainter in V for equal K')
}
const massOffsets=STARS.filter(s=>s.n!=='S2').map(s=>Math.abs((s.a/j.AU)**3/s.P**2/4.261e6-1)).sort((x,y)=>x-y);
near(massOffsets[19],.01,.004,'Typical non-S2 mass offset');
assert.match(journey,/38 orbits.*about 1%/);
assert.match(journey,/shadow swells beneath you/);
assert.match(journey,/0\.0001 g/);
for(const r0 of [1.02,1.5,4.2,8,19.5,40]){
 const path=radialFall(r0),energy=Math.sqrt(1-1/r0);
 near(path.total,Math.PI/2*r0**1.5,1e-10,'Total proper time');
 near(fallingShadow(r0,r0)*180/Math.PI,shadowDeg(r0),.001,'Static and released shadow must match');
 let previous=Infinity;
 for(let i=0;i<=1000;i++){
  const t=path.total*i/1000,r=path.radius(t);
  assert(r>=0&&r<previous&&r<=r0);
  near(t+path.remaining(r),path.total,1e-6,'Inverse radial trajectory');
  previous=r
 }
 for(const r of [r0,1.01,1,1-1e-8,.65,.1,.0035]){
  const U=dripU(r,energy),gamma=Math.hypot(1,U);
  near(gamma-U/Math.sqrt(r),energy,5e-8,'Conserved energy of infaller');
  near(U-gamma/Math.sqrt(r),-Math.sqrt(Math.max(0,1/r-1/r0)),5e-8,'Radial four-velocity');
  const limb=fallingShadow(r,r0);assert(limb>0&&limb<Math.PI)
 }
 const at=path.total-path.remaining(1);
 near(path.radius(at),1,1e-7,'Horizon crossing');
 assert(path.remaining(1)*UNIT_S>27&&path.remaining(1)*UNIT_S<67)
}
near(radialFall(4.2).remaining(1)*UNIT_S,30.3,.1,'Time inside the horizon');
near(fallingShadow(1.25,4.2)*180/Math.PI,44.2,.1,'Apparent shadow just outside');
near(fallingShadow(.65,4.2)*180/Math.PI,54,.1,'Apparent shadow inside');
console.log('Clock rate, thrust, tides, radial fall, shadow geometry, photometry and copy passed');

// Recompute the old, expensive normalization once here instead of at page load.
const {haloV,turbM}=runInNewContext(section(journey,'const haloV=',' const KEYE=')+';({haloV,turbM})');
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
let integral=0,mean=0;
const d=.05;
for(let rho=d/2;rho<25;rho+=d)for(let z=-25+d/2;z<25;z+=d){
 const r=Math.hypot(rho,z);if(r<.12||r>24)continue;
 const h=.45*rho+.05;
 integral+=2*Math.PI*rho*d*d*Math.exp(-.5*z*z/(h*h))*r**-4*(1-smooth(6,15,r))*smooth(.95,1.5,r)
}
const noise=await runInNewContext(section(journey,'async function noise3D(','// the colour of any')+';noise3D(64)',
 {performance:{now:()=>0}},{timeout:5000});
for(let i=0;i<noise.length;i+=2)mean+=(noise[i]/255*.55+noise[i+1]/255*.7)**5*6;
near(integral,haloV,1e-12,'Halo volume');near(mean/(noise.length/2),turbM,1e-12,'Mean turbulence');
console.log('Precomputed halo and turbulence match numerical reference');
