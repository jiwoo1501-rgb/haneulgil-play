/* global Cesium */
// Cesium 화면: 지구·지형·건물, 항공기 모델, 조명, 카메라 시점, PAPI
import { CESIUM_TOKEN } from './config.js?v=202612110203';
import { v3, quat, enu, geodeticToEcef, ecefToGeodetic, DEG, clamp, angDiff, destPoint, distBrg } from './geo.js?v=202612110203';
import { rwyRel } from './nav.js?v=202612110203';
import { FlatTerrainProvider, sampleRunway, buildAirportZone } from './flatten.js?v=202612110203';
import { AIRPORT_AREAS } from '../data/airport-areas.js?v=202612110203';

const C3 = (a) => new Cesium.Cartesian3(a[0], a[1], a[2]);

// 화질 단계: 해상도 배율(scale, 자동 조절 하한 minScale), MSAA, 지형 세밀도(sse), 그림자, 건물 세밀도, 안개
const QUALITY = {
  high: { retina: true, scale: 1, minScale: 0.6, msaa: 4, sse: 1.5, shadows: true, shadowSize: 2048, soft: true, bldSse: 8, fog: 1.6e-4, cache: 400, clouds: 80 },
  mid: { retina: false, scale: 1, minScale: 0.6, msaa: 1, sse: 2, shadows: true, shadowSize: 2048, soft: true, bldSse: 16, fog: 2.0e-4, cache: 300, clouds: 60 },
  low: { retina: false, scale: 1, minScale: 0.5, msaa: 1, sse: 3, shadows: false, bldSse: 32, fog: 2.6e-4, cache: 150, clouds: 16 },
};
const gltfToBody = (p) => [p[2], -p[0], -p[1]];
const PAPI_RED = Cesium.Color.fromCssColorString('#ff2020');
// 입자 색: 매 프레임 새 객체를 만들지 않도록 재사용 (ParticleSystem은 넣은 값을 복사해 씀)
const FXC = [new Cesium.Color(), new Cesium.Color()];
const fxCol = (i, r, g, b, a) => { const c = FXC[i]; c.red = r; c.green = g; c.blue = b; c.alpha = a; return c; };
const SQ = new Cesium.Quaternion(), SM3 = new Cesium.Matrix3(), SM4 = new Cesium.Matrix4();

// 부드러운 원형 입자 이미지
function puffImage() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return c;
}

// 입자 방출기 자세: 방출기 +Z축을 모델 좌표(glTF) 방향 dir로, 위치 pos로
function emitterMatrix(pos, dir) {
  const z = Cesium.Cartesian3.normalize(new Cesium.Cartesian3(dir[0], dir[1], dir[2]), new Cesium.Cartesian3());
  const ref = Math.abs(z.y) < 0.9 ? Cesium.Cartesian3.UNIT_Y : Cesium.Cartesian3.UNIT_X;
  const x = Cesium.Cartesian3.normalize(Cesium.Cartesian3.cross(ref, z, new Cesium.Cartesian3()), new Cesium.Cartesian3());
  const y = Cesium.Cartesian3.cross(z, x, new Cesium.Cartesian3());
  const rot = new Cesium.Matrix3(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z);
  return Cesium.Matrix4.fromRotationTranslation(rot, new Cesium.Cartesian3(pos[0], pos[1], pos[2]));
}

