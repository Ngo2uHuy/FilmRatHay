# FilmRatHay

Website xem phim **chỉ frontend**: Rust + Leptos CSR/WebAssembly, gọi PhimAPI/NguonC trực tiếp. Không cần application server, tài khoản hoặc database.

## Chạy local

Yêu cầu: Rust stable, target `wasm32-unknown-unknown`, Node.js 22+, Trunk 0.22.3.

```powershell
rustup target add wasm32-unknown-unknown
npm ci
npm run dev
```

Mở `http://127.0.0.1:8080`. Script tự dùng `.tools/trunk.exe` nếu có, hoặc `trunk` trong PATH. Máy mới chưa có Trunk có thể cài từ registry chính thức:

```powershell
cargo install trunk --version 0.22.3 --locked
```

## Build và kiểm tra

```powershell
npm run build
npm run preview
cargo fmt --check
cargo clippy --target wasm32-unknown-unknown -- -D warnings
cargo test
node --test tests/subtitles.test.mjs tests/chat.test.mjs tests/player-settings.test.mjs
npx playwright install chromium
npm run test:e2e
```

Preview: `http://127.0.0.1:4173`. Build tạo `dist/` cùng Brotli/gzip và báo cáo bundle; vượt budget core 600 KiB Brotli sẽ báo lỗi. Shaka Player được copy từ package đã pin và chỉ tải khi một nguồn HLS/DASH cần nó.

## Chức năng

- Trang chủ điện ảnh, khám phá/thể loại, tìm kiếm, phân trang, thông tin phim và danh sách tập.
- Search gọi đồng thời PhimAPI + NguonC, không phụ thuộc provider đang chọn. Tách năm cuối truy vấn (ví dụ `proxies 2026` → `proxies`, lọc năm 2026), giữ phân trang và báo nếu một nguồn lỗi. Kết quả giữ nhãn nguồn để chọn bản phát.
- Phim có metadata `Trailer` nhưng chưa có URL phát hiện **Coming soon**, kèm **Xem trailer** nếu API cung cấp link. Không tìm thấy metadata sẽ báo chưa tìm thấy và có nút **Tìm trailer trên YouTube**, không tự tạo thông tin phim.
- SEO cơ bản: meta description động, Open Graph/Twitter Card, canonical, JSON-LD WebSite, robots.txt và sitemap.xml.
- **Xem trailer** mở popup trong trang cho link YouTube/Vimeo hợp lệ, hỗ trợ nút đóng/Escape và gỡ iframe khi đóng. Chỉ tải trailer sau click; host khác có link nguồn dự phòng trong popup.
- Hai provider; PhimAPI có HLS/iframe, NguonC dùng iframe theo dữ liệu đã khảo sát.
- Player trực tiếp: chất lượng/audio/subtitle theo track thực tế, tiếp tục xem, chọn server/tập, mở tệp SRT/VTT từ thiết bị.
- Tốc độ phát 0,5×–2×, nhớ âm lượng/tắt tiếng/tốc độ trên thiết bị. Phím tắt Space/K phát–dừng, J/L tua 10 giây, ←/→ tua 5 giây, M tắt tiếng, F toàn màn hình; bỏ qua khi đang nhập chat/search hoặc điều khiển form.
- Tự chuyển tập sau 5 giây khi kết thúc, có **Hủy chuyển tập**, **Xem ngay tập tiếp** và công tắc lưu vào tùy chỉnh. Dừng đếm khi tab ẩn; rời trang/đổi tập sẽ hủy timer. Áp dụng player trực tiếp, không điều khiển iframe khác origin.
- Nút **Thử lại video** khi nguồn lỗi; phân biệt mất mạng, timeout và lỗi codec. Tải lại cùng nguồn không cần refresh cả trang.
- Đổi tập/server tạo player theo đúng tập, chờ Shaka cũ được dọn xong trước khi gắn nguồn mới. Request/sự kiện của tập cũ không cập nhật player mới; nguồn không sẵn sàng trong 15 giây sẽ báo lỗi hoặc thử embed được nguồn cung cấp.
- HLS có fallback đọc playlist biến thể khi master thiếu `CODECS`; nếu codec thật sự không được browser hỗ trợ sẽ hiện hướng dẫn đổi player/server bằng tiếng Việt.
- Yêu thích và lịch sử trên thiết bị; cache danh mục IndexedDB có TTL và giới hạn số bản ghi.
- Giao diện responsive; hiệu ứng nhẹ, reduced motion, âm thanh/ambient tùy chọn, nhân vật SVG Raty. Cast tải ảnh hồ sơ Wikimedia khi tìm thấy, giữ placeholder khi API không có trang khớp. Raty ẩn ở trang xem để không che chat/player. Nhạc và hiệu ứng âm thanh mặc định tắt; nhạc dừng khi xem phim hoặc ẩn tab.
- Bấm bắt đầu xem sẽ tự thử autoplay; nếu chính sách trình duyệt chặn âm thanh, video chạy im lặng và người xem bật loa bằng controls.
- Bóng đá: Ngoại hạng Anh, V.League 1/2 và Cúp Quốc gia; lịch/kết quả TheSportsDB, nguồn iframe từ PPV, StreamFree, RockyVideo. Chỉ ghép trận khi khớp hai đội và giờ thi đấu.
- Chat công khai cạnh player, không tài khoản, emoji nhỏ. Chat dùng MQTT qua WebSocket, `retain: false`, clean session; khung đầy sẽ bỏ tin cũ nhất, không lưu nội dung vào localStorage/IndexedDB.

