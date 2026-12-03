'use strict';
importScripts('jszip.min.js','engine.js');
const E=ZDEngine;
let reference=null,parsed=null,dataset=null,overrides={},source='',queryId=0;
const send=(type,data={},transfer=[])=>postMessage({type,...data},transfer);
const progress=(percent,label)=>send('progress',{percent,label});
function referenceInfo(){const hn=reference.hnMaster;return {source:reference.source,masterSource:reference.masterSource,historySource:reference.historySource,master:reference.masterRows.length,keys:reference.lookup.size,history:Object.values(reference.history).filter(x=>x[3]==='ZZ').length,hn:hn?{source:hn.source,rows:hn.rowCount,keys:hn.lookup.size,conflicts:hn.conflicts,missing:hn.missing}:null};}
function ready(){send('loaded',{source,format:parsed?.format||'CSV / ข้อความ',headerRow:parsed?.headerRow||1,reference:referenceInfo(),preprocessing:E.preprocessingSummary(dataset.records),count:dataset.records.length,summary:E.summarize(dataset.records),choices:E.choices(dataset.records),control:dataset.control,controlMatches:dataset.controlMatches,controlRow:dataset.controlRow,settings:dataset.settings,modified:Object.keys(overrides).length,zz:dataset.records.filter(r=>r.historyUsed).length});}
function settings(s){return {asof:E.dateSerial(s.date),year:Number(s.year)};}
function payload(r){return {id:r.id,v:r.v,issues:r.issues,sourceRow:r.sourceRow,rawPosting:r.rawPosting,rawAssignment:r.rawAssignment,adjustments:r.adjustments,rawYear:r.rawYear,modified:r.modified};}
self.onmessage=async function(event){
 const m=event.data;
 try{
  if(m.type==='init'){
   let ref;
   if(m.referenceObject)ref=m.referenceObject;
   else{const z=await JSZip.loadAsync(m.reference,{base64:true});ref=JSON.parse(await z.file('reference.json').async('string'));}
   reference=E.loadReference(ref);
   send('initialized',{reference:referenceInfo()});return;
  }
  if(m.type==='exportReference'){
   const hn=reference.hnMaster;
   send('referenceExport',{data:{masterHeaders:reference.masterHeaders,masterRows:reference.masterRows,masterSource:reference.masterSource,history:reference.history,ambiguous:reference.ambiguous,historySource:reference.historySource,hn:hn?{headers:hn.headers,rows:hn.rows,source:hn.source}:null}});return;
  }
  if(m.type==='import'){
   progress(8,'กำลังตรวจรูปแบบไฟล์และอ่านหัวตาราง');await new Promise(r=>setTimeout(r,0));
   const p=await E.importRawFile(m.buffer,m.encoding);progress(35,'กำลังจับคู่ HN ปรับวันที่ และคำนวณอายุหนี้');await new Promise(r=>setTimeout(r,0));
   const a=E.analyze(p,reference,settings(m.settings),overrides);parsed=p;dataset=a;source=m.name;ready();return;
  }
  if(m.type==='demo'){
   const sample=[...reference.lookup].find(([k,x])=>x.every(v=>v!==null&&v!==''&&!String(v).startsWith('#'))&&/^\d{16}.$/.test(k));
   if(!sample)throw new Error('ไม่มีข้อมูลอ้างอิงสำหรับตัวอย่าง');
   const [key]=sample,headers=E.MAP.map(x=>x[0]),base=Object.fromEntries(headers.map(x=>[x,'']));
   Object.assign(base,{'Account':key.slice(8,16),'G/L Account':key.slice(0,8),'Special G/L Ind.':key.slice(16),'Company Code':'1000','Fiscal Year':'2026','Document Type':'ZD','Posting Date':'2026-07-01','Document Date':'2026-07-01','Net Due Date':'2026-07-01','Reference Key 1':'OPD','Posting Key':'9'});
   const inputs=[['DEMO001','12500.00','2026-10-15','ZD'],['DEMO002','3500.50','2026-08-01','ZD'],['DEMO003','-500.00','2026-07-01','ZD'],['DEMO004','4200.00','2026-06-01','ZZ'],['DEMO005','800.00','2026-11-01','ZD']];
   const rows=inputs.map(([doc,amount,date,typ],i)=>{const r={...base,'Document Number':doc,'Amount in Local Currency':amount,'Posting Date':date,'Document Type':typ};if(i===4)r['Account']='DEMO_UNKNOWN';return headers.map(h=>r[h]);});
   const p={headers,rows,delimiter:','};dataset=E.analyze(p,reference,settings(m.settings),overrides);parsed=p;source='ตัวอย่างสาธิต 5 รายการ (ข้อมูลสมมติ)';ready();return;
  }
  if(m.type==='recalculate'){
   if(!parsed)throw new Error('กรุณานำเข้าข้อมูลก่อน');
   dataset=E.analyze(parsed,reference,settings(m.settings),overrides);ready();return;
  }
  if(m.type==='query'){
   if(!dataset)return;queryId=m.id;
   const rows=E.select(dataset.records,m.filters,m.tab==='review'?'review':'all'),summary=E.summarize(rows);
   const size=Math.max(1,Math.min(200,m.size||50)),pages=Math.max(1,Math.ceil(rows.length/size)),page=Math.min(Math.max(1,m.page||1),pages);
   send('query',{id:m.id,summary,page,pages,total:rows.length,rows:rows.slice((page-1)*size,page*size).map(payload)});return;
  }
  if(m.type==='detail'){
   const r=dataset?.records.find(x=>x.id===m.id);if(!r)throw new Error('ไม่พบรายการ');send('detail',{record:payload(r),override:overrides[r.id]||{}});return;
  }
  if(m.type==='edit'){
   const r=dataset?.records.find(x=>x.id===m.id);if(!r)throw new Error('ไม่พบรายการ');
   if(m.reset)delete overrides[m.id];else overrides[m.id]={...overrides[m.id],...m.values};
   E.derive(r,dataset.settings,overrides);ready();send('edited');return;
  }
  if(m.type==='reference'){
   progress(10,'กำลังอ่านไฟล์อ้างอิง');let ref;
   if(/\.xlsx$/i.test(m.name)){
    ref=await E.referenceFromXlsx(m.buffer);
    if(ref.hasHistorySheet)ref.historySource=m.name;
    else{ref.history=reference.history;ref.ambiguous=reference.ambiguous;ref.historySource=reference.historySource;}
   }
   else if(/\.csv$/i.test(m.name)){const p=E.csvParse(E.decode(m.buffer,m.encoding));ref={...reference,masterHeaders:p.headers,masterRows:p.rows};}
   else throw new Error('ข้อมูลอ้างอิงรองรับ .xlsx ที่มีตาราง master หน่วยงาน (ชีตชื่อใดก็ได้) หรือ .csv ของ master');
   ref.source=m.name;ref.masterSource=m.name;ref.hnMaster=reference.hnMaster;const loaded=E.loadReference(ref);
   const a=parsed?E.analyze(parsed,loaded,dataset.settings,overrides):null;
   reference=loaded;if(a){dataset=a;ready();}else send('initialized',{reference:referenceInfo()});
   send('referenceUpdated');return;
  }
  if(m.type==='hnMaster'){
   progress(10,'กำลังอ่าน master ชดเชยและตรวจ Reference ซ้ำ');
   const hnMaster=await E.hnMasterFromFile(m.buffer,m.name,m.encoding),next={...reference,hnMaster};
   const a=parsed?E.analyze(parsed,next,dataset.settings,overrides):null;
   reference=next;if(a){dataset=a;ready();}else send('initialized',{reference:referenceInfo()});
   send('hnMasterUpdated');return;
  }
  if(m.type==='saveEdits'){
   const text=JSON.stringify({format:'ZD-ANALYZER-EDITS',version:1,createdAt:new Date().toISOString(),referenceSource:reference.source,overrides},null,2);
   send('download',{buffer:new TextEncoder().encode(text).buffer,name:'ZD_corrections_'+new Date().toISOString().slice(0,10)+'.json',mime:'application/json'});return;
  }
  if(m.type==='loadEdits'){
   const obj=JSON.parse(E.decode(m.buffer,'utf-8'));
   if(obj.format!=='ZD-ANALYZER-EDITS'||obj.version!==1||!obj.overrides||Array.isArray(obj.overrides)||typeof obj.overrides!=='object')throw new Error('ไฟล์นี้ไม่ใช่ไฟล์การแก้ไขของ ZD Analyzer');
   const clean=Object.create(null);
   for(const [id,fields]of Object.entries(obj.overrides)){
    if(!fields||typeof fields!=='object'||Array.isArray(fields))throw new Error('รูปแบบรายการแก้ไขไม่ถูกต้อง');
    clean[id]={};for(const [k,v]of Object.entries(fields)){
     if(!['1','2','3','4','12','13','19','35','36'].includes(k)||!(v===null||typeof v==='string'||typeof v==='number'))throw new Error('พบข้อมูลแก้ไขที่ไม่รองรับ');
     clean[id][k]=v;
    }
   }
   overrides={...overrides,...clean};if(parsed){dataset=E.analyze(parsed,reference,dataset.settings,overrides);ready();}
   send('editsLoaded',{count:Object.keys(clean).length});return;
  }
  if(m.type==='export'){
   if(!dataset)throw new Error('กรุณาวิเคราะห์ข้อมูลก่อน');
   const rows=m.scope==='all'?dataset.records:E.select(dataset.records,m.filters,m.tab==='review'?'review':'all');
   const scope=m.scope==='all'?'ทุกรายการในไฟล์ต้นทาง':'ผลที่กรอง'+(m.tab==='review'?' / เฉพาะรอตรวจสอบ':'');
   progress(0,'กำลังเตรียมส่งออก');
   const buffer=await E.exportWorkbook(rows,reference,dataset.settings,{source,scope,filters:m.scope==='all'?'ไม่มี':m.filterDescription,control:dataset.control,controlMatches:dataset.controlMatches},progress);
   const base=source.replace(/\.[^.]+$/,'').replace(/[<>:"/\\|?*\u0000-\u001F]/g,'_').slice(0,80);
   send('download',{buffer,name:base+'_analyzed_'+E.iso(dataset.settings.asof)+(m.scope==='all'?'':'_filtered')+'.xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},[buffer]);return;
  }
 }catch(error){send('error',{message:error.message||String(error),action:m.type});}
};
