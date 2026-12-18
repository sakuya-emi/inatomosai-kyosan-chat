// よくある質問ランキング（部署・範囲ごとに切り替え可能）。
// Googleフォームの質問ログで「出力された回答の種類（回答ID）」をカウントし、
// 多い順に intent の id を並べる。集計と更新は Muse が手動で行う
// （README.md「よくある質問の更新」参照）。自動更新はしない。
// ログがまだ少ない間は、代表的な質問を初期値として置いている。
// 先頭のグループがデフォルト表示（全体）。

window.KYOSAN_POPULAR = {
  updatedAt: "2026-12-18",
  basedOn: "初期値（質問ログ集計前）",
  groups: [
    {
      id: "all",
      label: "全体",
      ids: ["jichikai-purpose", "annual-events", "jichikai-budget", "officers", "where-materials", "rates"]
    },
    {
      id: "jichikai",
      label: "自治会",
      ids: ["jichikai-purpose", "officers", "election", "soukai", "jichikai-budget", "jichikai-handover"]
    },
    {
      id: "kyosan",
      label: "協賛部署",
      ids: ["rates", "ad-data-late", "visit-items", "schedule", "where-materials", "duties"]
    },
    {
      id: "spring",
      label: "春部署",
      ids: ["spring-dept", "club-support", "annual-events", "join-jichikai", "sns-contact", "jichikai-purpose"]
    },
    {
      id: "sports",
      label: "体育大会",
      ids: ["sports-day-depts", "annual-events", "equipment", "accounting-rules", "executive-meeting", "who-to-ask"]
    },
    {
      id: "inatomosai",
      label: "稲友祭",
      ids: ["inatomosai-depts", "duties", "schedule", "rates", "festival-day", "thank-you"]
    }
  ]
};
