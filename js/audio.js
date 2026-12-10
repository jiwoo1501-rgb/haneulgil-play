import { VOICE } from '../data/voice-map.js?v=202612110203';
// 소리: 엔진음(합성) · 바람 · 경고음 · 음성 콜아웃(브라우저 음성합성)
export class Audio {
  constructor() {
    this.on = true;
    this.ctx = null;
    this.lastSay = {};
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0.7; this.master.connect(ctx.destination);
    // 갈색 잡음 (엔진 저음·바람)
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; data[i] = last * 3.5; }
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    this.brown = buf;
    // 흰 잡음 (타이어 마찰·충돌음 등 짧은 효과음)
    const wb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const wd = wb.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.white = wb;
    // 엔진 저음
    this.rumbleF = ctx.createBiquadFilter(); this.rumbleF.type = 'lowpass'; this.rumbleF.frequency.value = 200;
    this.rumbleG = ctx.createGain(); this.rumbleG.gain.value = 0;
    noise().connect(this.rumbleF); this.rumbleF.connect(this.rumbleG); this.rumbleG.connect(this.master);
    // 팬 소리 (고음 윙)
    this.fan = ctx.createOscillator(); this.fan.type = 'sawtooth'; this.fan.frequency.value = 300;
    this.fanF = ctx.createBiquadFilter(); this.fanF.type = 'bandpass'; this.fanF.Q.value = 6; this.fanF.frequency.value = 600;
    this.fanG = ctx.createGain(); this.fanG.gain.value = 0;
    this.fan.connect(this.fanF); this.fanF.connect(this.fanG); this.fanG.connect(this.master); this.fan.start();
    this.whine = ctx.createOscillator(); this.whine.type = 'sine'; this.whine.frequency.value = 2400;
    this.whineG = ctx.createGain(); this.whineG.gain.value = 0;
    this.whine.connect(this.whineG); this.whineG.connect(this.master); this.whine.start();
    // 바람
    this.windF = ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 800; this.windF.Q.value = 0.5;
    this.windG = ctx.createGain(); this.windG.gain.value = 0;
    noise().connect(this.windF); this.windF.connect(this.windG); this.windG.connect(this.master);
    // 빗소리 (하늘 «비»): 흰 잡음을 높은 대역만 — 소리 파일 없이 합성
    this.rainF = ctx.createBiquadFilter(); this.rainF.type = 'highpass'; this.rainF.frequency.value = 2500;
    this.rainG = ctx.createGain(); this.rainG.gain.value = 0;
    { const s = ctx.createBufferSource(); s.buffer = wb; s.loop = true; s.start(); s.connect(this.rainF); }
    this.rainF.connect(this.rainG); this.rainG.connect(this.master);
    // 바퀴 굴림
    this.rollF = ctx.createBiquadFilter(); this.rollF.type = 'lowpass'; this.rollF.frequency.value = 120;
    this.rollG = ctx.createGain(); this.rollG.gain.value = 0;
    noise().connect(this.rollF); this.rollF.connect(this.rollG); this.rollG.connect(this.master);
  }

  setOn(on) { this.on = on; if (this.master) this.master.gain.value = on ? 0.7 : 0; if (!on && window.speechSynthesis) speechSynthesis.cancel(); }

  // 매 프레임
  update(fm, view, paused) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = paused ? 0 : 1;
    const n1 = Math.pow(Math.max(fm.spool, 0), 0.4);
    const inside = view === 'cockpit';
    const k = inside ? 0.45 : 1;
    const set = (p, v) => p.setTargetAtTime(v, t, 0.15);
    set(this.rumbleG.gain, s * k * (0.05 + 0.35 * fm.spool) * (inside ? 0.6 : 1));
    set(this.rumbleF.frequency, 120 + 380 * n1);
    set(this.fan.frequency, 120 + 520 * n1);
    set(this.fanF.frequency, 300 + 1500 * n1);
    set(this.fanG.gain, s * k * 0.05 * n1);
    set(this.whine.frequency, 1500 + 2600 * n1);
    set(this.whineG.gain, s * k * 0.006 * n1);
    const v = fm.d.V / 150;
    set(this.windG.gain, s * (inside ? 0.18 : 0.08) * Math.min(1.2, v * v));
    set(this.windF.frequency, 500 + 900 * Math.min(1.5, v));
    set(this.rollG.gain, s * (fm.onGround ? Math.min(0.4, fm.d.gs / 60) : 0));
    set(this.rainG.gain, s * (this.rainLevel || 0) * (inside ? 0.07 : 0.035));
  }

  tone(freqs, dur = 0.25, type = 'sine', vol = 0.25) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    freqs.forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * dur); g.gain.linearRampToValueAtTime(vol, t + i * dur + 0.02);
      g.gain.linearRampToValueAtTime(0, t + (i + 1) * dur);
      o.connect(g); g.connect(this.master); o.start(t + i * dur); o.stop(t + (i + 1) * dur + 0.05);
    });
  }

  // 짧은 잡음 효과: 필터 종류·주파수, 길이, 크기, (선택) 주파수 이동
  burst({ buf = 'white', type = 'lowpass', f = 800, q = 0.7, dur = 0.3, vol = 0.3, attack = 0.005, f2 = null, delay = 0 } = {}) {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = buf === 'white' ? this.white : this.brown; src.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  // 바퀴 올림/내림: 유압 모터 소리 + 마지막에 «덜컹»
  gear(down) {
    this.burst({ buf: 'brown', type: 'bandpass', f: 260, q: 1.2, dur: 1.6, vol: 0.22, attack: 0.25 });
    this.burst({ buf: 'brown', type: 'lowpass', f: 140, dur: 0.35, vol: down ? 0.55 : 0.4, delay: down ? 1.5 : 1.3 });
  }
  // 플랩: 짧은 모터 소리
  flaps() { this.tone([210], 0.9, 'sawtooth', 0.025); this.burst({ buf: 'brown', type: 'bandpass', f: 420, q: 2, dur: 0.9, vol: 0.08, attack: 0.1 }); }
  // 접지: 쿵 + 타이어 끽 (침하율에 비례)
  touchdown(fpm) {
    const k = Math.min(1.6, 0.45 + fpm / 500);
    this.burst({ buf: 'brown', type: 'lowpass', f: 160, dur: 0.45, vol: 0.5 * k });
    this.burst({ type: 'bandpass', f: 2600, q: 4, dur: 0.5, vol: 0.12 * k, f2: 1600, delay: 0.02 });
  }
  // 충돌
  crash() {
    this.burst({ buf: 'brown', type: 'lowpass', f: 400, dur: 2.6, vol: 0.9, f2: 60 });
    this.burst({ type: 'lowpass', f: 3000, dur: 1.4, vol: 0.35, f2: 300 });
  }
  // 화면 조작음
  ui(kind = 'tick') {
    if (kind === 'tick') this.tone([1800], 0.04, 'sine', 0.05);
    else if (kind === 'select') this.tone([880, 1320], 0.06, 'triangle', 0.07);
    else if (kind === 'start') this.tone([523, 784, 1047], 0.09, 'triangle', 0.09);
  }
  // 목표 달성 «딩동»
  goal() { this.tone([1175, 1568], 0.12, 'sine', 0.14); }
  // 결과 별 하나씩 (i: 0,1,2) · 최고 기록 팡파르
  star(i) { this.tone([660 * Math.pow(1.26, i), 990 * Math.pow(1.26, i)], 0.09, 'triangle', 0.13); }
  fanfare() { this.tone([523, 659, 784, 1047, 1319], 0.1, 'triangle', 0.12); }
  // 별 0개: 짧게 내려가는 두 음 · 결과 «도착» 도장 «쿵»
  sad() { this.tone([392, 311], 0.24, 'triangle', 0.1); }
  stamp() { this.burst({ buf: 'brown', type: 'lowpass', f: 180, dur: 0.22, vol: 0.5 }); }
  // 무선 교신: 말 시작 «칙»(잡음 + 짧은 삑) · 말 끝 «틱»
  // 녹음된 대사(기장·정비사): 있으면 틀고 true. 없으면 false — 화면 글자와 무선 «칙» 소리만
  voice(text) {
    const id = VOICE[text]; if (!id || !this.on || !this.ctx) return false;
    const V = this.vbuf || (this.vbuf = {});
    const go = (buf) => {
      try { this.vsrc && this.vsrc.stop(); } catch (e) {}
      const c = this.ctx, s = c.createBufferSource(); s.buffer = buf;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180;
      const g = c.createGain(); g.gain.value = 2.2; s.connect(hp).connect(g).connect(this.master); s.start(c.currentTime + 0.12); this.vsrc = s;
    };
    const b = V[id];
    if (b && b !== 1) { go(b); return true; }
    if (!b) {
      V[id] = 1;
      // 늦게 도착한 파일은 틀지 않음 (안정성 12-10): 받는 사이 메뉴로 나갔거나(voiceStop) 2.5초 넘게 걸렸으면 글자는 이미 지나감 — 다음을 위해 담아만 둠
      const gen = this._vgen || 0, t0 = performance.now();
      fetch(`data/voice/${id}.m4a`).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); })
        .then((a) => new Promise((ok, no) => this.ctx.decodeAudioData(a, ok, no)))
        .then((buf) => { V[id] = buf; if (gen === (this._vgen || 0) && performance.now() - t0 < 2500) go(buf); }).catch(() => { delete V[id]; });
    }
    return true;
  }
  // 하던 대사 끊기 — 메뉴로 나가거나 비행을 새로 시작할 때 (전에는 메뉴에서도 지난 비행의 대사가 끝까지 나옴)
  voiceStop() {
    this._vgen = (this._vgen || 0) + 1;
    try { this.vsrc && this.vsrc.stop(); } catch (e) { /* 이미 끝남 */ }
    this.vsrc = null;
  }
  radio() { this.burst({ type: 'bandpass', f: 1800, q: 1.5, dur: 0.09, vol: 0.1 }); this.tone([1250], 0.04, 'square', 0.03); }
  radioEnd() { this.burst({ type: 'bandpass', f: 2400, q: 2, dur: 0.035, vol: 0.05 }); }

  // ---------- 배경 음악 (직접 작곡·실시간 합성, 소리 파일 없음) ----------
  // 변형 표: menu = 80BPM 메뉴 곡 · cruise = 60BPM, 한 음 높게, 분산화음 절반, 음량 절반쯤(순항 중 자동조종일 때만)
  // 느린 화음 4개(Cmaj9 → Am9 → Fmaj7#11 → G6sus) 순환 + 부드러운 분산화음 + 메아리.
  // 0.5초마다 앞으로 1.2초 분량만 미리 예약 → 메뉴에서 CPU 거의 안 씀. 비행 시작하면 2초에 걸쳐 줄어들며 멈춤
  music(on, variant = 'menu') {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (!this.mus) {
      const bus = ctx.createGain(); bus.gain.value = 0;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; lp.Q.value = 0.3;
      const dl = ctx.createDelay(1); dl.delayTime.value = 0.42;
      const fb = ctx.createGain(); fb.gain.value = 0.38;
      const wet = ctx.createGain(); wet.gain.value = 0.35;
      bus.connect(lp); lp.connect(this.master); lp.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(this.master);
      this.mus = { bus, step: 0, next: 0, timer: null, want: false };
    }
    const M = this.mus;
    if (M.want === on && (!on || M.variant === variant)) return;
    M.want = on;
    if (on) M.variant = variant;
    const t = ctx.currentTime;
    M.bus.gain.cancelScheduledValues(t);
    M.bus.gain.setValueAtTime(M.bus.gain.value, t);
    if (on) {
      M.bus.gain.linearRampToValueAtTime(Audio.MUSIC[variant].vol, t + 2.5);
      if (!M.timer) { M.next = t + 0.1; M.timer = setInterval(() => this._musTick(), 500); this._musTick(); }
    } else {
      M.bus.gain.linearRampToValueAtTime(0, t + 2);
      clearTimeout(M.stopT);
      M.stopT = setTimeout(() => { if (!M.want && M.timer) { clearInterval(M.timer); M.timer = null; } }, 2300);
    }
  }
  _musTick() {
    const ctx = this.ctx, M = this.mus;
    if (ctx.state !== 'running') return;
    const V = Audio.MUSIC[M.variant] || Audio.MUSIC.menu;
    const BEAT = V.beat;                   // menu 0.75초(80 BPM) · cruise 1초(60 BPM)
    // 화음(반음, C4=0 기준)과 저음, 화음 하나에 8박
    const CH = [
      { bass: -24, pad: [0, 7, 11, 14], arp: [12, 14, 19, 23, 19, 14, 12, 7] },
      { bass: -27, pad: [-3, 4, 7, 11], arp: [9, 12, 16, 19, 16, 12, 11, 7] },
      { bass: -31, pad: [-7, 4, 9, 11], arp: [9, 11, 16, 18, 16, 11, 9, 4] },
      { bass: -29, pad: [-5, 2, 5, 9], arp: [7, 9, 14, 17, 14, 12, 9, 5] },
    ];
    const hz = (s) => 261.63 * Math.pow(2, (s + V.tr) / 12);
    while (M.next < ctx.currentTime + 1.2) {
      const t = Math.max(M.next, ctx.currentTime + 0.02), i = M.step % 32, ch = CH[(M.step / 8 | 0) % 4];
      if (i % 8 === 0) {
        this._mnote(hz(ch.bass), t, BEAT * 8, 'sine', 0.11, 1.2);
        for (const s of ch.pad) this._mnote(hz(s), t, BEAT * 8.2, 'triangle', 0.028, 2.2);
      }
      // 분산화음: 박마다 한 음, 두 바퀴째(16~31박)는 반박 엇갈려 한 음 더
      if (i % V.arpEvery === 0) this._mnote(hz(ch.arp[i % 8]), t, BEAT * 1.6, 'sine', 0.045, 0.01);
      if (V.echo && M.step % 32 >= 16 && i % 2 === 1) this._mnote(hz(ch.arp[(i + 3) % 8] + 12), t + BEAT / 2, BEAT, 'sine', 0.018, 0.01);
      M.step++; M.next += BEAT;
    }
  }
  _mnote(f, t, dur, type, vol, attack) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.mus.bus); o.start(t); o.stop(t + dur + 0.05);
  }

  static MUSIC = {
    menu: { beat: 0.75, vol: 0.9, tr: 0, arpEvery: 1, echo: true },
    cruise: { beat: 1.0, vol: 0.5, tr: 2, arpEvery: 2, echo: false },
  };

  apOff(family) {
    if (family === 'airbus') this.tone([1100, 1500, 1100, 1500, 1100, 1500], 0.12, 'triangle', 0.18);
    else this.tone([880, 660, 880, 660], 0.18, 'square', 0.1);
  }
  chime() { this.tone([1300], 0.4, 'sine', 0.2); }
  clacker() { this.tone([2200, 0, 2200, 0], 0.07, 'square', 0.08); }

  // 영어 음성 콜아웃 (실제 조종실 콜아웃이 영어)
  say(text, key = text, minGap = 2) {
    if (!this.on || !window.speechSynthesis) return;
    const now = performance.now() / 1000;
    if (this.lastSay[key] && now - this.lastSay[key] < minGap) return;
    this.lastSay[key] = now;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = 1.15; u.pitch = 0.9; u.volume = 0.9;
    const v = speechSynthesis.getVoices().find((x) => /en-US/.test(x.lang) && /Fred|Daniel|Alex|Samantha|Google US/.test(x.name));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
}
