// 무선 교신: 비행 중 #radio 칸에 초상 + 이름·호출부호 + 대사를 한 번에 하나씩 보여 줌
//  goals.js 와 같은 방식 — 0.15초 틱에서 조건만 확인하고, DOM 은 말이 바뀔 때만 씀 (매 프레임 쓰기 없음)
import { LINES, pick } from '../data/dialogue.js?v=202612110203';
import { CREW, setPortrait } from './crew.js?v=202612110203';
import { FT, KT, FPM, DEG } from './geo.js?v=202612110203';

const $ = (id) => document.getElementById(id);

export class Radio {
  constructor(audio) {
    this.audio = audio;
    this.q = []; this.cur = null; this.left = 0; this.gap = 0; this.outT = 0; this.t = 0;
    this.seen = new Set(); this.cool = {};
    this.vars = {}; this.airline = null;
    this.log = [];   // 검증용: 실제로 화면에 나온 말 [{ key, t }]
  }

  // 비행마다: 호출부호·관제 이름 같은 공통 변수
  setContext(vars, airline) { this.vars = vars || {}; this.airline = airline || null; }

  // 대사 표의 key 로 말하기. 같은 key 는 비행당 한 번(경고류는 20초 뒤 다시)
  say(key, vars = {}, opt = {}) {
    const L = LINES[key];
    if (!L) return false;
    if (L.warn) { if (this.cool[key] != null && this.t - this.cool[key] < 20) return false; this.cool[key] = this.t; }
    else if (this.seen.has(key) && !opt.repeat) return false;
    this.seen.add(key);
    this.push({ key, who: opt.who || L.who, mood: opt.mood || L.mood, text: pick(L, { ...this.vars, ...vars }), pri: opt.pri ?? L.pri ?? 1 });
    return true;
  }

  // 대기열(최대 3)에 넣기. 넘치면 우선순위가 가장 낮은(같으면 오래된) 말을 버림
  push(item) {
    item.pri = item.pri ?? 1; item.at = this.t;
    this.q.push(item);
    if (this.q.length > 3) {
      let k = 0;
      for (let i = 1; i < this.q.length; i++) if (this.q[i].pri < this.q[k].pri) k = i;
      this.q.splice(k, 1);
    }
    // 급한 말(경고·접지)은 지금 하던 말을 빨리 끝냄
    if (this.cur && item.pri >= 3 && item.pri > this.cur.pri) this.left = Math.min(this.left, 0.3);
  }

  tick(dt, paused) {
    if (paused) return;
    this.t += dt;
    const el = $('radio');
    if (this.outT > 0) { this.outT -= dt; if (this.outT <= 0 && !this.cur) el.hidden = true; }
    if (this.cur) {
      this.left -= dt;
      if (this.talk && this.left < 0.7) { this.talk = false; el.classList.remove('talking'); }
      if (this.left <= 0) { this.cur = null; el.classList.remove('talking'); el.classList.add('out'); this.outT = 0.24; this.gap = 0.4; this.audio.radioEnd && this.audio.radioEnd(); }
      return;
    }
    if (this.gap > 0) { this.gap -= dt; return; }
    // 너무 오래 기다린 말은 버림 (상황이 이미 지나감)
    while (this.q.length && this.t - this.q[0].at > 14 && this.q[0].pri < 3) this.q.shift();
    if (!this.q.length) return;
    // 우선순위 높은 것부터, 같으면 먼저 온 것
    let k = 0;
    for (let i = 1; i < this.q.length; i++) if (this.q[i].pri > this.q[k].pri) k = i;
    this.show(this.q.splice(k, 1)[0]);
  }

  show(item) {
    const el = $('radio'), c = CREW[item.who] || CREW.han;
    this.cur = item; this.talk = true;
    this.left = Math.min(6, 1.8 + item.text.length * 0.07);
    setPortrait($('radio-pt'), item.who, item.mood, { airline: this.airline });
    $('radio-name').textContent = c.name;
    $('radio-role').textContent = item.who === 'maru' && this.vars.twr ? this.vars.twr : c.role;
    $('radio-text').textContent = item.text;
    $('radio-live').textContent = `${c.name}: ${item.text}`;
    el.style.setProperty('--tint', c.tint);
    el.hidden = false;
    el.className = '';
    void el.offsetWidth;   // 등장 움직임 다시 시작
    el.className = 'in talking';
    this.outT = 0;
    this.audio.radio && this.audio.radio();
    this.audio.voice && this.audio.voice(item.text);   // 녹음된 대사가 있으면 목소리도
    this.log.push({ key: item.key || '', t: +this.t.toFixed(1), who: item.who });
  }

