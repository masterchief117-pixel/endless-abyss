console.log("ENGINE_FIX_LOADED_V2");

import * as THREE from 'three/webgpu';
import { normalView, positionViewDirection, vec3, vec4 } from 'three/tsl';

const API_URL = 'universe_api.php';
const API_CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const API_LOG_CACHE_TTL_MS = 60 * 1000;
const API_SEARCH_CACHE_TTL_MS = 30 * 1000;
const LY_IN_KM = 9.46073047258e12;
const AU_IN_KM = 149597870.7;
const MPC_IN_KM = 3.08567758149e19;
const MIN_SCALE_KM = 6371;
const MAX_SCALE_KM = 46.5e9 * LY_IN_KM;
const CAMERA_ANCHORS = [
    { zoom: 0, distance: 4.2 },
    { zoom: 0.22, distance: 34 },
    { zoom: 0.48, distance: 180 },
    { zoom: 0.78, distance: 650 },
    { zoom: 1, distance: 2200 },
];
const $ = (id) => document.getElementById(id);

let canvas = $('universe-canvas');
const rendererBadge = $('renderer-badge');
const rendererLabel = $('renderer-label');
const loadError = $('load-error');
const loadErrorMessage = $('load-error-message');
const scaleSlider = $('cosmic-slider');
const galaxyList = $('galaxy-list');
const galaxySelect = $('galaxy-select');
const systemSelect = $('system-select');
const planetSelect = $('planet-select');
const catalogPicker = $('catalog-picker');
const changeGalaxyButton = $('btn-change-galaxy');
const selectSystemButton = $('btn-select-system');
const closeCatalogPickerButton = $('close-catalog-picker');
const generateSystemButton = $('generate-system');
const catalogStatus = $('catalog-status');
const catalogCount = $('catalog-count');
const starHoverTooltip = $('star-hover-tooltip');
const logSection = $('log-section');
const logForm = $('log-form');
const observatoryLogs = $('observatory-logs');
const overlayToggle = $('overlay-toggle');
const esiTrack = document.querySelector('.esi-track');
const inspectorPanel = $('inspector-panel');
const breadcrumbs = $('breadcrumbs');
const searchButton = $('btn-search');
const searchModal = $('search-modal');
const searchInput = $('search-input');
const searchResults = $('search-results');
const habitableZoneButton = $('btn-habitable');
const nasaSyncButton = $('btn-sync-nasa');
const nasaSyncToast = $('nasa-sync-toast');
const nasaSyncMessage = $('nasa-sync-message');
const nasaSyncDetail = $('nasa-sync-detail');
const resetUniverseButton = $('btn-reset-universe');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x040712);
const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.01, 1e9);
camera.position.set(0, 0, CAMERA_ANCHORS[0].distance);

const universeRoot = new THREE.Group();
scene.add(universeRoot);
const persistentStarfield = new THREE.Group();
persistentStarfield.renderOrder = -1000;
scene.add(persistentStarfield);

const ambientLight = new THREE.AmbientLight(0x8293c6, 0.8);
const keyLight = new THREE.DirectionalLight(0xffe6c6, 2.5);
keyLight.position.set(-4, 3, 5);
const planetKeyLight = new THREE.DirectionalLight(0xfff3df, 3.4);
planetKeyLight.position.set(-4.5, 2.8, 5.5);
planetKeyLight.visible = false;
const planetRimLight = new THREE.DirectionalLight(0x72aaff, 0.72);
planetRimLight.position.set(3.5, 1.2, -4.5);
planetRimLight.visible = false;
scene.add(ambientLight, keyLight, planetKeyLight, planetRimLight);

const planetaryLayer = new THREE.Group();
const systemLayer = new THREE.Group();
const galacticLayer = new THREE.Group();
const localGroupLayer = new THREE.Group();
const cosmicLayer = new THREE.Group();
universeRoot.add(planetaryLayer, systemLayer, galacticLayer, localGroupLayer, cosmicLayer);

let renderer = null;
let rendererReady = false;
let zoomProgress = 0;
let targetZoom = 0;
let previousFrameTime = 0;
let elapsedTime = 0;
let previousHudZoom = -1;
let galaxies = [];
let starSystems = [];
let planets = [];
let galaxyRequestId = 0;
let systemRequestId = 0;
let planetRequestId = 0;
let selectedGalaxy = null;
let selectedSystem = null;
let selectedPlanet = null;
let planetSurface = null;
let planetSurfaceTextures = [];
let systemPlanetTextures = [];
let planetCloudLayer = null;
let planetMoonOrbits = [];
let planetOverlay = null;
let terminatorLine = null;
let planetOrbitMode = false;
let planetCameraYaw = 0;
let planetCameraPitch = 0.14;
let planetCameraDistance = 4.2;
let cameraMinDistance = CAMERA_ANCHORS[0].distance;
let cameraMaxDistance = CAMERA_ANCHORS[1].distance;
let tierTransitionTimer = null;
let pendingTierDirection = null;
let tierTransitionInProgress = false;
let systemLoadPromise = null;
let axialTiltDegrees = 23.44;
let systemOrbitRecords = [];
let habitableZoneGroup = null;
let habitableZoneEnabled = false;
let activeSpectrum = 'visible';
let catalogPickerTrigger = null;
let galaxyDisk = null;
let galaxySystemsGroup = null;
let galaxySystemPoints = null;
let missionTrajectoryGroup = null;
let missionTrajectoryCurve = null;
let missionTrajectoryBeacon = null;
let groupHitTargets = [];
let planetHitTargets = [];
let systemHitTargets = [];
let resizeObserver = null;
let searchRequestId = 0;
let searchDebounce = null;
const apiGetCache = new Map();
let nasaSyncToastTimer = null;
let nasaSyncHideTimer = null;
const cameraFocus = new THREE.Vector3();
const targetCameraFocus = new THREE.Vector3();
const cameraDirection = new THREE.Vector3(0, 0, 1);

const raycaster = new THREE.Raycaster();
raycaster.params.Points.threshold = 3.6;
const pointerNdc = new THREE.Vector2();
const activePointers = new Map();
const galaxyPickerTargets = [];
const staticGlowTexture = createGlowTexture();

function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
}

function getStarTemperatureColor(temperature) {
    const stops = [
        [3000, 0xff6848],
        [4000, 0xff985b],
        [5200, 0xffd36e],
        [6200, 0xfff0c7],
        [8000, 0xf3f5ff],
        [12000, 0xcad7ff],
        [30000, 0x8bb8ff],
    ];
    const value = Number(temperature);
    if (!Number.isFinite(value) || value <= stops[0][0]) {
        return new THREE.Color(stops[0][1]);
    }
    for (let index = 1; index < stops.length; index += 1) {
        if (value <= stops[index][0]) {
            const [lowTemperature, lowColor] = stops[index - 1];
            const [highTemperature, highColor] = stops[index];
            return new THREE.Color(lowColor).lerp(
                new THREE.Color(highColor),
                (value - lowTemperature) / (highTemperature - lowTemperature)
            );
        }
    }
    return new THREE.Color(stops[stops.length - 1][1]);
}

function seededRandom(seed) {
    let value = (Number(seed) >>> 0) || 1;
    return function () {
        value = (value * 1664525 + 1013904223) >>> 0;
        return value / 4294967296;
    };
}

function createDemoGalaxy() {
    return {
        id: -1,
        name: 'Milky Way',
        type: 'Spiral',
        distance_mly: 0.000026,
        diameter_kly: 100,
        star_count_billions: 400,
        color_hex: '#72a9ff',
        coord_x: 0.02,
        coord_y: 0.01,
        coord_z: -0.01,
        description: 'Local in-memory demo catalog; not a database record.',
        isDemo: true,
    };
}

function createDemoPlanets(system) {
    const systemId = Number(system.id) || 1;
    const planetRows = [
        {
            name: 'Demo Earth',
            planet_type: 'Terrestrial',
            radius_earth: 1,
            mass_earth: 1,
            orbital_period_days: 365.25,
            distance_au: 1,
            temp_kelvin: 288,
            habitability_score: 0.95,
            has_rings: 0,
            atmosphere_json: { status: 'simulated', composition: 'Nitrogen and oxygen' },
        },
        {
            name: 'Demo Mars',
            planet_type: 'Terrestrial',
            radius_earth: 0.53,
            mass_earth: 0.107,
            orbital_period_days: 687,
            distance_au: 1.52,
            temp_kelvin: 210,
            habitability_score: 0.42,
            has_rings: 0,
            atmosphere_json: { status: 'simulated', composition: 'Thin carbon dioxide' },
        },
        {
            name: 'Demo Jupiter',
            planet_type: 'Gas Giant',
            radius_earth: 11.2,
            mass_earth: 317.8,
            orbital_period_days: 4332.6,
            distance_au: 5.2,
            temp_kelvin: 125,
            habitability_score: 0.08,
            has_rings: 1,
            atmosphere_json: { status: 'simulated', composition: 'Hydrogen and helium' },
        },
    ];

    return planetRows.map((planet, index) => ({
        ...planet,
        id: -(Math.abs(systemId) * 10 + index + 1),
        system_id: systemId,
        texture_seed: Math.abs(systemId) * 100 + index + 1,
        lore: 'Locally generated demo data; not sourced from the astronomy database.',
        isDemo: true,
    }));
}

function createDemoSystems(galaxy) {
    const galaxyId = Number(galaxy.id) || -1;
    return [
        {
            id: -1,
            galaxy_id: galaxyId,
            name: 'Local Demo System',
            spectral_class: 'G',
            distance_ly: 4.24,
            temp_kelvin: 5778,
            x: 14000,
            y: 8000,
            z: 1000,
        },
        {
            id: -2,
            galaxy_id: galaxyId,
            name: 'Demo Red Dwarf',
            spectral_class: 'M',
            distance_ly: 16.5,
            temp_kelvin: 3200,
            x: -22000,
            y: 14000,
            z: 5000,
        },
    ].map((system) => {
        const demoSystem = { ...system, isDemo: true };
        demoSystem.demoPlanets = createDemoPlanets(demoSystem);
        return demoSystem;
    });
}

function showFieldNotesMessage(message) {
    observatoryLogs.textContent = '';
    const item = document.createElement('li');
    item.className = 'field-note-empty';
    item.textContent = message;
    observatoryLogs.appendChild(item);
}

function setFieldNotesDisabled(disabled) {
    Array.from(logForm.elements).forEach((element) => {
        element.disabled = disabled;
    });
}

function setRendererStatus(message, state) {
    rendererLabel.textContent = message;
    rendererBadge.classList.toggle('is-ready', state === 'ready');
    rendererBadge.classList.toggle('is-error', state === 'error');
}

function setCatalogStatus(message, isError = false) {
    catalogStatus.textContent = message;
    catalogStatus.classList.toggle('is-error', isError);
}

function apiAction(url) {
    return new URL(url, document.baseURI).searchParams.get('action') || '';
}

function emptyApiResponse(url) {
    switch (apiAction(url)) {
        case 'galaxies':
        case 'get_galaxies':
            return { galaxies: [] };
        case 'systems':
        case 'get_systems':
            return { galaxy: null, star_systems: [] };
        case 'planets':
        case 'get_planets':
            return { star_system: null, planets: [] };
        case 'logs':
        case 'get_logs':
            return { logs: [] };
        case 'search':
            return { results: [] };
        case 'planet':
        case 'get_planet':
            return { planet: null };
        default:
            return {};
    }
}

function apiCacheTtl(url) {
    const action = apiAction(url);
    if (action === 'logs' || action === 'get_logs') {
        return API_LOG_CACHE_TTL_MS;
    }
    if (action === 'search') {
        return API_SEARCH_CACHE_TTL_MS;
    }
    return API_CATALOG_CACHE_TTL_MS;
}

function responseArray(payload, property) {
    return Array.isArray(payload[property]) ? payload[property] : [];
}

function invalidateApiCache(action, parameter, value) {
    if (!action) {
        apiGetCache.clear();
        return;
    }
    for (const key of apiGetCache.keys()) {
        const requestUrl = new URL(key);
        if (requestUrl.searchParams.get('action') === action &&
            (value === undefined || requestUrl.searchParams.get(parameter) === String(value))) {
            apiGetCache.delete(key);
        }
    }
}

async function requestJson(url, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const cacheKey = method === 'GET' ? new URL(url, document.baseURI).href : null;
    const cached = cacheKey ? apiGetCache.get(cacheKey) : null;
    if (cached && (cached.promise || cached.expiresAt > Date.now())) {
        return cached.promise || cached.payload;
    }
    if (cached) {
        apiGetCache.delete(cacheKey);
    }

    const cacheEntry = cacheKey ? { promise: null, payload: null, expiresAt: 0 } : null;
    const pendingRequest = (async () => {
        const response = await fetch(url, options);
        const body = await response.text();
        let payload;
        if (!body.trim()) {
            if (!response.ok) {
                throw new Error(`The astronomy request failed (HTTP ${response.status}).`);
            }
            if (method !== 'GET') {
                throw new Error('The astronomy API returned an empty response.');
            }
            payload = emptyApiResponse(url);
        } else {
            try {
                payload = JSON.parse(body);
            } catch (error) {
                throw new Error('The astronomy API returned unreadable JSON.');
            }
        }

        if (!response.ok) {
            throw new Error(payload.error || 'The astronomy request could not be completed.');
        }
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new Error('The astronomy API returned an invalid response.');
        }
        return payload;
    })();

    if (cacheKey) {
        cacheEntry.promise = pendingRequest;
        apiGetCache.set(cacheKey, cacheEntry);
    }

    try {
        const payload = await pendingRequest;
        if (cacheKey && apiGetCache.get(cacheKey) === cacheEntry) {
            cacheEntry.promise = null;
            cacheEntry.payload = payload;
            cacheEntry.expiresAt = Date.now() + apiCacheTtl(url);
        }
        return payload;
    } catch (error) {
        if (cacheKey && apiGetCache.get(cacheKey) === cacheEntry) {
            apiGetCache.delete(cacheKey);
        }
        console.error(`Astronomy API request failed (${method} ${url}).`, error);
        throw error;
    }
}

function makeCanvas(width, height) {
    const textureCanvas = document.createElement('canvas');
    textureCanvas.width = width;
    textureCanvas.height = height;
    return { canvas: textureCanvas, context: textureCanvas.getContext('2d') };
}

function createGlowTexture() {
    const { canvas: glowCanvas, context } = makeCanvas(128, 128);
    const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.12, 'rgba(255,255,255,0.92)');
    gradient.addColorStop(0.34, 'rgba(177,208,255,0.42)');
    gradient.addColorStop(1, 'rgba(102,144,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);

    const texture = new THREE.CanvasTexture(glowCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function createAtmosphereMaterial(colorHex) {
    const atmosphere = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
    });
    const glow = normalView.dot(positionViewDirection).oneMinus().max(0).pow(3.2);
    const color = new THREE.Color(colorHex);
    atmosphere.colorNode = vec4(
        vec3(color.r, color.g, color.b),
        glow.mul(0.82)
    );
    return atmosphere;
}

function paletteForPlanet(planet) {
    const name = String(planet.name || '').toLowerCase();
    if (name.includes('earth')) {
        return { ocean: '#123d69', land: ['#3b7657', '#8a9b5b', '#a99161'], cloud: '#d8e6e5' };
    }
    if (name.includes('mars')) {
        return { ocean: '#432824', land: ['#a94e32', '#c17849', '#693c31'], cloud: '#d6a17f' };
    }
    if (name.includes('venus')) {
        return { ocean: '#9b6430', land: ['#b77c39', '#e4bd70', '#825027'], cloud: '#f5d995' };
    }
    if (name.includes('mercury')) {
        return { ocean: '#42454d', land: ['#676b70', '#8b8880', '#4b4d52'], cloud: '#c4c0b4' };
    }
    if (name.includes('jupiter')) {
        return {
            ocean: '#8a4c34',
            land: ['#e7bd87', '#d28a5e', '#f0d7a3'],
            cloud: '#f6e1bb',
            bands: ['#a96343', '#dfb982', '#f0d4a5', '#bb7655'],
        };
    }
    if (name.includes('saturn')) {
        return {
            ocean: '#80653e',
            land: ['#d9c18b', '#bda16c', '#e8d8ae'],
            cloud: '#f2e3bf',
            bands: ['#b99b63', '#e0cf9c', '#c4a873', '#eadcb2'],
        };
    }
    switch (planet.planet_type) {
        case 'Gas Giant':
            return {
                ocean: '#704b3a',
                land: ['#d8b27f', '#b67a5e', '#ead5ae'],
                cloud: '#f0dfc0',
                bands: ['#a86d4e', '#d9b786', '#bd8b68', '#ead4af'],
            };
        case 'Ice Giant':
            return { ocean: '#125a8a', land: ['#3d9ac0', '#62bfd1', '#a0e2e8'], cloud: '#d3f4f3' };
        case 'Lava World':
            return { ocean: '#190d16', land: ['#9e3020', '#e05b25', '#ffad45'], cloud: '#ffcf70' };
        case 'Super-Earth':
            return { ocean: '#153c59', land: ['#537858', '#9c8057', '#485d65'], cloud: '#dae8e7' };
        default:
            return { ocean: '#1b3c58', land: ['#597c5c', '#9b8b62', '#4b6f73'], cloud: '#d4e4e6' };
    }
}

