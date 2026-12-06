const campuses = [
  { id: 'jinming', name: '金明校区' },
  { id: 'minglun', name: '明伦校区' },
  { id: 'longzihu', name: '龙子湖校区' }
];

const initialVenues = [
  { id: 'beiyuan', name: '北苑餐厅', campusId: 'jinming', kind: '食堂', floors: ['一楼'] },
  { id: 'jiaoyuan', name: '教苑餐厅', campusId: 'jinming', kind: '食堂', floors: ['一楼'] }
];

function yuan(cents) {
  return (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
}

function describeDish(dish) {
  const campus = campuses.find((item) => item.id === dish.campusId);
  return { ...dish, campusName: campus?.name || '', priceText: dish.price === null ? '—' : yuan(dish.price),
    location: [dish.venueName, dish.floor, dish.windowName].filter(Boolean).join(' · ') };
}

module.exports = { campuses, initialVenues, describeDish, yuan };
