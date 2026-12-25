//! Psibase PowerPlay, adapted from generator/src/{lib,reference}.rs
//! and core/src/lib.rs. This verifier uses the seeded plan and the exact
//! reference page operations. In Wasm, use the generated program's f32.sqrt
//! and f64.sqrt directly. The host SHA-256 takes the same 65,536 page bytes.
//! No program installation, external interpreter or miner in this service.
//!
//! MIT License
//!
//! Copyright (c) 2023 ƒractally
//!
//! Permission is hereby granted, free of charge, to any person obtaining a copy
//! of this software and associated documentation files (the "Software"), to deal
//! in the Software without restriction, including without limitation the rights
//! to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
//! copies of the Software, and to permit persons to whom the Software is
//! furnished to do so, subject to the following conditions:
//!
//! The above copyright notice and this permission notice shall be included in all
//! copies or substantial portions of the Software.
//!
//! THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//! IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//! FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//! AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//! LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//! OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//! SOFTWARE.
pub const SEED_SIZE: usize = 32;

const MIN_HELPERS: u32 = 33;
const MAX_HELPERS: u32 = 63;
const PASSES: u32 = 2;
const ROUNDS_PER_PASS: u32 = 48;
const PAGE_BYTES: u32 = 65_536;
const WORDS: u32 = PAGE_BYTES / 8;
const WORD_MASK: u32 = PAGE_BYTES - 8;
const DIGEST_MASK: u32 = PAGE_BYTES - 32;

/// xoshiro256**, started from the seed's four words.
struct Recipe([u64; 4]);

impl Recipe {
    fn new(seed: &[u8; SEED_SIZE]) -> Self {
        let mut state = [0u64; 4];
        for (word, bytes) in state.iter_mut().zip(seed.chunks_exact(8)) {
            *word = u64::from_le_bytes(bytes.try_into().unwrap());
        }
        if state == [0; 4] {
            state[0] = 1;
        }
        Self(state)
    }

    fn next(&mut self) -> u64 {
        let [a, b, c, d] = self.0;
        let result = b.wrapping_mul(5).rotate_left(7).wrapping_mul(9);
        let d = d ^ b;
        self.0 = [a ^ d, b ^ c ^ a, c ^ a ^ (b << 17), d.rotate_left(45)];
        result
    }

    fn shuffle<T>(&mut self, values: &mut [T]) {
        for i in (1..values.len()).rev() {
            let j = (self.next() % (i + 1) as u64) as usize;
            values.swap(i, j);
        }
    }

    /// A constant whose two top bits differ: such a number takes ten
    /// bytes as a wasm immediate, whatever it is, so a program's size
    /// depends on its count of helpers and on nothing else.
    fn wide(&mut self) -> i64 {
        let bits = self.next();
        let high = (bits >> 63) ^ 1;
        ((bits & !(1 << 62)) | (high << 62)) as i64
    }
}

/// What a helper does to its value `x`, once each, in a shuffled order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    Add,
    Multiply,
    Rotate,
    Shift,
    Bits,
    SignedDivide,
    UnsignedRemainder,
    Narrow,
    Choose,
    Branch,
    Read,
    Update,
    Float32,
    Float64,
}

const STEPS: [Step; 14] = [
    Step::Add,
    Step::Multiply,
    Step::Rotate,
    Step::Shift,
    Step::Bits,
    Step::SignedDivide,
    Step::UnsignedRemainder,
    Step::Narrow,
    Step::Choose,
    Step::Branch,
    Step::Read,
    Step::Update,
    Step::Float32,
    Step::Float64,
];

/// One step of a helper: `x ^= mask`, then `step` with `salt`.
#[derive(Clone, Copy, Debug)]
pub struct Turn {
    pub mask: i64,
    pub step: Step,
    pub salt: i64,
}

impl Turn {
    /// The step's shift or rotation: odd, 1 to 63.
    pub fn shift(&self) -> u32 {
        1 + (self.salt & 62) as u32
    }
}

/// A round's function, as data. [`generate`] and
/// [`reference::Reference`] both work from it.
#[derive(Clone, Debug)]
pub struct Plan {
    pub helpers: Vec<[Turn; 14]>,
    /// The order the helpers run in, each once a round.
    pub order: Vec<u32>,
    /// `high = input ^ start`.
    pub start: i64,
    /// The fill: `next = rotl(next * fill.0 + fill.1, 27)`, `fill.0` odd.
    pub fill: (i64, i64),
    /// The sweep's multiplier, odd.
    pub sweep: i64,
    /// The fold's multiplier, odd.
    pub fold: i64,
}

