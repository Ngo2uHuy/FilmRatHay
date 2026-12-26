# Kiểm chứng FilmRatHay

Ngày 24/12/2026, bản release Rust/Leptos CSR/WASM. Source và `dist/` đã build đồng nhất; chưa deploy. Preview: `http://127.0.0.1:4173`.

## Kết quả

| Kiểm tra | Kết quả |
| --- | --- |
| `cargo fmt --check` | Pass |
| `cargo clippy --target wasm32-unknown-unknown -- -D warnings` | Pass |
| `cargo test` | 12/12 pass |
| Node unit: subtitle/chat/HLS/player settings | 5/5 pass |
| Playwright Chromium desktop + mobile emulation | 90/90 pass; không skip, không retry/flaky |
| Release + core Brotli budget | 479,8 KiB / 600 KiB, pass |
| SRI preload | 3 hash khớp tài nguyên build |

Browser tests bao phủ catalog/search/filter/phân trang, hai schema API, lỗi nguồn, cache, yêu thích/lịch sử, đổi tập/server, MP4/HLS/DASH/WebM có audio bằng clip tự tạo, SRT/VTT cục bộ, ambient/reduced motion, football matching/feed đến muộn, sandbox, chat hai client/emoji/khung đầy/XSS/reload và viewport 360px. Raty ẩn trên trang xem để không che chat/player.

Đã tái hiện lỗi `Shaka Error 4032` trên HLS thật: master playlist của một nguồn không có `CODECS` dù segment là H.264/AAC. Player hiện tự thử child playlist tương thích; Conan HLS thật phát được 1920×1080 trong Chromium và `currentTime` tăng sau khi play muted.

Khi direct player vẫn lỗi, callback tự chuyển sang iframe embed nếu episode có `link_embed`; regression test desktop/mobile đã pass.

Player đổi tập dùng keyed component theo server/tập/mode, callback tiến độ cố định theo tập. JS chờ `destroy()` cũ hoàn tất rồi gắn nguồn mới và bỏ qua sự kiện thuộc generation cũ. Regression phát HLS fixture liên tục 1 → 2 → 3 → 1; thêm trường hợp tập 2 còn treo manifest thì chọn tập 3, xác nhận tập 3 vẫn phát và không có page error.

Nâng cấp player: tốc độ 0,5×–2×, nhớ âm lượng/tắt tiếng/tốc độ, phím tắt bỏ qua chat/search/form, tự chuyển tập đếm ngược 5 giây có hủy hoặc tắt, retry nguồn lỗi tại chỗ. 14 browser cases mới trên desktop/mobile xác minh khôi phục tốc độ cả MP4/HLS, không nhân đôi phím tắt sau đổi tập, chuyển tập đúng lúc, hủy timer khi rời trang và retry thành công khi fixture nguồn phục hồi. Không kiểm định thao tác bên trong iframe khác origin.

Ảnh giao diện player mới dùng video mẫu tự tạo và phát sự kiện `ended` để minh họa bộ đếm: [desktop](screenshots/player-upgrade-desktop.png), [mobile](screenshots/player-upgrade-mobile.png).

Search gọi hai API song song, tách năm trong `proxies 2026`, giữ phân trang, xử lý từng nguồn lỗi. Coming soon dựa trên metadata `status=trailer`; không có kết quả không bị gán nhãn sắp ra mắt. Khi chưa có URL phát, cả detail/watch hiển thị trạng thái và trailer thay vì player rỗng. [Kiểm tra Proxies 2026 bằng API thật](search-live-check.json) trả hai kết quả Nhân Danh từ PhimAPI/NguonC; bước này không tải video hoặc trailer.

Trailer mở popup native dialog khi bấm **Xem trailer**. Chỉ tạo iframe sau click; đóng/Escape gỡ iframe và trả focus. Test dùng iframe fixture, không tải hoặc phát trailer ngoài thật. Kiểm tra mới còn bao phủ nav/search theo URL, một observer quảng cáo, ảnh cast gần viewport (tối đa 3 request), cache HTTP thực, lịch bóng đá tương lai và lỗi tải module player. [Báo cáo GUI/hiệu năng](PERFORMANCE_GUI.md).

## Hiệu năng đo được

| Chỉ số | Desktop | Mobile emulation | Mục tiêu |
| --- | --- | --- | --- |
| Click → hai animation frames, p95 | 34,1 ms | 34,6 ms | ≤ 100 ms |
| IndexedDB đọc + JSON parse, p95 | 0,1 ms | 0,1 ms | ≤ 50 ms |
| LCP cold cache | 2080 ms | 2020 ms | ≤ 2.500 ms |
| CLS | 0 | 0 | ≤ 0,1 |

