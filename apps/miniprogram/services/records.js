const { yuan } = require('./catalog');

const mealTypes = ['早餐', '午餐', '晚餐', '加餐'];

function chinaNow(now = new Date()) {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000);
}

function chinaDay(now = new Date()) {
  return chinaNow(now).toISOString().slice(0, 10);
}

function currentMealType(now = new Date()) {
  const hour = chinaNow(now).getUTCHours();
  if (hour >= 5 && hour < 10) return 0;
  if (hour >= 10 && hour < 15) return 1;
  if (hour >= 17 && hour < 21) return 2;
  return 3;
}

function validateMeal(form) {
  const name = form.name.trim();
  const amount = form.amount.trim();
  if (!name) return { error: '请输入餐食名称' };
  if (!mealTypes.includes(form.type)) return { error: '请选择餐次' };
  const parsedDay = new Date(`${form.day}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(form.day) ||
    !Number.isFinite(parsedDay.getTime()) ||
    chinaDay(parsedDay) !== form.day ||
    form.day < '2000-01-01' ||
    form.day > chinaDay()
  ) {
    return { error: '请选择有效的记餐日期' };
  }
  if (amount && !/^\d{1,5}(\.\d{1,2})?$/.test(amount)) {
    return { error: '金额请输入有效的数字，最多两位小数' };
  }
  const [whole, fraction = ''] = amount.split('.');
  return {
    value: {
      name,
      portion: form.portion.trim(),
      day: form.day,
      type: form.type,
      cents: amount ? Number(whole) * 100 + Number(fraction.padEnd(2, '0')) : null,
    },
  };
}

function summarize(meals, day) {
  const rows = meals
    .filter((meal) => meal.day === day)
    .slice()
    .reverse();
  const costs = rows.filter((meal) => Number.isFinite(meal.cents));
  return {
    count: rows.length,
    spent: costs.length ? yuan(costs.reduce((total, meal) => total + meal.cents, 0)) : '—',
    rows: rows.map((meal) => ({
      id: meal.id,
      name: meal.name,
      type: meal.type,
      campusName: meal.campusName,
      photo: meal.photo || '',
      portion: meal.portion || '',
      displayName:
        meal.items?.length > 2
          ? meal.items
              .slice(0, 2)
              .map((i) => i.name)
              .join('、') +
            ' 等' +
            meal.items.length +
            '项'
          : meal.name,
      amountLabel: Number.isFinite(meal.cents) ? `¥${yuan(meal.cents)}` : '',
    })),
  };
}

module.exports = { mealTypes, chinaDay, currentMealType, validateMeal, summarize };
