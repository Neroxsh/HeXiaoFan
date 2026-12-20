function decodeRoute(value){if(typeof value!=='string')return '';try{return decodeURIComponent(value);}catch{return value;}}
module.exports={decodeRoute};