function rgbFromHex(hex) {
    const value = Number.parseInt(String(hex).replace('#', ''), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function createRingTexture(seed, colorHex) {
    const { canvas, context } = makeCanvas(256, 256);
    const image = context.createImageData(canvas.width, canvas.height);
    const random = seededRandom(seed);
    const bands = Array.from({ length: 96 }, () => random());
    const baseColor = rgbFromHex(colorHex);
    const center = (canvas.width - 1) / 2;
    for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
            const radius = Math.sqrt((x - center) ** 2 + (y - center) ** 2) / center;
            const bandIndex = Math.min(bands.length - 1, Math.floor(radius * bands.length));
            const band = bands[bandIndex];
            const offset = (y * canvas.width + x) * 4;
            const brightness = 0.62 + band * 0.48;
            image.data[offset] = baseColor[0] * brightness;
            image.data[offset + 1] = baseColor[1] * brightness;
            image.data[offset + 2] = baseColor[2] * brightness;
            image.data[offset + 3] = radius > 0.45 && radius < 0.99
                ? 70 + band * 160
                : 0;
        }
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

function drawIrregularLand(context, random, palette, count, width, height) {
    for (let index = 0; index < count; index += 1) {
        const centerX = random() * width;
        const centerY = 35 + random() * (height - 70);
        const radiusX = 12 + random() * 88;
        const radiusY = 8 + random() * 42;
        const vertices = 9 + Math.floor(random() * 10);
        context.save();
        context.translate(centerX, centerY);
        context.rotate((random() - 0.5) * 0.4);
        context.scale(radiusX, radiusY);
        context.beginPath();
        for (let point = 0; point <= vertices; point += 1) {
            const angle = (point / vertices) * Math.PI * 2;
            const distance = 0.65 + random() * 0.42;
            const x = Math.cos(angle) * distance;
            const y = Math.sin(angle) * distance;
            if (point === 0) {
                context.moveTo(x, y);
            } else {
                context.lineTo(x, y);
            }
        }
        context.closePath();
        context.fillStyle = palette.land[Math.floor(random() * palette.land.length)];
        context.fill();
        context.restore();
    }
}

function drawGasBands(context, random, palette, width, height) {
    context.fillStyle = palette.ocean;
    context.fillRect(0, 0, width, height);
    let y = 0;
    while (y < height) {
        const bandHeight = 8 + random() * 35;
        context.beginPath();
        context.moveTo(0, y);
        for (let x = 0; x <= width; x += 16) {
            const wave = Math.sin(x * 0.012 + y * 0.05) * 3 + Math.sin(x * 0.031 + y) * 1.8;
            context.lineTo(x, y + wave);
        }
        for (let x = width; x >= 0; x -= 16) {
            const wave = Math.sin(x * 0.012 + y * 0.05) * 3 + Math.sin(x * 0.031 + y) * 1.8;
            context.lineTo(x, y + bandHeight + wave);
        }
        context.closePath();
        context.fillStyle = palette.land[Math.floor(random() * palette.land.length)];
        context.globalAlpha = 0.54 + random() * 0.4;
        context.fill();
        y += bandHeight;
    }
    context.globalAlpha = 1;
}

function drawCraters(context, random, width, height) {
    for (let index = 0; index < 115; index += 1) {
        const x = random() * width;
        const y = random() * height;
        const radius = 2 + random() * 18;
        context.beginPath();
        context.ellipse(x, y, radius, radius * (0.32 + random() * 0.18), 0, 0, Math.PI * 2);
        context.fillStyle = `rgba(15, 20, 28, ${0.08 + random() * 0.18})`;
        context.fill();
        context.beginPath();
        context.ellipse(x - radius * 0.12, y - radius * 0.1, radius * 0.78, radius * 0.22, 0, Math.PI, Math.PI * 2);
        context.strokeStyle = 'rgba(235, 224, 204, 0.18)';
        context.lineWidth = 1.4;
        context.stroke();
    }
}

function drawLavaFissures(context, random, width, height) {
    for (let index = 0; index < 48; index += 1) {
        let x = random() * width;
        let y = random() * height;
        context.beginPath();
        context.moveTo(x, y);
        const length = 20 + random() * 120;
        for (let step = 0; step < 8; step += 1) {
            x += (random() - 0.5) * 22;
            y += length / 8;
            context.lineTo(x, y);
        }
        context.strokeStyle = random() > 0.5 ? '#ffb341' : '#f45124';
        context.lineWidth = 1 + random() * 2.2;
        context.shadowBlur = 10;
        context.shadowColor = '#ff4b1f';
        context.stroke();
    }
    context.shadowBlur = 0;
}

function latticeHash(x, y, z, seed) {
    let value = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^
        Math.imul(z, 2246822519) ^ Math.imul(seed, 3266489917);
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function noise3D(x, y, z, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const smooth = (value) => value * value * (3 - 2 * value);
    const fx = smooth(x - ix);
    const fy = smooth(y - iy);
    const fz = smooth(z - iz);
    const lerp = (a, b, amount) => a + (b - a) * amount;
    const n000 = latticeHash(ix, iy, iz, seed);
    const n100 = latticeHash(ix + 1, iy, iz, seed);
    const n010 = latticeHash(ix, iy + 1, iz, seed);
    const n110 = latticeHash(ix + 1, iy + 1, iz, seed);
    const n001 = latticeHash(ix, iy, iz + 1, seed);
    const n101 = latticeHash(ix + 1, iy, iz + 1, seed);
    const n011 = latticeHash(ix, iy + 1, iz + 1, seed);
    const n111 = latticeHash(ix + 1, iy + 1, iz + 1, seed);
    const lower = lerp(lerp(n000, n100, fx), lerp(n010, n110, fx), fy);
    const upper = lerp(lerp(n001, n101, fx), lerp(n011, n111, fx), fy);
    return lerp(lower, upper, fz);
}

function fbm3D(x, y, z, seed, octaves = 4) {
    let value = 0;
    let amplitude = 0.5;
    let totalAmplitude = 0;
    let frequency = 1;
    for (let octave = 0; octave < octaves; octave += 1) {
        value += noise3D(x * frequency, y * frequency, z * frequency, seed + octave * 17) * amplitude;
        totalAmplitude += amplitude;
        frequency *= 2.03;
        amplitude *= 0.5;
    }
    return value / totalAmplitude;
}

function blendRgb(start, end, amount) {
    const blend = clamp(amount, 0, 1);
    return [
        start[0] + (end[0] - start[0]) * blend,
        start[1] + (end[1] - start[1]) * blend,
        start[2] + (end[2] - start[2]) * blend,
    ];
}

function createPlanetTextureMaps(planet, size = 1024) {
    const width = size;
    const height = Math.floor(size / 2);
    const planetType = String(planet.planet_type || 'Terrestrial');
    const lowerName = String(planet.name || '').toLowerCase();
    const seed = Number(planet.texture_seed || planet.id || 12) >>> 0;
    const palette = paletteForPlanet(planet);
    const isGas = planetType === 'Gas Giant' || planetType === 'Ice Giant';
    const isIceGiant = planetType === 'Ice Giant';
    const isJupiter = lowerName.includes('jupiter');
    const isLava = planetType === 'Lava World' || lowerName.includes('lava');
    const isMars = lowerName.includes('mars');
    const isVenus = lowerName.includes('venus');
    const canvases = Array.from({ length: 5 }, () => makeCanvas(width, height));
    const images = canvases.map(({ context }) => context.createImageData(width, height));
    const ocean = rgbFromHex(palette.ocean);
    const lowland = rgbFromHex(palette.land[0]);
    const highland = rgbFromHex(palette.land[1]);
    const mountain = rgbFromHex(palette.land[2]);
    const gasBands = (palette.bands || palette.land).map(rgbFromHex);

    for (let y = 0; y < height; y += 1) {
        const latitude = (0.5 - (y + 0.5) / height) * Math.PI;
        const cosLatitude = Math.cos(latitude);
        const sy = Math.sin(latitude);
        for (let x = 0; x < width; x += 1) {
            const longitude = ((x + 0.5) / width) * Math.PI * 2;
            const sx = cosLatitude * Math.cos(longitude);
            const sz = cosLatitude * Math.sin(longitude);
            const index = (y * width + x) * 4;
            const baseNoise = fbm3D(sx * 2.8, sy * 2.8, sz * 2.8, seed, 4);
            const detailNoise = fbm3D(sx * 11, sy * 11, sz * 11, seed + 41, 2);
            let color;
            let elevation = baseNoise * 0.78 + detailNoise * 0.22;
            let roughness = 220;
            let emissive = [0, 0, 0];

            if (isGas) {
                const warp = fbm3D(sx * 3, sy * 3, sz * 3, seed + 7, 3) - 0.5;
                const bands = Math.sin((sy * 10 + warp * 1.8) * Math.PI) * 0.5 + 0.5;
                const swirl = detailNoise;
                if (isIceGiant) {
                    color = blendRgb(rgbFromHex('#125a8a'), rgbFromHex('#a0e2e8'), bands * 0.76 + swirl * 0.24);
                } else {
                    const bandIndex = Math.floor((bands * 0.78 + swirl * 0.22) * (gasBands.length - 1));
                    const nextBand = (bandIndex + 1) % gasBands.length;
                    const bandBlend = bands * 0.52 + swirl * 0.48;
                    color = blendRgb(gasBands[bandIndex], gasBands[nextBand], bandBlend);
                }
                elevation = 95 + swirl * 105;
                if (isJupiter) {
                    const storm = Math.exp(-(((sx + 0.34) ** 2) * 42 + ((sy + 0.18) ** 2) * 70 + ((sz - 0.86) ** 2) * 18));
                    color = blendRgb(color, [194, 79, 48], storm * 0.96);
                    elevation += storm * 48;
                }
                roughness = 190 + swirl * 45;
            } else if (isLava) {
                const ridge = Math.abs(fbm3D(sx * 6, sy * 6, sz * 6, seed + 19, 3) - 0.5);
                if (ridge < 0.055) {
                    const heat = 1 - ridge / 0.055;
                    color = [255, 75 + heat * 135, 14 + heat * 35];
                    emissive = [255, 65 + heat * 145, 8];
                    elevation = 50;
                    roughness = 145;
                } else {
                    const rock = 28 + baseNoise * 60;
                    color = [rock * 1.18, rock * 0.9, rock * 0.83];
                    elevation = 65 + baseNoise * 165;
                    roughness = 242;
                }
            } else if (isMars || isVenus) {
                const craterNoise = Math.abs(detailNoise - 0.5);
                color = blendRgb(lowland, highland, elevation);
                if (craterNoise < 0.045) {
                    color = blendRgb(color, [60, 48, 42], 1 - craterNoise / 0.045);
                }
                if (Math.abs(sy) > 0.91 && isMars) {
                    color = blendRgb(color, [226, 218, 204], (Math.abs(sy) - 0.91) * 8);
                }
                elevation = 72 + elevation * 150;
                roughness = 238;
            } else if (Math.abs(sy) > 0.88 - detailNoise * 0.06) {
                color = [231, 240, 248];
                elevation = 165;
                roughness = 135;
            } else if (elevation < 0.49) {
                color = blendRgb(ocean, rgbFromHex('#2e85ab'), elevation / 0.49);
                elevation = 92;
                roughness = 48;
            } else {
                const land = (elevation - 0.49) / 0.51;
                color = land < 0.12
                    ? blendRgb([191, 176, 127], lowland, land / 0.12)
                    : land < 0.7
                        ? blendRgb(lowland, highland, (land - 0.12) / 0.58)
                        : blendRgb(highland, mountain, (land - 0.7) / 0.3);
                elevation = 110 + land * 140;
                roughness = 215;
            }

            const textureValues = [
                [color[0], color[1], color[2], 255],
                [elevation, elevation, elevation, 255],
                [128, 128, 255, 255],
                [roughness, roughness, roughness, 255],
                [emissive[0], emissive[1], emissive[2], 255],
            ];
            textureValues.forEach((rgba, mapIndex) => {
                for (let channel = 0; channel < 4; channel += 1) {
                    images[mapIndex].data[index + channel] = rgba[channel];
                }
            });
        }
    }

    const bumpData = images[1].data;
    const normalData = images[2].data;
    for (let y = 0; y < height; y += 1) {
        const aboveY = Math.max(0, y - 1);
        const belowY = Math.min(height - 1, y + 1);
        for (let x = 0; x < width; x += 1) {
            const leftX = (x - 1 + width) % width;
            const rightX = (x + 1) % width;
            const index = (y * width + x) * 4;
            const leftHeight = bumpData[(y * width + leftX) * 4] / 255;
            const rightHeight = bumpData[(y * width + rightX) * 4] / 255;
            const aboveHeight = bumpData[(aboveY * width + x) * 4] / 255;
            const belowHeight = bumpData[(belowY * width + x) * 4] / 255;
            let nx = (leftHeight - rightHeight) * 1.8;
            let ny = (aboveHeight - belowHeight) * 1.8;
            let nz = 1;
            const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
            nx /= length;
            ny /= length;
            nz /= length;
            normalData[index] = (nx * 0.5 + 0.5) * 255;
            normalData[index + 1] = (ny * 0.5 + 0.5) * 255;
            normalData[index + 2] = (nz * 0.5 + 0.5) * 255;
            normalData[index + 3] = 255;
        }
    }

    const textures = canvases.map(({ context, canvas }, index) => {
        context.putImageData(images[index], 0, 0);
        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.anisotropy = 8;
        return texture;
    });
    textures[0].colorSpace = THREE.SRGBColorSpace;
    textures[4].colorSpace = THREE.SRGBColorSpace;
    return {
        map: textures[0],
        bumpMap: textures[1],
        normalMap: textures[2],
        roughnessMap: textures[3],
        emissiveMap: isLava ? textures[4] : null,
        all: textures,
    };
}

function createCloudTexture(seed, size = 512) {
    const { canvas: cloudCanvas, context } = makeCanvas(size, Math.floor(size / 2));
    const image = context.createImageData(cloudCanvas.width, cloudCanvas.height);
    for (let y = 0; y < cloudCanvas.height; y += 1) {
        const latitude = (0.5 - (y + 0.5) / cloudCanvas.height) * Math.PI;
        const cosLatitude = Math.cos(latitude);
        const sy = Math.sin(latitude);
        for (let x = 0; x < cloudCanvas.width; x += 1) {
            const longitude = ((x + 0.5) / cloudCanvas.width) * Math.PI * 2;
            const value = fbm3D(
                cosLatitude * Math.cos(longitude) * 4,
                sy * 4,
                cosLatitude * Math.sin(longitude) * 4,
                seed + 99,
                4
            );
            const offset = (y * cloudCanvas.width + x) * 4;
            const alpha = clamp((value - 0.52) * 850, 0, 215);
            image.data[offset] = 241;
            image.data[offset + 1] = 247;
            image.data[offset + 2] = 255;
            image.data[offset + 3] = alpha;
        }
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(cloudCanvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

function disposeGroup(group) {
    const geometries = new Set();
    const materials = new Set();
    group.traverse((object) => {
        if (object.geometry) {
            geometries.add(object.geometry);
        }
        if (object.material) {
            const list = Array.isArray(object.material) ? object.material : [object.material];
            list.forEach((material) => materials.add(material));
        }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    group.clear();
}

function createPlanetCloseup(planet) {
    const systemPlanetTargets = planetHitTargets.filter((target) => target.userData.systemViewPlanet);
    disposeGroup(planetaryLayer);
    planetSurfaceTextures.forEach((texture) => texture.dispose());
    planetSurfaceTextures = [];
    planetCloudLayer = null;
    planetMoonOrbits = [];
    planetOverlay = null;
    terminatorLine = null;
    planetHitTargets = systemPlanetTargets;
    if (!planet) {
        planetSurface = null;
        planetOrbitMode = false;
        planetKeyLight.visible = false;
        planetRimLight.visible = false;
        overlayToggle.hidden = true;
        overlayToggle.setAttribute('aria-pressed', 'false');
        overlayToggle.textContent = 'Axial tilt & orbit overlay';
        return;
    }

    const radiusEarth = Number(planet.radius_earth) || 1;
    const displayRadius = clamp(Math.pow(radiusEarth, 0.28), 0.62, 1.5);
    planetKeyLight.visible = true;
    planetRimLight.visible = true;
    const group = new THREE.Group();
    const geometry = new THREE.SphereGeometry(displayRadius, 112, 80);
    const maps = createPlanetTextureMaps(planet, 1024);
    planetSurfaceTextures.push(...maps.all);
    const material = new THREE.MeshStandardMaterial({
        map: maps.map,
        bumpMap: maps.bumpMap,
        bumpScale: planet.planet_type === 'Gas Giant' || planet.planet_type === 'Ice Giant' ? 0.012 : 0.025,
        normalMap: maps.normalMap,
        normalScale: new THREE.Vector2(0.82, 0.82),
        roughnessMap: maps.roughnessMap,
        roughness: planet.planet_type === 'Gas Giant' ? 0.62 : 0.88,
        metalness: planet.planet_type === 'Lava World' ? 0.12 : 0.015,
        emissive: maps.emissiveMap ? new THREE.Color(0xff4b1f) : new THREE.Color(0x000000),
        emissiveMap: maps.emissiveMap,
        emissiveIntensity: maps.emissiveMap ? 1.35 : 0,
    });
    planetSurface = new THREE.Mesh(geometry, material);
    planetSurface.userData = { kind: 'planet', planetId: Number(planet.id) };
    group.add(planetSurface);
    planetHitTargets.push(planetSurface);

    if (['Terrestrial', 'Super-Earth'].includes(planet.planet_type)) {
        const cloudTexture = createCloudTexture(Number(planet.texture_seed || planet.id || 12));
        planetSurfaceTextures.push(cloudTexture);
        planetCloudLayer = new THREE.Mesh(
            new THREE.SphereGeometry(displayRadius * 1.018, 80, 56),
            new THREE.MeshStandardMaterial({
                map: cloudTexture,
                color: new THREE.Color(paletteForPlanet(planet).cloud),
                transparent: true,
                opacity: String(planet.name).toLowerCase().includes('mars') ? 0.38 : 0.72,
                depthWrite: false,
                roughness: 1,
            })
        );
        group.add(planetCloudLayer);
    }

    terminatorLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(Array.from({ length: 129 }, (_, index) => {
            const angle = (index / 128) * Math.PI * 2;
            return new THREE.Vector3(
                Math.cos(angle) * displayRadius * 1.006,
                Math.sin(angle) * displayRadius * 1.006,
                0
            );
        })),
        new THREE.LineBasicMaterial({
            color: 0xb9d8ff,
            transparent: true,
            opacity: 0.7,
            depthWrite: false,
        })
    );
    planetSurface.add(terminatorLine);

    const atmosphereColor = planet.planet_type === 'Lava World' ? 0xff7848 :
        planet.planet_type === 'Gas Giant' ? 0xf2bd83 :
            planet.planet_type === 'Ice Giant' ? 0x72d7ff : 0x62baff;
    const atmosphereMaterial = createAtmosphereMaterial(atmosphereColor);
    group.add(new THREE.Mesh(
        new THREE.SphereGeometry(displayRadius * 1.075, 96, 64),
        atmosphereMaterial
    ));

    if (Number(planet.has_rings) === 1 || planet.has_rings === true) {
        const ringRadius = displayRadius * 1.54;
        const ringTexture = createRingTexture(
            Number(planet.texture_seed || planet.id || 12) + 71,
            paletteForPlanet(planet).land[2]
        );
        planetSurfaceTextures.push(ringTexture);
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(displayRadius * 1.12, ringRadius, 128),
            new THREE.MeshStandardMaterial({
                map: ringTexture,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.88,
                roughness: 0.7,
                metalness: 0.18,
                depthWrite: false,
            })
        );
        ring.rotation.x = -Math.PI / 2 + 0.32;
        ring.rotation.z = 0.22;
        group.add(ring);
        const ringDust = new THREE.Mesh(
            new THREE.RingGeometry(displayRadius * 1.2, ringRadius * 1.04, 128),
            new THREE.MeshBasicMaterial({
                color: 0xf0d49c,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.12,
                depthWrite: false,
            })
        );
        ringDust.rotation.copy(ring.rotation);
        group.add(ringDust);
    }

    const namedMoonCounts = {
        earth: 1,
        mars: 2,
        jupiter: 2,
        saturn: 2,
        uranus: 2,
        neptune: 2,
    };
    const moonCount = Math.min(2,
        namedMoonCounts[String(planet.name).toLowerCase()] || (radiusEarth > 3 ? 2 : 1));
    for (let index = 0; index < moonCount; index += 1) {
        const orbit = new THREE.Group();
        const moonDistance = displayRadius * (1.85 + index * 0.54);
        const moon = new THREE.Mesh(
            new THREE.SphereGeometry(displayRadius * (0.075 + (index % 2) * 0.025), 18, 12),
            new THREE.MeshStandardMaterial({
                color: index % 2 ? 0x8c9daf : 0xd6d0be,
                roughness: 0.9,
            })
        );
        moon.position.set(moonDistance, 0, 0);
        orbit.rotation.z = 0.11 + index * 0.08;
        orbit.add(moon);
        group.add(orbit);
        planetMoonOrbits.push({ orbit, speed: (index % 2 ? -1 : 1) * (0.12 + index * 0.025) });
    }

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: staticGlowTexture,
        color: atmosphereColor,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    }));
    glow.scale.set(displayRadius * 5.2, displayRadius * 5.2, 1);
    group.add(glow);

    axialTiltDegrees = String(planet.name).toLowerCase() === 'earth'
        ? 23.44
        : 2 + seededRandom(Number(planet.texture_seed) || Number(planet.id))() * 55;
    const overlay = new THREE.Group();
    overlay.visible = false;
    const orbitRadius = displayRadius * 3.15;
    overlay.add(createOrbitPath(orbitRadius, orbitRadius, 0x9c8bff, 0.62, 160));
    const axisLength = displayRadius * 1.9;
    const axisGeometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -axisLength, 0),
        new THREE.Vector3(0, axisLength, 0),
    ]);
    const axis = new THREE.Line(axisGeometry, new THREE.LineBasicMaterial({
        color: 0x94d8d0,
        transparent: true,
        opacity: 0.9,
    }));
    axis.rotation.z = THREE.MathUtils.degToRad(axialTiltDegrees);
    overlay.add(axis);
    const axisTip = new THREE.Mesh(
        new THREE.ConeGeometry(displayRadius * 0.12, displayRadius * 0.34, 12),
        new THREE.MeshBasicMaterial({ color: 0x94d8d0 })
    );
    axisTip.position.set(
        Math.sin(THREE.MathUtils.degToRad(axialTiltDegrees)) * axisLength,
        Math.cos(THREE.MathUtils.degToRad(axialTiltDegrees)) * axisLength,
        0
    );
    axisTip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(
        Math.sin(THREE.MathUtils.degToRad(axialTiltDegrees)),
        Math.cos(THREE.MathUtils.degToRad(axialTiltDegrees)),
        0
    ));
    overlay.add(axisTip);
    const equator = createOrbitPath(displayRadius * 1.12, displayRadius * 1.12, 0x70d7cf, 0.42, 128);
    equator.rotation.z = THREE.MathUtils.degToRad(axialTiltDegrees);
    overlay.add(equator);
    group.add(overlay);
    planetOverlay = overlay;

    planetaryLayer.add(group);
    applySpectrumFilter(activeSpectrum);
    planetOrbitMode = true;
    planetCameraDistance = 4.2;
    planetCameraYaw = 0;
    planetCameraPitch = 0.14;
    targetCameraFocus.set(0, 0, 0);
    overlayToggle.hidden = false;
    overlayToggle.setAttribute('aria-pressed', 'false');
    overlayToggle.textContent = 'Axial tilt & orbit overlay';
    setText('selection-kind', 'PLANETARY CLOSE-UP');
    updatePlanetTelemetry(planet);
}

