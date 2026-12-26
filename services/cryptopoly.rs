//! Token escrow. Every seat authorizes the same session with its wallet.
//! Only an all-seat checkpoint can change the starting cash distribution.
mod power;
#[psibase::service_tables]
pub mod tables {
    // Reserved for historical CPL holdings. Neither read nor updated by OPLY.
    #[table(name = "LeaderTable", index = 1)]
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
    pub struct Leader {
        pub account: u64,
        pub inverted: u64,
    }
    impl Leader {
        #[primary_key]
        fn pk(&self) -> u64 {
            self.account
        }
        #[secondary_key(1)]
        fn by_total(&self) -> (u64, u64) {
            (self.inverted, self.account)
        }
    }

    #[table(name = "AwardTable", index = 2)]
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
    pub struct Award {
        pub session: String,
        pub rounds: u32,
        pub started: u32,
        pub completed: String,
    }
    impl Award {
        #[primary_key]
        fn pk(&self) -> String {
            self.session.clone()
        }
    }

    // Game completion can span several transactions. Native work credit
    // is independent and belongs to each miner as soon as prove succeeds.
    #[table(name = "WorkTable", index = 3)]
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
    pub struct Work {
        pub digest: String,
        pub checked: u32,
    }
    impl Work {
        #[primary_key]
        fn pk(&self) -> String {
            self.digest.clone()
        }
    }

    // Keep the old physical table reserved. A v1 roll proof, especially
    // the one at index zero, must never count as a v2 per-seat proof.
    #[table(name = "LegacyShareTable", index = 4)]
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
    pub struct LegacyShare {
        pub session: String,
        pub index: u32,
        pub hash: String,
        pub window: u32,
        pub nonce: u64,
        pub weight: u64,
    }
    impl LegacyShare {
        #[primary_key]
        fn pk(&self) -> (String, u32) {
            (self.session.clone(), self.index)
        }
    }

    // V2 uses a flat roll-major slot as its key. The nonce and ticket
    // instead bind the roll itself, so neither exceeds the high byte.
    #[table(name = "ShareTable", index = 6)]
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
    pub struct Share {
        pub session: String,
        pub index: u32,
        pub hash: String,
        pub window: u32,
        pub nonce: u64,
        pub weight: u64,
    }
    impl Share {
        #[primary_key]
        fn pk(&self) -> (String, u32) {
            (self.session.clone(), self.index)
        }
    }

