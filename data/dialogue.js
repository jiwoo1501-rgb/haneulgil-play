// 무선 교신·결과 총평 대사 (전부 이 게임용으로 직접 씀)
//  LINES[key] = { who: 승무원 id, mood: 표정, v: [변형 문장…], pri: 우선순위(높을수록 먼저, 기본 1), warn: 경고류(20초 뒤 다시 말할 수 있음) }
//  문장 속 변수: {cs} 호출부호 · {rwy} 활주로 · {apt} 공항 · {twr} 관제 이름 · {wind} 바람 · {alt} 고도
export const LINES = {
  // ---- 시작 ----
  start_rwy: { who: 'maru', mood: 'neutral', pri: 2, v: [
    '{cs}, {twr}입니다. {rwy} 활주로 이륙 허가합니다. {wind}.',
    '{cs}, {rwy} 활주로 이륙을 허가합니다. {wind}. 좋은 비행 되십시오.',
    '{cs}, {wind}. {rwy} 활주로, 준비되면 이륙하십시오.' ] },
  start_final: { who: 'maru', mood: 'neutral', pri: 2, v: [
    '{cs}, {twr}입니다. {rwy} 활주로 착륙 허가합니다. {wind}.',
    '{cs}, {rwy} 활주로 착륙을 허가합니다. {wind}.',
    '{cs}, 레이더로 보고 있습니다. {rwy} 착륙 허가, {wind}.' ] },
  cabin_ready: { who: 'naru', mood: 'happy', pri: 2, v: [
    '객실 준비 끝났습니다. 승객 모두 자리에 앉으셨습니다.',
    '기장님, 객실 점검 마쳤습니다. 언제든 출발하셔도 됩니다.',
    '객실입니다. 안전띠 확인 끝났습니다.' ] },
  cabin_final: { who: 'naru', mood: 'neutral', v: [
    '객실 착륙 준비 끝났습니다.',
    '승객 모두 착석하셨습니다. 부드럽게 부탁드립니다, 기장님.' ] },
  // ---- 이륙 ----
  thr_set: { who: 'yoon', mood: 'neutral', pri: 2, v: ['추력 설정됐어요.', '이륙 추력 확인했어요.', '추력 설정. 계기 정상이에요.'] },
  kt80: { who: 'yoon', mood: 'neutral', pri: 2, v: ['80노트.', '80노트, 확인했어요.'] },
  positive: { who: 'yoon', mood: 'happy', pri: 2, v: ['상승 확인. 바퀴 올릴게요?', '떴어요! 상승률 좋아요. 바퀴 올려 주세요.', '상승 확인했어요. 바퀴 올림 준비.'] },
  gear_up: { who: 'yoon', mood: 'neutral', v: ['바퀴 올라갔어요.', '바퀴 올림 확인. 깔끔해요.'] },
  pass1500: { who: 'maru', mood: 'happy', v: [
    '{cs}, 출발 관제로 넘어가십시오. 좋은 비행 되십시오.',
    '{cs}, 레이더 확인. 계속 상승하십시오. 안녕히 가십시오.',
    '{cs}, 이륙 잘 봤습니다. 출발 관제와 교신하십시오.' ] },
  pass10000: { who: 'naru', mood: 'happy', v: [
    '1만 피트 지났습니다. 기내 서비스 시작하겠습니다.',
    '안전띠 표시등 끄셔도 되겠습니다. 음료부터 돌리겠습니다.' ] },
  // ---- 순항·강하 ----
  cruise: { who: 'han', mood: 'happy', v: [
    '순항 고도군. 여기서부턴 경치 구경이나 하게.',
    '좋아, 올라왔네. 자동조종에 맡기고 어깨 좀 풀게.',
    '이 높이에선 하늘 색이 다르지. 잘 올라왔네.' ] },
  cruise_cabin: { who: 'naru', mood: 'happy', v: [
    '순항 중입니다. 창가 승객들이 구름 사진을 찍고 계십니다.',
    '객실은 평온합니다. 커피 한 잔 올려 드릴까요, 기장님?',
    '기내식 서비스 마쳤습니다. 다들 편안해하십니다.' ] },
  descent: { who: 'yoon', mood: 'neutral', v: ['강하 시작했어요. 도착 공항 날씨 확인할게요.', '내려갑니다. 접근 절차 준비할게요.', '강하 시작. 속도 잘 보고 있을게요.'] },
  approach: { who: 'maru', mood: 'neutral', pri: 2, v: [
    '{cs}, {twr}입니다. {rwy} 활주로 착륙 허가합니다. {wind}.',
    '{cs}, 어서 오십시오. {rwy} 활주로 착륙을 허가합니다. {wind}.' ] },
  ft1000: { who: 'yoon', mood: 'neutral', pri: 2, v: ['1,000피트, 안정적이에요.', '1,000피트. 활주로 보여요, 그대로 가요.', '1,000피트 지났어요. 착륙 점검 끝.'] },
  // ---- 경고 ----
  gear_warn: { who: 'yoon', mood: 'worry', pri: 4, warn: true, v: ['기장님, 바퀴가 아직 올라가 있어요!', '바퀴요, 바퀴! 아직 안 내렸어요!'] },
  flap_warn: { who: 'yoon', mood: 'worry', pri: 3, warn: true, v: ['플랩이 착륙 위치가 아니에요.', '플랩 더 내려야 해요, 기장님.'] },
  sink_warn: { who: 'yoon', mood: 'surprise', pri: 4, warn: true, v: ['침하율이 커요, 당겨요!', '너무 빨리 내려가요! 기수 들어요!'] },
  bank_warn: { who: 'yoon', mood: 'surprise', pri: 4, warn: true, v: ['경사가 너무 커요!', '기울었어요, 날개 수평으로요!'] },
  // ---- 접지 ----
  td_butter: { who: 'naru', mood: 'happy', pri: 3, v: ['닿은 줄도 몰랐다고들 하십니다.', '객실에서 박수가 나왔습니다, 기장님.', '음료 잔 하나 안 흔들렸습니다. 최고예요.'] },
  td_ok: { who: 'naru', mood: 'happy', pri: 3, v: ['부드럽게 잘 내렸습니다. 객실 이상 없습니다.', '승객들 표정이 밝습니다. 수고하셨습니다.', '안정적인 착륙이었습니다. 객실 정상입니다.'] },
  td_firm: { who: 'naru', mood: 'worry', pri: 3, v: ['조금 쿵 했습니다만… 객실 이상 없습니다.', '승객 몇 분이 깜짝 놀라셨습니다. 다친 분은 없습니다.'] },
  td_hard: { who: 'naru', mood: 'surprise', pri: 3, v: ['…선반이 몇 개 열렸습니다, 기장님.', '객실이 한바탕 출렁였습니다! 확인하겠습니다.'] },
  stopped: { who: 'maru', mood: 'happy', pri: 2, v: [
    '{cs}, {apt}에 오신 것을 환영합니다. 다음 유도로에서 나가십시오.',
    '{cs}, 착륙 확인했습니다. 수고하셨습니다. 유도로로 나가십시오.',
    '{cs}, 잘 오셨습니다. 활주로를 비워 주십시오.' ] },
  // ---- 조작 ----
  ap_off: { who: 'yoon', mood: 'neutral', pri: 2, v: ['조종간 잡으셨어요. 자동조종 풀렸어요.', '수동 조종이에요. 계기 불러 드릴게요.'] },
  tailstrike: { who: 'yoon', mood: 'surprise', pri: 4, v: ['꼬리가 닿았어요! 기수를 너무 들었어요.', '꼬리 긁혔어요! 천천히 들어야 해요.'] },
  auto_on: { who: 'yoon', mood: 'happy', pri: 2, v: ['자동비행 켰어요. 구경하세요, 기장님.', '자동비행이에요. 시점 바꿔 가며 보세요.'] },
  touch_go: { who: 'yoon', mood: 'happy', v: ['터치 앤 고! 다시 올라가요.', '다시 떴어요. 한 바퀴 더 돌아요.'] },
};

