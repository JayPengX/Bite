// What a line on a menu is, from its own words and its section's: a meal for
// one, a meal to share, a side, a drink, a dessert, or not food at all. Only
// what is plainly a meal is ever offered, so an unsure line is 'other'.

export type Kind = 'main' | 'share' | 'side' | 'drink' | 'dessert' | 'extra' | 'other';
export type Style = 'rice' | 'noodle' | 'soup' | 'hotpot' | 'burger' | 'breakfast' | 'western' | 'japanese' | 'fried' | 'light' | 'set' | 'snack';

export const tidy = (s: string) =>
  String(s ?? '')
    .normalize('NFKC')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200B}-\u{200D}\u{27C0}-\u{27EF}\u{2900}-\u{297F}★☆✰✦✧❖▪◎※♪~～◆◇■□●○▲△▼▽※♥♡✿❤]/gu, '')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    // Some shops write their phone number into their name. Bite never keeps one.
    .replace(/(?:電話|手機|tel)?[:：.]?\s*(?<!\d)(?:\(?0[2-8]\d?\)?[-\s]?\d{3,4}[-\s]?\d{4}|\(?0[2-8]\d?\)?[-\s]\d{6,8}|09\d\d[-\s]?\d{3}[-\s]?\d{3})(?!\d)/gi, '')
    .replace(/[(（]{2,}/g, '(').replace(/[)）]{2,}/g, ')')
    .replace(/\s+/g, ' ')
    .trim();

/** A dish's name as the app shows it: what a shop's own form or a photo left hanging is taken off. */
export const neat = (s: string) => {
  let n = s
    .replace(/^\s*([素辣])[)）]\s*(.+)$/, '$2($1)')
    .replace(/^(?:單點?|商|外|彎|餐盒|原|細|寬)[)）]\s*(?=.{2})/, '')
    .replace(/^人份(?=.{3})/, '')
    .replace(/\s*:[)(]$/, '')
    .replace(/[\s+＋/、,，_\-]+$/, '')
    .replace(/^[\s+＋/、,，_\-]+/, '');
  const open = (n.match(/[(（]/g) ?? []).length, shut = (n.match(/[)）]/g) ?? []).length;
  if (shut > open) n = open ? n.replace(/[)）]$/, '') : n.replace(/[)）]/g, '');
  else if (open > shut) n = /[(（]$/.test(n) ? n.slice(0, -1) : `${n})`;
  // 沙朗+沙朗 is two of them; 丼/丼 is one, said twice.
  const [, a, mark, b] = /^([^+＋/]+)([+＋/])([^+＋/]+)$/.exec(n) ?? [];
  if (a && a.trim() === b.trim()) n = mark === '/' ? a.trim() : `雙份${a.trim()}`;
  return n.trim() || s;
};

