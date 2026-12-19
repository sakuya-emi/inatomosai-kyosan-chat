// 人工無能マッチャーのテスト: node tests/matcher.test.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { KYOSAN_INTENTS } = require("../data.js");
const matcher = require("../matcher.js");

// [質問, 期待するintent id] 言い回しのゆれ・雑な聞き方を含む
const cases = [
  ["依頼状を郵送するときは何を送る？", "mailing-request"],
  ["協賛金の受け取り日が決まったらどうする？", "receive-money-visit"],
  ["紹介された企業を追加してもいい？", "add-company"],
  ["掲載のお礼に決まった定型文はある？", "thank-you-message"],
  ["パンフレットに広告が見当たらない", "ad-not-found"],
  ["大学とつながりのある企業はどう連絡する？", "university-first"],
  ["メールで依頼するときは何を送る？", "mail-request-set"],
  ["広告なし協賛でもいい？", "no-ad-sponsor"],
  ["名刺が見つからない", "contact-handover"],
  ["開催1か月前は何を確認する？", "progress-check"],
  ["大学に近い企業の方がいいのかな？", "company-distance"],
  ["協賛企業の選び方は？", "find-companies"],
  ["企業に何渡したら良い？", "visit-items"],
  ["協賛で貰った物はどんな使い方されるの？", "goods-usage"],
  ["自治会って何する団体？", "jichikai-purpose"],
  ["選挙いつあるの", "election"],
  ["会費いくら払ってる？", "jichikai-budget"],
  ["総会って何するの", "soukai"],
  ["備品借りたいんだけど", "equipment"],
  ["自治会室の備品を借りるには？", "equipment"],
  ["自治会の規則はどこで読める？", "jichikai-handover"],
  ["自治会会則はどこで読める？", "jichikai-handover"],
  ["引き継ぎ資料はどこ？", "where-materials"],
  ["年間の行事は？", "annual-events"],
  ["稲友祭のSNS投稿や当日の写真はどの部署？", "publicity-operation"],
  ["自治会の会長になる人はどうやって決める？", "election"],
  ["業者から請求書が届いた。どうやって支払う？", "vendor-payment"],
  ["装飾部署の仕事は？", "decoration-operation"],
  ["自治会が一年間に開く行事を時期順に教えて", "annual-events"],
  ["春部署って何やるの", "spring-dept"],
  ["内閣って何？", "cabinet"],
  ["領収書どうすればいい", "accounting-rules"],
  ["稲友祭の部署って何がある", "inatomosai-depts"],
  ["自治会入りたい", "join-jichikai"],
  ["役員って何人いるの", "officers"],
  ["年間行事教えて", "annual-events"],
  ["会則どこで見れる", "jichikai-handover"],
  ["協賛部署の仕事って何するの？", "duties"],
  ["年間スケジュール教えて", "schedule"],
  ["一年の流れは", "schedule"],
  ["最初に何すればいい", "first-steps"],
  ["資料どこにある", "where-materials"],
  ["引き継ぎ資料の場所", "where-materials"],
  ["メール送るときBCC誰", "mail-manual"],
  ["電話のかけ方", "phone-manual"],
  ["協賛企業どう探す", "find-companies"],
  ["NGの会社どこで見る", "ng-companies"],
  ["アポどう取る", "appointment"],
  ["訪問なに持ってく", "visit-items"],
  ["持ち物リスト", "visit-items"],
  ["遅刻しそう", "visit-cancel"],
  ["掲載料いくら？", "rates"],
  ["1ページ何円", "rates"],
  ["振込先まちがえたかも", "bank-transfer"],
  ["口座番号どこで確認", "bank-transfer"],
  ["契約書どうする", "contract"],
  ["領収書の発行", "invoice-receipt"],
  ["依頼状チェックポイント", "request-letter"],
  ["現金と物品の協賛の違い", "cash-vs-goods"],
  ["パンフの広告データ来てないんだけど催促どうする", "ad-data-late"],
  ["広告データ確認は何日くらい", "ad-check-period"],
  ["企業名の表記確認", "company-name"],
  ["協賛ボードいつ作る", "sponsor-board"],
  ["協賛品届いたらどうする", "goods-management"],
  ["協賛品を景品に使っていい？", "goods-use"],
  ["当日の仕事は", "festival-day"],
  ["お礼状いつ送る", "thank-you"],
  ["報告書の作り方", "report"],
  ["企業一覧の数が資料で違う", "list-mismatch"],
  ["企業から返事がない", "no-reply"],
  ["協賛断られた", "rejected"],
  ["車必要？", "car"],
  ["困ったら誰に聞く", "who-to-ask"],
  ["データ収集の同意って何", "consent"],
  ["答えが違ったらどうする", "how-to-use"],
  ["こんにちは", "greeting"],
  ["ありがとう", "thanks"],
  // ひらがな・誤字気味
  ["学生企画の援助金はどう申請する？", "aid-grant-apply"],
  ["援助金のレシート提出はどうする", "aid-grant-settlement"],
  ["忘れ物が出たらどうする？", "lost-and-found"],
  ["暗号化された添付ファイルが届いた", "encrypted-attachment"],
  ["メールを送る前に何を確認する？", "mail-send-check"],
  ["審査がある協賛って何？", "sponsor-screening"],
  ["企業の問い合わせフォームから依頼していい？", "inquiry-form-request"],
  ["外部業者への支払いはどう進める？", "vendor-payment"],
  ["けいさいりょう いくら", "rates"],
  ["きょうさんぼーど", "sponsor-board"],
  ["ほうもんのもちもの", "visit-items"],
  ["協賛企業へパンフレットを郵送するとき何を入れる？", "pamphlet-mailing"],
  ["ロゴデータだけでも広告掲載できる？", "logo-ad"],
  ["協賛品の数量が事前連絡と違う", "goods-quantity-mismatch"],
  ["届いた箱の数が聞いていた数と違う", "goods-quantity-mismatch"],
  ["協賛依頼を取り下げるメールはどう書く？", "sponsor-withdrawal"],
  ["前日準備が他のプロジェクトと重なったらどうする？", "day-before-prep"],
  ["メンバーが連絡ツールに入っていない", "member-tools"],
  ["協賛部署の全体の流れは？", "workflow-steps"],
  ["手順を教えて", "workflow-steps"],
  ["協賛先候補はどう提出する？", "candidate-submission"],
  ["電話マニュアルの文例は？", "phone-script"],
  ["企業に電話で何て言えばいい？", "phone-script"],
  ["メール文面と署名テンプレートは？", "mail-template"],
  ["署名はどう書く？", "mail-template"],
  ["完成した広告データはどこに入れる？", "ad-upload"],
  ["協賛掲示は何を作る？", "sponsor-display"],
  ["プラカードって何？", "sponsor-display"],
  ["企業候補はどう登録する？", "candidate-registration"],
  ["候補が重複しないようにするには？", "candidate-registration"],
  ["協賛依頼はどの順序で進める？", "proposal-document"],
  ["趣意書には何を書く？", "proposal-document"],
  ["進捗報告はどうする？", "progress-report"],
  ["連絡が滞っている企業はどうする？", "progress-report"],
  ["鍵報告はどうする？", "key-report"],
  ["自治棟を開けたら連絡する？", "key-report"],
  ["部署長同士の連絡はどこでする？", "communication-rules"],
  ["遅刻・欠席は誰に連絡する？", "communication-rules"],
  ["引継ぎでは何を残せばいい？", "handover-decisions"],
  ["次期役員候補への打診はどう進める？", "handover-decisions"],
  ["ステージ企画では何を準備する？", "stage-operation"],
  ["出演団体の音源はどう受け取る？", "stage-operation"],
  ["映像卓の担当と接続確認はどうする？", "sound-venue"],
  ["体育館でスピーカーを置くときの注意は？", "sound-venue"],
  ["タレント出演の交渉はどう進める？", "talent-operation"],
  ["控室には何を用意する？", "talent-operation"],
  ["装飾の制作物はどう管理する？", "decoration-operation"],
  ["高所作業の注意点は？", "decoration-operation"],
  ["運営部署の仕事は？", "operations-dept"],
  ["模擬店の巡回では何を見る？", "operations-dept"],
  ["広報のSNS投稿はどう進める？", "publicity-operation"],
  ["投稿に誤字があったらどうする？", "publicity-operation"],
  ["各部署の提出期限はどう決める？", "dept-leader-deadlines"],
  ["リートレでは何を議題にする？", "dept-leader-deadlines"],
  ["外部出展者の調整はどう進める？", "external-exhibitor"],
  ["出展ブースの配置と電源はどう確認する？", "external-exhibitor"],
];

