"use strict";
// Dependency-free joint, direction and timing checks. See visual-field-motion.js
// for the real browser, actual game state and captured frames.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const source = "assets/fielder_ready_codex/";
const meta = JSON.parse(read(source+"fielder_ready.json"));
assert.deepEqual(meta.anchorPx,[256,488]);
assert.equal(meta.gloveHand,"left");
function png(file,w,h) {
  const data=fs.readFileSync(path.join(root,file));
  assert.equal(data.readUint32BE(16),w);
  assert.equal(data.readUint32BE(20),h);
  assert.equal(data[25],6,"transparent RGBA: "+file);
}
png(source+meta.sheet,2048,1024);
for (const team of ["away","home"]) png("assets/field-motion/"+team+".png",1280,1560);
const ctx={URL,document:{currentScript:{src:"http://127.0.0.1:8766/field-motion.js"},
  createElement:()=>({getContext:()=>({drawImage(){}})})},
  Image:class {async decode(){}},Path2D:class {}};
const F=vm.runInNewContext(read("field-motion.js")+"\nFieldMotion;",ctx);
async function checks() {
  await F.ready;
  for(const {index,direction,file,dx,dy} of meta.frames) {
    png(source+file,512,512);
    assert.equal(F.directions[index],direction);
    assert.equal(F.direction(dx,dy),index);
    assert.equal(F.direction(.05,-.12,index),index);
  }
  assert.equal(F.direction(-.45,1,0),0);
  assert.equal(F.direction(-.38,1,1),1);
  assert.equal(F.direction(-.62,1,0),1);
  const t=F.tracker(),sample=(id,time,x)=>t.sample(id,time,{x,y:0},{x:0,y:1});
  sample("SS",0,0);
  const run=sample("SS",.2,57);
  assert.equal(run.dir,6);
  assert.equal(run.stride,.5);
  assert.equal(sample("SS",.2,57).distance,57);
  assert.equal(sample("SS",.23,53).action,"turn");
  assert.equal(sample("SS",.32,53).action,"brake");
  assert.equal(sample("P",.32,53).action,"ready");
  assert.equal(sample("SS",.7,53).action,"ready");
  t.reset();assert.equal(sample("SS",0,400).distance,0);
  let depth=0,draws=0,glove=false;
  const g=new Proxy({save(){depth++;},restore(){depth--;},createLinearGradient(){return {addColorStop(){}}},
    drawImage(img,...n) {
      draws++;assert(n.every(Number.isFinite));
      if(n[1]===2176*.625 && n[2]===160*.625)glove=true;
    }},{get:(obj,key)=>obj[key]||(()=>{})});
  let poses=0;
  for(const team of ["away","home"])for(let dir=0;dir<8;dir++) {
    const basic={dir,team,x:120,y:300,height:119,time:1,seed:1,stride:0};
    const target={x:72,y:-164};
    for(const name of F.catches){
      const m=F.cue({...basic,target},name,0);
      const gloveAtContact=F.skeleton(m).hands[1];
      assert(Math.hypot(gloveAtContact.x-target.x,gloveAtContact.y-target.y)<1e-6);
      if(name==="jumpCatch")assert(F.skeleton(m).air>0);
      assert.equal(F.skeleton(F.cue(m,name,.7)).air,0);
    }
    const forward=F.vector(dir);
    // Broadcast poses: separate planted legs and keep each knee below its hip.
    if([0,1,7].includes(dir))for(const action of ["celebrate","highFive","bow"]) {
      for(let j=0;j<32;j++) {
        const m={...basic,action,show:true,time:j/24,cheer:1};
        const s=F.skeleton(m);
        for(const i of [0,1]) {
          const side=i?1:-1;
          assert(s.feet[i].x*side>60 && s.knees[i].x*side>25);
          assert(s.knees[i].y>s.hip.y+44 && s.feet[i].y>s.knees[i].y+25);
          if(action==="bow")assert(s.feet[i].y>=-43);
        }
        F.render(g,m);
        assert.equal(depth,0);
      }
    }
    // Around the bases, the lifted knee drives forward while the heel clears the waist.
    if(Math.abs(forward.x)>.5)for(const runner of [false,true]) {
      for(let j=0;j<64;j++) {
        const m={...basic,action:"sprint",show:true,runner,stride:j/64,moving:true,
          speed:246,worldHeight:119,strideLength:119*(runner?1.16:.87)};
        const s=F.skeleton(m);
        assert(s.cleatOffset*forward.x>0);
        for(const i of [0,1]) {
          const hipX=s.hip.x+(i?32:-32)*forward.y;
          assert((s.knees[i].x-(hipX+s.feet[i].x)/2)*forward.x>0);
          assert(s.feet[i].y>s.hip.y+55);
        }
        F.render(g,m);
        assert.equal(depth,0);
      }
    }
    for(const name of F.throws){
      const m=F.cue({...basic},name,0);
      const s=F.skeleton(m);
      assert.equal(s.grip,1);
      const release=F.render(g,m);
      assert(Math.hypot(release.ball.x-release.hand.x,release.ball.y-release.hand.y)<1e-6);
      assert(s.hands[0].x*forward.x+(s.hands[0].y-(name==="toss"?-119:-271))*forward.y>0);
    }
    for(const name of Object.keys(F.motions)) {
      const runner=name.startsWith("runner");
      for(let i=0;i<32;i++) {
        const m=F.cue({...basic,runner,time:i/16,stride:i/16,speed:240,turn:.3,brake:.7,
          dirt:true,moving:/Run|Start|Turn|Return|run$|carry|turn/.test(name)},name,(i-12)/20,.43);
        glove=false;
        const pose=F.render(g,m);
        assert.equal(depth,0);
        if(name!=="ready")assert.equal(glove,!runner,name); // Intact pose embeds the mitt.
        for(const p of [pose.glove,pose.hand,...pose.feet])assert(Number.isFinite(p.x+p.y));
        poses++;
      }
    }
    // At the edge of the catch circle the ball stays inside the leather.
    // A foot plants and the glove reaches, without shifting the actor's origin.
    for(const target of [{x:-130,y:285},{x:414,y:-188},{x:-257,y:330}]){
      const m=F.cue({...basic,target},"scoopCatch",0);
      const s=F.skeleton(m),p=F.render(g,m),u=m.height/464;
      assert(Math.hypot(p.glove.x-m.x-target.x*u,p.glove.y-m.y-target.y*u)<.001);
      assert(Math.hypot(s.hands[1].x-target.x,s.hands[1].y-target.y)<=45.001);
      assert(Math.hypot(p.ball.x-p.glove.x,p.ball.y-p.glove.y)<.001);
    }
    const m={...basic,moving:true,speed:210,action:"run"};
    const a=F.skeleton(m),b=F.skeleton({...m,stride:.5});
    assert(a.feet[0].y>a.feet[1].y && b.feet[0].y<b.feet[1].y);
    assert(F.skeleton(F.cue({...basic,runner:true},"runnerSlide",0,.3)).hip.y>-90);
  }
  assert(draws>poses);
  assert(!read("field-motion.js").includes("Math.random")&&!read("field-scene.js").includes("Math.random"));
  console.log("Field motion checks passed",{poses,actions:Object.keys(F.motions).length});
}
checks().catch(error=>{console.error(error);process.exitCode=1;});
