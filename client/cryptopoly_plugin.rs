//! The browser sends a session roster and signed checkpoints, never secret keys.
//! Only the active Home user may approve the one-time Wallet transfer.
use cryptopoly_client_api::{self as api, ApiHandler};
use cryptopoly_core::{
    memo, session_id, ALLOWED_NETWORK, OPLY_INBOX, OPLY_LABEL, OPLY_UNITS, EX, NATIVE_POWER,
    PSIDE_FIXTURE, WORK_BATCH,
};
use psibase_client_plugin::{self as pcp, envelope, host, kind, live::Live, Error, Remote, Result};
use psio::to_pssz;
use tokens_client_api as wallet;

// The pinned PsiDE client profile ships the Wallet bindings but has no
// Contacts crate. Keep the two public method signatures identical to
// Contacts/client-plugin/api, using the same typed PSSZ proxy generator.
mod contacts {
    psibase_client_plugin::interface! {
        pub trait Api = "contacts" {
            fn pick() -> String;
            fn suggest(account: String, nickname: String, back: String) -> bool;
        }
    }
    pub fn book() -> api::Proxy<psibase_client_plugin::Remote> {
        api::Proxy(psibase_client_plugin::Remote::new("contacts").timeout(0))
    }
}

// The shared @ai provider owns model connections and per-app permissions.
// Typed subset of Ai/client-plugin/api, compatible with the pinned SDK.
mod local_ai {
    psibase_client_plugin::interface! {
        pub trait Api = "ai" {
            fn status() -> String;
            fn submit(request: String) -> String;
            fn poll(id: String) -> String;
            fn cancel(id: String);
        }
    }
    pub fn provider() -> api::Proxy<psibase_client_plugin::Remote> {
        api::Proxy(psibase_client_plugin::Remote::new("ai").timeout(0))
    }

    fn quote(s: &str) -> String {
        let mut text = String::from("\"");
        for ch in s.chars() {
            match ch {
                '"' => text.push_str("\\\""),
                '\\' => text.push_str("\\\\"),
                '\0'..='\u{1f}' => text.push_str(&format!("\\u{:04x}", ch as u32)),
                _ => text.push(ch),
            }
        }
        text.push('"');
        text
    }

    // The page cannot supply another provider, URLs, tools or credentials.
    pub fn request(connection: &str, model: &str, prompt: &str) -> String {
        format!(
            r#"{{"provider":"local","connection":{},"format":"chat","purpose":"Reply to solo chat, negotiate offers and choose optional solo moves using public game data","input":{{"model":{},"messages":[{{"role":"user","content":{}}}],"max_tokens":512}}}}"#,
            quote(connection), quote(model), quote(prompt)
        )
    }
}

psio_pql_macros::pql_query! {
    mod snapshot,
    schema = "api/node.bin",
    query = "query($session:String!){inspect(session:$session)}",
}

psio_pql_macros::pql_query! {
    mod round, schema = "api/node.bin",
    query = "query($window:Int!){work(window:$window)}",
}
psio_pql_macros::pql_query! {
    mod ranked, schema = "api/node.bin",
    query = "query($account:String!,$after:String!,$first:Int!){leaderboard(account:$account,after:$after,first:$first)}",
}
psio_pql_macros::pql_query! {
    mod payout, schema = "api/node.bin",
    query = "query($session:String!,$account:String!){allocation(session:$session,account:$account)}",
}
macro_rules! query {
    ($module:ident, $vars:expr) => {{
        let body = $vars.request().map_err(Error::new)?;
        let bytes = host::query_as(host::PQL, body).await?;
        match $module::read(&bytes).map_err(|_| Error::new("Unreadable table answer"))? {
            $module::Answer::Data { errors, .. } if !errors.is_empty() => {
                return Err(Error::new(errors[0].message.clone()))
            }
            $module::Answer::Data {
                data: Some(data), ..
            } => data,
            $module::Answer::Refused(why) => return Err(Error::new(why)),
            _ => return Err(Error::new("App and query definitions differ")),
        }
    }};
}

