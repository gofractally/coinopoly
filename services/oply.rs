//! Token escrow. Every seat authorizes the same session with its wallet.
//! Only an all-seat checkpoint can change the starting cash distribution.
mod power;
mod statement;
// Apply to every public write, including direct service calls. Normalize a
// bounded copy for matching only. The original text is displayed unchanged.
mod lobby_policy {
    fn fold(c: char) -> char {
        let n = c as u32;
        match c {
            '！'..='～' => ((n - 0xfee0) as u8 as char).to_ascii_lowercase(),
            '\u{1d400}'..='\u{1d6a3}' => (b'a' + ((n - 0x1d400) % 26) as u8) as char,
            '。' | '｡' | '․' | '·' | '•' => '.',
            '∕' | '⁄' | '\\' => '/',
            'а' | 'α' => 'a', 'с' => 'c', 'е' | 'ε' => 'e', 'і' | 'ι' => 'i',
            'о' | 'ο' => 'o', 'р' | 'ρ' => 'p', 'ѕ' => 's', 'х' | 'χ' => 'x',
            'у' => 'y', 'к' => 'k', 'υ' => 'u',
            _ => c.to_ascii_lowercase(),
        }
    }

    fn link(line: &str) -> bool {
        let tight: String = line.chars().filter(|c| {
            !c.is_whitespace() && !"()[]{}<>".contains(*c)
        }).collect();
        if ["//", ":/", "http:", "https:", "hxxp:", "hxxps:", "mailto:", "data:", "javascript:",
            "tel:", "sms:", "tg:", "ipfs:", "www.", "%2e", "&#46;", "xn--", "file:",
            "ftp:", "bitcoin:", "ethereum:", "magnet:", "localhost:", "[::"]
            .iter().any(|s| tight.contains(s)) {
            return true;
        }
        // A bare host has an adjacent alphabetic suffix. For spaced
        // punctuation or a spoken "dot", require a recognizable suffix to
        // avoid treating ordinary sentences and DOT trades as web links.
        let known = "com org net edu gov biz info xyz app io ai dev me gg co uk ru us cc tv ly to link online site shop store fun club games vip top live cloud pro tech world chat space click fi de ca cn eu gl onion crypto eth finance game money social page";
        for part in tight.split(|c: char| !c.is_ascii_digit() && c != '.') {
            let mut octets = 0;
            for number in part.split('.') {
                if number.parse::<u8>().is_ok() {
                    octets += 1;
                    if octets == 4 {
                        return true;
                    }
                } else {
                    octets = 0;
                }
            }
        }
        for (i, sign) in line.match_indices(['.', '@', 'd']) {
            let head = &line[..i];
            let tail = &line[i + 1..];
            if sign == "@" {
                if head.ends_with(char::is_alphanumeric) && tail.starts_with(char::is_alphanumeric) {
                    return true;
                }
            } else if sign == "." && head.ends_with(char::is_alphanumeric)
                && tail.chars().take_while(|c| c.is_alphabetic()).count() >= 2 {
                if head.split_whitespace().last() == Some("mt") && tail.strip_prefix("gox")
                    .is_some_and(|s| s.is_empty() || s.starts_with(char::is_whitespace)) {
                    continue;
                }
                return true;
            } else if !head.trim().is_empty() && (sign == "." || tail.trim_start().starts_with('o')) {
                let squeezed: String = line[i..].chars().filter(|c| {
                    !c.is_whitespace() && !"[](){}".contains(*c)
                }).collect();
                if let Some(rest) = squeezed.strip_prefix('.').or_else(|| squeezed.strip_prefix("dot")) {
                    let label = line[i..].split(|c: char| !c.is_ascii_alphanumeric())
                        .find(|w| !w.is_empty() && *w != "dot").unwrap_or("");
                    // "Nice roll. GG!" and "Trade DOT to me" are ordinary chat.
                    if (sign == "d" || head.ends_with(char::is_alphanumeric)
                        && tail.starts_with(char::is_whitespace))
                        && matches!(label, "gg" | "ai" | "me" | "to" | "us" | "game" | "games" |
                            "top" | "link" | "eth" | "live" | "fun" | "pro" | "click") {
                        continue;
                    }
                    if known.split_ascii_whitespace().any(|tld| tld == label || (rest.starts_with(tld)
                        && !rest[tld.len()..].starts_with(char::is_alphabetic))) {
                        return true;
                    }
                }
            }
        }
        false
    }

