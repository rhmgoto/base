"use strict";

// Presentation only. The game owns the clock, pitch, swing, contacts and camera.
// Sheet coordinates are local to the 512 px cells, ordered as in the two JSONs.
duelMotion = (() => {
  const pitching = {
    scale: .3, anchor: [256, 494], restY: 72, rearToeY: 425, frontX: 12,
    lift: .15, hold: .48, stride: .56, separate: .68, plant: .80, throw: .93,
    through: -20, follow: 116, settle: 224, stepBack: 315, recover: 490,
    hand: [184, 191], breath: 3
  };
  const batting = {
    scale: .476, anchor: [265, 470], restY: 58,
    offsets: [[0, 0], [0, 0], [55, 0], [84, -5], [101, -5], [49, -4]],
    // Fractions of the regular judgment sweep, then milliseconds from input.
    plant: .19, turn: .235, extend: .385, impact: .62,
    rise: 277, wrap: 360, settle: 435, returnLead: 155, breath: 2.1
  };
  const effects = { dust: .66, trail: .55, flash: 116 };
  const radians = Math.PI / 180;
  const mix = (a, b, t) => a + (b - a) * t;
  const fraction = (a, b, t) => clamp((t - a) / (b - a), 0, 1);
  function smooth(a, b, t) {
    const s = fraction(a, b, t);
    return s * s * (3 - 2 * s);
  }
  const clock = () => pauseMenuState.active ? pauseMenuState.startedAt : gameNow();
  const sheets = { pitch: {}, bat: {} };
  const state = { release: null, input: null, taken: null, spark: null, idleOffset: 0 };

  function reset() {
    state.release = state.input = state.taken = state.spark = null;
  }
  function release(p) {
    state.release = { at: p.releaseTime, x: p.startX, y: p.startY };
    state.input = null;
  }
  function swing(now, type) {
    // A late input can make contact in the very first update. Shorten only
    // the visual step, never the judgment window or the in-game swing.
    const lead = ball.inPitch ? ball.plateTime - now : Infinity;
    state.input = type === "bunt" ? null : { at: now, load: preparation(now), pace: mix(.32, 1, smooth(50, 198, lead)) };
  }
  function finish() {
    if (!state.input && !isBuntStanceActive() && ball.inPitch) state.taken = { at: clock() };
  }
  function resume(ms) {
    state.idleOffset += ms;
    for (const cue of [state.release, state.taken, state.spark]) if (cue) cue.at += ms;
  }
  function preparation(now) {
    if (pendingPitch) return smooth(.18, .78, (now - pitcher.windupTime) / pitchWindupDuration);
    if (ball.inPitch) return 1;
    return state.taken ? 1 - smooth(0, 275, now - state.taken.at) : 0;
  }

  // キットごとに初回の読み込み時だけ関節パーツを切り出す。
  function surface(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  // Isolate opaque joint layers once, tightly cropped. Adjacent cells are
  // never sampled. Anchors below remain in the original artwork coordinates.
  function part(sprite, x, y, w, h, outline) {
    const c = surface(w, h);
    const g = c.getContext("2d");
    if (outline) {
      g.translate(-x, -y);
      g.clip(new Path2D(outline));
      g.translate(x, y);
    }
    g.drawImage(sprite.image, sprite.sx + x, sprite.sy + y, w, h, 0, 0, w, h);
    return { image: c, sx: 0, sy: 0, sw: w, sh: h, x, y,
      crest: y < 50 && w > 150 ? sprite.crest : null };
  }
  function draw(piece, x = 0, y = 0, angle = 0, ax = 0, ay = 0) {
    if (angle) {
      ctx.save();
      ctx.translate(x + ax, y + ay);
      ctx.rotate(angle);
      x = -ax;
      y = -ay;
    }
    ctx.drawImage(piece.image, piece.sx, piece.sy, piece.sw, piece.sh, x + piece.x, y + piece.y, piece.sw, piece.sh);
    if (piece.crest) {
      const [p,cx,cy,...shape] = piece.crest;
      uniforms.crest(ctx,p,x+cx,y+cy,...shape);
    }
    if (angle) ctx.restore();
  }
  const crowns = [[256,69,46],[264,70,44,-.1,.88],[271,82,44,-.07,.85],
    [294,65,43,-.14,.81],[284,73,44,-.1,.87],[312,97,43,-.1,.87]];
  function build(image, kind, palette) {
    const frames = Array.from({ length: 6 }, (_, i) => ({
      crest: kind === "pitch" && palette ? [palette,...crowns[i]] : null,
      image, sx: (i % 3) * 512, sy: Math.floor(i / 3) * 512, sw: 512, sh: 512, x: 0, y: 0
    }));
    if (kind === "pitch") {
      const [set, lift, stride, cock, reach, follow] = frames;
      set.top = part(set, 166, 22, 180, 260);
      set.bottom = part(set, 193, 268, 122, 234);
      set.glove = part(set, 211, 174, 87, 81, "M218 224 Q219 173 237 178 Q292 181 293 229 L275 248 L237 248 Z");
      lift.top = part(lift, 150, 22, 192, 247, "M150 22 H342 V269 H284 Q219 227 169 219 H150 Z");
      lift.back = part(lift, 204, 303, 83, 200, "M222 303 L289 325 V505 H208 L225 407 Z");
      lift.shoe = part(lift, 151, 309, 84, 74, "M151 316 L227 316 V382 H151 Z");
      lift.leg = part(lift, 148, 222, 163, 161, "M160 226 Q186 215 210 229 L284 273 L314 279 Q301 360 219 298 L221 312 L241 375 L146 383 Z");
      // Keep the support leg and the stepping leg independent of the jersey.
      stride.body = part(stride, 160, 28, 229, 277, "M188 28 H390 V305 H295 V271 H164 L203 207 L193 181 Z");
      stride.returnTop = part(stride, 111, 28, 278, 277, "M111 28 H390 V305 H295 V271 H111 Z");
      stride.rear = part(stride, 168, 268, 141, 165, "M168 268 H296 V292 Q257 290 245 325 L222 355 L232 433 H168 Z");
      stride.lead = part(stride, 237, 286, 80, 213, "M245 324 Q248 295 286 288 L306 301 L317 499 H237 V361 Z");
      stride.hand = part(stride, 111, 183, 46, 50, "M112 196 L141 183 L154 201 L150 232 L112 232 Z");
      cock.body = part(cock, 173, 20, 222, 482, "M241 20 H397 V504 H177 V227 L216 171 L218 86 Z");
      cock.hand = part(cock, 170, 50, 52, 56, "M170 93 L180 48 H222 L219 87 L194 103 Z");
      reach.body = part(reach, 172, 25, 203, 477, "M185 26 H378 V504 H171 V248 L190 219 L220 195 L207 155 Z");
      reach.hand = part(reach, 132, 139, 98, 110, "M134 141 L172 140 L219 171 Q239 184 218 234 L199 224 L182 249 L132 249 Z");
      follow.body = part(follow, 85, 42, 307, 461, "M85 43 H392 V274 L293 275 L258 255 L250 280 L277 502 H85 Z");
      follow.arm = part(follow, 212, 211, 141, 211, "M218 222 Q255 191 284 242 L350 337 V421 H290 L289 334 L251 276 L230 277 Z");
    } else {
      const [stance, load, step, contact, high, finish] = frames;
      // Remove the original barrel at the glove. The same black bat is
      // now articulated independently of the torso through the entire arc.
      stance.top = part(stance, 140, 54, 221, 251, "M140 185 H200 L203 159 L194 51 H365 V307 H140 Z");
      stance.bottom = part(stance, 139, 296, 225, 184);
      load.top = part(load, 135, 52, 211, 242, "M132 160 L180 150 L194 145 L183 51 H349 V248 L267 253 L253 287 L135 297 Z");
      load.bottom = part(load, 144, 281, 116, 198, "M144 280 H256 L239 318 L249 477 H144 Z");
      load.shoe = part(load, 246, 337, 91, 71);
      load.leg = part(load, 233, 263, 106, 145, "M234 295 L251 289 Q290 251 331 267 L338 403 L240 405 L246 341 L234 336 Z");
      step.top = part(step, 129, 54, 204, 246, "M129 183 L156 180 L173 164 L178 51 H337 V305 H129 Z");
      step.bottom = part(step, 89, 290, 331, 188);
      contact.body = part(contact, 96, 55, 305, 424, "M96 54 H399 V190 L275 190 L260 239 L274 285 L398 420 V484 H96 Z");
      contact.gloves = part(contact, 297, 197, 73, 57, "M300 217 Q307 188 351 208 L370 213 L359 226 L370 236 L359 253 L324 251 L320 222 L300 222 Z");
      high.body = part(high, 91, 51, 291, 428, "M91 53 H306 L324 136 L333 145 L348 172 L384 227 V483 H91 Z");
      finish.core = part(finish, 122, 45, 316, 434, "M160 48 H440 V483 H122 V278 L234 251 L218 196 L191 165 Z");
      finish.body = part(finish, 122, 45, 316, 434, "M122 48 H440 V483 H122 V244 L154 179 L140 175 Z");
    }
    return frames;
  }
  function framesFor(kind,team) {
    return uniforms ? uniforms.image(team,kind) : sheets[kind][team];
  }
  // 単体モーションテストと従来の埋め込み先でも同じ関節処理を使う。
  async function load(kind,path) {
    if (uniforms) {
      uniforms.register(kind,(img,p)=>build(img,kind,p));
      return;
    }
    try {
      const image = new Image();
      image.src = path;
      await image.decode();
      if (image.naturalWidth === 1536 && image.naturalHeight === 1024)
        sheets[kind].away = sheets[kind].home = build(image,kind);
    } catch { /* script.js の予備画像を使用 */ }
  }
  const ready = Promise.all([
    load("pitch", "assets/pitcher_codex/pitcher_6.png"),
    load("bat", "assets/batter_swing_codex/batter_swing_6.png")
  ]);

  // Rounded, outlined links bridge joints when the near limb crosses in
  // front of the uniform. Shoes, hands and gloves come from the sheets.
  const navy = ["#09112d", "#243974", "#111c47"];
  const red = ["#400d21", "#aa2a41", "#63142c"];
  const white = ["#c6c1de", "#fff", "#f5f4ff"];
  const skin = ["#de7846", "#ffdbab", "#f7ae76"];
  const kit = team => uniforms?.team(team).armShade || (team === "home" ? red : navy);
  function link(x, y, u, v, width, palette, shirt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(v - y, u - x));
    ctx.lineCap = "round";
    const paint = ctx.createLinearGradient(0, -width / 2, 0, width / 2);
    paint.addColorStop(0, palette[0]);
    paint.addColorStop(.38, palette[1]);
    paint.addColorStop(1, palette[2]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.hypot(u - x, v - y), 0);
    ctx.lineWidth = width + 5;
    ctx.strokeStyle = "#100e1a";
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = paint;
    ctx.stroke();
    // スイングの腕は肩から手まで可変長。袖口を上腕の長さに追従させる。
    if (shirt) {
      const length=Math.hypot(u-x,v-y);
      const cuff=Math.min(55,length*.58);
      const cloth=ctx.createLinearGradient(0,-width/2,0,width/2);
      shirt.sleeveShade.forEach((c,i)=>cloth.addColorStop(i*.5,c));
      ctx.save();
      ctx.beginPath();ctx.rect(-width,-width,cuff+width,width*2);ctx.clip();
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length,0);ctx.strokeStyle=cloth;ctx.stroke();
      ctx.lineCap="butt";
      for(const d of shirt.double?[4,11]:[5]){
        ctx.beginPath();ctx.moveTo(cuff-d-3,-width*.48);
        ctx.quadraticCurveTo(cuff-d+3,0,cuff-d-3,width*.48);
        ctx.lineWidth=shirt.double?3.5:5;ctx.strokeStyle=shirt.trim;ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  function strideLeg(x, y, kneeX, kneeY, ankleX, ankleY, team) {
    const p=uniforms?.team(team);
    const colors=p?.legShade||white;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(ankleX, ankleY);
    ctx.lineWidth = 52;
    ctx.strokeStyle = "#1a1525";
    ctx.stroke();
    const shade = ctx.createLinearGradient(0, kneeY - 26, 0, ankleY + 19);
    shade.addColorStop(0, colors[2]);
    shade.addColorStop(.23, colors[1]);
    shade.addColorStop(.46, colors[0]);
    shade.addColorStop(.74, colors[2]);
    shade.addColorStop(1, colors[0]);
    ctx.strokeStyle = shade;
    ctx.lineWidth = 47;
    ctx.stroke();
    // A single seam runs through both sections, including a bent knee.
    ctx.translate(12, 4);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(ankleX, ankleY);
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = p?.seam || "#4c5172";
    ctx.stroke();
    if (p?.stripes) {
      ctx.lineWidth=1.7;
      ctx.translate(-15,0);ctx.stroke();ctx.translate(-14,0);ctx.stroke();
    }
    ctx.restore();
  }
  function dust(x, y, age, scale) {
    if (age < 0 || age > 170) return;
    const t = age / 170;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = effects.dust * (1 - t);
    ctx.fillStyle = "#ffe8b0";
    for (let i = 0; i < 7; i++) {
      const spread = (i % 2 ? -1 : 1) * (13 + (15 + i * 3) * t);
      ctx.beginPath();
      ctx.ellipse(spread, -(i % 3 + 1) * 4 * Math.sin(t * 2.67), 2 + i % 3, 1.5, -.15, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }

  function setPose(frames, up, breath, drop, team) {
    const [set, lift] = frames;
    if (up < .08) {
      draw(set.bottom);
      draw(set.top, -7 * up, -breath, -.012 * breath, 256, 278);
      draw(set.glove, -6 * up - breath, -breath * 1.5);
      return;
    }
    const turn = smooth(.06, .8, up);
    const offset = -17 * turn;
    // Pivot about the back spike throughout the lift.
    ctx.save();
    ctx.translate(offset, 0);
    draw(lift.back, -17 - offset);
    ctx.translate(0, drop);
    link(245, 279, 250, 351 - drop, 50, uniforms?.team(team).legShade || white);
    if (turn >= .5 && up <= .94) link(221, 224, 246, 252, 53, kit(team));
    if (turn < .5) draw(set.top, -8 * turn, -breath, -.04 * turn, 256, 272);
    else draw(lift.top, 0, -breath, .055 * (1 - turn), 258, 262);
    if (up > .94) {
      draw(lift.leg);
    } else {
      const kx = mix(278, 195, turn) + drop * .8;
      const ky = mix(365, 252, up);
      const sx = mix(277, 198, smooth(.15, .96, up)) + drop * .45;
      const sy = mix(435, 318, up) - drop * .4;
      strideLeg(274, 282, kx, ky, sx, sy, team);
      draw(lift.shoe, sx - 198, sy - 318, -.36 * (1 - turn), 198, 318);
    }
    ctx.restore();
  }

  function strideFeet(frame, weight, returning) {
    const remaining = 1 - weight;
    // The rear toe stays at the rubber as the knee bends and the belt drops.
    const extension = (pitching.anchor[1] - pitching.rearToeY) * remaining;
    ctx.save();
    ctx.translate(0, frame.rear.y);
    ctx.scale(1, 1 + extension / (pitching.rearToeY - frame.rear.y));
    draw(frame.rear, 0, -frame.rear.y);
    ctx.restore();
    // Swing the lead cleat out from the hip. On the way back, lift it off
    // the ground before drawing it alongside the pivot foot.
    const bend = returning ? Math.sin(weight * Math.PI) * .18 : remaining * .54;
    ctx.save();
    ctx.translate(275, 294);
    ctx.rotate(remaining * (returning ? .07 : .42));
    ctx.scale(1, 1 - bend);
    draw(frame.lead, -275, -294);
    ctx.restore();
  }

  // Hand track in unmirrored game pixels relative to the pitcher. The last
  // key is the pending pitch's actual launch point, not an estimated offset.
  function throwingHand(p, age, tx, ty) {
    const stride = smooth(.62, .755, p);
    const cock = smooth(.75, .89, p);
    const fire = fraction(.89, 1, p);
    const drive = fire * fire * (2 - fire);
    const cross = smooth(0, pitching.follow, age);
    return {
      x: mix(mix(mix(-14, -33, stride), -21, cock), tx, drive) + 38 * cross,
      y: mix(mix(mix(-14, 6, stride), -32, cock), ty, drive) + 5 * Math.sin(cross * Math.PI) + 3 * cross
    };
  }

  function followArm(arm, age, hx, hy) {
    // Shoulder (244,242) to fingertips (326,411) in the follow-through cell.
    // The fingers trace the back of the ball until it leaves the hand. Keep
    // the sleeve's width constant as the arm swings through and foreshortens.
    const armAngle = Math.atan2(82, 169);
    const dx = hx - 244, dy = hy - 242 - ball.radius / pitching.scale;
    const free = smooth(0, 52, age);
    const finish = .61 * (1 - smooth(36, pitching.follow, age))
      - .13 * smooth(pitching.follow, pitching.settle, age);
    ctx.save();
    ctx.translate(244, 242);
    ctx.rotate(mix(-Math.atan2(dx, dy), finish - armAngle, free));
    ctx.scale(1, mix(Math.hypot(dx, dy) / Math.hypot(82, 169), 1, free));
    ctx.rotate(armAngle);
    draw(arm, -244, -242);
    ctx.restore();
  }

  function pitch(team) {
    const frames = framesFor("pitch",team);
    if (!frames) return false;
    const cfg = pitching;
    const now = clock();
    const event = pendingPitch || state.release;
    const age = pendingPitch ? now - pendingPitch.releaseTime : event ? now - event.at : Infinity;
    const inMotion = age < cfg.recover;
    if (!pitcherReady && !pendingPitch && !isPitching && !inMotion && !isAnyPracticeMode() &&
        (uniforms?.image(team,"extra") || pitcherWaitingSprite.complete && pitcherWaitingSprite.naturalWidth)) return false;
    const p = pendingPitch ? clamp((now - pitcher.windupTime) / pitchWindupDuration, 0, 1) : inMotion ? 1 : 0;
    const flip = activePitcher.throws === "L" ? -1 : 1;
    const s = cfg.scale;
    const stride = smooth(cfg.stride, cfg.plant, p);
    // In the stride cell the back spike touches y=425 and the front y=494.
    // Register those two points instead of sliding the whole sprite forward.
    const returning = age >= cfg.stepBack;
    const weight = stride * (1 - smooth(cfg.stepBack, cfg.recover, age));
    const stepDepth = cfg.anchor[1] - cfg.rearToeY;
    const plantY = cfg.restY + stepDepth * s;
    const beltDrop = stepDepth * weight;
    const breath = Math.sin((now - state.idleOffset) * .0037) * cfg.breath;
    const boost = isReliefBoostActive(activePitcher);
    ctx.save();
    ctx.translate(pitcher.x, pitcher.y);
    ctx.scale(flip, 1);
    const planted = smooth(.62, 1, weight);
    drawFireworksContactShadow(-7, cfg.restY - 2, 31, 1 - .72 * planted);
    if (planted > 0) drawFireworksContactShadow(cfg.frontX, plantY - 1, 26, 1.24 * planted);
    dust(cfg.frontX, plantY, age + pitchWindupDuration * (1 - cfg.plant), .7);
    if (boost) {
      ctx.shadowBlur = 14;
      ctx.shadowColor = "#ff4630";
    }
    if (p < cfg.separate) {
      const up = smooth(cfg.lift, cfg.hold, p) * (1 - .78 * weight);
      ctx.translate(-cfg.anchor[0] * s, cfg.restY - cfg.anchor[1] * s);
      ctx.scale(s, s);
      setPose(frames, up, breath, beltDrop, team);
    } else {
      const [, , stridePose, cock, reach, follow] = frames;
      const releaseX = ((pendingPitch ? event.startX : event.x) - pitcher.x) * flip;
      const releaseY = (pendingPitch ? event.startY : event.y) - pitcher.y;
      const hand = throwingHand(p, age, releaseX, releaseY);
      const index = returning ? 2 : age >= cfg.through ? 5 : p >= cfg.throw ? 4 : p >= cfg.plant ? 3 : 2;
      const anchor = [0, 0, 277, 306, 260, 230][index];
      const x = cfg.frontX - s * anchor;
      const y = cfg.restY + (beltDrop - cfg.anchor[1]) * s;
      const hx = (hand.x - x) / s;
      const hy = (hand.y - y) / s;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      if (index === 2) strideFeet(stridePose, weight, returning);
      if (returning) {
        draw(stridePose.returnTop);
      } else if (index === 2 || index === 3) {
        const raised = index === 3;
        const ax = raised ? 222 : 207;
        const ay = raised ? 182 : 173;
        const ex = raised ? 165 : 164;
        const ey = mix(191, 139, smooth(.75, .88, p));
        link(ax, ay, ex, ey, 39, kit(team));
        link(ex, ey, hx, hy, 28, raised ? kit(team) : skin);
        draw(raised ? cock.body : stridePose.body);
        draw(raised ? cock.hand : stridePose.hand, hx - (raised ? 198 : 137), hy - (raised ? 79 : 207));
      } else if (index === 4) {
        draw(reach.body);
        const down = smooth(-62, cfg.through, age);
        const elbow = 187 + 29 * down;
        const elbowY = mix(151, 269, down);
        // Transfer the ball from the palm to the fingertips at release.
        const palmY = hy - 42 * smooth(-45, cfg.through, age);
        link(209, 195, elbow, elbowY, 52, kit(team));
        link(elbow, elbowY, hx + 10, palmY - 15, 40, kit(team));
        draw(reach.hand, hx - cfg.hand[0], palmY - cfg.hand[1]);
      } else {
        draw(follow.body);
        followArm(follow.arm, age, hx, hy);
      }
      ctx.restore();
      ctx.shadowBlur = 0;
      if (pendingPitch) drawBaseballIcon(hand.x, hand.y, ball.radius, "#fff", 0);
    }
    ctx.restore();
    if (boost) drawTemporaryBoostFloatingLabel(pitcher.x, pitcher.y + cfg.restY + beltDrop * s - 116, getReliefPitcherBoostLabel(activePitcher));
    return true;
  }

  function batShape(x, y, angle, length, trail = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (trail) {
      ctx.save();
      ctx.globalAlpha = trail * effects.trail;
      ctx.beginPath();
      ctx.arc(0, 0, length, 0, .52);
      ctx.lineTo(length * .77, length * .44);
      ctx.arc(0, 0, length * .75, .48, 0, true);
      ctx.closePath();
      const glow = ctx.createLinearGradient(0, 0, 0, length * .49);
      glow.addColorStop(0, "#fff498");
      glow.addColorStop(1, "rgba(255,253,217,0)");
      ctx.fillStyle = glow;
      ctx.fill();
      ctx.restore();
    }
    const ink = ctx.createLinearGradient(0, -7, 0, 7);
    for (const [v, c] of [[0,"#131018"],[.21,"#716e72"],[.31,"#eee5d7"],[.49,"#494549"],[.79,"#17151c"],[1,"#292635"]]) ink.addColorStop(v, c);
    ctx.strokeStyle = "#100e18";
    ctx.fillStyle = ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-2, -2.8);
    ctx.bezierCurveTo(length * .4, -3, length * .6, -7, length - 3, -7);
    ctx.bezierCurveTo(length + 2, -7, length + 2, 7, length - 3, 7);
    ctx.bezierCurveTo(length * .6, 7, length * .4, 3, -2, 2.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  function loadBat(frames, up, step, breath) {
    const [stance, lift, stride] = frames;
    const f = step > .54 ? 2 : up > .47 ? 1 : 0;
    const pose = frames[f];
    const [ox, oy] = batting.offsets[f];
    const hand = [[201,193], [180,154], [161,176]][f];
    if (step > .79) {
      draw(stride.bottom, ...batting.offsets[2]);
    } else if (up < .075 && step < .08) {
      draw(stance.bottom);
    } else {
      draw(lift.bottom);
      if (up > .93 && step < .12) {
        draw(lift.leg);
      } else {
        const ankleX = mix(285, 406, step);
        const ankleY = 411 - 65 * up * (1 - step) + 8 * step;
        const kneeX = mix(295, 359, step);
        const kneeY = mix(360 - 64 * up, 359, step);
        strideLeg(240, 310, kneeX, kneeY, ankleX, ankleY, battingTeam);
        draw(lift.shoe, ankleX - 281, ankleY - 345, -.22 + .23 * up, 281, 345);
      }
    }
    const lean = -6 * up + 15 * step;
    const dx = f === 2 ? ox - 13 * (1 - step) : lean;
    const dy = oy - breath + (f === 1 ? 3 : 0);
    const gripX = dx + hand[0], gripY = dy + hand[1];
    const angle = (-106 - up * 15 - 23 * step - 14 * step ** 4 + breath * 1.1) * radians;
    ctx.save();
    ctx.translate(gripX, gripY);
    ctx.scale(1 / batting.scale, 1 / batting.scale);
    window.battingAnalyzer?.sprite(f+1,angle,72-14*up+6*step);
    batShape(0, 0, angle, 72 - 14 * up + 6 * step);
    ctx.restore();
    draw(pose.top, dx, dy);
  }

  // Use the same sweep as findBestSwingContact, including meet scaling.
  // getBatSegment has an inner dead zone, so reconstruct the full handle
  // from the OUTER endpoint during the usable, forward part of the swing.
  function path(progress, flip) {
    const angle = getBatSwingArc(progress).angle;
    const length = 172 * batLengthMultiplier * getMeetBatLengthScale();
    const segment = getBatSegment(progress);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const end = length * (1 - (dx < 0 ? batInnerTrimRatio : batOuterTrimRatio));
    return { angle, length: length * (1 - batOuterTrimRatio),
      x: (segment.x2 - batter.x) * flip - dx * end,
      y: segment.y2 - batter.y - dy * end };
  }

  // The camera briefly holds the confirmed contact. The old capture used
  // the preceding RAF, which could still be showing the load on a fast pitch.
  let impactPoint = null;
  function captureContact(best) {
    if (!hasBat() || !swingState.madeContact || !Number.isFinite(best?.swingProgress)) return;
    impactPoint = best;
    try { drawPlateScene(best); }
    finally { impactPoint = null; }
  }

  function turnBat(frames, team, age, progress, flip, pace = 1) {
    const cfg = batting;
    const s = cfg.scale;
    const [, , , contact, high, finish] = frames;
    const forward = impactPoint ? 1 : smooth(cfg.turn * pace, cfg.extend * pace, progress);
    const strike = path(progress, flip);
    // Pose only the held PNG on a confirmed hit. Keep the bat length fixed
    // and limit the reach of the arms, including on assisted contacts.
    if (impactPoint) {
      const dx = (impactPoint.x - batter.x) * flip - strike.x;
      const dy = impactPoint.y - batter.y - strike.y;
      const angle = Math.atan2(dy, dx);
      const target = clamp(angle, getBatSwingArc(maxRegularSwingContactProgress).angle, getBatSwingArc(.42).angle);
      strike.angle = Math.min(strike.angle, target);
      const reach = clamp(Math.hypot(dx, dy) - strike.length + 5, 0, 36);
      strike.x += reach * Math.cos(strike.angle);
      strike.y += reach * Math.sin(strike.angle);
    }
    const lift = smooth(swingTimeAtProgress(maxRegularSwingContactProgress), cfg.rise, age);
    const wrap = smooth(cfg.rise, cfg.wrap, age);
    const settle = smooth(cfg.wrap, cfg.settle, age);
    const px = cfg.anchor[0], py = cfg.anchor[1] - cfg.restY / s;
    const [ix, iy] = cfg.offsets[3], [rx, ry] = cfg.offsets[4], [fx, fy] = cfg.offsets[5];
    const grip = 20 * smooth(.42, cfg.impact, progress);
    const hx = mix(mix(mix(230, px + (strike.x + Math.cos(strike.angle) * grip) / s, forward), rx + 319, lift), fx + 152, wrap);
    const hy = mix(mix(mix(195, py + (strike.y + Math.sin(strike.angle) * grip) / s, forward), ry + 155, lift), fy + 179, wrap)
      - Math.sin(wrap * Math.PI) * 55;
    const lower = smooth(swingState.duration + swingState.followHoldDuration - cfg.returnLead, swingState.duration + swingState.followHoldDuration - cfg.returnLead / 2, age);
    const angle = mix(mix(-158 * radians, strike.angle - 2 * Math.PI, forward), -560 * radians, wrap) - .06 * settle + 79 * radians * lower;
    const length = mix(mix(63, strike.length - grip, forward), 68, lift);
    const trail = smooth(.38, cfg.impact, progress) * (1 - lift);
    function barrel() {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.scale(1 / s, 1 / s);
      window.battingAnalyzer?.sprite(wrap>.13?6:lift>.84?5:4,angle,length);
      batShape(0, 0, angle, length, trail);
      ctx.restore();
    }
    if (wrap > .90) {
      barrel();
      draw(finish.body, fx, fy, .035 * (1 - settle), 372, 438);
      return;
    }
    if (wrap > .13) {
      // Hide the hands behind the helmet as the barrel comes around.
      const ex = mix(383, 225, wrap);
      link(299, 217, ex, 216, 45, kit(team));
      link(ex, 216, hx - 11, hy + 4, 31, kit(team));
      barrel();
      draw(contact.gloves, hx - 357, hy - 226, -wrap, 357, 226);
      draw(finish.core, fx, fy);
      return;
    }
    if (lift > .84) {
      barrel();
      draw(high.body, rx, ry);
      return;
    }
    // The hands lead the barrel. Keep a single pair of batting gloves even
    // during the quick change from a side view to the back of the helmet.
    const shoulderX = ix + 232;
    const shoulderY = iy + 224;
    const elbowX = mix(241, 353, forward) + lift * 28;
    const elbowY = mix(255, 267, forward) - lift * 45;
    link(ix + 247, iy + 207, hx - 21, hy - 11, 35, kit(team));
    draw(contact.body, ix, iy);
    link(shoulderX, shoulderY, elbowX, elbowY, 48, kit(team), uniforms?.team(team));
    link(elbowX, elbowY, hx - 24, hy + 3, 34, kit(team));
    barrel();
    draw(contact.gloves, hx - 357, hy - 226, -.25 * lift, 357, 226);
  }

  function hasBat() {
    return !!framesFor("bat",battingTeam) && !hbpPose.active && !isBuntStanceActive() && swingState.type !== "bunt";
  }
  function bat(team) {
    if (!hasBat()) return false;
    const frames = framesFor("bat",team);
    const now = clock();
    const cfg = batting;
    const s = cfg.scale;
    const flip = activeBatterSide === "L" ? -1 : 1;
    const swing = swingState.isSwinging && state.input?.at === swingState.startTime;
    const age = impactPoint ? swingTimeAtProgress(impactPoint.swingProgress) : swing ? now - swingState.startTime : 0;
    const progress = impactPoint?.swingProgress ?? clamp(swingProgressAtTime(age), 0, 1);
    const end = swingState.duration + swingState.followHoldDuration;
    const reset = smooth(end - cfg.returnLead, end, age);
    const pace = swing ? state.input.pace : 1;
    const step = smooth(0, cfg.plant * pace, progress) * (1 - reset);
    const up = swing ? state.input.load * (1 - smooth(.28, .9, reset)) : preparation(now);
    const breath = Math.sin((now - state.idleOffset) * .00335 + 1) * cfg.breath;
    const boost = isPinchHitBoostActive(activeBatter);
    ctx.save();
    ctx.translate(batter.x, batter.y);
    ctx.scale(flip, 1);
    drawFireworksContactShadow(-8 + 22 * step, 51, 68 + 18 * step, .85);
    drawFireworksContactShadow(-30, 56, 26, 1 - step * .3);
    drawFireworksContactShadow(22 + 52 * step, 47, 28, 1 - up * (1 - step));
    if (swing) dust(74, 47, age - swingTimeAtProgress(cfg.plant * pace), .94);
    ctx.translate(-cfg.anchor[0] * s, cfg.restY - cfg.anchor[1] * s);
    ctx.scale(s, s);
    if (boost) {
      ctx.shadowColor = "#ff4630";
      ctx.shadowBlur = 16;
    }
    if (!impactPoint && (progress < cfg.turn * pace || reset > .48)) loadBat(frames, up, step, breath);
    else turnBat(frames, team, age, progress, flip, pace);
    ctx.restore();
    if (boost) drawTemporaryBoostFloatingLabel(batter.x, batter.y - 90, getPinchHitBoostLabel(activeBatter, "power"));
    return true;
  }

  function contact(profile, progress) {
    if (!hasBat()) return;
    state.spark = {
      at: clock(), progress, team: battingTeam, side: activeBatterSide,
      clean: getPracticalSweetSpotScore(profile) >= .75 && Math.abs(profile.timeDiff) <= 85
    };
  }
  // The contact update already switched cameras. Finish the swing at the
  // moving runner's actual coordinates, handing off to his normal run cycle.
  function runner(r) {
    const hit = state.spark;
    if (!hit || hit.team !== battingTeam || hit.side !== activeBatterSide || !framesFor("bat",hit.team)) return false;
    const t = (clock() - hit.at) / 146;
    if (t < 0 || t >= 1) return false;
    const flip = hit.side === "L" ? -1 : 1;
    const height = isInfieldOverviewActive() ? .235 : .16;
    const first = Math.max(batting.impact, hit.progress);
    const age = mix(swingTimeAtProgress(first), batting.wrap, t);
    const p = Math.min(1, swingProgressAtTime(age));
    ctx.save();
    ctx.translate(r.x - flip * (1 - t) * 14, r.y + height * 214);
    ctx.scale(flip * height, height);
    ctx.translate(-batting.anchor[0], -batting.anchor[1]);
    turnBat(framesFor("bat",hit.team), hit.team, age, p, flip);
    ctx.restore();
    return true;
  }
  function impact() {
    if (!state.spark?.clean) return;
    const t = (clock() - state.spark.at) / effects.flash;
    if (t < 0 || t >= 1) return;
    const home = defenseField.bases.home;
    ctx.save();
    ctx.translate(home.x, home.y);
    ctx.globalAlpha = .92 * (1 - t);
    ctx.strokeStyle = "#fff7a2";
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(6 + 18 * t, 0);
      ctx.lineTo((i % 2 ? 18 : 24) + 19 * t, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
  return { get ready(){return uniforms?.ready||ready}, pitch, bat, reset, release, contact, captureContact, runner, impact, finish, swing, hasBat, resume };
})();
