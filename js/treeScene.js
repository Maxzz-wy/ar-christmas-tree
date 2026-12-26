/**
 * Cinema-grade Three.js 3D Particle Christmas Tree & Fist Energy Orb engine.
 *
 * Visual layers (all morph smoothly together between Fist Orb [morph=0] and Tree [morph=1]):
 *  1. Tiered pine foliage (~4,600 custom GLSL shaded needle particles — solid evergreen presence over bright AR backgrounds)
 *  2. Glossy 3D spherical baubles (~220 analytic-normal lit ornaments in ruby red, gold, champagne)
 *  3. Double-helix glowing golden spiral ribbon (~1,100 particles with ascending energy pulse)
 *  4. Twinkling multicolored fairy lights (~340 cross-sparkle particles)
 *  5. 3D 5-pointed star topper (~300 dense glowing star particles)
 *  6. Fist energy core & cascading hand embers (~380 particles)
 *  7. Dynamic 3D burst stardust & hand-motion wake particles (~480 pooled particles)
 */

export const THEMES = [
  {
    id: "classic",
    name: "经典翠绿流金",
    foliageDeep: [0.04, 0.22, 0.11],
    foliageMid: [0.09, 0.48, 0.22],
    foliageTip: [0.34, 0.82, 0.48],
    foliageFrost: [0.85, 0.98, 0.91],
    ornamentA: [0.95, 0.13, 0.22], // Ruby red
    ornamentB: [1.0, 0.78, 0.28],  // Warm gold
    ornamentC: [1.0, 0.93, 0.78],  // Champagne pearl
    garlandCore: [1.0, 0.97, 0.85],
    garlandMid: [1.0, 0.78, 0.30],
    garlandOuter: [1.0, 0.52, 0.12],
    starColor: [1.0, 0.95, 0.74],
    flareRgb: [255, 214, 118],
    bokehRgbs: [
      [255, 215, 130],
      [255, 168, 92],
      [255, 245, 215],
      [140, 238, 185],
    ],
  },
  {
    id: "frost",
    name: "冰雪星蓝银霜",
    foliageDeep: [0.05, 0.18, 0.32],
    foliageMid: [0.14, 0.45, 0.68],
    foliageTip: [0.52, 0.84, 1.0],
    foliageFrost: [0.94, 0.98, 1.0],
    ornamentA: [0.42, 0.82, 1.0],
    ornamentB: [0.95, 0.97, 1.0],
    ornamentC: [0.68, 0.58, 1.0],
    garlandCore: [0.96, 0.99, 1.0],
    garlandMid: [0.58, 0.86, 1.0],
    garlandOuter: [0.32, 0.58, 1.0],
    starColor: [0.92, 0.97, 1.0],
    flareRgb: [170, 224, 255],
    bokehRgbs: [
      [170, 224, 255],
      [235, 246, 255],
      [182, 168, 255],
      [255, 232, 185],
    ],
  },
  {
    id: "rose",
    name: "玫瑰香槟星梦",
    foliageDeep: [0.28, 0.08, 0.17],
    foliageMid: [0.66, 0.24, 0.40],
    foliageTip: [0.98, 0.64, 0.76],
    foliageFrost: [1.0, 0.93, 0.96],
    ornamentA: [1.0, 0.82, 0.52],
    ornamentB: [1.0, 0.44, 0.62],
    ornamentC: [1.0, 0.95, 0.92],
    garlandCore: [1.0, 0.96, 0.90],
    garlandMid: [1.0, 0.75, 0.62],
    garlandOuter: [0.98, 0.46, 0.58],
    starColor: [1.0, 0.92, 0.84],
    flareRgb: [255, 198, 182],
    bokehRgbs: [
      [255, 186, 206],
      [255, 218, 168],
      [255, 244, 240],
      [244, 152, 196],
    ],
  },
];

// Deterministic PRNG for clean, repeatable particle placement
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

function randomSpherePoint(rand, radiusMin, radiusMax) {
  const u = rand();
  const v = rand();
  const theta = u * Math.PI * 2;
  const phi = Math.acos(2 * v - 1);
  const r = radiusMin + Math.cbrt(rand()) * (radiusMax - radiusMin);
  return [
    r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  ];
}

// Compute lush tiered pine radius at normalized height h in [0..1] and angle theta
function pineRadiusAt(h, theta) {
  const baseRadius = 0.76 * Math.pow(1.0 - h, 0.86);
  const tiers = 6.5;
  const tierPhase = (h * tiers) % 1.0;
  // Sawtooth-like pine bough skirt: wide near bottom of each tier, tucked near top
  const tierFlare = 0.78 + 0.30 * Math.pow(1.0 - tierPhase, 0.72);
  // Subtle organic branch lobes around circumference
  const lobeCount = Math.max(5, Math.round(9 - h * 4));
  const lobeWave = 0.90 + 0.14 * Math.cos(theta * lobeCount + Math.floor(h * tiers) * 1.15);
  return Math.max(0.015, baseRadius * tierFlare * lobeWave);
}

const COMMON_MORPH_GLSL = /* glsl */ `
  vec3 computeMorphPos(vec3 orbPos, vec3 treePos, float morph, float delay, float swirlDir, float time) {
    float localM = clamp((morph - delay * 0.34) / (1.0 - delay * 0.34), 0.0, 1.0);
    // Smooth elastic ease-out when blooming
    float ease = localM * localM * (3.0 - 2.0 * localM);
    float burstArc = sin(ease * 3.14159265);

    vec3 pos = mix(orbPos, treePos, ease);

    // Helical vortex swirl while morphing between orb and tree
    float spinAngle = burstArc * (2.6 + delay * 1.8) * swirlDir;
    float cs = cos(spinAngle);
    float sn = sin(spinAngle);
    pos.xz = mat2(cs, -sn, sn, cs) * pos.xz;

    // Slight radial puff during transition for dramatic magic bloom
    pos.xz *= (1.0 + burstArc * 0.24);
    pos.y += burstArc * 0.14 * (0.4 + delay);

    // Living energy pulse when condensed as fist orb
    float orbActivity = (1.0 - ease);
    float orbAngle = time * (2.4 + delay * 2.2) * swirlDir;
    float ocs = cos(orbAngle * orbActivity);
    float osn = sin(orbAngle * orbActivity);
    pos.xz = mat2(ocs, -osn, osn, ocs) * pos.xz;
    pos += normalize(orbPos + vec3(0.0001)) * (sin(time * 5.2 + delay * 12.0) * 0.018 * orbActivity);

    return pos;
  }
`;

