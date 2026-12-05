const campuses = [
  { id: 'minglun', name: '明伦校区' },
  { id: 'jinming', name: '金明校区' },
  { id: 'longzihu', name: '龙子湖校区' }
];

// Development fixtures. Names, locations and prices below are illustrative.
const canteens = [
  { id: 'ml-east', campusId: 'minglun', name: '东区食堂' },
  { id: 'ml-west', campusId: 'minglun', name: '西区食堂' },
  { id: 'jm-first', campusId: 'jinming', name: '第一食堂' },
  { id: 'jm-second', campusId: 'jinming', name: '第二食堂' }
];

const windows = [
  { id: 'ml-noodle', canteenId: 'ml-east', floor: '一楼', name: '河南面食' },
  { id: 'ml-rice', canteenId: 'ml-east', floor: '一楼', name: '家常盖饭' },
  { id: 'ml-soup', canteenId: 'ml-west', floor: '二楼', name: '热汤水饺' },
  { id: 'jm-breakfast', canteenId: 'jm-first', floor: '一楼', name: '早餐档' },
  { id: 'jm-noodle', canteenId: 'jm-second', floor: '一楼', name: '手工面档' }
];

const dishes = [
  { id: 'ml-01', windowId: 'ml-noodle', name: '番茄鸡蛋面', category: '面食', portion: '一碗', price: 900 },
  { id: 'ml-02', windowId: 'ml-noodle', name: '河南烩面', category: '面食', portion: '一碗', price: 1300 },
  { id: 'ml-03', windowId: 'ml-rice', name: '土豆鸡块饭', category: '米饭', portion: '一份', price: 1200 },
  { id: 'ml-04', windowId: 'ml-rice', name: '小炒肉盖饭', category: '米饭', portion: '一份', price: 1400 },
  { id: 'ml-05', windowId: 'ml-soup', name: '芹菜猪肉水饺', category: '小吃', portion: '十二只', price: 1100 },
  { id: 'jm-01', windowId: 'jm-breakfast', name: '豆浆油条', category: '早餐', portion: '一套', price: 450 },
  { id: 'jm-02', windowId: 'jm-noodle', name: '葱油拌面', category: '面食', portion: '一碗', price: 850 }
];

function yuan(cents) {
  return (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
}

const menu = dishes.map((dish) => {
  const window = windows.find((item) => item.id === dish.windowId);
  const canteen = canteens.find((item) => item.id === window.canteenId);
  const campus = campuses.find((item) => item.id === canteen.campusId);
  return {
    ...dish,
    campusId: campus.id,
    campusName: campus.name,
    canteenId: canteen.id,
    canteenName: canteen.name,
    floor: window.floor,
    windowName: window.name,
    location: `${canteen.name} · ${window.floor} · ${window.name}`,
    priceText: yuan(dish.price)
  };
});

function getDishes({ campusId, canteenId = '', query = '' }) {
  const term = query.trim().toLowerCase();
  return menu.filter((dish) =>
    dish.campusId === campusId &&
    (!canteenId || dish.canteenId === canteenId) &&
    `${dish.name} ${dish.location} ${dish.category}`.toLowerCase().includes(term)
  );
}

function findDish(id) {
  return menu.find((dish) => dish.id === id);
}

module.exports = { campuses, canteens, getDishes, findDish, yuan };
