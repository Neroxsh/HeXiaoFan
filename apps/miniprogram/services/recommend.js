const {classify}=require('./balance');
const {describeDish}=require('./catalog');
const {food}=require('./venue-types');
const GROUPS={veg:'蔬菜',fruit:'水果',grain:'谷薯',protein:'鱼肉蛋豆',dairy:'奶类'};
// Match what a name actually supports. A mixed dish is a possible source, not a known serving size.
function match(name,group){if(typeof name!=='string'||!GROUPS[group])return false;const n=name.trim();if(group==='dairy'&&/奶茶|奶盖|奶昔|奶糖|奶油|乳酸菌饮料|奶味|奶香/.test(n))return false;if(group==='fruit'&&/果汁|奶茶|饮料|果味|糖果/.test(n))return false;return classify(n).includes(group);}
function candidates(items,group,campusId){const seen=new Map();for(const d of items||[]){if(!d||!d.id||d.archived||!food(d.venueKind)||d.campusId!==campusId||!match(d.name,group))continue;seen.set(d.id,d);}return [...seen.values()].map(describeDish).sort((a,b)=>{const mixA=classify(a.name).length,mixB=classify(b.name).length;return mixA-mixB||Number(!a.photo)-Number(!b.photo)||(a.price===null?Infinity:a.price)-(b.price===null?Infinity:b.price)||a.name.localeCompare(b.name,'zh-CN');});}
// Bounded pagination prevents a huge catalogue from blocking the page or burning resources.
// Even a filtered/empty page may have a continuation cursor.
async function collect(fetch,campusId,cursor=null,maxPages=3){const items=[];let pages=0,next=cursor,done=false;do{const result=await fetch({campusId,after:next,foodOnly:true});if(!result||!Array.isArray(result.items))throw Error('菜品加载失败');items.push(...result.items);const previous=next;next=result.next||null;pages++;if(next&&next===previous)throw Error('分页异常，请重试');done=!next;}while(!done&&pages<maxPages);return {items,next,done};}
module.exports={GROUPS,match,candidates,collect};
