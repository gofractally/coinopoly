// Shared by outgoing, incoming and locally generated chat. Only compare a
// normalized copy. Never rewrite the message or include it in an error.
const links = 'Please leave links and email addresses out of chat.'
const personal = 'Keep personal details private and chat here in the game.'
const language = 'Keep the language friendly and appropriate for everyone.'
const products = 'Keep chat about the game. Please skip products and promotions.'
const invalid = 'Please enter a short message on one line.'

const lookalikes = {
  а:'a', е:'e', і:'i', ј:'j', о:'o', р:'p', с:'c', ѕ:'s', х:'x', у:'y', к:'k', м:'m', т:'t', н:'h', в:'b',
  α:'a', ε:'e', ι:'i', ο:'o', ρ:'p', τ:'t', χ:'x', υ:'u', ı:'i', ł:'l', ø:'o',
}
const leet = { '0':'o', '1':'i', '3':'e', '4':'a', '5':'s', '7':'t', '8':'b', '@':'a', '$':'s', '+':'t' }

// Match whole words, including spaced or punctuated letters. In particular,
// "pass", "assets", "class" and "BitShares" are legitimate game words.
function words(list) {
  const patterns = list.trim().split(/\s+/).map(word =>
    [...word].map(c => c + '+').join('[^a-z]*'))
  return new RegExp('(?:^|[^a-z])(?:' + patterns.join('|') + ')(?![a-z])')
}

const crude = words(`
  fuck fucked fucking fucker fuckers fuckoff fuckyou motherfucker fuk fck wtf stfu
  shit shite bullshit shitty asshole ass asshat dumbass jackass bastard bitch bitches
  cunt cock dick prick pussy penis vagina tits boobs ballsack blowjob handjob cum
  piss pissed crap douche douchebag slut whore skank retard fag faggot nigger nigga
  porn porno pornography xxx sex sexual sexy sext sexting horny nude nudes naked
  nsfw onlyfans hentai erotic kink kinky bdsm hookers dildo damn
`)
const brands = words(`
  iphone ipad airpods macbook samsung galaxybuds playstation xbox nintendo netflix
  tiktok instagram facebook whatsapp telegram wechat snapchat discord youtube twitter
  amazon nike adidas gucci rayban rolex temu shein tesla pepsi cocacola walmart
  ebay shopify spotify starbucks mcdonalds paypal venmo cashapp redbull
  twitch tinder patreon roblox fortnite minecraft reebok louisvuitton prada
`)

const solicitations = words('dmme pmme callme textme emailme sendnudes')
const promotionsWithGaps = words('promocode clickhere freemoney giveaway referralcode joinmyserver')

function hasLink(text) {
  const tight = text.replace(/[\s()[\]{}<>]/g, '')
  if (/(?:h(?:tt|xx)ps?|ftp|file|ipfs|javascript|data|mailto|tel|sms|intent|magnet|tg):|[:/\\][\\/]|www\.|%2e|&#(?:46|x2e);|xn--/.test(tight) ||
      /\blocalhost[:./]|\[(?:[a-f\d]*:){2,}[a-f\d]*\]|\b(?:bitcoin|ethereum):[a-z\d]{16,}/.test(text)) return true

  // DOT and LINK are both board tickers. Require a domain ending when
  // interpreting "dot" as punctuation, and keep normal sentence breaks.
  const dots = text.replace(/[\[(<{]\s*(?:\.|dot)\s*[\])>}]/g, ' . ')
  if (/(?:^|\D)\d{1,3}(?:\s*(?:\.|\bdot\b)\s*\d{1,3}){3}(?!\d)/.test(dots)) return true
  if (/[\p{L}\d_%+-]@[\p{L}\d]/u.test(text)) return true
  if (/[\p{L}\d]\.(?:[\p{L}]{2,63}|xn--[\w-]+)(?![\p{L}\d-])/u.test(
    dots.replace(/\bmt\.gox\b(?![./:])/g, 'mt gox'))) return true
  const ending = /^(?:com|net|org|edu|gov|info|biz|xyz|app|dev|link|live|online|site|shop|store|tech|cloud|club|top|click|pro|one|fun|vip|web|onion|crypto|eth|finance|games?|money|social|world|page|space|chat|[a-z]{2})$/
  for (const match of dots.matchAll(/([\p{L}\d])\s*(\.|\bdot\b)\s*/gu)) {
    const rest = dots.slice(match.index + match[0].length)
    const label = rest.match(/^(?:[a-z]\s+){1,6}[a-z](?![a-z])|^[a-z]+/)?.[0]
    if (!label) continue
    const suffix = label.replace(/\s/g, '')
    if (!ending.test(suffix)) continue
    const sentence = match[0][1] === '.' && match[0].endsWith(' ')
    if ((sentence || match[2] === 'dot') && !/^[/:]/.test(rest.slice(label.length)) &&
        /^(?:gg|ai|me|to|in|us|be|go|no|my|it|is|do|so|ok|up|or|at|we|he|on|if|an|am|as|by|of|oh|hi|one|fun|game|games|link|eth|live|click|top|pro)$/.test(suffix)) continue
    return true
  }
  return false
}

