// 업체명(+선택 지역/인스타그램 계정)을 받아 네이버 검색·블로그·(선택)인스타그램에서
// "원문 텍스트"를 최대한 모아오는 역할만 합니다. 구조화(필드 추출)는 하지 않고,
// 그 작업은 AI(lib/extract.js)에게 맡깁니다 — 사이트 구조가 자주 바뀌어도
// "텍스트만 읽어서 AI가 이해"하는 방식이 셀렉터 기반 파싱보다 훨씬 덜 깨집니다.
//
// ⚠️ 알려진 한계
// - 네이버 검색/블로그: 로그인 없이 접근 가능한 공개 페이지라 비교적 안정적으로 동작합니다.
// - 네이버 플레이스(m.place.naver.com) 상세 페이지: 사이트 구조 변경 시 텍스트 추출이
//   부실해질 수 있습니다. 이 경우 통합검색 결과 텍스트가 보완 역할을 합니다.
// - 인스타그램: 로그인 없이는 접근 가능한 정보가 매우 제한적입니다(대부분 로그인 유도
//   화면만 반환). "정확도를 위해 계정을 직접 입력"하는 경우에도 결과가 부실할 수 있고,
//   그 경우 AI는 정직하게 "정보 없음"을 반환하도록 설계되어 있습니다.

const MAX_CHARS_PER_SOURCE = 5000;

// 네이버 플레이스처럼 Next.js 등으로 만들어진 페이지는, 화면에 보이는 텍스트와 별개로
// "__NEXT_DATA__" 같은 <script type="application/json"> 안에 영업시간·브레이크타임 같은
// 상세 정보가 통째로 들어있는 경우가 많습니다. stripToText()는 script 태그를 통째로
// 제거하기 때문에 이런 정보를 놓칠 수 있어서, 원본 HTML 문자열 자체에서 키워드 주변
// 텍스트를 직접 긁어와 보완합니다(스크립트 안이든 숨겨진 영역이든 상관없이 찾아냄).
const HINT_KEYWORDS = [
  "브레이크",
  "휴게시간",
  "정기휴무",
  "휴무일",
  "라스트오더",
  "라스트 오더",
  "주차",
  "예약",
  "웨이팅",
];

function scanKeywordHints(rawHtml, { radius = 150, maxTotalChars = 2500 } = {}) {
  if (!rawHtml) return "";
  const found = [];
  let used = 0;
  for (const kw of HINT_KEYWORDS) {
    let fromIndex = 0;
    let hitsForKw = 0;
    while (hitsForKw < 2 && used < maxTotalChars) {
      const idx = rawHtml.indexOf(kw, fromIndex);
      if (idx === -1) break;
      const start = Math.max(0, idx - radius);
      const end = Math.min(rawHtml.length, idx + kw.length + radius);
      const snippet = rawHtml
        .slice(start, end)
        .replace(/<[^>]+>/g, " ") // HTML 태그 제거
        .replace(/\\[nrt]/g, " ") // JSON 문자열 안 이스케이프된 개행 등 정리
        .replace(/\s+/g, " ")
        .trim();
      if (snippet && !found.includes(snippet)) {
        found.push(snippet);
        used += snippet.length;
      }
      fromIndex = idx + kw.length;
      hitsForKw++;
    }
  }
  return found.join("\n· ");
}

function stripToText(html) {
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("script,style,noscript,template").forEach((el) => el.remove());

    // innerText는 실제 화면 렌더링(레이아웃)에 의존하는데, DOMParser로 만든 문서는 화면에
    // 붙어있지 않아 innerText가 비거나 부정확하게 나올 수 있습니다. textContent는 렌더링과
    // 무관하게 항상 값을 주므로 이쪽을 기본으로 쓰고, 줄바꿈이 다 사라지는 걸 막기 위해
    // 블록 요소 뒤에 개행을 미리 끼워 넣습니다.
    doc.querySelectorAll("br").forEach((el) => el.replaceWith("\n"));
    doc.querySelectorAll("p,div,li,h1,h2,h3,h4,h5,h6,section,article,header,footer,tr").forEach((el) =>
      el.append("\n")
    );

    // 인스타그램처럼 본문이 JS로만 그려지는 페이지는 body 텍스트가 거의 비어도, SEO용
    // meta description에 소개글(바이오) 요약이 들어있는 경우가 많아 함께 수집합니다.
    const metaDesc =
      doc.querySelector('meta[property="og:description"]')?.getAttribute("content") ||
      doc.querySelector('meta[name="description"]')?.getAttribute("content") ||
      "";

    const bodyText = doc.body ? doc.body.textContent : "";
    const combined = metaDesc ? `${metaDesc}\n\n${bodyText}` : bodyText;

    return combined
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
  } catch (e) {
    return "";
  }
}

// 실제로 소스에서 텍스트를 뽑을 때는 항상 이 함수를 씁니다: 화면에 보이는 텍스트(stripToText) +
// 스크립트/숨겨진 영역까지 뒤지는 키워드 발췌(scanKeywordHints)를 합쳐서, 어느 한쪽만으로는
// 놓칠 수 있는 정보(특히 브레이크타임처럼 접혀있거나 스크립트 안에만 있는 값)를 보완합니다.
function htmlToSourceText(html) {
  const mainText = stripToText(html);
  const hints = scanKeywordHints(html);
  if (!hints) return mainText;
  return `[핵심 키워드 주변 발췌]\n· ${hints}\n\n[전체 텍스트]\n${mainText}`;
}

