import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ============================================================================
   OPTIONAL EXTERNAL .GLB MODEL HOOKS
   ============================================================================ */
const CUSTOM_MODELS = {
  dropship: null,    // e.g. './assets/vanguard_ix.glb'
  submersible: null  // e.g. './assets/abyss_sub.glb'
};

/* ============================================================================
   DOM REFERENCES
   ============================================================================ */
const canvas = document.getElementById('threeCanvas');
const satMapLayer = document.getElementById('satMapLayer');
const satCanvas = document.getElementById('satCanvas');
const satCtx = satCanvas.getContext('2d', { alpha: false });
const satCoordsEl = document.getElementById('satCoords');
const satModeEl = document.getElementById('satMode');
const satScaleEl = document.getElementById('satScale');
const titleSlam = document.getElementById('titleSlam');

const phaseLabel = document.getElementById('phaseLabel');
const fpsValue = document.getElementById('fpsValue');
const altValue = document.getElementById('altValue');
const velValue = document.getElementById('velValue');
const tempValue = document.getElementById('tempValue');
const lensValue = document.getElementById('lensValue');

const btnAuto = document.getElementById('btnAuto');
const btnAudio = document.getElementById('btnAudio');
const btnFlares = document.getElementById('btnFlares');
const btnInspect = document.getElementById('btnInspect');
const btnTime = document.getElementById('btnTime');
const btnQuality = document.getElementById('btnQuality');
const btnCinema = document.getElementById('btnCinema');

const inspectorPanel = document.getElementById('inspectorPanel');
const togVtol = document.getElementById('togVtol');
const togGear = document.getElementById('togGear');
const togRamp = document.getElementById('togRamp');
const togLights = document.getElementById('togLights');
const togBurner = document.getElementById('togBurner');
const togShield = document.getElementById('togShield');
const btnInspectFlares = document.getElementById('btnInspectFlares');

const infoCard = document.getElementById('infoCard');
const infoTitle = document.getElementById('infoTitle');
const infoMeta = document.getElementById('infoMeta');
const infoDesc = document.getElementById('infoDesc');
const progressSlider = document.getElementById('progressSlider');
const phaseBtns = Array.from(document.querySelectorAll('.phase-btn'));

/* ============================================================================
   STATE, QUALITY PRESETS & MATH HELPERS
   ============================================================================ */
const QUALITY_MODES = [
  { name: 'HIGH',    maxDpr: 1.25, minDpr: 0.75, shadows: true,  bloom: true,  bloomScale: 0.5  },
  { name: 'ULTRA',   maxDpr: 1.65, minDpr: 1.0,  shadows: true,  bloom: true,  bloomScale: 0.5  },
  { name: 'MAX FPS', maxDpr: 1.0,  minDpr: 0.7,  shadows: false, bloom: false, bloomScale: 0.35 }
];

const state = {
  progress: 0,
  targetProgress: 0,
  autoPlay: true,
  isNight: false,
  cinemaFx: true,
  qualityIdx: 0,
  inspectMode: false,
  audioOn: false,
  orbitYaw: 0,
  orbitPitch: 0,
  targetYaw: 0,
  targetPitch: 0,
  isDragging: false,
  dragMoved: false,
  lastPointerX: 0,
  lastPointerY: 0,
  insVtol: false,
  insGear: false,
  insRamp: false,
  rampManualOverride: false,
  insLights: false,
  insBurner: true,
  insShield: false,
  sonicTriggered: false,
  salvo1Triggered: false,
  salvo2Triggered: false,
  dartsLaunched: false,
  touchdownTriggered: false,
  sonarTimer: 0,
  shakeIntensity: 0
};

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
function noise2D(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  return lerp(
    lerp(hash2(ix, iy), hash2(ix + 1, iy), ux),
    lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), ux),
    uy
  );
}
function fbm2D(x, y, octaves = 4) {
  let v = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2D(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

/* ============================================================================
   HIGH-FPS AAA RENDERER, TRUE 16-BIT HDR MSAA COMPOSER & AUTO-DPR SCALER
   ============================================================================ */
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false, // Hardware MSAA runs inside the HDR composer target
  powerPreference: 'high-performance',
  stencil: false,
  depth: true
});

let currentDPR = Math.min(window.devicePixelRatio || 1, QUALITY_MODES[0].maxDpr);
renderer.setPixelRatio(currentDPR);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
function sharpenTexture(tex) {
  tex.anisotropy = MAX_ANISO;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02040a);
scene.fog = new THREE.FogExp2(0x02040a, 0.0001);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.45, 13000);
camera.position.set(0, 60, 140);
// True 16-bit HalfFloat HDR RenderTarget with 4x WebGL2 MSAA
const hdrTarget = new THREE.WebGLRenderTarget(
  Math.floor(window.innerWidth * currentDPR),
  Math.floor(window.innerHeight * currentDPR),
  {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter
  }
);

const composer = new EffectComposer(renderer, hdrTarget);
composer.setPixelRatio(currentDPR);
composer.setSize(window.innerWidth, window.innerHeight);

const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

// Half-Resolution Selective HDR Bloom (~75% faster than full-res)
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5)),
  0.46,
  0.56,
  1.04
);
composer.addPass(bloomPass);

