/** 着地判定・スコア・★・顧客レビュー(DOM 非依存の純粋ロジック) */

export type Zone = 'bullseye' | 'delivered' | 'close' | 'miss';

export const ZONE_RADIUS = { bullseye: 1.35, delivered: 3.8, close: 8 } as const;
/** これより高い所(屋根の上など)に残った箱は届いた扱いにしない */
export const MAX_DOORSTEP_HEIGHT = 2.2;

export interface BoxLanding {
  /** マット中心からの水平距離 */
  dist: number;
  /** 路面からの高さ */
  height: number;
}

export function boxZone(box: BoxLanding): Zone {
  if (!Number.isFinite(box.dist) || box.height > MAX_DOORSTEP_HEIGHT) return 'miss';
  if (box.dist <= ZONE_RADIUS.bullseye) return 'bullseye';
  if (box.dist <= ZONE_RADIUS.delivered) return 'delivered';
  if (box.dist <= ZONE_RADIUS.close) return 'close';
  return 'miss';
}

export interface RunFacts {
  boxes: BoxLanding[];
  tricks: string[];
  /** CANNON せず家や車に激突した(手動の CANNON なら false) */
  crashed: boolean;
  riderOnRoof: boolean;
  /** 高く飛びすぎて電線で感電した */
  shocked?: boolean;
  /** 通行人を撥ねて警察に連行された */
  arrested?: boolean;
  /** ピザを全部落として店長にクビにされた */
  fired?: boolean;
  time: number;
  parTime: number;
}

export interface RunResult {
  zone: Zone;
  success: boolean;
  stars: 1 | 2 | 3 | 4 | 5;
  score: number;
  headline: string;
  /** 玄関エリア内(bullseye + delivered)の枚数 */
  deliveredBoxes: number;
  bullseyeBoxes: number;
  closeBoxes: number;
  chaos: boolean;
  shocked: boolean;
  arrested: boolean;
  fired: boolean;
}

/** ど真ん中1枚とこのどれかを同時に決めると★5 */
const STAR5_TRICKS = ['SKY CANNON!', 'AIRMAIL PIZZA!', 'ROOFTOP RIDER!'];

export function judge(facts: RunFacts): RunResult {
  // 逮捕されたら箱がどこにあっても配達は打ち切り
  if (facts.arrested) {
    return { zone: 'miss', success: false, stars: 1, score: 0, headline: 'ARRESTED!', deliveredBoxes: 0, bullseyeBoxes: 0, closeBoxes: 0, chaos: false, shocked: facts.shocked === true, arrested: true, fired: false };
  }
  if (facts.fired) {
    return { zone: 'miss', success: false, stars: 1, score: 0, headline: 'FIRED!', deliveredBoxes: 0, bullseyeBoxes: 0, closeBoxes: 0, chaos: false, shocked: facts.shocked === true, arrested: false, fired: true };
  }
  const zones = facts.boxes.map(boxZone);
  const bullseyeBoxes = zones.filter((z) => z === 'bullseye').length;
  const deliveredBoxes = bullseyeBoxes + zones.filter((z) => z === 'delivered').length;
  const closeBoxes = zones.filter((z) => z === 'close').length;
  const zone: Zone = bullseyeBoxes > 0 ? 'bullseye' : deliveredBoxes > 0 ? 'delivered' : closeBoxes > 0 ? 'close' : 'miss';
  const success = zone === 'bullseye' || zone === 'delivered';
  const uniqueTricks = new Set(facts.tricks).size;
  // ライダーが大破・屋根乗りするほど暴れた配達(見出し・レビュー・ボーナス用。★は腕前で決める)
  const shocked = facts.shocked === true;
  const chaos = facts.crashed || facts.riderOnRoof || uniqueTricks >= 5 || (success && shocked);

  let stars: RunResult['stars'];
  if (zone === 'miss') stars = 1;
  else if (zone === 'close') stars = 2;
  // CANNON せず激突だけで届いた奇跡は★3止まり
  else if (facts.crashed) stars = 3;
  else {
    const styled = STAR5_TRICKS.some((name) => facts.tricks.includes(name));
    if ((bullseyeBoxes >= 2 && deliveredBoxes >= 6) || (bullseyeBoxes >= 1 && styled)) stars = 5;
    else if (bullseyeBoxes >= 1 || deliveredBoxes >= 4) stars = 4;
    else stars = 3;
  }

  const base = { bullseye: 5000, delivered: 3000, close: 800, miss: 0 }[zone];
  const boxScore = bullseyeBoxes * 800 + (deliveredBoxes - bullseyeBoxes) * 500 + closeBoxes * 100;
  const trickScore = uniqueTricks * 400;
  const timeBonus = success ? Math.round(Math.max(0, facts.parTime + 6 - facts.time) * 100) : 0;
  const chaosBonus = success && chaos ? 1500 : 0;
  const score = base + boxScore + trickScore + timeBonus + chaosBonus;

  let headline: string;
  if (success && shocked) headline = 'SHOCK DELIVERY!';
  else if (success && chaos) headline = 'CHAOS DELIVERY!';
  else if (zone === 'bullseye') headline = 'BULLSEYE DOORSTEP!';
  else if (zone === 'delivered') headline = 'DELIVERED!';
  else if (zone === 'close') headline = 'CLOSE CALL!';
  else headline = 'DELIVERY FAILED';

  return { zone, success, stars, score, headline, deliveredBoxes, bullseyeBoxes, closeBoxes, chaos, shocked, arrested: false, fired: false };
}