function updatePlanetTelemetry(planet) {
    if (!planet) {
        inspectorPanel.hidden = true;
        setText('selection-title', 'No planet selected');
        setText('selection-subtitle', 'Choose a catalogued star system to inspect planetary telemetry.');
        setText('telemetry-radius', '—');
        setText('telemetry-mass', '—');
        setText('telemetry-period', '—');
        setText('telemetry-temperature', '—');
        setText('telemetry-atmosphere-status', '—');
        setText('telemetry-atmosphere-note', '');
        $('telemetry-atmosphere').textContent = '';
        $('telemetry-esi-value').textContent = '—';
        $('telemetry-esi-fill').style.width = '0%';
        esiTrack.setAttribute('aria-valuenow', '0');
        return;
    }

    inspectorPanel.hidden = false;
    setText('selection-title', planet.name);
    setText('selection-subtitle', `${planet.planet_type} world · ${selectedSystem?.name || 'Unknown system'} · ${selectedGalaxy?.name || 'Unknown galaxy'} · ${planet.lore || ''}`);
    setText('telemetry-radius', `${planet.planet_type} · ${Number(planet.radius_earth).toLocaleString(undefined, { maximumFractionDigits: 3 })} R⊕`);
    const radius = Number(planet.radius_earth);
    const mass = Number(planet.mass_earth);
    const gravity = planet.mass_earth !== null && planet.mass_earth !== undefined &&
        Number.isFinite(mass) && Number.isFinite(radius) && radius > 0
        ? `${(mass / (radius * radius)).toLocaleString(undefined, { maximumFractionDigits: 2 })} g`
        : 'Unknown';
    setText('telemetry-mass', `${planet.mass_earth === null || planet.mass_earth === undefined ? 'Unknown' :
        `${mass.toLocaleString(undefined, { maximumFractionDigits: 3 })} M⊕`} · ${gravity}`);
    setText('telemetry-period', `${Number(planet.orbital_period_days).toLocaleString(undefined, { maximumFractionDigits: 3 })} d`);
    const temperature = Number(planet.temp_kelvin);
    setText('telemetry-temperature', planet.temp_kelvin !== null &&
        planet.temp_kelvin !== undefined && Number.isFinite(temperature)
        ? `${temperature.toLocaleString()} K · ${(temperature - 273.15).toFixed(1)} °C`
        : 'Unknown');

    const density = Number.isFinite(mass) && radius > 0 ? mass / (radius ** 3) : NaN;
    const escapeVelocity = Number.isFinite(mass) && radius > 0 ? Math.sqrt(mass / radius) : NaN;
    const similarity = (value, reference = 1) =>
        Math.max(0, 1 - Math.abs(value - reference) / (value + reference));
    const isNasaArchiveRecord = planet.atmosphere_json?.source === 'NASA Exoplanet Archive pscomppars';
    const hasEsiInputs = mass > 0 && radius > 0 && temperature > 0 &&
        Number.isFinite(density) && Number.isFinite(escapeVelocity) && !isNasaArchiveRecord;
    const esi = isNasaArchiveRecord
        ? clamp(Number(planet.habitability_score) || 0, 0, 100)
        : hasEsiInputs
        ? 100 * (
            similarity(radius) ** 0.57 *
            similarity(density) ** 1.07 *
            similarity(escapeVelocity) ** 0.70 *
            similarity(temperature, 288) ** 5.58
        ) ** (1 / 7.92)
        : clamp(Number(planet.habitability_score) || 0, 0, 100);
    $('telemetry-esi-value').textContent = `${esi.toFixed(1)} / 100`;
    $('telemetry-esi-note').textContent = isNasaArchiveRecord
        ? 'Radius- and equilibrium-temperature ESI from the NASA catalog record.'
        : hasEsiInputs
        ? 'ESI derived from radius, density, escape velocity, and temperature.'
        : 'ESI unavailable; showing the stored habitability score.';
    $('telemetry-esi-fill').style.width = `${esi}%`;
    esiTrack.setAttribute('aria-valuenow', String(Math.round(esi)));
    renderAtmosphere(planet.atmosphere_json);
    setText('selection-kind', `PLANETARY CLOSE-UP · AXIAL TILT ${axialTiltDegrees.toFixed(1)}°`);
}

function renderAtmosphere(atmosphere) {
    const container = $('telemetry-atmosphere');
    container.textContent = '';
    const gases = atmosphere && typeof atmosphere === 'object'
        ? atmosphere.composition || atmosphere.possible_gases || []
        : [];
    const entries = Array.isArray(gases)
        ? gases.map((gas) => [gas, null])
        : Object.entries(gases);
    const numericEntries = entries.filter(([, value]) => value !== null && value !== undefined &&
        Number.isFinite(Number(value)));
    const total = numericEntries.reduce((sum, [, value]) => sum + Number(value), 0);
    const isMeasured = numericEntries.length > 0;
    const labels = {
        nitrogen: 'N₂',
        oxygen: 'O₂',
        methane: 'CH₄',
        hydrogen: 'H₂',
        helium: 'He',
        carbon_dioxide: 'CO₂',
        water_vapor: 'H₂O',
        argon: 'Ar',
        ammonia: 'NH₃',
        sulfur_dioxide: 'SO₂',
        sodium: 'Na',
        silicate_vapor: 'Silicates',
    };

    setText('telemetry-atmosphere-status', atmosphere?.status || 'unknown');
    entries.forEach(([gas, rawValue], index) => {
        const row = document.createElement('div');
        row.className = 'atmosphere-row';
        const name = document.createElement('span');
        name.textContent = labels[gas] || String(gas).replace(/_/g, ' ');
        const track = document.createElement('span');
        track.className = 'atmosphere-track';
        const fill = document.createElement('span');
        fill.className = 'atmosphere-fill';
        const rawNumber = Number(rawValue);
        const percentage = Number.isFinite(rawNumber) && isMeasured
            ? clamp(total <= 1.05 ? rawNumber * 100 : rawNumber / total * 100, 0, 100)
            : 100 / Math.max(1, entries.length);
        fill.style.width = `${percentage}%`;
        fill.style.backgroundColor = `hsl(${188 + index * 29}, 76%, 67%)`;
        track.appendChild(fill);
        const value = document.createElement('strong');
        value.textContent = isMeasured ? `${percentage.toFixed(1)}%` : 'present';
        row.append(name, track, value);
        container.appendChild(row);
    });

    const note = atmosphere?.note ||
        (atmosphere?.status === 'procedural' ? 'Simulated composition; not an observed atmosphere.' :
            isMeasured ? 'Atmospheric proportions from the catalog record.' :
                entries.length ? 'Gas presence is known; abundance has not been measured.' :
                    'Atmospheric composition unavailable.');
    setText('telemetry-atmosphere-note', note);
}

function setText(id, value) {
    const element = $(id);
    if (element) {
        element.textContent = String(value);
    }
}

function createOrbitPath(radiusX, radiusZ, color = 0x91a9d8, opacity = 0.38, segments = 180) {
    const points = [];
    for (let index = 0; index <= segments; index += 1) {
        const angle = (index / segments) * Math.PI * 2;
        points.push(new THREE.Vector3(
            Math.cos(angle) * radiusX,
            Math.sin(angle) * radiusX * 0.11,
            Math.sin(angle) * radiusZ
        ));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const glow = new THREE.Line(geometry, new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: opacity * 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    }));
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    }));
    const orbit = new THREE.Group();
    orbit.add(glow, line);
    return orbit;
}

