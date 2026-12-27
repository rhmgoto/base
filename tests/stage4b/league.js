module.exports=(code,job)=>{
 code=code.replace("v:f.exitSpeedKmh","wall:+!!f.wallHit,fence:+!!f.fenceOver,h:f.maxHeightMeters,bt:f.ballTime,v:f.exitSpeedKmh");
 if(job==="fresh")code=code.replace("357000+pair","920710+pair");
 if(job==="field")code=code.replace('outcome:a?.result','...a?.observed,outcome:a?.result');
 if(job==="clubs")code=code.replace('357000+pair','463100+pair').replace('    args.setup?.(i);',`
    const type=Math.floor(i/20);
    for(const team of teams){
      const [meet,power]=[[5,5],[9,4],[4,9],[10,10],[6,6],[6,6]][type];
      for(const slot of selected[team].batters)slot.player={...slot.player,meet,power,run:5};
      const [fastKmh,stuff,control,bend]=type===4?[162,9,9,9]:type===5?[125,3,3,3]:[145,6,6,6];
      for(const p of selected[team].pitchers)Object.assign(p,{fastKmh,stuff,control,rightBreak:bend,leftBreak:bend,slowChange:bend,fastChange:bend});
    }
    args.setup?.(i);`);
 return code;
}
