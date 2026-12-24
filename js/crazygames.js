// Safe CrazyGames HTML5 SDK v3 Bridge for Skyward Ace
// Works seamlessly on CrazyGames, local dev, and standalone hosts (GitHub Pages / mobile PWA).
(function (global) {
  let sdk = null;
  let env = "disabled"; // "crazygames" | "local" | "disabled"
  let ready = false;
  let initPromise = null;
  let loadingStopped = false;
  let isPlaying = false;

  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      if (!global.CrazyGames || !global.CrazyGames.SDK) {
        ready = true;
        env = "disabled";
        return false;
      }
      sdk = global.CrazyGames.SDK;
      try {
        if (sdk.game && typeof sdk.game.loadingStart === "function") {
          sdk.game.loadingStart();
        }
      } catch (e) {
        // Ignore pre-init loadingStart errors
      }
      try {
        await sdk.init();
        env = sdk.environment || "disabled";
        ready = true;
      } catch (e) {
        env = "disabled";
        ready = true;
      }
      stopLoading();
      return isActive();
    })();
    return initPromise;
  }

  function stopLoading() {
    if (loadingStopped || !sdk || !sdk.game || typeof sdk.game.loadingStop !== "function") return;
    loadingStopped = true;
    try {
      sdk.game.loadingStop();
    } catch (e) {
      // Ignore if already stopped or disabled
    }
  }

  function isActive() {
    return ready && env !== "disabled";
  }

  function isAdSupported() {
    return ready && (env === "crazygames" || env === "local");
  }

  function gameplayStart() {
    if (isPlaying) return;
    isPlaying = true;
    if (!isActive() || !sdk || !sdk.game || typeof sdk.game.gameplayStart !== "function") return;
    try {
      sdk.game.gameplayStart();
    } catch (e) {
      // Ignore disabled/mock errors
    }
  }

  function gameplayStop() {
    if (!isPlaying) return;
    isPlaying = false;
    if (!isActive() || !sdk || !sdk.game || typeof sdk.game.gameplayStop !== "function") return;
    try {
      sdk.game.gameplayStop();
    } catch (e) {
      // Ignore disabled/mock errors
    }
  }

  function happytime() {
    if (!isActive() || !sdk || !sdk.game || typeof sdk.game.happytime !== "function") return;
    try {
      sdk.game.happytime();
    } catch (e) {
      // Ignore disabled/mock errors
    }
  }

  // Requests "midgame" or "rewarded" ad via CrazyGames SDK v3 callbacks.
  // Always restores gameplay/audio via onComplete(rewardedSuccess).
  function requestAd(type, onBegin, onComplete) {
    if (!isAdSupported() || !sdk || !sdk.ad || typeof sdk.ad.requestAd !== "function") {
      if (onComplete) onComplete(false);
      return;
    }
    let finished = false;
    const finish = (ok) => {
      if (finished) return;
      finished = true;
      if (onComplete) onComplete(ok);
    };
    try {
      sdk.ad.requestAd(type === "rewarded" ? "rewarded" : "midgame", {
        adStarted: () => {
          if (onBegin) onBegin();
        },
        adFinished: () => finish(true),
        adError: () => finish(false),
      });
    } catch (e) {
      finish(false);
    }
  }

  global.CG = {
    init,
    stopLoading,
    isActive,
    isAdSupported,
    gameplayStart,
    gameplayStop,
    happytime,
    requestAd,
    getEnvironment: () => env,
  };
})(window);
