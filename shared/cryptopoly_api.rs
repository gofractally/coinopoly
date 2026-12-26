use psibase_client_plugin::interface;
pub const SERVICE: &str = "cryptopoly";
pub const SCHEMA: &[u8] = include_bytes!("../client-plugin/api/schema.bin");
interface! {
    pub trait Api = "cryptopoly" {
        fn login(user: String, service: String, chain: String);
        fn pql(query: Vec<u8>) -> Vec<u8>;
        fn live(query: Vec<u8>) -> psibase_client_plugin::live::Live;
        fn inspect(session:String) -> Vec<String>;
        fn resolve(user: String) -> Vec<String>;
        fn add_contact(user: String, account: String) -> bool;
        fn pick_contact() -> String;
        fn ai_status() -> String;
        fn ai_submit(connection: String, model: String, prompt: String) -> String;
        fn ai_poll(id: String) -> String;
        fn ai_cancel(id: String);
        fn oply() -> Vec<String>;
        fn faucet_oply() -> String;
        fn accept_oply() -> String;
        fn oply_inbox() -> String;
        fn collect_oply() -> String;
        fn send_oply(user: String, amount: String) -> String;
        fn leaderboard(after: String, first: u32) -> String;
        fn token(id: u32) -> Vec<String>;
        fn tokens() -> Vec<Vec<String>>;
        fn read_wallet() -> bool;
        fn work_round(window:u32) -> String;
        fn prove(session:String,index:u32,hash:String,window:u32,nonce:String) -> String;
        fn award(session:String,window:u32) -> String;
        fn enroll(network:String, accounts:Vec<String>, token:u32, ante:u64, keys:Vec<String>, commitments:Vec<String>, nonce:String, rounds:u32) -> String;
        fn attest(session:String, hash:String, balances:Vec<u32>, rolls:Vec<String>, windows:Vec<u32>, nonces:Vec<String>, signatures:Vec<String>) -> String;
        fn join(network:String, accounts:Vec<String>, token:u32, ante:u64, keys:Vec<String>, commitments:Vec<String>, nonce:String) -> String;
        fn submit(session:String, sequence:u32, hash:String, balances:Vec<u32>, closing:bool, signatures:Vec<String>) -> String;
        fn respond(session:String) -> String;
        fn finalize(session:String) -> String;
        fn cancel(session:String) -> String;
        fn claim(session:String) -> String;
    }
}
pub mod live {
    pub struct Root(pub String);
    #[psio::graphql_object(name = "Query")]
    impl Root {
        /// The currently selected Home identity.
        fn user(&self) -> String {
            self.0.clone()
        }
    }
}
