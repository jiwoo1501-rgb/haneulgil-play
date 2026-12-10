// 승무원 초상: 그림 파일 없이 공통 뼈대 SVG 흉상을 코드로 조립 (전부 이 게임용 오리지널 가상 인물)
//  겹 순서(모두 같음): 배경 → 뒤 머리 → 어깨·제복 → 목 → 귀·머리 → 머리카락 → 소품 → 눈썹·눈·입
//  캐릭터마다 다른 것은 아래 CREW 데이터(색·머리·소품)뿐 — 머리 크기·눈 위치는 모두 같아 한 세트로 보임
//  tint = 어두운 유리 판 위에서 쓰는 캐릭터 색(말풍선 왼쪽 띠·이름 글자) — color 가 남색처럼 어두운 인물은 포인트색
//  표정 4종(neutral·happy·worry·surprise)은 눈썹·눈·입 좌표만 다름. 입은 m0(다문)·m1(벌린) 둘 다 넣고 CSS(.talking)로 번갈아 보여 줌
const INK = '#1b2330';
const AIRLINE = { HG: '#2ec4b6', NE: '#e0664b' };

export const CREW = {
  han: { id: 'han', tint: '#f4c95d', name: '한바람', role: '기장 · 교관', color: '#1d3557', accent: '#f4c95d', skin: '#e3b088', hair: '#cfd6de', brow: '#8b96a3', lip: '#9a4a3c', uniform: 'pilot', stripes: 4, props: ['cap', 'wrinkle', 'moustache'] },
  yoon: { id: 'yoon', tint: '#2ec4b6', name: '윤새별', role: '부기장', color: '#2ec4b6', accent: '#8fd3ff', skin: '#f3cba8', hair: '#4a2f22', brow: '#3a241a', lip: '#c2564d', uniform: 'pilot', stripes: 3, props: ['ponytail', 'boom', 'cheek'] },
  maru: { id: 'maru', tint: '#ffb020', name: '서마루', role: '관제사', color: '#ffb020', accent: '#3dff8f', skin: '#d9a273', hair: '#1c1c22', brow: '#1c1c22', lip: '#8f4034', uniform: 'atc', props: ['curls', 'bigset', 'glasses'] },
  naru: { id: 'naru', tint: '#ff8a6b', name: '강나루', role: '객실 사무장', color: '#e0664b', accent: '#7a2e5c', skin: '#f1c6a2', hair: '#2b1d1a', brow: '#2b1d1a', lip: '#c2403c', uniform: 'cabin', props: ['bun', 'earring', 'cheek', 'lash'] },
  dan: { id: 'dan', tint: '#ff8a3d', name: '표단단', role: '정비사', color: '#ff8a3d', accent: '#5b6b7c', skin: '#cf9668', hair: '#2b2420', brow: '#2b2420', lip: '#7d3a2e', uniform: 'mech', props: ['crop', 'stubble', 'muffs'] },
  kami: { id: 'kami', tint: '#8fd3ff', name: '까미', role: '하늘길 마스코트', color: '#8fd3ff', accent: '#2ec4b6', bird: true },
};

