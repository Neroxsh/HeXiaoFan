'use strict';
const MAX_BASE64=1800000;
function decode(value){if(typeof value!=='string'||value.length<16||value.length>MAX_BASE64||!/^[A-Za-z0-9+/]+={0,2}$/.test(value)||value.length%4!==0)throw Error('图片格式或大小无效');const content=Buffer.from(value,'base64');const jpg=content[0]===255&&content[1]===216&&content[2]===255;const png=content.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));if(!jpg&&!png)throw Error('仅支持JPEG或PNG图片');return {content,extension:jpg?'jpg':'png'};}
const path=handle=>typeof handle==='string'?handle.match(/^hxfmedia:([a-z0-9]{20,65})$/)?.[1]||'':'';
function mediaAdapter(cloud,store,bucket){
 async function resolve(handle){const key=path(handle);if(!key)throw Error('无效图片');const t=await store.get('uploads',key);if(!t||t.status!=='ready'||!t.cloudFileID)throw Error('图片未上传成功');return t.cloudFileID;}
 return {path,decode,resolve,
 async safePortrait(handle){
   const fileID=await resolve(handle);
   const {fileContent}=await cloud.downloadFile({fileID});
   if(!fileContent?.length||fileContent.length>1000000)return false;
   const result=await cloud.openapi.security.imgSecCheck({media:{
     contentType:fileContent[0]===255?'image/jpeg':'image/png',buffer:fileContent
   }});
   return (result?.errCode??result?.errcode)===0;
 },
 async upload(token,image){if(!/^[a-z0-9]{20,65}$/.test(token))throw Error('无效上传编号');const r=await cloud.uploadFile({cloudPath:`${bucket}/incoming/${token}.${image.extension}`,fileContent:image.content});if(!r?.fileID)throw Error('上传失败');return r.fileID;},async check(handle){const fileID=await resolve(handle);const r=await cloud.getTempFileURL({fileList:[fileID]});if(!r.fileList?.[0]?.tempFileURL)throw Error('图片未上传成功');},async remove(handle){const fileID=await resolve(handle);await cloud.deleteFile({fileList:[fileID]});},async urls(handles){const result={};const pairs=(await Promise.all(handles.map(async handle=>{try{return [handle,await resolve(handle)];}catch{return null;}}))).filter(Boolean);for(let i=0;i<pairs.length;i+=20){const block=pairs.slice(i,i+20);let fileList;try{({fileList}=await cloud.getTempFileURL({fileList:block.map(x=>x[1])}));}catch{continue;}const map=new Map((fileList||[]).filter(x=>x.tempFileURL).map(x=>[x.fileID,x.tempFileURL]));for(const [handle,fileID] of block)if(map.has(fileID))result[handle]=map.get(fileID);}return result;}};
}
module.exports={mediaAdapter,decode,path};
