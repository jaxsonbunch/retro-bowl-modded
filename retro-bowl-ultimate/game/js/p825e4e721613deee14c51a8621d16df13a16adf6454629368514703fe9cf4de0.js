// Retro Bowl College Ad Blocker
// Disables all Poki advertising integrations while preserving game functionality

(function() {
    'use strict';

    // Flag to track if ad blocker is active
    window.AdBlockerActive = true;

    // Override Poki SDK initialization to prevent ad loading
    const originalPokiInit = window.PokiSDK_init || function() {};
    window.PokiSDK_init = function() {
        console.log('[AdBlocker] Poki SDK initialization blocked');
        // Return a mock object that prevents actual ad functionality
        return {
            init: function() { return Promise.resolve(); },
            commercialBreak: function() { return Promise.resolve(true); },
            rewardedBreak: function() { return Promise.resolve(true); },
            gameplayStart: function() {},
            gameplayStop: function() {},
            happyTime: function() {},
            destroyAd: function() {},
            getLeaderboard: function() { return Promise.resolve(); },
            shareableURL: function() { return Promise.resolve(); },
            getURLParam: function() { return ''; },
            getLanguage: function() { return 'en'; },
            isAdBlocked: function() { return true; },
            // Stub out all other PokiSDK methods
            captureError: function() {},
            customEvent: function() {},
            gameInteractive: function() {},
            gameLoadingFinished: function() {},
            gameLoadingProgress: function() {},
            gameLoadingStart: function() {},
            muteAd: function() {},
            roundEnd: function() {},
            roundStart: function() {},
            sendHighscore: function() {},
            setDebug: function() {},
            setDebugTouchOverlayController: function() {},
            setLogging: function() {},
            setPlayerAge: function() {},
            setPlaytestCanvas: function() {},
            enableEventTracking: function() {},
            playtestSetCanvas: function() {},
            playtestCaptureHtmlOnce: function() {}
        };
    };

    // Override the uph_poki.js functions to prevent ad execution
    if (typeof poki_commercial_break_raw !== 'undefined') {
        const originalCommercialBreak = poki_commercial_break_raw;
        poki_commercial_break_raw = function(fn) {
            console.log('[AdBlocker] Commercial break blocked');
            if (typeof fn === 'function') {
                fn(false); // Return false to indicate no ad was shown, allowing game to continue
            }
        };
    }

    if (typeof poki_rewarded_break_raw !== 'undefined') {
        const originalRewardedBreak = poki_rewarded_break_raw;
        poki_rewarded_break_raw = function(fn) {
            console.log('[AdBlocker] Rewarded break blocked');
            if (typeof fn === 'function') {
                fn(false); // Return false to indicate no ad was shown, allowing game to continue
            }
        };
    }

    // Override poki_init_raw to prevent PokiSDK loading
    if (typeof poki_init_raw !== 'undefined') {
        const originalPokiInitRaw = poki_init_raw;
        poki_init_raw = function() {
            console.log('[AdBlocker] Poki wrapper init blocked');
            return 0; // Return 0 to indicate PokiSDK is not available/OK
        };
    }

    // Override poki_is_blocked to always return true (ads are blocked)
    if (typeof poki_is_blocked !== 'undefined') {
        const originalPokiIsBlocked = poki_is_blocked;
        poki_is_blocked = function() {
            return true; // Always report ads as blocked
        };
    }

    console.log('[AdBlocker] Retro Bowl College Ad Blocker activated');
})();
