# FilmRatHay — Plan frontend Rust/WASM

Cập nhật 24/12/2026. Đã triển khai bản frontend và kiểm chứng release; xem [báo cáo](docs/VALIDATION.md) cùng giới hạn nguồn bóng đá. Phạm vi: **chỉ frontend**, dùng API bên thứ ba; ưu tiên giao diện đẹp và tốc độ.

## Kiến trúc

```mermaid
flowchart LR
  UI[Leptos CSR / Rust WASM] --> API[PhimAPI / NguonC]
  UI --> Local[(IndexedDB / localStorage)]
  UI --> Player[Native video / Shaka lazy-load]
  Player --> Media[Media provider]
  UI --> Embed[Player nhúng provider]
```

Rust quản lý UI, routing, dữ liệu và state. Bridge JavaScript nhỏ dùng browser/media API, IndexedDB và Web Audio. Build bằng Trunk; upload `dist/` lên static hosting HTTPS có SPA fallback. Không có application backend, proxy, crawler hoặc database server.

## API và nguồn

| Nguồn | Phạm vi | Bằng chứng |
| --- | --- | --- |
| PhimAPI | Nguồn chính; list/detail/search, phim lẻ/bộ, thể loại | HTTP 200, CORS `*`; detail có HLS/embed |
| NguonC | List/search/detail, player nhúng | HTTP 200, CORS `*`; mẫu detail có embed |
| OPhim | Chưa tích hợp | Ba endpoint thử trả 404 |
| 20 website và MotChill người dùng đưa | Tham khảo UI/nguồn ứng viên | Khảo sát HTML riêng, không coi là API đã tích hợp |

Chi tiết: [docs/SOURCE_SURVEY.md](docs/SOURCE_SURVEY.md). Google trả trang yêu cầu JavaScript nên **chưa có thứ hạng top Google**.

Chỉ dùng API HTTPS mà browser truy cập được, không cần secret trong bundle. CORS JSON, CORS media/subtitle và quyền iframe phải kiểm tra riêng. Nguồn không tương thích có thông báo lỗi/đổi nguồn; không tự thêm proxy hoặc vượt cơ chế bảo vệ.

## Màn hình

1. Trang chủ: hero điện ảnh, phim mới, khám phá theo tâm trạng, tiếp tục xem, CTA.
2. Khám phá: phim lẻ/bộ/hoạt hình, thể loại, search khi submit, phân trang và chọn provider.

Search khi submit tìm đồng thời ở tất cả provider đã tích hợp (PhimAPI/NguonC); provider chọn trong settings chỉ áp dụng catalog/thể loại. Tách tên/năm, giữ trang và nhãn nguồn, báo partial failure. Coming soon chỉ dùng khi metadata nguồn xác nhận; link trailer là URL do nguồn cung cấp, từ khóa không có kết quả chỉ dẫn tới trang tìm trailer.
3. Chi tiết: tên Việt/gốc, poster, nội dung, diễn viên, quốc gia, ngôn ngữ, server/tập.
4. Xem: direct player/iframe, chọn server/tập, tập tiếp theo, quality/audio/subtitle theo track thật.

Nâng cấp player: tốc độ 0,5×–2× và âm lượng lưu cục bộ; phím tắt có kiểm tra focus; tự chuyển tập đếm ngược 5 giây có hủy/tắt; retry tại chỗ khi nguồn lỗi. Không thêm request trên trang chủ hoặc thư viện UI; timer/listener được dọn khi đổi tập/rời trang. Iframe vẫn dùng controls và giới hạn của provider.
5. Thư viện: yêu thích, lịch sử/tiếp tục xem lưu trên thiết bị.
6. Tùy chỉnh: provider, hiệu ứng, âm thanh, ambient, Raty, cache và lịch sử.
7. Loading/empty/error/404, focus bàn phím, native modal đóng bằng Escape, responsive từ 360px.

## Player và subtitle

- Native video cho container/codec browser hỗ trợ; Shaka chỉ tải khi HLS/DASH cần nó.
- HLS/DASH/MP4/WebM phụ thuộc codec, thiết bị và nguồn. Không cam kết MKV/AVI phát trực tiếp; frontend không transcode.
- Quality/audio/subtitle lấy từ track thực tế; metadata không được dùng để bịa độ phân giải.
- Nhãn Vietsub/lồng tiếng là nội dung nguồn cung cấp. Sub dính hình không bật/tắt như sub rời.
- Mở SRT/VTT tại browser, giới hạn 2 MiB, không upload; chưa có dịch máy/nhận dạng giọng nói/sinh lồng tiếng.
- Direct player lưu khoảng mỗi 10 giây, pause/pagehide. Iframe khác origin quản lý progress/track riêng.
- URL media/iframe phải HTTPS; metadata render dạng text, không chèn HTML tùy ý.
- Đổi nguồn/cách phát khi lỗi; không tự giải mã hoặc vượt DRM.

## Giao diện và hiệu ứng

- Cinema dark/amber, poster lớn, typography rõ, nhận diện riêng `filmrấthay.`.
- Desktop nhiều cột, mobile ưu tiên poster và thao tác chạm; giữ aspect ratio, không tải font ngoài.
- Chuyển động ngắn bằng opacity/transform; tôn trọng reduced motion, có công tắc tắt.
- Không particles/WebGL/video nền hoặc animation loop trang trí.
- Click sound và ambient **tắt mặc định**, chỉ bật sau tương tác. Ambient hai oscillator nhẹ, không tải nhạc ngoài; dừng khi xem phim hoặc ẩn tab.
- Raty là SVG tĩnh, lời nhắn ngắn, có thể ẩn. Bỏ hiệu ứng nếu kiểm chứng cho thấy ảnh hưởng đáng kể.

