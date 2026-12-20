'use strict';
const seeds = ['金明校区', '明伦校区', '龙子湖校区'].map((name, i) => ({
  id: ['jinming', 'minglun', 'longzihu'][i],
  schoolId: 'henu',
  school: '河南大学',
  name,
  city: i === 2 ? '郑州' : '开封',
}));
const official = require('./universities')
  .filter(([, s]) => s !== '河南大学')
  .map(([code, school, city]) => ({ school, city, schoolId: 'u' + code, id: 'u' + code, name: '全校' }));
const universities = new Set(official.map((x) => x.id));
const known = (id) => universities.has(id) || seeds.some((x) => x.id === id);
function catalog(plans = [], scope = null) {
  const all = [...seeds, ...official].map((x) => ({ ...x, status: 'approved', preset: true }));
  return [...all, ...plans].filter((p) => !scope || scope.includes(p.id));
}
module.exports = { known, universities, seeds, catalog };
