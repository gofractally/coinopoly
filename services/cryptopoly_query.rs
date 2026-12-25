//! Public read-only lookup, keyed by a committed session.
#[psibase::service(name = "cryptopoly+1", query = "Query")]
#[allow(non_snake_case)]
mod service {
    use cryptopoly::tables::RoomTable;
    use cryptopoly_core::{
        block,
        query::{Query, Read},
        ALLOWED_NETWORK, APP, PSIDE_FIXTURE,
    };
    use psibase::services::http_server;
    use psibase::*;
    use serde_json::json;

    struct Reader;
    impl Read for Reader {
        fn inspect(&self, session: String) -> String {
            let (network, now) = block();
            let room = if session.len() == 64 {
                RoomTable::with_service(APP).get_index_pk().get(&session).map(|r|json!({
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
