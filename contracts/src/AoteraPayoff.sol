// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title AoteraPayoff
/// @notice The arithmetic of one Aotera scenario at expiry, written so the site (TypeScript BigInt) and the chain give the
///         same integers. Prices and premiums are per unit of the underlying with 8 decimals (Chainlink scale); `units`
///         has 18 decimals; results are USD with 8 decimals. Every division truncates toward zero, in both places.
///         Premiums are model outputs (Black-Scholes, inputs committed in the set's inputs hash): this library does not
///         price options, it only checks that the declared results follow from the declared numbers.
library AoteraPayoff {
    /// Strategy kinds.
    uint8 internal constant PROTECTIVE_PUT = 1; // long units + long put on `coverBps` of them
    uint8 internal constant COVERED_CALL = 2; // long units + short call on `coverBps` of them
    uint8 internal constant COLLAR = 3; // long units + long put + short call

    /// Flags.
    uint8 internal constant HEDGED = 1; // the rule-based agent opened the option legs (its gate passed)
    uint8 internal constant PUT_CLOSED_EARLY = 2; // the put was sold before expiry at `putExitValue`

    /// Fault bits returned by `faults`.
    uint256 internal constant BAD_FIELDS = 1; // a field is out of range or inconsistent with the strategy kind
    uint256 internal constant HOLD_MISMATCH = 2; // declared hold result differs from units x (sT - s0)
    uint256 internal constant STRATEGY_MISMATCH = 4; // declared strategy result differs from the recomputed legs

    uint256 internal constant ONE_UNIT = 1e18;
    uint256 internal constant MAX_PRICE = 1e20; // $1e12 per unit, 8 decimals: far above any real price, keeps products in range
    uint256 internal constant MAX_UNITS = 1e30; // 1e12 units

    /// @notice One scenario of a set, exactly as hashed into the set's Merkle tree.
    struct Scenario {
        uint32 index; // position in the set, < scenarioCount
        uint8 strategy; // PROTECTIVE_PUT, COVERED_CALL or COLLAR
        uint8 flags; // HEDGED | PUT_CLOSED_EARLY
        uint16 coverBps; // share of units hedged, 0..10000
        uint256 units; // virtual units of the underlying, 18 decimals
        uint256 s0; // entry price, 8 decimals
        uint256 sT; // price at expiry on this path, 8 decimals
        uint256 putStrike; // 8 decimals, 0 when the kind has no put
        uint256 putPremium; // modelled premium paid per unit, 8 decimals
        uint256 putExitValue; // modelled value per unit when PUT_CLOSED_EARLY, else 0
        uint256 callStrike; // 8 decimals, 0 when the kind has no call
        uint256 callPremium; // modelled premium received per unit, 8 decimals
        address feed; // Chainlink proxy the prices came from, or zero for a manual price
        uint80 anchorRound; // round whose answer must equal s0 (0 = not checked)
        uint80 fromRound; // replayed history: first round of the real move (0 = constructed path)
        uint80 toRound; // replayed history: last round; sT / s0 must equal answer(to) / answer(from)
        int256 holdPnl; // declared: holding only, USD 8 decimals
        int256 strategyPnl; // declared: holding + option legs, USD 8 decimals
    }

    function hasPut(uint8 kind) internal pure returns (bool) {
        return kind == PROTECTIVE_PUT || kind == COLLAR;
    }

    function hasCall(uint8 kind) internal pure returns (bool) {
        return kind == COVERED_CALL || kind == COLLAR;
    }

    /// @notice Field checks that need no arithmetic. True when every field is in range and consistent with the kind.
    function fieldsOk(Scenario calldata s) internal pure returns (bool) {
        if (s.strategy < PROTECTIVE_PUT || s.strategy > COLLAR) return false;
        if (s.flags > (HEDGED | PUT_CLOSED_EARLY)) return false;
        if (s.coverBps > 10_000) return false;
        if (s.units == 0 || s.units > MAX_UNITS) return false;
        if (s.s0 == 0 || s.s0 > MAX_PRICE || s.sT == 0 || s.sT > MAX_PRICE) return false;
        if (s.putStrike > MAX_PRICE || s.callStrike > MAX_PRICE || s.putExitValue > MAX_PRICE) return false;
        bool hedged = s.flags & HEDGED != 0;
        bool closed = s.flags & PUT_CLOSED_EARLY != 0;
        bool put = hasPut(s.strategy);
        bool call = hasCall(s.strategy);
        // Strikes exist exactly for the legs the kind has.
        if (put != (s.putStrike != 0)) return false;
        if (call != (s.callStrike != 0)) return false;
        // A premium can never exceed what the option can pay: put <= strike, call <= spot.
        if (s.putPremium > s.putStrike) return false;
        if (s.callPremium > s.s0) return false;
        // A collar's put sits below its call.
        if (put && call && s.putStrike >= s.callStrike) return false;
        if (!hedged) {
            // Gate blocked: no legs were opened, so nothing was paid or received.
            if (s.putPremium != 0 || s.callPremium != 0 || closed || s.putExitValue != 0 || s.coverBps != 0) return false;
        } else {
            if (s.coverBps == 0) return false;
            if (closed && !put) return false;
            if (!closed && s.putExitValue != 0) return false;
        }
        return true;
    }

    /// @notice units x (sT - s0), USD 8 decimals, truncated toward zero.
    function holdPnl(Scenario calldata s) internal pure returns (int256) {
        int256 move = int256(s.sT) - int256(s.s0);
        return (move * int256(s.units)) / int256(ONE_UNIT);
    }

    /// @notice Holding plus each option leg, each leg truncated toward zero on its own.
    function strategyPnl(Scenario calldata s) internal pure returns (int256 pnl) {
        pnl = holdPnl(s);
        if (s.flags & HEDGED == 0) return pnl;
        int256 hedged = int256((s.units * s.coverBps) / 10_000);
        if (hasPut(s.strategy)) {
            uint256 payout = s.flags & PUT_CLOSED_EARLY != 0 ? s.putExitValue : (s.putStrike > s.sT ? s.putStrike - s.sT : 0);
            pnl += ((int256(payout) - int256(s.putPremium)) * hedged) / int256(ONE_UNIT);
        }
        if (hasCall(s.strategy)) {
            uint256 owed = s.sT > s.callStrike ? s.sT - s.callStrike : 0;
            pnl += ((int256(s.callPremium) - int256(owed)) * hedged) / int256(ONE_UNIT);
        }
    }

    /// @notice Fault bits for a scenario's own numbers (feed checks are done by the ledger). 0 = the numbers add up.
    function faults(Scenario calldata s) internal pure returns (uint256 bits) {
        if (!fieldsOk(s)) return BAD_FIELDS;
        if (holdPnl(s) != s.holdPnl) bits |= HOLD_MISMATCH;
        if (strategyPnl(s) != s.strategyPnl) bits |= STRATEGY_MISMATCH;
    }
}