## Ngân sách hiệu năng

| Chỉ số | Mục tiêu |
| --- | --- |
| Core HTML/CSS/JS/WASM | ≤ 600 KiB Brotli, không gồm ảnh/video và player tải riêng |
| LCP lab | ≤ 2,5 giây |
| CLS lab | ≤ 0,1 |
| INP | Mục tiêu ≤ 200 ms; cần field data sau deploy, không suy p75 từ local |
| Catalog | 24 mục/request PhimAPI; NguonC theo pagination nguồn |
| Cache | IndexedDB: list 5 phút, detail 2 phút; ≤ 40 bản ghi, ≤ 750.000 ký tự/bản ghi |
| Local library | ≤ 100 yêu thích, ≤ 60 phim trong lịch sử |
| API timeout | 10 giây; không gọi API theo từng phím gõ |
| Danh sách tập | Render theo nhóm 100 hoặc tối đa 100 kết quả lọc |

Lazy-load player/poster, ưu tiên hero, không preload toàn catalog/video. Provider là memo riêng để chỉnh âm thanh không làm tải lại danh mục. File release có Brotli/gzip; build kiểm tra budget.

Player/browser controls tách module tải theo trang xem; metadata ảnh cast theo viewport với queue 3 request, cache 100 tên. Ads chỉ có một IntersectionObserver, không quét lại toàn document khi chat/DOM cập nhật. Tài nguyên có hash cache immutable; HTML/module tên cố định revalidate. Popup trailer dùng native dialog và iframe chính thức, tạo/gỡ theo click/đóng. Đối chiếu số liệu tại [PERFORMANCE_GUI.md](docs/PERFORMANCE_GUI.md).

Đo Chromium cold cache desktop/mobile, thêm CPU 4x, mạng 10 Mbps/150 ms. Ghi rõ fixture/live, không đảm bảo SLA của API/CDN bên ngoài. Rust/WASM vẫn phải đo, không mặc định nhanh hơn JavaScript.

## Kiểm chứng và bàn giao

- Unit test: hai schema, server/tập, URL an toàn, malformed/empty payload, query encoding, pagination, ID provider và progress.
- Subtitle test: Unicode/BOM/CRLF, timestamps và VTT cue settings.
- Browser: home, search/pagination, detail, save/reload, settings/provider, lỗi HTTP, cache, player/đổi tập/embed sandbox, 404/mobile overflow.
- Media test dùng clip H.264/AAC tự tạo, kiểm tra MP4/HLS, lưu/khôi phục tiến độ, upload subtitle cục bộ.
- Kiểm tra nguồn live tách riêng. Fixture pass không chứng minh mọi nguồn ngoài phát được.
- Chạy fmt, Clippy WASM, cargo test, release build/budget, subtitle test, Playwright và kiểm tra ảnh chụp UI.
- Bàn giao source, lockfiles, build tĩnh, README, khảo sát nguồn và báo cáo kiểm chứng; chưa tự deploy/publish.

## Ngoài phạm vi

Đăng nhập, đồng bộ đa thiết bị, thanh toán, torrent/P2P, tải phim offline, transcode phía server và 20 API riêng theo các thương hiệu tham khảo. Các phần này cần yêu cầu mới.

## Bổ sung đã chốt: mili giây, bóng đá, chat

- Đo click → frame UI p95 ≤ 100 ms và đọc/parse cache p95 ≤ 50 ms; ghi riêng độ trễ dịch vụ ngoài, không gọi đây là INP p75 thực địa.
- Mục Bóng đá: Ngoại hạng Anh, V.League 1/2, Cúp Quốc gia, lịch/kết quả, chọn iframe nguồn. API TheSportsDB và các feed PPV/StreamFree/RockyVideo; nguồn lỗi độc lập, không ghép sai trận.
- Chat cạnh player phim/bóng đá: công khai, ai cũng gửi, tên tùy chọn, emoji/icon nhỏ. Số tin giới hạn theo chiều cao khung, đầy thì loại cũ nhất. Không lưu nội dung vào browser storage; MQTT QoS 0/retain=false/clean session.
- Realtime qua public broker là phụ thuộc bên thứ ba; không thêm application backend. Kết nối và MQTT.js lazy-load; chỉ thêm chi phí ở trang xem.
- Nghiệm thu thêm: hai browser context cùng nhận tin, không XSS, không giữ lịch sử sau reload, khung không tràn; EPL/V.League chọn đúng nguồn, một provider lỗi không làm hỏng các provider khác; kiểm tra API/broker thật bằng phòng test ngẫu nhiên.

Chi tiết nguồn và giới hạn: [docs/FOOTBALL_CHAT.md](docs/FOOTBALL_CHAT.md).

Chính sách player bóng đá cuối: iframe giữ sandbox mặc định. URL HTTPS host chính xác `streamer.st`, port 443, path `/embed/` có nút **Phát trong web** sau cảnh báo; chỉ khi người xem bấm mới tạo iframe không sandbox. Nguồn khác luôn sandbox, đổi nguồn sẽ reset iframe. Link mở tab riêng vẫn có; provider có thể từ chối hoặc đổi chính sách.
