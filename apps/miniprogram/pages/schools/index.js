const api = require('../../services/community');
const { getCampus, read, selectCampus } = require('../../services/local');
const { campuses } = require('../../services/catalog');
const labels = { pending: '待审核', rejected: '已退回', approved: '已收录' };
// Legacy campuses use hashed IDs while national presets use Ministry codes.
const norm = s => (s || '').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const unique = (rows, key) => [...new Map(rows.map(x=>[key(x),x])).values()];
const official = require('./universities').filter(x=>x[1]!=='河南大学').map(([code,school,city])=>({
  school,city,schoolId:'u'+code,id:'u'+code,name:'全校'
}));
const schoolIndex = new Map(official.map(x=>[norm(x.school),x]));
Page({
  data: {
    mode: 'find',
    query: '',
    items: [],
    recent: [],
    campus: {},
    draft: { school: '', city: '', name: '', source: '' },
    note: '',
    next: null,
  },
  async onLoad() {
    this.setData({
      campus: getCampus(),
      recent: read('recent-campuses', []),
      items: [],
    });
    const role = api
      .call('account')
      .then((a) => this.setData({ admin: a.account?.role === 'admin', logged: !!a.account }))
      .catch(() => {});
    await Promise.all([role, this.load()]);
  },
  onUnload() {
    clearTimeout(this.timer);
    this.seq++;
  },
  findSchools(){
    const q=norm(this.data.query);
    const recent=new Set(this.data.recent.map(x=>norm(x.school)));
    const current=norm(this.data.campus.school);
    const bySchool=new Map();
    const rows=[this.data.campus,...this.data.recent,...campuses.slice(0,3),...this.remote,...official];
    for(const x of rows){
      if(q&&!norm(x.school+x.name+x.city).includes(q))continue;
      const key=norm(x.school);
      if(bySchool.has(key))continue;
      const ref=schoolIndex.get(key)||x;
      bySchool.set(key,{id:ref.schoolId||key,school:ref.school,tag:key===current?'当前学校':recent.has(key)?'最近访问':''});
    }
    this.setData({items:[...bySchool.values()].slice(0,this.limit),
      next:this.cursor||(bySchool.size>this.limit?'local':null)});
  },
  async load(append=false){
    const {mode,query,next,selectedSchool}=this.data;
    if(mode==='find'&&selectedSchool)return this.openSchool(null,append);
    const seq=this.seq=(this.seq||0)+1;
    if(mode==='find'){
      if(!append){this.remote=[];this.cursor=null;this.limit=24;}
      else this.limit+=24;
      this.findSchools();
      if(append&&!this.cursor)return;
    }
    this.setData({busy:true,error:''});
    try{
      const result=await api.call(mode==='find'?'campusSearch':'campusRequests',{
        query,queue:mode==='review',after:append?next:null
      });
      if(seq!==this.seq)return;
      if(mode==='find'){
        this.remote.push(...result.items);
        this.cursor=result.next;
        this.findSchools();
      }else{
        const rows=result.items.map(x=>({...x,label:labels[x.status]||''}));
        this.setData({items:append?this.data.items.concat(rows):rows,next:result.next||null});
      }
    }catch(err){
      if(seq===this.seq&&(mode!=='find'||!this.data.items.length))this.setData({error:err.message});
    }finally{if(seq===this.seq)this.setData({busy:false});}
  },
  async openSchool(e,append=false){
    const school=e?e.currentTarget.dataset.school:this.data.selectedSchool;
    if(!school)return;
    const key=norm(school),seq=++this.seq;
    const matches=x=>norm(x.school)===key&&(!x.status||x.status==='approved');
    const base=append?this.data.items:unique([...campuses.slice(0,3),...this.remote,this.data.campus,...this.data.recent,schoolIndex.get(key)].filter(x=>x&&matches(x)),x=>x.id);
    const after=append?this.data.next:null;
    this.setData({selectedSchool:school,items:base,busy:true,error:'',next:null});
    if(!append)wx.pageScrollTo?.({scrollTop:0,duration:180});
    try{
      const result=await api.call('campusSearch',{query:school,after});
      if(seq!==this.seq)return;
      const items=unique([...base,...result.items.filter(matches)],x=>x.id);
      this.setData({items,next:result.next||null});
    }catch(err){
      if(seq===this.seq&&(!base.length||append))this.setData({error:err.message,next:after});
    }finally{if(seq===this.seq)this.setData({busy:false});}
  },
  backSchools(){
    this.seq++;
    this.setData({selectedSchool:'',error:'',busy:false});
    this.findSchools();
    if(!this.remote.length&&!this.cursor)this.load();
  },
  more() {
    if (this.data.next && !this.data.busy) return this.load(true);
  },
  retry() {
    return this.load();
  },
  search(e) {
    clearTimeout(this.timer);
    this.seq++;
    this.setData({ query: e.detail.value, items: [], busy: true, next: null });
    this.timer = setTimeout(() => this.load(), 240);
  },
  async switchMode(e) {
    if (this.data.saving) return;
    const mode = e.currentTarget.dataset.mode;
    clearTimeout(this.timer);
    this.seq++;
    const school=this.data.selectedSchool||'';
    if(mode==='apply'&&school)this.setData({draft:{school,name:'',city:'',source:''}});
    this.setData({ selectedSchool:'',lockedSchool:mode==='apply'&&!!school, mode, error: '', items: [], next: null, busy: false, active: '', note: '' });
    if (mode !== 'apply') await this.load();
  },
  choose(e) {
    const id = e.currentTarget.dataset.id;
    if(this.data.mode==='find'&&!this.data.selectedSchool)return;
    const c = this.data.items.find((x) => x.id === id);
    if (!c || (c.status && c.status !== 'approved')) return;
    const { schoolId, school, name, city } = c;
    if (selectCampus({ id, schoolId, school, name, city: city || '' }))
      wx.switchTab({ url: '/pages/canteen/index' });
  },
  field(e) {
    this.setData({ ['draft.' + e.currentTarget.dataset.key]: e.detail.value });
  },
  async submit() {
    if (this.data.saving) return;
    const draft = this.data.draft;
    if (!Object.values(draft).every((v) => v.trim())) return this.setData({ error: '请填完四项信息' });
    this.setData({ saving: true, error: '' });
    try {
      if (!this.data.logged) await api.call('login');
      await api.call('submitCampus', draft);
      this.setData({
        logged: true,
        mode: 'mine',
        draft: { school: '', city: '', name: '', source: '' },
        items: [],
        next: null,
      });
      await this.load();
      wx.showToast({ title: '已提交' });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ saving: false });
    }
  },
  expand(e) {
    this.setData({ active: e.currentTarget.dataset.id, note: '' });
  },
  note(e) {
    this.setData({ note: e.detail.value });
  },
  review(e) {
    const row = this.data.items.find((x) => x.id === this.data.active);
    if (!row || this.data.saving) return;
    const verdict = e.currentTarget.dataset.verdict,
      note = this.data.note.trim();
    if (verdict === 'rejected' && !note) return this.setData({ error: '请填写退回原因' });
    wx.showModal({
      title: verdict === 'approved' ? '确认收录？' : '确认退回？',
      content: row.school + ' · ' + row.name,
      success: async (r) => {
        if (!r.confirm || this.data.saving) return;
        this.setData({ saving: true, error: '' });
        try {
          await api.call('reviewCampus', { id: row.id, version: row.version, verdict, note });
          this.setData({ active: '', note: '' });
          await this.load();
        } catch (e) {
          this.setData({ error: e.message });
        } finally {
          this.setData({ saving: false });
        }
      },
    });
  },
});
