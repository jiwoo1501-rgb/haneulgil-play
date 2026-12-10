/* global Cesium */
// 하늘길 — 메뉴 · 비행 준비 · 게임 루프 · 계기/패널 연결
import { AIRCRAFT, AIRCRAFT_ORDER, planWeights } from '../data/aircraft.js?v=202612110203';
import { AIRPORTS, ROUTES } from '../data/airports.js?v=202612110203';
import { View } from './view.js?v=202612110203';
import { Hud } from './hud.js?v=202612110203';
import { Controls } from './controls.js?v=202612110203';
import { Audio } from './audio.js?v=202612110203';
import { Sim, makeEnv } from './sim.js?v=202612110203';
import { runwayGeom, rwyRel, finalFix, toMag, toTrue, GS_ANGLE, GPI } from './nav.js?v=202612110203';
import { scoreLanding, scoreTakeoff } from './score.js?v=202612110203';
import { DEG, KT, FT, FPM, NM, clamp, distBrg, angDiff, destPoint } from './geo.js?v=202612110203';
import { machToCas } from './atmosphere.js?v=202612110203';
import { makeGoals, stepGoals } from './goals.js?v=202612110203';
import { CHAPTERS, MISSIONS, TIME_LABEL, SKY_LABEL, WIND_LABEL } from '../data/missions.js?v=202612110203';
import { normCareer, missionStars, careerStars, rankOf, chapterOpen, nextMission, firstOpenMission, dailyMission, findMission, today, dayBefore, paxScore, MAX_STARS, AC_NEED, acNeed } from './career.js?v=202612110203';
import { CREW, portrait, setPortrait } from './crew.js?v=202612110203';
import { Radio, makeRadioScript, stepRadio } from './radio.js?v=202612110203';
import { DEBRIEF, TIPS, pick } from '../data/dialogue.js?v=202612110203';
import { BADGES, BADGE_ICO } from '../data/badges.js?v=202612110203';

const $ = (id) => document.getElementById(id);
const store = {
  // 저장값이 없거나·읽을 수 없거나·null 이면 기본값 (안정성 12-10: 글자 'null' 이 저장돼 있으면 null 이 그대로 나와 소리가 꺼지거나 메뉴가 멈춤)
  get(k, d) { try { const v = localStorage.getItem('skysim.' + k); if (v == null) return d; const p = JSON.parse(v); return p == null ? d : p; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('skysim.' + k, JSON.stringify(v)); } catch { /* 저장 불가 */ } },
};

// 통계 저장값이 깨졌거나 null 이어도 메뉴가 뜨도록 (QA 12-10)
function getStats() {
  const v = store.get('stats', null), n = (x) => (Number.isFinite(+x) && +x > 0 ? Math.floor(+x) : 0);
  // 횟수가 숫자가 아니면 0 으로 (안정성 12-10: 'many' 같은 글자가 들어 있으면 «many1» 로 이어 붙던 것)
  return v && typeof v === 'object' && !Array.isArray(v) ? { ...v, flights: n(v.flights), landings: n(v.landings) } : { flights: 0, landings: 0 };
}

// 예전 저장값(실제 항공사 이름이 들어간 기종 id) → 새 id
const OLD_IDS = { 'ke-b77w': 'hg-b77w', 'ke-a380': 'hg-a380', 'oz-b772': 'ne-b772', 'oz-a359': 'ne-a359' };
const savedAc0 = store.get('ac', 'hg-b77w');
const savedAc = (typeof savedAc0 === 'string' && Object.prototype.hasOwnProperty.call(OLD_IDS, savedAc0) && OLD_IDS[savedAc0]) || savedAc0;
// 저장된 메뉴 선택값 검증 (안정성 12-10): 없는 공항·활주로·노선·거리가 저장돼 있으면(옛 판·깨진 값) 기본값으로
//  — 전에는 없는 공항이면 메뉴를 만들다 멈췄고(빈 화면), 없는 활주로·거리면 비행 준비가 실패하거나 NaN 위치에서 시작함
//  landing = 착륙에 쓰는 끝인가: 곧은 접근이 산에 막힌 끝(noFinal)은 뺌
const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);   // Object.hasOwn 은 옛 사파리(15.4 미만)에 없음
const hasEnd = (icao, name, landing) => own(AIRPORTS, icao) && AIRPORTS[icao].runways.some((r) => r.ends.some((e) => e.name === name && !(landing && e.noFinal)));
const defEnd = (icao) => AIRPORTS[icao].runways[0].ends[1].name;
const sv = {
  mode: store.get('mode', 'route'), freeRwy: store.get('freeRwy', '33L'), routeId: store.get('route', 'ICN-CJU'),
  arrRwy: store.get('arrRwy', null), ldgApt: store.get('ldgApt', 'RKSI'), ldgRwy: store.get('ldgRwy', '33R'), ldgNm: +store.get('ldgNm', 5),
};
if (!['route', 'free', 'landing'].includes(sv.mode)) sv.mode = 'route';
if (!hasEnd('RKSI', sv.freeRwy)) sv.freeRwy = '33L';
if (!ROUTES.some((r) => r.id === sv.routeId)) sv.routeId = 'ICN-CJU';
if (!hasEnd(ROUTES.find((r) => r.id === sv.routeId).to, sv.arrRwy, true)) sv.arrRwy = null;
if (!own(AIRPORTS, sv.ldgApt)) sv.ldgApt = 'RKSI';
if (!hasEnd(sv.ldgApt, sv.ldgRwy, true)) sv.ldgRwy = sv.ldgApt === 'RKSI' ? '33R' : defEnd(sv.ldgApt);
if (sv.ldgNm !== 5 && sv.ldgNm !== 10) sv.ldgNm = 5;
const state = {
  acId: own(AIRCRAFT, savedAc) ? savedAc : 'hg-b77w',
  mode: sv.mode,
  freeRwy: sv.freeRwy,
  routeId: sv.routeId,
  arrRwy: sv.arrRwy,
  ldgApt: sv.ldgApt,
  ldgRwy: sv.ldgRwy,
  ldgNm: sv.ldgNm,
  tab: store.get('tab', 'career') === 'free' ? 'free' : 'career',   // 메뉴 탭: 커리어 / 자유 비행
  missionId: null,                                                    // 커리어 탭에서 고른 임무
};
// 착륙 점수 → 별 (90점 ★★★, 75점 ★★, 50점 ★)
const starsOf = (score) => (score >= 90 ? 3 : score >= 75 ? 2 : score >= 50 ? 1 : 0);
const acImg = (id) => `img/ac/${id}.webp`;

let infoHtml = '';
// 글자가 바뀔 때만 넣기
const setText = (id, v) => { const el = $(id); v = String(v); if (el.textContent !== v) el.textContent = v; };
const view = new View();
const hud = new Hud();
const audio = new Audio();
let viewReady = null;
let rainPrev = -1, rainAng = 0, wsPrev = -1;   // 빗줄기 화면 진하기 (마지막으로 쓴 값)
let cloudFogPrev = 0;   // 구름 속 흰 화면 정도 (마지막으로 쓴 값)
let sim = null, scenario = null, runways = {}, geoidPts = [], meta = {};
let paused = false, timeScale = 1, last = performance.now(), acc = 0, t = 0, hudT = 0, uiT = 0;
let fd = true, calloutPrev = {}, landing = null, resultShown = false, towerCache = null;
let goals = null, prevCfg = null;
const radio = new Radio(audio);
let radioScript = null, radioCtx = null;   // 무선 교신 대본·진행 상태
let phaseI = 0, phaseTimer = 0, warnNow = false, liftAuto = null, tailFeat = false, resNext = null;
// 손 조종 판정(QA 12-10): 접지·이륙 «순간»이 아니라 마지막 구간 내내 손이었나를 봄
//  low = 전파고도 1,000 ft 아래에서 자동비행·자동조종을 쓴 적 있음(1,000 ft 위로 다시 올라가면 지움) · tko = 활주(15 kt↑)~1,500 ft 사이에 쓴 적 있음
const HAND_GATE_FT = 1000;
let autoGate = { low: false, tko: false, tkoOpen: false, told: false };
// 메뉴 미리 받기(prewarm) 예약 — 맨 아래 «새로고침 뒤 바로 시작»(autostart)이 startFlight 를 부를 때 이미 있어야 하므로 여기서 선언
//  (안정성 12-10: 아래쪽 let 선언보다 먼저 불려 ReferenceError → 화질·건물 설정을 바꾸고 출발하거나 오류 화면 [다시 시도]를 누르면 빈 화면)
let warmTimer = 0, warmGen = 0;
// 비행 세대: 비행 시작·메뉴 복귀마다 +1 — 지난 비행이 걸어 둔 타이머(사고 창·바람 안내)가 새 화면에 끼어들지 않게 (안정성 12-10)
let flightGen = 0;
let tko = null;   // 이륙 훈련 임무의 기록 { maxCross, rotCas, vr, liftT, auto, done }

const controls = new Controls((name, arg) => onAction(name, arg));

// ======================= 메뉴 =======================
function stripe(ac) { return ac.code === 'HG' ? 'linear-gradient(#8fd3ff,#2ec4b6,#1d3557)' : 'linear-gradient(#f4c95d,#e0664b,#7a2e5c)'; }

// ======================= 커리어 (임무·별·등급) =======================
// 저장: skysim.career = { v:1, stars:{임무id:0~3}, best:{임무id:점수}, last:임무id } — 기존 skysim.records·stats 와 따로 둠
let career = normCareer(store.get('career', null));
// 커리어가 처음 생기는 순간: 전부터 하던 사용자(기록·비행 횟수가 있음)는 기종 잠금 없이 전부 열어 둠 (legacy)
{
  const raw = store.get('career', null);
  if (!raw || typeof raw !== 'object') {
    const rec = store.get('records', null), st = store.get('stats', null);
    career.legacy = !!((rec && typeof rec === 'object' && Object.keys(rec).length) || (st && st.flights > 0));
    store.set('career', career);
  }
}
let activeMission = null;   // 지금 날고 있는(또는 방금 시작한) 임무. 자유 비행이면 null
state.missionId = career.last || 'c1m1';
const saveCareer = () => store.set('career', career);
function selMission() {
  const d = dailyMission();
  if (state.missionId === d.id) return d;
  return firstOpenMission(career, state.missionId);
}
// 비행 설정 한 묶음: 임무면 임무 조건, 아니면 자유 비행 메뉴에서 고른 값 (화질·건물은 늘 설정에서)
function cfgOf(m) {
  if (m) return { acId: m.ac, mode: m.mode, routeId: m.route, arrRwy: m.arrRwy ?? null, ldgApt: m.apt, ldgRwy: m.rwy, ldgNm: m.nm ?? 5, freeRwy: m.rwy, time: m.time, sky: m.sky, wind: m.wind, mission: m };
  return { ...state, time: $('opt-time').value, sky: $('opt-sky').value, wind: $('opt-wind').value, mission: null };
}
const flightCfg = () => cfgOf(activeMission);
const menuCfg = () => cfgOf(state.tab === 'career' ? selMission() : null);
const aptShort = (icao) => (AIRPORTS[icao]?.name || icao).replace('국제공항', '');
function missionWhere(m) {
  if (m.mode === 'route') {
    const r = ROUTES.find((x) => x.id === m.route) || ROUTES[0];
    return { code: `${AIRPORTS[r.from].iata} <i>→</i> ${AIRPORTS[r.to].iata}`, text: `${aptShort(r.from)} → ${aptShort(r.to)} ${m.arrRwy || r.arrRwy}`, kind: '노선' };
  }
  if (m.mode === 'takeoff') return { code: `${AIRPORTS[m.apt].iata} <small>${m.rwy}</small>`, text: `${aptShort(m.apt)} ${m.rwy} · 이륙`, kind: '이륙' };
  return { code: `${AIRPORTS[m.apt].iata} <small>${m.rwy}</small>`, text: `${aptShort(m.apt)} ${m.rwy} · ${m.nm}NM`, kind: `${m.nm}NM` };
}
const condText = (m) => `${TIME_LABEL[m.time] || m.time}·${SKY_LABEL[m.sky]}·${WIND_LABEL[m.wind]}`;

// 작은 그림들 (24 격자, 직접 그림)
const STAR_D = 'M12 1.8l3.1 6.5 7.1 1-5.2 5 1.3 7.1L12 18l-6.3 3.4L7 14.3l-5.2-5 7.1-1z';
const starSvg = (on = true) => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_D}"/></svg>`;
const starRow = (n) => starSvg(n >= 1) + starSvg(n >= 2) + starSvg(n >= 3);
const LOCK_SVG = '<svg class="ico-s" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7.5a5 5 0 0110 0V10h1.2c.7 0 1.3.6 1.3 1.300v8.400c0 .700-.600 1.300-1.300 1.300H5.800c-.700 0-1.300-.600-1.300-1.300v-8.400c0-.700.600-1.300 1.300-1.300zm2.200 0h5.600V7.500a2.800 2.800 0 00-5.600 0z"/></svg>';
const CHIP_ICO = {
  8: 'M2 17.500h20v2H2zM7 15.500a5 5 0 0110 0zM11 4h2v4.500h-2zM4.300 8.200l1.400-1.400 2.900 2.900-1.400 1.400zM19.700 8.200l-1.400-1.400-2.900 2.900 1.400 1.400z',
  13: 'M12 7a5 5 0 100 10 5 5 0 000-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4.200 5.600l1.400-1.400 2.800 2.800L7 8.400zM15.600 17l1.400-1.400 2.800 2.800-1.400 1.400zM18.400 4.200l1.400 1.400L17 8.400 15.600 7zM7 15.600L8.400 17l-2.800 2.800-1.400-1.400z',
  18.2: 'M2 16h20v2H2zM5 19.500h14v2H5zM7 14a5 5 0 0110 0zM11 3.500h2V8h-2z',
  21: 'M20 14.600A8.600 8.600 0 019.400 4a8.600 8.600 0 1010.600 10.600z',
  now: 'M12 2a10 10 0 100 20 10 10 0 000-20zm1 4.500v5.100l3.600 2.100-1 1.700L11 12.700V6.500z',
  clear: 'M12 7a5 5 0 100 10 5 5 0 000-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4z',
  few: 'M6.500 19a4.500 4.500 0 01-.600-8.960A6 6 0 0117.600 9.200 4.900 4.900 0 0117.500 19z',
  many: 'M5.500 20a4 4 0 01-.500-7.970A5.500 5.500 0 0115.400 11 4.500 4.500 0 0115.500 20zM10 7.200A5.500 5.500 0 0120.300 9a4 4 0 011.200 7.300 6.300 6.300 0 00-4.500-6.900A7.300 7.300 0 0010 7.200z',
  rain: 'M6.500 14a4.500 4.500 0 01-.600-8.960A6 6 0 0117.600 4.600 4.700 4.700 0 0117.500 14zM7.600 16h2.200l-1.600 5H6zM12 16h2.200l-1.600 5h-2.200zM16.400 16h2.200L17 21h-2.200z',
  calm: 'M4 11h16v2H4z',
  light: 'M3 9h10.500a2.500 2.500 0 10-2.500-2.500h1.800a.700.700 0 11.700.700H3zM3 13h8v1.800H3z',
  cross: 'M3 7.500h9.500a2.500 2.500 0 10-2.500-2.500h1.800a.700.700 0 11.700.700H3zM3 11h14.800a3.200 3.200 0 11-3.200 3.200h1.800a1.400 1.400 0 101.400-1.400H3zM3 16h6.500a2.400 2.400 0 11-2.400 2.400h1.700a.700.700 0 10.700-.700H3z',
};
CHIP_ICO.strong = CHIP_ICO.cross;
const chip = (kind, v, label) => `<span class="chip ${kind}-${String(v).replace('.', '_')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${CHIP_ICO[v] || CHIP_ICO.calm}"/></svg>${label}</span>`;
const chipsOf = (m) => chip('t', m.time, TIME_LABEL[m.time] || m.time) + chip('s', m.sky, SKY_LABEL[m.sky]) + chip('w', m.wind, WIND_LABEL[m.wind]);

// 오늘의 운항 기록: skysim.daily = { date, stars, streak }
function dailyState() {
  const d = store.get('daily', null), t = today();
  if (!d || typeof d !== 'object' || typeof d.date !== 'string') return { date: t, stars: 0, streak: 0, done: false };
  if (d.date === t) return { date: t, stars: d.stars | 0, streak: d.streak | 0, done: true };
  return { date: t, stars: 0, streak: d.date === dayBefore(t) ? d.streak | 0 : 0, done: false };
}

