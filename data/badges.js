// 업적 배지 12개 — test({ l: 이번 착륙(없으면 null), s: 비행 조건, f: 누적 기록, all3: 전 임무 별 3개 }) → 조건 충족 여부
//  l = { auto, fpm, cross, stars, wrong } · s = { mode, wind, sky, night } · f = { acs:[], apts:[], three, route, tng, tail }
//  «실력» 배지(버터·중심선·옆바람·별 3개)는 자동착륙으로는 받을 수 없음
export const BADGES = [
  { id: 'butter', name: '버터 착륙', desc: '침하율 120 ft/min 이하로 손수 접지', ico: 'feather', test: ({ l }) => !!l && !l.auto && l.fpm <= 120 },
  { id: 'center', name: '중심선 장인', desc: '중심선 1.5 m 안에 손수 접지', ico: 'target', test: ({ l }) => !!l && !l.auto && Math.abs(l.cross) <= 1.5 },
  { id: 'xwind', name: '옆바람 사냥꾼', desc: '옆바람·강한 옆바람에서 손수 별 2개 이상', ico: 'wind', test: ({ l, s }) => !!l && !l.auto && (s.wind === 'cross' || s.wind === 'strong') && l.stars >= 2 },
  { id: 'night', name: '야간 비행사', desc: '밤에 착륙', ico: 'moon', test: ({ l, s }) => !!l && s.night },
  { id: 'rain', name: '빗속 착륙', desc: '비 오는 날 착륙', ico: 'rain', test: ({ l, s }) => !!l && s.sky === 'rain' },
  { id: 'fleet', name: '네 기종', desc: '네 기종 모두로 착륙', ico: 'plane', test: ({ f }) => f.acs.length >= 4 },
  { id: 'ports', name: '네 공항', desc: '네 공항 모두에 착륙', ico: 'pin', test: ({ f }) => f.apts.length >= 4 },
  { id: 'route', name: '첫 노선 완주', desc: '노선 비행을 이륙부터 착륙까지', ico: 'route', test: ({ f }) => f.route >= 1 },
  { id: 'three10', name: '별 셋 열 번', desc: '손수 별 3개 착륙 10번', ico: 'stars', test: ({ f }) => f.three >= 10 },
  { id: 'tng', name: '터치 앤 고', desc: '접지한 뒤 멈추지 않고 다시 이륙', ico: 'loop', test: ({ f }) => f.tng >= 1 },
  { id: 'tail', name: '꼬리 조심', desc: 'A380 을 꼬리 긁힘 없이 이륙', ico: 'takeoff', test: ({ f }) => f.tail >= 1 },
  { id: 'all3', name: '수석 졸업', desc: '모든 임무 별 3개', ico: 'crown', test: ({ all3 }) => !!all3 },
];

// 배지 그림 (24 격자, 직접 그림)
export const BADGE_ICO = {
  feather: 'M19.5 3.5c-6 0-11 3.6-12.6 9.2L4 19.6l1.4 1.4 3.2-3.2h3.9c3.2-1.2 5.6-3.7 6.6-6.9h-4l5-2.5c.3-1.5.3-3.2-.6-4.9z',
  target: 'M12 2a10 10 0 100 20 10 10 0 000-20zm0 3.2a6.8 6.8 0 110 13.6 6.8 6.8 0 010-13.6zm0 3.3a3.5 3.5 0 100 7 3.5 3.5 0 000-7z',
  wind: 'M3 7.5h9.5a2.5 2.5 0 10-2.5-2.5h1.8a.7.7 0 11.7.7H3zM3 11h14.8a3.2 3.2 0 11-3.2 3.2h1.8a1.4 1.4 0 101.4-1.4H3zM3 16h6.5a2.4 2.4 0 11-2.4 2.4h1.7a.7.7 0 10.7-.7H3z',
  moon: 'M20 14.6A8.6 8.6 0 019.4 4a8.6 8.6 0 1010.6 10.6z',
  rain: 'M6.5 14a4.5 4.5 0 01-.6-8.96A6 6 0 0117.6 4.6 4.7 4.7 0 0117.5 14zM7.6 16h2.2l-1.6 5H6zM12 16h2.2l-1.6 5h-2.2zM16.4 16h2.2L17 21h-2.2z',
  plane: 'M21 15.5v-2l-7.5-4.7V4a1.5 1.5 0 00-3 0v4.8L3 13.5v2l7.5-2.3v4.6L8.5 19.3V21l3.5-1 3.5 1v-1.7l-2-1.5v-4.6z',
  pin: 'M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7zm0 4.4a2.6 2.6 0 110 5.2 2.6 2.6 0 010-5.2z',
  route: 'M5 17a2 2 0 110 4 2 2 0 010-4zm14-14a2 2 0 110 4 2 2 0 010-4zM6 18.2C9 12 15 12 18 5.8l1.4.8C16.4 13 10.6 13.4 7.4 19z',
  stars: 'M12 2.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L4.8 7.8l5-.7zM5 17.5l.9 1.8 2 .3-1.5 1.4.4 2L5 22l-1.8 1 .4-2L2 19.6l2.1-.3zM19 17.5l.9 1.8 2.1.3-1.6 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z',
  loop: 'M12 4a8 8 0 017.7 5.8l-2 .5A6 6 0 106 12H9l-4 4.5L1 12h3a8 8 0 018-8zm6 10h4l-4 4.5-1.3-1.5z',
  takeoff: 'M2.5 19h19v2h-19zM22 9.5c-.3-1-1.4-1.6-2.4-1.3L14.3 9.6 7.4 3.2l-1.9.5 4.2 7.2-5 1.3-2-1.5-1.5.4 1.8 3.2.8 1.3 1.6-.4 5.3-1.4 4.4-1.2 5.3-1.4c1-.3 1.6-1.3 1.3-2.4z',
  crown: 'M3 18.5h18v2.5H3zM3 7l4.5 4L12 4l4.5 7L21 7l-1.6 9.5H4.6z',
};
