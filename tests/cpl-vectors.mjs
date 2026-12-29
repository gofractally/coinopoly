// Public test vectors from fixed synthetic PsiDE windows. No signing keys.
// Every roll has a 13-bit proof from each seat in roster order. The valid and
// negative certificates all have signatures from the same ephemeral keys.
export function rollerOnly({ cert, args, invalid }) {
  const n = args.accounts.length
  const onePerRoll = (a) => cert.rolls.map((_, i) => a[i * n + (i % n)])
  return {
    ...cert,
    windows: onePerRoll(cert.windows),
    nonces: onePerRoll(cert.nonces),
    signatures: invalid.legacySignatures,
  }
}
// This seat did not roll the dice. Its replacement nonce meets the prior
// 10-bit target but fails the current 13-bit target for the same challenge.
export function weakPeer({ cert, invalid }) {
  const nonces = cert.nonces.slice()
  nonces[invalid.weakSlot] = invalid.weak
  return { ...cert, nonces, signatures: invalid.weakSignatures }
}

export const duel = {
  now: 1798229400,
  users: [
    'alice',
    'bob'
  ],
  args: {
    network: '000000021e6dd06154fa1ff57b0f3525101d8c2f2cc9202dd1f003d26d04136d',
    accounts: [
      '655149500968468480',
      '6655686930555994112'
    ],
    token: 0,
    ante: '100000',
    keys: [
      '02df5d76b29c2aba244e0766a33e9bea73d8bfc2c9ff231ee47ace3996bea9aa06',
      '03a4ebcd28d8dd58bd094a777ffe37853e9a50619cac4003615a6594c55ea686dc'
    ],
    commitments: [
      '5679c3a4f66f0dd0ff3b397c9e24e5f42f6a4b975e844393d76ac720082552b2',
      'be82df23d4c9bad24be9252e19107d4105b93c81e2b0dc9b62377f31349f3cfc'
    ],
    nonce: 'a4decc504930dee238f45de50ebee49af5508f23bf0caeca201fe1d6dbcd21ce',
    rounds: 1
  },
  cert: {
    session: 'dc7ee09f06d915ae832d264b49a11a5259851228f974e6142af1ccf6ec00be69',
    hash: '4e67326b6199c6f7ecaf32346682a4360e20dd5c9efaa65d26e47cc1a9a39e81',
    balances: [
      1200,
      800
    ],
    rolls: [
      '1659c72ee91182dc48777b3842209d4b8b715872be44912041c7cd5974841346',
      '1ea76bde912505775c1f1b0cbb122b331ff2acf1e08ad627c977d1bbb2522c67'
    ],
    windows: [
      4281498,
      4281498,
      4281498,
      4281498
    ],
    nonces: [
      '15664840274099731',
      '63502180514030137',
      '72144543838901574',
      '113220425932079430'
    ],
    signatures: [
      'da43fabb82943c9327755aec696af1926d0cf820c1979b0897cdec4ef931550f0da3f8b10ac4af48e6cc36ddf3eaf5a7e4be71bf3c65cf0119380c983fea5b2b',
      'd5aa23eba66a23d6db89e814dc9833b6956b3233a95a06312604ceed27566cd240ea3ff499f5a69e4cb471905d8afb33740f51dbb5a987a9b1e33d0fabff493e'
    ]
  },
  invalid: {
    losing: '15664840274099730',
    signatures: [
      'c536ec90598ad6a61ed8ff35af5632056a8323172f76a7703948334b765bc16d619b5d8d5416d0943c2eedecf4101405ed63868173f5c374515d9c68353df32b',
      '7532af2004ae226c11b56fa80d48316a7fe74593a832228bdca9a1a9c3d5f2bc4b5ebcbea06c4667246e56e07135b1a41c24c75a6a61681c7def66f36e2fc8fa'
    ],
    legacySignatures: [
      '5143a1566937fdf71dbb2cfcdfa3f2ade9165652ab55826aadcab5b4cde041453f8b69aea959b5aa16daa1c7d7fb0e156d7f79aefb006c472b8b56d486d3a1fb',
      'ccc0da813ed12ec16821d0b72aebb62d4f551777a8094ce2e67302a6686ae26a26861aa9367d1651ce5dec7385fd33ca4646cfe3f3b0e701dd20da81d6f9c331'
    ],
    weak: '63502180514006671',
    weakSlot: 1,
    weakSignatures: [
      '02bf56a92630e73ec779833d077b3f32c639a729faadd0c4f904eca4390a5c0d4b33c1f76a3f4123c67616d606e788fd1558754c6b14482bae7cfd111c68ca57',
      '8436524a69ff8d752980a81208783ea5796b7a9fcb59c8b5dba51a51bc9bf5c634067b1d23d4b632802d08ca66f05e25a89aff226735d0282d282450faa9ad04'
    ]
  }
}