// Fast AAA Filmic Lens Pass (HDR Anamorphic Streaks + Radial CA + Vignette + IGN Film Grain)
const CinemaShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uEnabled: { value: 1.0 },
    uChromatic: { value: 0.0016 },
    uGrain: { value: 0.02 },
    uUnderwater: { value: 0.0 },
    uSpeedBoost: { value: 0.0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uEnabled;
    uniform float uChromatic;
    uniform float uGrain;
    uniform float uUnderwater;
    uniform float uSpeedBoost;
    varying vec2 vUv;

    float ign(vec2 p) {
      vec3 m = vec3(0.06711056, 0.00583715, 52.9829189);
      return fract(m.z * fract(dot(p, m.xy)));
    }

    void main() {
      vec2 uv = vUv;
      if (uUnderwater > 0.01) {
        uv.x += sin(uv.y * 16.0 + uTime * 2.0) * 0.001 * uUnderwater;
        uv.y += cos(uv.x * 13.0 + uTime * 1.6) * 0.0008 * uUnderwater;
      }

      vec4 base = texture2D(tDiffuse, uv);
      if (uEnabled < 0.5) {
        gl_FragColor = base;
        return;
      }

      vec2 dir = uv - 0.5;
      float dist2 = dot(dir, dir);
      vec2 ca = dir * dist2 * uChromatic * (1.0 + uUnderwater * 1.3 + uSpeedBoost * 1.9);

      vec3 col = vec3(
        texture2D(tDiffuse, uv + ca).r,
        base.g,
        texture2D(tDiffuse, uv - ca).b
      );

      // 4-tap HDR Anamorphic Blue Streak (triggers only on true HDR peaks > 1.25)
      vec3 s1 = max(texture2D(tDiffuse, uv + vec2(0.014, 0.0)).rgb - 1.25, 0.0);
      vec3 s2 = max(texture2D(tDiffuse, uv - vec2(0.014, 0.0)).rgb - 1.25, 0.0);
      vec3 s3 = max(texture2D(tDiffuse, uv + vec2(0.032, 0.0)).rgb - 1.45, 0.0);
      vec3 s4 = max(texture2D(tDiffuse, uv - vec2(0.032, 0.0)).rgb - 1.45, 0.0);
      col += ((s1 + s2) * 0.62 + (s3 + s4) * 0.34) * vec3(0.24, 0.52, 0.96) * 0.14;

      // Filmic Split-Tone Grading
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shTint = mix(vec3(0.94, 0.98, 1.06), vec3(0.72, 0.96, 1.08), uUnderwater);
      vec3 hiTint = mix(vec3(1.04, 1.00, 0.95), vec3(0.86, 0.98, 1.04), uUnderwater);
      col *= mix(shTint, hiTint, smoothstep(0.12, 0.88, luma));

      // Optical Lens Vignette
      col *= mix(0.74, 1.0, smoothstep(0.92, 0.22, dist2));

      // Fine 35mm Grain
      float g = (ign(gl_FragCoord.xy + fract(uTime * 60.0) * 100.0) - 0.5) * uGrain;
      col += g * (1.0 - clamp(luma, 0.0, 1.0) * 0.6);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `
};
const cinemaPass = new ShaderPass(CinemaShader);
composer.addPass(cinemaPass);
composer.addPass(new OutputPass());

// Dynamic Resolution Scaler + Live FPS Monitor
const perfMonitor = {
  avgMs: 16.6,
  cooldown: 40,
  fpsFrames: 0,
  fpsTime: 0,
  update(dtMs) {
    this.avgMs = this.avgMs * 0.9 + dtMs * 0.1;
    this.fpsFrames++;
    this.fpsTime += dtMs;
    if (this.fpsTime >= 350) {
      const fps = Math.round((this.fpsFrames * 1000) / this.fpsTime);
      fpsValue.textContent = `${fps} FPS • ${Math.round(currentDPR * 100)}%`;
      fpsValue.style.color = fps >= 52 ? '#4ef29c' : fps >= 35 ? '#f6b94c' : '#ff4d6d';
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }

    if (this.cooldown > 0) { this.cooldown--; return; }
    const q = QUALITY_MODES[state.qualityIdx];
    const maxAllowed = Math.min(window.devicePixelRatio || 1, q.maxDpr);
    let next = currentDPR;

    if (this.avgMs > 18.2 && currentDPR > q.minDpr) {
      next = Math.max(q.minDpr, +(currentDPR - 0.12).toFixed(2));
    } else if (this.avgMs < 13.5 && currentDPR < maxAllowed) {
      next = Math.min(maxAllowed, +(currentDPR + 0.08).toFixed(2));
    }

    if (next !== currentDPR) {
      currentDPR = next;
      renderer.setPixelRatio(currentDPR);
      composer.setPixelRatio(currentDPR);
      bloomPass.setSize(
        Math.floor(window.innerWidth * q.bloomScale),
        Math.floor(window.innerHeight * q.bloomScale)
      );
      this.cooldown = 45;
    }
  }
};

/* ============================================================================
   PHYSICALLY-BASED SKY, CACHED PMREM IBL & TEXEL-SNAPPED DYNAMIC SHADOWS
   ============================================================================ */
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();

const sky = new Sky();
sky.scale.setScalar(10000);
scene.add(sky);

const sunDir = new THREE.Vector3();
const sunLight = new THREE.DirectionalLight(0xffdfb0, 3.8);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 15;
sunLight.shadow.camera.far = 1100;
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.035;
scene.add(sunLight);
scene.add(sunLight.target);

const hemiLight = new THREE.HemisphereLight(0x9bc4f0, 0x261e18, 0.78);
scene.add(hemiLight);

const rimLight = new THREE.DirectionalLight(0x70b8ff, 1.15);
rimLight.position.set(-140, 80, -120);
scene.add(rimLight);
const envCache = { day: null, night: null };
function getCachedIBL(isNight) {
  const key = isNight ? 'night' : 'day';
  if (envCache[key]) return envCache[key];

  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(100);
  const u = envSky.material.uniforms;
  const s = new THREE.Vector3();

  if (isNight) {
    u.turbidity.value = 3.2;
    u.rayleigh.value = 0.55;
    u.mieCoefficient.value = 0.003;
    u.mieDirectionalG.value = 0.78;
    s.setFromSphericalCoords(1, THREE.MathUtils.degToRad(95), THREE.MathUtils.degToRad(210));
    u.sunPosition.value.copy(s);

    const b1 = new THREE.PointLight(0x3ec6ff, 44, 70);
    b1.position.set(16, -6, 12);
    envScene.add(b1);
    const b2 = new THREE.PointLight(0xff9c42, 34, 70);
    b2.position.set(-18, -4, -10);
    envScene.add(b2);
  } else {
    u.turbidity.value = 8.4;
    u.rayleigh.value = 2.6;
    u.mieCoefficient.value = 0.006;
    u.mieDirectionalG.value = 0.86;
    s.setFromSphericalCoords(1, THREE.MathUtils.degToRad(83.5), THREE.MathUtils.degToRad(235));
    u.sunPosition.value.copy(s);
  }

  envScene.add(envSky);
  const gMesh = new THREE.Mesh(
    new THREE.SphereGeometry(48, 20, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: isNight ? 0x050b16 : 0x1c2530, side: THREE.BackSide })
  );
  envScene.add(gMesh);

  envCache[key] = pmremGenerator.fromScene(envScene, 0.035);
  return envCache[key];
}

function applySkyLighting(isNight) {
  const u = sky.material.uniforms;
  if (isNight) {
    u.turbidity.value = 2.6;
    u.rayleigh.value = 0.35;
    u.mieCoefficient.value = 0.0025;
    u.mieDirectionalG.value = 0.78;
    sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(94.5), THREE.MathUtils.degToRad(220));
    u.sunPosition.value.copy(sunDir);

    sunLight.color.setHex(0x88b8ff);
    sunLight.intensity = 1.6;
    hemiLight.color.setHex(0x284b78);
    hemiLight.groundColor.setHex(0x10141c);
    hemiLight.intensity = 0.68;
    rimLight.color.setHex(0x52c8ff);
    rimLight.intensity = 1.45;
  } else {
    u.turbidity.value = 8.2;
    u.rayleigh.value = 2.55;
    u.mieCoefficient.value = 0.0065;
    u.mieDirectionalG.value = 0.86;
    sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(83.2), THREE.MathUtils.degToRad(238));
    u.sunPosition.value.copy(sunDir);

    sunLight.color.setHex(0xffc98b);
    sunLight.intensity = 4.0;
    hemiLight.color.setHex(0x8fb8e6);
    hemiLight.groundColor.setHex(0x2a1f1b);
    hemiLight.intensity = 0.85;
    rimLight.color.setHex(0xffd09b);
    rimLight.intensity = 0.9;
  }
  scene.environment = getCachedIBL(isNight).texture;
  scene.environmentIntensity = isNight ? 0.95 : 1.25;
}

const _shadowOff = new THREE.Vector3();
function updateDynamicShadows(focusPos, boundsRadius, allowCast) {
  const shouldCast = allowCast && QUALITY_MODES[state.qualityIdx].shadows;
  if (sunLight.castShadow !== shouldCast) {
    sunLight.castShadow = shouldCast;
    renderer.shadowMap.autoUpdate = shouldCast;
  }
  if (!shouldCast) return;

  if (sunLight.shadow.camera.right !== boundsRadius) {
    sunLight.shadow.camera.left = -boundsRadius;
    sunLight.shadow.camera.right = boundsRadius;
    sunLight.shadow.camera.top = boundsRadius;
    sunLight.shadow.camera.bottom = -boundsRadius;
    sunLight.shadow.camera.updateProjectionMatrix();
  }

  // Texel snapping eliminates shadow-edge crawling as the ship moves
  const texel = (boundsRadius * 2) / 2048;
  sunLight.target.position.set(
    Math.round(focusPos.x / texel) * texel,
    Math.round(focusPos.y / texel) * texel,
    Math.round(focusPos.z / texel) * texel
  );
  if (state.isNight) {
    _shadowOff.set(-220, 180, -200);
  } else {
    _shadowOff.copy(sunDir).multiplyScalar(520);
  }
  sunLight.position.copy(sunLight.target.position).add(_shadowOff);
}

/* ============================================================================
   FAST PROCEDURAL PBR TEXTURES (ANISOTROPIC + SOBEL NORMALS)
   ============================================================================ */
function generateNormalFromHeight(heightCanvas, strength = 2.2) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d');
  const dst = outCtx.createImageData(w, h);
  const d = dst.data;
  const wm1 = w - 1, hm1 = h - 1;

  for (let y = 0; y < h; y++) {
    const ym = y === 0 ? hm1 : y - 1;
    const yp = y === hm1 ? 0 : y + 1;
    for (let x = 0; x < w; x++) {
      const xm = x === 0 ? wm1 : x - 1;
      const xp = x === wm1 ? 0 : x + 1;

      const tl = src[(ym * w + xm) << 2];
      const t  = src[(ym * w + x)  << 2];
      const tr = src[(ym * w + xp) << 2];
      const l  = src[(y  * w + xm) << 2];
      const r  = src[(y  * w + xp) << 2];
      const bl = src[(yp * w + xm) << 2];
      const b  = src[(yp * w + x)  << 2];
      const br = src[(yp * w + xp) << 2];

      const dx = ((tr + (r << 1) + br) - (tl + (l << 1) + bl)) * (strength / 255);
      const dy = ((bl + (b << 1) + br) - (tl + (t << 1) + tr)) * (strength / 255);
      let nx = -dx, ny = -dy, nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen; ny *= invLen; nz *= invLen;

      const idx = (y * w + x) << 2;
      d[idx]     = (nx * 0.5 + 0.5) * 255;
      d[idx + 1] = (ny * 0.5 + 0.5) * 255;
      d[idx + 2] = (nz * 0.5 + 0.5) * 255;
      d[idx + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return sharpenTexture(tex);
}

function createHullTextureSet() {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  const hgtC = document.createElement('canvas');
  colC.width = rghC.width = hgtC.width = size;
  colC.height = rghC.height = hgtC.height = size;
  const cCtx = colC.getContext('2d');
  const rCtx = rghC.getContext('2d');
  const hCtx = hgtC.getContext('2d');

  cCtx.fillStyle = '#3b4450';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#787878';
    rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(409);
  for (let i = 0; i < 240; i++) {
    const x = rand() * size, y = rand() * size;
    const w = 24 + rand() * 90, h = 8 + rand() * 38;
    const s = Math.floor(46 + rand() * 26);
    cCtx.fillStyle = `rgba(${s}, ${s + 8}, ${s + 16}, 0.24)`;
    cCtx.fillRect(x, y, w, h);
    const rs = Math.floor(80 + rand() * 100);
    rCtx.fillStyle = `rgba(${rs}, ${rs}, ${rs}, 0.26)`;
    rCtx.fillRect(x, y, w, h);
  }

  const cols = 8, rows = 8;
  const pw = size / cols, ph = size / rows;
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const px = gx * pw, py = gy * ph;
      const tone = Math.floor(54 + rand() * 24);
      cCtx.fillStyle = `rgb(${tone}, ${tone + 7}, ${tone + 15})`;
      cCtx.fillRect(px + 1.5, py + 1.5, pw - 3, ph - 3);

      cCtx.strokeStyle = 'rgba(12, 16, 22, 0.88)';
      cCtx.lineWidth = 1.6;
      cCtx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);

      cCtx.strokeStyle = 'rgba(182, 200, 218, 0.28)';
      cCtx.lineWidth = 0.8;
      cCtx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);

      hCtx.strokeStyle = '#141414';
      hCtx.lineWidth = 2;
      hCtx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);

      rCtx.strokeStyle = '#ebebeb';
      rCtx.lineWidth = 2;
      rCtx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
      rCtx.strokeStyle = '#363636';
      rCtx.lineWidth = 1;
      rCtx.strokeRect(px + 2.2, py + 2.2, pw - 4.4, ph - 4.4);

      const o = 5.5;
      for (const [rx, ry] of [[px + o, py + o], [px + pw - o, py + o], [px + o, py + ph - o], [px + pw - o, py + ph - o]]) {
        cCtx.fillStyle = 'rgba(18, 22, 28, 0.72)';
        cCtx.beginPath(); cCtx.arc(rx, ry, 1.3, 0, Math.PI * 2); cCtx.fill();
        hCtx.fillStyle = '#cfcfcf';
        hCtx.beginPath(); hCtx.arc(rx, ry, 1.2, 0, Math.PI * 2); hCtx.fill();
      }
    }
  }

  // Re-entry scorch streaks
  for (let i = 0; i < 45; i++) {
    const sx = rand() * size, sy = rand() * size, len = 45 + rand() * 110;
    const g = cCtx.createLinearGradient(sx, sy, sx, sy + len);
    g.addColorStop(0, 'rgba(12, 10, 8, 0.45)');
    g.addColorStop(1, 'rgba(12, 10, 8, 0)');
    cCtx.fillStyle = g;
    cCtx.fillRect(sx, sy, 2 + rand() * 5, len);
  }

  // Hazard stripe + military stencil
  cCtx.fillStyle = 'rgba(224, 152, 36, 0.88)';
  cCtx.fillRect(0, size * 0.46, size, 7);
  cCtx.fillStyle = '#181e27';
  for (let x = 0; x < size; x += 16) {
    cCtx.beginPath();
    cCtx.moveTo(x, size * 0.46);
    cCtx.lineTo(x + 7, size * 0.46);
    cCtx.lineTo(x + 2, size * 0.46 + 7);
    cCtx.lineTo(x - 5, size * 0.46 + 7);
    cCtx.closePath();
    cCtx.fill();
  }
  cCtx.font = '700 17px monospace';
  cCtx.fillStyle = 'rgba(232, 240, 250, 0.86)';
  cCtx.fillText('VANGUARD-IX // UNSC-09', 24, size * 0.42);
  cCtx.font = '600 10px monospace';
  cCtx.fillStyle = 'rgba(246, 185, 76, 0.88)';
  cCtx.fillText('CAUTION: PLASMA ABLATION ZONE', 24, size * 0.52);

  const map = sharpenTexture(new THREE.CanvasTexture(colC));
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const roughnessMap = sharpenTexture(new THREE.CanvasTexture(rghC));
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  const normalMap = generateNormalFromHeight(hgtC, 2.5);
  return { map, roughnessMap, normalMap };
}

function createHeatShieldTextureSet() {
  const size = 256;
  const c = document.createElement('canvas');
  const h = document.createElement('canvas');
  c.width = h.width = size;
  c.height = h.height = size;
  const ctx = c.getContext('2d');
  const hctx = h.getContext('2d');
  ctx.fillStyle = '#15171c';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#202020';
  hctx.fillRect(0, 0, size, size);

  const rand = mulberry32(902);
  const r = 10, dx = r * 1.5, dy = r * Math.sqrt(3);
  for (let row = -1; row < size / dy + 2; row++) {
    for (let col = -1; col < size / dx + 2; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 ? dy / 2 : 0);
      const s = Math.floor(24 + rand() * 20);
      ctx.fillStyle = `rgb(${s + 4}, ${s + 2}, ${s})`;
      hctx.fillStyle = `rgb(${155 + Math.floor(rand() * 55)}, 180, 180)`;
      for (const [g, rad] of [[ctx, r - 1], [hctx, r - 1.1]]) {
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (Math.PI / 3) * i;
          const vx = cx + Math.cos(ang) * rad, vy = cy + Math.sin(ang) * rad;
          if (i === 0) g.moveTo(vx, vy); else g.lineTo(vx, vy);
        }
        g.closePath();
        g.fill();
      }
    }
  }
  const map = sharpenTexture(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 5);
  const normalMap = generateNormalFromHeight(h, 2.8);
  normalMap.repeat.set(3, 5);
  return { map, normalMap };
}

function createBuildingTextureSet() {
  const w = 256, h = 512;
  const colC = document.createElement('canvas');
  const emiC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  const hgtC = document.createElement('canvas');
  colC.width = emiC.width = rghC.width = hgtC.width = w;
  colC.height = emiC.height = rghC.height = hgtC.height = h;
  const cCtx = colC.getContext('2d');
  const eCtx = emiC.getContext('2d');
  const rCtx = rghC.getContext('2d');
  const hCtx = hgtC.getContext('2d');

  cCtx.fillStyle = '#1b222c';
  cCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, w, h);
  hCtx.fillStyle = '#d4d4d4';
  hCtx.fillRect(0, 0, w, h);

  const rand = mulberry32(1337);
  const cols = 10, rows = 32;
  const cw = w / cols, rh = h / rows;

  for (let row = 0; row < rows; row++) {
    const isMech = row % 11 === 0;
    const floorBias = rand();
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 2, y = row * rh + 2.5, ww = cw - 4, wh = rh - 5;
      if (isMech) {
        cCtx.fillStyle = '#11161d';
        cCtx.fillRect(x, y, ww, wh);
        rCtx.fillStyle = '#a8a8a8';
        rCtx.fillRect(x, y, ww, wh);
        continue;
      }
      rCtx.fillStyle = '#141414';
      rCtx.fillRect(x, y, ww, wh);
      hCtx.fillStyle = '#323232';
      hCtx.fillRect(x, y, ww, wh);
            const isLit = rand() < (floorBias > 0.55 ? 0.58 : 0.16);
      const grad = cCtx.createLinearGradient(x, y, x, y + wh);
      if (isLit) {
        const warm = rand() > 0.34;
        grad.addColorStop(0, warm ? '#ffe8bd' : '#cceeff');
        grad.addColorStop(0.55, warm ? '#8a5d2e' : '#2e5874');
        grad.addColorStop(1, '#121822');
        cCtx.fillStyle = grad;
        cCtx.fillRect(x, y, ww, wh);

        const eGrad = eCtx.createLinearGradient(x, y, x, y + wh);
        eGrad.addColorStop(0, warm ? 'rgba(255, 218, 152, 0.94)' : 'rgba(155, 224, 255, 0.88)');
        eGrad.addColorStop(0.65, warm ? 'rgba(175, 112, 52, 0.45)' : 'rgba(55, 128, 168, 0.4)');
        eGrad.addColorStop(1, 'rgba(0,0,0,0)');
        eCtx.fillStyle = eGrad;
        eCtx.fillRect(x, y, ww, wh);
      } else {
        grad.addColorStop(0, '#162436');
        grad.addColorStop(1, '#08101a');
        cCtx.fillStyle = grad;
        cCtx.fillRect(x, y, ww, wh);
      }
    }
  }

  const map = sharpenTexture(new THREE.CanvasTexture(colC));
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const emissiveMap = sharpenTexture(new THREE.CanvasTexture(emiC));
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = sharpenTexture(new THREE.CanvasTexture(rghC));
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  const normalMap = generateNormalFromHeight(hgtC, 1.9);
  return { map, emissiveMap, roughnessMap, normalMap };
}

function createLandingPadTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  const h = document.createElement('canvas');
  c.width = h.width = size;
  c.height = h.height = size;
  const ctx = c.getContext('2d');
  const hctx = h.getContext('2d');

  ctx.fillStyle = '#252a31';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);

  const rand = mulberry32(77);
  for (let i = 0; i < 2800; i++) {
    const x = rand() * size, y = rand() * size;
    const s = Math.floor(28 + rand() * 34);
    ctx.fillStyle = `rgba(${s}, ${s + 3}, ${s + 6}, 0.36)`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(12, 14, 18, 0.68)';
  ctx.lineWidth = 2;
  hctx.strokeStyle = '#242424';
  hctx.lineWidth = 2.5;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
    hctx.beginPath(); hctx.moveTo(i, 0); hctx.lineTo(i, size); hctx.stroke();
    hctx.beginPath(); hctx.moveTo(0, i); hctx.lineTo(size, i); hctx.stroke();
  }

  const burn = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, 175);
  burn.addColorStop(0, 'rgba(6, 7, 9, 0.82)');
  burn.addColorStop(0.55, 'rgba(12, 13, 16, 0.36)');
  burn.addColorStop(1, 'rgba(12, 13, 16, 0)');
  ctx.fillStyle = burn;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#e8b343';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 165, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(235, 242, 250, 0.78)';
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 11]);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 182, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(236, 242, 248, 0.76)';
  ctx.fillRect(size / 2 - 45, size / 2 - 60, 13, 120);
  ctx.fillRect(size / 2 + 32, size / 2 - 60, 13, 120);
  ctx.fillRect(size / 2 - 45, size / 2 - 7, 90, 14);

  ctx.font = '800 27px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b343';
  ctx.fillText('PAD LZ-09 // HEAVY VTOL', size / 2, 65);
  ctx.fillText('CLEAR BLAST PERIMETER', size / 2, size - 45);

  const map = sharpenTexture(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = generateNormalFromHeight(h, 1.8);
  return { map, normalMap };
}

function createSoftParticleTexture(coreAlpha = 0.85, falloffPower = 2.0) {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 2 - 1;
      const ny = (y / size) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const n = fbm2D(x * 0.1, y * 0.1, 3);
      let a = clamp(1 - r, 0, 1);
      a = Math.pow(a, falloffPower) * (0.68 + n * 0.48) * coreAlpha;
      const idx = (y * size + x) << 2;
      d[idx] = d[idx + 1] = d[idx + 2] = 255;
      d[idx + 3] = Math.round(clamp(a, 0, 1) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

const softCloudTex = createSoftParticleTexture(0.75, 1.75);
const softGlowTex = createSoftParticleTexture(1.0, 2.8);

/* ============================================================================
   ZERO-ALLOCATION SINGLE-DRAW-CALL GPU PARTICLE SYSTEM
   ============================================================================ */
class GPUParticlePool {
  constructor(maxCount, texture, blending) {
    this.maxCount = maxCount;
    this.positions = new Float32Array(maxCount * 3);
    this.colors = new Float32Array(maxCount * 3);
    this.sizes = new Float32Array(maxCount);
    this.alphas = new Float32Array(maxCount);

    this.vx = new Float32Array(maxCount);
    this.vy = new Float32Array(maxCount);
    this.vz = new Float32Array(maxCount);
    this.ages = new Float32Array(maxCount);
    this.lifes = new Float32Array(maxCount);
    this.drags = new Float32Array(maxCount);
    this.gravities = new Float32Array(maxCount);
    this.grows = new Float32Array(maxCount);
    this.baseAlphas = new Float32Array(maxCount);
    this.active = new Uint8Array(maxCount);
    this.cursor = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
        uScale: { value: 320.0 }
      },
      transparent: true,
      depthWrite: false,
      blending,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
                uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aAlpha > 0.005 ? clamp(aSize * (uScale / max(-mv.z, 1.0)), 1.0, 220.0) : 0.0;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * vAlpha;
          if (a <= 0.005) discard;
          gl_FragColor = vec4(vColor * tex.rgb, a);
        }
      `
    });

    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
  }

  spawn(x, y, z, vx, vy, vz, r, g, b, size, alpha, life, gravity = 0, drag = 0, grow = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxCount;
    const i3 = i * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
    this.colors[i3] = r;
    this.colors[i3 + 1] = g;
    this.colors[i3 + 2] = b;
    this.sizes[i] = size;
    this.alphas[i] = alpha;
    this.baseAlphas[i] = alpha;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.ages[i] = 0;
    this.lifes[i] = life;
    this.gravities[i] = gravity;
    this.drags[i] = drag;
    this.grows[i] = grow;
    this.active[i] = 1;
  }

  update(dt) {
    let dirty = false;
    for (let i = 0; i < this.maxCount; i++) {
      if (!this.active[i]) continue;
      dirty = true;
      this.ages[i] += dt;
      const t = this.ages[i] / this.lifes[i];
      if (t >= 1) {
        this.active[i] = 0;
        this.alphas[i] = 0;
        continue;
      }
      const dragMul = Math.max(0, 1 - this.drags[i] * dt);
      this.vx[i] *= dragMul;
      this.vy[i] = (this.vy[i] - this.gravities[i] * dt) * dragMul;
      this.vz[i] *= dragMul;

      const i3 = i * 3;
      this.positions[i3]     += this.vx[i] * dt;
      this.positions[i3 + 1] += this.vy[i] * dt;
      this.positions[i3 + 2] += this.vz[i] * dt;

      this.sizes[i] += this.grows[i] * dt;
      this.alphas[i] = this.baseAlphas[i] * (1 - t);
    }
    if (dirty) {
      const g = this.points.geometry;
      g.attributes.position.needsUpdate = true;
      g.attributes.aColor.needsUpdate = true;
      g.attributes.aSize.needsUpdate = true;
      g.attributes.aAlpha.needsUpdate = true;
    }
  }
}

