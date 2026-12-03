(function(root){
'use strict';
const COLUMNS=["GL&Customer&Sp.gl","FiscalYear","สิทธิ","กลุ่มลูกหนี้","Due.Date(วัน)","BaselineDate(วันที่กำหนดชำระ)","Adateasat(วันที่รายงาน)","Aoverday(วัน)","ช่วงอายุลูกหนี้-","ช่วงอายุลูกหนี้","St","Account","Assignment","Name","DocumentNo","Typ","PK","Reference","Doc Date","Pstng Date","Baseline Date","S","   Amt in loc.cur.","Ref.key 1","Ref.key 2","Text","Clearing","Clrng doc.","G/L","CoCd","Year/month","BusA","Year","Reference key 3","User Name","หมายเหตุ","เหตุผลคงค้าง","xx","กลุ่มกองทุน UC","no."];
const LABELS=["(0) Current","(1) 1 to 30 Days Past Due","(2) 31 to 60 Days Past Due","(3) 61 to 90 Days Past Due","(4) Greater than 90 Days Past Due"];
const AGE_THAI=["ยังไม่เกินกำหนด","เกินกำหนด 1–30 วัน","เกินกำหนด 31–60 วัน","เกินกำหนด 61–90 วัน","เกินกำหนดมากกว่า 90 วัน","ยังคำนวณไม่ได้"];
const MAP=[["Cleared/Open Items Symbol",10],["Account",11],["Assignment",12],["Document Number",14],["Document Type",15],["Posting Key",16],["Reference",17],["Document Date",18],["Posting Date",19],["Net Due Date",20],["Special G/L Ind.",21],["Amount in Local Currency",22],["Reference Key 1",23],["Reference Key 2",24],["Text",25],["Clearing Date",26],["Clearing Document",27],["G/L Account",28],["Company Code",29],["Year/Month",30],["Business Area",31],["Fiscal Year",32],["Reference Key 3",33],["User Name",34],["Document Header Text",35]];
const REQUIRED=["Account","Document Number","Document Type","Posting Date","Special G/L Ind.","Amount in Local Currency","G/L Account","Company Code","Fiscal Year"];
const trim=v=>v===null||v===undefined?'':String(v).trim();
const keyHeader=v=>trim(v).replace(/^\uFEFF/,'').replace(/\s+/g,' ').toLowerCase();
const empty=v=>v===null||v===undefined||v==='';
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const serial=y=>Math.round((Date.UTC(y[0],y[1]-1,y[2])-Date.UTC(1899,11,30))/86400000);
function dateSerial(value){
 if(typeof value==='number')return Number.isInteger(value)&&value>0&&value<150000?value:null;
 const t=trim(value);if(!t)return null;
 let m=/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(t),y,mo,d;
 if(m){y=+m[1];mo=+m[2];d=+m[3];}
 else if((m=/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t))){d=+m[1];mo=+m[2];y=+m[3];}
 else if((m=/^(\d{4})(\d{2})(\d{2})$/.exec(t))){y=+m[1];mo=+m[2];d=+m[3];}
 else return null;
 if(y>=2400)y-=543;
 if(y<1900||y>2200)return null;
 const dt=new Date(Date.UTC(y,mo-1,d));
 if(dt.getUTCFullYear()!==y||dt.getUTCMonth()+1!==mo||dt.getUTCDate()!==d)return null;
 return serial([y,mo,d]);
}
function iso(value){if(value===null||value===undefined)return '';return new Date(Date.UTC(1899,11,30)+value*86400000).toISOString().slice(0,10);}
function dotDate(value){const n=dateSerial(value);if(n===null)return null;const s=iso(n);return s.slice(8)+'.'+s.slice(5,7)+'.'+s.slice(0,4);}
function cents(value){
 let s=trim(value),neg=false;if(!s)return null;
 if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1);}
 if(s.endsWith('-')){neg=true;s=s.slice(0,-1);}
 if(s.startsWith('-')){neg=!neg;s=s.slice(1);}
 if(s.startsWith('+'))s=s.slice(1);
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2}0*)?$/.test(s))return null;
 s=s.replace(/,/g,'');const parts=s.split('.');
 const amount=Number(parts[0])*100+Number(((parts[1]||'')+'00').slice(0,2));
 return Number.isSafeInteger(amount)?(neg?-amount:amount):null;
}
function csvParse(text){
 text=text.replace(/^\uFEFF/,'');
 let first='',quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(quoted&&text[i+1]==='"'){first+='""';i++;continue;}quoted=!quoted;}if((ch==='\n'||ch==='\r')&&!quoted)break;first+=ch;}
 const counts={',':0,'\t':0,';':0};quoted=false;
 for(let i=0;i<first.length;i++){if(first[i]==='"'){if(quoted&&first[i+1]==='"'){i++;continue;}quoted=!quoted;}else if(!quoted&&first[i] in counts)counts[first[i]]++;}
 const delimiter=Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];
 let rows=[],row=[],field='',inQuotes=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(ch==='"'){if(inQuotes&&text[i+1]==='"'){field+='"';i++;}else if(inQuotes||field===''){inQuotes=!inQuotes;}else field+=ch;}
  else if(ch===delimiter&&!inQuotes){row.push(field);field='';}
  else if((ch==='\n'||ch==='\r')&&!inQuotes){row.push(field);rows.push(row);row=[];field='';if(ch==='\r'&&text[i+1]==='\n')i++;}
  else field+=ch;
 }
 if(inQuotes)throw new Error('CSV มีเครื่องหมายคำพูดที่ปิดไม่ครบ กรุณาตรวจไฟล์ต้นทาง');
 if(field!==''||row.length){row.push(field);rows.push(row);}
 while(rows.length&&rows[rows.length-1].every(x=>trim(x)===''))rows.pop();
 if(!rows.length)throw new Error('ไฟล์ไม่มีข้อมูล');
 return {headers:rows.shift().map(trim),rows,delimiter};
}
function decode(buffer,encoding){
 const bytes=new Uint8Array(buffer);
 if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le').decode(bytes);
 if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be').decode(bytes);
 if(encoding&&encoding!=='auto')return new TextDecoder(encoding,{fatal:true}).decode(bytes);
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return new TextDecoder('windows-874').decode(bytes);}
}
const RAW_HEADER_ALIASES=new Map([
 ['st','Cleared/Open Items Symbol'],['documentno','Document Number'],['typ','Document Type'],['pk','Posting Key'],
 ['doc. date','Document Date'],['doc date','Document Date'],['pstng date','Posting Date'],['net due dt','Net Due Date'],
 ['s','Special G/L Ind.'],['local crcy amt','Amount in Local Currency'],
 ['ref. key 1','Reference Key 1'],['ref. key 2','Reference Key 2'],['ref.key 1','Reference Key 1'],['ref.key 2','Reference Key 2'],
 ['clearing','Clearing Date'],['clrng doc.','Clearing Document'],['g/l acct','G/L Account'],['cocd','Company Code'],['busa','Business Area'],['year','Fiscal Year']
]);
for(const [name] of MAP)RAW_HEADER_ALIASES.set(keyHeader(name),name);
function rawHeader(value){return RAW_HEADER_ALIASES.get(keyHeader(value))||trim(value);}
function parseRawFile(buffer,encoding='auto'){
 const bytes=new Uint8Array(buffer);
 if(bytes[0]===0xD0&&bytes[1]===0xCF&&bytes[2]===0x11&&bytes[3]===0xE0)throw new Error('ไฟล์นี้เป็น Excel .xls แบบไบนารี โปรแกรมรองรับ .xls แบบข้อความจาก SAP; กรุณาบันทึกไฟล์นี้เป็น CSV UTF-8 ก่อนนำเข้า');
 if(bytes[0]===0x50&&bytes[1]===0x4B&&bytes[2]===0x03&&bytes[3]===0x04)throw new Error('ไฟล์นี้เป็นสมุดงาน Excel .xlsx กรุณาบันทึกข้อมูลดิบเป็น CSV UTF-8 หรือส่งออกเป็นข้อความจาก SAP ก่อนนำเข้า');
 const text=decode(buffer,encoding).replace(/^\uFEFF/,''),lines=text.split(/\r\n|\n|\r/);
 let headerIndex=-1,originalHeaders=null,delimiter=null,bestScore=0;
 for(let i=0;i<Math.min(lines.length,200);i++){
  if(!lines[i].trim())continue;
  let candidate;
  try{candidate=lines[i].includes('\t')?{headers:lines[i].split('\t'),delimiter:'\t'}:csvParse(lines[i]);}catch{continue;}
  const mapped=candidate.headers.map(rawHeader),keys=new Set(mapped.map(keyHeader));
  const score=REQUIRED.filter(x=>keys.has(keyHeader(x))).length;
  if(score>bestScore&&keys.has(keyHeader('Document Number'))&&keys.has(keyHeader('Account'))){
   headerIndex=i;originalHeaders=candidate.headers;delimiter=candidate.delimiter;bestScore=score;
   if(score===REQUIRED.length)break;
  }
 }
 if(headerIndex<0){const p=csvParse(text);return {...p,headers:p.headers.map(rawHeader),format:p.delimiter==='\t'?'TSV':'CSV',headerRow:1};}
 // SAP's Unicode text export uses literal tabs, not CSV quoting, and may contain
 // two unnamed display columns plus a '*' marker in the grand-total footer.
 const sapText=delimiter==='\t'&&originalHeaders.some(x=>keyHeader(x)==='documentno')&&originalHeaders.some(x=>keyHeader(x)==='local crcy amt');
 if(sapText){
  const leading=originalHeaders.findIndex(x=>trim(x)!==''),headers=originalHeaders.slice(leading).map(rawHeader),rows=[],sourceRows=[];
  for(let i=headerIndex+1;i<lines.length;i++){
   const cells=lines[i].split('\t');
   if(cells.every(x=>trim(x)===''))continue;
   if(cells.slice(0,leading).some(x=>trim(x)!==''&&!/^\*+$/.test(trim(x))))throw new Error('พบข้อมูลในคอลัมน์นำหน้าที่ไม่ทราบความหมาย แถว '+(i+1)+' กรุณาตรวจรูปแบบ SAP');
   const row=cells.slice(leading);
   if(row.length===headers.length&&row.every((v,c)=>rawHeader(v)===headers[c]))continue;
   rows.push(row);sourceRows.push(i+1);
  }
  return {headers,rows,sourceRows,delimiter:'\t',format:'SAP Unicode (.xls / ข้อความ)',headerRow:headerIndex+1};
 }
 let offset=0;
 if(headerIndex>0){const breaks=/\r\n|\n|\r/g;for(let i=0;i<headerIndex;i++){const m=breaks.exec(text);offset=m.index+m[0].length;}}
 const p=csvParse(text.slice(offset));
 return {...p,headers:p.headers.map(rawHeader),sourceRows:p.rows.map((_,i)=>i+headerIndex+2),format:p.delimiter==='\t'?'TSV':'CSV',headerRow:headerIndex+1};
}
function indexHeaders(headers){const m=new Map();headers.forEach((x,i)=>{const k=keyHeader(x);if(k&&m.has(k))throw new Error('หัวคอลัมน์ซ้ำ: '+x);if(k)m.set(k,i);});return m;}
const MASTER_REQUIRED=['GL&Cus.&sp.gl','ประเภทลูกหนี้สิทธิ','กลุ่มลูกหนี้สิทธิ','ชื่อหน่วยงาน','Due'];
function buildMaster(ref){
 const h=indexHeaders(ref.masterHeaders),required=MASTER_REQUIRED;
 const missing=required.filter(x=>!h.has(keyHeader(x)));if(missing.length)throw new Error('master ขาดคอลัมน์: '+missing.join(', '));
 const idx=required.map(x=>h.get(keyHeader(x))),m=new Map();
 for(const row of ref.masterRows){
  const k=trim(row[idx[0]]);if(!k)continue;
  let entry=m.get(k);if(!entry){entry=[new Set(),new Set(),new Set(),new Set()];m.set(k,entry);}
  idx.slice(1).forEach((col,j)=>entry[j].add(trim(row[col])));
 }
 const out=new Map();
 for(const [key,sets] of m)out.set(key,sets.map(set=>set.size===1?Array.from(set)[0]:null));
 return out;
}
function loadReference(ref){
 if(!ref||!Array.isArray(ref.masterRows)||!Array.isArray(ref.masterHeaders)||ref.masterRows.length<1)throw new Error('ไม่พบข้อมูล master ในไฟล์อ้างอิง');
 return {...ref,masterSource:ref.masterSource||ref.source||'master ที่นำเข้า',historySource:ref.historySource||ref.source||'ไม่ระบุ',history:ref.history||{},ambiguous:ref.ambiguous||[],lookup:buildMaster(ref),hnMaster:ref.hnMaster?buildHNMaster(ref.hnMaster):null};
}
function buildHNMaster(input){
 const h=indexHeaders(input.headers||[]),refCol=h.get(keyHeader('Reference')),hnCol=h.get(keyHeader('Assignment'))??h.get(keyHeader('HN'));
 if(refCol===undefined||hnCol===undefined)throw new Error('master ชดเชยต้องมีคอลัมน์ Reference และ Assignment หรือ HN');
 const sets=new Map();let rowCount=0;
 for(const row of input.rows||[]){const key=trim(row[refCol]);if(!key)continue;rowCount++;if(!sets.has(key))sets.set(key,new Set());sets.get(key).add(trim(row[hnCol]));}
 if(!rowCount)throw new Error('master ชดเชยไม่มีรายการ Reference');
 const lookup=new Map();let conflicts=0,missing=0;
 for(const [key,values]of sets){const value=values.size===1?[...values][0]:null;if(values.size>1)conflicts++;if(!value||value.startsWith('#'))missing++;lookup.set(key,value&&!value.startsWith('#')?value:null);}
 return {headers:input.headers,rows:input.rows,source:input.source||'master ชดเชยที่นำเข้า',lookup,rowCount,conflicts,missing};
}
const needsHN=value=>['จ่ายชดเชยเป็น0','จ่ายชดเชย0'].includes(trim(value).replace(/\s+/g,''));
function preprocessingSummary(rows){
 const out={hnChanged:0,hnPending:0,zzDateChanged:0,installmentDateChanged:0,changedRows:0,logRows:0};
 for(const r of rows){if(r.adjustments?.length)out.changedRows++;for(const a of r.adjustments||[]){out.logRows++;if(a.kind==='hn'){if(a.status==='applied')out.hnChanged++;else out.hnPending++;}else if(a.status==='applied')out[a.kind==='zzDate'?'zzDateChanged':'installmentDateChanged']++;}}
 return out;
}
function issue(list,field,reason){if(!list.some(x=>x.field===field&&x.reason===reason))list.push({field,reason});}
function bucket(days){return days===null?5:days<=0?0:days<=30?1:days<=60?2:days<=90?3:4;}
function derive(rec,settings,overrides){
 const v=rec.base.slice(),problems=rec.baseIssues.map(x=>({...x})),o=overrides[rec.id]||{};
 for(const [k,value] of Object.entries(o)){
  const col=Number(k);if(![1,2,3,4,12,13,19,35,36].includes(col))continue;
  v[col]=value===null||value===''?null:value;
  if(!empty(v[col]))for(let j=problems.length-1;j>=0;j--)if(problems[j].field===COLUMNS[col])problems.splice(j,1);
 }
 for(const col of [1,4]){
  if(!empty(v[col])){const n=Number(v[col]);const valid=Number.isInteger(n)&&(col===1?n>=1900&&n<=2300:n>=0&&n<=36500);if(valid)v[col]=n;else{v[col]=null;issue(problems,COLUMNS[col],'รูปแบบตัวเลขไม่ถูกต้อง');}}
 }
 if(!empty(v[19])){v[19]=dateSerial(v[19]);if(v[19]===null)issue(problems,COLUMNS[19],'วันที่วิเคราะห์ไม่ถูกต้อง');}
 for(const col of [1,2,3,4,13,19])if(empty(v[col]))issue(problems,COLUMNS[col],'ยังไม่มีข้อมูลที่ใช้วิเคราะห์');
 if(needsHN(rec.rawAssignment)&&empty(v[12]))issue(problems,COLUMNS[12],'ยังไม่มี HN สำหรับรายการชดเชย');
 v[6]=settings.asof;
 v[5]=v[19]===null||v[4]===null?null:v[19]+v[4];
 v[7]=v[5]===null?null:v[6]-v[5];
 const b=bucket(v[7]);v[9]=b===5?null:LABELS[b];v[8]=v[9];
 if(b===4){v[8]=v[1]===settings.year?LABELS[4]:v[1]===settings.year-1?'(5) Greater than 90 Days Past Due':v[1]!==null&&v[1]<=settings.year-2?'(6) Greater than 90 Days Past Due':null;if(v[8]===null)issue(problems,COLUMNS[8],'ปีวิเคราะห์อยู่นอกเกณฑ์ปีฐานที่เลือก');}
 if(v[1]===null)v[8]=null;
 rec.v=v;rec.issues=problems;rec.age=b;rec.modified=Object.keys(o).length>0;
 return rec;
}
function analyze(parsed,reference,settings,overrides={}){
 if(!Number.isInteger(settings.asof))throw new Error('กรุณาระบุวันที่รายงาน');
 if(!Number.isInteger(settings.year)||settings.year<1900||settings.year>2300)throw new Error('ปีฐานต้องเป็นปี ค.ศ. 4 หลัก');
 const h=indexHeaders(parsed.headers),missing=REQUIRED.filter(x=>!h.has(keyHeader(x)));
 if(missing.length)throw new Error('ไฟล์ดิบขาดคอลัมน์: '+missing.join(', ')+' — กรุณาเลือกไฟล์ดิบจาก SAP แบบ .xls ข้อความ หรือ CSV');
 const get=(r,name)=>r[h.get(keyHeader(name))]===undefined?'':String(r[h.get(keyHeader(name))]);
 const getTyped=(r,name)=>r[h.get(keyHeader(name))]??'';
 const docIdx=h.get(keyHeader('Document Number')),amountIdx=h.get(keyHeader('Amount in Local Currency'));
 const records=[],counts=new Map(),lineCounts=new Map(),occurrence=new Map();let control=null,controlRow=null,skippedEmpty=0;
 for(let i=0;i<parsed.rows.length;i++){
  const row=parsed.rows[i];if(row.every(x=>trim(x)==='')){skippedEmpty++;continue;}
  const sourceRow=parsed.sourceRows?.[i]??i+2;
  const doc=trim(get(row,'Document Number')),amount=cents(row[amountIdx]);
  const amountOnly=row.every((x,j)=>j===amountIdx||trim(x)==='');
  if(!doc&&amountOnly&&i===parsed.rows.length-1){control=amount;controlRow=sourceRow;continue;}
  const v=Array(40).fill(null),problems=[];
  for(const [name,col] of MAP)v[col]=get(row,name)||null;
  for(const col of [11,14,15,21,28,29,32])v[col]=trim(v[col])||null;
  if(/^\d+$/.test(trim(v[16])))v[16]=Number(v[16]);
  if(row.length!==parsed.headers.length&&row.slice(parsed.headers.length).some(x=>trim(x)!==''))issue(problems,'รูปแบบไฟล์','จำนวนช่องเกินหัวตาราง อาจมีเครื่องหมายคั่นข้อมูลผิด');
  if(row.length<Math.max(...REQUIRED.map(x=>h.get(keyHeader(x))))+1)issue(problems,'รูปแบบไฟล์','จำนวนช่องไม่ครบ');
  for(const col of [11,14,15,28,29,32])if(empty(v[col]))issue(problems,COLUMNS[col],'ข้อมูลต้นทางไม่ครบ');
  v[22]=amount===null?null:amount/100;if(amount===null)issue(problems,COLUMNS[22],'ยอดเงินว่างหรือรูปแบบไม่ถูกต้อง จึงยังไม่รวมในยอดสรุป');
  for(const [col,name]of [[18,'Document Date'],[20,'Net Due Date'],[26,'Clearing Date']]){const raw=getTyped(row,name);v[col]=dotDate(raw);if(raw&&!v[col])issue(problems,COLUMNS[col],'วันที่ต้นทางไม่ถูกต้อง: '+raw);}
  const rawPosting=get(row,'Posting Date'),rawAssignment=get(row,'Assignment'),adjustments=[];
  const installment=v[15]==='DR'&&v[28]==='11601150'&&v[21]==='A';
  const dateRule=v[15]==='ZZ'||installment;
  const originalPosting=dateSerial(getTyped(row,'Posting Date'));v[19]=originalPosting;
  if(dateRule){
   const before=v[19],after=dateSerial(getTyped(row,'Net Due Date'));v[19]=after;
   if(after===null)issue(problems,COLUMNS[19],'Net Due Dt ว่างหรือไม่ถูกต้อง จึงยังใช้เป็นวันที่วิเคราะห์ไม่ได้');
   if(before!==after||after===null)adjustments.push({kind:v[15]==='ZZ'?'zzDate':'installmentDate',col:19,before:rawPosting,after:after===null?null:dotDate(after),rule:v[15]==='ZZ'?'ZZ: ใช้ Net Due Dt':'DR / G/L 11601150 / S=A: ใช้ Net Due Dt ของแต่ละงวด',status:after===null?'pending':'applied'});
  }else if(v[19]===null)issue(problems,COLUMNS[19],'วันที่ต้นทางว่างหรือไม่ถูกต้อง');
  if(needsHN(rawAssignment)){
   const lookup=reference.hnMaster?.lookup,refKey=trim(v[17]),hn=lookup?.get(refKey);
   v[12]=hn||null;
   const why=!lookup?'ยังไม่มี master ชดเชย':!lookup.has(refKey)?'ไม่พบ Reference ใน master ชดเชย':'Reference ใน master ชดเชยมี HN ว่างหรือขัดแย้งกัน';
   if(!hn)issue(problems,COLUMNS[12],why);
   adjustments.push({kind:'hn',col:12,before:rawAssignment,after:hn||null,rule:hn?'จับคู่ Reference กับ master ชดเชย':why,status:hn?'applied':'pending'});
  }
  v[1]=/^\d{4}$/.test(trim(v[32]))?Number(v[32]):null;
  v[0]=trim(v[28])+trim(v[11])+trim(v[21]);
  const master=reference.lookup.get(v[0]);
  [2,3,13,4].forEach((col,j)=>{
   const found=master&&master[j];
   if(found===undefined||found===null||found===''||String(found).startsWith('#')){v[col]=null;issue(problems,COLUMNS[col],!master?'ไม่พบคีย์ '+v[0]+' ใน master':found===null?'ค่าใน master ขัดกัน':'ค่าใน master ว่างหรือเป็นข้อผิดพลาด');}
   else v[col]=col===4?Number(found):found;
  });
  const docKey=[v[29],v[32],v[14]].map(trim).join('|'),hist=reference.history[docKey];
  const match=hist&&[v[11],v[28],v[21],v[15]].every((x,j)=>trim(x)===trim(hist[j]));
  if(v[15]==='ZZ'){
   if(match){v[1]=Number(hist[5])||null;}
   else{v[1]=null;issue(problems,COLUMNS[1],'ZZ ไม่พบประวัติปีวิเคราะห์ที่ยืนยันได้');}
  }
  if(match){
   if(!empty(hist[6])){v[13]=hist[6];for(let j=problems.length-1;j>=0;j--)if(problems[j].field===COLUMNS[13])problems.splice(j,1);}
   if(empty(v[35])&&!empty(hist[7]))v[35]=hist[7];
   for(let col=36;col<40;col++)v[col]=empty(hist[col-28])?null:hist[col-28];
  }
  const postingIdentity=originalPosting===null?rawPosting:iso(originalPosting);
  const identity=JSON.stringify([docKey,v[11],v[28],v[21],v[15],rawAssignment||null,amount,v[18],postingIdentity]),n=occurrence.get(identity)||0;occurrence.set(identity,n+1);
  const lineKey=JSON.stringify([docKey,v[11],v[28],v[21],v[15],rawAssignment,v[16],v[17],amount,v[18],v[20],v[25]]);
  const rec={base:v,baseIssues:problems,sourceRow,cents:amount,id:identity+'#'+n,docKey,rawPosting,rawAssignment,rawYear:v[32],adjustments,installment,lineKey,historyUsed:!!(match&&v[15]==='ZZ')};
  records.push(rec);counts.set(docKey,(counts.get(docKey)||0)+1);lineCounts.set(lineKey,(lineCounts.get(lineKey)||0)+1);
 }
 if(!records.length)throw new Error('ไม่พบรายการรายละเอียดในไฟล์');
 for(const rec of records){
  if(counts.get(rec.docKey)>1&&(!rec.installment||lineCounts.get(rec.lineKey)>1)){
   issue(rec.baseIssues,'คีย์เอกสาร','บริษัท + ปี SAP + DocumentNo ซ้ำ '+counts.get(rec.docKey)+' แถว; เก็บทุกแถวไว้เพื่อตรวจรายการย่อย');
   if(rec.base[15]==='ZZ'){rec.base[1]=null;rec.historyUsed=false;}
  }
  derive(rec,settings,overrides);
 }
 const total=records.reduce((s,r)=>s+(r.cents||0),0);if(!Number.isSafeInteger(total))throw new Error('ยอดรวมเกินขอบเขตตัวเลขที่โปรแกรมรองรับ');
 return {records,settings:{...settings},control,controlRow,controlMatches:controlRow!==null&&control!==null?control===total:null,skippedEmpty};
}
function select(records,f={},tab='all'){
 const q=trim(f.q).toLocaleLowerCase(),searchCol=f.column==='all'||f.column===undefined?null:Number(f.column);
 let rows=records.filter(r=>{
  if((tab==='review'||f.status==='pending')&&!r.issues.length)return false;
  if(f.status==='complete'&&r.issues.length)return false;
  if(f.right&&r.v[2]!==f.right)return false;
  if(f.group&&(f.group==='__ZD_MISSING_GROUP__'?!empty(r.v[3]):r.v[3]!==f.group))return false;
  if(f.year&&String(r.v[1])!==f.year)return false;
  if(f.type&&r.v[23]!==f.type)return false;
  if(f.age!==''&&f.age!==undefined&&r.age!==Number(f.age))return false;
  if(q){const values=searchCol===null?r.v:[r.v[searchCol]];if(!values.some(x=>trim(x).toLocaleLowerCase().includes(q)))return false;}
  return true;
 });
 if(f.sort!==undefined&&f.sort!==''){
  const col=Number(f.sort),direction=f.direction==='desc'?-1:1;
  rows=rows.slice().sort((a,b)=>{const x=a.v[col],y=b.v[col];if(empty(x))return empty(y)?a.sourceRow-b.sourceRow:1;if(empty(y))return -1;return direction*(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'th',{numeric:true}))||a.sourceRow-b.sourceRow;});
 }
 return rows;
}
function summarize(rows){
 const age=AGE_THAI.map((name,id)=>({id,name,count:0,cents:0})),groups=new Map(),docs=new Set();
 let total=0,overdue=0,overdueCount=0,pending=0,pendingCents=0,negative=0,invalidAmount=0,future=0,cleared=0;
 for(const r of rows){
  const amount=r.cents||0;total+=amount;age[r.age].count++;age[r.age].cents+=amount;
  if(r.v[7]>0){overdue+=amount;overdueCount++;}
  if(r.issues.length){pending++;pendingCents+=amount;}
  if(r.cents===null)invalidAmount++;
  if(amount<0)negative++;
  if(r.v[19]!==null&&r.v[19]>r.v[6])future++;
  if(r.v[26])cleared++;
  docs.add(r.docKey);
  const name=r.v[3]||'ยังไม่ทราบกลุ่ม';let g=groups.get(name);
  if(!g){g={name,count:0,cents:0,pending:0};groups.set(name,g);}g.count++;g.cents+=amount;g.pending+=r.issues.length>0?1:0;
 }
 return {count:rows.length,total,overdue,overdueCount,pending,pendingCents,negative,invalidAmount,future,cleared,documents:docs.size,age,groups:[...groups.values()].sort((a,b)=>Math.abs(b.cents)-Math.abs(a.cents))};
}
function choices(records){const out={right:new Set(),group:new Set(),year:new Set(),type:new Set()};for(const r of records){for(const [key,col]of [['right',2],['group',3],['year',1],['type',23]])if(!empty(r.v[col]))out[key].add(String(r.v[col]));if(empty(r.v[3]))out.group.add('__ZD_MISSING_GROUP__');}return Object.fromEntries(Object.entries(out).map(([k,s])=>[k,[...s].sort((a,b)=>a.localeCompare(b,'th',{numeric:true}))]));}
function xml(v){return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');}
function unxml(v){return String(v).replace(/\r\n?/g,'\n').replace(/&#x([0-9a-f]+);|&#(\d+);|&(amp|lt|gt|quot|apos);/gi,(s,h,d,n)=>h?String.fromCodePoint(parseInt(h,16)):d?String.fromCodePoint(+d):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[n.toLowerCase()]);}
function colName(i){let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
function attrs(text){const o={};text.replace(/([\w:]+)\s*=\s*(["'])(.*?)\2/g,(_,k,q,v)=>{o[k]=unxml(v);return '';});return o;}
function xmlText(text){let s='';const re=/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g;let m;while((m=re.exec(text)))s+=unxml(m[1]);return s;}
function readSheetXML(text,strings){
 const rows=[],re=/<(?:\w+:)?row\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/g;let m;
 while((m=re.exec(text))){
  const row=[],cr=/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;let c;
  while((c=cr.exec(m[2]))){
   const a=attrs(c[1]),cell=c[2]||'',letters=(a.r||'').replace(/\d/g,'');let index=0;for(const l of letters)index=index*26+l.charCodeAt(0)-64;index--;
   if(index<0)continue;
   const vm=/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(cell);let value=vm?unxml(vm[1]):null;
   if(a.t==='s')value=value===null?null:strings[Number(value)];
   else if(a.t==='inlineStr')value=xmlText(cell);
   else if(a.t==='b')value=value==='1';
   else if(a.t!=='str'&&a.t!=='e'&&a.t!=='d'&&value!==null&&value!=='')value=Number(value);
   row[index]=value;
  }
  const rowNum=Number(attrs(m[1]).r);rows[rowNum?rowNum-1:rows.length]=row;
 }
 return Array.from(rows,r=>r||[]);
}
async function openXlsx(buffer){
 const zip=await root.JSZip.loadAsync(buffer),wb=await zip.file('xl/workbook.xml')?.async('string');
 if(!wb)throw new Error('ไฟล์ไม่ใช่ Excel .xlsx ที่อ่านได้');
 if(/date1904=["'](?:1|true)["']/.test(wb))throw new Error('ไฟล์ใช้ระบบวันที่ 1904 กรุณาบันทึกเป็นระบบวันที่ 1900 ก่อน');
 const relText=await zip.file('xl/_rels/workbook.xml.rels').async('string'),rels={};
 for(const m of relText.matchAll(/<(?:\w+:)?Relationship\b([^>]+)\/?>/g)){const a=attrs(m[1]);rels[a.Id]=a.Target;}
 const sheets={};
 for(const m of wb.matchAll(/<(?:\w+:)?sheet\b([^>]+)\/?>/g)){const a=attrs(m[1]);let target=rels[a['r:id']];if(target){target=target.startsWith('/')?target.slice(1):'xl/'+target;sheets[a.name.toLowerCase()]=target.replace(/\/\.\//g,'/');}}
 const ss=zip.file('xl/sharedStrings.xml');let strings=[];
 if(ss){const text=await ss.async('string');strings=Array.from(text.matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g),m=>xmlText(m[1]));}
 return {zip,sheets,strings};
}
async function rawFromXlsx(buffer){
 const {zip,sheets,strings}=await openXlsx(buffer),candidates=[];
 for(const [name,path]of Object.entries(sheets)){
  const content=zip.file(path);if(!content)continue;
  const table=readSheetXML(await content.async('string'),strings);
  for(let i=0;i<Math.min(table.length,200);i++){
   const headers=Array.from(table[i],rawHeader),keys=new Set(headers.map(keyHeader));
   if(!REQUIRED.every(x=>keys.has(keyHeader(x))))continue;
   const rows=[],sourceRows=[];
   for(let j=i+1;j<table.length;j++){const row=Array.from(table[j],v=>v??'');if(row.every(v=>trim(v)===''))continue;if(row.length===headers.length&&row.every((v,c)=>rawHeader(v)===headers[c]))continue;rows.push(row);sourceRows.push(j+1);}
   candidates.push({headers,rows,sourceRows,format:'Excel .xlsx / '+name,headerRow:i+1,sheetName:name});break;
  }
 }
 if(!candidates.length)throw new Error('ไม่พบชีตข้อมูลดิบที่มีคอลัมน์ครบ เช่น Account, DocumentNo, Pstng Date, Local Crcy Amt, G/L Acct, CoCd และ Year');
 if(candidates.length>1)throw new Error('พบหลายชีตข้อมูลดิบ ('+candidates.map(x=>x.sheetName).join(', ')+') กรุณาบันทึกเฉพาะชีตที่ต้องการวิเคราะห์เป็นไฟล์ใหม่');
 return candidates[0];
}
async function importRawFile(buffer,encoding='auto'){
 const bytes=new Uint8Array(buffer);return bytes[0]===0x50&&bytes[1]===0x4B&&bytes[2]===3&&bytes[3]===4?rawFromXlsx(buffer):parseRawFile(buffer,encoding);
}
async function hnMasterFromFile(buffer,name,encoding='auto'){
 const bytes=new Uint8Array(buffer),tables=[];
 if(bytes[0]===0x50&&bytes[1]===0x4B&&bytes[2]===3&&bytes[3]===4){
  const {zip,sheets,strings}=await openXlsx(buffer);
  for(const [sheet,path]of Object.entries(sheets))tables.push({sheet,rows:readSheetXML(await zip.file(path).async('string'),strings)});
 }else{const p=csvParse(decode(buffer,encoding));tables.push({sheet:'',rows:[p.headers,...p.rows]});}
 const matches=[];
 for(const table of tables)for(let i=0;i<Math.min(table.rows.length,200);i++){
  const headers=Array.from(table.rows[i],trim),keys=new Set(headers.map(keyHeader));
  if(keys.has('reference')&&(keys.has('assignment')||keys.has('hn'))){matches.push(buildHNMaster({headers,rows:table.rows.slice(i+1),source:name}));break;}
 }
 if(matches.length!==1)throw new Error(matches.length?'พบหลายชีต master ชดเชย กรุณาเก็บเฉพาะชีตที่ต้องการ':'master ชดเชยต้องมีคอลัมน์ Reference และ Assignment หรือ HN');
 return matches[0];
}
async function referenceFromXlsx(buffer){
 const {zip,sheets,strings}=await openXlsx(buffer);
 const candidates=[];
 for(const [name,path]of Object.entries(sheets)){
  if(sheets.master&&name!=='master')continue;
  const content=zip.file(path);if(!content)continue;
  const table=readSheetXML(await content.async('string'),strings);
  for(let i=0;i<Math.min(table.length,200);i++){
   const keys=new Set(table[i].map(keyHeader));if(!MASTER_REQUIRED.every(x=>keys.has(keyHeader(x))))continue;
   const nonempty=table.slice(i).filter(row=>row.some(v=>trim(v)!==''));
   let width=0;for(const row of nonempty)for(let c=row.length-1;c>=0;c--)if(trim(row[c])!==''){width=Math.max(width,c+1);break;}
   const headers=Array.from({length:width},(_,c)=>table[i][c]??null),rows=nonempty.slice(1).map(r=>Array.from({length:width},(_,c)=>r[c]??null));
   candidates.push({name,headers,rows,headerRow:i+1});break;
  }
 }
 if(candidates.length!==1)throw new Error(candidates.length?'พบหลายชีต master หน่วยงาน กรุณาตั้งชื่อชีตที่ต้องการว่า master หรือเก็บเฉพาะชีตนั้น':'ไม่พบตาราง master หน่วยงาน ต้องมีคอลัมน์ '+MASTER_REQUIRED.join(', '));
 const selected=candidates[0],hasHistorySheet=!!sheets.data&&selected.name!=='data';
 const reference={version:1,masterHeaders:selected.headers,masterRows:selected.rows,masterSheet:selected.name,masterHeaderRow:selected.headerRow,history:{},ambiguous:[],hasHistorySheet};
 const lookup=buildMaster(reference);
 if(hasHistorySheet){
  const data=readSheetXML(await zip.file(sheets.data).async('string'),strings),headers=data.shift(),h=indexHeaders(headers),get=(r,n)=>r[h.get(keyHeader(n))],seen=new Set();
  const need=['CoCd','Year','DocumentNo','Account','G/L','S','Typ','Pstng Date','FiscalYear','Name'];
  if(need.some(x=>!h.has(keyHeader(x))))throw new Error('ชีต data ในไฟล์อ้างอิงมีคอลัมน์ไม่ครบ');
  for(const row of data){
   if(empty(get(row,'DocumentNo')))continue;
   const key=['CoCd','Year','DocumentNo'].map(n=>trim(get(row,n))).join('|');
   if(seen.has(key)){delete reference.history[key];reference.ambiguous.push(key);continue;}seen.add(key);
   const gl=trim(get(row,'G/L')),account=trim(get(row,'Account')),sp=trim(get(row,'S')),typ=trim(get(row,'Typ')),name=trim(get(row,'Name')),entry=lookup.get(gl+account+sp);
   const nameOverride=name&&name!==(entry&&entry[2])?name:null,extras=['หมายเหตุ','เหตุผลคงค้าง','xx','กลุ่มกองทุน UC','no.'].map(n=>get(row,n)??null);
   if(typ==='ZZ'||nameOverride||extras.some(x=>!empty(x)))reference.history[key]=[account,gl,sp,typ,typ==='ZZ'?dateSerial(get(row,'Pstng Date')):null,typ==='ZZ'?Number(get(row,'FiscalYear'))||null:null,nameOverride,...extras];
  }
  for(const key of reference.ambiguous)delete reference.history[key];
 }
 return reference;
}
function formula(col,row,year){
 if(col===0)return 'AC'+row+'&L'+row+'&V'+row;
 if(col===5)return 'IF(OR(T'+row+'="",E'+row+'=""),"",T'+row+'+E'+row+')';
 if(col===7)return 'IF(OR(G'+row+'="",F'+row+'=""),"",G'+row+'-F'+row+')';
 if(col===9)return 'IF(H'+row+'="","",IF(H'+row+'<=0,"'+LABELS[0]+'",IF(H'+row+'<=30,"'+LABELS[1]+'",IF(H'+row+'<=60,"'+LABELS[2]+'",IF(H'+row+'<=90,"'+LABELS[3]+'","'+LABELS[4]+'")))))';
 if(col===8)return 'IF(OR(H'+row+'="",B'+row+'=""),"",IF(H'+row+'<=90,J'+row+',IF(B'+row+'='+year+',"'+LABELS[4]+'",IF(B'+row+'='+(year-1)+',"(5) Greater than 90 Days Past Due",IF(B'+row+'<='+(year-2)+',"(6) Greater than 90 Days Past Due","")))))';
 return null;
}
function cell(value,r,c,style=0,f=null){
 const attr=' r="'+colName(c)+r+'"'+(style?' s="'+style+'"':'');
 if(f!==null)return '<c'+attr+(typeof value==='string'||empty(value)?' t="str"':'')+'><f>'+xml(f)+'</f><v>'+xml(empty(value)?'':value)+'</v></c>';
 if(empty(value))return '';
 return typeof value==='number'?'<c'+attr+'><v>'+value+'</v></c>':'<c'+attr+' t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
}
const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const WIDTHS=[26,12,20,28,15,25,23,16,40,40,9,16,20,54,18,9,9,25,17,18,18,9,22,16,16,55,17,18,17,11,16,11,12,28,17,40,28,25,22,10];
function sheetStart(widths){return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="'+NS+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="21"/><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>';}
function rowXML(values,r,header=false,useFormulas=false,year=2026,dataFormats=true){
 return '<row r="'+r+'"'+(header?' ht="36" customHeight="1"':'')+'>'+values.map((v,c)=>cell(v,r,c,header?([1,2,3,4,8,13].includes(c)?2:1):dataFormats&&[5,6,19].includes(c)&&typeof v==='number'?3:dataFormats&&c===22?4:0,useFormulas?formula(c,r,year):null)).join('')+'</row>';
}
async function exportWorkbook(rows,reference,settings,meta,progress=()=>{}){
 if(!rows.length)throw new Error('ไม่มีรายการสำหรับส่งออก');
 const zip=new root.JSZip(),parts=[],names=['data','master','รอตรวจสอบ','สรุป','การปรับข้อมูล'];
 let xmlParts=[sheetStart(WIDTHS),rowXML(COLUMNS,1,true)];const review=[];
 for(let i=0;i<rows.length;i++){
  const r=rows[i];xmlParts.push(rowXML(r.v,i+2,false,true,settings.year));
  if(r.issues.length)review.push([...r.v,[...new Set(r.issues.map(x=>x.field))].join(', '),[...new Set(r.issues.map(x=>x.reason))].join('; '),i+2,r.sourceRow,r.rawPosting,r.rawYear]);
  if(i%4000===0){progress(Math.round(i/rows.length*55),'กำลังสร้างตาราง data');await pause();}
 }
 xmlParts.push('</sheetData><autoFilter ref="A1:AN'+(rows.length+1)+'"/></worksheet>');parts.push(xmlParts.join(''));xmlParts=null;
 const master=[sheetStart(Array(reference.masterHeaders.length).fill(22)),rowXML(reference.masterHeaders,1,true)];
 for(let i=0;i<reference.masterRows.length;i++)master.push(rowXML(reference.masterRows[i],i+2,false,false,settings.year,false));
 master.push('</sheetData></worksheet>');parts.push(master.join(''));progress(60,'กำลังสร้างชีตอ้างอิงและรายการรอตรวจ');
 const reviewHeaders=[...COLUMNS,'ช่องที่ยังไม่ทราบ / ต้องตรวจ','เหตุผล','แถวใน data','แถวไฟล์ต้นทาง','Posting Date ดิบ','Fiscal Year ดิบ'];
 const reviewParts=[sheetStart([...WIDTHS,65,80,16,16,20,18]),rowXML(reviewHeaders,1,true)];
 review.forEach((r,i)=>reviewParts.push(rowXML(r,i+2)));reviewParts.push('</sheetData></worksheet>');parts.push(reviewParts.join(''));
 const s=summarize(rows),prep=preprocessingSummary(rows),summary=[
 ['ZD • สรุปการวิเคราะห์','ค่า','จำนวนรายการ'],
 ['ไฟล์ดิบ',meta.source],['ข้อมูลอ้างอิง master',reference.masterSource||reference.source||'อ้างอิงที่นำเข้า'],['ข้อมูลอ้างอิงประวัติ ZZ',reference.historySource||reference.source||'อ้างอิงที่นำเข้า'],['วันที่รายงาน',iso(settings.asof)],['ปีฐานช่วงอายุแยกปี',settings.year],
 ['ขอบเขตส่งออก',meta.scope],['รายละเอียดตัวกรอง',meta.filters||'ไม่มี'],['จำนวนรายการ',s.count],['จำนวนเอกสารไม่ซ้ำ (บริษัท + ปี SAP + DocumentNo)',s.documents],
 ['master ชดเชย HN',reference.hnMaster?.source||'ไม่มี'],['เปลี่ยน Assignment เป็น HN',prep.hnChanged],['จับคู่ HN ไม่สำเร็จ',prep.hnPending],['เปลี่ยนวันที่ ZZ',prep.zzDateChanged],['เปลี่ยนวันที่ผ่อนชำระ DR',prep.installmentDateChanged],
 ['ยอดสุทธิจากไฟล์',s.total/100],['ยอดเกินกำหนด',s.overdue/100],['รายการรอตรวจสอบ',s.pending],['ยอดรายการรอตรวจสอบ',s.pendingCents/100],['รายการยอดเงินไม่ถูกต้อง (ยังไม่รวมยอด)',s.invalidAmount],
 ['ยอดควบคุมท้ายไฟล์ต้นทาง (ทั้งไฟล์)',meta.control===null?'ไม่มี':meta.control/100],['ผลกระทบยอดทั้งไฟล์',meta.controlMatches===null?'ไม่มีผลตรวจ':meta.controlMatches?'ตรงกัน':'ไม่ตรงกัน'],
 ['หมายเหตุ','วันรายงานใช้คำนวณอายุหนี้ รายการยังครบตามไฟล์ต้นทาง และไม่มีการตัดออกตาม Posting Date / Clearing'],
 ['ข้อควรใช้','รอตรวจสอบเป็นสำเนาจาก data และการปรับข้อมูลเป็นบันทึกก่อน–หลัง ห้ามนำมาบวกยอดซ้ำ'],[],
 ['ช่วงอายุลูกหนี้','ยอดสุทธิ','จำนวนรายการ'],...s.age.map(x=>[x.name,x.cents/100,x.count]),[],
 ['กลุ่มลูกหนี้','ยอดสุทธิ','จำนวนรายการ'],...s.groups.map(x=>[x.name,x.cents/100,x.count]),[],
 ['กฎ','รายละเอียด'],['คีย์ master','G/L + Account + Special G/L Ind.'],['Assignment','เฉพาะจ่ายชดเชยเป็น 0 / จ่ายชดเชย 0: จับคู่ Reference กับ master ชดเชย; ไม่พบหรือขัดแย้งให้ว่างและรอตรวจสอบ'],['ZZ','วันที่วิเคราะห์ใช้ Net Due Dt; ปีวิเคราะห์ยังใช้ประวัติที่ยืนยันได้ ไม่พบปีให้ว่าง'],['วันที่ผ่อนชำระ','DR + G/L 11601150 + S=A ใช้ Net Due Dt ของแต่ละงวด'],
 ['วันครบกำหนด','วันที่วิเคราะห์ + Due.Date'],['วันเกินกำหนด','วันที่รายงาน − วันครบกำหนด'],['รายการผ่อนชำระ','ไม่เติมงวดที่ไม่อยู่ในไฟล์ต้นทาง'],
 ['ข้อผิดพลาดเดิมใน master','เก็บเป็นข้อความ #N/A และไม่ใช้คำนวณ Due'],['รูปแบบโปรแกรม','ZD Analyzer 1.3 / ประมวลผลภายในเครื่อง']
 ];
 parts.push(sheetStart([65,105,20])+summary.map((r,i)=>rowXML(r,i+1,i===0)).join('')+'</sheetData></worksheet>');
 const audit=[sheetStart([18,20,28,24,30,30,32,70,20]),rowXML(['แถวไฟล์ต้นทาง','DocumentNo','Reference','คอลัมน์','ค่าต้นทาง','ค่าหลังใช้กฎ','ค่าที่ส่งออก (รวมแก้มือ)','กฎ / เหตุผล','ผลใช้กฎอัตโนมัติ'],1,true)];let auditRow=2;
 for(const r of rows){
  for(const a of r.adjustments||[])audit.push(rowXML([r.sourceRow,r.v[14],r.v[17],COLUMNS[a.col],a.before,a.after,a.col===19?dotDate(r.v[a.col]):r.v[a.col],a.rule,a.status==='applied'?'ปรับแล้ว':'ต้องตรวจสอบ'],auditRow++,false,false,settings.year,false));
 }
 audit.push('</sheetData><autoFilter ref="A1:I'+Math.max(1,auditRow-1)+'"/></worksheet>');parts.push(audit.join(''));
 const styles='<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="'+NS+'"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00;[Red]-#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE97132"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 zip.file('xl/styles.xml',styles);
 names.forEach((name,i)=>zip.file('xl/worksheets/sheet'+(i+1)+'.xml',parts[i]));
 const REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 zip.file('xl/workbook.xml','<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="'+NS+'" xmlns:r="'+REL+'"><sheets>'+names.map((name,i)=>'<sheet name="'+xml(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><calcPr calcMode="auto" fullCalcOnLoad="1"/></workbook>');
 zip.file('xl/_rels/workbook.xml.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+names.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+REL+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(names.length+1)+'" Type="'+REL+'/styles" Target="styles.xml"/></Relationships>');
 zip.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+REL+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
 zip.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+names.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>');
 await pause();
 return zip.generateAsync({type:'arraybuffer',compression:'DEFLATE',compressionOptions:{level:1}},p=>progress(65+Math.round(p.percent*.35),'กำลังบีบอัดไฟล์ Excel'));
}
root.ZDEngine={COLUMNS,LABELS,AGE_THAI,MAP,REQUIRED,dateSerial,iso,dotDate,cents,csvParse,parseRawFile,importRawFile,rawFromXlsx,hnMasterFromFile,buildHNMaster,preprocessingSummary,decode,loadReference,analyze,derive,select,summarize,choices,exportWorkbook,referenceFromXlsx,readSheetXML,trim};
})(globalThis);