function passHtml(m, { locked = false, daily = false } = {}) {
  const ac = AIRCRAFT[m.ac], w = missionWhere(m), sel = !locked && state.missionId === m.id;
  const ds = daily ? dailyState() : null;
  const n = daily ? ds.stars : missionStars(career, m.id);
  const title = daily ? `오늘의 운항 <small>${+m.date.slice(5, 7)}.${+m.date.slice(8, 10)}${ds.streak > 1 || (ds.streak === 1 && ds.done) ? ` · 연속 ${ds.streak}일` : ''}</small>` : m.title;
  return `<button class="pass${sel ? ' sel' : ''}${locked ? ' locked' : ''}${daily ? ' daily' : ''}" data-id="${m.id}"${locked ? ' disabled' : ''} aria-pressed="${sel}" aria-label="${m.no} ${m.title}, ${w.text.replace(' · ', ', ')}, ${condText(m).replace(/·/g, ' ')}, 별 ${n}개${locked ? ', 잠김' : ''}">
    <span class="pass-stub" style="background:${stripe(ac)}"></span><span class="pass-no">${m.no}</span>
    <span class="pass-main"><span class="pass-title">${title}</span><span class="pass-code">${w.code}</span>
    <span class="pass-chips">${chipsOf(m)}</span>
    <span class="pass-foot"><span class="pass-ac">${ac.type} · ${w.kind}</span><span class="pass-stars">${locked ? LOCK_SVG : starRow(n)}</span></span></span></button>`;
}

