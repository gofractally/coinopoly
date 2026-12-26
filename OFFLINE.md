# Play in Home

[Open the local Home preview](http://home.cpl.localhost:4876/@cryptopoly/) in Chrome. When the server is stopped, put **Open Cryptopoly in Home.command** beside **Cryptopoly-Home.zip** and run the command on a Mac with Node.js 22.13 or newer. The preview uses disposable accounts and a test ledger. Nothing here transfers real tokens or mines real PSI.

## Set up this device

1. Install **Home** from the browser’s app menu. Open Cryptopoly inside the installed Home window once while connected. Keep the same browser profile and network address.
2. Click the checkmark beside the full-screen control. Wait for **Offline ready**. Each player who plans to use the device should open the game once in Home with their own account.
3. For a larger board, use the four-corners button and choose **Allow once** in Home. The account button at the upper right restores the toolbar. Escape also works when the board has focus and no dialog is open.
4. When the network is unavailable, reopen Home. The game link resumes the last signed solo position. From the offline Home screen, choose a saved profile and **Play Cryptopoly**. To switch profiles, first choose **Back to Home**.

Home remembers successful sign-ins and confirmed acting paths. It shows who is acting for whom in its own selector. Only the effective name goes to the game. A cached name is a label. Signing in again, sending funds, issuing invitations by name, earning rewards and changing roles require the connected services. Signing out clears automatic selection. **Forget** removes a saved path. A confirmed key removal also drops dependent paths. An unavailable key check preserves the last known profile until the next successful check.

## Local games for 2–4 people

Connect the players to the same Wi-Fi or wired network. Internet access is unnecessary once everyone has the cached game. The Mac preview addresses point to that computer only. For another computer, install the same preview there or prepare the same HTTPS deployment on each device.

1. Choose **New game → Host LAN**. In a connected window choose **New game → Play on the local network** first. Set the number of players, rounds, nickname and piece.
2. Select **Create invites**. Give each guest a different invite using **Save file** and local file sharing or copy and paste. Keep the codes private. They contain local connection information and expire after 15 minutes.
3. Each guest chooses **Join LAN**, opens the invite file or pastes the code, and returns the generated answer. On the host, open or paste each answer and click **Connect guest**.
4. Wait for the WebRTC links, check the roster and use table chat. Everyone chooses **Ready up** and confirms the practice terms. Each player starts with 1,000 simulated credits. Names are unverified. LAN games have no wallet, points, voice, mining or leaderboard credit.

Leave the windows open for the duration of a multiplayer game. If the local links fail, check the browser’s local-network permission and use a network that allows devices to communicate with one another. Blocking multicast name resolution or isolating clients on guest Wi-Fi can prevent direct links. New invites require new answers.

## Storage and updates

Home caches its own shell. Cryptopoly precaches its isolated practice frame at `/__offline__/` on the game origin. The frame has no Home account or wallet bridge. Its service worker checks the compiled assets and serves no transaction, account or peer requests. A reconnect keeps the local frame isolated. Return to Home to reopen connected account features.

A solo game keeps one signed checkpoint per effective account, with its practice keys and future dice material in browser storage. These are separate from account keys. Local profiles are not a privacy boundary between people sharing a browser profile. Starting another solo game replaces the save. Settling clears it. A LAN game leaves the solo save alone. Clearing site data or storage eviction can remove cached files and progress. Open Home and the game while connected after an update.

For regression testing, `tests/lan-browser.mjs` checks 2–4 player sessions. `tests/solo-save.test.mjs` covers checkpoint recovery. The separate legacy solo test harness is still available for developers under `tools/pwa.mjs`.

## Older PsiDE Cargo exporters

If the site export lacks the Home practice frame, run `node tools/home-offline.mjs /absolute/path/to/sdk /new/output/directory` from the release's source snapshot. Deploy those five files under `site/__offline__/` alongside the verified site. Compile a second time from the same source and compare all five outputs before release. The worker uses the current same-origin session to fetch the four integrity-pinned static files on a private chain. The separate standalone PWA continues to omit credentials. The practice entry imports neither the wallet nor the Home peer adapter.

For a site-only App Store release, run `node BUILT/source/tools/home-site.mjs FRAME VERIFIED_ZIP NEW_FOLDER` after verifying the release and the practice frame. The helper includes the peer message schema from the verified source when an older exporter omits it from the site. Check that Home can read `/message-schema` on the game origin before testing named invitations.

Cryptopoly registers the practice frame through Home’s shared offline app launcher. A small copy of your public Profiles picture stays on the game origin, scoped to your selected account. This local thumbnail is separate from signed history and model requests. If you remove the picture, opening the game online refreshes the icon. If you have no saved picture, the game draws your Psibase robot locally. Verified opponents’ public pictures remain in memory for their table. The app never contacts an external avatar service.

On older shells, open the practice page at `/__offline__/index.html` on the game origin while signed in, then bookmark it. Use the standalone HTML file where the browser does not support service workers.
