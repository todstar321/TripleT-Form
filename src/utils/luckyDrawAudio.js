/**
 * Timed YouTube Audio Controller for Lucky Draw Modes
 * - general: https://youtu.be/T1RBkVvpBB8 (11s total, reveal at 8s)
 * - grand:   https://youtu.be/Kd0gtcSKG4U (13s total, reveal at 12s)
 */

export const DRAW_AUDIO_CONFIG = {
  general: {
    videoId: "T1RBkVvpBB8",
    url: "https://youtu.be/T1RBkVvpBB8",
    durationSec: 11,
    revealAtSec: 8,
    label: "11 วิ • เปิดผลที่ 8 วิ"
  },
  grand: {
    videoId: "Kd0gtcSKG4U",
    url: "https://youtu.be/Kd0gtcSKG4U",
    durationSec: 13,
    revealAtSec: 12,
    label: "13 วิ • เปิดผลที่ 12 วิ"
  }
};

export const CONTEST_REVEAL_AUDIO_CONFIG = {
  videoId: "jB3fSmHdEG0",
  url: "https://youtu.be/jB3fSmHdEG0",
  durationSec: 76, // ~1:16 min
  countdownStartSec: 45, // start 9..1 countdown at 45s
  countdownFrom: 9,
  revealAtSec: 54, // 45 + 9 = 54s
  label: "1:16 นาที • นับถอยหลัง 9-1 ที่วินาที 45 • เฉลยที่วินาที 54"
};

class LuckyDrawAudioManager {
  constructor() {
    this.player = null;
    this.readyPromise = null;
    this.apiPromise = null;
    this.container = null;
    this.stopTimer = null;
    this.activeSessionId = 0;
  }

  loadYouTubeApi() {
    if (typeof window === "undefined") {
      return Promise.reject(new Error("No window"));
    }
    if (window.YT && window.YT.Player) {
      return Promise.resolve(window.YT);
    }
    if (this.apiPromise) return this.apiPromise;

    this.apiPromise = new Promise((resolve, reject) => {
      const existingScript = document.querySelector(
        'script[src="https://www.youtube.com/iframe_api"]'
      );
      const prevCallback = window.onYouTubeIframeAPIReady;
      let settled = false;

      const finish = () => {
        if (settled) return;
        if (window.YT && window.YT.Player) {
          settled = true;
          resolve(window.YT);
        }
      };

      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevCallback === "function") {
          try {
            prevCallback();
          } catch {}
        }
        finish();
      };

      if (!existingScript) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        tag.async = true;
        tag.onerror = () => {
          if (!settled) {
            settled = true;
            this.apiPromise = null;
            reject(new Error("Failed to load YouTube IFrame API"));
          }
        };
        document.head.appendChild(tag);
      }

      // Safety polling in case API was already loaded before callback wired
      const poll = setInterval(() => {
        if (window.YT && window.YT.Player) {
          clearInterval(poll);
          finish();
        }
      }, 150);

      setTimeout(() => {
        clearInterval(poll);
        if (!settled) {
          settled = true;
          this.apiPromise = null;
          reject(new Error("YouTube IFrame API load timeout"));
        }
      }, 10000);
    });

    return this.apiPromise;
  }

  ensureContainer() {
    if (typeof document === "undefined") return null;
    if (this.container && document.body.contains(this.container)) {
      return this.container;
    }
    const wrapper = document.createElement("div");
    wrapper.id = "sme-fan-lucky-draw-yt-audio";
    // Keep off-screen but rendered (display:none can block audio in some browsers)
    wrapper.style.position = "fixed";
    wrapper.style.left = "-9999px";
    wrapper.style.bottom = "0px";
    wrapper.style.width = "200px";
    wrapper.style.height = "200px";
    wrapper.style.opacity = "0.001";
    wrapper.style.pointerEvents = "none";
    wrapper.style.zIndex = "-1";
    wrapper.setAttribute("aria-hidden", "true");

    const inner = document.createElement("div");
    inner.id = "sme-fan-lucky-draw-yt-player";
    wrapper.appendChild(inner);
    document.body.appendChild(wrapper);
    this.container = wrapper;
    return wrapper;
  }

  init() {
    if (typeof window === "undefined") return Promise.reject(new Error("No window"));
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = this.loadYouTubeApi()
      .then((YT) => {
        this.ensureContainer();
        return new Promise((resolve, reject) => {
          let settled = false;
          try {
            this.player = new YT.Player("sme-fan-lucky-draw-yt-player", {
              width: "200",
              height: "200",
              playerVars: {
                autoplay: 0,
                controls: 0,
                disablekb: 1,
                fs: 0,
                modestbranding: 1,
                playsinline: 1,
                rel: 0,
                origin: window.location.origin
              },
              events: {
                onReady: () => {
                  if (!settled) {
                    settled = true;
                    resolve(this.player);
                  }
                },
                onError: (event) => {
                  if (this.onPlayerError) {
                    this.onPlayerError(event?.data);
                  }
                }
              }
            });
          } catch (err) {
            if (!settled) {
              settled = true;
              this.readyPromise = null;
              reject(err);
            }
          }
        });
      })
      .catch((err) => {
        this.readyPromise = null;
        throw err;
      });

    return this.readyPromise;
  }

  warmup() {
    this.init().catch(() => {
      // Non-fatal: fallback timer will still complete the draw
    });
  }

  async play({ videoId, startSec = 0, durationSec, muted = false, onEnded, onError }) {
    this.stop();
    const sessionId = ++this.activeSessionId;
    this.onPlayerError = onError || null;

    if (durationSec && durationSec > 0) {
      this.stopTimer = setTimeout(() => {
        if (sessionId !== this.activeSessionId) return;
        this.stop();
        if (typeof onEnded === "function") onEnded();
      }, durationSec * 1000);
    }

    if (muted) {
      return;
    }

    try {
      const player = await this.init();
      if (sessionId !== this.activeSessionId) return;

      player.unMute();
      player.setVolume(100);
      player.loadVideoById({
        videoId,
        startSeconds: startSec,
        endSeconds: durationSec
      });
      player.playVideo();
    } catch (err) {
      if (sessionId === this.activeSessionId && typeof onError === "function") {
        onError(err);
      }
    }
  }

  stop() {
    this.activeSessionId++;
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this.onPlayerError = null;
    try {
      if (this.player && typeof this.player.stopVideo === "function") {
        this.player.stopVideo();
      }
    } catch {
      // Ignore player state errors
    }
  }
}

export const luckyDrawAudio = new LuckyDrawAudioManager();