function buildCareer() {
  const total = careerStars(career);
  let h = `<div class="career-top"><div id="brief" class="brief"></div>${passHtml(dailyMission(), { daily: true })}</div>`;
  for (const ch of CHAPTERS) {
    const open = total >= ch.need, ms = MISSIONS.filter((m) => m.ch === ch.id);
    const got = ms.reduce((a, m) => a + missionStars(career, m.id), 0);
    h += `<h2 class="step chap${open ? '' : ' locked'}"><span>${ch.title}</span><small>${open ? `${starSvg()} ${got} / ${ms.length * 3}` : `${LOCK_SVG} 별 ${ch.need - total}개 더 모으면 열립니다`}</small></h2><div class="passes">${ms.map((m) => passHtml(m, { locked: !open })).join('')}</div>`;
  }
  const el = $('career');
  el.innerHTML = h;
  for (const b of el.querySelectorAll('button.pass')) b.onclick = () => selectMission(b.dataset.id);
  renderBrief();
}
function selectMission(id) {
  const m = findMission(id);
  if (!m || (!m.daily && !chapterOpen(career, m.ch))) return;
  if (state.missionId !== m.id) audio.ui('select');
  state.missionId = m.id;
  for (const b of $('career').querySelectorAll('button.pass')) { const on = b.dataset.id === m.id; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  renderBrief(); renderStart();
  if (view.viewer && !sim) schedulePrewarm();
}
function renderBrief() {
  const el = $('brief'); if (!el) return;
  const m = selMission(), ac = AIRCRAFT[m.ac], w = missionWhere(m);
  el.innerHTML = `<span class="crew-pt">${portrait('han', m.wind === 'strong' || (m.sky === 'rain' && m.time === '21') ? 'worry' : m.id === 'c1m1' || m.ch === 'c5' ? 'happy' : 'neutral', { airline: ac.code })}</span>
    <div class="brief-body"><div class="brief-head"><b>${CREW.han.name}</b><small>${CREW.han.role} · 브리핑</small></div>
    <p>${m.brief}</p><div class="brief-meta"><b>${m.no}</b> ${w.text} · ${ac.type}<span class="pass-chips">${chipsOf(m)}</span></div></div>`;
  el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
}
function renderPilot() {
  const n = careerStars(career), r = rankOf(n), stats = getStats();
  const bars = Math.min(4, r.i + 1);
  let ins = '<svg class="pc-ins" viewBox="0 0 44 56" aria-hidden="true"><rect width="44" height="56" rx="9" fill="#0a1424"/><rect x=".5" y=".5" width="43" height="55" rx="8.500" fill="none" stroke="rgba(255,211,107,.45)"/>';
  for (let i = 0; i < bars; i++) ins += `<rect x="8" y="${44 - i * 8}" width="28" height="4.600" rx="1" fill="#ffd36b"/>`;
  if (r.i >= 4) ins += `<path transform="translate(${r.i >= 5 ? 9 : 15} 3) scale(.58)" d="${STAR_D}" fill="#ffd36b"/>`;
  if (r.i >= 5) ins += `<path transform="translate(21 3) scale(.58)" d="${STAR_D}" fill="#ffd36b"/>`;
  ins += '</svg>';
  $('pilot-card').innerHTML = `${ins}<div class="pc-main"><small>조종사 카드</small><b>${r.name}</b><span class="pc-bar"><i style="transform:scaleX(${r.pct.toFixed(3)})"></i></span><span class="pc-next">${r.next ? `${r.next.name}까지 ${starSvg()} ${r.need}` : '최고 등급 — 모든 별에 도전해 보세요'}</span></div>
    <div class="pc-side"><b class="pc-stars">${starSvg()}<span>${n}</span><small>/ ${MAX_STARS}</small></b><small>비행 ${stats.flights || 0}회 · 착륙 ${stats.landings || 0}회</small></div>`;
  $('pilot-card').setAttribute('aria-label', `조종사 카드: ${r.name}, 별 ${n}개, 비행 ${stats.flights || 0}회, 착륙 ${stats.landings || 0}회`);
}

// ---------- 업적 배지 ----------
// 저장: skysim.badges = { 배지id: 딴 날짜 } · skysim.feats = { acs:[], apts:[], three, route, tng, tail } (누적 기록)
const getBadges = () => { const b = store.get('badges', {}); return b && typeof b === 'object' ? b : {}; };
function getFeats() {
  const f = store.get('feats', null) || {};
  return { acs: Array.isArray(f.acs) ? f.acs : [], apts: Array.isArray(f.apts) ? f.apts : [], three: f.three | 0, route: f.route | 0, tng: f.tng | 0, tail: f.tail | 0 };
}
function bumpFeat(fn) { const f = getFeats(); fn(f); store.set('feats', f); return f; }
// 새로 딴 배지 목록을 돌려줌 (l = 이번 착륙, 없으면 null)
function checkBadges(l) {
  const have = getBadges(), f = getFeats(), got = [];
  const C = scenario ? scenario.cfg : null;
  const s = { mode: C ? C.mode : '', wind: C ? C.wind : 'calm', sky: C ? C.sky : 'clear', night: !!C && (C.time === '21' || !!view.night) };
  const all3 = MISSIONS.every((m) => missionStars(career, m.id) >= 3);
  for (const b of BADGES) {
    if (have[b.id]) continue;
    let ok = false;
    try { ok = b.test({ l, s, f, all3 }); } catch { ok = false; }
    if (ok) { have[b.id] = today(); got.push(b); }
  }
  if (got.length) store.set('badges', have);
  return got;
}
const badgeSvg = (b) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${BADGE_ICO[b.ico]}"/></svg>`;
function renderBadges() {
  const have = getBadges(), el = $('badge-row');
  const n = BADGES.filter((b) => have[b.id]).length;
  // 줄 전체가 버튼 — 누르면 이름·조건 목록 창 (title 은 마우스용으로만 남김)
  el.innerHTML = `<span class="badge-cap">배지 <b>${n}</b>/${BADGES.length}</span>` + BADGES.map((b) => `<span class="badge${have[b.id] ? ' on' : ''}" title="${b.name} — ${b.desc}${have[b.id] ? ` (${have[b.id]})` : ''}">${badgeSvg(b)}</span>`).join('') + '<span class="badge-more" aria-hidden="true">조건 보기</span>';
  el.setAttribute('aria-label', `업적 배지 ${n}/${BADGES.length} — 눌러서 조건 보기`);
  el.hidden = false;
}
function openBadges() {
  const have = getBadges();
  $('badges-title').textContent = `업적 배지 ${BADGES.filter((b) => have[b.id]).length}/${BADGES.length}`;
  $('badges-list').innerHTML = BADGES.map((b) => `<li class="${have[b.id] ? 'on' : ''}"><span class="badge${have[b.id] ? ' on' : ''}">${badgeSvg(b)}</span><div><b>${b.name}</b><p>${b.desc}</p></div><small title="${have[b.id] || ''}">${have[b.id] ? `획득 ${String(have[b.id]).slice(5)}` : '아직'}</small></li>`).join('');
  $('badges').hidden = false;
  $('badges').querySelector('.card').scrollTop = 0;
  $('badges-close').focus({ preventScroll: true });
}
function closeBadges() { if ($('badges').hidden) return; $('badges').hidden = true; if (!$('menu').hidden) $('badge-row').focus({ preventScroll: true }); }

// ---------- 탭 ----------
function setTab(tab, focus) {
  state.tab = tab === 'free' ? 'free' : 'career';
  store.set('tab', state.tab);
  const career_ = state.tab === 'career';
  $('career').hidden = !career_; $('freeplay').hidden = career_;
  for (const [id, on] of [['tab-career', career_], ['tab-free', !career_]]) { $(id).setAttribute('aria-selected', on ? 'true' : 'false'); $(id).tabIndex = on ? 0 : -1; $(id).classList.toggle('sel', on); }
  $('menu').classList.toggle('tab-career', career_);
  $('menu').classList.toggle('tab-free', !career_);
  renderStart();
  if (focus) $(career_ ? 'tab-career' : 'tab-free').focus();
  if (view.viewer && !sim) schedulePrewarm();
}
// 머리 그림·시작 막대 요약 (탭에 따라 임무 / 자유 비행)
function renderStart() {
  const C = menuCfg(), ac = AIRCRAFT[C.acId];
  const hero = $('hero-img');
  const want = acImg(C.acId);
  if (!hero.src.endsWith(want)) { hero.classList.remove('swap'); void hero.offsetWidth; hero.src = want; hero.classList.add('swap'); }
  if (C.mission) {
    const m = C.mission;
    $('start-sum').innerHTML = `<b>${m.no} ${m.title}</b> · ${ac.type}<br>${missionWhere(m).text} · ${condText(m)}`;
    $('btn-start-label').textContent = '출발';
    return;
  }
  const r = ROUTES.find((x) => x.id === state.routeId) || ROUTES[0];
  const what = state.mode === 'route' ? r.label : state.mode === 'free' ? `인천 ${state.freeRwy} 자유비행` : `${aptShort(state.ldgApt)} ${state.ldgRwy} 착륙 연습`;
  $('start-sum').innerHTML = `<b>${ac.type}</b> · ${ac.airline}<br>${what}`;
  $('btn-start-label').textContent = '비행 시작';
}

function buildMenu() {
  if (view.viewer && !sim) schedulePrewarm();
  renderPilot(); renderBadges(); buildCareer();
  const list = $('ac-list');
  list.innerHTML = '';
  // 잠긴 기종이 저장된 선택이면 기본 기종으로 되돌림
  if (acNeed(career, state.acId) > 0) { state.acId = 'hg-b77w'; store.set('ac', state.acId); }
  for (const id of AIRCRAFT_ORDER) {
    const ac = AIRCRAFT[id];
    const b = document.createElement('button');
    const need = acNeed(career, id);
    if (need > 0) {
      b.className = 'ac-card locked'; b.disabled = true;
      b.innerHTML = `<span class="stripe" style="background:${stripe(ac)}"></span>
      <div class="airline">${ac.airline}</div><div class="type">${ac.type}</div>
      <img class="ac-thumb" src="${acImg(id)}" alt="" width="1200" height="360" loading="lazy">
      <div class="ac-lock">${LOCK_SVG}<span>커리어 별 <b>${AC_NEED[id]}</b>개에 열림 <small>(${need}개 남음)</small></span></div>`;
      b.setAttribute('aria-label', `${ac.airline} ${ac.type}, 잠김 — 커리어 별 ${AC_NEED[id]}개에 열림, ${need}개 남음`);
      list.appendChild(b);
      continue;
    }
    b.className = 'ac-card' + (id === state.acId ? ' sel' : '');
    b.innerHTML = `<span class="stripe" style="background:${stripe(ac)}"></span>
      <div class="airline">${ac.airline}</div><div class="type">${ac.type}</div>
      <img class="ac-thumb" src="${acImg(id)}" alt="" width="1200" height="360" loading="lazy">
      <dl><dt>엔진</dt><dd>터보팬 ${ac.engine.count}기 · ${Math.round(ac.engine.thrust / 1000)} kN</dd>
      <dt>최대이륙</dt><dd>${(ac.mass.mtow / 1000).toFixed(0)} t</dd>
      <dt>길이·폭</dt><dd>${ac.dims.length} × ${ac.dims.span} m</dd>
      <dt>순항</dt><dd>마하 ${ac.perf.cruiseMach}</dd></dl>`;
    b.setAttribute('aria-pressed', id === state.acId ? 'true' : 'false');
    b.setAttribute('aria-label', `${ac.airline} ${ac.type}`);
    b.onclick = () => { if (state.acId !== id) audio.ui('select'); state.acId = id; store.set('ac', id); buildMenu(); $('ac-list').querySelector('.sel')?.focus(); };
    list.appendChild(b);
  }
  const modes = [
    ['route', '노선 비행', '실제 노선을 이륙부터 착륙까지'],
    ['free', '인천 자유비행', '인천공항 활주로에서 출발'],
    ['landing', '착륙 연습', '활주로 앞 최종접근에서 시작'],
  ];
  const ml = $('mode-list');
  ml.innerHTML = '';
  for (const [id, name, desc] of modes) {
    const b = document.createElement('button');
    b.className = 'mode-btn' + (state.mode === id ? ' sel' : '');
    b.innerHTML = `<svg class="mode-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${MODE_ICO[id]}"/></svg><span><b>${name}</b><small>${desc}</small></span>`;
    b.setAttribute('aria-pressed', state.mode === id ? 'true' : 'false');
    b.onclick = () => { if (state.mode !== id) audio.ui('select'); state.mode = id; store.set('mode', id); buildMenu(); $('mode-list').querySelector('.sel')?.focus(); };
    ml.appendChild(b);
  }
  const o = $('mode-opts');
  o.innerHTML = '';
  const sel = (label, opts, value, onChange) => {
    const l = document.createElement('label');
    l.textContent = label;
    const s = document.createElement('select');
    for (const [v, t2] of opts) { const op = document.createElement('option'); op.value = v; op.textContent = t2; if (v === value) op.selected = true; s.appendChild(op); }
    s.onchange = () => onChange(s.value);
    l.appendChild(s); o.appendChild(l);
  };
  const ends = (icao, landing) => AIRPORTS[icao].runways.flatMap((r) => r.ends.filter((e) => !(landing && e.noFinal)).map((e) => [e.name, `${e.name} (${r.id.replace('/', ' / ')})`]));
  if (state.mode === 'free') {
    sel('출발 활주로', ends('RKSI'), state.freeRwy, (v) => { state.freeRwy = v; store.set('freeRwy', v); });
  } else if (state.mode === 'route') {
    sel('노선', ROUTES.map((r) => [r.id, `${r.label} (${r.from}→${r.to})`]), state.routeId, (v) => { state.routeId = v; state.arrRwy = null; store.set('route', v); store.set('arrRwy', null); buildMenu(); });
    const r = ROUTES.find((x) => x.id === state.routeId) || ROUTES[0];
    sel('도착 활주로', ends(r.to, true), state.arrRwy || r.arrRwy, (v) => { state.arrRwy = v; store.set('arrRwy', v); });
  } else {
    sel('공항', Object.values(AIRPORTS).map((a) => [a.icao, `${a.name} (${a.icao})`]), state.ldgApt, (v) => { state.ldgApt = v; state.ldgRwy = AIRPORTS[v].runways[0].ends[1].name; store.set('ldgApt', v); buildMenu(); });
    sel('활주로', ends(state.ldgApt, true), state.ldgRwy, (v) => { state.ldgRwy = v; store.set('ldgRwy', v); });
    sel('시작 거리', [['5', '5NM — 빠른 연습 (약 2분)'], ['10', '10NM — 긴 접근 (약 4분)']], String(state.ldgNm), (v) => { state.ldgNm = +v; store.set('ldgNm', +v); buildMenu(); });
  }
  showRecords();
  setTab(state.tab);
}

// 비행 방식 아이콘 (직접 그림): 노선=두 점을 잇는 길, 자유=이륙, 착륙=착륙
const MODE_ICO = {
  route: 'M5 17a2 2 0 110 4 2 2 0 010-4zm14-14a2 2 0 110 4 2 2 0 010-4zM6 18.2C9 12 15 12 18 5.8l1.4.8C16.4 13 10.6 13.4 7.4 19z',
  free: 'M2.5 19h19v2h-19zM22 9.5c-.3-1-1.4-1.6-2.4-1.3L14.3 9.6 7.4 3.2l-1.9.5 4.2 7.2-5 1.3-2-1.5-1.5.4 1.8 3.2.8 1.3 1.6-.4 5.3-1.4 4.4-1.2 5.3-1.4c1-.3 1.6-1.3 1.3-2.4z',
  landing: 'M2.5 19h19v2h-19zM9.8 13.4l4.3 1.2 5.3 1.4c.8.2 1.6-.3 1.8-1.1.2-.8-.3-1.6-1.1-1.8l-5.3-1.4L12 3.1l-1.9-.5v8.3l-5-1.3-.9-2.3-1.5-.4v5.2l1.6.4z',
};

// ======================= 기록 (착륙 점수 저장) =======================
function recKey(rwy) { return `${scenario ? scenario.ac.id : state.acId}|${rwy.icao}|${rwy.name}`; }
// 꼴이 맞는 항목만 (안정성 12-10: 값이 null·글자인 항목이 하나라도 있으면 메뉴를 만들다 멈춤 → 빈 화면)
function getRecords() {
  const r = store.get('records', {}), o = {};
  if (r && typeof r === 'object' && !Array.isArray(r)) for (const [k, v] of Object.entries(r)) if (v && typeof v === 'object' && Number.isFinite(v.best)) o[k] = v;
  return o;
}
function saveRecord(rwy, s) {
  const all = getRecords();
  const k = recKey(rwy);
  const prev = all[k];
  const isBest = !prev || s.total > prev.best;
  all[k] = { best: Math.max(s.total, prev?.best ?? 0), count: (prev?.count ?? 0) + 1, last: s.total, date: new Date().toISOString().slice(0, 10) };
  store.set('records', all);
  const stats = getStats();
  stats.landings = (stats.landings || 0) + 1;
  store.set('stats', stats);
  return { isBest, prevBest: prev?.best ?? null };
}
function showRecords() {
  const el = $('records');
  const all = getRecords();
  const stats = getStats();
  const ac = AIRCRAFT[state.acId];
  const mine = Object.entries(all).filter(([k]) => k.startsWith(state.acId + '|')).sort((a, b) => b[1].best - a[1].best).slice(0, 3);
  if (!stats.flights && !mine.length) { el.hidden = true; return; }
  const aptName = (icao) => (AIRPORTS[icao]?.name || icao).replace('국제공항', '');
  const st = (n) => `<span class="rec-stars">${starRow(n)}</span>`;
  el.innerHTML = `<b>내 기록</b> · 비행 ${stats.flights || 0}회 · 착륙 ${stats.landings || 0}회`
    + (mine.length ? `<br>${ac.type} 최고: ` + mine.map(([k, v]) => { const [, icao, rn] = k.split('|'); return `${aptName(icao)} ${rn} ${st(starsOf(v.best))} <b>${v.best}점</b>`; }).join(' · ') : '<br>착륙 연습에서 별 3개(90점)에 도전해 보세요.');
  el.hidden = false;
}

// ======================= 처음 하는 분 안내 =======================
const COACH = [
  ['하늘길에 오신 것을 환영합니다', '<p>실제 공항과 지형 위에서 대형 여객기를 조종합니다.</p><p>처음이라면 <b>[자동비행]</b>을 눌러 보세요. 이륙부터 착륙까지 비행기가 스스로 날아가며, 그동안 <b>시점</b>을 바꿔 가며 구경할 수 있습니다.</p>'],
  ['직접 이륙하기', '<p>① 추력을 최대로: <kbd>Home</kbd> 또는 <kbd>+</kbd> 길게 (주차 브레이크는 자동으로 풀립니다)<br>② 속도계에 <b>VR</b> 표시가 지나가면 <kbd>↓</kbd> 또는 <kbd>S</kbd> 로 천천히 기수를 듭니다<br>③ 뜨고 나면 <kbd>G</kbd> 로 바퀴를 올립니다</p><p class="note">터치 기기: 오른쪽 아래 막대가 추력, 동그라미가 조종간입니다.</p>'],
  ['착륙하기', '<p>메뉴의 <b>착륙 연습</b>은 활주로 5해리(약 9km) 또는 10해리 앞에서 시작합니다. 계기판의 마름모(활공각)를 가운데에 맞추며 내려가세요.</p><p>바퀴(<kbd>G</kbd>)와 플랩(<kbd>F</kbd>)을 내리고, 땅에 닿으면 역추력(<kbd>R</kbd>)과 브레이크(<kbd>B</kbd>)로 멈춥니다. 점수에 따라 별(90점 ★★★)을 받고 기록이 저장됩니다.</p>'],
  ['언제든 도움말', '<p>화면 위 <b>?</b> 버튼이나 <kbd>F1</kbd> 로 조작법을, <kbd>Esc</kbd> 로 일시정지를 엽니다. 소리는 <kbd>M</kbd>, 계기판 숨기기는 <kbd>H</kbd>.</p><p>즐거운 비행 되세요!</p>'],
];
let coachI = 0, coachDone = null;
function openCoach(onDone) {
  coachI = 0; coachDone = onDone || null;
  renderCoach();
  $('coach').hidden = false;
  $('coach-next').focus();
}
const COACH_TOUCH = [
  null,
  '<p>① 오른쪽 끝 <b>추력</b> 막대를 끝까지 올립니다 (주차 브레이크는 자동으로 풀립니다)<br>② 속도계에 <b>VR</b> 표시가 지나가면 <b>동그라미 조종간</b>을 천천히 아래로 끌어 기수를 듭니다<br>③ 뜨고 나면 <b>[바퀴]</b>로 바퀴를 올립니다</p>',
  '<p>메뉴의 <b>착륙 연습</b>은 활주로 바로 앞에서 시작합니다. 계기판의 마름모(활공각)를 가운데에 맞추며 내려가세요.</p><p>땅에 닿으면 <b>[역추력]</b>과 <b>[브레이크]</b>로 멈춥니다. 점수에 따라 별을 받고 기록이 저장됩니다.</p>',
  '<p>화면 위 <b>?</b> 버튼으로 조작법을, <b>❚❚</b> 로 일시정지를 엽니다. <b>계기판 끄기</b>로 화면을 넓게 볼 수 있습니다.</p><p>즐거운 비행 되세요!</p>',
];
function renderCoach() {
  const [title, body0] = COACH[coachI];
  const body = (isTouch() && COACH_TOUCH[coachI]) || body0;
  $('coach-step').textContent = `${coachI + 1} / ${COACH.length}`;
  $('coach-title').textContent = title;
  $('coach-body').innerHTML = body;
  $('coach-next').textContent = coachI === COACH.length - 1 ? '시작하기' : '다음';
}
function closeCoach() {
  $('coach').hidden = true;
  store.set('coachSeen', true);
  const f = coachDone; coachDone = null;
  if (f) f();
}

// 첫 비행: 직접 조종 / 자동비행 구경 중 고르기
let welcomeDone = null;
function openWelcome(onDone) {
  welcomeDone = onDone;
  setPortrait($('wel-pt'), 'yoon', 'happy', { airline: scenario ? scenario.ac.code : 'HG' });
  $('welcome').hidden = false;
  $('wel-manual').focus();
}
function closeWelcome(auto) {
  $('welcome').hidden = true;
  store.set('coachSeen', true);
  const f = welcomeDone; welcomeDone = null;
  if (f) f();
  if (auto && sim && !sim.fms.enabled) onAction('auto');
}

// ======================= 비행 목표 =======================
function renderGoals(justDone = []) {
  if (!goals) return;
  const touch = isTouch();
  const list = $('goals-list');
  $('goals-title').textContent = '비행 목표 · ' + goals.title;
  $('goals-count').textContent = `${goals.i}/${goals.list.length}`;
  list.innerHTML = goals.list.map((g, i) => {
    const cls = i < goals.i ? 'done' + (i === goals.i - 1 ? ' recent' : '') + (justDone.includes(g.id) ? ' just' : '') : i === goals.i ? 'cur' : i <= goals.i + 1 ? 'next' : '';
    return `<li class="${cls}">${touch ? g.touch : g.key}</li>`;
  }).join('') + (goals.i >= goals.list.length ? '<li class="cur g-done-msg">모든 목표 달성!</li>' : '');
  $('goals').classList.toggle('all-done', goals.i >= goals.list.length);
  placeGoals();
}
// 목표 칸이 자동조종 패널과 겹치면 패널 아래로 (화면 폭마다 패널 크기가 다름)
function placeGoals() {
  const g = $('goals');
  g.style.top = '';
  if (g.hidden || matchMedia('(max-height: 520px)').matches) return;
  const m = $('mcp').getBoundingClientRect(), r = g.getBoundingClientRect();
  if (m.height > 0 && m.left < r.right + 8 && m.bottom > r.top) g.style.top = Math.round(m.bottom + 8) + 'px';
}
addEventListener('resize', () => { placeGoals(); });
function updateGoals() {
  if (!goals || !sim || sim.fm.crashed) return;
  const done = stepGoals(goals, sim);
  if (done.length) {
    audio.goal();
    renderGoals(done);
    if (goals.i >= goals.list.length) flash('모든 비행 목표 달성!', '', 3000);
  }
}

// ======================= 오류 화면 =======================
function showError(title, detail) {
  $('loading').hidden = true;
  $('err-title').textContent = title;
  $('err-msg').textContent = detail;
  $('err-retry').hidden = false;
  $('err-menu').hidden = false;
  $('error').hidden = false;
  $('err-retry').onclick = () => { store.set('autostart', activeMission ? activeMission.id : true); location.reload(); };
  $('err-menu').onclick = () => { $('error').hidden = true; toMenu(); };
  $('err-retry').focus();
}
function explainError(e) {
  const m = String(e && e.message || e || '');
  if (!navigator.onLine) return ['인터넷 연결이 끊겼습니다', '위성사진과 지형을 받아 오려면 인터넷 연결이 필요합니다. 연결한 뒤 [다시 시도]를 눌러 주세요.'];
  if (/WebGL|webgl|context/i.test(m)) return ['3D 그래픽을 쓸 수 없습니다', '이 브라우저나 기기에서 WebGL(3D 그래픽)을 쓸 수 없습니다. Chrome·Edge·Safari 최신 버전에서, 하드웨어 가속을 켠 채로 열어 주세요.'];
  if (/401|403|token|Unauthorized|Forbidden/i.test(m)) return ['지도 서비스에 접속하지 못했습니다', '위성사진·지형 서비스 인증에 실패했습니다. 잠시 뒤 다시 시도해 주세요. 계속되면 게임 제공처에 알려 주세요.'];
  return ['비행을 준비하지 못했습니다', '지형이나 항공기 자료를 받아 오는 중 문제가 생겼습니다. 인터넷 연결을 확인하고 [다시 시도]를 눌러 주세요. (자세한 내용: ' + m.slice(0, 160) + ')'];
}

// ======================= 비행 준비 =======================
function buildRunways() {
  if (Object.keys(runways).length) return;
  for (const apt of Object.values(AIRPORTS)) for (const r of apt.runways) for (const e of r.ends) {
    runways[apt.icao + ' ' + e.name] = runwayGeom(apt.icao, e.name);
  }
}

async function ensureView(msg) {
  if (!viewReady) {
    buildRunways();
    viewReady = view.init('view', { quality: $('opt-q').value, buildings: $('opt-bld').value }, Object.values(runways), msg);
    // 실패하면 다음 [출발] 때 처음부터 다시 만듦 (안정성 12-10: 전에는 실패한 결과를 붙들고 있어, 연결이 돌아와도 새로고침 전까지 계속 «비행을 준비하지 못했습니다»)
    try { await viewReady; } catch (e) { viewReady = null; try { view.destroy(); } catch { /* 만들다 만 화면 */ } throw e; }
    const all = Object.values(runways);
    geoidPts = Object.values(AIRPORTS).map((a) => {
      const gs = all.filter((g) => g.icao === a.icao);
      return { lat: a.lat * DEG, lon: a.lon * DEG, N: gs.reduce((s, g) => s + g.geoidN, 0) / gs.length };
    });
    view.viewer.scene.preUpdate.addEventListener(frame);
    try { meta = await (await fetch('models/models.json?v=202612110203', { cache: 'no-cache' })).json(); } catch { meta = {}; }
  }
  await viewReady;
  return Object.values(runways);
}

// 지형 높이 (물리용): 15m 이상 움직였을 때만 다시 조회.
// 아직 저해상도 타일만 있으면 큰 삼각형이 지구 곡면 아래로 처져 수 km 낮은 값이 나오므로 해수면으로 대체
let tq = { lat: 0, lon: 0, h: null };
function terrainCached(lat, lon) {
  // 지면에서 높을수록 조회 간격을 넓힘 (지면 근처 15m, 높은 고도 최대 약 1.5km)
  const agl = sim ? sim.fm.d.hAGL : 0;
  const k = agl < 300 ? 1 : Math.min(100, agl / 300);
  if (tq.h != null && Math.abs(lat - tq.lat) < 2.4e-6 * k && Math.abs(lon - tq.lon) < 3e-6 * k) return tq.h;
  let h = view.terrainHeight(lat, lon);
  const sea = geoidN(lat, lon);
  // 거친 타일(실제 자료 10단계 미만 = 한 장이 약 20 km 이상)만 있으면 높이를 믿지 않음 (안정성 12-10: 타일을 못 받으면 엉뚱하게 높은 값 → 시작하자마자 «지면 충돌»)
  const lv = h == null ? null : view.terrainLevel(lat, lon);
  if (h == null || h < sea - 40 || h > 3000 || (lv != null && lv < 10)) h = Math.max(sea, tq.h != null && Math.abs(lat - tq.lat) < 1e-3 ? tq.h : sea);
  tq = { lat, lon, h };
  return h;
}

// 지오이드 높이(타원체-해발 차): 공항 4곳에서 측정한 값을 거리 역가중 평균 (추정)
function geoidN(lat, lon) {
  if (!geoidPts.length) return 0;
  let sw = 0, s = 0;
  for (const p of geoidPts) {
    const dd = Math.max(1000, distBrg(lat, lon, p.lat, p.lon).dist);
    const w = 1 / (dd * dd);
    sw += w; s += w * p.N;
  }
  return s / sw;
}

async function startFlight() {
  // 화질·건물 설정은 화면을 처음 만들 때만 적용되므로, 바뀌었으면 새로고침 후 바로 시작
  if (view.opts && (view.opts.quality !== $('opt-q').value || view.opts.buildings !== $('opt-bld').value)) {
    // 메뉴에서 미리 만든 화면이고 아직 비행 전이면 그 화면만 버리고 새 설정으로 다시 만듦 (새로고침 없이)
    if (!sim && viewReady) { try { await viewReady; } catch { /* 아래에서 다시 만듦 */ } view.destroy(); viewReady = null; }
  }
  if (view.opts && (view.opts.quality !== $('opt-q').value || view.opts.buildings !== $('opt-bld').value)) {
    store.set('autostart', activeMission ? activeMission.id : true);   // 임무 중이면 새로고침 뒤 같은 임무로
    location.reload();
    return;
  }
  audio.start();
  clearTimeout(warmTimer); warmGen++;
  // 불러오는 동안은 물리·조작을 멈춤 (안정성 12-10): 전에는 새로고침 뒤 첫 비행·[다시 하기]에서 «주변 지형 불러오는 중» 동안
  //  새 비행기가 조종 없이 날아가(실측 2.8초·35 ft, 느린 연결이면 최대 15초) 화면이 열릴 때 이미 내려가 있었고, 지난 비행의 사고 창이 새 비행에 뜨기도 함
  const gen = ++flightGen;
  paused = true; controls.enabled = false; goals = null;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  $('menu').hidden = true;
  updMusic();
  $('result').hidden = true; $('pause').hidden = true; $('error').hidden = true;
  $('loading').hidden = false;
  $('goals').hidden = true;
  radio.clear(); radioScript = null; hideBanner();
  const C = flightCfg();
  {
    const tip = TIPS[Math.floor(Math.random() * TIPS.length)];
    setPortrait($('load-tip-pt'), tip.who, tip.who === 'kami' ? 'happy' : 'neutral', { airline: AIRCRAFT[C.acId].code });
    $('load-tip').innerHTML = `<b>${CREW[tip.who].name}</b> ${tip.text}`;
  }
  $('load-ac').src = acImg(C.acId);
  $('load-title').textContent = C.mission ? `${C.mission.no} · ${C.mission.title}` : `${AIRCRAFT[C.acId].airline} ${AIRCRAFT[C.acId].type}`;
  $('load-pass').hidden = !C.mission;
  if (C.mission) $('load-pass').innerHTML = `<b class="load-code">${missionWhere(C.mission).code}</b><span>${AIRCRAFT[C.acId].type}</span><span class="pass-chips">${chipsOf(C.mission)}</span>`;
  // 진행 막대: 단계 문구에 따라 채움
  const STEPS = [['지형', 15], ['활주로', 35], ['건물', 50], ['항공기', 70], ['주변', 85]];
  let pct = 4;
  const msg = (m) => {
    $('load-msg').textContent = m;
    for (const [k, v] of STEPS) if (m.includes(k)) pct = Math.max(pct, v);
    $('load-fill').style.width = pct + '%';
  };
  $('load-fill').style.width = '4%';
  try {
    msg('지형·위성사진 준비 중…');
    const all = await ensureView(msg);
    view.setRenderMode('live');   // 메뉴에서 멈춰 둔 3D 그리기 다시 시작
    view.setTime(C.time);
    const ac = AIRCRAFT[C.acId];
    let dep = null, dest = null, cruiseFt = 10000, label = '', start = 'runway', routeKm = 300;
    let csNum = 301;
    if (C.mode === 'free') {
      dep = runways['RKSI ' + C.freeRwy];
      label = `인천 ${C.freeRwy} 출발 자유비행`;
      routeKm = 600;
    } else if (C.mode === 'takeoff') {
      dep = runways[C.ldgApt + ' ' + C.ldgRwy];
      routeKm = 600;
    } else if (C.mode === 'route') {
      const r = ROUTES.find((x) => x.id === C.routeId) || ROUTES[0];
      csNum = (ROUTES.indexOf(r) + 7) * 100 + 1;
      dep = runways[r.from + ' ' + r.depRwy];
      dest = runways[r.to + ' ' + (C.arrRwy || r.arrRwy)];
      cruiseFt = r.cruiseFt;
      routeKm = distBrg(dep.lat, dep.lon, dest.lat, dest.lon).dist / 1000;
      label = `${r.label} · 도착 ${dest.name}`;
    } else {
      dest = runways[C.ldgApt + ' ' + C.ldgRwy];
      start = 'final';
      csNum = 501;
      label = `${AIRPORTS[C.ldgApt].name} ${dest.name} 착륙 연습 (${C.ldgNm}NM)`;
    }
    if (C.mission) { csNum = +C.mission.no.replace(/\D/g, '') || csNum; label = `${C.mission.no} ${C.mission.title} · ${missionWhere(C.mission).text}`; }
    const env = makeEnv({ runways: all, terrain: terrainCached, geoid: geoidN });
    msg('항공기 불러오는 중…');
    const m = meta[ac.id];
    sim = new Sim({ ac, meta: m, env, dep, dest, cruiseFt, start, routeKm, finalNm: C.ldgNm });
    // 바람: 착륙 활주로(없으면 출발 활주로) 기준 — 맞바람은 정면 ±20°, 옆바람은 좌우 무작위 50~80°
    const WIND = { light: [10, 0, 20], cross: [14, 6, 65], strong: [22, 10, 75] }[C.wind];
    let windTxt = '', windSay = '바람 잔잔합니다';
    if (WIND) {
      const ref = dest || dep, side = Math.random() < 0.5 ? -1 : 1;
      const rel = WIND[2] <= 20 ? (Math.random() * 2 - 1) * WIND[2] : side * (WIND[2] + (Math.random() * 2 - 1) * 15);
      sim.setWind({ dir: ref.crs + rel * DEG, kt: WIND[0], gust: WIND[1] });
      const wd = (Math.round(toMag(ref.crs + rel * DEG) / DEG) + 360) % 360 || 360;
      windTxt = `바람 ${String(wd).padStart(3, '0')}° ${WIND[0]}kt${WIND[1] ? ` 돌풍 ${WIND[0] + WIND[1]}kt` : ''}`;
      windSay = `바람 ${wd}도 ${WIND[0]}노트${WIND[1] ? `, 돌풍 ${WIND[0] + WIND[1]}노트` : ''}`;
    }
    // 호출부호(하늘길 701 / 노을 205)·관제 이름 — 무선 교신용
    const cs = (ac.code === 'HG' ? '하늘길 ' : '노을 ') + csNum;
    const twrOf = (g) => aptShort(g.icao) + ' 타워';
    scenario = { ac, dep, dest, cruiseFt, label, start, windTxt, windSay, cs, twr: twrOf(dest || dep), mission: C.mission, cfg: C };
    await view.loadAircraft(ac.model + '?v=' + (m?.version || '202612110203'), m);
    if (dest) view.makePapi(dest);
    // 바람자루: 출발 활주로 시작점·도착 활주로 접지 구역 오른쪽 (활주로 끝에서 250 m, 가장자리에서 40 m)
    view.makeWindsocks([dep && [dep, dep.endLat, dep.endLon], dest && [dest, dest.lat, dest.lon]].filter(Boolean).map(([g, la, lo]) => {
      const a = destPoint(la, lo, g.crs, 250), b = destPoint(a.lat, a.lon, g.crs + Math.PI / 2, g.width / 2 + 40);
      const P = g.profile, h = P ? P[0].h + (P[1].h - P[0].h) * clamp((250 + (la === g.lat ? g.disp : 0)) / g.len, 0, 1) : g.h0;
      return { lat: b.lat, lon: b.lon, h: (h ?? 0) - 0.3 };
    }), sim.windCfg);
    view.makeRunwayLights(all);
    { const s0 = dep || dest, sky = C.sky; view.makeClouds(s0.lat, s0.lon, { clear: 0, few: 1, many: 2, rain: 2 }[sky] ?? 1); view.setWeather(sky === 'rain'); }
    rainPrev = -1; wsPrev = -1;
    towerCache = null;
    view.setMode(start === 'final' ? 'chase' : 'chase', sim.fm);
    // 첫 화면: 주변 지형 로딩 대기
    view.updateAircraft(sim.fm, sim, 0);
    view.updateCamera(0.016, sim.fm, tower());
    msg('주변 지형 불러오는 중…');
    // 불러오는 동안은 지형·건물을 한 단계 거칠게(타일 수↓) 받아 첫 화면을 빨리 띄우고, 화면이 밝아지는 동안 원래 세밀도로 채움
    const g = view.scene.globe, sse0 = view.Q.sse, bsse0 = view.Q.bldSse;
    view.loading = true;
    g.maximumScreenSpaceError = sse0 * 2;
    if (view.tiles) view.tiles.maximumScreenSpaceError = bsse0 * 2;
    await waitTiles(15000, view.opts && view.opts.quality === 'low');
    view.loading = false;
    g.maximumScreenSpaceError = sse0;
    if (view.tiles) view.tiles.maximumScreenSpaceError = bsse0;
    $('load-fill').style.width = '100%';
    paused = false; timeScale = 1; acc = 0; t = 0;
    landing = null; resultShown = false; calloutPrev = {};
    cloudFogPrev = 0; $('cloudfog').style.opacity = '0';
    view.viewer.clock.multiplier = 1;
    $('btn-time').textContent = '×1';
    $('loading').hidden = true;
    $('hud').hidden = false;
    // 화면 전환: 검은 화면에서 서서히 밝아짐
    const fade = $('fade'); fade.className = ''; void fade.offsetWidth; fade.className = 'in';
    controls.enabled = true;
    goals = makeGoals(scenario); goals.i = 0;
    tko = null;
    if (C.mode === 'takeoff') { goals.title = '이륙 훈련'; goals.list = goals.list.slice(0, 4); tko = { maxCross: 0, rotCas: null, vr: 0, th0: null, liftT: null, auto: false, done: false }; }
    // 무선 교신: 공통 변수는 도착(없으면 출발) 공항 기준 — 이륙 허가만 출발 공항 이름으로 따로 넘김
    { const g = dest || dep; radio.setContext({ cs, twr: twrOf(g), rwy: g.name, apt: aptShort(g.icao), wind: windSay }, ac.code); }
    radioScript = makeRadioScript(scenario);
    radioCtx = { t: 0, landed: false, hi: false, cruised: false, cruiseFt: dest && start === 'runway' ? cruiseFt : 0 };
    phaseI = start === 'final' ? 4.5 : 0; liftAuto = null; tailFeat = false; warnNow = false;
    autoGate = { low: false, tko: false, tkoOpen: start === 'runway', told: false };
    prevCfg = { gear: sim.fm.gearDown, flap: sim.fm.flapIdx };
    renderGoals();
    $('goals').hidden = false;
    document.body.classList.toggle('touch', isTouch());
    $('touch').hidden = !isTouch();
    const stats = getStats();
    stats.flights = (stats.flights || 0) + 1;
    store.set('stats', stats);
    const greet = () => {
      if (start === 'runway') radio.say('start_rwy', { rwy: dep.name, twr: twrOf(dep) });
      else radio.say('start_final');
      if (start === 'runway') {
        flash(isTouch() ? '출발 준비 완료 — 추력 막대를 끝까지 올리거나 [자동비행]' : '출발 준비 완료 — 추력 최대(Home / + 길게) 또는 [자동비행](Y)', '', 6000);
      } else flash(`최종접근 ${C.ldgNm}NM — 활공각을 따라 내려가세요. 자동착륙: [자동비행]`, '', 6000);
      // 바람 안내: 항법 계기(ND)가 보이면 그 위치도 알려 줌 (휴대폰은 ND가 없음)
      if (scenario.windTxt) setTimeout(() => gen === flightGen && flash(scenario.windTxt + ($('nd').offsetParent ? ' — 항법 계기 왼쪽 위 화살표' : ' — 바람 쪽으로 기수를 살짝 돌려 접근'), '', 4500), 6200);
    };
    if (!store.get('coachSeen', false)) { togglePause(true, true); openWelcome(() => { togglePause(false); greet(); }); }
    else greet();
  } catch (e) {
    if (gen !== flightGen) return;   // 그 사이 메뉴로 나갔거나 다른 비행을 시작함
    console.error(e);
    const [title, detail] = explainError(e);
    showError(title, detail);
  }
}

function waitTiles(ms, early = false) {
  return new Promise((res) => {
    const t0 = performance.now(); let ok = 0, okE = 0;
    const check = () => {
      const g = view.scene.globe;
      // 다 받음이 연속 4번(약 0.45초) 이어지면 끝 — 처음 몇 프레임은 요청 전이라 «다 받음»으로 보일 수 있어 최소 0.5초
      //  (전: 다 받았어도 무조건 1.5초 기다림)
      ok = g.tilesLoaded ? ok + 1 : 0;
      // 9회차 (화질 «낮음»만): 빈 곳 없이 다 덮이고(급한 타일 대기열 0) 건물까지 받았으면 2번(약 0.3초) 이어질 때 끝 —
      //  남은 건 더 세밀한 타일로 바꾸는 일뿐이고, 검은 화면에서 밝아지는 1.1초 동안 마저 채워짐.
      //  실측(휴대폰 4배 느림): 빈 곳 없음 +1.25초 · 다 세밀 +2.0초 (`_품질9차…/측정/prof-load.mjs`)
      const q = early && g._surface, hi = q && q._tileLoadQueueHigh;
      okE = hi && hi.length === 0 && (!view.tiles || view.tiles.tilesLoaded) ? okE + 1 : 0;
      if ((ok >= 4 && performance.now() - t0 > 500) || (okE >= 2 && performance.now() - t0 > 700) || (ok && performance.now() - t0 > 1500) || performance.now() - t0 > ms) res();   // 뒤 조건 = 전 규칙 (느린 기기에서 전보다 길어지지 않게)
      else setTimeout(check, 150);
    };
    check();
  });
}

const isTouch = () => matchMedia('(pointer: coarse)').matches;

function tower() {
  if (!sim) return null;
  const d = sim.fm.d;
  let best = null, bd = Infinity;
  for (const a of Object.values(AIRPORTS)) {
    const dd = distBrg(d.lat, d.lon, a.lat * DEG, a.lon * DEG).dist;
    if (dd < bd) { bd = dd; best = a; }
  }
  if (!towerCache || towerCache.icao !== best.icao) {
    const g = Object.values(runways).find((r) => r.icao === best.icao);
    towerCache = { icao: best.icao, lat: best.lat * DEG, lon: best.lon * DEG, h: (g?.h0 ?? 20) + 85 };
  }
  return towerCache;
}

// ======================= 조작 =======================
function onAction(name, arg) {
  if (!sim) return;
  const fm = sim.fm, ap = sim.ap;
  switch (name) {
    case 'view': {
      const order = ['cockpit', 'chase', 'orbit', 'tower'];
      const next = arg || order[(order.indexOf(view.mode) + 1) % order.length];
      view.setMode(next, fm);
      flash({ cockpit: '조종석', chase: '추적', orbit: '자유 회전 (마우스 끌기)', tower: '관제탑' }[next]);
      break;
    }
    case 'timescale': {
      const steps = [1, 2, 4, 8, 16];
      let i = steps.indexOf(timeScale) + arg;
      i = clamp(i, 0, steps.length - 1);
      if (steps[i] > 4 && (fm.onGround || fm.d.ra < 2500 * FT)) { flash('낮은 고도에서는 4배속까지', 'warn'); i = Math.min(i, 2); }
      timeScale = steps[i];
      view.viewer.clock.multiplier = timeScale;
      $('btn-time').textContent = '×' + timeScale;
      break;
    }
    case 'hidepanel': togglePanel(); break;
    case 'pause':
      // Esc: 열린 안내 창이 있으면 그것부터 닫기
      if (!$('help').hidden) { $('help').hidden = true; break; }
      if (!$('credits').hidden) { $('credits').hidden = true; break; }
      if (!$('coach').hidden) { closeCoach(); break; }
      if (!$('welcome').hidden) { closeWelcome(false); break; }
      if (!$('result').hidden || !$('error').hidden) break;
      togglePause();
      break;
    case 'help': $('help').hidden = !$('help').hidden; if (!$('help').hidden) $('help-close').focus(); break;
    case 'sound': setSound(!audio.on); flash(audio.on ? '소리 켜짐' : '소리 꺼짐'); break;
    case 'app': armApp(); break;
    case 'auto':
      sim.action('auto');
      if (sim.fms.enabled) radio.say('auto_on');
      flash(sim.fms.enabled ? '자동비행 켜짐 — 이륙부터 착륙까지 자동' : '자동비행 꺼짐', sim.fms.enabled ? '' : 'warn');
      break;
    case 'flaps': {
      const before = fm.flapIdx;
      sim.action('flaps', arg);
      if (fm.flapIdx !== before) flash((fm.ac.family === 'airbus' ? 'FLAPS ' : '플랩 ') + fm.ac.flaps[fm.flapIdx].name);
      break;
    }
    case 'gear':
      if (fm.onGround) { flash('지상에서는 바퀴를 올릴 수 없습니다', 'warn'); break; }
      sim.action('gear'); flash(fm.gearDown ? '바퀴 내림' : '바퀴 올림');
      break;
    case 'parking': sim.action('parking'); flash(fm.parking ? '주차 브레이크 설정' : '주차 브레이크 해제'); break;
    case 'reverse':
      if (!fm.onGround) { flash('역추력은 착륙 후에만', 'warn'); break; }
      sim.action('reverse'); flash(sim.reverse ? '역추력' : '역추력 해제');
      break;
    case 'speedbrake': sim.action('speedbrake'); flash(sim.speedbrake ? '스피드브레이크 펼침' : '스피드브레이크 접음'); break;
    case 'ap': {
      const was = ap.ap;
      if (!was && fm.onGround) { flash('지상에서는 [자동비행]으로 이륙하세요', 'warn'); break; }
      sim.action('ap');
      if (was && !ap.ap) { audio.apOff(fm.ac.family); flash('자동조종 해제', 'warn'); }
      else if (ap.ap) { audio.chime(); flash('자동조종 연결'); }
      break;
    }
    case 'at': sim.action('at'); flash(ap.at ? '자동추력 연결' : '자동추력 해제', ap.at ? '' : 'warn'); break;
    case 'autobrake': {
      const next = fm.onGround ? (fm.autobrake === 4 ? 0 : 4) : (fm.autobrake + 1) % 4;
      sim.action('autobrake', next);
      flash('자동브레이크 ' + ['OFF', 'LO', 'MED', 'MAX', 'RTO'][next]);
      break;
    }
    case 'throttle': sim.action('throttle', arg); break;
    case 'lever': sim.action('lever', arg); break;
  }
}

function armApp() {
  const fm = sim.fm, ap = sim.ap, d = fm.d;
  if (!ap.dest) {
    // 가장 잘 정렬된 활주로 찾기
    let best = null, bs = Infinity;
    for (const g of Object.values(runways)) {
      const r = rwyRel(g, d.lat, d.lon);
      if (r.along > -300 || r.along < -35 * NM) continue;
      const s = Math.abs(r.cross) / 1000 + Math.abs(angDiff(d.track, g.crs)) / DEG / 10 + (-r.along / NM) / 10;
      if (s < bs) { bs = s; best = g; }
    }
    if (!best) { flash('정렬된 활주로가 없습니다 (35NM 이내)', 'warn'); return; }
    ap.dest = best;
    view.makePapi(best);
  }
  ap.armLoc = ap.lat !== 'LOC'; ap.armGs = ap.vert !== 'GS';
  flash(`착륙 접근 준비: ${ap.dest.icao} ${ap.dest.name}`);
}

// 계기판 전체(PFD·ND·엔진 화면·자동조종 패널·비행 정보) 켜고 끄기
function togglePanel(force) {
  const hide = force ?? !document.body.classList.contains('hide-panel');
  document.body.classList.toggle('hide-panel', hide);
  $('btn-panel').classList.toggle('off', hide);
  $('btn-panel').textContent = hide ? '계기판 켜기' : '계기판 끄기';
  store.set('hidePanel', hide);
  if (sim) {
    flash(hide ? '계기판 숨김 — 다시 켜려면 [계기판 켜기] 또는 H' : '계기판 표시');
    if (!hide) { updatePanel(); updateInfo(); hudT = 1; }
  }
}

function togglePause(force, silent) {
  paused = force ?? !paused;
  $('pause').hidden = !paused || !!silent;
  if (view.viewer) view.viewer.clock.shouldAnimate = !paused;
  if (view.viewer && $('menu').hidden) view.setRenderMode(paused ? 'still' : 'live');
  if (paused && !silent) $('btn-resume').focus();
}

function setSound(on) {
  audio.setOn(on);
  store.set('sound', on);
  $('opt-sound').value = on ? 'on' : 'off';
  $('btn-sound').innerHTML = on
    ? '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9H3zm13.5 3a4.5 4.5 0 00-2.5-4v8a4.5 4.5 0 002.5-4zM14 3.2v2.1a7 7 0 010 13.4v2.1a9 9 0 000-17.6z"/></svg>'
    : '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9H3zm18.6 6.2L19.4 13l2.2-2.2-1.4-1.4L18 11.6l-2.2-2.2-1.4 1.4 2.2 2.2-2.2 2.2 1.4 1.4 2.2-2.2 2.2 2.2z"/></svg>';
  $('btn-sound').setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
}
function setTextSize(v) {
  if (v !== 'large') v = 'normal';
  document.body.classList.toggle('big-text', v === 'large');
  $('opt-text').value = v;
  store.set('textSize', v);
}

// ======================= MCP 패널 =======================
function setupPanel() {
  for (const k of document.querySelectorAll('#mcp .knob')) {
    const key = k.dataset.k;
    const bump = (dir, big) => {
      if (!sim) return;
      const ap = sim.ap, mcp = ap.mcp;
      if (sim.fms.enabled && key !== 'hdg') { sim.fms.stop(); flash('자동비행 해제 — 직접 설정 모드', 'warn'); }
      if (key === 'spd') {
        if (mcp.useMach) mcp.mach = clamp(Math.round((mcp.mach + dir * (big ? 0.05 : 0.01)) * 100) / 100, 0.4, 0.89);
        else mcp.spd = clamp(mcp.spd + dir * (big ? 10 : 1), 100, 360);
      } else if (key === 'hdg') mcp.hdg = ((mcp.hdg + dir * (big ? 10 : 1)) % 360 + 360) % 360;
      else if (key === 'alt') mcp.alt = clamp(mcp.alt + dir * (big ? 1000 : 100), 0, 43000);
      else if (key === 'vs') { const v = clamp(mcp.vs + dir * (big ? 500 : 100), -6000, 6000); if (ap.vert !== 'VS' && !sim.fm.onGround) ap.setVert('VS'); mcp.vs = v; }
      updatePanel(true);
    };
    for (const b of k.querySelectorAll('button')) {
      let timer = null;
      const d = +b.dataset.d;
      b.addEventListener('pointerdown', (e) => {
        clearInterval(timer);   // 두 손가락으로 겹쳐 누르면 앞 타이머가 남아 값이 끝없이 바뀌던 것 (안정성 12-10)
        bump(d, e.shiftKey);
        let n = 0;
        timer = setInterval(() => bump(d, ++n > 8), 110);
      });
      const stop = () => clearInterval(timer);
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);   // pointercancel: 터치가 시스템 동작으로 끊길 때
    }
    k.addEventListener('wheel', (e) => { e.preventDefault(); bump(e.deltaY < 0 ? 1 : -1, e.shiftKey); }, { passive: false });
    k.querySelector('output').addEventListener('click', () => {
      if (!sim || key !== 'spd') return;
      const mcp = sim.ap.mcp;
      mcp.useMach = !mcp.useMach;
      if (mcp.useMach) mcp.mach = Math.round(sim.fm.d.mach * 100) / 100;
      else mcp.spd = Math.round(sim.fm.d.cas / KT);
      updatePanel(true);
    });
  }
  for (const b of document.querySelectorAll('#mcp button.mode')) {
    b.addEventListener('click', () => {
      if (!sim) return;
      const ap = sim.ap, fm = sim.fm, m = b.dataset.m;
      const takeover = () => { if (sim.fms.enabled) { sim.fms.stop(); flash('자동비행 해제 — 직접 설정 모드', 'warn'); } };
      switch (m) {
        case 'AP': onAction('ap'); break;
        case 'AUTO': onAction('auto'); break;
        case 'SPD': onAction('at'); break;
        case 'HDG': takeover(); ap.lat = 'HDG'; break;
        case 'NAV': takeover(); if (ap.wps.length || ap.dest) ap.lat = 'NAV'; else flash('설정된 경로가 없습니다', 'warn'); break;
        case 'FLCH': takeover(); if (!fm.onGround) ap.setVert('FLCH'); break;
        case 'ALT': takeover(); if (!fm.onGround) ap.setVert('ALT'); break;
        case 'VS': takeover(); if (!fm.onGround) ap.setVert('VS'); break;
        case 'APP': takeover(); armApp(); break;
      }
      updatePanel(true);
    });
  }
}

