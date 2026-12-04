import { db, saveMaster } from './supabase'
import { HEADERS, importMaster, type Field, type MasterCell } from './masterData'

/** ข้อมูลอ้างอิงของ ZD Analyzer ในรูปแบบเดียวกับที่ engine.js (loadReference) ใช้ */
export interface ReferencePayload {
  version: 1
  source: string
  masterSource: string
  historySource: string
  masterSheet: string
  masterHeaderRow: number
  masterHeaders: string[]
  masterRows: MasterCell[][]
  history: Record<string, MasterCell[]>
  ambiguous: string[]
  hnMaster: { headers: string[]; rows: string[][]; source: string } | null
}

/** สิ่งที่ Analyzer ส่งกลับมาเมื่อขอข้อมูลอ้างอิงปัจจุบัน (ที่ใช้อยู่ในหน้า) */
export interface ExportedReference {
  masterHeaders: string[]
  masterRows: MasterCell[][]
  masterSource?: string
  history: Record<string, MasterCell[]>
  ambiguous: string[]
  historySource?: string
  hn: { headers: string[]; rows: MasterCell[][]; source?: string } | null
}

export interface ReferenceCounts { master: number; history: number; ambiguous: number; hn: number }
export interface LoadedReference { payload: ReferencePayload | null; counts: ReferenceCounts; hnReadable: boolean; updatedAt: string | null }

const PAGE = 1000
const CHUNK = 1000
const fail = (what: string, e: { message: string }) => new Error(`${what}: ${e.message}`)
const text = (v: MasterCell): string | null => { const s = String(v ?? '').trim(); return s ? s : null }
const int = (v: MasterCell): number | null => {
  if (v === null || v === undefined || String(v).trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : null
}

/** อ่านทั้งตารางทีละ 1,000 แถว (เพดานของ Supabase) เรียงตามคีย์เพื่อไม่ให้แถวตกหล่นระหว่างหน้า */
async function readAll<T>(table: string, columns: string, order: string[], onRows?: (n: number) => void): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    let q = db().from(table).select(columns)
    for (const o of order) q = q.order(o)
    const { data, error } = await q.range(from, from + PAGE - 1)
    if (error) throw fail(`อ่านตาราง ${table} ไม่สำเร็จ`, error)
    const rows = (data ?? []) as unknown as T[]
    out.push(...rows)
    onRows?.(out.length)
    if (rows.length < PAGE) break
  }
  return out
}

async function count(table: string): Promise<number> {
  const { count: n, error } = await db().from(table).select('*', { count: 'exact', head: true })
  if (error) throw fail(`นับแถวตาราง ${table} ไม่สำเร็จ`, error)
  return n ?? 0
}

const MASTER_FIELDS = Object.keys(HEADERS) as Field[]
type HistoryRow = {
  co_cd: string; sap_year: string; doc_no: string; account: string; gl_account: string | null; sp_gl_ind: string | null
  doc_type: string | null; posting_serial: number | null; fiscal_year: number | null; name_override: string | null
  note: string | null; pending_reason: string | null; xx: string | null; uc_fund_group: string | null; seq_no: string | null
}

