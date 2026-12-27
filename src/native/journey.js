import {frameDelta,focusClock} from './focus.js'
import {flightPad} from './gamepad.js'
import {clamp} from '../flight.js'
import {t} from '../i18n/index.js'

const $=id=>document.getElementById(id)
const movement=new Set(['KeyA','KeyD','KeyW','KeyS','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyQ','KeyE','ShiftLeft','ShiftRight'])

export function sizeCanvas({gpu:{device},canvas,query},camera){
    const s=Math.min(devicePixelRatio,1920/innerWidth,1250/innerHeight)
    const limit=Math.min(8192,device.limits.maxTextureDimension2D)
    const w=clamp(Number(query.get('width'))||2*Math.round(innerWidth*s/2),32,limit)
    const h=clamp(Number(query.get('height'))||2*Math.round(innerHeight*s/2),18,limit)
    if(canvas.width!==w)canvas.width=w
    if(canvas.height!==h)canvas.height=h
    camera.aspect=w/h
  }

// The camera, wing pose and scene are already at the same instant when the
// player takes over. No hidden restart or second playback path for capture.
export async function journey(session,{guide,view,flight,world,loads={}}){
  const {id,name,date,place,panel,canvas,keys,query,listen,gpu,multi}=session
  const {device,info}=gpu
  const {duration,route,rig,camera}=guide
  const probe=query.has('probe'),record=query.has('record')
  const cityOnly=record&&query.get('subject')==='city'
  const clock=focusClock(),pad=flightPad()
  const deck=$('itinerary'),chapter=$('chapter'),button=$('depart')
  const now=()=>performance.now(),entered=now()
  const log={frames:[],errors:session.errors,events:[],loads}
  let seq=0,manual=false,running=false,ended=false,previous=0,t=0,drag,x=0,y=0
  let poll=!!navigator.getGamepads
  $('place').textContent=name
  $('locale').textContent=place+' · '+date
  $('instructions').textContent=t('cities.instructions')
  $('changeCity').hidden=!multi
  canvas.tabIndex=0
  for (const [caption,at] of route.chapters) chapter.add(new Option(caption,String(at)))
  $('routeLabel').hidden=route.chapters.length<2
  function reset(at=Number(chapter.value)){
    t=clamp(at,0,duration)
    guide.seek(t)
    manual=ended=false
    previous=0
    clock.clear()
    release()
  }
  function release(){
    x=y=0;drag=null
    keys.clear()
    pad.release()
  }
  function take(){
    if(manual)return
    flight.take(t)
    manual=true
    if(probe)log.events.push(['control',seq,t])
  }
  function pause(){
    running=false
    deck.hidden=false
    document.body.className='ready'
    document.body.style.cursor=''
    button.textContent=ended?t('launch.flyAgain'):seq?t('launch.resume'):t('launch.takeFlight')
    release()
    button.focus({preventScroll:true})
  }
  function start(){
    if(running)return
    if(ended)reset()
    running=true;deck.hidden=true;previous=0
    canvas.focus({preventScroll:true})
    document.body.className='flying'
    document.body.style.cursor='none'
  }
  function restart(){reset();if(!running)start()}
  function toggle(){if(running)pause();else start()}
  const resize=()=>sizeCanvas(session,camera)
  function draw(at,options={}) {
    if(cityOnly)rig.root.visible=false
    return view.draw(at,{...options,cityOnly,manual,state:manual?flight.state:undefined})
  }
  function tick(stamp) {
    if(record||document.hidden||!$('departures').hidden)return
    if(poll){
      try {pad.step(stamp,navigator.getGamepads(),running?'fly':'home')}
      catch {poll=false;pad.release()}
      if(pad.dropped&&running)pause()
      if(pad.code==='Escape'||pad.code==='Enter')toggle()
      if(running&&(pad.start||pad.steer||pad.vertical))take()
    }
    if(!running)return
    const begin=now()
    const interval=previous?stamp-previous:0
    const wall=frameDelta(interval)
    previous=stamp
    if(wall){
      keys.sample(wall,stamp,now())
      const down=k=>keys.has(k)||pad.down(k)
      const input={steer:clamp(keys.steer+x+pad.steer,-1,1),vertical:clamp(keys.vertical+y+pad.vertical,-1,1),
        banks:keys.banks,soar:down('Space'),brake:down('KeyQ'),tuck:down('KeyE'),stoop:down('ShiftLeft')||down('ShiftRight'),
        focus:down('KeyZ'),focusEdges:keys.focusEdges,look:pad.look,tilt:pad.tilt}
      const dt=manual?clock.step(wall,input,flight.state):clock.tick(wall,false)
      if(manual){t+=dt;flight.step(dt,t,input)}
      else {t=Math.min(duration,t+dt);guide.pose(dt,t);ended=t>=duration}
    }
    draw(t)
    if(probe)log.frames.push([seq,t,stamp,begin,now(),+manual,...rig.root.position.array(),info.draws?.[2]?.[1]??0,...(info.characters?.[2]??[0,0])])
    seq++
    if(ended)pause()
  }
  function report(){
    const state=manual?flight.state:null
    return {city:id,log,contacts:state?.hitCount??0,world:world?.stats?.(),device:{vendor:info.vendor,architecture:info.architecture,
      description:info.description,features:info.requested,errors:info.errors,draws:info.draws,characters:info.characters,history:info.history},
      canvas:[canvas.width,canvas.height],seq,t,manual,ended,running,pose:rig.root.position.array(),camera:camera.position.array(),
      speed:state?.speed??guide.at(t)[6],beats:state?.beats??0}
  }
  listen(window,'keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.repeat)return
    const k=e.code
    if(k==='Escape'||k==='KeyP'){e.preventDefault();toggle();return}
    if(k==='KeyR'){e.preventDefault();restart();return}
    if(!running){
      if(k==='Enter'&&e.target!==chapter&&e.target!==$('changeCity')&&e.target!==$('regions')){e.preventDefault();start()}
      return
    }
    if(!movement.has(k)&&k!=='KeyZ')return
    e.preventDefault();take();keys.add(k,e.timeStamp)
    if(k==='Space')flight.beat()
    if(probe)log.events.push([k,true,seq,t])
  })
  listen(window,'keyup',e=>{
    keys.delete(e.code,e.timeStamp)
    if(probe)log.events.push([e.code,false,seq,t])
  })
  listen(canvas,'pointerdown',e=>{
    if(!running||e.button!==0)return
    canvas.setPointerCapture(e.pointerId)
    drag=[e.clientX,e.clientY]
    take()
  })
  listen(canvas,'pointermove',e=>{
    if(!drag)return
    x=clamp((e.clientX-drag[0])/94,-1,1)
    y=clamp((e.clientY-drag[1])/94,-1,1)
  })
  listen(canvas,'lostpointercapture',()=>{x=y=0;drag=null})
  listen(chapter,'change',()=>{reset();draw(t,{cut:true});button.textContent=t('launch.takeFlight')})
  listen(button,'click',start)
  listen(document,'visibilitychange',()=>{if(document.hidden&&running)pause()})
  listen(window,'blur',()=>{if(running)pause()})
  listen(window,'resize',()=>{resize();if(!running&&!record)draw(t,{cut:true})})
  resize()
  const position=Number(query.get('time')??route.opening??0)
  reset(Number.isFinite(position)?position:0)
  for(const [,when] of route.chapters)if(when<=t)chapter.value=String(when)
  draw(t,{cut:true})
  await device.queue.onSubmittedWorkDone()
  session.signal.throwIfAborted()
  loads.firstDraw=now()-entered
  panel.hidden=true
  if(record||probe){
    window.Eagle={report,reset,start,show:pause,restart,engine:view,guide,log,step(frame,options={}){
      const next=frame/route.fps
      if(manual||Math.abs(next-t-1/route.fps)>1e-6)reset(next)
      else {t=next;guide.pose(1/route.fps,t)}
      return draw(t,options)
    }}
  }
  if(!record)query.has('play')?start():pause()
  const debug=window.game={gpu,view,camera,eagle:rig,guide,info,ready:true,report}
  return {tick,pause,debug}
}
