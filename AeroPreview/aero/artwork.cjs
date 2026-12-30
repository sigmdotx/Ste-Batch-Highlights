'use strict';
const {createHash}=require('node:crypto');

// Send image bytes only when the window has no cached copy.
// These rows belong to the response and are discarded by the main process.
function compactImages(rows,field,known){
  const sent=new Set(Array.isArray(known)?known:[]);
  for(const row of rows){
    const image=row[field];
    if(!image)continue;
    const {bytes,type}=image;
    const key=createHash('sha256').update(bytes).digest('hex');
    row[field]=sent.has(key)?{key}:{key,type,bytes};
    sent.add(key);
  }
  return rows;
}

module.exports={compactImages};
