import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;
const fragmentShader = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse; uniform sampler2D tDepth;
uniform float uNear; uniform float uFar; uniform float uFocusDistance; uniform float uStrength;
uniform vec2 uResolution;
float viewDepth(float d){float z=d*2.0-1.0;return (2.0*uNear*uFar)/max(uFar+uNear-z*(uFar-uNear),0.0001);}
float cocAt(float d){float outsideFocus=max(abs(d-uFocusDistance)-2.4,0.0);float farFactor=smoothstep(5.0,75.0,d);float nearFactor=smoothstep(5.0,32.0,uFocusDistance-d);return clamp(outsideFocus*0.115*uStrength*max(farFactor,nearFactor),0.0,8.0);}
void main(){
 vec4 center=texture2D(tDiffuse,vUv); float centerRaw=texture2D(tDepth,vUv).x; float centerDepth=viewDepth(centerRaw); float radius=cocAt(centerDepth);
 if(radius<0.35){gl_FragColor=center;return;}
 vec2 px=1.0/uResolution; vec3 sum=center.rgb*0.20; float total=0.20; vec3 highlights=vec3(0.0); float highlightWeight=0.0;
 const int TAP_COUNT=16;
 for(int i=0;i<TAP_COUNT;i++){
  float a=float(i)*2.39996323; float r=sqrt((float(i)+0.5)/float(TAP_COUNT));
  vec2 uv=clamp(vUv+vec2(cos(a),sin(a))*r*radius*px,vec2(0.001),vec2(0.999));
  float sampleDepth=viewDepth(texture2D(tDepth,uv).x);
  // Reject nearer geometry: distant colours cannot bleed over the car silhouette.
  float depthGate=smoothstep(-0.25,1.25,sampleDepth-centerDepth);
  float w=depthGate*(0.8-0.25*r); vec3 c=texture2D(tDiffuse,uv).rgb;
  sum+=c*w; total+=w;
  float luma=dot(c,vec3(0.2126,0.7152,0.0722)); float bright=smoothstep(0.72,1.55,luma)*depthGate;
  highlights+=c*bright*(1.0-r*0.35); highlightWeight+=bright*(1.0-r*0.35);
 }
 vec3 blurred=sum/max(total,0.001); vec3 bokeh=highlights/max(highlightWeight,1.0);
 float bokehMix=clamp(radius/8.0,0.0,1.0)*0.12;
 gl_FragColor=vec4(blurred+bokeh*bokehMix,center.a);
}`;

export class DepthOfFieldPass extends Pass {
 constructor(camera,width,height,settings){
  super(); this.camera=camera; this.settings=settings; this.needsSwap=true;
  this.material=new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms:{
   tDiffuse:{value:null},tDepth:{value:null},uNear:{value:camera.near},uFar:{value:camera.far},
   uFocusDistance:{value:18},uStrength:{value:settings.drivingStrength},uResolution:{value:new THREE.Vector2(width,height)}
  },depthTest:false,depthWrite:false});
  this.fsQuad=new FullScreenQuad(this.material); this.carPosition=new THREE.Vector3(); this.cameraPosition=new THREE.Vector3();
 }
 setFocus(car,camera,cameraMode,speed){
  car.getWorldPosition(this.carPosition); camera.getWorldPosition(this.cameraPosition);
  const distance=this.cameraPosition.distanceTo(this.carPosition);
  const closeUp=cameraMode===1||cameraMode===2;
  const strength=closeUp?this.settings.closeUpStrength:this.settings.drivingStrength+Math.min(Math.abs(speed)/110,0.08);
  this.material.uniforms.uFocusDistance.value=distance; this.material.uniforms.uStrength.value=strength;
 }
 render(renderer,writeBuffer,readBuffer){
  this.material.uniforms.tDiffuse.value=readBuffer.texture;
  this.material.uniforms.tDepth.value=readBuffer.depthTexture||null;
  renderer.setRenderTarget(this.renderToScreen?null:writeBuffer); this.fsQuad.material=this.material; this.fsQuad.render(renderer);
 }
 setSize(width,height){this.material.uniforms.uResolution.value.set(width,height);}
 dispose(){this.material.dispose();this.fsQuad.dispose();}
}
