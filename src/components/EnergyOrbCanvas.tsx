import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type {
  HandGestureTelemetry,
  OrbState,
  ThemeId,
} from "../types/assistant";
import { THEMES } from "../types/assistant";
import {
  computeFrequencyMetrics,
  type FrequencyMetrics,
} from "../utils/audioUtils";

interface EnergyOrbCanvasProps {
  orbState: OrbState;
  theme: ThemeId;
  visualizerMode: boolean;
  resetNonce: number;
  inputAnalyserRef: MutableRefObject<AnalyserNode | null>;
  outputAnalyserRef: MutableRefObject<AnalyserNode | null>;
  ambientAnalyserRef?: MutableRefObject<AnalyserNode | null>;
  isMuted?: boolean;
  handTelemetryRef: MutableRefObject<HandGestureTelemetry>;
}

const _vec3 = new THREE.Vector3();
const _scaleVec = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _mat4 = new THREE.Matrix4();
const _themePrimary = new THREE.Color();
const _themeSecondary = new THREE.Color();
const _audioMetrics: FrequencyMetrics = { level: 0, bass: 0, mid: 0, treble: 0 };

const CORE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAudioLevel;
  uniform float uBass;
  uniform float uMid;
  uniform float uTreble;
  uniform float uCompression;
  uniform vec4 uStateWeights; // x: idle, y: listening, z: thinking, w: speaking

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vDisplacement;

  // Compact 3D Simplex-like hash noise
  vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod(i, 289.0);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 1.0 / 7.0;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  void main() {
    float speed = 0.45 * uStateWeights.x
                + 1.05 * uStateWeights.y
                + 2.30 * uStateWeights.z
                + 1.65 * uStateWeights.w;

    float freq = 1.45 + uStateWeights.z * 0.95 + uStateWeights.w * 0.45;
    vec3 samplePos = position * freq + vec3(uTime * speed * 0.32, uTime * speed * 0.24, -uTime * speed * 0.19);
    float n1 = snoise(samplePos);
    float n2 = snoise(samplePos * 2.1 - uTime * speed * 0.45) * 0.45;
    float wave = sin(position.y * 8.0 + uTime * 5.0) * (uStateWeights.w * (0.04 + uMid * 0.14));
    float ripple = sin(length(position.xy) * 9.0 - uTime * 7.0) * (uStateWeights.y * (0.02 + uBass * 0.16));

    float amp = 0.055 * uStateWeights.x
              + (0.06 + uAudioLevel * 0.28) * uStateWeights.y
              + (0.11 + uTreble * 0.14) * uStateWeights.z
              + (0.08 + uBass * 0.26 + uMid * 0.16) * uStateWeights.w;

    float disp = (n1 + n2) * amp + wave + ripple;
    float breathing = sin(uTime * 1.4) * 0.025 * uStateWeights.x;
    float radiusScale = mix(1.0, 0.72, uCompression);

    vec3 displaced = position * radiusScale + normal * (disp + breathing);
    vDisplacement = disp;
    vLocalPos = position;
    vNormal = normalize(normalMatrix * normal);

    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const CORE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAudioLevel;
  uniform float uCompression;
  uniform vec3 uThemePrimary;
  uniform vec3 uThemeSecondary;
  uniform vec4 uStateWeights;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vDisplacement;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(viewDir, normalize(vNormal)), 0.0), 2.4);

    // State palettes:
    // Idle: theme primary + deep blue
    vec3 idleA = mix(vec3(0.05, 0.22, 0.62), uThemeSecondary, 0.55);
    vec3 idleB = mix(vec3(0.12, 0.85, 0.96), uThemePrimary, 0.75);

    // Listening: responsive theme cyan/bright pulse
    vec3 listenA = uThemeSecondary * 0.9;
    vec3 listenB = mix(uThemePrimary, vec3(0.75, 0.98, 1.0), 0.35 + uAudioLevel * 0.45);

    // Thinking: swirling violet & indigo energy arcs
    vec3 thinkA = vec3(0.24, 0.16, 0.78);
    vec3 thinkB = vec3(0.68, 0.35, 0.98);

    // Speaking: emerald & gold harmonic expansions
    vec3 speakA = vec3(0.05, 0.68, 0.48);
    vec3 speakB = vec3(0.98, 0.76, 0.18);

    vec3 colA = idleA * uStateWeights.x + listenA * uStateWeights.y + thinkA * uStateWeights.z + speakA * uStateWeights.w;
    vec3 colB = idleB * uStateWeights.x + listenB * uStateWeights.y + thinkB * uStateWeights.z + speakB * uStateWeights.w;

    float arcPattern = sin(vLocalPos.x * 9.0 + uTime * 3.2) * cos(vLocalPos.y * 9.0 - uTime * 2.4);
    float arcGlow = smoothstep(0.42, 0.96, abs(arcPattern)) * (0.28 + uStateWeights.z * 0.65 + uAudioLevel * 0.45);

    float band = smoothstep(-0.18, 0.24, vDisplacement);
    vec3 coreColor = mix(colA, colB, clamp(band + fresnel * 0.55, 0.0, 1.0));
    coreColor += colB * arcGlow * 0.85;
    coreColor += vec3(1.0, 0.96, 0.92) * fresnel * (0.45 + uCompression * 0.65 + uAudioLevel * 0.35);

    float alpha = clamp(0.72 + fresnel * 0.28, 0.0, 1.0);
    gl_FragColor = vec4(coreColor, alpha);
  }
