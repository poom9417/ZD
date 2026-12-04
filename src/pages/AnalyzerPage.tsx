import { useCallback, useEffect, useRef, useState } from 'react'
import { currentRole, dbConfigured, signIn, signOut } from '../lib/supabase'
import { loadReference, saveReference, type ExportedReference, type LoadedReference } from '../lib/referenceDb'
import { fmtInt } from '../lib/format'

// หน้า ZD Analyzer — แมพไฟล์ดิบ SAP กับข้อมูลอ้างอิงเพื่อทำรายงานต่อ
// หน้าเครื่องมือ (JS ล้วน) อยู่ที่ public/zd-analyzer/ ฝังผ่าน iframe เพื่อคงตรรกะเดิมทุกอย่าง
// หน้านี้ล็อกอิน ดึงข้อมูลอ้างอิงจาก Supabase แล้วส่งให้ iframe ผ่าน postMessage (same-origin เท่านั้น)

type Auth = { state: 'loading' } | { state: 'out' } | { state: 'in'; role: string | null; active: boolean }
const WRITERS = ['dev', 'admin']
const msg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)
const FRAME_SRC = '/zd-analyzer/index.html?embed=1'

export default function AnalyzerPage() {
  const [auth, setAuth] = useState<Auth>({ state: 'loading' })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [loaded, setLoaded] = useState<LoadedReference | null>(null)
  const [frameReady, setFrameReady] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  const payload = useRef<LoadedReference['payload']>(null)
  const pendingExport = useRef<((x: ExportedReference) => void) | null>(null)

  const load = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const r = await loadReference(setStatus)
      payload.current = r.payload
      setLoaded(r)
      setFrameReady(r.payload !== null)
    } catch (e) { setError(msg(e, 'โหลดข้อมูลอ้างอิงไม่สำเร็จ')) }
    finally { setBusy(false); setStatus('') }
  }, [])

  const refresh = useCallback(async () => {
    try {
      const r = await currentRole()
      if (!r) { setAuth({ state: 'out' }); return }
      setAuth({ state: 'in', ...r })
      await load()
    } catch (e) { setAuth({ state: 'out' }); setError(msg(e, 'ตรวจสิทธิ์ไม่สำเร็จ')) }
  }, [load])

  useEffect(() => {
    if (dbConfigured) void refresh()
    else { setAuth({ state: 'out' }); setError('ยังไม่ได้เชื่อมฐานข้อมูล (ไม่มี VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ตอน build) — ZD Analyzer ต้องใช้ข้อมูลอ้างอิงจากฐานข้อมูล') }
  }, [refresh])

  // ข้อความจาก iframe: ready = ขอข้อมูลอ้างอิง, exported = ส่งข้อมูลอ้างอิงปัจจุบันกลับมาให้บันทึก
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return
      const d = e.data as { zd?: boolean; type?: string; data?: ExportedReference } | null
      if (!d || d.zd !== true) return
      if (d.type === 'ready') frame.current?.contentWindow?.postMessage({ zd: true, type: 'reference', reference: payload.current }, window.location.origin)
      else if (d.type === 'exported' && d.data) { pendingExport.current?.(d.data); pendingExport.current = null }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const login = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await signIn(email.trim(), password); setPassword(''); await refresh() }
    catch (err) { setError(msg(err, 'ล็อกอินไม่สำเร็จ')); setBusy(false) }
  }
  const logout = async () => { await signOut(); payload.current = null; setLoaded(null); setFrameReady(false); setSaved(''); setAuth({ state: 'out' }) }

  const save = async () => {
    setBusy(true); setError(''); setSaved('')
    try {
      setStatus('กำลังขอข้อมูลอ้างอิงจากหน้า Analyzer')
      const data = await new Promise<ExportedReference>((resolve, reject) => {
        const t = window.setTimeout(() => { pendingExport.current = null; reject(new Error('หน้า Analyzer ไม่ตอบกลับ — ลองรอให้โหลดข้อมูลอ้างอิงเสร็จก่อน')) }, 15000)
        pendingExport.current = (x) => { window.clearTimeout(t); resolve(x) }
        frame.current?.contentWindow?.postMessage({ zd: true, type: 'export' }, window.location.origin)
      })
      const n = await saveReference(data, setStatus)
      setSaved(`บันทึกลงฐานข้อมูลแล้ว: master ${fmtInt(n.master)} · ประวัติ ZZ ${fmtInt(n.history)} (คีย์ซ้ำ ${fmtInt(n.ambiguous)}) · master ชดเชย ${fmtInt(n.hn)} แถว — รอบหน้าหน้านี้จะดึงจากฐานข้อมูลโดยตรง`)
      const r = await loadReference()
      setLoaded(r)
    } catch (err) { setError(msg(err, 'บันทึกไม่สำเร็จ')) }
    finally { setBusy(false); setStatus('') }
  }

  const canWrite = auth.state === 'in' && auth.active && auth.role !== null && WRITERS.includes(auth.role)
  const needLogin = dbConfigured && auth.state !== 'in'

  return (
    <div className="analyzer-wrap">
      <div className="analyzer-bar" aria-busy={busy}>
        {dbConfigured && auth.state === 'loading' && <span role="status">กำลังตรวจสิทธิ์…</span>}
        {needLogin && auth.state === 'out' && (
          <form className="upload-fields" onSubmit={login}>
            <span>ZD Analyzer ดึงข้อมูลอ้างอิงจากฐานข้อมูล กรุณาล็อกอิน</span>
            <label className="field">อีเมล<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="field">รหัสผ่าน<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            <button type="submit" className="btn-primary" disabled={busy}>ล็อกอิน</button>
          </form>
        )}
        {auth.state === 'in' && (
          <div className="upload-fields">
            <span role="status">
              {busy && status ? status
                : loaded?.payload ? `ข้อมูลอ้างอิงจากฐานข้อมูล · master ${fmtInt(loaded.counts.master)} · ประวัติ ZZ ${fmtInt(loaded.counts.history)} · master ชดเชย ${fmtInt(loaded.counts.hn)}`
                : loaded ? 'ฐานข้อมูลยังไม่มี master หรือประวัติ ZZ — นำเข้าข้อมูลอ้างอิงให้ครบก่อน (ดู README หัวข้อ ZD Analyzer)'
                : ''}
            </span>
            {loaded && !loaded.hnReadable && <span className="upload-error" role="alert">บัญชีนี้ไม่มีสิทธิ์อ่าน master ชดเชย (HN) — ผลจับคู่ HN จะไม่ครบ</span>}
            {canWrite && loaded?.payload && <button type="button" className="btn-primary" disabled={busy} onClick={() => void save()}>บันทึกข้อมูลอ้างอิงลงฐานข้อมูล</button>}
            <button type="button" className="btn-quiet" disabled={busy} onClick={() => void logout()}>ออกจากระบบ</button>
          </div>
        )}
        {saved && <p role="status"><strong>{saved}</strong></p>}
        {error && <p className="upload-error" role="alert">{error}</p>}
      </div>
      {frameReady && !needLogin && (
        <iframe ref={frame} className="analyzer-frame" title="ZD Analyzer — แมพข้อมูลดิบเพื่อทำรายงาน" src={FRAME_SRC} />
      )}
    </div>
  )
}
