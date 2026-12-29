# The founder portraits

The first six portraits show Bytemaster, Vitalik, Adam Back, Toly, coblee and an anonymous symbol for Satoshi. The next six portraits show Brendan Blumer, Charles Hoskinson and Brock Pierce along with Gavin Andresen, Pieter Wuille and Gavin Wood. The fourth row shows [Juan Benet](https://research.protocol.ai/authors/juan-benet/), [Tavonia Evans](https://www.raconteur.net/finance/how-i-became-a-crypto-founder), [Obi Nwosu](https://squaremile.com/culture/black-history-month-meet-the-founders/) and [Olaoluwa Osuntokun](https://lightning.engineering/team/). [Shawn Wilkinson](https://www.blackventures.org/blackleaders/shawn-wilkinson) rounds out the lineup, using a [conference portrait](https://2018.tabconf.com/) as a likeness reference. The portraits are fictional caricatures. The people depicted did not supply the dialogue or direct the bots. Each profile in [founders.js](src/founders.js) links to sources for the historical milestones.

The built-in OpenAI image generator produced the static artwork. The release embeds a four-column JPEG sheet in [portraits.js](src/portraits.js) for offline use. CSS selects one cell at a time. The board pieces are separate game assets.


Several of the original illustrations use published photographs as likeness references. The photos are not packaged. Bytemaster follows the [Daniel Larimer portrait](https://usethebitcoin.com/crypto-personalities/all-you-need-to-know-about-daniel-larimer-the-cto-of-block-one/). Other references include [Vitalik Buterin](https://decrypt.co/230623/polymarket-raises-70-million-with-backing-from-vitalik-buterin-and-peter-thiel-fund), [Anatoly Yakovenko](https://en.bloomingbit.io/people?seq=74) and [Charlie Lee](https://www.businessinsider.com/litecoin-founder-charlie-lee-on-bitcoin-and-the-cryptocurrency-bubble-2018-1). Satoshi’s portrait deliberately leaves the identity unknown.

## Account pictures

Coinopoly requests pictures through its own client plugin. The plugin forwards a typed batch of up to 64 account names and a pixel size to the Accounts plugin. Only the signed-in account and authenticated seats qualify. Accounts draws the pictures on the device.

Each SVG is an image resource. For a public Profiles photo, the same plugin supplies a blank metal ring and its inner diameter. The page centres the photo inside that ring. A missing photo leaves the robot visible. Without Accounts, players see a photo or a guest silhouette. Only the local player's photo thumbnail is saved for offline use.

The robots are based on [Robohash Classic](https://robohash.org/) by Zikri Kader, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), redrawn as vectors with changes and new parts. See [credits](THIRD_PARTY.txt).
