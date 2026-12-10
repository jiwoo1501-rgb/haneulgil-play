// 커리어 도우미: 등급·장 해금·다음 임무·오늘의 운항(날짜 씨앗)·승객 만족도 — 화면을 건드리지 않는 계산만
import { RANKS, CHAPTERS, MISSIONS } from '../data/missions.js?v=202612110203';
import { AIRPORTS } from '../data/airports.js?v=202612110203';
import { AIRCRAFT, AIRCRAFT_ORDER } from '../data/aircraft.js?v=202612110203';

const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

// 저장값(skysim.career)을 안전한 꼴로 — 없거나 깨져 있어도 빈 경력으로 시작
export function normCareer(c) {
  const ok = c && typeof c === 'object';
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  return { v: 1, stars: obj(ok && c.stars), best: obj(ok && c.best), last: ok && typeof c.last === 'string' ? c.last : null, legacy: !!(ok && c.legacy) };
}
export const missionStars = (c, id) => clampN(Math.floor(+c.stars[id] || 0), 0, 3);
export const careerStars = (c) => MISSIONS.reduce((a, m) => a + missionStars(c, m.id), 0);
export const MAX_STARS = MISSIONS.length * 3;

export function rankOf(n) {
  let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (n >= RANKS[k].stars) i = k;
  const cur = RANKS[i], next = RANKS[i + 1] || null;
  return { i, name: cur.name, next, need: next ? next.stars - n : 0, pct: next ? clampN((n - cur.stars) / (next.stars - cur.stars), 0, 1) : 1 };
}
export const chapterOf = (id) => CHAPTERS.find((c) => c.id === id);
export const chapterOpen = (c, chId) => careerStars(c) >= (chapterOf(chId)?.need ?? 0);
// 다음 임무: 목록에서 바로 다음 것(같은 장 → 다음 장 첫 임무). 그 장이 아직 잠겨 있으면 null
export function nextMission(c, id) {
  const i = MISSIONS.findIndex((m) => m.id === id);
  const n = i >= 0 ? MISSIONS[i + 1] : null;
  return n && chapterOpen(c, n.ch) ? n : null;
}
export function firstOpenMission(c, id) {
  const m = MISSIONS.find((x) => x.id === id);
  if (m && chapterOpen(c, m.ch)) return m;
  return MISSIONS[0];
}

// 기종 해금 (자유 비행): 별 합계가 모이면 열림. 커리어가 생기기 전부터 하던 사용자(legacy)는 전부 열려 있음
//  임무는 잠금과 상관없이 임무 기체를 씀. 숫자는 플레이 검증 없는 값(추정)
export const AC_NEED = { 'ne-a359': 8, 'hg-a380': 20 };
export const acNeed = (c, acId) => (c.legacy ? 0 : Math.max(0, (AC_NEED[acId] || 0) - careerStars(c)));

// ---------- 오늘의 운항: 날짜 문자열을 씨앗으로 하루 한 편 ----------
export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dayBefore(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return today(new Date(y, m - 1, d - 1));
}
function seedOf(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const DAILY_BRIEF = {
  calm: '오늘의 운항일세. 바람은 없으니 점수를 노려 보게.',
  light: '오늘의 운항일세. 맞바람이 조금 있어 접근이 느긋할 걸세.',
  cross: '오늘의 운항은 옆바람이야. 게걸음으로 들어가 닿기 직전에 펴게.',
  strong: '오늘은 바람이 사납네. 무리다 싶으면 다시 올라가게.',
};
export function dailyMission(dateStr = today()) {
  const r = rng(seedOf('haneulgil-daily-' + dateStr));
  const pickOf = (arr) => arr[Math.floor(r() * arr.length)];
  const ac = AIRCRAFT[pickOf(AIRCRAFT_ORDER)];
  // 활주로 끝: A380 은 폭 60m 만
  const ends = [];
  for (const a of Object.values(AIRPORTS)) for (const rw of a.runways) if (ac.id !== 'hg-a380' || rw.width >= 60) for (const e of rw.ends) ends.push([a.icao, e.noFinal ? rw.ends.find((x) => x !== e).name : e.name]);   // 곧은 접근이 산에 막힌 끝(김해 18L·18R)은 같은 활주로 반대쪽 끝으로 (목록 길이는 그대로 — 다른 날의 편성은 안 바뀜)
  const [apt, rwy] = pickOf(ends);
  const time = pickOf(['8', '13', '13', '18.2', '21']);
  const sky = pickOf(['clear', 'few', 'few', 'many', 'rain']);
  const wind = pickOf(['calm', 'light', 'light', 'cross', 'cross', 'strong']);
  const nm = r() < 0.65 ? 5 : 10;
  const no = ac.code + '9' + String(Math.floor(r() * 90) + 10);
  return { id: 'd-' + dateStr.replace(/-/g, ''), daily: true, date: dateStr, ch: 'daily', no, title: '오늘의 운항', ac: ac.id, mode: 'landing', apt, rwy, nm, time, sky, wind, brief: DAILY_BRIEF[wind] };
}
export function findMission(id) {
  if (typeof id !== 'string') return null;
  if (id.startsWith('d-') && id.length === 10) return dailyMission(`${id.slice(2, 6)}-${id.slice(6, 8)}-${id.slice(8, 10)}`);
  return MISSIONS.find((m) => m.id === id) || null;
}

// 승객 만족도(%): 점수가 높을수록, 쿵 내릴수록 깎임
export const paxScore = (total, fpm) => clampN(Math.round(55 + total * 0.45 - Math.max(0, fpm - 360) * 0.05), 10, 100);
