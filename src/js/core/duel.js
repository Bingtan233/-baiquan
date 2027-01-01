import {
  field, step, sampleRate, MAX_DURATION, arts, weaponry,
  WINE_BASIC_LAUNCH, WINE_S1_LAUNCH, WINE_STEP_MIN_QI, WINE_DASH_SPEED,
  MELEE_MIN_KNOCKBACK, WINE_PRE_FACE_COS, WINE_POST_FACE_COS,
} from './config.js';

const square = v => v * v;

export function distanceToWeapon(angle, dx, dy, reach) {
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const projection = Math.max(field.radius+4,Math.min(reach,dx*ux+dy*uy));
  return Math.hypot(dx-ux*projection,dy-uy*projection);
}

export function createArts(balls, events, random) {
  const objects = [];
  const next = [1.65,2.45];
  const lastCord = [-5,-5], lastFeather = [-5,-5];
  let serial = 0;
  const dirTo = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const outside = o => o.x < 0 || o.x > field.width || o.y < 0 || o.y > field.height;
  const closeToWall = inset => field.edge+inset+field.radius;
  const wrap = angle => Math.atan2(Math.sin(angle),Math.cos(angle));
  const steer = (angle,target,amount) => angle+Math.max(-amount,Math.min(amount,wrap(target-angle)));
  function targetPoint(ball,seconds,inset) {
    const wall=closeToWall(inset);
    function reflect(pos,vel,limit) {
      const span=limit-2*wall;
      const rest=((pos+vel*seconds-wall)%(2*span)+2*span)%(2*span);
      return wall+Math.min(rest,2*span-rest);
    }
    return {x:reflect(ball.x,ball.vx,field.width),y:reflect(ball.y,ball.vy,field.height)};
  }

  function place(index, kind, time, seconds, props) {
    const owner = balls[index];
    const object = {id:++serial,index,kind,x:owner.x,y:owner.y,angle:owner.angle,start:time,end:time+seconds,next:time,...props};
    objects.push(object);
    return object;
  }

  function cast(index, time, inset, options={}) {
    const actor=balls[index], opponent=balls[1-index], art=arts[actor.f.id];
    const wall=closeToWall(inset), aim=dirTo(actor,opponent);
    const at = (x,y) => ({x:Math.min(field.width-wall,Math.max(wall,x)),y:Math.min(field.height-wall,Math.max(wall,y))});
    const ahead=(distance,angle=aim)=>at(actor.x+Math.cos(angle)*distance,actor.y+Math.sin(angle)*distance);
    events.push({kind:'cast',index,time,x:actor.x,y:actor.y,move:art.name,style:art.kind,castId:serial+1,stacks:options.rainStacks});
    switch(art.kind) {
      case 'pool': {
        const stacks=Math.min(6,options.rainStacks||0);
        const radius=stacks>=3 ? 1000 : 180+stacks*60;
        const duration=stacks>=5 ? Infinity : 6+stacks*3;
        for(let i=objects.length-1;i>=0;i--) if(objects[i].kind==='pool' && objects[i].index===index) objects.splice(i,1);
        place(index,'pool',time,duration,{...ahead(48,Math.atan2(actor.vy,actor.vx)),radius});
        break;
      }
      case 'hook': place(index,'hook',time,1.15,{angle:aim,radius:11,name:'追缘刀'});break;
      case 'cut': {
        const stacks=Math.min(2,options.kingStacks||0);
        place(index,'cut',time,.86,{angle:aim,length:610,radius:32+stacks*6,armed:time+.51,lock:time+.37,powerMult:1+stacks*.25});
        break;
      }
      case 'ray': place(index,'ray',time,1.39,{angle:aim-.3,length:610,radius:20,armed:time+.29,maxHits:options.maxHits||4});break;
      case 'gate': {
        const guard=Math.min(12,options.guardSpent||0);
        const predicted=targetPoint(opponent,.39,inset);
        const center=at(actor.x+(predicted.x-actor.x)*.57,actor.y+(predicted.y-actor.y)*.57);
        place(index,'gate',time,2.85+guard*.05,{...center,angle:dirTo(center,predicted),radius:32+guard*1.5,counter:time+.87,power:8+guard*2,hitPower:6+guard});
        break;
      }
      case 'mine': place(index,'mine',time,1.31,{...ahead(38),radius:68,armed:time+.79,lock:time+.58});break;
      case 'shot': place(index,'bloom',time,.42,{angle:aim,armed:time+.31});break;
      case 'flask': {
        const stacks=Math.min(3,options.wineStacks||0);
        place(index,'flask',time,4,{...ahead(95,Math.atan2(actor.vy,actor.vx)),radius:17+stacks*2,armed:time+.24,healAmount:12+stacks*3,guardAmount:5+stacks*2,tremorPower:10+stacks*4,tremorRadius:152+stacks*12});
        break;
      }
    }
  }

  function volley(index, time, inset, count, power=15) {
    const actor=balls[index], opponent=balls[1-index];
    const base=dirTo(actor,opponent);
    for (let k=0;k<count;k++) {
      const spread=(k-(count-1)/2)*.2;
      place(index,'sword',time,1.15,{angle:base+spread,radius:9,name:'梨花吹雪',power});
    }
  }

  function cord(index,time) {
    if(time-lastCord[index]<3.1) return;
    lastCord[index]=time;
    const actor=balls[index];
    actor.pullDodgeUntil = Math.max(actor.pullDodgeUntil||0, time+.3);
    place(index,'cord',time,1.5,{name:'一线系尘'});
    events.push({kind:'cast',index,time,x:actor.x,y:actor.y,move:'一线系尘',style:'cord',castId:serial});
  }

  function evade(index,time) {
    if(time-lastFeather[index]<2.6) return;
    lastFeather[index]=time;
    place(index,'feather',time,1.0,{name:'踏隙',angle:dirTo(balls[index],balls[1-index]),radius:9});
  }

  function tremor(index,time,x,y,props={}) {
    place(index,'tremor',time,.76,{name:'借山势',x,y,radius:152,...props});
  }

  function damage(o,target,time,amount) {
    const actor=balls[o.index];
    if (target.f.id==='fate' && time < (target.pullDodgeUntil||0) && random() < .8) {
      events.push({kind:'attack',time,index:o.index,special:true,dodged:true,damage:0,move:o.name||arts[actor.f.id].name,notes:['闪避'],style:o.kind,castId:o.root||o.id,x:target.x,y:target.y});
      return 0;
    }
    if (actor.f.id==='fate') amount = Math.round(amount*(1+.06*(target.fateMarks||0)));
    if (actor.f.id==='king' && target.hp < target.f.hp*.35) amount = Math.round(amount*1.2);
    const notes=[];
    let counter=0;
    if (target.f.id==='gate' && ++target.blocks%3===0) {amount=Math.round(amount*.7);counter=4;notes.push('横门卸力');}
    const blocked = target.guard ? Math.min(amount,target.guard) : 0;
    if (blocked) {target.guard-=blocked;notes.push(`护势挡下 ${blocked}`);}
    const shielded = absorbShield(target, amount-blocked, notes);
    const hit=Math.min(target.hp,amount-blocked-shielded);
    target.hp-=hit;
    if (counter && target.hp>0) {
      const counterHit = counter - absorbShield(actor, counter, notes);
      actor.hp = Math.max(0, actor.hp-counterHit);
      if (counterHit) notes.push('反击 '+counterHit);
    }
    events.push({kind:'attack',time,index:o.index,special:true,damage:hit,move:o.name||arts[actor.f.id].name,
      notes,x:target.x,y:target.y,vx:target.vx,vy:target.vy,angle:dirTo(actor,target),
      style:o.kind,castId:o.root||o.id});
  }

  function drink(ball,amount,o,time) {
    const gain=Math.min(ball.f.hp-ball.hp,amount);
    if (gain<=0) return;
    ball.hp+=gain;
    events.push({kind:'heal',index:o.index,time,x:ball.x,y:ball.y,amount:gain,name:ball.f.name,move:arts[balls[o.index].f.id].name});
  }

  function inLine(o,target) {
    const dx=target.x-o.x,dy=target.y-o.y;
    const ux=Math.cos(o.angle),uy=Math.sin(o.angle);
    const forward=dx*ux+dy*uy;
    return forward>18 && forward<o.length && Math.abs(dx*uy-dy*ux)<o.radius+field.radius;
  }

  function tick(time,inset) {
    for (const o of objects) {
      if (time<o.start || time>=o.end) continue;
      const a=balls[o.index], b=balls[1-o.index];
      if (!a.hp || !b.hp) break;
      if (['shot','hook','feather','rebound','sword'].includes(o.kind)) {
        advanceMissile(o,a,b,time,inset);
        continue;
      }
      switch(o.kind) {
        case 'pool':
          break;
        case 'cord': {
          const heading=dirTo(a,b);
          const stop=field.radius*2;
          const d=distance(a,b);
          if (d>stop+.25) {
            const move=Math.min(d-stop,1500*step);
            b.x-=Math.cos(heading)*move;b.y-=Math.sin(heading)*move;
            b.vx=0;b.vy=0;
            a.pullDodgeUntil=Math.max(a.pullDodgeUntil||0,time+.2);
            o.end=time+.2;
          } else {
            b.vx=0;b.vy=0;
            a.pullDodgeUntil=Math.min(a.pullDodgeUntil||0,time);
            a.pullHitPending=true;
            o.fired=true;
            o.end=time;
          }
          break;
        }
        case 'cut':
          if (time < o.lock) {
            o.x=a.x;o.y=a.y;
            o.angle=steer(o.angle,dirTo(o,targetPoint(b,o.armed-time,inset)),step*13);
          }
          if (time>=o.armed && !o.fired) {
            o.fired=true;
            if (inLine(o,b)) {
              const near=distance(o,b)<146;
              if(near) o.name='崩山';
              damage(o,b,time,Math.round((near?24:19)*(o.powerMult??1)));
              const force=near?155:94;
              b.vx+=Math.cos(o.angle)*force;b.vy+=Math.sin(o.angle)*force;
            }
          }
          break;
        case 'ray':
          o.x=a.x;o.y=a.y;
          o.angle=steer(o.angle,dirTo(o,targetPoint(b,.07,inset)),step*(time<o.armed?9:4.7));
          if (time<o.armed) break;
          const gate=objects.find(g=>g.kind==='gate' && g.index!==o.index && time<g.end && (!o.blockedSince || time-o.blockedSince<.37) && inLine(o,g) && distance(o,g)<distance(o,b));
          if(gate) {
            o.blockedSince||=time;
            o.stop=distance(o,gate);
            if(o.next<=time) {o.next=time+.23;triggerGate(gate,time,'截住风线');}
          } else {
            o.stop=0;
            if (time>=o.next && (o.ticks||0)<(o.maxHits??4) && inLine(o,b)) {o.ticks=(o.ticks||0)+1;o.next=time+.19;damage(o,b,time,o.ticks<=2?8:6);}
          }
          break;
        case 'gate':
          if (time>=o.next && distance(b,o)<o.radius+field.radius) {
            const away=dirTo(o,b);
            o.next=time+.52;
            b.vx=Math.cos(away)*b.speed*1.28;b.vy=Math.sin(away)*b.speed*1.28;
            damage(o,b,time,o.hitPower??6);
            triggerGate(o,time,'弹开撞门的对手');
          }
          if(time>=o.counter && !o.fired) {
            o.fired=true;
            const heading=dirTo(o,targetPoint(b,.17,inset));
            place(o.index,'rebound',time,1.15,{x:o.x,y:o.y,angle:heading,radius:15,name:'叩关',power:(o.power??8)+(o.charged?4:0)});
          }
          break;
        case 'mine':
          if (time<o.lock) {
            const target=targetPoint(b,o.armed-time,inset), heading=dirTo(o,target);
            const move=Math.min(distance(o,target),step*630);
            o.x+=Math.cos(heading)*move;o.y+=Math.sin(heading)*move;
          }
          if (time>=o.armed && !o.fired) {
            o.fired=true;
            if (distance(b,o)<o.radius+field.radius) {
              damage(o,b,time,13);b.qi=Math.max(0,b.qi-1);
              const vx=b.vx;b.vx=-b.vy;b.vy=vx;
            }
            place(o.index,'echo',time+.15,.53,{x:o.x,y:o.y,radius:96,name:'空谷回响'});
          }
          break;
        case 'bloom':
          o.x=a.x;o.y=a.y;o.angle=dirTo(a,targetPoint(b,.18,inset));
          if (time>=o.armed) {
            o.end=time;
            for (const spread of [-.27,0,.27]) place(o.index,'shot',time,1.26,{angle:o.angle+spread,radius:10,root:o.id});
          }
          break;
        case 'ripple':
        case 'echo':
        case 'tremor': {
          const reach=o.radius*Math.min(1,(time-o.start)/(o.end-o.start));
          if(!o.fired && Math.abs(distance(b,o)-reach)<field.radius+7) {
            o.fired=true;
            const incoming=dirTo(o,b);
            const gate=objects.find(g=>g.kind==='gate' && g.index!==o.index && time<g.end && (
              distance(b,g)<(o.kind==='ripple'?104:73) || (distance(o,g)<distance(o,b)+5 && Math.abs(wrap(dirTo(o,g)-incoming))*distance(o,g)<g.radius+9)));
            if (gate) triggerGate(gate,time,o.kind==='ripple'?'截住回潮':'截住余波',b);
            else damage(o,b,time,o.power??{ripple:11,echo:6,tremor:10}[o.kind]);
          }
          break;
        }
        case 'flask':
          if (time>=o.armed) {
            const collector=[a,b].find(ball=>ball.hp<ball.f.hp && distance(ball,o)<field.radius+o.radius);
            if (collector) {
              o.end=time;drink(collector,o.healAmount??12,o,time);
              if(collector===a) {
                a.guard=Math.max(a.guard,o.guardAmount??5);
                a.tipsy=time+2.6;a.tipsyPower=o.tremorPower??10;a.tipsyRadius=o.tremorRadius??152;
                if((a.wineStacks||0)<3) a.wineStacks=(a.wineStacks||0)+1;
              }
            }
          }
          break;
      }
    }
    for(let i=objects.length-1;i>=0;i--) if(objects[i].end<=time) objects.splice(i,1);
  }

  function triggerGate(gate,time,reason,protectedBall) {
    if(gate.spark && time-gate.spark<.17) return;
    gate.spark=time;
    gate.protection=Boolean(protectedBall);
    gate.charged=true;
    gate.counter=Math.min(gate.counter,time+.06);
    events.push({kind:'deflect',time,index:gate.index,x:gate.x,y:gate.y,reason});
  }

  function advanceMissile(o,a,b,time,inset) {
    const age=time-o.start;
    const stats={shot:[535,5.5,5],hook:[490,7.6,11],feather:[590,8.9,6],rebound:[508,7.9,9],sword:[615,9.5,0]}[o.kind];
    if(age>.10) o.angle=steer(o.angle,dirTo(o,targetPoint(b,.08,inset)),step*stats[1]);
    o.x+=Math.cos(o.angle)*stats[0]*step;o.y+=Math.sin(o.angle)*stats[0]*step;
    if(outside(o)) {
      if(o.kind!=='shot' || o.returned) {o.end=time;return;}
      o.returned=true;o.name='回枝';o.angle=dirTo(o,b);o.end=time+.54;
      o.x=Math.max(2,Math.min(field.width-2,o.x));o.y=Math.max(2,Math.min(field.height-2,o.y));
    }
    const gate=objects.find(g=>g.kind==='gate' && g.index!==o.index && time<g.end && distance(o,g)<g.radius);
    if(gate) {
      triggerGate(gate,time,o.reflected || o.kind==='rebound'?'挡下飞击':'反弹飞击');
      if(o.reflected || o.kind==='rebound') {o.end=time;return;}
      o.index=gate.index;o.reflected=true;o.angle=dirTo(o,a);o.name='反弹';
      return;
    }
    if(distance(o,b)>=field.radius+o.radius) return;
    o.end=time;
    damage(o,b,time,o.power??(o.reflected?6:o.returned?3:stats[2]));
    if(o.kind==='hook' && !o.reflected) {
      const preMarks=b.fateMarks||0;
      b.fateMarks=Math.min(6,preMarks+2);
      if(b.fateMarks>=2) cord(o.index,time);
    }
  }

  const snapshot = () => objects.map(o=>({...o}));
  function inPool(index, time) {
    return objects.some(o => o.kind==='pool' && o.index===index && time>=o.start && time<o.end && distance(balls[index],o)<=o.radius);
  }
  function blast(ownerIndex, x, y, radius, time) {
    let removed = 0;
    const kinds = new Set(['shot','hook','feather','rebound','sword','mine','flask','pool','gate','cut','ray','ripple','echo','tremor','cord','bloom']);
    for (let i=objects.length-1;i>=0;i--) {
      const ob = objects[i];
      if (ob.index === ownerIndex || !kinds.has(ob.kind)) continue;
      if (Math.hypot(ob.x-x, ob.y-y) <= radius + (ob.radius||12)) { objects.splice(i,1); removed++; }
    }
    return removed;
  }
  return {tick,snapshot,cord,evade,tremor,cast,volley,blast,inPool};
}