const additiveParticles = new GPUParticlePool(450, softGlowTex, THREE.AdditiveBlending);
const smokeParticles = new GPUParticlePool(450, softCloudTex, THREE.NormalBlending);
scene.add(additiveParticles.points, smokeParticles.points);

/* ============================================================================
   ACT 01: RELIEF-SHADED EARTH, NIGHT LIGHTS, CLOUD SHADOWS & RAYLEIGH HALO
   ============================================================================ */
const orbitGroup = new THREE.Group();
scene.add(orbitGroup);

function createEarthMaps() {
  const w = 768, h = 384;
  const albC = document.createElement('canvas');
  const mskC = document.createElement('canvas'); // R: ocean, G: city lights, B: elevation
  const cldC = document.createElement('canvas');
  albC.width = mskC.width = cldC.width = w;
  albC.height = mskC.height = cldC.height = h;
  const aCtx = albC.getContext('2d');
  const mCtx = mskC.getContext('2d');
  const cCtx = cldC.getContext('2d');
  const aImg = aCtx.createImageData(w, h);
  const mImg = mCtx.createImageData(w, h);
  const cImg = cCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = Math.abs(v - 0.5) * 2;
    const sz = (v - 0.5) * 4.4;
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * Math.PI * 2;
      const sx = Math.cos(lon) * 2.15 + 3.4;
      const sy = Math.sin(lon) * 2.15 + 1.8;

      const cont = fbm2D(sx + sz * 0.45, sy + sz * 0.85, 5);
      const detail = fbm2D(sx * 3.8 + 11, sy * 3.8 + sz * 3.1, 3);
      const elev = cont * 0.78 + detail * 0.22;

      const idx = (y * w + x) << 2;
      let r, g, b, oceanMask = 0, cityLight = 0;

      if (lat > 0.84 + (detail - 0.5) * 0.08) {
        r = 228; g = 236; b = 244;
      } else if (elev < 0.515) {
        oceanMask = 255;
        const depth = smoothstep(0.32, 0.515, elev);
        r = lerp(5, 16, depth);
        g = lerp(20, 62, depth);
        b = lerp(54, 112, depth);
      } else {
        const hNorm = clamp((elev - 0.515) / 0.35, 0, 1);
        const arid = fbm2D(sx * 1.9 + 21, sy * 1.9 + sz * 1.6, 3);
        if (hNorm > 0.66) {
          const st = (hNorm - 0.66) * 3;
          r = lerp(112, 222, st);
          g = lerp(106, 224, st);
          b = lerp(98, 232, st);
        } else if (arid > 0.56 && lat < 0.55) {
          r = lerp(146, 192, detail);
          g = lerp(116, 150, detail);
          b = lerp(74, 96, detail);
        } else {
          r = lerp(26, 70, detail);
          g = lerp(64, 98, detail);
          b = lerp(32, 48, detail);
        }

        const coastal = 1.0 - smoothstep(0.515, 0.57, elev);
        const cluster = fbm2D(sx * 9.5, sy * 9.5 + sz * 8.5, 2);
        if (coastal > 0.35 && cluster > 0.62 && lat < 0.72) {
          cityLight = Math.min(255, Math.floor((cluster - 0.62) * 950 * coastal));
        }
      }

      aImg.data[idx] = r; aImg.data[idx + 1] = g; aImg.data[idx + 2] = b; aImg.data[idx + 3] = 255;
      mImg.data[idx] = oceanMask; mImg.data[idx + 1] = cityLight;
      mImg.data[idx + 2] = Math.floor(clamp(elev, 0, 1) * 255); mImg.data[idx + 3] = 255;

      const swirl = fbm2D(sx * 1.6 + Math.sin(sz * 2.5) * 0.4, sy * 1.6 + sz * 2.2, 4);
      const cAlpha = smoothstep(0.49, 0.74, swirl);
      cImg.data[idx] = 248; cImg.data[idx + 1] = 250; cImg.data[idx + 2] = 255;
      cImg.data[idx + 3] = Math.floor(cAlpha * 238);
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  mCtx.putImageData(mImg, 0, 0);
  cCtx.putImageData(cImg, 0, 0);

  const albedo = sharpenTexture(new THREE.CanvasTexture(albC));
  albedo.colorSpace = THREE.SRGBColorSpace;
  const mask = new THREE.CanvasTexture(mskC);
  const clouds = sharpenTexture(new THREE.CanvasTexture(cldC));
    clouds.colorSpace = THREE.SRGBColorSpace;
  return { albedo, mask, clouds };
}