// ---------- 표정: 눈썹·눈·입 (좌표만 다름) ----------
function face(c, mood) {
  const bw = `fill="none" stroke="${c.brow}" stroke-width="${c.id === 'dan' || c.id === 'han' ? 2.6 : 2}" stroke-linecap="round"`;
  const ln = `fill="none" stroke="${INK}" stroke-width="2.3" stroke-linecap="round"`;
  const lip = `fill="none" stroke="${c.lip}" stroke-width="2.1" stroke-linecap="round"`;
  const dark = '#6d2226';
  let brows, eyes, m0, m1;
  const dot = (rx, ry, cy) => [40, 56].map((x) => `<ellipse cx="${x}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${INK}"/><circle cx="${x + 0.9}" cy="${cy - 1.2}" r="0.9" fill="#fff"/>`).join('');
  if (mood === 'happy') {
    brows = `<path ${bw} d="M35.6 37.4Q40 34.8 44.2 37M51.8 37Q56 34.8 60.4 37.4"/>`;
    eyes = `<path ${ln} d="M36.6 46.2Q40 41.8 43.4 46.2M52.6 46.2Q56 41.8 59.4 46.2"/>`;
    m0 = `<path ${lip} d="M42 55.8Q48 61.6 54 55.8"/>`;
    m1 = `<path fill="${dark}" d="M41.8 55.2Q48 65 54.2 55.2Z"/><path fill="#fff" d="M43.4 55.6h9.2Q48 58.4 43.4 55.6Z"/>`;
  } else if (mood === 'worry') {
    brows = `<path ${bw} d="M35.8 39.8L43.8 36.9M52.2 36.9L60.2 39.8"/>`;
    eyes = dot(2.2, 2.7, 45.6);
    m0 = `<path ${lip} d="M44.4 58.8Q48 56.4 51.6 58.8"/>`;
    m1 = `<ellipse cx="48" cy="58" rx="2.7" ry="2.1" fill="${dark}"/>`;
  } else if (mood === 'surprise') {
    brows = `<path ${bw} d="M35.8 35.4Q40 32.6 44 35M52 35Q56 32.6 60.2 35.4"/>`;
    eyes = [40, 56].map((x) => `<circle cx="${x}" cy="45" r="4.4" fill="#fff"/><circle cx="${x}" cy="45.2" r="2.2" fill="${INK}"/><circle cx="${x + 0.8}" cy="44.2" r="0.8" fill="#fff"/>`).join('');
    m0 = `<ellipse cx="48" cy="58.2" rx="2.5" ry="2.9" fill="${dark}"/>`;
    m1 = `<ellipse cx="48" cy="58.6" rx="3.3" ry="4.2" fill="${dark}"/>`;
  } else {
    brows = `<path ${bw} d="M36 38.6Q40 37 44 38.3M52 38.3Q56 37 60 38.6"/>`;
    eyes = dot(2.5, 3.1, 45);
    m0 = `<path ${lip} d="M43.6 57Q48 59.8 52.4 57"/>`;
    m1 = `<ellipse cx="48" cy="57.8" rx="3.3" ry="2.5" fill="${dark}"/>`;
  }
  return `${brows}${eyes}<g class="m0">${m0}</g><g class="m1">${m1}</g>`;
}

