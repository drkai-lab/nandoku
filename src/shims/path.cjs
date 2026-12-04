// kuromoji がブラウザで使う path.join だけを用意する
module.exports = {
  join: (...p) => p.filter(Boolean).join("/").replace(/([^:])\/{2,}/g, "$1/"),
};
