const community = require('../../services/community');
const { read, write, createId, getCampus } = require('../../services/local');
const { chinaDay, mealTypes, currentMealType, validateMeal } = require('../../services/records');
const nutrition = require('../../services/nutrition');
Page({
  data: {
    foodNames: nutrition.foods.map((f) => f[0]),
    day: '',
    today: '',
    shortcuts: [0, 2, 3, 5, 6, 10].map((i) => ({ i, name: nutrition.foods[i][0] })),
    photo: '',
    items: [],
    busy: false,
    error: '',
    stage: '',
    typeIndex: 0,
    types: mealTypes,
    amount: '',
    protein: 0,
    carbs: 0,
    fat: 0,
    nutritionKnown: false,
  },
  async onLoad(opts) {
    const today = chinaDay();
    this.setData({ day: opts.day || today, today, typeIndex: currentMealType() });
  },
  quickFood(e) {
    this.chooseFood({ detail: { value: e.currentTarget.dataset.index } });
  },
  portion(e) {
    this.edit({
      currentTarget: { dataset: { i: e.currentTarget.dataset.i, field: 'grams' } },
      detail: { value: String(e.currentTarget.dataset.grams) },
    });
  },
  async pick() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '' });
    try {
      const f = await community.choosePhoto();
      if (f) this.setData({ photo: f.tempFilePath });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
  sum() {
    const { items } = this.data;
    const values = items.map((r) => nutrition.estimate(r.foodIndex, r.grams));
    const { protein, carbs, fat } = nutrition.totals(values.filter(Boolean));
    this.setData({ protein, carbs, fat, nutritionKnown: items.length > 0 && values.every(Boolean) });
  },
  edit(e) {
    const i = Number(e.currentTarget.dataset.i),
      field = e.currentTarget.dataset.field,
      items = this.data.items.slice();
    const row = { ...items[i], [field]: e.detail.value };
    if (field === 'name' && row.name !== items[i].name) {
      delete row.foodIndex;
    }
    items[i] = row;
    this.setData({ items });
    this.sum();
  },
  chooseFood(e) {
    const item = nutrition.estimate(Number(e.detail.value), 100);
    if (!item) return;
    this.setData({
      items: [
        ...this.data.items,
        {
          name: item.name,
          foodIndex: Number(e.detail.value),
          id: createId(),
          grams: String(item.grams),
        },
      ],
    });
    this.sum();
  },
  add() {
    this.setData({
      items: [...this.data.items, { id: createId(), name: '', grams: '' }],
    });
    this.sum();
  },
  remove(e) {
    this.setData({ items: this.data.items.filter((r) => r.id !== e.currentTarget.dataset.id) });
    this.sum();
  },
  type(e) {
    this.setData({ typeIndex: Number(e.detail.value) });
  },
  amount(e) {
    this.setData({ amount: e.detail.value });
  },
  async save() {
    if (this.saving || this.data.busy) return;
    const { items, day, typeIndex, amount, protein, carbs, fat, nutritionKnown } = this.data;
    if (
      !items.length ||
      items.some(
        (r) =>
          !r.name.trim() || !/^\d{1,4}$/.test(r.grams) || Number(r.grams) < 1 || Number(r.grams) > 2000,
      )
    )
      return this.setData({ error: '请填写每项食物的名称和重量（1 到 2000 克）' });
    const { error, value } = validateMeal({
      name: items
        .map((r) => r.name.trim())
        .join('、')
        .slice(0, 48),
      portion: items.reduce((a, r) => a + Number(r.grams), 0) + 'g',
      amount,
      day,
      type: mealTypes[typeIndex],
    });
    if (error) return this.setData({ error });
    this.saving = true;
    let photo = '';
    if (this.data.photo && wx.getFileSystemManager) {
      try {
        const fs = wx.getFileSystemManager();
        photo = wx.env.USER_DATA_PATH + '/meal-' + createId() + '.jpg';
        fs.saveFileSync(this.data.photo, photo);
      } catch {
        photo = '';
      }
    }
    const campus = getCampus();
    const record = {
      ...value,
      id: createId(),
      campusId: campus.id,
      campusName: campus.name,
      photo,
      items: items.map(({ id, name, grams }) => ({ id, name, grams })),
      estimated: nutritionKnown,
      ...(nutritionKnown ? { protein, carbs, fat } : {}),
    };
    if (write('meals', [...read('meals', []), record])) {
      require('../../services/log-receipt').mark(record.day);
      wx.navigateBack();
    } else this.saving = false;
  },
});
