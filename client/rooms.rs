//! Chat public room client. The calling plugin signs after Chat reviews the line.
//! Pair this binding with the standard Vault statement helper.
#![allow(dead_code)]
use psibase_client_plugin::{self as pcp, host, live::Live, method, Error, Remote, Result};
use psio::{PsszPack, PsszUnpack};

pub const LIVE: &[u8; 4] = b"AR01";
pub const SERVICE: &str = "chat";

#[derive(Clone, Debug, PartialEq, PsszPack, PsszUnpack)]
pub struct Message {
    pub id: u64,
    pub author: String,
    pub via: String,
    pub sent: u32,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, PsszPack, PsszUnpack)]
pub struct Page {
    pub exists: bool,
    pub closed: bool,
    pub messages: Vec<Message>,
}

pcp::interface! {
    pub trait Api = "chat.rooms" {
        /// Review an own-room post before the calling app asks Vault to sign.
        fn prepare_room_post(room: String, text: String);
    }
}

/// Subscribe without joining or creating anything. Dropping the stream
/// cancels Chat's node subscription, including any in-flight snapshot.
pub fn messages(owner: &str, room: &str) -> pcp::Stream<Live> {
    let mut query = LIVE.to_vec();
    query.extend(psio::to_pssz(&(owner.to_string(), room.to_string())));
    pcp::live::open(SERVICE, query)
}

/// No author or owner argument. The host signs only the calling app's
/// postRoom(room, text, proof) action. Its service checks app policy and forwards
/// the signed post to chat::postAppRoom, which atomically ensures the room.
pub async fn get_or_create_post(room: String, text: String) -> Result<String> {
    let account = host::user();
    let chain = host::chain();
    if account.is_empty()
        || host::origin() != host::service()
        || host::sender() != pcp::envelope::view_address(&host::service())
    {
        return Err(Error::new("Post from the app's own signed-in view"));
    }
    let text = text.trim().to_owned();
    api::Proxy(Remote::new(SERVICE).timeout(0))
        .prepare_room_post(room.clone(), text.clone())
        .await?;
    if host::user() != account || host::chain() != chain {
        return Err(Error::new("Account or network changed"));
    }
    let app = host::service();
    let proof = crate::statement::public_line(&app, &room, &app, 0, &text).await?;
    if proof.len() != 84 || host::user() != account || host::chain() != chain {
        return Err(Error::new("Could not sign the post with the selected account"));
    }
    let mut tx = host::transaction();
    tx.add(method!("postRoom"), psio::to_pssz(&(room, text, proof)));
    Ok(tx.submit().await?.id.map(psio::to_hex_lower).unwrap_or_default())
}