/** ดึงข้อมูลอ้างอิงทั้งหมดจาก Supabase — payload เป็น null ถ้ายังไม่มี master หรือประวัติ ZZ ในฐานข้อมูล */
export async function loadReference(onProgress?: (label: string) => void): Promise<LoadedReference> {
  const [master, history, ambiguous, hn] = await Promise.all([count('master_debtor'), count('zz_history'), count('zz_history_ambiguous'), count('hn_compensation_master')])
  const counts: ReferenceCounts = { master, history, ambiguous, hn }
  const { data: src, error: srcError } = await db().from('reference_source').select('dataset, source_name, row_count, updated_at')
  if (srcError) throw fail('อ่านที่มาของข้อมูลอ้างอิงไม่สำเร็จ', srcError)
  const sources = new Map((src ?? []).map((r) => [r.dataset as string, r as { source_name: string | null; row_count: number | null; updated_at: string }]))
  const updatedAt = [...sources.values()].map((s) => s.updated_at).sort().pop() ?? null
  // ถ้า role อ่านตาราง HN ไม่ได้ RLS จะคืน 0 แถวเงียบ ๆ — แยกให้ผู้ใช้รู้ว่าเป็นเรื่องสิทธิ์ ไม่ใช่ยังไม่มีข้อมูล
  const hnSource = sources.get('hn_compensation')
  const hnReadable = !(hn === 0 && (hnSource?.row_count ?? 0) > 0)
  if (master === 0 || history === 0) return { payload: null, counts, hnReadable, updatedAt }

  onProgress?.('กำลังโหลด master จากฐานข้อมูล')
  const masterRows = await readAll<Record<Field, MasterCell>>('master_debtor', MASTER_FIELDS.join(','), ['gl_key', 'visit_type'],
    (n) => onProgress?.(`กำลังโหลด master ${n.toLocaleString()} / ${master.toLocaleString()} แถว`))
  onProgress?.('กำลังโหลดประวัติ ZZ')
  const hist = await readAll<HistoryRow>('zz_history', '*', ['co_cd', 'sap_year', 'doc_no'],
    (n) => onProgress?.(`กำลังโหลดประวัติ ZZ ${n.toLocaleString()} / ${history.toLocaleString()} รายการ`))
  const amb = await readAll<{ co_cd: string; sap_year: string; doc_no: string }>('zz_history_ambiguous', 'co_cd,sap_year,doc_no', ['co_cd', 'sap_year', 'doc_no'])
  const hnRows = hn > 0 ? await readAll<{ reference: string; assignment: string }>('hn_compensation_master', 'reference,assignment', ['reference']) : []

  const key = (r: { co_cd: string; sap_year: string; doc_no: string }) => `${r.co_cd}|${r.sap_year}|${r.doc_no}`
  const historyMap: Record<string, MasterCell[]> = {}
  for (const r of hist) {
    historyMap[key(r)] = [r.account, r.gl_account, r.sp_gl_ind, r.doc_type, r.posting_serial, r.fiscal_year, r.name_override,
      r.note, r.pending_reason, r.xx, r.uc_fund_group, r.seq_no]
  }
  const payload: ReferencePayload = {
    version: 1,
    source: 'ฐานข้อมูล ZDAging (Supabase)',
    masterSource: sources.get('master')?.source_name ?? 'ฐานข้อมูล master_debtor',
    historySource: sources.get('zz_history')?.source_name ?? 'ฐานข้อมูล zz_history',
    masterSheet: 'master_debtor',
    masterHeaderRow: 1,
    masterHeaders: MASTER_FIELDS.map((f) => HEADERS[f]),
    masterRows: masterRows.map((r) => MASTER_FIELDS.map((f) => r[f] ?? null)),
    history: historyMap,
    ambiguous: amb.map(key),
    hnMaster: hnRows.length ? { headers: ['Assignment', 'Reference'], rows: hnRows.map((r) => [r.assignment, r.reference]), source: hnSource?.source_name ?? 'ฐานข้อมูล hn_compensation_master' } : null,
  }
  return { payload, counts, hnReadable, updatedAt }
}

async function upsertChunks(table: string, rows: object[], onConflict: string, label: string, onProgress?: (s: string) => void) {
  let done = 0
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK)
    const { error } = await db().from(table).upsert(part, { onConflict })
    if (error) throw new Error(`บันทึก${label}ไม่สำเร็จที่แถว ${(i + 1).toLocaleString()}–${(i + part.length).toLocaleString()} (บันทึกไปแล้ว ${done.toLocaleString()} แถว): ${error.message}`)
    done += part.length
    onProgress?.(`กำลังบันทึก${label} ${done.toLocaleString()} / ${rows.length.toLocaleString()}`)
  }
}

const splitKey = (k: string) => {
  const [co_cd, sap_year, ...rest] = k.split('|')
  return { co_cd, sap_year, doc_no: rest.join('|') }
}

