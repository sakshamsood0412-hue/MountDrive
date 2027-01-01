import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const marchVertex = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;
const marchFragment = `
 precision highp float;
 varying vec2 vUv;
 uniform sampler2D tDepth;
 uniform mat4 uInvProjection;
 uniform mat4 uCameraWorld;
 uniform vec3 uLightPos0; uniform vec3 uLightDir0;
 uniform vec3 uLightPos1; uniform vec3 uLightDir1;
 uniform float uNear; uniform float uFar; uniform float uTime;
 uniform vec2 uResolution;
 vec3 worldAt(vec2 uv,float depth){
   vec4 clip=vec4(uv*2.0-1.0,depth*2.0-1.0,1.0);
   vec4 view=uInvProjection*clip; view/=max(view.w,0.00001);
   return (uCameraWorld*view).xyz;
 }
 float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
 float coneDensity(vec3 p,vec3 lp,vec3 ld){
   vec3 v=p-lp; float along=dot(v,ld); if(along<=0.0 || along>66.0) return 0.0;
   float radial=length(v-ld*along); float radius=0.22+along*0.235;
   float cone=1.0-smoothstep(radius*0.72,radius,radial);
   float axial=1.0-smoothstep(52.0,66.0,along);
   return cone*axial;
 }
 void main(){
   float depth=texture2D(tDepth,vUv).x;
   vec3 endPoint=worldAt(vUv,depth);
   vec3 cameraPos=uCameraWorld[3].xyz;
   vec3 ray=endPoint-cameraPos; float rayLength=length(ray);
   if(depth>=0.99999) rayLength=min(uFar,115.0);
   vec3 dir=normalize(ray);
   float jitter=hash(gl_FragCoord.xy+uTime)*0.85;
   float sum=0.0;
   const int STEPS=32;
   float stepLength=rayLength/float(STEPS);
   for(int i=0;i<STEPS;i++){
     float t=(float(i)+jitter)*stepLength;
     vec3 p=cameraPos+dir*t;
     float h=exp(-max(p.y-0.15,0.0)*0.23);
     float d0=coneDensity(p,uLightPos0,uLightDir0);
     float d1=coneDensity(p,uLightPos1,uLightDir1);
     sum+=(d0+d1)*h;
   }
   float beam=1.0-exp(-sum*stepLength*0.018);
   gl_FragColor=vec4(vec3(0.78,0.84,0.92)*beam,beam);
 }`;
const blurFragment = `
 precision highp float; varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uTexel;
 void main(){ vec4 c=texture2D(tInput,vUv)*0.227027;
 c+=texture2D(tInput,vUv+uTexel*1.384615)*0.316216; c+=texture2D(tInput,vUv-uTexel*1.384615)*0.316216;
 c+=texture2D(tInput,vUv+uTexel*3.230769)*0.070270; c+=texture2D(tInput,vUv-uTexel*3.230769)*0.070270; gl_FragColor=c; }`;
const compositeFragment = `
 precision highp float; varying vec2 vUv; uniform sampler2D tDiffuse; uniform sampler2D tFog; uniform sampler2D tDepth;
 uniform mat4 uInvProjection; uniform mat4 uCameraWorld; uniform float uFar;
 vec3 worldAt(vec2 uv,float depth){vec4 v=uInvProjection*vec4(uv*2.0-1.0,depth*2.0-1.0,1.0);v/=max(v.w,0.00001);return (uCameraWorld*v).xyz;}
 void main(){ vec4 base=texture2D(tDiffuse,vUv); float depth=texture2D(tDepth,vUv).x; vec3 p=worldAt(vUv,depth);
 float dist=depth>=0.99999?uFar:length(p-uCameraWorld[3].xyz);
 float height=exp(-max(p.y-0.12,0.0)*0.31); float distanceFog=1.0-exp(-dist*0.0017);
 float groundFog=height*(0.045+distanceFog*0.24); vec3 fogColor=vec3(0.40,0.48,0.57);
 vec4 beams=texture2D(tFog,vUv); vec3 color=base.rgb*(1.0-groundFog)+fogColor*groundFog;
 color+=beams.rgb*1.55; gl_FragColor=vec4(color,base.a); }
`;