    pub fn allowed(text: &str) -> bool {
        let line: String = text.chars().map(fold).filter(|c| !matches!(c,
            '\u{ad}' | '\u{300}'..='\u{36f}' | '\u{200b}'..='\u{200f}' | '\u{2060}' | '\u{feff}'
        )).collect();
        if line.trim().is_empty() || link(&line) || line.contains("f***") || line.contains("sh*t") {
            return false;
        }
        // Phone numbers and long runs of repeated characters.
        if line.split(|c: char| !c.is_ascii_digit() && !" +()-".contains(c))
            .any(|v| v.bytes().filter(u8::is_ascii_digit).count() >= 7) ||
            line.as_bytes().windows(12).any(|w| w.iter().all(|c| *c == w[0])) {
            return false;
        }
        // Also check joined text to catch spaced, punctuated and leet
        // spellings. Keep short ambiguous words on word boundaries.
        let plain: String = line.chars().map(|c| match c {
            '0' => 'o', '1' | '!' | '|' => 'i', '3' => 'e', '4' | '@' => 'a',
            '5' | '$' => 's', '7' => 't', _ => c,
        }).collect();
        let compact: String = plain.chars().filter(char::is_ascii_alphanumeric).collect();
        // Joining every word can turn "cash item" and "always hit" into
        // false positives. Check this sequence only at word starts.
        if compact.contains("shit") && plain.match_indices('s').any(|(i, _)| {
            (i == 0 || !plain[..i].ends_with(char::is_alphabetic)) &&
                plain[i..].chars().filter(char::is_ascii_alphanumeric).take(4).eq("shit".chars())
        }) {
            return false;
        }
        if line.split(|c: char| !c.is_ascii_alphanumeric()).any(|word| matches!(word,
            "ass" | "dick" | "sex" | "nude" | "penis" | "crap" | "slut" | "wtf" | "fck" |
            "boobs" | "naked" | "horny" | "vape" | "cigarettes" | "stfu" | "tits" | "sext" |
            "cock" | "fuk" | "cum" | "piss" | "pissed" | "whore" | "nsfw" | "xxx" | "asshat" |
            "retard" | "fag" | "faggot" | "nigger" | "nigga" | "dildo" | "prick" |
            "shoes" | "shirt" | "shirts" | "hoodie" | "hoodies" | "weed" | "promo"
        )) {
            return false;
        }
        ![
            "fuck", "fukyou", "fckyou", "fuking", "bullshit", "bitch", "asshole", "dumbass", "bastard", "cunt",
            "pussy", "vagina", "sexy", "nudes", "sexting", "porn", "onlyfans", "sexual",
            "blowjob", "handjob", "hentai", "erotic", "kissme", "hookup", "sleepwithme",
            "sendpics", "sendyourpic", "sendyourphoto", "sendmeapic", "sendmeaselfie",
            "sendmepics", "sendaphoto", "sendaselfie", "sendmeaphoto", "sendpictures",
            "howoldareyou", "howoldru", "whatsyourage", "whatisyourage", "whereyoulive",
            "wheredoyoulive", "wheredoyougotoschool", "yourschool", "yourrealname",
            "youraddress", "yourhomeaddress", "yourfullname", "yourlastname", "wheredoyoustay",
            "whatisyourname", "whatsyourname", "yourlocation", "yourphone", "yournumber",
            "youremail", "whereareyoufrom", "whatcity", "whatschool", "privatekey", "seedphrase",
            "phonenumber", "meetme", "privatemessage", "contactme", "callme", "textme",
            "dmme", "pmme", "emailme", "mailme", "snapchat", "whatsapp", "wechat", "telegram",
            "discord", "instagram", "tiktok", "joinmyserver", "followme", "subscribe", "sendmeadm",
            "clickhere", "clickthis", "checkoutmy", "visitmy", "promocode", "coupon", "promotion",
            "discount", "referral", "usemycode", "buynow", "forsaleonline", "ordernow", "joinmychannel",
            "investnow", "myshop", "mystore", "getrich", "freetokens", "freecrypto", "airdrop", "giftcard",
            "freetrial", "freegift", "mywebsite", "limitedtime", "buymycoin", "buymytoken", "earnmoney",
            "giveaway", "freemoney", "guaranteedprofit", "makemoney", "freeshipping",
            "sneakers", "nike", "adidas", "cocacola", "pepsi", "redbull", "iphone", "samsung", "rayban",
            "amazon", "gucci", "airpods", "xbox", "playstation", "ipad", "macbook", "netflix", "nintendo",
            "facebook", "twitter", "youtube", "rolex", "shopify", "spotify", "tesla", "starbucks", "paypal",
            "sunglasses", "earbuds", "headphones", "viagra", "applewatch", "energydrink", "carinsurance",
        ].iter().any(|s| compact.contains(s))
    }
}