const earthMaps = createEarthMaps();
const EARTH_RADIUS = 135;
const earthSunDir = new THREE.Vector3(0.76, 0.34, 0.55).normalize();

const earthMat = new THREE.ShaderMaterial({
  uniforms: {
    uAlbedo: { value: earthMaps.albedo },
    uMask: { value: earthMaps.mask },
    uClouds: { value: earthMaps.clouds },
    uSunDir: { value: earthSunDir },
    uCloudOffset: { value: 0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D uAlbedo;
    uniform sampler2D uMask;
    uniform sampler2D uClouds;
    uniform vec3 uSunDir;
    uniform float uCloudOffset;
    varying vec2 vUv;
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;

    void main() {
      vec3 N = normalize(vWorldNormal);
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(cameraPosition - vWorldPos);

      vec3 albedo = texture2D(uAlbedo, vUv).rgb;
      vec3 mask = texture2D(uMask, vUv).rgb;
      float oceanMask = mask.r;
      float cityLight = mask.g;

      // Mountain relief gradient from elevation channel (mask.b)
      float hL = texture2D(uMask, vUv - vec2(0.0018, 0.0)).b;
      float hR = texture2D(uMask, vUv + vec2(0.0018, 0.0)).b;
      float hD = texture2D(uMask, vUv - vec2(0.0, 0.0036)).b;
      float hU = texture2D(uMask, vUv + vec2(0.0, 0.0036)).b;
      float relief = clamp(1.0 + ((hR - hL) + (hU - hD)) * 2.6 * (1.0 - oceanMask), 0.72, 1.32);

      vec2 cldUv = vec2(fract(vUv.x + uCloudOffset), vUv.y);
      float cloudShadow = texture2D(uClouds, cldUv + vec2(-0.0025, 0.0015)).a;

      float NdotL = dot(N, L);
      float dayFactor = smoothstep(-0.14, 0.18, NdotL);
      float diffuse = max(NdotL, 0.0) * relief * (1.0 - cloudShadow * 0.45);

      float terminator = exp(-pow(NdotL * 6.0, 2.0));
      vec3 termTint = vec3(1.25, 0.46, 0.14) * terminator * 0.38;

      vec3 H = normalize(L + V);
      float spec = pow(max(dot(N, H), 0.0), 84.0) * oceanMask * max(NdotL, 0.0) * (1.0 - cloudShadow * 0.85);

      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.1);
      vec3 atmoScatter = vec3(0.22, 0.56, 1.05) * fresnel * smoothstep(-0.25, 0.45, NdotL) * 1.05;

      float nightFactor = 1.0 - smoothstep(-0.18, 0.08, NdotL);
      vec3 lights = vec3(1.2, 0.82, 0.36) * cityLight * nightFactor * 2.5;

      vec3 dayCol = albedo * (diffuse * 1.42 + 0.03) + termTint + vec3(1.15, 0.96, 0.82) * spec * 1.35;
      vec3 nightCol = albedo * 0.014 + lights;
      gl_FragColor = vec4(mix(nightCol, dayCol, dayFactor) + atmoScatter, 1.0);
    }
  `
});

const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS, 72, 48), earthMat);
earthMesh.position.set(0, -148, -40);
orbitGroup.add(earthMesh);

const earthCloudMesh = new THREE.Mesh(
  new THREE.SphereGeometry(EARTH_RADIUS + 1.35, 56, 40),
  new THREE.MeshStandardMaterial({
    map: earthMaps.clouds,
    transparent: true,
    opacity: 0.92,
    roughness: 0.95,
    depthWrite: false
  })
);
earthCloudMesh.position.copy(earthMesh.position);
orbitGroup.add(earthCloudMesh);

const atmoShell = new THREE.Mesh(
  new THREE.SphereGeometry(EARTH_RADIUS + 7.2, 56, 40),
  new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: earthSunDir } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float rim = pow(clamp(0.69 - dot(N, V), 0.0, 1.0), 3.3);
        float sunSide = smoothstep(-0.35, 0.6, dot(N, normalize(uSunDir)));
        vec3 col = mix(vec3(0.18, 0.48, 1.05), vec3(0.62, 0.86, 1.15), rim);
        gl_FragColor = vec4(col * rim * (0.25 + sunSide * 1.55), rim * sunSide);
      }
    `
  })
);
atmoShell.position.copy(earthMesh.position);
orbitGroup.add(atmoShell);

function createStarfield() {
  const count = 3000;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const rand = mulberry32(2026);
  const palette = [
    new THREE.Color(0xcad8ff),
    new THREE.Color(0xffffff),
    new THREE.Color(0xfff1d6),
    new THREE.Color(0xffd2a1),
    new THREE.Color(0x9bb8ff)
  ];
  for (let i = 0; i < count; i++) {
    const r = 1200 + rand() * 3200;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const c = palette[Math.floor(rand() * palette.length)];
    const bright = 0.45 + Math.pow(rand(), 2.2) * 0.95;
    col[i * 3] = c.r * bright;
    col[i * 3 + 1] = c.g * bright;
    col[i * 3 + 2] = c.b * bright;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Points(
    geo,
    new THREE.PointsMaterial({ size: 2.5, vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false })
  );
}
orbitGroup.add(createStarfield());

const orbitCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-145, 42, -70),
  new THREE.Vector3(-95, 40, -42),
  new THREE.Vector3(-45, 34, -18),
  new THREE.Vector3(5, 22, 8),
  new THREE.Vector3(38, -4, 16)
]);

// Re-entry begins at the exact end of the orbital path.
const reentryStart = orbitCurve.getPoint(1);

const earthCenter = earthMesh.position.clone();

const reentryDirection = reentryStart
  .clone()
  .sub(earthCenter)
  .normalize();

const reentryEnd = earthCenter
  .clone()
  .addScaledVector(reentryDirection, EARTH_RADIUS + 18);

const orbitalTangent = orbitCurve.getTangent(1).normalize();

const reentryCurve = new THREE.CatmullRomCurve3([
  reentryStart,
  reentryStart.clone().addScaledVector(orbitalTangent, 18),
  reentryStart.clone().lerp(reentryEnd, 0.68),
  reentryEnd
], false, 'catmullrom', 0.35);

const flightDirection = new THREE.Vector3();
const flightLookTarget = new THREE.Vector3();
const flightUp = new THREE.Vector3(0, 1, 0);
const flightQuaternion = new THREE.Quaternion();

function orientShipAlongCurve(curve, t, bank = 0) {
  const tangent = curve.getTangent(
    clamp(t, 0, 1),
    flightDirection
  ).normalize();

  // Reverse direction so the ship's nose faces forward.
  flightLookTarget
    .copy(shipRoot.position)
    .sub(tangent);

  shipRoot.up.copy(flightUp);
  shipRoot.lookAt(flightLookTarget);

  if (bank !== 0) {
    flightQuaternion.setFromAxisAngle(
      tangent,
      bank
    );

    shipRoot.quaternion.premultiply(flightQuaternion);
  }
}

// Display both connected paths as one trajectory.
const trajectoryPoints = [
  ...orbitCurve.getPoints(80),
  ...reentryCurve.getPoints(40).slice(1)
];

const trajLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints(trajectoryPoints),
  new THREE.LineDashedMaterial({
    color: 0x6ce5ff,
    dashSize: 2.8,
    gapSize: 1.6,
    transparent: true,
    opacity: 0.72
  })
);
/* ============================================================================
   ACT 02–04: VANGUARD IX, LANDING ZONE & ABYSSAL SUBMERSIBLE
   ============================================================================ */

// The orbital path uses a dashed material, so its distances must be computed.
trajLine.computeLineDistances();
orbitGroup.add(trajLine);

// Main scene groups
const worldGroup = new THREE.Group();
const shipRoot = new THREE.Group();
const subRoot = new THREE.Group();
const landingGroup = new THREE.Group();
const cityGroup = new THREE.Group();

scene.add(worldGroup, shipRoot, subRoot, landingGroup, cityGroup);

