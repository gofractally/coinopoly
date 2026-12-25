//! Token escrow. Every seat authorizes the same session with its wallet.
//! Only an all-seat checkpoint can change the starting cash distribution.
#[psibase::service_tables]
pub mod tables {
    #[table(name = "RoomTable", index = 0)]
    #[derive(
        Debug,
        Clone,
        psio::PsszPack,
        psio::PsszUnpack,
        psio::PsszView,
        psio::ToPsszSchema,
        psio::JsonText,
        psio::Serde,
    )]
    pub struct Room {
        pub session: String,
        pub accounts: Vec<String>,
        pub token: u32,
        pub ante: u64,
        pub keys: Vec<String>,
        pub commitments: Vec<String>,
        pub nonce: String,
        pub status: String,
        pub joined: u8,
        pub responded: u8,
        pub claimed: u8,
        pub deadline: u32,
        pub sequence: u32,
        pub hash: String,
        pub balances: Vec<u32>,
        pub payouts: Vec<u64>,
    }
    impl Room {
        #[primary_key]
        fn pk(&self) -> String {
            self.session.clone()
        }
    }
}

#[psibase::service(
    name = "cryptopoly",
    tables = "tables",
    ui_events = "cryptopoly_core::Ui"
)]
pub mod service {
    use crate::tables::*;
    use cryptopoly_core::{
        block, memo, session_id, Ui, ALLOWED_NETWORK, APP, START_CREDITS, WINDOW,
    };
    use psibase::services::tokens::{Address, Terms, TokenSettings, TransferFlags};
    use psibase::services::{
        token_types::{Quantity, TokenName},
        tokens, transact, verify_r1,
    };
    use psibase::*;