## Giới hạn

- API/media/iframe bên ngoài có thể đổi URL, hết hạn, chặn CORS, nhúng hoặc khu vực. Ứng dụng báo lỗi và cho chọn cách phát/nguồn khác; không có proxy để khắc phục nguồn không tương thích.
- Iframe khác origin quản lý player riêng: ứng dụng không đọc được tiến độ, track audio/subtitle hoặc điều khiển giao diện bên trong.
- Vietsub/lồng tiếng là nội dung provider cung cấp. Sub dính hình không bật/tắt được. Tệp phụ đề người dùng chọn được xử lý tại trình duyệt; chưa có dịch máy hoặc tạo audio lồng tiếng.
- Lịch sử/yêu thích nằm trong trình duyệt, không đồng bộ đa thiết bị. Không có đăng nhập/thanh toán.
- MKV/AVI/codec không hỗ trợ không thể tự transcode trong phạm vi frontend. HLS/DASH/MP4/WebM vẫn phụ thuộc codec, browser và nguồn.
- Google yêu cầu JavaScript trong phiên khảo sát, nên chưa có dữ liệu xếp hạng top Google. 20 dịch vụ tham khảo không phải 20 API đã tích hợp.
- Chat mặc định dùng public broker EMQX để thử nghiệm. Mọi người cùng phòng đều đọc/gửi được; không dùng cho thông tin riêng tư. Broker có giới hạn và không có SLA trong dự án; vận hành đông người cần broker phù hợp và kiểm soát spam phía dịch vụ. MQTT.js chỉ tải khi mở trang có chat.
- Lịch thể thao có thể chưa đầy đủ theo gói/quota của nhà cung cấp. Không có nguồn khớp trận sẽ báo chưa có, không tự chuyển sang trận khác. Iframe phụ thuộc giới hạn nhúng/khu vực và có thể có quảng cáo của nguồn.
- Trang trận có giờ thi đấu trong tương lai hiển thị **Trận chưa bắt đầu**, đợi thao tác **Kiểm tra nguồn trước giờ đấu** thay vì tự tải iframe rồi báo lỗi. Có nguồn trong lịch không đồng nghĩa nguồn đã phát trực tiếp.
- F12, menu chuột phải và một số phím tắt DevTools bị chặn ở domain triển khai; guard tự tắt trên `localhost`, `127.0.0.1` và `::1` để dev mở F12 bình thường. Đây không phải cơ chế bảo mật và không thể ngăn DevTools tuyệt đối.
- Iframe giữ sandbox mặc định. Với URL HTTPS host chính xác `streamer.st/embed/`, người xem có thể bấm **Phát trong web** để tạo iframe không sandbox sau cảnh báo quảng cáo/pop-up; luôn có link mở tab riêng. Provider có thể vẫn từ chối hoặc đổi chính sách.

## Deploy tĩnh

### Vercel