`;

const SHELL_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAudioLevel;
  uniform float uCompression;
  uniform vec4 uStateWeights;

  varying float vPulse;

  void main() {
    float ripple = sin(position.y * 6.0 - uTime * 3.2) * (0.02 + uAudioLevel * 0.12 + uStateWeights.z * 0.04);
    float scale = mix(1.0, 0.78, uCompression) + ripple;
    vec3 pos = position * scale;
    vPulse = clamp(0.4 + uAudioLevel * 0.8 + abs(ripple) * 3.0, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const SHELL_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vPulse;

  void main() {
    gl_FragColor = vec4(uColor * (0.85 + vPulse * 0.65), uOpacity * (0.45 + vPulse * 0.55));
  }
`;

const PARTICLE_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute float aOrbitSpeed;

  uniform float uTime;
  uniform float uAudioLevel;
  uniform float uCompression;
  uniform float uPixelRatio;
  uniform vec4 uStateWeights;

  varying float vAlpha;

  void main() {
    float swirl = uTime * (0.25 + uStateWeights.z * 1.45 + uStateWeights.w * 0.55) * aOrbitSpeed + aPhase;
    float c = cos(swirl);
    float s = sin(swirl);

    vec3 pos = position;
    pos.xz = mat2(c, -s, s, c) * pos.xz;
    float tilt = sin(uTime * 0.7 + aPhase) * 0.14;
    pos.y += tilt * (0.3 + uAudioLevel * 1.4);

    float expand = 1.0 + uAudioLevel * (0.26 * uStateWeights.w + 0.18 * uStateWeights.y) + sin(uTime * 2.0 + aPhase) * 0.03;
    pos *= mix(expand, 0.68, uCompression);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = (2.6 + uAudioLevel * 3.2 + uStateWeights.z * 1.1) * uPixelRatio * (4.2 / max(1.0, -mvPosition.z));
    vAlpha = 0.35 + 0.45 * sin(uTime * 2.2 + aPhase) * 0.5 + uAudioLevel * 0.35;
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float soft = smoothstep(0.5, 0.05, dist);
    gl_FragColor = vec4(uColor, soft * vAlpha);
  }