export class View {
  // runways: 모든 활주로 끝 기하 (양방향). 지형 측정 → 평탄화 지형 제공자 생성 후 화면 생성
  // 지형 서비스 연결 + 활주로 높이 측정 (네트워크만, 화면 없음) — 메뉴를 보는 동안 미리 시작해 비행 시작을 빠르게 함.
  // 활주로 높이는 바뀌지 않는 지형 자료라 브라우저에 저장해 두고 다음부터는 다시 재지 않음
  prepare(runways, onMsg = () => {}) {
    if (this._prep) return this._prep;
    this._prep = (async () => {
      Cesium.Ion.defaultAccessToken = CESIUM_TOKEN;
      const inner = await Cesium.createWorldTerrainAsync({ requestWaterMask: true, requestVertexNormals: true });
      onMsg('활주로·공항 부지 높이 측정 중…');
      // 물리적 활주로 1개당 한쪽 끝만 원본 높이 샘플링
      const samples = new Map();
      const seen = new Set();
      const phys = runways.filter((g) => { const k = g.icao + g.rwyId; if (seen.has(k)) return false; seen.add(k); return true; });
      const KEY = 'skysim.rwyH.v1';
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { saved = null; }
      const keyOf = (g) => g.icao + g.rwyId + g.name;
      const ok = saved && phys.every((g) => Array.isArray(saved[keyOf(g)]) && saved[keyOf(g)].every((p) => Number.isFinite(p.h)));
      if (ok) for (const g of phys) samples.set(keyOf(g), saved[keyOf(g)]);
      else {
        await Promise.all(phys.map(async (g) => samples.set(keyOf(g), await sampleRunway(inner, g))));
        try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(samples))); } catch { /* 저장 불가 */ }
      }
      return { inner, samples };
    })();
    this._prep.catch(() => { this._prep = null; });   // 실패하면 다음에 다시 시도
    return this._prep;
  }

  async init(container, opts, runways, onMsg = () => {}) {
    this.opts = opts;
    const q = opts.quality;
    const { inner, samples } = await this.prepare(runways, onMsg);
    // 메뉴 뒤에서 미리 만들 때는 일을 잘게 나눠 사이사이 화면을 그리게 함 (7회차: 공항 평탄화 4곳 + 3D 화면 생성을 한 번에 해서
    //  휴대폰(4배 느림) 메뉴에서 90ms 넘게 멈칫 → 나눠서 한 덩어리를 짧게)
    const pause = () => (this.idleBuild ? new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 250 }) : setTimeout(r, 16))) : null);
    const zones = [];
    for (const icao of new Set(runways.map((g) => g.icao))) {
      const list = runways.filter((g) => g.icao === icao);
      if (!AIRPORT_AREAS[icao]) continue;
      await pause();
      zones.push(buildAirportZone(list[0].apt, list, samples, AIRPORT_AREAS[icao]));
    }
    await pause();
    this.zones = zones;
    const terrainProvider = new FlatTerrainProvider(inner, zones);
    this.terrainProvider = terrainProvider;
    const Q = QUALITY[q] || QUALITY.mid;
    this.Q = Q;
    const viewer = new Cesium.Viewer(container, {
      terrainProvider,
      baseLayer: Cesium.ImageryLayer.fromWorldImagery({ style: Cesium.IonWorldImageryStyle.AERIAL }),
      baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
      navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false,
      infoBox: false, selectionIndicator: false, shouldAnimate: true,
      msaaSamples: Q.msaa,
      shadows: false,
      terrainShadows: Q.shadows ? Cesium.ShadowMode.RECEIVE_ONLY : Cesium.ShadowMode.DISABLED,
    });
    this.viewer = viewer;
    // 메뉴 뒤에서 미리 만드는 경우: 처음부터 그리지 않음 (비행 시작 때 setRenderMode('live'))
    if (this.idleBuild) { this._rmode = 'off'; viewer.useDefaultRenderLoop = false; }
    const scene = viewer.scene;
    this.scene = scene;
    this.camera = scene.camera;
    // 해상도: 보통·낮음은 화면(CSS) 해상도 기준, 높음만 레티나 해상도(최대 2배)
    //  (이전: 레티나 2배 × 1.5배 = 3배 해상도로 그려서 매우 느렸음)
    viewer.useBrowserRecommendedResolution = !Q.retina;
    this.baseScale = Q.retina ? Math.min(1, 2 / Math.max(1, window.devicePixelRatio)) : Q.scale;
    viewer.resolutionScale = this.baseScale;
    scene.screenSpaceCameraController.enableInputs = false;
    scene.globe.enableLighting = true;
    scene.globe.baseColor = Cesium.Color.fromCssColorString('#5d6a5a');
    scene.globe.depthTestAgainstTerrain = true;
    scene.globe.maximumScreenSpaceError = Q.sse;
    scene.globe.tileCacheSize = Q.cache;
    scene.globe.preloadSiblings = false;
    scene.globe.preloadAncestors = true;
    scene.fog.enabled = true;
    scene.fog.density = Q.fog;
    scene.fog.screenSpaceErrorFactor = 3;
    if (scene.atmosphere && Cesium.DynamicAtmosphereLightingType) scene.atmosphere.dynamicLighting = Cesium.DynamicAtmosphereLightingType.SUNLIGHT;
    scene.postProcessStages.fxaa.enabled = Q.msaa <= 1;
    if (viewer.shadowMap) {
      // 그림자: 가까운 범위만 촘촘하게 (400m → 250m, 보통 화질도 2048·부드러운 그림자 — 계단처럼 깨지던 그림자 정리)
      viewer.shadowMap.maximumDistance = 250;
      viewer.shadowMap.size = Q.shadowSize || 1024;
      viewer.shadowMap.softShadows = !!Q.soft;
      viewer.shadowMap.darkness = 0.35;
    }
    if (/[?&]fps\b/.test(location.search)) scene.debugShowFramesPerSecond = true;
    this.camera.frustum.near = 0.3;

    // 건물
    try {
      if (opts.buildings === 'osm') {
        // 높이 자료가 잘못된 OSM 건물(수백 m 기둥) 숨김 — 국내 350m 넘는 건물은 롯데월드타워뿐
        this.tiles = await Cesium.createOsmBuildingsAsync({
          style: new Cesium.Cesium3DTileStyle({
            show: "${feature['cesium#estimatedHeight']} < 350 || ${feature['name']} === '롯데월드타워' || ${feature['name:en']} === 'Lotte World Tower'",
          }),
        });
        scene.primitives.add(this.tiles);
      } else if (opts.buildings === 'google') {
        this.tiles = await Cesium.createGooglePhotorealistic3DTileset();
        scene.primitives.add(this.tiles);
      }
      if (this.tiles) { this.tiles.maximumScreenSpaceError = Q.bldSse; this.tiles.cacheBytes = 256 * 1024 * 1024; }
    } catch (e) { console.warn('건물 불러오기 실패', e); }

    this.points = scene.primitives.add(new Cesium.PointPrimitiveCollection());
    this.look = { h: 0, p: 0, r: 1, oh: 200 * DEG, op: 12 * DEG, or: 1 };
    this.mode = 'chase';
    this._carto = new Cesium.Cartographic();
    this._m4 = new Cesium.Matrix4();
    this.setupMouse();
    return this;
  }

  // 화면 없애기 — 메뉴에서 미리 만들어 둔 뒤 첫 비행 전에 화질·건물 설정이 바뀐 경우에만 씀 (새로고침 대신)
  destroy() {
    this.sleeves = []; this.socks = null;
    if (this.viewer && !this.viewer.isDestroyed()) this.viewer.destroy();
    for (const k of ['viewer', 'scene', 'camera', 'tiles', 'points', 'clouds', '_cl', 'rwyLights', 'papi', 'model', 'fx', '_rmode', '_adapt', 'opts']) this[k] = null;
  }

  setTime(opt) {
    const clock = this.viewer.clock;
    let date = new Date();
    if (opt !== 'now') {
      const h = parseFloat(opt);
      // 한국 표준시(UTC+9) 기준 오늘 해당 시각
      const kst = new Date(Date.now() + 9 * 3600e3);
      date = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), 0, 0, 0) + (h - 9) * 3600e3);
    }
    clock.currentTime = Cesium.JulianDate.fromDate(date);
    clock.shouldAnimate = true;
    clock.multiplier = 1;
  }

  // 성능: 해 위치 계산은 비싸므로 실시간 1초·위치 20km 단위로 재사용
  sunElevationCached(lat, lon) {
    const now = performance.now();
    const c = this._sunC;
    const simT = Cesium.JulianDate.toDate(this.viewer.clock.currentTime).getTime();
    if (c && now - c.t < 1000 && Math.abs(simT - c.simT) < 120e3 && Math.abs(lat - c.lat) < 0.003 && Math.abs(lon - c.lon) < 0.003) return c.v;
    const v = this.sunElevation(lat, lon);
    this._sunC = { t: now, simT, lat, lon, v };
    return v;
  }

  // 프레임 시간(ms)에 따라 렌더 해상도 자동 조절 (목표 약 40fps 이상)
  adaptResolution(frameMs) {
    const a = this._adapt || (this._adapt = { ema: 16, t: 0 });
    a.ema += (Math.min(frameMs, 200) - a.ema) * 0.05;
    const now = performance.now();
    if (now - a.t < 2500 || document.hidden || this.loading) return;
    const v = this.viewer, g = this.scene.globe;
    const lo = this.Q.minScale * this.baseScale;
    let s = v.resolutionScale;
    if (a.ema > 30) {
      // 느리면: 해상도 먼저 낮추고, 최저에 닿으면 지형 세밀도를 낮춤
      if (s > lo + 1e-3) s = Math.max(lo, s - 0.1);
      else if (g.maximumScreenSpaceError < this.Q.sse * 2) g.maximumScreenSpaceError += 0.5;
      else return;
    } else if (a.ema < 19) {
      if (g.maximumScreenSpaceError > this.Q.sse) g.maximumScreenSpaceError = Math.max(this.Q.sse, g.maximumScreenSpaceError - 0.5);
      else if (s < this.baseScale - 1e-3) s = Math.min(this.baseScale, s + 0.1);
      else return;
    } else return;
    a.t = now;
    v.resolutionScale = Math.round(s * 100) / 100;
  }

  // 그림자: 화질이 허용하고 항공기가 지면 가까이 있을 때만 (멀면 보이지 않고 비용만 큼)
  setShadows(on) {
    const want = !!(on && this.Q.shadows);
    if (this.viewer.shadows !== want) this.viewer.shadows = want;
  }

  // 구름: Cesium 적운(절차 생성 — 그림 파일 없음). 항공기 둘레 반경 R 안에 n개를 흩어 두고,
  //  R 밖으로 멀어진 구름은 항공기 반대쪽(=가는 쪽) 가장자리로 옮겨 다시 씀 → 개수 고정, 새로 만들지 않음
  makeClouds(lat, lon, amount = 1) {
    const n = Math.round((this.Q.clouds || 0) * amount);
    if (this.clouds && this._cl.length !== n) { this.scene.primitives.remove(this.clouds); this.clouds = null; this._cl = null; }
    if (!n || typeof Cesium.CloudCollection !== 'function') return;
    if (!this.clouds) {
      this.clouds = this.scene.primitives.add(new Cesium.CloudCollection({ noiseDetail: 16 }));
      this._cl = [];
      for (let i = 0; i < n; i++) this._cl.push({ c: this.clouds.add({ position: Cesium.Cartesian3.ZERO, scale: new Cesium.Cartesian2(1, 1), maximumSize: new Cesium.Cartesian3(1, 1, 1) }) });
    }
    let seed = 20261209;   // 같은 출발지면 같은 구름 (전후 비교·재현용)
    this._rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    this._clR = 18000;
    for (const k of this._cl) {
      const r = this._clR * Math.sqrt(this._rnd()), b = this._rnd() * 2 * Math.PI;
      const q = destPoint(lat, lon, b, Math.max(2500, r)); this._placeCloud(k, q.lat, q.lon);
    }
    this._clT = 0;
  }

  // 비: 안개(시정) 짙게 · 하늘 어둡게 · 구름 회색 (화면을 다시 쓰므로 맑음으로 돌아올 때 원래대로)
  setWeather(rain) {
    const s = this.scene; if (!s) return;
    this.rain = !!rain;
    s.fog.density = this.Q.fog * (rain ? 3.2 : 1);
    if (s.skyAtmosphere) { s.skyAtmosphere.brightnessShift = rain ? -0.35 : 0; s.skyAtmosphere.saturationShift = rain ? -0.6 : 0; }
    if (s.atmosphere) { s.atmosphere.brightnessShift = rain ? -0.25 : 0; s.atmosphere.saturationShift = rain ? -0.5 : 0; }
    // 9회차: 비 오면 땅·바다 위성사진도 젖은 색으로 (어둡고 채도 낮게, 대비 조금↑) — 위성사진 층 값 3개만 바꿈, 그리기 비용 없음
    const L = this.viewer && this.viewer.imageryLayers.get(0);
    if (L) { L.brightness = rain ? 0.78 : 1; L.saturation = rain ? 0.7 : 1; L.contrast = rain ? 1.12 : 1; }
    this._clB = -1;   // 구름 밝기 다시 계산
  }

  _placeCloud(k, lat, lon) {
    const rnd = this._rnd;
    const w = 1800 + 2600 * rnd(), h = w * (0.3 + 0.15 * rnd());
    k.lat = lat; k.lon = lon;
    const c = k.c;
    k.h = 1100 + 900 * rnd() + h * 0.4; k.rx = w * 0.36; k.rz = h * 0.42;   // 구름 속 판정용 (가운데 높이·가로/세로 반지름, 보이는 덩어리보다 조금 작게)
    c.position = Cesium.Cartesian3.fromRadians(lon, lat, k.h);   // 밑면 약 3,500~6,500 ft
    c.scale = new Cesium.Cartesian2(w, h);
    c.maximumSize = new Cesium.Cartesian3(w * (0.42 + 0.08 * rnd()), h * 0.5, h * (0.45 + 0.2 * rnd()));
    c.slice = 0.3 + 0.25 * rnd();
  }

  // 0.5초마다: 멀어진 구름 옮기기 · 해 높이에 맞춰 밝기
  updateClouds(fm, day, dt) {
    if (!this._cl) return 0;
    // 구름 속 정도(0~1): 가까운 구름 타원체 안쪽 깊이 — 매 프레임 (평면 근사, 구름 수십 개라 가벼움)
    const d = fm.d, cosL = Math.cos(d.lat), hEll = d.h;
    let fog = 0;
    for (const k of this._cl) {
      const dn = (k.lat - d.lat) * 6371000, de = (k.lon - d.lon) * 6371000 * cosL;
      if (Math.abs(dn) > k.rx || Math.abs(de) > k.rx) continue;
      const q = (dn * dn + de * de) / (k.rx * k.rx) + ((hEll - k.h) / k.rz) ** 2;
      if (q < 1) fog = Math.max(fog, Math.min(1, (1 - q) * 2.5));
    }
    this.cloudFog = fog;
    this._clT += dt;
    if (this._clT < 0.5) return fog;
    this._clT = 0;
    const lat = fm.d.lat, lon = fm.d.lon;
    for (const k of this._cl) {
      const { dist, brg } = distBrg(lat, lon, k.lat, k.lon);
      if (dist > this._clR * 1.05) { const q = destPoint(lat, lon, brg + Math.PI + (this._rnd() - 0.5) * 1.6, this._clR * (0.8 + 0.2 * this._rnd())); this._placeCloud(k, q.lat, q.lon); }
    }
    const br = Math.max(0.15, day) * (this.rain ? 0.55 : 1);
    if (Math.abs((this._clB ?? -1) - br) > 0.03) { this._clB = br; for (const k of this._cl) k.c.brightness = br; }
    return fog;
  }

  // 그리기 방식: 'live' 비행 중 매 프레임 · 'still' 일시정지 — 화면이 바뀔 때만(카메라·타일) · 'off' 메뉴 — 3D가 메뉴에 가려 안 보이므로 아예 안 그림
  //  (전: 메뉴로 돌아가도·일시정지해도 뒤에서 지구·건물·기체를 초당 60번 계속 그림 → 휴대폰 배터리·발열)
  setRenderMode(mode) {
    const v = this.viewer;
    if (!v || this._rmode === mode) return;
    this._rmode = mode;
    const s = v.scene;
    v.useDefaultRenderLoop = mode !== 'off';
    s.requestRenderMode = mode === 'still';
    s.maximumRenderTimeChange = Infinity;
    if (mode !== 'off') s.requestRender();
    if (this._adapt) this._adapt.t = performance.now();   // 다시 그리기 시작 직후의 긴 프레임으로 해상도를 낮추지 않게
  }

  sunElevation(lat, lon) {
    const t = this.viewer.clock.currentTime;
    const icrfToFixed = Cesium.Transforms.computeIcrfToFixedMatrix(t) || Cesium.Transforms.computeTemeToPseudoFixedMatrix(t);
    let sun = Cesium.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(t);
    sun = Cesium.Matrix3.multiplyByVector(icrfToFixed, sun, new Cesium.Cartesian3());
    const p = geodeticToEcef(lat, lon, 0);
    const { u } = enu(lat, lon);
    const dir = v3.norm(v3.sub([sun.x, sun.y, sun.z], p));
    return Math.asin(v3.dot(dir, u));
  }

  // ---------- 지형 ----------
  terrainHeight(lat, lon) {
    const c = this._carto;
    c.longitude = lon; c.latitude = lat; c.height = 0;
    return this.scene.globe.getHeight(c);
  }

  // 이 위치에 «실제로 받은» 지형 자료가 몇 단계까지 있는지 (안정성 12-10). 못 받은 타일은 Cesium 이 윗단계를 늘려 채우는데(upsampling),
  //  그러면 getHeight 가 수백 km 짜리 삼각형에서 보간한 엉뚱한 높이를 줌 (실측: 타일 차단 시 제주 앞바다가 920 m → 시작 0.5초 만에 «지면 충돌»).
  //  Cesium 내부 타일 트리를 읽으므로(버전 1.145 고정) 구조가 다르면 null(모름) — 그때는 전과 같이 동작
  terrainLevel(lat, lon) {
    try {
      const c = this._carto2 || (this._carto2 = new Cesium.Cartographic());
      c.longitude = lon; c.latitude = lat; c.height = 0;
      const roots = this.scene.globe._surface._levelZeroTiles;
      if (!roots) return null;
      let tile = null, best = -1;
      for (const t of roots) if (Cesium.Rectangle.contains(t.rectangle, c)) { tile = t; break; }
      if (!tile) return null;
      while (tile) {
        const td = tile.data && tile.data.renderedMesh ? tile.data.terrainData : null;
        if (td && !(td.wasCreatedByUpsampling && td.wasCreatedByUpsampling())) best = tile.level;
        let next = null;
        for (const k of [tile._southwestChild, tile._southeastChild, tile._northwestChild, tile._northeastChild]) if (k && Cesium.Rectangle.contains(k.rectangle, c)) { next = k; break; }
        tile = next;
      }
      return best;
    } catch (e) { return null; }
  }

  // ---------- 항공기 ----------
  async loadAircraft(url, meta) {
    if (this.model) { this.scene.primitives.remove(this.model); this.model = null; }
    const model = await Cesium.Model.fromGltfAsync({
      url, upAxis: Cesium.Axis.Z, forwardAxis: Cesium.Axis.X,
      shadows: this.opts.quality !== 'low' ? Cesium.ShadowMode.ENABLED : Cesium.ShadowMode.DISABLED,
      backFaceCulling: true,
    });
    this.scene.primitives.add(model);
    await new Promise((res) => { if (model.ready) res(); else model.readyEvent.addEventListener(res); });
    this.model = model;
    this._day = -1;
    this.meta = meta;
    this.anims = [];
    for (const a of meta?.animations || []) {
      try {
        const node = model.getNode(a.node);
        if (node) this.anims.push({ ...a, nodeName: a.node, node, orig: Cesium.Matrix4.clone(node.originalMatrix) });
      } catch (e) { /* 없는 노드 */ }
    }
    this.makeLights(meta);
    this.makeEffects(meta);
    return model;
  }

  // ---------- 엔진 배기·비행운·역추력·타이어 연기 (입자) ----------
  makeEffects(meta) {
    if (this.fx) for (const p of this.fx.all) this.scene.primitives.remove(p);
    this.fx = { all: [], eng: [], rev: [], tire: [] };
    if (!meta) return;
    const img = this.puff || (this.puff = puffImage());
    const mk = (pos, dir, o = {}) => {
      const ps = new Cesium.ParticleSystem({
        image: img, sizeInMeters: true, imageSize: new Cesium.Cartesian2(1, 1),
        startColor: new Cesium.Color(1, 1, 1, 0), endColor: new Cesium.Color(1, 1, 1, 0),
        startScale: 2, endScale: 6, minimumParticleLife: 0.6, maximumParticleLife: 1.0,
        minimumSpeed: 20, maximumSpeed: 40, emissionRate: 0, lifetime: 30, loop: true,
        emitter: new Cesium.ConeEmitter(Cesium.Math.toRadians(o.cone ?? 4)),
        emitterModelMatrix: emitterMatrix(pos, dir),
        modelMatrix: Cesium.Matrix4.IDENTITY,
      });
      this.scene.primitives.add(ps);
      this.fx.all.push(ps);
      return ps;
    };
    for (const pod of meta.enginePods || []) {
      this.fx.eng.push(mk(pod.exhaust, [0, 0, -1], { cone: 3 }));
      // 역추력: 나셀 중간에서 앞·바깥쪽으로
      const mid = [(pod.intake[0] + pod.exhaust[0]) / 2, (pod.intake[1] + pod.exhaust[1]) / 2, (pod.intake[2] + pod.exhaust[2]) / 2];
      const side = Math.sign(pod.exhaust[0]) || 1;
      this.fx.rev.push(mk(mid, [0.55 * side, 0.25, 0.8], { cone: 25 }));
    }
    for (const g of meta.gear?.mains || []) this.fx.tire.push(mk(g.contact, [0, 0.5, -0.87], { cone: 35 }));
    this.tireT = -1;
  }

  tireSmoke(sink = 1) { this.tireT = 0; this.tireAmt = Math.min(1.5, 0.5 + sink / 2); }

  updateEffects(fm, m, dt) {
    if (!this.fx) return;
    const d = fm.d;
    const alt = d.hMsl;
    const n1 = Math.pow(Math.max(fm.spool, 0), 0.4);
    const V = d.V;
    // 비행운: 약 8,000m(26,000ft) 이상, 추력이 있을 때
    const con = Math.max(0, Math.min(1, (alt - 7800) / 800)) * Math.min(1, fm.spool * 3);
    const onGnd = fm.onGround;
    for (const ps of this.fx.eng) {
      ps.modelMatrix = m;
      if (con > 0.05) {
        ps.emissionRate = 80 * con;
        ps.startColor = fxCol(0, 1, 1, 1, 0.5 * con);
        ps.endColor = fxCol(1, 1, 1, 1, 0);
        ps.minimumParticleLife = 6; ps.maximumParticleLife = 10;
        ps.minimumSpeed = 1; ps.maximumSpeed = 4;
        ps.startScale = 4; ps.endScale = 22;
      } else {
        // 배기 바람: 추력이 클수록 진하고 멀리, 속도가 빠를수록 짧게 흩어짐
        const k = Math.max(0, (n1 - 0.45) / 0.55) * (alt < 4000 ? 1 : 0.4);
        ps.emissionRate = 70 * k;
        ps.startColor = fxCol(0, 0.92, 0.93, 0.95, (onGnd ? 0.22 : 0.12) * k);
        ps.endColor = fxCol(1, 0.85, 0.86, 0.88, 0);
        const life = Math.max(0.35, 1.3 - V / 120);
        ps.minimumParticleLife = life * 0.6; ps.maximumParticleLife = life;
        ps.minimumSpeed = 20 + 60 * k; ps.maximumSpeed = 40 + 120 * k;
        ps.startScale = 1.2; ps.endScale = onGnd ? 9 : 6;
      }
    }
    // 역추력: 앞쪽으로 뿜어지는 공기·물보라
    const rk = fm.rev > 0.5 ? Math.max(0, n1 - 0.3) / 0.7 * Math.min(1, V / 30) : 0;
    for (const ps of this.fx.rev) {
      ps.modelMatrix = m;
      ps.emissionRate = 90 * rk;
      ps.startColor = fxCol(0, 0.9, 0.9, 0.9, 0.3 * rk);
      ps.endColor = fxCol(1, 0.8, 0.8, 0.8, 0);
      ps.minimumParticleLife = 0.5; ps.maximumParticleLife = 1.1;
      ps.minimumSpeed = 25; ps.maximumSpeed = 55;
      ps.startScale = 1.5; ps.endScale = 7;
    }
    // 타이어 연기: 접지 순간 0.5초
    if (this.tireT >= 0) this.tireT += dt;
    const tk = this.tireT >= 0 && this.tireT < 0.5 ? this.tireAmt : 0;
    if (this.tireT > 3) this.tireT = -1;
    for (const ps of this.fx.tire) {
      ps.modelMatrix = m;
      ps.emissionRate = 160 * tk;
      ps.startColor = new Cesium.Color(0.85, 0.85, 0.85, 0.5);
      ps.endColor = fxCol(1, 0.8, 0.8, 0.8, 0);
      ps.minimumParticleLife = 1.2; ps.maximumParticleLife = 2.2;
      ps.minimumSpeed = 2; ps.maximumSpeed = 6;
      ps.startScale = 1; ps.endScale = 5;
    }
  }

  makeLights(meta) {
    this.points.removeAll();
    this.lights = [];
    const L = meta?.lights || {};
    const add = (key, color, size, kind) => {
      if (!L[key]) return;
      const pt = this.points.add({ position: Cesium.Cartesian3.ZERO, color, pixelSize: size, show: false,
        scaleByDistance: new Cesium.NearFarScalar(50, 1.4, 8000, 0.5) });
      this.lights.push({ pt, body: gltfToBody(L[key]), kind });
    };
    add('navL', Cesium.Color.fromCssColorString('#ff2a2a'), 5, 'nav');
    add('navR', Cesium.Color.fromCssColorString('#2aff5a'), 5, 'nav');
    add('tail', Cesium.Color.WHITE, 4, 'nav');
    add('beaconTop', Cesium.Color.fromCssColorString('#ff3030'), 6, 'beacon');
    add('beaconBottom', Cesium.Color.fromCssColorString('#ff3030'), 6, 'beacon');
    add('strobeL', Cesium.Color.WHITE, 8, 'strobe');
    add('strobeR', Cesium.Color.WHITE, 8, 'strobe');
    add('landingL', Cesium.Color.fromCssColorString('#fff6d8'), 9, 'landing');
    add('landingR', Cesium.Color.fromCssColorString('#fff6d8'), 9, 'landing');
  }

  bodyToWorld(fm, b) {
    const [bx, by, bz] = this._cols;
    return [
      fm.p[0] + bx[0] * b[0] + by[0] * b[1] + bz[0] * b[2],
      fm.p[1] + bx[1] * b[0] + by[1] * b[1] + bz[1] * b[2],
      fm.p[2] + bx[2] * b[0] + by[2] * b[1] + bz[2] * b[2],
    ];
  }

  updateAircraft(fm, sim, t) {
    this._cols = quat.toCols(fm.q);
    const [bx, by, bz] = this._cols;
    const p = fm.p;
    if (this.model) {
      const m = this._m4;
      // glTF 축(X 왼쪽, Y 위, Z 앞) → 몸체 (-y, -z, x)
      m[0] = -by[0]; m[1] = -by[1]; m[2] = -by[2]; m[3] = 0;
      m[4] = -bz[0]; m[5] = -bz[1]; m[6] = -bz[2]; m[7] = 0;
      m[8] = bx[0]; m[9] = bx[1]; m[10] = bx[2]; m[11] = 0;
      m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; m[15] = 1;
      this.model.modelMatrix = m;
      this.animate(fm, sim);
      const now = performance.now();
      this.updateEffects(fm, m, Math.min(0.1, (now - (this._fxT || now)) / 1000));
      this._fxT = now;
    }
    // 조명
    const night = this.night;
    const low = fm.d.hMsl < 10000 * 0.3048;
    for (const l of this.lights || []) {
      let on = false;
      if (l.kind === 'nav') on = true;
      else if (l.kind === 'beacon') on = (t % 1.3) < 0.12;
      else if (l.kind === 'strobe') on = !fm.onGround || fm.lever > 0.5 ? (t % 1.2) < 0.06 || ((t % 1.2) > 0.16 && (t % 1.2) < 0.2) : false;
      else if (l.kind === 'landing') on = low && fm.gearDown && (night || fm.d.ra < 3000);
      l.pt.show = on && (night || l.kind !== 'nav');
      if (l.pt.show) l.pt.position = C3(this.bodyToWorld(fm, l.body));
    }
  }

  animate(fm, sim) {
    const ac = fm.ac;
    const maxDeg = ac.flaps[ac.flaps.length - 1].deg || 1;
    const i = Math.floor(fm.flapPos), f = fm.flapPos - i;
    const F = ac.flaps;
    const flapDeg = F[Math.min(i, F.length - 1)].deg * (1 - f) + (F[Math.min(i + 1, F.length - 1)].deg) * f;
    const inp = sim.input;
    const ap = sim.ap.ap;
    for (const a of this.anims) {
      let frac = 0;
      switch (a.kind) {
        case 'gear': frac = 1 - fm.gearPos; break;
        case 'flap': frac = flapDeg / maxDeg; break;
        case 'spoiler': frac = fm.spoiler; break;
        case 'aileron': {
          const right = /_R$/.test(a.nodeName || '');
          frac = clamp((fm.w[0] / (15 * DEG)) + (ap ? 0 : inp.roll * 0.4), -1, 1) * 0.6 * (right ? -1 : 1);
          break;
        }
        case 'elevator': frac = clamp(-(fm.w[1] / (6 * DEG)) - (ap ? 0 : inp.pitch * 0.6), -1, 1) * 0.5; break;
        case 'rudder': frac = clamp(-inp.yaw, -1, 1) * 0.6; break;
      }
      if (a.last != null && Math.abs(a.last - frac) < 0.002) continue;   // 변화 없으면 건너뜀
      a.last = frac;
      const ang = (a.angle * DEG) * frac;
      const q = Cesium.Quaternion.fromAxisAngle(a.axisC || (a.axisC = new Cesium.Cartesian3(a.axis[0], a.axis[1], a.axis[2])), ang, SQ);
      const r = Cesium.Matrix4.fromRotationTranslation(Cesium.Matrix3.fromQuaternion(q, SM3), Cesium.Cartesian3.ZERO, SM4);
      a.node.matrix = Cesium.Matrix4.multiply(a.orig, r, a.mat || (a.mat = new Cesium.Matrix4()));
      if (a.kind === 'gear') a.node.show = frac < 0.995;
    }
  }

  // ---------- 카메라 ----------
  setupMouse() {
    const el = this.viewer.canvas;
    let drag = null;
    el.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag = { x: e.clientX, y: e.clientY };
      if (this.mode === 'cockpit') {
        this.look.h = clamp(this.look.h + dx * 0.25 * DEG, -150 * DEG, 150 * DEG);
        this.look.p = clamp(this.look.p - dy * 0.25 * DEG, -60 * DEG, 60 * DEG);
      } else if (this.mode === 'orbit') {
        this.look.oh += dx * 0.4 * DEG;
        this.look.op = clamp(this.look.op + dy * 0.3 * DEG, -10 * DEG, 85 * DEG);
      } else if (this.mode === 'chase') {
        this.look.h += dx * 0.4 * DEG;
        this.look.p = clamp(this.look.p + dy * 0.3 * DEG, -10 * DEG, 70 * DEG);
      }
    });
    const end = () => { drag = null; if (this.mode === 'cockpit') this.recenter = true; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const k = Math.exp(e.deltaY * 0.0012);
      if (this.mode === 'orbit') this.look.or = clamp(this.look.or * k, 0.25, 30);
      else if (this.mode === 'chase') this.look.r = clamp(this.look.r * k, 0.4, 8);
      else if (this.mode === 'tower') this.look.tz = clamp((this.look.tz || 1) / k, 0.3, 8);
    }, { passive: false });
    el.addEventListener('dblclick', () => { this.look.h = 0; this.look.p = 0; });
  }

  setMode(mode, fm) {
    this.mode = mode;
    this.look.h = 0; this.look.p = 0;
    if (mode === 'orbit') { this.look.oh = fm.d.psi + 200 * DEG; this.look.op = 14 * DEG; this.look.or = 1; }
    this.chaseHdg = fm.d.psi;
    this.camera.frustum.fov = (mode === 'cockpit' ? 72 : 60) * DEG;
    document.body.classList.toggle('cockpit', mode === 'cockpit');
    document.getElementById('cockpit-frame').hidden = mode !== 'cockpit';
  }

  // 화면 흔들림 (접지·충돌): amt 0~1, 시간이 지나면 줄어듦
  shake(amt) { this.shakeAmt = Math.max(this.shakeAmt || 0, amt); }

  updateCamera(dt, fm, tower) {
    const d = fm.d;
    const L = fm.ac.dims.length;
    const cam = this.camera;
    const { e, n, u } = enu(d.lat, d.lon);
    let pos, dir, up;
    if (this.mode === 'cockpit') {
      const eye = this.meta?.pilotEye ? gltfToBody(this.meta.pilotEye) : [L * 0.45, -0.5, -1.2];
      pos = this.bodyToWorld(fm, eye);
      const [bx, by, bz] = this._cols;
      if (this.recenter && Math.abs(this.look.h) + Math.abs(this.look.p) > 0.001) {
        this.look.h *= Math.exp(-dt * 0); this.look.p *= Math.exp(-dt * 0);
      }
      const ch = Math.cos(this.look.h), sh = Math.sin(this.look.h);
      const cp = Math.cos(this.look.p - 4 * DEG), sp = Math.sin(this.look.p - 4 * DEG);
      // 몸체 기준 시선: 앞(x) + 오른쪽(y) 회전, 위(-z) 올려보기
      const fwd = v3.add(v3.scale(bx, ch), v3.scale(by, sh));
      dir = v3.norm(v3.add(v3.scale(fwd, cp), v3.scale(bz, -sp)));
      up = v3.norm(v3.sub(v3.scale(bz, -1), v3.scale(dir, v3.dot(v3.scale(bz, -1), dir))));
    } else if (this.mode === 'tower' && tower) {
      pos = geodeticToEcef(tower.lat, tower.lon, tower.h);
      const target = fm.p;
      dir = v3.norm(v3.sub(target, pos));
      const tu = enu(tower.lat, tower.lon).u;
      up = v3.norm(v3.sub(tu, v3.scale(dir, v3.dot(tu, dir))));
      const dist = v3.len(v3.sub(target, pos));
      const fov = clamp(2 * Math.atan((L * 2.2) / dist) / (this.look.tz || 1), 1.2 * DEG, 60 * DEG);
      cam.frustum.fov = fov;
    } else {
      let hdg, pitch, range;
      if (this.mode === 'orbit') {
        hdg = this.look.oh; pitch = this.look.op; range = L * 1.6 * this.look.or;
      } else {
        const target = d.gs > 20 ? d.track : d.psi;
        this.chaseHdg = (this.chaseHdg ?? target) + angDiff(target, this.chaseHdg ?? target) * (1 - Math.exp(-dt * 1.8));
        hdg = this.chaseHdg + this.look.h; pitch = 9 * DEG + this.look.p; range = L * 1.55 * this.look.r;
      }
      const hv = v3.add(v3.scale(n, Math.cos(hdg)), v3.scale(e, Math.sin(hdg)));
      const tgt = v3.madd(fm.p, u, L * 0.06);
      pos = v3.add(tgt, v3.add(v3.scale(hv, -range * Math.cos(pitch)), v3.scale(u, range * Math.sin(pitch))));
      // 지형 아래로 들어가지 않게
      const g = ecefToGeodetic(pos);
      const gh = this.terrainHeight(g.lat, g.lon);
      if (gh != null && g.h < gh + 3) pos = geodeticToEcef(g.lat, g.lon, gh + 3);
      dir = v3.norm(v3.sub(tgt, pos));
      up = v3.norm(v3.sub(u, v3.scale(dir, v3.dot(u, dir))));
    }
    if (this.shakeAmt > 0.002) {
      const a = this.shakeAmt * (this.mode === 'cockpit' ? 0.12 : this.mode === 'tower' ? 0 : L * 0.012);
      const r = () => (Math.random() * 2 - 1) * a;
      pos = v3.add(pos, [r(), r(), r()]);
      if (this.mode === 'cockpit') dir = v3.norm(v3.add(dir, [r() * 0.15, r() * 0.15, r() * 0.15]));
      this.shakeAmt *= Math.exp(-dt * 5);
    } else this.shakeAmt = 0;
    cam.setView({ destination: C3(pos), orientation: { direction: C3(dir), up: C3(up) } });
  }

  // ---------- 활주로 등화 (밤에만) ----------
  makeRunwayLights(runways) {
    if (this.rwyLights) return;
    const col = this.scene.primitives.add(new Cesium.PointPrimitiveCollection());
    this.rwyLights = col;
    const done = new Set();
    const C = (css) => Cesium.Color.fromCssColorString(css);
    const white = C('#fff2cf'), green = C('#35ff6b'), red = C('#ff3030'), amber = C('#ffc34d');
    const sbd = new Cesium.NearFarScalar(300, 1.0, 20000, 0.35);
    const hAt = (g, s) => { const P = g.profile; return P[0].h + (P[1].h - P[0].h) * (s / g.len); };
    const put = (g, s, off, color, size = 3) => {
      const p = destPoint(g.endLat, g.endLon, g.crs, s);
      const q = off ? destPoint(p.lat, p.lon, g.crs + Math.PI / 2, off) : p;
      const h = hAt(g, Math.max(0, Math.min(g.len, s))) + 0.6;
      col.add({ position: C3(geodeticToEcef(q.lat, q.lon, h)), color, pixelSize: size, scaleByDistance: sbd });
    };
    for (const g of runways) {
      if (!g.profile) continue;
      const key = g.icao + g.rwyId;
      const half = g.width / 2 + 1.5;
      if (!done.has(key)) {
        done.add(key);
        for (let s = 0; s <= g.len; s += 60) { put(g, s, -half, g.len - s < 600 ? amber : white); put(g, s, half, s < 600 ? amber : white); }
        for (let s = 30; s < g.len; s += 30) put(g, s, 0, g.len - s < 300 || s < 300 ? red : white, 2.5);
      }
      // 시단(녹색)·끝(적색) — 끝 방향마다
      for (let o = -half; o <= half; o += 4) put(g, g.disp, o, green, 3);
      // 진입등 (900m, 30m 간격 막대)
      for (let s = 30; s <= 900; s += 30) for (const o of [-6, -3, 0, 3, 6]) put(g, -s, o, s % 300 === 0 ? white : C('#fff7e0'), s % 300 === 0 ? 3.5 : 2.5);
    }
    col.show = false;
  }

  // ---------- PAPI (진입각 지시등) ----------
  makePapi(g) {
    if (this.papi) for (const p of this.papi) this.points.remove(p.pt);
    this.papi = [];
    const side = -(g.width / 2 + 15);   // 왼쪽
    const along = 300;
    const angs = [3.5, 3.1667, 2.8333, 2.5]; // 활주로에 가까운 것부터
    for (let i = 0; i < 4; i++) {
      const off = side - i * 9;
      const a = destPoint(g.lat, g.lon, g.crs, along);
      const b = destPoint(a.lat, a.lon, g.crs + Math.PI / 2, off);
      const h = (g.profile ? g.h0 : 0) + 1.2;
      const pos = geodeticToEcef(b.lat, b.lon, h);
      const pt = this.points.add({ position: C3(pos), pixelSize: 7, color: Cesium.Color.WHITE,
        scaleByDistance: new Cesium.NearFarScalar(200, 1.3, 15000, 0.6) });
      this.papi.push({ pt, pos, ang: angs[i] * DEG, lat: b.lat, lon: b.lon });
    }
  }

  // ---------- 바람자루 (7회차) ----------
  //  활주로 옆에 기둥 + 주황·흰 줄무늬 자루(직접 만든 원기둥 도형, 그림 파일 없음). 바람이 불어 가는 쪽을 가리키고,
  //  약하면 처지고 15kt 넘으면 거의 수평 (실제 바람자루 기준). 비행마다 한 번 만들고 매 프레임 바꾸지 않음
  makeWindsocks(list, wind) {
    if (this.socks) { this.scene.primitives.remove(this.socks); this.socks = null; }
    for (const k of this.sleeves || []) this.scene.primitives.remove(k.prim);
    this.sleeves = [];
    if (!list.length || typeof Cesium.CylinderGeometry !== 'function') return;
    const vf = Cesium.PerInstanceColorAppearance.VERTEX_FORMAT;
    const ORANGE = Cesium.Color.fromCssColorString('#ff6a1a'), WHITE = Cesium.Color.fromCssColorString('#f4f4f0'), GREY = Cesium.Color.fromCssColorString('#8c949c');
    const POLE = 9, SEG = 1.3, R0 = 0.72, R1 = 0.36;   // 실제(기둥 6m·자루 4.5m)보다 약 1.5배 — 추적 시점에서 알아보게
    const shadows = this.opts.quality !== 'low' ? Cesium.ShadowMode.CAST_ONLY : Cesium.ShadowMode.DISABLED;
    const inst = (geom, m, color) => new Cesium.GeometryInstance({ geometry: geom, modelMatrix: m, attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(color) } });
    const poles = [];
    // 자루 도형은 기둥 꼭대기 기준(+Z 방향)으로 한 번 만들고, 바람에 따라 기울기는 묶음 전체의 modelMatrix 하나만 바꿈 (8회차: 돌풍에 흔들림)
    const seg = [];
    for (let i = 0; i < 5; i++) {
      const ra = R0 + (R1 - R0) * (i / 5), rb = R0 + (R1 - R0) * ((i + 1) / 5), c = (i + 0.5) * SEG;
      // CylinderGeometry: 길이 방향 = 자기 Z, topRadius 가 +Z 쪽 → 자루 끝(+축)이 가늘게
      seg.push([new Cesium.CylinderGeometry({ length: SEG * 1.02, topRadius: rb, bottomRadius: ra, slices: 14, vertexFormat: vf }), Cesium.Matrix4.fromTranslation(new Cesium.Cartesian3(0, 0, c)), i % 2 ? WHITE : ORANGE]);
    }
    for (const s of list) {
      const p = geodeticToEcef(s.lat, s.lon, s.h);
      const enuM = Cesium.Transforms.eastNorthUpToFixedFrame(C3(p));
      poles.push(inst(new Cesium.CylinderGeometry({ length: POLE, topRadius: 0.07, bottomRadius: 0.11, slices: 10, vertexFormat: vf }),
        Cesium.Matrix4.multiply(enuM, Cesium.Matrix4.fromTranslation(new Cesium.Cartesian3(0, 0, POLE / 2)), new Cesium.Matrix4()), GREY));
      const top = Cesium.Matrix4.multiply(enuM, Cesium.Matrix4.fromTranslation(new Cesium.Cartesian3(0, 0, POLE)), new Cesium.Matrix4());
      const prim = this.scene.primitives.add(new Cesium.Primitive({
        geometryInstances: seg.map(([g, m, c]) => inst(g, m, c)), asynchronous: false,
        appearance: new Cesium.PerInstanceColorAppearance({ closed: false, translucent: false }), shadows,
      }));
      this.sleeves.push({ prim, top, pos: p });
    }
    this.socks = this.scene.primitives.add(new Cesium.Primitive({
      geometryInstances: poles, asynchronous: false,
      appearance: new Cesium.PerInstanceColorAppearance({ closed: false, translucent: false }), shadows,
    }));
    this._sockKey = '';
    this.updateWindsocks(wind, 0, true);
  }

  // 바람자루 기울기: 지금 바람(돌풍 포함)으로 처짐·방향을 정함. 카메라 4 km 안일 때만, 0.5° 넘게 바뀔 때만 행렬을 씀
  updateWindsocks(w, t, force = false) {
    if (!this.sleeves || !this.sleeves.length) return;
    if (!force) {
      const c = this.camera.positionWC; let near = false;
      for (const k of this.sleeves) { const dx = c.x - k.pos[0], dy = c.y - k.pos[1], dz = c.z - k.pos[2]; if (dx * dx + dy * dy + dz * dz < 1.6e7) { near = true; break; } }
      if (!near) return;
    }
    // 돌풍: sim._updWind 와 같은 식 (0 ~ gust), 지면 가까이는 약 70% (sim 과 같은 가정)
    const g = w && w.gust ? w.gust * Math.max(0, 0.5 + 0.3 * Math.sin(t * 0.83) + 0.25 * Math.sin(t * 2.1 + 1.3) + 0.2 * Math.sin(t * 0.31 + 4)) : 0;
    const kt = w ? (w.kt + g) * 0.7 : 0;
    const flut = kt > 4 ? Math.sin(t * 6.3) * 0.035 + Math.sin(t * 9.7) * 0.02 : 0;   // 펄럭임 (작게)
    const droop = (85 - 80 * clamp(kt / 15, 0, 1)) * DEG + flut;          // 무풍 85° 처짐 → 15kt 5°
    const to = (w ? w.dir + 0.08 * Math.sin(t * 0.47) * (w.gust > 0 ? 1 : 0) + Math.PI : 0) + flut * 1.5;                    // 불어 가는 쪽 (방위)
    const key = Math.round(droop / (0.5 * DEG)) + ',' + Math.round(to / (0.5 * DEG));
    if (!force && key === this._sockKey) return;
    this._sockKey = key;
    const ax = [Math.sin(to) * Math.cos(droop), Math.cos(to) * Math.cos(droop), -Math.sin(droop)];
    const xr = v3.norm(Math.abs(ax[2]) > 0.999 ? [1, 0, 0] : v3.cross([0, 0, 1], ax)), yr = v3.cross(ax, xr);
    const R = Cesium.Matrix4.fromRotationTranslation(Cesium.Matrix3.fromColumnMajorArray([...xr, ...yr, ...ax]), Cesium.Cartesian3.ZERO, new Cesium.Matrix4());
    for (const k of this.sleeves) k.prim.modelMatrix = Cesium.Matrix4.multiply(k.top, R, new Cesium.Matrix4());
    if (this._rmode === 'still') this.scene.requestRender();
  }

  updatePapi() {
    if (!this.papi) return;
    const c = this.camera.positionWC;
    const cp = [c.x, c.y, c.z];
    for (const p of this.papi) {
      const { u } = enu(p.lat, p.lon);
      const dv = v3.sub(cp, p.pos);
      const el = Math.asin(clamp(v3.dot(dv, u) / (v3.len(dv) || 1), -1, 1));
      // 색이 바뀔 때만 넣음 (매 프레임 색 문자열 해석·점 버퍼 다시 올리기 방지)
      const white = el > p.ang;
      if (p.white !== white) { p.white = white; p.pt.color = white ? Cesium.Color.WHITE : PAPI_RED; }
    }
  }
}
