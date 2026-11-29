// 여러 소스에서 모은 원문 텍스트를 AI에게 넘겨 구조화된 필드로 뽑아냅니다.
// 여러 프로바이더(Gemini/Clova Studio/OpenAI/Anthropic)를 지원하며, options.html에서
// 선택한 provider + apiKey를 chrome.storage.local에서 읽어와 사용합니다.
//
// ⚠️ Gemini 외의 프로바이더(특히 Clova Studio)는 API 스펙이 자주 바뀌는 편이라
// 이 파일의 요청 형식이 최신 문서와 다를 수 있습니다. 오류가 나면 각 서비스의
// 최신 API 문서를 보고 buildXxxRequest 함수만 고쳐주면 됩니다.

function buildPrompt(fields, sources) {
  const fieldList = fields
    .map((f) => `- ${f.key}: ${f.label}`)
    .join("\n");

  const sourceBlocks = sources
    .map((s, i) => `### 출처 ${i + 1}: ${s.label} (${s.url})\n${s.text || "(내용 없음)"}`)
    .join("\n\n");

  return `너는 블로그 글 작성을 돕기 위해 특정 장소·숙소·행사의 정보를 정리하는 보조자야.
아래는 대상에 대해 인터넷에서 수집한 원문 텍스트들이야. 이 텍스트 안에서만 사실을 찾아서,
다음 항목들을 채운 JSON을 출력해.

항목 목록:
${fieldList}

규칙(반드시 지켜):
1. 반드시 위 텍스트에 실제로 나타난 내용만 사용해. 텍스트에 없는 내용은 절대 추측하거나 지어내지 마.
2. 해당 항목의 정보를 텍스트에서 찾을 수 없으면 값으로 정확히 "정보 없음" 이라는 문자열을 넣어.
3. 블로그 본문처럼 서술하지 말고 정보 요약형으로 작성해. 조사와 주어를 줄이고 명사형/짧은 구 형태로 정리해. 예: "주간 11:00~18:00, 야간 16:00~22:00 운영", "무료 입장, 연령 제한 없음". "~합니다", "~됩니다", "~할 수 있습니다", "~입니다", "~며/~습니다" 같은 문장형 종결은 쓰지 마.
4. 값은 마크다운, 별표, 이모지 없이 순수 텍스트로만 작성하고 항목별 1~3줄 이내로 요약해.
5. 여러 출처의 내용이 다르면 공식 홈페이지·주최자·예약처 등 1차 출처를 우선하고, 블로그 후기는 보조로만 참고해. 평점과 가격은 플랫폼과 시점이 확인될 때만 출처·조건을 함께 적어.
6. 숙소 주변 관광지는 원문에 거리나 도보/차량 시간이 명시된 경우에만 "관광지명: 도보 N분 / 차량 N분" 형식으로 정리해. 지도나 주소만으로 이동 시간을 계산하거나 추정하지 마.
7. JSON 외의 다른 설명, 인사말, 코드블록 표시(\`\`\`) 없이 JSON 객체 하나만 출력해.

출력 형식 예시:
{"address": "...", "hours": "정보 없음", ...}

수집된 원문:
${sourceBlocks}`;
}

// Gemini/OpenAI/Anthropic 등은 트래픽이 몰리면 "일시적으로 과부하 상태"라는 503류 오류를
// 종종 돌려줍니다. 코드 문제가 아니라 그 순간 서버가 바쁜 것뿐이라, 잠깐 기다렸다 자동으로
// 다시 시도하면 대부분 해결됩니다.
function isTransientError(err) {
  const msg = String(err?.message || err || "").toLowerCase();
  return /overloaded|high demand|unavailable|경합|일시적|503|429|rate limit|quota/.test(msg);
}

// 2026년 하반기 들어 구글이 Gemini 모델을 매우 빠르게 교체/단종시키고 있어(2.0 → 2.5 → 3.x),
// "이 모델은 더 이상 사용할 수 없습니다" 류 오류도 "혼잡함"만큼이나 자주 발생. 이 경우도 코드를
// 고칠 때까지 기다릴 게 아니라, 폴백 목록의 다음 모델로 바로 넘어가는 편이 훨씬 견고합니다.
function isModelUnavailableError(err) {
  const msg = String(err?.message || err || "").toLowerCase();
  return /no longer available|not found|does not exist|invalid model|unsupported model/.test(msg);
}

function shouldTryNextModel(err) {
  return isTransientError(err) || isModelUnavailableError(err);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry(fn, { retries = 2, baseDelayMs = 1500, onProgress } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (attempt === retries || !isTransientError(e)) throw e;
      const delaySec = Math.round((baseDelayMs * Math.pow(2, attempt)) / 1000);
      onProgress?.(`AI 서버가 일시적으로 혼잡해요. ${delaySec}초 후 다시 시도합니다… (${attempt + 1}/${retries})`);
      await sleep(baseDelayMs * Math.pow(2, attempt));
    }
  }
  throw lastErr;
}

