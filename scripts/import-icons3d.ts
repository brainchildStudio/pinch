// icons-3d 폴더(Blender 코드로 만든 3D 아이콘)의 glb 와 256 썸네일을 세트별로 가져와 public/models/icons3d.json 을 쓴다.
// 사용: ICONS3D=<icons-3d 폴더> node scripts/import-icons3d.ts
// glb 는 색만 든 한 파일이라 결(원본, 클레이, 유광, 유리)은 화면이 런타임으로 바꾼다. 약한 것은 SKIP 으로 뺀다.
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const src = process.env.ICONS3D;
if (!src || !existsSync(join(src, "out"))) throw new Error("ICONS3D 환경변수에 icons-3d 폴더를 지정해 주세요");
const pub = resolve(import.meta.dirname, "../public");

const SETS: Record<string, Record<string, string>> = {
  ui: { home: "집", bell: "종", heart: "하트", search: "돋보기", user: "사람", chat: "말풍선", mail: "편지", calendar: "달력", lock: "자물쇠", gear: "톱니", bag: "쇼핑백", bookmark: "책갈피", trash: "휴지통" },
  money: { piggy: "돼지 저금통", coins: "동전 더미", wallet: "지갑", card: "카드", receipt: "영수증", moneybag: "돈자루", cart: "장바구니 카트", tag: "가격표", giftcard: "상품권" },
  game: { gift: "선물", star: "별", coin: "동전", gem: "보석", crown: "왕관", trophy: "트로피", chest: "보물 상자", key: "열쇠", potion: "물약", bomb: "폭탄", bolt: "번개", dice: "주사위", book: "책", hourglass: "모래시계", mushroom: "버섯", shield: "방패", sword: "검", wand: "마법봉" },
  bom: { house: "집", apartment: "아파트", box: "이사 상자", truck: "이삿짐 트럭", sofa: "소파", key: "열쇠", map: "지도 핀", calendar: "달력", bulb: "천장등", doorlock: "도어록", faucet: "수도꼭지", sink: "세면대", toilet: "변기", outlet: "콘센트", mold: "벽 곰팡이", coffee: "커피", detergent: "세제 통", egg: "달걀 한 판", milk: "우유", rice: "쌀자루", tissue: "두루마리 휴지", water: "생수 묶음" },
};
/** TODO-polish 에 약하다고 적힌 것. 다듬은 뒤 SETS 에 넣는다 */
const SKIP = ["bom/ramen", "bom/boiler"];

const list: { id: string; name: string; set: string; files: { clay: string }; thumb: string }[] = [];
let bytes = 0;
for (const [set, names] of Object.entries(SETS)) {
  const dir = join(pub, "models/icons3d", set);
  mkdirSync(dir, { recursive: true });
  for (const [id, name] of Object.entries(names)) {
    if (SKIP.includes(`${set}/${id}`)) continue;
    for (const [from, to] of [[`${id}.glb`, `${id}.glb`], [`${id}@256.png`, `${id}.png`]]) {
      copyFileSync(join(src, "out", set, from), join(dir, to));
      bytes += statSync(join(dir, to)).size;
    }
    // id 는 세트 이름을 앞에 붙여 기본 아이콘(home, bell 등)과 겹치지 않게 한다
    list.push({ id: `${set}-${id}`, name, set, files: { clay: `/models/icons3d/${set}/${id}.glb` }, thumb: `/models/icons3d/${set}/${id}.png` });
  }
}
writeFileSync(join(pub, "models/icons3d.json"), JSON.stringify(list, null, 2) + "\n");
console.log(`아이콘 ${list.length}개, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
