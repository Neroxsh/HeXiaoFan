const { getCampus, chooseCampus, write, list, read } = require('../../services/local');
const community = require('../../services/community');

Page({
  data: {
    authorEmail:'contact@example.org',
    campus: {},
    account: null,
    authLoading: true,
    editing: false,
    nameDraft: '',
    avatarDraft: '',
    favorites: [],
    error: '',
    stats: {},
    myRatings: [],
    showRatings: false,
    studentView: false,
    mealDays: 0,
    level: '初识食堂',
    levelNumber: 1,
    levelProgress: 0,
    levelTip: '再记 7 天升级',
    favoriteFood: '—',
  },
  atlas(e) {
    wx.navigateTo({ url: '/pages/atlas/index?mode=' + e.currentTarget.dataset.mode });
  },
  toggleStamps() {
    this.setData({ bookOpen: !this.data.bookOpen });
  },
  onUnload(){require('../../services/review-news').stop(this);},
  onHide(){require('../../services/review-news').stop(this);},
  async onShow() {
    require('../../services/review-news').watch(this);
    if(this.data.campus.id!==getCampus().id)this.setData({stats:{},myRatings:[],showRatings:false});
    const seq = (this.profileSeq = (this.profileSeq || 0) + 1);
    const meals = require('../../services/local').campusMeals(),
      days = new Set(meals.map((m) => m.day)).size,
      counts = Object.create(null);
    for (const meal of meals)
      for (const name of meal.plate?.length
        ? meal.plate.map((x) => x.name)
        : meal.items?.length
          ? meal.items.map((i) => i.name)
          : [meal.name])
        if (name) counts[name] = (counts[name] || 0) + 1;
    const favoriteFood = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || '—';
    const nextLevel = days >= 30 ? 0 : days >= 7 ? 30 : 7,
      levelNumber = days >= 30 ? 3 : days >= 7 ? 2 : 1,
      levelProgress =
        days >= 30
          ? 100
          : Math.round(((days - (days >= 7 ? 7 : 0)) / (nextLevel - (days >= 7 ? 7 : 0))) * 100),
      levelTip = nextLevel ? `再记 ${nextLevel - days} 天升级` : '已达校园食客等级';
    this.setData({
      levelNumber,
      levelProgress,
      levelTip,
      mealDays: days,
      milestones: [
        { goal: 1, name: '初次落笔' },
        { goal: 7, name: '一周食客' },
        { goal: 30, name: '满月留香' },
        { goal: 100, name: '百日食客' },
      ].map((x) => ({ ...x, earned: days >= x.goal })),
      level: days >= 30 ? '校园食客' : days >= 7 ? '食堂常客' : '初识食堂',
      favoriteFood,
      studentView: read('student-view', false),
      authLoading: !this.data.account,
      campus: getCampus(),
      favorites: list('favorite-details').filter(x=>x.campusId===getCampus().id),
    });
    try {
      const [a, r] = await Promise.all([
        community.call('account'),
        community.call('myActivity').catch(() => null),
      ]);
      if (seq !== this.profileSeq) return;
      const account = a.account;
      const stats = account ? r || this.data.stats : {};
      this.setData({ account, stats, myRatings: stats.items || [], error: '' });
    } catch (e) {
      if (seq !== this.profileSeq) return;
      if (this.data.account) return this.setData({ error: e.message });
      this.setData({
        account: null,
        stats: {},
        myRatings: [],
        error: e.message,
      });
    } finally {
      if (seq === this.profileSeq) this.setData({ authLoading: false });
    }
  },
  async login() {
    if (this.data.authLoading) return;
    this.setData({ authLoading: true });
    try {
      this.setData({
        account: (await community.call('login')).account,
        error: '',
      });
      await this.onShow();
    } catch (error) {
      this.setData({ error: error.message });
    } finally {
      this.setData({ authLoading: false });
    }
  },
  toggleStudentView() {
    const next = !this.data.studentView;
    write('student-view', next);
    this.setData({ studentView: next });
    this.onShow();
  },
  toggleRatings() {
    const showRatings = !this.data.showRatings;
    this.setData({ showRatings }, () => {
      if (showRatings && wx.pageScrollTo) wx.pageScrollTo({ selector: '#myreviews', duration: 220 });
    });
  },
  openRating(e) {
    const item = this.data.myRatings.find((x) => x.id === e.currentTarget.dataset.id);
    if (item)
      wx.navigateTo({
        url: '/pages/dish/index?id=' + encodeURIComponent(item.targetId) + '&kind=' + item.kind,
      });
  },
  showFavorites() {
    if (wx.pageScrollTo) wx.pageScrollTo({ selector: '#favorites', duration: 250 });
  },
  goHealth() {
    wx.switchTab({ url: '/pages/diary/index' });
  },
  editProfile() {
    if (!this.data.account) return;
    if (this.data.editing) {
      if (wx.pageScrollTo) wx.pageScrollTo({ selector: '#profile-editor', duration: 220 });
      return;
    }
    this.setData(
      {
        editing: true,
        nameDraft: this.data.account.name,
        avatarDraft: '',
        error: '',
      },
      () => {
        if (wx.pageScrollTo) wx.pageScrollTo({ selector: '#profile-editor', duration: 220 });
      },
    );
  },
  cancelEdit() {
    this.setData({ editing: false });
  },
  nameInput(e) {
    this.setData({ nameDraft: e.detail.value });
  },
  chooseAvatar(e) {
    this.setData({ avatarDraft: e.detail.avatarUrl });
  },
  async saveProfile() {
    if (this.saving) return;
    this.saving = true;
    try {
      const name = this.data.nameDraft.trim();
      if (!name) throw Error('请输入昵称');
      const fileID = this.data.avatarDraft
        ? await community.upload({ tempFilePath: this.data.avatarDraft }, 'avatar')
        : '';
      const r = await community.call('updateProfile', { name, fileID });
      this.setData({ account: r.account, editing: false, error: '' });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.saving = false;
    }
  },
  copyAuthorEmail() {
    wx.setClipboardData({
      data:this.data.authorEmail,
      success:()=>wx.showToast({title:'邮箱已复制',icon:'success'}),
      fail:()=>wx.showModal({title:'联系作者',content:this.data.authorEmail,showCancel:false})
    });
  },
  accountSettings() {
    wx.showActionSheet({
      itemList: ['复制账号编号'],
      success: () => this.copyId(),
    });
  },
  merchantPhoto() {
    const a = this.data.account;
    wx.navigateTo({
      url:
        '/pages/submit/index?kind=windowPhoto&campus=' +
        encodeURIComponent(a.campusId || '') +
        '&venue=' +
        encodeURIComponent(a.venueId || '') +
        '&floor=' +
        encodeURIComponent(a.floor || '') +
        '&window=' +
        encodeURIComponent(a.windowName || ''),
    });
  },
  activity() {
    const a = this.data.account;
    wx.navigateTo({
      url:
        '/pages/submit/index?kind=activity&campus=' +
        encodeURIComponent(a.campusId || '') +
        '&venue=' +
        encodeURIComponent(a.venueId || '') +
        '&floor=' +
        encodeURIComponent(a.floor || '') +
        '&window=' +
        encodeURIComponent(a.windowName || ''),
    });
  },
  copyId() {
    if (this.data.account?.id) wx.setClipboardData({ data: this.data.account.id });
  },
  selectCampus() {
    chooseCampus(() => this.onShow());
  },
  history() {
    wx.navigateTo({ url: '/pages/submissions/index' });
  },
  settings() {
    wx.navigateTo({ url: '/pages/settings/index' });
  },
  review() {
    wx.navigateTo({ url: '/pages/submissions/index?queue=1' });
  },
  apply() {
    wx.navigateTo({ url: '/pages/submit/index?kind=merchant' });
  },
  merchantMenu() {
    wx.navigateTo({
      url:
        '/pages/submit/index?kind=menu&edit=1&campus=' +
        encodeURIComponent(this.data.account.campusId || '') +
        '&venue=' +
        encodeURIComponent(this.data.account.venueId || '') +
        '&floor=' +
        encodeURIComponent(this.data.account.floor || '') +
        '&window=' +
        encodeURIComponent(this.data.account.windowName || ''),
    });
  },
  openDish(event) {
    const dish = this.data.favorites.find((item) => item.id === event.currentTarget.dataset.id);
    if (dish) community.rememberDish(dish);
    wx.navigateTo({
      url: '/pages/dish/index?id=' + encodeURIComponent(event.currentTarget.dataset.id),
    });
  },
});
