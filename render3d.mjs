import fs from 'fs';
import { spawn } from 'child_process';
import puppeteer from 'puppeteer';

const storyPath = process.argv[2] || 'stories/day3_love.json';
const story = JSON.parse(fs.readFileSync(storyPath, 'utf8'));
const scenes = story.scenes;
const FPS = 30;
fs.mkdirSync('out/tmp', { recursive: true });

const html = `<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">
{"imports":{
"three":"https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
"three/addons/":"https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"
}}
</script></head><body style="margin:0;background:#000">
<script type="module">
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

const W=540, H=960;
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setSize(W,H); renderer.setPixelRatio(1);
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.08;
renderer.outputColorSpace=THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene=new THREE.Scene();
scene.background=new THREE.Color(0x05060f);
scene.fog=new THREE.FogExp2(0x05060f,0.045);
const camera=new THREE.PerspectiveCamera(42,W/H,0.1,100);

const composer=new EffectComposer(renderer);
composer.addPass(new RenderPass(scene,camera));
const bloom=new UnrealBloomPass(new THREE.Vector2(W,H),0.85,0.55,0.25);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// toon ramp
const rampData=new Uint8Array([30,120,255]);
const toonMap=new THREE.DataTexture(rampData,3,1,THREE.RedFormat);
toonMap.minFilter=toonMap.magFilter=THREE.NearestFilter;
toonMap.needsUpdate=true;
const toon=(c)=>new THREE.MeshToonMaterial({color:c,gradientMap:toonMap});
function outline(mesh,sz=1.045){
  const m=mesh.clone(); m.material=new THREE.MeshBasicMaterial({color:0x04050a,side:THREE.BackSide});
  m.scale.multiplyScalar(sz); mesh.add(m);
}
function glowTex(){
  const c=document.createElement('canvas'); c.width=c.height=128;
  const g=c.getContext('2d'); const grd=g.createRadialGradient(64,64,0,64,64,64);
  grd.addColorStop(0,'rgba(255,255,255,1)');
  grd.addColorStop(0.25,'rgba(255,210,140,0.85)');
  grd.addColorStop(0.6,'rgba(255,140,40,0.25)');
  grd.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=grd; g.fillRect(0,0,128,128);
  const t=new THREE.CanvasTexture(c); return t;
}
const GTEX=glowTex();
function glowSprite(color,size){
  const m=new THREE.SpriteMaterial({map:GTEX,color:color,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false});
  const s=new THREE.Sprite(m); s.scale.set(size,size,1); return s;
}
const ss=(a,b,x)=>{let t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};

// lights
scene.add(new THREE.AmbientLight(0x223355,0.9));
const coldRim=new THREE.DirectionalLight(0x66ccff,2.2); coldRim.position.set(-3,4,-3); scene.add(coldRim);
const warmRim=new THREE.DirectionalLight(0xffaa44,1.0); warmRim.position.set(3,2,3); scene.add(warmRim);
const coreLight=new THREE.PointLight(0xff9944,0,6,2); scene.add(coreLight);

// stars
const starGeo=new THREE.BufferGeometry();
const spos=new Float32Array(1500*3);
for(let i=0;i<1500;i++){
  const r=18+Math.random()*25, th=Math.random()*6.283, ph=Math.acos(2*Math.random()-1);
  spos[i*3]=r*Math.sin(ph)*Math.cos(th); spos[i*3+1]=Math.abs(r*Math.cos(ph))*0.7+1; spos[i*3+2]=r*Math.sin(ph)*Math.sin(th);
}
starGeo.setAttribute('position',new THREE.BufferAttribute(spos,3));
const stars=new THREE.Points(starGeo,new THREE.PointsMaterial({color:0xbfe3ff,size:0.08,transparent:true,opacity:0.9}));
scene.add(stars);

// wet floor
const reflector=new Reflector(new THREE.PlaneGeometry(30,30),{
  clipBias:0.003, textureWidth:360, textureHeight:640, color:0x101826
});
reflector.rotation.x=-Math.PI/2; reflector.position.y=0; scene.add(reflector);
const floorOverlay=new THREE.Mesh(new THREE.PlaneGeometry(30,30),
  new THREE.MeshBasicMaterial({color:0x05070f,transparent:true,opacity:0.42}));
floorOverlay.rotation.x=-Math.PI/2; floorOverlay.position.y=0.002; scene.add(floorOverlay);

// ---------- CHARACTER ----------
function buildGirl(opts={}){
  const coat=toon(opts.coat||0x12183a), skin=toon(0xd9a07e), hairM=toon(opts.hair||0x090b1c);
  const irisM=new THREE.MeshBasicMaterial({color:0x33e0ff});
  const whiteM=new THREE.MeshBasicMaterial({color:0xf0f6ff});
  const root=new THREE.Group();
  const hips=new THREE.Group(); hips.position.y=0.88; root.add(hips);

  // legs
  const legs=[];
  for(let s of [-1,1]){
    const leg=new THREE.Group(); leg.position.set(s*0.09,0,0);
    const thigh=new THREE.Mesh(new THREE.CapsuleGeometry(0.065,0.30,6,12),coat); thigh.position.y=-0.16; outline(thigh); leg.add(thigh);
    const boot=new THREE.Mesh(new THREE.CapsuleGeometry(0.06,0.12,6,12),coat); boot.position.set(0,-0.38,0.03); outline(boot); leg.add(boot);
    hips.add(leg); legs.push(leg);
  }
  // flared coat/dress
  const skirt=new THREE.Mesh(new THREE.ConeGeometry(0.36,0.58,20,4,true),coat);
  skirt.position.y=0.08; outline(skirt,1.035); hips.add(skirt);
  const hem=new THREE.Mesh(new THREE.TorusGeometry(0.34,0.025,8,24),toon(0x1c2452));
  hem.rotation.x=Math.PI/2; hem.position.y=-0.19; hips.add(hem);

  // torso
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(0.16,0.26,8,16),coat); torso.position.y=0.42; outline(torso); hips.add(torso);
  // gold trim
  const belt=new THREE.Mesh(new THREE.TorusGeometry(0.17,0.02,8,20),toon(0xd49b35));
  belt.rotation.x=Math.PI/2; belt.position.y=0.30; hips.add(belt);

  // arms
  const arms=[];
  for(let s of [-1,1]){
    const arm=new THREE.Group(); arm.position.set(s*0.22,0.56,0);
    const upper=new THREE.Mesh(new THREE.CapsuleGeometry(0.055,0.24,6,12),coat); upper.position.y=-0.14; outline(upper); arm.add(upper);
    const hand=new THREE.Mesh(new THREE.SphereGeometry(0.055,12,10),skin); hand.position.y=-0.31; outline(hand); arm.add(hand);
    arm.rotation.z=s*0.18;
    hips.add(arm); arms.push(arm);
  }

  // neck + head
  const neck=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.055,0.10,10),skin); neck.position.y=0.66; hips.add(neck);
  const head=new THREE.Group(); head.position.y=0.82; hips.add(head);
  const face=new THREE.Mesh(new THREE.SphereGeometry(0.155,20,16),skin); face.scale.set(0.95,1.05,0.92); outline(face,1.03); head.add(face);

  // big anime eyes
  for(let s of [-1,1]){
    const ew=new THREE.Mesh(new THREE.SphereGeometry(0.042,14,12),whiteM); ew.scale.set(1,1.25,0.45); ew.position.set(s*0.058,0.01,0.132); head.add(ew);
    const ir=new THREE.Mesh(new THREE.SphereGeometry(0.026,12,10),irisM); ir.scale.set(1,1.3,0.4); ir.position.set(s*0.058,0.005,0.15); head.add(ir);
    const hl=new THREE.Mesh(new THREE.SphereGeometry(0.008,8,8),whiteM); hl.position.set(s*0.058+0.01,0.02,0.165); head.add(hl);
    const brow=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.012,0.01),hairM); brow.position.set(s*0.058,0.075,0.135); brow.rotation.z=-s*0.12; head.add(brow);
  }
  // hair
  const hairBack=new THREE.Mesh(new THREE.CapsuleGeometry(0.14,0.48,8,14),hairM); hairBack.position.set(0,-0.18,-0.07); outline(hairBack); head.add(hairBack);
  const bangs=new THREE.Mesh(new THREE.SphereGeometry(0.165,18,14),hairM); bangs.scale.set(1.02,0.62,1.0); bangs.position.set(0,0.085,0.02); outline(bangs,1.03); head.add(bangs);
  for(let s of [-1,1]){
    const side=new THREE.Mesh(new THREE.CapsuleGeometry(0.04,0.28,6,10),hairM); side.position.set(s*0.145,-0.12,0.01); outline(side); head.add(side);
    const spiky=new THREE.Mesh(new THREE.ConeGeometry(0.06,0.18,8),hairM); spiky.position.set(s*0.09,0.17,0.04); spiky.rotation.z=-s*0.5; head.add(spiky);
  }
  const ahoge=new THREE.Mesh(new THREE.ConeGeometry(0.025,0.12,8),hairM); ahoge.position.set(0.02,0.21,0); ahoge.rotation.z=-0.4; head.add(ahoge);

  // glowing soul core
  const core=new THREE.Mesh(new THREE.SphereGeometry(0.045,16,14),new THREE.MeshBasicMaterial({color:0xffcc66}));
  core.position.set(0,0.44,0.15); hips.add(core);
  const halo=glowSprite(0xffaa44,0.55); halo.position.set(0,0.44,0.16); hips.add(halo);

  root.userData={hips,head,armL:arms[0],armR:arms[1],legL:legs[0],legR:legs[1],core,halo,coat,skin};
  return root;
}

// props helpers
function makeDiamondCrutch(){
  const g=new THREE.Group();
  const diaMat=new THREE.MeshPhysicalMaterial({color:0x9ee8ff,metalness:0.3,roughness:0.05,transmission:0.55,emissive:0x1a5a8a,emissiveIntensity:0.8,flatShading:true});
  const shaft=new THREE.Mesh(new THREE.CylinderGeometry(0.028,0.032,1.18,10),new THREE.MeshPhysicalMaterial({color:0xcfefff,metalness:0.8,roughness:0.08,emissive:0x225577,emissiveIntensity:0.5}));
  shaft.position.y=0.59; outline(shaft); g.add(shaft);
  const handle=new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,0.16,10),shaft.material); handle.rotation.z=Math.PI/2; handle.position.set(-0.04,1.17,0); outline(handle); g.add(handle);
  const gem=new THREE.Mesh(new THREE.OctahedronGeometry(0.23,0),diaMat); gem.position.y=1.38; gem.scale.set(1,1.25,1); outline(gem,1.04); g.add(gem);
  const edges=new THREE.LineSegments(new THREE.EdgesGeometry(gem.geometry),new THREE.LineBasicMaterial({color:0x66eeff})); edges.position.copy(gem.position); edges.scale.copy(gem.scale); g.add(edges);
  for(let i=0;i<3;i++){
    const small=new THREE.Mesh(new THREE.OctahedronGeometry(0.06,0),diaMat); small.position.set(0,0.86-i*0.28,0); outline(small); g.add(small);
  }
  const gl=glowSprite(0x66ddff,0.9); gl.position.set(0,1.38,0); g.add(gl);
  g.userData={gem,edges,gl,shaft,handle};
  return g;
}
function makeChains(){
  const g=new THREE.Group();
  const mat=toon(0xe6aa3a);
  const links=[];
  for(let i=0;i<6;i++){
    const t=i/5;
    const m=new THREE.Mesh(new THREE.TorusGeometry(0.035,0.011,8,14),mat);
    m.position.set(-0.12+t*0.36, 1.12-0.08*Math.sin(t*Math.PI), 0.12);
    m.rotation.set(i%2?Math.PI/2:0,0,i%2?0:0.4);
    outline(m); g.add(m); links.push(m);
  }
  g.userData={links};
  return g;
}
function makePetals(n=18){
  const g=new THREE.Group(); const list=[];
  const cols=[0xff88bb,0xffcc66,0x88ddff];
  for(let i=0;i<n;i++){
    const m=new THREE.Mesh(new THREE.OctahedronGeometry(0.045,0),
      new THREE.MeshBasicMaterial({color:cols[i%3]}));
    m.scale.set(1.0,0.45,1.4);
    m.visible=false; g.add(m);
    list.push({m,ang:i*2.399,rad:0.35+(i%5)*0.17,y:0.35+(i%6)*0.2,sp:0.6+(i%4)*0.25});
  }
  g.userData={list}; return g;
}

// build stage per scene
const stages=[];
function inferKind(p){
  p=(p||'').toLowerCase();
  if(p.includes('diamond')||p.includes('crutch')) return 'diamond';
  if(p.includes('flower')||p.includes('fragile')||p.includes('petal')) return 'flower';
  if(p.includes('market')||p.includes('lantern')||p.includes('umbrella')||p.includes('rain')) return 'market';
  if(p.includes('tree')||p.includes('hollow')||p.includes('forest')) return 'tree';
  if(p.includes('skyline')||p.includes('ferry')||p.includes('harbor')||p.includes('building')) return 'skyline';
  return 'cosmic';
}

function buildStage(s){
  const kind=inferKind(s.prompt);
  const g=new THREE.Group();
  let char, crutch, chains, petals, coreTarget, planet, extra={};
  if(kind==='diamond'){
    char=buildGirl({coat:0x12183a,hair:0x090b1c});
    char.position.set(-0.28,0,0);
    g.add(char);
    crutch=makeDiamondCrutch(); crutch.position.set(0.44,0,0.04); g.add(crutch);
    chains=makeChains(); g.add(chains);
    petals=makePetals(20); g.add(petals);
    // giant moon
    planet=new THREE.Mesh(new THREE.SphereGeometry(1.4,32,24),new THREE.MeshBasicMaterial({color:0x2a2340}));
    planet.position.set(3.2,3.6,-8); g.add(planet);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(2.1,0.02,8,60),new THREE.MeshBasicMaterial({color:0x554477}));
    ring.position.copy(planet.position); ring.rotation.x=1.1; ring.rotation.z=0.3; g.add(ring);
    coreTarget=new THREE.Vector3(-0.28,1.25,0.12);
  } else if(kind==='flower'){
    char=buildGirl({coat:0x172018,hair:0x120b0b});
    char.position.set(0.75,0,0.1);
    g.add(char);
    // solid earth platform
    const earth=new THREE.Mesh(new THREE.CylinderGeometry(1.9,2.2,0.35,28),toon(0x1f2a24));
    earth.position.set(0.4,-0.18,0); outline(earth); g.add(earth);
    // fragile flower + house on left
    const frag=new THREE.Group(); frag.position.set(-1.15,0.15,-0.2); g.add(frag);
    const stem=new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.05,0.7,8),toon(0x2a5a3a)); stem.position.y=0.35; frag.add(stem);
    for(let i=0;i<6;i++){
      const p=new THREE.Mesh(new THREE.SphereGeometry(0.26,14,10),new THREE.MeshPhysicalMaterial({color:0xffaacc,emissive:0x662244,transparent:true,opacity:0.85,roughness:0.1}));
      p.scale.set(1,0.25,0.55); p.position.set(Math.cos(i*1.047)*0.26,0.72,Math.sin(i*1.047)*0.26);
      p.rotation.y=-i*1.047; p.rotation.z=0.35; outline(p); frag.add(p);
    }
    const house=new THREE.Group(); house.position.y=0.85; frag.add(house);
    const hb=new THREE.Mesh(new THREE.BoxGeometry(0.42,0.32,0.34),toon(0x3a2a22)); hb.position.y=0.16; outline(hb); house.add(hb);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(0.34,0.26,4),toon(0x221518)); roof.position.y=0.45; roof.rotation.y=Math.PI/4; outline(roof); house.add(roof);
    // solid golden flower on earth
    const goldF=new THREE.Group(); goldF.position.set(0.15,0.02,0.35); g.add(goldF);
    const gs=new THREE.Mesh(new THREE.CylinderGeometry(0.02,0.03,0.45,8),toon(0x4a6a35)); gs.position.y=0.22; goldF.add(gs);
    for(let i=0;i<6;i++){
      const p=new THREE.Mesh(new THREE.SphereGeometry(0.13,12,10),new THREE.MeshBasicMaterial({color:0xffd066}));
      p.scale.set(1,0.3,0.55); p.position.set(Math.cos(i*1.047)*0.13,0.46,Math.sin(i*1.047)*0.13); p.rotation.y=-i*1.047; p.rotation.z=0.3; goldF.add(p);
    }
    const fg=glowSprite(0xffcc55,0.9); fg.position.set(0,0.48,0); goldF.add(fg);
    extra={frag,house,goldF};
    coreTarget=new THREE.Vector3(0.15,0.52,0.35);
  } else if(kind==='market'){
    char=buildGirl({coat:0x050b10,hair:0x040507});
    char.position.set(0,0,1.2); char.rotation.y=Math.PI; g.add(char);
    // umbrella
    const um=new THREE.Group(); char.add(um); um.position.set(-0.18,1.35,0.1);
    const ushaft=new THREE.Mesh(new THREE.CylinderGeometry(0.012,0.012,0.9,8),toon(0x222222)); ushaft.position.y=0.35; um.add(ushaft);
    const dome=new THREE.Mesh(new THREE.SphereGeometry(0.72,20,12,0,6.283,0,1.15),toon(0x181424));
    dome.position.y=0.85; dome.material.side=THREE.DoubleSide; outline(dome,1.02); um.add(dome);
    extra={um,dome};
    // lanterns + stalls
    const lanterns=[];
    for(let i=0;i<8;i++){
      const side=i%2?1:-1, z=-2.5+i*0.85;
      const lp=new THREE.Group(); lp.position.set(side*1.35, 1.55+0.08*Math.sin(i*2), z); g.add(lp);
      const l=new THREE.Mesh(new THREE.SphereGeometry(0.09,14,12),new THREE.MeshBasicMaterial({color:0xff5511}));
      l.scale.y=1.25; lp.add(l);
      const gl=glowSprite(0xff6622,0.75); lp.add(gl);
      const pl=new THREE.PointLight(0xff5511,2.2,4); pl.position.copy(lp.position); g.add(pl);
      lanterns.push({lp,gl,pl,ph:i});
    }
    extra.lanterns=lanterns;
    coreTarget=new THREE.Vector3(0,1.1,0.8);
  } else if(kind==='tree'){
    char=buildGirl({coat:0x1a1d26,hair:0x0c0a0a});
    char.position.set(-0.35,0,-0.4); char.rotation.y=0.9; g.add(char);
    const T=new THREE.Group(); T.position.set(0.75,0,-0.2); g.add(T);
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.32,0.46,2.1,14),toon(0x3b2a1e)); trunk.position.y=1.05; outline(trunk); T.add(trunk);
    const root1=new THREE.Mesh(new THREE.CapsuleGeometry(0.16,0.5,6,10),toon(0x33241a)); root1.position.set(0.42,0.12,0.25); root1.rotation.z=-1.1; outline(root1); T.add(root1);
    const root2=root1.clone(); root2.position.set(-0.4,0.12,-0.22); root2.rotation.z=1.1; T.add(root2);
    const canopy=new THREE.Group(); canopy.position.y=2.2; T.add(canopy);
    const cpositions=[[0,0.3,0,1.1],[-0.8,0.1,0.2,0.75],[0.8,0.15,0.3,0.8],[-0.3,0.55,-0.5,0.7],[0.5,0.5,-0.4,0.7]];
    for(let cp of cpositions){
      const s=new THREE.Mesh(new THREE.SphereGeometry(cp[3],14,12),toon(0x1e3a24));
      s.position.set(cp[0],cp[1],cp[2]); s.scale.y=0.62; outline(s); canopy.add(s);
    }
    // hollow glow + tin/shells
    const hc=new THREE.Group(); hc.position.set(-0.28,0.75,0.34); T.add(hc);
    const hgl=glowSprite(0xffbb55,1.1); hc.add(hgl);
    const tin=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.08,0.09,12),toon(0x8a6a3a)); hc.add(tin);
    extra={T,canopy,hc,hgl};
    coreTarget=new THREE.Vector3(0.75,1.1,0.2);
  } else if(kind==='skyline'){
    char=buildGirl({coat:0x0a1018,hair:0x08090e});
    char.position.set(-0.85,0,1.2); char.rotation.y=-0.4; g.add(char);
    const blds=[];
    for(let i=0;i<11;i++){
      if(i===5) continue;
      const h=1.8+Math.sin(i*3.7)*0.6+1.0;
      const w=0.6+Math.cos(i*2.1)*0.15;
      const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,0.7),toon(0x0d1018));
      b.position.set(-3.6+i*0.72, h/2-0.2, -4.2); outline(b); g.add(b);
      // windows
      for(let wy=0.4; wy<h-0.3; wy+=0.42){
        for(let wx=-w*0.28; wx<=w*0.28; wx+=w*0.28){
          if(Math.random()>0.45){
            const wm=new THREE.Mesh(new THREE.PlaneGeometry(0.08,0.11),new THREE.MeshBasicMaterial({color:Math.random()>0.5?0xffaa44:0x66bbff}));
            wm.position.set(-3.6+i*0.72+wx, wy, -3.84); g.add(wm);
          }
        }
      }
      blds.push(b);
    }
    // ferry
    const ferry=new THREE.Group(); ferry.position.set(-0.2,-0.25,-3.5); g.add(ferry);
    const hull=new THREE.Mesh(new THREE.BoxGeometry(0.38,0.08,0.14),toon(0x11151f)); ferry.add(hull);
    const mast=new THREE.Mesh(new THREE.CapsuleGeometry(0.02,0.14,4,8),toon(0x11151f)); mast.position.y=0.11; ferry.add(mast);
    const fl=new THREE.Mesh(new THREE.SphereGeometry(0.045,10,8),new THREE.MeshBasicMaterial({color:0xffddaa})); fl.position.set(0.1,0.09,0); ferry.add(fl);
    const fgl=glowSprite(0xffcc88,0.6); fgl.position.copy(fl.position); ferry.add(fgl);
    extra={ferry};
    coreTarget=new THREE.Vector3(0,0.4,-3.5);
  } else {
    // cosmic ego monolith
    char=buildGirl({coat:0x0d1022,hair:0x080a18});
    char.position.set(-0.15,0,0.35); g.add(char);
    const mono=new THREE.Group(); mono.position.set(0.15,0.9,0); g.add(mono);
    const slab=new THREE.Mesh(new THREE.BoxGeometry(0.42,1.85,0.22),new THREE.MeshPhysicalMaterial({color:0x0a0e1a,metalness:0.7,roughness:0.15,emissive:0x102040,emissiveIntensity:0.6}));
    outline(slab,1.02); mono.add(slab);
    const shards=[];
    for(let i=0;i<10;i++){
      const s=new THREE.Mesh(new THREE.OctahedronGeometry(0.09,0),new THREE.MeshPhysicalMaterial({color:0x7fdfff,emissive:0x226688,emissiveIntensity:0.8,flatShading:true}));
      s.visible=false; g.add(s); shards.push(s);
    }
    petals=makePetals(16); petals.visible=false; g.add(petals);
    extra={mono,slab,shards};
    coreTarget=new THREE.Vector3(0.15,0.95,0.1);
  }
  g.userData={kind,char,crutch,chains,petals,extra,coreTarget};
  g.visible=false;
  scene.add(g);
  return g;
}

stages.push(...window.STORY.scenes.map(buildStage));
let activeStage=-1;
window.renderFrame=(idx,t)=>{
  if(activeStage!==idx){
    stages.forEach((s,i)=>s.visible=(i===idx));
    activeStage=idx;
  }
  const st=stages[idx];
  const {kind,char,crutch,chains,petals,extra,coreTarget}=st.userData;
  const u=char.userData;

  // reset basics
  char.rotation.set(0,char.rotation.y,0);
  char.position.y=0;
  coreLight.position.copy(coreTarget);
  let corePower=0.4;
  let camPos=new THREE.Vector3(-1.1,1.1,3.4), camLook=new THREE.Vector3(0,1.0,0);
  const mode=(window.STORY.scenes[idx].zoom||'in');

  if(kind==='diamond'){
    const lean=1-ss(0.42,0.72,t);
    const crack=ss(0.10,0.40,t);
    con