function createSystemView(system, systemPlanets) {
    systemPlanetTextures.forEach((texture) => texture.dispose());
    systemPlanetTextures = [];
    disposeGroup(systemLayer);
    systemOrbitRecords = [];
    planetHitTargets = [];
    systemHitTargets = [];
    habitableZoneGroup = null;
    if (!system) {
        return;
    }

    const group = new THREE.Group();
    const starColor = {
        O: 0x9cb7ff,
        B: 0xb7caff,
        A: 0xe2e8ff,
        F: 0xfff0d5,
        G: 0xffd18a,
        K: 0xffa45f,
        M: 0xff7048,
    }[system.spectral_class] || 0xffd18a;

    const star = new THREE.Mesh(
        new THREE.SphereGeometry(1.3, 48, 32),
        new THREE.MeshBasicMaterial({ color: starColor })
    );
    star.userData = { kind: 'star', systemId: Number(system.id) };
    group.add(star);
    systemHitTargets.push(star);
    const corona = new THREE.Sprite(new THREE.SpriteMaterial({
        map: staticGlowTexture,
        color: starColor,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
    }));
    corona.scale.set(12.5, 12.5, 1);
    group.add(corona);

    const flarePositions = [];
    for (let index = 0; index < 28; index += 1) {
        const angle = (index / 28) * Math.PI * 2;
        const inner = index % 3 === 0 ? 1.55 : 1.72;
        const outer = 2.1 + (index % 4) * 0.24;
        flarePositions.push(
            new THREE.Vector3(Math.cos(angle) * inner, Math.sin(angle) * inner, 0),
            new THREE.Vector3(Math.cos(angle) * outer, Math.sin(angle) * outer, 0)
        );
    }
    const flare = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(flarePositions),
        new THREE.LineBasicMaterial({
            color: starColor,
            transparent: true,
            opacity: 0.54,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
        })
    );
    group.add(flare);
    const starLight = new THREE.PointLight(starColor, 3.2, 70);
    group.add(starLight);

    const stellarLuminosities = { O: 10000, B: 1000, A: 25, F: 3, G: 1, K: 0.4, M: 0.04 };
    const luminosity = stellarLuminosities[system.spectral_class] || 1;
    const habitableInnerAu = Math.sqrt(luminosity / 1.1);
    const habitableOuterAu = Math.sqrt(luminosity / 0.53);
    const orbitDisplayRadius = (distanceAu) => 5.2 + Math.log1p(distanceAu) * 3.25;
    const zoneInnerRadius = orbitDisplayRadius(habitableInnerAu);
    const zoneOuterRadius = orbitDisplayRadius(habitableOuterAu);
    const zone = new THREE.Group();
    const zoneMesh = new THREE.Mesh(
        new THREE.RingGeometry(zoneInnerRadius, zoneOuterRadius, 128),
        new THREE.MeshBasicMaterial({
            color: 0x6fdc9b,
            transparent: true,
            opacity: 0.1,
            side: THREE.DoubleSide,
            depthWrite: false,
        })
    );
    zoneMesh.rotation.x = -Math.PI / 2;
    zoneMesh.scale.y = 0.8;
    zone.add(zoneMesh);
    zone.add(createOrbitPath(zoneInnerRadius, zoneInnerRadius * 0.8, 0x8be4a9, 0.5, 128));
    zone.add(createOrbitPath(zoneOuterRadius, zoneOuterRadius * 0.8, 0x8be4a9, 0.5, 128));
    zone.visible = habitableZoneEnabled;
    group.add(zone);
    habitableZoneGroup = zone;

    const sortedPlanets = [...systemPlanets].sort((a, b) => Number(a.distance_au) - Number(b.distance_au));
    const shortestPeriod = sortedPlanets.length
        ? Math.max(0.05, Math.min(...sortedPlanets.map((planet) => Number(planet.orbital_period_days) || 1)))
        : 1;
    const simulatedDaysPerSecond = shortestPeriod / 24;

    sortedPlanets.forEach((planet, index) => {
        const distanceAu = Number(planet.distance_au);
        const semiMajor = orbitDisplayRadius(distanceAu > 0 ? distanceAu : index + 1);
        const semiMinor = semiMajor;
        const orbit = createOrbitPath(semiMajor, semiMinor, starColor, 0.29);
        group.add(orbit);

        const radius = clamp((Number(planet.radius_earth) || 1) * 0.1, 0.08, 1.4);
        const maps = createPlanetTextureMaps(planet, 384);
        systemPlanetTextures.push(...maps.all);
        const planetMesh = new THREE.Mesh(
            new THREE.SphereGeometry(radius, 32, 24),
            new THREE.MeshStandardMaterial({
                map: maps.map,
                bumpMap: maps.bumpMap,
                bumpScale: 0.012,
                normalMap: maps.normalMap,
                normalScale: new THREE.Vector2(0.65, 0.65),
                roughnessMap: maps.roughnessMap,
                roughness: 0.76,
                metalness: planet.planet_type === 'Lava World' ? 0.1 : 0.025,
                emissive: maps.emissiveMap ? new THREE.Color(0xff4b1f) : new THREE.Color(0x000000),
                emissiveMap: maps.emissiveMap,
                emissiveIntensity: maps.emissiveMap ? 0.7 : 0,
            })
        );
        let cloudLayer = null;
        if (['Terrestrial', 'Super-Earth'].includes(planet.planet_type)) {
            const cloudTexture = createCloudTexture(Number(planet.texture_seed || planet.id || 12), 160);
            systemPlanetTextures.push(cloudTexture);
            cloudLayer = new THREE.Mesh(
                new THREE.SphereGeometry(radius * 1.035, 24, 16),
                new THREE.MeshBasicMaterial({
                    map: cloudTexture,
                    color: new THREE.Color(paletteForPlanet(planet).cloud),
                    transparent: true,
                    opacity: String(planet.name).toLowerCase().includes('mars') ? 0.3 : 0.62,
                    depthWrite: false,
                })
            );
            planetMesh.add(cloudLayer);
        }
        if (Number(planet.has_rings) === 1 || planet.has_rings === true) {
            const ringTexture = createRingTexture(
                Number(planet.texture_seed || planet.id || 12) + 71,
                paletteForPlanet(planet).land[2]
            );
            systemPlanetTextures.push(ringTexture);
            const ring = new THREE.Mesh(
                new THREE.RingGeometry(radius * 1.28, radius * 2.15, 64),
                new THREE.MeshStandardMaterial({
                    map: ringTexture,
                    side: THREE.DoubleSide,
                    transparent: true,
                    opacity: 0.84,
                    roughness: 0.72,
                    depthWrite: false,
                })
            );
            ring.rotation.x = -Math.PI / 2 + 0.32;
            ring.rotation.z = 0.22;
            planetMesh.add(ring);
        }
        planetMesh.userData = { kind: 'planet', planetId: Number(planet.id), systemViewPlanet: true };
        group.add(planetMesh);
        planetHitTargets.push(planetMesh);
        const planetHitTarget = new THREE.Mesh(
            new THREE.SphereGeometry(Math.max(radius, 0.72), 10, 8),
            new THREE.MeshBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.001,
                depthWrite: false,
            })
        );
        planetHitTarget.userData = planetMesh.userData;
        group.add(planetHitTarget);
        planetHitTargets.push(planetHitTarget);
        systemOrbitRecords.push({
            mesh: planetMesh,
            cloudLayer,
            hitTarget: planetHitTarget,
            label: createTextSprite(planet.name, '#b8d7e8', 0.78),
            semiMajor,
            semiMinor,
            period: Math.max(0.05, Number(planet.orbital_period_days) || 1),
            simulatedDaysPerSecond,
            phase: (index / Math.max(1, sortedPlanets.length)) * Math.PI * 2,
        });
        group.add(systemOrbitRecords[systemOrbitRecords.length - 1].label);
    });

    const starLabel = createTextSprite(system.name, '#f2d89a', 2.1);
    starLabel.position.set(0, 2.8, 0);
    group.add(starLabel);
    systemLayer.add(group);
    applySpectrumFilter(activeSpectrum);
}

function applySpectrumFilter(filter) {
    const profiles = {
        visible: { background: 0x040712, tint: 0xffffff, amount: 0, light: 0xffe6c6 },
        infrared: { background: 0x100807, tint: 0xff7048, amount: 0.32, light: 0xff9b63 },
        xray: { background: 0x050b1a, tint: 0x67aaff, amount: 0.42, light: 0x89bfff },
    };
    const profile = profiles[filter] || profiles.visible;
    activeSpectrum = profiles[filter] ? filter : 'visible';
    document.body.classList.toggle('filter-infrared', activeSpectrum === 'infrared');
    document.body.classList.toggle('filter-xray', activeSpectrum === 'xray');
    scene.background.setHex(profile.background);
    keyLight.color.setHex(profile.light);

    [planetaryLayer, systemLayer, galacticLayer, localGroupLayer, cosmicLayer].forEach((root) => {
        root.traverse((object) => {
            if (!object.material) {
                return;
            }
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach((material) => {
                if (!material.color) {
                    return;
                }
                if (!material.userData.baseColor) {
                    material.userData.baseColor = material.color.clone();
                }
                material.color.copy(material.userData.baseColor)
                    .lerp(new THREE.Color(profile.tint), profile.amount);
            });
        });
    });

    document.querySelectorAll('.filter-btn[data-filter]').forEach((button) => {
        const selected = button.dataset.filter === activeSpectrum;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
}

function createTextSprite(text, color, scale = 1) {
    const width = 512;
    const height = 96;
    const { canvas: labelCanvas, context } = makeCanvas(width, height);
    context.clearRect(0, 0, width, height);
    context.font = '500 29px "JetBrains Mono", monospace';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.shadowColor = color;
    context.shadowBlur = 11;
    context.fillStyle = color;
    context.fillText(String(text).slice(0, 32), width / 2, height / 2);
    const texture = new THREE.CanvasTexture(labelCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
    }));
    sprite.scale.set(scale * 3.4, scale * 0.64, 1);
    return sprite;
}

function getGalaxyMorphology(galaxy) {
    const name = String(galaxy.name || '').toLocaleLowerCase();
    const type = String(galaxy.type || '').toLocaleLowerCase();
    const base = {
        kind: 'spiral',
        armCount: 4,
        pitch: 1.8,
        inclination: 58,
        thickness: 0.1,
        verticalRatio: 0.72,
        depthRatio: 0.86,
        armNoise: 0.3,
        coreRadius: 7.5,
        dustOpacity: 0.3,
        hasBar: false,
        hasDustLane: false,
        hasCompanion: false,
        hasJet: false,
    };

    if (name.includes('messier 87') || name === 'm87' || type.includes('ellip')) {
        return {
            ...base,
            kind: 'elliptical',
            inclination: 35,
            verticalRatio: 0.58,
            depthRatio: 0.82,
            coreRadius: 13,
            dustOpacity: 0.08,
            hasJet: name.includes('messier 87') || name === 'm87',
        };
    }
    if (name.includes('sombrero')) {
        return {
            ...base,
            kind: 'edge-on-spiral',
            armCount: 2,
            pitch: 1.65,
            inclination: 84,
            thickness: 0.035,
            verticalRatio: 0.14,
            coreRadius: 13,
            dustOpacity: 0.48,
            hasDustLane: true,
        };
    }
    if (name.includes('whirlpool')) {
        return {
            ...base,
            kind: 'spiral',
            armCount: 2,
            pitch: 2.05,
            inclination: 42,
            thickness: 0.075,
            verticalRatio: 0.3,
            coreRadius: 8.5,
            hasCompanion: true,
        };
    }
    if (name.includes('triangulum') || name.includes('messier 33') || name === 'm33') {
        return {
            ...base,
            kind: 'flocculent-spiral',
            armCount: 5,
            pitch: 2.35,
            inclination: 55,
            thickness: 0.16,
            verticalRatio: 0.24,
            armNoise: 0.85,
            coreRadius: 5.5,
            dustOpacity: 0.25,
        };
    }
    if (name.includes('milky way')) {
        return {
            ...base,
            kind: 'barred-spiral',
            armCount: 4,
            pitch: 1.72,
            inclination: 63,
            thickness: 0.065,
            verticalRatio: 0.19,
            coreRadius: 8.5,
            hasBar: true,
        };
    }
    if (name.includes('andromeda')) {
        return {
            ...base,
            kind: 'spiral',
            armCount: 2,
            pitch: 1.62,
            inclination: 77,
            thickness: 0.085,
            verticalRatio: 0.4,
            coreRadius: 12,
            dustOpacity: 0.38,
        };
    }
    if (type.includes('irregular')) {
        return {
            ...base,
            kind: 'irregular',
            inclination: 45,
            verticalRatio: 0.58,
            coreRadius: 4.5,
            dustOpacity: 0.2,
        };
    }
    if (type.includes('lenticular')) {
        return {
            ...base,
            kind: 'lenticular',
            armCount: 0,
            inclination: 72,
            thickness: 0.06,
            verticalRatio: 0.25,
            coreRadius: 11,
            dustOpacity: 0.2,
        };
    }
    if (type.includes('bar')) {
        return { ...base, kind: 'barred-spiral', hasBar: true };
    }
    return base;
}

function galaxyMorphologyLabel(galaxy) {
    const name = String(galaxy.name || '').toLocaleLowerCase();
    const kind = getGalaxyMorphology(galaxy).kind;
    if (name.includes('messier 87') || name === 'm87') {
        return 'Giant elliptical';
    }
    if (name.includes('sombrero')) {
        return 'Edge-on spiral';
    }
    if (name.includes('whirlpool')) {
        return 'Grand-design spiral';
    }
    if (name.includes('triangulum') || name.includes('messier 33') || name === 'm33') {
        return 'Flocculent spiral';
    }
    if (name.includes('milky way')) {
        return 'Barred spiral';
    }
    if (name.includes('andromeda')) {
        return 'Inclined spiral';
    }
    if (kind === 'elliptical') {
        return 'Elliptical';
    }
    if (kind === 'irregular') {
        return 'Irregular';
    }
    if (kind === 'lenticular') {
        return 'Lenticular';
    }
    return galaxy.type || 'Galaxy';
}

function sampleGalaxyPoint(morphology, random, extent) {
    if (morphology.kind === 'elliptical') {
        const radius = Math.pow(random(), 1.18) * extent;
        const vertical = random() * 2 - 1;
        const angle = random() * Math.PI * 2;
        const planarRadius = Math.sqrt(1 - vertical * vertical) * radius;
        return {
            x: Math.cos(angle) * planarRadius,
            y: vertical * radius * morphology.verticalRatio,
            z: Math.sin(angle) * planarRadius * morphology.depthRatio,
            radius,
        };
    }

    if (morphology.kind === 'irregular') {
        const clumps = [
            [-0.52, -0.08, -0.16],
            [-0.12, 0.18, 0.47],
            [0.2, -0.2, -0.4],
            [0.55, 0.04, 0.18],
            [0.35, 0.25, -0.02],
        ];
        const clump = clumps[Math.floor(random() * clumps.length)];
        const spread = extent * (0.07 + random() * 0.08);
        const x = (clump[0] + (random() - 0.5) * 2 * spread / extent) * extent;
        const y = (clump[1] + (random() - 0.5) * 2 * spread / extent) * extent;
        const z = (clump[2] + (random() - 0.5) * 2 * spread / extent) * extent;
        return { x, y, z, radius: Math.sqrt(x * x + y * y + z * z) };
    }

    const radius = 3 + Math.sqrt(random()) * (extent - 3);
    if (morphology.kind === 'lenticular') {
        const angle = random() * Math.PI * 2;
        return {
            x: Math.cos(angle) * radius,
            y: (random() - 0.5) * extent * morphology.thickness,
            z: Math.sin(angle) * radius * morphology.depthRatio,
            radius,
        };
    }
    if (morphology.hasBar && radius < extent * 0.3 && random() < 0.68) {
        const x = (random() - 0.5) * extent * 0.56;
        const z = (random() - 0.5) * extent * 0.07;
        return { x, y: (random() - 0.5) * extent * 0.025, z, radius: Math.hypot(x, z) };
    }

    const armCount = Math.max(1, morphology.armCount);
    const arm = Math.floor(random() * armCount);
    const angle = (arm / armCount) * Math.PI * 2 +
        Math.log(radius / 3) * morphology.pitch +
        (random() - 0.5) * morphology.armNoise;
    const flocculentOffset = morphology.kind === 'flocculent-spiral'
        ? Math.sin(radius * 0.22 + arm) * 0.18
        : 0;
    const warpedAngle = angle + flocculentOffset;
    const y = (random() - 0.5) * extent * morphology.thickness *
        (0.55 + radius / extent);
    return {
        x: Math.cos(warpedAngle) * radius,
        y,
        z: Math.sin(warpedAngle) * radius * morphology.depthRatio,
        radius,
    };
}

function createGalaxyDisk(galaxy) {
    disposeGroup(galacticLayer);
    if (galaxyDisk) {
        galaxyDisk = null;
    }
    galaxySystemsGroup = null;
    galaxySystemPoints = null;

    const root = new THREE.Group();
    const morphology = getGalaxyMorphology(galaxy);
    const hasSpiralArms = morphology.kind.includes('spiral');
    const starCount = 10000;
    const geometry = new THREE.SphereGeometry(0.105, 6, 5);
    const starMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
    const instances = new THREE.InstancedMesh(geometry, starMaterial, starCount);
    instances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const random = seededRandom(Number(galaxy.id) * 997 + 431);
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const matrix = new THREE.Matrix4();
    const starColor = new THREE.Color();

    for (let index = 0; index < starCount; index += 1) {
        const point = sampleGalaxyPoint(morphology, random, 70);
        position.set(point.x, point.y, point.z);
        const size = 0.22 + random() * 1.05;
        scale.setScalar(size);
        matrix.compose(position, quaternion, scale);
        instances.setMatrixAt(index, matrix);
        const hue = 0.53 + random() * 0.17;
        const saturation = 0.18 + random() * 0.5;
        const lightness = 0.58 + random() * 0.4;
        starColor.setHSL(hue, saturation, lightness);
        if (point.radius < morphology.coreRadius * 1.8) {
            starColor.lerp(new THREE.Color(galaxy.color_hex), 0.48);
        }
        instances.setColorAt(index, starColor);
    }
    instances.instanceMatrix.needsUpdate = true;
    if (instances.instanceColor) {
        instances.instanceColor.needsUpdate = true;
    }
    root.add(instances);

    const dustCount = 2700;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let index = 0; index < dustCount; index += 1) {
        const point = sampleGalaxyPoint(morphology, random, 68);
        dustPositions[index * 3] = point.x;
        dustPositions[index * 3 + 1] = point.y;
        dustPositions[index * 3 + 2] = point.z;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMaterial = new THREE.PointsMaterial({
        color: new THREE.Color(galaxy.color_hex).multiplyScalar(0.46),
        size: 0.75,
        transparent: true,
        opacity: morphology.dustOpacity,
        depthWrite: false,
        sizeAttenuation: true,
    });
    root.add(new THREE.Points(dustGeometry, dustMaterial));

    if (morphology.hasDustLane) {
        const dustLane = new THREE.Mesh(
            new THREE.RingGeometry(15, 34, 128),
            new THREE.MeshBasicMaterial({
                color: 0x12131a,
                transparent: true,
                opacity: 0.78,
                side: THREE.DoubleSide,
                depthWrite: false,
            })
        );
        dustLane.rotation.x = Math.PI / 2;
        root.add(dustLane);
    }

    const core = new THREE.Mesh(
        new THREE.SphereGeometry(morphology.coreRadius, 40, 30),
        new THREE.MeshBasicMaterial({
            color: new THREE.Color(galaxy.color_hex).lerp(new THREE.Color(0xffe6bc), 0.48),
            transparent: true,
            opacity: 0.88,
        })
    );
    root.add(core);
    const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: staticGlowTexture,
        color: galaxy.color_hex,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    }));
    const glowHeight = morphology.kind === 'elliptical'
        ? 30
        : morphology.kind === 'edge-on-spiral'
            ? 17
            : 34;
    coreGlow.scale.set(39, glowHeight, 1);
    root.add(coreGlow);

    if (morphology.hasBar) {
        const bar = new THREE.Mesh(
            new THREE.SphereGeometry(1, 24, 16),
            new THREE.MeshBasicMaterial({
                color: new THREE.Color(galaxy.color_hex).lerp(new THREE.Color(0xffdfad), 0.45),
                transparent: true,
                opacity: 0.35,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            })
        );
        bar.scale.set(22, 1.4, 4.3);
        root.add(bar);
    }

    if (morphology.hasJet) {
        const jetMaterial = new THREE.MeshBasicMaterial({
            color: 0xa8c9ff,
            transparent: true,
            opacity: 0.34,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });
        const jet = new THREE.Mesh(new THREE.ConeGeometry(1.25, 43, 16), jetMaterial);
        jet.position.y = 25;
        root.add(jet);
        const counterJet = new THREE.Mesh(new THREE.ConeGeometry(0.7, 28, 16), jetMaterial.clone());
        counterJet.position.y = -18;
        counterJet.rotation.z = Math.PI;
        counterJet.material.opacity = 0.16;
        root.add(counterJet);
    }

    if (morphology.hasCompanion) {
        const companionPositions = new Float32Array(420 * 3);
        for (let index = 0; index < 420; index += 1) {
            const angle = random() * Math.PI * 2;
            const radius = Math.sqrt(random()) * 6.5;
            companionPositions[index * 3] = Math.cos(angle) * radius;
            companionPositions[index * 3 + 1] = (random() - 0.5) * 2.8;
            companionPositions[index * 3 + 2] = Math.sin(angle) * radius;
        }
        const companionGeometry = new THREE.BufferGeometry();
        companionGeometry.setAttribute('position', new THREE.BufferAttribute(companionPositions, 3));
        const companion = new THREE.Group();
        companion.position.set(73, 1.2, 8);
        companion.add(new THREE.Points(
            companionGeometry,
            new THREE.PointsMaterial({
                color: new THREE.Color(galaxy.color_hex).lerp(new THREE.Color(0xffffff), 0.25),
                size: 1.1,
                transparent: true,
                opacity: 0.92,
                depthWrite: false,
                sizeAttenuation: true,
            })
        ));
        companion.add(new THREE.Mesh(
            new THREE.SphereGeometry(1.8, 20, 16),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(galaxy.color_hex).lerp(new THREE.Color(0xffffff), 0.56) })
        ));
        root.add(companion);
    }

    galaxySystemsGroup = new THREE.Group();
    root.add(galaxySystemsGroup);

    if (hasSpiralArms) {
        const armCurves = new THREE.Group();
        for (let arm = 0; arm < morphology.armCount; arm += 1) {
            const points = [];
            for (let step = 0; step <= 300; step += 1) {
                const ratio = step / 300;
                const startRadius = morphology.hasBar ? 12 : 4;
                const radius = startRadius + ratio * (67 - startRadius);
                const angle = (arm / morphology.armCount) * Math.PI * 2 +
                    Math.log(radius / startRadius) * morphology.pitch;
                const wobble = morphology.kind === 'flocculent-spiral'
                    ? Math.sin(ratio * 11 + arm) * 0.16
                    : 0;
                points.push(new THREE.Vector3(
                    Math.cos(angle + wobble) * radius,
                    0,
                    Math.sin(angle + wobble) * radius * morphology.depthRatio
                ));
            }
            const line = new THREE.Line(
                new THREE.BufferGeometry().setFromPoints(points),
                new THREE.LineBasicMaterial({
                    color: galaxy.color_hex,
                    transparent: true,
                    opacity: 0.12,
                    blending: THREE.AdditiveBlending,
                })
            );
            armCurves.add(line);
        }
        root.add(armCurves);
    }

    root.rotation.x = Math.PI / 2 - THREE.MathUtils.degToRad(morphology.inclination);
    root.userData.rotationRate = morphology.kind === 'elliptical' ? 0.004 : 0.009;
    galacticLayer.add(root);
    galaxyDisk = root;
}