UI/cache: 20 mẫu mỗi thiết bị, không throttle CPU. Startup: CPU 4x, 10 Mbps, latency giả lập 150 ms, API/ảnh fixture. Đây là lab, không phải INP p75 thực địa hoặc SLA Internet. Trang chủ không tải module player/Shaka/MQTT, không mở WebSocket và không phát âm thanh. Video khởi phát và request nguồn ngoài không được cam kết ở mức mili giây.

Số liệu và cấu hình đầy đủ: [validation-results.json](validation-results.json). Kết quả nhiều lần chạy có dao động; bảng ghi lần chạy cuối, không suy thành bảo đảm cho mọi thiết bị.

## Nguồn thật

- PhimAPI: 24 card, search/detail Conan; NguonC: 10 card và detail 24 tập được đọc thành công. [Live API check](live-check.json).
- Direct HLS từ API thật đã có frame 1920×1080, thời gian phát tăng sau `play()` muted. Chỉ quan sát ngắn, không kiểm định toàn bộ phim hoặc chất lượng nghe thực tế. [Playback check](source-playback-check.json).
- Lịch EPL/V.League và 13 card nguồn bóng đá đã đọc thành công. Đây là kiểm chứng lịch/feed, không chứng minh mọi trận phát được.
- `streamer.st` có nút **Phát trong web** sau thao tác chủ động; nguồn khác vẫn sandbox. Headless Chromium trước đó nhận thông báo từ chối từ provider, nên link tab riêng vẫn là fallback. Bộ test fixture xác minh iframe không sandbox chỉ được tạo sau click và được reset khi đổi nguồn; provider thật có thể thay đổi chính sách.
- MQTT public broker thật: ba browser context, tin thử phòng ngẫu nhiên tới khoảng 286 ms, client vào sau không nhận lại tin cũ; không có page error. Không nhắn vào phòng người dùng thật. Broker không có cam kết riêng tư/kiểm duyệt/SLA cho dự án.

Trận Aston Villa – Leeds United (2494168) có lịch 19:30 ngày 26/12/2026, trạng thái NS khi khảo sát. Trang hiện thông báo chưa bắt đầu và chỉ kiểm tra nguồn sớm sau click; không xác nhận provider phát được.

## Kiểm tra giao diện

Đã xem ảnh desktop/mobile; sửa title dài tràn CTA ở 360px và nhân vật che nút chat. Cast detail tải ảnh Wikimedia khi có trang khớp; ví dụ Ebenezer tải 10/12 ảnh, 2 tên không có kết quả giữ placeholder. Ảnh chat dùng fixture, ảnh home/nguồn bóng đá dùng dữ liệu thật:

- [Trang chủ desktop](screenshots/home-live.png), [mobile](screenshots/home-mobile.png).
- [Player và chat desktop](screenshots/chat-desktop.png), [mobile](screenshots/chat-mobile.png).
- [Nguồn bóng đá](screenshots/football-player-live.png).

## Giới hạn còn lại

Chưa test Safari/Firefox hoặc điện thoại thật; chưa có field metrics sau deploy. API/CDN/broker và nguồn iframe có thể chậm, đổi schema, chặn vùng hoặc ngừng hoạt động. Không có nguồn khớp trận sẽ báo rõ, không ghép trận khác.

SEO là metadata client-side trong SPA; crawler không thực thi JavaScript có thể chỉ thấy metadata mặc định trong `index.html`. Khi build, đặt `SITE_URL` để `sitemap.xml`, `robots.txt` và ảnh chia sẻ dùng domain HTTPS chính thức (Vercel tự cấp nếu không đặt). Chặn F12 là deterrent phía client trên domain triển khai, không bảo vệ mã nguồn hay URL media; guard tự tắt trên localhost để phục vụ phát triển.

Sub/audio theo track nguồn, không có dịch máy hoặc tạo lồng tiếng. Không transcode codec không được browser hỗ trợ. Google yêu cầu JavaScript trong phiên khảo sát nên chưa xác minh thứ hạng top Google. CORS/HTTP 200 không xác nhận quyền phân phối nội dung; khảo sát 20 website không đồng nghĩa đã tích hợp 20 dịch vụ.
Tối ưu cuộn đã kiểm tra trong browser suite: ảnh poster/backdrop lazy + async decode, section dưới viewport `content-visibility:auto`, catalog 24 mục/request có phân trang, Shaka/MQTT tải theo nhu cầu và ad slot dùng IntersectionObserver với root margin 300px.
