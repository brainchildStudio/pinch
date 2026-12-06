// 배경 견본. 클레이 토큰(clay-tokens.json, 개인 프리셋)의 연한 톤을 옮긴 값이다.
export const BACKGROUND_SWATCHES: { name: string; color: string }[] = [
  { name: "흰색", color: "#fdfdfd" },
  { name: "연회색", color: "#dedede" },
  { name: "연초록", color: "#acdfbf" },
  { name: "연분홍", color: "#f0c0e2" },
  { name: "진초록", color: "#009258" },
  { name: "먹색", color: "#0e0e0e" },
];

export const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** 주색 바꾸기 견본. 이름 말고 임의 값이다 */
export const TINT_SWATCHES = ["#e2677f", "#e9863a", "#e9c46a", "#62b58b", "#2b6cff", "#a06cd5"];
