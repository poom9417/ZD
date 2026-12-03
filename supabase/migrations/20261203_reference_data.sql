-- ข้อมูลอ้างอิงของ ZD Analyzer ที่เคยฝังในไฟล์ (reference.b64.txt) ย้ายมาเก็บในฐานข้อมูล
-- master หน่วยงานอยู่ที่ public.master_debtor อยู่แล้ว จึงเพิ่มเฉพาะ 3 ชุด + ตารางบอกที่มา

-- 1) ประวัติปีของรายการ ZZ (คีย์เอกสาร = บริษัท | ปี SAP | DocumentNo)
create table public.zz_history (
  co_cd          text not null,
  sap_year       text not null,
  doc_no         text not null,
  account        text not null,
  gl_account     text,
  sp_gl_ind      text,
  doc_type       text,
  posting_serial integer,          -- Pstng Date เป็นเลขลำดับวันที่ของ Excel (เฉพาะ ZZ)
  fiscal_year    integer,          -- ปีที่ใช้วิเคราะห์ (เฉพาะ ZZ)
  name_override  text,             -- ชื่อหน่วยงานที่ต่างจาก master
  note           text,             -- หมายเหตุ
  pending_reason text,             -- เหตุผลคงค้าง
  xx             text,
  uc_fund_group  text,             -- กลุ่มกองทุน UC
  seq_no         text,             -- no.
  updated_at     timestamptz not null default now(),
  primary key (co_cd, sap_year, doc_no)
);

-- 2) คีย์เอกสารที่ซ้ำในไฟล์ประวัติ (ใช้จับคู่ไม่ได้ ต้องให้ตรวจเอง)
create table public.zz_history_ambiguous (
  co_cd      text not null,
  sap_year   text not null,
  doc_no     text not null,
  updated_at timestamptz not null default now(),
  primary key (co_cd, sap_year, doc_no)
);

-- 3) master ชดเชย: Reference -> Assignment/HN (เลข HN เป็นข้อมูลผู้ป่วย จำกัดสิทธิ์อ่าน)
create table public.hn_compensation_master (
  reference  text primary key,
  assignment text not null,
  updated_at timestamptz not null default now()
);

-- 4) บอกว่าแต่ละชุดมาจากไฟล์ไหน กี่แถว
create table public.reference_source (
  dataset     text primary key check (dataset in ('master','zz_history','hn_compensation')),
  source_name text,
  row_count   integer,
  updated_at  timestamptz not null default now()
);

alter table public.zz_history            enable row level security;
alter table public.zz_history_ambiguous  enable row level security;
alter table public.hn_compensation_master enable row level security;
alter table public.reference_source      enable row level security;

-- อ่าน: ผู้ใช้ที่ล็อกอินและมี role (เหมือน master_debtor) / HN จำกัดเฉพาะ dev, admin, collector
-- เขียน: เฉพาะ dev, admin
create policy zz_history_read  on public.zz_history           for select using (public.my_role() is not null);
create policy zz_history_write on public.zz_history           for all    using (public.my_role() = any (array['dev','admin']::public.app_role[]))
                                                                         with check (public.my_role() = any (array['dev','admin']::public.app_role[]));
create policy zz_amb_read      on public.zz_history_ambiguous for select using (public.my_role() is not null);
create policy zz_amb_write     on public.zz_history_ambiguous for all    using (public.my_role() = any (array['dev','admin']::public.app_role[]))
                                                                         with check (public.my_role() = any (array['dev','admin']::public.app_role[]));
create policy hn_read          on public.hn_compensation_master for select using (public.my_role() = any (array['dev','admin','collector']::public.app_role[]));
create policy hn_write         on public.hn_compensation_master for all    using (public.my_role() = any (array['dev','admin']::public.app_role[]))
                                                                            with check (public.my_role() = any (array['dev','admin']::public.app_role[]));
create policy refsrc_read      on public.reference_source     for select using (public.my_role() is not null);
create policy refsrc_write     on public.reference_source     for all    using (public.my_role() = any (array['dev','admin']::public.app_role[]))
                                                                         with check (public.my_role() = any (array['dev','admin']::public.app_role[]));

-- สิทธิ์ระดับตาราง: ไม่ให้ anon เลย; authenticated ได้เท่าที่ policy อนุญาต (ไม่ให้ TRUNCATE/REFERENCES/TRIGGER)
revoke all on public.zz_history, public.zz_history_ambiguous, public.hn_compensation_master, public.reference_source from anon, authenticated;
grant select, insert, update, delete on public.zz_history, public.zz_history_ambiguous, public.hn_compensation_master, public.reference_source to authenticated;