// 결과 화면 교관 총평 ({weak} = 가장 아쉬운 채점 항목, {rank} = 새 등급)
export const DEBRIEF = {
  s90: { who: 'han', mood: 'happy', v: ['교과서에 실어도 되겠군.', '흠잡을 데가 없네. 이게 착륙이지.', '좋아. 오늘은 내가 커피를 사지.'] },
  s75: { who: 'han', mood: 'neutral', v: ['좋아. {weak}만 다듬게.', '잘했네. 다음엔 {weak}에 신경 쓰게.', '합격이야. {weak} 쪽이 조금 아쉽군.'] },
  s50: { who: 'han', mood: 'neutral', v: ['내리긴 내렸네. 한 번 더 가세.', '무사히 왔군. {weak}부터 고쳐 보게.', '나쁘지 않아. 다만 {weak}부터 다시 보세.'] },
  low: { who: 'han', mood: 'worry', v: ['비행기는 다시 쓸 수 있겠지… 다시.', '승객들이 내 얼굴을 보더군. {weak}부터 다시 하세.', '오늘 일은 정비사한테 비밀로 하지. 다시 가세.'] },
  auto: { who: 'han', mood: 'neutral', v: ['비행기가 잘했군. 다음엔 자네 손으로.', '구경 잘했나? 이제 자네 차례야.', '자동착륙도 공부는 되지. 계기가 어떻게 움직였는지 봐 두게.'] },
  wrongRwy: { who: 'han', mood: 'worry', v: ['거긴 우리 활주로가 아닌데. 임무 활주로를 다시 보게.', '내리긴 했는데… 다른 활주로군. 다시 가세.'] },
  rankUp: { who: 'han', mood: 'happy', v: ['축하하네. 오늘부터 {rank}일세.', '{rank}. 견장이 잘 어울리는군.'] },
  daily: { who: 'han', mood: 'happy', v: ['오늘 운항 끝. 내일도 보세.', '오늘 몫은 했군. 수고했네.'] },
  takeoff_auto: { who: 'han', mood: 'neutral', v: ['비행기가 알아서 떴군. 다음엔 자네 손으로 띄워 보게.', '잘 봤나? 기수를 드는 빠르기를 기억해 두게.'] },
  takeoff_good: { who: 'han', mood: 'happy', v: ['깔끔한 이륙이야. 승객들이 뜨는 줄도 몰랐겠어.', '좋아, 교본대로군.'] },
  takeoff_ok: { who: 'han', mood: 'neutral', v: ['떴으니 됐네. {weak}만 다듬게.', '무난했어. {weak}에 조금 더 신경 쓰게.'] },
  takeoff_low: { who: 'han', mood: 'worry', v: ['활주로가 넓어서 다행이었네. {weak}부터 다시.', '이륙은 서두르는 게 아니야. 다시 가세.'] },
  // 사고: 정비사 표단단 (원인별)
  crash_gear: { who: 'dan', mood: 'surprise', v: ['바퀴는 내리고 내려야지! 배 다 긁혔잖아.', '아이고, 바퀴! 바퀴를 안 내렸구먼.'] },
  crash_hard: { who: 'dan', mood: 'worry', v: ['다리가 주저앉았네. 접지 전에 살짝 들어 주라니까.', '이건 착륙이 아니라 낙하여. 다리부터 갈아야겠어.'] },
  crash_bank: { who: 'dan', mood: 'worry', v: ['날개 끝이 다 갈렸네. 닿을 땐 수평, 잊지 말어.', '엔진 덮개 긁힌 거 보이지? 날개는 수평으로.'] },
  crash_ground: { who: 'dan', mood: 'surprise', v: ['거긴 활주로가 아니여! 다친 사람 없으니 됐다.', '어디다 내린 거여… 일단 다친 데는 없지?'] },
  crash: { who: 'dan', mood: 'worry', v: ['다친 사람은 없구먼. 원인부터 보자고.', '고치는 건 내가 할 테니, 원인은 같이 보세.'] },
};

