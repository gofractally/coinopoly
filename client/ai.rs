//! AI requests for solo moves, character replies and optional chat moderation.
pub const SERVICE: &str = "ai";

psibase_client_plugin::interface! {
    pub trait Api = "ai" {
        /// Discover shared models without opening a prompt.
        fn status() -> String;
        /// Ask Home to share models when the user requests them.
        fn models() -> String;
        fn submit(request: String) -> String;
        fn poll(id: String) -> String;
        fn cancel(id: String);
    }
}

pub fn provider() -> api::Proxy<psibase_client_plugin::Remote> {
    api::Proxy(psibase_client_plugin::Remote::new(SERVICE).timeout(0))
}