`;

export function EnergyOrbCanvas({
  orbState,
  theme,
  visualizerMode,
  resetNonce,
  inputAnalyserRef,
  outputAnalyserRef,
  ambientAnalyserRef,
  isMuted = false,
  handTelemetryRef,
}: EnergyOrbCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const orbStateRef = useRef<OrbState>(orbState);
  const themeRef = useRef<ThemeId>(theme);
  const visualizerModeRef = useRef<boolean>(visualizerMode);
  const isMutedRef = useRef<boolean>(isMuted);
  const resetSignalRef = useRef<number>(resetNonce);

  useEffect(() => {
    orbStateRef.current = orbState;
  }, [orbState]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    visualizerModeRef.current = visualizerMode;
  }, [visualizerMode]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    resetSignalRef.current = resetNonce;
  }, [resetNonce]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (!gl) return true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x04080f, 0.045);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.set(0, 0.15, 5.2);

    // Three-point studio lighting
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.45);
    keyLight.position.set(4, 5, 4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.3);
    rimLight.position.set(-4, -2, -4);
    scene.add(rimLight);

    // Composite hero group
    const orbGroup = new THREE.Group();
    scene.add(orbGroup);

    // 1. Inner Plasma Core
    const coreGeo = new THREE.IcosahedronGeometry(1.05, 32);
    const coreMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAudioLevel: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uTreble: { value: 0 },
        uCompression: { value: 0 },
        uThemePrimary: { value: new THREE.Color(THEMES[themeRef.current].accentHex) },
        uThemeSecondary: { value: new THREE.Color(THEMES[themeRef.current].secondaryHex) },
        uStateWeights: { value: new THREE.Vector4(1, 0, 0, 0) },
      },
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: CORE_FRAGMENT_SHADER,
      transparent: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    orbGroup.add(coreMesh);

    // 2. Outer Wireframe Harmonic Shell
    const shellGeo = new THREE.IcosahedronGeometry(1.26, 3);
    const shellMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAudioLevel: { value: 0 },
        uCompression: { value: 0 },
        uStateWeights: { value: new THREE.Vector4(1, 0, 0, 0) },
        uColor: { value: new THREE.Color(THEMES[themeRef.current].accentHex) },
        uOpacity: { value: 0.28 },
      },
      vertexShader: SHELL_VERTEX_SHADER,
      fragmentShader: SHELL_FRAGMENT_SHADER,
      wireframe: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    orbGroup.add(shellMesh);

    // 3. Particle Halo
    const particleCount = 1500;
    const pPositions = new Float32Array(particleCount * 3);
    const pPhases = new Float32Array(particleCount);
    const pSpeeds = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const radius = 1.38 + Math.random() * 0.72;
      pPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      pPositions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      pPositions[i * 3 + 2] = radius * Math.cos(phi);
      pPhases[i] = Math.random() * Math.PI * 2;
      pSpeeds[i] = 0.4 + Math.random() * 1.1;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    particleGeo.setAttribute("aPhase", new THREE.BufferAttribute(pPhases, 1));
    particleGeo.setAttribute("aOrbitSpeed", new THREE.BufferAttribute(pSpeeds, 1));

    const particleMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAudioLevel: { value: 0 },
        uCompression: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uStateWeights: { value: new THREE.Vector4(1, 0, 0, 0) },
        uColor: { value: new THREE.Color(THEMES[themeRef.current].accentHex) },
      },
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particlePoints = new THREE.Points(particleGeo, particleMat);
    orbGroup.add(particlePoints);

    // 4. Precision Metallic Gimbal Rings + Instanced Node Markers
    const ringMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      emissive: new THREE.Color(THEMES[themeRef.current].accentHex),
      emissiveIntensity: 0.28,
      metalness: 0.92,
      roughness: 0.16,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
    });

    const ring1Geo = new THREE.TorusGeometry(1.62, 0.014, 16, 120);
    const ring1 = new THREE.Mesh(ring1Geo, ringMat);
    ring1.rotation.x = Math.PI * 0.36;
    orbGroup.add(ring1);

    const ring2Geo = new THREE.TorusGeometry(1.78, 0.01, 16, 120);
    const ring2 = new THREE.Mesh(ring2Geo, ringMat);
    ring2.rotation.y = Math.PI * 0.28;
    ring2.rotation.x = -Math.PI * 0.22;
    orbGroup.add(ring2);

    const ring3Geo = new THREE.TorusGeometry(1.94, 0.008, 12, 120);
    const ring3 = new THREE.Mesh(ring3Geo, ringMat);
    ring3.rotation.z = Math.PI * 0.15;
    orbGroup.add(ring3);

    // Instanced tick nodes on ring1
    const tickCount = 48;
    const tickGeo = new THREE.BoxGeometry(0.022, 0.06, 0.022);
    const tickMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(THEMES[themeRef.current].accentHex),
      emissiveIntensity: 0.9,
      metalness: 0.7,
      roughness: 0.2,
    });
    const tickInstances = new THREE.InstancedMesh(tickGeo, tickMat, tickCount);
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      _vec3.set(Math.cos(a) * 1.62, Math.sin(a) * 1.62, 0);
      _euler.set(0, 0, a);
      _quat.setFromEuler(_euler);
      _scaleVec.set(1, i % 4 === 0 ? 1.8 : 0.9, 1);
      _mat4.compose(_vec3, _quat, _scaleVec);
      tickInstances.setMatrixAt(i, _mat4);
    }
    tickInstances.instanceMatrix.needsUpdate = true;
    tickInstances.computeBoundingSphere();
    ring1.add(tickInstances);

    // 5. Equatorial Audio Spectrum Visualizer Ring (InstancedMesh, 64 bars)
    const barCount = 64;
    const barGeo = new THREE.BoxGeometry(0.032, 0.18, 0.032);
    const barMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(THEMES[themeRef.current].accentHex),
      emissiveIntensity: 1.2,
      metalness: 0.4,
      roughness: 0.25,
      transparent: true,
      opacity: 0.9,
    });
    const spectrumRing = new THREE.InstancedMesh(barGeo, barMat, barCount);
    spectrumRing.frustumCulled = false;
    spectrumRing.rotation.x = Math.PI * 0.44;
    orbGroup.add(spectrumRing);

    // Pre-allocated FFT buffers
    const inputBins = new Uint8Array(128);
    const outputBins = new Uint8Array(128);

    // Pointer / drag fallback state
    let isDragging = false;
    let dragMode: "rotate" | "move" = "rotate";
    let prevPointerX = 0;
    let prevPointerY = 0;
    let dragRotX = 0;
    let dragRotY = 0;
    let targetPosX = 0;
    let targetPosY = 0;
    let targetRollZ = 0;
    let targetScale = 1.0;
    let currentPosX = 0;
    let currentPosY = 0;
    let currentScale = 1.0;
    let currentRotX = 0;
    let currentRotY = 0;
    let currentRollZ = 0;
    let currentCompression = 0;
    let currentVisualizerBlend = 0;
    let lastHandledReset = resetSignalRef.current;
    let smoothLevel = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothTreble = 0;

    const wState = new THREE.Vector4(1, 0, 0, 0);
    const targetWState = new THREE.Vector4(1, 0, 0, 0);

    const canvas = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragMode = e.shiftKey || e.button === 2 ? "move" : "rotate";
      prevPointerX = e.clientX;
      prevPointerY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - prevPointerX;
      const dy = e.clientY - prevPointerY;
      prevPointerX = e.clientX;
      prevPointerY = e.clientY;
      if (dragMode === "move") {
        targetPosX = THREE.MathUtils.clamp(targetPosX + dx * 0.008, -2.2, 2.2);
        targetPosY = THREE.MathUtils.clamp(targetPosY - dy * 0.008, -1.2, 1.2);
      } else {
        dragRotY += dx * 0.008;
        dragRotX = THREE.MathUtils.clamp(dragRotX + dy * 0.008, -1.25, 1.25);
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      isDragging = false;
      canvas.releasePointerCapture?.(e.pointerId);
    };
    const onDoubleClick = () => {
      targetPosX = 0;
      targetPosY = 0;
      targetRollZ = 0;
      targetScale = 1.0;
      dragRotX = 0;
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetScale = THREE.MathUtils.clamp(targetScale - e.deltaY * 0.0008, 0.5, 2.1);
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("dblclick", onDoubleClick);
    canvas.addEventListener("contextmenu", onContextMenu);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    const onContextRestored = () => {
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      // Determine active audio source based on state
      const state = orbStateRef.current;
      targetWState.set(
        state === "idle" ? 1 : 0,
        state === "listening" ? 1 : 0,
        state === "thinking" ? 1 : 0,
        state === "speaking" ? 1 : 0
      );
      wState.x = THREE.MathUtils.damp(wState.x, targetWState.x, 6, delta);
      wState.y = THREE.MathUtils.damp(wState.y, targetWState.y, 6, delta);
      wState.z = THREE.MathUtils.damp(wState.z, targetWState.z, 6, delta);
      wState.w = THREE.MathUtils.damp(wState.w, targetWState.w, 6, delta);

      const activeAnalyser =
        state === "speaking" && outputAnalyserRef.current
          ? outputAnalyserRef.current
          : inputAnalyserRef.current && !isMutedRef.current
            ? inputAnalyserRef.current
            : visualizerModeRef.current && ambientAnalyserRef?.current
              ? ambientAnalyserRef.current
              : null;
      const activeBins = state === "speaking" ? outputBins : inputBins;
      computeFrequencyMetrics(activeAnalyser, activeBins, _audioMetrics);

      const vizBoost = visualizerModeRef.current ? 1.45 : 1.0;
      smoothLevel = THREE.MathUtils.damp(
        smoothLevel,
        Math.min(1, _audioMetrics.level * vizBoost),
        14,
        delta
      );
      smoothBass = THREE.MathUtils.damp(
        smoothBass,
        Math.min(1, _audioMetrics.bass * vizBoost),
        14,
        delta
      );
      smoothMid = THREE.MathUtils.damp(
        smoothMid,
        Math.min(1, _audioMetrics.mid * vizBoost),
        14,
        delta
      );
      smoothTreble = THREE.MathUtils.damp(
        smoothTreble,
        Math.min(1, _audioMetrics.treble * vizBoost),
        14,
        delta
      );

      // Theme color smoothing
      const palette = THEMES[themeRef.current];
      _themePrimary.set(palette.accentHex);
      _themeSecondary.set(palette.secondaryHex);

      // Blend shell & ring color toward active state accent when thinking/speaking
      coreMat.uniforms.uThemePrimary.value.lerp(_themePrimary, 1 - Math.exp(-6 * delta));
      coreMat.uniforms.uThemeSecondary.value.lerp(_themeSecondary, 1 - Math.exp(-6 * delta));

      if (state === "thinking") {
        _themePrimary.set(0x8b5cf6);
      } else if (state === "speaking") {
        _themePrimary.set(0x10b981);
      }
      shellMat.uniforms.uColor.value.lerp(_themePrimary, 1 - Math.exp(-6 * delta));
      particleMat.uniforms.uColor.value.lerp(_themePrimary, 1 - Math.exp(-6 * delta));
      ringMat.emissive.lerp(_themePrimary, 1 - Math.exp(-6 * delta));
      tickMat.emissive.lerp(_themePrimary, 1 - Math.exp(-6 * delta));
      barMat.emissive.lerp(_themePrimary, 1 - Math.exp(-6 * delta));
      rimLight.color.lerp(_themePrimary, 1 - Math.exp(-4 * delta));

      if (resetSignalRef.current !== lastHandledReset) {
        lastHandledReset = resetSignalRef.current;
        targetPosX = 0;
        targetPosY = 0;
        targetRollZ = 0;
        targetScale = 1.0;
        dragRotX = 0;
      }

      // Hand gesture vs mouse/touch drag integration
      const hand = handTelemetryRef.current;
      let desiredRotX = dragRotX;
      let desiredRotY = dragRotY + elapsed * 0.14;
      let desiredScale = targetScale;
      let desiredRollZ = targetRollZ;
      let desiredCompression = 0;

      if (hand.pendingMoveX !== 0 || hand.pendingMoveY !== 0) {
        targetPosX = THREE.MathUtils.clamp(targetPosX + hand.pendingMoveX, -2.3, 2.3);
        targetPosY = THREE.MathUtils.clamp(targetPosY + hand.pendingMoveY, -1.25, 1.25);
        hand.pendingMoveX = 0;
        hand.pendingMoveY = 0;
      }

      if (hand.handDetected) {
        if (hand.gesture === "open_palm" || hand.gesture === "palm_hold") {
          desiredRotY = hand.palmX * 1.6 + elapsed * 0.1;
          desiredRotX = THREE.MathUtils.clamp(-hand.palmY * 1.1, -1.25, 1.25);
        }
        if (hand.gesture === "pinch") {
          targetScale = hand.pinchScale;
          desiredScale = hand.pinchScale;
        }
        if (hand.gesture === "two_hand_zoom") {
          targetScale = hand.pinchScale;
          desiredScale = hand.pinchScale;
          targetRollZ = hand.rollZ;
          desiredRollZ = hand.rollZ;
        }
        if (hand.compressed) {
          desiredCompression = 1.0;
        }
      }

      const desiredPosX = targetPosX;
      const desiredPosY = targetPosY;

      currentPosX = THREE.MathUtils.damp(currentPosX, desiredPosX, 8.5, delta);
      currentPosY = THREE.MathUtils.damp(currentPosY, desiredPosY, 8.5, delta);
      currentRotX = THREE.MathUtils.damp(currentRotX, desiredRotX, 5.5, delta);
      currentRotY = THREE.MathUtils.damp(currentRotY, desiredRotY, 5.5, delta);
      currentRollZ = THREE.MathUtils.damp(currentRollZ, desiredRollZ, 6.0, delta);
      currentScale = THREE.MathUtils.damp(currentScale, desiredScale, 6.5, delta);
      currentCompression = THREE.MathUtils.damp(currentCompression, desiredCompression, 8.0, delta);

      orbGroup.position.set(currentPosX, currentPosY, 0);
      orbGroup.rotation.set(currentRotX, currentRotY, currentRollZ);
      orbGroup.scale.setScalar(currentScale);

      // Update shaders
      coreMat.uniforms.uTime.value = elapsed;
      coreMat.uniforms.uAudioLevel.value = smoothLevel;
      coreMat.uniforms.uBass.value = smoothBass;
      coreMat.uniforms.uMid.value = smoothMid;
      coreMat.uniforms.uTreble.value = smoothTreble;
      coreMat.uniforms.uCompression.value = currentCompression;
      coreMat.uniforms.uStateWeights.value.copy(wState);

      shellMat.uniforms.uTime.value = elapsed;
      shellMat.uniforms.uAudioLevel.value = smoothLevel;
      shellMat.uniforms.uCompression.value = currentCompression;
      shellMat.uniforms.uStateWeights.value.copy(wState);

      particleMat.uniforms.uTime.value = elapsed;
      particleMat.uniforms.uAudioLevel.value = smoothLevel;
      particleMat.uniforms.uCompression.value = currentCompression;
      particleMat.uniforms.uStateWeights.value.copy(wState);

      // Gimbal ring rotation
      const ringSpeed = 0.25 + wState.z * 0.9 + smoothLevel * 0.8;
      ring1.rotation.z += delta * ringSpeed * 0.65;
      ring2.rotation.z -= delta * ringSpeed * 0.5;
      ring3.rotation.y += delta * ringSpeed * 0.38;

      // Spectrum visualizer ring update
      const vizTarget = visualizerModeRef.current ? 1 : 0;
      currentVisualizerBlend = THREE.MathUtils.damp(currentVisualizerBlend, vizTarget, 7, delta);
      spectrumRing.visible = currentVisualizerBlend > 0.02;
      if (spectrumRing.visible) {
        const radius = 2.15;
        for (let i = 0; i < barCount; i++) {
          const a = (i / barCount) * Math.PI * 2;
          const mirrorIdx = i < barCount / 2 ? i : barCount - 1 - i;
          const binVal = activeAnalyser ? activeBins[mirrorIdx % activeBins.length] / 255 : 0;
          const idleHarmonic =
            (Math.sin(elapsed * 2.8 + i * 0.35) * 0.5 + 0.5) * (activeAnalyser ? 0.22 : 0.65);
          const heightScale =
            (0.22 + binVal * 5.8 + idleHarmonic) * currentVisualizerBlend;
          _vec3.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
          _euler.set(0, 0, a - Math.PI * 0.5);
          _quat.setFromEuler(_euler);
          _scaleVec.set(1, Math.max(0.05, heightScale), 1);
          _mat4.compose(_vec3, _quat, _scaleVec);
          spectrumRing.setMatrixAt(i, _mat4);
        }
        spectrumRing.instanceMatrix.needsUpdate = true;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("dblclick", onDoubleClick);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);

      coreGeo.dispose();
      coreMat.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      ring1Geo.dispose();
      ring2Geo.dispose();
      ring3Geo.dispose();
      ringMat.dispose();
      tickGeo.dispose();
      tickMat.dispose();
      barGeo.dispose();
      barMat.dispose();
      scene.environment?.dispose();
      renderer.dispose();
    };
  }, [ambientAnalyserRef, handTelemetryRef, inputAnalyserRef, outputAnalyserRef]);

  if (webglFailed) {
    const palette = THEMES[theme];
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#04080f]">
        <div
          className="w-72 h-72 rounded-full flex items-center justify-center border"
          style={{
            borderColor: palette.accentHex,
            background: `radial-gradient(circle, ${palette.glowRgba} 0%, rgba(4,8,15,0.95) 70%)`,
          }}
        >
          <span className="font-display text-sm tracking-widest text-slate-200">
            CORE STANDBY (2D FALLBACK)
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      aria-label="Interactive 3D AI Energy Orb"
    />
  );
}
