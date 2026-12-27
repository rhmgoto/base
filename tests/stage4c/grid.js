'use strict';
const E=require('./base'),write=E.writer('grid');
const rows=[];
const methods=['strong','strong','strong','weak','grounder','bunt','take'];
const types=['slow','normal','fast','special'];
for(let i=0;i<12600;i++){
 const [meet,power]=[[3,3],[5,5],[9,4],[6,7],[5,9],[10,10]][Math.floor(i/2100)];
 const j=i%2100,side=j%2?'L':'R',k=Math.floor(j/2)%5,lane=Math.floor(j/10)%15;
 const offset=[0,5,-5,10,-10,15,-15,20,-20,30,-30,45,-45,60,-60][(Math.floor(j/150)+lane*4+k)%15];
 const method=methods[(Math.floor(j/150)+lane+k)%7];
 const pitchType=types[k%4],curve=k===4?(lane%2?1:-1):0;
 rows.push({seed:i+723441,exact:true,observe:true,trace:true,side,pitchType,speed:[110,131,150,165,121][k],curve,batterId:'otani',pitcherId:'shohei',meet,power,position:Math.floor(j/150)%2?'initial':'back',method,course:'x',lane,mode:'stage4',delay:-157.5+offset,dt:5});
}
function run({rows,emit}){
 const save=recordBatterPlateAppearance,resolve=resolveSwingResult;
 recordBatterPlateAppearance=(kind,...args)=>{
   extra.record=kind;extra.outcome=defenseState.outcome;extra.fielder=defenseState.chosenFielder?.role;
   return save(kind,...args);
 };
 resolveSwingResult=c=>{
   const result=resolve(c);
   extra.total=getBattingFeedbackBalancedScore(getBattingFeedbackScoreInput(c,result.battedProfile));
   extra.internal=getContactFeedbackScore(c);
   return result;
 };
 for(const spec of rows){
   const radius=getPitchRadius(spec.pitchType),edge=Math.max(...getHomePlatePoints().map(p=>p.x))-field.plateX+radius;
   const lane=spec.lane,dx=[0,edge*.50,edge*.75,edge*.90,edge-.025*radius*2,edge+radius/2,edge+radius,edge+radius*4][Math.ceil(lane/2)];
   spec.targetX=field.plateX+dx*(lane%2?1:-1)*(spec.side==='R'?1:-1);
   extra={rolls:[]};
   const u=window.battingAnalyzer.runTrial(spec),p=u.pitch;
   const {feedback,display,...play}=p;
   const {settings,pitch,trace,...meta}=u;
   const m=p.contact,v=p.flight,g=p.unified;
   const data=m&&spec.method!=='bunt'?[battingFeedback.grade,spec.meet,spec.power,spec.pitchType,m.timeDiff,m.timingScore,m.sweetSpotScore,m.barrelScore,m.zoneScore,g?.quality,v?.exitSpeedKmh,v?.launchAngleDegrees,extra.record,!!p.fieldFoul||p.result.kind==='foul',spec.side,m.x,m.swingTiming?.edge]:null;
   emit({meta,trace,play,extra}, {data,spec,kind:p.result.kind,label:p.result.label,region:m?.impact?.region,t:m?.impact?.t,trajectory:v?.trajectory,dx:v?.direction?.x,dir:battingFeedback.direction,course:battingFeedback.course,description:battingFeedback.description,record:extra.record,selected:extra.arc?.selected});
 }
}
let src=E.load('script.js');
src=E.replace(src,'  if (fairRoll >= solid) return null;', '  extra.arc={solid,selected:fairRoll<solid};\n  if (fairRoll >= solid) return null;');
src=E.replace(src,'  const unifiedProfile = {','  Object.assign(extra,{liftTransfer,liftGrade});\n  const unifiedProfile = {');
let analyzer=E.load('batting-analyzer.js');
analyzer=analyzer.replace('    Math.random=seedRandom(settings.seed);','    const rand=seedRandom(settings.seed);Math.random=()=>{const v=rand();extra.rolls.push(v);return v;};');
E.simulate('let extra={};\n'+analyzer,run,{rows:rows.slice(0,+(E.count||rows.length)),emit:(x,r)=>{
 const {rolls,...ex}=x.extra;
 write({...r,hash:E.hash([x.meta,x.play,ex]),trace:E.hash(x.trace),rng:E.hash(rolls),draws:rolls.length});
}},()=>src);



