const { standalone } = require('./venue-types');
const campuses = [
  { id: 'jinming', name: '金明校区' },
  { id: 'minglun', name: '明伦校区' },
  { id: 'longzihu', name: '龙子湖校区' },
].map(c=>({...c,schoolId:'henu',school:'河南大学',landmark:'/assets/auditorium.png'}));

const initialVenues = [
  { id: 'beiyuan', name: '北苑餐厅', campusId: 'jinming', kind: '食堂', floors: ['一楼'] },
  { id: 'jiaoyuan', name: '教苑餐厅', campusId: 'jinming', kind: '食堂', floors: ['一楼'] },
];

function yuan(cents) {
  return (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
}

const venueLabels = new Map();
function rememberVenues(rows) {
  for (const v of rows) venueLabels.set(v.id, v);
}
function symbol(name) {
  const rules = [
    [/面|粉|米线/, 'noodles'],
    [/饭|粥/, 'rice'],
    [/饺|包|馄饨/, 'dumpling'],
    [/豆浆|奶|茶|汁|咖啡/, 'drink'],
    [/蛋/, 'egg'],
    [/菜|瓜|果|豆芽|西兰花/, 'leaf'],
  ];
  return rules.find((r) => r[0].test(name))?.[1] || 'soup';
}
function stallArt(name) {
  const symbols = [
    [/麻辣|冒菜|砂锅|火锅|香锅|锅仔/, 'pot'],
    [/米线|米粉|肠粉|粉丝|螺蛳粉|酸辣粉|粉条/, 'vermicelli'],
    [/水饺|蒸饺|饺子|馄饨|包子|小笼|烧麦/, 'dumpling'],
    [/粥|豆浆|早餐|早点|豆腐脑|胡辣汤/, 'porridge'],
    [/饼|烘焙|面包|糕点|馒头|汉堡|披萨/, 'bun'],
    [/面|拉条|意粉/, 'noodle'],
    [/铁板|扒饭|炒饭|盖浇|拌饭|排骨|牛排/, 'plate'],
    [/小炒|蔬菜|炒菜|川菜|家常|素食|菜馆/, 'wok'],
    [/饭|黄焖|卤肉|鸡排|快餐/, 'rice'],
  ];
  return symbols.find(([pattern]) => pattern.test(name))?.[1] || 'tuantuan';
}
function venueArt(v, i = 0) {
  if (v.kind === '食堂') {
    if (v.id === 'beiyuan' || /北苑/.test(v.name)) return 'canteen';
    if (v.id === 'jiaoyuan' || /教苑/.test(v.name)) return 'hall';
    return i % 2 ? 'hall' : 'canteen';
  }
  return { 小吃街: 'snack', 水果店: 'fruit', 理发店: 'barber' }[v.kind] || 'store';
}
function describeDish(dish) {
  const venue = venueLabels.get(dish.venueId);
  const label = venue?.displayName || dish.venueName;
  const floor = venue?.floorLabels?.[dish.floor] || dish.floor;

  const campus = campuses.find((item) => item.id === dish.campusId);
  return {
    ...dish,
    score: typeof dish.score==='number' && dish.score>=7 && dish.score<=10 ? dish.score : null,
    symbol: symbol(dish.name),
    felt: 'tray',
    campusName: campus?.name || '',
    priceText: dish.price === null ? '—' : yuan(dish.price),
    location: (standalone(dish.venueKind) ? [label] : [label, floor, dish.windowLabel || dish.windowName])
      .filter(Boolean)
      .join(' · '),
  };
}

module.exports = {
  symbol,
  stallArt,
  venueArt,
  rememberVenues,
  campuses,
  initialVenues,
  describeDish,
  yuan,
};
