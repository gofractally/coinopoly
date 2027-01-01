//! Shared wire conventions for the ledger, query service and Home client.
use psibase::{kv_get, sha256, status_key, AccountNumber, DbId, KvHandle, KvMode, StatusRow};

pub const APP: AccountNumber = AccountNumber::new(psibase::account_raw!("oply"));

// Both the plugin and the service rebuild the signed PSSZ bytes from the
// exact same fields. An account can disclose one line after a table ends.
pub const TABLE_CONTEXT: &[u8] = b"oply.table-chat.v2";
pub const TABLE_TAG: [u8; 4] = *b"VK02";
pub type TableLine = ([u8; 4], [u8; 32], u8, u64, [u8; 16], String, Vec<u8>);

pub fn table_payload(line: &TableLine) -> Option<Vec<u8>> {
    let (tag, session, seat, author, nonce, text, _) = line;
    if *tag != TABLE_TAG || *session == [0; 32] || *seat >= 4 || *author == 0
        || *nonce == [0; 16] || text.is_empty() || text.trim() != text
        || text.len() > 1080 || text.encode_utf16().count() > 360
        || text.chars().any(|c| c.is_control() || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
    {
        return None;
    }
    Some(psio::to_pssz(&(*tag, *session, *seat, *author, *nonce, text.clone())))
}

pub fn table_receipt(proof: &[u8]) -> Option<(TableLine, Vec<u8>)> {
    if proof.len() > 2048 {
        return None;
    }
    let line: TableLine = psio::from_pssz(proof).ok()?;
    if line.6.len() != 68 || psio::to_pssz(&line).as_slice() != proof {
        return None;
    }
    let body = table_payload(&line)?;
    Some((line, body))
}

// Neither synthetic tickets nor native mining are enabled in a normal install.
// Disposable tests can opt into synthetic tickets independently of chain identity.
pub const TEST_NETWORK: bool = false;
// Native mining also requires an exact match with the reviewed PowerPlay binary.
pub const NATIVE_POWER: bool = false;
pub const PWP: AccountNumber = AccountNumber::new(psibase::account_raw!("pwp"));
pub const PWP_CODE: &str = "480f0e8a013f5825ebe1c4d182471cd13e7a4aeca243db271d1a71fe63777d4a";
pub const GAME_BITS: u8 = 13;
pub type WorkRound = (u32, [u8; 32], u8, [u8; 32], u32);

pub fn native_installed() -> bool {
    if !NATIVE_POWER || TEST_NETWORK {
        return false;
    }
    let db = KvHandle::new(DbId::Native, &[], KvMode::Read);
    kv_get::<psibase::CodeRow, _>(&db, &psibase::code_key(PWP))
        .unwrap()
        .is_some_and(|code| hex(&code.codeHash.0) == PWP_CODE)
}

pub fn active_round(window: u32) -> Option<WorkRound> {
    if !native_installed() {
        return None;
    }
    let (method, bytes) = if window == 0 {
        ("workRound", psio::to_pssz(&()))
    } else {
        ("workAt", psio::to_pssz(&(window,)))
    };
    let bytes = psibase::native::call(
        psibase::get_service(),
        PWP,
        psibase::MethodNumber::from(method),
        &bytes,
        0,
    )
    .ok()?;
    let (number, seed, difficulty, program, token) =
        psio::from_pssz::<Option<WorkRound>>(&bytes).ok()??;
    if token != 1 || !(4..=64).contains(&difficulty) || (window != 0 && number != window) {
        return None;
    }
    Some((number, seed, difficulty, program, token))
}

pub const OPLY_UNITS: u64 = 100_000;
pub const WORK_BATCH: usize = 8;
pub const OPLY_INBOX: u8 = 16;
pub const OPLY_LABEL: &str = "oply";
pub const EX: AccountNumber = AccountNumber::new(psibase::account_raw!("ex"));

pub const WINDOW: u32 = 300;
pub const START_CREDITS: u32 = 1000;
pub const LOBBY_SECONDS: u32 = 60 * 60;
pub const LOBBY_CAPACITY: usize = 64;
pub const LOBBY_POST_BYTES: usize = 240;
pub const MAX_PENDING_SEATS: usize = 8;
pub const SEAT_WINDOW: u32 = 60 * 60;

/// Only the authenticated host and a short rendezvous code are public.
/// Home exchanges the actual invitation privately after a seat request.
#[derive(Clone, Default, psio::GraphqlObject)]
pub struct OpenGame {
    pub host: u64,
    pub code: String,
    pub seats: u32,
    pub remaining: u32,
}

#[derive(Clone, Default, psio::GraphqlObject)]
pub struct Stake {
    pub id: String,
    pub seats: u32,
    pub token: u32,
    pub ante: u64,
    pub accounts: Vec<u64>,
    pub remaining: u32,
    pub status: String,
    pub session: String,
    pub confirmed: u32,
    pub claimed: u32,
}

#[derive(Clone, Default, psio::GraphqlObject)]
pub struct Lobby {
    pub games: Vec<OpenGame>,
    pub stakes: Vec<Stake>,
}

pub fn hex(value: &[u8]) -> String {
    value.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn block() -> (String, u32) {
    let native = KvHandle::new(DbId::Native, &[], KvMode::Read);
    // This row belongs to the node. Project only the two fields we consume:
    // chainId and current.time. Decoding the entire consensus record ties a
    // game to unrelated changes in validator, claim and header formats.
    let bytes = psibase::native::kv_get_bytes(&native, &psio::to_key(&status_key()))
        .expect("Chain status is missing");
    let status = psio::PsszView::<StatusRow>::trusted(&bytes);
    let chain = status.field::<0>();
    let time = status.field::<1>().field::<2>();
    (hex(chain.bytes()), u32::from_le_bytes(time.bytes().try_into().unwrap()))
}

pub fn session_id(
    network: &str,
    accounts: &[String],
    token: u32,
    ante: u64,
    keys: &[String],
    commitments: &[String],
    nonce: &str,
) -> String {
    let input = format!(
        "cryptopoly/session/v1|{}|{}|{}|{}|{}|{}|{}",
        network,
        accounts.join(","),
        token,
        ante,
        keys.join(","),
        commitments.join(","),
        nonce
    );
    hex(&sha256(input.as_bytes()).0)
}

pub fn memo(session: &str) -> String {
    format!("Coinopoly {session}")
}

pub fn seat_memo(id: &str) -> String {
    format!("Coinopoly seat {id}")
}

#[psibase::ui_events]
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ui {
    #[bit(0)]
    Changed { session: String },
    #[bit(1)]
    LobbyChanged { time: u32 },
}

pub mod projections;

pub mod query {
    use crate::projections::{MiningWindow, Rankings, Snapshot};
    use crate::{Lobby, Stake};
    pub trait Read {
        fn lobby(&self) -> Lobby;
        fn stake(&self, id: String) -> Option<Stake>;
        fn my_stakes(&self, account: String) -> Vec<Stake>;
        fn work(&self, window: u32) -> Option<MiningWindow>;
        fn leaderboard(&self, account: String, after: String, first: u32) -> Rankings;
        fn allocation(&self, session: String, account: String) -> Vec<String>;
        fn inspect(&self, session: String) -> Snapshot;
    }
    pub struct Query(pub Box<dyn Read>);
    #[psio::graphql_object]
    impl Query {
        /// Open practice tables and current paid tables.
        fn lobby(&self) -> Lobby {
            self.0.lobby()
        }
        /// Look up a public deposit receipt, even after it leaves discovery.
        fn stake(&self, id: String) -> Option<Stake> {
            self.0.stake(id)
        }
        /// Pending deposits and active game handles for a decimal account number.
        #[allow(non_snake_case)]
        fn myStakes(&self, account: String) -> Vec<Stake> {
            self.0.my_stakes(account)
        }
        /// Current or specified active PoWer Play round on an opted-in network.
        fn work(&self, window: u32) -> Option<MiningWindow> {
            self.0.work(window)
        }
        /// Cumulative net OPLY from fully attested games, highest first.
        /// Includes zero and negative scores. Pass the previous page's next cursor.
        fn leaderboard(&self, account: String, after: String, first: u32) -> Rankings {
            self.0.leaderboard(account, after, first)
        }
        /// Settled token ID and payout in minimum units for the given participant.
        fn allocation(&self, session: String, account: String) -> Vec<String> {
            self.0.allocation(session, account)
        }
        /// Public settlement state and block time. A disputed room exposes
        /// its sequence, hash, balances, deadline and current confirmation
        /// bitmap (responded). An empty ID returns the network only.
        fn inspect(&self, session: String) -> Snapshot {
            self.0.inspect(session)
        }
    }
}