export const group = {
  now: 1798229400,
  users: [
    'alice',
    'bob',
    'carol',
    'door'
  ],
  args: {
    network: '000000021e6dd06154fa1ff57b0f3525101d8c2f2cc9202dd1f003d26d04136d',
    accounts: [
      '655149500968468480',
      '6655686930555994112',
      '5402327237775065088',
      '3901938068558446592'
    ],
    token: 0,
    ante: '100000',
    keys: [
      '03c5eeb001e735489e44dd12edf0ff4367f7d42729a552c1a92c2a8c4196179516',
      '03acc1f0adcb57cd518552b87721bd63a3deec1ea6b53927a6abe6ca5e320c3a2a',
      '02a823b91e2867aaf1d560f11d7768c26b1fba78ae78c9eb393ef4207ecc26eed1',
      '036edf0a4d48da83fa7f78c1306f5ce8117cc67c5f15905ff251e162822e4294ba'
    ],
    commitments: [
      '4615576a463352a1bfe3d0b5def356ac8fa5a1212e3cd379b8c7709dabfdc93e',
      'c1c14764e8ccb3826f748811db3238e9b7c90d90afe8aa515d5a01c8970a8f69',
      'de120c6c686975a6de627fbbd49520bff98d0a7ac3b2ba299c0d3ee2ab11141e',
      'fe477b340797dc743dc808edbcd604ecd87adcd510afc6d043b7653e8aefd7f1'
    ],
    nonce: '0c9ea984b948868f00d0b4ee4ae405f69ba5e14611c26c7db6d362d674b794e1',
    rounds: 1
  },
  cert: {
    session: '82ddb8e3e6e91731a9365e7959620ec71fb0efdf71638b1bbdf35d0441103f6d',
    hash: '4c75c938b4aefa766f2469690d0ab242f5b210ccf499d9972d6e11534de81c55',
    balances: [
      1200,
      500,
      1200,
      300
    ],
    rolls: [
      '7b5b3ae659d34dd3b4bb906f3aa7db9a2455fddefa65be7cea5873dc506dad7d',
      '5170d96e25fb793e1a200536bfdcd45ca099e087d5265e3fd9e9feb05e78598b',
      'cd01f222350b02697d0e3584271de8dc874154dbbc8d866bcc159835fd82f206',
      'f2b3197fab0598e67e2d955aa6261a028ae23c74ac6fab4993dc26e3592d7cb2'
    ],
    windows: [
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498,
      4281498
    ],
    nonces: [
      '51457782385217958',
      '22362529866976954',
      '34014010328230945',
      '66202534414395212',
      '98928055308781815',
      '78907890663949923',
      '118885072156755057',
      '103574255064584407',
      '210861480852083637',
      '192489037628445516',
      '178107316988548225',
      '179273591500572833',
      '279109341691251145',
      '224719311430749649',
      '235203861323735741',
      '223625842989733870'
    ],
    signatures: [
      '28503a167cff08900ff99d4ca4b408ee2e9a58a7ba604e2e4769a15de3ef9536527e8495c669b02c4c9cf60c0061529a9efc022c0c90bddfa2afc20b01f2f286',
      '58988d73ab939b4ef07fadd9c547dbae0b44ca69e811c194cc2688caf58f3f381b0c2ab44981e98a8113a3e2f81843044887069452a579371a9066014288108b',
      '29115dba960bc7915255615a4d978b101f9a0369588d278646b4d6835241f2d9747ac1ecb95f572d7b430f5c004c4fd2e6c90987e25a3bcbdb050bac1b320a75',
      '4f3cf22538246efedd56e5e8150f97efa1f0ebe841eb9a55e07eac900e2be14824d6022658ccfceeb9039c5d8773750ee188db6b7cde7ec32b1e41b3d3cc46c9'
    ]
  },
  invalid: {
    losing: '51457782385217959',
    signatures: [
      '0f0f4f46557fe4e673bbeb61319007b2c71c27d7274260986c4afe451d01e2d95c38ccb5d5b363341350b5f5e8fd523a303df593ac6063ac9538a218c6f755ed',
      'f3200e0b9235ef06a5de5384a0496283b622f9840fde59e5fd6090dd44e1d88b18fdcc8bcb4d891e74881c5c9496232817cfcdc192deeb7c229ece8c37525267',
      '2a8b9ed69459099a639347fd8dee25c40fda8869a99d7ccf62d30a5fd877133d228cd036aa4776c852369390d4b1e42ecf12b78a51c66b7c8a83a694a1fddb1b',
      '686eed6198b79b2153d7b6831552e364652da18b9542101fabff60fcd45fd187784e75400d5d1c578f6379bb842807e8b8cd49e5f2c1c38b62ed1418b4ac8fa2'
    ],
    legacySignatures: [
      '2499c29ccc5c2a6334b0eaf0d25dec719d6306f1503c07adb2f6d78ce5aaa13b11bc2e3286b688632ccc786f7b30aa16bcbc2782e3a9d9daaa0aa7aeb3ca322b',
      'ad035c1f29c0fe301941e4e02c45af0f1e04280130fcc90cfc8adec6d44eb6b423934337eacefc7f827b4f209861d9781360c95d2b5305bdf18a32701e958763',
      'eed687b42af5db6dcd56a8ea9e5b4c151c03f6e7cc56ba9ff74db143317b1e9d26adfee0df3a5de3ed03a3bb56b603c2815bdf320e9e1f08bfc6eead37bce6dc',
      'c697e1bf5d53324215600c897d47f99f1cbd591561a588a571b1b83d976870264aaaeef96d0ae48deef75a7fe0ba9c559feca3376f95ab5aab60ee915ccb3360'
    ],
    weak: '22362529866976020',
    weakSlot: 1,
    weakSignatures: [
      'd05eef08c182b8bf70766c32d4b12048e14ddbbd25d97b7f66cbe520351a2f873a902ade9c516aa811726fb4c30cd06ee7e1ca36c2bd9b25b6d26a9e1b029f73',
      '8d6c83fe74f9dcb29c9eb47bcef431324518781422d67c45828e56d184797be9225d77291c8b12cf27da5cec1c14a041c4b495b9360340d1aeb8b61fe964b875',
      '8c5c1e2811e02fd8f719146f79d6d9c6c6a30b7fd5f27aad826d4c5980a988e167e1ffae443405da7dbcf6c9dfa0b9c144f051ef70ad3d1e41e1dd60b3c757d2',
      'e5c47bb21a73ab65452e4aef5e0c4f3d0848d5da5d15386f60373d14eff11a57628480b60c67a13aef1c781460c3badf7ce55ed17b682f5de48e91de4ad78ef7'
    ]
  }
}