// ---------- 제복 ----------
function epaulette(x, rot, n) {
  let s = `<g transform="translate(${x} 78.5) rotate(${rot})"><rect x="-9.5" y="-4.2" width="19" height="8.4" rx="2" fill="#0a1424"/>`;
  const w = 2.1, gap = 1.7, tot = n * w + (n - 1) * gap;
  for (let i = 0; i < n; i++) s += `<rect x="${(-tot / 2 + i * (w + gap)).toFixed(2)}" y="-4.2" width="${w}" height="8.4" fill="#f4c95d"/>`;
  return s + '</g>';
}
const SHOULDER = 'M7 96C7 80 22 73.5 40 71.5L56 71.5C74 73.5 89 80 89 96Z';
function uniform(c, point) {
  if (c.uniform === 'pilot') {
    return `<path d="${SHOULDER}" fill="#14233b"/><path d="M52 71.5L62 73 58 96 48 96Z" fill="#000" opacity=".16"/>`
      + '<path d="M39.5 71L48 86 56.5 71Z" fill="#f4f7fb"/><path d="M39.5 70.5L48 80.5 43 85.5 36.5 72.5ZM56.5 70.5L48 80.5 53 85.5 59.5 72.5Z" fill="#dfe7f0"/>'
      + `<path d="M46.2 80.5h3.6l1.2 3-1 12.5h-4l-1-12.5Z" fill="${point}"/>`
      + epaulette(21, -16, c.stripes) + epaulette(75, 16, c.stripes);
  }
  if (c.uniform === 'atc') {
    return `<path d="${SHOULDER}" fill="#eef4fa"/><path d="M52 71.5L62 73 60 96 48 96Z" fill="#0b2540" opacity=".09"/>`
      + '<path d="M39.5 70.5L48 80.5 43 85.5 36.5 72.5ZM56.5 70.5L48 80.5 53 85.5 59.5 72.5Z" fill="#fff"/><path d="M47 80.5h2V96h-2Z" fill="#c9d6e3"/>'
      + `<path d="M38 73L33.5 96M58 73L62.5 96" fill="none" stroke="${c.accent}" stroke-width="2.4"/><rect x="56.5" y="86" width="12" height="10" rx="1.6" fill="#14233b"/><rect x="58.5" y="88.2" width="4" height="4.6" rx="1" fill="${c.accent}"/>`;
  }
  if (c.uniform === 'cabin') {
    return `<path d="${SHOULDER}" fill="${c.accent}"/><path d="M52 71.5L62 73 60 96 48 96Z" fill="#000" opacity=".14"/>`
      + '<path d="M40.5 71L48 82 55.5 71Z" fill="#f8efe9"/>'
      + `<path d="M37.2 67.4Q48 75.8 58.8 67.4L60 73Q48 81.5 36 73Z" fill="${point}"/><path d="M39.6 73.2L30 84.6 36.4 87.4 44.6 76.2Z" fill="${point}"/><path d="M39.6 73.2L33 86 36.4 87.4 44.6 76.2Z" fill="#000" opacity=".16"/><circle cx="40.8" cy="73.6" r="3" fill="${point}"/><circle cx="41.6" cy="72.8" r="1.1" fill="#fff" opacity=".35"/>`
      + '<path d="M62 85.2l5-1.6 5 1.6-5 1.6Z" fill="#f4c95d"/>';
  }
  // 정비사: 회색 작업복 + 형광 조끼(반사 띠)
  return `<path d="${SHOULDER}" fill="${c.accent}"/><path d="M40 71.5L48 82 56 71.5Z" fill="#3f4c5a"/>`
    + '<path d="M18 76.5L37 71.8 44.5 96H14ZM78 76.5L59 71.8 51.5 96H82Z" fill="#ffb020"/><path d="M78 76.5L59 71.8 51.5 96H66Z" fill="#000" opacity=".12"/>'
    + '<path d="M16.4 86h25.4l.9 3.6H15.6ZM79.6 86H54.2l-.9 3.6h27.1Z" fill="#e9eef3"/>';
}