const contacts = [
  /\b(?:dm|pm|mail|text|email|call|message|contact|add|follow|snap|meet|friend|facetime|whatsapp|ping) (?:me|us|you|privately|outside)\b/,
  /\b(?:send|drop|share|tell|give|show|post|type|need|what s|what is|whats|where s|can i get) (?:me |us )?(?:a |the |your |ur )?(?:real |full |last |first |home |school |street |ip |phone |mobile |cell |private )?(?:name|age|address|phone|number|email|e mail|contact|location|password|seed phrase|private key|school|birthday|photos?|selfies?|pictures?|pics?|socials|handle|snap|insta)\b/,
  /\b(?:my|your|ur) (?:phone|cell number|real name|full name|last name|address|home address|location|school|email|e mail|mobile number|social security|seed phrase|private key|password)\b/,
  /\b(?:how old (?:are you|r u)|where (?:do you live|are you from|are you located|are you staying|do you stay|do you go to school|is your school)|what school|what city|what s your age|meet up|chat privately|private message|send me a dm|send me a pm|where can i reach you|what is your number|can we meet|lets meet|let s meet|irl meetup)\b/,
]
const promotions = [
  /\b(?:ad space|advertising|sponsored|affiliate|referral|refer a friend|promo|promotion|discount|coupon|giveaway|airdrop|cashback|cash back|free trial|free gift|gift cards?|free shipping|free tokens?|free crypto|free money|get rich|invest now|guaranteed profit|flash sale|limited time|buy now|order now|sign up|subscribe|click here|click this|shop now|guaranteed returns|make money|earn money|work from home|investment opportunity|use my code|use code|download now|app store)\b/,
  /\b(?:visit|check out|join|subscribe to|follow|try|download|watch|buy|support|use) (?:my |our |this |the |a )?(?:channel|shop|store|website|site|server|stream|video|app|product|brand|merch|course|ebook|business|blog|newsletter|podcast|service|startup)\b/,
  /\b(?:buy|sell|selling|order|purchase|try|rent|check out) (?:my |our |this |the |a |new |used )*(?:cars?|trucks?|bikes?|watches|watch|clothing|products?|phones?|laptops?|merchandise|supplements?|books?|courses?|albums?|perfume|services?|software)\b/,
  /\b(?:sneakers?|shoes|shirts?|t shirts?|hoodies?|sunglasses|handbags?|earbuds?|headphones|vapes?|cigarettes?|weed|cocaine|viagra|pornhub|dating apps?|apple watch|google pixel|energy drinks?|protein powder|car insurance)\b/,
]
const suggestive = /\b(?:send pics|send pictures|send photos|trade pics|dirty pics|private pics|hot pics|adult content|take it off|take off your clothes|hook up|hookup|kiss me|sleep with me|turn me on|suck (?:it|my|me)|go to hell|screw you|kill yourself)\b/

export function chatProblem(text) {
  if (typeof text !== 'string' || text.length > 360 || /[\p{Cc}\p{Cs}\u2028-\u202e\u2066-\u2069]/u.test(text)) return invalid
  const normal = text.normalize('NFKD').toLowerCase()
    .replace(/[\p{Cf}\p{M}]/gu, '')
    .replace(/[。｡·∙•․]/g, '.')
    .replace(/[⁄∕]/g, '/')
    .replace(/[^\x00-\x7f]/gu, c => lookalikes[c] || c)
    .trim()
  if (!normal || /([a-z])\1{11}/.test(normal)) return invalid
  if (hasLink(normal)) return links
  const plain = normal.replace(/[^a-z0-9]+/g, ' ').trim()
  const masked = normal.replace(/[!|](?=[a-z])/g, 'i').replace(/[0134578@$+]/g, c => leet[c])
  if (crude.test(normal) || crude.test(masked) || suggestive.test(plain) ||
      /\b(?:f[*#]+(?:ck|k)?|s[h*][*#]+t?|b[*#]+ch|a[*#]{2,})(?![a-z])|🍆(?:💦|🍑)|🍑(?:💦|🍆)/u.test(normal)) return language
  // Keep explicit game prices distinct from phone numbers.
  const nonPrices = normal.replace(/\b\d+(?:\.\d+)?\s*(?:psi|oply|cpl|btc|eth|credits?|shares?)\b/g, '')
  if (solicitations.test(normal) || contacts.some(rule => rule.test(plain)) ||
      /(?:^|[^a-z\d])(?:\+?\d[ ().-]*){9,14}\d(?![a-z\d])|\b\d{3}[-. ]\d{4}\b/.test(nonPrices)) return personal
  if (brands.test(normal) || brands.test(masked) || promotionsWithGaps.test(normal) || promotions.some(rule => rule.test(plain))) return products
  return ''
}