function extractJson(rawText) {
  if (!rawText) throw new Error("AI 응답이 비어 있습니다.");
  const cleaned = rawText.trim().replace(/^```json\s*/i, "").replace(/^```\s*/, "").replace(/```\s*$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("AI 응답에서 JSON을 찾지 못했습니다: " + cleaned.slice(0, 200));
  return JSON.parse(cleaned.slice(start, end + 1));
}

// 2026년 하반기 들어 구글이 Gemini 모델을 매우 빠르게 교체하고 있어(2.0 → 2.5 → 3.5 …), 특정
// 버전을 하나만 못박아두면 며칠 안에 또 깨질 수 있음. 그래서 "혼잡(high demand)"과 "이 버전은
// 이제 없음(deprecated)" 둘 다에 대비해 여러 모델을 순서대로 시도합니다. 목록 맨 앞은 항상
// 최신을 가리키는 별칭으로, 그 뒤는 구글이 오류 메시지에서 직접 안내한 "권장 대체 모델"로 채웠습니다.
// ⚠️ 이 목록도 언젠가 다시 깨질 수 있습니다 — 그때는 오류 메시지가 알려주는 "Please update your
// code to use models/xxx" 의 xxx를 이 배열 맨 뒤에 추가하면 됩니다.
const GEMINI_MODEL_FALLBACKS = ["gemini-flash-latest", "gemini-3.5-flash-lite", "gemini-2.5-flash"];

async function callGeminiModel(apiKey, prompt, model) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, responseMimeType: "application/json" },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Gemini 오류 (${res.status})`);
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
  return extractJson(text);
}

async function callGemini(apiKey, prompt, { onProgress } = {}) {
  let lastErr;
  const tried = [];
  for (let i = 0; i < GEMINI_MODEL_FALLBACKS.length; i++) {
    const model = GEMINI_MODEL_FALLBACKS[i];
    tried.push(model);
    try {
      return await callGeminiModel(apiKey, prompt, model);
    } catch (e) {
      lastErr = e;
      // 진짜 오류(키가 틀렸다거나 요청 자체가 잘못된 경우)면 다른 모델로 넘어가봐야 소용없으니
      // 바로 던짐. "혼잡함"이나 "이 모델은 이제 없음"일 때만 다음 모델로 넘어감.
      if (!shouldTryNextModel(e)) throw e;
      const next = GEMINI_MODEL_FALLBACKS[i + 1];
      if (next) {
        const reason = isModelUnavailableError(e) ? "더 이상 지원되지 않아서" : "혼잡해서";
        onProgress?.(`${model} 모델을 ${reason} ${next} 모델로 바꿔 시도합니다…`);
        await sleep(800);
      }
    }
  }
  throw new Error(
    `Gemini 모델 ${tried.join(", ")}을(를) 모두 시도했지만 실패했어요. 마지막 오류: ${lastErr.message}`
  );
}

async function callOpenAI(apiKey, prompt) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `OpenAI 오류 (${res.status})`);
  return extractJson(data?.choices?.[0]?.message?.content || "");
}

async function callAnthropic(apiKey, prompt) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      // 브라우저(확장 프로그램)에서 직접 호출을 허용하는 헤더. Anthropic 정책이 바뀌면
      // 이 요청은 백엔드 프록시를 거치도록 바꿔야 할 수 있습니다.
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: "claude-3-5-haiku-20241022",
      max_tokens: 1024,
      temperature: 0,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Anthropic 오류 (${res.status})`);
  const text = data?.content?.map((c) => c.text).join("") || "";
  return extractJson(text);
}

// Naver Cloud Platform CLOVA Studio. 앱 생성 후 발급되는 API 키를 사용합니다.
// (문서: https://api.ncloud-docs.com/docs/ai-naver-clovastudio-summary — 계정마다 엔드포인트/
//  요청 형식이 다를 수 있어 오류가 나면 콘솔에서 발급받은 curl 예시와 비교해 고쳐주세요.)
async function callClova(apiKey, prompt) {
  const url = "https://clovastudio.stream.ntruss.com/testapp/v1/chat-completions/HCX-005";
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      messages: [{ role: "user", content: prompt }],
      temperature: 0,
      maxTokens: 1024,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.status?.message || `Clova 오류 (${res.status})`);
  const text = data?.result?.message?.content || "";
  return extractJson(text);
}

const PROVIDERS = {
  gemini: { label: "Google Gemini (무료 티어)", call: callGemini },
  openai: { label: "OpenAI", call: callOpenAI },
  anthropic: { label: "Anthropic Claude", call: callAnthropic },
  clova: { label: "Naver Clova Studio", call: callClova },
};

// fields: lib/fields.js 의 INFO_FIELDS
// sources: lib/sources.js 의 collectAllSources 결과
// onProgress: (선택) 재시도 상황을 화면에 보여주기 위한 콜백
async function extractInfo({ provider, apiKey, fields, sources, onProgress }) {
  if (!apiKey) throw new Error("설정 화면에서 API 키를 먼저 입력해주세요.");
  const impl = PROVIDERS[provider];
  if (!impl) throw new Error(`알 수 없는 AI 프로바이더: ${provider}`);
  if (!sources.length) {
    // 수집된 텍스트가 아예 없으면 API를 호출하지 않고 바로 전부 "정보 없음" 처리합니다.
    const empty = {};
    fields.forEach((f) => (empty[f.key] = self.NOT_FOUND));
    return empty;
  }

  const prompt = buildPrompt(fields, sources);

  let json;
  try {
    // Gemini는 callGemini 내부에서 이미 모델을 바꿔가며 재시도하므로, 바깥에서는 한 번만 더
    // 재시도(= 전체 모델 목록을 처음부터 다시 한 바퀴)하는 정도로 충분합니다.
    json = await withRetry(() => impl.call(apiKey, prompt, { onProgress }), {
      retries: 1,
      baseDelayMs: 2000,
      onProgress,
    });
  } catch (e) {
    if (isTransientError(e)) {
      throw new Error(
        "AI 서버가 계속 혼잡해서 여러 모델로 재시도했지만 실패했어요. 잠시 후 '검색 및 정보 수집'을 다시 눌러주세요."
      );
    }
    throw e;
  }

  const result = {};
  fields.forEach((f) => {
    const v = json[f.key];
    result[f.key] = typeof v === "string" && v.trim() ? v.trim() : self.NOT_FOUND;
  });
  return result;
}

self.PROVIDERS = PROVIDERS;
self.extractInfo = extractInfo;
