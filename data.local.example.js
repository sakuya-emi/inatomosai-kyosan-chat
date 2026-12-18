// 内部情報用データの雛形。
// 個人名・連絡先・口座番号・NG企業名など、公開リポジトリに入れたくない情報は
// このファイルを data.local.js にコピーしてそちらに書く。
// data.local.js は .gitignore 済みなので、GitHubへは上がらない。
// 内部配布（学内サーバーやファイル配布）で data.local.js を一緒に置くと、
// チャットが自動で読み込んで照会できるようになる。
//
// 書き方は data.js と同じ。private: true を付けると一覧に「内部」印が付く。

window.KYOSAN_LOCAL_INTENTS = [
  {
    id: "local-ng-companies", cat: "内部情報", title: "協賛NG企業一覧（内部）",
    private: true,
    kw: [["ng企業", 4], ["ng一覧", 4]],
    examples: ["NG企業の一覧を見せて"],
    answer: "（ここにNG企業名を書く）"
  },
  {
    id: "local-bank-account", cat: "内部情報", title: "振込口座（内部）",
    private: true,
    kw: [["口座番号", 4], ["振込口座", 4]],
    examples: ["振込口座の番号は？"],
    answer: "（ここに口座情報を書く。依頼状の原本とも照合すること）"
  },
  {
    id: "local-contacts", cat: "内部情報", title: "担当者連絡先（内部）",
    private: true,
    kw: [["連絡先", 3], ["担当者", 2]],
    examples: ["担当者の連絡先は？"],
    answer: "（ここに部署内・企業担当者の連絡先を書く）"
  }
];