// Reusable materials
const MAT = {
  hull: new THREE.MeshStandardMaterial({
    color: 0x8995a3,
    metalness: 0.78,
    roughness: 0.34
  }),
  darkHull: new THREE.MeshStandardMaterial({
    color: 0x202a36,
    metalness: 0.72,
    roughness: 0.48
  }),
  black: new THREE.MeshStandardMaterial({
    color: 0x080d13,
    metalness: 0.45,
    roughness: 0.52
  }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0x173d58,
    metalness: 0.42,
    roughness: 0.12,
    transmission: 0.18,
    transparent: true,
    opacity: 0.92,
    clearcoat: 1
  }),
  orange: new THREE.MeshStandardMaterial({
    color: 0xd58b32,
    metalness: 0.62,
    roughness: 0.38
  }),
  emissiveBlue: new THREE.MeshStandardMaterial({
    color: 0x70dfff,
    emissive: 0x168bc9,
    emissiveIntensity: 2.2,
    metalness: 0.25,
    roughness: 0.24
  }),
  emissiveRed: new THREE.MeshStandardMaterial({
    color: 0xff453b,
    emissive: 0xc51d16,
    emissiveIntensity: 2.0
  }),
  concrete: new THREE.MeshStandardMaterial({
    color: 0x555c63,
    roughness: 0.94,
    metalness: 0.04
  })
};

const hullTextures = createHullTextureSet();
const shieldTextures = createHeatShieldTextureSet();
const buildingTextures = createBuildingTextureSet();
const padTextures = createLandingPadTexture();

MAT.hull.map = hullTextures.map;
MAT.hull.roughnessMap = hullTextures.roughnessMap;
MAT.hull.normalMap = hullTextures.normalMap;

const heatShieldMat = new THREE.MeshStandardMaterial({
  map: shieldTextures.map,
  normalMap: shieldTextures.normalMap,
  color: 0xaaa9a5,
  metalness: 0.12,
  roughness: 0.94,
  side: THREE.DoubleSide
});

const buildingMat = new THREE.MeshStandardMaterial({
  map: buildingTextures.map,
  emissiveMap: buildingTextures.emissiveMap,
  emissive: 0xffffff,
  emissiveIntensity: 1.15,
  roughnessMap: buildingTextures.roughnessMap,
  roughness: 0.8,
  metalness: 0.16
});

// Geometry helpers
function addMesh(parent, geometry, material, position, rotation, scale) {
  const mesh = new THREE.Mesh(geometry, material);

  if (position) mesh.position.set(position.x, position.y, position.z);
  if (rotation) mesh.rotation.set(rotation.x, rotation.y, rotation.z);
  if (scale) mesh.scale.set(scale.x, scale.y, scale.z);

  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addBox(parent, material, position, scale, rotation) {
  return addMesh(
    parent,
    new THREE.BoxGeometry(1, 1, 1),
    material,
    position,
    rotation,
    scale
  );
}

function addCylinder(parent, material, position, radiusTop, radiusBottom, height, segments = 20) {
  return addMesh(
    parent,
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments),
    material,
    position
  );
}

function addPointLight(parent, color, intensity, distance, position) {
  const light = new THREE.PointLight(color, intensity, distance);
  light.position.set(position.x, position.y, position.z);
  parent.add(light);
  return light;
}

/* ============================================================================
   VANGUARD IX DROPSHIP
   Local forward direction: negative Z
   ============================================================================ */

const shipVisual = new THREE.Group();
shipRoot.add(shipVisual);

const shipBody = addMesh(
  shipVisual,
  new THREE.CapsuleGeometry(3.25, 13.5, 8, 16),
  MAT.hull,
  { x: 0, y: 0, z: 0 },
  { x: Math.PI / 2, y: 0, z: 0 },
  { x: 1, y: 1, z: 1 }
);

// Forward nose cone
addMesh(
  shipVisual,
  new THREE.ConeGeometry(3.15, 8.2, 16),
  MAT.hull,
  { x: 0, y: 0, z: -11.1 },
  { x: -Math.PI / 2, y: 0, z: 0 }
);

// Lower thermal shield
const thermalShield = addMesh(
  shipVisual,
  new THREE.CylinderGeometry(3.15, 3.55, 15.8, 20, 1, false),
  heatShieldMat,
  { x: 0, y: -2.65, z: 0 },
  { x: Math.PI / 2, y: 0, z: 0 }
);