function createGalaxySystemMarkers(systemRows) {
    if (!galaxySystemsGroup || !selectedGalaxy) {
        return;
    }
    disposeGroup(galaxySystemsGroup);
    galaxySystemPoints = null;
    const galaxyRadiusLy = Math.max(1, Number(selectedGalaxy.diameter_kly) * 500);
    const positions = new Float32Array(systemRows.length * 3);
    const colors = new Float32Array(systemRows.length * 3);
    systemRows.forEach((system, index) => {
        const coordinates = [system.x, system.y, system.z];
        const missingCoordinates = coordinates.some((coordinate) =>
            coordinate === null || coordinate === undefined || !Number.isFinite(Number(coordinate))
        );
        const position = new THREE.Vector3(
            Number(system.x) / galaxyRadiusLy * 66,
            Number(system.y) / galaxyRadiusLy * 66,
            Number(system.z) / galaxyRadiusLy * 66
        );
        if (missingCoordinates || (system.isDemo && position.length() < 12)) {
            const angle = index * 2.399963;
            const displayRadius = 15 + (index / Math.max(1, systemRows.length - 1)) * 45;
            position.set(
                Math.cos(angle) * displayRadius,
                0.3 + index * 0.12,
                Math.sin(angle) * displayRadius
            );
        }
        positions.set([position.x, position.y, position.z], index * 3);
        const color = getStarTemperatureColor(system.star_temp ?? system.temp_kelvin);
        colors.set([color.r, color.g, color.b], index * 3);
        const localPosition = universeRoot.worldToLocal(galaxySystemsGroup.localToWorld(position.clone()));
        system.display_x = localPosition.x;
        system.display_y = localPosition.y;
        system.display_z = localPosition.z;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeBoundingSphere();
    galaxySystemPoints = new THREE.Points(geometry, new THREE.PointsMaterial({
        size: 2.1,
        vertexColors: true,
        transparent: true,
        opacity: 0.96,
        sizeAttenuation: true,
        depthWrite: false,
    }));
    galaxySystemPoints.frustumCulled = false;
    galaxySystemPoints.userData.systemRows = systemRows;
    galaxySystemsGroup.add(galaxySystemPoints);
    const starCount = systemRows.length;
    const planetCount = systemRows.reduce((total, system) => total + (Number(system.planet_count) || 0), 0);
    const isDemoCatalog = systemRows.some((system) => system.isDemo);
    catalogCount.textContent = isDemoCatalog
        ? `LOCAL DEMO · ${starCount.toLocaleString()} stars`
        : `${starCount.toLocaleString()} stars · ${planetCount.toLocaleString()} planets`;
    catalogCount.hidden = false;
}

function createMiniGalaxy(galaxy, position, visualName, isCatalogued, seed) {
    const random = seededRandom(seed);
    const root = new THREE.Group();
    root.position.copy(position);
    const color = new THREE.Color(galaxy.color_hex || '#9bb6ff');
    const morphology = getGalaxyMorphology(galaxy);
    const radius = isCatalogued ? clamp(3.1 + Math.log10(Number(galaxy.star_count_billions) + 1) * 1.6, 3.5, 8.6) : 2 + random() * 1.7;
    const count = isCatalogued ? 720 : 135;
    const values = new Float32Array(count * 3);

    for (let index = 0; index < count; index += 1) {
        const point = sampleGalaxyPoint(morphology, random, radius);
        values[index * 3] = point.x;
        values[index * 3 + 1] = point.y;
        values[index * 3 + 2] = point.z;
    }

    const pointsGeometry = new THREE.BufferGeometry();
    pointsGeometry.setAttribute('position', new THREE.BufferAttribute(values, 3));
    const pointsMaterial = new THREE.PointsMaterial({
        color,
        size: isCatalogued ? 1.45 : 1.05,
        transparent: true,
        opacity: isCatalogued ? 0.94 : 0.68,
        depthWrite: false,
        sizeAttenuation: true,
    });
    root.add(new THREE.Points(pointsGeometry, pointsMaterial));

    const center = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 0.13, 12, 10),
        new THREE.MeshBasicMaterial({ color: color.clone().lerp(new THREE.Color(0xffffff), 0.5) })
    );
    center.scale.set(1, morphology.verticalRatio, morphology.depthRatio);
    root.add(center);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: staticGlowTexture,
        color,
        transparent: true,
        opacity: isCatalogued ? 0.56 : 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    }));
    const haloHeight = morphology.kind === 'edge-on-spiral'
        ? radius * 1.25
        : morphology.kind === 'elliptical'
            ? radius * 2.8
            : radius * 3.2;
    halo.scale.set(radius * 4.4, haloHeight, 1);
    root.add(halo);

    if (morphology.hasDustLane) {
        const dustLane = new THREE.Mesh(
            new THREE.RingGeometry(radius * 0.36, radius * 0.72, 48),
            new THREE.MeshBasicMaterial({
                color: 0x12131a,
                transparent: true,
                opacity: 0.75,
                side: THREE.DoubleSide,
                depthWrite: false,
            })
        );
        dustLane.rotation.x = Math.PI / 2;
        root.add(dustLane);
    }

    if (morphology.hasJet) {
        const jet = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, -radius * 1.7, 0),
                new THREE.Vector3(0, radius * 1.7, 0),
            ]),
            new THREE.LineBasicMaterial({
                color: 0xa8c9ff,
                transparent: true,
                opacity: 0.7,
            })
        );
        root.add(jet);
    }

    if (morphology.hasCompanion) {
        const companion = new THREE.Sprite(new THREE.SpriteMaterial({
            map: staticGlowTexture,
            color: color.clone().lerp(new THREE.Color(0xffffff), 0.32),
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        }));
        companion.position.set(radius * 1.45, radius * 0.12, radius * 0.2);
        companion.scale.set(radius * 0.75, radius * 0.5, 1);
        root.add(companion);
    }

    root.rotation.x = Math.PI / 2 - THREE.MathUtils.degToRad(morphology.inclination);
    const hitTarget = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 0.78, 12, 8),
        new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.006,
            depthWrite: false,
        })
    );
    hitTarget.userData = {
        kind: 'galaxy',
        galaxy: isCatalogued ? galaxy : galaxy.parentGalaxy,
        visualName,
    };
    root.add(hitTarget);
    galaxyPickerTargets.push(hitTarget);

    if (isCatalogued) {
        const label = createTextSprite(galaxy.name, '#d9e7ff', 1.05);
        label.position.set(0, radius * 1.55, 0);
        root.add(label);
    }
    localGroupLayer.add(root);
    groupHitTargets.push(root);
}

function clearMissionTrajectory() {
    if (!missionTrajectoryGroup) {
        return;
    }
    universeRoot.remove(missionTrajectoryGroup);
    missionTrajectoryGroup.traverse((object) => {
        if (object.isSprite && object.material?.map && object.material.map !== staticGlowTexture) {
            object.material.map.dispose();
        }
    });
    disposeGroup(missionTrajectoryGroup);
    missionTrajectoryGroup = null;
    missionTrajectoryCurve = null;
    missionTrajectoryBeacon = null;
}

