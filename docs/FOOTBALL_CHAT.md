# Bóng đá và chat

## Nguồn bóng đá đã khảo sát

Ngày 23/12/2026, request có `Origin` của frontend:

| Dịch vụ | Endpoint | Kết quả |
| --- | --- | --- |
| TheSportsDB | `/api/v1/json/123/eventsnextleague.php?id=4328` | HTTP 200/CORS `*`, lịch Ngoại hạng Anh |
| TheSportsDB | `eventsnextleague.php?id=4803` | HTTP 200/CORS `*`, V.League 1 |
| TheSportsDB | `search_all_leagues.php?c=Vietnam&s=Soccer` | Xác minh ID 4803 V.League 1, 5214 V.League 2, 5200 Cúp Quốc gia |
| TheSportsDB | `lookupevent.php?id=2595192` | HTTP 200/CORS `*`, dữ liệu một trận Việt Nam |
| PPV | `https://api.ppv.st/api/streams` | HTTP 200/CORS `*`, 12 nhóm, nhóm Football có 13 nguồn ở thời điểm khảo sát; có Premier League |
| StreamFree | `https://strmfree.pk/api/v1/streams?category=soccer` | HTTP 200/CORS `*`, hiện rỗng; dùng schema API được công bố |
| RockyVideo | `https://rockyvideo.st/api/events.php?sport=football&limit=100` | HTTP 200/CORS `*`, hiện rỗng |

Tài liệu: [StreamFree API](https://strmfree.pk/api), [RockyVideo API](https://rockyvideo.st/api/). PPV công bố API base trong website; thông báo trong feed đề nghị liên hệ nếu dùng API. Chưa liên hệ nhà cung cấp hoặc xác nhận thỏa thuận phân phối nội dung.

Nguồn ứng viên xuất phát từ trang [Streamed](https://streamed.pk/) thông báo ngừng hoạt động và giới thiệu các website thay thế. Không coi đây là xếp hạng Google. Streamed cũ không được triển khai. ESPN host đầu thử trả 403; Scorebat v1 tự cảnh báo không cập nhật sau 27/04/2026 nên không dùng làm lịch/live hiện tại.

Bằng chứng HTTP ban đầu: [football-api-survey.json](football-api-survey.json), [football-feed-survey.json](football-feed-survey.json). Browser check dùng nguồn thật sẽ được ghi trong [live-check.json](live-check.json).

## Cách ghép và phát

- Lịch và nguồn xem là hai luồng độc lập; một feed lỗi không chặn feed khác.
- Chỉ ghép tự động nếu khớp cả hai đội sau chuẩn hóa tên/dấu và thời điểm cách nhau không quá 6 giờ. Không có nguồn khớp thì hiển thị chưa có; mục Nguồn phát vẫn cho duyệt theo tên do provider cung cấp.
- Phân biệt soccer với American Football; không đưa NFL vào mục bóng đá.
- Không suy giấy phép hoặc khả năng phát từ HTTP 200/CORS. Trận tương lai có thể chưa phát; iframe có thể bị chặn bởi provider hoặc khu vực.
- Mọi iframe giữ sandbox mặc định. URL HTTPS host chính xác `streamer.st`, port 443, đường dẫn `/embed/` có nút **Phát trong web** sau cảnh báo quảng cáo/pop-up; chỉ tải iframe không sandbox sau thao tác chủ động. Nguồn khác giữ sandbox, đổi nguồn sẽ tạo iframe mới. Link mở tab riêng dùng `noopener noreferrer`. Provider có thể từ chối hoặc đổi chính sách; không vượt DRM/auth.

## Chat tạm thời

- Dùng [public EMQX broker](https://www.emqx.com/en/mqtt/public-mqtt5-broker), endpoint chính thức `wss://broker.emqx.io:8084/mqtt`, qua MQTT.js đã pin version.
- Không cần ứng dụng backend của FilmRatHay. Đây vẫn là phụ thuộc dịch vụ realtime bên ngoài, tương tự API nội dung.
- Topic tách theo domain và phim/trận. Không có xác thực danh tính; tên chỉ là nhãn người xem nhập.
- Subscribe hoàn tất rồi mới cho gửi. Tin gửi với QoS 0, `retain: false`, session sạch; không yêu cầu lịch sử từ broker, không lưu nội dung vào storage của ứng dụng.
- Tin mới hiển thị ngay ở phía gửi; khi nhận, chỉ render text, giới hạn 240 ký tự, tên 20 ký tự, payload 4 KiB. Queue tối đa 32 tin; chỉ giữ tin vừa khung, loại cũ nhất khi đầy.
- Emoji dùng font thiết bị, kích thước nhỏ 16 px; không thêm thư viện emoji hoặc tải ảnh sticker.
- Client giới hạn nhịp gửi; đây không phải cơ chế chống spam phía server. Public broker không bảo đảm riêng tư, kiểm duyệt hoặc SLA. Không khẳng định broker không có log vận hành.
- Relay ntfy đã thử nhận WebSocket được nhưng từ chối POST có Origin khác bằng HTTP 403; không dùng workaround để vượt chính sách cross-origin đó. Bản cuối dùng broker MQTT công khai có hỗ trợ browser.

## Hiệu năng

Chat/MQTT và Shaka đều tải khi cần trên trang xem. Trang chủ không mở WebSocket, tải player/MQTT hoặc phát âm thanh. UI giữ DOM chat nhỏ theo viewport; không có lịch sử vô hạn hay polling tin nhắn.

Mục tiêu: click → phản hồi UI p95 ≤ 100 ms; đọc/parse cache p95 ≤ 50 ms. Đây là phép đo UI/cache, tách khỏi độ trễ Internet/API/broker. Lab startup dùng CPU 4x, 10 Mbps/150 ms; kết quả thực đo nằm trong báo cáo kiểm chứng.
