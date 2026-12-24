mod api;
mod app;
mod chat;
mod components;
mod football;
mod model;
mod pages;
mod state;

fn main() {
    console_error_panic_hook::set_once();
    if let Some(document) = web_sys::window().and_then(|window| window.document())
        && let Some(boot) = document.get_element_by_id("boot")
    {
        boot.remove();
    }
    leptos::mount::mount_to_body(app::App);
}