function updatePanel() {
  if (!sim) return;
  const ap = sim.ap, mcp = ap.mcp;
  setText('mcp-spd', mcp.useMach ? '.' + Math.round(mcp.mach * 1000).toString().padStart(3, '0') : mcp.spd);
  setText('mcp-hdg', String(Math.round(mcp.hdg) % 360).padStart(3, '0'));
  setText('mcp-alt', mcp.alt);
  setText('mcp-vs', ap.vert === 'VS' ? (mcp.vs > 0 ? '+' : '') + mcp.vs : '-----');
  const on = { AP: ap.ap, SPD: ap.at, HDG: ap.lat === 'HDG', NAV: ap.lat === 'NAV', FLCH: ap.vert === 'FLCH', ALT: ap.vert === 'ALT', VS: ap.vert === 'VS', APP: ap.lat === 'LOC' || ap.vert === 'GS', AUTO: sim.fms.enabled };
  const arm = { APP: ap.armLoc || ap.armGs };
  for (const b of document.querySelectorAll('#mcp button.mode')) {
    b.classList.toggle('on', !!on[b.dataset.m]);
    b.classList.toggle('arm', !!arm[b.dataset.m] && !on[b.dataset.m]);
  }
}

// ======================= 메시지·콜아웃 =======================
let flashTimer = null;
function flash(text, cls = '', ms = 2600) {
  const el = $('msg');
  // 자동조종 패널이 보이면 그 바로 아래에 (패널 줄 수가 화면 폭에 따라 달라지므로 매번 계산)
  const mcp = $('mcp').getBoundingClientRect();
  const phone = matchMedia('(max-height: 520px)').matches;
  el.textContent = text; el.className = 'show ' + cls;
  let top = mcp.height > 0 && !phone ? mcp.bottom + 10 : null;
  // 목표 칸과 가로로 겹치면 그 아래로
  const g = $('goals');
  if (!phone && !g.hidden && top != null) {
    const gr = g.getBoundingClientRect(), mr = el.getBoundingClientRect();
    if (mr.left < gr.right + 6 && gr.bottom > top) top = gr.bottom + 10;
  }
  el.style.top = top != null ? Math.round(top) + 'px' : '';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { el.className = cls; }, ms);
}
let coTimer = null;
function callout(text, bad, ko, ms = 1400) {
  const el = $('callout');
  el.textContent = text; el.className = 'show' + (bad ? ' bad' : '') + (ko ? ' ko' : '');
  clearTimeout(coTimer);
  coTimer = setTimeout(() => { el.className = ko ? 'ko' : ''; }, ms);
}

