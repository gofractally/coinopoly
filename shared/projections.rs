//! Typed query results shared by the service and client API. Account numbers
//! and monetary amounts keep their exact decimal spelling across the UI boundary.

#[derive(Clone, Default, psio::GraphqlObject, psio::PsszPack, psio::PsszUnpack, psio::ToPsszSchema, psio::JsonText)]
pub struct MiningWindow {
    pub window: u32,
    pub seed: String,
    pub difficulty: u32,
    pub program: String,
    pub token: u32,
    pub app: String,
    pub target: u32,
}

#[derive(Clone, Default, psio::GraphqlObject, psio::PsszPack, psio::PsszUnpack, psio::ToPsszSchema, psio::JsonText)]
pub struct Ranking {
    pub account: String,
    pub user: String,
    pub units: String,
    pub games: u32,
    pub net: String,
}

#[derive(Clone, Default, psio::GraphqlObject, psio::PsszPack, psio::PsszUnpack, psio::ToPsszSchema, psio::JsonText)]
pub struct Rankings {
    pub rows: Vec<Ranking>,
    pub next: String,
    pub me: Option<Ranking>,
}

#[derive(Clone, Default, psio::GraphqlObject, psio::PsszPack, psio::PsszUnpack, psio::ToPsszSchema, psio::JsonText)]
pub struct ProofShare {
    pub index: u32,
    pub hash: String,
    pub window: u32,
    pub nonce: String,
    pub weight: String,
}

#[derive(Clone, Default, psio::GraphqlObject, psio::PsszPack, psio::PsszUnpack, psio::ToPsszSchema, psio::JsonText)]
pub struct Settlement {
    pub shares: Vec<ProofShare>,
    pub winners: Vec<String>,
    pub rounds: Option<u32>,
    pub power: Option<bool>,
    pub eligible: Option<bool>,
    pub started: Option<u32>,
    pub session: String,
    pub token: u32,
    pub ante: String,
    pub accounts: Vec<String>,
    pub keys: Vec<String>,
    pub commitments: Vec<String>,
    pub nonce: String,
    pub status: String,
    pub joined: u32,
    pub responded: u32,
    pub claimed: u32,
    pub deadline: u32,
    pub sequence: u32,
    pub hash: String,
    pub balances: Vec<u32>,
    pub payouts: Vec<String>,
}

#[derive(Clone, Default, psio::GraphqlObject, psio::PsszPack, psio::PsszUnpack, psio::ToPsszSchema, psio::JsonText)]
pub struct Snapshot {
    pub network: String,
    pub sandbox: bool,
    pub now: u32,
    pub room: Option<Settlement>,
}
