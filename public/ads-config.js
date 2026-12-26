// Điền thông tin nhà cung cấp sau khi tài khoản quảng cáo được duyệt.
// CSP trong scripts/trunk.mjs mới chỉ cho phép pagead2.googlesyndication.com; khi bật quảng cáo thật
// cần thử lại và bổ sung các host mà Google yêu cầu.
// enabled=false giữ website không tải script quảng cáo bên thứ ba trong lúc phát triển.
window.FilmRatHayAds = { enabled: false, client: '', slots: { 'home-top': '' } };
