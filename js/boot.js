// 시작: 3D 지구 엔진(Cesium)이 불러와졌는지 먼저 확인하고, 실패하면 안내 화면을 띄운다.
// (엔진이 없으면 게임 모듈이 시작 단계에서 멈춰 메뉴 버튼조차 동작하지 않으므로 여기서 막는다)
const $ = (id) => document.getElementById(id);

export function showFatal(title, detail, { retry = true } = {}) {
  $('boot').hidden = true;
  $('menu').hidden = true;
  $('loading').hidden = true;
  $('err-title').textContent = title;
  $('err-msg').textContent = detail;
  $('err-retry').hidden = !retry;
  $('err-menu').hidden = true;
  $('error').hidden = false;
  $('err-retry').focus();
}
window.__showFatal = showFatal;

$('err-retry').onclick = () => location.reload();

if (!window.Cesium) {
  showFatal('인터넷에 연결해 주세요',
    navigator.onLine === false
      ? '지금 오프라인 상태입니다. 하늘길은 위성사진과 지형을 인터넷에서 실시간으로 받아 오기 때문에 연결이 필요합니다. 연결한 뒤 [다시 시도]를 눌러 주세요.'
      : '3D 지구 화면 엔진을 불러오지 못했습니다. 인터넷 연결이나 회사·학교 방화벽을 확인한 뒤 [다시 시도]를 눌러 주세요.');
} else {
  import('./main.js?v=202612091700')
    .then(() => { $('boot').hidden = true; })
    .catch((e) => { console.error(e); showFatal('게임을 시작하지 못했습니다', '브라우저를 최신 버전으로 업데이트한 뒤 다시 시도해 주세요. (' + (e && e.message ? e.message : e) + ')'); });
}
window.addEventListener('online', () => { if (!$('error').hidden && !window.Cesium) location.reload(); });