impl Plan {
    pub fn new(seed: &[u8; SEED_SIZE]) -> Self {
        let mut recipe = Recipe::new(seed);
        let count = MIN_HELPERS + (recipe.next() % u64::from(MAX_HELPERS - MIN_HELPERS + 1)) as u32;
        let helpers = (0..count)
            .map(|_| {
                let mut steps = STEPS;
                recipe.shuffle(&mut steps);
                steps.map(|step| Turn {
                    mask: recipe.wide(),
                    step,
                    salt: recipe.wide(),
                })
            })
            .collect();
        let mut order: Vec<_> = (0..count).collect();
        recipe.shuffle(&mut order);
        Plan {
            helpers,
            order,
            start: recipe.wide(),
            fill: (recipe.wide() | 1, recipe.wide()),
            sweep: recipe.wide() | 1,
            fold: recipe.wide() | 1,
        }
    }
}

/// A round's function. `hash` is SHA-256.
pub struct Reference<H> {
    plan: Plan,
    hash: H,
    page: Vec<u8>,
}
fn get64(page: &[u8], at: u32) -> u64 {
    let at = at as usize;
    u64::from_le_bytes(page[at..at + 8].try_into().unwrap())
}

fn put64(page: &mut [u8], at: u32, word: u64) {
    let at = at as usize;
    page[at..at + 8].copy_from_slice(&word.to_le_bytes());
}

impl<H: Fn(&[u8]) -> [u8; 32]> Reference<H> {
    pub fn new(seed: &[u8; SEED_SIZE], hash: H) -> Self {
        Reference {
            plan: Plan::new(seed),
            hash,
            page: vec![0; (WORDS * 8) as usize],
        }
    }

    fn helper(&mut self, helper: u32, value: u64) -> u64 {
        let turns: [Turn; 14] = self.plan.helpers[helper as usize];
        let page = &mut self.page;
        let mut s = value;
        for turn in turns {
            let x = s ^ turn.mask as u64;
            let salt = turn.salt as u64;
            let odd = salt | 1;
            let shift = turn.shift();
            let divisor = (x.rotate_right(32) & 0xffff) | 3;
            let place = x as u32 & WORD_MASK;
            let small = x as u32 & 0xffff;
            s = match turn.step {
                Step::Add => x.wrapping_add(salt),
                Step::Multiply => x.wrapping_mul(odd),
                Step::Rotate => x.rotate_left(shift),
                Step::Shift => {
                    x ^ if turn.salt < 0 {
                        ((x as i64) >> shift) as u64
                    } else {
                        x >> shift
                    }
                }
                Step::Bits => {
                    let count = match turn.salt.rem_euclid(3) {
                        0 => x.leading_zeros(),
                        1 => x.trailing_zeros(),
                        _ => x.count_ones(),
                    };
                    x ^ u64::from(count).wrapping_mul(odd)
                }
                Step::SignedDivide => x ^ ((x as i64) / divisor as i64) as u64,
                Step::UnsignedRemainder => x ^ (x % divisor),
                Step::Narrow => {
                    let narrow = (x as u32).rotate_right(shift % 32);
                    x ^ if turn.salt < 0 {
                        narrow as i32 as i64 as u64
                    } else {
                        u64::from(narrow)
                    }
                }
                Step::Choose => x.wrapping_add(if x & 1 != 0 {
                    salt
                } else {
                    x.rotate_right(shift)
                }),
                Step::Branch => {
                    x ^ if x & 1 != 0 {
                        x.wrapping_add(salt)
                    } else {
                        x.wrapping_mul(odd).rotate_right(shift).wrapping_add(salt)
                    }
                }
                Step::Read => {
                    let word = get64(page, place);
                    x.wrapping_add(match turn.salt.rem_euclid(3) {
                        0 => word,
                        1 => word as u32 as i32 as i64 as u64,
                        _ => u64::from(word as u16),
                    })
                }
                Step::Update => {
                    let new = get64(page, place).wrapping_add(x).rotate_left(shift);
                    put64(page, place, new);
                    x ^ new
                }
                Step::Float32 => x ^ u64::from((small as f32).sqrt().to_bits()),
                Step::Float64 => x ^ f64::from(small).sqrt().to_bits(),
            };
        }
        s
    }