    // Only fully attested games affect this table. Keep zero-net rows so
    // an even result is distinguishable from never having played.
    #[table(name = "ScoreTable", index = 5)]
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
    pub struct Score {
        pub account: u64,
        pub units: i64,
        pub rank_key: u64,
        pub games: u32,
    }
    impl Score {
        #[primary_key]
        fn pk(&self) -> u64 {
            self.account
        }
        #[secondary_key(1)]
        pub fn by_net(&self) -> (u64, u64) {
            (self.rank_key, self.account)
        }
    }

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
        // Scoreboard only. Native work never depends on a game's standings.
        pub fn winners(&self) -> Vec<String> {
            if self.token != 0 || self.status != "settled" {
                return vec![];
            }
            let highest = self.balances.iter().max();
            self.accounts
                .iter()
                .zip(&self.balances)
                .filter_map(|(id, cash)| {
                    if Some(cash) == highest {
                        Some(id.clone())
                    } else {
                        None
                    }
                })
                .collect()
        }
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
        active_round, block, memo, native_installed, session_id, Ui, ALLOWED_NETWORK, APP, EX,
        GAME_BITS, NATIVE_POWER, OPLY_INBOX, OPLY_UNITS, PSIDE_FIXTURE, PWP, START_CREDITS, WINDOW,
        WORK_BATCH,
    };
    use psibase::services::tokens::{Address, Kind, Proxies, Terms, TokenSettings, TransferFlags};
    use psibase::services::{
        token_types::{Precision, Quantity, TokenName},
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
            room.token != 0,
            "Proof-of-work games require a completion certificate",
        );
        check(
            room.status == "active" || room.status == "disputed",
            "Table is not active",
        );
        check(
            room.status != "disputed" || now < room.deadline,
            "Evidence window closed",
        );
    }
    fn oply_id() -> Option<u32> {
        tokens::Wrapper::call().getNamed(APP, TokenName::from_exact("oply").unwrap())
    }
    fn legacy_cpl(token: u32) -> bool {
        tokens::Wrapper::call().getNamed(APP, TokenName::from_exact("cpl").unwrap()) == Some(token)
    }
    fn oply() -> u32 {
        let id = oply_id().unwrap_or_else(|| abort_message("Open OPLY first"));
        asset(id);
        id
    }
    fn destination(receiver: AccountNumber) -> Address {
        Address::held(APP, receiver, OPLY_INBOX)
    }
    fn inbox_terms() -> Terms {
        Terms::BENEFICIARY_WITHDRAWS | Terms::ANYONE_DEPOSITS
    }
    /// @action openOply
    /// @brief Register the game token, display metadata, transfer hook and beneficiary-only inboxes once.
    /// @auth Any account on the configured network can initialize the fixed public configuration.
    #[action]
    fn openOply() {
        time();
        create_oply();
    }
    fn create_oply() -> u32 {
        if let Some(token) = oply_id() {
            asset(token);
            return token;
        }
        let id = tokens::Wrapper::call().createNamed(
            Precision::new(2).unwrap(),
            Quantity::new(u64::MAX),
            TokenSettings::ISSUER_SEES_ALL,
            Proxies::TRANSFER,
            TokenName::from_exact("oply").unwrap(),
        );
        tokens::Wrapper::call().setProxies(id, Proxies::TRANSFER);
        tokens::Wrapper::call().setOffer(id, Kind::from(OPLY_INBOX), Some(inbox_terms()));
        tokens::Wrapper::call().describe(
            id,
            "OPLY".into(),
            "Coinopoly. Free to request. No transfers to @ex.".into(),
            "COINOPOLY".into(),
        );
        asset(id);
        id
    }

    // The beneficiary can withdraw without giving the app control of
    // their inbox. Minting never draws on funds held for paid games.
    fn deposit_game_token(token: u32, amount: u64, issue: bool, label: String) {
        let receiver = get_sender();
        check(receiver != EX, "OPLY cannot be sent to @ex");
        check(receiver != APP, "The game cannot receive an allocation");
        let _reentry = psibase::recurse();
        tokens::Wrapper::call().transfer(
            token,
            if issue {
                Address::held(APP, APP, Kind::UNISSUED)
            } else {
                Address::own(APP)
            },
            destination(receiver),
            Quantity::new(amount),
            Memo::try_from(label).unwrap(),
            vec![],
            TransferFlags::NONE,
            inbox_terms(),
        );
    }

    /// @action faucetOply
    /// @brief Request 1,000.00 free OPLY in the caller's inbox. Repeatable and unranked.
    /// @auth Only the calling account receives the grant. The game and @ex are excluded.
    #[action]
    fn faucetOply() {
        time();
        let token = create_oply();
        deposit_game_token(token, OPLY_UNITS, true, "Coinopoly free OPLY".into());
    }

    /// @action iconOply
    /// @brief Attach the exact distribution PNG once its content ID is stored in Files.
    /// @auth Anyone may complete setup. The caller cannot choose a file, token or issuer.
    #[action]
    fn iconOply() {
        time();
        let handle: PackageHandle = [
            1, 85, 18, 32, 147, 208, 242, 37, 96, 180, 27, 116, 27, 151, 88, 101, 93, 161, 121,
            148, 73, 249, 89, 145, 1, 31, 89, 162, 209, 185, 189, 201, 28, 243, 22, 239,
        ];
        tokens::Wrapper::call().setIcon(oply(), handle);
    }

    /// @action onTransfer
    /// @brief Enforce the exchange restriction on OPLY and legacy CPL without changing game scores.
    /// @param token_id Must identify an official game token.
    /// @param sender Initiator verified by Tokens.
    /// @param from Source address including beneficiary.
    /// @param to Intended recipient. Waiting transfers have the same beneficiary.
    /// @param amount Quantity in hundredths of OPLY.
    /// @param memo Native transfer memo.
    /// @param data Native transfer data.
    /// @param flags Native transfer flags.
    /// @param terms Expected destination terms.
    /// @auth Only Tokens may invoke the hook. False continues the original transfer with native authorization.
    #[action]
    #[allow(unused_variables, clippy::too_many_arguments)]
    fn onTransfer(
        token_id: u32,
        sender: AccountNumber,
        from: Address,
        to: Address,
        amount: Quantity,
        memo: String,
        data: Vec<u8>,
        flags: TransferFlags,
        terms: Terms,
    ) -> bool {
        check(
            get_sender() == tokens::SERVICE,
            "Only Tokens may call the OPLY hook",
        );
        time();
        check(
            oply_id() == Some(token_id) || legacy_cpl(token_id),
            "Unknown game token",
        );
        // The sender may become the trustee of a transfer waiting for acceptance.
        check(
            sender != EX && to.trustee != EX && to.beneficiary != EX,
            "OPLY cannot be sent to @ex",
        );
        // Continue, never override the native authorization and transfer rules.
        false
    }

    fn asset(token: u32) {
        check_asset(token, false);
    }
    // Legacy CPL remains withdrawable for old escrow games, but the
    // transfer hook does not make it eligible for newly funded tables.
    fn check_asset(token: u32, payout: bool) -> bool {
        let info = tokens::Wrapper::call()
            .getToken(token)
            .unwrap_or_else(|| abort_message("Unknown token"));
        if info.issuer == APP && (oply_id() == Some(token) || (payout && legacy_cpl(token))) {
            check(
                token != 1
                    && info.precision == 2
                    && info.cancelled == 0
                    && info.proxies == Proxies::TRANSFER
                    && info.may_proxy == Proxies::TRANSFER
                    && info.flags == TokenSettings::ISSUER_SEES_ALL,
                "Unexpected OPLY policy",
            );
            return true;
        }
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
        false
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
        check(token != 0, "Choose an existing token");
        register(network, accounts, token, ante, keys, commitments, nonce, 0);
    }

    /// @action enroll
    /// @brief Join a free game with two to four accounts. This neither issues OPLY nor transfers a stake.
    /// @param network The pinned disposable chain ID.
    /// @param accounts Two to four distinct numeric account strings.
    /// @param token Zero distinguishes this table from every paid asset.
    /// @param ante Fixed virtual allocation of 100000 hundredths per participant.
    /// @param keys Each participant's compressed ephemeral P-256 public key.
    /// @param commitments Independent salted seed commitments.
    /// @param nonce Fresh table nonce.
    /// @param rounds Scheduled turns per player, 1 through 32.
    /// @auth Each account authorizes its seat before anyone may seek a reward.
    #[action]
    fn enroll(
        network: String,
        accounts: Vec<String>,
        token: u32,
        ante: u64,
        keys: Vec<String>,
        commitments: Vec<String>,
        nonce: String,
        rounds: u32,
    ) {
        time();
        check(
            ALLOWED_NETWORK == PSIDE_FIXTURE || active_round(0).is_some(),
            "No authenticated PSI PowerPlay round on this network",
        );
        if NATIVE_POWER {
            asset(1);
        }
        check(
            (2..=4).contains(&accounts.len())
                && token == 0
                && ante == OPLY_UNITS
                && (1..=32).contains(&rounds),
            "Invalid free game terms",
        );
        check(
            !accounts.contains(&EX.value.to_string()),
            "OPLY cannot be sent to @ex",
        );
        register(
            network,
            accounts,
            token,
            ante,
            keys,
            commitments,
            nonce,
            rounds,
        );
    }

    fn register(
        network: String,
        accounts: Vec<String>,
        token: u32,
        ante: u64,
        keys: Vec<String>,
        commitments: Vec<String>,
        nonce: String,
        rounds: u32,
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
        if token == 0 {
            create_oply();
            let table = AwardTable::read_write();
            let mut award = table
                .get_index_pk()
                .get(&room.session)
                .unwrap_or_else(|| Award {
                    session: room.session.clone(),
                    rounds,
                    started: 0,
                    completed: String::new(),
                });
            check(award.rounds == rounds, "Scheduled rounds differ");
            if room.joined | bit == mask(n) {
                award.started = now;
            }
            table.put(&award).unwrap();
        } else {
            asset(token);
            payment(&room);
        }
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

    // Called only on the active -> settled transition in attest. The
    // rounded payouts sum to the original pot, so these deltas sum to zero.
    fn record_scores(room: &Room) {
        check(
            room.token == 0 && room.ante == OPLY_UNITS && room.status == "settled",
            "Expected a completed free game",
        );
        let table = ScoreTable::read_write();
        for (id, payout) in room.accounts.iter().zip(&room.payouts) {
            let account = id.parse::<u64>().unwrap();
            let mut row = table.get_index_pk().get(&account).unwrap_or(Score {
                account,
                units: 0,
                rank_key: 0,
                games: 0,
            });
            let delta = i64::try_from(*payout).unwrap() - OPLY_UNITS as i64;
            row.units = row.units.checked_add(delta).expect("OPLY score overflow");
            // The index requires fields. Flip the sign bit for unsigned
            // ordering and complement for descending net, then ascending ID.
            row.rank_key = !(row.units as u64 ^ (1u64 << 63));
            row.games = row.games.checked_add(1).expect("OPLY game count overflow");
            table.put(&row).unwrap();
        }
    }

    // PWP seals a scope when its weight is assigned. Each account needs
    // its own scope for every roll, including rolls in the same window.
    fn miner_scope(session: &str, index: u32, owner: AccountNumber) -> Checksum256 {
        sha256(format!("coinopoly/miner/v1|{session}|{index}|{}", owner.value).as_bytes())
    }
    // Direct PSSZ for the separately pinned PWP interface. Neither user
    // input nor a network response selects the destination service or code.
    fn pwp(method: &str, args: Vec<u8>) -> u64 {
        check(
            native_installed(),
            "Expected the reviewed PowerPlay service",
        );
        let bytes = native::call(APP, PWP, MethodNumber::from(method), &args, 0)
            .unwrap_or_else(|why| abort_message_bytes(&why));
        psio::from_pssz::<u64>(&bytes)
            .unwrap_or_else(|_| abort_message("Invalid PowerPlay response"))
    }
    /// @action prove
    /// @brief Verify a live share and immediately assign any native weight to its miner.
    /// @param session Enrolled free game ID.
    /// @param index Zero-based roll index, regardless of who took the turn.
    /// @param hash State hash after the roll.
    /// @param window Active or immediately preceding round.
    /// @param nonce Unsigned decimal work nonce.
    /// @auth Any enrolled participant may prove its own work once for each roll.
    #[action]
    fn prove(session: String, index: u32, hash: String, window: u32, nonce: String) -> u64 {
        let now = time();
        check(
            native_installed(),
            "Native PowerPlay is disabled or unavailable",
        );
        let room = load(&session);
        let i = seat(&room);
        check(room.token == 0, "Expected a free game");
        let award = AwardTable::read()
            .get_index_pk()
            .get(&session)
            .unwrap_or_else(|| abort_message("Missing schedule"));
        check(
            index < award.rounds * room.accounts.len() as u32
                && lower_hex(&hash, 32)
                && window >= award.started / 420
                && window <= now / 420,
            "Invalid share or window",
        );
        let value = nonce
            .parse::<u64>()
            .unwrap_or_else(|_| abort_message("Invalid nonce"));
        let owner = get_sender();
        let challenge = sha256(
            format!(
                "cryptopoly/power/v1|{session}|{hash}|{index}|{}",
                owner.value
            )
            .as_bytes(),
        );
        check(
            nonce == value.to_string()
                && value >> 56 == index as u64
                && (value >> 24) as u32 == u32::from_be_bytes(challenge[..4].try_into().unwrap()),
            "Nonce belongs to another turn",
        );
        let slot = index * room.accounts.len() as u32 + i as u32;
        let shares = ShareTable::read_write();
        if let Some(prior) = shares.get_index_pk().get(&(session.clone(), slot)) {
            check(
                prior.hash == hash && prior.window == window && prior.nonce == value,
                "Seat already proved this roll",
            );
            return prior.weight; // Exact retry, including after game completion.
        }
        check(room.status == "active", "Table is not active");
        if index as usize % room.accounts.len() == i {
            check(
                LegacyShareTable::read()
                    .get_index_pk()
                    .get(&(session.clone(), index))
                    .is_none(),
                "This seat already proved the roll before the upgrade",
            );
        }
        check(
            active_round(window).is_some(),
            "PSI work round closed or unavailable",
        );
        asset(1);
        let scope = miner_scope(&session, index, owner);
        let weight = pwp(
            "proveWork",
            psio::to_pssz(&(scope, challenge, window, owner, value, GAME_BITS)),
        );
        // The game's lower target can yield zero native weight. For a native
        // win, assignment and proof must succeed or roll back together.
        if weight != 0 {
            let credited = pwp("awardWork", psio::to_pssz(&(scope, window, vec![owner])));
            check(credited == weight, "PowerPlay weight assignment mismatch");
        }
        shares
            .put(&Share {
                session: session.clone(),
                index: slot,
                hash,
                window,
                nonce: value,
                weight,
            })
            .unwrap();
        Ui::Changed { session }.emit_public();
        weight
    }

    /// @action award
    /// @brief Compatibility no-op. Native weight is assigned during prove.
    /// @param session Legacy game ID, ignored.
    /// @param window Legacy work round, ignored.
    /// @auth Anyone may call on a native deployment. No weight is moved.
    #[action]
    fn award(session: String, window: u32) -> u64 {
        time();
        check(
            native_installed(),
            "Native PowerPlay is disabled or unavailable",
        );
        let _ = (session, window);
        0
    }

    /// @action attest
    /// @brief Verify a complete signed schedule in batches of eight fixture shares or one native proof list. Only the last batch can settle.
    /// @param session ID of a free enrolled game.
    /// @param hash Digest of the completed game state.
    /// @param balances Final cash credits in seat order.
    /// @param rolls Distinct signed post-roll state hashes in turn order.
    /// @param windows PowerPlay window per proof, ordered first by roll, then by seat.
    /// @param nonces One canonical unsigned decimal nonce per seat for each roll, in the same order.
    /// @param signatures All seats' signatures over the complete results and proof list.
    /// @auth Any participant may relay the signatures. A paid or incomplete table cannot earn OPLY.
    #[action]
    fn attest(
        session: String,
        hash: String,
        balances: Vec<u32>,
        rolls: Vec<String>,
        windows: Vec<u32>,
        nonces: Vec<String>,
        signatures: Vec<String>,
    ) {
        let now = time();
        let mut room = load(&session);
        seat(&room);
        let seats = room.accounts.len();
        check(
            (ALLOWED_NETWORK == PSIDE_FIXTURE || native_installed())
                && room.token == 0
                && (2..=4).contains(&seats)
                && room.joined == mask(seats),
            "All accounts must enroll in a free game",
        );
        let awards = AwardTable::read_write();
        let mut award = awards
            .get_index_pk()
            .get(&session)
            .unwrap_or_else(|| abort_message("Not a free game"));
        let rounds = award.rounds;
        let roll_count = rounds as usize * seats;
        let count = roll_count * seats;
        check(
            rolls.len() == roll_count
                && windows.len() == count
                && nonces.len() == count
                && signatures.len() == seats
                && balances.len() == seats
                && lower_hex(&hash, 32),
            "Complete every scheduled roll with work from every seat",
        );
        check(
            balances.iter().map(|b| *b as u64).sum::<u64>() <= seats as u64 * START_CREDITS as u64,
            "Balances exceed total credits",
        );
        for i in 0..roll_count {
            check(
                lower_hex(&rolls[i], 32) && !rolls[..i].contains(&rolls[i]),
                "Invalid or repeated roll",
            );
        }
        let mut values = Vec::with_capacity(count);
        for i in 0..count {
            check(
                windows[i] >= award.started / 420 && windows[i] <= now / 420,
                "PowerPlay round outside this game",
            );
            let n = nonces[i]
                .parse::<u64>()
                .unwrap_or_else(|_| abort_message("Invalid nonce"));
            check(n.to_string() == nonces[i], "Noncanonical nonce");
            values.push(n);
        }
        let numbers = |x: &Vec<u32>| x.iter().map(u32::to_string).collect::<Vec<_>>().join(",");
        let message = format!(
            "cryptopoly/completed/v2|{session}|{rounds}|{GAME_BITS}|{hash}|{}|{}|{}|{}",
            numbers(&balances),
            rolls.join(","),
            numbers(&windows),
            nonces.join(",")
        );
        let digest = sha256(message.as_bytes());
        let id = cryptopoly_core::hex(&digest);
        if room.status == "settled" {
            check(
                award.completed == id,
                "Different completion already settled",
            );
            return; // concurrent delivery from the other seat
        }
        check(room.status == "active", "Table is not active");
        let work = WorkTable::read_write();
        let start = match work.get_index_pk().get(&id) {
            Some(partial) => partial.checked as usize,
            None => {
                for (key, sig) in room.keys.iter().zip(&signatures) {
                    verify(key, digest, sig);
                }
                0
            }
        };
        let end = if NATIVE_POWER {
            count
        } else {
            (start + WORK_BATCH).min(count)
        };
        for i in start..end {
            let roll = i / seats;
            let player = room.accounts[i % seats].parse::<u64>().unwrap();
            check(
                if NATIVE_POWER {
                    ShareTable::read()
                        .get_index_pk()
                        .get(&(session.clone(), i as u32))
                        .is_some_and(|r| {
                            r.hash == rolls[roll] && r.window == windows[i] && r.nonce == values[i]
                        })
                } else {
                    crate::power::qualifies(
                        &session,
                        &rolls[roll],
                        roll,
                        player,
                        windows[i],
                        values[i],
                    )
                },
                "PowerPlay work is missing, invalid or bound to another roll",
            );
        }
        if end < count {
            work.put(&Work {
                digest: id,
                checked: end as u32,
            })
            .unwrap();
            return;
        }
        work.erase(&id);
        award.completed = id;
        awards.put(&award).unwrap();
        room.hash = hash;
        room.sequence = roll_count as u32;
        room.balances = balances;
        room.responded = mask(seats);
        settle(&mut room);
        record_scores(&room);
        save(room);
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
            room.token != 0 && room.status == "disputed" && now >= room.deadline,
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
            room.token != 0 && room.status == "lobby" && now >= room.deadline,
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

    /// @action winners
    /// @brief Return the verified winning account numbers, all highest on a tie, or none before full free-game settlement.
    /// @param session ID of the enrolled game.
    /// @auth Public read. No transfer or claim happens here.
    #[action]
    fn winners(session: String) -> Vec<String> {
        time();
        load(&session).winners()
    }

    /// @action claim
    /// @brief Withdraw this participant's token allocation once.
    /// @param session The table ID.
    /// @auth Only the participant may withdraw. OPLY goes to that account’s beneficiary-only inbox.
    #[action]
    fn claim(session: String) {
        time();
        let mut room = load(&session);
        check(
            room.status == "settled" || room.status == "cancelled",
            "Payouts not ready",
        );
        let i = seat(&room);
        let issue = room.token == 0;
        if issue {
            check(
                (ALLOWED_NETWORK == PSIDE_FIXTURE || NATIVE_POWER)
                    && room.status == "settled"
                    && AwardTable::read()
                        .get_index_pk()
                        .get(&session)
                        .is_some_and(|a| !a.completed.is_empty()),
                "A completed work certificate is required",
            );
        }
        let token = if issue { oply() } else { room.token };
        let amount = room.payouts[i];
        check(
            amount > 0 && room.claimed & (1 << i) == 0,
            "Nothing to claim",
        );
        room.claimed |= 1 << i;
        save(room);
        if check_asset(token, true) {
            deposit_game_token(token, amount, issue, memo(&session));
            return;
        }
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
