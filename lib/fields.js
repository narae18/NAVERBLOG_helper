// 카테고리별 수집 항목. key는 AI JSON 응답 키와 일치해야 합니다.
const INFO_CATEGORIES = {
  restaurant: {
    label: "맛집정보",
    queryLabel: "업체명",
    queryPlaceholder: "예: 정든다락",
    fields: [
      { key: "address", label: "위치/매장주소", emoji: "📍" },
      { key: "transit", label: "가까운 지하철/교통", emoji: "🚇" },
      { key: "hours", label: "영업시간", emoji: "⏰" },
      { key: "breakTime", label: "브레이크타임", emoji: "☕" },
      { key: "closedDays", label: "정기휴무일", emoji: "🚫" },
      { key: "parking", label: "주차정보", emoji: "🚗" },
      { key: "reservation", label: "예약방법", emoji: "📞" },
      { key: "eventsPricing", label: "이벤트/가격 참고사항", emoji: "💰" },
      { key: "phone", label: "전화번호", emoji: "☎️" },
    ],
  },
  lodging: {
    label: "숙소정보",
    queryLabel: "숙소명",
    queryPlaceholder: "예: 강릉 오션뷰 호텔",
    fields: [
      { key: "address", label: "위치/주소", emoji: "📍" },
      { key: "transit", label: "가는 법/교통·주차", emoji: "🚗" },
      { key: "reservation", label: "예약 방법/예약 링크", emoji: "🔗" },
      { key: "ratings", label: "NOL·여기어때 등 평점/후기 수", emoji: "⭐" },
      { key: "checkInOut", label: "체크인/체크아웃", emoji: "🕒" },
      { key: "roomPrices", label: "객실별 가격대(평일·주말·성수기)", emoji: "💳" },
      { key: "features", label: "숙소 특징/객실 구성", emoji: "🛏️" },
      { key: "nearbyAttractions", label: "근처 관광지/도보·차량 소요시간", emoji: "🗺️" },
      { key: "services", label: "제공 서비스(무료·유료 구분)", emoji: "🧺" },
      { key: "events", label: "이벤트/패키지", emoji: "🎁" },
      { key: "links", label: "공식 사이트·문의처", emoji: "🌐" },
      { key: "cautions", label: "이용 규정/취소·환불·추가요금", emoji: "ℹ️" },
    ],
  },
  event: {
    label: "행사정보",
    queryLabel: "행사명",
    queryPlaceholder: "예: 서울 야외도서관",
    fields: [
      { key: "eventDates", label: "행사 기간/운영일·시간", emoji: "📅" },
      { key: "venue", label: "장소/주소", emoji: "📍" },
      { key: "program", label: "주요 프로그램/출연진", emoji: "🎤" },
      { key: "admission", label: "입장료/대상·연령 제한", emoji: "🎟️" },
      { key: "registration", label: "등록·입장 방법(현장/사전/모바일)", emoji: "✅" },
      { key: "applicationLink", label: "신청·예매 링크", emoji: "🔗" },
      { key: "waiting", label: "웨이팅/현장 접수 방법", emoji: "⏳" },
      { key: "transport", label: "교통·주차·셔틀", emoji: "🚌" },
      { key: "benefits", label: "이벤트/혜택·준비물", emoji: "🎁" },
      { key: "notices", label: "우천·취소·환불 등 유의사항", emoji: "⚠️" },
      { key: "contact", label: "주최·문의처/공식 채널", emoji: "☎️" },
    ],
  },
};

const INFO_FIELDS = INFO_CATEGORIES.restaurant.fields;
const NOT_FOUND = "정보 없음";
self.INFO_CATEGORIES = INFO_CATEGORIES;
self.INFO_FIELDS = INFO_FIELDS;
self.NOT_FOUND = NOT_FOUND;
