const { describeDish } = require('../../services/catalog');
const { read, list, write, toggleFavorite } = require('../../services/local');
const community = require('../../services/community');
const { food } = require('../../services/venue-types');

function withPortraits(rows = []) {
  return rows.map(r => r.author ? {...r,initial:Array.from(r.author)[0]} : r);
}
function makeStars(score) {
  if (typeof score !== 'number' || score <= 0) return ['empty', 'empty', 'empty', 'empty', 'empty'];
  const half = Math.round(Math.max(0, Math.min(10, score)));
  return [0, 1, 2, 3, 4].map((i) => (half >= (i + 1) * 2 ? 'full' : half === i * 2 + 1 ? 'half' : 'empty'));
}
Page({
  ...require('../../services/plate').methods,
  data: {
    kind: 'dish',
    rating: {},
    ratingLoaded: false,
    scoreVisible: false,
    scoreLabel: '',
    stars: ['empty', 'empty', 'empty', 'empty', 'empty'],
    scoreHints: [
      '点按或滑动',
      '很失望',
      '不太满意',
      '有些失望',
      '差点意思',
      '一般',
      '还可以',
      '挺不错',
      '很喜欢',
      '愿意推荐',
      '我的满分',
    ],
    scores: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    score: 0,
    comment: '',
    anonymous: false,
    byline: '',
    rateError: '',
    ratingBusy: false,
    dish: null,
    saved: false,
    loading: true,
  },
  onShow() {
    this.syncPlate();
    require('../../services/flow').resume(this);
  },
  async onLoad({ id, kind }) {
    this.targetId = id;
    kind = ['window', 'venue'].includes(kind) ? kind : 'dish';
    this.setData({ kind, menu: [], query: '' });
    community.warm('ratingDetail', { id, kind });
    try {
      const result = await community.call(kind === 'dish' ? 'dish' : kind + 'Info', { id });
      const d = result[kind];
      if (!d) return;
      const nonFood = !food(d.venueKind);
      const dish = kind === 'dish' ? describeDish(d) : d;
      this.setData(
        {
          dish,
          preparing: kind !== 'venue' || !!d.photo,
          nonFood,
          saved: list('favorites').includes(id),
          endDate: d.activity?.endsAt
            ? new Date(d.activity.endsAt + 28800000).toISOString().slice(0, 10)
            : '',
        },
        () => {
          if (d.photo || kind !== 'venue')
            require('../../services/flow').enter(this, id, d.photo ? '.dish-hero' : '.viewfinder-frame');
        },
      );
      if (wx.setNavigationBarTitle)
        wx.setNavigationBarTitle({
          title:
            kind === 'dish'
              ? nonFood
                ? '项目详情'
                : '菜品详情'
              : kind === 'venue'
                ? '场所评价'
                : nonFood
                  ? '店铺详情'
                  : '菜单与评价',
        });
      await Promise.all([this.loadRating(), kind === 'window' ? this.loadMenu(false) : null]);
    } catch (e) {
      this.setData({ rateError: e.message });
    } finally {
      this.setData({ loading: false });
    }
  },
  async loadMenu() {
    const { dish, query } = this.data;
    const seq = (this.seq = (this.seq || 0) + 1);
    this.setData({ menuBusy: true, menuError: '' });
    try {
      const all = [];
      const seen = new Set();
      let cursor = null;
      for (let page = 0; page < 15; page++) {
        const r = await community.call('dishes', community.windowMenu(dish, query, cursor));
        if (seq !== this.seq) return;
        all.push(...r.items.map(describeDish));
        if (!r.next || seen.has(r.next)) {
          cursor = null;
          break;
        }
        seen.add(r.next);
        cursor = r.next;
      }
      const deduped = [...new Map(all.map((x) => [x.id, x])).values()];
      this.setData({
        menuBusy: false,
        menu: deduped,
        menuNext: null,
        showSearch: this.data.showSearch || deduped.length > 6,
      });
    } catch (e) {
      if (seq === this.seq) this.setData({ menuError: e.message });
    } finally {
      if (seq === this.seq) this.setData({ menuBusy: false });
    }
  },
  moreMenu() {
    if (!this.data.menuBusy) return this.loadMenu();
  },
  searchMenu(e) {
    clearTimeout(this.timer);
    this.seq++;
    this.setData({
      query: e.detail.value,
      menu: [],
      menuNext: null,
      menuBusy: true,
    });
    this.timer = setTimeout(() => this.loadMenu(), 220);
  },
  onUnload() {
    require('../../services/flow').stop(this);
    clearTimeout(this.flyTimer);
    clearTimeout(this.timer);
    this.seq++;
  },
  openItem(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.data.menu?.find((x) => x.id === id);
    if (item?.photo)
      require('../../services/flow').source(this, id, item.photo, '#food-' + id + ' .product-photo');
    wx.navigateTo({
      url: '/pages/dish/index?id=' + encodeURIComponent(id),
    });
  },
  previewPhoto() {
    wx.previewImage({ urls: [this.data.dish.photo] });
  },
  toReviews() {
    wx.pageScrollTo({ selector: '#reviews', duration: 220 });
  },
  contribute() {
    const w = this.data.dish;
    const single = require('../../services/venue-types').standalone(w.venueKind);
    const { workspace, submit } = require('../../services/workshop');
    wx.showActionSheet({
      itemList: [
        this.data.nonFood ? '维护服务项目' : '窗口菜单',
        single ? '维护店铺' : '修改与变迁',
        '工作人员认证',
      ],
      success: ({ tapIndex }) => {
        if (tapIndex === 1)
          return single ? workspace('place', w, w.floor) : workspace('window', w, w.floor, w.id);
        submit(tapIndex === 0 ? 'menu' : 'merchant', { id: w.venueId, campusId: w.campusId }, w.floor, w);
      },
    });
  },
  reply(e) {
    if (this.data.replyBusy || this.data.ratingBusy) return;
    const id = e.currentTarget.dataset.id;
    if (id === this.data.replyTo) return this.closeReply();
    const review = this.data.rating.reviews.find((x) => x.id === id);
    if (!review) return;
    this.setData({ replyTo: id, replyDraft: this.replyDrafts?.[id] || '', replyError: '' });
  },
  closeReply() {
    if (!this.data.replyBusy) this.setData({ replyTo: '', replyDraft: '', replyError: '' });
  },
  typeReply(e) {
    const { replyTo } = this.data;
    if (!replyTo || this.data.replyBusy) return;
    this.replyDrafts = this.replyDrafts || Object.create(null);
    this.replyDrafts[replyTo] = e.detail.value;
    this.setData({ replyDraft: e.detail.value, replyError: '' });
  },
  async sendReply() {
    const { rating, replyDraft, replyBusy, replyTo, ratingBusy } = this.data;
    const review = rating.reviews.find((x) => x.id === replyTo);
    if (!review || ratingBusy || replyBusy || !replyDraft?.trim()) return;
    this.setData({ replyBusy: true, replyError: '' });
    try {
      if (!(await community.call('account')).account) await community.call('login');
      const result = await community.call('replyReview', {
        id: this.targetId,
        kind: this.data.kind,
        reviewId: replyTo,
        expectedComment: review.comment,
        comment: replyDraft.trim(),
      });
      if (this.flowGone) return;
      const i = this.data.rating.reviews.findIndex(
        (x) => x.id === replyTo && x.comment === review.comment,
      );
      if (i < 0) return;
      if (this.replyDrafts) delete this.replyDrafts[replyTo];
      this.setData({
        ['rating.reviews[' + i + '].replies']: result.replies,
        replyTo: '',
        replyDraft: '',
      });
      wx.showToast({ title: '已回复' });
    } catch (e) {
      if (!this.flowGone) this.setData({ replyError: e.message });
    } finally {
      if (!this.flowGone) this.setData({ replyBusy: false });
    }
  },
  report(e) {
    const itemList = ['广告引流', '人身攻击', '隐私泄露', '其他不当内容'];
    wx.showActionSheet({
      itemList,
      success: async ({ tapIndex }) => {
        try {
          if (!(await community.call('account')).account) await community.call('login');
          await community.call('reportReview', {
            id: e.currentTarget.dataset.id,
            replyId: e.currentTarget.dataset.reply || '',
            reason: itemList[tapIndex],
          });
          wx.showToast({ title: '举报已提交' });
        } catch (err) {
          wx.showToast({ title: err.message, icon: 'none' });
        }
      },
    });
  },
  async loadRating(saved) {
    const request = (this.reviewRequest = (this.reviewRequest || 0) + 1);
    this.setData({ reviewsBusy: false });
    try {
      const r = await community.call('ratingDetail', {
        id: this.targetId,
        kind: this.data.kind,
      });
      if (request !== this.reviewRequest) return;
      if(saved?.reviewId && saved.comment){
        const row=r.reviews?.find(x=>x.id===saved.reviewId);
        if(!row||row.score!==saved.score||row.comment!==saved.comment||
           (saved.anonymous ? row.author||row.avatar : row.author!==saved.author)){
          throw Error('评价已提交，展示结果待核对，请刷新查看');
        }
      }
      const scoreVisible =
        r.score !== null && r.score !== undefined && (this.data.kind === 'venue' || r.score >= 7);
      const scoreLabel = scoreVisible ? Number(r.score).toFixed(1) : '';
      this.setData({
        rating: { ...r, reviews: withPortraits(r.reviews) },
        scoreVisible,
        scoreLabel,
        stars: makeStars(scoreVisible ? r.score : 0),
        replyTo: '',
        replyDraft: '',
        replyError: '',
        rateError: '',
        ratingLoaded: true,
        score: r.myScore || 0,
        comment: '',
        anonymous: false,
        byline: r.viewerName || r.myAuthor || '',
      });
    } catch (e) {
      if(saved?.reviewId)throw Error('已提交，暂未核实展示结果，请刷新查看');
      if (request === this.reviewRequest) this.setData({ ratingLoaded: true, rateError: e.message });
    }
  },
  async moreReviews() {
    const current = this.data.rating;
    if (!current.nextReview || this.data.reviewsBusy || this.data.ratingBusy) return;
    const request = this.reviewRequest;
    this.setData({ reviewsBusy: true, rateError: '' });
    try {
      const result = await community.call('ratingDetail', {
        kind: this.data.kind,
        id: this.targetId,
        after: current.nextReview,
      });
      if (request !== this.reviewRequest) return;
      const reviews = [
        ...new Map([...current.reviews, ...withPortraits(result.reviews)].map((r) => [r.id, r])).values(),
      ];
      this.setData({
        'rating.reviews': reviews,
        'rating.nextReview': result.nextReview || null,
      });
    } catch (e) {
      if (request === this.reviewRequest) this.setData({ rateError: e.message });
    } finally {
      if (request === this.reviewRequest) this.setData({ reviewsBusy: false });
    }
  },
  beginScore(e) {
    if (this.data.rating?.canRate === false || this.data.ratingBusy || e.touches.length !== 1) return;
    const drag = (this.drag = { x: e.touches[0].clientX, before: this.data.score });
    this.setData({ scrubbing: true });
    if (typeof this.createSelectorQuery !== 'function') return;
    this.createSelectorQuery()
      .select('.score-pills')
      .boundingClientRect((rect) => {
        if (!rect || !rect.width || this.drag !== drag) return;
        drag.rect = rect;
        this.slideScore(drag.x);
      })
      .exec();
  },
  moveScore(e) {
    if (!this.drag || !e.touches.length) return;
    if (e.touches.length !== 1) return this.cancelScore();
    this.drag.x = e.touches[0].clientX;
    this.slideScore(this.drag.x);
  },
  cancelScore() {
    if (this.drag) this.setData({ score: this.drag.before, scrubbing: false });
    this.drag = null;
  },
  endScore() {
    const reveal = this.drag && this.drag.reveal;
    this.drag = null;
    this.setData({ scrubbing: false });
    if (reveal && wx.pageScrollTo) this.toReviews();
  },
  slideScore(x) {
    const rect = this.drag?.rect;
    if (!rect || !Number.isFinite(x)) return;
    this.setScore(Math.max(1, Math.min(10, Math.floor(((x - rect.left) * 10) / rect.width) + 1)));
  },
  setScore(score) {
    if (
      this.data.rating?.canRate !== false &&
      Number.isInteger(score) &&
      score >= 1 &&
      score <= 10 &&
      score !== this.data.score &&
      !this.data.ratingBusy
    ) {
      const reveal = !this.data.score;
      if (reveal && this.drag) this.drag.reveal = true;
      const tapping = !this.drag;
      this.setData({ score }, () => {
        if (reveal && tapping && wx.pageScrollTo) this.toReviews();
      });
    }
  },
  selectScore(e) {
    this.setScore(Number(e.currentTarget.dataset.score));
  },
  inputComment(e) {
    this.setData({ comment: e.detail.value });
  },
  toggleAuthor() {
    if (!this.data.ratingBusy) this.setData({anonymous:!this.data.anonymous});
  },
  async submitRating() {
    if (
      this.data.rating?.canRate === false ||
      this.data.replyBusy ||
      this.data.scrubbing ||
      this.data.naming ||
      this.data.ratingBusy ||
      !this.data.score
    )
      return;
    const {score,kind,anonymous}=this.data;
    const comment=this.data.comment.normalize('NFKC').trim().slice(0,300);
    this.setData({ ratingBusy: true, rateError: '' });
    try {
      if(this.data.rating.reviewVersion!==2)throw Error('云端评价版本过旧，未提交，草稿已保留');
      const a = await community.call('account');
      const account = a.account || (await community.call('login')).account;
      // A distinct action prevents old deployments from treating this as an edit.
      const result = await community.call('publishReviewV2', {
        id:this.targetId,kind,score,comment,anonymous,shareProfile:!anonymous,
        ...(comment&&!anonymous?{confirmName:account.name}:{})
      });
      if(result.pending){
        this.setData({comment:'',anonymous:false});
        return wx.showToast({title:'已提交审核',icon:'success'});
      }
      if(!result.ok||!result.reviewId||result.score!==score||
          (comment&&result.anonymous!==anonymous))throw Error('发布结果未确认，请刷新后核对');
      this.setData({comment:'',anonymous:false});
      if(result.hidden)throw Error('该内容曾被隐藏，未公开展示');
      await this.loadRating({reviewId:result.reviewId,score,comment,anonymous,author:account.name});
      wx.showToast({ title: comment?'已发布':'已评分',icon:'success' });
    } catch (e) {
      this.setData({ rateError: e.message });
    } finally {
      this.setData({ ratingBusy: false });
    }
  },
  openWindow() {
    if (this.data.dish.windowId)
      wx.navigateTo({
        url: '/pages/dish/index?kind=window&id=' + encodeURIComponent(this.data.dish.windowId),
      });
  },
  favorite() {
    const { dish } = this.data;
    if (!dish || !toggleFavorite(dish.id)) return;
    const saved = list('favorites').includes(dish.id);
    const details = list('favorite-details').filter((item) => item.id !== dish.id);
    write('favorite-details', saved ? [...details, dish] : details);
    this.setData({ saved });
  },
  logMeal() {
    if (!food(this.data.dish?.venueKind)) return;
    community.rememberDish(this.data.dish);
    wx.navigateTo({
      url: '/pages/meal/index?dishId=' + encodeURIComponent(this.data.dish.id),
    });
  },
  offerPhoto() {
    return this.data.kind === 'window' ? this.windowPhoto() : this.uploadPhoto();
  },
  windowPhoto() {
    const w = this.data.dish;
    require('../../services/workshop').submit(
      'windowPhoto',
      { id: w.venueId, campusId: w.campusId },
      w.floor,
      w,
    );
  },
  uploadPhoto() {
    wx.navigateTo({
      url: '/pages/submit/index?kind=photo&start=photo&id=' + encodeURIComponent(this.data.dish.id),
    });
  },
});
