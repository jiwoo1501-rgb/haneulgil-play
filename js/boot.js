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
  import('./main.js?v=202612110203')
    .then(() => { $('boot').hidden = true; try { sessionStorage.removeItem('skysim.bootRetry'); } catch { /* 저장 불가 */ } })
    .catch((e) => {
      console.error(e);
      // 게임 파일 하나를 받다가 연결이 끊긴 경우가 대부분 → 한 번은 조용히 새로고침해 다시 받는다
      let tried = '1';
      try { tried = sessionStorage.getItem('skysim.bootRetry'); sessionStorage.setItem('skysim.bootRetry', '1'); } catch { /* 저장 불가 */ }
      if (!tried && /fetch|import|network|load/i.test(String(e && e.message))) { location.reload(); return; }
      showFatal('게임을 시작하지 못했습니다', '게임 파일을 받지 못했습니다. 인터넷 연결을 확인하고 [다시 시도]를 눌러 주세요. 계속되면 브라우저를 최신 버전으로 업데이트해 주세요. (' + (e && e.message ? e.message : e) + ')');
    });
}
window.addEventListener('online', () => { if (!$('error').hidden && !window.Cesium) location.reload(); });
