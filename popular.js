// よくある質問ランキング。
// Googleフォームの質問ログ（回答ID）を集計して、多い順に intent の id を並べる。
// 集計と更新は Muse が行う（README.md「よくある質問の更新」参照）。
// ログがまだ少ない間は、代表的な質問を初期値として置いている。

window.KYOSAN_POPULAR = {
  updatedAt: "2026-12-18",
  basedOn: "初期値（質問ログ集計前）",
  ids: ["rates", "ad-data-late", "visit-items", "schedule", "where-materials", "duties"]
};
