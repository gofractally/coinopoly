//! Shared wire conventions for the ledger, query service and Home client.
use psibase::{kv_get, sha256, status_key, AccountNumber, DbId, KvHandle, KvMode, StatusRow};

pub const APP: AccountNumber = AccountNumber::new(psibase::account_raw!("cryptopoly"));
pub const PSIDE_FIXTURE: &str = "000000027ef905cd6f42a86d923fb96f89944beca3e6f9d4f1b8019dcded7ecc";
// A different chain needs a reviewed rebuild of both the service and the client.
pub const ALLOWED_NETWORK: &str = PSIDE_FIXTURE;
pub const WINDOW: u32 = 300;
pub const START_CREDITS: u32 = 1000;

pub fn hex(value: &[u8]) -> String {
    value.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn block() -> (String, u32) {
    let native = KvHandle::new(DbId::Native, &[], KvMode::Read);
    let row = kv_get::<StatusRow, _>(&native, &status_key())
        .unwrap()
        .unwrap();
    (hex(&row.chainId), row.current.time.ticks())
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
    hex(&sha256(input.as_bytes()))
}

pub fn memo(session: &str) -> String {
    format!("Cryptopoly {session}")
}

#[psibase::ui_events]
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ui {
    #[bit(0)]
    Changed { session: String },
}

pub mod query {
    pub trait Read {
        fn inspect(&self, session: String) -> String;
    }
    pub struct Query(pub Box<dyn Read>);
    #[psio::graphql_object]
    impl Query {
        /// Public settlement state and block time. An empty ID returns the network only.
        fn inspect(&self, session: String) -> String {
            self.0.inspect(session)
        }
    }
}
