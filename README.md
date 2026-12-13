# Chinh phục KET

Trang luyện thi A2 Key for Schools (KET) cho học sinh, chạy trên GitHub Pages.

| File | Dùng để |
| --- | --- |
| `index.html` | Toàn bộ trang: bài học, đề luyện, từ vựng, nhân vật, phần thưởng |
| `img/` | Ảnh cho bài Speaking, chuyến đi đóng vai và 14 nhân vật chibi |
| `firebase-config.js` | Cấu hình Firebase (không chứa email; quản trị đặt trong Firestore: admins/<uid>) |
| `cloud.js` | Đăng nhập Google, lưu tiến độ lên lớp, thêm / bỏ học sinh |
| `firestore.rules` | Luật bảo mật dán vào Firebase → Firestore → Rules |
| `cloudflare/worker.js` | Người trung gian AI: dán vào Cloudflare Workers, giữ khoá AI bí mật |

- Không có Firebase (APP_FIREBASE = null) thì trang chỉ lưu tiến độ trên máy.
- Chỉ email có trong danh sách lớp (cô thêm ở trang Quản trị) mới được lưu lên lớp và xem bảng Tiến độ cả lớp.
- Không đưa mật khẩu, khoá AI hay dữ liệu học sinh vào kho này: kho GitHub Pages là kho công khai.
- Mỗi ngày có thêm: Kiểm tra từ mới (ghép chữ cái + viết lại câu), Đọc to 37 bài các bước (nấu ăn, việc nhà, thể thao, học tập, ngoài trời, hằng ngày) có tranh; bài chưa đọc ra trước, bài dưới 70% quay lại sau 3 ngày, và Học vượt mục tiêu (mỗi nhiệm vụ +1 ⭐, xong vòng +2 ⭐, huy hiệu 🚀).
- Chấm phát âm dùng độ tự tin của máy nghe; nút 🤖 nhờ AI góp ý dựa trên chữ máy nghe được (AI chưa nghe trực tiếp giọng).
- Giọng đọc và nhận giọng nói dùng của trình duyệt; AI chấm bài đi qua Worker Cloudflare `ket-ai` (khoá AI là Secret trên Cloudflare).

## Bật AI chấm bài (Cloudflare Workers, miễn phí)

1. Vào dash.cloudflare.com → Workers & Pages → Create → Worker → đặt tên `ket-ai` → Deploy.
2. Bấm Edit code, xoá hết, dán toàn bộ `cloudflare/worker.js` → Deploy.
3. Settings → Variables and Secrets, thêm:
   - `API_KEY` (chọn loại **Secret**): khoá AI của bạn. Chỉ dán ở đây, không dán vào kho hay gửi cho ai.
   - `FIREBASE_PROJECT`: projectId của Firebase.
   - `ALLOW_ORIGIN`: `https://<tai-khoan>.github.io`
   - (tuỳ chọn) `MODEL`: mặc định `nghi/claude-sonnet-5.5`; `DAILY`: số lần AI mỗi em mỗi ngày, mặc định 30.
4. (Nên làm) Storage & Databases → KV → tạo namespace `ket-ai-limit`; ở Worker → Settings → Bindings → thêm KV, tên biến `LIMIT`.
5. Chép địa chỉ Worker (dạng `https://ket-ai.<ten>.workers.dev`) vào `APP_AI_URL` trong `firebase-config.js`, commit và push.

Hết token hoặc khoá hỏng: trang vẫn học bình thường, chỉ báo AI chưa làm được. Đổi khoá mới ở bước 3 là xong.
