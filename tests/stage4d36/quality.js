'use strict';
const E=require('../audit35/engine'),assert=require('node:assert/strict');
function test(){
 const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' != '+y);
 const pts=getHomePlatePoints(),[a,b,c,d,e]=pts,w=b.x-a.x;
 assert.equal(pts.length,5);
 near(a.x,e.x);near(b.x,c.x);near(a.y,b.y);near(e.y,c.y);
 const originalWidth=72*.9*field.plateScale,depth=originalWidth*.70;
 near(field.strikeZoneWidth,72*.90);near(w,originalWidth*.90);
 near((a.x+b.x)/2,field.plateX);near(d.x,field.plateX);
 near(c.y-a.y,depth/2);near(d.y-a.y,depth);
 near(a.y,field.plateY-12*.9*field.plateScale);
 for(const p of pts)assert(isBallTouchingHomePlate(p.x,p.y,.01));
 for(const sign of [-1,1]){
   for(const type of Object.keys(pitchTypes)){
     const r=getPitchRadius(type),x=field.plateX+sign*(w/2+r);
     assert(isBallTouchingHomePlate(x-.01*sign,field.plateY,r));
     assert(!isBallTouchingHomePlate(x+.01*sign,field.plateY,r));
     assert(!isBallTouchingHomePlate(field.plateX+sign*(originalWidth*.95/2+r-.01),field.plateY,r));
   }
   near(getHomePlateEdgeXAtY(c.y,sign),field.plateX+sign*w/2);
   near(getHomePlateEdgeXAtY((c.y+d.y)/2,sign),field.plateX+sign*w/4);
 }
 ball.y=d.y+ball.radius-.01;assert(!hasBallPassedHomePlate());ball.y+=.02;assert(hasBallPassedHomePlate());
 near(actualPitchSpeedBoost/pitchSpeedBase,.6498);
 assert.equal(defaultBattingTuning,'D');
 near(swingTimeAtProgress(.56),131.25);
 const lead=[157.5,157.5,157.5/1.15,157.5,157.5/1.20,157.5/1.15];
 const speed=[.684,.62928,.684,.684,.6498,.62928];
 const curves={old:[1,.98,.85,.65,.5,.30,.1,0],normal:[1,1,.9,.73,.58,.30,.1,0],strong:[1,1,.92,.77,.62,.33,.1,0]};
 for(const [j,k] of ['current','A','B','C','D','E'].entries()){
   selectBattingProfile(k);
   near(swingTimeAtProgress(.56),lead[j]);near(actualPitchSpeedReductionScale*battingSpeedRatio(),speed[j]);
   let prior=-1,z=1;
   for(let i=0;i<=1000;i++){
     const p=i/1000,t=swingTimeAtProgress(p);
     near(swingProgressAtTime(t),p);assert(t>prior);prior=t;
     const s=getZoneScoreFromDistanceRate(i/5);assert(s<=z+1e-10&&s>=0);z=s;
   }
   for(const [i,x] of [0,20,50,80,100,130,170,190].entries())near(getZoneScoreFromDistanceRate(x),curves[activeBatting.zone][i]);
   near(swingTimeAtProgress(.82)-swingTimeAtProgress(.42),112.5);
 }
 const fire=(difficulty,method='strong',delay=-lead[4],comparePractice=true,side='R',meet=5)=>
   window.battingAnalyzer.runTrial({observe:true,exact:true,mode:'stage4',pitchType:'normal',speed:150,meet,power:5,position:'initial',
     pitcherX:640,targetX:640,comparePractice,difficulty,batterId:'otani',pitcherId:'shohei',method,side,delay,seed:946111,dt:5,trace:true});
 for(const side of ['R','L'])for(const meet of [1,5,10]){
   const current=fire('current','take',0,true,side,meet);
   const zone=getGoodContactZonePoints();
   const live=fire('E','take',0,false,side,meet);
   assert.deepEqual(getGoodContactZonePoints(),zone);
   assert.equal(live.actualSpeed,150);
   assert.equal(live.pitch.result.kind,'strike');
   near((current.pitch.plateTime-current.pitch.release)/(live.pitch.plateTime-live.pitch.release),.95);
   for(const type of ['strong','weak','grounder']){
     const m=fire('D',type,-lead[4],true,side,meet).pitch.contact;
     assert(m&&m.progress<=.82);
     near(m.swingTiming.idealLead,lead[4]);
   }
   assert(!fire('D','strong',-400,true,side,meet).pitch.contact);
 }
}
E.simulate(E.read('batting-analyzer.js'),test,{});
console.log('4-D.3.6 geometry, response, contact limits and all six profiles passed');
