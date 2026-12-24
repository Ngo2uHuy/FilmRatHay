# Media kiểm thử

Video mẫu tự tạo bằng FFmpeg `testsrc2` và tín hiệu sine 440 Hz, không chứa phim thu thập từ nguồn ngoài. MP4 30 giây, H.264/AAC; HLS được cắt 6 giây đầu. Các tệp nhỏ này chỉ dùng cho integration test, không được copy vào `dist/`.

Tạo lại bằng FFmpeg có `libx264`:

```sh
ffmpeg -f lavfi -i testsrc2=size=160x90:rate=8 -f lavfi -i sine=frequency=440:sample_rate=22050 -t 30 -c:v libx264 -preset veryfast -crf 35 -g 16 -pix_fmt yuv420p -c:a aac -b:a 24k -movflags +faststart -y sample.mp4
ffmpeg -i sample.mp4 -t 6 -c copy -f hls -hls_time 2 -hls_playlist_type vod -y stream.m3u8
ffmpeg -i sample.mp4 -t 6 -map 0:v -map 0:a -c copy -f dash -seg_duration 2 -use_timeline 1 -use_template 1 -init_seg_name 'init-$RepresentationID$.m4s' -media_seg_name 'chunk-$RepresentationID$-$Number%05d$.m4s' -y manifest.mpd
ffmpeg -i sample.mp4 -t 2 -c:v libvpx -b:v 80k -c:a libopus -b:a 16k -y sample.webm
```
