# Play in Home

[Open the local Home preview](http://home.alice.localhost:4920/@oply/) in Chrome. When the server is stopped, put **Open Coinopoly in Home.command** beside **Coinopoly-Home.zip** and run the command on a Mac with Node.js 22.13 or newer. The preview uses disposable accounts and a test ledger. Nothing here transfers real tokens or mines real PSI.

## Set up this device

1. Install **Home** from the browser’s app menu. Open Coinopoly inside the installed Home window once while connected. Keep the same browser profile and network address.
2. Click the checkmark beside the full-screen control. Wait for **Offline ready**. Each player who plans to use the device should open the game once in Home with their own account.
3. For a larger board, use the four-corners button and choose **Allow once** in Home. The account button at the upper right restores the toolbar. Escape also works when the board has focus and no dialog is open.
4. When the network is unavailable, reopen Home. Choose a saved profile and **Play Coinopoly**. Select **Resume solo game** for your last signed position. You can also set up a new game or use **Local network**. To switch profiles, first choose **Back to Home**.

Home remembers successful sign-ins and confirmed acting paths. It shows who is acting for whom in its own selector. Only the effective name goes to the game. A cached name is a label. Signing in again, sending funds, issuing invitations by name, earning rewards and changing roles require the connected services. Signing out clears automatic selection. **Forget** removes a saved path. A confirmed key removal also drops dependent paths. An unavailable key check preserves the last known profile until the next successful check.

## Keeping a signed-in table open

If the node becomes unreachable during a game, leave both windows open. Players who already exchanged signed messages can keep chatting over the existing WebRTC connection while Vault has their verified keys available. Coinopoly checks every message before displaying it. A missing key, a locked Vault or an account change can interrupt text chat. Reconnect before using the public lobby, submitting a report or starting a new invitation.

## Local games for 2–4 people

Connect the players to the same Wi-Fi or wired network. Internet access is unnecessary once everyone has the cached game. The Mac preview addresses point to that computer only. For another computer, install the same preview there or prepare the same HTTPS deployment on each device.

1. Choose **New game → Host LAN**. In a connected window choose **New game → Play on the local network** first. Set the number of players, rounds, nickname and piece.
2. Select **Create invites**. Give each guest a different invite using **Save file** and local file sharing or copy and paste. Keep the codes private. They contain local connection information and expire after 15 minutes.
3. Each guest chooses **Join LAN**, opens the invite file or pastes the code, and returns the generated answer. On the host, open or paste each answer and click **Connect guest**.
4. Wait for the WebRTC links and check the roster. Guest tables support game commands only. Text chat requires a signed-in account invitation. Everyone chooses **Ready up** and confirms the practice terms. Each player starts with 1,000 simulated credits. Names are unverified. LAN games have no wallet, points, voice, mining or leaderboard credit.

Leave the windows open for the duration of a multiplayer game. If the local links fail, check the browser’s local-network permission and use a network that allows devices to communicate with one another. Blocking multicast name resolution or isolating clients on guest Wi-Fi can prevent direct links. New invites require new answers.

## Storage and updates

Home caches its own shell. Coinopoly precaches its isolated practice frame at `/__offline__/` on the game origin. The frame has no Home account or wallet bridge. Its service worker checks the compiled assets and serves no transaction, account or peer requests. A reconnect keeps the local frame isolated. Return to Home to reopen connected account features.

A solo game keeps one signed checkpoint per effective account, with its practice keys and future dice material in browser storage. These are separate from account keys. Local profiles are not a privacy boundary between people sharing a browser profile. Starting another solo game replaces the save. Settling clears it. A LAN game leaves the solo save alone. Clearing site data or storage eviction can remove cached files and progress. Open Home and the game while connected after an update.

A small copy of your public Profiles picture stays on the game origin, scoped to your selected account. This local thumbnail is separate from signed history and model requests. If you remove the picture, opening the game online refreshes the icon. The Accounts plugin supplies the robot behind each picture. When Accounts is unavailable, the game shows your saved picture or a silhouette. Verified opponents’ public pictures remain in memory for their table. The app never contacts an external avatar service.

## How solo saves work

The browser stores the original signing keys and dice seeds once for each local game. A normal turn adds one signed move and updates a small checkpoint in the same IndexedDB transaction. A dice-chain renewal also adds a private seed record. Opening the launch screen reads only the checkpoint for a game in this format.

Resuming loads the signed moves in sequence and runs the same roster, signature, dice renewal and final state checks. A tab with an older checkpoint cannot overwrite a newer turn or erase a replacement game. If an update fails, play can continue with a warning and the last complete save remains available.

Existing single-record saves remain readable. After a successful restore, the next signed move converts the old save and commits the new move atomically. Close older tabs before updating. The previous version of the app cannot open a database upgraded to version 2.
