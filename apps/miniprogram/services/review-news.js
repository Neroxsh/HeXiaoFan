const {read,write,getCampus}=require('./local');
const community=require('./community');
const petals=Array.from({length:32},(_,i)=>({
  id:i,style:'left:'+((i*37)%100)+'%;background:'+['#7397ef','#ffb046','#ef816e','#65c09a'][i%4]+';animation-delay:'+(i%7)*46+'ms;animation-duration:'+(1050+i%5*110)+'ms'
}));
function stop(page){
  clearInterval(page.newsTimer);
  clearTimeout(page.confettiTimer);
  page.newsSeq=(page.newsSeq||0)+1;
  if(page.data.applause)page.setData({applause:null});
}
function watch(page){
  if(typeof wx.setTabBarBadge!=='function')return;
  stop(page);
  const seq=page.newsSeq;
  let busy=false;
  async function update(){
    if(busy)return;
    const campus=getCampus().id;
    busy=true;
    try{
      const info=await community.call('reviewNews');
      if(page.newsSeq!==seq||getCampus().id!==campus)return;
      const n=info.pending>99?'99+':String(info.pending||'');
      if(n)wx.setTabBarBadge({index:3,text:n});
      else wx.removeTabBarBadge({index:3});
      if(page.data.pendingReviews!==n)page.setData({pendingReviews:n});
      if(!info.accountId)return;
      const key='approved-'+campus+'-'+info.accountId;
      const prev=read(key,null),last=info.latest;
      if(!last){if(prev===null)write(key,'none');return;}
      if(prev===last.id)return;
      write(key,last.id);
      if(prev===null && read('notice-'+campus,'')!==last.id)return;
      page.setData({applause:{title:last.title,petals}});
      page.confettiTimer=setTimeout(()=>page.setData({applause:null}),2350);
    }catch{}finally{busy=false;}
  }
  update();
  page.newsTimer=setInterval(update,45000);
}
module.exports={watch,stop};
