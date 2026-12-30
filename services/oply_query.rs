//! Public read-only lookup, keyed by a committed session. A settlement
//! claim, its confirmation bitmap and the block time come from one snapshot.
mod token_terms;

#[psibase::service(name = "oply+1", query = "Query")]
#[allow(non_snake_case)]
mod service {
    use oply::tables::{
        AwardTable, ScoreTable, ListingTable, PaidTable, RoomTable,
        SeatIndexTable, SeatTable, ShareTable,
    };
    use oply_core::{
        block,
        query::{Query, Read},
        Lobby, OpenGame, Stake, APP, LOBBY_CAPACITY,
        MAX_PENDING_SEATS, TEST_NETWORK,
    };
    use psibase::services::http_server;
    use psibase::*;
    use oply_core::projections::*;

    fn public_seat(row: PaidTable, now: u32) -> Stake {
        let status = if matches!(row.status.as_str(), "open" | "full") && now >= row.deadline {
            "expired".into()
        } else {
            row.status
        };
        Stake {
            id: row.id,
            seats: row.seats.into(),
            token: row.token,
            ante: row.ante,
            accounts: row.accounts,
            remaining: row.deadline.saturating_sub(now),
            status,
            session: if row.confirmed == 0 { String::new() } else { row.session },
            confirmed: row.confirmed.into(),
            claimed: row.claimed.into(),
        }
    }

    struct Reader;
    impl Read for Reader {
        fn lobby(&self) -> Lobby {
            let (_, now) = block();
            let games = ListingTable::with_service(APP)
                .get_index_by_expiry().iter().rev().take(LOBBY_CAPACITY)
                .filter(|r| r.seats != 0 && r.expires > now)
                .map(|r| OpenGame { host: r.host, code: r.code, seats: r.seats.into(), remaining: r.expires - now })
                .collect();
            let stakes = SeatTable::with_service(APP)
                .get_index_by_deadline()
                .range((now.saturating_add(1), String::new())..)
                .rev()
                .take(LOBBY_CAPACITY)
                .map(|row| public_seat(row, now))
                .collect();
            Lobby { games, stakes }
        }
        fn stake(&self, id: String) -> Option<Stake> {
            if id.len() != 64 {
                return None;
            }
            SeatTable::with_service(APP)
                .get_index_pk()
                .get(&id)
                .map(|row| public_seat(row, block().1))
        }
        fn my_stakes(&self, account: String) -> Vec<Stake> {
            let user = account.parse::<u64>().unwrap_or(0);
            if user == 0 {
                return vec![];
            }
            let (_, now) = block();
            let tables = SeatTable::with_service(APP);
            SeatIndexTable::with_service(APP)
                .get_index_pk()
                .range((user, String::new())..=(user, "f".repeat(64)))
                .take(MAX_PENDING_SEATS)
                .filter_map(|entry| tables.get_index_pk().get(&entry.id))
                .map(|row| public_seat(row, now))
                .collect()
        }
        fn work(&self, window: u32) -> Option<MiningWindow> {
            oply_core::active_round(window).map(|(window, seed, difficulty, program, token)| MiningWindow {
                window, seed: oply_core::hex(&seed), difficulty: difficulty.into(),
                program: oply_core::hex(&program), token, app: APP.value.to_string(),
                target: oply_core::GAME_BITS.into(),
            })
        }
        fn leaderboard(&self, account: String, after: String, first: u32) -> Rankings {
            use std::ops::Bound::{Excluded, Unbounded};
            let start = if after.is_empty() {
                Unbounded
            } else {
                // Page by the same unsigned sort key as the table so both
                // sides of zero fit the existing numeric cursor format.
                let key = after.split_once('.').and_then(|(rank, id)| {
                    Some((rank.parse::<u64>().ok()?, id.parse::<u64>().ok()?))
                });
                Excluded(key.unwrap_or_else(|| abort_message("Invalid OPLY cursor")))
            };
            let n = first.clamp(1, 100) as usize;
            let table = ScoreTable::with_service(APP);
            let entry = |account: u64, units: i64, games: u32| {
                let magnitude = units.unsigned_abs();
                let sign = if units < 0 { "-" } else { "" };
                Ranking {
                    account: account.to_string(), user: AccountNumber::new(account).to_string(),
                    units: units.to_string(), games,
                    net: format!("{sign}{}.{:02}", magnitude / 100, magnitude % 100),
                }
            };
            let me = account.parse::<u64>().ok().map(|id| {
                let row = table.get_index_pk().get(&id);
                let (units, games) = row.map_or((0, 0), |r| (r.units, r.games));
                entry(id, units, games)
            });
            let index = table.get_index_by_net();
            let mut entries = index.range((start, Unbounded));
            let mut next = String::new();
            let rows: Vec<_> = entries
                .by_ref()
                .take(n)
                .map(|r| {
                    next = format!("{}.{}", r.by_net().0, r.account);
                    entry(r.account, r.units, r.games)
                })
                .collect();
            if entries.next().is_none() {
                next.clear();
            }
            Rankings { rows, next, me }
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
        fn inspect(&self, session: String) -> Snapshot {
            let (network, now) = block();
            let room = if session.len() == 64 {
                let reward = AwardTable::with_service(APP).get_index_pk().get(&session);
                RoomTable::with_service(APP).get_index_pk().get(&session).map(|r| {
                    let shares = ShareTable::with_service(APP).get_index_pk()
                        .range((session.clone(), 0)..=(session.clone(), 511))
                        .map(|s| ProofShare {
                            index: s.index, hash: s.hash, window: s.window,
                            nonce: s.nonce.to_string(), weight: s.weight.to_string(),
                        }).collect();
                    Settlement {
                        shares, winners: r.winners(),
                        rounds: reward.as_ref().map(|a| a.scheduled()),
                        power: reward.as_ref().map(|a| a.power()),
                        eligible: reward.as_ref().map(|a| if r.status == "settled" {
                            r.payouts.iter().any(|v| *v > 0)
                        } else {
                            r.status == "active" && a.eligible_at(now)
                        }),
                        started: reward.as_ref().map(|a| a.started),
                        session: r.session, token: r.token, ante: r.ante.to_string(), accounts: r.accounts,
                        keys: r.keys, commitments: r.commitments, nonce: r.nonce, status: r.status,
                        joined: r.joined.into(), responded: r.responded.into(), claimed: r.claimed.into(),
                        deadline: r.deadline, sequence: r.sequence, hash: r.hash, balances: r.balances,
                        payouts: r.payouts.iter().map(u64::to_string).collect(),
                    }
                })
            } else {
                None
            };
            Snapshot { network, sandbox: TEST_NETWORK, now, room }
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
            abort_message("Only HTTP may serve Coinopoly");
        }
        crate::token_terms::serve(&request)
            .or_else(|| serve_pql(&request, &Query(Box::new(Reader))))
            .or_else(|| serve_site(&request, "site"))
    }
}