// ---------- 머리카락·소품 ----------
function backHair(c) {
  if (c.props.includes('ponytail')) return `<path d="M61 27C76 27 82 43 77.4 58.5 75.4 65 69.6 63 70.8 56.4 72.2 48 70 40 61 36Z" fill="${c.hair}"/><path d="M70 32C76.4 38 78 48 75.4 58.6 78.6 48 77 37 70 32Z" fill="#000" opacity=".2"/><rect x="62" y="27.6" width="5" height="8" rx="2" transform="rotate(-28 64.5 31.6)" fill="${c.accent}"/>`;
  if (c.props.includes('bun')) return `<circle cx="48" cy="15.4" r="8.2" fill="${c.hair}"/><path d="M48 7.2a8.2 8.2 0 0 1 0 16.4 10 8.2 0 0 0 0-16.4Z" fill="#fff" opacity=".1"/><rect x="38" y="13.2" width="20" height="2.2" rx="1.1" fill="#f4c95d" transform="rotate(-18 48 14.3)"/>`;
  return '';
}
function hair(c) {
  const P = c.props, h = c.hair;
  let s = '';
  if (P.includes('cap')) {
    // 짧은 은회색 옆머리 + 기장 모자(흰 윗면·남색 띠·금테·검은 챙)
    s += `<path d="M28.9 45C27.6 38 28.6 33 31 30.4L34.6 31.4 34 39C31.8 40.4 30.4 42.4 30.2 46ZM67.1 45C68.4 38 67.4 33 65 30.4L61.4 31.4 62 39C64.2 40.4 65.6 42.4 65.8 46Z" fill="${h}"/>`
      + '<path d="M26 27.4C21.4 9.4 74.6 9.4 70 27.4Z" fill="#f4f7fb"/><path d="M48 13.9C62 13.9 71.4 18.4 70 27.4L58 27.4C60 20 56 15 48 13.9Z" fill="#0b2540" opacity=".1"/>'
      + '<path d="M26.6 26.6Q48 23.4 69.4 26.6L69.2 32Q48 28.8 26.8 32Z" fill="#0f1e36"/><path d="M26.7 30.3Q48 27.1 69.3 30.3L69.2 32Q48 28.8 26.8 32Z" fill="#f4c95d"/>'
      + '<path d="M48 16.4l2 3.2 5.4-.9-3.4 3.4 1 3.5-5-1.7-5 1.7 1-3.5-3.4-3.4 5.4.9Z" fill="#f4c95d"/>'
      + '<path d="M27 31.9Q48 28.7 69 31.9 72 36.6 64.6 36 48 32.9 31.4 36 24 36.6 27 31.9Z" fill="#0a1424"/>';
  }
  if (P.includes('ponytail')) s += `<path d="M28.7 45C26.4 27 37 20 48 20 59.6 20 69.6 27 67.3 45 66 38.4 63 33.4 57.6 31 51 34.6 41.4 35.4 34.2 32.2 31 35.6 29.6 39.8 28.7 45Z" fill="${h}"/><path d="M36 24.6C42 21.4 54 21.4 60 24.6 54 23.4 42 23.4 36 24.6Z" fill="#fff" opacity=".16"/>`;
  if (P.includes('curls')) s += [[30.4, 35.6, 5], [32, 29, 6], [38, 24.2, 6.6], [45.6, 21.8, 7], [53.6, 22.2, 6.9], [60.6, 25.4, 6.3], [65.2, 31, 5.6], [66.4, 37.2, 4.4], [42, 27.6, 5.6], [54.6, 27.8, 5.4]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${h}"/>`).join('')
    + '<circle cx="44" cy="20.4" r="2.2" fill="#fff" opacity=".12"/><circle cx="58" cy="23" r="1.8" fill="#fff" opacity=".12"/>';
  if (P.includes('bun')) s += `<path d="M28.7 44.4C26.6 27 37 20.4 48 20.4 59 20.4 69.4 27 67.3 44.4 65.4 36.6 60.4 30.4 50 29.2 41.4 29.6 32.6 33.6 28.7 44.4Z" fill="${h}"/><path d="M37 24.4C43 21.6 53 21.6 59 24.4 53 23.4 43 23.4 37 24.4Z" fill="#fff" opacity=".14"/>`;
  if (P.includes('crop')) s += `<path d="M28.8 43C26.6 26.4 37.6 20.2 48 20.2 58.4 20.2 69.4 26.4 67.2 43 65 35 60.6 30.6 48 30.2 35.4 30.6 31 35 28.8 43Z" fill="${h}"/>`;
  return s;
}
function props(c, pre) {
  const P = c.props;
  let s = '';
  if (pre) {
    // 얼굴 그림 앞, 눈·입보다 뒤에 깔리는 것
    if (P.includes('stubble')) s += `<path d="M30.2 49C30.6 61.4 39.6 66 48 66 56.4 66 65.4 61.4 65.8 49 63.4 55.4 59 53 48 53 37 53 32.6 55.4 30.2 49Z" fill="${c.hair}" opacity=".3"/>`;
    if (P.includes('cheek')) s += '<circle cx="35.6" cy="52.4" r="3.3" fill="#ff6f61" opacity=".24"/><circle cx="60.4" cy="52.4" r="3.3" fill="#ff6f61" opacity=".24"/>';
    if (P.includes('wrinkle')) s += '<path d="M33.4 47.6l-2.3 1.1M33.7 49.8l-2 1.6M62.6 47.6l2.3 1.1M62.3 49.8l2 1.6" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1.1" stroke-linecap="round"/>';
    if (P.includes('moustache')) s += `<path d="M41 54.2Q44.6 51.6 48 53.4 51.4 51.6 55 54.2 51.6 56.4 48 55.2 44.4 56.4 41 54.2Z" fill="${c.hair}"/>`;
    return s;
  }
  if (P.includes('earring')) s += '<circle cx="29.4" cy="52.6" r="1.7" fill="#f4c95d"/><circle cx="66.6" cy="52.6" r="1.7" fill="#f4c95d"/>';
  if (P.includes('lash')) s += `<path d="M36.6 43.4l-1.8-1.3M59.4 43.4l1.8-1.3" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"/>`;
  if (P.includes('glasses')) s += '<circle cx="40" cy="45" r="6" fill="#fff" fill-opacity=".16" stroke="#f4f7fb" stroke-width="1.7"/><circle cx="56" cy="45" r="6" fill="#fff" fill-opacity=".16" stroke="#f4f7fb" stroke-width="1.7"/><path d="M45.8 44.2Q48 42.8 50.2 44.2M34 44.4L30 43.2M62 44.4L66 43.2" fill="none" stroke="#f4f7fb" stroke-width="1.7" stroke-linecap="round"/>';
  if (P.includes('boom')) s += `<path d="M29.4 41C28.6 12.6 67.4 12.6 66.6 41" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><rect x="24.4" y="39" width="7.4" height="13" rx="3.4" fill="${INK}"/><rect x="26" y="42" width="2" height="7" rx="1" fill="${c.accent}"/><path d="M28 51Q28.6 61.4 39.6 61" fill="none" stroke="${INK}" stroke-width="1.9" stroke-linecap="round"/><ellipse cx="41" cy="61" rx="2.8" ry="1.9" fill="${INK}"/>`;
  if (P.includes('bigset')) s += `<path d="M26.6 42C23.6 5 72.4 5 69.4 42" fill="none" stroke="#2a3140" stroke-width="4.6" stroke-linecap="round"/><rect x="20.6" y="37" width="11" height="18" rx="5" fill="#2a3140"/><rect x="64.4" y="37" width="11" height="18" rx="5" fill="#2a3140"/><rect x="22.8" y="41" width="2.4" height="10" rx="1.2" fill="${c.accent}"/><rect x="70.8" y="41" width="2.4" height="10" rx="1.2" fill="${c.accent}"/><path d="M27 54Q28 63.6 39.4 63" fill="none" stroke="#2a3140" stroke-width="2" stroke-linecap="round"/><ellipse cx="41" cy="63" rx="3" ry="2" fill="#2a3140"/>`;
  if (P.includes('muffs')) s += '<path d="M26.6 42C23.6 6 72.4 6 69.4 42" fill="none" stroke="#3f4c5a" stroke-width="4.4" stroke-linecap="round"/><rect x="19.6" y="35.6" width="12.4" height="20.4" rx="5.6" fill="#ffb020"/><rect x="64" y="35.6" width="12.4" height="20.4" rx="5.6" fill="#ffb020"/><rect x="19.6" y="43.6" width="12.4" height="4.4" fill="#3f4c5a"/><rect x="64" y="43.6" width="12.4" height="4.4" fill="#3f4c5a"/>';
  return s;
}

// ---------- 까미 (까치 마스코트 — 사람 뼈대 대신 전용 그림, 표정 3종) ----------
function bird(c, mood) {
  const happy = mood === 'happy', big = mood === 'surprise' || mood === 'worry';
  const eyes = happy
    ? '<path d="M35.6 42.6Q40 37.4 44.4 42.6M51.6 42.6Q56 37.4 60.4 42.6" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>'
    : [40, 56].map((x) => `<circle cx="${x}" cy="41" r="${big ? 6.2 : 5.4}" fill="#fff"/><circle cx="${x + (big ? 0 : 0.6)}" cy="41.4" r="${big ? 2.4 : 2.9}" fill="${INK}"/><circle cx="${x + 1.5}" cy="40" r="1" fill="#fff"/>`).join('');
  const shut = '<path d="M43 47.4h10L48 54.6Z" fill="#f4c95d"/><path d="M48 47.4h5L48 54.6Z" fill="#000" opacity=".14"/>';
  const open = '<path d="M43 46.6h10L48 50.4Z" fill="#f4c95d"/><path d="M44.4 51.6h7.2L48 57Z" fill="#e0a93a"/>';
  return '<path d="M62 74C78 60 88 42 90 22 78 32 67 48 58 64Z" fill="#2ec4b6"/><path d="M68 70C80 58 87 42 90 22 84 40 76 54 64 66Z" fill="#000" opacity=".16"/>'
    + '<ellipse cx="48" cy="80" rx="27" ry="24" fill="#1d3557"/><ellipse cx="48" cy="85" rx="16.5" ry="18" fill="#f4f7fb"/>'
    + '<path d="M21.4 78C22 66 28 60 34 60 34 72 30 84 24 92Z" fill="#2ec4b6"/><path d="M74.6 78C74 66 68 60 62 60 62 72 66 84 72 92Z" fill="#2ec4b6"/>'
    + '<circle cx="48" cy="42" r="21" fill="#1d3557"/><path d="M48 21C60 21 69 30.4 69 42 69 53.6 60 63 48 63 57 58 61.6 50.6 61.6 42 61.6 33.4 57 26 48 21Z" fill="#000" opacity=".16"/>'
    + '<path d="M44 22.4Q46 15 51.6 13.4 50.4 18 52.6 21.6Z" fill="#1d3557"/>'
    + `<ellipse cx="34" cy="50" rx="3.4" ry="2.2" fill="#ff6f61" opacity=".5"/><ellipse cx="62" cy="50" rx="3.4" ry="2.2" fill="#ff6f61" opacity=".5"/>${eyes}`
    + `<g class="m0">${big ? open : shut}</g><g class="m1">${open}</g>`;
}

// 초상 SVG 문자열. opt.airline('HG'|'NE')이면 한바람·윤새별·강나루 제복 포인트를 그 항공사 색으로
export function portrait(id, mood = 'neutral', opt = {}) {
  const c = CREW[id] || CREW.han;
  const head = `<svg class="crew-svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false"><rect width="96" height="96" fill="${c.color}"/><circle cx="48" cy="14" r="52" fill="#fff" opacity=".13"/><circle cx="48" cy="6" r="34" fill="#fff" opacity=".1"/>`;
  if (c.bird) return head + bird(c, mood) + '</svg>';
  const point = AIRLINE[opt.airline] || (c.uniform === 'cabin' ? '#f4c95d' : c.uniform === 'pilot' ? (c.id === 'han' ? '#2ec4b6' : '#8fd3ff') : c.accent);
  return head
    + backHair(c)
    + uniform(c, point)
    + `<rect x="41.4" y="57" width="13.2" height="17" rx="5.6" fill="${c.skin}"/><path d="M41.4 61.6Q48 70.4 54.6 61.6L54.6 66.4Q48 73.6 41.4 66.4Z" fill="#000" opacity=".12"/>`
    + `<ellipse cx="29.6" cy="46.4" rx="3.2" ry="4.6" fill="${c.skin}"/><ellipse cx="66.4" cy="46.4" rx="3.2" ry="4.6" fill="${c.skin}"/>`
    + `<ellipse cx="48" cy="44" rx="19" ry="21" fill="${c.skin}"/><path d="M48 23C61.6 23 67 33.6 67 44 67 55.6 60.2 65 48 65 56.6 60.4 60.4 52.4 60.4 44 60.4 34.6 56.4 26.4 48 23Z" fill="#000" opacity=".07"/>`
    + '<ellipse cx="48.6" cy="51.2" rx="1.9" ry="1.2" fill="#000" opacity=".13"/>'
    + props(c, true)
    + hair(c)
    + props(c, false)
    + face(c, mood)
    + '</svg>';
}

// 칸에 초상을 넣기 (같은 그림이면 다시 쓰지 않음)
export function setPortrait(el, id, mood = 'neutral', opt = {}) {
  if (!el) return;
  const key = `${id}|${mood}|${opt.airline || ''}`;
  if (el.dataset.k === key) return;
  el.dataset.k = key;
  el.innerHTML = portrait(id, mood, opt);
  el.style.setProperty('--crew', (CREW[id] || CREW.han).color);   // 초상 칸 바탕색 (그림이 뜨기 전 빈 칸 색)
}
