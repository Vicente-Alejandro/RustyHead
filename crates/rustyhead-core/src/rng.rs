//! Deterministic SplitMix64 PRNG for zero-dependency cross-platform reproducibility.

use serde::{Deserialize, Serialize};

/// Fast, serializable deterministic PRNG (SplitMix64).
///
/// Using a self-contained PRNG guarantees identical shuffles and bot tie-breaks
/// across native Rust tests, WASM browser builds, and future multiplayer servers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeterministicRng {
    state: u64,
}

impl DeterministicRng {
    /// Creates a new generator from a 64-bit seed.
    pub fn new(seed: u64) -> Self {
        // Avoid degenerate zero-heavy initial pattern by mixing once.
        let initial = if seed == 0 {
            0x9E37_79B9_7F4A_7C15
        } else {
            seed
        };
        Self { state: initial }
    }

    /// Generates the next 64-bit pseudo-random integer.
    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Generates an unbiased integer in `0..upper` (panics if `upper == 0`).
    pub fn gen_range(&mut self, upper: usize) -> usize {
        assert!(upper > 0, "upper bound must be non-zero");
        let bound = upper as u64;
        let threshold = bound.wrapping_neg() % bound;
        loop {
            let r = self.next_u64();
            if r >= threshold {
                return (r % bound) as usize;
            }
        }
    }

    /// Performs an in-place Fisher-Yates shuffle.
    pub fn shuffle<T>(&mut self, slice: &mut [T]) {
        if slice.len() <= 1 {
            return;
        }
        for i in (1..slice.len()).rev() {
            let j = self.gen_range(i + 1);
            slice.swap(i, j);
        }
    }
}