export function absorbShield(ball, amount, notes) {
  if (!(ball.shield > 0) || amount <= 0) return 0;
  const blocked = Math.min(ball.shield, amount);
  ball.shield -= blocked;
  if (blocked) notes.push(`护盾挡下 ${blocked}`);
  return blocked;
}

export function duel(left,right,random,options={}) {
  const timeLimit = options.timeLimit ?? MAX_DURATION;
  const maxTicks = Number.isFinite(timeLimit) ? Math.round(timeLimit / step) : Infinity;
  const drawOnTimeout = Boolean(options.drawOnTimeout);
  const light = Boolean(options.light);
  const {width,height,edge,radius} = field;
  const balls = [left,right].map((f,i) => {
    const dir = i ? -1 : 1;
    const heading = dir*(.2+random()*1.04)*(random() < .5 ? 1 : -1);
    const speed = 206+f.speed*7;
    const meleeSlots = f.skills.map((skill,index) => skill.type === 'melee' ? index : -1).filter(index => index >= 0);
    const rangedSlots = f.skills.map((skill,index) => skill.type === 'ranged' ? index : -1).filter(index => index >= 0);
    return {f, w:weaponry[f.id], x:width*(i ? .73 : .27),y:height*(i ? .62 : .38),
      vx:Math.cos(heading)*speed*dir, vy:Math.sin(heading)*speed,
      spin:dir, angle:random()*Math.PI*2, speed, mass:f.dummy ? Infinity : f.hp/110,
      hp:f.hp, hits:0, blocks:0, guard:0, shield:0, wineStored:0, wineOpened:false, wineMode:false, shieldNextDecay:1, wineStepReadyAt:0, wineDash:null, wineDashPending:false, cloud:false, drank:false, ready:0,
      qi:0, qiRate:1, qiMax:Infinity, castLock:0, boost:0,
      weakUntil:0, weakAmt:0, hasteUntil:0, hasteAmt:0,
      slowUntil:0, slowAmt:0, silenceUntil:0, pullDodgeUntil:0, pullHitPending:false,
      rainStacks:0, nextRainLoveAt:15, rainEternal:false, fateMarks:0, skyMarks:0, kingCharge:0, wineStacks:0,
      tipsy:0, tipsyPower:10, tipsyRadius:152,
      swords:f.id === 'pear' ? 1 : 0, swordProgress:0, burstProgress:0, pearMarks:0, pearMarkFullAt:-1,
      meleeSlots, rangedSlots, meleeNext:0, rangedNext:0};
  });
  const [a,b] = balls;
  for (const ball of balls) {
    if (ball.f.id !== 'wine') continue;
    ball.hp = Math.floor(ball.f.hp/2);
    ball.shield = ball.f.hp - ball.hp;
    ball.wineStored = ball.shield;
  }
  const frames = [], events = [];
  const fieldArts = createArts(balls,events,random);
  let sinceHit = 0, lastClash = -1;
  const heartIndex = balls.findIndex(ball => ball.f.id === 'heart');
  const heartBall = heartIndex >= 0 ? balls[heartIndex] : null;
  const fan = {active:false, phase:'hand', owner:heartIndex, mode:'normal', nextSkill:0, x:0, y:0, angle:0, spinAngle:0, radius:13, readyAt:.4, hitLock:0, returnSpeed:490, stuckIndex:-1, explosionAt:-1, blastedAt:-10, speed:430};
  const bombs = [];
  const snap = () => {
    const frame = balls.map(ball => ({x:ball.x, y:ball.y, angle:ball.angle, hp:ball.hp,
      guard:ball.guard, shield:ball.shield||0, cloud:ball.cloud, qi:ball.qi, swords:ball.swords||0, marks:ball.pearMarks||0,
      rainStacks:ball.rainStacks||0, fateMarks:ball.fateMarks||0, skyMarks:ball.skyMarks||0,
      kingCharge:ball.kingCharge||0, wineStacks:ball.wineStacks||0, wineMode:Boolean(ball.wineMode),
      pullDodgeUntil:ball.pullDodgeUntil||0}));
    frame.objects = fieldArts.snapshot();
    frame.fan = fan.active ? {...fan} : null;
    frame.bombs = bombs.map(bomb => ({...bomb}));
    return frame;
  };
  function heal(ball,amount) {
    const gain = Math.min(ball.f.hp-ball.hp,amount);
    ball.hp += gain;
    return gain;
  }
  function outgoingMult(actor,target,time) {
    let m = 1;
    if (time < actor.weakUntil) m *= 1 - actor.weakAmt;
    if (actor.f.id === 'king' && target.hp < target.f.hp*.35) m *= 1.2;
    if (actor.f.id === 'fate') m *= 1 + .06*(target.fateMarks||0);
    if (actor.f.id === 'pear') m *= 1 + .05*(actor.swords||0);
    if (actor.f.id === 'rain' && fieldArts.inPool(balls.indexOf(actor),time)) m *= 1.5;
    if (actor.f.id === 'wine') {
      if ((actor.shield||0) > 0) m *= 1.05;
      if (actor.wineMode && (actor.shield||0) > 0) m *= 1.10;
      m *= 1 + .05 * Math.min(3, actor.wineStacks||0);
    }
    if (actor.boost) m *= 1 + actor.boost;
    return m;
  }
  function performHit(index,time,mult,move,opts={}) {
    const actor = balls[index], target = balls[1-index];
    const notes = opts.notes || [];
    const special = Boolean(opts.special);
    const dodge = opts.dodge !== false;
    const pullDodge = target.f.id === 'fate' && time < (target.pullDodgeUntil||0);
    const dodgeChance = target.f.dummy ? 0 : (target.f.id === 'sky' ? .15 + (target.cloud ? .25 : 0) : pullDodge ? .8 : 0);
    const dodged = dodge && random() < dodgeChance;
    if (dodge) target.cloud = false;
    if (dodged) {
      notes.push(target.f.id === 'sky' ? `${target.f.name}踏出云外步` : `${target.f.name}闪开了来招`);
      if (target.f.id === 'sky') fieldArts.evade(1-index,time);
      events.push({kind:'attack', time, index, special, dodged:true, damage:0, move, notes, style:opts.style, x:target.x, y:target.y});
      return {dodged:true, damage:0};
    }
    sinceHit = time;
    target.ready = Math.max(time+.09,target.ready);
    let amount = Math.round((actor.f.atk + Math.floor(random()*7) - 3) * outgoingMult(actor,target,time) * mult) + (opts.extra || 0);
    if (actor.boost) actor.boost = 0;
    if (opts.basic) {
      actor.hits++;
      if (actor.f.id === 'fate') {
        target.fateMarks = Math.min(6,(target.fateMarks||0)+1);
        notes.push(`旧痕 ${target.fateMarks} 层`);
      }
      if (actor.f.id === 'rain' && actor.hp > 0) {
        const reps = 1 + Math.min(6, actor.rainStacks||0);
        let totalGain = 0;
        for (let r=0;r<reps;r++) {
          const baseHeal = actor.hp <= actor.f.hp*.5 ? 6 : 3;
          const healAmount = Math.round(baseHeal * (fieldArts.inPool(index,time) ? 1.25 : 1));
          const gain = heal(actor, healAmount);
          if (!gain) break;
          totalGain += gain;
          if (actor.hp >= actor.f.hp) break;
        }
        if (totalGain) {
          notes.push(`回潮 +${totalGain}`);
          if ((actor.rainStacks||0) < 6) { actor.rainStacks++; notes.push(`雨势 ${actor.rainStacks} 层`); }
        }
      }
      if (actor.f.id === 'heart' && actor.hits%2 === 0) {
        const cut = Math.min(target.qi,1);
        target.qi -= cut;
        if (cut) notes.push(`乱弦 · 截去 ${cut.toFixed(1)} 格气势`);
      }
    }
    let counter = 0;
    if (target.f.id === 'gate' && ++target.blocks%3 === 0) {
      amount = Math.round(amount*.7); counter = 4; notes.push('横门卸力');
    }
    if (target.guard) {
      const blocked = Math.min(amount, target.guard);
      target.guard -= blocked; amount -= blocked;
      if (blocked) notes.push(`护势挡下 ${blocked}`);
    }
    amount -= absorbShield(target, amount, notes);
    amount = Math.max(0, Math.min(target.hp, amount));
    target.hp -= amount;
    if (counter && target.hp > 0) {
      const counterHit = counter - absorbShield(actor, counter, notes);
      actor.hp = Math.max(0, actor.hp - counterHit);
      if (counterHit) notes.push('反击 '+counterHit);
    }
    const knock = opts.melee ? Math.max(4 * amount / target.mass, MELEE_MIN_KNOCKBACK) : 4 * amount / target.mass;
    const angle = Math.atan2(target.y-actor.y, target.x-actor.x);
    target.vx += Math.cos(angle)*knock; target.vy += Math.sin(angle)*knock;
    events.push({kind:'attack', time, index, special, dodged:false, damage:amount, move, notes, style:opts.style, x:target.x, y:target.y});
    return {dodged:false, damage:amount};
  }
  function castSkill(index, s, time, inset, hitAngles) {
    const actor = balls[index], target = balls[1-index], f = actor.f, skill = f.skills[s];
    actor.castLock = time + .45;
    if (f.id === 'pear' && s === 1) {
      const count = actor.swords || 0;
      events.push({kind:'cast', index, time, x:actor.x, y:actor.y, move:skill.name, style:'sword'});
      if (count > 0) fieldArts.volley(index, time, inset, count, Math.round(15 * (1 + .05 * count)));
      actor.swords = 0; actor.swordProgress = 0; actor.burstProgress = 0; target.pearMarks = 0; target.pearMarkFullAt = -1;
      return;
    }
    if (skill.type === 'ranged') {
      const castOpts = {};
      if (f.id === 'rain') {
        const stacks = Math.min(6, actor.rainStacks||0);
        castOpts.rainStacks = stacks;
        if (stacks >= 5) { actor.rainEternal = true; actor.rainStacks = stacks; }
        else actor.rainStacks = Math.floor(stacks/2);
      }
      else if (f.id === 'king') { castOpts.kingStacks = actor.kingCharge||0; actor.kingCharge = 0; }
      else if (f.id === 'sky') { castOpts.maxHits = 4 + Math.min(3, target.skyMarks||0); target.skyMarks = 0; }
      else if (f.id === 'gate') { castOpts.guardSpent = actor.guard||0; actor.guard = 0; }
      else if (f.id === 'wine') { castOpts.wineStacks = actor.wineStacks||0; actor.wineStacks = 0; }
      fieldArts.cast(index, time, inset, castOpts);
      if (f.id === 'rain') {
        const reps = 1 + Math.min(6, castOpts.rainStacks||0);
        let totalGain = 0;
        for (let r=0;r<reps;r++) {
          const healAmount = Math.round(10 * (fieldArts.inPool(index,time) ? 1.25 : 1));
          const gain = heal(actor, healAmount);
          if (!gain) break;
          totalGain += gain;
          if (actor.hp >= actor.f.hp) break;
        }
        if (totalGain) events.push({kind:'heal', index, time, x:actor.x, y:actor.y, amount:totalGain, name:f.name, move:skill.name});
      }
      if (f.id === 'sky') actor.cloud = true;
      return;
    }
    const notes = [];
    switch (f.id) {
      case 'rain': {
        const s1Mult = 1.2 + .05 * Math.min(6, actor.rainStacks||0);
        const r = performHit(index,time,s1Mult,skill.name,{special:true,basic:false,notes,knock:90,melee:true});
        if (!r.dodged) {
          const reps = 1 + Math.min(6, actor.rainStacks||0);
          let totalGain = 0;
          for (let rr=0;rr<reps;rr++) {
            const healAmount = Math.round(5 * (fieldArts.inPool(index,time) ? 1.25 : 1));
            const gain = heal(actor,healAmount);
            if (!gain) break;
            totalGain += gain;
            if (actor.hp >= actor.f.hp) break;
          }
          if (totalGain) {
            notes.push(`回气 +${totalGain}`);
            if ((actor.rainStacks||0) < 6) { actor.rainStacks++; notes.push(`雨势 ${actor.rainStacks} 层`); }
          }
        }
        break;
      }
      case 'fate': {
        const preMarks = target.fateMarks||0;
        const detonate = preMarks >= 3;
        const r = performHit(index,time,detonate ? 1.5 : 1.05,skill.name,{special:true,basic:false,notes,knock:detonate ? 130 : 78,melee:true});
        if (!r.dodged) {
          if (detonate) {
            target.fateMarks = 0;
            notes.push('断缘 · 引爆旧痕');
          } else {
            target.fateMarks = Math.min(6,preMarks+1);
            notes.push(`旧痕 ${target.fateMarks} 层`);
          }
        }
        break;
      }
      case 'king': {
        const r = performHit(index,time,1.05,skill.name,{special:true,basic:false,notes,knock:90,melee:true});
        if (!r.dodged) {
          actor.kingCharge = Math.min(2,(actor.kingCharge||0)+1);
          notes.push(`重势 ${actor.kingCharge} 层`);
        }
        break;
      }
      case 'sky': {
        const r = performHit(index,time,1,skill.name,{special:true,basic:false,notes,knock:70,melee:true});
        if (!r.dodged) {
          target.skyMarks = Math.min(3,(target.skyMarks||0)+1);
          actor.cloud = true;
          notes.push(`风缠 ${target.skyMarks} 层`,'云步');
        }
        break;
      }
      case 'gate': {
        const r = performHit(index,time,1,skill.name,{special:true,basic:false,notes,knock:85,melee:true});
        if (!r.dodged) {actor.guard = Math.min(12,(actor.guard||0)+6); notes.push(`护势 +${actor.guard}`);}
        break;
      }
      case 'wine': {
        const r = performHit(index,time,.95,skill.name,{special:true,basic:false,notes,melee:true});
        if (!r.dodged) {
          actor.wineDashPending = false;
          if (actor.wineMode) {
            wineLaunch(actor,target,WINE_S1_LAUNCH);
            notes.push('醉酒击飞');
          } else if (target.hp > 0) {
            const angle = Math.atan2(target.y-actor.y, target.x-actor.x);
            target.vx += Math.cos(angle)*120;
            target.vy += Math.sin(angle)*120;
          }
          const before = actor.shield||0;
          actor.shield = Math.min(actor.f.hp*.5, before + (r.damage || 0));
          const gained = Math.round(actor.shield - before);
          if (gained > 0) notes.push(`护盾 +${gained}`);
          if ((actor.wineStacks||0) < 3) {
            actor.wineStacks = (actor.wineStacks||0) + 1;
            notes.push(`酒意 ${actor.wineStacks} 层`);
          }
        }
        break;
      }
      case 'heart': {
        const angles = hitAngles && hitAngles.length ? hitAngles : [actor.angle];
        for (let n=0;n<angles.length;n++) {
          const hitNotes = [];
          const r = performHit(index,time,1.55,skill.name,{special:true,notes:hitNotes,knock:160});
          if (!r.dodged) {
            const cut = Math.min(target.qi,2);
            target.qi -= cut;
            if (cut) hitNotes.push(`截去 ${cut.toFixed(1)} 格气势`);
          }
          if (!target.hp) break;
        }
        break;
      }
      case 'pear': {
        const angles = hitAngles && hitAngles.length ? hitAngles : [actor.angle];
        for (let n=0;n<angles.length;n++) {
          const hitNotes = [];
          const r = performHit(index,time,.8,skill.name,{special:true,notes:hitNotes,knock:160,extra:2,melee:true});
          if (!r.dodged) {
            target.pearMarks = Math.min(3,(target.pearMarks||0)+1);
            if (target.pearMarks >= 3 && (target.pearMarkFullAt || -1) < 0) target.pearMarkFullAt = time;
            hitNotes.push(`梨花印记 ${target.pearMarks} 层`);
          }
          if (!target.hp) break;
        }
        break;
      }
      default:
        performHit(index,time,.9,skill.name,{special:true,notes,knock:120,melee:true});
        break;
    }
  }
  function trySkills(time, inset) {
    for (let i=0;i<2;i++) {
      const ball = balls[i];
      if (!ball.hp || time < ball.castLock) continue;
      if (ball.f.dummy || ball.f.id === 'heart') continue;
      if (time < ball.silenceUntil) continue;
      if (ball.f.id === 'pear') {
        const foe = balls[1-i];
        if ((foe.pearMarks||0) >= 3 && foe.pearMarkFullAt >= 0 && time >= foe.pearMarkFullAt + 3 && ball.qi >= 5 - 1e-9 && (ball.swords||0) > 0) castSkill(i, 1, time, inset);
        continue;
      }
      if (ball.f.id === 'rain') {
        if (!ball.rainEternal && time >= (ball.nextRainLoveAt??16)) {
          ball.nextRainLoveAt = time + 16;
          castSkill(i, 1, time, inset);
        }
        continue;
      }
      if (ball.f.id === 'wine') {
        const foe = balls[1-i];
        const distance = Math.hypot(foe.x-ball.x, foe.y-ball.y);
        const facing = Math.cos(ball.angle - Math.atan2(foe.y-ball.y, foe.x-ball.x)) >= (ball.wineMode ? WINE_POST_FACE_COS : WINE_PRE_FACE_COS);
        const stepNeed = ball.wineDashPending ? WINE_STEP_MIN_QI / 2 : WINE_STEP_MIN_QI;
        if (facing && ball.qi >= stepNeed - 1e-9 && distance > 90 && distance <= 200 && time >= (ball.wineStepReadyAt||0) && !ball.wineDash) {
          const weaponAngle=ball.angle;
          let ux, uy;
          if (ball.wineMode) {
            ux=Math.cos(weaponAngle); uy=Math.sin(weaponAngle);
          } else {
            const inv=1/(distance || 1);
            ux=(foe.x-ball.x)*inv; uy=(foe.y-ball.y)*inv;
          }
          const wall=radius+edge+inset;
          let length=Math.min(160,Math.max(0,distance-44));
          if (ux > 1e-9) length=Math.min(length,(width-wall-ball.x)/ux);
          else if (ux < -1e-9) length=Math.min(length,(wall-ball.x)/ux);
          if (uy > 1e-9) length=Math.min(length,(height-wall-ball.y)/uy);
          else if (uy < -1e-9) length=Math.min(length,(wall-ball.y)/uy);
          length=Math.max(0,length);
          if (length > .5) {
            const targetX=ball.x+ux*length;
            const targetY=ball.y+uy*length;
            const duration=Math.max(.06,length/WINE_DASH_SPEED);
            ball.wineDash={targetX,targetY,angle:weaponAngle,vx:ux*(length/duration),vy:uy*(length/duration),until:time+duration};
            ball.wineDashPending = true;
          }
          ball.wineStepReadyAt=time+2.5;
        }
        continue;
      }
      if (!ball.rangedSlots.length) continue;
      const s = ball.rangedSlots[ball.rangedNext % ball.rangedSlots.length];
      const cost = ball.f.skills[s].cost;
      if (ball.qi >= cost - 1e-9) {
        ball.qi -= cost;
        ball.rangedNext = (ball.rangedNext + 1) % ball.rangedSlots.length;
        castSkill(i, s, time, inset);
      }
    }
  }
  function swordAngles(ball) {
    if (ball.f.id === 'pear') {
      const count = ball.swords || 0;
      if (count <= 0) return [];
      return Array.from({length:count}, (_,k) => ball.angle + k*Math.PI*2/count);
    }
    return [ball.angle];
  }
  function wineLaunch(actor, target, speed) {
    if (!(target.hp > 0)) return;
    const angle = Math.atan2(target.y-actor.y, target.x-actor.x);
    target.vx = Math.cos(angle)*speed;
    target.vy = Math.sin(angle)*speed;
  }
  function attack(index, time, hitAngles) {
    const actor = balls[index], target = balls[1-index];
    if (actor.f.dummy || actor.f.id === 'heart') return;
    actor.ready = time + (actor.f.id === 'rain' && fieldArts.inPool(index,time) ? .48/1.3 : .48);
    const angles = hitAngles && hitAngles.length ? hitAngles : [actor.angle];
    if (time >= actor.castLock && actor.meleeSlots.length && time >= actor.silenceUntil) {
      const s = actor.meleeSlots[actor.meleeNext % actor.meleeSlots.length];
      const cost = actor.f.id === 'wine' && s === 0 && actor.wineMode ? 3 : actor.f.skills[s].cost;
      const waitForVolley = actor.f.id === 'pear' && (target.pearMarks||0) >= 3;
      if (!waitForVolley && actor.qi >= cost - 1e-9) {
        actor.qi -= cost;
        actor.meleeNext = (actor.meleeNext + 1) % actor.meleeSlots.length;
        castSkill(index, s, time, 0, angles);
        return;
      }
    }
    for (let n=0;n<angles.length;n++) {
      const r = performHit(index, time, 1, actor.f.art, {basic:true, special:false, knock:82, melee:true});
      if (actor.f.id === 'wine' && actor.wineMode && !r.dodged) wineLaunch(actor, target, WINE_BASIC_LAUNCH);
      if (!target.hp) break;
    }
  }

  function updateHeartFan(time) {
    if (!heartBall) return;
    const owner = heartBall, foe = balls[1-heartIndex];
    for (let bi=bombs.length-1; bi>=0; bi--) {
      const bomb = bombs[bi];
      const touched = balls.some(ball => ball.hp > 0 && Math.hypot(ball.x-bomb.x, ball.y-bomb.y) < 34);
      if (!touched) continue;
      bombs.splice(bi,1);
      const atkOwner = balls[bomb.owner];
      const baseDamage = Math.round(atkOwner.f.atk * 1.55);
      const moveName = atkOwner.f.skills[0].name;
      events.push({kind:'blast', index:bomb.owner, time, x:bomb.x, y:bomb.y, exploded:true, radius:80});
      for (const ball of balls) {
        if (!ball.hp) continue;
        if (Math.hypot(ball.x-bomb.x, ball.y-bomb.y) > 80) continue;
        const notes = [];
        if (ball === atkOwner) notes.push('自身受波及');
        if (ball.f.id === 'fate' && time < (ball.pullDodgeUntil||0) && random() < .8) {
          events.push({kind:'attack', time, index:bomb.owner, special:true, dodged:true, damage:0, move:moveName, notes:['闪避'], style:'blast', x:ball.x, y:ball.y});
          continue;
        }
        let dmg = baseDamage;
        if (ball.guard) { const blocked = Math.min(dmg, ball.guard); ball.guard -= blocked; dmg -= blocked; if (blocked) notes.push(`护势挡下 ${blocked}`); }
        dmg -= absorbShield(ball, dmg, notes);
        dmg = Math.max(0, Math.min(ball.hp, dmg));
        ball.hp -= dmg;
        events.push({kind:'attack', time, index:bomb.owner, special:true, dodged:false, damage:dmg, move:moveName, notes, style:'blast', x:ball.x, y:ball.y});
      }
      continue;
    }
    if (!owner.hp) { fan.active = false; fan.phase = 'hand'; return; }
    if (!fan.active) {
      if (time < fan.readyAt) return;
      const silenced = time < owner.silenceUntil;
      let mode = 'normal';
      if (!silenced) {
        if (fan.nextSkill === 1) {
          if (owner.qi >= 5.1 - 1e-9) { owner.qi -= 5.1; mode = 'skill2'; fan.nextSkill = 0; }
        } else if (owner.qi >= 3 - 1e-9) { owner.qi -= 3; mode = 'skill1'; fan.nextSkill = 1; }
      }
      const aim = Math.atan2(foe.y-owner.y, foe.x-owner.x);
      fan.active = true; fan.phase = mode === 'skill2' ? 'homing' : 'out';
      fan.mode = mode; fan.owner = heartIndex;
      fan.x = owner.x; fan.y = owner.y; fan.angle = aim; fan.spinAngle = 0;
      fan.hitLock = time + .15; fan.stuckIndex = -1; fan.explosionAt = -1; fan.blastedAt = -10;
      fan.speed = mode === 'skill2' ? 330 : 430;
      if (mode !== 'normal') events.push({kind:'cast', index:heartIndex, time, x:owner.x, y:owner.y, move:owner.f.skills[mode==='skill1'?0:1].name, style:'fan'});
      return;
    }
    if (fan.phase === 'out') {
      fan.x += Math.cos(fan.angle) * fan.speed * step;
      fan.y += Math.sin(fan.angle) * fan.speed * step;
      fan.spinAngle += 14 * step;
      if (fan.mode === 'skill1') {
        const removed = fieldArts.blast(heartIndex, fan.x, fan.y, 40, time);
        if (removed > 0 && time - fan.blastedAt > .25) { fan.blastedAt = time; events.push({kind:'blast', index:heartIndex, time, x:fan.x, y:fan.y, cleared:removed}); }
      }
      if (foe.hp && Math.hypot(fan.x-foe.x, fan.y-foe.y) <= fan.radius + field.radius + 2) {
        if (fan.mode === 'skill1') {
          performHit(heartIndex, time, 1.55, owner.f.skills[0].name, {special:true, basic:false, notes:[], style:'fan'});
          fieldArts.blast(heartIndex, fan.x, fan.y, 62, time);
        } else {
          performHit(heartIndex, time, 1, owner.f.art, {special:false, basic:true});
        }
        fan.mode = 'normal'; fan.phase = 'return'; fan.hitLock = time + .35; fan.returnSpeed = 490;
        return;
      }
      const margin = edge + fan.radius;
      if (fan.x < margin || fan.x > field.width-margin || fan.y < margin || fan.y > field.height-margin) {
        fan.x = Math.max(margin, Math.min(field.width-margin, fan.x));
        fan.y = Math.max(margin, Math.min(field.height-margin, fan.y));
        if (fan.mode === 'skill1') {
          bombs.push({x:fan.x, y:fan.y, owner:heartIndex, time});
          events.push({kind:'bomb', index:heartIndex, time, x:fan.x, y:fan.y});
        }
        fan.mode = 'normal'; fan.phase = 'return'; fan.hitLock = time + .25; fan.returnSpeed = 490;
      }
      return;
    }
    if (fan.phase === 'homing') {
      const dx = foe.x - fan.x, dy = foe.y - fan.y, d = Math.hypot(dx,dy) || 1;
      const move = Math.min(d, fan.speed * step);
      fan.x += dx/d * move; fan.y += dy/d * move;
      fan.angle = Math.atan2(dy, dx);
      fan.spinAngle += 12 * step;
      if (foe.hp && d <= fan.radius + field.radius + 2) {
        fan.phase = 'stuck'; fan.stuckIndex = 1 - heartIndex; fan.explosionAt = time + 2;
      }
      return;
    }
    if (fan.phase === 'stuck') {
      const tgt = balls[fan.stuckIndex];
      if (tgt) { fan.x = tgt.x; fan.y = tgt.y; }
      fan.spinAngle += 6 * step;
      if (time >= fan.explosionAt) {
        const notes = [];
        const r = performHit(heartIndex, time, 1, owner.f.skills[1].name, {special:true, basic:false, notes, style:'fan'});
        if (!r.dodged && tgt) {
          tgt.slowUntil = time + 2; tgt.slowAmt = .5;
          tgt.silenceUntil = time + 3;
          notes.push('减速 50%', '沉默 3秒');
        }
        fan.mode = 'normal'; fan.phase = 'return'; fan.hitLock = time + .25; fan.returnSpeed = 510;
      }
      return;
    }
    if (fan.phase === 'return') {
      const dx = owner.x - fan.x, dy = owner.y - fan.y, d = Math.hypot(dx,dy) || 1;
      const move = Math.min(d, fan.returnSpeed * step);
      fan.x += dx/d * move; fan.y += dy/d * move;
      fan.angle = Math.atan2(dy, dx);
      fan.spinAngle += 16 * step;
      if (foe.hp && time >= fan.hitLock && Math.hypot(fan.x-foe.x, fan.y-foe.y) <= fan.radius + field.radius + 2) {
        performHit(heartIndex, time, 1, owner.f.art, {special:false, basic:true});
        fan.hitLock = time + .4;
      }
      if (d <= fan.radius + field.radius * .5 + 4) {
        fan.active = false; fan.phase = 'hand'; fan.readyAt = time + .4;
      }
    }
  }

  if (!light) frames.push(snap());
  for (let tick=1;tick<=maxTicks;tick++) {
    const time = tick*step;
    const inset = closingWalls(time);
    for (const ball of balls) {
      const gain = ball.qiRate * step;
      ball.qi = Math.min(ball.qiMax, ball.qi + gain);
      if (ball.f.id === 'pear' && ball.hp > 0) {
        if ((ball.swords || 0) < 3) {
          ball.swordProgress = (ball.swordProgress || 0) + gain;
          while (ball.swordProgress >= 5 - 1e-9 && (ball.swords || 0) < 3) {
            ball.swordProgress -= 5;
            ball.swords = (ball.swords || 0) + 1;
            if (ball.swords >= 3) { ball.swordProgress = 0; ball.burstProgress = 0; }
          }
        } else {
          ball.burstProgress = (ball.burstProgress || 0) + gain;
          while (ball.burstProgress >= 6 - 1e-9) {
            ball.burstProgress -= 6;
            ball.hasteUntil = time + 2.5;
            ball.hasteAmt = Math.max(ball.hasteAmt || 0, .6);
            ball.vx *= 1.4; ball.vy *= 1.4;
            events.push({kind:'haste', index: ball === a ? 0 : 1, time, x:ball.x, y:ball.y});
          }
        }
      }
    }
    for (const ball of balls) {
      if (ball.f.id !== 'wine' || !(ball.hp > 0)) continue;
      while (time >= (ball.shieldNextDecay ?? 1) - 1e-9) {
        if ((ball.shield||0) > 0) ball.shield = Math.max(0, ball.shield - 3);
        ball.shieldNextDecay += 1;
      }
      if (!ball.wineOpened && ball.hp < ball.f.hp*.48) {
        ball.wineOpened = true;
        const stored = Math.max(0, ball.wineStored||0);
        ball.wineStored = 0;
        const gain = heal(ball, stored);
        if (gain) events.push({kind:'heal', index:ball === a ? 0 : 1, time, x:ball.x, y:ball.y, amount:gain, name:ball.f.name, move:'半壶春'});
      }
    }
    const hpBeforeActing = balls.map(ball => ball.hp);
    const urgent = time-sinceHit > 2.6;
    for (const ball of balls) {
      if (ball.f.dummy) { ball.vx = 0; ball.vy = 0; continue; }
      const other = ball === a ? b : a;
      let dashing = false;
      if (ball.f.id === 'wine' && ball.wineDash) {
        if (time < ball.wineDash.until) {
          dashing = true;
          ball.vx = ball.wineDash.vx;
          ball.vy = ball.wineDash.vy;
          ball.angle = ball.wineDash.angle;
        } else {
          ball.x = ball.wineDash.targetX;
          ball.y = ball.wineDash.targetY;
          ball.angle = ball.wineDash.angle;
          ball.wineDash = null;
          ball.vx = 0;
          ball.vy = 0;
        }
      }
      if (!dashing) {
        const aim = Math.atan2(other.y-ball.y,other.x-ball.x);
        const chase = urgent ? 190 : 31;
        ball.vx += Math.cos(aim)*chase*step;
        ball.vy += Math.sin(aim)*chase*step;
        const haste = time < ball.hasteUntil ? 1 + ball.hasteAmt : 1;
        const slow = time < ball.slowUntil ? 1 - ball.slowAmt : 1;
        const swordSpeed = ball.f.id === 'pear' ? 1 + .10*(ball.swords||0) : 1;
        const ballIndex = ball === a ? 0 : 1;
        const rainSpeed = ball.f.id === 'rain' ? 1 + .05 * Math.min(6, ball.rainStacks||0) : 1;
        const fieldSpeed = ball.f.id === 'rain' && fieldArts.inPool(ballIndex,time) ? 1.3 : 1;
        const pace = Math.hypot(ball.vx,ball.vy) || 1;
        const trim = (ball.speed*haste*swordSpeed*slow*fieldSpeed*rainSpeed*(inset ? 1.11 : 1)/pace-1)*.032;
        ball.vx *= 1+trim;
        ball.vy *= 1+trim;
      }
      ball.x += ball.vx*step;
      ball.y += ball.vy*step;
      if (!dashing) ball.angle += ball.spin*ball.w.spin*step;
      const wall = radius+edge+inset;
      let bounced = false;
      if (ball.x < wall || ball.x > width-wall) {
        ball.x = Math.max(wall,Math.min(width-wall,ball.x));
        ball.vx = ball.x <= wall ? Math.abs(ball.vx) : -Math.abs(ball.vx);
        bounced = true;
      }
      if (ball.y < wall || ball.y > height-wall) {
        ball.y = Math.max(wall,Math.min(height-wall,ball.y));
        ball.vy = ball.y <= wall ? Math.abs(ball.vy) : -Math.abs(ball.vy);
        bounced = true;
      }
      if (bounced) {
        events.push({kind:'wall',time,x:ball.x,y:ball.y});
        if(ball.tipsy>time) {fieldArts.tremor(ball===a?0:1,time,ball.x,ball.y,{power:ball.tipsyPower||10,radius:ball.tipsyRadius||152});ball.tipsy=0;}
      }
    }
    let dx = b.x-a.x, dy = b.y-a.y;
    const span = Math.hypot(dx,dy);
    if (span < 2*radius && span > 0) {
      const nx = dx/span, ny = dy/span;
      const overlap = (2*radius-span)*.51;
      if (!a.f.dummy) {a.x -= nx*overlap;a.y -= ny*overlap;}
      if (!b.f.dummy) {b.x += nx*overlap;b.y += ny*overlap;}
      const relative = (b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
      if (relative < 0) {
        const impulse = -2.04*relative/(1/a.mass+1/b.mass);
        a.vx -= nx*impulse/a.mass;a.vy -= ny*impulse/a.mass;
        b.vx += nx*impulse/b.mass;b.vy += ny*impulse/b.mass;
        events.push({kind:'bump',time,x:(a.x+b.x)/2,y:(a.y+b.y)/2});
      }
      dx = b.x-a.x;dy = b.y-a.y;
    }
    const anglesA = (a.f.dummy || a.f.id === 'heart') ? [] : swordAngles(a).filter(angle => distanceToWeapon(angle,dx,dy,a.w.reach) <= radius+5);
    const anglesB = (b.f.dummy || b.f.id === 'heart') ? [] : swordAngles(b).filter(angle => distanceToWeapon(angle,-dx,-dy,b.w.reach) <= radius+5);
    const hitA = time >= a.ready && anglesA.length > 0;
    const hitB = time >= b.ready && anglesB.length > 0;
    const tipA = [a.x+Math.cos(a.angle)*a.w.reach,a.y+Math.sin(a.angle)*a.w.reach];
    const tipB = [b.x+Math.cos(b.angle)*b.w.reach,b.y+Math.sin(b.angle)*b.w.reach];
    const parry = !a.f.dummy && !b.f.dummy && a.f.id !== 'heart' && b.f.id !== 'heart' && !hitA && !hitB && time-lastClash > .43 && span > 70 && square(tipA[0]-tipB[0])+square(tipA[1]-tipB[1]) < 250;
    if ((hitA && hitB) || parry) {
      a.ready = Math.max(a.ready,time+.19);
      b.ready = Math.max(b.ready,time+.19);
      a.spin *= -1;b.spin *= -1;
      lastClash = time;
      events.push({kind:'clash',time,x:(tipA[0]+tipB[0])/2,y:(tipA[1]+tipB[1])/2});
    } else if (hitA || hitB) {
      attack(hitA ? 0 : 1,time,hitA ? anglesA : anglesB);
    }
    updateHeartFan(time);
    trySkills(time, inset);
    if(a.hp && b.hp) fieldArts.tick(time,inset);
    for (let i=0;i<2;i++) {
      const ball=balls[i];
      if (!ball.pullHitPending) continue;
      ball.pullHitPending=false;
      const target=balls[1-i];
      if (!(ball.hp>0) || !(target.hp>0)) continue;
      ball.angle=Math.atan2(target.y-ball.y,target.x-ball.x);
      attack(i,time,[ball.angle]);
    }
    for (let i=0;i<2;i++) {
      const ball = balls[i];
      if (ball.f.id !== 'wine' || ball.wineMode || !(ball.hp > 0)) continue;
      if (ball.hp < hpBeforeActing[i]) {
        ball.wineMode = true;
        events.push({kind:'mode', index:i, time, x:ball.x, y:ball.y, name:ball.f.name, move:ball.f.skills[1].name});
      }
    }
    const done = !a.hp || !b.hp;
    if (!light && (tick % (120/sampleRate) === 0 || done)) frames.push(snap());
    if (done || tick === maxTicks) {
      if (!done && drawOnTimeout) return {left,right,winner:null,draw:true,frames,events,duration:time,ending:snap()};
      const margin = a.hp*right.hp-b.hp*left.hp;
      const winner = margin === 0 ? (random()<.5 ? left : right) : margin > 0 ? left : right;
      return {left,right,winner,draw:false,frames,events,duration:time,ending:snap()};
    }
  }
}

export function closingWalls(time) {
  return Math.max(0,Math.min(49,(time-60)*2));
}
