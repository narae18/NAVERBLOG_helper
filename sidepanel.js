const $ = (id) => document.getElementById(id);

const queryInput = $("query");
const regionInput = $("region");
const igInput = $("instagram");
const searchBtn = $("searchBtn");
const statusLine = $("statusLine");
const sourcesSection = $("sourcesSection");
const sourceList = $("sourceList");
const toggleSources = $("toggleSources");
const resultsSection = $("resultsSection");
const fieldsList = $("fieldsList");
const emptyHint = $("emptyHint");
const emojiToggle = $("emojiToggle");
const copyBtn = $("copyBtn");
const copyTableBtn = $("copyTableBtn");
const copyStatus = $("copyStatus");

let currentValues = {}; // key -> string
let currentSources = [];
let activeCategory = "restaurant";
let activeFields = self.INFO_CATEGORIES[activeCategory].fields;

function setCategory(category) {
  activeCategory = category;
  const config = self.INFO_CATEGORIES[category];
  activeFields = config.fields;
  document.querySelectorAll(".categoryTab").forEach((tab) => {
    const selected = tab.dataset.category === category;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
  $("queryLabel").textContent = `${config.queryLabel} *`;
  queryInput.placeholder = config.queryPlaceholder;
  $("instagram").parentElement.classList.toggle("hidden", category !== "restaurant");
  resultsSection.classList.add("hidden");
  sourcesSection.classList.add("hidden");
  currentValues = {};
  copyStatus.textContent = "";
}

document.querySelectorAll(".categoryTab").forEach((tab) => {
  tab.addEventListener("click", () => setCategory(tab.dataset.category));
});

$("openOptions").addEventListener("click", () => chrome.runtime.openOptionsPage());

toggleSources.addEventListener("click", () => {
  sourceList.classList.toggle("hidden");
  toggleSources.textContent = sourceList.classList.contains("hidden")
    ? "참고한 출처 보기"
    : "참고한 출처 숨기기";
});

async function restoreEmojiPref() {
  const { emojiPref = false } = await chrome.storage.local.get(["emojiPref"]);
  emojiToggle.checked = emojiPref;
}
emojiToggle.addEventListener("change", () => {
  chrome.storage.local.set({ emojiPref: emojiToggle.checked });
  renderFieldLabels();
});
restoreEmojiPref();

function renderSources(sources) {
  sourceList.innerHTML = "";
  sourceList.classList.add("hidden");
  toggleSources.textContent = "참고한 출처 보기";
  if (!sources.length) {
    sourcesSection.classList.add("hidden");
    return;
  }
  sourcesSection.classList.remove("hidden");
  sources.forEach((s) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = s.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = `${s.label}${s.blocked ? " (접근 제한됨)" : ""}`;
    li.appendChild(a);
    sourceList.appendChild(li);
  });
}

function renderFieldLabels() {
  const emoji = emojiToggle.checked;
  activeFields.forEach((f) => {
    const labelEl = fieldsList.querySelector(`label[data-key="${f.key}"]`);
    if (labelEl) labelEl.textContent = emoji ? `${f.emoji} ${f.label}` : f.label;
  });
}

function renderResults(values) {
  currentValues = values;
  fieldsList.innerHTML = "";
  const emoji = emojiToggle.checked;

  activeFields.forEach((f) => {
    const value = values[f.key] || self.NOT_FOUND;
    const notFound = value === self.NOT_FOUND;

    const row = document.createElement("div");
    row.className = "fieldRow" + (notFound ? " notfound" : "");

    const head = document.createElement("div");
    head.className = "rowHead";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !notFound;
    checkbox.dataset.key = f.key;

    const label = document.createElement("label");
    label.dataset.key = f.key;
    label.textContent = emoji ? `${f.emoji} ${f.label}` : f.label;

    head.appendChild(checkbox);
    head.appendChild(label);

    const textarea = document.createElement("textarea");
    textarea.dataset.key = f.key;
    textarea.value = value;
    textarea.addEventListener("input", () => {
      currentValues[f.key] = textarea.value;
    });

    row.appendChild(head);
    row.appendChild(textarea);
    fieldsList.appendChild(row);
  });

  resultsSection.classList.remove("hidden");
  emptyHint.classList.add("hidden");
}

$("selectAll").addEventListener("click", () => {
  fieldsList.querySelectorAll('input[type="checkbox"]').forEach((c) => (c.checked = true));
});
$("selectNone").addEventListener("click", () => {
  fieldsList.querySelectorAll('input[type="checkbox"]').forEach((c) => (c.checked = false));
});

async function copySelected(asTable = false) {
  const selectedKeys = new Set(
    Array.from(fieldsList.querySelectorAll('input[type="checkbox"]:checked')).map((c) => c.dataset.key)
  );
  const formatter = asTable ? self.formatSelectedTable : self.formatSelected;
  const text = formatter(activeFields, currentValues, selectedKeys, {
    emoji: emojiToggle.checked,
  });
  if (!text) {
    copyStatus.textContent = "선택된 항목이 없습니다.";
    return;
  }
  try {
    if (asTable && navigator.clipboard.write && window.ClipboardItem) {
      const html = self.formatSelectedTableHtml(activeFields, currentValues, selectedKeys, {
        emoji: emojiToggle.checked,
      });
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(text);
    }
    copyStatus.textContent = asTable
      ? "표 형식으로 복사했습니다. 붙여넣기 대상에 맞춰 표 또는 Markdown으로 붙습니다."
      : "클립보드에 복사했습니다. 블로그 글에 붙여넣으세요.";
  } catch (e) {
    copyStatus.textContent = "복사에 실패했습니다: " + e.message;
  }
  setTimeout(() => (copyStatus.textContent = ""), 3000);
}
copyBtn.addEventListener("click", () => copySelected(false));
copyTableBtn.addEventListener("click", () => copySelected(true));

searchBtn.addEventListener("click", async () => {
  const name = queryInput.value.trim();
  if (!name) {
    statusLine.textContent = "업체명을 입력해주세요.";
    return;
  }
  const region = regionInput.value.trim();
  const query = region ? `${region} ${name}` : name;
  const categoryForRun = activeCategory;
  const igHandle = activeCategory === "restaurant" ? igInput.value.trim() : "";
  const fieldsForRun = activeFields;

  searchBtn.disabled = true;
  copyBtn.disabled = true;
  resultsSection.classList.add("hidden");
  sourcesSection.classList.add("hidden");
  statusLine.textContent = "검색을 시작합니다…";

  try {
    const sources = await self.collectAllSources({ query, instagramHandle: igHandle }, (msg) => {
      statusLine.textContent = msg;
    });
    currentSources = sources;
    renderSources(sources);

    if (!sources.length) {
      statusLine.textContent = "정보를 찾지 못했습니다. 업체명을 더 구체적으로 입력해보세요.";
      renderResults({});
      return;
    }

    statusLine.textContent = "AI로 정보를 정리하는 중…";
    const { provider = "gemini", apiKeys = {} } = await chrome.storage.local.get(["provider", "apiKeys"]);
    const apiKey = apiKeys[provider];

    if (!apiKey) {
      statusLine.textContent = "AI API 키가 설정되지 않았습니다. 오른쪽 위 ⚙에서 먼저 설정해주세요.";
      renderResults({});
      return;
    }

    const values = await self.extractInfo({
      provider,
      apiKey,
      fields: fieldsForRun,
      sources,
      onProgress: (msg) => (statusLine.textContent = msg),
    });

    let routeWarning = "";
    if (categoryForRun === "lodging") {
      const { kakaoRestApiKey = "" } = await chrome.storage.local.get(["kakaoRestApiKey"]);
      if (kakaoRestApiKey && values.address && values.address !== self.NOT_FOUND) {
        const nearby = await self.collectKakaoNearbyAttractions(
          values.address,
          kakaoRestApiKey,
          (msg) => (statusLine.textContent = msg)
        );
        if (nearby.text) values.nearbyAttractions = nearby.text;
        else routeWarning = nearby.warning;
        if (nearby.sources.length) {
          sources.push(...nearby.sources);
          currentSources = sources;
          renderSources(sources);
        }
      } else if (!kakaoRestApiKey) {
        routeWarning = "AI 설정에서 카카오 REST API 키를 저장하면 주변 관광지 이동시간도 자동 조회합니다.";
      } else {
        routeWarning = "AI가 숙소 주소를 찾지 못해 주변 관광지 경로를 조회하지 못했습니다.";
      }
    }

    renderResults(values);
    statusLine.textContent = `완료! (${sources.length}개 출처 참고) 항목을 확인하고 필요한 것만 선택해 복사하세요.${routeWarning ? ` ${routeWarning}` : ""}`;
  } catch (e) {
    console.error(e);
    statusLine.textContent = "오류가 발생했습니다: " + e.message;
  } finally {
    searchBtn.disabled = false;
    copyBtn.disabled = false;
  }
});
