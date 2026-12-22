/**
 * app.js - Browser entry point, game state machine, input handling, WebAudio sound engine,
 * camera tracking, and screenshot preset generator for Turbo Tumble GP.
 */

import { TRACKS, pointAt, gridSlot } from './track.js';
import { RACERS, aiInput } from './karts.js';
import { createRace, updateRace, standingsOf, playerStanding, formatRaceTime } from './race-engine.js';
import { drawScene, MENU_BUTTONS } from './render.js';

// --- Sound Engine (WebAudio Synth) ---
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.initialized = false;
  }

  init() {
    if (this.initialized) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.ctx = new AudioContext();
      
      // Engine hum oscillator (sawtooth)
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setValueAtTime(60, this.ctx.currentTime);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(400, this.ctx.currentTime);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.setValueAtTime(0, this.ctx.currentTime);

      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();

      this.initialized = true;
    } catch (e) {
      console.warn('WebAudio initialization failed:', e);
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    if (!this.initialized) {
      this.init();
    }
  }

  updateEngineHum(speed, isRacing) {
    if (!this.initialized || !this.engineGain || !this.engineOsc) return;
    if (this.muted || !isRacing) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
      return;
    }
    const absSpeed = Math.abs(speed);
    const freq = 50 + (absSpeed / 460) * 180;
    const vol = 0.03 + (absSpeed / 460) * 0.07;
    this.engineOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.05);
    this.engineGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.05);
  }

  playTone(freqs, durations, type = 'sine', vol = 0.1) {
    if (!this.initialized || this.muted || !this.ctx) return;
    try {
      let t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.connect(gain);
      gain.connect(this.ctx.destination);

      for (let i = 0; i < freqs.length; i++) {
        osc.frequency.setValueAtTime(freqs[i], t);
        t += durations[i] || 0.1;
      }

      gain.gain.setValueAtTime(vol, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, t);
      osc.start();
      osc.stop(t);
    } catch (e) {}
  }

  playMenuClick() {
    this.playTone([440, 880], [0.05, 0.08], 'triangle', 0.08);
  }

  playCountdownBeep(high = false) {
    this.playTone([high ? 880 : 440], [0.2], 'sine', 0.12);
  }

  playGoTone() {
    this.playTone([523, 659, 784, 1046], [0.1, 0.1, 0.1, 0.3], 'triangle', 0.15);
  }

  playPickup() {
    this.playTone([587, 880, 1174], [0.06, 0.06, 0.12], 'sine', 0.1);
  }

  playBoost() {
    this.playTone([200, 400, 800, 1200], [0.08, 0.08, 0.08, 0.2], 'sawtooth', 0.1);
  }

  playSpin() {
    this.playTone([300, 150, 220, 110], [0.1, 0.1, 0.1, 0.15], 'sawtooth', 0.12);
  }

  playFinish() {
    this.playTone([523, 659, 784, 987, 1046], [0.12, 0.12, 0.12, 0.12, 0.4], 'triangle', 0.18);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted && this.engineGain) {
      this.engineGain.gain.setValueAtTime(0, this.ctx.currentTime);
    }
    return this.muted;
  }
}