function renderMissionTrajectory(detail) {
    const isVector = (value) => Array.isArray(value) && value.length === 3 &&
        value.every((coordinate) => Number.isFinite(Number(coordinate)));
    if (!detail || !isVector(detail.fromPosition) || !isVector(detail.toPosition)) {
        return;
    }

    clearMissionTrajectory();
    const start = new THREE.Vector3(...detail.fromPosition.map(Number));
    const end = new THREE.Vector3(...detail.toPosition.map(Number));
    const span = start.distanceTo(end);
    if (span < 0.001) {
        return;
    }

    const midpoint = start.clone().add(end).multiplyScalar(0.5);
    const control = midpoint.clone().add(new THREE.Vector3(0, Math.max(2, span * 0.18), 0));
    const curve = new THREE.QuadraticBezierCurve3(start, control, end);
    const radius = clamp(span * 0.0025, 0.11, 0.45);
    const glow = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 128, radius * 2.4, 8, false),
        new THREE.MeshBasicMaterial({
            color: 0x7d7aff,
            transparent: true,
            opacity: 0.22,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    const arc = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 128, radius, 8, false),
        new THREE.MeshBasicMaterial({
            color: 0x70e8de,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    const markerRadius = clamp(span * 0.012, 0.32, 1.2);
    const endpointMaterial = new THREE.MeshBasicMaterial({ color: 0x9bdcff });
    const startMarker = new THREE.Mesh(new THREE.SphereGeometry(markerRadius, 20, 16), endpointMaterial);
    const endMarker = new THREE.Mesh(
        new THREE.SphereGeometry(markerRadius, 20, 16),
        endpointMaterial.clone()
    );
    startMarker.position.copy(start);
    endMarker.position.copy(end);

    const originLabel = createTextSprite(detail.originName || 'Origin', '#9ce7de', 1.15);
    originLabel.position.copy(start).add(new THREE.Vector3(0, markerRadius * 2.4, 0));
    const destinationLabel = createTextSprite(detail.destinationName || 'Destination', '#c4b8ff', 1.15);
    destinationLabel.position.copy(end).add(new THREE.Vector3(0, markerRadius * 2.4, 0));

    const beacon = new THREE.Group();
    const craft = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.7, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const halo = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 4.2, 16, 12),
        new THREE.MeshBasicMaterial({
            color: 0x70e8de,
            transparent: true,
            opacity: 0.28,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    beacon.add(halo, craft);
    beacon.position.copy(start);

    const group = new THREE.Group();
    group.add(glow, arc, startMarker, endMarker, originLabel, destinationLabel, beacon);
    universeRoot.add(group);
    missionTrajectoryGroup = group;
    missionTrajectoryCurve = curve;
    missionTrajectoryBeacon = beacon;

    universeRoot.updateMatrixWorld(true);
    targetCameraFocus.copy(universeRoot.localToWorld(midpoint.clone()));
    planetOrbitMode = false;
    const aspect = Math.max(0.3, Math.min(1, camera.aspect));
    const fitDistance = span /
        (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect) * 1.18;
    setZoomTarget(zoomForCameraDistance(fitDistance));
}

function createLocalGroup(galaxyRows) {
    disposeGroup(localGroupLayer);
    galaxyPickerTargets.length = 0;
    groupHitTargets = [];

    const catalogued = galaxyRows.map((galaxy, index) => ({
        ...galaxy,
        position: new THREE.Vector3(
            Number(galaxy.coord_x) * 6,
            Number(galaxy.coord_y) * 6,
            Number(galaxy.coord_z) * 6
        ),
        index,
    }));
    catalogued.forEach((entry) => {
        createMiniGalaxy(entry, entry.position, entry.name, true, Number(entry.id) * 213 + 8);
    });

    const satellites = [];
    for (let index = 0; index < 32; index += 1) {
        const parent = catalogued[index % Math.max(catalogued.length, 1)];
        if (!parent) {
            break;
        }
        const random = seededRandom(index * 781 + 19);
        const center = parent.position.clone().add(new THREE.Vector3(
            (random() - 0.5) * 150,
            (random() - 0.5) * 95,
            (random() - 0.5) * 150
        ));
        satellites.push({ parent: parent, position: center });
    }

    satellites.forEach((satellite, index) => {
        const visualGalaxy = {
            name: `Dwarf group member ${String(index + 1).padStart(2, '0')}`,
            type: 'Irregular',
            color_hex: index % 2 ? '#83aacd' : '#aa92d7',
            star_count_billions: 1 + (index % 7),
            parentGalaxy: satellite.parent,
        };
        createMiniGalaxy(visualGalaxy, satellite.position, visualGalaxy.name, false, index * 941 + 61);
    });

    if (catalogued.length > 1) {
        const filamentMaterial = new THREE.LineBasicMaterial({
            color: 0x5369b5,
            transparent: true,
            opacity: 0.2,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });
        for (let index = 0; index < catalogued.length; index += 1) {
            const start = catalogued[index].position;
            const end = catalogued[(index + 1) % catalogued.length].position;
            const midpoint = start.clone().add(end).multiplyScalar(0.5);
            midpoint.y += (index % 2 ? 1 : -1) * 28;
            const points = [];
            for (let step = 0; step <= 36; step += 1) {
                const t = step / 36;
                const inverse = 1 - t;
                points.push(start.clone().multiplyScalar(inverse * inverse)
                    .add(midpoint.clone().multiplyScalar(2 * inverse * t))
                    .add(end.clone().multiplyScalar(t * t)));
            }
            localGroupLayer.add(new THREE.Line(
                new THREE.BufferGeometry().setFromPoints(points),
                filamentMaterial
            ));
        }
    }
}

function createCmbTexture() {
    const width = 512;
    const height = 256;
    const { canvas: cmbCanvas, context } = makeCanvas(width, height);
    const image = context.createImageData(width, height);
    const random = seededRandom(46500000);
    for (let y = 0; y < height; y += 1) {
        const latitude = (y / height) * Math.PI;
        for (let x = 0; x < width; x += 1) {
            const longitude = (x / width) * Math.PI * 2;
            const wave = Math.sin(longitude * 7.1 + Math.cos(latitude * 5.2)) *
                Math.sin(latitude * 12.4 + longitude * 2.7);
            const fine = (random() - 0.5) * 0.16;
            const value = clamp(0.48 + wave * 0.12 + fine, 0, 1);
            const offset = (y * width + x) * 4;
            image.data[offset] = 15 + Math.floor(value * 28);
            image.data[offset + 1] = 22 + Math.floor(value * 36);
            image.data[offset + 2] = 49 + Math.floor(value * 58);
            image.data[offset + 3] = 255;
        }
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(cmbCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function createCosmicWeb() {
    disposeGroup(cosmicLayer);
    const cmb = new THREE.Mesh(
        new THREE.SphereGeometry(2650, 72, 48),
        new THREE.MeshBasicMaterial({
            map: createCmbTexture(),
            side: THREE.BackSide,
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
        })
    );
    cmb.name = 'Cosmic microwave background';
    cosmicLayer.add(cmb);

    const nodes = [];
    for (let index = 0; index < 68; index += 1) {
        const direction = new THREE.Vector3(
            Math.sin(index * 12.9898) * 0.8 + Math.cos(index * 2.15) * 0.2,
            Math.sin(index * 4.317) * 0.7,
            Math.cos(index * 7.233) * 0.8
        ).normalize();
        const radius = 330 + ((index * 127) % 1260);
        nodes.push(direction.multiplyScalar(radius));
    }

    const filamentVertices = [];
    const random = seededRandom(2026);
    for (let index = 0; index < 310; index += 1) {
        const start = nodes[index % nodes.length];
        const end = nodes[(index * 7 + 11) % nodes.length];
        const drift = new THREE.Vector3(
            (random() - 0.5) * 90,
            (random() - 0.5) * 90,
            (random() - 0.5) * 90
        );
        filamentVertices.push(
            start.x, start.y, start.z,
            end.x + drift.x, end.y + drift.y, end.z + drift.z
        );
    }
    const webGeometry = new THREE.BufferGeometry();
    webGeometry.setAttribute('position', new THREE.Float32BufferAttribute(filamentVertices, 3));
    const web = new THREE.LineSegments(webGeometry, new THREE.LineBasicMaterial({
        color: 0x7787db,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    }));
    cosmicLayer.add(web);

    const nodePositions = new Float32Array(nodes.length * 3);
    nodes.forEach((node, index) => node.toArray(nodePositions, index * 3));
    const nodeGeometry = new THREE.BufferGeometry();
    nodeGeometry.setAttribute('position', new THREE.BufferAttribute(nodePositions, 3));
    cosmicLayer.add(new THREE.Points(nodeGeometry, new THREE.PointsMaterial({
        color: 0xb5c6ff,
        size: 8,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
    })));

    const deepStars = [];
    for (let index = 0; index < 1800; index += 1) {
        const direction = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
        direction.multiplyScalar(4700 + random() * 900);
        deepStars.push(direction);
    }
    const starGeometry = new THREE.BufferGeometry().setFromPoints(deepStars);
    persistentStarfield.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({
        color: 0xd6e0ff,
        size: 1.2,
        transparent: true,
        opacity: 0.34,
        sizeAttenuation: false,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
    })));
}

function smoothRange(value, start, end) {
    const t = clamp((value - start) / (end - start), 0, 1);
    return t * t * (3 - 2 * t);
}

function getLayerWeights(value) {
    const galaxyContext = 0.09 * (1 - smoothRange(value, 0.28, 0.43));
    return {
        planetary: 1 - smoothRange(value, 0.12, 0.31),
        system: smoothRange(value, 0.13, 0.3) * (1 - smoothRange(value, 0.43, 0.6)),
        galaxy: Math.max(
            smoothRange(value, 0.39, 0.57) * (1 - smoothRange(value, 0.66, 0.83)),
            galaxyContext
        ),
        group: smoothRange(value, 0.64, 0.83) * (1 - smoothRange(value, 0.9, 0.99)),
        cosmic: smoothRange(value, 0.83, 0.99),
    };
}

function applyLayerWeight(root, weight) {
    root.visible = weight > 0.001;
    root.traverse((object) => {
        if (!object.material) {
            return;
        }
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
            if (material.userData.baseOpacity === undefined) {
                material.userData.baseOpacity = material.opacity;
            }
            material.transparent = true;
            material.opacity = material.userData.baseOpacity * weight;
        });
    });
}

function cameraDistanceForZoom(value) {
    for (let index = 0; index < CAMERA_ANCHORS.length - 1; index += 1) {
        const current = CAMERA_ANCHORS[index];
        const next = CAMERA_ANCHORS[index + 1];
        if (value <= next.zoom) {
            const progress = (value - current.zoom) / (next.zoom - current.zoom);
            return Math.exp(Math.log(current.distance) +
                (Math.log(next.distance) - Math.log(current.distance)) * progress);
        }
    }
    return CAMERA_ANCHORS[CAMERA_ANCHORS.length - 1].distance;
}

function cameraDistanceBoundsForZoom(value) {
    for (let index = 0; index < CAMERA_ANCHORS.length - 1; index += 1) {
        const current = CAMERA_ANCHORS[index];
        const next = CAMERA_ANCHORS[index + 1];
        if (value <= next.zoom) {
            return { min: current.distance, max: next.distance };
        }
    }
    const farthest = CAMERA_ANCHORS[CAMERA_ANCHORS.length - 1].distance;
    return { min: farthest, max: farthest };
}

function zoomForCameraDistance(distance) {
    const boundedDistance = Math.max(CAMERA_ANCHORS[0].distance,
        Math.min(CAMERA_ANCHORS[CAMERA_ANCHORS.length - 1].distance, distance));
    for (let index = 0; index < CAMERA_ANCHORS.length - 1; index += 1) {
        const current = CAMERA_ANCHORS[index];
        const next = CAMERA_ANCHORS[index + 1];
        if (boundedDistance <= next.distance) {
            const progress = (Math.log(boundedDistance) - Math.log(current.distance)) /
                (Math.log(next.distance) - Math.log(current.distance));
            return current.zoom + (next.zoom - current.zoom) * progress;
        }
    }
    return CAMERA_ANCHORS[CAMERA_ANCHORS.length - 1].zoom;
}

function formatCompact(value, maximumFractionDigits = 2) {
    return Number(value).toLocaleString(undefined, { maximumFractionDigits });
}

function scaleDescription(value) {
    const scaleKm = Math.exp(Math.log(MIN_SCALE_KM) +
        (Math.log(MAX_SCALE_KM) - Math.log(MIN_SCALE_KM)) * value);
    if (value < 0.22) {
        return `${formatCompact(scaleKm)} km`;
    }
    if (value < 0.48) {
        return `${formatCompact(scaleKm / AU_IN_KM)} AU`;
    }
    if (value < 0.78) {
        return `${formatCompact(scaleKm / LY_IN_KM)} light-years`;
    }
    if (value < 0.999) {
        return `${formatCompact(scaleKm / MPC_IN_KM)} Mpc`;
    }
    return '46.5 billion light-years';
}

function tierDescription(value) {
    if (value < 0.14) {
        return 'Planetary close-up';
    }
    if (value < 0.39) {
        return 'Star system';
    }
    if (value < 0.64) {
        return 'Galactic disk';
    }
    if (value < 0.88) {
        return 'Local group & superclusters';
    }
    return 'Observable universe';
}

function updateScaleReadout(force = false) {
    if (!force && Math.abs(zoomProgress - previousHudZoom) < 0.002) {
        return;
    }
    previousHudZoom = zoomProgress;
    setText('scale-readout', scaleDescription(zoomProgress));
    setText('tier-readout', tierDescription(zoomProgress));
    scaleSlider.setAttribute('aria-valuetext', `${tierDescription(zoomProgress)}, ${scaleDescription(zoomProgress)}`);
    document.querySelectorAll('.scale-mark').forEach((mark) => {
        const markValue = Number(mark.dataset.scale);
        mark.classList.toggle('is-active', Math.abs(zoomProgress - markValue) < 0.035);
    });
}

function setZoomTarget(value) {
    cancelTierTransition();
    targetZoom = clamp(Number(value) || 0, 0, 1);
    scaleSlider.value = String(Math.round(targetZoom * 100));
    updateScaleReadout(true);
}

function recenterFloatingOrigin(localFocus) {
    const worldFocus = universeRoot.localToWorld(localFocus.clone());
    universeRoot.position.sub(worldFocus);
    universeRoot.updateMatrixWorld(true);
    targetCameraFocus.set(0, 0, 0);
}

function flyTo(focus, zoom, orbitPlanet = false) {
    recenterFloatingOrigin(focus);
    planetOrbitMode = orbitPlanet;
    if (orbitPlanet) {
        planetCameraYaw = 0;
        planetCameraPitch = 0.14;
        planetCameraDistance = 4.2;
        cameraMinDistance = 2.2;
        cameraMaxDistance = 10;
    }
    setZoomTarget(zoom);
}

function cancelTierTransition() {
    if (tierTransitionTimer !== null) {
        window.clearTimeout(tierTransitionTimer);
    }
    tierTransitionTimer = null;
    pendingTierDirection = null;
}

function scheduleTierTransition(direction) {
    if (pendingTierDirection && pendingTierDirection !== direction) {
        cancelTierTransition();
    }
    pendingTierDirection = direction;
    if (tierTransitionTimer !== null) {
        window.clearTimeout(tierTransitionTimer);
    }
    tierTransitionTimer = window.setTimeout(() => {
        const transitionDirection = pendingTierDirection;
        tierTransitionTimer = null;
        pendingTierDirection = null;
        tierTransitionInProgress = true;
        transitionAcrossTier(transitionDirection)
            .catch((error) => setCatalogStatus(`Could not move to the next scale: ${error.message}`, true))
            .finally(() => { tierTransitionInProgress = false; });
    }, 600);
}

async function transitionAcrossTier(direction) {
    if (direction === 'in') {
        if (targetZoom >= 0.88) {
            setZoomTarget(0.75);
            return;
        }
        if (targetZoom >= 0.64) {
            const galaxy = selectedGalaxy || galaxies.find((entry) => entry.name === 'Milky Way') || galaxies[0];
            if (!galaxy) {
                throw new Error('No galaxy is available in the catalog.');
            }
            await selectGalaxy(galaxy);
            return;
        }
        if (targetZoom >= 0.39) {
            if (!starSystems.length) {
                const galaxy = selectedGalaxy || galaxies.find((entry) => entry.name === 'Milky Way') || galaxies[0];
                if (!galaxy) {
                    throw new Error('No galaxy is available in the catalog.');
                }
                await selectGalaxy(galaxy);
            }
            const system = selectedSystem || starSystems[0];
            if (!system) {
                throw new Error('No star system is available to enter.');
            }
            await selectSystem(system);
            return;
        }
        if (targetZoom >= 0.14) {
            if (!selectedSystem) {
                const system = starSystems[0];
                if (!system) {
                    throw new Error('Select a galaxy with a catalogued star system first.');
                }
                await selectSystem(system);
            } else if (!planets.length) {
                await selectSystem(selectedSystem);
            } else if (systemLoadPromise) {
                await systemLoadPromise;
            }
            const planet = selectedPlanet ||
                planets.find((entry) => String(entry.name).toLowerCase() === 'earth') ||
                planets[0];
            if (!planet) {
                throw new Error('The selected star system has no planets to inspect.');
            }
            await selectPlanet(planet);
        }
        return;
    }

    if (targetZoom <= 0.14) {
        if (selectedSystem) {
            await selectSystem(selectedSystem);
        } else {
            planetOrbitMode = false;
            setZoomTarget(0.3);
        }
        return;
    }
    if (targetZoom <= 0.39) {
        const galaxy = selectedGalaxy || galaxies.find((entry) => entry.name === 'Milky Way');
        if (!galaxy) {
            throw new Error('No galaxy is available to return to.');
        }
        await selectGalaxy(galaxy);
        return;
    }
    if (targetZoom <= 0.64) {
        planetOrbitMode = false;
        setZoomTarget(0.75);
        return;
    }
    if (targetZoom <= 0.88) {
        planetOrbitMode = false;
        setZoomTarget(0.95);
    }
}

function handleWheelZoom(deltaY) {
    if (tierTransitionInProgress) {
        return;
    }
    const direction = deltaY > 0 ? 'out' : 'in';
    if (pendingTierDirection) {
        if (pendingTierDirection === direction) {
            scheduleTierTransition(direction);
            return;
        }
        cancelTierTransition();
    }

    const normalizedDelta = Math.abs(deltaY);
    if (planetOrbitMode) {
        planetCameraDistance = clamp(
            planetCameraDistance + (direction === 'out' ? normalizedDelta : -normalizedDelta) * 0.003,
            2.2,
            10
        );
        if (direction === 'out' && planetCameraDistance >= 10) {
            scheduleTierTransition('out');
        }
        return;
    }

    const zoomDelta = (direction === 'out' ? 1 : -1) * normalizedDelta * 0.00042;
    const proposedZoom = clamp(targetZoom + zoomDelta, 0, 1);
    const boundaries = direction === 'in' ? [0.88, 0.64, 0.39, 0.14] : [0.14, 0.39, 0.64, 0.88];
    const boundary = boundaries.find((value) => direction === 'in'
        ? targetZoom >= value && proposedZoom < value
        : targetZoom <= value && proposedZoom > value);
    if (boundary !== undefined) {
        setZoomTarget(boundary);
        scheduleTierTransition(direction);
        return;
    }
    setZoomTarget(proposedZoom);
}

function resize() {
    if (!renderer) {
        return;
    }
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
}

function animate(timestamp) {
    if (!rendererReady) {
        return;
    }
    requestAnimationFrame(animate);
    const frameDelta = previousFrameTime ? Math.max(0, (timestamp - previousFrameTime) / 1000) : 0;
    const delta = Math.min(frameDelta, 0.05);
    previousFrameTime = timestamp;
    elapsedTime += delta;
    zoomProgress += (targetZoom - zoomProgress) * (1 - Math.exp(-frameDelta * 5.8));
    if (Math.abs(targetZoom - zoomProgress) < 0.00015) {
        zoomProgress = targetZoom;
    }

    cameraFocus.lerp(targetCameraFocus, 1 - Math.exp(-frameDelta * 2.4));
    if (planetOrbitMode) {
        cameraMinDistance = 2.2;
        cameraMaxDistance = 10;
        planetCameraDistance = clamp(planetCameraDistance, cameraMinDistance, cameraMaxDistance);
        const horizontalDistance = Math.cos(planetCameraPitch) * planetCameraDistance;
        camera.position.set(
            cameraFocus.x + Math.sin(planetCameraYaw) * horizontalDistance,
            cameraFocus.y + Math.sin(planetCameraPitch) * planetCameraDistance,
            cameraFocus.z + Math.cos(planetCameraYaw) * horizontalDistance
        );
    } else {
        const bounds = cameraDistanceBoundsForZoom(zoomProgress);
        cameraMinDistance = bounds.min;
        cameraMaxDistance = bounds.max;
        camera.position.set(
            cameraFocus.x,
            cameraFocus.y,
            cameraFocus.z + clamp(cameraDistanceForZoom(zoomProgress), cameraMinDistance, cameraMaxDistance)
        );
    }
    camera.lookAt(cameraFocus);
    persistentStarfield.position.copy(camera.position);
    persistentStarfield.quaternion.copy(camera.quaternion);
    const weights = getLayerWeights(zoomProgress);
    applyLayerWeight(planetaryLayer, weights.planetary);
    applyLayerWeight(systemLayer, weights.system);
    applyLayerWeight(galacticLayer, weights.galaxy);
    applyLayerWeight(localGroupLayer, weights.group);
    applyLayerWeight(cosmicLayer, weights.cosmic);

    if (planetSurface) {
        planetSurface.rotation.y += delta * 0.055;
        planetSurface.rotation.x = Math.sin(elapsedTime * 0.07) * 0.025;
        if (planetCloudLayer) {
            planetCloudLayer.rotation.y += delta * 0.078;
        }
        if (terminatorLine) {
            const lightSource = planetKeyLight.visible ? planetKeyLight : keyLight;
            const lightPosition = lightSource.getWorldPosition(new THREE.Vector3());
            const localLightDirection = planetSurface.worldToLocal(lightPosition)
                .normalize();
            terminatorLine.quaternion.setFromUnitVectors(
                new THREE.Vector3(0, 0, 1),
                localLightDirection
            );
        }
    }
    planetMoonOrbits.forEach(({ orbit, speed }) => {
        orbit.rotation.y += delta * speed;
    });
    systemOrbitRecords.forEach((record) => {
        const angle = record.phase + elapsedTime * record.simulatedDaysPerSecond *
            (Math.PI * 2 / record.period);
        record.mesh.rotation.y += delta * 0.045;
        if (record.cloudLayer) {
            record.cloudLayer.rotation.y += delta * 0.12;
        }
        record.mesh.position.set(
            Math.cos(angle) * record.semiMajor,
            Math.sin(angle) * record.semiMajor * 0.11,
            Math.sin(angle) * record.semiMinor
        );
        record.hitTarget.position.copy(record.mesh.position);
        record.label.position.set(
            record.mesh.position.x,
            record.mesh.position.y + 0.65,
            record.mesh.position.z
        );
    });
    if (galaxyDisk) {
        galaxyDisk.rotation.y += delta * galaxyDisk.userData.rotationRate;
    }
    if (missionTrajectoryCurve && missionTrajectoryBeacon) {
        const progress = (elapsedTime % 8) / 8;
        missionTrajectoryBeacon.position.copy(missionTrajectoryCurve.getPointAt(progress));
        missionTrajectoryBeacon.rotation.y += delta * 1.8;
    }
    localGroupLayer.rotation.y += delta * 0.003;
    cosmicLayer.rotation.y += delta * 0.0017;

    updateScaleReadout();
    renderer.render(scene, camera);
}

function populateGalaxyList() {
    galaxyList.textContent = '';
    $('galaxy-count').textContent = String(galaxies.length).padStart(2, '0');
    galaxySelect.textContent = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = galaxies.length ? 'Select a galaxy' : 'No galaxies available';
    galaxySelect.appendChild(placeholder);
    galaxies.forEach((galaxy) => {
        const button = document.createElement('button');
        const swatch = document.createElement('span');
        const name = document.createElement('span');
        const distance = document.createElement('span');
        button.className = 'galaxy-option';
        button.type = 'button';
        button.dataset.galaxyId = String(galaxy.id);
        button.setAttribute('aria-pressed', 'false');
        swatch.className = 'galaxy-swatch';
        swatch.style.backgroundColor = galaxy.color_hex;
        swatch.style.color = galaxy.color_hex;
        name.textContent = galaxy.name;
        distance.className = 'galaxy-distance';
        distance.textContent = `${formatCompact(galaxy.distance_mly, 2)} Mly`;
        button.append(swatch, name, distance);
        button.addEventListener('click', () => selectGalaxy(galaxy));
        galaxyList.appendChild(button);

        const option = document.createElement('option');
        option.value = String(galaxy.id);
        option.textContent = `${galaxy.name} · ${galaxyMorphologyLabel(galaxy)}`;
        galaxySelect.appendChild(option);
    });
    galaxySelect.value = selectedGalaxy ? String(selectedGalaxy.id) : '';
}

function updateGalaxySelection() {
    galaxyList.querySelectorAll('[data-galaxy-id]').forEach((button) => {
        const isSelected = selectedGalaxy && Number(button.dataset.galaxyId) === Number(selectedGalaxy.id);
        button.classList.toggle('is-selected', Boolean(isSelected));
        button.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    });
}

function renderBreadcrumbs() {
    breadcrumbs.textContent = '';
    const addSeparator = () => {
        const separator = document.createElement('span');
        separator.setAttribute('aria-hidden', 'true');
        separator.textContent = '›';
        breadcrumbs.appendChild(separator);
    };
    const addButton = (label, handler) => {
        const button = document.createElement('button');
        button.className = 'breadcrumb-button';
        button.type = 'button';
        button.textContent = label;
        button.addEventListener('click', handler);
        breadcrumbs.appendChild(button);
    };

    if (!selectedGalaxy) {
        breadcrumbs.textContent = 'CONNECTING TO CATALOG';
        return;
    }

    addButton('Observable Universe', () => flyTo(new THREE.Vector3(0, 0, 0), 0.95));
    addSeparator();
    addButton(selectedGalaxy.name, () => selectGalaxy(selectedGalaxy));
    if (selectedSystem) {
        addSeparator();
        addButton(selectedSystem.name, () => selectSystem(selectedSystem));
    }
    if (selectedPlanet) {
        addSeparator();
        addButton(selectedPlanet.name, () => selectPlanet(selectedPlanet));
    }
}

function populateSystemSelect() {
    systemSelect.textContent = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = starSystems.length ? 'Select a star system' : 'No catalogued systems yet';
    systemSelect.appendChild(placeholder);
    starSystems.forEach((system) => {
        const option = document.createElement('option');
        option.value = String(system.id);
        option.textContent = `${system.name} · ${system.spectral_class}`;
        systemSelect.appendChild(option);
    });
    systemSelect.disabled = starSystems.length === 0;
}

function populatePlanetSelect() {
    planetSelect.textContent = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = planets.length ? 'Select a planet' : 'No planets catalogued';
    planetSelect.appendChild(placeholder);
    planets.forEach((planet) => {
        const option = document.createElement('option');
        option.value = String(planet.id);
        option.textContent = planet.name;
        planetSelect.appendChild(option);
    });
    planetSelect.disabled = planets.length === 0;
}

async function selectGalaxy(galaxy) {
    if (!galaxy) {
        return;
    }
    selectedGalaxy = galaxy;
    galaxySelect.value = String(galaxy.id);
    const requestId = ++galaxyRequestId;
    systemRequestId += 1;
    planetRequestId += 1;
    selectedSystem = null;
    selectedPlanet = null;
    starSystems = [];
    planets = [];
    catalogCount.hidden = true;
    inspectorPanel.hidden = true;
    createGalaxyDisk(galaxy);
    applySpectrumFilter(activeSpectrum);
    flyTo(new THREE.Vector3(0, 0, 0), 0.52);
    updateGalaxySelection();
    renderBreadcrumbs();
    generateSystemButton.disabled = false;
    setText('selection-kind', 'GALACTIC DISK');
    setText('selection-title', galaxy.name);
    setText('selection-subtitle', galaxy.description || `${galaxy.type} galaxy · ${formatCompact(galaxy.distance_mly)} million light-years from Earth.`);
    setText('system-class', '—');
    setText('system-temperature', '—');
    populateSystemSelect();
    populatePlanetSelect();
    planetHitTargets = [];
    systemHitTargets = [];
    systemOrbitRecords = [];
    habitableZoneGroup = null;
    overlayToggle.hidden = true;
    logSection.hidden = true;
    setCatalogStatus(`Loading and surveying star systems in ${galaxy.name}…`);
    if (galaxy.isDemo) {
        starSystems = createDemoSystems(galaxy);
        createGalaxySystemMarkers(starSystems);
        populateSystemSelect();
        setCatalogStatus('Showing local demo star systems; database changes are unavailable.', true);
        return;
    }

    try {
        const response = await requestJson(`${API_URL}?action=get_systems&galaxy_id=${encodeURIComponent(galaxy.id)}`);
        if (requestId !== galaxyRequestId) {
            return;
        }
        starSystems = responseArray(response, 'star_systems');
        if (!starSystems.length) {
            starSystems = createDemoSystems(galaxy);
        }
        createGalaxySystemMarkers(starSystems);
        populateSystemSelect();
        setCatalogStatus(starSystems.some((system) => system.isDemo)
            ? 'The API returned no star systems; showing local demo systems.'
            : `${starSystems.length} catalogued star system${starSystems.length === 1 ? '' : 's'}. Click a star in the disk to explore its orbits.`,
        starSystems.some((system) => system.isDemo));
    } catch (error) {
        if (requestId === galaxyRequestId) {
            starSystems = createDemoSystems(galaxy);
            createGalaxySystemMarkers(starSystems);
            populateSystemSelect();
            setCatalogStatus(`Could not load star systems; showing local demo data. ${error.message}`, true);
        }
    }
}

function selectSystem(system) {
    systemLoadPromise = loadSystem(system);
    return systemLoadPromise;
}

async function loadSystem(system) {
    if (!system) {
        return;
    }
    selectedSystem = system;
    const requestId = ++systemRequestId;
    planetRequestId += 1;
    selectedPlanet = null;
    planets = system.isDemo ? (system.demoPlanets || createDemoPlanets(system)) : [];
    inspectorPanel.hidden = true;
    const focus = new THREE.Vector3(
        Number(system.display_x) || 0,
        Number(system.display_y) || 0,
        Number(system.display_z) || 0
    );
    flyTo(focus, 0.3);
    renderBreadcrumbs();
    systemSelect.value = String(system.id);
    setText('system-class', system.spectral_class);
    setText('system-temperature', `${formatCompact(system.temp_kelvin, 0)} K`);
    createSystemView(system, planets);
    createPlanetCloseup(null);
    logSection.hidden = true;
    populatePlanetSelect();
    setText('selection-kind', 'STAR SYSTEM');
    setText('selection-title', system.name);
    setText('selection-subtitle', `${system.spectral_class}-class host star · ${formatCompact(system.distance_ly)} light-years from Earth.`);
    if (system.isDemo) {
        setText('selection-kind', 'STAR SYSTEM · LOCAL DEMO');
        setText('selection-subtitle', 'These in-memory planets are illustrative and are not saved to the database.');
        updatePlanetTelemetry(null);
        setCatalogStatus('Showing local demo planets; database changes are unavailable.', true);
        return;
    }

    try {
        const response = await requestJson(`${API_URL}?action=planets&system_id=${encodeURIComponent(system.id)}`);
        if (requestId !== systemRequestId) {
            return;
        }
        planets = responseArray(response, 'planets');
        populatePlanetSelect();
        createSystemView(system, planets);
        updatePlanetTelemetry(null);
        setText('selection-kind', planets.length ? 'STAR SYSTEM · PLANETARY ORBITS' : 'STAR SYSTEM · NO CATALOGUED PLANETS');
        setText('selection-title', system.name);
        setText('selection-subtitle', planets.length
            ? `${system.spectral_class}-class star · click an orbiting world to inspect it.`
            : `${system.spectral_class}-class star · no planets are recorded for this system.`);
        if (!planets.length) {
            setCatalogStatus('No catalogued planets were found for this star system.');
        }
    } catch (error) {
        if (requestId === systemRequestId) {
            planets = [];
            populatePlanetSelect();
            createSystemView(system, planets);
            updatePlanetTelemetry(null);
            setText('selection-kind', 'STAR SYSTEM · CATALOG UNAVAILABLE');
            setText('selection-subtitle', 'The planet catalog could not be loaded; no substitute planets are shown.');
            setCatalogStatus(`Could not load planets. ${error.message}`, true);
        }
    }
}

async function selectPlanet(planet) {
    if (!planet) {
        return;
    }
    const requestId = ++planetRequestId;
    let planetDetails = planet;
    if (!planet.isDemo) {
        try {
            const response = await requestJson(`${API_URL}?action=planet&planet_id=${encodeURIComponent(planet.id)}`);
            if (!response.planet || typeof response.planet !== 'object') {
                throw new Error('The selected planet was not returned by the astronomy API.');
            }
            planetDetails = response.planet;
        } catch (error) {
            if (requestId !== planetRequestId) {
                return;
            }
            setCatalogStatus(`Could not load planet details; showing available catalog data. ${error.message}`, true);
        }
    }
    if (requestId !== planetRequestId) {
        return;
    }

    selectedPlanet = planetDetails;
    planetSelect.value = String(selectedPlanet.id);
    renderBreadcrumbs();
    createPlanetCloseup(selectedPlanet);
    flyTo(new THREE.Vector3(0, 0, 0), 0.015, true);
    logSection.hidden = false;
    if (selectedPlanet.isDemo) {
        setFieldNotesDisabled(true);
        showFieldNotesMessage('Local demo planet: field notes are not connected to the database.');
        setCatalogStatus('Inspecting a local demo planet; field notes cannot be saved.', true);
        return;
    }
    setFieldNotesDisabled(false);
    observatoryLogs.textContent = '';
    await loadObservatoryLogs(selectedPlanet.id, requestId);
}

async function resetToSolarSystem() {
    const milkyWay = galaxies.find((galaxy) => galaxy.name === 'Milky Way');
    if (!milkyWay) {
        throw new Error('The Milky Way is missing from the galaxy catalog.');
    }

    universeRoot.rotation.set(0, 0, 0);
    await selectGalaxy(milkyWay);
    const solarSystem = starSystems.find((system) => system.name === 'Solar System') || starSystems[0];
    if (!solarSystem) {
        throw new Error('No star system is available in the Milky Way catalog.');
    }
    await selectSystem(solarSystem);
}

async function loadObservatoryLogs(planetId, requestId = planetRequestId) {
    let response;
    try {
        response = await requestJson(`${API_URL}?action=logs&planet_id=${encodeURIComponent(planetId)}`);
    } catch (error) {
        if (requestId === planetRequestId && selectedPlanet &&
            Number(selectedPlanet.id) === Number(planetId)) {
            showFieldNotesMessage('Field notes are unavailable while the API is disconnected.');
            setCatalogStatus(`Could not load field notes: ${error.message}`, true);
        }
        return;
    }
    if (requestId !== planetRequestId || !selectedPlanet || Number(selectedPlanet.id) !== Number(planetId)) {
        return;
    }
    observatoryLogs.textContent = '';
    const logs = responseArray(response, 'logs');
    if (!logs.length) {
        const empty = document.createElement('li');
        empty.textContent = 'No observations logged for this world yet.';
        observatoryLogs.appendChild(empty);
        return;
    }
    logs.forEach((entry) => {
        const item = document.createElement('li');
        const author = document.createElement('strong');
        author.textContent = `${entry.astronomer_name}: `;
        item.append(author, document.createTextNode(entry.observation_note));
        observatoryLogs.appendChild(item);
    });
}

async function generateSystem() {
    if (!selectedGalaxy) {
        return;
    }
    const galaxyId = Number(selectedGalaxy.id);
    const galaxyName = selectedGalaxy.name;
    generateSystemButton.disabled = true;
    setCatalogStatus(`Generating a star system in ${galaxyName}…`);
    try {
        const response = await requestJson(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'generate_system', galaxy_id: galaxyId }),
        });
        invalidateApiCache('galaxies');
        invalidateApiCache('get_systems', 'galaxy_id', galaxyId);
        invalidateApiCache('search');
        if (!selectedGalaxy || Number(selectedGalaxy.id) !== galaxyId) {
            setCatalogStatus(`${response.star_system.name} was saved in ${galaxyName}. Select that galaxy to explore it.`);
            return;
        }
        starSystems.push(response.star_system);
        createGalaxySystemMarkers(starSystems);
        populateSystemSelect();
        systemSelect.value = String(response.star_system.id);
        setCatalogStatus(`Saved ${response.star_system.name} with ${response.planets.length} procedural planets.`);
        await selectSystem(response.star_system);
    } catch (error) {
        setCatalogStatus(`Could not generate star system: ${error.message}`, true);
    } finally {
        generateSystemButton.disabled = !selectedGalaxy;
    }
}