let failed = 0;
for (const [q, expected] of cases) {
  const r = matcher.match(q, KYOSAN_INTENTS, {});
  const got = r.intent ? r.intent.id : "(なし)";
  const ok = got === expected && r.level !== "fallback";
  if (!ok) {
    failed++;
    console.log(`FAIL: 「${q}」 expected=${expected} got=${got} level=${r.level} score=${r.score.toFixed(2)}`);
  }
}

// 答えられない質問は fallback になること
const fb = matcher.match("明日の天気は？", KYOSAN_INTENTS, {});
if (fb.level !== "fallback") {
  failed++;
  console.log(`FAIL: 天気の質問が fallback にならない level=${fb.level} intent=${fb.intent?.id}`);
}

// 範囲指定（行事・部署）で同じ質問でも回答が切り替わること
const scopeCases = [
  ["領収書どうすればいい", { cats: ["お金・書類"], ids: [] }, "invoice-receipt"],
  ["領収書どうすればいい", { cats: ["自治会のお金"], ids: [] }, "accounting-rules"]
];
for (const [q, scope, expected] of scopeCases) {
  const r = matcher.match(q, KYOSAN_INTENTS, { scope });
  const got = r.intent ? r.intent.id : "(なし)";
  if (got !== expected) {
    failed++;
    console.log(`FAIL(scope): 「${q}」 expected=${expected} got=${got}`);
  }
}
// 範囲指定しても無関係な質問は fallback のまま
const fb2 = matcher.match("今日の天気は", KYOSAN_INTENTS, { scope: { cats: ["当日・終了後"], ids: [] } });
if (fb2.level !== "fallback") {
  failed++;
  console.log(`FAIL(scope): 天気の質問が fallback にならない level=${fb2.level}`);
}

console.log(`${cases.length + 1 + scopeCases.length + 1 - failed}/${cases.length + 1 + scopeCases.length + 1} passed`);
process.exit(failed ? 1 : 0);
