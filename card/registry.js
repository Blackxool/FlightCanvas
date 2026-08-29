// 共享卡片目录。当前 Sillage 仍使用兼容壳中的实现；后续按卡片逐个迁移到此目录。
export const cardTypes = ['stack', 'featured', 'summary', 'ranking', 'extremes', 'trend', 'calendar', 'map', 'heatmap', 'text', 'image'];
export const cardRegistry = Object.fromEntries(cardTypes.map((type) => [type, () => import(`./${type}/index.js`)]));
