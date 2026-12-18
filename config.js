// Googleフォーム連携の設定。
// フォームを作成したら、ここに formResponse のURLと各質問の entry ID を入れる。
// entry ID の調べ方は README.md の「Googleフォーム連携」を参照。
// 空のままの間は、同意していても送信は行われない（チャット自体は使える）。

window.KYOSAN_CONFIG = {
  version: "0.1.0",
  // 例: "https://docs.google.com/forms/d/e/1FAIpQLS..../formResponse"
  formResponseUrl: "",
  entries: {
    type: "",     // 種別（質問ログ / フィードバック（違う）/ フィードバック（役に立った））
    question: "", // 質問文
    answer: "",   // 回答ID・タイトル
    feedback: "", // フィードバック内容（欲しかった回答など。質問ログでは空）
    version: ""   // アプリバージョン
  }
};
