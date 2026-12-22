/** 言語判定(JA / EN)と英語コピー。日本語文言が変わっていないことも固定する */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANG_KEY, STAGE_EN, detectLang, explicitLang, langFromLocale, stageText } from '../src/core/i18n.ts';
import { REVIEWS } from '../src/core/scoring.ts';
import { STAGES } from '../src/core/stages.ts';

test('detectLang: ?lang= が最優先', () => {
  assert.equal(detectLang({ search: '?lang=en', stored: 'ja', navigatorLang: 'ja-JP' }), 'en');
  assert.equal(detectLang({ search: '?foo=1&lang=ja', stored: 'en', navigatorLang: 'en-US' }), 'ja');
  assert.equal(detectLang({ search: '?lang=EN' }), 'en');
});

test('detectLang: ?lang= が無効なら保存済みの手動設定、次にブラウザ言語', () => {
  assert.equal(detectLang({ search: '?lang=fr', stored: 'en', navigatorLang: 'ja-JP' }), 'en');
  assert.equal(detectLang({ search: '', stored: 'ja', navigatorLang: 'en-US' }), 'ja');
  assert.equal(detectLang({ search: '', stored: 'xx', navigatorLang: 'en-US' }), 'en');
  assert.equal(detectLang({ search: '', stored: null, navigatorLang: 'en-US' }), 'en');
  assert.equal(detectLang({ search: '', stored: null, navigatorLang: 'ja-JP' }), 'ja');
  assert.equal(detectLang({ search: '', stored: null, navigatorLang: 'ja' }), 'ja');
  assert.equal(detectLang({ search: '', stored: null, navigatorLang: 'fr-FR' }), 'en');
  assert.equal(detectLang({ search: '', stored: null, navigatorLang: 'jav' }), 'en');
});

test('detectLang: navigator が無い環境(Node など)は ja', () => {
  assert.equal(detectLang({ search: null, stored: null, navigatorLang: null }), 'ja');
});

test('explicitLang: 手動指定が無ければ null(Playables の言語に追従できる)', () => {
  assert.equal(explicitLang({ search: '', stored: null }), null);
  assert.equal(explicitLang({ search: '?lang=en', stored: null }), 'en');
  assert.equal(explicitLang({ search: '', stored: 'ja' }), 'ja');
});

test('langFromLocale: Playables の言語コードを ja / en に丸める', () => {
  assert.equal(langFromLocale('ja'), 'ja');
  assert.equal(langFromLocale('ja-JP'), 'ja');
  assert.equal(langFromLocale('en'), 'en');
  assert.equal(langFromLocale('ko'), 'en');
  assert.equal(langFromLocale(null), 'en');
});

test('グローバルの location / localStorage / navigator も読む', () => {
  const g = globalThis as any;
  const saved = { location: g.location, localStorage: g.localStorage, navigator: Object.getOwnPropertyDescriptor(g, 'navigator') };
  const define = (key: string, value: unknown) => Object.defineProperty(g, key, { value, configurable: true, writable: true });
  try {
    define('location', { search: '' });
    define('localStorage', { getItem: (k: string) => (k === LANG_KEY ? 'en' : null) });
    define('navigator', { language: 'ja-JP' });
    assert.equal(detectLang(), 'en');
    define('localStorage', { getItem: () => { throw new Error('blocked'); } });
    assert.equal(detectLang(), 'ja');
    define('navigator', { language: 'en-US' });
    assert.equal(detectLang(), 'en');
    define('location', { search: '?lang=ja' });
    assert.equal(detectLang(), 'ja');
  } finally {
    if (saved.location === undefined) delete g.location; else define('location', saved.location);
    if (saved.localStorage === undefined) delete g.localStorage; else define('localStorage', saved.localStorage);
    if (saved.navigator) Object.defineProperty(g, 'navigator', saved.navigator); else delete g.navigator;
  }
});

test('全ステージに空でない英語の名前・サブタイトル・注文客がある', () => {
  assert.deepEqual(Object.keys(STAGE_EN).map(Number), STAGES.map((st) => st.id));
  for (const stage of STAGES) {
    const en = stageText(stage, 'en');
    for (const text of [en.name, en.subtitle, en.customer]) assert.ok(text.trim().length > 0, `stage ${stage.id}`);
  }
  assert.deepEqual(
    STAGES.map((st) => stageText(st, 'en')),
    [
      { name: 'Downtown Steep Hill', subtitle: 'Tear down the hill and smash through terrace cafes', customer: 'Marco Down the Hill' },
      { name: 'Shrine Torii Stairs', subtitle: 'Start inside the shrine and blast down torii stone steps', customer: 'Shrine Priest' },
      { name: 'Castle Town Mega Jump', subtitle: 'Race the castle town and leap the gate for the King', customer: 'The Castle King' },
    ],
  );
});

