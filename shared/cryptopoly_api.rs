use psibase_client_plugin::interface;
pub const SERVICE: &str = "cryptopoly";
pub const SCHEMA: &[u8] = include_bytes!("../client-plugin/api/schema.bin");

/// The Files content ID and the Vault-sealed bytes read at that ID.
/// Both fields use the standard hexadecimal byte encoding in the view.
#[derive(Clone, psio::PsszPack, psio::PsszUnpack, psio::ToPsszSchema, psio::JsonText)]
pub struct SettingsFile {
    pub id: [u8; 36],
    pub bytes: Vec<u8>,
}

interface! {
    pub trait Api = "cryptopoly" {
        fn login(user: String, service: String, chain: String);
        fn pql(query: Vec<u8>) -> Vec<u8>;
        fn live(query: Vec<u8>) -> psibase_client_plugin::live::Live;
        /// Read public games and the selected account's funded seats. Reads never post presence.
        fn lobby() -> String;
        /// Read one funded listing, including closed listings missing from the public feed.
        fn stake(id: String) -> String;
        /// Approve exactly one Wallet deposit and reserve one seat atomically.
        fn stake_seat(id: String, seats: u8, token: u32, ante: u64, create: bool) -> String;
        /// Confirm the full game roster and keys against an already paid seat.
        fn activate(id:String, network:String, accounts:Vec<String>, token:u32, ante:u64, keys:Vec<String>, commitments:Vec<String>, nonce:String) -> String;
        /// Return this account's refundable deposit.
        fn refund_seat(id: String) -> String;
        /// Publish one line as the signed-in account.
        fn post_lobby(text: String) -> String;
        /// List a practice game for up to one hour, or withdraw with ("", 0).
        fn list_game(code: String, seats: u8) -> String;
        /// Optional advice for a local practice opponent. No escrow privilege.
        fn ai_status() -> String;
        /// Send a local-only solo game prompt through the selected model grant.
        fn ai_submit(connection: String, model: String, prompt: String) -> String;
        fn ai_models() -> String;
        fn ai_move(provider:String, model:String, connection:String, actor:u8, board:String) -> String;
        /// Reply to one explicitly shared chat message under a separate approval.
        fn ai_banter(provider:String, model:String, connection:String, actor:u8, nickname:String, position:u8, text:String) -> String;
        /// Check one line of chat with the shared model under a separate permission.
        fn ai_review(provider:String, model:String, connection:String, text:String, policy:String) -> String;
        fn ai_poll(id:String) -> String;
        fn ai_cancel(id:String);
        fn inspect(session:String) -> Vec<String>;
        fn resolve(user: String) -> Vec<String>;
        fn add_contact(user: String, account: String) -> bool;
        fn pick_contact() -> String;
        /// Does this account already allow Coinopoly to write its Files folder?
        fn settings_allowed(user: String) -> bool;
        /// Ask Files for up to 128 KiB when this account enables sync.
        fn settings_request(user: String) -> bool;
        /// Read the sealed chat settings and their content ID from one snapshot.
        fn settings_read(user: String) -> Option<SettingsFile>;
        /// Write only if the ID is unchanged (none to create). False means reread and reconcile.
        fn settings_write(user: String, bytes: Vec<u8>, was: Option<[u8; 36]>) -> bool;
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
        /// Open a dispute at the initial balances before any claim exists.
        fn respond(session:String) -> String;
        /// Confirm the exact disputed claim reviewed by this player.
        fn confirm(session:String, sequence:u32, hash:String) -> String;
        fn finalize(session:String) -> String;
        fn cancel(session:String) -> String;
        fn claim(session:String) -> String;
    }
}
pub mod live {
    #[allow(non_snake_case)]
    #[derive(Clone, Default, psio::GraphqlObject, psio::JsonText)]
    pub struct Game {
        pub host: String,
        pub code: String,
        pub seats: u32,
        pub expiresIn: u32,
    }
    #[derive(Clone, Default, psio::GraphqlObject, psio::JsonText)]
    pub struct Message {
        pub from: String,
        pub text: String,
        pub id: String,
    }
    #[derive(Clone, Default, psio::GraphqlObject, psio::JsonText)]
    pub struct Stake {
        pub id: String,
        pub seats: u32,
        pub token: u32,
        pub ante: String,
        pub accounts: Vec<String>,
        pub remaining: u32,
        pub status: String,
        pub session: String,
        pub confirmed: u32,
        pub claimed: u32,
    }
    #[allow(non_snake_case)]
    #[derive(Clone, Default, psio::GraphqlObject, psio::JsonText)]
    pub struct Lobby {
        pub games: Vec<Game>,
        pub messages: Vec<Message>,
        pub stakes: Vec<Stake>,
        pub myStakes: Vec<Stake>,
    }
    pub struct Root(pub String, pub Lobby);
    #[psio::graphql_object(name = "Query")]
    impl Root {
        /// The currently selected Home identity.
        fn user(&self) -> String {
            self.0.clone()
        }
        /// Practice games, recent public messages, open stakes and the user's own deposits.
        fn lobby(&self) -> Lobby {
            self.1.clone()
        }
    }
}