export class VolumetricFogPass extends Pass {
  constructor(camera, width, height) {
    super(); this.camera=camera; this.needsSwap=true; this.clear=false;
    this.halfWidth=Math.max(1,Math.floor(width/2)); this.halfHeight=Math.max(1,Math.floor(height/2));
    const options={minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat,depthBuffer:false,stencilBuffer:false};
    this.marchTarget=new THREE.WebGLRenderTarget(this.halfWidth,this.halfHeight,options);
    this.blurTarget=new THREE.WebGLRenderTarget(this.halfWidth,this.halfHeight,options);
    this.marchMaterial=new THREE.ShaderMaterial({vertexShader:marchVertex,fragmentShader:marchFragment,uniforms:{tDepth:{value:null},uInvProjection:{value:new THREE.Matrix4()},uCameraWorld:{value:new THREE.Matrix4()},uLightPos0:{value:new THREE.Vector3()},uLightDir0:{value:new THREE.Vector3(0,0,-1)},uLightPos1:{value:new THREE.Vector3()},uLightDir1:{value:new THREE.Vector3(0,0,-1)},uNear:{value:camera.near},uFar:{value:camera.far},uTime:{value:0},uResolution:{value:new THREE.Vector2(this.halfWidth,this.halfHeight)}}});
    this.blurMaterial=new THREE.ShaderMaterial({vertexShader:marchVertex,fragmentShader:blurFragment,uniforms:{tInput:{value:null},uTexel:{value:new THREE.Vector2(1/this.halfWidth,1/this.halfHeight)}}});
    this.compositeMaterial=new THREE.ShaderMaterial({vertexShader:marchVertex,fragmentShader:compositeFragment,uniforms:{tDiffuse:{value:null},tFog:{value:this.blurTarget.texture},tDepth:{value:null},uInvProjection:{value:new THREE.Matrix4()},uCameraWorld:{value:new THREE.Matrix4()},uFar:{value:camera.far}}});
    this.fsQuad=new FullScreenQuad(this.marchMaterial);
    this._worldPos=new THREE.Vector3(); this._worldDir=new THREE.Vector3(); this._targetPos=new THREE.Vector3();
  }
  setHeadlights(group,time){
    group.updateMatrixWorld(true); const spots=[]; group.traverse(o=>{if(o.isSpotLight) spots.push(o);});
    for(let i=0;i<2;i++){const light=spots[i];if(!light)continue;light.getWorldPosition(this._worldPos);light.target.getWorldPosition(this._targetPos);this._worldDir.subVectors(this._targetPos,this._worldPos).normalize();
      this.marchMaterial.uniforms[`uLightPos${i}`].value.copy(this._worldPos);this.marchMaterial.uniforms[`uLightDir${i}`].value.copy(this._worldDir);}
    this.marchMaterial.uniforms.uTime.value=time;
  }
  render(renderer,writeBuffer,readBuffer,deltaTime,maskActive){
    const depth=readBuffer.depthTexture; if(!depth){this.fsQuad.material=this.compositeMaterial;this.compositeMaterial.uniforms.tDiffuse.value=readBuffer.texture;renderer.setRenderTarget(writeBuffer);this.fsQuad.render(renderer);return;}
    this.camera.updateMatrixWorld(); const inv=this.camera.projectionMatrixInverse;
    this.marchMaterial.uniforms.tDepth.value=depth;this.marchMaterial.uniforms.uInvProjection.value.copy(inv);this.marchMaterial.uniforms.uCameraWorld.value.copy(this.camera.matrixWorld);
    renderer.setRenderTarget(this.marchTarget);renderer.clear();this.fsQuad.material=this.marchMaterial;this.fsQuad.render(renderer);
    this.blurMaterial.uniforms.tInput.value=this.marchTarget.texture;this.blurMaterial.uniforms.uTexel.value.set(1/this.halfWidth,0);
    renderer.setRenderTarget(this.blurTarget);this.fsQuad.material=this.blurMaterial;this.fsQuad.render(renderer);
    this.blurMaterial.uniforms.tInput.value=this.blurTarget.texture;this.blurMaterial.uniforms.uTexel.value.set(0,1/this.halfHeight);
    renderer.setRenderTarget(this.marchTarget);this.fsQuad.render(renderer);
    this.compositeMaterial.uniforms.tDiffuse.value=readBuffer.texture;this.compositeMaterial.uniforms.tFog.value=this.marchTarget.texture;this.compositeMaterial.uniforms.tDepth.value=depth;
    this.compositeMaterial.uniforms.uInvProjection.value.copy(inv);this.compositeMaterial.uniforms.uCameraWorld.value.copy(this.camera.matrixWorld);
    renderer.setRenderTarget(this.renderToScreen?null:writeBuffer);this.fsQuad.material=this.compositeMaterial;this.fsQuad.render(renderer);
  }
  setSize(width,height){this.halfWidth=Math.max(1,Math.floor(width/2));this.halfHeight=Math.max(1,Math.floor(height/2));this.marchTarget.setSize(this.halfWidth,this.halfHeight);this.blurTarget.setSize(this.halfWidth,this.halfHeight);this.blurMaterial.uniforms.uTexel.value.set(1/this.halfWidth,1/this.halfHeight);}
  dispose(){this.marchTarget.dispose();this.blurTarget.dispose();this.marchMaterial.dispose();this.blurMaterial.dispose();this.compositeMaterial.dispose();this.fsQuad.dispose();}
}
