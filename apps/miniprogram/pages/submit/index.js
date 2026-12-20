const { decodeRoute } = require('../../services/route');
const { parseTextMenu } = require('../../services/menu-text');
const community = require('../../services/community');
const { campuses } = require('../../services/catalog');
const { getCampus, createId } = require('../../services/local');

const kinds = {
  menu: '录入菜单',
  photo: '菜品照片',
  venue: '新增场所 / 门店',
  floor: '新增食堂楼层',
  window: '新增窗口',
  windowEdit: '修改窗口信息',
  merchant: '工作人员认证',
  activity: '发布活动',
  windowPhoto: '贡献窗口图片',
};
const floorChoices = ['一楼', '二楼', '三楼', '四楼', '五楼', '地下一楼', '室外'];
const { kinds: venueKinds, standalone, food, defaultFloor } = require('../../services/venue-types');
const blank = (name = '', price = '', dishId = '') => ({
  id: createId(),
  name,
  price,
  dishId,
});
const safeKind = (kind) => (Object.prototype.hasOwnProperty.call(kinds, kind) ? kind : 'menu');

Page({
  data: {
    kind: 'menu',
    title: '',
    account: null,
    authLoading: true,
    windowOptions: [],
    windowIndex: 0,
    customWindow: false,
    editor: false,
    activityTitle: '',
    activityBody: '',
    activityStart: '',
    activityEnd: '',
    campusIndex: 0,
    venueIndex: 0,
    floorIndex: 0,
    venueKindIndex: 0,
    campusId: '',
    campusName: '',
    campusNames: [],
    venues: [],
    venueNames: [],
    venueId: '',
    venueName: '',
    floorChoices,
    floor: '一楼',
    venueKinds,
    venueKind: '食堂',
    windowName: '',
    contact: '',
    dishId: '',
    dishName: '',
    source: '',
    fileID: '',
    rows: [],
    deletedIds: [],
    coverFileID: '',
    remark: '',
    editMenu: false,
    pasted: '',
    pasteError: '',
    stage: '',
    busy: false,
    error: '',
  },
  async onLoad(options) {
    getCampus();
    this.setData({campusNames:campuses.map(c=>c.school+' · '+c.name)});
    options = {
      ...options,
      floor: decodeRoute(options.floor),
      window: decodeRoute(options.window),
      venue: decodeRoute(options.venue),
    };
    const kind = safeKind(options.kind);
    const campus = getCampus();
    this.setData({
      kind,
      editMenu: options.edit === '1',
      locked: options.locked || '',
      title: options.edit === '1' ? '窗口菜单' : kinds[kind],
      campusId: campus.id,
      campusName: campus.name,
      floor: options.floor || '一楼',
      floorIndex: Math.max(0, floorChoices.indexOf(options.floor)),
      windowName: options.window || '',
      dishId: options.id || '',
    });
    try {
      await this.selectCampus(campus, options.venue);
      this.setData({ account: (await community.call('account')).account });
      if (kind === 'photo') {
        const { dish } = await community.call('dish', { id: this.data.dishId });
        this.setData({ dishName: dish?.name || '' });
      }
      if (kind === 'menu' && this.data.editMenu && this.data.windowName) await this.loadExistingMenu();
      if (kind === 'menu' && !this.data.editMenu && !this.data.rows.length)
        this.setData({ rows: [blank()] });
    } catch (error) {
      this.setData({ error: error.message });
    } finally {
      this.setData({ authLoading: false });
    }
  },
  onShow(){
  },
  async login() {
    try {
      this.setData({
        account: (await community.call('login')).account,
        error: '',
      });
      await this.loadWindows();
      if (this.data.kind === 'menu' && this.data.editMenu && this.data.windowName)
        await this.loadExistingMenu();
      if (this.data.kind === 'menu' && !this.data.editMenu && !this.data.rows.length)
        this.setData({ rows: [blank()] });
    } catch (error) {
      this.setData({ error: error.message });
    }
  },
  async selectCampus(campus, preferred) {
    if (this.data.editMenu) this.setData({ menuReady: false, menuFailed: false, removed: null });
    const selected = (this.venueRequest = (this.venueRequest || 0) + 1);
    const venues = await community.venues(campus.id);
    if (selected !== this.venueRequest) return;
    const filtered =
      this.data.kind === 'floor' || this.data.kind === 'window' || this.data.kind === 'windowEdit'
        ? venues.filter((v) => !standalone(v.kind))
        : venues;
    const venue =
      this.data.kind === 'venue' ? null : filtered.find((item) => item.id === preferred) || filtered[0];
    if (this.data.locked && (!venue || venue.id !== preferred || !venue.floors.includes(this.data.floor)))
      throw Error('场所已变化，请返回重选');
    const choices =
      this.data.kind === 'venue'
        ? floorChoices
        : this.data.kind === 'floor'
          ? floorChoices.filter((f) => !venue?.floors?.includes(f))
          : venue?.floors?.length
            ? venue.floors
            : floorChoices;
    const floor = standalone(venue?.kind)
      ? '室外'
      : choices.includes(this.data.floor)
        ? this.data.floor
        : choices[0] || '';
    this.setData({
      campusId: campus.id,
      campusName: campus.name,
      campusIndex: campuses.indexOf(campus),
      venues: filtered,
      venueIndex: venue ? filtered.indexOf(venue) : 0,
      venueNames: filtered.map((v) => v.displayName || v.name),
      selectedKind: venue?.kind || '食堂',
      singleShop: standalone(venue?.kind || (this.data.kind === 'venue' ? this.data.venueKind : '')),
      nonFood: !food(venue?.kind || (this.data.kind === 'venue' ? this.data.venueKind : '')),
      venueId: venue?.id || '',
      venueName: venue?.name || (this.data.kind === 'venue' ? this.data.venueName : ''),
      floorChoices: choices,
      floor,
      floorIndex: Math.max(0, choices.indexOf(floor)),
    });
    await this.loadWindows();
    if (this.data.singleShop && this.data.editMenu && this.data.account) await this.loadExistingMenu();
  },
  changeCampus(event) {
    if(this.data.busy)return;
    const campus = campuses[Number(event.detail.value)];
    if (campus) {
      this.setData({ windowName: '', rows: [blank()], deletedIds: [] });
      return this.selectCampus(campus).catch((e) => this.setData({ error: e.message }));
    }
  },
  changeVenue(event) {
    if(this.data.busy)return;
    const venue = this.data.venues[Number(event.detail.value)];
    const choices =
      this.data.kind === 'floor'
        ? floorChoices.filter((f) => !venue?.floors?.includes(f))
        : venue?.floors?.length
          ? venue.floors
          : floorChoices;
    const floor = standalone(venue?.kind)
      ? '室外'
      : choices.includes(this.data.floor)
        ? this.data.floor
        : choices[0] || '';
    this.setData({
      selectedKind: venue?.kind || '食堂',
      singleShop: standalone(venue?.kind),
      nonFood: !food(venue?.kind),
      venueIndex: Number(event.detail.value),
      venueId: venue?.id || '',
      venueName: venue?.name || '',
      floorChoices: choices,
      floor,
      floorIndex: Math.max(0, choices.indexOf(floor)),
      windowName: '',
      ...(this.data.editMenu
        ? { rows: [], deletedIds: [], menuReady: false, removed: null, menuFailed: false }
        : {}),
    });
    return this.loadWindows().then(() =>
      this.data.singleShop && this.data.editMenu ? this.loadExistingMenu() : undefined
    );
  },
  changeFloor(event) {
    if(this.data.busy)return;
    this.setData({
      floorIndex: Number(event.detail.value),
      floor: this.data.floorChoices[Number(event.detail.value)],
      windowName: '',
      ...(this.data.editMenu
        ? { rows: [], deletedIds: [], menuReady: false, removed: null, menuFailed: false }
        : {}),
    });
    return this.loadWindows();
  },
  changeVenueKind(event) {
    const venueKind = venueKinds[Number(event.detail.value)];
    this.setData({
      venueKind,
      venueKindIndex: Number(event.detail.value),
      singleShop: standalone(venueKind),
      nonFood: !food(venueKind),
      floor: defaultFloor(venueKind),
      floorIndex: floorChoices.indexOf(defaultFloor(venueKind)),
    });
  },
  async loadWindows() {
    const req = (this.windowReq || 0) + 1;
    this.windowReq = req;
    const { campusId, venueId, floor, windowName } = this.data;
    if (this.data.locked) {
      const w = (await community.call('windowInfo', { id: this.data.locked })).window;
      if (req !== this.windowReq) return;
      if (
        !w ||
        w.campusId !== campusId ||
        w.venueId !== venueId ||
        w.floor !== floor ||
        w.windowName !== windowName
      )
        throw Error('窗口已变化，请返回重选');
      this.setData({ lockName: w.name, lockPlace: w.location || w.venueName });
      return;
    }
    const numbered=['window','merchant'].includes(this.data.kind);
    if(numbered)this.setData({slots:[],number:null,slotsBusy:true,slotError:false,windowOptions:[],windowIndex:0,newWindow:this.data.kind==='window',customWindow:this.data.kind==='window',numberOpen:false});
    let known = [];
    if (venueId)
      try {
        const r = await community.call('dishes', { campusId, venueId, floor, namesOnly:true });
        known = r.windows || [];
      } catch(err) {
        if(numbered&&req===this.windowReq&&!this.data.singleShop){
          this.setData({slotsBusy:false,slotError:true,error:'未读到本层窗口，请重试'});
          return;
        }
      }
    if (req !== this.windowReq) return;
    if (this.data.singleShop) {
      this.setData({
        windowName: this.data.venueName,
        windowOptions: [this.data.venueName],
        windowIndex: 0,
        customWindow: false,
      });
      return;
    }
    if(numbered){
      const slots=Array.from({length:100},(_,i)=>({n:i+1,name:''}));
      for(const name of known){
        const m=name.match(/^0*(100|[1-9]\d?)(?=号|[.．、 ·-]|$)/);
        if(m)slots[+m[1]-1].name=name;
      }
      this.setData({slots,slotsBusy:false,known,windowOptions:['选择已有窗口',...known],windowIndex:0});
      return;
    }
    const namedOnly = this.data.selectedKind === '小吃街';
    const existingOnly =
      ['windowPhoto', 'windowEdit', 'activity'].includes(this.data.kind) || this.data.editMenu;
    const options = ['请选择窗口', ...new Set(known), ...(existingOnly ? [] : ['按店名填写（无需编号）'])];
    const index = options.indexOf(windowName);
    this.setData({
      windowOptions: options,
      windowIndex: index >= 0 ? index : windowName || (namedOnly && !existingOnly) ? options.length - 1 : 0,
      customWindow: !existingOnly && ((!!windowName && index < 0) || (namedOnly && !windowName)),
    });
  },
  claimMode(e){
    this.setData({newWindow:!!+e.currentTarget.dataset.create,customWindow:!!+e.currentTarget.dataset.create,number:null,windowName:'',windowIndex:0,numberOpen:false});
  },
  openNumbers(){
    if(this.data.slotError){this.setData({error:''});return this.loadWindows();}
    if(!this.data.slotsBusy)this.setData({numberOpen:!this.data.numberOpen});
  },
  selectNumber(e){
    const n=+e.currentTarget.dataset.n, name=this.data.slots[n-1]?.name;
    if(!Number.isInteger(n)||n<0||n>100||this.data.slotsBusy||this.data.slotError)return;
    if(name&&!this.data.newWindow)return this.setData({windowName:name,windowIndex:this.data.windowOptions.indexOf(name),numberOpen:false});
    if(name||!this.data.newWindow)return;
    this.setData({number:n,numberOpen:false});
  },
  chooseWindow(e) {
    if(this.data.busy)return;
    if(this.data.kind==='merchant'){
      const i=+e.detail.value;
      return this.setData({windowIndex:i,numberOpen:false,windowName:i?this.data.windowOptions[i]:''});
    }
    const i = Number(e.detail.value),
      name = this.data.windowOptions[i],
      custom = name === '按店名填写（无需编号）';
    this.setData({
      windowIndex: i,
      customWindow: custom,
      windowName: custom || !i ? '' : name,
      deletedIds: [],
    });
    if (this.data.editMenu) {
      this.setData({ rows: [], deletedIds: [], menuReady: false, menuFailed: false, removed: null });
      this.loadExistingMenu();
    }
  },
  async loadExistingMenu() {
    const { campusId, venueId, floor, windowName } = this.data;
    if (!venueId || !windowName) return;
    const req = (this.editReq || 0) + 1;
    this.editReq = req;
    this.setData({ menuLoading: true, menuFailed: false, error: '', removed: null });
    try {
      let after = null,
        items = [];
      do {
        const r = await community.call('dishes', {
          campusId,
          venueId,
          floor,
          window: windowName,
          skipWindowList: true,
          after,
        });
        items.push(...r.items);
        after = r.next;
      } while (after && items.length < 300);
      if (
        req !== this.editReq ||
        windowName !== this.data.windowName ||
        floor !== this.data.floor ||
        venueId !== this.data.venueId
      )
        return;
      if (this.data.locked && items.some((d) => d.windowId !== this.data.locked))
        throw Error('菜单归属有变化，请重选窗口');
      if (items.length > 300 || after) throw Error('该窗口超过 300 项，请联系管理员分批维护');
      this.original = items.map((d) => ({ id: d.id, name: d.name, price: d.price }));
      this.setData({
        rows: items
          .slice(0, 300)
          .map((d) => blank(d.name, d.price === null ? '' : String(d.price / 100), d.id)),
        deletedIds: [],
        editor: !!items.length,
        menuReady: true,
      });
    } catch (e) {
      if (req === this.editReq) this.setData({ error: e.message, menuFailed: true });
    } finally {
      if (req === this.editReq) this.setData({ menuLoading: false });
    }
  },
  dateField(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  openEditor() {
    this.setData({
      editor: true,
      pasteNote: '',
      rows: this.data.rows.length || this.data.deletedIds.length ? this.data.rows : [blank()],
    });
  },
  dismissEditor(){this.closeEditor();},
  closeEditor() {
    this.setData({
      editor: false,
      rows: this.data.rows.filter((r) => r.dishId || r.name.trim() || String(r.price).trim()),
    });
  },
  noop() {},
  field(event) {
    this.setData({ [event.currentTarget.dataset.field]: event.detail.value });
  },
  changeRow(event) {
    const { index, field } = event.currentTarget.dataset;
    this.setData({ ['rows[' + index + '].' + field]: event.detail.value });
  },
  addRow() {
    if (this.data.rows.length >= 300) return wx.showToast({ title: '单份菜单最多300项', icon: 'none' });
    this.setData({ rows: [...this.data.rows, blank()] });
  },
  removeRow(event) {
    const item = this.data.rows.find((x) => x.id === event.currentTarget.dataset.id);
    this.setData({
      removed: item ? { item, i: this.data.rows.indexOf(item) } : null,
      rows: this.data.rows.filter((x) => x.id !== event.currentTarget.dataset.id),
      deletedIds: item?.dishId
        ? [...new Set([...this.data.deletedIds, item.dishId])]
        : this.data.deletedIds,
    });
  },
  undoRow() {
    const { rows, removed, deletedIds } = this.data;
    if (!removed || rows.length >= 300) return;
    const next = rows.slice();
    next.splice(removed.i, 0, removed.item);
    this.setData({
      rows: next,
      removed: null,
      deletedIds: deletedIds.filter((id) => id !== removed.item.dishId),
    });
  },
  previewSource() {
    if (this.data.source) wx.previewImage({ urls: [this.data.source] });
  },
  pasteInput(e) {
    this.setData({ pasted: e.detail.value, pasteError: '' });
  },
  pasteFailure(message) {
    this.setData({ pasteError: message });
  },
  parsePasted() {
    const rows = parseTextMenu(this.data.pasted);
    if (!rows.length) return this.pasteFailure('未找到可录入的内容，请在名称后加空格和价格');
    const keep = this.data.rows.filter((r) => r.name.trim() || String(r.price).trim());
    const seen = new Set(keep.map((r) => r.name.trim()));
    const extra = rows.filter((r) => !seen.has(r.name));
    if (!extra.length) return this.pasteFailure('这些名称已录入，可点左侧按钮核对价格');
    if (keep.length + extra.length > 300) return this.pasteFailure('单份菜单最多 300 项，请分次录入');
    const ignored = rows.length - extra.length;
    this.setData({
      rows: [...keep, ...extra.map((r) => blank(r.name, r.price))],
      pasted: '',
      pasteError: '',
      editor: true,
      error: '',
      pasteNote:
        '已添加 ' +
        extra.length +
        ' 项' +
        (ignored ? '，已有的 ' + ignored + ' 项未覆盖' : '') +
        '，请核对名称和价格。',
    });
  },
  toggleManual(){ this.setData({manualMenu:true}); },
  async pick() {
    if (this.data.busy) return;
    this.setData({ error:'',busy:true,stage:'选择照片…' });
    try {
      const file = await community.choosePhoto(this.data.kind);
      if (!file) return;
      if(this.data.editor)this.setData({editor:false});
      this.setData({
        source: file.tempFilePath,
        fileID: '',
        coverFileID: '',
        coverNotice: '',
        busy: true,
        stage: '上传照片…',
      });
      const purpose = ['window', 'windowEdit'].includes(this.data.kind) ? 'windowPhoto' : this.data.kind;
      const fileID = await community.upload(file,purpose);
      this.setData({fileID,coverFileID:this.data.kind==='menu'&&!this.data.editMenu?fileID:'',
        coverNotice:this.data.kind==='menu'?'照片已上传，提交后由后台核对':''});
      const d=this.data;
      if(d.kind==='menu'&&d.locked&&d.lockName&&!d.nonFood&&!d.editMenu&&!d.manualMenu&&
         !d.pasted.trim()&&!d.deletedIds.length&&!d.rows.some(r=>r.name.trim()||String(r.price).trim())){
        this.setData({busy:false,stage:'正在提交…'});
        return await this.submit();
      }
    } catch (error) {
      const manual = this.data.kind === 'menu' && !this.data.rows.length;
      this.setData({
        error: error.message,
        ...(manual ? { rows: [blank()] } : {}),
      });
    } finally {
      this.setData({ busy: false });
    }
  },
  viewReceipt(){wx.redirectTo({url:'/pages/submissions/index?id='+encodeURIComponent(this.data.receipt)})},
  async submit() {
    if(this.data.receipt)return;
    if (this.data.busy) return;
    if(this.data.source&&!this.data.fileID)return this.setData({error:'照片未上传成功，请重新选择'});
    if(this.data.newWindow&&this.data.selectedKind!=='小吃街'&&!this.data.singleShop&&this.data.number==null){
      this.openNumbers();wx.showToast({title:'请选择编号或无编号',icon:'none'});return;
    }
    if (this.data.kind === 'menu' && this.data.pasted.trim()) {
      const message = '还有文字未录入，请先拆分校对或清空输入框';
      this.pasteFailure(message);
      if (wx.showToast) wx.showToast({ title: message, icon: 'none' });
      if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 200 });
      return;
    }
    this.setData({ busy: true, error: '' });
    const {
      kind,
      campusId,
      venueId,
      venueName,
      venueKind,
      floor,
      windowName,
      contact,
      dishId,
      fileID,
      coverFileID,
      remark,
      deletedIds,
      rows: draftRows,
      activityTitle,
      activityBody,
      activityStart,
      activityEnd,
    } = this.data;
    const rows=draftRows.filter(r=>r.dishId||r.name.trim()||String(r.price).trim());
    try {
      if (rows.some(r=>!r.name.trim()))throw Error('请补充菜名或删除空白项');
      if (kind !== 'venue' && kind !== 'photo' && !venueId) throw Error('请选择已有食堂');
      if (kind === 'menu' && !fileID && !deletedIds.length && !rows.some((r) => r.name.trim()))
        throw Error('请先录入至少一道菜或服务项目');
      if (['window','menu'].includes(kind) && rows.length > 300) throw Error('单份菜单最多300项');
      if (kind === 'merchant' && !this.data.source) throw Error('请拍摄一张窗口内部向外的照片');
      if (this.data.locked && !this.data.lockName) throw Error('请返回重选窗口');
      if (
        kind === 'menu' &&
        this.data.editMenu &&
        (!this.data.menuReady || this.data.menuLoading || this.data.menuFailed)
      )
        throw Error('请先选择窗口并读取菜单');
      if (
        ['window','menu'].includes(kind) &&
        new Set(rows.map((r) => r.name.normalize('NFKC').replace(/\s+/g, '').toLowerCase())).size !==
          rows.length
      )
        throw Error('菜单中有同名项，请合并后再提交');
      const changes =
        kind === 'menu' && this.data.editMenu
          ? rows.filter((r) => {
              const prior = this.original?.find((d) => d.id === r.dishId);
              return (
                !prior ||
                prior.name !== r.name.trim() ||
                (prior.price === null ? '' : String(prior.price / 100)) !== String(r.price).trim()
              );
            })
          : rows;
      if (kind === 'menu' && !fileID && !deletedIds.length && !changes.length) throw Error('菜单尚未修改');
      const { id, status, reviewIncomplete } = await community.call('submit', {
        expectedWindow: this.data.locked,
        kind:kind==='window'&&changes.length?'menu':kind,
        campusId,
        venueId,
        venueName,
        venueKind,
        floor,
        windowName:this.data.newWindow&&this.data.number?this.data.number+'号窗口'+(windowName.trim()?' · '+windowName.trim():''):windowName,
        contact,
        dishId,
        fileID:kind==='window'&&changes.length?'':fileID,
        coverFileID:kind==='window'&&changes.length?fileID:coverFileID,
        remark,
        deletedIds,
        rows: changes,
        activityTitle,
        activityBody,
        activityStart: activityStart ? activityStart + 'T00:00:00+08:00' : '',
        activityEnd: activityEnd ? activityEnd + 'T23:59:59+08:00' : '',
      });
      if(status!=='approved'&&fileID&&!this.data.nonFood&&['menu','window'].includes(kind)&&!changes.length){
        this.setData({receipt:id});
      }else wx.showToast({
        title: status==='approved'?'已发布':reviewIncomplete?'已保存，请在记录中核对':'已提交审核',
        icon: reviewIncomplete?'none':'success',
      });
      if (id && campusId) require('../../services/local').write('notice-' + campusId, id);
      if(this.data.receipt)return;
      wx.redirectTo({
        url: '/pages/submissions/index?id=' + encodeURIComponent(id),
      });
    } catch (error) {
      this.setData({ error: error.message });
    } finally {
      this.setData({ busy: false });
    }
  },
});
