// 카카오 로컬 검색 + 경로 API로 숙소 주변 관광지와 이동 시간을 조회합니다.
// 주소/좌표 검색과 도보 경로는 Kakao Map REST API, 차량 경로는 Kakao Mobility API를 사용합니다.
const KAKAO_API_BASE = "https://dapi.kakao.com";
const KAKAO_MOBILITY_BASE = "https://apis-navi.kakaomobility.com";

async function kakaoGetJson(url, apiKey) {
  const response = await fetch(url, {
    headers: { Authorization: `KakaoAK ${apiKey}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.msg || data?.message || `카카오 API 오류 (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

async function findKakaoAddress(address, apiKey) {
  const url = new URL(`${KAKAO_API_BASE}/v2/local/search/address.json`);
  url.searchParams.set("query", address);
  const data = await kakaoGetJson(url, apiKey);
  return data.documents?.[0] || null;
}

async function findNearbyKakaoAttractions(x, y, apiKey) {
  const url = new URL(`${KAKAO_API_BASE}/v2/local/search/category.json`);
  url.searchParams.set("category_group_code", "AT4");
  url.searchParams.set("x", x);
  url.searchParams.set("y", y);
  url.searchParams.set("radius", "10000");
  url.searchParams.set("sort", "distance");
  url.searchParams.set("size", "3");
  const data = await kakaoGetJson(url, apiKey);
  return data.documents || [];
}

async function getKakaoWalkingMinutes(origin, destination, apiKey) {
  const url = new URL(`${KAKAO_API_BASE}/v2/routing/walk`);
  url.searchParams.set("start_x", origin.x);
  url.searchParams.set("start_y", origin.y);
  url.searchParams.set("end_x", destination.x);
  url.searchParams.set("end_y", destination.y);
  const data = await kakaoGetJson(url, apiKey);
  const seconds = data.route?.properties?.totalTime;
  return data.status === "OK" && Number.isFinite(seconds) ? Math.max(1, Math.round(seconds / 60)) : null;
}

async function getKakaoDrivingMinutes(origin, destination, apiKey) {
  const url = new URL(`${KAKAO_MOBILITY_BASE}/v1/directions`);
  url.searchParams.set("origin", `${origin.x},${origin.y}`);
  url.searchParams.set("destination", `${destination.x},${destination.y}`);
  url.searchParams.set("priority", "RECOMMEND");
  url.searchParams.set("summary", "true");
  url.searchParams.set("alternatives", "false");
  url.searchParams.set("road_details", "false");
  const data = await kakaoGetJson(url, apiKey);
  const seconds = data.routes?.find((route) => route.result_code === 0)?.summary?.duration;
  return Number.isFinite(seconds) ? Math.max(1, Math.round(seconds / 60)) : null;
}

function kakaoErrorHint(error) {
  if (error?.status === 401 || error?.status === 403) return "카카오 REST 키 또는 API 사용 설정을 확인해주세요.";
  if (error?.status === 429) return "카카오 API 일일 쿼터를 초과했습니다.";
  return "카카오 API 연결에 실패했습니다.";
}

async function collectKakaoNearbyAttractions(address, apiKey, onProgress = () => {}) {
  if (!apiKey || !address || address === self.NOT_FOUND) {
    return { text: "", sources: [], warning: "" };
  }

  try {
    onProgress("숙소 주소를 좌표로 바꾸는 중…");
    const lodging = await findKakaoAddress(address, apiKey);
    if (!lodging) return { text: "", sources: [], warning: "숙소 주소의 좌표를 찾지 못했습니다." };

    onProgress("반경 10km 안의 관광지를 찾는 중…");
    const attractions = await findNearbyKakaoAttractions(lodging.x, lodging.y, apiKey);
    if (!attractions.length) return { text: "", sources: [], warning: "반경 10km 안에서 관광지를 찾지 못했습니다." };

    const rows = [];
    const resultSources = [];
    let drivingUnavailable = false;
    for (const place of attractions.slice(0, 3)) {
      onProgress(`${place.place_name} 이동 시간을 확인하는 중…`);
      const destination = { x: place.x, y: place.y };
      const [walkResult, driveResult] = await Promise.allSettled([
        getKakaoWalkingMinutes(lodging, destination, apiKey),
        getKakaoDrivingMinutes(lodging, destination, apiKey),
      ]);
      const walk = walkResult.status === "fulfilled" ? walkResult.value : null;
      const drive = driveResult.status === "fulfilled" ? driveResult.value : null;
      if (drive == null) drivingUnavailable = true;
      const timings = [];
      if (walk != null) timings.push(`도보 약 ${walk}분`);
      if (drive != null) timings.push(`차량 약 ${drive}분`);
      if (!timings.length) continue;

      const distanceKm = Number(place.distance) > 0 ? ` · 직선거리 ${(Number(place.distance) / 1000).toFixed(1)}km` : "";
      rows.push(`${place.place_name}: ${timings.join(" / ")}${distanceKm}`);
      if (place.place_url) {
        resultSources.push({ label: `카카오맵 관광지 · ${place.place_name}`, url: place.place_url });
      }
    }

    return {
      text: rows.join("\n") ? `${rows.join("\n")}\n※ 카카오 길찾기 기준 예상 시간` : "",
      sources: resultSources,
      warning: !rows.length
        ? "관광지는 찾았지만 이동 경로를 계산하지 못했습니다."
        : drivingUnavailable
          ? "차량 예상 시간 일부는 조회되지 않았습니다. 카카오내비 API 설정과 쿼터를 확인해주세요."
          : "",
    };
  } catch (error) {
    console.warn("Kakao nearby route lookup failed:", error);
    return { text: "", sources: [], warning: kakaoErrorHint(error) };
  }
}

self.collectKakaoNearbyAttractions = collectKakaoNearbyAttractions;