    /// `F(input)`: `(low, high)`.
    pub fn run(&mut self, input: u64) -> (u64, u64) {
        let mut low = input;
        let mut high = input ^ self.plan.start as u64;

        // The fill.
        let (multiplier, addend) = (self.plan.fill.0 as u64, self.plan.fill.1 as u64);
        let mut next = high;
        for word in 0..WORDS {
            next = next
                .wrapping_mul(multiplier)
                .wrapping_add(addend)
                .rotate_left(27);
            put64(&mut self.page, word * 8, next);
        }

        for _ in 0..PASSES {
            let checkpoint = high as u32 % ROUNDS_PER_PASS + 1;
            for remaining in (1..=ROUNDS_PER_PASS).rev() {
                for i in 0..self.plan.order.len() {
                    let next = low ^ self.helper(self.plan.order[i], high);
                    low = high;
                    high = next;
                }
                if remaining == checkpoint {
                    let at = low as u32 & DIGEST_MASK;
                    let digest = (self.hash)(&self.page);
                    self.page[at as usize..at as usize + 32].copy_from_slice(&digest);
                    let page = &self.page;
                    low = (low ^ get64(page, at)).wrapping_add(get64(page, at + 8));
                    high = (high ^ get64(page, at + 16)).wrapping_add(get64(page, at + 24));
                }
            }

            // The sweep.
            let sweep = self.plan.sweep as u64;
            let page = &mut self.page;
            let mut at = high as u32 & WORD_MASK;
            let stride = (low as u32 & WORD_MASK) | 8;
            for _ in 0..WORDS {
                let word = get64(page, at);
                let other = get64(page, (word ^ high) as u32 & WORD_MASK);
                let next = (word.wrapping_add(low).wrapping_mul(sweep).rotate_left(29) ^ other)
                    .wrapping_add(high);
                put64(page, at, next);
                low = high;
                high = next;
                at = (at + stride) & WORD_MASK;
            }
        }

        // The fold.
        let fold = self.plan.fold as u64;
        for word in 0..WORDS {
            let next = (low ^ get64(&self.page, word * 8))
                .wrapping_mul(fold)
                .rotate_left(31)
                .wrapping_add(high);
            low = high;
            high = next;
        }
        (low, high)
    }
}

type Hash = [u8; 32];
const TICKET_BYTES: usize = 41;
const INPUT: &[u8] = b"powerplay/share-input/v1\0";
const FINAL: &[u8] = b"powerplay/share-final/v1\0";
/// Whose tries, in which round.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Ticket {
    pub seed: Hash,
    pub difficulty: u8,
    pub owner: u64,
}

impl Ticket {
    pub fn bytes(&self) -> [u8; TICKET_BYTES] {
        let mut bytes = [0; TICKET_BYTES];
        bytes[..32].copy_from_slice(&self.seed);
        bytes[32] = self.difficulty;
        bytes[33..].copy_from_slice(&self.owner.to_le_bytes());
        bytes
    }

    fn message(&self, domain: &[u8], nonce: u64) -> Vec<u8> {
        let mut bytes = Vec::with_capacity(domain.len() + TICKET_BYTES + 24);
        bytes.extend_from_slice(domain);
        bytes.extend_from_slice(&self.bytes());
        bytes.extend_from_slice(&nonce.to_le_bytes());
        bytes
    }

    /// What the round's program is given for a nonce.
    pub fn input(&self, nonce: u64) -> u64 {
        let digest = psibase::sha256(&self.message(INPUT, nonce));
        u64::from_le_bytes(digest[24..].try_into().unwrap())
    }

    /// A try's digest, from what the program answered.
    pub fn digest(&self, nonce: u64, low: u64, high: u64) -> Hash {
        let mut bytes = self.message(FINAL, nonce);
        bytes.extend_from_slice(&low.to_le_bytes());
        bytes.extend_from_slice(&high.to_le_bytes());
        psibase::sha256(&bytes)
    }
}

// No external round descriptor is trusted. This generator and the token
// reward path are limited to the disposable fixture until a network source
// of authenticated PWP rounds has been integrated.
use cryptopoly_core::{ALLOWED_NETWORK, PSIDE_FIXTURE};
use psibase::sha256;
pub fn qualifies(
    session: &str,
    hash: &str,
    index: usize,
    owner: u64,
    window: u32,
    nonce: u64,
) -> bool {
    if ALLOWED_NETWORK != PSIDE_FIXTURE {
        return false;
    }
    let binding =
        sha256(format!("cryptopoly/power/v1|{session}|{hash}|{index}|{owner}").as_bytes());
    if nonce >> 56 != index as u64
        || (nonce >> 24) as u32 != u32::from_be_bytes(binding[..4].try_into().unwrap())
    {
        return false;
    }
    let seed = sha256(format!("cryptopoly/pwp/fixture/v1|{PSIDE_FIXTURE}|{window}").as_bytes());
    let ticket = Ticket {
        seed,
        difficulty: 14,
        owner,
    };
    let mut round = Reference::new(&seed, |page| sha256(page));
    let (lo, hi) = round.run(ticket.input(nonce));
    let digest = ticket.digest(nonce, lo, hi);
    digest[0] == 0 && digest[1] < 64 // game threshold, ten leading zero bits
}