function renderSearchResults(results) {
    searchResults.textContent = '';
    if (!results.length) {
        const empty = document.createElement('li');
        empty.className = 'search-result';
        empty.textContent = 'No matching galaxies, stars, or planets.';
        searchResults.appendChild(empty);
        return;
    }

    results.slice(0, 20).forEach((result) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        const title = document.createElement('strong');
        const context = document.createElement('span');
        const labels = { galaxy: 'GALAXY', system: 'STAR SYSTEM', planet: 'PLANET' };
        button.className = 'search-result';
        button.type = 'button';
        title.textContent = result.name;
        context.textContent = result.kind === 'planet'
            ? `${result.planet_type} · ${result.system_name} · ${result.galaxy_name}`
            : result.kind === 'system'
                ? `Star system · ${result.galaxy_name}`
                : `${result.type} galaxy`;
        button.append(title, document.createTextNode(`  ·  ${labels[result.kind] || 'OBJECT'}  `), context);
        button.addEventListener('click', () => {
            searchModal.classList.add('hidden');
            navigateToSearchResult(result).catch((error) => {
                setCatalogStatus(`Could not navigate to search result: ${error.message}`, true);
            });
        });
        item.appendChild(button);
        searchResults.appendChild(item);
    });
}

async function navigateToSearchResult(result) {
    const galaxyId = Number(result.kind === 'galaxy' ? result.id : result.galaxy_id);
    const galaxy = result.kind === 'galaxy'
        ? result
        : galaxies.find((entry) => Number(entry.id) === galaxyId);
    if (!galaxy) {
        throw new Error('The result’s galaxy is no longer in the catalog.');
    }
    await selectGalaxy(galaxy);
    if (result.kind === 'galaxy') {
        return;
    }

    const systemId = Number(result.kind === 'system' ? result.id : result.system_id);
    const system = starSystems.find((entry) => Number(entry.id) === systemId);
    if (!system) {
        throw new Error('The result’s star system could not be loaded.');
    }
    await selectSystem(system);
    if (result.kind === 'planet') {
        const planet = planets.find((entry) => Number(entry.id) === Number(result.id));
        if (!planet) {
            throw new Error('The result’s planet could not be loaded.');
        }
        await selectPlanet(planet);
    }
}

function openSearch() {
    searchModal.classList.remove('hidden');
    searchInput.focus();
}

function openCatalogPicker(target) {
    const trigger = target === 'system' ? selectSystemButton : changeGalaxyButton;
    catalogPickerTrigger = trigger;
    catalogPicker.hidden = false;
    catalogPicker.setAttribute('aria-hidden', 'false');
    changeGalaxyButton.setAttribute('aria-expanded', 'true');
    selectSystemButton.setAttribute('aria-expanded', 'true');

    if (target === 'system' && systemSelect.disabled) {
        setCatalogStatus('Choose a galaxy first to load its star systems.', true);
        galaxySelect.focus();
        return;
    }
    (target === 'system' ? systemSelect : galaxySelect).focus();
}

function closeCatalogPicker() {
    if (catalogPicker.hidden) {
        return;
    }
    catalogPicker.hidden = true;
    catalogPicker.setAttribute('aria-hidden', 'true');
    changeGalaxyButton.setAttribute('aria-expanded', 'false');
    selectSystemButton.setAttribute('aria-expanded', 'false');
    if (catalogPickerTrigger) {
        catalogPickerTrigger.focus();
    }
}