// Cockpit glazing
const cockpit = addMesh(
  shipVisual,
  new THREE.SphereGeometry(2.25, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
  MAT.glass,
  { x: 0, y: 2.1, z: -7.1 },
  { x: -Math.PI / 2, y: 0, z: 0 },
  { x: 1.15, y: 1.1, z: 1.55 }
);

// Cockpit framing
for (const side of [-1, 1]) {
  addBox(
    shipVisual,
    MAT.darkHull,
    { x: side * 1.55, y: 2.1, z: -7.0 },
    { x: 0.16, y: 2.0, z: 3.1 },
    { x: 0, y: side * -0.13, z: side * 0.08 }
  );
}

// Wing assemblies
const wingGroups = [];

for (const side of [-1, 1]) {
  const wing = new THREE.Group();
  wing.position.set(side * 3.1, 0.1, 1.4);
  shipVisual.add(wing);
  wingGroups.push(wing);

  addMesh(
    wing,
    new THREE.BoxGeometry(8.6, 0.55, 5.2),
    MAT.hull,
    { x: side * 2.8, y: 0, z: 0 },
    { x: 0, y: 0, z: side * -0.09 }
  );

  addMesh(
    wing,
    new THREE.BoxGeometry(2.3, 0.34, 3.2),
    MAT.darkHull,
    { x: side * 6.1, y: 0.1, z: 0.3 },
    { x: 0, y: 0, z: side * -0.17 }
  );

  // Wing warning lights
  const navLight = addMesh(
    wing,
    new THREE.SphereGeometry(0.22, 10, 8),
    side < 0 ? MAT.emissiveRed : MAT.emissiveBlue,
    { x: side * 7.15, y: 0.18, z: 0.15 }
  );
  navLight.scale.set(1, 0.6, 1);
}

// Engine pods and exhausts
const engineGlowMaterials = [];

for (const side of [-1, 1]) {
  const pod = new THREE.Group();
  pod.position.set(side * 4.1, -0.4, 5.5);
  shipVisual.add(pod);

  addMesh(
    pod,
    new THREE.CylinderGeometry(1.25, 1.55, 5.6, 16),
    MAT.darkHull,
    { x: 0, y: 0, z: 0 },
    { x: Math.PI / 2, y: 0, z: 0 }
  );

  addMesh(
    pod,
    new THREE.CylinderGeometry(0.92, 1.1, 0.65, 16),
    MAT.black,
    { x: 0, y: 0, z: 3.0 },
    { x: Math.PI / 2, y: 0, z: 0 }
  );

  const exhaustMat = new THREE.MeshBasicMaterial({
    color: 0x65cfff,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  const exhaust = addMesh(
    pod,
    new THREE.ConeGeometry(0.95, 7.2, 16),
    exhaustMat,
    { x: 0, y: 0, z: 6.6 },
    { x: Math.PI / 2, y: 0, z: 0 }
  );

  engineGlowMaterials.push(exhaustMat);
  exhaust.userData.engineGlow = true;

  addPointLight(
    pod,
    0x49baff,
    18,
    22,
    { x: 0, y: 0, z: 5.1 }
  );
}

// Rear stabilizers
for (const side of [-1, 1]) {
  addMesh(
    shipVisual,
    new THREE.BoxGeometry(0.55, 4.1, 3.6),
    MAT.darkHull,
    { x: side * 2.7, y: 1.0, z: 7.3 },
    { x: 0, y: side * 0.1, z: side * -0.18 }
  );
}

// Landing gear assemblies
const gearGroups = [];

for (const side of [-1, 1]) {
  for (const z of [-4.5, 4.7]) {
    const gear = new THREE.Group();
    gear.position.set(side * 2.15, -2.2, z);
    shipVisual.add(gear);
    gearGroups.push(gear);

    addCylinder(
      gear,
      MAT.darkHull,
      { x: 0, y: -1.3, z: 0 },
      0.19,
      0.25,
      2.5,
      12
    );

    addCylinder(
      gear,
      MAT.black,
      { x: 0, y: -2.55, z: 0 },
      0.56,
      0.56,
      0.48,
      16
    );

    addBox(
      gear,
      MAT.orange,
      { x: 0, y: -2.84, z: 0 },
      { x: 0.8, y: 0.08, z: 0.72 }
    );
  }
}

// Cargo ramp: pivoted so it can lower
const rampPivot = new THREE.Group();
rampPivot.position.set(0, -1.2, 8.1);
shipVisual.add(rampPivot);

addBox(
  rampPivot,
  MAT.darkHull,
  { x: 0, y: -0.05, z: 2.2 },
  { x: 5.3, y: 0.34, z: 4.5 }
);

for (let i = -2; i <= 2; i++) {
  addBox(
    rampPivot,
    MAT.orange,
    { x: i * 0.9, y: 0.14, z: 2.2 },
    { x: 0.06, y: 0.025, z: 3.7 }
  );
}

// Exterior lights
const shipLights = new THREE.Group();
shipVisual.add(shipLights);

for (const side of [-1, 1]) {
  const lamp = addMesh(
    shipLights,
    new THREE.SphereGeometry(0.16, 10, 8),
    MAT.emissiveBlue,
    { x: side * 2.85, y: 1.1, z: -3.8 }
  );
  lamp.scale.set(1.4, 0.7, 0.7);
}

// Optional GLB replacement/addition
if (CUSTOM_MODELS.dropship) {
  const loader = new GLTFLoader();
  loader.load(
    CUSTOM_MODELS.dropship,
    (gltf) => {
      const model = gltf.scene;
      model.scale.setScalar(1);
      model.position.set(0, 0, 0);
      shipVisual.add(model);
    },
    undefined,
    (error) => console.warn('Dropship GLB could not be loaded:', error)
  );
}

/* ============================================================================
   LANDING FACILITY AND CITY
   ============================================================================ */

const padMat = new THREE.MeshStandardMaterial({
  map: padTextures.map,
  normalMap: padTextures.normalMap,
  roughness: 0.94,
  metalness: 0.08
});

const landingPad = addMesh(
  landingGroup,
  new THREE.CylinderGeometry(48, 50, 2.4, 64),
  padMat,
  { x: 0, y: -1.2, z: 0 }
);

const padOuterRing = addMesh(
  landingGroup,
  new THREE.TorusGeometry(48.5, 0.32, 8, 100),
  new THREE.MeshStandardMaterial({
    color: 0xf0b34e,
    emissive: 0x5d3510,
    emissiveIntensity: 0.6,
    metalness: 0.5,
    roughness: 0.55
  }),
  { x: 0, y: 0.12, z: 0 }
);
padOuterRing.rotation.x = Math.PI / 2;

// Ground plane
addMesh(
  landingGroup,
  new THREE.PlaneGeometry(1800, 1800),
  new THREE.MeshStandardMaterial({
    color: 0x242b32,
    roughness: 1
  }),
  { x: 0, y: -2.55, z: 0 },
  { x: -Math.PI / 2, y: 0, z: 0 }
);

// Pad perimeter lights
for (let i = 0; i < 48; i++) {
  const a = (i / 48) * Math.PI * 2;
  const x = Math.cos(a) * 45.5;
  const z = Math.sin(a) * 45.5;

  const light = addMesh(
    landingGroup,
    new THREE.SphereGeometry(0.36, 8, 6),
    MAT.emissiveBlue,
    { x, y: 0.35, z }
  );

  light.scale.set(1, 0.45, 1);

  if (i % 4 === 0) {
    addPointLight(
      landingGroup,
      0x3caeff,
      2.2,
      12,
      { x, y: 0.6, z }
    );
  }
}

// City blocks around the landing facility
const cityRand = mulberry32(7109);

for (let i = 0; i < 95; i++) {
  const angle = cityRand() * Math.PI * 2;
  const radius = 110 + cityRand() * 510;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;

  const width = 9 + cityRand() * 22;
  const depth = 9 + cityRand() * 22;
  const height = 14 + Math.pow(cityRand(), 1.7) * 105;

  const building = addMesh(
    cityGroup,
    new THREE.BoxGeometry(width, height, depth),
    buildingMat,
    { x, y: height / 2 - 2.5, z }
  );

  building.rotation.y = cityRand() * Math.PI;
}

// Industrial structures near the pad
for (let side of [-1, 1]) {
  const tower = addBox(
    landingGroup,
    MAT.darkHull,
    { x: side * 62, y: 12, z: -12 },
    { x: 8, y: 25, z: 8 }
  );

  addBox(
    landingGroup,
    MAT.orange,
    { x: side * 62, y: 25, z: -12 },
    { x: 10, y: 1.2, z: 10 }
  );

  addPointLight(
    landingGroup,
    0xffa33d,
    8,
    30,
    { x: side * 62, y: 26, z: -12 }
  );
}

/* ============================================================================
   ABYSSAL SUBMERSIBLE
   ============================================================================ */

const subVisual = new THREE.Group();
subRoot.add(subVisual);

addMesh(
  subVisual,
  new THREE.CapsuleGeometry(2.3, 8.2, 8, 20),
  MAT.darkHull,
  { x: 0, y: 0, z: 0 },
  { x: Math.PI / 2, y: 0, z: 0 }
);

// Forward pressure dome
addMesh(
  subVisual,
  new THREE.SphereGeometry(2.15, 20, 14, 0, Math.PI * 2, 0, Math.PI),
  MAT.glass,
  { x: 0, y: 0, z: -5.2 },
  { x: Math.PI / 2, y: 0, z: 0 }
);

// Protective nose cage
for (let i = 0; i < 8; i++) {
  const a = (i / 8) * Math.PI * 2;
  addMesh(
    subVisual,
    new THREE.BoxGeometry(0.13, 0.13, 3.0),
    MAT.hull,
    { x: Math.cos(a) * 2.05, y: Math.sin(a) * 2.05, z: -4.8 },
    { x: 0, y: 0, z: a }
  );
}

// Side thrusters
const subThrusters = [];

for (const side of [-1, 1]) {
  const thruster = new THREE.Group();
  thruster.position.set(side * 2.1, -0.35, 1.5);
  subVisual.add(thruster);
  subThrusters.push(thruster);

  addMesh(
    thruster,
    new THREE.CylinderGeometry(0.72, 0.85, 2.7, 14),
    MAT.hull,
    { x: 0, y: 0, z: 0 },
    { x: Math.PI / 2, y: 0, z: 0 }
  );

  addMesh(
    thruster,
    new THREE.CylinderGeometry(0.45, 0.58, 0.4, 14),
    MAT.emissiveBlue,
    { x: 0, y: 0, z: 1.45 },
    { x: Math.PI / 2, y: 0, z: 0 }
  );
}

// Tail fins
for (const side of [-1, 1]) {
  addMesh(
    subVisual,
    new THREE.BoxGeometry(0.35, 3.2, 2.4),
    MAT.hull,
    { x: side * 1.6, y: 0, z: 4.2 },
    { x: 0, y: 0, z: side * 0.18 }
  );
}

// Submersible searchlights
const subLights = new THREE.Group();
subVisual.add(subLights);

for (const side of [-1, 1]) {
  const lamp = addPointLight(
    subLights,
    0x70dfff,
    22,
    95,
    { x: side * 1.15, y: -0.6, z: -5.1 }
  );

  const beam = addMesh(
    subLights,
    new THREE.ConeGeometry(7.5, 42, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x3a9dca,
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      side: THREE.DoubleSide
    }),
    { x: side * 1.15, y: -3.8, z: -24 },
    { x: Math.PI / 2, y: 0, z: 0 }
  );

  beam.userData.searchBeam = true;
}

if (CUSTOM_MODELS.submersible) {
  const loader = new GLTFLoader();
  loader.load(
    CUSTOM_MODELS.submersible,
    (gltf) => subVisual.add(gltf.scene),
    undefined,
    (error) => console.warn('Submersible GLB could not be loaded:', error)
  );
}

/* ============================================================================
   UNDERWATER ENVIRONMENT
   ============================================================================ */

const deepSeaGroup = new THREE.Group();
scene.add(deepSeaGroup);

const deepSeaFloor = addMesh(
  deepSeaGroup,
  new THREE.PlaneGeometry(1500, 1500),
  new THREE.MeshStandardMaterial({
    color: 0x101d28,
    roughness: 1,
    metalness: 0
  }),
  { x: 0, y: -90, z: 0 },
  { x: -Math.PI / 2, y: 0, z: 0 }
);

// Distant underwater rock formations
const rockRand = mulberry32(824);
const rockMaterial = new THREE.MeshStandardMaterial({
  color: 0x263944,
  roughness: 1,
  flatShading: true
});

for (let i = 0; i < 85; i++) {
  const angle = rockRand() * Math.PI * 2;
  const radius = 55 + rockRand() * 470;
  const h = 5 + rockRand() * 35;

  const rock = addMesh(
    deepSeaGroup,
    new THREE.DodecahedronGeometry(1, 1),
    rockMaterial,
    {
      x: Math.cos(angle) * radius,
      y: -89 + h * 0.35,
      z: Math.sin(angle) * radius
    },
    {
      x: rockRand() * 0.4,
      y: rockRand() * Math.PI,
      z: rockRand() * 0.4
    },
    {
      x: 5 + rockRand() * 18,
      y: h,
      z: 5 + rockRand() * 18
    }
  );
}

// Marine particles: slow suspended sediment
const marineParticles = new GPUParticlePool(
  320,
  softCloudTex,
  THREE.NormalBlending
);
deepSeaGroup.add(marineParticles.points);

for (let i = 0; i < 320; i++) {
  const x = (rockRand() - 0.5) * 500;
  const y = -80 + rockRand() * 150;
  const z = (rockRand() - 0.5) * 500;

  marineParticles.spawn(
    x, y, z,
    (rockRand() - 0.5) * 0.35,
    0.05 + rockRand() * 0.12,
    (rockRand() - 0.5) * 0.35,
    0.36, 0.58, 0.72,
    2.5 + rockRand() * 3.5,
    0.25 + rockRand() * 0.25,
    25 + rockRand() * 35,
    0,
    0.015,
    0
  );
}

/* ============================================================================
   MISSION TIMELINE AND PHASE DEFINITIONS
   ============================================================================ */

const MISSION_PHASES = [
  {
    name: 'ORBITAL INSERTION',
    start: 0,
    end: 210,
    title: 'ORBITAL INSERTION',
    meta: 'VANGUARD IX // LOW EARTH ORBIT',
    description: 'The vehicle approaches the upper atmosphere from orbital altitude.'
  },
  {
    name: 'ATMOSPHERIC RE-ENTRY',
    start: 210,
    end: 430,
    title: 'ATMOSPHERIC RE-ENTRY',
    meta: 'THERMAL PROTECTION // PLASMA ENVELOPE',
    description: 'The heat shield faces the atmosphere as the vehicle descends.'
  },
  {
    name: 'VTOL LANDING',
    start: 430,
    end: 620,
    title: 'VTOL LANDING',
    meta: 'LANDING ZONE LZ-09 // VERTICAL APPROACH',
    description: 'The dropship stabilizes above the landing pad and lowers its landing gear.'
  },
  {
    name: 'ABYSSAL DESCENT',
    start: 620,
    end: 810,
    title: 'ABYSSAL DESCENT',
    meta: 'ABYSSAL EXPLORATION // DEEP OCEAN',
    description: 'The submersible descends through the dark water column.'
  },
  {
    name: 'DEEP OCEAN SURVEY',
    start: 810,
    end: 1000,
    title: 'DEEP OCEAN SURVEY',
    meta: 'SONAR ACTIVE // PRESSURE HULL NOMINAL',
    description: 'The submersible surveys the seabed using its forward searchlights.'
  }
];

function getMissionPhase(progress) {
  return MISSION_PHASES.find(
    (phase) => progress >= phase.start && progress < phase.end
  ) || MISSION_PHASES[MISSION_PHASES.length - 1];
}

function phaseLocal(progress, phase) {
  return clamp(
    (progress - phase.start) / (phase.end - phase.start),
    0,
    1
  );
}

function setGroupVisibility(group, visible) {
  if (group.visible !== visible) group.visible = visible;
}

/* ============================================================================
   CAMERA CHOREOGRAPHY
   ============================================================================ */

const cameraTarget = new THREE.Vector3();
const desiredCameraPosition = new THREE.Vector3();
const desiredLookAt = new THREE.Vector3();

const cameraPresets = {
  orbit: {
    position: new THREE.Vector3(34, 28, 72),
    target: new THREE.Vector3(0, 0, 0),
    fov: 42
  },
  reentry: {
    position: new THREE.Vector3(20, 12, 38),
    target: new THREE.Vector3(0, 0, 0),
    fov: 48
  },
  landing: {
    position: new THREE.Vector3(48, 24, 54),
    target: new THREE.Vector3(0, 0, 0),
    fov: 42
  },
  underwater: {
    position: new THREE.Vector3(24, 9, 34),
    target: new THREE.Vector3(0, 0, 0),
    fov: 50
  }
};

function setCameraPreset(preset, focus, dt, blend = 2.4) {
  desiredCameraPosition.copy(preset.position).add(focus);
  desiredCameraPosition.sub(focus);
  desiredCameraPosition.applyAxisAngle(
    new THREE.Vector3(0, 1, 0),
    state.targetYaw
  );
  desiredCameraPosition.y += state.targetPitch * 20;
  desiredCameraPosition.add(focus);
  desiredLookAt.copy(preset.target).add(focus);

  const alpha = 1 - Math.exp(-blend * dt);
  camera.position.lerp(desiredCameraPosition, alpha);
  cameraTarget.lerp(desiredLookAt, alpha);

  camera.lookAt(cameraTarget);

  const fovAlpha = 1 - Math.exp(-2.2 * dt);
  camera.fov = lerp(camera.fov, preset.fov, fovAlpha);
  camera.updateProjectionMatrix();
}

/* ============================================================================
   ATMOSPHERIC EFFECTS AND PARTICLE EMISSION
   ============================================================================ */

const reentryGlow = new THREE.PointLight(0xff5a21, 0, 100);
shipRoot.add(reentryGlow);
reentryGlow.position.set(0, -4, -4);

const landingDust = new THREE.Group();
worldGroup.add(landingDust);

const reentryParticlePosition = new THREE.Vector3();
const reentryParticleVelocity = new THREE.Vector3();

function emitReentryParticles(dt, intensity) {
  if (intensity <= 0.01) return;

  const count = Math.floor(18 * intensity * dt * 60);

  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 6.5;
    const y = -2.4 - Math.random() * 1.8;
    const z = -3 + Math.random() * 9;

    reentryParticlePosition.set(x, y, z);
    shipRoot.localToWorld(reentryParticlePosition);

    reentryParticleVelocity.set(
      (Math.random() - 0.5) * 9,
      -2 - Math.random() * 8,
      8 + Math.random() * 16
    );

    reentryParticleVelocity.applyQuaternion(shipRoot.quaternion);

    additiveParticles.spawn(
      reentryParticlePosition.x,
      reentryParticlePosition.y,
      reentryParticlePosition.z,
      reentryParticleVelocity.x,
      reentryParticleVelocity.y,
      reentryParticleVelocity.z,
      1.0,
      0.32 + Math.random() * 0.25,
      0.08,
      5 + Math.random() * 10,
      0.85,
      0.35 + Math.random() * 0.65,
      0,
      1.2,
      3
    );
  }
}

function emitLandingDust(dt, intensity) {
  if (intensity <= 0.01) return;

  const count = Math.floor(12 * intensity * dt * 60);

  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const radius = 5 + Math.random() * 7;

    smokeParticles.spawn(
      Math.cos(a) * radius,
      -1.5 + Math.random() * 0.8,
      Math.sin(a) * radius,
      Math.cos(a) * (2 + Math.random() * 5),
      1.0 + Math.random() * 2.4,
      Math.sin(a) * (2 + Math.random() * 5),
      0.56, 0.55, 0.52,
      8 + Math.random() * 13,
      0.24,
      1.4 + Math.random() * 1.4,
      0,
      1.5,
      8
    );
  }
}

