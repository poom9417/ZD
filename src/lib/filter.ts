import { isUnspecified } from './format'
import type { ZdData, ZdRecord } from './types'

/** ฟิลด์ที่กรองได้: สิทธิ / กลุ่มลูกหนี้ / หน่วยงาน (ตรงกับ s / g / n ใน ZdRecord) */
export type FilterField = 's' | 'g' | 'n'
/** include = เอาเฉพาะที่เลือก, exclude = ไม่เอาที่เลือก */
export type FilterMode = 'include' | 'exclude'

export interface FieldFilter {
  mode: FilterMode
  values: string[] // ว่าง = ไม่กรองฟิลด์นี้
}
export type Filters = Record<FilterField, FieldFilter>

export const FILTER_FIELDS: { key: FilterField; label: string }[] = [
  { key: 's', label: 'สิทธิ' },
  { key: 'g', label: 'กลุ่มลูกหนี้' },
  { key: 'n', label: 'หน่วยงาน' },
]

export const emptyFilters = (): Filters => ({
  s: { mode: 'include', values: [] },
  g: { mode: 'include', values: [] },
  n: { mode: 'include', values: [] },
})

export const isActive = (f: FieldFilter): boolean => f.values.length > 0
export const hasActiveFilters = (f: Filters): boolean => FILTER_FIELDS.some(({ key }) => isActive(f[key]))

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** สร้างเงื่อนไขกรอง (AND ระหว่างฟิลด์) — skip = ข้ามฟิลด์นี้ ใช้หา option ของฟิลด์นั้นจากตัวกรองอีกสองฟิลด์ */
function compile(filters: Filters, skip?: FilterField): (r: ZdRecord) => boolean {
  const rules = FILTER_FIELDS.filter(({ key }) => key !== skip && isActive(filters[key])).map(({ key }) => ({
    key,
    include: filters[key].mode === 'include',
    set: new Set(filters[key].values),
  }))
  if (!rules.length) return () => true
  return (r) => rules.every(({ key, include, set }) => set.has(r[key]) === include)
}

export function applyFilters(data: ZdData, filters: Filters): ZdData {
  if (!hasActiveFilters(filters)) return data
  const records = data.records.filter(compile(filters))
  return {
    meta: {
      ...data.meta,
      rows: records.reduce((s, r) => s + r.cnt, 0),
      total: round2(records.reduce((s, r) => s + r.amt, 0)),
    },
    records,
  }
}

export interface FilterOption {
  value: string
  amt: number
  cnt: number
}

/** ตัวเลือกของฟิลด์ — นับเฉพาะรายการที่ผ่านตัวกรองของอีกสองฟิลด์ เรียงตามยอดมาก→น้อย "(ไม่ระบุ…)" อยู่ท้าย */
export function filterOptions(records: ZdRecord[], filters: Filters, field: FilterField): FilterOption[] {
  const pass = compile(filters, field)
  const m = new Map<string, FilterOption>()
  for (const r of records) {
    if (!pass(r)) continue
    const o = m.get(r[field]) ?? { value: r[field], amt: 0, cnt: 0 }
    o.amt += r.amt
    o.cnt += r.cnt
    m.set(r[field], o)
  }
  return [...m.values()].sort((a, b) =>
    isUnspecified(a.value) !== isUnspecified(b.value) ? (isUnspecified(a.value) ? 1 : -1) : b.amt - a.amt,
  )
}
