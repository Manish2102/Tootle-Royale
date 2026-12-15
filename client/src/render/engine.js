// Renderer, lighting, sky, liquid, post-processing and adaptive quality.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { THEMES } from '@shared/levels/themes.js';
import { RIM } from './materials.js';

export const QUALITY = {
  low: { dpr: 1, shadow: 0, post: false, ao: false, clouds: 14 },
  medium: { dpr: 1, shadow: 1024, post: false, ao: false, clouds: 26 },
  high: { dpr: 1.5, shadow: 2048, post: true, ao: false, clouds: 40 },
  ultra: { dpr: 2, shadow: 4096, post: true, ao: true, clouds: 50 },
};

const GRADE = {
  uniforms: { tDiffuse: { value: null }, warp: { value: 0 }, sat: { value: 1.12 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float warp, sat; varying vec2 vUv;
    void main(){ vec2 d=vUv-.5; float r=dot(d,d); vec2 o=d*r*warp*.06;
      vec3 c=vec3(texture2D(tDiffuse,vUv-o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv+o).b);
      float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,sat); c*=1.-r*.38; gl_FragColor=vec4(c,1.); }`,
};

export class Engine {
  constructor(canvas, quality = 'auto') {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 0.92; // keeps candy colours candy
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(62, 1, 0.15, 900);
    this.scene.fog = new THREE.Fog('#ffffff', 60, 320);
    this.time = { value: 0 }; this.gl = this.renderer.getContext(); this.tq = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.gpuMs = 0; this.query = null; this.tick = 0;

    this.sun = new THREE.DirectionalLight('#fff', 3); this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.045; this.sun.shadow.radius = 3;
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -34; sc.right = sc.top = 34; sc.near = 1; sc.far = 170;
    this.hemi = new THREE.HemisphereLight('#fff', '#888', 1); this.fill = new THREE.DirectionalLight('#ffffff', 0.45);
    this.scene.add(this.sun, this.sun.target, this.hemi, this.fill);

    this.makeSky(); this.makeClouds(); this.makeLiquid();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.auto = quality === 'auto'; this.frames = []; this.scale = 1; this.slowT = 0; this.fastT = 0;
    this.setQuality(quality === 'auto' ? this.guess() : quality, this.auto);
    this.setTheme('candy');
    this.resize(); addEventListener('resize', () => this.resize());
  }

  guess() {
    const gl = this.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''); this.gpu = gpu;
    if (/SwiftShader|llvmpipe|Basic Render/i.test(gpu)) return 'low';
    if (matchMedia('(pointer: coarse)').matches) return /Apple GPU|Adreno \(TM\) [78]/i.test(gpu) ? 'medium' : 'low';
    if ((/Intel/i.test(gpu) && !/Arc/i.test(gpu)) || /Radeon(\(TM\))? (Vega )?(\d+ )?Graphics|Radeon \d{3}M/i.test(gpu)) return 'medium'; // integrated chips
    if (/RTX|RX [6-9]\d{3}|Apple M[1-9] (Pro|Max|Ultra)|Arc/i.test(gpu)) return 'high';
    return 'high';
  }

  setQuality(q, auto = false) {
    this.quality = q; this.auto = auto; this.Q = QUALITY[q]; this.scale = 1;
    const s = this.Q.shadow; this.sun.castShadow = s > 0;
    if (s) { this.sun.shadow.mapSize.set(s, s); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.composer?.dispose?.(); this.composer = null;
    if (this.Q.post) {
      const size = new THREE.Vector2(innerWidth, innerHeight);
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, rt); this.composer.addPass(new RenderPass(this.scene, this.camera));
      if (this.Q.ao) { this.ao = new GTAOPass(this.scene, this.camera, size.x, size.y); this.ao.blendIntensity = 0.85; this.ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 }); this.composer.addPass(this.ao); }
      this.composer.addPass(new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.26, 0.6, 0.86));
      this.composer.addPass(new OutputPass()); this.grade = new ShaderPass(GRADE); this.composer.addPass(this.grade);
    }
    if (this.clouds) this.clouds.count = this.Q.clouds;
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, this.Q.dpr) * this.scale;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(dpr); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // ---- sky ----------------------------------------------------------------------------------
  makeSky() {
    this.skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Color() }, stars: { value: 0 }, time: this.time };
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `uniform vec3 top,mid,bot,sunDir,sunC; uniform float stars,time; varying vec3 vD;
        float h(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5453); }
        void main(){ vec3 d=normalize(vD); float y=d.y;
          vec3 c=mix(bot,mid,smoothstep(-.25,.12,y)); c=mix(c,top,smoothstep(.08,.75,y));
          float s=max(dot(d,sunDir),0.); c+=sunC*(pow(s,900.)*6.+pow(s,60.)*.35+pow(s,6.)*.16);
          float a=atan(d.x,d.z); float rays=.5+.5*sin(a*26.+sin(a*7.)*2.+time*.05); c+=sunC*rays*.03*smoothstep(-.1,.5,y)*(1.-stars);
          if(stars>0.){ vec3 g=floor(d*170.); float n=h(g); c+=vec3(1.,.95,1.)*step(.9965,n)*(.4+.6*sin(time*2.+n*900.))*stars*smoothstep(-.05,.3,y)*1.5; }
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), this.skyMat); this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.scene.add(this.sky);
  }

  makeClouds() {
    const geo = new THREE.IcosahedronGeometry(1, 3); // one puff
    const mat = new THREE.MeshLambertMaterial({ color: '#fff', emissive: '#ffffff', emissiveIntensity: 0.28, fog: true });
    const n = 50, puffs = 6; this.clouds = new THREE.InstancedMesh(geo, mat, n * puffs); this.cloudN = n; this.cloudMat = mat;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(); let k = 0;
    const r = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < n; i++) {
      const a = r(0, 6.28), d = r(120, 290), y = r(-26, 85), big = r(8, 19);
      for (let j = 0; j < puffs; j++) { const o = (j / (puffs - 1) - 0.5) * 2; p.set(Math.sin(a) * d + o * big * 1.5 * Math.cos(a), y + (1 - o * o) * big * 0.35, Math.cos(a) * d - o * big * 1.5 * Math.sin(a)); s.setScalar(big * (0.5 + 0.5 * (1 - o * o)) * r(0.8, 1.1)); s.y *= 0.72; m.compose(p, q, s); this.clouds.setMatrixAt(k++, m); }
    }
    this.clouds.frustumCulled = false; this.scene.add(this.clouds);
  }

  // ---- liquid (water / slime / syrup / chili all share one stylised shader) --------------------
  liquidMaterial(flow = false) {
    return new THREE.ShaderMaterial({
      fog: true, transparent: flow, defines: flow ? { FLOW: 1 } : {},
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { deep: { value: new THREE.Color() }, foam: { value: new THREE.Color() }, skyc: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, goo: { value: 0 }, time: { value: 0 } }]),
      vertexShader: `uniform float time,goo; varying vec3 vW; varying vec2 vU; varying float vE;
        #include <fog_pars_vertex>
        void main(){ vec3 p=position; vec4 w=modelMatrix*vec4(p,1.); vU=uv;
          float a=.18+goo*.35; float e=sin(w.x*.16+time*1.1)*a+sin(w.z*.21-time*.9+w.x*.05)*a+sin((w.x+w.z)*.07+time*.5)*a;
          #ifdef FLOW
          e*=.35; vE=uv.x;
          #endif
          w.y+=e; vW=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 deep,foam,skyc,sunDir; uniform float time,goo; varying vec3 vW; varying vec2 vU; varying float vE;
        #include <fog_pars_fragment>
        vec2 h2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
        float vor(vec2 p){ vec2 i=floor(p),f=fract(p); float a=8.,b=8.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),o=h2(i+g); o=.5+.4*sin(time*(1.-goo*.6)+6.28*o); float d=length(g+o-f); if(d<a){b=a;a=d;} else if(d<b)b=d; } return b-a; }
        void main(){ vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW);
          vec2 p=vW.xz*(.13-goo*.04);
          #ifdef FLOW
          p=vec2(vU.x*5.,vU.y-time*.55); p*=vec2(1.,.8);
          #endif
          float v=vor(p+vec2(sin(time*.3),cos(time*.23))*.4), v2=vor(p*2.1-time*.12);
          float line=1.-smoothstep(.0,.09+goo*.05,v), line2=1.-smoothstep(0.,.07,v2);
          float fade=1.-smoothstep(40.,190.,dist);
          vec3 N=normalize(vec3(cos(vW.x*.5+time*1.3)*.09+(v-.4)*.12,1.,sin(vW.z*.6-time)*.09));
          float fr=pow(1.-max(dot(N,V),0.),3.);
          vec3 c=mix(deep*.82,deep*1.12,smoothstep(0.,.9,v)); c=mix(c,skyc,fr*(.55-goo*.25));
          c=mix(c,foam,(line*.5+line2*.18)*fade*(1.-goo*.35)); c+=foam*goo*smoothstep(.55,.9,v)*.10;
          vec3 H=normalize(V+sunDir); c+=vec3(1.,.97,.9)*pow(max(dot(N,H),0.),160.)*1.3;
          float alpha=1.;
          #ifdef FLOW
          float bank=min(vE,1.-vE); c=mix(foam,c,smoothstep(.0,.045+.012*sin(vU.y*3.-time*3.),bank)); alpha=.97;
          #endif
          gl_FragColor=vec4(c,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
  }
  makeLiquid() {
    const g = new THREE.PlaneGeometry(1400, 1400, 110, 110); g.rotateX(-Math.PI / 2);
    this.liqMat = this.liquidMaterial(); this.liquid = new THREE.Mesh(g, this.liqMat); this.liquid.frustumCulled = false; this.scene.add(this.liquid);
  }
  tintLiquid(mat, T) {
    const L = T.liquid, u = mat.uniforms; u.deep.value.set(L.c); u.foam.value.set(L.c2); u.skyc.value.set(T.sky[1]); u.sunDir.value.copy(this.sunDir);
    u.goo.value = { water: 0, milk: 0.35, slime: 1, syrup: 1, chili: 0.8 }[L.kind];
  }

  setTheme(name) {
    const T = THEMES[name]; this.theme = T;
    this.sunDir = new THREE.Vector3(...T.sunDir).normalize();
    this.skyU.top.value.set(T.sky[0]); this.skyU.mid.value.set(T.sky[1]); this.skyU.bot.value.set(T.sky[2]); this.skyU.sunDir.value.copy(this.sunDir); this.skyU.sunC.value.set(T.sun); this.skyU.stars.value = T.stars || 0;
    this.scene.fog.color.set(T.fog); this.scene.fog.near = 55; this.scene.fog.far = name === 'sewer' ? 190 : 330;
    this.sun.color.set(T.sun); this.sun.intensity = T.sunI; this.hemi.color.set(T.hemi[0]); this.hemi.groundColor.set(T.hemi[1]); this.hemi.intensity = T.hemi[2];
    this.fill.color.set(T.sky[1]); this.fill.position.copy(this.sunDir).multiplyScalar(-1).setY(0.6);
    this.cloudMat.color.set(T.clouds); this.cloudMat.emissive.set(T.clouds); this.cloudMat.emissiveIntensity = T.stars ? 0.12 : 0.28;
    this.tintLiquid(this.liqMat, T); this.liquid.position.y = T.liquid.y; this.liquid.visible = true; RIM.value.set(T.sky[1]).lerp(new THREE.Color('#fff'), 0.35);
    // image-based light from the same sky so plastics pick up the palette
    const env = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), this.skyMat); env.add(dome);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.sun).multiplyScalar(5) })); box.scale.set(9, 1, 9); box.position.copy(this.sunDir).multiplyScalar(22); env.add(box);
    const b2 = box.clone(); b2.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(T.hemi[0]).multiplyScalar(1.8) }); b2.scale.set(14, 5, 1); b2.position.set(16, 8, -18); env.add(b2);
    const old = this.envRT; this.envRT = this.pmrem.fromScene(env, 0.03); this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = T.stars ? 0.65 : 0.5; old?.dispose();
  }

  /** Keep the shadow frustum glued to what the camera cares about, snapped to texels so it never shimmers. */
  focus(x, y, z) {
    const s = this.Q.shadow ? 68 / this.Q.shadow : 0.1; x = Math.round(x / s) * s; y = Math.round(y / s) * s; z = Math.round(z / s) * s;
    this.sun.target.position.set(x, y, z); this.sun.position.set(x, y, z).addScaledVector(this.sunDir, 80);
  }

  render(dt, speedFx = 0) {
    this.time.value += dt; if (document.hidden) return; this.liqMat.uniforms.time.value = this.time.value;
    this.sky.position.copy(this.camera.position); this.clouds.rotation.y += dt * 0.004; this.clouds.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.liquid.position.x = Math.round(this.camera.position.x / 12.727) * 12.727; this.liquid.position.z = Math.round(this.camera.position.z / 12.727) * 12.727;
    this.renderer.info.reset();
    const timing = this.beginGpu();
    if (this.composer) { this.grade.uniforms.warp.value = speedFx; this.composer.render(dt); } else this.renderer.render(this.scene, this.camera);
    if (timing) this.gl.endQuery(this.tq.TIME_ELAPSED_EXT);
    this.adapt(dt);
  }

  /** Every few frames, ask the GPU how long it really took. A throttled or battery-capped display is not a slow GPU. */
  beginGpu() {
    if (!this.tq) return false; const gl = this.gl;
    if (this.query) {
      if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return false;
      if (!gl.getParameter(this.tq.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6; if (ms > 0.05) this.gpuMs = this.gpuMs ? this.gpuMs * 0.8 + ms * 0.2 : ms; }
      gl.deleteQuery(this.query); this.query = null;
    }
    if (++this.tick % 6) return false;
    this.query = gl.createQuery(); gl.beginQuery(this.tq.TIME_ELAPSED_EXT, this.query); return true;
  }

  /** Trade resolution, then effects, for a steady frame rate. */
  adapt(dt) {
    if (document.hidden || dt > 0.4) return;
    this.avg = this.avg ? this.avg * 0.97 + dt * 0.03 : dt; this.fps = 1 / this.avg;
    const known = this.tq && this.gpuMs > 0, slow = this.fps < 46 && (!known || this.gpuMs > 13), fast = known ? this.gpuMs < 9.5 : this.fps > 57;
    if (slow) { this.slowT += dt; this.fastT = 0; } else if (fast) { this.fastT += dt; this.slowT = 0; } else this.slowT = this.fastT = 0;
    if (this.slowT > 1.6) {
      this.slowT = 0;
      if (this.auto && this.Q.post && this.scale < 0.9) { this.setQuality(this.quality === 'ultra' ? 'high' : 'medium', true); this.avg = this.gpuMs = 0; } else if (this.scale > 0.62) { this.scale = Math.max(0.6, this.scale - 0.12); this.resize(); } else if (this.auto && this.quality !== 'low') { this.setQuality(this.quality === 'ultra' ? 'high' : this.quality === 'high' ? 'medium' : 'low', true); this.avg = 0; }
    } else if (this.fastT > (known ? 4 : 9) && this.scale < 1) { this.fastT = 0; this.scale = Math.min(1, this.scale + 0.08); this.resize(); }
  }
}
