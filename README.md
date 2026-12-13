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
- Theo sách Inside: trang 📘 có 8 unit theo đúng chủ điểm ngữ pháp và từ vựng của sách (câu hỏi tự soạn, không chép sách), mỗi unit 10 câu, cộng thêm khoảng 45 câu cho các chủ điểm KET còn ít câu.
- Theo từng bài đọc Inside (Unit 1–2, 6 bài đọc): bộ từ khoá của sách kèm câu ví dụ tự viết (6 chủ đề từ vựng "📘 Inside…", 52 từ), 67 câu kiểm tra (từ vựng; ngữ pháp am/is/are, Wh-questions, danh từ số nhiều, câu đầy đủ), 6 bài đọc to cùng chủ đề (truyện tự viết), chính tả theo unit (14 câu mỗi unit). Unit 3–8 thêm khi có ảnh trang sách.
- Đọc to theo tranh: 67 bài, chia nhóm theo bài đọc Inside, việc nhà, một ngày của em, TP. Hồ Chí Minh, Harry Potter, thú cưng, món ngon. Luyện phát âm có thêm 6 bài âm khó (th, -s, -ed, sh, phụ âm cuối, trọng âm).
- Giọng đọc mẫu: giọng AI Deepgram Aura-2 qua Worker (đường /tts, cần Workers AI binding tên AI). Câu đã đọc được lưu trong KV và trong trình duyệt nên lần sau không tốn lượt. Khi chưa đăng nhập hoặc hết lượt, trang tự dùng giọng máy (đã bỏ phần nâng hạ giọng nhân tạo).
- Nghe chép chính tả (#dict): nhiệm vụ mỗi ngày 5 câu, lấy từ bài đọc to đã luyện và bài phát âm; 2 lần kiểm tra mỗi câu, đúng hoàn toàn +3 XP. Đọc mẫu nối từng câu để Chrome không dừng sau câu đầu.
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

## Tài khoản học sinh không có Gmail (tên đăng nhập + mật khẩu)

- Bật một lần: Firebase console → Authentication → Sign-in method → Add new provider → **Email/Password** → bật dòng đầu (Email/Password), để tắt dòng "Email link" → Save.
- Cô tạo tài khoản: đăng nhập bằng tài khoản cô → 🛠️ Quản trị → ô tím "Tạo tài khoản cho bé chưa có Gmail": nhập tên bé, tên đăng nhập, mật khẩu → Tạo tài khoản. Bé được thêm vào lớp ngay. Ghi lại tên đăng nhập và mật khẩu đưa cho bé (trang không lưu mật khẩu).
- Bé đăng nhập: nút "👤 Tên đăng nhập" ở góc dưới. Đăng nhập xong có nút "Đổi mật khẩu".
- Bé quên mật khẩu: Firebase console → Authentication → Users → tìm dòng `tendangnhap@hs.ket-practice.firebaseapp.com` → ⋮ → Delete account. Sau đó vào Quản trị tạo lại **đúng tên đăng nhập cũ** với mật khẩu mới: tiến độ cũ tự chuyển sang tài khoản mới.
- Tên đăng nhập được đổi thành địa chỉ nội bộ `...@hs.ket-practice.firebaseapp.com`, không có hộp thư thật, Firebase không gửi thư nào.