// 비행 단계 배너: 단계가 바뀔 때만 글자를 쓰고 1.8초 보여 줌 (움직임은 opacity·transform)
function showBanner(text) {
  const el = $('phase-banner');
  el.textContent = text; el.className = ''; void el.offsetWidth; el.className = 'show';
  clearTimeout(phaseTimer);
  phaseTimer = setTimeout(() => { el.className = ''; }, 2200);
}
function hideBanner() { clearTimeout(phaseTimer); const el = $('phase-banner'); if (el) el.className = ''; }
// 단계: 0 지상 · 1 이륙 · 2 상승 · 3 순항 · 4 강하 · 5 접근 · 6 착륙 (앞으로만 넘어감)
function updatePhase() {
  const fm = sim.fm, d = fm.d, scn = scenario, run = scn.start === 'runway';
  let p = phaseI;
  if (p < 1 && run && fm.onGround && fm.lever > 0.6 && d.gs > 30 * KT) p = 1;
  if (p < 2 && run && !fm.onGround && d.ra > 1500 * FT) p = 2;
  if (p < 3 && run && scn.dest && d.hMsl > (scn.cruiseFt - 400) * FT) p = 3;
  if (p === 3 && d.hMsl < (scn.cruiseFt - 1500) * FT && d.vs < -2.5) p = 4;
  if (p < 5 && (run ? radioCtx.hi : radioCtx.t > 1.2) && !fm.onGround && d.ra < 3000 * FT && fm.gearDown && d.vs < -0.5) p = 5;
  if (p < 6 && landing) p = 6;
  if (p === phaseI) return;
  phaseI = p;
  if (p === 6) return;   // 접지 순간은 «부드러운 접지 · 118 ft/min» 한마디가 대신함
  const g = sim.ap.dest || scn.dest;
  showBanner(p === 1 ? `이륙 · ${scn.dep.name} 활주로` : p === 2 ? '상승' : p === 3 ? `순항 · ${scn.cruiseFt.toLocaleString()} ft` : p === 4 ? `강하${scn.dest ? ' · ' + aptShort(scn.dest.icao) : ''}`
    : `최종 접근${g ? ` · ${aptShort(g.icao)} ${g.name}` : ''}`);
}

function callouts(fm) {
  const d = fm.d, ap = sim.ap;
  const P = calloutPrev;
  // 이륙
  // 착륙 활주 중(접지 뒤·역추력)에는 V1·ROTATE 를 부르지 않음 — 전에는 자동착륙 역추력 때 «ROTATE»가 떴음
  if (fm.onGround && d.gs > 20 && !landing && !sim.reverse) {
    const v = ap.takeoffSpeedsCache || (ap.takeoffSpeedsCache = ap.takeoffSpeeds());
    const a = d.cas;
    if (!P.v1 && a >= v.v1 && fm.lever > 0.5) { P.v1 = true; audio.say('V one'); callout('V1'); }
    if (!P.vr && a >= v.vr && fm.lever > 0.5) { P.vr = true; audio.say('Rotate'); callout('ROTATE'); }
  }
  if (!fm.onGround && d.ra > 30 && d.vs > 1 && !P.pos) { P.pos = true; audio.say('Positive rate'); }
  // 고도 콜아웃 (강하 중)
  const ra = d.ra / FT;
  if (!fm.onGround && d.vs < -0.5) {
    for (const [h, txt] of [[2500, 'Twenty five hundred'], [1000, 'One thousand'], [500, 'Five hundred'], [100, 'One hundred'], [50, 'Fifty'], [40, 'Forty'], [30, 'Thirty'], [20, 'Twenty'], [10, 'Ten']]) {
      if (P.lastRa > h && ra <= h && !P['c' + h]) { P['c' + h] = true; audio.say(txt, 'alt' + h, 0.5); }
    }
    if (fm.ac.family === 'airbus' && P.lastRa > 20 && ra <= 20 && fm.lever > 0.06 && !P.retard) { P.retard = true; audio.say('Retard', 'retard'); }
  }
  if (ra > 3000) { for (const k of Object.keys(P)) if (/^c\d+$/.test(k) || k === 'retard') delete P[k]; }
  P.lastRa = ra;
}

function alerts(fm) {
  const d = fm.d, ac = fm.ac, list = [];
  let warn = null;
  if (fm.crashed) return { list, warn };
  const airborne = !fm.onGround;
  const vmo = Math.min(ac.perf.vmo * KT, machToCas(ac.perf.mmo, d.atm));
  if (airborne && sim.fbw.shaker && d.ra > 5) { warn = { text: 'STALL', color: '#ff3b3b' }; audio.say('Stall, stall', 'stall', 2); }
  else if (d.cas > vmo + 3 * KT) { warn = { text: 'OVERSPEED', color: '#ff3b3b' }; if ((t * 2 | 0) % 2 === 0) audio.clacker(); }
  const F = ac.flaps[Math.ceil(fm.flapPos - 0.01)];
  if (F.vfe && d.cas > (F.vfe + 5) * KT) list.push({ text: 'FLAP OVERSPEED', color: '#ff3b3b' });
  if (airborne && fm.gearPos > 0.05 && d.cas > 275 * KT) list.push({ text: 'GEAR OVERSPEED', color: '#ffb020' });
  if (airborne && Math.abs(d.phi) > 35 * DEG) { list.push({ text: 'BANK ANGLE' }); audio.say('Bank angle', 'bank', 3); }
  if (airborne && d.ra < 2500 * FT) {
    const sink = -d.vs / FPM, ra = d.ra / FT;
    if (sink > 2000 && ra < 1000 || sink > 3500 && ra < 2500) { warn = warn || { text: 'PULL UP', color: '#ff3b3b' }; audio.say('Pull up', 'pullup', 2); }
    else if (sink > 1400 && ra < 1500 || sink > 2500) { list.push({ text: 'SINK RATE' }); audio.say('Sink rate', 'sink', 3); }
    if (ra < 500 && fm.gearPos < 0.9 && sink > 100 && d.cas < 190 * KT) { list.push({ text: 'TOO LOW GEAR', color: '#ff3b3b' }); audio.say('Too low, gear', 'lowgear', 3); }
    else if (ra < 245 && fm.flapIdx < ac.ldgFlap - 1 && fm.gearPos > 0.9 && sink > 100) { list.push({ text: 'TOO LOW FLAPS' }); audio.say('Too low, flaps', 'lowflap', 3); }
  }
  if (fm.onGround && fm.lever > 0.5 && fm.flapIdx === 0 && d.gs < 80 * KT) list.push({ text: 'CONFIG FLAPS', color: '#ff3b3b' });
  if (fm.onGround && fm.lever > 0.5 && fm.parking) list.push({ text: 'PARK BRAKE SET', color: '#ff3b3b' });
  if (fm.fuel < 2000) list.push({ text: 'FUEL LOW' });
  return { list, warn };
}