export interface Review {
  ja: string;
  en: string;
  badge: string;
}

export const REVIEWS: Record<'arrested' | 'fired' | 'shockedWin' | 'shockedMiss' | 'chaos' | 'bullseye' | 'delivered' | 'close' | 'miss', Review[]> = {
  arrested: [
    { ja: 'パトカーのサイレン聞こえたけど、もしかしてうちの配達員？', en: 'Heard police sirens outside. Please tell me that\'s not my delivery guy.', badge: 'BUSTED' },
    { ja: '目の前で両脇抱えられて連れてかれた。ピザどうなるのこれ。', en: 'Watched two officers carry him off by the armpits. What happens to my pizza now?', badge: 'ARRESTED' },
    { ja: '歩道まで突っ込むからだよ。保釈されたらまた届けて。', en: 'That\'s what you get for driving on the sidewalk. Deliver again once you make bail.', badge: 'NO BAIL' },
    { ja: '警察の人のほうがピザより速く到着してた。', en: 'The police showed up faster than the pizza.', badge: 'POLICE FASTER' },
  ],
  fired: [
    { ja: 'ピザ全部ばら撒いたって店長から電話きた。もう来なくていいってさ。', en: 'The manager called: you spilled every single pizza. Don\'t bother coming back.', badge: 'FIRED' },
    { ja: 'ハンドル切りすぎだよ！道路にピザ10枚落ちてたぞ。', en: 'You swerved way too much! There were 10 pizzas lying in the road.', badge: 'YOU\'RE FIRED' },
    { ja: '届いたのは空の荷台とクビ通知だけだった。腹減った。', en: 'All I got was an empty rack and a pink slip. I\'m starving.', badge: 'NO PIZZA LEFT' },
    { ja: '横移動激しすぎ。店長ブチギレてたよ。', en: 'Way too much side-to-side. The manager is losing it.', badge: 'TERMINATED' },
  ],
  shockedWin: [
    { ja: '電線でバチバチになってたのに、ピザだけ綺麗に届いた。すごい。', en: 'He was getting fried on the power lines, yet the pizza arrived spotless. Wow.', badge: 'SHOCK DELIVERY' },
    { ja: '配達員さん黒焦げだったけど、ピザはちょうどいい焼き加減だった。', en: 'The courier was crispy, but the pizza came out perfectly done.', badge: 'WELL DONE' },
    { ja: '空中で感電してたの丸見えだったよ。よく届いたねこれ。', en: 'I saw him get zapped mid-air. How did this even arrive?', badge: 'HIGH VOLTAGE' },
  ],
  shockedMiss: [
    { ja: '電線に引っかかってビリビリしてるの見えたよ。ピザは諦めます。', en: 'Saw him tangled in the wires, buzzing like a light show. I\'ll give up on the pizza.', badge: 'ZAPPED' },
    { ja: '空でバチバチ光って落ちていった。大丈夫そ？', en: 'He lit up the sky with sparks and then dropped. Is he okay?', badge: 'HIGH VOLTAGE' },
  ],
  chaos: [
    { ja: '配達員が屋根まで吹っ飛んだけど、ピザは無傷。最高。', en: 'The courier flew onto my roof, but the pizza is untouched. Perfect.', badge: 'LEGENDARY SERVICE' },
    { ja: '玄関開けたらピザと配達員が同時に降ってきた。ちゃんとアツアツ。', en: 'Opened the door and the pizza and the courier fell from the sky together. Still piping hot.', badge: 'BEST SHOW EVER' },
    { ja: 'チーズめっちゃ寄ってたけど、今までの配達で一番おもしろかった。', en: 'The cheese was all bunched up, but it\'s the most fun delivery I\'ve ever had.', badge: '10/10 CINEMA' },
    { ja: '家の前が大惨事なのに、ピザだけ綺麗に置いてあるのすごい。', en: 'My front yard is a disaster zone, yet the pizza is sitting there perfectly. Respect.', badge: 'TRUE PROFESSIONAL' },
    { ja: 'バイク燃えてたけど時間通り。また頼みます。', en: 'The bike was on fire, but it was right on time. Ordering again.', badge: 'WORTH IT' },
  ],
  bullseye: [
    { ja: '玄関マットのど真ん中にビタ止め。どうやったのこれ。', en: 'Landed dead center on the doormat. How did you even do that?', badge: 'PINPOINT AIRMAIL' },
    { ja: 'ドア開ける前にピンポイントで届いてた。プロすぎる。', en: 'It was already on the doorstep before I opened the door. Total pro.', badge: 'SNIPER DELIVERY' },
    { ja: '一ミリもズレてない。ちょっと引いた。', en: 'Not one millimeter off. Kind of creeped me out.', badge: 'BULLSEYE' },
  ],
  delivered: [
    { ja: '箱ちょっとベコベコだけど味は最高。しかも速い。', en: 'The box is a little dented, but the taste is top-notch. And so fast.', badge: 'HOT & FLYING' },
    { ja: '勢いよく飛んできたけど、美味しかったのでよし。', en: 'It came flying in hard, but it was delicious, so we\'re good.', badge: 'NO QUESTIONS' },
    { ja: '頼んで20秒で着いた。どうなってるんだこの店。', en: 'Arrived 20 seconds after I ordered. What is going on at this place?', badge: 'SUPER FAST' },
  ],
  close: [
    { ja: '惜しい！植え込みに刺さってたけど、ちゃんと回収した。', en: 'So close! It was stuck in the hedge, but I rescued it.', badge: 'SO CLOSE' },
    { ja: 'あと2メートル！玄関の前で止まってほしかった。', en: 'Just two meters off! I wanted it to stop right at the door.', badge: 'ALMOST THERE' },
    { ja: '隣の家の前に落ちてる。取りに行ってくる。', en: 'It landed in front of the neighbor\'s house. Going to go grab it.', badge: 'NEIGHBOR WINS' },
  ],
  miss: [
    { ja: 'ピザどこ行った？坂の上で派手な音だけ聞こえたんだけど。', en: 'Where did my pizza go? All I heard was a huge crash up the hill.', badge: 'WHERE PIZZA?' },
    { ja: 'ずっと待ってるのに来ない。さっき空を飛んでたのは見えた。', en: 'Been waiting forever and nothing. I did see something flying across the sky earlier.', badge: 'LOST IN FLIGHT' },
    { ja: '玄関の前、誰もいないしピザもない。お腹すいた。', en: 'No courier, no pizza at my door. I\'m so hungry.', badge: 'STILL HUNGRY' },
  ],
};

export function pickReview(result: Pick<RunResult, 'zone' | 'success' | 'chaos'> & { shocked?: boolean; arrested?: boolean; fired?: boolean }, random: () => number = Math.random): Review {
  const key = result.arrested ? 'arrested' : result.fired ? 'fired' : result.shocked ? (result.success ? 'shockedWin' : 'shockedMiss') : result.success && result.chaos ? 'chaos' : result.zone;
  const pool = REVIEWS[key];
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!;
}
