import {readFile} from 'node:fs/promises';
import {parseTimeline} from '../../dist/services/TimelineParser.js';
import {RawTimelineSchema} from '../../dist/schemas/RawTimelineSchema.js';

// Use the backend validator even when the JSON starts with a UTF-8 BOM.
export async function readTimeline(path) {
  try {
    return {raw:await parseTimeline(path),bom:false};
  } catch(error) {
    if (!(error instanceof SyntaxError)) throw error;
    const text=await readFile(path,'utf8');
    if(text.charCodeAt(0)!==0xfeff) throw error;
    return {raw:RawTimelineSchema.parse(JSON.parse(text.slice(1))),bom:true};
  }
}

function utcStamp(ms) {
  return new Date(ms).toISOString().slice(0,19).replace(/\D/g,'');
}
function filenameTime(s) {
  if (!/^\d{14}$/.test(s)) return null;
  const ms=Date.UTC(+s.slice(0,4),+s.slice(4,6)-1,+s.slice(6,8),+s.slice(8,10),+s.slice(10,12),+s.slice(12,14));
  return Number.isFinite(ms) && utcStamp(ms)===s ? ms:null;
}
export function resolveTime(t,raw) {
  const fromName=filenameTime(t.date+t.time);
  const value=raw.daterecorded;
  const rawMs=/^\d{10}$/.test(value)?Number(value)*1000:/^\d{13}$/.test(value)?Number(value):null;
  // Ignore placeholder values and timeline offsets when inferring a date.
  const fromData=rawMs!==null && rawMs>=Date.UTC(2003,0,1) && rawMs<Date.UTC(2100,0,1)?rawMs:null;
  const ms=fromData??fromName;
  if (ms===null) throw new RangeError('Fecha no válida');
  return {stamp:utcStamp(ms),timeSource:fromData!==null?'daterecorded':'archivo',
    differs:fromData!==null && fromName!==fromData};
}
export function issue(error) {
  const first=error?.cause?.issues?.[0]??error?.issues?.[0];
  if(first) return 'Formato inválido · '+first.path.join('.');
  if(error instanceof SyntaxError) return 'JSON incompleto o inválido';
  if(error instanceof RangeError) return 'Fecha no válida';
  if(error?.code==='ENOENT') return 'Archivo desaparecido';
  if(error?.code==='EACCES'||error?.code==='EPERM') return 'Sin permiso de lectura';
  return 'Error de lectura';
}