    fn check(cond: bool, why: &str) {
        if !cond {
            abort_message(why)
        }
    }
    fn lower_hex(s: &str, bytes: usize) -> bool {
        s.len() == bytes * 2
            && s.bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    }
    fn decode(s: &str, bytes: usize) -> Vec<u8> {
        check(lower_hex(s, bytes), "Invalid proof encoding");
        (0..s.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
            .collect()
    }
    fn time() -> u32 {
        let (network, now) = block();
        check(
            network == ALLOWED_NETWORK && get_service() == APP,
            "Wrong network or service",
        );
        now
    }
    fn until(now: u32) -> u32 {
        now.checked_add(WINDOW)
            .unwrap_or_else(|| abort_message("Time out of range"))
    }
    fn load(id: &String) -> Room {
        check(lower_hex(id, 32), "Invalid table ID");
        RoomTable::read()
            .get_index_pk()
            .get(id)
            .unwrap_or_else(|| abort_message("Unknown table"))
    }
    fn save(room: Room) {
        RoomTable::read_write().put(&room).unwrap();
        Ui::Changed {
            session: room.session,
        }
        .emit_public();
    }
    fn seat(room: &Room) -> usize {
        let id = get_sender().value.to_string();
        room.accounts
            .iter()
            .position(|a| a == &id)
            .unwrap_or_else(|| abort_message("Not a participant"))
    }
    fn mask(n: usize) -> u8 {
        (1u8 << n) - 1
    }
    fn open(room: &Room, now: u32) {
        check(
            room.status == "active" || room.status == "disputed",
            "Table is not active",
        );
        check(
            room.status != "disputed" || now < room.deadline,
            "Evidence window closed",
        );
    }
    fn asset(token: u32) {
        let info = tokens::Wrapper::call()
            .getToken(token)
            .unwrap_or_else(|| abort_message("Unknown token"));
        check(
            info.cancelled == 0 && info.proxies.0 == 0,
            "Cancelled or proxied token",
        );
        if token == 1 {
            let issuer = psibase::account!("psi");
            check(
                info.issuer == issuer
                    && info.precision == 4
                    && tokens::Wrapper::call()
                        .getNamed(issuer, TokenName::from_exact("psi").unwrap())
                        == Some(1),
                "Expected native PSI",
            );
        } else {
            let irrevocable = TokenSettings::UNRECALLABLE
                | TokenSettings::UNFREEZABLE
                | TokenSettings::UNCANCELLABLE;
            check(
                info.flags.has(irrevocable) && info.may_proxy.0 == 0,
                "Use an irrevocable token with no issuer overrides",
            );
        }
    }
    /// @action prepare
    /// @brief Enable direct deposits to the escrow before the Wallet transfer.
    /// @param token Supported token on the configured chain.
    /// @auth Checks the chain, service identity and token policy. No credit is created here.
    #[action]
    fn prepare(token: u32) {
        time();
        asset(token);
        tokens::Wrapper::call().accept(token);
        tokens::Wrapper::call().setState(token, tokens::STATE_ACCEPT);
    }

    // One exact order with a session-specific memo. Replay cannot credit another
    // seat or table. A second join for this seat would revert the transaction.
    fn payment(room: &Room) {
        let payer = get_sender();
        let order = get_current_action();
        let tx = transact::Wrapper::call().getTransaction();
        let from = Address::own(payer);
        let to = Address::own(APP);
        check(
            tx.actions.windows(2).any(|pair| {
                let [pay, join] = pair else { return false };
                if join != &order
                    || pay.sender != payer
                    || pay.service != tokens::SERVICE
                    || pay.method != MethodNumber::from("transfer")
                {
                    return false;
                }
                let Ok(args) = psio::from_pssz::<tokens::action_structs::transfer>(&pay.rawData)
                else {
                    return false;
                };
                args.token_id == room.token
                    && args.amount.value == room.ante
                    && args.from == from
                    && args.to == to
                    && args.flags == TransferFlags::NONE
                    && args.terms == Terms::NONE
                    && args.data.is_empty()
                    && args.memo.to_string() == memo(&room.session)
            }),
            "Expected the exact ante directly before join",
        );
        check(
            tokens::Wrapper::call().canReceive(room.token, from, to) == tokens::RECEIVE_LANDS,
            "Ante must land directly",
        );
    }

    /// @action join
    /// @brief Fund one seat. The last deposit starts play. Incomplete lobbies can be cancelled after 300 seconds.
    /// @param network Chain ID in lowercase hexadecimal.
    /// @param accounts Two to four distinct account numbers in decimal, in seat order.
    /// @param token The Tokens ID of the asset.
    /// @param ante Amount per seat in the token's smallest units.
    /// @param keys Compressed P-256 public keys as lowercase hexadecimal, in seat order.
    /// @param commitments Hashed seed commitments, one per seat.
    /// @param nonce Unique 32-byte table nonce in lowercase hexadecimal.
    /// @auth Each player must pay the exact amount for their seat in the immediately preceding action.
    #[action]
    fn join(
        network: String,
        accounts: Vec<String>,
        token: u32,
        ante: u64,
        keys: Vec<String>,
        commitments: Vec<String>,
        nonce: String,
    ) {
        let now = time();
        let n = accounts.len();
        check(
            network == ALLOWED_NETWORK && lower_hex(&nonce, 32),
            "Invalid network or nonce",
        );
        check(
            (2..=4).contains(&n) && n == keys.len() && n == commitments.len(),
            "Expected 2 to 4 distinct seats",
        );
        check(
            ante > 0 && ante.checked_mul(n as u64).is_some(),
            "Invalid ante or pot overflow",
        );
        for i in 0..n {
            let a = accounts[i].parse::<u64>().unwrap_or(0);
            check(
                a != 0
                    && a != APP.value
                    && a.to_string() == accounts[i]
                    && !accounts[..i].contains(&accounts[i]),
                "Invalid or repeated account",
            );
            check(
                lower_hex(&keys[i], 33)
                    && (keys[i].starts_with("02") || keys[i].starts_with("03"))
                    && !keys[..i].contains(&keys[i]),
                "Invalid or repeated seat key",
            );
            check(
                lower_hex(&commitments[i], 32) && !commitments[..i].contains(&commitments[i]),
                "Invalid or repeated seed commitment",
            );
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
        let mut room = RoomTable::read()
            .get_index_pk()
            .get(&session)
            .unwrap_or_else(|| Room {
                session,
                accounts,
                token,
                ante,
                keys,
                commitments,
                nonce,
                status: "lobby".into(),
                joined: 0,
                responded: 0,
                claimed: 0,
                deadline: until(now),
                sequence: 0,
                hash: String::new(),
                balances: vec![START_CREDITS; n],
                payouts: vec![0; n],
            });
        let bit = 1 << seat(&room);
        check(
            room.status == "lobby" && now < room.deadline,
            "Lobby expired or already started",
        );
        check(room.joined & bit == 0, "Already funded");
        asset(token);
        payment(&room);
        room.joined |= bit;
        if room.joined == mask(n) {
            room.status = "active".into();
            room.deadline = 0;
        }
        save(room);
    }

    // Compressed P-256 SubjectPublicKeyInfo prefix for Psibase verify-r1.
    fn verify(key: &str, digest: Checksum256, sig: &str) {
        const DER: [u8; 26] = [
            0x30, 0x39, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06,
            0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x22, 0x00,
        ];
        let claim = Claim {
            service: verify_r1::SERVICE,
            rawData: [DER.to_vec(), decode(key, 33)].concat(),
        };
        verify_r1::Wrapper::call().verifySys(digest, claim, decode(sig, 64));
    }

    // Largest remainder in indivisible token units. All nonnegative, at most
    // four u32 weights and a checked u64 pot, so the products fit u128.
    fn settle(room: &mut Room) {
        let n = room.accounts.len();
        let pot = room.ante as u128 * n as u128;
        let eligible = |i: usize| room.responded & (1 << i) != 0;
        let mut weights: Vec<u128> = (0..n)
            .map(|i| {
                if eligible(i) {
                    room.balances[i] as u128
                } else {
                    0
                }
            })
            .collect();
        if weights.iter().all(|w| *w == 0) {
            weights = (0..n).map(|i| eligible(i) as u128).collect();
        }
        let sum: u128 = weights.iter().sum();
        check(sum > 0, "No eligible seat");
        let mut order: Vec<usize> = (0..n).collect();
        order.sort_by_key(|i| (std::cmp::Reverse((pot * weights[*i]) % sum), *i));
        room.payouts = weights.iter().map(|w| (pot * w / sum) as u64).collect();
        let dust = (pot as u64 - room.payouts.iter().sum::<u64>()) as usize;
        for i in order.into_iter().take(dust) {
            room.payouts[i] += 1;
        }
        room.status = "settled".into();
        room.deadline = 0;
    }

    /// @action submit
    /// @brief Verify a unanimous checkpoint. A closing proof settles immediately. Only newer evidence extends a dispute.
    /// @param session SHA-256 digest of all session terms.
    /// @param sequence Monotonically increasing action number.
    /// @param hash Hash of the signed game state and its history.
    /// @param balances Final cash credits in seat order, excluding the bank.
    /// @param closing True only when every seat explicitly signed an exit.
    /// @param signatures One low-S P-256 signature per seat in seat order.
    /// @auth Only a participant can submit. Every seat must sign the same checkpoint.
    #[action]
    fn submit(
        session: String,
        sequence: u32,
        hash: String,
        balances: Vec<u32>,
        closing: bool,
        signatures: Vec<String>,
    ) {
        let now = time();
        let mut room = load(&session);
        open(&room, now);
        let i = seat(&room);
        let n = room.accounts.len();
        check(
            sequence > room.sequence || (room.hash.is_empty() && room.status == "active"),
            "Stale or conflicting checkpoint",
        );
        check(
            lower_hex(&hash, 32) && balances.len() == n && signatures.len() == n,
            "Incomplete checkpoint",
        );
        check(
            balances.iter().map(|x| *x as u64).sum::<u64>() <= n as u64 * START_CREDITS as u64,
            "Balances exceed total credits",
        );
        if sequence == 0 {
            check(
                !closing && balances.iter().all(|b| *b == START_CREDITS),
                "Invalid initial checkpoint",
            );
        }
        let amounts = balances
            .iter()
            .map(u32::to_string)
            .collect::<Vec<_>>()
            .join(",");
        let message = format!(
            "cryptopoly/v1|{session}|{sequence}|{hash}|{amounts}|{}",
            closing as u8
        );
        let digest = sha256(message.as_bytes());
        for (key, sig) in room.keys.iter().zip(&signatures) {
            verify(key, digest, sig);
        }
        room.hash = hash;
        room.sequence = sequence;
        room.balances = balances;
        if closing {
            room.responded = mask(n);
            settle(&mut room);
        } else {
            room.responded |= 1 << i;
            room.status = "disputed".into();
            room.deadline = until(now);
        }
        save(room);
    }

    /// @action respond
    /// @brief Open a dispute or preserve eligibility. This never extends an existing deadline.
    /// @param session The table ID.
    /// @auth Only a seated player may respond for that account.
    #[action]
    fn respond(session: String) {
        let now = time();
        let mut room = load(&session);
        open(&room, now);
        let bit = 1 << seat(&room);
        check(room.responded & bit == 0, "Already responded");
        room.responded |= bit;
        if room.status == "active" {
            room.status = "disputed".into();
            room.deadline = until(now);
        }
        save(room);
    }

    /// @action finalize
    /// @brief Determine allocations once 300 seconds have elapsed without newer evidence.
    /// @param session The table ID.
    /// @auth Anyone can finalize. The recipients come from the funded roster.
    #[action]
    fn finalize(session: String) {
        let now = time();
        let mut room = load(&session);
        check(
            room.status == "disputed" && now >= room.deadline,
            "Dispute is not due",
        );
        settle(&mut room);
        save(room);
    }

    /// @action cancel
    /// @brief Cancel a lobby that never filled and refund the funded seats.
    /// @param session The table ID.
    /// @auth Anyone can cancel after 300 seconds while the table is still incomplete.
    #[action]
    fn cancel(session: String) {
        let now = time();
        let mut room = load(&session);
        check(
            room.status == "lobby" && now >= room.deadline,
            "Lobby is not due",
        );
        for i in 0..room.accounts.len() {
            if room.joined & (1 << i) != 0 {
                room.payouts[i] = room.ante;
            }
        }
        room.status = "cancelled".into();
        room.deadline = 0;
        save(room);
    }

    /// @action claim
    /// @brief Withdraw this participant's token allocation once.
    /// @param session The table ID.
    /// @auth The allocation always goes to the sender's own balance. The token must be set to automatic acceptance.
    #[action]
    fn claim(session: String) {
        time();
        let mut room = load(&session);
        check(
            room.status == "settled" || room.status == "cancelled",
            "Payouts not ready",
        );
        let i = seat(&room);
        let token = room.token;
        let amount = room.payouts[i];
        check(
            amount > 0 && room.claimed & (1 << i) == 0,
            "Nothing to claim",
        );
        room.claimed |= 1 << i;
        save(room);
        asset(token);
        let from = Address::own(APP);
        let to = Address::own(get_sender());
        check(
            tokens::Wrapper::call().canReceive(token, from.clone(), to.clone())
                == tokens::RECEIVE_LANDS,
            "Enable automatic token acceptance and retry",
        );
        tokens::Wrapper::call().transfer(
            token,
            from,
            to,
            Quantity::new(amount),
            Memo::try_from(memo(&session)).unwrap(),
            vec![],
            TransferFlags::NONE,
            Terms::NONE,
        );
    }
}