// A leading number, a letter code or a mark (A1., 03_, 【新品】, NEW!) is the shop's own order, not the dish.
export const dishName = (s: string) => {
  let n = tidy(s).replace(/^[:：][^:：]{1,8}[:：]\s*/, '').replace(/^\d{3}\s*(?=\p{Script=Han})/u, '').replace(/^[@＠]|[@＠]$/g, '').replace(/^top\s*\d+[.．、]?\s*/i, '');
  for (let i = 0; i < 3; i++)
    n = n
      .replace(/^(?:[【[(〔<《「](?:新品?|new|熱銷|推薦|人氣|招牌推薦|限定|必點|店長推薦|主廚推薦|內用|外帶|外送|自取|單點|套餐|季節限定|冬季限定|期間限定)[^】\])〕>》」]{0,6}[】\])〕>》」])\s*/i, '')
      .replace(/^[[【(（](?:特餐|套餐|[A-Z])?\s*[A-Z\d]{1,2}\.?[\]】)）]\s*/i, '')
      .replace(/^(?:[A-Za-z]{0,2}\d{1,3}[A-Z]?\s*[._、:)-]\s*|(?![AM]\d{1,2}\+?\s.{0,8}牛)[A-Z]{1,2}\d{1,3}\s+|\d{1,2}\s+(?=\p{Script=Han})|[A-Za-z]\s*[._、:]\s*(?=\p{Script=Han})|(?:new|hot)!?\s+|[-*#•·.~_/|+]+\s*)/iu, '')
      .replace(/^(?:[A-Z]{1,3}|單點?|套餐|外帶|內用|外送|自取|新品?)\s*[-_－–]\s*/, '')
      // A5和牛, M9牛排: a grade of beef, not the menu's own code.
      .replace(/^(?![AM]\d{1,2}\+?\s*(?:日本|澳洲|美國|頂級)?.{0,4}牛)(?:[A-Z]{1,2}|sp|veg)\d{1,3}[A-Z]?\s*(?=\p{Script=Han}{3}|BBQ)/iu, '')
      .replace(/^[(（【[](?:單|鍋|外|內|單點|外帶|內用|外送|自取|優惠)[)）】\]]\s*/, '')
      .replace(/^(?:\d{1,2}號套?餐|[A-Z]套?餐|套餐[.．、:])\s*[-:.]?\s*(?=\p{Script=Han}{3})/u, '')
      .replace(/\s*[|｜]\s*(?:嚐鮮價|優惠價|特價|新品)$/, '')
      .replace(/^[》>＞→]+\s*/, '')
      .replace(/^\d{1,2}(?=\p{Script=Han})(?!\d*(?:吋|寸|人|入|顆|粒|隻|支|片|塊|號|份|兩|種|色|寶|件|層|道|小時|分|年|月|日|種))/u, '')
      .trim();
  return n
    .replace(/^[(（]\d{1,3}[)）]\s*/, '')
    // What comes with it and other small print is the menu's, not the dish's name.
    .replace(/\s*[(（【\[][^)）】\]]*(?:內含|附|含|可選|選一|任選|需等|現金價|原價|限量|new|預訂|套餐價|同價|分鐘|搭配|建議|提供|優惠|特價|加贈|改成?)[^)）】\]]*[)）】\]]?/gi, '')
    .replace(/^(.{3,})\s*[(（]\1[)）]$/, '$1')
    .replace(/\s*[-_.·/|]+$/, '')
    .trim();
};

