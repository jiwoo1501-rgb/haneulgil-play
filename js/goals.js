// 비행 목표: 지금 할 일을 하나씩 보여 주고, 해내면 자동으로 체크 (튜토리얼 겸 진행 목표)
// 조건은 비행 상태만 보고 판단하므로 자동비행·자동조종으로 해도 같이 체크된다.
import { FT, KT } from './geo.js?v=202612110203';

const T = (key, touch) => ({ key, touch: touch || key });

function takeoffGoals() {
  return [
    { id: 'thr', ...T('추력 최대 — <kbd>Home</kbd> 또는 <kbd>+</kbd> 길게', '오른쪽 <b>추력</b> 막대를 끝까지 올리기'), done: (s) => s.fm.lever > 0.9 || (!s.fm.onGround) },
    { id: 'rot', ...T('<b>VR</b> 지나면 <kbd>↓</kbd>/<kbd>S</kbd> 로 천천히 기수 들기', '<b>VR</b> 지나면 조종간을 아래로 끌기'), done: (s) => !s.fm.onGround && s.fm.d.ra > 20 * FT },
    { id: 'gear', ...T('뜨고 나면 바퀴 올리기 — <kbd>G</kbd>', '<b>[바퀴]</b> 눌러 올리기'), done: (s) => !s.fm.gearDown && !s.fm.onGround },
    { id: 'climb', ...T('1,500 ft 까지 상승'), done: (s) => !s.fm.onGround && s.fm.d.ra > 1500 * FT },
  ];
}
function landingGoals() {
  return [
    { id: 'gs', ...T('활공각 따라 1,000 ft 까지 — 계기판 마름모를 가운데에'), done: (s) => !s.fm.onGround && s.fm.d.ra < 1000 * FT },
    { id: 'cfg', ...T('바퀴·플랩 착륙 위치 확인 — <kbd>G</kbd> <kbd>F</kbd>', '<b>[바퀴]</b>·<b>[플랩↓]</b> 확인'), done: (s) => s.fm.gearDown && s.fm.flapIdx >= s.fm.ac.ldgFlap && s.fm.d.ra < 900 * FT },
    { id: 'td', ...T('부드럽게 접지 — 침하율 300 ft/min 이하가 목표'), done: (s) => s.fm.onGround },
    { id: 'stop', ...T('역추력 <kbd>R</kbd> · 브레이크 <kbd>B</kbd> 로 멈추기', '<b>[역추력]</b>·<b>[브레이크]</b> 로 멈추기'), done: (s) => s.fm.onGround && s.fm.d.gs < 35 * KT },
  ];
}

export function makeGoals(scn) {
  if (scn.start === 'final') return { title: '착륙 연습', list: landingGoals() };
  const list = takeoffGoals();
  if (scn.dest) {
    const cr = scn.cruiseFt;
    list.push({ id: 'cruise', ...T(`순항 고도 ${cr.toLocaleString()} ft — 자동조종 <kbd>Z</kbd> 로 편하게`, `순항 고도 ${cr.toLocaleString()} ft`), done: (s) => s.fm.d.hMsl / FT > cr - 400 });
    list.push({ id: 'app', ...T(`${scn.dest.apt.name} 접근 — <kbd>L</kbd>(APP) 또는 자동비행`, `${scn.dest.apt.name} 접근 — [자동비행] 또는 AP 패널 APP`), done: (s) => s.ap.lat === 'LOC' || s.ap.vert === 'GS' || (s.fms.enabled && ['APPROACH', 'LANDING', 'ROLLOUT', 'DONE'].includes(s.fms.phase)) });
    for (const g of landingGoals().slice(2)) list.push(g);
    return { title: `${scn.dep.apt.name} → ${scn.dest.apt.name}`, list };
  }
  list.push({ id: 'free', ...T('자유 비행 — 가까운 공항 쪽으로 정렬해 <kbd>L</kbd> 로 착륙 접근', '자유 비행 — 공항 쪽으로 정렬해 AP 패널 APP'), done: (s) => s.ap.lat === 'LOC' || s.ap.vert === 'GS' });
  for (const g of landingGoals().slice(2)) list.push(g);
  return { title: '자유 비행', list };
}

// 매 프레임(0.15초마다) 호출: 새로 끝난 목표 id 목록을 돌려준다 (순서대로만 체크)
export function stepGoals(goals, sim) {
  const done = [];
  while (goals.i < goals.list.length && goals.list[goals.i].done(sim)) { done.push(goals.list[goals.i].id); goals.i++; }
  return done;
}