test('日本語のステージ文言は 1 文字も変わっていない', () => {
  for (const stage of STAGES) {
    const ja = stageText(stage, 'ja');
    assert.equal(ja.name, stage.name);
    assert.equal(ja.subtitle, stage.subtitle);
    assert.equal(ja.customer, stage.customer);
  }
  assert.deepEqual(
    STAGES.map((st) => [st.name, st.subtitle, st.customer]),
    [
      ['ダウンタウン急坂', '急な坂道とテラス席を突っ切る王道コース', '坂の下のマルコ'],
      ['神社の参道石段', '神社の境内からスタート！鳥居と石段を駆け下りろ', '参道下の神主さん'],
      ['王都城下町メガジャンプ', '城下町を爆走！城門を越えて王様へ届けろ', 'お城の王様'],
    ],
  );
});

test('全レビューに空でない英語がある', () => {
  for (const [key, pool] of Object.entries(REVIEWS)) {
    assert.ok(pool.length > 0, key);
    for (const review of pool) {
      assert.ok(review.en.trim().length > 0, `${key}: ${review.ja}`);
      assert.notEqual(review.en, review.ja);
      assert.doesNotMatch(review.en, /[\u3040-\u30ff\u4e00-\u9fff]/, `${key}: 英語に日本語が混ざっている`);
    }
  }
});

const JA_REVIEWS: Record<string, string[]> = {
  arrested: [
    'パトカーのサイレン聞こえたけど、もしかしてうちの配達員？',
    '目の前で両脇抱えられて連れてかれた。ピザどうなるのこれ。',
    '歩道まで突っ込むからだよ。保釈されたらまた届けて。',
    '警察の人のほうがピザより速く到着してた。',
  ],
  fired: [
    'ピザ全部ばら撒いたって店長から電話きた。もう来なくていいってさ。',
    'ハンドル切りすぎだよ！道路にピザ10枚落ちてたぞ。',
    '届いたのは空の荷台とクビ通知だけだった。腹減った。',
    '横移動激しすぎ。店長ブチギレてたよ。',
  ],
  shockedWin: [
    '電線でバチバチになってたのに、ピザだけ綺麗に届いた。すごい。',
    '配達員さん黒焦げだったけど、ピザはちょうどいい焼き加減だった。',
    '空中で感電してたの丸見えだったよ。よく届いたねこれ。',
  ],
  shockedMiss: [
    '電線に引っかかってビリビリしてるの見えたよ。ピザは諦めます。',
    '空でバチバチ光って落ちていった。大丈夫そ？',
  ],
  chaos: [
    '配達員が屋根まで吹っ飛んだけど、ピザは無傷。最高。',
    '玄関開けたらピザと配達員が同時に降ってきた。ちゃんとアツアツ。',
    'チーズめっちゃ寄ってたけど、今までの配達で一番おもしろかった。',
    '家の前が大惨事なのに、ピザだけ綺麗に置いてあるのすごい。',
    'バイク燃えてたけど時間通り。また頼みます。',
  ],
  bullseye: [
    '玄関マットのど真ん中にビタ止め。どうやったのこれ。',
    'ドア開ける前にピンポイントで届いてた。プロすぎる。',
    '一ミリもズレてない。ちょっと引いた。',
  ],
  delivered: [
    '箱ちょっとベコベコだけど味は最高。しかも速い。',
    '勢いよく飛んできたけど、美味しかったのでよし。',
    '頼んで20秒で着いた。どうなってるんだこの店。',
  ],
  close: [
    '惜しい！植え込みに刺さってたけど、ちゃんと回収した。',
    'あと2メートル！玄関の前で止まってほしかった。',
    '隣の家の前に落ちてる。取りに行ってくる。',
  ],
  miss: [
    'ピザどこ行った？坂の上で派手な音だけ聞こえたんだけど。',
    'ずっと待ってるのに来ない。さっき空を飛んでたのは見えた。',
    '玄関の前、誰もいないしピザもない。お腹すいた。',
  ],
};

test('日本語のレビュー文は 1 文字も変わっていない', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(REVIEWS).map(([key, pool]) => [key, pool.map((r) => r.ja)])),
    JA_REVIEWS,
  );
});