// ======================= 결과 =======================
function handleEvents(events) {
  const fm = sim.fm;
  for (const e of events) {
    if (e.type === 'touchdown') {
      const g = findRunwayAt(e.lat, e.lon, fm.d.track) || sim.ap.dest;
      // 자동착륙 판정: 접지 순간뿐 아니라 마지막 1,000 ft 에서 자동비행·자동조종을 쓴 적이 있으면 자동 (trackAuto — 접지 직전에만 끄는 우회 막음)
      const autoTd = sim.fms.enabled || sim.ap.ap;
      landing = { td: e, rwy: g, auto: autoTd || autoGate.low, autoTd };
      view.tireSmoke(e.sink);
      audio.touchdown(e.fpm);
      view.shake(Math.min(1, 0.15 + e.fpm / 700));
      if (e.fpm > 600) flash(`강한 착지 ${Math.round(e.fpm)} ft/min`, 'warn');
      else callout(`${e.fpm <= 120 ? '부드러운 접지' : e.fpm <= 360 ? '안정적인 접지' : '단단한 접지'} · ${Math.round(e.fpm)} ft/min`, false, true, 2200);
      if (radioCtx) {
        radioCtx.landed = true;
        if (g) Object.assign(radio.vars, { twr: aptShort(g.icao) + ' 타워', rwy: g.name, apt: aptShort(g.icao) });
        radio.say(e.fpm <= 120 ? 'td_butter' : e.fpm <= 360 ? 'td_ok' : e.fpm <= 600 ? 'td_firm' : 'td_hard', {}, { repeat: true });
      }
    } else if (e.type === 'liftoff') {
      if (liftAuto == null) liftAuto = sim.fms.enabled;
      if (landing && !resultShown) {
        autoGate.low = sim.fms.enabled || sim.ap.ap;   // 터치 앤 고: 다음 접근은 새로 판정
        landing = null; flash('터치 앤 고');
        if (radioCtx) radioCtx.landed = false;
        radio.say('touch_go');
        bumpFeat((f) => { f.tng++; });
        announceBadges(checkBadges(null));
      }
    } else if (e.type === 'crash') {
      // 사고면 착륙 점수 창은 띄우지 않음 (예전에는 사고 창 위에 착륙 점수가 덮어씌워짐)
      resultShown = true; landing = null;
      radio.clear(); radioScript = null; hideBanner();
      audio.crash();
      view.shake(1.6);
      const fade = $('fade'); fade.className = ''; void fade.offsetWidth; fade.className = 'crash';
      controls.enabled = false;
      { const gen = flightGen; setTimeout(() => { if (gen === flightGen) showCrash(e.reason); }, 1300); }
    } else if (e.type === 'tailstrike') {
      flash('꼬리가 활주로에 닿았습니다 (TAIL STRIKE)', 'bad', 4000);
      radio.say('tailstrike');
    } else if (e.type === 'apoff' && e.reason === 'stick') {
      audio.apOff(fm.ac.family); flash('조종간 입력 — 자동조종 해제', 'warn');
      radio.say('ap_off');
    } else if (e.type === 'parkoff') {
      flash('추력 증가 — 주차 브레이크 자동 해제');
    } else if (e.type === 'revoff') {
      flash('역추력 해제');
    } else if (e.type === 'afloor') {
      flash('A.FLOOR — 자동 최대추력', 'bad', 3000);
    }
  }
  if (landing && !resultShown && !fm.crashed && fm.onGround && fm.d.gs < 35 * KT) showLanding();
}