fn own() -> Result<()> {
    if host::service() != api::SERVICE
        || host::origin() != api::SERVICE
        || !envelope::is_view(&host::sender())
    {
        return Err(Error::new("Only Coinopoly's own view may request this"));
    }
    Ok(())
}
fn signed() -> Result<String> {
    own()?;
    if !host::chain().eq_ignore_ascii_case(ALLOWED_NETWORK) {
        return Err(Error::new(
            "The selected Home network does not match this build",
        ));
    }
    let user = host::user();
    if user.is_empty() {
        return Err(Error::of(kind::NOT_SIGNED_IN, "Choose a Home account"));
    }
    Ok(user)
}
fn number(user: &str) -> Result<String> {
    Ok(psibase::AccountNumber::from_exact(user)
        .map_err(|_| Error::new("Invalid identity"))?
        .value
        .to_string())
}
async fn registered(user: &str) -> Result<String> {
    host::account_of(user)
        .await?
        .filter(|n| n.value != 0)
        .map(|n| n.value.to_string())
        .ok_or_else(|| Error::new("No registered account has that spelling"))
}
fn unchanged(user: &str) -> Result<()> {
    if signed()? != user {
        return Err(Error::new("Account changed"));
    }
    Ok(())
}
// Plugin-specific failures retain their "kind: message" string even when
// Error::kind only classifies the shared host errors.
fn no_grant(error: &Error) -> bool {
    error.message().split_once(": ").map(|p| p.0) == Some(wallet::read::NOT_GRANTED)
}
// The token service remains authoritative at payment and claim. Only
// expose the selected asset's public metadata and optional own balance.
fn token_row(t: wallet::TokenInfo, balance: String) -> Vec<String> {
    let reason = if is_oply(&t) {
        ""
    } else if t.cancelled != 0 || t.proxies != 0 {
        "Cancelled or proxied token"
    } else if t.id == 1 {
        if t.issuer != "psi" || t.name != "psi" || t.precision != 4 {
            "Expected native PSI"
        } else {
            ""
        }
    } else if !t.unrecallable || !t.unfreezable || !t.uncancellable || t.may_proxy != 0 {
        "Use an irrevocable token with no issuer overrides"
    } else {
        ""
    };
    vec![
        t.id.to_string(),
        t.name,
        t.label,
        t.issuer,
        t.precision.to_string(),
        reason.into(),
        balance,
    ]
}

async fn act(method: &str, bytes: Vec<u8>) -> Result<String> {
    signed()?;
    let mut tx = host::transaction();
    tx.add(method, bytes);
    Ok(tx.submit().await?.id)
}

fn is_oply(t: &wallet::TokenInfo) -> bool {
    t.id > 1
        && t.name == "oply"
        && t.label == OPLY_LABEL
        && t.issuer == api::SERVICE
        && t.precision == 2
        && t.cancelled == 0
        && t.proxies == 1
        && t.may_proxy == 1
        && t.issuer_sees_all
        && !t.unrecallable
        && !t.unfreezable
        && !t.uncancellable
        && !t.keeps_history
}

async fn lookup_oply() -> Result<Option<u32>> {
    let wallet = wallet::api::Proxy(Remote::new(wallet::SERVICE));
    match wallet.find_token(OPLY_LABEL.into()).await? {
        None => Ok(None),
        Some(t) if is_oply(&t) => Ok(Some(t.id)),
        _ => Err(Error::new("Unexpected OPLY policy")),
    }
}
async fn oply_id() -> Result<u32> {
    lookup_oply()
        .await?
        .ok_or_else(|| Error::new("Open OPLY in Wallet first"))
}
fn inbox(user: &str) -> wallet::Address {
    wallet::Address::held(api::SERVICE, user, OPLY_INBOX)
}

// One Wallet action per request. Incoming funds can only go to the
// beneficiary's own Wallet. A payout precedes the withdrawal in
// the very same transaction, so a decline or a failure changes nothing.
async fn oply_payment(
    me: &str,
    token: u32,
    amount: String,
    recipient: Option<String>,
    note: String,
    before: Option<(&str, Vec<u8>)>,
) -> Result<String> {
    let (from, to) = if let Some(user) = recipient {
        (wallet::Address::own(me), inbox(&user))
    } else {
        (inbox(me), wallet::Address::own(me))
    };
    unchanged(me)?;
    let wallet = wallet::api::Proxy(Remote::new(wallet::SERVICE).timeout(0));
    let tx = host::open_transaction().await?;
    let ready = async {
        if let Some((method, data)) = before {
            tx.add(method, data).await?;
        }
        if !wallet
            .request_payment(tx.handle(), token, amount, from, to, note, None, "/".into())
            .await?
        {
            return Err(Error::of(kind::DECLINED, "OPLY transfer declined"));
        }
        unchanged(me)
    }
    .await;
    if let Err(e) = ready {
        let _ = tx.drop().await;
        return Err(e);
    }
    Ok(tx.submit().await?.id)
}

