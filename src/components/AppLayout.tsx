import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import Navbar from './Navbar'
import FilterBar from './FilterBar'
import { PAGES, type PageKey } from './NavMenu'
import PivotPage from '../pages/PivotPage'
import DashboardPage from '../pages/DashboardPage'
import AnalyzerPage from '../pages/AnalyzerPage'
const UploadPanel = lazy(() => import('./UploadPanel'))
import { zdData } from '../lib/zdData'
import type { ImportResult } from '../lib/importData'
import { applyFilters, emptyFilters, type Filters } from '../lib/filter'

function readHash(): PageKey {
  const h = window.location.hash.replace('#', '') as PageKey
  return PAGES.some((p) => p.key === h) ? h : 'pivot'
}

export default function AppLayout() {
  const [page, setPage] = useState<PageKey>(readHash)

  const [data, setData] = useState(zdData)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [warnings, setWarnings] = useState<string[]>([])
  // ตัวกรอง สิทธิ / กลุ่มลูกหนี้ / หน่วยงาน ใช้ร่วมกันทั้งสองหน้า — เปลี่ยนชุดข้อมูลแล้วล้างตัวกรอง เพราะค่าที่เลือกไว้อาจไม่มีในไฟล์ใหม่
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const view = useMemo(() => applyFilters(data, filters), [data, filters])
  const apply = (result: ImportResult) => {
    setData(result.data); setWarnings(result.warnings); setUploadOpen(false); setFilters(emptyFilters())
    window.location.hash = 'dashboard'
  }

  // เก็บหน้าปัจจุบันไว้ใน URL hash — refresh แล้วยังอยู่หน้าเดิม
  useEffect(() => {
    const onHash = () => setPage(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <div className="min-h-screen">
      <Navbar page={page} uploadOpen={uploadOpen} onUpload={() => setUploadOpen(v => !v)} />
      {page === 'analyzer' ? <AnalyzerPage /> : <main className={`page page-${page}`}>
        {uploadOpen && <Suspense fallback={<p role="status">กำลังเปิดหน้านำเข้าไฟล์…</p>}><UploadPanel onApply={apply} onClose={() => setUploadOpen(false)} /></Suspense>}
        {data !== zdData && <div className="data-notice" role="status"><div><strong>กำลังใช้ไฟล์ที่อัปโหลด: {data.meta.source}</strong><span>ข้อมูลจะกลับเป็นชุดเดิมเมื่อรีเฟรช</span>{warnings.length > 0 && <ul>{warnings.map(w => <li key={w}>{w}</li>)}</ul>}</div><button type="button" className="btn-quiet" onClick={() => { setData(zdData); setWarnings([]); setFilters(emptyFilters()) }}>กลับไปใช้ข้อมูลเดิม</button></div>}
        <FilterBar records={data.records} filters={filters} onChange={setFilters} all={data.meta} shown={view.meta} />
        {page === 'pivot' ? <PivotPage data={view} /> : <DashboardPage data={view} />}
      </main>}
    </div>
  )
}

