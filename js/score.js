// 착륙 평가 (100점)
import { DEG, KT } from './geo.js?v=202612110203';
import { rwyRel } from './nav.js?v=202612110203';

const band = (v, steps) => { for (const [lim, pts] of steps) if (v <= lim) return pts; return 0; };

export function scoreLanding(td, rwy, vref, tailStruck) {
  const r = rwyRel(rwy, td.lat, td.lon);
  const fpm = td.fpm;
  const items = [];
  const sink = band(fpm, [[120, 40], [240, 36], [360, 30], [480, 22], [600, 14], [800, 6]]);
  items.push(['침하율', `${Math.round(fpm)} ft/min`, sink, 40]);
  const along = r.along;
  const pos = along >= 250 && along <= 650 ? 20 : along >= 150 && along <= 900 ? 14 : along >= 0 && along <= 1200 ? 7 : 0;
  items.push(['접지 위치 (시단 후)', `${Math.round(along)} m`, pos, 20]);
  const cl = band(Math.abs(r.cross), [[1.5, 20], [4, 16], [8, 10], [15, 4]]);
  items.push(['중심선 이탈', `${Math.abs(r.cross).toFixed(1)} m`, cl, 20]);
  const dv = td.cas / KT - vref / KT;
  const spd = band(Math.abs(dv - 3), [[6, 10], [11, 7], [16, 4]]);
  items.push(['속도 (VREF 대비)', `${dv >= 0 ? '+' : ''}${Math.round(dv)} kt`, spd, 10]);
  const th = td.theta / DEG, ph = Math.abs(td.phi / DEG);
  let att = th >= 2 && th <= 7.5 && ph < 2 ? 10 : th >= 0 && th <= 9 && ph < 4 ? 6 : 2;
  if (tailStruck || td.noseFirst) att = 0;
  items.push(['자세 (피치/경사)', `${th.toFixed(1)}° / ${ph.toFixed(1)}°`, att, 10]);
  let total = items.reduce((a, b) => a + b[2], 0);
  const notes = [];
  if (tailStruck) { total = Math.max(0, total - 15); notes.push('꼬리 긁힘 (−15)'); }
  if (td.noseFirst) notes.push('앞바퀴 먼저 닿음');
  if (td.surface !== 'runway') notes.push('활주로 밖 접지');
  const grade = total >= 90 ? '완벽' : total >= 75 ? '훌륭함' : total >= 60 ? '좋음' : total >= 40 ? '보통' : '거친 착륙';
  return { total, grade, items, notes, along, cross: r.cross };
}

// 이륙 평가 (100점): 활주 중 중심선 이탈 40 · 기수 들기 속도(VR 대비) 30 · 꼬리 안 긁힘 15 · 뜬 뒤 1,500 ft 까지 걸린 시간 15
//  maxCross m, rotCas·vr m/s, t1500 초. 물리 값은 건드리지 않고 지나간 기록만 채점
export function scoreTakeoff({ maxCross, rotCas, vr, tailStruck, t1500 }) {
  const items = [];
  const cl = band(maxCross, [[3, 40], [6, 32], [10, 22], [15, 12], [22, 5]]);
  items.push(['중심선 이탈 (활주 중 최대)', `${maxCross.toFixed(1)} m`, cl, 40]);
  const dv = (rotCas - vr) / KT;
  const rot = band(Math.abs(dv - 3), [[5, 30], [10, 22], [15, 14], [25, 6]]);   // VR −2 ~ +8 kt 에서 기수가 들리기 시작하면 만점 (VR 전에 당기는 쪽이 더 나쁨)
  items.push(['기수 들기 (VR 대비)', `${dv >= 0 ? '+' : ''}${Math.round(dv)} kt`, rot, 30]);
  items.push(['꼬리 (긁힘 없음)', tailStruck ? '긁힘' : '깨끗함', tailStruck ? 0 : 15, 15]);
  const cb = band(t1500, [[40, 15], [55, 11], [75, 6]]);   // 자동이륙 실측 21~26초 (네 기종, 2026-12-10)
  items.push(['1,500 ft 까지 상승', `${Math.round(t1500)} 초`, cb, 15]);
  const total = items.reduce((a, b) => a + b[2], 0);
  const notes = [];
  if (tailStruck) notes.push('꼬리 긁힘 — 기수를 천천히 드세요');
  const grade = total >= 90 ? '완벽' : total >= 75 ? '훌륭함' : total >= 60 ? '좋음' : total >= 40 ? '보통' : '거친 이륙';
  return { total, grade, items, notes };
}