struct Game;
impl ApiHandler for Game {
    async fn login(&self, _user: String, _service: String, _chain: String) -> Result<()> {
        if host::sender() != envelope::HOST {
            return Err(Error::new("Only Home may change identities"));
        }
        Ok(())
    }
    async fn pql(&self, query: Vec<u8>) -> Result<Vec<u8>> {
        own()?;
        Ok(psio::graphql::service::answer(
            &api::live::Root(host::user()),
            &query,
            &Default::default(),
        ))
    }
    async fn live(&self, query: Vec<u8>) -> Result<Live> {
        let answer = self.pql(query).await?;
        pcp::rt::next(to_pssz(&Live {
            block: 0,
            pending: false,
            followed: false,
            answer,
        }))?;
        std::future::pending().await
    }
    async fn inspect(&self, session: String) -> Result<Vec<String>> {
        own()?;
        let user = host::user();
        let id = number(&user)?;
        let body = snapshot::Variables { session }
            .request()
            .map_err(Error::new)?;
        let response = host::query_as(host::PQL, body).await?;
        if user != host::user() {
            return Err(Error::new("Identity changed"));
        }
        match snapshot::read(&response).map_err(|_| Error::new("Unreadable table answer"))? {
            snapshot::Answer::Data { errors, .. } if !errors.is_empty() => {
                Err(Error::new(errors[0].message.clone()))
            }
            snapshot::Answer::Data { data: Some(d), .. } => Ok(vec![user, id, d.inspect]),
            snapshot::Answer::Refused(why) => Err(Error::new(why)),
            _ => Err(Error::new("App and query definitions differ")),
        }
    }
    async fn resolve(&self, user: String) -> Result<Vec<String>> {
        let me = signed()?;
        let id = registered(&user).await?;
        unchanged(&me)?;
        Ok(vec![user, id])
    }
    async fn ai_status(&self) -> Result<String> {
        let user = signed()?;
        let models = local_ai::provider().status().await?;
        unchanged(&user)?;
        Ok(models)
    }
    async fn ai_submit(&self, connection: String, model: String, prompt: String) -> Result<String> {
        let user = signed()?;
        if connection.is_empty()
            || connection.len() > 256
            || model.is_empty()
            || model.len() > 640
            || prompt.is_empty()
            || prompt.len() > 32768
        {
            return Err(Error::new("Invalid local chat request"));
        }
        let request = local_ai::request(&connection, &model, &prompt);
        // Forward approval errors unchanged so Home can present its prompt.
        let job = local_ai::provider().submit(request).await?;
        unchanged(&user)?;
        Ok(job)
    }
    async fn ai_poll(&self, id: String) -> Result<String> {
        let user = signed()?;
        let reply = local_ai::provider().poll(id).await?;
        unchanged(&user)?;
        Ok(reply)
    }
    async fn ai_cancel(&self, id: String) -> Result<()> {
        signed()?;
        local_ai::provider().cancel(id).await
    }
    async fn add_contact(&self, user: String, account: String) -> Result<bool> {
        let me = signed()?;
        if user == me || registered(&user).await? != account {
            return Err(Error::new("The peer account does not match"));
        }
        unchanged(&me)?;
        // Contacts presents its own editable suggestion and makes the
        // decision. Never use a peer's game nickname as an account name.
        let result = contacts::book()
            .suggest(user, String::new(), "/".into())
            .await?;
        unchanged(&me)?;
        Ok(result)
    }
    async fn pick_contact(&self) -> Result<String> {
        let me = signed()?;
        let user = contacts::book().pick().await?;
        registered(&user).await?;
        unchanged(&me)?;
        Ok(user)
    }
    async fn read_wallet(&self) -> Result<bool> {
        let me = signed()?;
        let wallet = wallet::api::Proxy(Remote::new(wallet::SERVICE).timeout(0));
        let result = wallet.request_read().await?;
        unchanged(&me)?;
        Ok(result == wallet::read::GRANTED)
    }
    async fn leaderboard(&self, after: String, first: u32) -> Result<String> {
        let me = signed()?;
        if after.len() > 41 || !after.bytes().all(|x| x.is_ascii_digit() || x == b'.') {
            return Err(Error::new("Invalid OPLY cursor"));
        }
        let result = query!(
            ranked,
            ranked::Variables {
                account: number(&me)?,
                after,
                first: first.clamp(1, 100) as _
            }
        );
        unchanged(&me)?;
        Ok(result.leaderboard)
    }
    async fn oply(&self) -> Result<Vec<String>> {
        let me = signed()?;
        let result = match lookup_oply().await? {
            Some(token) => self.token(token).await?,
            None => vec![],
        };
        unchanged(&me)?;
        Ok(result)
    }
    async fn faucet_oply(&self) -> Result<String> {
        // No wallet transfer or recipient provided by the page. The service
        // mints the fixed amount into the authenticated caller's own inbox.
        let me = signed()?;
        let id = act("faucetOply", to_pssz(&())).await?;
        unchanged(&me)?;
        Ok(id)
    }
    async fn accept_oply(&self) -> Result<String> {
        let me = signed()?;
        if lookup_oply().await?.is_none() {
            unchanged(&me)?;
            act("openOply", to_pssz(&())).await?;
        }
        let token = oply_id().await?;
        unchanged(&me)?;
        let wallet = wallet::api::Proxy(Remote::new(wallet::SERVICE).timeout(0));
        let tx = host::open_transaction().await?;
        let result = wallet.accept_into(tx.handle(), token, "/".into()).await;
        match result.as_deref() {
            Ok(wallet::accepting::ADDED) if unchanged(&me).is_ok() => Ok(tx.submit().await?.id),
            _ => {
                let _ = tx.drop().await;
                unchanged(&me)?;
                match result?.as_str() {
                    wallet::accepting::HELD => Ok(String::new()),
                    wallet::accepting::DECLINED => {
                        Err(Error::of(kind::DECLINED, "OPLY acceptance declined"))
                    }
                    _ => Err(Error::new("Unknown Wallet response")),
                }
            }
        }
    }
    async fn oply_inbox(&self) -> Result<String> {
        let me = signed()?;
        let Some(token) = lookup_oply().await? else {
            return Ok("0.00".into());
        };
        let rows = wallet::api::Proxy(Remote::new(wallet::SERVICE))
            .held_by_app(token, pcp::Page::first(100))
            .await?;
        unchanged(&me)?;
        for row in rows.edges {
            let h = row.node;
            if h.token_id == token
                && h.custodian == api::SERVICE
                && h.kind == OPLY_INBOX
                && h.tag == 0
                && h.withdrawable
            {
                return Ok(h.amount);
            }
        }
        Ok("0.00".into())
    }
    async fn collect_oply(&self) -> Result<String> {
        let me = signed()?;
        let token = oply_id().await?;
        let amount = self.oply_inbox().await?;
        if amount == "0.00" {
            return Err(Error::new("OPLY inbox is empty"));
        }
        oply_payment(
            &me,
            token,
            amount,
            None,
            "Collect incoming OPLY".into(),
            None,
        )
        .await
    }
    async fn send_oply(&self, user: String, amount: String) -> Result<String> {
        let me = signed()?;
        if user == "ex" {
            return Err(Error::new("OPLY cannot be sent to @ex"));
        }
        let id = registered(&user).await?;
        if id == EX.value.to_string() || id == number(&me)? || id == number(api::SERVICE)? {
            return Err(Error::new("Choose another player's account"));
        }
        let token = oply_id().await?;
        let wallet = wallet::api::Proxy(Remote::new(wallet::SERVICE));
        let units = wallet.to_units(token, amount).await?;
        if units == 0 {
            return Err(Error::new("Enter a positive OPLY amount"));
        }
        let decimal = wallet.to_decimal(token, units).await?;
        oply_payment(
            &me,
            token,
            decimal,
            Some(user),
            "Coinopoly OPLY gift".into(),
            None,
        )
        .await
    }
    async fn token(&self, id: u32) -> Result<Vec<String>> {
        let me = signed()?;
        let wallet = wallet::api::Proxy(Remote::new(wallet::SERVICE));
        let token = wallet
            .token(id)
            .await?
            .ok_or_else(|| Error::new("Unknown token"))?;
        // balance_of_user never asks. Only read_wallet above requests a grant.
        let balance = match wallet.balance_of_user(id).await {
            Ok(row) => row.text,
            Err(e) if no_grant(&e) => String::new(),
            Err(e) => return Err(e),
        };
        unchanged(&me)?;
        Ok(token_row(token, balance))
    }
    async fn tokens(&self) -> Result<Vec<Vec<String>>> {
        let me = signed()?;
        let wallet = wallet::api::Proxy(Remote::new(wallet::SERVICE));
        let mut out = Vec::new();
        match wallet.balances_of_user(pcp::Page::first(100)).await {
            Ok(rows) => {
                for row in rows.edges {
                    if let Some(t) = wallet.token(row.node.token_id).await? {
                        out.push(token_row(t, row.node.balance));
                    }
                }
            }
            Err(e) if no_grant(&e) => (),
            Err(e) => return Err(e),
        }
        // Always offer the chain's base token as a public lookup. Extra
        // public IDs can also be looked up individually without a grant.
        if !out.iter().any(|row| row[0] == "1") {
            if let Some(t) = wallet.token(1).await? {
                out.insert(0, token_row(t, String::new()));
            }
        }
        if let Some(id) = lookup_oply().await? {
            if !out.iter().any(|row| row[0] == id.to_string()) {
                out.push(self.token(id).await?);
            }
        }
        // Both test seats can discover the optional public example before
        // deciding whether to grant the game read access to their balances.
        if ALLOWED_NETWORK == PSIDE_FIXTURE && !out.iter().any(|row| row[0] == "2") {
            if let Some(t) = wallet.token(2).await? {
                if t.label == "alice.chips" {
                    out.push(token_row(t, String::new()));
                }
            }
        }
        unchanged(&me)?;
        Ok(out)
    }
    async fn work_round(&self, window: u32) -> Result<String> {
        let me = signed()?;
        if !NATIVE_POWER {
            return Ok("null".into());
        }
        if window > u32::MAX / 420 {
            return Err(Error::new("Invalid work window"));
        }
        let answer = query!(
            round,
            round::Variables {
                window: window as _
            }
        );
        unchanged(&me)?;
        Ok(answer.work)
    }
    async fn prove(
        &self,
        session: String,
        index: u32,
        hash: String,
        window: u32,
        nonce: String,
    ) -> Result<String> {
        if !NATIVE_POWER {
            return Err(Error::new("Native PowerPlay disabled"));
        }
        act("prove", to_pssz(&(session, index, hash, window, nonce))).await
    }
    async fn award(&self, session: String, window: u32) -> Result<String> {
        if !NATIVE_POWER {
            return Err(Error::new("Native PowerPlay disabled"));
        }
        act("award", to_pssz(&(session, window))).await
    }
    async fn enroll(
        &self,
        network: String,
        accounts: Vec<String>,
        token: u32,
        ante: u64,
        keys: Vec<String>,
        commitments: Vec<String>,
        nonce: String,
        rounds: u32,
    ) -> Result<String> {
        let me = signed()?;
        if network != ALLOWED_NETWORK
            || (!NATIVE_POWER && ALLOWED_NETWORK != PSIDE_FIXTURE)
            || !accounts.contains(&number(&me)?)
            || token != 0
            || ante != OPLY_UNITS
            || !(2..=4).contains(&accounts.len())
            || !(1..=32).contains(&rounds)
        {
            return Err(Error::new("Invalid free game registration"));
        }
        act(
            "enroll",
            to_pssz(&(
                network,
                accounts,
                token,
                ante,
                keys,
                commitments,
                nonce,
                rounds,
            )),
        )
        .await
    }
    async fn attest(
        &self,
        session: String,
        hash: String,
        balances: Vec<u32>,
        rolls: Vec<String>,
        windows: Vec<u32>,
        nonces: Vec<String>,
        signatures: Vec<String>,
    ) -> Result<String> {
        let me = signed()?;
        let seats = balances.len();
        let count = rolls.len() * seats;
        if (!NATIVE_POWER && ALLOWED_NETWORK != PSIDE_FIXTURE)
            || !(2..=4).contains(&seats)
            || rolls.is_empty()
            || rolls.len() > seats * 32
            || rolls.len() % seats != 0
            || windows.len() != count
            || nonces.len() != count
            || signatures.len() != seats
        {
            return Err(Error::new("Incomplete free game proof"));
        }
        let bytes = to_pssz(&(session, hash, balances, rolls, windows, nonces, signatures));
        let mut txid = String::new();
        for _ in (0..count).step_by(if NATIVE_POWER { count } else { WORK_BATCH }) {
            unchanged(&me)?;
            txid = act("attest", bytes.clone()).await?;
        }
        Ok(txid)
    }
    async fn join(
        &self,
        network: String,
        accounts: Vec<String>,
        token: u32,
        ante: u64,
        keys: Vec<String>,
        commitments: Vec<String>,
        nonce: String,
    ) -> Result<String> {
        let user = signed()?;
        if network != ALLOWED_NETWORK
            || token == 0
            || !accounts.contains(&number(&user)?)
            || ante == 0
        {
            return Err(Error::new("Wrong network, identity or stake"));
        }
        let session = session_id(
            &network,
            &accounts,
            token,
            ante,
            &keys,
            &commitments,
            &nonce,
        );
        let wallet = wallet::api::Proxy(Remote::new(wallet::SERVICE));
        let amount = wallet.to_decimal(token, ante).await?;
        let tx = host::open_transaction().await?;
        let ready = async {
            tx.add("prepare", to_pssz(&(token,))).await?;
            if !wallet
                .request_payment(
                    tx.handle(),
                    token,
                    amount,
                    wallet::Address::own(&user),
                    wallet::Address::own(api::SERVICE),
                    memo(&session),
                    None,
                    "/".into(),
                )
                .await?
            {
                return Err(Error::of(kind::DECLINED, "Ante declined"));
            }
            if user != signed()? {
                return Err(Error::new("Account changed"));
            }
            tx.add(
                "join",
                to_pssz(&(network, accounts, token, ante, keys, commitments, nonce)),
            )
            .await?;
            Ok(())
        }
        .await;
        if let Err(e) = ready {
            let _ = tx.drop().await;
            return Err(e);
        }
        Ok(tx.submit().await?.id)
    }
    async fn submit(
        &self,
        session: String,
        sequence: u32,
        hash: String,
        balances: Vec<u32>,
        closing: bool,
        signatures: Vec<String>,
    ) -> Result<String> {
        act(
            "submit",
            to_pssz(&(session, sequence, hash, balances, closing, signatures)),
        )
        .await
    }
    async fn respond(&self, session: String) -> Result<String> {
        act("respond", to_pssz(&(session,))).await
    }
    async fn finalize(&self, session: String) -> Result<String> {
        act("finalize", to_pssz(&(session,))).await
    }
    async fn cancel(&self, session: String) -> Result<String> {
        act("cancel", to_pssz(&(session,))).await
    }
    async fn claim(&self, session: String) -> Result<String> {
        let me = signed()?;
        let allocation = query!(
            payout,
            payout::Variables {
                session: session.clone(),
                account: number(&me)?
            }
        )
        .allocation;
        if let [asset, units] = allocation.as_slice() {
            let token = asset
                .parse::<u32>()
                .map_err(|_| Error::new("Invalid payout token"))?;
            let token = if token == 0 { oply_id().await? } else { token };
            if token > 1 && lookup_oply().await? == Some(token) {
                let amount = wallet::api::Proxy(Remote::new(wallet::SERVICE))
                    .to_decimal(
                        token,
                        units
                            .parse::<u64>()
                            .map_err(|_| Error::new("Invalid payout amount"))?,
                    )
                    .await?;
                return oply_payment(
                    &me,
                    token,
                    amount,
                    None,
                    memo(&session),
                    Some(("claim", to_pssz(&(session,)))),
                )
                .await;
            }
        }
        unchanged(&me)?;
        act("claim", to_pssz(&(session,))).await
    }
}
pcp::export! {
    contract: 2,
    interfaces:[api::api::Tag], tables:[],
    dispatch: |m:pcp::Incoming| async move { api::api_dispatch(&Game,&m.method,&m.body).await },
}