// 泰東北雞腿飯 Roasted Chicken Rice, 매일김밥/每日飯捲: the Chinese name is enough.
const han = (s: string) => (s.match(/\p{Script=Han}/gu) ?? []).length;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]{2}/u;
// More than one foreign word: a translation. A single one (Taco, Quesadilla) may be the dish.
const TWO_WORDS = /[a-z][\s&,'’-]+\S|[a-z][A-Z]|^[^A-Za-z]*$/;
const chinese = (n: string) => {
  const parts = n.split(/\s*[/|｜│]\s*/);
  if (parts.some(p => han(p) >= 3 && !KANA.test(p)) && parts.some(p => !han(p) || KANA.test(p))) n = parts.filter(p => han(p) && !KANA.test(p)).join('/');
  if (han(n) < 3) return n;
  const tail = n.match(/^(.*[\p{Script=Han})）])\s*([^\p{Script=Han}()（）【】\[\]]{8,})$/u);
  if (tail && han(tail[1]) >= 3 && /\p{L}{2}/u.test(tail[2]) && !/\d/.test(tail[2]) && (TWO_WORDS.test(tail[2]) || /\)\s*$/.test(tail[1]) === false && / /.test(n[tail[1].length] ?? ''))) n = tail[1];
  const head = n.match(/^([^\p{Script=Han}\d()（）【】\[\]]{8,})(\p{Script=Han}.*)$/u);
  if (head && /飯|麵|堡|餅|鍋|咖哩|捲|排|湯|餃/.test(head[2]) && han(head[2]) >= 3 && TWO_WORDS.test(head[1].trim().toLowerCase())) n = head[2];
  return n
    .replace(/^[\p{Script=Hangul}\p{Script=Thai}][^\p{Script=Han}]*(?=\p{Script=Han})/u, '')
    .replace(/\s*[(（][A-Za-z][A-Za-z0-9 '’&,.:/+-]{3,}[)）]$/, '')
    .replace(/(?:\s+\d{1,2})?\s+[A-Za-z][A-Za-z0-9 '’&,.:/+-]{4,}$/, '')
    .replace(/[(（][^)）]*$/, '')
    .replace(/(?<=\p{Script=Han})\s*[\p{Script=Hangul}\p{Script=Thai}][\p{Script=Hangul}\p{Script=Thai}\s]*$/u, '')
    .trim();
};

const NOT_FOOD = /自由配|餐盒\d+元|環保餐盒$|[g克]\s*[±+]|袋裝|[1-9]\d入|貓飯|狗飯|\d{8}|微波|調理包|即食包|泡麵碗|\d+入裝|提袋|袋子|塑膠袋|紙袋|購物袋|保溫袋|保冷袋|餐具|餐盒費|紙盒|湯匙|吸管|筷子|訂金|定金|服務費|清潔費|開瓶費|包場|包廂|場地|低消|最低消費|運費|外送費|補差價|差額|押金|會員|儲值|禮券|禮盒|伴手禮|商品卡|兌換|折扣|折價|優惠券|票券|門票|入場|課程|體驗|周邊|馬克杯|隨行杯|環保杯|保溫杯|T恤|帽子|貼紙|海報|明信片|鑰匙圈|公仔|蠟燭|香氛|花束|咖啡豆|濾掛|掛耳|耳掛|茶包|茶葉|半磅|一磅|\d+\s*(?:g|公克|克)\s*(?:包|罐|袋|裝)|冷凍|真空|宅配|團購|年菜|料理包|調理包|醬包|罐裝|整箱|一箱|created by system|測試|請勿|勿點|備註|僅供|停售|完售|公休|設定用|勿上架|純瀏覽|寵物|毛小孩|狗狗|貓咪|員工|加班/i;
const EXTRA = /^(?:加(?!拿大|州|勒比)|換|改|升級|免|不要|續|補|另加|外加|\+|(?:去|少|多)(?:冰|糖|飯|麵|辣|醬|蔥|菜|蛋|肉))|加購|加點|加價|加料|加量|加大|加飯|加麵|加蛋$|升級|續碗|續杯|配料|沾醬|醬料|抹醬|湯底|鍋底|口味選|單加|另購|選配|飯量|辣度|甜度/;
const SHARE = /(?:[2-9]|1\d|[二兩雙三四五六七八九十])\s*(?:人|位)|雙人|情侶|家庭|全家|分享|拼盤|共享|共鍋|合菜|桌菜|派對|歡聚|團體|聚餐|宴|桶餐|全雞|整隻|全鴨|烤全|大份量|盤菜/;
const PER_UNIT = /肉片$|(?<!拌|炒)肉盤$|\/\s*(?:顆|粒|個|串|片|隻|支|兩|斤|100\s*g)|單顆|一顆|每顆|時價|秤重/;

const DRINK_END = /(?:茶|咖啡|拿鐵|美式|摩卡|瑪奇朵|卡布奇諾|卡布|濃縮|鮮奶|牛奶|牛乳|奶綠|奶青|奶昔|果汁|原汁|鮮汁|(?:檸檬|柳橙|蘋果|葡萄|鳳梨|芭樂|西瓜|梅|蔬果|蔓越莓|甘蔗|金桔)汁|豆漿|米漿|豆奶|可可|可樂|雪碧|沙士|汽水|蘇打|氣泡水?|氣泡飲|礦泉水|冰沙|多多|冬瓜露|梅露|歐蕾|特調|飲料?|飲品|啤酒|生啤|清酒|紅酒|白酒|梅酒|燒酒|高粱|威士忌|調酒|氣泡酒|沙瓦|ハイボール|高球|香檳|蜜|檸檬水|冰磚|冷萃|手沖|青檸|冬瓜|檸檬|紅茶|綠茶|奶茶|青茶|烏龍|鐵觀音|普洱|冰飲|熱飲|湯力|琴酒|highball|latte|americano|coffee|espresso|cappuccino|mocha|tea|juice|soda|beer|wine|ale|ipa|lager|stout|coke|sprite|milk|cocktail|mojito|smoothie|瓶|壺)$/i;
const DRINK_IN = /珍珠奶茶|珍珠鮮奶|手沖|冷萃|冰滴|日曬|水洗|蜜處理|單品咖啡|無酒精|酒精濃度|\d{3,4}\s*ml|可口可樂|海尼根|百威|金牌|可爾必思|冰博克/i;
const DRINK_AREA = /飲|茶|咖啡|酒|coffee|tea|drink|beverage|bar|拿鐵|果汁|冰沙|手沖|牛奶|鮮奶|氣泡|beer|wine|特調|奶蓋|歐蕾|多多/i;

const DESSERT = /蛋糕|布丁|冰淇淋|霜淇淋|雪糕|冰棒|聖代|剉冰|刨冰|雪花冰|豆花|仙草凍|愛玉|湯圓|奶酪|奶凍|提拉米蘇|慕斯|泡芙|馬卡龍|餅乾|曲奇|布朗尼|司康|甜甜圈|可麗露|瑪德蓮|費南雪|鬆餅|鯛魚燒|車輪餅|紅豆餅|大福|麻糬|羊羹|銅鑼燒|蛋塔|蛋捲|蛋撻|舒芙蕾|巴斯克|千層(?!麵|蛋餅|肉|酥)|塔$|芋圓|芒果糯米|紅豆湯|綠豆湯|燒仙草|花生湯|銀耳|巧克力|冰粉|甜湯|戚風|磅蛋糕|肉桂捲|可頌$|gelato|cake|cookie|pudding|ice cream|waffle|brownie|tiramisu|scone/i;
const DESSERT_AREA = /甜|蛋糕|冰品|dessert|sweet|cake|烘焙|麵包|點心坊|冰淇淋|鬆餅|司康|可頌|伴手/i;

const SIDE = /小菜|滷蛋|茶葉蛋|荷包蛋|溫泉蛋|溏心蛋|皮蛋|豆干|海帶|豆腐$|泡菜$|燙青菜|青菜|時蔬|高麗菜$|花椰菜|空心菜|地瓜葉|薯條|薯餅|薯球|地瓜條|地瓜球|雞塊|雞米花|洋蔥圈|熱狗|甜不辣|百頁|貢丸$|魚丸$|米血|雞屁股|雞心|串$|手羽|炸物$|魷魚圈|花枝丸|蝦餅|春捲|蘿蔔糕|蔥油餅|抓餅|韭菜盒|刈包|割包|包子|饅頭|燒賣|小籠包|湯包|餃子$|毛豆|沙拉$|薯泥|濃湯$|味噌湯|蛋花湯|貢丸湯|魚丸湯|餛飩湯|丸湯|紫菜湯|酸辣湯|白飯|白米飯|冷盤|涼拌|黃瓜|木耳|花生$|筍|鴨血|豬血糕|油豆腐|豆皮|秋葵|山藥|玉米筍?$|玉子燒|蒸蛋|茶碗蒸|魚板|蟹肉棒|生魚片|刺身|手卷|手捲|軍艦|關東煮|握壽司|起司條|杏鮑菇|四季豆|鹹酥雞|雞皮|雞胗|鴨翅|鴨頭|雞爪|鳳爪|豬耳|牛肚$|豬腸|大腸頭|香腸$|麵包$|麵線糊$/;

type Rule = [Style, RegExp];
const MAIN: Rule[] = [
  ['breakfast', /蛋餅|厚片|滿福/],
  ['burger', /漢堡(?!排|肉$|扒)|(?:雞|牛|豬|魚|蝦|排|腿|蛋|堡|起司|培根|鱈|菇|花生|辣|酪|司|烤|炸|脆|肉|厚)堡|潛艇|米堡|burger|熱壓|帕尼尼|panini|三明治|sandwich|貝果|bagel|捲餅|wrap|堡$|可頌(?=.*(?:蛋|雞|牛|豬|火腿|培根|鮭|起司))|佛卡夏|夏巴塔|巧巴達/i],
  ['hotpot', /(?:小火鍋|獨享鍋|年糕鍋|火鍋|涮涮鍋|涮鍋|壽喜燒|鴛鴦鍋|麻辣鍋|臭臭鍋|石頭鍋|泡菜鍋|牛奶鍋|海鮮鍋|咖哩鍋|昆布鍋|番茄鍋|豆腐鍋|豆腐煲|部隊鍋|羊肉爐|薑母鴨|麻油雞(?!飯|湯|麵)|燒酒雞|個人鍋|雞湯鍋|豬肉鍋|牛肉鍋|羊肉鍋|(?:豚|牛|雞|豬|羊|魚|菇|蔬|辣|鮮|湯|菜|奶|噌)鍋)(?:$|[(（\s/-])/],
  ['noodle', /拉麵|烏龍麵|烏冬|蕎麥麵|牛肉麵|鍋燒|意麵|擔仔麵|擔擔麵|陽春麵|麻醬麵|乾麵|湯麵|炒麵|涼麵|拌麵|冷麵|刀削麵|板條|粄條|河粉|米粉|冬粉|粿仔|米苔目|麵線|麵疙瘩|雞絲麵|泡麵|米線|鴨肉麵|鵝肉麵|排骨麵|雞腿麵|餛飩麵|鐵板麵|麵食|炸醬麵|辣醬麵|(?:肉|魚|蝦|雞|鴨|鵝|排|腿|筋|羹|焿|絲|菇|菜|醬|辣|香|鮮|肚|腸|骨|蛋|丸|喜|茄|牌|沙|燴|炒)麵(?!包|茶|糊|衣|筋|粉)|(?<![白加換點工選])[\p{Script=Han}]麵$|pho|udon|ramen|soba/iu],
  ['japanese', /丼|定食|御膳|蓋飯|親子丼|鰻魚飯|鰻重|壽司(?:套餐|組合|拼盤|便當|盛合)|散壽司|海鮮丼|咖哩飯|咖哩(?:雞|豬|牛|羊|海鮮|蔬|烏龍|蛋包)?$|咖喱飯|蛋包飯|御飯糰|大阪燒|廣島燒|釜飯/],
  ['rice', /便當|飯包|餐盒|(?:滷肉|魯肉|肉燥|控肉|焢肉|爌肉|雞肉|火雞肉|豬腳|排骨|雞腿|燒肉|烤肉|牛肉|豬肉|羊肉|鴨肉|鵝肉|燒臘|叉燒|油雞|三寶|燒鴨|海南雞|打拋|炒|燴|拌|石鍋|鐵板|簡餐|泡|油|鹹|碗粿)飯|炒飯|燴飯|拌飯|[\p{Script=Han}]飯(?!糰|店|湯|後|前|友|量|包)|粥|米糕|油飯|筒仔米糕|飯捲|海苔飯|飯糰/u],
  ['western', /義大利麵|義麵|燉飯|千層麵|筆管麵|寬扁麵|天使麵|通心麵|焗烤|焗飯|披薩|比薩|pizza|pasta|spaghetti|risotto|排餐|牛排|豬排(?!飯|丼|咖哩|堡|蛋|三明治|吐司|鍋|麵)|羊排|魚排餐|雞腿排(?!飯|便當|堡|丼)|肋眼|菲力|沙朗|紐約客|丁骨|戰斧|牛小排|豬肋排|肋排|歐姆蛋|烘蛋|早午餐|brunch|steak|taco|塔可|墨西哥捲|quesadilla|burrito|烤雞|薯泥牛/i],
  ['breakfast', /蛋餅|(?:蛋|肉|起司|火腿|培根|鮪魚|燻雞|雞|豬|牛|里肌|薯餅|總匯|花生|排)(?:[^\s]{0,3})(?:吐司|土司)|總匯|燒餅|(?:粉漿|千層)蛋餅|早餐|盤餐|飯糰|可朗芙/],
  ['soup', /肉羹|魚羹|花枝羹|魷魚羹|魷魚焿|土魠魚羹|肉焿|(?:牛肉|羊肉|雞|牛雜|豬腳|海鮮|魚|排骨|四神)湯(?=.*(?:套餐|飯|麵))|豆漿鍋|水餃|鍋貼|煎餃|抄手|湯餃/],
  ['light', /健康餐|輕食餐|(?:雞|牛|豬|魚|鮭|蝦|菇|溫|主餐|烤|腿|胸)[^\s]{0,4}沙拉|沙拉(?:碗|盤|餐)|poke|波奇|水煮餐|能量碗|餐碗|藜麥/i],
  ['set', /套餐|(?:個人|單人|1人|一人|獨享|商業午|午間|經典|主|特|A|B|C|號)餐$|組合餐|超值餐/]
];
const MAIN_AREA = /主食|主餐|飯|麵|便當|丼|定食|鍋|排餐|套餐|漢堡|三明治|蛋餅|吐司|義大利|燉飯|早午餐|brunch|咖哩|粥|main|簡餐|堡|鐵板|焗烤|披薩|pizza|貝果|捲餅|餐點/i;
const NOT_MAIN_AREA = /小菜|配料|加購|加點|加價|附餐|副餐|升級|點心|炸物|單點類|小點|小食|前菜|開胃|side|snack|appetizer|串|涮|火鍋料|食材|肉盤|菜盤|海鮮盤|丸|滷味|醬|調味|兒童|kids|單品|肉品|配菜|食品|生鮮|熱炒|快炒|料理$|下酒|一品|麵包/i;

// Which price a line is: many shops keep a second list for the delivery apps.
export type Channel = 'any' | 'delivery' | 'takeout' | 'dine-in';
export const channelOf = (rawName: string, rawArea: string): Channel => {
  const s = `${tidy(rawArea)} ${tidy(rawName)}`;
  const out = /外送|外賣|\bDEL\b|DEL-|uber|foodpanda|熊貓|吳柏毅|\bUE\b|\bFP\b/i.test(s);
  const take = /外帶|自取|to ?go/i.test(s);
  const here = /內用/.test(s);
  if (+out + +take + +here !== 1) return 'any';
  return out ? 'delivery' : take ? 'takeout' : 'dine-in';
};

export interface Read { name: string; kind: Kind; style?: Style }

export function readDish(rawName: string, rawArea: string, price: number, type = 'item'): Read {
  // 三明治45 at $45 is a 三明治.
  const name = chinese(dishName(chinese(tidy(rawName)))).replace(new RegExp(`(?<=\\p{Script=Han})\\s*\\$?${price}元?$`, 'u'), '');
  const area = tidy(rawArea);
  const is = (kind: Kind, style?: Style): Read => ({ name, kind, ...(style ? { style } : {}) });
  if (!name || name.length > 26 || !/[\p{L}]/u.test(name)) return is('other');
  // A section's title, or a box of anything.
  if (/系列$|類$/.test(name) || /^[A-Z\d]?\s*套?餐\s*[-(（]/.test(name) || /^(?:餐盒|便當|套餐|飯|麵|主食|主餐|鍋物?|飯類|麵類|排餐|早餐|早午餐|漢堡|吐司|簡餐|定食)$/.test(name)) return is('other');
  if (NOT_FOOD.test(name) || /袋|周邊|商品|咖啡豆|禮盒|冷凍|宅配|年菜|預訂|預購|零售|超市|優惠價|勿點|勿上架|勿下單|created by/i.test(area)) return is('other');
  if (EXTRA.test(name) || /加購|加點|加價|配料|升級|沾醬|醬料|抹醬|^醬/.test(area)) return is('extra');
  // The dish without its bracketed notes: 牛肉麵(附小菜) is a noodle, not a side.
  const bare = name.replace(/[(（[【].*?[)）\]】]/g, '').replace(/\s*(?:大|中|小|特大)$/, '').trim() || name;
  const main = MAIN.find(([, re]) => re.test(bare));
  const setMeal = type === 'combo' || /套餐|定食|便當/.test(bare);
  if (!setMeal && DRINK_END.test(bare) && !(main && !DRINK_AREA.test(area))) return is('drink');
  if (DRINK_IN.test(name) && !main) return is('drink');
  if (DRINK_AREA.test(area) && !MAIN_AREA.test(area) && (!main || main[0] === 'set')) return is('drink');
  if (DESSERT.test(bare) && !/鹹|雞|牛|豬|火腿|培根|鮪|鮭|早午餐|套餐|德腸/.test(bare)) return is('dessert');
  if (DESSERT_AREA.test(area) && !main) return is('dessert');
  // Sweet toast is a snack.
  if (/(?:奶酥|果醬|巧克力|花生|煉乳|砂糖|黑糖|蜂蜜|草莓|藍莓|奶油|芋泥|芋頭|抹茶|榛果|肉桂|焦糖|椰香|香蒜|大蒜)[^雞牛豬蛋肉魚蝦腿起司]{0,4}(?:厚片|吐司|土司|貝果|丹麥|烤餅|鬆餅堡?|捲餅)/.test(bare) && !/雞|牛|豬|蛋|肉|魚|蝦|火腿|培根/.test(bare)) return is('dessert');
  if (PER_UNIT.test(name)) return is('side');
  if (/兒童|寶寶|kids/i.test(name + area)) return is('other');
  if (main && SHARE.test(bare + area) && !/一人|單人|個人|1人/.test(bare)) return is('share');
  if (!main) return is(SIDE.test(bare) || NOT_MAIN_AREA.test(area) ? 'side' : 'other');
  if (!setMeal && NOT_MAIN_AREA.test(area)) return is('side');
  if (!setMeal && SIDE.test(bare) && !['noodle', 'rice', 'hotpot', 'japanese'].includes(main[0])) return is('side');
  if (/^(?:白|香)?(?:米)?飯$|^(?:白|五穀|糙米|紫米|玄米)飯$|麵包$/.test(bare)) return is('side');
  // 5號餐, F套餐, 每日特餐: a name that doesn't say what is on the plate.
  if (main[0] === 'set' && (bare.replace(/[A-Za-z\d\s._-]|套餐|特餐|號|餐|組合|超值|每日|今日|本日|主廚|招牌|經典|精選|商業|午間|豪華|人氣|經濟|優惠|特惠|超級|活力|元氣|幸福|熱飲|冷飲|午|歐式|法式|德式|日式|中式|美式|英式|韓式|台式|港式|單人|個人|獨享|早|午|晚|[一二三四五六七八九十]|附.*$|含.*$/g, '').match(/\p{Script=Han}/gu)?.length ?? 0) < 2)
    return is('other');
  // A bare cut of meat at a small price goes on something else.
  if (main[0] === 'western' && !setMeal && price < 110 && /(?:豬排|雞腿排|魚排|烤雞|歐姆蛋|烘蛋)$/.test(bare)) return is('side');
  if (main[0] === 'set' && !MAIN_AREA.test(area) && type !== 'combo') return is('other');
  // Below what a meal costs it is a part of one; far above, it is a table's.
  if (price < 45) return is('side', main[0]);
  if (price > (main[0] === 'western' || main[0] === 'japanese' || main[0] === 'set' ? 1500 : 600)) return is('share', main[0]);
  return is('main', main[0]);
}