  clear() {
    this.q = []; this.cur = null; this.left = 0; this.gap = 0; this.outT = 0; this.t = 0;
    this.seen.clear(); this.cool = {}; this.log = [];
    this.audio.voiceStop && this.audio.voiceStop();
    const el = $('radio');
    if (el) { el.hidden = true; el.className = ''; }
  }
}

// 비행 상황 대본: 조건이 처음 참이 될 때 한 번 말함 (rep = 경고류, 계속 확인 — 다시 말하기 간격은 Radio 가 관리)
export function makeRadioScript(scn) {
  const fin = scn.start === 'final';
  const S = [];
  const add = (key, when, rep) => S.push({ key, when, rep: !!rep, done: false });
  if (fin) {
    add('cabin_final', (s, c) => c.t > 5);
  } else {
    // 객실 준비 보고는 출발 전에만 (이미 이륙 활주를 시작했으면 건너뜀 — «80노트» 같은 급한 말이 밀리지 않게)
    add('cabin_ready', (s, c) => c.t > 4 && s.fm.onGround && s.fm.d.gs < 8 * KT && s.fm.lever < 0.5);
    add('thr_set', (s) => s.fm.onGround && s.fm.lever > 0.9);
    add('kt80', (s) => s.fm.onGround && s.fm.d.cas > 80 * KT && s.fm.lever > 0.5);
    add('positive', (s) => !s.fm.onGround && s.fm.d.ra > 30 * FT && s.fm.d.vs > 0.5);
    add('gear_up', (s) => !s.fm.onGround && !s.fm.gearDown && s.fm.gearPos < 0.1);
    add('pass1500', (s) => !s.fm.onGround && s.fm.d.ra > 1500 * FT);
    add('pass10000', (s) => s.fm.d.hMsl > 10000 * FT && s.fm.d.vs > 0);
    if (scn.dest) {
      add('cruise', (s, c) => c.cruised);
      add('cruise_cabin', (s, c) => c.cruised && c.t - c.cruiseT > 45 && s.fm.d.hMsl > (scn.cruiseFt - 1500) * FT);
      add('descent', (s, c) => c.cruised && s.fm.d.vs < -500 * FPM && s.fm.d.hMsl < (scn.cruiseFt - 1500) * FT);
      add('approach', (s, c) => c.hi && s.ap.lat === 'LOC' && s.fm.d.ra < 8000 * FT);
    }
  }
  add('ft1000', (s, c) => (fin || c.hi) && !s.fm.onGround && s.fm.d.ra < 1000 * FT && s.fm.d.vs < -0.5);
  // 경고
  add('gear_warn', (s, c) => (fin || c.hi) && !s.fm.onGround && s.fm.d.ra < 1500 * FT && s.fm.d.vs < -1.5 && !s.fm.gearDown && s.fm.d.cas < 220 * KT, true);
  add('flap_warn', (s, c) => (fin || c.hi) && !s.fm.onGround && s.fm.d.ra < 800 * FT && s.fm.d.vs < -1 && s.fm.gearDown && s.fm.flapIdx < s.fm.ac.ldgFlap - 1, true);
  add('sink_warn', (s) => !s.fm.onGround && s.fm.d.ra < 1500 * FT && -s.fm.d.vs / FPM > 1400, true);
  add('bank_warn', (s) => !s.fm.onGround && Math.abs(s.fm.d.phi) > 35 * DEG, true);
  add('stopped', (s, c) => c.landed && s.fm.onGround && s.fm.d.gs < 60 * KT);
  return S;
}

// 0.15초 틱마다: ctx = { t(초), landed, hi, cruised, … } — 지나온 상황을 기억해 두는 칸
export function stepRadio(script, sim, ctx, radio) {
  const fm = sim.fm;
  if (fm.crashed) return;
  if (!ctx.hi && !fm.onGround && fm.d.ra > 1500 * FT) ctx.hi = true;
  if (!ctx.cruised && ctx.cruiseFt && fm.d.hMsl > (ctx.cruiseFt - 400) * FT) { ctx.cruised = true; ctx.cruiseT = ctx.t; }
  for (const it of script) {
    if (it.done) continue;
    if (!it.when(sim, ctx)) continue;
    radio.say(it.key);
    if (!it.rep) it.done = true;
  }
}