/* ============================================================================
   TELEMETRY AND INTERFACE
   ============================================================================ */

function setText(element, value) {
  if (element) element.textContent = value;
}

function updateTelemetry(progress, phase, local, dt) {
  const isOrbit = progress < 210;
  const isReentry = progress >= 210 && progress < 430;
  const isLanding = progress >= 430 && progress < 620;
  const isUnderwater = progress >= 620;

  const altitude = isOrbit
    ? lerp(408, 115, progress / 210)
    : isReentry
      ? lerp(115, 0.8, local)
      : isLanding
        ? lerp(0.8, 0, local)
        : lerp(0, -3800, (progress - 620) / 380);

  const velocity = isOrbit
    ? lerp(7.72, 7.35, progress / 210)
    : isReentry
      ? lerp(7.35, 0.08, local)
      : isLanding
        ? lerp(0.08, 0, local)
        : lerp(0.4, 2.2, (progress - 620) / 380);

  const temperature = isReentry
    ? lerp(320, 1650, Math.sin(local * Math.PI) * 0.85)
    : isOrbit
      ? 320
      : isUnderwater
        ? lerp(4, 2, (progress - 620) / 380)
        : 24;

  const depthMeters = isUnderwater
    ? lerp(0, 3800, clamp((progress - 620) / 380, 0, 1))
    : 0;

  setText(phaseLabel, phase.name);
  setText(
    altValue,
    isUnderwater
      ? `${depthMeters.toFixed(0)} m`
      : `${Math.max(0, altitude).toFixed(1)} km`
  );
  setText(
    velValue,
    `${velocity.toFixed(2)} ${isUnderwater ? 'm/s' : 'km/s'}`
  );
  setText(tempValue, `${Math.round(temperature)} °C`);
  setText(lensValue, isUnderwater ? 'DEEP SCAN' : isReentry ? 'THERMAL' : 'OPTICAL');

  if (progressSlider && !state.isDragging) {
    progressSlider.value = String(Math.round(progress));
  }

  phaseBtns.forEach((button) => {
    const key = Number(button.dataset.p);

    const nextKey = phaseBtns.find(
      (other) => Number(other.dataset.p) > key
    );

    const end = nextKey
      ? Number(nextKey.dataset.p)
      : 1001;

    button.classList.toggle(
      'active',
      Number.isFinite(key) &&
      progress >= key &&
      progress < end
    );
  });
}

/* ============================================================================
   SATELLITE MAP OVERLAY
   ============================================================================ */

function drawSatelliteMap(progress) {
  if (!satCanvas || !satCtx) return;

  const width = satCanvas.width;
  const height = satCanvas.height;

  satCtx.clearRect(0, 0, width, height);
  satCtx.fillStyle = '#07131e';
  satCtx.fillRect(0, 0, width, height);

  // Subtle map grid
  satCtx.strokeStyle = 'rgba(91, 170, 205, 0.16)';
  satCtx.lineWidth = 1;

  for (let x = 0; x < width; x += 32) {
    satCtx.beginPath();
    satCtx.moveTo(x, 0);
    satCtx.lineTo(x, height);
    satCtx.stroke();
  }

  for (let y = 0; y < height; y += 32) {
    satCtx.beginPath();
    satCtx.moveTo(0, y);
    satCtx.lineTo(width, y);
    satCtx.stroke();
  }

  // Simplified orbital track
  satCtx.beginPath();
  satCtx.strokeStyle = '#51d6ff';
  satCtx.lineWidth = 2;
  satCtx.setLineDash([7, 5]);

  satCtx.ellipse(
    width * 0.5,
    height * 0.5,
    width * 0.39,
    height * 0.22,
    -0.3,
    0,
    Math.PI * 2
  );
  satCtx.stroke();
  satCtx.setLineDash([]);

  const angle = (progress / 1000) * Math.PI * 2;
  const px = width * 0.5 + Math.cos(angle) * width * 0.39;
  const py = height * 0.5 + Math.sin(angle) * height * 0.22;

  satCtx.beginPath();
  satCtx.fillStyle = '#ffbd59';
  satCtx.arc(px, py, 5, 0, Math.PI * 2);
  satCtx.fill();

  satCtx.beginPath();
  satCtx.strokeStyle = 'rgba(255, 189, 89, 0.4)';
  satCtx.arc(px, py, 11, 0, Math.PI * 2);
  satCtx.stroke();

  setText(
    satCoordsEl,
    `LAT ${(Math.sin(angle) * 68).toFixed(2)}°  /  LON ${(Math.cos(angle) * 180).toFixed(2)}°`
  );

  setText(
    satModeEl,
    progress < 620 ? 'ORBITAL TRACKING' : 'SUBMERSIBLE TRACKING'
  );

  const isUnderwater = progress >= 620;
  const altitude = progress < 210
    ? lerp(408, 115, progress / 210)
    : progress < 430
      ? lerp(115, 0.8, clamp((progress - 210) / 220, 0, 1))
      : lerp(0.8, 0, clamp((progress - 430) / 190, 0, 1));
  const depthMeters = lerp(0, 3800, clamp((progress - 620) / 380, 0, 1));

  setText(
    satScaleEl,
    isUnderwater
      ? `DEPTH: ${depthMeters.toFixed(0)} M`
      : `ALT: ${altitude.toFixed(1)} KM`
  );
}

/* ============================================================================
   MAIN MISSION UPDATE
   ============================================================================ */

const clock = new THREE.Clock();
let elapsedTime = 0;
let lastFrameTime = performance.now();
let cinematicShake = 0;
let previousPhaseName = '';

function updateMission(dt) {
  elapsedTime += dt;

  if (state.autoPlay && !state.isDragging) {
    state.targetProgress = Math.min(1000, state.targetProgress + dt * 7.0);
  }

  state.progress = lerp(
    state.progress,
    state.targetProgress,
    1 - Math.exp(-5.0 * dt)
  );

  const p = state.progress;
  const phase = getMissionPhase(p);
  const local = phaseLocal(p, phase);

  if (phase.name !== previousPhaseName) {
    previousPhaseName = phase.name;

    if (infoCard) infoCard.classList.add('visible');
    setText(infoTitle, phase.title);
    setText(infoMeta, phase.meta);
    setText(infoDesc, phase.description);
  }

  const orbit = p < 210;
  const reentry = p >= 210 && p < 430;
  const landing = p >= 430 && p < 620;
  const underwater = p >= 620;

  setGroupVisibility(orbitGroup, orbit || reentry);
  setGroupVisibility(worldGroup, landing);
  setGroupVisibility(landingGroup, landing);
  setGroupVisibility(cityGroup, landing);
  setGroupVisibility(shipRoot, !underwater);
  setGroupVisibility(subRoot, underwater);
  setGroupVisibility(deepSeaGroup, underwater);

  // Sky and environmental transitions
  if (orbit || reentry || landing) {
    sky.visible = true;
    scene.fog.density = lerp(
      scene.fog.density,
      reentry ? 0.0008 : 0.00008,
      1 - Math.exp(-dt * 1.5)
    );

  } else {
    sky.visible = false;
    scene.fog.color.setHex(0x061522);
    scene.fog.density = lerp(
      scene.fog.density,
      0.008,
      1 - Math.exp(-dt * 1.2)
    );
  }

  // Earth rotation and cloud drift
  earthMesh.rotation.y += dt * 0.006;
  earthCloudMesh.rotation.y += dt * 0.008;
  earthMat.uniforms.uCloudOffset.value = (elapsedTime * 0.0008) % 1;

  // Ship position and orientation
  if (orbit) {
    const t = clamp(p / 210, 0, 1);
    orbitCurve.getPoint(t, shipRoot.position);

    orientShipAlongCurve(
      orbitCurve,
      t,
      Math.sin(elapsedTime * 0.3) * 0.015
    );

    setCameraPreset(cameraPresets.orbit, shipRoot.position, dt);
    cinematicShake = 0;
  }

  if (reentry) {
    const t = local;

    // Follow a continuous path from orbit into the atmosphere.
    reentryCurve.getPoint(t, shipRoot.position);

    orientShipAlongCurve(
      reentryCurve,
      t,
      lerp(-0.025, 0.12, t)
    );

    reentryGlow.intensity = 5 + Math.sin(t * Math.PI) * 45;
    emitReentryParticles(dt, Math.sin(t * Math.PI));

    setCameraPreset(cameraPresets.reentry, shipRoot.position, dt);
    cinematicShake = Math.sin(t * Math.PI) * 0.16;
  } else {
    reentryGlow.intensity = lerp(reentryGlow.intensity, 0, dt * 3);
  }

  if (landing) {
    const t = local;
    const landingHeight = lerp(52, 3.2, smoothstep(0, 0.82, t));

    shipRoot.position.set(
      Math.sin(t * Math.PI * 2) * 2.0,
      landingHeight,
      lerp(8, 0, t)
    );

    shipRoot.rotation.set(
      lerp(-0.12, 0, smoothstep(0.1, 0.8, t)),
      lerp(0.45, 0, t),
      Math.sin(t * Math.PI * 2) * 0.025 * (1 - t)
    );

    // Engine thrust reduces during the final approach
    const thrust = 1 - smoothstep(0.62, 0.98, t);
    engineGlowMaterials.forEach((material) => {
      material.opacity = state.insBurner
        ? 0.2 + thrust * 0.78
        : 0.08;
    });

    // Gear deployment
    const gearDeployment = smoothstep(0.24, 0.46, t);
    gearGroups.forEach((gear) => {
      gear.rotation.x = gearDeployment * 0.08;
    });

    // Ramp lowers after touchdown
    if (!state.rampManualOverride) {
      rampPivot.rotation.x =
        smoothstep(0.84, 0.98, t) * -0.75;
    }

    const dustStrength =
      smoothstep(0.38, 0.68, t) *
      (1 - smoothstep(0.8, 0.98, t));

    emitLandingDust(dt, dustStrength);

    setCameraPreset(cameraPresets.landing, shipRoot.position, dt);
    cinematicShake = dustStrength * 0.045;
  }

  if (underwater) {
    const t = clamp((p - 620) / 380, 0, 1);

    subRoot.position.set(
      Math.sin(elapsedTime * 0.18) * 4,
      lerp(28, -58, smoothstep(0, 1, t)),
      lerp(30, -18, t)
    );

    subRoot.rotation.set(
      Math.sin(elapsedTime * 0.2) * 0.025,
      Math.sin(elapsedTime * 0.13) * 0.12,
      Math.sin(elapsedTime * 0.17) * 0.02
    );

    deepSeaGroup.rotation.y = Math.sin(elapsedTime * 0.025) * 0.02;

    subThrusters.forEach((thruster, i) => {
      thruster.rotation.x = Math.sin(elapsedTime * 8 + i) * 0.15;
    });

    setCameraPreset(cameraPresets.underwater, subRoot.position, dt);

    marineParticles.update(dt);
    cinematicShake = 0;
  }

  // Small, damped camera shake
  if (cinematicShake > 0.001 && state.cinemaFx) {
    camera.position.x += (Math.random() - 0.5) * cinematicShake;
    camera.position.y += (Math.random() - 0.5) * cinematicShake;
  }

  // Shared particle pools
  additiveParticles.update(dt);
  smokeParticles.update(dt);

  // Dynamic shadows follow the active vehicle
  if (orbit || reentry || landing) {
    updateDynamicShadows(shipRoot.position, landing ? 75 : 95, landing);
  } else {
    updateDynamicShadows(subRoot.position, 70, false);
  }

  // Post-processing uniforms
  cinemaPass.uniforms.uTime.value = elapsedTime;
  cinemaPass.uniforms.uEnabled.value = state.cinemaFx ? 1 : 0;
  cinemaPass.uniforms.uUnderwater.value = underwater ? 1 : 0;
  cinemaPass.uniforms.uSpeedBoost.value = reentry ? 1 : 0;

  bloomPass.enabled =
    QUALITY_MODES[state.qualityIdx].bloom &&
    (state.cinemaFx || reentry || landing);

  updateTelemetry(p, phase, local, dt);
  drawSatelliteMap(p);
}