// --- Main App Controller ---
class GameApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.sound = new SoundEngine();

    this.screen = 'menu'; // 'menu', 'countdown', 'racing', 'paused', 'finished'
    this.menu = {
      trackIndex: 0,
      difficulty: 'normal'
    };

    this.seed = 12345;
    this.race = null;
    this.camera = { x: 640, y: 360, zoom: 1.0 };
    this.message = '';
    this.messageTimer = 0;
    this.showHelp = false;

    this.keys = new Set();
    this.prevKeys = new Set();
    this.useItemTriggered = false;

    this.lastTime = performance.now();
    this.accumulator = 0;
    this.dt = 1 / 60;

    // Attract mode race for menu
    this.attractRace = null;

    this.initListeners();
    this.initAttractMode();
  }

  initAttractMode() {
    this.seed = Math.floor(Math.random() * 1000000);
    this.attractRace = createRace(TRACKS[this.menu.trackIndex], this.seed);
    this.attractRace.phase = 'racing';
  }

  initListeners() {
    window.addEventListener('keydown', (e) => {
      this.sound.resume();
      const k = e.key.toLowerCase();
      
      // Prevent scrolling / defaults for game keys
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'space', 'tab', 'e', 'p', 'r', 'm', 'h'].includes(k) || ['w', 'a', 's', 'd'].includes(k)) {
        e.preventDefault();
      }

      this.keys.add(e.code);
      this.keys.add(k);

      // Edge-triggered actions
      if (k === 'm') {
        const muted = this.sound.toggleMute();
        this.showMessage(muted ? 'Audio Muted' : 'Audio Unmuted', 1.5);
      }
      if (k === 'h') {
        this.showHelp = !this.showHelp;
      }

      if (this.screen === 'menu') {
        if (k === '1') { this.menu.trackIndex = 0; this.sound.playMenuClick(); this.initAttractMode(); }
        if (k === '2') { this.menu.trackIndex = 1; this.sound.playMenuClick(); this.initAttractMode(); }
        if (e.code === 'Enter' || k === 'enter') {
          this.sound.playMenuClick();
          this.startRace();
        }
        if (k === 'arrowup' || k === 'w') {
          if (this.menu.difficulty === 'hard') this.menu.difficulty = 'normal';
          else if (this.menu.difficulty === 'normal') this.menu.difficulty = 'easy';
          this.sound.playMenuClick();
        }
        if (k === 'arrowdown' || k === 's') {
          if (this.menu.difficulty === 'easy') this.menu.difficulty = 'normal';
          else if (this.menu.difficulty === 'normal') this.menu.difficulty = 'hard';
          this.sound.playMenuClick();
        }
        if (k === 'arrowleft' || k === 'a') {
          this.menu.trackIndex = (this.menu.trackIndex - 1 + TRACKS.length) % TRACKS.length;
          this.sound.playMenuClick();
          this.initAttractMode();
        }
        if (k === 'arrowright' || k === 'd') {
          this.menu.trackIndex = (this.menu.trackIndex + 1) % TRACKS.length;
          this.sound.playMenuClick();
          this.initAttractMode();
        }
      } else if (this.screen === 'racing' || this.screen === 'countdown') {
        if (k === 'p' || e.code === 'Escape') {
          this.screen = 'paused';
          this.sound.playMenuClick();
        }
        if (k === 'r') {
          this.startRace();
        }
        if (k === 'e' || k === 'control' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
          this.useItemTriggered = true;
        }
      } else if (this.screen === 'paused') {
        if (k === 'p' || e.code === 'Escape') {
          this.screen = 'racing';
          this.sound.playMenuClick();
        }
        if (k === 'r') {
          this.startRace();
        }
      } else if (this.screen === 'finished') {
        if (e.code === 'Enter' || k === 'enter') {
          this.startRace();
        }
        if (e.code === 'Escape' || k === 'escape') {
          this.screen = 'menu';
          this.initAttractMode();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.keys.delete(e.key.toLowerCase());
    });

    this.canvas.addEventListener('click', (e) => {
      this.sound.resume();
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = 1280 / rect.width;
      const scaleY = 720 / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;

      if (this.screen === 'menu') {
        const b0 = MENU_BUTTONS.track0;
        const b1 = MENU_BUTTONS.track1;
        const diffE = MENU_BUTTONS.diffEasy;
        const diffN = MENU_BUTTONS.diffNormal;
        const diffH = MENU_BUTTONS.diffHard;
        const startB = MENU_BUTTONS.start;

        if (this.isInside(x, y, b0)) {
          this.menu.trackIndex = 0;
          this.sound.playMenuClick();
          this.initAttractMode();
        } else if (this.isInside(x, y, b1)) {
          this.menu.trackIndex = 1;
          this.sound.playMenuClick();
          this.initAttractMode();
        } else if (this.isInside(x, y, diffE)) {
          this.menu.difficulty = 'easy';
          this.sound.playMenuClick();
        } else if (this.isInside(x, y, diffN)) {
          this.menu.difficulty = 'normal';
          this.sound.playMenuClick();
        } else if (this.isInside(x, y, diffH)) {
          this.menu.difficulty = 'hard';
          this.sound.playMenuClick();
        } else if (this.isInside(x, y, startB)) {
          this.sound.playMenuClick();
          this.startRace();
        }
      } else if (this.screen === 'racing') {
        this.useItemTriggered = true;
      } else if (this.screen === 'finished') {
        this.startRace();
      } else if (this.screen === 'paused') {
        this.screen = 'racing';
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'racing') {
        this.screen = 'paused';
      }
    });
  }

  isInside(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  startRace() {
    this.seed = Math.floor(Math.random() * 1000000);
    this.race = createRace(TRACKS[this.menu.trackIndex], this.seed);

    // Apply difficulty scaling to AI karts
    const diffMult = this.menu.difficulty === 'easy' ? 0.75 : (this.menu.difficulty === 'normal' ? 1.0 : 1.25);
    for (let i = 0; i < this.race.karts.length; i++) {
      if (i === this.race.playerIndex) continue;
      this.race.karts[i].skill *= diffMult;
    }

    this.screen = 'countdown';
    this.sound.playMenuClick();
  }

  showMessage(msg, duration = 2.5) {
    this.message = msg;
    this.messageTimer = duration;
  }

  run() {
    // Check for screenshot URL parameters
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    const seedParam = parseInt(params.get('seed'), 10);
    if (shot && !isNaN(seedParam)) {
      this.generateScreenshotPreset(shot, seedParam);
      return;
    }

    // Normal game loop
    requestAnimationFrame((t) => this.loop(t));
  }

  generateScreenshotPreset(shot, seed) {
    const track = TRACKS[0];
    this.race = createRace(track, seed);
    this.screen = 'racing';

    if (shot === 'grid') {
      this.screen = 'countdown';
      this.race.phase = 'countdown';
      this.race.countdownTimer = 3.0;
    } else if (shot === 'cover') {
      // Mid-race lap 2, player in 2nd place close behind leader
      for (const k of this.race.karts) {
        k.lap = 2;
        k.progress = track.length * 1.2 + (8 - k.index) * 20;
      }
      const p = this.race.karts[this.race.playerIndex];
      p.progress = track.length * 1.25;
      p.boostTimer = 2.0;
      const leader = this.race.karts[1];
      leader.progress = track.length * 1.28;
      // update positions
      this.race.karts.sort((a, b) => b.progress - a.progress);
      for (let i = 0; i < this.race.karts.length; i++) {
        this.race.karts[i].position = i + 1;
      }
    } else if (shot === 'items') {
      const p = this.race.karts[this.race.playerIndex];
      p.item = 'seeker';
      this.race.karts[1].shieldTimer = 5.0;
      this.race.hazards.push({ x: p.x - 50, y: p.y - 20, owner: p.index, age: 2 });
      this.race.projectiles.push({ x: p.x + 80, y: p.y, angle: 0, speed: 800, owner: p.index, targetIndex: 1, age: 0.5 });
    } else if (shot === 'finish') {
      this.screen = 'finished';
      this.race.phase = 'finished';
      for (let i = 0; i < this.race.karts.length; i++) {
        const k = this.race.karts[i];
        k.finished = true;
        k.finishTime = 72.4 + i * 1.5;
        k.position = i + 1;
      }
    }

    // Draw once
    const time = 12.34;
    const playerKart = this.race.karts[this.race.playerIndex];
    this.camera.x = playerKart.x;
    this.camera.y = playerKart.y;
    this.camera.zoom = 1.0;

    const view = {
      race: this.race,
      camera: this.camera,
      width: 1280,
      height: 720,
      screen: this.screen,
      time,
      message: shot === 'cover' ? 'Final Lap!' : '',
      showHelp: false,
      menu: this.menu
    };

    drawScene(this.ctx, view);
    document.title = `Turbo Tumble GP - Shot: ${shot}`;
    window.__shotReady = true;
    console.log(`[Screenshot Preset Ready] ${shot} with seed ${seed}`);
  }

  loop(currentTime) {
    const frameTime = (currentTime - this.lastTime) / 1000;
    this.lastTime = currentTime;
    const dt = Math.min(frameTime, 0.1);
    this.accumulator += dt;

    const timeSec = currentTime * 0.001;

    // Fixed timestep updates at 60Hz
    while (this.accumulator >= this.dt) {
      this.update(this.dt);
      this.accumulator -= this.dt;
    }

    this.render(timeSec);
    requestAnimationFrame((t) => this.loop(t));
  }

  update(dt) {
    if (this.messageTimer > 0) {
      this.messageTimer -= dt;
      if (this.messageTimer <= 0) {
        this.message = '';
      }
    }

    if (this.screen === 'menu') {
      if (this.attractRace) {
        // Run attract mode simulation
        for (const kart of this.attractRace.karts) {
          const input = aiInput(kart, this.attractRace.track, this.attractRace.raceTime);
          import('./karts.js').then(({ stepKart }) => {
            stepKart(kart, input, dt, this.attractRace.track);
          });
        }
        this.attractRace.raceTime += dt;
        if (this.attractRace.raceTime > 45) {
          this.initAttractMode();
        }
      }
      return;
    }

    if (this.screen === 'racing' || this.screen === 'countdown' || this.screen === 'finished') {
      // Build player input
      let throttle = 0;
      let brake = false;
      let steer = 0;
      let drift = false;

      if (this.keys.has('ArrowUp') || this.keys.has('w')) throttle = 1.0;
      if (this.keys.has('ArrowDown') || this.keys.has('s')) brake = true;
      if (this.keys.has('ArrowLeft') || this.keys.has('a')) steer -= 1.0;
      if (this.keys.has('ArrowRight') || this.keys.has('d')) steer += 1.0;
      if (this.keys.has(' ') || this.keys.has('space') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) drift = true;

      const playerInput = {
        throttle,
        brake,
        steer,
        drift,
        useItem: this.useItemTriggered
      };
      this.useItemTriggered = false;

      const events = updateRace(this.race, playerInput, dt);
      
      // Handle sound and events
      const playerKart = this.race.karts[this.race.playerIndex];
      this.sound.updateEngineHum(playerKart.speed, (this.screen === 'racing' || this.screen === 'finished'));

      for (const ev of events) {
        if (ev.type === 'start') {
          this.sound.playGoTone();
          this.showMessage('GO!', 1.2);
        } else if (ev.type === 'pickup') {
          if (ev.kartIndex === this.race.playerIndex) {
            this.sound.playPickup();
            this.showMessage(`Got ${ev.item.toUpperCase()}!`, 1.8);
          }
        } else if (ev.type === 'use') {
          if (ev.item === 'turbo') this.sound.playBoost();
          if (ev.item === 'seeker') this.sound.playTone([600, 900], [0.1, 0.1], 'triangle', 0.15);
        } else if (ev.type === 'spin' || ev.type === 'blocked') {
          if (ev.kartIndex === this.race.playerIndex) {
            this.sound.playSpin();
            this.showMessage(ev.type === 'blocked' ? 'Shield Blocked!' : 'Spun Out!', 1.5);
          }
        } else if (ev.type === 'finish') {
          if (ev.kartIndex === this.race.playerIndex) {
            this.sound.playFinish();
            this.screen = 'finished';
          }
        }
      }

      if (this.race.phase === 'countdown') {
        const tVal = Math.ceil(this.race.countdownTimer);
        if (tVal !== this.prevCountdownInt) {
          this.prevCountdownInt = tVal;
          if (tVal > 0) this.sound.playCountdownBeep(tVal === 1);
        }
      }

      if (this.race.phase === 'finished' && this.screen === 'racing') {
        this.screen = 'finished';
        this.sound.playFinish();
      }
    }
  }

  render(currentTime) {
    const ctx = this.ctx;
    const width = 1280;
    const height = 720;

    let targetRace = this.race;
    if (this.screen === 'menu') {
      targetRace = this.attractRace;
    }

    // Camera follow target
    if (targetRace) {
      let targetKart = targetRace.karts[targetRace.playerIndex];
      if (this.screen === 'menu' && targetRace.karts.length > 0) {
        // Follow race leader in attract mode
        const standings = standingsOf(targetRace);
        targetKart = standings[0] || targetRace.karts[0];
      }

      if (targetKart) {
        const lookAheadX = targetKart.x + Math.cos(targetKart.angle) * 70 + targetKart.vx * 0.25;
        const lookAheadY = targetKart.y + Math.sin(targetKart.angle) * 70 + targetKart.vy * 0.25;
        this.camera.x += (lookAheadX - this.camera.x) * 0.1;
        this.camera.y += (lookAheadY - this.camera.y) * 0.1;
        
        const speedRatio = Math.min(1, Math.abs(targetKart.speed) / 500);
        const targetZoom = (1.0 - speedRatio * 0.2) * 1.3;
        this.camera.zoom += (targetZoom - this.camera.zoom) * 0.05;
      }
    }

    const view = {
      race: targetRace,
      camera: this.camera,
      width,
      height,
      screen: this.screen === 'menu' ? 'menu' : this.screen,
      time: timeSec,
      message: this.message,
      showHelp: this.showHelp,
      menu: this.menu
    };

    drawScene(ctx, view);
  }
}

// Start app on DOMContentLoaded
window.addEventListener('DOMContentLoaded', () => {
  const app = new GameApp();
  app.run();
});
