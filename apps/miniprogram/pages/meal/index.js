const { yuan } = require('../../services/catalog');
const { chinaDay, currentMealType, mealTypes, validateMeal } = require('../../services/records');
const { getCampus, list, read, write, createId } = require('../../services/local');

Page({
  data: { id: '', typeIndex: 0, mealTypes, form: null, today: '', error: '' },

  onLoad(options) {
    const today = chinaDay();
    const campus = getCampus();
    const stored = options.id && list('meals').find((meal) => meal.id === options.id);
    const recent = read('recent-dish', null);
    const dish = recent?.id === options.dishId ? recent : null;
    const availableDish = dish && (dish.campusId === campus.id || list('favorites').includes(dish.id)) ? dish : null;
    this.campusId = stored ? stored.campusId : (availableDish ? availableDish.campusId : campus.id);
    this.campusName = stored ? stored.campusName : (availableDish ? availableDish.campusName : campus.name);
    if (options.id && !stored) {
      this.setData({ error: '找不到这条记餐记录。' });
      return;
    }
    const typeIndex = stored ? mealTypes.indexOf(stored.type) : currentMealType();
    this.setData({
      id: stored ? stored.id : '',
      today,
      typeIndex,
      form: {
        name: stored ? stored.name : (availableDish ? availableDish.name : ''),
        portion: stored ? stored.portion : (availableDish ? availableDish.portion : ''),
        amount: stored ? (stored.cents === null ? '' : yuan(stored.cents)) : (availableDish && availableDish.price !== null ? yuan(availableDish.price) : ''),
        calories: stored && stored.calories !== null ? String(stored.calories) : '',
        day: stored ? stored.day : (options.day || today),
        type: mealTypes[typeIndex]
      }
    });
  },

  input(event) {
    this.setData({ [`form.${event.currentTarget.dataset.field}`]: event.detail.value, error: '' });
  },

  chooseType(event) {
    const index = Number(event.detail.value);
    this.setData({ typeIndex: index, 'form.type': mealTypes[index], error: '' });
  },

  chooseDay(event) {
    this.setData({ 'form.day': event.detail.value, error: '' });
  },

  save() {
    if (this.saving) return;
    const { id, form } = this.data;
    const { error, value } = validateMeal(form);
    if (error) {
      this.setData({ error });
      return;
    }
    const meals = list('meals');
    const record = { ...value, id: id || createId(), campusId: this.campusId, campusName: this.campusName };
    const updated = id ? meals.map((meal) => meal.id === id ? record : meal) : [...meals, record];
    if (write('meals', updated)) {
      this.saving = true;
      wx.navigateBack();
    }
  },

  remove() {
    wx.showModal({
      title: '删除这条记餐？',
      content: '删除后无法恢复。',
      confirmText: '删除',
      confirmColor: '#A33229',
      success: ({ confirm }) => {
        if (confirm && write('meals', list('meals').filter((meal) => meal.id !== this.data.id))) {
          wx.navigateBack();
        }
      }
    });
  }
});
