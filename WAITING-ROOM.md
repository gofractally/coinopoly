# Private waiting rooms

Choose **New game → Invite**. Enter one to three other accounts, separated by commas or spaces, or pick contacts. The host occupies the first seat. For the disposable launcher use two to four different views of the same running ledger. Its accounts are Alice, Bob, Carol and Door. Anyone with access to that local server can use its test identities.

## From invitation to the first roll

1. **Join room.** Review the host and proposal. An invitation expires in 90 seconds. Accepting starts private WebRTC setup and may reveal network details to other players. Every pair must connect. If someone declines, disconnects during setup or changes accounts, start a new invitation.
2. **Ready up.** Check each player, assigned piece, round count, token, amount per seat and total. Readiness fixes your choice for this room. No payment or proof search starts here.
3. **Confirm individually.** After everyone is ready, choose the action for the table type below. Your browser requests fresh signed replies from every other browser before it proceeds. A missing reply times out after eight seconds.
4. **Start.** Play begins after every seat confirms, the ledger confirms any required enrollments or payments, and every seat signs the starting position.

| Table | What you authorize |
| --- | --- |
| Free practice | Simulated stakes. No token transfers and no rewards. |
| Ranked OPLY · PoWeR Play | No ante. Each account must opt in. Everyone mines every signed roll together, including other players’ turns. Completing every scheduled turn and signing all proofs can earn a proportional share of 1,000 OPLY per seat. |
| Funded | A separate wallet approval for your exact ante. Check the token ID, issuer and precision. Balance access and contact access are separate choices. |

**PoWeR Play is optional.** The game adjusts CPU use while you play. Up to six workers per player may increase heat and battery drain. The table can keep moving while proofs are pending. You can pause and resume. Stopping before completion cancels OPLY for the table. Each miner keeps native weight already credited. Keep all tabs open through final signatures and settlement. On a verified finish, each account’s leaderboard score changes by its payout minus 1,000 OPLY. Free minting is available separately in **OPLY ranks**. Minting, transfers and collections never affect the score. The supplied fixture issues test OPLY only. Native PSI rewards require a separately configured network, an upgraded PoWer Play service, an eligible proof and a funded round. See [how rewards are verified](PROTOCOL.md#optional-proof-of-work).

## Conversation

Table chat uses the ordered WebRTC channels. The app limits messages to 360 characters and eight messages per four seconds per sender, displays plain text and keeps the latest 100 entries in memory. Conversation stays out of game signatures, exports and AI requests.

**Join voice** requests microphone access separately. Each pair uses one audio transceiver. Leaving stops local capture. Coinopoly requests no video and does not record or transcribe. A peer could record independently. Microphone failure leaves text and game controls available. You can add another verified player to Contacts from the room. The local launcher uses a temporary contact list.

## If someone disconnects

A failed connection blocks new approvals. A wallet request already approved can still complete. Check the ledger before starting another table. In a funded game, save a backup before paying. If the lobby never fills, cancellation becomes available after 300 seconds. After funding, use the last signed checkpoint to settle or start the five-minute dispute process. Every seat must respond on the ledger to remain eligible in a dispute.

The room has no replacement players, automatic reconnection or host migration. A funded backup restores settlement options only. Free work has no deposit to recover and requires a completed game. See [named invitations](INVITATIONS.md) and [funded recovery](PROTOCOL.md#funded-exit-and-recovery).

For browser checks on a fresh disposable launcher, `node tests/room-ui.mjs 4873` covers two seats and `node tests/group-ui.mjs 4873 "" practice 4` covers four. Substitute the launcher's actual port. The scripts use Chrome, Playwright Core and synthetic audio.
