// 확장 아이콘을 클릭하면 사이드패널이 열리도록 설정합니다.
// (side panel은 popup과 달리 포커스를 잃어도 닫히지 않아 검색 대기 중에 잘림 없이 결과를 받을 수 있습니다.)
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error("sidePanel 설정 실패:", err));
});
