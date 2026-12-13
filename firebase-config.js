/* Cấu hình Firebase của trang (không phải bí mật, Firebase cho phép để công khai). */
window.APP_FIREBASE = {
  apiKey: "AIzaSyCrPVGIxuHdJVOZXJB5C3Q5S0U6lIoyDWQ",
  authDomain: "ket-practice.firebaseapp.com",
  projectId: "ket-practice",
  storageBucket: "ket-practice.firebasestorage.app",
  messagingSenderId: "713552310410",
  appId: "1:713552310410:web:89f8b834909c08fac27d73"
};
/* Quyền quản trị KHÔNG ghi email ở đây (kho công khai).
   Người quản trị là tài khoản có tài liệu admins/<uid> trong Firestore. */
/* Địa chỉ người trung gian AI trên Cloudflare (ví dụ https://ket-ai.tentaikhoan.workers.dev). Để trống thì tắt AI. */
window.APP_AI_URL = "https://ket-ai.lananhtinhtan.workers.dev";
