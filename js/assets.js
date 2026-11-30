// 插畫素材一覽。
// 換成正式插畫時：用同樣的檔名覆蓋 img/ 底下的檔案即可。
// 若改用 PNG，只要把這裡的副檔名改成 .png。
// 要新增插畫：把檔案放進 img/ 對應的資料夾，再在這裡加一行。

export const STAMPS = [
  { id: 'sprout', file: 'img/stamps/sprout.svg', label: 'わかば' },
  { id: 'crown', file: 'img/stamps/crown.svg', label: 'おうかん' },
  { id: 'oni', file: 'img/stamps/oni.svg', label: 'おに' },
  { id: 'peach', file: 'img/stamps/peach.svg', label: 'もも' },
  { id: 'peach-stretch', file: 'img/stamps/peach-stretch.svg', label: 'のびのびもも' },
  { id: 'star', file: 'img/stamps/star.svg', label: 'ほし' },
  { id: 'heart', file: 'img/stamps/heart.svg', label: 'ハート' },
  { id: 'dumbbell', file: 'img/stamps/dumbbell.svg', label: 'ダンベル' },
  { id: 'flower', file: 'img/stamps/flower.svg', label: 'おはな' },
  { id: 'fire', file: 'img/stamps/fire.svg', label: 'ほのお' },
  { id: 'cat', file: 'img/stamps/cat.svg', label: 'ねこ' },
];

export const AVATARS = [
  { id: 'rabbit', file: 'img/avatars/rabbit.svg', label: 'うさぎ' },
  { id: 'bear', file: 'img/avatars/bear.svg', label: 'くま' },
  { id: 'cat', file: 'img/avatars/cat.svg', label: 'ねこ' },
  { id: 'panda', file: 'img/avatars/panda.svg', label: 'パンダ' },
  { id: 'chick', file: 'img/avatars/chick.svg', label: 'ひよこ' },
  { id: 'dog', file: 'img/avatars/dog.svg', label: 'いぬ' },
];

export const BADGES = [
  { id: 'perfect', file: 'img/badges/perfect.svg', label: 'きんメダル' },
  { id: 'effort', file: 'img/badges/effort.svg', label: 'ほのお' },
  { id: 'helper', file: 'img/badges/helper.svg', label: 'ハート' },
  { id: 'challenge', file: 'img/badges/challenge.svg', label: 'はた' },
  { id: 'study', file: 'img/badges/study.svg', label: 'ほん' },
  { id: 'music', file: 'img/badges/music.svg', label: 'おんぷ' },
  { id: 'smile', file: 'img/badges/smile.svg', label: 'にこにこ' },
];

export function imgOf(list, id) {
  return (list.find((x) => x.id === id) || list[0]).file;
}
