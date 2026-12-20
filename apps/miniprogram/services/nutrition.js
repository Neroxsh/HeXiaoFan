// Per 100 g of a generic food: protein, carbs, fat (grams).
const foods = [
  ['米饭', 2.6, 25.9, 0.3],
  ['面条（熟）', 4.5, 27, 1.2],
  ['鸡蛋', 13, 1, 10],
  ['鸡腿肉（熟）', 24, 0, 10],
  ['牛肉（熟）', 27, 0, 10],
  ['番茄炒蛋', 6, 5, 8],
  ['青菜（炒）', 2, 5, 4],
  ['豆腐', 8, 3, 4],
  ['土豆（熟）', 2, 20, 0.1],
  ['食用油', 0, 0, 100],
  ['牛奶', 3.2, 4.8, 3.3],
  ['馒头', 7, 47, 1],
  ['红烧牛肉面', 6, 16, 3.5],
  ['番茄鸡蛋面', 4, 15, 3.5],
  ['鸡腿饭', 9, 21, 4.5],
  ['鱼香肉丝饭', 6, 23, 4.5],
  ['土豆鸡块', 10, 11, 5],
];
function estimate(i, g) {
  const f = foods[i];
  g = Number(g);
  if (!f || !Number.isFinite(g) || g < 1 || g > 2000) return null;
  const [name, p, c, a] = f;
  return { name, grams: g, protein: (p * g) / 100, carbs: (c * g) / 100, fat: (a * g) / 100 };
}
function totals(rows) {
  const known = rows.filter(
    (r) => Number.isFinite(r.protein) && Number.isFinite(r.carbs) && Number.isFinite(r.fat),
  );
  return {
    protein: Math.round(known.reduce((s, r) => s + r.protein, 0)),
    carbs: Math.round(known.reduce((s, r) => s + r.carbs, 0)),
    fat: Math.round(known.reduce((s, r) => s + r.fat, 0)),
    known: known.length,
    partial: known.length < rows.length,
  };
}
function week(meals, day) {
  let rows = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.parse(day + 'T00:00:00Z') - i * 86400000).toISOString().slice(0, 10);
    const count = meals.filter((m) => m.day === d).length;
    rows.push({ day: d, label: Number(d.slice(5, 7)) + '/' + Number(d.slice(8)), count });
  }
  const max = Math.max(1, ...rows.map((r) => r.count));
  return rows.map((r) => ({ ...r, height: Math.round((r.count / max) * 100) }));
}
module.exports = { foods, estimate, totals, week };
