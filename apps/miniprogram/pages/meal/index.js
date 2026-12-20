const { yuan } = require('../../services/catalog');
const { chinaDay, currentMealType, mealTypes, validateMeal } = require('../../services/records');
const { getCampus, list, read, write, createId } = require('../../services/local');

Page({
  data: { id: '', typeIndex: 0, mealTypes, form: null, today: '', error: '' },

  onLoad(options) {
    const today = chinaDay();
    const campus = getCampus();
    const stored = options.id && require('../../services/local').campusMeals().find((meal) => meal.id === options.id);
    const repeat =
      options.repeat && list('meals').find((m) => m.id === options.repeat && m.campusId === campus.id);
    const recent = read('recent-dish', null);
    const dish = recent?.id === options.dishId ? recent : null;
    const availableDish =
      dish && dish.campusId === campus.id ? dish : null;
    this.ref = availableDish && require('../../services/plate').snapshot(availableDish);
    this.campusId = stored ? stored.campusId : availableDish ? availableDish.campusId : campus.id;
    this.campusName = stored ? stored.campusName : availableDish ? availableDish.campusName : campus.name;
    if (options.id && !stored) {
      this.setData({ error: '找不到这条记餐记录。' });
      return;
    }
    if (options.repeat && !repeat) {
      this.setData({ error: '这份记录已移除或来自其他校区。' });
      return;
    }
    const typeIndex = stored ? mealTypes.indexOf(stored.type) : currentMealType();
    this.setData({
      id: stored ? stored.id : '',
      mealItems: (stored?.items || []).map(({ name, grams }) => ({ name, grams })),
      mealPhoto: stored?.photo || '',
      today,
      typeIndex,
      form: {
        name: stored ? stored.name : availableDish ? availableDish.name : '',
        portion: stored ? stored.portion : availableDish ? availableDish.portion || '' : '',
        amount: stored
          ? stored.cents === null
            ? ''
            : yuan(stored.cents)
          : availableDish && availableDish.price !== null
            ? yuan(availableDish.price)
            : '',
        day: stored ? stored.day : options.day || today,
        type: mealTypes[typeIndex],
      },
    });
    if (repeat && !stored) {
      this.setData({
        repeating: true,
        form: {
          ...this.data.form,
          name: repeat.name,
          portion: repeat.portion || '',
          amount: Number.isFinite(repeat.cents) ? yuan(repeat.cents) : '',
        },
      });
    }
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
    const old = meals.find((m) => m.id === id);
    const record = {
      ...old,
      ...value,
      ...(!old && this.ref && value.name === this.ref.name ? { dishRef: this.ref } : {}),
      id: id || createId(),
      campusId: this.campusId,
      campusName: this.campusName,
    };
    if (old && old.name !== record.name) {
      delete record.dishRef;
      delete record.plate;
    }
    if (old && old.estimated && (old.name !== record.name || old.portion !== record.portion)) {
      delete record.items;
      delete record.low;
      delete record.high;
      delete record.protein;
      delete record.carbs;
      delete record.fat;
      record.estimated = false;
    }
    const updated = id ? meals.map((meal) => (meal.id === id ? record : meal)) : [...meals, record];
    if (write('meals', updated)) {
      require('../../services/log-receipt').mark(record.day);
      this.saving = true;
      wx.navigateBack();
    }
  },

  remove() {
    wx.showModal({
      title: '删除这条记餐？',
      content: '删除后可在手账中短暂撤销。',
      confirmText: '删除',
      confirmColor: '#A33229',
      success: ({ confirm }) => {
        const previous = list('meals'),
          index = previous.findIndex((m) => m.id === this.data.id);
        if (
          confirm &&
          write(
            'meals',
            list('meals').filter((meal) => meal.id !== this.data.id)
          )
        ) {
          if (index >= 0) require('../../services/log-receipt').trash(previous[index], index);
          wx.navigateBack();
        }
      },
    });
  },
});
