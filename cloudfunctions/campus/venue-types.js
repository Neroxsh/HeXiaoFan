const kinds=['食堂','小吃街','水果店','理发店','便利店','其他生活服务'];
const standalone=k=>kinds.slice(2).includes(k);
const food=k=>!['理发店','便利店','其他生活服务'].includes(k);
const validKind=k=>kinds.includes(k)?k:'食堂';
const defaultFloor=k=>k==='食堂'?'一楼':'室外';
module.exports={kinds,standalone,food,validKind,defaultFloor};
