// The year refers to the milestone in entry. Approximate dates are identified there.
export const founders = [
  {
    nick: 'Bytemaster',
    full: 'Daniel Larimer',
    coin: 'BTS · STEEM · EOS',
    year: 2009,
    entry: 'Discovered Bitcoin while working on a digital currency.',
    bio: 'Larimer built the BitShares decentralized exchange, co-created Steem and co-founded Steemit, where writers earned rewards for posts. He designed EOSIO, the software behind EOS. In 2020, the community forked the Steem blockchain to launch Hive.',
    sources: [
      {label:'Fractally biography',url:'https://fractally.com/bio/daniel-larimer'},
      {label:'Larimer’s account',url:'https://shrewdies.com/blog/dantheman/daniel-larimer--co-founder-of-bitshares-steemit'},
      {label:'BitShares contributors',url:'https://github.com/bitshares/bitshares-core/blob/develop/CONTRIBUTORS.txt'},
      {label:'Hive’s launch',url:'https://hive.io/roadmap/'}
    ]
  },
  {
    nick: 'Vitalik',
    full: 'Vitalik Buterin',
    coin: 'ETH',
    year: 2011,
    entry: 'Discovered Bitcoin and began writing about it.',
    bio: 'Buterin co-founded Bitcoin Magazine. His Ethereum whitepaper proposed a blockchain where anyone could build applications using smart contracts.',
    sources: [
      {label:'Ethereum’s history',url:'https://ethereum.org/ethereum-history-founder-and-ownership/'},
      {label:'Ethereum whitepaper',url:'https://ethereum.org/whitepaper/'}
    ]
  },
  {
    nick: 'Adam',
    full: 'Adam Back',
    coin: 'Hashcash',
    year: 1997,
    entry: 'Announced Hashcash to the Cypherpunks mailing list.',
    bio: 'Back designed Hashcash to make sending spam expensive. Bitcoin adapted its proof of work for mining. Back later co-founded Blockstream.',
    sources: [
      {label:'Hashcash announcement',url:'https://mailing-list-archive.cryptoanarchy.wiki/archive/1997/03/1fea96e9a08fb74d7f1fdeca362f943dcb2ca70017b092359eb8f931e11004cf/'},
      {label:'From spam to mining',url:'https://help.blockstream.com/education/glossary/hashcash'},
      {label:'Blockstream biography',url:'https://blockstream.com/about'}
    ]
  },
  {
    nick: 'Toly',
    full: 'Anatoly Yakovenko',
    coin: 'SOL',
    year: 2008,
    entry: 'Recalls hearing about Bitcoin around the 2008 financial crisis.',
    bio: 'Yakovenko co-founded Solana. His Proof of History design gives computers on the network a shared clock for ordering events.',
    sources: [
      {label:'Acquired interview',url:'https://www.acquired.fm/episodes/solana-with-ceo-anatoly-yakovenko'},
      {label:'Solana’s design',url:'https://solana.com/news/8-innovations-that-make-solana-the-first-web-scale-blockchain'}
    ]
  },
  {
    nick: 'coblee',
    full: 'Charlie Lee',
    coin: 'LTC',
    year: 2011,
    entry: 'Announced Litecoin on the BitcoinTalk forum as coblee.',
    bio: 'Lee created Litecoin with a target of one block every two and a half minutes, giving payments a shorter wait for confirmation.',
    sources: [
      {label:'Litecoin’s launch',url:'https://litecoin.com/learning-center/how-was-litecoin-created'},
      {label:'Litecoin’s design',url:'https://litecoin.com/news/the-case-for-litecoin'}
    ]
  },
  {
    nick: 'Satoshi',
    full: 'Satoshi Nakamoto',
    coin: 'BTC',
    year: 2007,
    entry: 'Began coding Bitcoin around 2007, according to a 2008 email.',
    bio: 'Nakamoto proposed peer-to-peer electronic cash in the 2008 Bitcoin whitepaper and released the first Bitcoin software in January 2009.',
    sources: [
      {label:'Development and release emails',url:'https://satoshi.nakamotoinstitute.org/quotes/releases/'},
      {label:'Whitepaper announcement',url:'https://satoshi.nakamotoinstitute.org/emails/cryptography/1/'}
    ]
  },
  {
    nick: 'Brendan',
    full: 'Brendan Blumer',
    coin: 'EOS',
    year: 2016,
    entry: 'Co-founded Block.one and began working full-time in blockchain.',
    bio: 'Blumer got his start building a marketplace for video game items. He teamed up with Daniel Larimer at Block.one, which released EOSIO as open-source software.',
    sources: [
      {label:'Bullish biography',url:'https://investors.bullish.com/board-member/brendan-blumer'},
      {label:'Forbes conference profile',url:'https://2017.forbesglobalceoconference.com/node/267.html'}
    ]
  },
  {
    nick: 'Charles',
    full: 'Charles Hoskinson',
    coin: 'ADA',
    year: 2013,
    entry: 'Founded the Bitcoin Education Project.',
    bio: 'Hoskinson joined Ethereum’s founding team and later founded Cardano, a public blockchain for smart contracts. He also co-founded the engineering company Input Output.',
    sources: [
      {label:'Carnegie Mellon biography',url:'https://www.cmu.edu/mcs/news-events/2021/0922_hoskinson-center.html'},
      {label:'Ethereum’s first team',url:'https://blog.ethereum.org/2014/01/23/ethereum-now-going-public'}
    ]
  },
  {
    nick: 'Brock',
    full: 'Brock Pierce',
    coin: 'USDT',
    year: 2014,
    entry: 'Co-founded Realcoin, soon renamed Tether.',
    bio: 'The project gave traders a way to transfer tokens pegged to the US dollar between exchanges. Its first tokens ran on the Omni Layer of Bitcoin.',
    sources: [
      {label:'Pierce on his early role',url:'https://www.prnewswire.com/news-releases/brock-pierce-cryptocurrency-pioneer-has-had-no-involvement-with-tether-since-2015-301392246.html'},
      {label:'Tether’s early history',url:'https://tether.io/news/how-tether-grew-to-an-dollar80-billion-dollar-marketcap/'}
    ]
  },
  {
    nick: 'Gavin',
    full: 'Gavin Andresen',
    coin: 'BTC',
    year: 2010,
    entry: 'Launched the Bitcoin Faucet as his first Bitcoin project.',
    bio: 'Andresen gave newcomers five bitcoins apiece to try the software. He also launched a separate test network so developers could experiment without disrupting Bitcoin.',
    sources: [
      {label:'Faucet announcement',url:'https://bitcointalk.org/index.php?topic=183.0'},
      {label:'Test network announcement',url:'https://bitcointalk.org/index.php?topic=363.0'}
    ]
  },
  {
    nick: 'sipa',
    full: 'Pieter Wuille',
    coin: 'BTC',
    year: 2010,
    entry: 'Discovered Bitcoin in a chat about the Haskell programming language.',
    bio: 'Wuille began contributing to Bitcoin Core in 2011. He wrote BIP 32, a standard that lets a wallet generate many keys from a single seed.',
    sources: [
      {label:'Wuille’s account',url:'https://bitcoindefense.org/assets/documents/Pieter-Wuilles-First-Witness-Statement99454993.1.pdf#page=2'},
      {label:'Chaincode interview',url:'https://podcast.chaincode.com/2020/01/27/pieter-wuille-1'},
      {label:'BIP 32',url:'https://bitcoin.org/bip/32/'}
    ]
  },
  {
    nick: 'Gav',
    full: 'Gavin Wood',
    coin: 'DOT',
    year: 2011,
    entry: 'First read about Bitcoin, two years before meeting Vitalik Buterin.',
    bio: 'Wood co-founded Ethereum and wrote its technical specification, the Yellow Paper. He later proposed Polkadot, where different blockchains can share security and exchange messages.',
    sources: [
      {label:'Wood’s biography',url:'https://gavwood.com/'},
      {label:'Polkadot’s design',url:'https://polkadot.com/papers/Polkadot-whitepaper.pdf'}
    ]
  },
  {
    nick: 'Juan',
    full: 'Juan Benet',
    coin: 'FIL',
    year: 2014,
    entry: 'Wrote the original Filecoin whitepaper.',
    bio: 'Benet founded Protocol Labs and created IPFS, a way to find and share files by their content. His Filecoin network lets people earn tokens by storing data for others.',
    sources: [
      {label:'Protocol Labs biography',url:'https://research.protocol.ai/authors/juan-benet'},
      {label:'Filecoin paper and credits',url:'https://filecoin.io/filecoin.pdf#page=35'}
    ]
  },
  {
    nick: 'Tavonia',
    full: 'Tavonia Evans',
    coin: 'GUAP',
    year: 2014,
    entry: 'Began exploring how people could use cryptocurrency for everyday payments.',
    bio: 'Evans launched Guapcoin in 2017 to help communities support local businesses. People can hold their own wallet keys and send GUAP directly to one another.',
    sources: [
      {label:'Raconteur interview',url:'https://www.raconteur.net/finance/how-i-became-a-crypto-founder'},
      {label:'Guapcoin project',url:'https://guapcoin.org/'}
    ]
  },
  {
    nick: 'Obi',
    full: 'Obi Nwosu',
    coin: 'Fedi',
    year: 2011,
    entry: 'First heard about Bitcoin and bought a few coins.',
    bio: 'Nwosu founded the UK Bitcoin exchange Coinfloor and later co-founded Fedi. Its app combines chat and payments in a wallet that community guardians help protect.',
    sources: [
      {label:'Square Mile interview',url:'https://squaremile.com/culture/black-history-month-meet-the-founders/'},
      {label:'Nwosu on founding Fedi',url:'https://www.tftc.io/419'},
      {label:'Fedi’s community wallets',url:'https://www.fedi.xyz/'}
    ]
  },
  {
    nick: 'roasbeef',
    full: 'Olaoluwa Osuntokun',
    coin: 'Lightning Labs',
    year: 2016,
    entry: 'Co-founded Lightning Labs with Elizabeth Stark.',
    bio: 'Osuntokun helped build lnd, software that routes Bitcoin payments through the Lightning Network. In 2018 he announced its first release for use with real bitcoin.',
    sources: [
      {label:'Lightning Labs founders',url:'https://lightning.engineering/team/'},
      {label:'Company history',url:'https://www.preqin.com/data/profile/asset/lightning-labs-inc-/475057'},
      {label:'First mainnet release',url:'https://lightning.engineering/posts/2018-03-15-lnd-beta/'},
      {label:'Black Blockchain Summit awards',url:'https://www.blackblockchainsummit.com/awards'}
    ]
  },
  {
    nick: 'Shawn',
    full: 'Shawn Wilkinson',
    coin: 'STORJ',
    year: 2014,
    entry: 'Started building Storj at the Texas Bitcoin Hackathon.',
    bio: 'Wilkinson co-founded Storj to turn unused disk space into cloud storage. Storj encrypts files, divides them into pieces and spreads the pieces across independent operators.',
    sources: [
      {label:'Storj history',url:'https://www.storj.io/company/about/'},
      {label:'Network design',url:'https://www.storj.io/blog/introducing-the-storj-v3-white-paper/'},
      {label:'Founder profile',url:'https://www.blackventures.org/blackleaders/shawn-wilkinson'}
    ]
  }
]
