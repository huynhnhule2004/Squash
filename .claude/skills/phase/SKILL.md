---
name: phase
description: Điều phối làm trọn một giai đoạn (GĐ1–GĐ6) trong docs/SPEC.md §8 — lập kế hoạch, chia tính năng, gọi các skill chuyên biệt, tự kiểm tra "Xong khi", cập nhật PROGRESS.md và commit. Dùng khi người dùng nói "làm giai đoạn N", "tiếp tục", "làm tiếp phần còn dở".
---

# Làm một giai đoạn

Đầu vào: số giai đoạn (nếu người dùng nói "tiếp tục" → lấy giai đoạn 🟡 hoặc ⬜ đầu tiên trong `docs/PROGRESS.md`).

## 1. Nạp ngữ cảnh (bắt buộc, không bỏ qua)
1. Đọc `docs/PROGRESS.md`: giai đoạn hiện tại, ý đã tick, mục "Còn tồn" của phiên trước.
2. Đọc `docs/DECISIONS.md` — lọc các dòng có "Cần trước" = giai đoạn này. Dòng nào `Mở` → **dừng, hỏi người dùng** (AskUserQuestion), ghi câu trả lời bằng skill `spec-update`, rồi mới làm.
3. Đọc phần SPEC liên quan: §8 (giai đoạn) + các mục tính năng/route/API mà giai đoạn chạm tới.
4. Đọc `docs/ARCHITECTURE.md` để biết file đặt ở đâu.
5. Kiểm tra giai đoạn trước đã ✅. Nếu chưa → báo người dùng, đề xuất làm nốt giai đoạn trước.

## 2. Lập kế hoạch (plan mode nếu phiên đang ở plan mode; nếu không, vẫn viết kế hoạch ra trước khi code)
Kế hoạch gồm:
- Danh sách **lát cắt tính năng** (mỗi lát chạy được end-to-end, làm bằng skill `feature`). Thứ tự: thứ gì giai đoạn sau phụ thuộc thì làm trước.
- File sẽ tạo / sửa (đường dẫn thật theo ARCHITECTURE).
- Với **từng ý "Xong khi"**: cách kiểm tra cụ thể (test nào, thao tác trình duyệt nào, lệnh nào, số liệu kỳ vọng).
- Rủi ro / điểm SPEC chưa rõ → xử lý theo `spec-update`.

Đánh dấu giai đoạn 🟡 trong PROGRESS.md.

## 3. Thực hiện
Mỗi lát cắt:
1. Làm theo skill `feature` (nó gọi `db-change`, `api-endpoint`, `field-type`, `ui-screen`, `testing`… khi cần).
2. Sau mỗi lát: `npm run typecheck && npm run lint && npm test` phải xanh trước khi sang lát sau.
3. Lát cắt xong → commit bằng skill `commit` (commit nhỏ, theo lát, không gộp cả giai đoạn).

Nếu phiên sắp hết ngữ cảnh giữa chừng: ghi vào nhật ký PROGRESS.md lát nào xong, lát nào dở, bước tiếp theo cụ thể — để phiên sau đọc là làm tiếp được.

## 4. Kiểm tra giai đoạn
1. Chạy skill `verify` cho giai đoạn này (từng ý "Xong khi", có bằng chứng).
2. Chạy song song các subagent (một message, nhiều Agent call):
   - `spec-reviewer` — đối chiếu code với SPEC + DECISIONS cho phạm vi giai đoạn.
   - `security-reviewer` — nếu giai đoạn có API / upload / quyền (GĐ1–5).
   - `qa-tester` — chạy các luồng "Xong khi" trên trình duyệt thật.
3. Sửa mọi lỗi có thật mà subagent báo (tự đánh giá lại trước khi sửa — subagent có thể sai). Lặp lại `verify` cho ý bị ảnh hưởng.

## 5. Đóng giai đoạn
1. Tick các ý đã đạt trong PROGRESS.md; ý chưa đạt ghi rõ lý do ở "Còn tồn". Chỉ đổi giai đoạn thành ✅ khi **mọi** ý đạt.
2. Thêm 1 dòng nhật ký phiên (ngày, đã làm, bằng chứng, còn tồn).
3. Commit cuối (`chore(phase-N): hoàn thành giai đoạn N`).
4. Báo người dùng: ý đạt / chưa đạt, quyết định `Mặc định` mới thêm (để họ duyệt), việc họ cần tự làm (vd bỏ file fixture), đề xuất mở phiên mới cho giai đoạn sau.

## Riêng GĐ6
Sau khi các ý tự động xong: dùng skill `release` deploy staging + smoke test, rồi **dừng** và đưa người dùng `docs/UAT.md`. GĐ6 chỉ ✅ khi người dùng ký "Đạt" trong UAT và production đã chạy.

## Không được
- Làm sang giai đoạn sau khi giai đoạn này chưa ✅.
- Tick ý "Xong khi" dựa trên "code trông đúng". Phải chạy.
- Thêm tính năng ngoài phạm vi SPEC §1.
