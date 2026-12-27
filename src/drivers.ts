// Stable order. Saved games refer to these racers by index.
function driver(
  world: number,
  shape: string,
  name: string,
  icon: string,
  color: string,
  fur: string,
  accent: string,
) {
  return { world, shape, name, icon, color, fur, accent }
}

export const drivers = [
  driver(0, 'bear', '台灣黑熊', '🐻', '#ff503f', '#282842', '#ffa82a'),
  driver(0, 'magpie', '長尾藍鵲', '🐦', '#0099e8', '#2655bb', '#ff5940'),
  driver(0, 'cat', '山林石虎', '🐱', '#ff9d13', '#e69448', '#643443'),
  driver(0, 'deer', '小鹿斑斑', '🦌', '#18c899', '#c47a45', '#734032'),
  driver(0, 'macaque', '阿里獼猴', '🐵', '#fc6579', '#86584f', '#ffbb8a'),
  driver(0, 'pangolin', '穿山小甲', '🦔', '#cb7943', '#ae7954', '#724754'),
  driver(0, 'frog', '雨林樹蛙', '🐸', '#87d735', '#7ade59', '#1b935b'),
  driver(0, 'owl', '夜行角鴞', '🦉', '#945ade', '#8663a2', '#ffac33'),
  driver(0, 'boar', '山豬阿勇', '🐗', '#ed6053', '#653f4f', '#e2987c'),
  driver(0, 'goat', '雲海長鬃羊', '🐐', '#4a87c2', '#9999ad', '#574a5b'),

  driver(1, 'rabbit', '跳跳雲兔', '🐰', '#fd70ab', '#fff4ee', '#ff91ab'),
  driver(1, 'fox', '晨曦紅狐', '🦊', '#ff6438', '#ff8231', '#532d4b'),
  driver(1, 'sheep', '棉花綿羊', '🐑', '#b679ff', '#ac7ab6', '#fff6fd'),
  driver(1, 'panda', '風箏熊貓', '🐼', '#21c3ab', '#fff5e5', '#2a2850'),
  driver(1, 'elephant', '雨點小象', '🐘', '#4894ff', '#81baff', '#7182df'),
  driver(1, 'pup', '飛行隊長', '🐶', '#f4ae21', '#ffc85c', '#9c523e'),
  driver(1, 'parrot', '彩虹金剛', '🦜', '#ff4256', '#ff5443', '#00b8da'),
  driver(1, 'koala', '午睡無尾熊', '🐨', '#66bdcb', '#a1b2cd', '#ee9ca7'),
  driver(1, 'dragon', '順風小龍', '🐲', '#16c996', '#30d8b3', '#fff27a'),
  driver(1, 'bee', '蜂蜜快跑', '🐝', '#ffb10c', '#ffca3d', '#55344a'),

  driver(2, 'octopus', '星雲章魚', '🐙', '#fa5688', '#ff6999', '#c03888'),
  driver(2, 'robot', '電波零號', '🤖', '#1fbde9', '#bfeaff', '#147aae'),
  driver(2, 'alien', '碧星訪客', '👽', '#81dc35', '#a1ff64', '#457bb5'),
  driver(2, 'axolotl', '銀河六角', '🦎', '#ff83b6', '#ffd7e3', '#ec4386'),
  driver(2, 'shark', '彗星鯊', '🦈', '#4c73ff', '#5794ef', '#334fc1'),
  driver(2, 'snail', '光速蝸牛', '🐌', '#9f5bf4', '#ffd650', '#b155e8'),
  driver(2, 'crab', '火星螃蟹', '🦀', '#fa493a', '#f85e35', '#ffae38'),
  driver(2, 'dino', '隕石暴龍', '🦖', '#45d267', '#6cd949', '#ff7433'),
  driver(2, 'squid', '流星烏賊', '🦑', '#ba72ff', '#b693ff', '#6948bf'),
  driver(2, 'unicorn', '極光獨角獸', '🦄', '#ff70ca', '#fdf4ff', '#8c6eff'),
]
