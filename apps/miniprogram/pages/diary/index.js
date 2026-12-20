const { chinaDay, summarize } = require('../../services/records');
const nutrition = require('../../services/nutrition');
const balance = require('../../services/balance');
const community = require('../../services/community');
const { getCampus } = require('../../services/local');
const { list } = require('../../services/local');

Page({
  ...require('../../services/glide'),
  turnPage(direction) {
    const { day, dates } = this.data;
    const i = dates.findIndex((d) => d.day === day);
    if (i >= 0 && dates[i + direction]) this.changeDay({ detail: { value: dates[i + direction].day } });
  },
  data: { day: '', today: '', summary: {} },

  atlas(e) {
    wx.navigateTo({ url: '/pages/atlas/index' + (e?.currentTarget?.dataset?.mode==='map'?'?mode=map':'') });
  },
  undo() {
    const removed = require('../../services/log-receipt').removed();
    if (!removed) return this.setData({ undoable: false });
    const rows = list('meals');
    if (!rows.some((m) => m.id === removed.row.id)) rows.splice(removed.index, 0, removed.row);
    if (require('../../services/local').write('meals', rows)) {
      require('../../services/log-receipt').forget();
      this.onShow();
    }
  },
  onUnload() {
    require('../../services/review-news').stop(this);
    clearTimeout(this.undoTimer);
  },
  onHide(){require('../../services/review-news').stop(this);},
  async onShow() {
    require('../../services/review-news').watch(this);
    const local = require('../../services/local');
    const jump = local.read('diary-day', '');
    if (jump) {
      this.selectedDay = jump;
      local.write('diary-day', '');
    }
    const removed = require('../../services/log-receipt').removed();
    this.setData({ undoable: !!removed && removed.row.campusId===getCampus().id });
    clearTimeout(this.undoTimer);
    if (removed)
      this.undoTimer = setTimeout(
        () => this.setData({ undoable: false }),
        Math.max(0, removed.expiry - Date.now())
      );

    const today = chinaDay();
    const receipt = require('../../services/log-receipt').take();
    if (receipt && !jump) this.selectedDay = receipt;
    const day = this.selectedDay || today;
    const meals = local.campusMeals();
    const logged = new Set(meals.map((m) => m.day));
    const dates = nutrition.week(meals, today).map(({ day: d }) => ({
      day: d,
      logged: logged.has(d),
      label: Number(d.slice(-2)),
      weekday: d === today ? '今天' : '日一二三四五六'[new Date(d + 'T00:00:00Z').getUTCDay()],
    }));
    const macros = nutrition.totals(meals.filter((m) => m.day === day));
    const grams = macros.protein + macros.carbs + macros.fat;
    const first = grams ? Math.round((100 * macros.protein) / grams) : 0;
    const second = grams ? Math.round((100 * (macros.protein + macros.carbs)) / grams) : 0;
    const campusId = getCampus().id;
    const repeat = meals.reduce(
      (last, m) =>
        m.campusId === campusId && m.day <= day && m.id && m.name && (!last || m.day >= last.day)
          ? m
          : last,
      null
    );
    this.setData({
      receipt: !!receipt,
      first,
      second,
      grams,
      repeatId: repeat?.id || '',
      repeatName: repeat?.name || '',
      dates,
      today,
      day,
      summary: summarize(meals, day),
      macros,
      week: nutrition.week(meals, day),
      balance: balance.analyze(meals, day),
      plans: [],
    });
    if (day === today && typeof getApp === 'function') {
      try {
        if ((await community.call('account')).account) {
          const res = await community.call('myPlans', { campusId: getCampus().id, day });
          if (this.data.day === day && campusId===getCampus().id) this.setData({ plans: res.items });
        }
      } catch {}
    }
  },

  findFood(e) {
    const group = e.currentTarget.dataset.group;
    wx.navigateTo({
      url:
        '/pages/recommend/index?group=' +
        encodeURIComponent(group) +
        '&day=' +
        encodeURIComponent(this.data.day),
    });
  },
  async cancelPlan(e) {
    try {
      await community.call('setPlan', {
        campusId: getCampus().id,
        day: this.data.today,
        meal: e.currentTarget.dataset.meal,
        dishId: '',
      });
      await this.onShow();
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    }
  },
  goDay(e) {
    this.changeDay({ detail: { value: e.currentTarget.dataset.day } });
  },
  changeDay(event) {
    this.setData({ direction: event.detail.value < this.data.day ? 'past' : 'future' });
    this.selectedDay = event.detail.value;
    this.onShow();
  },

  repeatMeal() {
    if (this.data.repeatId)
      wx.navigateTo({
        url: '/pages/meal/index?repeat=' + encodeURIComponent(this.data.repeatId) + '&day=' + this.data.day,
      });
  },
  scanMeal() {
    wx.navigateTo({ url: '/pages/scanmeal/index?day=' + this.data.day });
  },
  addMeal() {
    wx.navigateTo({ url: `/pages/meal/index?day=${this.data.day}` });
  },

  editMeal(event) {
    wx.navigateTo({ url: `/pages/meal/index?id=${event.currentTarget.dataset.id}` });
  },
});
