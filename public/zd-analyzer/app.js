(function(){
'use strict';
const $=id=>document.getElementById(id),E=ZDEngine,fmt=new Intl.NumberFormat('en-US'),money=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const icon=name=>'<svg class="icon" aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const state={initialized:false,busy:false,hasData:false,pending:null,source:'',total:0,summary:null,page:1,pages:1,tab:'overview',query:0,sort:'',direction:'asc',settings:null,modified:0,editsDirty:false,record:null,rows:[],busyAction:''};
const filterIds=['search','searchColumn','filterRight','filterGroup','filterYear','filterType','filterAge','filterStatus'];
const buttons=['chooseFile','demoBtn','runBtn','refBtn','hnBtn','saveEdits','loadEdits','exportBtn'];
let worker,toastTimer,searchTimer;
function settings(){return {date:$('reportDate').value,year:Number($('baseYear').value)};}
function dirty(){return !!(state.hasData&&(state.pending||E.dateSerial($('reportDate').value)!==state.settings.asof||Number($('baseYear').value)!==state.settings.year));}
function controls(){
 for(const id of buttons)$(id).disabled=state.busy||!state.initialized;
 $('chooseFile').disabled=state.busy;
 $('runBtn').disabled=state.busy||!state.initialized||(!state.pending&&!state.hasData);
 $('saveEdits').disabled=state.busy||!state.modified;
 $('exportBtn').disabled=state.busy||!state.hasData||dirty()||($('exportScope').value==='filtered'&&state.summary?.count===0);
 $('runLabel').textContent=!state.initialized?'กำลังเตรียมข้อมูลอ้างอิง…':state.pending?'วิเคราะห์ข้อมูล':state.hasData?'คำนวณใหม่ตามวันที่ที่เลือก':'เลือกไฟล์ก่อนเริ่มวิเคราะห์';
 if(dirty()){$('setupTag').textContent='รอวิเคราะห์ / คำนวณใหม่';$('setupTag').className='tag warn';}
 else if(state.hasData){$('setupTag').textContent='วิเคราะห์แล้ว '+fmt.format(state.total)+' รายการ';$('setupTag').className='tag good';}
 document.querySelectorAll('.data-table .edit-btn').forEach(b=>b.disabled=state.busy||dirty());
 for(const id of ['reportDate','baseYear','encoding','exportScope'])$(id).disabled=state.busy;
 for(const id of [...filterIds,'pageSize','allColumns','clearFilters','reviewLink'])$(id).disabled=state.busy;
 document.querySelectorAll('.tab, [data-sort], [data-age], [data-group]').forEach(b=>b.disabled=state.busy);
 $('prevPage').disabled=state.busy||state.page<=1;$('nextPage').disabled=state.busy||state.page>=state.pages;
}
function busy(value,label='',action=''){
 state.busy=value;state.busyAction=action;$('progressBox').classList.toggle('hidden',!value);
 if(value){$('progressText').textContent=label;$('progress').value=0;$('progressPct').textContent='';}
 controls();
}
function error(message){$('errorText').textContent=message;$('errorBox').classList.remove('hidden');$('errorBox').scrollIntoView({block:'nearest',behavior:'smooth'});}
function clearError(){$('errorBox').classList.add('hidden');}
function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').classList.remove('hidden');toastTimer=setTimeout(()=>$('toast').classList.add('hidden'),4500);}
function displayDate(n){const s=typeof n==='number'?E.iso(n):String(n||'');return /^\d{4}-\d{2}-\d{2}$/.test(s)?s.slice(8)+'/'+s.slice(5,7)+'/'+s.slice(0,4):s;}
function formatCell(v,col){if(v===null||v===undefined||v==='')return '';if([5,6,19].includes(col)&&typeof v==='number')return displayDate(v);if(col===22&&typeof v==='number')return money.format(v);return String(v);}
function filters(){return {q:$('search').value,column:$('searchColumn').value,right:$('filterRight').value,group:$('filterGroup').value,year:$('filterYear').value,type:$('filterType').value,age:$('filterAge').value,status:$('filterStatus').value,sort:state.sort,direction:state.direction};}
function describeFilters(){
 const f=filters(),parts=[];if(f.q)parts.push(($('searchColumn').selectedOptions[0]?.textContent||'ค้นหา')+': '+f.q);
 for(const [key,id,label]of [['right','filterRight','สิทธิ'],['group','filterGroup','กลุ่ม'],['year','filterYear','ปี'],['type','filterType','ประเภท'],['age','filterAge','ช่วงอายุ'],['status','filterStatus','สถานะ']])if(f[key])parts.push(label+': '+$(id).selectedOptions[0].textContent);
 return parts.length?parts.join(' · '):'ไม่มีตัวกรอง';
}
function query(reset=false){
 if(!state.hasData||state.busy)return;if(reset)state.page=1;
 $('tableWrap').setAttribute('aria-busy','true');
 worker.postMessage({type:'query',id:++state.query,filters:filters(),tab:state.tab,page:state.page,size:Number($('pageSize').value)});
}
function fillChoices(data){
 for(const [key,id,label]of [['right','filterRight','ทุกสิทธิ'],['group','filterGroup','ทุกกลุ่ม'],['year','filterYear','ทุกปี'],['type','filterType','ทุกประเภท']]){
  const current=$(id).value;$(id).replaceChildren(new Option(label,''),...data[key].map(x=>new Option(x==='__ZD_MISSING_GROUP__'?'ยังไม่ทราบกลุ่ม':x,x)));if(data[key].includes(current))$(id).value=current;
 }
}
function renderReference(ref){$('referenceInfo').textContent=(ref.masterSource||ref.source)+' · master '+fmt.format(ref.master)+' แถว · ประวัติปี ZZ '+fmt.format(ref.history)+' รายการ'+(ref.historySource&&ref.historySource!==ref.masterSource?' (จาก '+ref.historySource+')':'');const hn=ref.hn;$('hnInfo').textContent=hn?hn.source+' · '+fmt.format(hn.keys)+' Reference'+(hn.conflicts?' · HN ขัดแย้ง '+fmt.format(hn.conflicts)+' คีย์':'')+(hn.missing?' · HN ว่าง / ใช้ไม่ได้ '+fmt.format(hn.missing)+' คีย์':''):'ยังไม่มี master ชดเชย';}
function renderStats(summary){
 state.summary=summary;
 $('kpiTotal').textContent=money.format(summary.total/100);$('kpiCount').textContent=fmt.format(summary.count);
 $('kpiDocuments').textContent=fmt.format(summary.documents)+' เอกสารไม่ซ้ำตามบริษัทและปี SAP';
 $('kpiOverdue').textContent=money.format(summary.overdue/100);$('kpiOverdueCount').textContent=fmt.format(summary.overdueCount)+' รายการ · เกินกำหนดมากกว่า 0 วัน';
 $('kpiPending').textContent=fmt.format(summary.pending);
 const description=describeFilters(),isFiltered=description!=='ไม่มีตัวกรอง'||state.tab==='review';
 $('scopeNote').textContent=isFiltered?'ยอดสรุปเฉพาะผลที่กรอง'+(state.tab==='review'?' / รายการรอตรวจสอบ':''):'ยอดสรุปจากทุกรายการในไฟล์';
 $('filterCount').innerHTML='พบ <strong>'+fmt.format(summary.count)+'</strong> จาก '+fmt.format(state.total)+' รายการ'+(isFiltered?' · มีเงื่อนไขกรอง':'');
 const exportCount=$('exportScope').value==='all'?state.total:summary.count;
 $('exportHint').textContent='Excel 5 ชีต · '+fmt.format(exportCount)+' รายการ';
 const max=Math.max(1,...summary.age.map(x=>Math.abs(x.cents)));
 $('ageBars').innerHTML=summary.age.map(a=>'<button type="button" class="bar-row" data-age="'+a.id+'" title="กรอง '+esc(a.name)+'"><span class="bar-name">'+esc(a.name)+'</span><span class="bar-track"><span class="bar-fill a'+a.id+'" style="display:block;width:'+(Math.abs(a.cents)/max*100)+'%"></span></span><span class="bar-amount">'+money.format(a.cents/100)+'<small>'+fmt.format(a.count)+' รายการ</small></span></button>').join('');
 $('groupRows').innerHTML=summary.groups.slice(0,8).map(g=>'<tr><td><button type="button" data-group="'+esc(g.name)+'">'+esc(g.name)+'</button></td><td>'+fmt.format(g.count)+'</td><td>'+money.format(g.cents/100)+'</td></tr>').join('')||'<tr><td colspan="3">ไม่มีข้อมูลในขอบเขตที่เลือก</td></tr>';
 const notes=[];
 if(summary.pending)notes.push('รอตรวจสอบ '+fmt.format(summary.pending)+' รายการ รวม '+money.format(summary.pendingCents/100)+' บาท — ยังรวมอยู่ในยอดสุทธิ');
 if(summary.invalidAmount)notes.push('ยอดเงินไม่ถูกต้อง '+fmt.format(summary.invalidAmount)+' รายการ ยังไม่รวมยอด');
 if(summary.future)notes.push('วันที่วิเคราะห์หลังวันรายงาน '+fmt.format(summary.future)+' รายการ');
 if(summary.cleared)notes.push('มี Clearing '+fmt.format(summary.cleared)+' รายการ');
 notes.push('เก็บทุกรายการตามไฟล์ต้นทาง รวมยอดลบ ไม่มีการตัดรายการออกตามวันรายงาน');
 $('auditNote').textContent=notes.join(' · ');controls();
}
function renderTable(message){
 state.page=message.page;state.pages=message.pages;state.rows=message.rows;
 const cols=$('allColumns').checked?E.COLUMNS.map((_,i)=>i):[14,12,17,1,2,3,13,22,19,5,7,9,15,11,23,25];
 $('tableTitle').textContent=state.tab==='review'?'รายการที่ต้องตรวจแก้':'รายละเอียดรายการ';
 $('tableSubtitle').textContent=state.tab==='review'?'ช่องที่ยังไม่ทราบเว้นว่าง · กดตรวจ / แก้ เพื่อเติมข้อมูล':'เลื่อนแนวนอนเพื่อดูข้อมูลเพิ่มเติม · คลิกหัวคอลัมน์เพื่อเรียง';
 $('tableHead').innerHTML='<tr>'+cols.map(c=>'<th scope="col"'+(String(c)===state.sort?' aria-sort="'+(state.direction==='asc'?'ascending':'descending')+'"':'')+'><button type="button" data-sort="'+c+'">'+esc(E.COLUMNS[c])+(String(c)===state.sort?(state.direction==='asc'?' ↑':' ↓'):'')+'</button></th>').join('')+'<th scope="col">สถานะ / จัดการ</th></tr>';
 $('tableBody').innerHTML=message.rows.map((r,index)=>'<tr>'+cols.map(c=>{
  const value=formatCell(r.v[c],c),missing=r.issues.some(i=>i.field===E.COLUMNS[c])&&value==='';
  return '<td class="'+([22,7,4].includes(c)?'num ':'')+(c===22&&Number(r.v[c])<0?'negative ':'')+(missing?'missing':'')+'" title="'+esc(value||(missing?'ยังไม่ทราบข้อมูล':''))+'">'+esc(value)+'</td>';
 }).join('')+'<td><button class="edit-btn" data-edit="'+index+'">'+(r.issues.length?'ตรวจ / แก้':'ดู / แก้')+'</button> <span class="tag '+(r.issues.length?'warn':'good')+'">'+(r.issues.length?'รอตรวจ':r.modified?'แก้ไขแล้ว':'ครบ')+'</span></td></tr>').join('');
 $('tableEmpty').hidden=message.rows.length!==0;
 const size=Number($('pageSize').value),start=message.total?(message.page-1)*size+1:0,end=Math.min(message.page*size,message.total);
 $('pageInfo').textContent='แสดง '+fmt.format(start)+'–'+fmt.format(end)+' จาก '+fmt.format(message.total)+' รายการ';
 $('pageNumber').textContent='หน้า '+fmt.format(message.page)+' / '+fmt.format(message.pages);
 $('prevPage').disabled=message.page<=1;$('nextPage').disabled=message.page>=message.pages;
 $('tableWrap').setAttribute('aria-busy','false');controls();
}
function setTab(tab){
 state.tab=tab;document.querySelectorAll('.tab').forEach(x=>{const active=x.dataset.tab===tab;x.setAttribute('aria-selected',String(active));x.tabIndex=active?0:-1;});
 $('viewPanel').setAttribute('aria-labelledby','tab-'+tab);$('charts').hidden=tab!=='overview';
 query(true);
}
function clearFilters(refresh=true){
 $('search').value='';$('searchColumn').value='all';
 for(const id of filterIds.slice(2))$(id).value='';
 state.sort='';state.direction='asc';if(refresh)query(true);
}
function choose(file){
 if(!file)return;if(!/\.(xlsx|xls|csv|tsv|txt)$/i.test(file.name)){error('กรุณาเลือกไฟล์ Excel .xlsx, SAP .xls แบบข้อความ หรือ .csv, .tsv, .txt');return;}
 if(file.size>200*1024*1024){error('ไฟล์เกิน 200 MB กรุณาแบ่งเป็นรอบย่อยก่อนวิเคราะห์');return;}
 state.pending=file;$('selectedFile').textContent=file.name;$('selectedSize').textContent=money.format(file.size/1024/1024)+' MB · พร้อมนำเข้า';clearError();controls();
}
async function run(){
 if(state.busy||!state.initialized)return;
 if(!Number.isInteger(E.dateSerial($('reportDate').value))||!$('baseYear').checkValidity()){error('กรุณาระบุวันที่และปีฐาน ค.ศ. ให้ถูกต้อง');return;}
 clearError();
 if(state.pending){
  const file=state.pending;busy(true,'กำลังอ่าน '+file.name,'import');
  try{const buffer=await file.arrayBuffer();worker.postMessage({type:'import',buffer,name:file.name,encoding:$('encoding').value,settings:settings()},[buffer]);}catch(e){busy(false);error('อ่านไฟล์ไม่สำเร็จ: '+e.message);}
 }else if(state.hasData){busy(true,'กำลังคำนวณตามวันที่ใหม่','recalculate');worker.postMessage({type:'recalculate',settings:settings()});}
}
function download(buffer,name,mime){
 const blob=new Blob([buffer],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 busy(false);toast('สร้างไฟล์ '+name+' เรียบร้อย');
}
const editFields=[['editAssignment',12],['editRight',2],['editGroup',3],['editName',13],['editDue',4],['editFiscal',1],['editPosting',19],['editNote',35],['editReason',36]];
function openEdit(r,override){
 state.record=r;state.editOriginal=Object.fromEntries(editFields.map(([id,c])=>[id,c===19?E.iso(r.v[c]):String(r.v[c]??'')]));
 $('editTitle').textContent='DocumentNo '+(r.v[14]||'ไม่ระบุ');
 $('editMeta').innerHTML='<span>แถวไฟล์ต้นทาง <strong>'+fmt.format(r.sourceRow)+'</strong></span><span>ยอดเงิน <strong>'+esc(formatCell(r.v[22],22))+'</strong> บาท</span><span>ประเภท <strong>'+esc(r.v[15])+'</strong></span><span>วันที่ดิบ '+esc(r.rawPosting)+'</span><span>ปี SAP '+esc(r.rawYear)+'</span>';
 $('editAdjustments').innerHTML='<strong>Assignment ต้นทาง: </strong>'+esc(r.rawAssignment||'ว่าง')+(r.adjustments?.length?'<ul>'+r.adjustments.map(a=>'<li>'+esc(E.COLUMNS[a.col])+': '+esc(a.before||'ว่าง')+' → '+esc(a.after||'ว่าง')+' · '+esc(a.rule)+'</li>').join('')+'</ul>':'<p>ไม่มีการเปลี่ยนค่าจากกฎอัตโนมัติ</p>');
 const unique=[...new Set(r.issues.map(x=>x.field+': '+x.reason))];
 $('editIssues').innerHTML=unique.length?'<strong>ข้อมูลที่ยังต้องตรวจสอบ</strong><ul>'+unique.map(x=>'<li>'+esc(x)+'</li>').join(''):'ข้อมูลที่ใช้วิเคราะห์ครบแล้ว สามารถดูหรือปรับข้อมูลเฉพาะรายการได้';
 $('editIssues').classList.toggle('hidden',!unique.length);
 editFields.forEach(([id,c])=>$(id).value=state.editOriginal[id]);
 $('resetEdit').disabled=Object.keys(override).length===0;
 $('allDetails').innerHTML=E.COLUMNS.map((name,c)=>'<dt>'+esc(name)+'</dt><dd>'+esc(formatCell(r.v[c],c))+'</dd>').join('');
 $('editDialog').showModal();
}
function handle(message){
 const m=message.data;
 if(m.type==='initialized'){state.initialized=true;renderReference(m.reference);busy(false);controls();return;}
 if(m.type==='referenceExport'){hostSend({type:'exported',data:m.data});return;}
 if(m.type==='progress'){$('progressText').textContent=m.label;$('progress').value=m.percent;$('progressPct').textContent=m.percent+'%';return;}
 if(m.type==='loaded'){
  const changedSource=state.source!==m.source;state.hasData=true;state.source=m.source;state.total=m.count;state.settings=m.settings;state.modified=m.modified;state.pending=null;
  $('reportDate').value=E.iso(m.settings.asof);$('baseYear').value=m.settings.year;
  $('selectedFile').textContent=m.source;$('selectedSize').textContent='วิเคราะห์แล้ว '+fmt.format(m.count)+' รายการ · '+(m.format||'CSV / ข้อความ')+' · หัวตารางแถว '+(m.headerRow||1);
  $('sourceName').textContent=m.source;$('sourceDate').textContent=' · ณ '+displayDate(m.settings.asof)+' · ปีฐาน '+m.settings.year;
  $('sourceCount').textContent=fmt.format(m.count)+' รายการ';
  $('reconcile').textContent=m.controlRow===null?'ไม่มีแถวรวมสำหรับกระทบยอด':m.controlMatches===true?'ยอดตรงกับแถวรวมไฟล์ต้นทาง':'ยอดไม่ตรง / ตรวจแถวรวมไฟล์ต้นทาง';
  $('reconcile').className='tag '+(m.controlMatches===true?'good':m.controlRow===null?'':'bad');
  $('reviewBadge').textContent=fmt.format(m.summary.pending);renderReference(m.reference);
  const p=m.preprocessing||{};$('preprocessInfo').textContent='ผลปรับอัตโนมัติทั้งไฟล์: HN '+fmt.format(p.hnChanged||0)+' รายการ · วันที่ ZZ '+fmt.format(p.zzDateChanged||0)+' รายการ · วันที่ผ่อนชำระ '+fmt.format(p.installmentDateChanged||0)+' รายการ'+(p.hnPending?' · จับคู่ HN ไม่สำเร็จ '+fmt.format(p.hnPending)+' รายการ':'')+' · ดูค่าก่อน–หลังในชีต “การปรับข้อมูล” เมื่อส่งออก Excel';
  $('results').hidden=false;$('emptyState').hidden=true;$('setup').open=false;
  if(changedSource)clearFilters(false);fillChoices(m.choices);busy(false);query(changedSource);return;
 }
 if(m.type==='query'){if(m.id!==state.query)return;renderStats(m.summary);renderTable(m);return;}
 if(m.type==='detail'){openEdit(m.record,m.override);return;}
 if(m.type==='edited'){state.editsDirty=true;$('editDialog').close();toast('บันทึกแล้ว อย่าลืมเก็บ JSON หากต้องการใช้การแก้ไขครั้งหน้า');return;}
 if(m.type==='referenceUpdated'){busy(false);toast('เปลี่ยนข้อมูลอ้างอิงแล้ว');return;}
 if(m.type==='hnMasterUpdated'){busy(false);toast('เปลี่ยน master ชดเชยและคำนวณใหม่แล้ว');return;}
 if(m.type==='editsLoaded'){state.modified=Math.max(state.modified,m.count);busy(false);toast('นำข้อมูลแก้ไขเข้า '+fmt.format(m.count)+' รายการ');return;}
 if(m.type==='download'){if(m.mime==='application/json')state.editsDirty=false;download(m.buffer,m.name,m.mime);return;}
 if(m.type==='error'){
  busy(false);if(m.action==='import'&&state.hasData){state.pending=null;$('selectedFile').textContent=state.source;controls();}
  error(m.message+(state.hasData?' · ตารางที่แสดงยังเป็นผลคำนวณล่าสุดที่สำเร็จ':''));return;
 }
}
function hostSend(msg){window.parent.postMessage({zd:true,...msg},location.origin);}
function loadEmbeddedReference(){
 fetch('reference.b64.txt').then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.text();})
  .then(text=>worker.postMessage({type:'init',reference:text.trim()}))
  .catch(e=>error('โหลดข้อมูลอ้างอิงไม่สำเร็จ: '+e.message));
}
function init(){
 E.COLUMNS.forEach((name,c)=>$('searchColumn').append(new Option(name,String(c))));
 const embedded=/[?&]embed=1\b/.test(location.search)&&window.parent!==window;
 if(embedded)document.documentElement.classList.add('embed');
 try{
  worker=new Worker('worker.js');
  worker.onmessage=handle;worker.onerror=e=>{busy(false);error('โปรแกรมประมวลผลไม่สำเร็จ: '+e.message+' กรุณาเปิดไฟล์ใน Chrome หรือ Edge รุ่นปัจจุบัน');};
  if(embedded){
   // หน้าแม่ (Project Control Center) ดึงข้อมูลอ้างอิงจากฐานข้อมูลแล้วส่งมาให้ — null = ยังไม่มีในฐานข้อมูล ใช้ชุดที่ฝังในไฟล์แทน
   window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.source!==window.parent||!e.data||e.data.zd!==true)return;
    if(e.data.type==='reference'){if(e.data.reference)worker.postMessage({type:'init',referenceObject:e.data.reference});else loadEmbeddedReference();}
    else if(e.data.type==='export')worker.postMessage({type:'exportReference'});
   });
   hostSend({type:'ready'});
  }else loadEmbeddedReference();
 }catch(e){error('เปิดส่วนประมวลผลไม่ได้: '+e.message+' กรุณาเปิดด้วย Chrome หรือ Edge');}
}
$('chooseFile').onclick=()=>$('rawFile').click();$('rawFile').onchange=()=>choose($('rawFile').files[0]);
for(const ev of ['dragenter','dragover'])$('dropzone').addEventListener(ev,e=>{e.preventDefault();if(!state.busy)$('dropzone').classList.add('drag');});
for(const ev of ['dragleave','drop'])$('dropzone').addEventListener(ev,e=>{e.preventDefault();$('dropzone').classList.remove('drag');});
$('dropzone').addEventListener('drop',e=>{if(!state.busy)choose(e.dataTransfer.files[0]);});
$('runBtn').onclick=run;
$('reportDate').oninput=controls;$('baseYear').oninput=controls;
$('demoBtn').onclick=()=>{clearError();busy(true,'กำลังเปิดตัวอย่าง','demo');worker.postMessage({type:'demo',settings:settings()});};
$('refBtn').onclick=()=>$('refFile').click();
$('refFile').onchange=async()=>{const file=$('refFile').files[0];if(!file)return;busy(true,'กำลังอ่านข้อมูลอ้างอิง','reference');try{const buffer=await file.arrayBuffer();worker.postMessage({type:'reference',buffer,name:file.name,encoding:$('encoding').value},[buffer]);}catch(e){busy(false);error(e.message);}finally{$('refFile').value='';}};
$('hnBtn').onclick=()=>$('hnFile').click();
$('hnFile').onchange=async()=>{const file=$('hnFile').files[0];if(!file)return;clearError();busy(true,'กำลังอ่าน master ชดเชย','hnMaster');try{const buffer=await file.arrayBuffer();worker.postMessage({type:'hnMaster',buffer,name:file.name,encoding:$('encoding').value},[buffer]);}catch(e){busy(false);error(e.message);}finally{$('hnFile').value='';}};
$('saveEdits').onclick=()=>{busy(true,'กำลังเก็บข้อมูลแก้ไข','saveEdits');worker.postMessage({type:'saveEdits'});};
$('loadEdits').onclick=()=>$('editsFile').click();
$('editsFile').onchange=async()=>{const file=$('editsFile').files[0];if(!file)return;busy(true,'กำลังนำข้อมูลแก้ไขเข้า','loadEdits');try{const buffer=await file.arrayBuffer();worker.postMessage({type:'loadEdits',buffer},[buffer]);}catch(e){busy(false);error(e.message);}finally{$('editsFile').value='';}};
$('exportBtn').onclick=()=>{
 if(dirty()){error('วันที่หรือไฟล์เปลี่ยนแล้ว กรุณากดคำนวณใหม่ก่อนส่งออก');return;}
 clearError();busy(true,'กำลังสร้าง Excel','export');
 worker.postMessage({type:'export',scope:$('exportScope').value,filters:filters(),filterDescription:describeFilters(),tab:state.tab});
};
$('exportScope').onchange=()=>{if(state.summary)renderStats(state.summary);};
$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>query(true),250);};
for(const id of filterIds.filter(x=>x!=='search'))$(id).onchange=()=>query(true);
$('clearFilters').onclick=()=>clearFilters();$('pageSize').onchange=()=>query(true);$('allColumns').onchange=()=>query();
$('prevPage').onclick=()=>{state.page--;query();$('tableWrap').scrollTop=0;};$('nextPage').onclick=()=>{state.page++;query();$('tableWrap').scrollTop=0;};
document.querySelectorAll('.tab').forEach((button,i,buttons)=>{
 button.onclick=()=>setTab(button.dataset.tab);
 button.onkeydown=e=>{if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;e.preventDefault();const j=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;buttons[j].focus();setTab(buttons[j].dataset.tab);};
});
$('reviewLink').onclick=()=>{setTab('review');$('tab-review').scrollIntoView({block:'nearest'});};
$('ageBars').onclick=e=>{const b=e.target.closest('[data-age]');if(b){$('filterAge').value=b.dataset.age;query(true);}};
$('groupRows').onclick=e=>{const b=e.target.closest('[data-group]');if(b){$('filterGroup').value=b.dataset.group==='ยังไม่ทราบกลุ่ม'?'__ZD_MISSING_GROUP__':b.dataset.group;query(true);}};
$('tableHead').onclick=e=>{const b=e.target.closest('[data-sort]');if(b){state.direction=state.sort===b.dataset.sort&&state.direction==='asc'?'desc':'asc';state.sort=b.dataset.sort;query(true);}};
$('tableBody').onclick=e=>{const b=e.target.closest('[data-edit]');if(b&&!b.disabled){worker.postMessage({type:'detail',id:state.rows[Number(b.dataset.edit)].id});}};
$('editForm').onsubmit=e=>{
 e.preventDefault();if(!$('editForm').reportValidity()||state.busy)return;
 const values={};for(const [id,col]of editFields){const value=$(id).value;if(value===state.editOriginal[id])continue;values[col]=value===''?null:[1,4].includes(col)?Number(value):col===19?E.dateSerial(value):value;}
 if(!Object.keys(values).length){$('editDialog').close();return;}
 busy(true,'กำลังบันทึกและคำนวณใหม่','edit');worker.postMessage({type:'edit',id:state.record.id,values});
};
$('resetEdit').onclick=()=>{busy(true,'กำลังคืนค่าตามข้อมูลอ้างอิง','edit');worker.postMessage({type:'edit',id:state.record.id,reset:true});};
for(const id of ['closeEdit','cancelEdit'])$(id).onclick=()=>$('editDialog').close();
$('helpBtn').onclick=()=>$('helpDialog').showModal();for(const id of ['closeHelp','helpDone'])$(id).onclick=()=>$('helpDialog').close();
$('dismissError').onclick=clearError;
window.addEventListener('beforeunload',e=>{if(state.modified&&state.editsDirty){e.preventDefault();e.returnValue='';}});
init();
})();
