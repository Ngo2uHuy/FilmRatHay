# Khảo sát nguồn cho FilmRatHay

Ngày kiểm tra: 23/12/2026. Phạm vi cuối cùng: **frontend Rust/WASM gọi API trực tiếp**.

## API dùng cho ứng dụng

Các request khảo sát gửi `Origin: http://localhost:8080`. Kết quả header không thay cho kiểm tra player trong trình duyệt.

| Provider | Kết quả | Khả năng đã quan sát |
| --- | --- | --- |
| [PhimAPI](https://phimapi.com/danh-sach/phim-moi-cap-nhat?page=1) | List và một detail HTTP 200, `Access-Control-Allow-Origin: *` | Danh mục, phim lẻ/bộ, thể loại, tìm kiếm, pagination; detail có `episodes[].server_data[].link_m3u8` và `link_embed` |
| [NguonC](https://phim.nguonc.com/api/films/phim-moi-cap-nhat?page=1) | List, search và một detail HTTP 200, CORS `*` | List/search/pagination; detail mẫu có `movie.episodes[].items[].embed`. Chưa thấy URL HLS hoặc subtitle rời trong mẫu |
| [OPhim](https://ophim1.com/) | Ba endpoint thử trả 404 | Không tích hợp; lỗi endpoint không chứng minh toàn bộ dịch vụ ngừng hoạt động |

Endpoint PhimAPI đã kiểm tra thêm: `/v1/api/danh-sach/phim-le`, `/v1/api/danh-sach/phim-bo`, `/v1/api/the-loai/hanh-dong`, `/v1/api/tim-kiem?keyword=conan`. Cả bốn trả HTTP 200 và CORS `*`. Endpoint NguonC search: `/api/films/search?keyword=conan`, HTTP 200/CORS `*`.

OPhim đã thử: `/danh-sach/phim-moi-cap-nhat`, `/v1/api/home`, `/v1/api/danh-sach/phim-moi-cap-nhat` trên `ophim1.com`.

Bằng chứng JSON: [api-survey.json](api-survey.json), [ophim-survey.json](ophim-survey.json). URL detail mẫu nằm trong báo cáo, không dùng làm dữ liệu hardcode của ứng dụng.

## Thử tìm website trên Google

- Đã thử `web xem phim vietsub` và `top website xem phim online vietsub`, gồm chế độ HTML cơ bản.
- Google trả HTTP 200 nhưng nội dung là trang yêu cầu JavaScript (`enablejs`), không phải danh sách kết quả.
- Bing trả kết quả lệch chủ đề, DuckDuckGo trả challenge; không dùng chúng làm bằng chứng.
- **Chưa thu được thứ hạng top Google hoặc danh sách domain mới từ Google.** Danh sách dưới đây xuất phát từ yêu cầu người dùng và được kiểm tra URL trực tiếp.

## Các website tham khảo ban đầu

Khảo sát này thực hiện trước khi chốt frontend-only. Đọc được HTML không chứng minh có API, cho phép iframe hoặc phát được video.

| Website | HTTP và quan sát công khai |
| --- | --- |
| Netflix | Timeout 15 giây; chưa kết luận tình trạng dịch vụ |
| VieON | 200, có title trang |
| FPT Play | 200, có title trang |
| Galaxy Play | 200, có title trang |
| TV360 | 200, không có title trong mẫu HTML |
| YouTube | 200, có title trang |
| iQIYI | 200, title đề cập subtitle/dubbing |
| WeTV | 200, chuyển tới `/en?__cv=2` |
| Viki | 200, có title trang |
| Disney+ | 200 nhưng chuyển tới `/welcome/unavailable`, thông báo giới hạn khu vực |
| HBO Max | 200, có title trang |
| Prime Video | 200 nhưng chuyển tới `/servicerestricted` |
| Apple TV | 200, có title trang |
| VTV Go | 200, có title trang |
| MyTV | 200, có title trang |
| SCTV | 200, trang giới thiệu nhà cung cấp, chưa xác minh API phát phim |
| Pluto TV | 200, chuyển tới `/intl/`, không có title trong mẫu |
| Tubi | 200 nhưng chuyển tới `gdpr.tubi.tv`, thông báo hạn chế khu vực |
| Plex | 200, chuyển tới `watch.plex.tv` |
| Kanopy | 200, không có title trong mẫu HTML |
| MotChill, link người dùng gửi | 200, đọc được metadata phim |

[Trang Conan mẫu](https://motchillxu.cc/phim/tham-tu-lung-danh-conan-13-truy-lung-to-chuc-ao-den) công bố tên Việt/Anh, năm 2009, 111 phút, 1 tập và nhãn Vietsub + Lồng tiếng. Đây là metadata của trang; chưa kiểm tra audio/subtitle/video thực tế. Website này chưa được triển khai thành API adapter.

Chi tiết trạng thái và redirect: [source-survey.json](source-survey.json), tổng 21 URL, 20 HTTP 200 và 1 timeout. Không có video nào được tải trong bước khảo sát HTTP này.

## Điều kiện để thêm provider

1. API HTTPS có CORS cho origin triển khai, không cần secret đưa vào bundle.
2. Schema có phim/tập và URL trực tiếp hoặc embed; không suy URL phát từ URL trang phim.
3. Xác minh manifest/segment/subtitle CORS riêng, hoặc iframe cho phép nhúng.
4. Khi API đổi/hỏng, hiển thị lỗi và cho đổi provider. Không thêm proxy/backend vào phạm vi này.
5. Kiểm tra điều kiện sử dụng/tích hợp của provider trước khi phát hành công khai; CORS không phải giấy phép nội dung.
