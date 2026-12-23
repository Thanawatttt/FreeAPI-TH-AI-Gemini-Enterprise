# รายงาน Magpie ก่อนและหลัง

ฐานเดิม Git 8b878c9 เทียบกับ working tree ปัจจุบัน ใช้ Bun 1.3.13

| งานจำลอง | ก่อน p50 / p95 (ms) | หลัง p50 / p95 (ms) |
|---|---:|---:|
| SSE ข้อความแรก | 23.358 / 25.956 | 0.042 / 0.091 |
| JSON เวลารวม | 21.873 / 22.788 | 0.061 / 0.078 |
| JSON parser 1 MiB ชิ้นละ 16 KiB | 56.741 / 60.265 | 3.892 / 4.314 |
| Text parser 1 MiB ชิ้นละ 16 KiB | 1.614 / 2.003 | 1.765 / 2.094 |

แต่ละกรณีวัด 20 รอบหลัง warmup 20 รอบ ใช้ catalog จำลองที่หน่วง 20 ms และ upstream ตอบทันที ตัวจำลองแชตไม่มีงาน refresh เบื้องหลัง จึงใช้ประเมินเวลาที่ adapter รอเท่านั้น การวัดก่อนและหลังรันต่อกัน จึงอาจได้รับผลจากโหลดเครื่อง

คำขอ catalog พร้อมกัน 4 รายการ ใช้ upstream 4 ครั้งก่อนแก้ และ 1 ครั้งหลังแก้ ทั้งสองกรณีแชตไม่มีข้อผิดพลาดจาก 20 รอบ

ตัวเลขเพิ่มเติมและขนาด chunk อยู่ใน before.json และ after.json บางชุดขนาดใหญ่ถูกข้ามเพื่อจำกัดเวลาทดสอบ ค่า RSS เป็นหน่วยความจำของ process ณ ตอนรายงาน รวมงานอื่นในรอบเดียวกัน

## ทดสอบผ่าน client และ adapter กับเครือข่ายจำลอง

ใช้ client และ adapter จริงกับ fetch จำลอง โดยหน่วง catalog 20 ms, JWT 10 ms, สร้าง session 15 ms และ stream 20 ms แต่ละกรณีวัด 20 รอบหลัง warmup 20 รอบ จำนวนคำขอพร้อมกัน 2 และ 4 เท่ากับ 40 และ 80 คำขอตามลำดับ

| กรณี | ก่อน p50 / p95 (ms) | หลัง p50 / p95 (ms) |
|---|---:|---:|
| เริ่มใหม่ | 76.621 / 84.988 | 53.23 / 59.62 |
| สนทนาต่อ | 23.073 / 26.571 | 22.735 / 26.201 |
| พร้อมกัน 1 | 75.915 / 79.408 | 54.262 / 58.596 |
| พร้อมกัน 2 | 75.399 / 81.993 | 53.919 / 59.337 |
| พร้อมกัน 4 | 77.1 / 84.668 | 53.948 / 56.707 |

ผลดิบและจำนวน upstream อยู่ใน integration-before.json และ integration-after.json ทุกกรณีจบโดยไม่มี error ในชุดจำลอง

การสร้าง session ล่วงหน้าไม่ได้เปิดใช้งาน เพราะยังไม่มีข้อมูลอายุ session และ quota ที่รับรอง การวัดนี้แสดงผลจากการไม่รอ catalog และการใช้ JWT ร่วมกัน

ทำซ้ำด้วยคำสั่งต่อไปนี้จาก Git root

```sh
bun magpie-plugin/scripts/benchmark-integration.mjs /tmp/magpie-baseline-8b878c9/magpie-plugin 20
bun magpie-plugin/scripts/benchmark-integration.mjs magpie-plugin 20
```

## ผลตรวจสอบ

ชุดเดิมผ่าน 55 tests ชุดใหม่ผ่าน 92 tests จาก 23 ไฟล์ ดู tests.log ครอบคลุมการแยกบัญชี การยกเลิก stream JSON เสีย ตัวอย่าง tool ใน Markdown การเลือก tool การยกเลิกขณะรอคิว การใช้ cache ร่วมกัน refusal timeout การรอ Retry-After และการไม่บันทึกคำตอบลง debug log

รันชุดทดสอบซ้ำกับ source ในตำแหน่ง runtime ที่ใช้งานจริง ผ่าน 92 tests เช่นกัน ดู active-runtime-tests.log

ตรวจ inventory แล้ว Magpie โหลดจาก magpie-plugin ที่อยู่นอก Git จึงคัดลอกไฟล์ runtime ที่แก้จากชุด Git หลังตรวจไฟล์เดิมและ checksum แล้ว host ที่เปิดค้างอาจต้องเริ่มใหม่เพื่อโหลดโมดูล

## ข้อจำกัด

ยังไม่ได้วัดการตอบจริงจาก Google หรือเวลาใน UI เนื่องจาก hand-off จำกัดการใช้ endpoint และข้อมูลรับรองที่ไม่ได้รับรอง จึงยังยืนยันความเร็วจริง การเลือกโมเดล และระดับ thinking ฝั่ง upstream ไม่ได้ ยังไม่ได้เปิด session pool เพราะไม่มีหลักฐานเรื่อง quota และอายุ session การตรวจ schema ของ tool รองรับชนิดข้อมูล required และ enum บางส่วน ยังไม่ครอบคลุม JSON Schema ทั้งหมด และยังไม่ได้พิสูจน์การยกเลิกผ่านเครือข่ายจริง

## ทำซ้ำ

จาก Git root สร้างโฟลเดอร์ baseline แล้วรันคำสั่งต่อไปนี้

```sh
mkdir -p /tmp/magpie-baseline-8b878c9
git archive 8b878c9 magpie-plugin | tar -x -C /tmp/magpie-baseline-8b878c9
bun magpie-plugin/scripts/benchmark.mjs /tmp/magpie-baseline-8b878c9/magpie-plugin 20
bun magpie-plugin/scripts/benchmark.mjs magpie-plugin 20
cd magpie-plugin && bun test
```

source-sha256.txt ระบุ SHA-256 ของ source และ tests ที่ใช้ตรวจสอบ