Repo có `vercel.json` để deploy **static**, không chạy `scripts/serve.mjs` dưới dạng Function. Script `npm run build:vercel` chuẩn bị Rust stable, target WASM và Trunk 0.22.3 trên Linux; binary Trunk được kiểm tra SHA-256 trước khi chạy.

Trong **Project → Settings → Build and Deployment**:

- **Framework Preset:** `Other`.
- **Root Directory:** thư mục chứa `Cargo.toml`, `package.json`, `vercel.json` (để trống nếu nằm ở gốc repo).
- **Install Command:** `npm ci --include=dev`.
- **Build Command:** `npm run build:vercel`.
- **Output Directory:** `dist`.

Tắt/xóa các override cũ nếu chúng khác cấu hình trên, rồi deploy commit chứa cấu hình này. Không đặt `npm run preview`, `node scripts/serve.mjs` hoặc `npm run dev` làm Build Command/entrypoint. Bản deploy chỉ xuất file tĩnh; deep link phim/bóng đá được rewrite về `index.html`, tài nguyên bị thiếu vẫn trả 404. HTML và module có tên cố định revalidate để tránh giữ code cũ; Vercel phục vụ nén và MIME của static assets.

Nếu gặp `500 FUNCTION_INVOCATION_FAILED`, mở **Logs** của đúng deployment để xem Function nào bị lỗi. Mã lỗi này xác nhận Function thất bại, không cho biết stack trace; repo frontend này không cần Function. Lần build đầu có thể chậm do tải toolchain Rust/Trunk.

### Hosting tĩnh khác

Upload `dist/` lên static hosting HTTPS, cấu hình fallback các URL trang về `index.html`; không fallback tài nguyên bị thiếu về HTML. Bật Brotli/gzip và MIME `application/wasm`; `index.html` nên revalidate, tài nguyên có hash có thể cache lâu. File nén `.br`/`.gz` cần Content-Encoding tương ứng. Đã có preview server minh họa, không cần deploy server Node cho ứng dụng.

Preview đặt `immutable` chỉ cho tên file JS/CSS/WASM có hash; HTML, module tên cố định (`bridge.js`, `assets/player.js`, `ads-config.js`…) dùng `no-cache` để tránh giữ code cũ. `robots.txt`/`sitemap.xml` có MIME text/XML đúng.

Đặt biến môi trường `SITE_URL` (ví dụ `https://ten-mien-cua-ban`) khi build để `sitemap.xml`, `robots.txt` và ảnh chia sẻ dùng URL tuyệt đối. Trên Vercel, nếu không đặt thì build dùng tên miền production do Vercel cấp. CSP được tạo lúc build trong `scripts/trunk.mjs`; các header còn lại nằm trong `vercel.json`, hosting khác cần tự cấu hình tương đương.

Domain triển khai cần được API và nguồn media chấp nhận CORS. Không đặt API secret, cookie dịch vụ hoặc credential trong frontend. Kiểm tra điều kiện tích hợp nội dung trước khi phát hành.

Chi tiết: [PLAN.md](PLAN.md), [khảo sát nguồn](docs/SOURCE_SURVEY.md), [kết quả kiểm chứng](docs/VALIDATION.md).
- Quảng cáo: có sẵn slot AdSense cấu hình trong `public/ads-config.js`, mặc định tắt. Sau khi được Google duyệt, điền `client` dạng `ca-pub-...`, `slots.home-top` và đổi `enabled` thành `true`; không hardcode secret.
- Tối ưu cuộn: poster/backdrop dùng `loading="lazy"` + `decoding="async"`; section dưới viewport dùng `content-visibility:auto`; catalog phân trang 24 mục/request thay vì tải vô hạn; player Shaka/MQTT chỉ tải khi cần; quảng cáo chỉ mount trong vùng gần viewport.
- Mã điều khiển player tách thành module tải khi vào trang xem; ảnh cast chỉ gọi API gần viewport, tối đa 3 request cùng lúc, cache có giới hạn. Ads dùng một observer và không chiếm ô trống khi chưa cấu hình. GUI có hero gọn hơn, nav theo loại phim và search giữ từ khóa từ URL.

Số đo trước/sau và giới hạn: [PERFORMANCE_GUI.md](docs/PERFORMANCE_GUI.md).