// 접지한 활주로: 같은 활주로의 양쪽 끝(예: 15L·33R) 중 비행 방향과 맞는 쪽을 고른다
// (예전에는 목록에서 먼저 나온 끝을 골라, 33R 에 내려도 15L 기준으로 «접지 위치 3,371 m» 처럼 잘못 채점됨)
function findRunwayAt(lat, lon, track) {
  let best = null, bd = Infinity;
  for (const g of Object.values(runways)) {
    const r = rwyRel(g, lat, lon);
    if (!(r.along > -g.disp - 100 && r.along < g.len && Math.abs(r.cross) < g.width / 2 + 10)) continue;
    const d = track == null ? 0 : Math.abs(angDiff(track, g.crs));
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}

// 결과 창의 덧붙는 칸(총평·만족도·등급·배지·도장·다음 임무)을 모두 숨김
function resetResultExtras() {
  for (const id of ['res-crew', 'res-pax', 'res-rank', 'res-badges', 'res-stamp', 'res-next']) $(id).hidden = true;
  $('res-rank').classList.remove('up');
  $('res-continue').className = 'primary';
  resNext = null;
  const cf = document.getElementById('confetti'); if (cf) cf.remove();
}
// 교관·정비사 한마디
function showDebrief(key, vars = {}) {
  const D = DEBRIEF[key] || DEBRIEF.s50, c = CREW[D.who];
  setPortrait($('res-crew-pt'), D.who, D.mood, { airline: scenario.ac.code });
  $('res-crew-name').innerHTML = `${c.name} <small>${c.role}</small>`;
  const dLine = pick(D, vars); $('res-crew-line').textContent = dLine; audio.voice && audio.voice(dLine);
  $('res-crew').style.setProperty('--tint', c.tint);
  $('res-crew').hidden = false;
  $('res-crew').classList.add('talking');
  setTimeout(() => $('res-crew').classList.remove('talking'), 2200);
}
// 막대가 from → to 로 차오름 (transform scaleX 만 씀)
function fillMeter(el, from, to, delay = 350) {
  el.style.transition = 'none'; el.style.transform = `scaleX(${from})`;
  void el.offsetWidth;
  setTimeout(() => { el.style.transition = ''; el.style.transform = `scaleX(${to})`; }, delay);
}
// 별 3개·승급 색종이: 결과 창 위 임시 캔버스에 60조각, 1.3초 뒤 캔버스 제거 (비행 화면이 아니라 결과 창에서만)
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  { const old = document.getElementById('confetti'); if (old) old.remove(); }   // 별 3개 직후 승급이면 한 번 더 터뜨림
  const cv = document.createElement('canvas');
  cv.id = 'confetti'; cv.setAttribute('aria-hidden', 'true');
  const W = cv.width = innerWidth, H = cv.height = innerHeight;
  $('result').appendChild(cv);
  const g = cv.getContext('2d'), COL = ['#ffd36b', '#2ec4b6', '#e0664b', '#8fd3ff'];
  const P = Array.from({ length: 60 }, (_, i) => ({ x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.36, vx: (Math.random() - 0.5) * W * 0.9, vy: -H * (0.35 + Math.random() * 0.55), r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 14, w: 6 + Math.random() * 6, c: COL[i % 4] }));
  const t0 = performance.now(); let last = t0;
  const step = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000), k = (now - t0) / 1300; last = now;
    if (k >= 1 || !cv.isConnected) { cv.remove(); return; }
    g.clearRect(0, 0, W, H);
    g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
    for (const q of P) {
      q.vy += H * 1.7 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.r += q.vr * dt;
      g.save(); g.translate(q.x, q.y); g.rotate(q.r); g.fillStyle = q.c; g.fillRect(-q.w / 2, -q.w / 4, q.w, q.w / 2); g.restore();
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// 임무 별 저장(이전보다 높을 때만) → { rk: 등급 변화, note: 새 장·새 기종이 열렸을 때 한 줄 }. 다음 임무(resNext)도 정함
function careerSave(m, stars, total, wrong) {
  const before = careerStars(career);
  if (stars > missionStars(career, m.id)) career.stars[m.id] = stars;
  if (!wrong) career.best[m.id] = Math.max(+career.best[m.id] || 0, total);
  career.last = m.id;
  saveCareer();
  const after = careerStars(career);
  const rk = { before, after, r0: rankOf(before), r1: rankOf(after) };
  rk.up = rk.r1.i > rk.r0.i;
  const opened = CHAPTERS.find((c) => before < c.need && after >= c.need);
  const acs = career.legacy ? [] : Object.entries(AC_NEED).filter(([, n]) => before < n && after >= n).map(([id]) => AIRCRAFT[id].type);
  const note = [opened ? `새 장이 열렸습니다 — ${opened.title}` : '', acs.length ? `자유 비행에 새 기종 — ${acs.join('·')}` : ''].filter(Boolean).join(' · ');
  if (missionStars(career, m.id) >= 1) { resNext = nextMission(career, m.id); if (resNext) state.missionId = resNext.id; }
  return { rk, note };
}
// 등급 막대 (임무만): 이전 별 합계 → 새 합계, 문턱을 넘으면 승급 연출 한 번
function showRankMeter(rk) {
  if (!rk) return;
  const tail = (r) => (r.next ? `${r.next.name}까지 ${starSvg()} ${r.need}` : '최고 등급');
  $('res-rank-name').textContent = rk.r0.name;
  $('res-rank-val').innerHTML = tail(rk.r0);
  $('res-rank').hidden = false;
  if (rk.up) {
    fillMeter($('res-rank-fill'), rk.r0.pct, 1, 700);
    setTimeout(() => {
      if ($('result').hidden) return;
      $('res-rank-name').textContent = rk.r1.name; $('res-rank-val').innerHTML = tail(rk.r1);
      $('res-rank').classList.add('up');
      fillMeter($('res-rank-fill'), 0, rk.r1.pct, 60);
      audio.fanfare(); confetti();
    }, 1700);
  } else {
    $('res-rank-val').innerHTML = tail(rk.r1);
    fillMeter($('res-rank-fill'), rk.r0.pct, rk.r1.pct, 700);
  }
}
// 결과 창 열기: 버튼·초점, 점수가 0부터 올라가고 별이 하나씩 켜짐
function openResult(s, stars, best) {
  const starEls = [...$('res-stars').children];
  $('res-next').hidden = !resNext;
  if (resNext) { $('res-next').textContent = `다음 임무 · ${resNext.no}`; $('res-continue').className = ''; }
  $('res-continue').hidden = false;
  $('result').hidden = false;
  $('result').querySelector('.card').scrollTop = 0;
  (resNext ? $('res-next') : $('res-continue')).focus({ preventScroll: true });
  // 점수가 0부터 올라가고, 별이 하나씩 켜짐
  const t0 = performance.now(), dur = 900;
  const tick = () => {
    const k = Math.min(1, (performance.now() - t0) / dur);
    const n = $('res-num'); if (!n) return;
    n.textContent = Math.round(s.total * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  for (let i = 0; i < stars; i++) setTimeout(() => { starEls[i].className = 'on'; audio.star(i); }, 450 + i * 260);
  if (best || stars === 3) setTimeout(() => audio.fanfare(), 500 + stars * 260);
  if (stars === 3) setTimeout(() => { if (!$('result').hidden) confetti(); }, 1250);
  if (stars === 0) setTimeout(() => audio.sad(), 700);
}

const WEAK_NAME = { '중심선 이탈 (활주 중 최대)': '중심선 지키기', '기수 들기 (VR 대비)': '기수 드는 때', '꼬리 (긁힘 없음)': '기수 드는 빠르기', '1,500 ft 까지 상승': '상승', '침하율': '침하율', '접지 위치 (시단 후)': '접지 위치', '중심선 이탈': '중심선', '속도 (VREF 대비)': '속도', '자세 (피치/경사)': '자세' };

function showLanding() {
  resultShown = true;
  const { td, rwy } = landing;
  if (!rwy) return;
  resetResultExtras();
  const m = scenario.mission && scenario.mission.mode !== 'takeoff' ? scenario.mission : null;   // 이륙 훈련 뒤 이어서 내린 착륙은 자유 비행처럼 채점만
  const vref = sim.ap.vref();
  const s = scoreLanding(td, rwy, vref, sim.fm.tailStruck);
  const rec = saveRecord(rwy, s);
  const auto = !!landing.auto;
  // 임무: 목표 활주로에 내렸나 · 자동착륙이면 별 1개까지 (자유 비행 기록에는 적용 안 함)
  const tgt = scenario.dest;
  const wrong = !!m && !!tgt && !(rwy.icao === tgt.icao && rwy.name === tgt.name);
  const rawStars = starsOf(s.total);
  const stars = !m ? rawStars : wrong ? 0 : auto ? Math.min(rawStars, 1) : rawStars;
  landing.stars = stars; landing.score = s; landing.wrong = wrong;
  const best = rec.isBest && rec.prevBest != null;
  let bestTxt = rec.isBest ? (rec.prevBest == null ? '이 활주로 첫 기록이 저장되었습니다.' : `최고 기록 경신! (이전 ${rec.prevBest}점)`) : `이 활주로 최고 기록: ${getRecords()[recKey(rwy)].best}점`;
  let bestCls = best;

  // ---- 커리어 저장 (이전보다 높을 때만) ----
  let rk = null;
  if (m && !m.daily) {
    const cs = careerSave(m, stars, s.total, wrong);
    rk = cs.rk;
    if (cs.note) { bestTxt = cs.note; bestCls = true; }
  } else if (m && m.daily && !wrong) {
    const d = dailyState();
    store.set('daily', { date: m.date, stars: Math.max(d.stars, stars), streak: d.done ? Math.max(1, d.streak) : d.streak + 1 });
    bestTxt = `오늘의 운항 — 연속 ${d.done ? Math.max(1, d.streak) : d.streak + 1}일째`;
  }
  // ---- 누적 기록·배지 ----
  const f = bumpFeat((x) => {
    if (!x.acs.includes(scenario.ac.id)) x.acs.push(scenario.ac.id);
    if (!x.apts.includes(rwy.icao)) x.apts.push(rwy.icao);
    if (!auto && rawStars === 3) x.three++;
    if (scenario.start === 'runway' && tgt && rwy.icao === tgt.icao) x.route++;
  });
  void f;
  const newBadges = checkBadges({ auto, fpm: td.fpm, cross: s.cross, stars: rawStars, wrong });

  $('res-best').textContent = bestTxt;
  $('res-best').className = 'note' + (bestCls ? ' best' : '');
  $('res-title').textContent = m ? `${m.no} ${m.title} — ${aptShort(rwy.icao)} ${rwy.name}` : `착륙 — ${rwy.apt.name} ${rwy.name}`;
  $('res-stars').hidden = false;
  const starEls = [...$('res-stars').children];
  starEls.forEach((el) => { el.className = ''; });
  $('res-score').innerHTML = `<span id="res-num">0</span><small>${s.grade}</small>`;
  // 다음 별까지 남은 점수 안내
  const nextAt = rawStars === 0 ? 50 : rawStars === 1 ? 75 : rawStars === 2 ? 90 : null;
  const weakest = s.items.slice().sort((a, b) => a[2] / a[3] - b[2] / b[3])[0];
  let hint = nextAt ? `<tr><td colspan="3" class="res-hint">별 ${rawStars + 1}개까지 ${nextAt - s.total}점 — 가장 아쉬운 항목: <b>${weakest[0]}</b></td></tr>` : '';
  if (wrong) hint = `<tr><td colspan="3" class="res-hint warn">다른 활주로에 내렸습니다 — 임무 활주로: <b>${aptShort(tgt.icao)} ${tgt.name}</b></td></tr>`;
  else if (m && auto) hint = `<tr><td colspan="3" class="res-hint warn">${landing.autoTd ? '자동착륙' : '마지막 1,000 ft 에서 자동비행 사용'} — 임무 별은 1개까지${rawStars > 1 ? ` (1,000 ft 전부터 손으로 내리면 이 점수는 별 ${rawStars}개)` : ''}</td></tr>`;
  else if (!m && auto) hint += '<tr><td colspan="3" class="res-hint">자동착륙 기록 — 자유 비행은 별 제한이 없습니다 (손 착륙 배지는 제외)</td></tr>';
  $('res-table').innerHTML = s.items.map((i, k) => `<tr style="animation-delay:${0.25 + k * 0.08}s"><td>${i[0]}</td><td>${i[1]}</td><td>${i[2]}/${i[3]}</td></tr>`).join('')
    + (s.notes.length ? `<tr><td colspan="3" style="color:#ffb020">${s.notes.join(' · ')}</td></tr>` : '') + hint
    + (scenario.windTxt ? `<tr><td colspan="3" class="res-hint">조건: ${scenario.windTxt}</td></tr>` : '');

  // ---- 교관 총평 · 승객 만족도 ----
  const weak = WEAK_NAME[weakest[0]] || weakest[0];
  showDebrief(wrong ? 'wrongRwy' : rk && rk.up ? 'rankUp' : auto ? 'auto' : s.total >= 90 ? 's90' : s.total >= 75 ? 's75' : s.total >= 50 ? 's50' : 'low', { weak, rank: rk ? rk.r1.name : '' });
  const pax = paxScore(s.total, td.fpm);
  $('res-pax-val').textContent = pax + '%';
  $('res-pax').className = 'res-meter' + (pax >= 85 ? ' good' : pax < 55 ? ' low' : '');
  $('res-pax').hidden = false;
  fillMeter($('res-pax-fill'), 0, pax / 100, 500);
  showRankMeter(rk);
  if (newBadges.length) {
    $('res-badges').innerHTML = '<span class="badge-cap">새 배지</span>' + newBadges.map((b) => `<span class="badge on new" title="${b.desc}">${badgeSvg(b)}<em>${b.name}</em></span>`).join('');
    $('res-badges').hidden = false;
  }
  // «도착» 도장 (50점 이상, 임무 활주로에 내렸을 때)
  if (!wrong && s.total >= 50) { const st = $('res-stamp'); st.textContent = '도착'; st.hidden = false; st.className = 'res-stamp'; void st.offsetWidth; st.className = 'res-stamp in'; setTimeout(() => audio.stamp(), 300); }

  openResult(s, stars, best);
  audio.say(s.total >= 75 ? 'Nice landing' : 'Landing', 'land', 5);
}


// 물리 한 걸음마다: 자동비행·자동조종을 «마지막 구간»에서 썼는지 기록 (값 비교 몇 번뿐 — DOM 안 씀)
function trackAuto() {
  const fm = sim.fm, d = fm.d, G = autoGate, on = sim.fms.enabled || sim.ap.ap;
  if (!fm.onGround) {
    if (d.ra > HAND_GATE_FT * FT) G.low = false;
    else if (on) G.low = true;
  }
  if (G.tkoOpen) {
    if (on && (!fm.onGround || d.gs > 15 * KT)) G.tko = true;
    if (!fm.onGround && d.ra > 1500 * FT) G.tkoOpen = false;
  }
}
// 0.15초 틱: 임무에서 자동으로 내려오는 중이면 1,000 ft 전에 한 번 알려 줌 (이륙 훈련 제외)
function autoGateHint() {
  const G = autoGate, m = scenario && scenario.mission, fm = sim.fm, d = fm.d;
  if (G.told || !m || m.mode === 'takeoff' || fm.onGround || G.tkoOpen) return;
  if (!(sim.fms.enabled || sim.ap.ap) || d.ra > 1800 * FT || d.ra < HAND_GATE_FT * FT || !(d.vs < -1)) return;
  G.told = true;
  flash(isTouch() ? '별 2개부터는 손 착륙 — 1,000 ft 전에 [자동비행]을 끄세요' : '별 2개부터는 손 착륙 — 1,000 ft 전에 자동비행(Y)을 끄세요', '', 6000);
}

// ---------- 이륙 훈련 임무 ----------
// 0.15초 틱: 활주 중 중심선 이탈 최대값·기수 들 때 속도·뜬 시각을 모으고, 1,500 ft 를 넘으면 채점 창
function takeoffTrack() {
  const fm = sim.fm, d = fm.d, K = tko;
  if (K.th0 == null) K.th0 = d.theta;
  if (fm.onGround && d.gs > 15 * KT) K.maxCross = Math.max(K.maxCross, Math.abs(rwyRel(scenario.dep, d.lat, d.lon).cross));
  if (K.rotCas == null && d.gs > 60 * KT && (d.theta > K.th0 + 2 * DEG || !fm.onGround)) { K.rotCas = d.cas; K.vr = sim.ap.takeoffSpeeds().vr; }
  if (K.liftT == null && !fm.onGround && d.ra > 5 * FT) K.liftT = fm.time;
  if (K.liftT != null && !fm.onGround && d.ra > 1500 * FT) { K.done = true; K.t1500 = fm.time - K.liftT; showTakeoff(); }
}
function showTakeoff() {
  const m = scenario.mission, K = tko;
  resultShown = true;
  resetResultExtras();
  const s = scoreTakeoff({ maxCross: K.maxCross, rotCas: K.rotCas ?? K.vr, vr: K.vr, tailStruck: sim.fm.tailStruck, t1500: K.t1500 });
  K.auto = autoGate.tko;   // 활주 시작~1,500 ft 사이에 자동비행·자동조종을 한 번이라도 썼으면 자동이륙
  const auto = !!K.auto, rawStars = starsOf(s.total), stars = auto ? Math.min(rawStars, 1) : rawStars;
  K.score = s; K.stars = stars;
  const { rk, note } = careerSave(m, stars, s.total, false);
  const newBadges = checkBadges(null);
  $('res-best').textContent = note || (stars > 0 ? '이륙 훈련 통과 — [계속 비행]으로 더 날아도 됩니다.' : '별을 받으려면 50점이 필요합니다 — [다시 하기]');
  $('res-best').className = 'note' + (note ? ' best' : '');
  $('res-title').textContent = `${m.no} ${m.title} — ${aptShort(scenario.dep.icao)} ${scenario.dep.name}`;
  $('res-stars').hidden = false;
  [...$('res-stars').children].forEach((el) => { el.className = ''; });
  $('res-score').innerHTML = `<span id="res-num">0</span><small>${s.grade}</small>`;
  const nextAt = rawStars === 0 ? 50 : rawStars === 1 ? 75 : rawStars === 2 ? 90 : null;
  const weakest = s.items.slice().sort((a, b) => a[2] / a[3] - b[2] / b[3])[0];
  let hint = nextAt ? `<tr><td colspan="3" class="res-hint">별 ${rawStars + 1}개까지 ${nextAt - s.total}점 — 가장 아쉬운 항목: <b>${weakest[0]}</b></td></tr>` : '';
  if (auto) hint = `<tr><td colspan="3" class="res-hint warn">자동이륙 — 임무 별은 1개까지${rawStars > 1 ? ` (활주부터 1,500 ft 까지 손으로 띄우면 이 점수는 별 ${rawStars}개)` : ''}</td></tr>`;
  $('res-table').innerHTML = s.items.map((i, k) => `<tr style="animation-delay:${0.25 + k * 0.08}s"><td>${i[0]}</td><td>${i[1]}</td><td>${i[2]}/${i[3]}</td></tr>`).join('')
    + (s.notes.length ? `<tr><td colspan="3" style="color:#ffb020">${s.notes.join(' · ')}</td></tr>` : '') + hint
    + (scenario.windTxt ? `<tr><td colspan="3" class="res-hint">조건: ${scenario.windTxt}</td></tr>` : '');
  showDebrief(rk.up ? 'rankUp' : auto ? 'takeoff_auto' : s.total >= 90 ? 'takeoff_good' : s.total >= 50 ? 'takeoff_ok' : 'takeoff_low', { weak: WEAK_NAME[weakest[0]] || weakest[0], rank: rk.r1.name });
  showRankMeter(rk);
  if (newBadges.length) {
    $('res-badges').innerHTML = '<span class="badge-cap">새 배지</span>' + newBadges.map((b) => `<span class="badge on new" title="${b.desc}">${badgeSvg(b)}<em>${b.name}</em></span>`).join('');
    $('res-badges').hidden = false;
  }
  if (s.total >= 50) { const st = $('res-stamp'); st.textContent = '이륙'; st.hidden = false; st.className = 'res-stamp'; void st.offsetWidth; st.className = 'res-stamp in'; setTimeout(() => audio.stamp(), 300); }
  // 하늘에 떠 있으니 결과 창이 떠 있는 동안은 멈춰 둠 ([계속 비행]이면 이어서 자유 비행)
  togglePause(true, true);
  K.hold = true;
  openResult(s, stars, false);
}

// 사고 원인별 다음에 할 일
function crashTip(reason) {
  if (/바퀴/.test(reason)) return '착륙 전에 <b>바퀴</b>를 내리세요 (키보드 G · 터치 [바퀴]). 비행 목표 칸이 알려 줍니다.';
  if (/강한 착지/.test(reason)) return '접지 직전(약 30 ft)에 기수를 살짝 들어 내려가는 속도를 줄이세요. 침하율 300 ft/min 이하가 목표입니다.';
  if (/경사|날개/.test(reason)) return scenario && scenario.windTxt ? '접지할 때는 날개를 수평으로 두세요. 옆바람에는 기수를 바람 쪽으로 살짝 돌려(크랩) 접근하고, 접지 직전 방향키로 활주로에 맞추세요.' : '접지할 때는 날개를 수평으로 두세요. 바람이 없으니 경사 2° 이내면 충분합니다.';
  if (/바다|지면/.test(reason)) return '활주로를 찾기 어렵다면 [자동비행]이나 APP(키보드 L)를 켜면 활주로까지 안내합니다.';
  return '[자동비행]으로 한 번 구경한 뒤 같은 길을 직접 따라가 보세요.';
}

function showCrash(reason) {
  resetResultExtras();
  // 정비사 표단단의 원인별 한마디 (점수·별·만족도·등급·다음 임무는 띄우지 않음)
  showDebrief(/바퀴/.test(reason) ? 'crash_gear' : /강한 착지/.test(reason) ? 'crash_hard' : /경사|날개/.test(reason) ? 'crash_bank' : /바다|지면/.test(reason) ? 'crash_ground' : 'crash');
  $('res-title').textContent = '사고';
  $('res-stars').hidden = true;
  $('res-best').className = 'note';
  $('res-best').textContent = '[다시 하기]로 같은 조건에서 바로 다시 시작할 수 있습니다.';
  $('res-score').innerHTML = `<span style="color:#ff4d4d;font-size:28px;line-height:1.3;display:block">${reason}</span>`;
  $('res-table').innerHTML = `<tr><td colspan="3"><div class="crash-tip">${crashTip(reason)}</div></td></tr>`;
  $('res-continue').hidden = true;
  $('result').hidden = false;
  controls.enabled = true;
  $('res-restart').className = 'primary';
  $('res-restart').focus();
}

// ======================= 루프 =======================
function frame() {
  const now = performance.now();
  const rawMs = now - last;
  let dt = Math.min(0.1, rawMs / 1000);
  last = now;
  if (!sim) return;
  view.adaptResolution(rawMs);
  const fm = sim.fm;
  if (!paused && $('menu').hidden) {
    const inp = controls.update(dt);
    sim.input.pitch = inp.pitch; sim.input.roll = inp.roll; sim.input.yaw = inp.yaw; sim.input.brake = inp.brake;
    // 낮은 고도 자동 감속
    if (timeScale > 4 && (fm.onGround || fm.d.ra < 2500 * FT)) { timeScale = 4; view.viewer.clock.multiplier = 4; $('btn-time').textContent = '×4'; }
    // 물리: 이번 프레임 시간만큼 정확히 진행 (1/120초 이하로 나눠서) → 화면 프레임과 어긋나 떨리는 현상 없음
    const simDt = dt * timeScale;
    const n = Math.max(1, Math.ceil(simDt * 120 - 1e-6));
    const h = simDt / n;
    const v0 = fm.d.cas;
    for (let i = 0; i < n; i++) { sim.step(h); t += h; trackAuto(); }
    const a = ((fm.d.cas - v0) / KT) / Math.max(simDt, 1e-3);
    sim.accelKt = (sim.accelKt ?? 0) + (a - (sim.accelKt ?? 0)) * Math.min(1, dt * 4);
    handleEvents(sim.drainEvents());
    callouts(fm);
  }
  view.setShadows(fm.d.ra < 250 && view.mode !== 'cockpit');
  const sunEl = view.sunElevationCached(fm.d.lat, fm.d.lon);
  view.night = sunEl < -4 * DEG;
  if (view.rwyLights) view.rwyLights.show = sunEl < -1 * DEG;
  // 해가 지면 항공기 조명도 어둡게 (Cesium은 해가 지평선 아래여도 모델을 비추므로)
  const day = clamp((sunEl / DEG + 6) / 10, 0.06, 1);
  if (view.scene.light && 'intensity' in view.scene.light) view.scene.light.intensity = 2.0 * day;
  if (view.model && view.model.imageBasedLighting && Math.abs((view._day ?? -1) - day) > 0.01) {
    view._day = day;
    // 하늘빛 반사(환경광): 1배면 배·날개 아랫면·금속면이 거의 검게 보여 낮에는 확산 2배·반사 1.5배
    view.model.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(2.0 * day, 1.5 * day);
  }
  view.updateAircraft(fm, sim, t);
  view.updateWindsocks(sim.windCfg, sim.time);
  {
    // 구름 속을 지나면 화면이 하얗게 (밤엔 회색) — 값이 바뀔 때만 스타일을 씀
    const fog = view.updateClouds(fm, day, dt) || 0, fv = Math.round(fog * 20) / 20;
    if (fv !== cloudFogPrev) { cloudFogPrev = fv; const el = $('cloudfog'); el.style.opacity = (fv * 0.85).toFixed(2); el.style.background = `rgb(${Math.round(90 + 150 * day)},${Math.round(95 + 150 * day)},${Math.round(105 + 150 * day)})`; }
  }
  {
    // 비: 구름 밑(약 2,000 m 아래)에서만 빗줄기, 위로 올라가며 옅어짐. 값이 바뀔 때만 스타일을 씀 (움직임은 CSS 합성 단계)
    const rk = view.rain ? Math.round(clamp((2600 - fm.d.hMsl) / 600, 0, 1) * (view.mode === 'cockpit' ? 0.75 : 1) * 20) / 20 : 0;
    if (rk !== rainPrev) { rainPrev = rk; const el = $('rain'); el.style.opacity = rk.toFixed(2); el.classList.toggle('on', rk > 0); }
    if (rk > 0) {
      // 빗줄기 기울기 (7회차): 조종석은 비행기 경사만큼 반대로(빗줄기는 늘 땅 기준 세로), 밖 시점은 옆바람 성분만큼 — 2° 단위로 바뀔 때만 씀
      const w = sim.windCfg, cross = w ? Math.sin(w.dir - fm.d.psi) * w.kt : 0;
      const ang = Math.round(clamp((view.mode === 'cockpit' ? -fm.d.phi / DEG : 0) + cross * 1.1, -40, 40) / 2) * 2;
      if (ang !== rainAng) { rainAng = ang; $('rain').style.setProperty('--rr', ang + 'deg'); }
    }
    if ((rainPrev > 0) && paused !== $('rain').classList.contains('paused')) $('rain').classList.toggle('paused', paused);
    // 앞유리 빗방울 (8회차): 조종석 시점 + 비 올 때만. 60kt 넘으면 바람에 위로 쓸림 — 상태가 바뀔 때만 클래스를 씀
    const ws = rk > 0 && view.mode === 'cockpit' ? (fm.d.cas > 60 * KT ? 2 : 1) : 0;
    if (ws !== wsPrev) { wsPrev = ws; const el = $('wsrain'); el.classList.toggle('on', ws > 0); el.classList.toggle('air', ws === 2); el.style.opacity = ws ? '0.9' : '0'; }
    if (ws && paused !== $('wsrain').classList.contains('paused')) $('wsrain').classList.toggle('paused', paused);
    audio.rainLevel = rk;
  }
  // 일시정지 중엔 카메라도 멈춤 (조금씩 따라 움직이면 «화면이 바뀜»으로 보고 계속 다시 그림)
  if (!window.__freeCam && !paused) view.updateCamera(dt, fm, tower());
  view.updatePapi();
  audio.update(fm, view.mode, paused || !$('menu').hidden);
  hudT += dt;
  if (hudT > 1 / 30) {
    hudT = 0;
    const al = alerts(fm);   // 경고음은 계기판을 숨겨도 계속
    warnNow = !!al.warn;
    if (!document.body.classList.contains('hide-panel')) {
      const vspd = fm.onGround || fm.d.ra < 500 * FT ? (sim.ap.takeoffSpeedsCache || sim.ap.takeoffSpeeds()) : null;
      hud.draw(sim, { fd, warn: al.warn, alerts: al.list, vspd, geoidN: geoidN(fm.d.lat, fm.d.lon), finalFix: sim.ap.dest ? finalFix(sim.ap.dest, 15 * NM) : null });
    }
  }
  uiT += dt;
  if (uiT > 0.15) {
    const tk = Math.min(uiT, 0.3);
    uiT = 0;
    if (!document.body.classList.contains('hide-panel')) { updatePanel(); updateInfo(); }
    updateLamps();
    updateGoals();
    // 무선 교신·비행 단계 배너·순항 음악 (조건만 확인 — DOM 은 바뀔 때만 씀)
    const live = !paused && $('menu').hidden;
    if (radioScript && !fm.crashed) {
      if (live) { radioCtx.t += tk; stepRadio(radioScript, sim, radioCtx, radio); updatePhase(); tailCheck(); autoGateHint(); if (tko && !tko.done) takeoffTrack(); }
      radio.tick(tk, !live);
    }
    updMusic();
    // 바퀴·플랩이 움직이면 소리 (자동비행이 움직일 때도)
    if (prevCfg && !paused) {
      if (sim.fm.gearDown !== prevCfg.gear) audio.gear(sim.fm.gearDown);
      if (sim.fm.flapIdx !== prevCfg.flap) audio.flaps();
      prevCfg = { gear: sim.fm.gearDown, flap: sim.fm.flapIdx };
    }
    controls.updateTouchUi && controls.updateTouchUi();
  }
}

// 상태 표시등: 주차 브레이크·브레이크·자동브레이크·역추력·스피드브레이크
function updateLamps() {
  const fm = sim.fm;
  // 바뀐 것만 고침 (0.15초마다 5개 표시등을 다시 쓰면 스타일 재계산이 계속 일어남)
  const set = (id, cls, text) => {
    const el = $(id), c = 'lamp' + (cls ? ' ' + cls : '');
    if (el.className !== c) el.className = c;
    if (text && el.textContent !== text) el.textContent = text;
  };
  set('lamp-park', fm.parking ? 'red' : '', fm.parking ? '주차 브레이크 켜짐' : '주차 브레이크 꺼짐');
  const br = fm.brakeOut || 0;
  set('lamp-brake', !fm.parking && br > 0.05 ? 'amber' : '', !fm.parking && br > 0.05 ? `브레이크 ${Math.round(br * 100)}%` : '브레이크 꺼짐');
  const ab = ['끔', 'LO', 'MED', 'MAX', 'RTO'][fm.autobrake];
  set('lamp-ab', fm.abActive ? 'amber' : fm.autobrake ? 'arm' : '', fm.abActive ? `자동브레이크 ${ab} 작동` : `자동브레이크 ${ab}`);
  set('lamp-rev', fm.rev > 0.95 ? 'green' : fm.rev > 0.05 ? 'amber' : '', fm.rev > 0.05 ? '역추력 켜짐' : '역추력 꺼짐');
  set('lamp-sb', fm.spoiler > 0.1 ? 'amber' : '', fm.spoiler > 0.1 ? `스피드브레이크 ${Math.round(fm.spoiler * 100)}%` : '스피드브레이크 접힘');
}

function updateInfo() {
  const fm = sim.fm, d = fm.d, ap = sim.ap;
  const phase = sim.fms.enabled ? { PREFLIGHT: '출발 준비', TAKEOFF: '이륙', CLIMB: '상승', CRUISE: '순항', DESCENT: '강하', APPROACH: '접근', LANDING: '착륙', ROLLOUT: '착륙 활주', DONE: '도착' }[sim.fms.phase] : (fm.onGround ? '지상' : '수동/자동조종');
  const dtg = ap.dest ? `${(ap.distToGo() / NM).toFixed(0)} NM` : '';
  const html = `<b>${fm.ac.airline} ${fm.ac.type}</b> · ${scenario.label}<br>${phase}${dtg ? ' · 남은 거리 ' + dtg : ''} · 고도 ${Math.round(d.hMsl / FT).toLocaleString()} ft · ${Math.round(d.cas / KT)} kt${timeScale > 1 ? ` · <b>×${timeScale}</b>` : ''}`;
  if (html !== infoHtml) { infoHtml = html; $('flight-info').innerHTML = html; }
}

// ======================= 연결 =======================
function wire() {
  document.body.classList.toggle('touch', isTouch());
  buildMenu();
  // 메뉴 옵션 기억 (터치 기기는 처음에 화질 '낮음')
  for (const id of ['opt-time', 'opt-sky', 'opt-wind', 'opt-bld', 'opt-q']) {
    const saved = store.get(id, id === 'opt-q' && isTouch() ? 'low' : null);
    if (saved != null) {
      $(id).value = saved;
      // 목록에 없는 값(옛 판·깨진 값)이면 선택이 비어 버림 → 기본값으로 (안정성 12-10: 빈 시각 값으로 비행 준비 실패)
      if ($(id).selectedIndex < 0) $(id).selectedIndex = Math.max(0, [...$(id).options].findIndex((o) => o.defaultSelected));
    }
    $(id).addEventListener('change', () => store.set(id, $(id).value));
  }
  setupPanel();
  controls.setupTouch(() => (sim ? sim.fm.lever : 0));
  $('btn-start').onclick = () => { audio.ui('start'); activeMission = state.tab === 'career' ? selMission() : null; startFlight(); };
  // 탭: 누르기 + 좌우 화살표 (탭 목록 표준 조작)
  $('tab-career').onclick = () => { if (state.tab !== 'career') audio.ui('select'); setTab('career'); };
  $('tab-free').onclick = () => { if (state.tab !== 'free') audio.ui('select'); setTab('free'); };
  for (const id of ['tab-career', 'tab-free']) $(id).addEventListener('keydown', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); audio.ui('select'); setTab(state.tab === 'career' ? 'free' : 'career', true); }
  });
  $('res-next').onclick = () => {
    if (!resNext) return;
    activeMission = resNext; state.missionId = resNext.id;
    $('result').hidden = true; $('res-restart').className = '';
    startFlight();
  };
  // 버튼 누를 때 짧은 «틱» (메뉴·창 버튼)
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.card button, .settings summary, .tabs button, #mcp button, .top-btns button, #touch-btns button, #goals-toggle');
    if (b) audio.ui('tick');
  });
  $('wel-manual').onclick = () => closeWelcome(false);
  $('wel-auto').onclick = () => closeWelcome(true);
  $('wel-guide').onclick = (e) => { e.preventDefault(); $('welcome').hidden = true; openCoach(() => { $('welcome').hidden = false; $('wel-manual').focus(); }); };
  $('goals-toggle').onclick = () => {
    const c = $('goals').classList.toggle('collapsed');
    $('goals-toggle').textContent = c ? '펴기' : '접기';
    $('goals-toggle').setAttribute('aria-expanded', c ? 'false' : 'true');
  };
  $('btn-view').onclick = () => onAction('view');
  $('btn-mcp').onclick = () => document.body.classList.toggle('mcp-open');
  $('btn-panel').onclick = () => togglePanel();
  togglePanel(store.get('hidePanel', false));
  $('btn-time').onclick = () => onAction('timescale', timeScale >= 16 ? -4 : 1);
  $('btn-sound').onclick = () => setSound(!audio.on);
  setSound(store.get('sound', true));
  $('opt-sound').addEventListener('change', () => setSound($('opt-sound').value === 'on'));
  $('opt-music').value = store.get('music', true) ? 'on' : 'off';
  $('opt-music').addEventListener('change', () => { musicOn = $('opt-music').value === 'on'; store.set('music', musicOn); updMusic(); });
  setTextSize(store.get('textSize', 'normal'));
  $('opt-text').addEventListener('change', () => setTextSize($('opt-text').value));
  const openHelp = () => { $('help').hidden = false; $('help-close').focus(); };
  $('btn-help').onclick = openHelp;
  $('link-help').onclick = (e) => { e.preventDefault(); openHelp(); };
  $('help-close').onclick = () => { $('help').hidden = true; };
  $('help-tutorial').onclick = () => { $('help').hidden = true; openCoach(); };
  $('link-tutorial').onclick = (e) => { e.preventDefault(); openCoach(() => $('btn-start').focus()); };
  $('link-credits').onclick = (e) => { e.preventDefault(); $('credits').hidden = false; $('credits-close').focus(); };
  $('credits-close').onclick = () => { $('credits').hidden = true; };
  $('badge-row').onclick = openBadges;
  $('badges-close').onclick = closeBadges;
  $('badges').addEventListener('pointerdown', (e) => { if (e.target === $('badges')) closeBadges(); });
  $('coach-next').onclick = () => { if (coachI < COACH.length - 1) { coachI++; renderCoach(); $('coach-next').focus(); } else closeCoach(); };
  $('coach-skip').onclick = () => closeCoach();
  // 메뉴 화면에서도 Esc 로 안내 창 닫기 (비행 중에는 조작 처리기가 맡음)
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || controls.enabled) return;
    if (!$('badges').hidden) { closeBadges(); return; }
    for (const id of ['help', 'credits']) if (!$(id).hidden) { $(id).hidden = true; return; }
    if (!$('coach').hidden) closeCoach();
  });
  // 다른 탭·앱으로 가면 자동 일시정지 (비행 중일 때만)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && sim && $('menu').hidden && !paused && $('result').hidden) togglePause(true);
  });
  $('btn-pause').onclick = () => togglePause();
  $('btn-resume').onclick = () => togglePause(false);
  $('btn-restart').onclick = () => { togglePause(false); startFlight(); };
  $('btn-menu').onclick = () => toMenu();
  $('res-continue').onclick = () => {
    $('result').hidden = true;
    // 이륙 훈련 결과 뒤: 멈춰 둔 비행을 풀고, 이어서 내리면 착륙도 채점됨
    if (tko && tko.hold) { tko.hold = false; resultShown = false; togglePause(false); }
  };
  $('res-restart').onclick = () => { $('result').hidden = true; $('res-restart').className = ''; startFlight(); };
  $('res-menu').onclick = () => toMenu();
}

