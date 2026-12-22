import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { layout, type Scene, type Source } from '../shared/scenes'

const colors=['#36cffd','#ff365e']
const metal='#283547', dark='#101925', light='#d1dae0'

// Bake static parts into one draw call per material. The demo never runs on /hud.
function assembly(){
  const parts:T.BufferGeometry[][]=[[],[]]
  function part(geometry:T.BufferGeometry,c:string,x:number,y:number,z:number,rx=0,ry=0,rz=0,glow=false){
    geometry.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z)
    const color=new T.Color(c)
    const rgb=new Float32Array(geometry.getAttribute('position').count*3)
    for(let i=0;i<rgb.length;i+=3) color.toArray(rgb,i)
    geometry.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts[Number(glow)].push(geometry)
  }
  function box(c:string,x:number,y:number,z:number,w:number,h:number,d:number,rx=0,ry=0,rz=0,glow=false){
    part(new T.BoxGeometry(w,h,d),c,x,y,z,rx,ry,rz,glow)
  }
  function finish(){
    const group=new T.Group()
    parts.forEach((list,i)=>{
      if(!list.length) return
      const geometry=mergeGeometries(list)
      list.forEach(g=>g.dispose())
      const material=i?new T.MeshBasicMaterial({vertexColors:true}):new T.MeshStandardMaterial({vertexColors:true,metalness:.26,roughness:.55})
      group.add(new T.Mesh(geometry,material))
    })
    return group
  }
  return {box,part,finish}
}
function mech(c:string){
  const {box,part,finish}=assembly()
  // Wheeled base, exposed hubs, pedals and articulated roll cage.
  box(metal,0,.33,0,1.52,.32,1.95)
  box(dark,0,.51,0,1.37,.18,1.75)
  box(c,0,.32,1,1.4,.22,.11)
  box('#c9faff',0,.35,1.066,.82,.055,.04,0,0,0,true)
  for(const s of [-1,1]){
    for(const z of [-.69,.75]){
      const wheel=(r:number,w:number,x:number,col:string)=>part(new T.CylinderGeometry(r,r,w,24),col,x*s,.37,z,0,0,Math.PI/2)
      wheel(.37,.31,.89,'#0c1421')
      wheel(.267,.325,.89,'#45526a')
      wheel(.215,.34,.89,c)
      wheel(.158,.36,.89,dark)
      wheel(.068,.38,.89,light)
      box(c,.89*s,.75,z,.39,.09,.63)
    }
    box(light,.74*s,.86,-.1,.15,.13,1.58,-.26)
    box(metal,.64*s,1.46,-.4,.16,2,.17,-.24)
    box(light,.64*s,1.37,.43,.12,1.61,.14,-.38)
    box(dark,.75*s,1.14,.28,.36,1.12,.62,-.28)
    box(c,.81*s,1.2,.35,.32,.84,.64,-.28)
    for(let j=0;j<4;j++) box(dark,.98*s,1.02+j*.107,.49-j*.034,.04,.05,.22,-.28)
    box(metal,.94*s,2.1,0,.47,.48,.96,-.11)
    box(c,.95*s,2.34,0,.54,.22,.85,-.13)
    box(light,1.18*s,2.13,.11,.08,.28,.65,-.13)
    box(dark,.98*s,1.9,.61,.41,.42,.76)
    box('#6e8599',.98*s,1.92,.94,.33,.31,.46)
    part(new T.CylinderGeometry(.123,.123,.68,10),dark,.98*s,1.93,1.23,Math.PI/2)
    part(new T.CylinderGeometry(.088,.088,.06,10),c,.98*s,1.93,1.58,Math.PI/2,0,0,true)
    box(c,.65*s,2.47,-.51,.1,.79,.12,0,0,-s*.2)
    box(dark,.667*s,2.85,-.5,.06,.36,.08)
    box(c,.68*s,3.04,-.5,.06,.07,.07,0,0,0,true)
  }
  box(dark,0,1.71,-.26,1.24,1.54,.9,-.08)
  box(metal,0,1.41,.4,1.2,1.1,.57,-.23)
  box(c,0,1.8,.665,1.3,.52,.33,-.24)
  box(light,0,1.72,.84,.67,.13,.06,-.24)
  box(dark,0,1.08,.7,.72,.28,.13)
  box(c,0,1.1,.78,.47,.058,.04,0,0,0,true)
  box(metal,0,2.33,.1,.87,.49,.59)
  // Helmet and visor.
  part(new T.SphereGeometry(.36,16,12),light,0,2.75,.13)
  box(dark,0,2.74,.35,.702,.284,.31,-.08)
  box(c,0,2.77,.513,.54,.093,.025,0,0,0,true)
  box(c,0,2.08,-.77,1.02,.86,.27)
  for(let n=0;n<3;n++) box(dark,0,1.95+n*.14,-.92,.83,.068,.04)
  return finish()
}
function texture(w:number,h:number,paint:(g:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  paint(canvas.getContext('2d')!)
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return tex
}
function court(ar:boolean){
  return texture(2048,2048,g=>{
    g.fillStyle=ar?'#0c233a':'#485663'
    g.fillRect(0,0,2048,2048)
    for(let i=0;i<32;i++) for(let j=0;j<32;j++){
      g.fillStyle='rgba(185,221,255,'+((i*37+j*23)%11*.008)+')'
      g.fillRect(i*64,j*64,64,64)
      g.strokeStyle=ar?'#3283a4':'#283849'
      g.lineWidth=1.5;g.strokeRect(i*64,j*64,64,64)
      g.fillStyle='#b9daef70';g.fillRect(i*64-2,j*64-2,4,4)
    }
    g.translate(1024,1024)
    g.lineWidth=5
    g.strokeStyle='#c2dae8aa'
    g.strokeRect(-920,-810,1840,1620)
    g.setLineDash([20,13]);g.strokeRect(-892,-782,1784,1564);g.setLineDash([])
    g.fillStyle='#d3e6ee99';g.fillRect(-3,-804,6,1608)
    for(const r of [224,246,580]){
      g.beginPath();g.arc(0,0,r,0,Math.PI*2);g.stroke()
    }
    g.fillStyle='#e2f5ffbc';g.textAlign='center';g.font='italic 900 78px Arial';g.fillText('ELLIC',0,20)
    g.font='bold 22px Arial';g.fillText('R O B O T I C S',0,60)
    for(const side of [0,1]){
      g.strokeStyle=colors[side];g.lineWidth=10
      g.strokeRect(-915,-360,245,720)
      g.fillStyle=colors[side]+'40';g.fillRect(-910,-355,238,710)
      g.fillStyle=colors[side]
      for(let j=0;j<10;j++) g.fillRect(-900+j*80,-812,59,12)
      for(let i=-1;i<=1;i++) {
        g.beginPath();g.moveTo(-570,i*122-32);g.lineTo(-530,i*122);g.lineTo(-570,i*122+32);g.stroke()
      }
      g.rotate(Math.PI)
    }
  })
}
function stadium(){
  const {box,finish}=assembly()
  for(let n=0;n<4;n++){
    const a=n*Math.PI/2
    function wall(c:string,x:number,y:number,z:number,w:number,h:number,d:number,glow=false){
      box(c,x*Math.cos(a)+z*Math.sin(a),y,z*Math.cos(a)-x*Math.sin(a),w,h,d,0,a,0,glow)
    }
    wall('#182535',0,4.4,-16.3,34,10,.5)
    wall('#435260',0,.52,-15.73,32,1.08,.5)
    wall('#172435',0,1.08,-15.71,32,.16,.49)
    for(let x=-15;x<16;x+=2){
      wall('#24354a',x,3.44,-15.92,1.89,4.32,.19)
      wall('#364963',x,6.6,-15.82,1.93,1.24,.18)
      wall('#0f1c30',x,3.4,-15.72,1.73,2.43,.2)
      wall(x<0?colors[n%2]:colors[1-n%2],x,.88,-15.45,1.92,.06,.09,true)
      wall('#deefff',x,5.67,-15.75,1.83,.14,.12,true)
      if((x+15)%4===0){
        wall('#516076',x,4,-15.32,.32,8,.27)
        wall('#a6deff',x,3.9,-15.13,.06,3.15,.11,true)
      }
    }
  }
  for(const s of [-1,1]) for(const f of [-1,1]){
    const x=8.5*s,z=7.6*f
    box('#182336',x,.79,z,3.4,1.58,1.36)
    box('#64748a',x,1.6,z,3.42,.09,1.38)
    for(const k of [-1,1]) box('#3c5167',x+1.38*k,.8,z,.23,1.6,1.44)
    box(s<0?colors[0]:colors[1],x,1.3,z,3.44,.09,1.39,0,0,0,true)
  }
  return finish()
}
function init(canvas:HTMLCanvasElement){
  const context=canvas.getContext('webgl2',{antialias:true,alpha:false})
  if(!context) return null
  const renderer=new T.WebGLRenderer({canvas,context,antialias:true})
  renderer.setSize(1920,1080,false)
  renderer.setScissorTest(true)
  const world=new T.Scene()
  world.background=new T.Color('#152333')
  world.fog=new T.FogExp2('#314459',.022)
  const cam=new T.PerspectiveCamera(43,16/9,.06,100)
  const key=new T.DirectionalLight('#fff8eb',2.55)
  key.position.set(6,12,7)
  const rim=new T.DirectionalLight('#bbeeff',2.2)
  rim.position.set(-5,7,-10)
  world.add(new T.HemisphereLight('#e7f7ff','#b3c9e8',1.72),key,rim,stadium())
  const maps=[court(false),court(true)]
  const floor=new T.Mesh(new T.PlaneGeometry(32,32),new T.MeshBasicMaterial({map:maps[0]}))
  floor.rotation.x=-Math.PI/2
  world.add(floor)
  const banner=texture(1024,160,g=>{
    g.fillStyle='#081523';g.fillRect(0,0,1024,160)
    g.textAlign='center';g.fillStyle='#dbeeff';g.font='italic 900 86px Arial';g.fillText('ELLIC  /  ROBOTICS',512,111)
  })
  for(let n=0;n<4;n++){
    const sign=new T.Mesh(new T.PlaneGeometry(10,1.56),new T.MeshBasicMaterial({map:banner}))
    sign.rotation.y=n*Math.PI/2
    sign.position.y=3.45;sign.translateZ(-14.97);world.add(sign)
  }
  const shade=texture(256,256,g=>{
    const radial=g.createRadialGradient(128,128,26,128,128,128)
    radial.addColorStop(0,'#000b16e6');radial.addColorStop(.55,'#0009189e');radial.addColorStop(1,'#00091800')
    g.fillStyle=radial;g.fillRect(0,0,256,256)
  })
  const bots=colors.map(c=>{
    const robot=mech(c)
    const shadow=new T.Mesh(new T.PlaneGeometry(4.5,4.5),new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}))
    shadow.rotation.x=-Math.PI/2;shadow.position.y=.018;robot.add(shadow)
    const halo=new T.Mesh(new T.RingGeometry(1.59,1.66,64),new T.MeshBasicMaterial({color:c}))
    halo.rotation.x=-Math.PI/2;halo.position.y=.04;robot.add(halo)
    world.add(robot)
    return {robot,halo}
  })
  function angle(source:Source){
    const ar=source==='UE_AR'
    floor.material.map=maps[Number(ar)]
    bots.forEach(b=>{b.halo.visible=ar;b.robot.visible=true})
    cam.fov=ar?41:39
    if(source==='HMD_01'||source==='HMD_02'){
      const i=source==='HMD_01'?0:1
      bots[i].robot.visible=false
      cam.position.copy(bots[i].robot.position);cam.position.y=2.7
      const aim=bots[1-i].robot.position
      cam.lookAt(aim.x,1.55,aim.z)
      cam.fov=51
    }else{
      if(ar) cam.position.set(2,12,12)
      else if(source==='CAM_02') cam.position.set(-7,6,-13)
      else cam.position.set(7,5.7,13)
      cam.lookAt(0,1.32,0)
    }
    cam.updateProjectionMatrix()
  }
  function draw(scene:Scene,t:number){
    const angleT=Math.sin(t*.23)*.32
    bots.forEach(({robot},i)=>{
      const sign=i===0?-1:1
      robot.position.set(sign*(3.92+.48*Math.sin(t*.38+i)),0,sign*(-.86+angleT*4))
    })
    bots.forEach(({robot},i)=>robot.lookAt(bots[1-i].robot.position))
    for(const slot of layout[scene]){
      angle(slot.source)
      const {x,y,width,height}=slot
      if(width===960){
        cam.fov=57
        cam.updateProjectionMatrix()
      }
      renderer.setScissor(x,1080-y-height,width,height)
      // Center-crop the two 16:9 images in the split composition.
      renderer.setViewport(x+(width-height*16/9)/2,1080-y-height,height*16/9,height)
      renderer.render(world,cam)
    }
  }
  function dispose(){
    world.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose()}})
    for(const tex of [...maps,shade,banner]) tex.dispose()
    renderer.dispose()
  }
  return {draw,dispose}
}
export default function Arena({scene,live}:{scene:Scene;live:boolean}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const engine=useRef<ReturnType<typeof init>>(null)
  const time=useRef(0)
  const [unavailable,fail]=useState(false)
  useEffect(()=>{
    try{engine.current=init(canvas.current!)}catch{fail(true)}
    if(!engine.current) fail(true)
    return ()=>engine.current?.dispose()
  },[])
  useEffect(()=>{
    const instance=engine.current
    if(!instance) return
    let frame=0,last=0
    function animate(now:number){
      if(now-last>50 || !last){
        if(live && last) time.current+=Math.min(.2,(now-last)/1000)
        instance!.draw(scene,time.current);last=now
      }
      if(live) frame=requestAnimationFrame(animate)
    }
    animate(performance.now())
    return ()=>cancelAnimationFrame(frame)
  },[scene,live])
  return unavailable?<div className="technical">Демо　 /　 Для 3D нужен WebGL 2</div>:<canvas ref={canvas} width="1920" height="1080"/>
}
