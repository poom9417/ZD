import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  FILTER_FIELDS, emptyFilters, filterOptions, hasActiveFilters,
  type FieldFilter, type FilterField, type Filters,
} from '../lib/filter'
import { fmtInt, fmtMillion } from '../lib/format'
import type { ZdMeta, ZdRecord } from '../lib/types'

const MAX_SHOWN = 400 // จำกัดจำนวนที่วาดในรายการ ที่เหลือให้พิมพ์ค้นหา

interface ControlProps {
  field: FilterField
  label: string
  records: ZdRecord[]
  filters: Filters
  onChange: (next: Filters) => void
}

function FilterControl({ field, label, records, filters, onChange }: ControlProps) {
  const f = filters[field]
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const popId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  // ตัวเลือกคิดจากตัวกรองของอีกสองฟิลด์ (เช่น เลือกสิทธิแล้ว รายการกลุ่ม/หน่วยงานจะเหลือเฉพาะที่เกี่ยวข้อง)
  const options = useMemo(() => {
    const base = filterOptions(records, filters, field)
    const have = new Set(base.map((o) => o.value))
    // ค่าที่เลือกไว้แต่ไม่มีในตัวเลือกแล้ว ยังต้องแสดงเพื่อให้ยกเลิกได้
    return [...base, ...f.values.filter((v) => !have.has(v)).map((value) => ({ value, amt: 0, cnt: 0 }))]
  }, [records, filters, field, f.values])

  const q = query.trim().toLowerCase()
  const matched = q ? options.filter((o) => o.value.toLowerCase().includes(q)) : options
  const shown = matched.slice(0, MAX_SHOWN)
  const selected = new Set(f.values)

  const set = (next: Partial<FieldFilter>) => onChange({ ...filters, [field]: { ...f, ...next } })
  const toggle = (v: string) => set({ values: selected.has(v) ? f.values.filter((x) => x !== v) : [...f.values, v] })
  const selectMatched = () => set({ values: [...new Set([...f.values, ...matched.map((o) => o.value)])] })

  const excluding = f.mode === 'exclude'
  const summary = !f.values.length
    ? 'ทั้งหมด'
    : f.values.length === 1
      ? `${excluding ? 'ไม่รวม ' : ''}${f.values[0]}`
      : `${excluding ? 'ไม่รวม' : 'เฉพาะ'} ${fmtInt(f.values.length)} รายการ`

  return (
    <div className="ff" ref={root}>
      <div className="ff-head">
        <span className="ff-label">{label}</span>
        <div className="ff-mode" role="group" aria-label={`โหมดตัวกรอง${label}`}>
          <button type="button" aria-pressed={!excluding} className="is-include" onClick={() => set({ mode: 'include' })}>เอา</button>
          <button type="button" aria-pressed={excluding} className="is-exclude" onClick={() => set({ mode: 'exclude' })}>ไม่เอา</button>
        </div>
      </div>

      <button
        type="button"
        className={`ff-trigger${f.values.length ? (excluding ? ' is-exclude' : ' is-include') : ''}`}
        aria-expanded={open}
        aria-controls={popId}
        onClick={() => setOpen((v) => !v)}
        title={summary}
      >
        <span className="ff-trigger-text">{summary}</span>
        <span aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="ff-pop" id={popId} role="group" aria-label={`เลือก${label}`}>
          <input
            type="search"
            className="ff-search"
            placeholder={`ค้นหา${label}…`}
            aria-label={`ค้นหา${label}`}
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="ff-actions">
            <button type="button" className="btn-quiet" onClick={selectMatched} disabled={!matched.length}>
              เลือก{q ? 'ที่ค้นเจอ' : 'ทั้งหมด'} ({fmtInt(matched.length)})
            </button>
            <button type="button" className="btn-quiet" onClick={() => set({ values: [] })} disabled={!f.values.length}>
              ล้าง ({fmtInt(f.values.length)})
            </button>
          </div>
          <ul className="ff-list">
            {shown.map((o) => (
              <li key={o.value}>
                <label className="ff-opt">
                  <input type="checkbox" checked={selected.has(o.value)} onChange={() => toggle(o.value)} />
                  <span className="ff-opt-text" title={o.value}>{o.value}</span>
                  <span className="ff-opt-amt">{fmtMillion(o.amt)}</span>
                </label>
              </li>
            ))}
            {!shown.length && <li className="ff-empty">ไม่พบรายการ</li>}
          </ul>
          {matched.length > shown.length && (
            <p className="ff-more">แสดง {fmtInt(shown.length)} จาก {fmtInt(matched.length)} รายการ — พิมพ์ค้นหาเพื่อดูส่วนที่เหลือ</p>
          )}
        </div>
      )}
    </div>
  )
}

interface Props {
  records: ZdRecord[] // ข้อมูลทั้งหมดก่อนกรอง (ใช้สร้างตัวเลือก)
  filters: Filters
  onChange: (next: Filters) => void
  all: ZdMeta // ภาพรวมก่อนกรอง
  shown: ZdMeta // ภาพรวมหลังกรอง
}

export default function FilterBar({ records, filters, onChange, all, shown }: Props) {
  const active = hasActiveFilters(filters)
  return (
    <section className="card filter-bar" aria-label="ตัวกรองข้อมูล">
      <div className="filter-grid">
        {FILTER_FIELDS.map(({ key, label }) => (
          <FilterControl key={key} field={key} label={label} records={records} filters={filters} onChange={onChange} />
        ))}
      </div>
      <div className="filter-summary" role="status">
        {!active ? (
          <span>ยังไม่ได้กรอง — แสดงทุกรายการ · “เอา” = เฉพาะที่เลือก, “ไม่เอา” = ตัดที่เลือกออก</span>
        ) : shown.rows === 0 ? (
          <span>ไม่มีรายการตรงกับตัวกรอง</span>
        ) : (
          <span>
            กรองแล้ว: แสดง {fmtInt(shown.rows)} จาก {fmtInt(all.rows)} รายการ · ยอด {fmtMillion(shown.total)} จาก {fmtMillion(all.total)} ล้านบาท
          </span>
        )}
        {active && <button type="button" className="btn-quiet" onClick={() => onChange(emptyFilters())}>ล้างตัวกรองทั้งหมด</button>}
      </div>
    </section>
  )
}