// 불러오기 화면 한마디
export const TIPS = [
  { who: 'yoon', text: '[자동비행](Y)을 켜면 이륙부터 착륙까지 비행기가 알아서 날아가요.' },
  { who: 'han', text: 'Shift 키를 누른 채 조종하면 더 섬세하게 움직이네.' },
  { who: 'yoon', text: '시간 배속(T)으로 순항 구간을 빨리 지나갈 수 있어요. 낮은 고도에서는 4배속까지만 돼요.' },
  { who: 'han', text: '착륙 직전 «Retard» 안내가 들리면 추력을 끝까지 줄이게.' },
  { who: 'maru', text: '계기판이 화면을 가리면 H 로 숨길 수 있습니다.' },
  { who: 'dan', text: '화면이 끊기면 설정에서 화질을 «낮음», 건물을 «끄기»로 바꿔 보라고.' },
  { who: 'han', text: '자동착륙으로는 임무 별을 하나까지만 받네. 별 셋은 자네 손으로.' },
  { who: 'naru', text: '침하율 120 ft/min 아래로 닿으면 객실에서 박수가 나온답니다.' },
  { who: 'kami', text: '(까미가 바람자루를 가리킵니다 — 바람이 불어오는 쪽으로 기수를 살짝 돌리세요.)' },
];

// 문장 고르기·변수 채우기
export function pick(entry, vars = {}) {
  const s = entry.v[Math.floor(Math.random() * entry.v.length)];
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : '')).replace(/\s+([.,])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}