#[psibase::service_tables]
pub mod tables {
    /// One disclosed line, checked against the account-confirmed seat.
    #[derive(Debug, Clone, psio::PsszPack, psio::PsszUnpack, psio::PsszView,
             psio::ToPsszSchema, psio::JsonText, psio::Serde)]
    pub struct ChatExplanation {
        pub author: psibase::AccountNumber,
        pub text: String,
        pub context: String,
    }

    #[table(name = "ListingTable", index = 5)]
    #[derive(Debug, Clone, psio::PsszPack, psio::PsszUnpack, psio::PsszView,
             psio::ToPsszSchema, psio::JsonText, psio::Serde)]
    pub struct Listing {
        pub host: u64,
        pub code: String,
        pub seats: u8,
        pub expires: u32,
    }
    impl Listing {
        #[primary_key]
        fn pk(&self) -> u64 {
            self.host
        }
        #[secondary_key(1)]
        fn by_expiry(&self) -> (u32, u64) {
            (self.expires, self.host)
        }
    }

    // Index 6 is reserved for pre-Chat lobby history. Never reuse it.

    #[table(name = "LobbyMessageTable", index = 6)]
    #[derive(Debug, Clone, psio::PsszPack, psio::PsszUnpack, psio::PsszView,
             psio::ToPsszSchema, psio::JsonText, psio::Serde)]
    pub struct LobbyMessage {
        pub id: u64,
        pub author: u64,
        pub time: u32,
        pub text: String,
    }
    impl LobbyMessage {
        #[primary_key]
        fn pk(&self) -> u64 {
            self.id
        }
        #[secondary_key(1)]
        fn by_author(&self) -> (u64, u64) {
            (self.author, self.id)
        }
    }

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
        // The high bit of the registration byte distinguishes sponsored
        // play without work. Existing schedules (1..32) always require work.
        pub fn power(&self) -> bool {
            self.rounds & 128 == 0
        }
        pub fn scheduled(&self) -> u32 {
            self.rounds & !128
        }
        pub fn eligible_at(&self, now: u32) -> bool {
            self.started != 0 && self.scheduled() >= 10 && now.saturating_sub(self.started) >= 600
        }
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
    #[table(name = "ShareTable", index = 10)]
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

    // A deposit belongs to this record until every seat approves exactly
    // the same session. The approved digest is reserved by a unique index.
    #[table(name = "SeatTable", index = 7)]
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
    pub struct PaidTable {
        pub id: String,
        pub seats: u8,
        pub token: u32,
        pub ante: u64,
        pub accounts: Vec<u64>,
        pub deadline: u32,
        pub status: String,
        pub session: String,
        pub confirmed: u8,
        pub claimed: u8,
    }
    impl PaidTable {
        #[primary_key]
        fn pk(&self) -> String {
            self.id.clone()
        }
        #[secondary_key(1)]
        fn by_deadline(&self) -> (u32, String) {
            (self.deadline, self.id.clone())
        }
        #[secondary_key(2)]
        fn by_session(&self) -> String {
            self.session.clone()
        }
    }

    // A participant can always find an unresolved deposit even if the
    // public table has expired or another participant has withdrawn.
    #[table(name = "SeatIndexTable", index = 8)]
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
    pub struct SeatIndex {
        pub account: u64,
        pub id: String,
    }
    impl SeatIndex {
        #[primary_key]
        fn pk(&self) -> (u64, String) {
            (self.account, self.id.clone())
        }
    }

    // Only fully attested games affect this table. Keep zero-net rows so
    // an even result is distinguishable from never having played.
    #[table(name = "ScoreTable", index = 9)]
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
        // Seat order breaks ties for any indivisible remainder. Native
        // mining credit remains independent of the game's standings.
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
    name = "oply",
    tables = "tables",
    ui_events = "oply_core::Ui"
)]
pub mod service {
    use crate::tables::*;
    use oply_core::{
        active_round, block, memo, native_installed, seat_memo, session_id, Ui, APP,
        OPLY_INBOX, OPLY_UNITS, EX, GAME_BITS, NATIVE_POWER, TEST_NETWORK, PWP, START_CREDITS,
        LOBBY_CAPACITY, LOBBY_POST_BYTES, LOBBY_SECONDS, MAX_PENDING_SEATS, SEAT_WINDOW, WINDOW,
        WORK_BATCH,
    };
    use psibase::services::tokens::{Address, Kind, Proxies, Terms, TokenSettings, TransferFlags};
    use tokens_service as tokens;
    use psibase::services::{token_types::{Precision, Quantity, TokenName}, transact, verify_r1};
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
        check(get_service() == APP, "Wrong service");
        block().1
    }
    fn until(now: u32) -> u32 {
        now.checked_add(WINDOW)
            .unwrap_or_else(|| abort_message("Time out of range"))
    }
    /// Advertise a practice table for up to one hour. Zero seats and an empty
    /// code withdraw your own listing. This action has no escrow authority.
    #[action]
    fn listGame(code: String, seats: u8) {
        let now = time();
        let host = get_sender().value;
        check(host != 0, "Sign in to list a game");
        let table = ListingTable::read_write();
        let previous = table.get_index_pk().get(&host);
        let retry = previous.as_ref().map_or(0, |row| {
            if row.seats == 0 {
                row.expires
            } else {
                row.expires.saturating_sub(LOBBY_SECONDS - 10)
            }
        });
        if seats == 0 && code.is_empty() {
            check(previous.is_some_and(|r| r.seats != 0), "No listed game");
            // Unlisting is immediate. Hold only the remaining cooldown.
            if retry > now {
                table.put(&Listing { host, code, seats, expires: retry }).unwrap();
            } else {
                table.erase(&host);
            }
        } else {
            check((2..=4).contains(&seats) && lower_hex(&code, 6), "Invalid practice table");
            check(now >= retry, "Wait 10 seconds between listings");
            if previous.is_none() {
                let oldest = table.get_index_by_expiry().iter().next();
                if let Some(row) = oldest.filter(|r| r.expires <= now) {
                    table.erase(&row.host);
                } else {
                    check(table.get_index_pk().iter().take(LOBBY_CAPACITY).count() < LOBBY_CAPACITY,
                        "The lobby is full. Try again shortly.");
                }
            }
            let expires = now.checked_add(LOBBY_SECONDS).unwrap_or_else(|| abort_message("Time out of range"));
            table.put(&Listing { host, code, seats, expires }).unwrap();
        }
        Ui::LobbyChanged { time: now }.emit_public();
    }

    const CHAT: AccountNumber = AccountNumber::new(psibase::account_raw!("chat"));

    fn room_policy(room: &str, author: AccountNumber, text: &str) {
        check(room == "lobby", "Unknown Coinopoly room");
        check(author.value != 0, "Sign in to post");
        check(text.len() <= LOBBY_POST_BYTES && !text.trim().is_empty()
            && !text.chars().any(|c| c.is_control() || matches!(c, '\u{2028}'..='\u{202e}' | '\u{2066}'..='\u{2069}')), "Enter one line of 1 to 240 UTF-8 bytes");
        check(crate::lobby_policy::allowed(text),
            "Keep lobby chat game-friendly. No links, personal contact, ads or inappropriate language.");
    }

    /// Let Chat enforce the same game rules when posting from another app.
    /// @action checkRoomPost
    /// @param room Public room slug.
    /// @param author Signed author.
    /// @param text Exact message.
    #[action]
    fn checkRoomPost(room: String, author: AccountNumber, text: String) {
        check(get_sender() == CHAT, "Only Chat may check an external post");
        room_policy(&room, author, &text);
    }

    /// Publish in Chat, with the signer as author and this service as owner.
    /// @action postRoom
    /// @param room Public room slug.
    /// @param text Exact trimmed message.
    /// @param proof Message nonce and versioned Vault K1 signature checked by Chat.
    #[action]
    fn postRoom(room: String, text: String, proof: Vec<u8>) {
        let author = get_sender();
        check(text.trim() == text && proof.len() == 84, "Invalid signed lobby message");
        room_policy(&room, author, &text);
        let args = psio::to_pssz(&(room, author, text, proof));
        native::call(APP, CHAT, MethodNumber::from("postAppRoom"), &args, 0)
            .unwrap_or_else(|why| abort_message_bytes(&why));
    }
    /// Verify a disclosed line independently of the lifetime of its table.
    /// @action explainChat
    /// @param proof Canonical VK02 table receipt. Maximum 2048 bytes.
    /// @return The signing account, exact signed text and original session ID.
    #[action]
    fn explainChat(proof: Vec<u8>) -> ChatExplanation {
        check(proof.len() <= 2048, "Table chat proof is too large");
        if proof.get(4..8) == Some(oply_core::TABLE_TAG.as_slice()) {
            let ((_, session, _, id, _, text, signature), body) = oply_core::table_receipt(&proof)
                .unwrap_or_else(|| abort_message("Invalid signed table receipt"));
            let author = AccountNumber::new(id);
            let status = crate::statement::verify_at(author, APP, oply_core::TABLE_CONTEXT, &body, &signature);
            check(status != crate::statement::INVALID, "Invalid table signature");
            return ChatExplanation { author, text, context: oply_core::hex(&session) };
        }
        // Read-only compatibility for reports made before Vault table messages.
        type TableLine = ([u8; 32], u8, [u8; 16], [u8; 64], String);
        let line: TableLine = psio::from_pssz(&proof)
            .unwrap_or_else(|_| abort_message("Invalid table chat proof"));
        check(psio::to_pssz(&line) == proof, "Noncanonical table chat proof");
        let (session, seat, nonce, signature, text) = line;
        check(!text.is_empty() && text.trim() == text && text.encode_utf16().count() <= 360
            && !text.chars().any(|c| c.is_control() || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')),
            "Invalid table chat message");
        let room = load(&oply_core::hex(&session));
        let i = usize::from(seat);
        check(i < room.accounts.len() && i < room.keys.len() && room.joined & (1 << i) != 0,
            "This seat has no confirmed account");
        let author = room.accounts[i].parse::<u64>().unwrap_or(0);
        check(author != 0, "Invalid account");
        // Match the independent per-line signature in receipts.js. No field
        // of the preimage depends on mutable game state or a reporter's name.
        let mut bytes = b"oply/table-chat/v1\0".to_vec();
        bytes.extend(decode(&block().0, 32));
        bytes.extend(session);
        bytes.push(seat);
        bytes.extend(author.to_le_bytes());
        bytes.extend(nonce);
        bytes.extend(text.as_bytes());
        verify_raw(&room.keys[i], sha256(&bytes), signature.to_vec());
        ChatExplanation { author: AccountNumber::new(author), text, context: room.session }
    }

    fn load(id: &String) -> Room {
        check(lower_hex(id, 32), "Invalid table ID");
        RoomTable::read()
            .get_index_pk()
            .get(id)
            .unwrap_or_else(|| abort_message("Unknown table"))
    }
    fn save(room: Room) {
        if room.status == "settled" && room.token != 0 {
            if let Some(stake) = SeatTable::read().get_index_by_session().get(&room.session) {
                let pending = SeatIndexTable::read_write();
                for (i, account) in stake.accounts.iter().enumerate() {
                    if room.payouts[i] == 0 || room.claimed & (1 << i) != 0 {
                        pending.erase(&(*account, stake.id.clone()));
                    }
                }
            }
        }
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
    /// @auth Any account on the current network can initialize the fixed public configuration.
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
            "OPLY · Coinopoly".into(),
            "Free Psibase demo token. No cash value, purchases or prizes.".into(),
            "PLAY ONLY".into(),
        );
        asset(id);
        id
    }

    // Only the beneficiary can withdraw from this inbox. New winnings
    // come from the issuer's unissued address, never from paid deposits.
    // The recipient always comes from a verified room or a signed claim.
    fn deposit_game_token(
        token: u32,
        receiver: AccountNumber,
        amount: u64,
        issue: bool,
        label: String,
    ) {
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
    /// @brief Retired entry point. Free minting is disabled permanently.
    /// @auth No account can request an OPLY allocation through this action.
    #[action]
    fn faucetOply() {
        abort_message("Free minting is disabled")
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
        let current = oply_id() == Some(token_id);
        check(current || legacy_cpl(token_id), "Unknown game token");
        // The sender may become the trustee of a transfer waiting for acceptance.
        check(
            sender != EX && to.trustee != EX && to.beneficiary != EX,
            "OPLY cannot be sent to @ex",
        );
        if current {
            check(
                from.trustee != EX && from.beneficiary != EX,
                "OPLY cannot be sent from @ex",
            );
            // Tokens checks acceptance when a transfer arrives at an own
            // balance. Also guard a beneficiary forwarding pending OPLY
            // straight to another inbox or retiring it before accepting.
            if from.trustee == APP && from.kind == Kind::from(OPLY_INBOX)
                && sender == from.beneficiary && sender != APP
            {
                check(
                    tokens::Wrapper::call().getEscrow(token_id, Address::own(sender)).exists,
                    "Accept OPLY terms first",
                );
            }
        }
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

    // The pinned chain names checkers by all 32 bytes of the stored code
    // hash. The SDK's older Claim names a service. Keep the wire contract
    // explicit in both directions until the SDK contains this definition.
    #[derive(psio::PsszPack, psio::PsszUnpack)]
    struct ChainClaim {
        verifier: Checksum256,
        raw_data: Vec<u8>,
    }

    #[derive(psio::PsszPack, psio::PsszUnpack)]
    struct ChainTransaction {
        tapos: Tapos,
        actions: Vec<Action>,
        claims: Vec<ChainClaim>,
    }

    // One exact order with a session-specific memo. Replay cannot credit another
    // seat or table. A second join for this seat would revert the transaction.
    fn payment(token: u32, ante: u64, expected_memo: String) {
        let payer = get_sender();
        let order = get_current_action();
        let bytes = native::call(get_service(), transact::SERVICE,
            MethodNumber::from("getTransaction"), &psio::to_pssz(&()), 0)
            .unwrap_or_else(|_| abort_message("Cannot read transaction"));
        let tx: ChainTransaction = psio::from_pssz(&bytes)
            .unwrap_or_else(|_| abort_message("Invalid transaction layout"));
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
                args.token_id == token
                    && args.amount.value == ante
                    && args.from == from
                    && args.to == to
                    && args.flags == TransferFlags::NONE
                    && args.terms == Terms::NONE
                    && args.data.is_empty()
                    && args.memo.to_string() == expected_memo
            }),
            "Expected the exact ante directly before join",
        );
        check(
            tokens::Wrapper::call().canReceive(token, from, to) == tokens::RECEIVE_LANDS,
            "Ante must land directly",
        );
    }

    fn paid_table(id: &String) -> PaidTable {
        check(lower_hex(id, 32), "Invalid public table ID");
        SeatTable::read()
            .get_index_pk()
            .get(id)
            .unwrap_or_else(|| abort_message("Unknown public table"))
    }

    fn paid_seat(table: &PaidTable) -> usize {
        let account = get_sender().value;
        table.accounts.iter().position(|a| *a == account)
            .unwrap_or_else(|| abort_message("No paid seat for this account"))
    }

    fn save_stake(table: &PaidTable, now: u32) {
        SeatTable::read_write().put(table).unwrap();
        Ui::LobbyChanged { time: now }.emit_public();
    }

    /// @action stakeSeat
    /// @brief Create or join a paid public table in payment order. The host occupies seat one.
    /// @param id Fresh 64-character lowercase hexadecimal table ID.
    /// @param seats Total number of seats, including the host, from two to four.
    /// @param token Token selected for every deposit.
    /// @param ante Deposit in the token's smallest units.
    /// @param create True only when the sender creates and funds the first seat.
    /// @auth The sender must have transferred the exact ante to escrow immediately before this action.
    #[action]
    fn stakeSeat(id: String, seats: u8, token: u32, ante: u64, create: bool) {
        let now = time();
        let payer = get_sender().value;
        check(payer != 0 && payer != APP.value, "Invalid seat account");
        check(lower_hex(&id, 32), "Invalid public table ID");
        check((2..=4).contains(&seats), "Choose 2 to 4 seats");
        // The browser credential and payout protocol reserves exact integer
        // arithmetic for four seats even when fewer accounts are playing.
        check(token != 0 && (1..=(1u64 << 51) - 1).contains(&ante), "Invalid public ante");
        let mut table = if create {
            let tables = SeatTable::read();
            check(
                tables.get_index_pk().get(&id).is_none()
                    && tables.get_index_by_session().get(&id).is_none()
                    && RoomTable::read().get_index_pk().get(&id).is_none(),
                "Public table ID already used",
            );
            // A closed table or a passed deadline frees the listing slot
            // even when its depositors have not yet claimed their refunds.
            let open = tables.get_index_by_deadline()
                .range((now.saturating_add(1), String::new())..)
                .take(LOBBY_CAPACITY).count();
            check(open < LOBBY_CAPACITY, "The public table list is full");
            PaidTable {
                id: id.clone(),
                seats,
                token,
                ante,
                accounts: Vec::new(),
                deadline: now.checked_add(SEAT_WINDOW)
                    .unwrap_or_else(|| abort_message("Time out of range")),
                status: "open".into(),
                // A unique key outside the digest namespace until the first
                // confirmation. The public view reports no session yet.
                session: format!(":{id}"),
                confirmed: 0,
                claimed: 0,
            }
        } else {
            let table = paid_table(&id);
            check(
                table.status == "open" && now < table.deadline && table.accounts.len() < seats as usize,
                "Public table closed, full or expired",
            );
            check(
                (table.seats, table.token, table.ante) == (seats, token, ante),
                "Public table terms changed",
            );
            check(!table.accounts.contains(&payer), "Seat already funded");
            table
        };
        let pending = SeatIndexTable::read_write();
        let count = pending.get_index_pk()
            .range((payer, String::new())..=(payer, "f".repeat(64)))
            .take(MAX_PENDING_SEATS).count();
        check(count < MAX_PENDING_SEATS, "Claim or finish a previous public table first");
        asset(token);
        payment(token, ante, seat_memo(&id));
        table.accounts.push(payer);
        if table.accounts.len() == seats as usize {
            table.status = "full".into();
            table.deadline = until(now);
        }
        pending.put(&SeatIndex { account: payer, id }).unwrap();
        save_stake(&table, now);
    }

    /// @action activate
    /// @brief Confirm one complete set of game terms. The last confirmation starts the funded game.
    /// @param id Public table ID.
    /// @param network The active chain ID in lowercase hexadecimal.
    /// @param accounts Exactly the funded accounts in original payment order.
    /// @param token Token of the deposits.
    /// @param ante Amount already paid per seat.
    /// @param keys Compressed public keys in seat order.
    /// @param commitments Independent seed commitments in seat order.
    /// @param nonce The shared session nonce.
    /// @auth Each depositor must independently confirm identical terms within five minutes of filling.
    #[action]
    fn activate(
        id: String,
        network: String,
        accounts: Vec<String>,
        token: u32,
        ante: u64,
        keys: Vec<String>,
        commitments: Vec<String>,
        nonce: String,
    ) {
        let now = time();
        let mut table = paid_table(&id);
        check(
            table.status == "full" && table.claimed == 0 && now < table.deadline,
            "Table is not awaiting activation",
        );
        let bit = 1 << paid_seat(&table);
        check(table.confirmed & bit == 0, "Already confirmed");
        check(
            table.token == token && table.ante == ante
                && table.accounts.len() == table.seats as usize
                && table.accounts.iter().map(u64::to_string).eq(accounts.iter().cloned()),
            "Use the paid roster, token and ante",
        );
        asset(token);
        let mut room = room_terms(network, accounts, token, ante, keys, commitments, nonce, now);
        let tables = SeatTable::read();
        check(
            RoomTable::read().get_index_pk().get(&room.session).is_none()
                && tables.get_index_pk().get(&room.session).is_none(),
            "Session already used",
        );
        if table.confirmed == 0 {
            check(
                tables.get_index_by_session().get(&room.session).is_none(),
                "Session already reserved",
            );
            table.session = room.session.clone();
        } else {
            check(table.session == room.session, "Seat confirmations disagree");
        }
        table.confirmed |= bit;
        if table.confirmed == mask(table.accounts.len()) {
            table.status = "active".into();
            table.deadline = 0;
            room.joined = table.confirmed;
            room.status = "active".into();
            room.deadline = 0;
            save(room);
        }
        save_stake(&table, now);
    }

    /// @action refundSeat
    /// @brief Withdraw before a table fills, or reclaim your deposit after the activation deadline.
    /// @param id The public table ID shown when paying.
    /// @auth Only the depositor can collect their own unclaimed ante. The first withdrawal closes the table.
    #[action]
    fn refundSeat(id: String) {
        let now = time();
        let mut table = paid_table(&id);
        let bit = 1 << paid_seat(&table);
        check(table.claimed & bit == 0, "Seat already refunded");
        check(
            matches!(table.status.as_str(), "open" | "cancelled")
                || (table.status == "full" && now >= table.deadline),
            "The game is active or still awaiting confirmations",
        );
        table.status = "cancelled".into();
        table.deadline = 0;
        table.claimed |= bit;
        save_stake(&table, now);
        SeatIndexTable::read_write().erase(&(get_sender().value, id.clone()));
        release_tokens(table.token, table.ante, false, seat_memo(&id));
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
    /// @param network The active chain ID in lowercase hexadecimal.
    /// @param accounts Two to four distinct numeric account strings.
    /// @param token Zero distinguishes this table from every paid asset.
    /// @param ante Fixed virtual allocation of 100000 hundredths per participant.
    /// @param keys Each participant's compressed ephemeral P-256 public key.
    /// @param commitments Independent salted seed commitments.
    /// @param nonce Fresh table nonce.
    /// @param rounds Scheduled turns per player, 1 through 32. Add 128 for play without work.
    /// @auth Each player signs for their own seat. No Wallet payment or token acceptance is required.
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
            (2..=4).contains(&accounts.len())
                && token == 0
                && ante == OPLY_UNITS
                && (1..=32).contains(&(rounds & !128)),
            "Invalid free game terms",
        );
        if rounds & 128 == 0 {
            check(
                TEST_NETWORK || active_round(0).is_some(),
                "No authenticated PSI PowerPlay round on this network",
            );
            if NATIVE_POWER {
                asset(1);
            }
        }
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

    fn room_terms(
        network: String,
        accounts: Vec<String>,
        token: u32,
        ante: u64,
        keys: Vec<String>,
        commitments: Vec<String>,
        nonce: String,
        now: u32,
    ) -> Room {
        let n = accounts.len();
        check(
            network == block().0 && lower_hex(&nonce, 32),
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
        Room {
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
        }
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
        let proposed = room_terms(network, accounts, token, ante, keys, commitments, nonce, now);
        let public = SeatTable::read();
        check(
            public.get_index_pk().get(&proposed.session).is_none()
                && public.get_index_by_session().get(&proposed.session).is_none(),
            "Session reserved for a public table",
        );
        let mut room = RoomTable::read()
            .get_index_pk()
            .get(&proposed.session)
            .unwrap_or(proposed);
        let bit = 1 << seat(&room);
        check(
            room.status == "lobby" && now < room.deadline,
            "Lobby expired or already started",
        );
        check(room.joined & bit == 0, "Already funded");
        if token == 0 {
            // The app allocates 1,000 virtual credits per player in Room.
            // Enrollment creates no token, deposit or player balance.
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
            payment(room.token, room.ante, memo(&room.session));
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
        verify_raw(key, digest, decode(sig, 64));
    }
    fn verify_raw(key: &str, digest: Checksum256, signature: Vec<u8>) {
        const DER: [u8; 26] = [
            0x30, 0x39, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06,
            0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x22, 0x00,
        ];
        let db = KvHandle::new(DbId::Native, &[], KvMode::Read);
        let code = kv_get::<CodeRow, _>(&db, &code_key(verify_r1::SERVICE))
            .unwrap_or_else(|_| abort_message("Invalid verify-r1 code record"))
            .unwrap_or_else(|| abort_message("Missing verify-r1 service"));
        check(code.codeNum == verify_r1::SERVICE && code.codeHash != [0; 32]
            && code.flags & CodeRow::IS_VERIFY != 0, "Invalid verify-r1 service");
        let claim = ChainClaim {
            verifier: code.codeHash,
            raw_data: [DER.to_vec(), decode(key, 33)].concat(),
        };
        let reply = native::call(get_service(), verify_r1::SERVICE,
            MethodNumber::from("verifySys"), &psio::to_pssz(&(digest, claim, signature)), 0)
            .unwrap_or_else(|_| abort_message("Invalid settlement signature"));
        check(
            reply.as_slice() == [1],
            "The verifier did not accept the settlement signature",
        );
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

    // All seats signed the balances. Split only a qualified, positive
    // total, using the same largest-remainder rounding as a paid game.
    fn settle_free(mut room: Room, eligible: bool, power: bool) {
        let seats = room.accounts.len();
        check(
            room.token == 0 && room.ante == OPLY_UNITS && room.status == "active"
                && room.joined == mask(seats) && room.claimed == 0,
            "Expected a fully enrolled free game",
        );
        room.responded = mask(seats);
        if !eligible || room.balances.iter().all(|b| *b == 0) {
            // Seal the result permanently. Neither a late replay nor the
            // equal-refund fallback for paid games can issue these credits.
            room.status = "settled".into();
            room.deadline = 0;
            room.payouts = vec![0; seats];
            save(room);
            return;
        }
        settle(&mut room);
        let mut deliveries = Vec::with_capacity(seats);
        for (i, (&amount, id)) in room.payouts.iter().zip(&room.accounts).enumerate() {
            if amount > 0 {
                room.claimed |= 1 << i; // delivered to inbox, not collected in Wallet
                deliveries.push((AccountNumber::new(id.parse::<u64>().unwrap()), amount));
            }
        }
        // Store the replay guard before the transfer hook re-enters. A
        // failed delivery rolls back every transfer, score and table write.
        let note = memo(&room.session);
        if power {
            record_scores(&room);
        }
        save(room);
        let token = create_oply();
        for (receiver, amount) in deliveries {
            deposit_game_token(token, receiver, amount, true, note.clone());
        }
    }

    // The rounded payouts sum to the original pot, so these deltas sum to zero.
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
            award.power() && index < award.scheduled() * room.accounts.len() as u32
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
    /// @brief Verify the entire signed game and deliver qualifying allocations directly to pending OPLY inboxes.
    /// @param session ID of a free enrolled game.
    /// @param hash Digest of the completed game state.
    /// @param balances Final normalized credits in seat order. All zeros waive the award.
    /// @param rolls Distinct signed post-roll state hashes in turn order.
    /// @param windows PowerPlay windows in roll then seat order, or empty if registered without work.
    /// @param nonces Canonical unsigned decimal nonces in the same order, or empty without work.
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
            room.token == 0
                && (2..=4).contains(&seats)
                && room.joined == mask(seats),
            "All accounts must enroll in a free game",
        );
        let awards = AwardTable::read_write();
        let mut award = awards
            .get_index_pk()
            .get(&session)
            .unwrap_or_else(|| abort_message("Not a free game"));
        let rounds = award.scheduled();
        let power = award.power();
        check(
            !power || TEST_NETWORK || native_installed(),
            "Native PowerPlay is disabled or unavailable",
        );
        let roll_count = rounds as usize * seats;
        let count = if power { roll_count * seats } else { 0 };
        let bits = if power { GAME_BITS } else { 0 };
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
            "cryptopoly/completed/v2|{session}|{rounds}|{bits}|{hash}|{}|{}|{}|{}",
            numbers(&balances),
            rolls.join(","),
            numbers(&windows),
            nonces.join(",")
        );
        let digest = sha256(message.as_bytes());
        let id = oply_core::hex(&digest);
        if room.status == "settled" {
            check(
                award.completed == id,
                "Different completion already settled",
            );
            return; // concurrent delivery from the other seat
        }
        check(room.status == "active", "Table is not active");
        let work = WorkTable::read_write();
        // A proof batch first relayed too soon cannot qualify by delaying
        // the remaining batches. The counter uses at most 512 slots.
        const TOO_SOON: u32 = 1 << 31;
        let mut eligible = award.eligible_at(now);
        let start = match work.get_index_pk().get(&id) {
            Some(partial) => {
                eligible &= partial.checked & TOO_SOON == 0;
                (partial.checked & !TOO_SOON) as usize
            }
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
                checked: end as u32 | if eligible { 0 } else { TOO_SOON },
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
        settle_free(room, eligible, power);
    }

    /// @action submit
    /// @brief Verify a unanimous checkpoint. Newer evidence resets confirmations and opens a fresh five-minute window. A closing proof settles immediately.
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
        // A signed genesis may start a dispute on a fresh table. Once a
        // claim exists, even an unsigned opening at zero, only an actual
        // successor can replace it or restart the clock.
        check(
            sequence > room.sequence
                || (room.status == "active" && room.hash.is_empty() && room.sequence == 0),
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
            // A signature on a game move does not acknowledge a later
            // settlement claim. Only its submitter has confirmed this one.
            room.responded = 1 << i;
            room.status = "disputed".into();
            room.deadline = until(now);
        }
        save(room);
    }

    /// @action respond
    /// @brief Open a dispute at equal starting balances before any checkpoint has been submitted.
    /// @param session The table ID.
    /// @auth Only a seated player may open a dispute. Use confirm to acknowledge an existing claim.
    #[action]
    fn respond(session: String) {
        let now = time();
        let mut room = load(&session);
        open(&room, now);
        let bit = 1 << seat(&room);
        check(room.responded & bit == 0, "Already responded");
        check(
            room.status == "active" && room.sequence == 0 && room.hash.is_empty()
                && room.balances.iter().all(|b| *b == START_CREDITS),
            "Confirm the current claim by sequence and hash",
        );
        room.responded = bit;
        room.status = "disputed".into();
        room.deadline = until(now);
        save(room);
    }

    /// @action confirm
    /// @brief Acknowledge exactly the displayed settlement claim without changing its deadline.
    /// @param session The funded game session.
    /// @param sequence Current disputed action number. The starting claim is zero.
    /// @param hash Exact current state hash, or empty for an unsigned starting claim.
    /// @auth Each seated account must acknowledge the current claim before the deadline to share in its payout.
    #[action]
    fn confirm(session: String, sequence: u32, hash: String) {
        let now = time();
        let mut room = load(&session);
        open(&room, now);
        let bit = 1 << seat(&room);
        check(room.status == "disputed", "No claim to confirm");
        check(
            sequence == room.sequence && hash == room.hash,
            "Stale or conflicting claim",
        );
        check(room.responded & bit == 0, "Already confirmed this claim");
        room.responded |= bit;
        // Even unanimous acknowledgments must leave the full opportunity
        // for later signed evidence. Only an explicit signed exit closes early.
        save(room);
    }

    /// @action finalize
    /// @brief After 300 seconds without newer evidence, allocate the pot among seats that confirmed this claim.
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
    /// @brief Withdraw a paid table allocation or a legacy unpaid award once.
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
        // Pre-upgrade completions recorded allocations without issuing
        // OPLY until claim. Preserve their unpaid amounts exactly as signed.
        // New awards already have each positive payout bit set by attest.
        let issue = room.token == 0;
        if issue {
            check(
                (TEST_NETWORK || NATIVE_POWER)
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
        release_tokens(token, amount, issue, memo(&session));
    }

    // Reuse the ordinary withdrawal path. Refunding a seat can only return
    // already deposited units, never issue a reward or pay another account.
    fn release_tokens(token: u32, amount: u64, issue: bool, note: String) {
        if check_asset(token, true) {
            deposit_game_token(token, get_sender(), amount, issue, note);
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
            Memo::try_from(note).unwrap(),
            vec![],
            TransferFlags::NONE,
            Terms::NONE,
        );
    }
}