function toMenu() {
  paused = true; flightGen++;
  $('pause').hidden = true; $('result').hidden = true; $('hud').hidden = true; $('error').hidden = true; $('loading').hidden = true;
  $('res-restart').className = ''; $('fade').className = '';
  $('menu').hidden = false;
  controls.enabled = false;
  if (view.viewer) view.setRenderMode('off');
  $('rain').style.opacity = '0'; $('rain').classList.remove('on'); rainPrev = -1; audio.rainLevel = 0;
  $('wsrain').className = ''; $('wsrain').style.opacity = '0'; wsPrev = -1;
  radio.clear(); radioScript = null; hideBanner();
  buildMenu();
  updMusic();
}
// 음악: 메뉴가 보이면 메뉴 곡, 비행 중엔 1만 ft 위·자동조종 순항일 때만 조용한 순항 곡 (설정 «음악» 켜짐일 때. 소리 끄기면 전체 음량이 0이라 함께 꺼짐)
//  경고가 뜨거나 지면 5,000 ft 안으로 내려오면 2초에 걸쳐 꺼짐
let musicOn = store.get('music', true);
function updMusic() {
  if (!$('menu').hidden) { audio.music(musicOn, 'menu'); return; }
  const cruise = musicOn && sim && !paused && !sim.fm.crashed && !warnNow && sim.ap.ap && sim.fm.d.hMsl > 10000 * FT && sim.fm.d.ra > 5000 * FT && $('result').hidden;
  audio.music(!!cruise, 'cruise');
}
// A380 꼬리 조심 배지: 손으로 이륙해 꼬리 긁힘 없이 1,500 ft 통과
function tailCheck() {
  if (tailFeat || !radioCtx.hi || scenario.start !== 'runway') return;
  tailFeat = true;
  if (scenario.ac.id !== 'hg-a380' || liftAuto !== false || autoGate.tko || sim.fm.tailStruck) return;
  bumpFeat((f) => { f.tail++; });
  announceBadges(checkBadges(null));
}
// 비행 중에 딴 배지 알림
function announceBadges(list) {
  if (!list.length) return;
  audio.goal();
  flash(`새 배지 — ${list.map((b) => b.name).join(' · ')}`, '', 4000);
}

wire();
const auto0 = store.get('autostart', false);
if (auto0) { store.set('autostart', false); activeMission = typeof auto0 === 'string' ? findMission(auto0) : null; startFlight(); }
else {
  $('menu').hidden = false; $('btn-start').focus({ preventScroll: true });
  // 메뉴를 보는 동안 지형 서비스 연결·활주로 높이 측정을 미리 해 둠 (비행 시작까지 기다리는 시간 단축)
  setTimeout(() => { try { buildRunways(); view.prepare(Object.values(runways)).then(prebuildView, () => {}); } catch { /* 시작 때 다시 시도 */ } }, 300);
}
// 메뉴를 보는 동안 3D 화면(지구·지형·건물 연결)까지 미리 만들어 두고 그리기는 멈춰 둠 → «비행 시작» 뒤 «지형·위성사진 준비» 단계가 거의 없어짐
//  (전: 비행 시작을 누른 뒤에야 화면 생성 — 휴대폰 4배 느림에서 약 2초). 메뉴가 가려 3D는 보이지 않으므로 그리기 0 유지
function prebuildView() {
  if (viewReady || $('menu').hidden) return;
  const go = () => {
    if (viewReady || $('menu').hidden) return;
    view.idleBuild = true;
    ensureView(() => {}).then(() => { if (!$('menu').hidden) { view.setRenderMode('off'); schedulePrewarm(300); } }, () => { viewReady = null; });
  };
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 200);
}
// 메뉴에서 고른 출발 위치의 지형·위성사진·건물 타일을 미리 받아 둠 (6회차)
//  3D 화면이 메뉴에 가려 보이지 않을 때, 비행 시작 첫 화면과 같은 카메라로 타일이 다 올 때까지만 그리고 다시 멈춤
//  → «비행 시작» 뒤 «주변 지형 불러오는 중» 대기가 짧아짐. 메뉴에서 노선·활주로를 바꾸면 1초 뒤 그 위치로 다시
function startView() {
  const C = menuCfg();   // 커리어 탭이면 고른 임무의 출발 위치
  const L = AIRCRAFT[C.acId].dims.length;
  if (C.mode === 'landing') {
    const g = runways[C.ldgApt + ' ' + C.ldgRwy]; if (!g || g.h0 == null) return null;
    const dist = C.ldgNm * NM, p = finalFix(g, dist);
    return { lat: p.lat, lon: p.lon, h: g.h0 + (GPI + dist) * Math.tan(GS_ANGLE) + 6.5, crs: g.crs, L };
  }
  const r = ROUTES.find((x) => x.id === C.routeId) || ROUTES[0];
  const g = C.mode === 'free' ? runways['RKSI ' + C.freeRwy] : C.mode === 'takeoff' ? runways[C.ldgApt + ' ' + C.ldgRwy] : runways[r.from + ' ' + r.depRwy];
  if (!g || g.h0 == null) return null;
  return { lat: g.endLat, lon: g.endLon, h: g.h0 + 5, crs: g.crs, L };
}
function schedulePrewarm(ms = 1000) {
  clearTimeout(warmTimer);
  warmTimer = setTimeout(prewarm, ms);
}
async function prewarm() {
  if (!viewReady || sim || $('menu').hidden) return;
  try { await viewReady; } catch { return; }
  // 화질 «낮음»(휴대폰 기본)은 하지 않음: 휴대폰(CPU 4배 느림)에서 메뉴가 0.1초 넘게 멈칫하는 프레임이 8~11번 생겨서 (6회차 실측)
  //  (9회차: 그리지 않고 타일 파일만 미리 받아 보기도 했으나 «주변 지형» 대기가 줄지 않음 — 네트워크가 아니라 단계별 처리가 병목 → 되돌림)
  if (!view.opts || view.opts.quality === 'low') return;
  const sv = startView();
  if (!sv || !view.viewer || sim || $('menu').hidden) return;
  const gen = ++warmGen;
  const tgt = Cesium.Cartesian3.fromRadians(sv.lon, sv.lat, sv.h + sv.L * 0.06);
  view.camera.lookAt(tgt, new Cesium.HeadingPitchRange(sv.crs, -9 * DEG, sv.L * 1.55));
  view.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
  const g = view.scene.globe;
  g.maximumScreenSpaceError = view.Q.sse * 2;          // 비행 시작 대기와 같은 세밀도로 받음
  if (view.tiles) view.tiles.maximumScreenSpaceError = view.Q.bldSse * 2;
  view.setRenderMode('live');
  const t0 = performance.now(); let ok = 0;
  while (performance.now() - t0 < 10000) {
    await new Promise((r) => setTimeout(r, 150));
    if (gen !== warmGen || sim || $('menu').hidden) return;   // 비행 시작·다시 예약되면 그쪽이 맡음
    ok = g.tilesLoaded && (!view.tiles || view.tiles.tilesLoaded) && performance.now() - t0 > 300 ? ok + 1 : 0;
    if (ok >= 3) break;
  }
  if (gen !== warmGen || sim || $('menu').hidden) return;
  view.setRenderMode('off');
  g.maximumScreenSpaceError = view.Q.sse;
  if (view.tiles) view.tiles.maximumScreenSpaceError = view.Q.bldSse;
  window.__warmMs = Math.round(performance.now() - t0);
}
// 브라우저는 사용자 조작 뒤에만 소리를 허용 → 첫 클릭·키 입력 때 소리 시작
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { audio.start(); updMusic(); }, { once: true });
// 디버그용 접근 (콘솔)
window.__sky = {
  get view() { return view; }, get sim() { return sim; }, get runways() { return runways; },
  get career() { return career; }, get radio() { return radio; }, get scenario() { return scenario; }, get landing() { return landing; }, get activeMission() { return activeMission; }, get tko() { return tko; }, get autoGate() { return autoGate; }, get audio() { return audio; },
  // 검증용: 임무를 바로 시작 (잠긴 장은 시작하지 않음) · 날짜를 넣어 오늘의 운항 만들기
  startMission(id) { const m = findMission(id); if (!m || (!m.daily && !chapterOpen(career, m.ch))) return false; activeMission = m; state.missionId = m.id; startFlight(); return true; },
  daily(dateStr) { return dailyMission(dateStr); },
  // 테스트용: 시뮬레이션을 sec초 진행 (화면이 느리게 갱신되는 환경에서 검증할 때)
  advance(sec) {
    const h = 1 / 120;
    for (let i = 0; i < sec / h; i++) { sim.step(h); t += h; trackAuto(); handleEvents(sim.drainEvents()); callouts(sim.fm); }
    return { phase: sim.fms.phase, alt: Math.round(sim.fm.d.hMsl / FT), cas: Math.round(sim.fm.d.cas / KT), ra: Math.round(sim.fm.d.ra / FT), lat: sim.ap.lat, vert: sim.ap.vert };
  },
  // 자유 카메라: 항공기 기준 거리·방위·높이 → 바라볼 방향·피치
  look(dist, brg, h, hdg, pitch) {
    window.__freeCam = true;
    const d = sim.fm.d, R = 6371000, b = brg * DEG;
    const lat = d.lat + dist * Math.cos(b) / R, lon = d.lon + dist * Math.sin(b) / (R * Math.cos(d.lat));
    view.camera.setView({ destination: Cesium.Cartesian3.fromRadians(lon, lat, sim.fm.groundH + h), orientation: { heading: hdg * DEG, pitch: pitch * DEG, roll: 0 } });
  },
};