export class ChristmasTreeScene {
  constructor(THREE, canvas) {
    this.THREE = THREE;
    this.canvas = canvas;
    this.isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    this.themeIndex = 0;

    // Renderer with transparent background over live camera video
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: !this.isMobile,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true, // Needed for clean AR photo snapshot
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 2 : 2));

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 40);
    this.camera.position.set(0, 0, 5.2);

    // Root AR rig anchored to user's palm / fist
    this.rig = new THREE.Group();
    this.scene.add(this.rig);

    // Rotating tree subgroup (rotates gently around Y)
    this.treeGroup = new THREE.Group();
    this.rig.add(this.treeGroup);

    // Shared uniforms updated every frame
    this.sharedUniforms = {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uScaleFactor: { value: 1.0 },
    };

    // iOS Safari & Android Chrome safe additive blending over transparent canvas:
    // RGB adds linearly for bright glow, while Alpha composes via Porter-Duff source-over
    // so premultiplied RGB never violates Safari CoreAnimation invariants.
    this.safeAdditiveBlend = {
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    };

    // Theme color uniforms
    this.themeUniforms = {
      uFoliageDeep: { value: new THREE.Color() },
      uFoliageMid: { value: new THREE.Color() },
      uFoliageTip: { value: new THREE.Color() },
      uFoliageFrost: { value: new THREE.Color() },
      uOrnamentA: { value: new THREE.Color() },
      uOrnamentB: { value: new THREE.Color() },
      uOrnamentC: { value: new THREE.Color() },
      uGarlandCore: { value: new THREE.Color() },
      uGarlandMid: { value: new THREE.Color() },
      uGarlandOuter: { value: new THREE.Color() },
      uStarColor: { value: new THREE.Color() },
    };

    this._applyThemeUniforms(THEMES[0]);

    // Build all particle layers
    this._buildFoliage();
    this._buildOrnaments();
    this._buildGarland();
    this._buildFairyLights();
    this._buildStarTopper();
    this._buildCoreEmbers();
    this._buildBurstField();

    // Animation state
    this.morph = 0;          // 0 = Fist Orb, 1 = Open Palm Christmas Tree
    this.targetMorph = 0;
    this.visibility = 0;     // 0 = hidden, 1 = fully visible
    this.targetVisibility = 0;
    this.spinVelocity = 0.32;
    this.rigX = 0;
    this.rigY = -0.5;
    this.rigScale = 1.0;
    this.rigRoll = 0;

    // Reusable projection vectors
    this._tmpVec = new THREE.Vector3();
    this._tmpStar = new THREE.Vector3();
    this._tmpOrb = new THREE.Vector3();
    this._tmpMid = new THREE.Vector3();

    this.resize(window.innerWidth, window.innerHeight);
  }

  _applyThemeUniforms(theme) {
    this.themeUniforms.uFoliageDeep.value.setRGB(...theme.foliageDeep);
    this.themeUniforms.uFoliageMid.value.setRGB(...theme.foliageMid);
    this.themeUniforms.uFoliageTip.value.setRGB(...theme.foliageTip);
    this.themeUniforms.uFoliageFrost.value.setRGB(...theme.foliageFrost);
    this.themeUniforms.uOrnamentA.value.setRGB(...theme.ornamentA);
    this.themeUniforms.uOrnamentB.value.setRGB(...theme.ornamentB);
    this.themeUniforms.uOrnamentC.value.setRGB(...theme.ornamentC);
    this.themeUniforms.uGarlandCore.value.setRGB(...theme.garlandCore);
    this.themeUniforms.uGarlandMid.value.setRGB(...theme.garlandMid);
    this.themeUniforms.uGarlandOuter.value.setRGB(...theme.garlandOuter);
    this.themeUniforms.uStarColor.value.setRGB(...theme.starColor);
  }

  cycleTheme() {
    this.themeIndex = (this.themeIndex + 1) % THEMES.length;
    const theme = THEMES[this.themeIndex];
    this._applyThemeUniforms(theme);
    return theme;
  }

  getCurrentTheme() {
    return THEMES[this.themeIndex];
  }

  resize(width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 2 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.sharedUniforms.uPixelRatio.value = dpr * Math.max(0.75, Math.min(1.45, height / 780));
    this.viewW = width;
    this.viewH = height;
  }

  /**
   * Unproject screen normalized coordinates [0..1] onto world Z=0 plane.
   */
  screenToWorld(sx, sy) {
    const ndcX = sx * 2 - 1;
    const ndcY = -(sy * 2 - 1);
    const vFov = (this.camera.fov * Math.PI) / 180;
    const halfH = Math.tan(vFov * 0.5) * this.camera.position.z;
    const halfW = halfH * this.camera.aspect;
    return {
      x: ndcX * halfW,
      y: ndcY * halfH,
    };
  }

  _buildFoliage() {
    const THREE = this.THREE;
    const count = this.isMobile ? 4200 : 5600;
    const rand = mulberry32(20261225);

    const treePos = new Float32Array(count * 3);
    const orbPos = new Float32Array(count * 3);
    const radialMix = new Float32Array(count); // 0 = dark inner core, 1 = bright outer tip
    const size = new Float32Array(count);
    const delay = new Float32Array(count);
    const seed = new Float32Array(count);

    const treeHeight = 1.92;

    for (let i = 0; i < count; i++) {
      // Weighted toward fuller lower/mid boughs
      const h = 1.0 - Math.pow(rand(), 0.74);
      const theta = rand() * Math.PI * 2;
      const maxR = pineRadiusAt(h, theta);

      // 35% inner dark volume for solid 3D presence over bright camera video, 65% outer bough needles
      const isCore = rand() < 0.34;
      const rFrac = isCore ? Math.pow(rand(), 0.65) * 0.68 : 0.62 + Math.pow(rand(), 0.55) * 0.42;
      const r = maxR * rFrac;

      // Natural slight pine bough droop on outer tips
      const droop = -0.055 * rFrac * (1.0 - h * 0.65);
      const y = Math.max(0.02, h * treeHeight + droop + (rand() - 0.5) * 0.04);

      treePos[i * 3] = Math.cos(theta) * r;
      treePos[i * 3 + 1] = y;
      treePos[i * 3 + 2] = Math.sin(theta) * r;

      const [ox, oy, oz] = randomSpherePoint(rand, 0.02, 0.16);
      orbPos[i * 3] = ox;
      orbPos[i * 3 + 1] = oy;
      orbPos[i * 3 + 2] = oz;

      radialMix[i] = Math.min(1.0, Math.max(0.0, rFrac * 0.85 + h * 0.22));
      size[i] = isCore ? 26 + rand() * 20 : 14 + rand() * 17;
      delay[i] = h * 0.78 + rand() * 0.18;
      seed[i] = rand();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute("aOrbPos", new THREE.BufferAttribute(orbPos, 3));
    geo.setAttribute("aRadialMix", new THREE.BufferAttribute(radialMix, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.sharedUniforms,
        ...this.themeUniforms,
      },
      vertexShader: /* glsl */ `
        attribute vec3 aOrbPos;
        attribute float aRadialMix;
        attribute float aSize;
        attribute float aDelay;
        attribute float aSeed;

        uniform float uTime;
        uniform float uMorph;
        uniform float uPixelRatio;
        uniform float uScaleFactor;

        varying float vRadialMix;
        varying float vMorph;
        varying float vSeed;
        varying float vLight;

        ${COMMON_MORPH_GLSL}

        void main() {
          float swirlDir = aSeed > 0.5 ? 1.0 : -1.0;
          vec3 pos = computeMorphPos(aOrbPos, position, uMorph, aDelay, swirlDir, uTime);

          // Gentle organic pine breeze when open
          float sway = sin(uTime * 1.8 + position.y * 3.2 + aSeed * 6.28) * 0.012 * uMorph * aRadialMix;
          pos.x += sway;
          pos.z += cos(uTime * 1.5 + position.y * 2.7 + aSeed * 6.28) * 0.012 * uMorph * aRadialMix;

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;

          float depthScale = 4.6 / max(-mvPos.z, 0.8);
          float orbShrink = mix(0.58, 1.0, smoothstep(0.0, 0.7, uMorph));
          gl_PointSize = aSize * uPixelRatio * uScaleFactor * depthScale * orbShrink;

          vRadialMix = aRadialMix;
          vMorph = smoothstep(0.08, 0.85, uMorph);
          vSeed = aSeed;
          // Subtle directional depth shading
          vec3 nApprox = normalize(vec3(pos.x, pos.y * 0.25 + 0.3, pos.z + 0.35));
          vLight = clamp(dot(nApprox, normalize(vec3(0.4, 0.75, 0.6))) * 0.5 + 0.62, 0.35, 1.25);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uFoliageDeep;
        uniform vec3 uFoliageMid;
        uniform vec3 uFoliageTip;
        uniform vec3 uFoliageFrost;
        uniform float uTime;
        uniform float uOpacity;

        varying float vRadialMix;
        varying float vMorph;
        varying float vSeed;
        varying float vLight;

        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float r = length(p);
          if (r > 0.5) discard;

          // Soft organic pine-cluster sprite falloff
          float core = smoothstep(0.5, 0.06, r);
          float soft = pow(core, 1.45);

          // Rich layered evergreen palette
          vec3 pineColor = mix(uFoliageDeep, uFoliageMid, smoothstep(0.12, 0.68, vRadialMix));
          pineColor = mix(pineColor, uFoliageTip, smoothstep(0.62, 0.96, vRadialMix));

          // Occasional frosted/sunlit needle tips
          float frostSparkle = step(0.86, vSeed) * smoothstep(0.55, 1.0, vRadialMix);
          float shimmer = 0.75 + 0.25 * sin(uTime * 3.4 + vSeed * 31.4);
          pineColor = mix(pineColor, uFoliageFrost, frostSparkle * 0.55 * shimmer);
          pineColor *= vLight;

          // Warm golden energy color when condensed into the fist orb
          vec3 orbColor = mix(vec3(1.0, 0.62, 0.14), vec3(1.0, 0.96, 0.82), smoothstep(0.42, 0.04, r));

          vec3 col = mix(orbColor, pineColor, vMorph);

          // Deeper core alpha when tree is formed gives solid 3D presence over bright camera feeds
          float alpha = mix(soft * 0.45, soft * mix(0.82, 0.62, vRadialMix), vMorph) * uOpacity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.foliagePoints = new THREE.Points(geo, mat);
    this.foliagePoints.renderOrder = 1;
    this.treeGroup.add(this.foliagePoints);
  }

  _buildOrnaments() {
    const THREE = this.THREE;
    const count = this.isMobile ? 185 : 230;
    const rand = mulberry32(990125);

    const treePos = new Float32Array(count * 3);
    const orbPos = new Float32Array(count * 3);
    const colorType = new Float32Array(count); // 0 = A (ruby), 1 = B (gold), 2 = C (champagne)
    const size = new Float32Array(count);
    const delay = new Float32Array(count);
    const seed = new Float32Array(count);

    const goldenAngle = 2.399963229728653;
    const treeHeight = 1.84;

    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      // More ornaments in the lower/middle lush tiers
      const h = 0.06 + (1.0 - Math.pow(1.0 - t, 0.78)) * 0.86;
      const theta = i * goldenAngle + (rand() - 0.5) * 0.28;
      const r = pineRadiusAt(h, theta) * (0.93 + rand() * 0.11);

      treePos[i * 3] = Math.cos(theta) * r;
      treePos[i * 3 + 1] = h * treeHeight;
      treePos[i * 3 + 2] = Math.sin(theta) * r;

      const [ox, oy, oz] = randomSpherePoint(rand, 0.03, 0.17);
      orbPos[i * 3] = ox;
      orbPos[i * 3 + 1] = oy;
      orbPos[i * 3 + 2] = oz;

      const pick = rand();
      colorType[i] = pick < 0.52 ? 0.0 : pick < 0.86 ? 1.0 : 2.0;
      size[i] = (17 + rand() * 11) * (1.08 - h * 0.26);
      delay[i] = 0.12 + h * 0.72;
      seed[i] = rand();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute("aOrbPos", new THREE.BufferAttribute(orbPos, 3));
    geo.setAttribute("aColorType", new THREE.BufferAttribute(colorType, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.sharedUniforms,
        ...this.themeUniforms,
      },
      vertexShader: /* glsl */ `
        attribute vec3 aOrbPos;
        attribute float aColorType;
        attribute float aSize;
        attribute float aDelay;
        attribute float aSeed;

        uniform float uTime;
        uniform float uMorph;
        uniform float uPixelRatio;
        uniform float uScaleFactor;

        varying float vColorType;
        varying float vMorph;
        varying float vSeed;

        ${COMMON_MORPH_GLSL}

        void main() {
          float swirlDir = aSeed > 0.5 ? 1.0 : -1.0;
          vec3 pos = computeMorphPos(aOrbPos, position, uMorph, aDelay, swirlDir, uTime);

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;

          float depthScale = 4.6 / max(-mvPos.z, 0.8);
          float sizeMorph = mix(0.42, 1.0, smoothstep(0.15, 0.9, uMorph));
          gl_PointSize = aSize * uPixelRatio * uScaleFactor * depthScale * sizeMorph;

          vColorType = aColorType;
          vMorph = smoothstep(0.18, 0.88, uMorph);
          vSeed = aSeed;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uOrnamentA;
        uniform vec3 uOrnamentB;
        uniform vec3 uOrnamentC;
        uniform float uTime;
        uniform float uOpacity;

        varying float vColorType;
        varying float vMorph;
        varying float vSeed;

        void main() {
          vec2 uv = (gl_PointCoord - 0.5) * 2.0;
          float r2 = dot(uv, uv);
          if (r2 > 1.0) discard;

          // Analytic 3D glossy Christmas bauble sphere lighting
          float sphereR = 0.74;
          float dist = sqrt(r2);

          vec3 baseCol = vColorType < 0.5
            ? uOrnamentA
            : (vColorType < 1.5 ? uOrnamentB : uOrnamentC);

          vec3 finalCol;
          float alpha;

          if (dist < sphereR) {
            vec2 sp = uv / sphereR;
            float sz = sqrt(max(0.0, 1.0 - dot(sp, sp)));
            vec3 N = normalize(vec3(sp.x, -sp.y, sz));
            vec3 L = normalize(vec3(-0.42, 0.58, 0.70));
            vec3 V = vec3(0.0, 0.0, 1.0);
            vec3 H = normalize(L + V);

            float diff = max(dot(N, L), 0.0);
            float spec = pow(max(dot(N, H), 0.0), 26.0);
            float rim = pow(1.0 - max(N.z, 0.0), 2.4);

            // Rich glossy ornament shading
            vec3 shaded = baseCol * (0.36 + 0.78 * diff)
              + vec3(1.0, 0.98, 0.92) * spec * 1.15
              + mix(baseCol, vec3(1.0, 0.88, 0.55), 0.5) * rim * 0.48;

            float edgeAA = smoothstep(sphereR, sphereR - 0.08, dist);
            finalCol = mix(vec3(1.0, 0.90, 0.55), shaded, vMorph);
            alpha = mix(0.65, 0.96 * edgeAA, vMorph);
          } else {
            // Soft outer warm festive glow ring around each bauble
            float halo = smoothstep(1.0, sphereR, dist);
            float twinkle = 0.8 + 0.2 * sin(uTime * 3.0 + vSeed * 25.0);
            finalCol = mix(vec3(1.0, 0.82, 0.35), mix(baseCol, vec3(1.0, 0.9, 0.6), 0.55), vMorph);
            alpha = halo * halo * 0.36 * twinkle;
          }

          gl_FragColor = vec4(finalCol, alpha * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.ornamentPoints = new THREE.Points(geo, mat);
    this.ornamentPoints.renderOrder = 2;
    this.treeGroup.add(this.ornamentPoints);
  }

  _buildGarland() {
    const THREE = this.THREE;
    const primaryCount = this.isMobile ? 680 : 880;
    const haloCount = this.isMobile ? 280 : 360;
    const count = primaryCount + haloCount;
    const rand = mulberry32(771225);

    const treePos = new Float32Array(count * 3);
    const orbPos = new Float32Array(count * 3);
    const spiralT = new Float32Array(count);
    const size = new Float32Array(count);
    const delay = new Float32Array(count);
    const isHalo = new Float32Array(count);

    const turns = 4.35;
    const treeHeight = 1.88;

    for (let i = 0; i < count; i++) {
      const halo = i >= primaryCount;
      const t = halo ? rand() : i / Math.max(primaryCount - 1, 1);

      const h = 0.03 + t * 0.94;
      const theta = t * Math.PI * 2 * turns;
      const rBase = pineRadiusAt(h, theta) * 1.07 + 0.025;

      const jitterR = halo ? (rand() - 0.5) * 0.09 : (rand() - 0.5) * 0.018;
      const jitterY = halo ? (rand() - 0.5) * 0.08 : (rand() - 0.5) * 0.014;
      const r = rBase + jitterR;

      treePos[i * 3] = Math.cos(theta) * r;
      treePos[i * 3 + 1] = h * treeHeight + jitterY;
      treePos[i * 3 + 2] = Math.sin(theta) * r;

      // In orb mode, wrap tightly as swirling plasma rings around the core
      const oAngle = t * Math.PI * 6;
      const oTilt = (rand() - 0.5) * 0.14;
      const oR = 0.08 + rand() * 0.10;
      orbPos[i * 3] = Math.cos(oAngle) * oR;
      orbPos[i * 3 + 1] = oTilt;
      orbPos[i * 3 + 2] = Math.sin(oAngle) * oR;

      spiralT[i] = t;
      size[i] = halo ? 11 + rand() * 14 : 15 + rand() * 8;
      delay[i] = t * 0.82;
      isHalo[i] = halo ? 1.0 : 0.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute("aOrbPos", new THREE.BufferAttribute(orbPos, 3));
    geo.setAttribute("aSpiralT", new THREE.BufferAttribute(spiralT, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
    geo.setAttribute("aIsHalo", new THREE.BufferAttribute(isHalo, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.sharedUniforms,
        ...this.themeUniforms,
      },
      vertexShader: /* glsl */ `
        attribute vec3 aOrbPos;
        attribute float aSpiralT;
        attribute float aSize;
        attribute float aDelay;
        attribute float aIsHalo;

        uniform float uTime;
        uniform float uMorph;
        uniform float uPixelRatio;
        uniform float uScaleFactor;

        varying float vPulse;
        varying float vIsHalo;

        ${COMMON_MORPH_GLSL}

        void main() {
          vec3 pos = computeMorphPos(aOrbPos, position, uMorph, aDelay, 1.0, uTime);

          // Traveling golden energy wave running up the spiral garland
          float wave = 0.55 + 0.45 * sin(aSpiralT * 24.0 - uTime * 4.6);
          float pulse = pow(wave, 2.0);

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;

          float depthScale = 4.6 / max(-mvPos.z, 0.8);
          gl_PointSize = aSize * (0.85 + pulse * 0.48) * uPixelRatio * uScaleFactor * depthScale;

          vPulse = pulse;
          vIsHalo = aIsHalo;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uGarlandCore;
        uniform vec3 uGarlandMid;
        uniform vec3 uGarlandOuter;
        uniform float uOpacity;

        varying float vPulse;
        varying float vIsHalo;

        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float r = length(p);
          if (r > 0.5) discard;

          float core = exp(-r * r * 30.0);
          float halo = exp(-r * r * 7.5);

          vec3 col = mix(uGarlandOuter, uGarlandMid, smoothstep(0.45, 0.14, r));
          col = mix(col, uGarlandCore, core * (0.7 + 0.3 * vPulse));

          float intensity = (core * 0.72 + halo * 0.36) * mix(1.0, 0.52, vIsHalo);
          float alpha = clamp(intensity * (0.52 + 0.26 * vPulse), 0.0, 0.82) * uOpacity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      ...this.safeAdditiveBlend,
    });

    this.garlandPoints = new THREE.Points(geo, mat);
    this.garlandPoints.renderOrder = 3;
    this.treeGroup.add(this.garlandPoints);
  }

  _buildFairyLights() {
    const THREE = this.THREE;
    const count = this.isMobile ? 280 : 380;
    const rand = mulberry32(441225);

    const treePos = new Float32Array(count * 3);
    const orbPos = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    const size = new Float32Array(count);
    const delay = new Float32Array(count);
    const tint = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const h = 0.04 + Math.pow(rand(), 0.78) * 0.92;
      const theta = rand() * Math.PI * 2;
      const r = pineRadiusAt(h, theta) * (0.76 + rand() * 0.34);

      treePos[i * 3] = Math.cos(theta) * r;
      treePos[i * 3 + 1] = h * 1.9;
      treePos[i * 3 + 2] = Math.sin(theta) * r;

      const [ox, oy, oz] = randomSpherePoint(rand, 0.02, 0.19);
      orbPos[i * 3] = ox;
      orbPos[i * 3 + 1] = oy;
      orbPos[i * 3 + 2] = oz;

      phase[i] = rand() * Math.PI * 2;
      size[i] = 10 + rand() * 11;
      delay[i] = h * 0.75 + rand() * 0.2;
      tint[i] = rand();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute("aOrbPos", new THREE.BufferAttribute(orbPos, 3));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
    geo.setAttribute("aTint", new THREE.BufferAttribute(tint, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.sharedUniforms,
        ...this.themeUniforms,
      },
      vertexShader: /* glsl */ `
        attribute vec3 aOrbPos;
        attribute float aPhase;
        attribute float aSize;
        attribute float aDelay;
        attribute float aTint;

        uniform float uTime;
        uniform float uMorph;
        uniform float uPixelRatio;
        uniform float uScaleFactor;

        varying float vTwinkle;
        varying float vTint;

        ${COMMON_MORPH_GLSL}

        void main() {
          vec3 pos = computeMorphPos(aOrbPos, position, uMorph, aDelay, -1.0, uTime);
          float tw = 0.42 + 0.58 * sin(uTime * (2.6 + aTint * 3.0) + aPhase);
          vTwinkle = tw * tw;
          vTint = aTint;

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;

          float depthScale = 4.6 / max(-mvPos.z, 0.8);
          gl_PointSize = aSize * (0.65 + 0.55 * vTwinkle) * uPixelRatio * uScaleFactor * depthScale;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uGarlandCore;
        uniform vec3 uGarlandMid;
        uniform vec3 uOrnamentA;
        uniform float uOpacity;

        varying float vTwinkle;
        varying float vTint;

        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float r = length(p);
          if (r > 0.5) discard;

          // Hot core + 4-point cross sparkle star
          float core = exp(-r * r * 42.0);
          float halo = exp(-r * r * 8.0);
          float crossSpike = exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 5.2)
                           + exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 5.2);

          vec3 col = vTint < 0.6
            ? mix(uGarlandMid, uGarlandCore, core)
            : (vTint < 0.85 ? vec3(1.0, 0.98, 0.94) : mix(uOrnamentA, vec3(1.0, 0.92, 0.85), core));

          float intensity = core * 0.65 + halo * 0.22 + crossSpike * 0.28 * vTwinkle;
          float alpha = clamp(intensity * (0.28 + 0.44 * vTwinkle), 0.0, 0.72) * uOpacity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      ...this.safeAdditiveBlend,
    });

    this.lightPoints = new THREE.Points(geo, mat);
    this.lightPoints.renderOrder = 4;
    this.treeGroup.add(this.lightPoints);
  }

  _buildStarTopper() {
    const THREE = this.THREE;
    const count = 200;
    const rand = mulberry32(5551225);

    const treePos = new Float32Array(count * 3);
    const orbPos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const delay = new Float32Array(count);
    const coreWeight = new Float32Array(count);

    const starY = 2.02;
    const outerR = 0.21;
    const innerR = 0.082;

    // 10 vertices of a 5-pointed star in XY plane
    const starVerts = [];
    for (let k = 0; k < 10; k++) {
      const angle = (k * Math.PI) / 5 + Math.PI / 2;
      const rad = k % 2 === 0 ? outerR : innerR;
      starVerts.push([Math.cos(angle) * rad, Math.sin(angle) * rad]);
    }

    for (let i = 0; i < count; i++) {
      let sx, sy, sz, cw;
      if (i < 42) {
        // Subtle warm inner core of star (restrained so 5-point silhouette stays crisp)
        const [rx, ry, rz] = randomSpherePoint(rand, 0.0, 0.062);
        sx = rx;
        sy = ry;
        sz = rz * 0.5;
        cw = 0.85;
      } else {
        // Sample inside the 10 star triangles (beveled 3D star!)
        const tri = Math.floor(rand() * 10);
        const v1 = starVerts[tri];
        const v2 = starVerts[(tri + 1) % 10];
        let u = rand();
        let v = rand();
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        // Push slightly toward star edges so the 5-pointed silhouette is razor-clear
        const edgeBias = Math.pow(u + v, 0.72);
        const norm = Math.max(u + v, 1e-4);
        const bu = (u / norm) * edgeBias;
        const bv = (v / norm) * edgeBias;

        sx = v1[0] * bu + v2[0] * bv;
        sy = v1[1] * bu + v2[1] * bv;
        // Beveled 3D ridge thickness thicker in center, razor-sharp at tips
        const thickness = (1.0 - edgeBias) * 0.048;
        sz = (rand() - 0.5) * 2.0 * thickness;
        cw = 1.0 - edgeBias * 0.75;
      }

      treePos[i * 3] = sx;
      treePos[i * 3 + 1] = starY + sy;
      treePos[i * 3 + 2] = sz;

      const [ox, oy, oz] = randomSpherePoint(rand, 0.0, 0.07);
      orbPos[i * 3] = ox;
      orbPos[i * 3 + 1] = oy;
      orbPos[i * 3 + 2] = oz;

      size[i] = 6.5 + cw * 5.0 + rand() * 3.5;
      delay[i] = 0.55 + rand() * 0.25;
      coreWeight[i] = cw;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute("aOrbPos", new THREE.BufferAttribute(orbPos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
    geo.setAttribute("aCoreWeight", new THREE.BufferAttribute(coreWeight, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.sharedUniforms,
        ...this.themeUniforms,
      },
      vertexShader: /* glsl */ `
        attribute vec3 aOrbPos;
        attribute float aSize;
        attribute float aDelay;
        attribute float aCoreWeight;

        uniform float uTime;
        uniform float uMorph;
        uniform float uPixelRatio;
        uniform float uScaleFactor;

        varying float vCoreWeight;

        ${COMMON_MORPH_GLSL}

        void main() {
          vec3 pos = computeMorphPos(aOrbPos, position, uMorph, aDelay, 1.0, uTime);
          float pulse = 1.0 + 0.09 * sin(uTime * 3.8 + aCoreWeight * 4.0);

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;

          float depthScale = 4.6 / max(-mvPos.z, 0.8);
          gl_PointSize = aSize * pulse * uPixelRatio * uScaleFactor * depthScale;
          vCoreWeight = aCoreWeight;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uStarColor;
        uniform float uOpacity;

        varying float vCoreWeight;

        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float r = length(p);
          if (r > 0.5) discard;

          float core = exp(-r * r * 38.0);
          float glow = exp(-r * r * 10.0);
          vec3 col = mix(uStarColor * 0.92, vec3(1.0, 0.96, 0.82), clamp(core * 0.45 + vCoreWeight * 0.22, 0.0, 1.0));
          float alpha = clamp((core * 0.28 + glow * 0.11), 0.0, 0.42) * uOpacity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      ...this.safeAdditiveBlend,
    });

    this.starPoints = new THREE.Points(geo, mat);
    this.starPoints.renderOrder = 5;
    this.treeGroup.add(this.starPoints);
  }

  /**
   * Blazing fist energy orb & delicate cascading golden embers around the hand (Screenshot 2!).
   */
  _buildCoreEmbers() {
    const THREE = this.THREE;
    const count = 380;
    const rand = mulberry32(314159);

    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 3);
    const size = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const isCascade = i >= 220;
      if (isCascade) {
        // Gentle golden sparks drifting down around the knuckles/hand (like Screenshot 2!)
        const angle = rand() * Math.PI * 2;
        const rad = 0.06 + rand() * 0.24;
        pos[i * 3] = Math.cos(angle) * rad;
        pos[i * 3 + 1] = -rand() * 0.42;
        pos[i * 3 + 2] = Math.sin(angle) * rad;
        size[i] = 7 + rand() * 9;
      } else {
        // Hyper-dense white-gold fist core
        const [x, y, z] = randomSpherePoint(rand, 0.0, 0.13);
        pos[i * 3] = x;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = z;
        size[i] = 14 + rand() * 20;
      }

      seed[i * 3] = rand();
      seed[i * 3 + 1] = rand();
      seed[i * 3 + 2] = isCascade ? 1.0 : 0.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.sharedUniforms,
        ...this.themeUniforms,
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        attribute float aSize;

        uniform float uTime;
        uniform float uMorph;
        uniform float uPixelRatio;
        uniform float uScaleFactor;

        varying float vAlpha;
        varying float vIsCascade;
        varying float vHot;

        void main() {
          float isCascade = aSeed.z;
          float orbStrength = 1.0 - smoothstep(0.05, 0.72, uMorph);

          vec3 p = position;
          if (isCascade > 0.5) {
            // Looping delicate golden stardust trailing downward off the fist / rising gently under open tree
            float cycle = fract(aSeed.x + uTime * (0.28 + aSeed.y * 0.22));
            float dirY = mix(-0.48 * cycle, 0.35 * cycle, uMorph);
            float spread = mix(1.0, 2.2, uMorph);
            float swirl = uTime * 1.4 + aSeed.y * 6.28;
            p.x = position.x * spread + sin(swirl) * 0.04;
            p.z = position.z * spread + cos(swirl) * 0.04;
            p.y = dirY + (1.0 - uMorph) * 0.04;
            vAlpha = sin(cycle * 3.14159) * mix(0.85, 0.45, uMorph);
            vHot = 0.45;
          } else {
            // Blazing rotating incandescent fist orb core
            float ang = uTime * (3.2 + aSeed.x * 2.5);
            float cs = cos(ang);
            float sn = sin(ang);
            p.xz = mat2(cs, -sn, sn, cs) * p.xz;
            p *= mix(0.95 + 0.14 * sin(uTime * 6.0 + aSeed.y * 12.0), 3.6, uMorph);
            p.y += uMorph * 0.05;
            vAlpha = orbStrength * 0.95 + uMorph * 0.16;
            vHot = 1.0 - length(position) * 5.0;
          }

          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPos;

          float depthScale = 4.6 / max(-mvPos.z, 0.8);
          gl_PointSize = aSize * uPixelRatio * uScaleFactor * depthScale * mix(1.15, 0.75, uMorph);
          vIsCascade = isCascade;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uGarlandCore;
        uniform vec3 uGarlandMid;
        uniform vec3 uGarlandOuter;
        uniform float uOpacity;

        varying float vAlpha;
        varying float vIsCascade;
        varying float vHot;

        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float r = length(p);
          if (r > 0.5) discard;

          float core = exp(-r * r * 36.0);
          float halo = exp(-r * r * 7.0);

          vec3 col = mix(uGarlandOuter, uGarlandMid, smoothstep(0.45, 0.1, r));
          col = mix(col, vec3(1.0, 0.99, 0.95), clamp(core * 0.9 + max(vHot, 0.0) * 0.35, 0.0, 1.0));

          float alpha = clamp((core + halo * 0.48) * vAlpha * uOpacity, 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      ...this.safeAdditiveBlend,
    });

    this.corePoints = new THREE.Points(geo, mat);
    this.corePoints.renderOrder = 6;
    this.rig.add(this.corePoints);
  }

  /**
   * World-space 3D magic burst & floating stardust pool (leaves stardust wake when moving hand!).
   */
  _buildBurstField() {
    const THREE = this.THREE;
    this.burstCount = this.isMobile ? 360 : 520;

    this.burstPos = new Float32Array(this.burstCount * 3);
    this.burstVel = new Float32Array(this.burstCount * 3);
    this.burstLife = new Float32Array(this.burstCount);
    this.burstMaxLife = new Float32Array(this.burstCount);
    this.burstSize = new Float32Array(this.burstCount);
    this.burstCursor = 0;

    for (let i = 0; i < this.burstCount; i++) {
      this.burstLife[i] = 0;
      this.burstMaxLife[i] = 1;
      this.burstSize[i] = 10;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.burstPos, 3));
    geo.setAttribute("aLife", new THREE.BufferAttribute(this.burstLife, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this.burstSize, 1));
    this.burstGeo = geo;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: this.sharedUniforms.uPixelRatio,
        uGarlandCore: this.themeUniforms.uGarlandCore,
        uGarlandMid: this.themeUniforms.uGarlandMid,
      },
      vertexShader: /* glsl */ `
        attribute float aLife;
        attribute float aSize;
        uniform float uPixelRatio;
        varying float vLife;

        void main() {
          vLife = aLife;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float depthScale = 4.6 / max(-mvPos.z, 0.8);
          gl_PointSize = aSize * uPixelRatio * depthScale * smoothstep(0.0, 0.25, aLife);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uGarlandCore;
        uniform vec3 uGarlandMid;
        varying float vLife;

        void main() {
          if (vLife <= 0.01) discard;
          vec2 p = gl_PointCoord - 0.5;
          float r = length(p);
          if (r > 0.5) discard;

          float core = exp(-r * r * 38.0);
          float crossStar = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 5.0)
                          + exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 5.0);
          float alpha = clamp((core + crossStar * 0.55) * vLife, 0.0, 1.0);
          vec3 col = mix(uGarlandMid, uGarlandCore, core);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      ...this.safeAdditiveBlend,
    });

    this.burstPoints = new THREE.Points(geo, mat);
    this.burstPoints.frustumCulled = false;
    this.burstPoints.renderOrder = 7;
    this.scene.add(this.burstPoints);
  }

  /**
   * Emit dramatic radial magic burst when opening palm (Fist -> Christmas Tree!).
   */
  triggerBloomBurst(count = 160) {
    const cx = this.rig.position.x;
    const cy = this.rig.position.y + 0.65 * this.rigScale;
    const cz = this.rig.position.z;

    for (let k = 0; k < count; k++) {
      const idx = this.burstCursor;
      this.burstCursor = (this.burstCursor + 1) % this.burstCount;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (1.1 + Math.random() * 2.8) * this.rigScale;

      this.burstPos[idx * 3] = cx + (Math.random() - 0.5) * 0.25 * this.rigScale;
      this.burstPos[idx * 3 + 1] = cy + (Math.random() - 0.5) * 0.45 * this.rigScale;
      this.burstPos[idx * 3 + 2] = cz + (Math.random() - 0.5) * 0.25 * this.rigScale;

      this.burstVel[idx * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      this.burstVel[idx * 3 + 1] = Math.cos(phi) * speed * 0.85 + 0.35;
      this.burstVel[idx * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      const maxLife = 0.85 + Math.random() * 1.15;
      this.burstLife[idx] = 1.0;
      this.burstMaxLife[idx] = maxLife;
      this.burstSize[idx] = 10 + Math.random() * 18;
    }
  }

  /**
   * Subtle continuous golden dust wake emitted around the active tree or moving hand.
   */
  emitAmbientSpark(count = 3) {
    if (this.visibility < 0.1) return;
    const cx = this.rig.position.x;
    const cy = this.rig.position.y + (0.1 + Math.random() * 1.6 * this.morph) * this.rigScale;
    const cz = this.rig.position.z;

    for (let k = 0; k < count; k++) {
      const idx = this.burstCursor;
      this.burstCursor = (this.burstCursor + 1) % this.burstCount;

      const angle = Math.random() * Math.PI * 2;
      const rad = (0.12 + Math.random() * (0.2 + 0.65 * this.morph)) * this.rigScale;

      this.burstPos[idx * 3] = cx + Math.cos(angle) * rad;
      this.burstPos[idx * 3 + 1] = cy;
      this.burstPos[idx * 3 + 2] = cz + Math.sin(angle) * rad;

      this.burstVel[idx * 3] = Math.cos(angle) * (0.15 + Math.random() * 0.35);
      this.burstVel[idx * 3 + 1] = (this.morph > 0.5 ? 0.18 : -0.35) + (Math.random() - 0.5) * 0.25;
      this.burstVel[idx * 3 + 2] = Math.sin(angle) * (0.15 + Math.random() * 0.35);

      this.burstLife[idx] = 0.85;
      this.burstMaxLife[idx] = 0.9 + Math.random() * 0.9;
      this.burstSize[idx] = 8 + Math.random() * 12;
    }
  }

  /**
   * Update rig transform, morph physics, burst particles, and render frame.
   */
  update(dt, elapsedSec, handInput) {
    const safeDt = Math.min(dt, 0.05);

    this.targetVisibility = handInput.active ? 1.0 : 0.0;
    this.targetMorph = handInput.openness;

    // Smooth visibility fade
    const visRate = handInput.active ? 7.5 : 3.2;
    this.visibility += (this.targetVisibility - this.visibility) * (1 - Math.exp(-visRate * safeDt));

    // Snappy morph when blooming open, magnetic pull when closing fist
    const morphRate = this.targetMorph > this.morph ? 5.6 : 6.8;
    this.morph += (this.targetMorph - this.morph) * (1 - Math.exp(-morphRate * safeDt));

    // Anchor rig to world-projected hand position
    const world = this.screenToWorld(handInput.screenX, handInput.screenY);
    const followRate = 16.0;
    const followAlpha = 1 - Math.exp(-followRate * safeDt);
    this.rigX += (world.x - this.rigX) * followAlpha;
    this.rigY += (world.y - this.rigY) * followAlpha;

    // Scale naturally with apparent hand distance and screen size
    const baseFit = Math.min(this.camera.aspect, 1.0) * 0.85 + 0.32;
    const desiredScale = handInput.scale * baseFit;
    this.rigScale += (desiredScale - this.rigScale) * (1 - Math.exp(-10 * safeDt));
    this.rigRoll += (handInput.roll - this.rigRoll) * (1 - Math.exp(-8 * safeDt));

    // Gentle floating bob + inertial hand spin
    const bob = Math.sin(elapsedSec * 2.1) * 0.03 * this.rigScale * this.morph;
    this.rig.position.set(this.rigX, this.rigY + bob, 0);
    this.rig.scale.setScalar(this.rigScale);
    this.rig.rotation.z = this.rigRoll;
    // Slight forward tilt so user sees the 3D cone depth nicely
    this.rig.rotation.x = 0.09 * this.morph;

    // Hand horizontal sweep imparts joyful spin momentum to the tree
    this.spinVelocity += handInput.velocityX * 6.5;
    this.spinVelocity += (0.34 - this.spinVelocity) * (1 - Math.exp(-2.8 * safeDt));
    this.treeGroup.rotation.y += this.spinVelocity * safeDt;

    // Emit gentle ambient sparks
    if (this.visibility > 0.2 && Math.random() < 0.72) {
      this.emitAmbientSpark(this.morph > 0.5 ? 2 : 3);
    }

    // Integrate burst particle physics
    const drag = Math.exp(-1.55 * safeDt);
    for (let i = 0; i < this.burstCount; i++) {
      if (this.burstLife[i] <= 0) continue;
      this.burstLife[i] = Math.max(0, this.burstLife[i] - safeDt / this.burstMaxLife[i]);
      const i3 = i * 3;
      this.burstPos[i3] += this.burstVel[i3] * safeDt;
      this.burstPos[i3 + 1] += this.burstVel[i3 + 1] * safeDt;
      this.burstPos[i3 + 2] += this.burstVel[i3 + 2] * safeDt;

      this.burstVel[i3] *= drag;
      this.burstVel[i3 + 1] = this.burstVel[i3 + 1] * drag - 0.12 * safeDt;
      this.burstVel[i3 + 2] *= drag;
    }
    this.burstGeo.attributes.position.needsUpdate = true;
    this.burstGeo.attributes.aLife.needsUpdate = true;
    this.burstGeo.attributes.aSize.needsUpdate = true;

    // Update shared shader uniforms
    this.sharedUniforms.uTime.value = elapsedSec;
    this.sharedUniforms.uMorph.value = this.morph;
    this.sharedUniforms.uOpacity.value = this.visibility;
    this.sharedUniforms.uScaleFactor.value = Math.max(0.5, this.rigScale);

    // Render 3D scene
    this.renderer.render(this.scene, this.camera);

    return this._computeProjectedAnchors();
  }

  _projectLocalToScreen(localY) {
    this._tmpVec.set(0, localY, 0);
    this.rig.localToWorld(this._tmpVec);
    this._tmpVec.project(this.camera);
    return {
      x: (this._tmpVec.x * 0.5 + 0.5) * this.viewW,
      y: (-this._tmpVec.y * 0.5 + 0.5) * this.viewH,
    };
  }

  _computeProjectedAnchors() {
    this.rig.updateMatrixWorld(true);
    const orb = this._projectLocalToScreen(0.02);
    const mid = this._projectLocalToScreen(0.95);
    const star = this._projectLocalToScreen(2.02);
    const treeHeightPx = Math.hypot(star.x - orb.x, star.y - orb.y);

    return {
      orb,
      mid,
      star,
      treeHeightPx,
      morph: this.morph,
      visibility: this.visibility,
      theme: this.getCurrentTheme(),
    };
  }

  dispose() {
    this.renderer.dispose();
  }
}
