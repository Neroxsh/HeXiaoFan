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
  const calories = form.calories.trim();
  if (!name) return { error: '请输入餐食名称' };
  if (!mealTypes.includes(form.type)) return { error: '请选择餐次' };
  const parsedDay = new Date(`${form.day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.day) || !Number.isFinite(parsedDay.getTime()) ||
      chinaDay(parsedDay) !== form.day || form.day < '2000-01-01' || form.day > chinaDay()) {
    return { error: '请选择有效的记餐日期' };
  }
  if (amount && !/^\d{1,5}(\.\d{1,2})?$/.test(amount)) {
    return { error: '金额请输入有效的数字，最多两位小数' };
  }
  if (calories && !/^\d{1,5}$/.test(calories)) {
    return { error: '热量请输入整数（kcal）' };
  }
  const [whole, fraction = ''] = amount.split('.');
  return {
    value: {
      name,
      portion: form.portion.trim(),
      day: form.day,
      type: form.type,
      cents: amount ? Number(whole) * 100 + Number(fraction.padEnd(2, '0')) : null,
      calories: calories ? Number(calories) : null
    }
  };
}

function summarize(meals, day) {
  const rows = meals.filter((meal) => meal.day === day).slice().reverse();
  const costs = rows.filter((meal) => meal.cents !== null);
  const energy = rows.filter((meal) => meal.calories !== null);
  return {
    count: rows.length,
    spent: costs.length ? yuan(costs.reduce((total, meal) => total + meal.cents, 0)) : '—',
    calories: energy.length ? energy.reduce((total, meal) => total + meal.calories, 0) : '—',
    rows: rows.map((meal) => ({
      ...meal,
      amountLabel: meal.cents !== null ? `¥${yuan(meal.cents)}` : '',
      caloriesLabel: meal.calories !== null ? `${meal.calories} kcal` : ''
    }))
  };
}

module.exports = { mealTypes, chinaDay, currentMealType, validateMeal, summarize };
