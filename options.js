const HINTS = {
  gemini: 'Google AI Studio(aistudio.google.com) → "Get API key"에서 무료로 발급받을 수 있습니다. 개인/저용량 사용 기준으로 넉넉한 무료 한도를 제공하지만, 정확한 한도는 발급 화면에서 다시 확인하세요.',
  clova: "Naver Cloud Platform 콘솔 → CLOVA Studio → 앱 생성 후 API 키가 발급됩니다. 일부 기능은 사업자 인증이나 별도 신청이 필요할 수 있습니다.",
  openai: "platform.openai.com에서 발급. 신규 가입 시 소액의 체험 크레딧이 제공될 수 있으나 상시 무료 티어는 아닙니다.",
  anthropic: "console.anthropic.com에서 발급. 상시 무료 티어는 아닙니다.",
};

const providerInputs = document.querySelectorAll('input[name="provider"]');
const keyInput = document.getElementById("key");
const hintEl = document.getElementById("providerHint");
const statusEl = document.getElementById("status");

function currentProvider() {
  return Array.from(providerInputs).find((r) => r.checked)?.value || "gemini";
}

function updateHint() {
  hintEl.textContent = HINTS[currentProvider()] || "";
}

async function load() {
  const { provider = "gemini", apiKeys = {}, kakaoRestApiKey = "" } = await chrome.storage.local.get([
    "provider",
    "apiKeys",
    "kakaoRestApiKey",
  ]);
  providerInputs.forEach((r) => (r.checked = r.value === provider));
  keyInput.value = apiKeys[provider] || "";
  document.getElementById("kakaoRestApiKey").value = kakaoRestApiKey;
  updateHint();
}

providerInputs.forEach((r) =>
  r.addEventListener("change", async () => {
    const { apiKeys = {} } = await chrome.storage.local.get(["apiKeys"]);
    keyInput.value = apiKeys[currentProvider()] || "";
    updateHint();
  })
);

document.getElementById("save").addEventListener("click", async () => {
  const provider = currentProvider();
  const { apiKeys = {} } = await chrome.storage.local.get(["apiKeys"]);
  apiKeys[provider] = keyInput.value.trim();
  await chrome.storage.local.set({ provider, apiKeys });
  statusEl.textContent = "저장했습니다.";
  setTimeout(() => (statusEl.textContent = ""), 2000);
});

document.getElementById("saveKakaoKey").addEventListener("click", async () => {
  const kakaoRestApiKey = document.getElementById("kakaoRestApiKey").value.trim();
  await chrome.storage.local.set({ kakaoRestApiKey });
  const kakaoKeyStatus = document.getElementById("kakaoKeyStatus");
  kakaoKeyStatus.textContent = kakaoRestApiKey ? "카카오 키를 저장했습니다." : "카카오 키를 삭제했습니다.";
  setTimeout(() => (kakaoKeyStatus.textContent = ""), 2500);
});

load();
