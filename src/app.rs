use crate::{components::*, football, pages, state::AppState};
use leptos::prelude::*;
use leptos_router::{
    components::{Route, Router, Routes},
    path,
};

#[component]
pub fn App() -> impl IntoView {
    let app = AppState::load();
    crate::state::install_client_guard();
    provide_context(app);
    app.persist();
    view! {
        <Router>
            <Header/>
            <main id="main" tabindex="-1">
                <Routes fallback=|| view! { <pages::NotFound/> }>
                    <Route path=path!("/") view=pages::Home/>
                    <Route path=path!("/explore") view=pages::Explore/>
                    <Route path=path!("/search") view=pages::Explore/>
                    <Route path=path!("/movie/:provider/:slug") view=pages::Detail/>
                    <Route path=path!("/watch/:provider/:slug") view=pages::Watch/>
                    <Route path=path!("/library") view=pages::LibraryPage/>
                    <Route path=path!("/settings") view=pages::SettingsPage/>
                    <Route path=path!("/football") view=football::Football/>
                    <Route path=path!("/football/watch/:id") view=football::FootballWatch/>
                    <Route path=path!("/football/live/:provider/:id") view=football::FootballLive/>
                </Routes>
            </main>
            <Footer/>
            <SettingsDialog/>
            <Mascot/>
            <Show when=move || !app.toast.get().is_empty()><div class="toast" role="status" aria-live="polite"><Icon name="check"/>{move || app.toast.get()}</div></Show>
        </Router>
    }
}
