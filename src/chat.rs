use crate::components::Icon;
use leptos::prelude::*;
use wasm_bindgen::prelude::*;

#[wasm_bindgen(module = "/public/bridge.js")]
extern "C" {
    #[wasm_bindgen(catch, js_name = mountChat)]
    async fn mount_chat(id: &str, room: &str) -> Result<(), JsValue>;
    #[wasm_bindgen(js_name = disposeChat)]
    fn dispose_chat(id: &str);
}

#[component]
pub fn ChatBox(room: String) -> impl IntoView {
    let node = NodeRef::<leptos::html::Section>::new();
    let id = format!(
        "chat-{}",
        room.chars()
            .filter(char::is_ascii_alphanumeric)
            .take(45)
            .collect::<String>()
    );
    let cleanup_id = id.clone();
    let effect_id = id.clone();
    on_cleanup(move || dispose_chat(&cleanup_id));
    Effect::new(move |_| {
        if node.get().is_none() {
            return;
        }
        let id = effect_id.clone();
        let room = room.clone();
        leptos::task::spawn_local(async move {
            let _ = mount_chat(&id, &room).await;
        });
    });
    view! {
        <section id=id node_ref=node class="chat-panel" aria-label="Chat cùng người xem">
            <div class="chat-header"><div><span class="chat-live-dot"/><h2>"Phòng bình luận"</h2></div><span class="chat-connection" data-chat-status>"Đang kết nối"</span></div>
            <p class="chat-room-note">"Cùng xem, cùng chia sẻ."<span>"Công khai · Không lưu lịch sử"</span></p>
            <div class="chat-messages" data-chat-messages role="log" aria-label="Tin nhắn mới" aria-live="polite" aria-relevant="additions"><p class="chat-empty" data-chat-empty>"Một lời chào nhỏ, một người bạn mới. 👋"</p></div>
            <div class="chat-identity"><label>"Bạn là"<input data-chat-name aria-label="Tên trong phòng chat" maxlength="20" placeholder="Tên của bạn"/></label><span data-chat-counter>"0/240"</span></div>
            <form class="chat-compose" data-chat-form>
                <button type="button" class="chat-emoji-toggle" data-chat-emoji-toggle aria-label="Chọn emoji" aria-expanded="false">"☺"</button>
                <input data-chat-input aria-label="Nhập tin nhắn" placeholder="Nói gì đó thật vui…" maxlength="240" autocomplete="off"/>
                <button type="submit" class="chat-send" data-chat-send aria-label="Gửi tin nhắn"><Icon name="arrow"/></button>
            </form>
            <div class="chat-emoji-picker" data-chat-picker hidden aria-label="Emoji nhỏ"/>
            <p class="chat-feedback" data-chat-feedback role="status">"Tin cũ tự rời khung khi đầy."</p>
        </section>
    }
}
