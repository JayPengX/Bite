// What a dish's own name says is in it, for 「不想吃」. A name is not a recipe:
// this hides what is named, and says nothing about allergies.

export const TAG = { beef: 1, pork: 2, chicken: 4, lamb: 8, duck: 16, seafood: 32, spicy: 64, fried: 128, offal: 256, raw: 512, veg: 1024, unsaid: 2048 } as const;
export type TagName = keyof typeof TAG;

const RULES: [number, RegExp][] = [
  [TAG.beef, /牛(?!奶|乳|油果|蒡|軋|角|番茄|肝菌|津)|beef|和牛|肋眼|沙朗|菲力(?!雞)|紐約客|丁骨|板腱|steak|壽喜燒?/i],
  [TAG.pork, /豬|豚|培根|火腿|香腸|德腸|熱狗|臘腸|臘肉|叉燒|排骨|滷肉|魯肉|肉燥|控肉|焢肉|爌肉|扣肉|五花|梅花|里肌|松阪|松板|肉鬆|貢丸|蹄膀|東坡|肉羹|肉焿|赤肉|嘴邊肉|三層肉|獅子頭|小籠包|肉圓|叉燒|肋排|伊比利|打拋(?!雞|牛|魚|海)|炸醬|肉絲|肉片|絞肉|燒臘|三寶|擔仔|擔擔|總匯|水餃|鍋貼|煎餃|餛飩|抄手|湯餃|豬|肉醬|勝丼|bacon|ham(?!burger)|pork|salami|意式肉腸|血|大腸|白肉/i],
  [TAG.chicken, /雞(?!蛋)|唐揚|手羽|親子丼|chicken|呱呱/i],
  [TAG.lamb, /羊|lamb/i],
  [TAG.duck, /鴨|鵝|duck/i],
  [TAG.seafood, /魚|蝦|蟹|蛤|蚵|牡蠣|干貝|貝柱|扇貝|花枝|魷|透抽|小卷|中卷|章魚|海鮮|海陸|鮭|鮪|鯖|鰻|鱈|鱸|鯛|旗魚|海老|海膽|鮑|龍蝦|明太子|烏魚子|柴魚|淡菜|海瓜子|鮮蚵|土魠|虱目|吻仔|三鮮|九孔|生魚|海產|八爪|沙茶|xo醬|shrimp|salmon|tuna|crab|seafood|prawn|squid|clam/i],
  [TAG.spicy, /辣(?!醬油)|麻婆|泡菜|部隊|椒麻|打拋|酸辣|冬蔭|宮保|川味|四川|剝皮辣椒|韓式炸|擔擔|紅油|剁椒|spicy|kimchi/i],
  [TAG.fried, /炸|酥|唐揚|卡拉|咔拉|咔啦|卡啦|天婦羅|豬排(?!骨)|雞排|排骨飯|脆皮|鹹酥|可樂餅|天丼|fried|勝丼/i],
  [TAG.offal, /豬肝|雞肝|鴨肝|鵝肝|肝連|大腸|小腸|粉腸|肥腸|腸旺|牛雜|羊雜|豬雜|牛肚|豬肚|毛肚|牛筋|半筋|內臟|雞胗|腰子|腰花|豬腦|雞心|豬血|鴨血|下水|百頁|牛舌|豬腳|豬耳|雞腳|鳳爪/],
  [TAG.raw, /生魚|刺身|生食|生牛|生蠔|握壽司|海鮮丼|散壽司|鮭魚丼|鮭魚親子|sashimi|poke|波奇|生拌|塔塔牛|鮪魚丼|生鮭/i],
  [TAG.veg, /素(?!肉燥飯加)|蔬食|純素|全素|植物肉|vegan|vegetarian|veggie/i]
];
// Not meat, and plain from the name: 起司蛋餅, 麻醬麵 with these is no surprise.
const PLAIN = /蛋餅|起司|蔬菜|鮮蔬|野菇|菇|番茄|南瓜|地瓜|馬鈴薯|薯泥|玉米|花生|果醬|奶酥|蛋|豆腐|豆皮|乳酪|高麗菜|時蔬|青醬|松露|酪梨|芋|瑪格麗特|麻醬|陽春/;

export function tagsOf(name: string, area = ''): number {
  let t = 0;
  for (const [bit, re] of RULES) if (re.test(name)) t |= bit;
  if (/素食|蔬食|全素|蛋奶素/.test(area)) t |= TAG.veg;
  // 素 on the plate means the meat words are what it imitates.
  if (t & TAG.veg) t &= ~(TAG.beef | TAG.pork | TAG.chicken | TAG.lamb | TAG.duck | TAG.seafood | TAG.offal | TAG.raw);
  const meat = TAG.beef | TAG.pork | TAG.chicken | TAG.lamb | TAG.duck | TAG.seafood | TAG.veg;
  if (!(t & meat) && !PLAIN.test(name)) t |= TAG.unsaid;
  return t;
}