/* ============================================================================
   USER CONTROLS
   ============================================================================ */

// Playback
if (btnAuto) {
  btnAuto.addEventListener('click', () => {
    state.autoPlay = !state.autoPlay;
    btnAuto.classList.toggle('active', state.autoPlay);
    setText(btnAuto, state.autoPlay ? 'AUTO: ON' : 'AUTO: OFF');
  });
}

// Audio control is deliberately a UI state until an audio track is supplied.
if (btnAudio) {
  btnAudio.addEventListener('click', () => {
    state.audioOn = !state.audioOn;
    btnAudio.classList.toggle('active', state.audioOn);
    setText(btnAudio, state.audioOn ? 'AUDIO: ON' : 'AUDIO: OFF');
  });
}

// Particle / flare visibility
if (btnFlares) {
  btnFlares.addEventListener('click', () => {
    const enabled = !additiveParticles.points.visible;
    additiveParticles.points.visible = enabled;
    smokeParticles.points.visible = enabled;
    btnFlares.classList.toggle('active', enabled);
  });
}

if (btnInspect) {
  btnInspect.addEventListener('click', () => {
    state.inspectMode = !state.inspectMode;
    if (inspectorPanel) {
      inspectorPanel.classList.toggle('visible', state.inspectMode);
    }
    btnInspect.classList.toggle('active', state.inspectMode);
  });
}

if (btnTime) {
  btnTime.addEventListener('click', () => {
    state.isNight = !state.isNight;
    applySkyLighting(state.isNight);
    btnTime.classList.toggle('active', state.isNight);
    setText(btnTime, state.isNight ? 'NIGHT' : 'DAY');
  });
}

if (btnQuality) {
  btnQuality.addEventListener('click', () => {
    state.qualityIdx = (state.qualityIdx + 1) % QUALITY_MODES.length;
    const quality = QUALITY_MODES[state.qualityIdx];

    renderer.shadowMap.enabled = quality.shadows;
    renderer.shadowMap.autoUpdate = quality.shadows;
    bloomPass.enabled = quality.bloom;

    const maxDpr = Math.min(
      window.devicePixelRatio || 1,
      quality.maxDpr
    );

    currentDPR = Math.max(
      quality.minDpr,
      Math.min(currentDPR, maxDpr)
    );

    renderer.setPixelRatio(currentDPR);
    composer.setPixelRatio(currentDPR);
    composer.setSize(window.innerWidth, window.innerHeight);

    setText(btnQuality, quality.name);
    btnQuality.classList.add('active');
    perfMonitor.cooldown = 60;
  });
}

if (btnCinema) {
  btnCinema.addEventListener('click', () => {
    state.cinemaFx = !state.cinemaFx;
    cinemaPass.uniforms.uEnabled.value = state.cinemaFx ? 1 : 0;
    btnCinema.classList.toggle('active', state.cinemaFx);
    setText(btnCinema, state.cinemaFx ? 'CINEMA: ON' : 'CINEMA: OFF');
  });
}

// Inspector switches
function bindToggle(element, stateKey, callback) {
  if (!element) return;

  element.addEventListener('change', () => {
    state[stateKey] = Boolean(element.checked);
    if (callback) callback(state[stateKey]);
  });
}

bindToggle(togVtol, 'insVtol', (enabled) => {
  wingGroups.forEach((wing) => {
    wing.rotation.z = enabled ? 0.12 : 0;
  });
});

bindToggle(togGear, 'insGear', (enabled) => {
  gearGroups.forEach((gear) => {
    gear.visible = enabled;
  });
});

bindToggle(togRamp, 'insRamp', (enabled) => {
  state.rampManualOverride = true;
  rampPivot.rotation.x = enabled ? -0.75 : 0;
});

bindToggle(togLights, 'insLights', (enabled) => {
  shipLights.visible = enabled;
});

bindToggle(togBurner, 'insBurner', (enabled) => {
  engineGlowMaterials.forEach((material) => {
    material.opacity = enabled ? 0.9 : 0.08;
  });
});

bindToggle(togShield, 'insShield', (enabled) => {
  thermalShield.visible = enabled;
});

if (btnInspectFlares) {
  btnInspectFlares.addEventListener('click', () => {
    const enabled = !additiveParticles.points.visible;
    additiveParticles.points.visible = enabled;
    smokeParticles.points.visible = enabled;
  });
}

// Timeline slider
if (progressSlider) {
  progressSlider.min = '0';
  progressSlider.max = '1000';
  progressSlider.step = '1';

  progressSlider.addEventListener('pointerdown', () => {
    state.isDragging = true;
    state.autoPlay = false;
  });

  progressSlider.addEventListener('input', () => {
    state.targetProgress = clamp(Number(progressSlider.value), 0, 1000);
  });

  const releaseSlider = () => {
    state.isDragging = false;
  };

  progressSlider.addEventListener('pointerup', releaseSlider);
  progressSlider.addEventListener('pointercancel', releaseSlider);
  window.addEventListener('pointerup', releaseSlider);
}

// Phase navigation buttons
phaseBtns.forEach((button) => {
  button.addEventListener('click', () => {
    const target = Number(button.dataset.p);

    if (Number.isFinite(target)) {
      state.autoPlay = false;
      state.targetProgress = clamp(target, 0, 1000);
    }
  });
});

/* ============================================================================
   ORBIT CAMERA POINTER CONTROL
   ============================================================================ */

canvas.addEventListener('pointerdown', (event) => {
  state.isDragging = true;
  state.dragMoved = false;
  state.lastPointerX = event.clientX;
  state.lastPointerY = event.clientY;
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener('pointermove', (event) => {
  if (!state.isDragging) return;

  const dx = event.clientX - state.lastPointerX;
  const dy = event.clientY - state.lastPointerY;

  if (Math.abs(dx) + Math.abs(dy) > 2) state.dragMoved = true;

  state.targetYaw += dx * 0.003;
  state.targetPitch = clamp(
    state.targetPitch + dy * 0.0025,
    -0.8,
    0.8
  );

  state.lastPointerX = event.clientX;
  state.lastPointerY = event.clientY;
});

canvas.addEventListener('pointerup', () => {
  state.isDragging = false;
});

canvas.addEventListener('pointercancel', () => {
  state.isDragging = false;
});

// Wheel zoom
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  camera.fov = clamp(camera.fov + event.deltaY * 0.018, 24, 68);
  camera.updateProjectionMatrix();
}, { passive: false });

/* ============================================================================
   RESPONSIVE RESIZE
   ============================================================================ */

function handleResize() {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);

  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  renderer.setSize(width, height);
  composer.setSize(width, height);

  bloomPass.setSize(
    Math.floor(width * QUALITY_MODES[state.qualityIdx].bloomScale),
    Math.floor(height * QUALITY_MODES[state.qualityIdx].bloomScale)
  );

  if (satCanvas) {
    const rect = satCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    satCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
    satCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
  }
}

window.addEventListener('resize', handleResize);

/* ============================================================================
   INITIAL SCENE STATE
   ============================================================================ */

applySkyLighting(false);

worldGroup.visible = false;
landingGroup.visible = false;
cityGroup.visible = false;
subRoot.visible = false;
deepSeaGroup.visible = false;

shipRoot.visible = true;
orbitGroup.visible = true;

shipRoot.position.copy(orbitCurve.getPoint(0));
camera.position.set(34, 28, 72);
camera.lookAt(0, 0, 0);

if (btnAuto) {
  btnAuto.classList.toggle('active', state.autoPlay);
}

if (progressSlider) {
  progressSlider.value = '0';
}

/* ============================================================================
   MAIN ANIMATION LOOP
   ============================================================================ */

function animate() {
  requestAnimationFrame(animate);

  const now = performance.now();
  const dtMs = Math.min(now - lastFrameTime, 50);
  lastFrameTime = now;

  const dt = Math.min(dtMs / 1000, 0.05);

  updateMission(dt);

  // Direct rendering is cheaper when post-processing is unnecessary.
  if (!state.cinemaFx && !bloomPass.enabled) {
    renderer.render(scene, camera);
  } else {
    composer.render();
  }

  perfMonitor.update(dtMs);
}

animate();