async function fetchText(url, { timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      credentials: "include", // 사용자가 해당 사이트에 로그인돼 있다면 세션 쿠키를 함께 보냅니다.
      signal: controller.signal,
      headers: { "Accept-Language": "ko-KR,ko;q=0.9" },
    });
    if (!res.ok) return { ok: false, status: res.status, html: "" };
    const html = await res.text();
    return { ok: true, status: res.status, html };
  } catch (e) {
    return { ok: false, status: 0, html: "", error: String(e) };
  } finally {
    clearTimeout(t);
  }
}

// 네이버 통합검색 페이지: 지역업체 검색 시 우측/상단에 플레이스 정보 패널이 함께 렌더링되는
// 경우가 많아, 그 자체를 하나의 소스 텍스트로 사용합니다.
async function collectNaverSearch(query) {
  const url = `https://search.naver.com/search.naver?query=${encodeURIComponent(query)}`;
  const { ok, html } = await fetchText(url);
  if (!ok) return null;
  const text = htmlToSourceText(html).slice(0, MAX_CHARS_PER_SOURCE);
  // 플레이스 상세로 이어지는 링크(placeId)가 있으면 함께 반환해 상세 페이지도 수집합니다.
  const placeMatch = html.match(/place\/(\d+)/);
  return {
    label: "네이버 통합검색",
    url,
    text,
    placeId: placeMatch ? placeMatch[1] : null,
  };
}

// 네이버 플레이스 상세 페이지 (검색에서 찾은 placeId 기준)
async function collectNaverPlace(placeId) {
  if (!placeId) return null;
  // 업종에 따라 restaurant/cafe/hairshop 등 경로가 다르지만, home 하위 경로는 대체로
  // 동일 패턴을 따릅니다. 실패하면 조용히 null을 반환하고 다른 소스로 보완합니다.
  const url = `https://m.place.naver.com/place/${placeId}/home`;
  const { ok, html } = await fetchText(url);
  if (!ok) return null;
  const text = htmlToSourceText(html).slice(0, MAX_CHARS_PER_SOURCE);
  if (text.length < 30) return null; // 사실상 빈 셸(JS 렌더링 전)로 판단
  return { label: "네이버 플레이스", url, text };
}

// 네이버 블로그 검색 결과 상위 N개 글의 본문을 가져옵니다.
async function collectNaverBlogs(query, count = 2) {
  const searchUrl = `https://search.naver.com/search.naver?where=blog&query=${encodeURIComponent(query)}`;
  const { ok, html } = await fetchText(searchUrl);
  if (!ok) return [];

  const links = Array.from(html.matchAll(/https:\/\/blog\.naver\.com\/[\w-]+\/\d+/g))
    .map((m) => m[0])
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .slice(0, count);

  const results = [];
  for (const link of links) {
    const outer = await fetchText(link);
    if (!outer.ok) continue;
    // 네이버 블로그는 본문이 iframe(PostView.naver)으로 로드됩니다. iframe src를 찾아 그 문서를 다시 가져옵니다.
    const iframeMatch = outer.html.match(/id="mainFrame"[^>]*src="([^"]+)"/);
    let postHtml = outer.html;
    if (iframeMatch) {
      const src = iframeMatch[1].startsWith("http")
        ? iframeMatch[1]
        : `https://blog.naver.com${iframeMatch[1]}`;
      const inner = await fetchText(src);
      if (inner.ok) postHtml = inner.html;
    }
    const text = htmlToSourceText(postHtml).slice(0, MAX_CHARS_PER_SOURCE);
    if (text.length > 30) {
      results.push({ label: "네이버 블로그", url: link, text });
    }
  }
  return results;
}

// 인스타그램은 로그인 없이는 대부분 로그인 유도 화면만 반환되어 신뢰도가 낮습니다.
// 정확도를 위해 사용자가 계정(핸들 또는 URL)을 직접 입력했을 때만 시도합니다.
async function collectInstagram(handleOrUrl) {
  if (!handleOrUrl) return null;
  const handle = handleOrUrl.replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "").replace(/^@/, "");
  if (!handle) return null;
  const url = `https://www.instagram.com/${encodeURIComponent(handle)}/`;
  const { ok, html } = await fetchText(url);
  if (!ok) return { label: "인스타그램", url, text: "", blocked: true };
  const text = htmlToSourceText(html).slice(0, MAX_CHARS_PER_SOURCE);
  const looksBlocked = text.length < 50 || /로그인|Log in|login/i.test(text.slice(0, 200));
  return { label: "인스타그램", url, text, blocked: looksBlocked };
}

// 전체 수집 파이프라인. progress 콜백으로 진행 상황을 UI에 전달합니다.
async function collectAllSources({ query, instagramHandle }, onProgress = () => {}) {
  const sources = [];

  onProgress("네이버 통합검색 확인 중…");
  const search = await collectNaverSearch(query);
  if (search) sources.push(search);

  if (search?.placeId) {
    onProgress("네이버 플레이스 상세 확인 중…");
    const place = await collectNaverPlace(search.placeId);
    if (place) sources.push(place);
  }

  onProgress("네이버 블로그 후기 확인 중…");
  const blogs = await collectNaverBlogs(query, 2);
  sources.push(...blogs);

  if (instagramHandle) {
    onProgress("인스타그램 확인 중…");
    const ig = await collectInstagram(instagramHandle);
    if (ig) sources.push(ig);
  }

  return sources;
}

self.collectAllSources = collectAllSources;
