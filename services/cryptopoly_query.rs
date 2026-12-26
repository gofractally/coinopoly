//! Public read-only lookup, keyed by a committed session.
#[psibase::service(name = "cryptopoly+1", query = "Query")]
#[allow(non_snake_case)]
mod service {
    use cryptopoly::tables::{AwardTable, LeaderTable, ListingTable, LobbyMessageTable, RoomTable, ShareTable};
    use cryptopoly_core::{
        block,
        query::{Query, Read},
        Lobby, LobbyPost, OpenGame, ALLOWED_NETWORK, APP, LOBBY_CAPACITY, PSIDE_FIXTURE,
    };
    use psibase::services::http_server;
    use psibase::*;
    use serde_json::json;

    struct Reader;
    impl Read for Reader {
        fn lobby(&self) -> Lobby {
            let (_, now) = block();
            let games = ListingTable::with_service(APP)
                .get_index_by_expiry().iter().rev().take(LOBBY_CAPACITY)
                .filter(|r| r.seats != 0 && r.expires > now)
                .map(|r| OpenGame { host: r.host, code: r.code, seats: r.seats.into(), remaining: r.expires - now })
                .collect();
            let messages = LobbyMessageTable::with_service(APP)
                .get_index_pk().iter().take(LOBBY_CAPACITY)
                .map(|r| LobbyPost { id: r.id, author: r.author, text: r.text })
                .collect();
            Lobby { games, messages }
        }
        fn work(&self, window: u32) -> String {
            if let Some((window, seed, difficulty, program, token)) =
                cryptopoly_core::active_round(window)
            {
                json!({"window":window,"seed":cryptopoly_core::hex(&seed),"difficulty":difficulty,
                    "program":cryptopoly_core::hex(&program),"token":token,"app":APP.value.to_string(),
                    "target":cryptopoly_core::GAME_BITS}).to_string()
            } else {
                "null".into()
            }
        }
        fn leaderboard(&self, account: String, after: String, first: u32) -> String {
            use std::ops::Bound::{Excluded, Unbounded};
            let start = if after.is_empty() {
                Unbounded
            } else {
                let key = after.split_once('.').and_then(|(units, id)| {
                    Some((!units.parse::<u64>().ok()?, id.parse::<u64>().ok()?))
                });
                Excluded(key.unwrap_or_else(|| abort_message("Invalid CPL cursor")))
            };
            let n = first.clamp(1, 100) as usize;
            let table = LeaderTable::with_service(APP);
            let entry = |account: u64, units: u64| {
                json!({
                    "account":account.to_string(),"user":AccountNumber::new(account).to_string(),
                    "units":units.to_string(),"balance":format!("{}.{:02}",units/100,units%100)
                })
            };
            let me = account
                .parse::<u64>()
                .ok()
                .map(|id| entry(id, table.get_index_pk().get(&id).map_or(0, |r| !r.inverted)));
            let index = table.get_index_by_total();
            let mut entries = index.range((start, Unbounded));
            let mut next = String::new();
            let rows: Vec<_> = entries
                .by_ref()
                .take(n)
                .map(|r| {
                    next = format!("{}.{}", !r.inverted, r.account);
                    entry(r.account, !r.inverted)
                })
                .collect();
            if entries.next().is_none() {
                next.clear();
            }
            json!({"rows":rows,"next":next,"me":me}).to_string()
        }
        fn allocation(&self, session: String, account: String) -> Vec<String> {
            if session.len() == 64 {
                if let Some(r) = RoomTable::with_service(APP).get_index_pk().get(&session) {
                    if let Some(i) = r.accounts.iter().position(|x| *x == account) {
                        if (r.status == "settled" || r.status == "cancelled")
                            && r.claimed & (1 << i) == 0
                            && r.payouts[i] > 0
                        {
                            return vec![r.token.to_string(), r.payouts[i].to_string()];
                        }
                    }
                }
            }
            vec![]
        }
        fn inspect(&self, session: String) -> String {
            let (network, now) = block();
            let room = if session.len() == 64 {
                let reward = AwardTable::with_service(APP).get_index_pk().get(&session);
                let shares:Vec<_>=ShareTable::with_service(APP).get_index_pk().range((session.clone(),0)..=(session.clone(),127)).map(|s|
                    json!({"index":s.index,"hash":s.hash,"window":s.window,"nonce":s.nonce.to_string(),"weight":s.weight.to_string()})).collect();
                RoomTable::with_service(APP).get_index_pk().get(&session).map(|r|json!({
                    "shares":shares,
                    "winners":r.winners(),
                    "rounds":reward.as_ref().map(|a|a.rounds),
                    "started":reward.as_ref().map(|a|a.started),
                    "session": r.session,"token":r.token,"ante":r.ante.to_string(),"accounts":r.accounts,
                    "keys":r.keys,"commitments":r.commitments,"nonce":r.nonce,"status":r.status,
                    "joined":r.joined, "responded":r.responded, "claimed":r.claimed, "deadline":r.deadline,
                    "sequence":r.sequence,"hash":r.hash,"balances":r.balances,
                    "payouts":r.payouts.iter().map(u64::to_string).collect::<Vec<_>>(),
                }))
            } else {
                None
            };
            json!({"network":network,"sandbox":network==PSIDE_FIXTURE,"target":ALLOWED_NETWORK,"now":now,"room":room})
                .to_string()
        }
    }
    #[action]
    #[allow(unused_variables)]
    fn serveSys(
        request: HttpRequest,
        socket: Option<i32>,
        user: Option<AccountNumber>,
    ) -> Option<HttpReply> {
        if get_sender() != http_server::SERVICE {
            abort_message("Only HTTP may serve Cryptopoly");
        }
        serve_pql(&request, &Query(Box::new(Reader))).or_else(|| serve_site(&request, "site"))
    }
}
