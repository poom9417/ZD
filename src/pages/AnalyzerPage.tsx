// หน้า ZD Analyzer — สร้างไฟล์วิเคราะห์ลูกหนี้จากไฟล์ดิบ SAP
// โค้ดเดิมเป็นหน้าอิสระ (JS ล้วน) เก็บไว้ที่ public/zd-analyzer/ แล้วฝังผ่าน iframe เพื่อคงตรรกะเดิมทุกอย่าง
export default function AnalyzerPage() {
  return (
    <iframe
      className="analyzer-frame"
      title="ZD Analyzer — วิเคราะห์ลูกหนี้จากไฟล์ดิบ"
      src="/zd-analyzer/index.html?embed=1"
    />
  )
}