/** บันทึกข้อมูลอ้างอิงที่ Analyzer ใช้อยู่ลงฐานข้อมูล (upsert — ไม่ลบแถวที่ไม่อยู่ในชุดนี้ ยกเว้นประวัติของเอกสารที่กลายเป็นคีย์ซ้ำ) */
export async function saveReference(x: ExportedReference, onProgress?: (s: string) => void): Promise<ReferenceCounts> {
  // ตรวจ master ชดเชยก่อนเขียนอะไรลงฐานข้อมูล: Reference เดียวกันต้องไม่มี HN ขัดแย้ง (ตารางเก็บได้ค่าเดียวต่อ Reference)
  const hnMap = new Map<string, string>()
  if (x.hn) {
    const norm = (v: MasterCell) => String(v ?? '').trim().toLowerCase()
    const hIdx = x.hn.headers.map(norm)
    const refCol = hIdx.indexOf('reference'), hnCol = hIdx.includes('assignment') ? hIdx.indexOf('assignment') : hIdx.indexOf('hn')
    if (refCol < 0 || hnCol < 0) throw new Error('master ชดเชยต้องมีคอลัมน์ Reference และ Assignment/HN')
    const conflicts = new Set<string>()
    for (const r of x.hn.rows) {
      const ref = text(r[refCol]), hn = text(r[hnCol])
      if (!ref || !hn) continue
      const prev = hnMap.get(ref)
      if (prev !== undefined && prev !== hn) conflicts.add(ref)
      hnMap.set(ref, hn)
    }
    if (conflicts.size) throw new Error(`master ชดเชยมี Reference ซ้ำที่ HN ขัดแย้งกัน ${conflicts.size.toLocaleString()} รายการ (เช่น ${[...conflicts].slice(0, 3).join(', ')}) — แก้ไฟล์ก่อนบันทึก ยังไม่ได้เขียนอะไรลงฐานข้อมูล`)
  }

  // ค่า error ของ Excel (#N/A, #REF! ...) ใน master = ไม่ทราบค่า — เก็บเป็นค่าว่าง (engine ถือว่าเป็นรายการรอตรวจสอบเหมือนกัน) ไม่งั้นตัวนำเข้า master จะปฏิเสธทั้งชุด
  const clean = (c: MasterCell): MasterCell => (typeof c === 'string' && c.trim().startsWith('#') ? null : c)
  const m = importMaster([x.masterHeaders, ...x.masterRows.map((r) => r.map(clean))])
  onProgress?.('กำลังบันทึก master')
  const masterSaved = await saveMaster(m.rows, (d, t) => onProgress?.(`กำลังบันทึก master ${d.toLocaleString()} / ${t.toLocaleString()}`))

  const ambKeys = x.ambiguous.map(splitKey)
  const ambSet = new Set(x.ambiguous)
  const histRows = Object.entries(x.history).filter(([k]) => !ambSet.has(k)).map(([k, t]) => ({
    ...splitKey(k), account: text(t[0]) ?? '', gl_account: text(t[1]), sp_gl_ind: text(t[2]), doc_type: text(t[3]),
    posting_serial: int(t[4]), fiscal_year: int(t[5]), name_override: text(t[6]), note: text(t[7]), pending_reason: text(t[8]),
    xx: text(t[9]), uc_fund_group: text(t[10]), seq_no: text(t[11]), updated_at: new Date().toISOString(),
  }))
  await upsertChunks('zz_history', histRows, 'co_cd,sap_year,doc_no', 'ประวัติ ZZ', onProgress)
  await upsertChunks('zz_history_ambiguous', ambKeys, 'co_cd,sap_year,doc_no', 'รายการคีย์ซ้ำ', onProgress)
  // เอกสารที่ตอนนี้ซ้ำ ใช้จับคู่ไม่ได้ — เอาประวัติเดิมของมันออก ไม่งั้นรอบหน้าจะจับคู่ผิด
  for (const k of ambKeys) {
    const { error } = await db().from('zz_history').delete().match(k)
    if (error) throw fail('ลบประวัติของเอกสารที่คีย์ซ้ำไม่สำเร็จ', error)
  }

  const hnRows = [...hnMap].map(([reference, assignment]) => ({ reference, assignment, updated_at: new Date().toISOString() }))
  await upsertChunks('hn_compensation_master', hnRows, 'reference', 'master ชดเชย', onProgress)

  const now = new Date().toISOString()
  const { error } = await db().from('reference_source').upsert([
    { dataset: 'master', source_name: x.masterSource ?? null, row_count: m.rows.length, updated_at: now },
    { dataset: 'zz_history', source_name: x.historySource ?? null, row_count: histRows.length, updated_at: now },
    { dataset: 'hn_compensation', source_name: x.hn?.source ?? null, row_count: hnRows.length, updated_at: now },
  ], { onConflict: 'dataset' })
  if (error) throw fail('บันทึกที่มาของข้อมูลไม่สำเร็จ', error)
  return { master: masterSaved, history: histRows.length, ambiguous: ambKeys.length, hn: hnRows.length }
}
