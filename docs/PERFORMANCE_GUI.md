# Tối ưu hiệu năng, GUI và trailer

Ngày 24/12/2026. Kiểm tra với Chromium desktop và mobile emulation; API/media test dùng fixture, không tải trailer thật để kiểm thử.

## Thay đổi

- `assets/player.js` tải khi vào trang xem; trang chủ không tải module này, Shaka hoặc MQTT. Chuẩn bị module player song song lúc đọc detail để giảm chờ nối tiếp.
- API ảnh cast đợi gần viewport, queue tối đa 3 request, timeout 8 giây, cache tối đa 100 tên. Node rời trang không nhận cập nhật ảnh.
- IndexedDB hit được đưa vào memory cache có giới hạn; ảnh và slot quảng cáo giữ kích thước trước khi tải.
- Ads dùng một observer, chỉ xét subtree vừa thêm/xóa. Slot chưa được cấu hình không chiếm ô trắng; script quảng cáo chỉ tải gần viewport.
- HTTP cache immutable dành cho file có hash. HTML và tên module cố định revalidate; không coi tên thư mục snippets là content hash.
- Hero gọn hơn, đưa catalog lên sớm hơn; header nền đặc, nav phản ánh loại phim, từ khóa search theo URL. Giữ reduced motion và không thêm font ngoài/thư viện UI.
- Trailer dùng popup native dialog. Link YouTube/Vimeo hợp lệ được chuyển sang embed chính thức, chỉ tải sau click; đóng/Escape gỡ iframe, trả focus. Có link gốc nếu provider chặn nhúng. Không có proxy hoặc vượt DRM.
- Trận theo lịch chưa bắt đầu không tự tải iframe; vẫn cho kiểm tra nguồn trước giờ đấu. Metadata TheSportsDB của trận `2494168` ghi Aston Villa – Leeds United lúc 19:30 ngày 26/12/2026, trạng thái NS tại lúc khảo sát. Không suy từ lịch rằng video đang khả dụng.

## Đo trước/sau

Số liệu được chốt từ [validation-results.json](validation-results.json); baseline lưu trong [perf-gui-before](perf-gui-before/performance-desktop.json). Cold cache: CPU 4x, 10 Mbps, latency giả lập 150 ms, cùng fixture ảnh/API. Đây là một lần đo mỗi cấu hình, có dao động giữa các lần chạy; không phải field INP hoặc SLA CDN bên ngoài.

| Chỉ số | Trước | Sau |
| --- | --- | --- |
| LCP desktop / mobile | 2200 / 2208 ms | 2080 / 2020 ms |
| CLS desktop / mobile | 0 / 0 | 0 / 0 |
| UI p95 desktop / mobile | 33,8 / 34,3 ms | 34,1 / 34,6 ms |
| Cache p95 desktop / mobile | 1,4 / 0,5 ms | 0,1 / 0,1 ms |
| Bridge Brotli tải ban đầu | 7234 byte | 2850 byte (giảm 60,6%) |
| Core tổng Brotli | 473,5 KiB | 479,8 KiB |

Playwright: **90/90 pass**, Rust unit: **12/12**, JavaScript unit: **5/5**. Kiểm tra cache HTTP xác nhận lần fetch WASM thứ hai có transferSize=0; không suy thành toàn trang không truyền dữ liệu.

Các tính năng GUI/trailer làm core tổng tăng nhẹ; phần JavaScript bridge tải ban đầu giảm nhờ chuyển player sang module theo nhu cầu. Không quảng cáo rằng toàn bộ bundle hoặc mọi lần khởi động đều nhanh hơn theo cùng một tỷ lệ.

## Kiểm chứng

Toàn bộ bộ kiểm thử bao phủ cả phim, đổi tập, chat, search và player trước đó. Kiểm tra mới gồm popup trailer/focus/Escape, nav/search, ads một observer/lazy, queue ảnh cast, HTTP cache thật trong browser, lịch bóng đá tương lai và lỗi tải module player.

Ảnh minh họa dùng dữ liệu/player fixture: [GUI desktop](screenshots/gui-desktop.png), [GUI mobile](screenshots/gui-mobile.png), [trailer desktop](screenshots/trailer-desktop.png), [trailer mobile](screenshots/trailer-mobile.png).

Chưa kiểm tra Safari/Firefox/điện thoại thật. Trình duyệt hoặc nhà cung cấp có thể hạn chế autoplay/nhúng; popup vẫn giữ link nguồn. Lỗi manifest trong iframe là lỗi phía nguồn; parent khác origin không đọc được trạng thái nội bộ để tự xác nhận phát thành công.