function searchCosmos(query) {
    const requestId = ++searchRequestId;
    window.clearTimeout(searchDebounce);
    if (!query.trim()) {
        searchResults.textContent = '';
        return;
    }

    searchDebounce = window.setTimeout(async () => {
        try {
            const response = await requestJson(`${API_URL}?action=search&q=${encodeURIComponent(query.trim())}`);
            if (requestId === searchRequestId) {
                renderSearchResults(responseArray(response, 'results'));
            }
        } catch (error) {
            if (requestId === searchRequestId) {
                const normalizedQuery = query.trim().toLocaleLowerCase();
                const localResults = [
                    ...galaxies.map((galaxy) => ({ ...galaxy, kind: 'galaxy' })),
                    ...starSystems.map((system) => ({
                        ...system,
                        kind: 'system',
                        galaxy_id: system.galaxy_id ?? selectedGalaxy?.id,
                        galaxy_name: selectedGalaxy?.name || 'Unknown galaxy',
                    })),
                    ...planets.map((planet) => ({
                        ...planet,
                        kind: 'planet',
                        system_id: planet.system_id ?? selectedSystem?.id,
                        system_name: selectedSystem?.name || 'Unknown system',
                        galaxy_id: selectedGalaxy?.id,
                        galaxy_name: selectedGalaxy?.name || 'Unknown galaxy',
                    })),
                ].filter((entry) => entry.name.toLocaleLowerCase().includes(normalizedQuery));
                renderSearchResults(localResults);
                setCatalogStatus(`Search API unavailable; searched loaded local data. ${error.message}`, true);
            }
        }
    }, 180);
}

async function saveObservatoryLog(event) {
    event.preventDefault();
    if (!selectedPlanet) {
        setCatalogStatus('Select a planet before saving an observation.', true);
        return;
    }
    if (selectedPlanet.isDemo) {
        setCatalogStatus('Field notes cannot be saved for local demo planets.', true);
        return;
    }
    const submitButton = logForm.querySelector('[type="submit"]');
    submitButton.disabled = true;
    const planetId = Number(selectedPlanet.id);
    const formData = new FormData(logForm);
    try {
        await requestJson(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'add_log',
                planet_id: planetId,
                astronomer_name: formData.get('astronomer_name'),
                observation_note: formData.get('observation_note'),
            }),
        });
        invalidateApiCache('logs', 'planet_id', planetId);
        logForm.reset();
        setCatalogStatus('Observation saved.');
        if (selectedPlanet && Number(selectedPlanet.id) === planetId) {
            await loadObservatoryLogs(planetId);
        }
    } catch (error) {
        setCatalogStatus(`Could not save observation: ${error.message}`, true);
    } finally {
        submitButton.disabled = false;
    }
}

function showNasaSyncToast(message, detail, isLoading = false, isError = false) {
    window.clearTimeout(nasaSyncToastTimer);
    window.clearTimeout(nasaSyncHideTimer);
    nasaSyncMessage.textContent = message;
    nasaSyncDetail.textContent = detail;
    nasaSyncToast.hidden = false;
    nasaSyncToast.classList.toggle('is-loading', isLoading);
    nasaSyncToast.classList.toggle('is-error', isError);
    nasaSyncToast.classList.remove('is-hiding');
}

function hideNasaSyncToast() {
    nasaSyncToast.classList.add('is-hiding');
    nasaSyncHideTimer = window.setTimeout(() => {
        nasaSyncToast.hidden = true;
        nasaSyncToast.classList.remove('is-hiding');
    }, 280);
}

async function refreshMilkyWayCatalog() {
    const catalog = await requestJson(`${API_URL}?action=galaxies`);
    galaxies = responseArray(catalog, 'galaxies');
    populateGalaxyList();
    createLocalGroup(galaxies);
    applySpectrumFilter(activeSpectrum);

    const milkyWay = galaxies.find((galaxy) => galaxy.name === 'Milky Way');
    if (!milkyWay) {
        throw new Error('The Milky Way galaxy is missing from the refreshed catalog.');
    }
    await selectGalaxy(milkyWay);
    if (!starSystems.length) {
        throw new Error('The Milky Way star map could not be refreshed.');
    }
}

async function syncNasaCatalog() {
    nasaSyncButton.disabled = true;
    showNasaSyncToast(
        'Syncing confirmed exoplanets from NASA…',
        'Querying the NASA Exoplanet Archive and updating the Milky Way catalog.',
        true
    );

    try {
        const response = await requestJson('sync_nasa.php', {
            method: 'POST',
            headers: { Accept: 'application/json' },
        });
        invalidateApiCache();
        await refreshMilkyWayCatalog();
        const imported = Number(response.imported) || 0;
        const updated = Number(response.updated) || 0;
        showNasaSyncToast(
            `Imported ${imported} new confirmed NASA exoplanet${imported === 1 ? '' : 's'}`,
            `${updated} existing record${updated === 1 ? '' : 's'} updated. Milky Way star map refreshed.`,
            false
        );
        nasaSyncToastTimer = window.setTimeout(hideNasaSyncToast, 8000);
    } catch (error) {
        showNasaSyncToast(
            'NASA catalog sync failed',
            error.message,
            false,
            true
        );
        nasaSyncToastTimer = window.setTimeout(hideNasaSyncToast, 12000);
    } finally {
        nasaSyncButton.disabled = false;
    }
}

function pointerPosition(event) {
    const bounds = canvas.getBoundingClientRect();
    pointerNdc.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    pointerNdc.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
}

function hideStarHoverTooltip() {
    starHoverTooltip.hidden = true;
    canvas.style.cursor = 'grab';
}

function updateStarHoverTooltip(event) {
    if (
        zoomProgress < 0.39
        || zoomProgress >= 0.67
        || !galaxySystemPoints
        || !galaxySystemPoints.visible
    ) {
        hideStarHoverTooltip();
        return;
    }

    pointerPosition(event);
    raycaster.setFromCamera(pointerNdc, camera);
    const hit = raycaster.intersectObject(galaxySystemPoints, false)[0];
    const system = hit && galaxySystemPoints.userData.systemRows[hit.index];
    if (!system) {
        hideStarHoverTooltip();
        return;
    }

    const planetCount = Number(system.planet_count) || 0;
    starHoverTooltip.textContent = `${system.name} · ${planetCount} planet${planetCount === 1 ? '' : 's'}`;
    starHoverTooltip.style.left = `${Math.min(event.clientX + 14, window.innerWidth - 260)}px`;
    starHoverTooltip.style.top = `${Math.min(event.clientY + 14, window.innerHeight - 48)}px`;
    starHoverTooltip.hidden = false;
    canvas.style.cursor = 'pointer';
}

function inspectAtPointer(event) {
    if (!rendererReady) {
        return;
    }
    pointerPosition(event);
    raycaster.setFromCamera(pointerNdc, camera);

    if (zoomProgress >= 0.63 && galaxyPickerTargets.length) {
        const galaxyHits = raycaster.intersectObjects(galaxyPickerTargets, false);
        if (galaxyHits.length) {
            const hit = galaxyHits[0].object.userData;
            if (hit.visualName && hit.galaxy) {
                if (hit.visualName !== hit.galaxy.name) {
                    setCatalogStatus(`${hit.visualName} is a simulated group member; opening its nearest catalogued galaxy, ${hit.galaxy.name}.`);
                }
                selectGalaxy(hit.galaxy);
                return;
            }
        }
    }

    if (zoomProgress >= 0.39 && zoomProgress < 0.67 && galaxySystemPoints) {
        const systemHits = raycaster.intersectObject(galaxySystemPoints, false);
        if (systemHits.length) {
            const system = galaxySystemPoints.userData.systemRows[systemHits[0].index];
            if (system) {
                hideStarHoverTooltip();
                selectSystem(system);
                return;
            }
        }
    }

    const activePlanetTargets = planetOrbitMode && planetSurface
        ? [planetSurface]
        : planetHitTargets.filter((target) => target.userData.systemViewPlanet);
    if (activePlanetTargets.length && zoomProgress < 0.55) {
        const planetHits = raycaster.intersectObjects(activePlanetTargets, false);
        if (planetHits.length) {
            const id = planetHits[0].object.userData.planetId;
            const match = planets.find((planet) => Number(planet.id) === Number(id));
            if (match) {
                selectPlanet(match);
                return;
            }
        }
    }

    if (!planetOrbitMode && systemHitTargets.length && zoomProgress < 0.4) {
        const starHits = raycaster.intersectObjects(systemHitTargets, false);
        if (starHits.length) {
            const systemId = starHits[0].object.userData.systemId;
            const system = starSystems.find((entry) => Number(entry.id) === Number(systemId));
            if (system) {
                selectSystem(system);
            }
        }
    }
}

function installCanvasControls() {
    canvas.addEventListener('wheel', (event) => {
        event.preventDefault();
        const deltaY = event.deltaMode === WheelEvent.DOM_DELTA_LINE
            ? event.deltaY * 16
            : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
                ? event.deltaY * window.innerHeight
                : event.deltaY;
        handleWheelZoom(deltaY);
    }, { passive: false });

    canvas.addEventListener('pointerdown', (event) => {
        hideStarHoverTooltip();
        canvas.setPointerCapture(event.pointerId);
        activePointers.set(event.pointerId, {
            x: event.clientX,
            y: event.clientY,
            startX: event.clientX,
            startY: event.clientY,
            moved: false,
        });
    });

    canvas.addEventListener('pointermove', (event) => {
        const pointer = activePointers.get(event.pointerId);
        if (!pointer) {
            updateStarHoverTooltip(event);
            return;
        }
        hideStarHoverTooltip();
        const deltaX = event.clientX - pointer.x;
        const deltaY = event.clientY - pointer.y;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        if (Math.abs(event.clientX - pointer.startX) + Math.abs(event.clientY - pointer.startY) > 7) {
            pointer.moved = true;
        }

        if (activePointers.size >= 2) {
            const positions = Array.from(activePointers.values());
            const distance = Math.hypot(positions[0].x - positions[1].x, positions[0].y - positions[1].y);
            if (pointer.previousPinchDistance) {
                setZoomTarget(targetZoom + (pointer.previousPinchDistance - distance) * 0.0012);
            }
            pointer.previousPinchDistance = distance;
            positions.forEach((entry) => { entry.previousPinchDistance = distance; });
        } else if (pointer.moved && planetOrbitMode) {
            planetCameraYaw -= deltaX * 0.006;
            planetCameraPitch = clamp(planetCameraPitch + deltaY * 0.005, -1.35, 1.35);
        } else if (pointer.moved) {
            universeRoot.rotation.y += deltaX * 0.0046;
            universeRoot.rotation.x = clamp(universeRoot.rotation.x + deltaY * 0.0042, -1.35, 1.35);
        }
    });

    const finishPointer = (event) => {
        const pointer = activePointers.get(event.pointerId);
        if (!pointer) {
            return;
        }
        activePointers.delete(event.pointerId);
        if (!pointer.moved && activePointers.size === 0) {
            inspectAtPointer(event);
        }
    };
    canvas.addEventListener('pointerup', finishPointer);
    canvas.addEventListener('pointercancel', (event) => activePointers.delete(event.pointerId));
    canvas.addEventListener('lostpointercapture', (event) => activePointers.delete(event.pointerId));
    canvas.addEventListener('pointerleave', hideStarHoverTooltip);
}

function installControls() {
    window.addEventListener('cosmic:mission-trajectory', (event) => {
        renderMissionTrajectory(event.detail);
    });
    changeGalaxyButton.addEventListener('click', () => openCatalogPicker('galaxy'));
    selectSystemButton.addEventListener('click', () => openCatalogPicker('system'));
    closeCatalogPickerButton.addEventListener('click', closeCatalogPicker);
    galaxySelect.addEventListener('change', () => {
        const galaxy = galaxies.find((entry) => String(entry.id) === galaxySelect.value);
        if (galaxy) {
            selectGalaxy(galaxy);
        }
    });
    scaleSlider.addEventListener('input', () => setZoomTarget(Number(scaleSlider.value) / 100));
    document.querySelectorAll('.scale-mark').forEach((mark) => {
        mark.addEventListener('click', () => setZoomTarget(mark.dataset.scale));
    });
    systemSelect.addEventListener('change', () => {
        const system = starSystems.find((entry) => String(entry.id) === systemSelect.value);
        if (system) {
            selectSystem(system);
            closeCatalogPicker();
        }
    });
    planetSelect.addEventListener('change', () => {
        const planet = planets.find((entry) => String(entry.id) === planetSelect.value);
        if (planet) {
            selectPlanet(planet);
            closeCatalogPicker();
        }
    });
    generateSystemButton.addEventListener('click', generateSystem);
    if (resetUniverseButton) {
        resetUniverseButton.addEventListener('click', () => {
            resetToSolarSystem().catch((error) => {
                setCatalogStatus(`Could not reset to the Solar System: ${error.message}`, true);
            });
        });
    }
    nasaSyncButton.addEventListener('click', syncNasaCatalog);
    logForm.addEventListener('submit', saveObservatoryLog);
    searchButton.addEventListener('click', openSearch);
    searchInput.addEventListener('input', () => searchCosmos(searchInput.value));
    searchModal.addEventListener('click', (event) => {
        if (event.target === searchModal) {
            searchModal.classList.add('hidden');
        }
    });
    $('close-inspector').addEventListener('click', () => {
        inspectorPanel.hidden = true;
    });
    document.querySelectorAll('.filter-btn[data-filter]').forEach((button) => {
        button.addEventListener('click', () => applySpectrumFilter(button.dataset.filter));
    });
    habitableZoneButton.addEventListener('click', () => {
        habitableZoneEnabled = !habitableZoneEnabled;
        if (habitableZoneGroup) {
            habitableZoneGroup.visible = habitableZoneEnabled;
        }
        habitableZoneButton.textContent = `Habitable Zone: ${habitableZoneEnabled ? 'ON' : 'OFF'}`;
        habitableZoneButton.setAttribute('aria-pressed', habitableZoneEnabled ? 'true' : 'false');
    });
    overlayToggle.addEventListener('click', () => {
        if (!planetOverlay) {
            return;
        }
        planetOverlay.visible = !planetOverlay.visible;
        overlayToggle.setAttribute('aria-pressed', planetOverlay.visible ? 'true' : 'false');
        overlayToggle.textContent = planetOverlay.visible
            ? `Hide axial tilt & orbit overlay · ${axialTiltDegrees.toFixed(1)}°`
            : 'Axial tilt & orbit overlay';
    });
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            openSearch();
            return;
        }
        if (event.key === 'Escape' && !searchModal.classList.contains('hidden')) {
            searchModal.classList.add('hidden');
            searchButton.focus();
            return;
        }
        if (event.key === 'Escape' && !catalogPicker.hidden) {
            closeCatalogPicker();
            return;
        }
        if (event.target instanceof HTMLElement &&
            ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName)) {
            return;
        }
        if (event.key === '+' || event.key === '=') {
            setZoomTarget(targetZoom - 0.035);
        } else if (event.key === '-' || event.key === '_') {
            setZoomTarget(targetZoom + 0.035);
        }
    });
}

async function loadCatalog() {
    try {
        const response = await requestJson(`${API_URL}?action=galaxies`);
        galaxies = responseArray(response, 'galaxies');
        if (!galaxies.length) {
            throw new Error('The API returned no galaxies.');
        }
        populateGalaxyList();
        createLocalGroup(galaxies);
        applySpectrumFilter(activeSpectrum);

        const home = galaxies.find((galaxy) => galaxy.name === 'Milky Way') || galaxies[0];
        await selectGalaxy(home);
    } catch (error) {
        galaxies = [createDemoGalaxy()];
        populateGalaxyList();
        createLocalGroup(galaxies);
        applySpectrumFilter(activeSpectrum);
        setText('selection-kind', 'LOCAL DEMO CATALOG');
        setText('selection-title', 'Milky Way · Local Demo');
        setText('selection-subtitle', 'The database catalog is unavailable; showing in-memory demo data.');
        await selectGalaxy(galaxies[0]);
        setCatalogStatus(`Galaxy catalog unavailable; showing local demo data. ${error.message}`, true);
    }
}

async function initializeRenderer() {
    const makeRenderer = (forceWebGL = false) => new THREE.WebGPURenderer({
        canvas,
        antialias: true,
        alpha: true,
        logarithmicDepthBuffer: true,
        forceWebGL,
    });

    try {
        renderer = makeRenderer(false);
        await renderer.init();
    } catch (webgpuError) {
        console.warn('WebGPU renderer initialization failed; retrying with WebGL 2.', webgpuError);
        try {
            renderer?.dispose();
        } catch (disposeError) {
            console.warn('Could not dispose the failed WebGPU renderer.', disposeError);
        }
        const replacementCanvas = document.createElement('canvas');
        replacementCanvas.id = 'universe-canvas';
        replacementCanvas.setAttribute('aria-label', 'Interactive logarithmic 3D universe explorer');
        canvas.replaceWith(replacementCanvas);
        canvas = replacementCanvas;
        renderer = new THREE.WebGPURenderer({
            canvas: replacementCanvas,
            antialias: true,
            alpha: true,
            logarithmicDepthBuffer: true,
            forceWebGL: true,
        });
        try {
            await renderer.init();
        } catch (webglError) {
            loadErrorMessage.textContent = `WebGPU: ${webgpuError.message} WebGL 2: ${webglError.message}`;
            loadError.classList.add('is-visible');
            setRendererStatus('RENDERER ERROR', 'error');
            throw webglError;
        }
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    rendererReady = true;
    const isWebGL = renderer.backend && renderer.backend.isWebGLBackend;
    setRendererStatus(isWebGL ? 'WEBGL 2 FALLBACK' : 'WEBGPU BACKEND', 'ready');
    installCanvasControls();
    resize();
    requestAnimationFrame(animate);
}

function initialize() {
    createCosmicWeb();
    installControls();
    updateScaleReadout(true);
    loadCatalog();
    initializeRenderer().catch((error) => {
        console.error('Could not initialize the cosmic renderer.', error);
    });
}

initialize();
