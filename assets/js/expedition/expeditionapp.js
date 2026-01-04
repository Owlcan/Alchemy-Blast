// Alchemy Blaster - Rail Shooter Mini-Game
class AlchemyBlaster {
    constructor(options = {}) {
        // Save options
        this.options = options;
        this.container = options.container || document.getElementById('expedition-container');
        this.sounds = options.sounds || {};
        this.onRewardsCollected = options.onRewardsCollected;
        this.onReturnToMenu = options.onReturnToMenu;
        this.onExit = options.onExit;
        this.enemyStyle = options.enemyStyle || 'default';

        // Logical game resolution (gameplay math should use these, not the backing canvas size)
        this.width = Number(options.width) || 640;
        this.height = Number(options.height) || 800;
        this.dpr = Math.max(1, window.devicePixelRatio || 1);
        
        // Create canvas
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.canvas.style.cursor = 'none';

        // HiDPI rendering: keep game coordinates in logical pixels, scale backing store for crisp rendering.
        this.applyCanvasResolution();
        
        // Add canvas to container if provided
        if (this.container) {
            this.container.innerHTML = '';
            this.container.appendChild(this.canvas);
        }

        this.gameState = 'loading';
        this.selectedCharacter = null; // Add character selection state
        // Run mode: 'zonePatrol' (default) or 'bossRush'
        this.runMode = 'zonePatrol';
        // Menu stage: select mode first, then character.
        this.menuStage = 'mode';
        this.isPaused = false;
        this.score = 0;
        this.round = 1;
        this.wave = 1;
        // Boss Rush mode progression
        this.bossRushBossIndex = 1;
        this._bossRushPendingRoundAdvance = false;
        this._bossRushLastAlchemyRewardScore = 0;
        this.assets = {
            images: {},
            sounds: {},
            loaded: 0,
            total: 0
        };
        this.player = null;
        this.projectiles = [];
        this.enemies = [];
        this.particles = [];
        this.powerups = [];
        this.loot = [];
        // Extra item drops earned during a run (queued and awarded only at end screen).
        this._queuedEndRewards = [];

        // Combo system: increases drop score by +0.01% per combo point.
        // Combo breaks if any drop that entered the playfield falls off uncollected.
        this.comboCount = 0;

        // Extra lives (earned during a run)
        this.lives = 0;
        this.maxLives = 3;

        // Advanced power progression (green potions)
        this.specialCharge = 0;
        this.specialChargeMax = 100;
        this.specialChargesStored = 0;
        this._lastSpecialUseAt = 0;

        // Space-invaders formation controller (used when enemyStyle === 'invaders')
        this.invaderFormation = {
            dx: 0,
            dy: -180,
            dir: 1,
            speedPxPerMs: 0.055,
            stepDownPx: 22,
            paddingPx: 20,
            maxBottomRatio: 0.55,
            bounceCooldownMs: 0
        };
        this._lastEnemyUpdateTime = 0;
        
        // Initialize input handling
        this.keys = {
            left: false,
            right: false
        };
        this.mousePosition = { x: 0, y: 0 };
        this.isShooting = false;

        // Bind event handlers to this instance
        this.handleKeyDown = this.handleKeyDown.bind(this);
        this.handleKeyUp = this.handleKeyUp.bind(this);
        this.handleMouseMove = this.handleMouseMove.bind(this);
        this.handleMouseDown = this.handleMouseDown.bind(this);
        this.handleMouseUp = this.handleMouseUp.bind(this);
        this.handleContextMenu = (e) => e.preventDefault();

        this._isDestroyed = false;
        this._rafId = null;

        this.setupEventListeners();
        
        // Load assets after events are set up
        this.loadAssets();
    }

    getComboMultiplier() {
        const c = Math.max(0, Number(this.comboCount) || 0);
        return 1 + c * 0.0001;
    }

    breakCombo() {
        this.comboCount = 0;
    }

    noteDropEnteredPlayfield(drop) {
        if (!drop) return;
        drop._comboEntered = true;
    }

    noteDropMissed(drop) {
        if (!drop) return;
        if (drop._comboEntered && !drop._comboCollected) {
            this.breakCombo();
        }
    }

    noteDropCollected(drop, baseScore = 0) {
        if (!drop) return;
        drop._comboCollected = true;
        this.comboCount = (Number(this.comboCount) || 0) + 1;
        const score = Math.max(0, Number(baseScore) || 0);
        if (score > 0) {
            this.score += Math.round(score * this.getComboMultiplier());
        }
    }

    getLegendaryRewardIds() {
        try {
            if (typeof ingredients !== 'undefined' && Array.isArray(ingredients)) {
                return ingredients
                    .filter(i => i && i.id && typeof i.category === 'string' && i.category.toLowerCase().includes('legendary'))
                    .map(i => i.id);
            }
        } catch (_) {
            // ignore
        }

        return ['night-sky', 'azure-cream', 'star-sugar', 'lunar-egg', 'starsoaked-vanilla', 'legendary1'];
    }

    getVrp100RewardIds() {
        // No explicit VRP values exist in the current item datasets; use the common Zone Patrol pool.
        const list = (typeof this.getLissomePlainsItemIds === 'function') ? this.getLissomePlainsItemIds() : [];
        return Array.isArray(list) && list.length ? list : ['egg', 'cream', 'rock-salt', 'savour-herb'];
    }

    getPotionPickupScore(type) {
        switch (type) {
            case 'health': return 35;
            case 'power': return 35;
            case 'shield': return 45;
            case 'life': return 120;
            case 'projectile': return 55;
            case 'mystic': return 85;
            default: return 0;
        }
    }

    getPowerupOnScreenLimit(type) {
        // Gameplay caps:
        // - Blue (shield) potions: max 1 on screen at a time
        // - Red (health) potions: max 2 on screen at a time
        // - Extra lives: max 1 on screen at a time
        // - Green (power) potions: no cap (unchanged)
        if (type === 'shield') return 1;
        if (type === 'health') return 2;
        if (type === 'life') return 1;
        if (type === 'projectile') return 1;
        if (type === 'mystic') return 1;
        return Infinity;
    }

    countPowerupsOnScreen(type) {
        if (!this.powerups || !this.powerups.length) return 0;
        return this.powerups.reduce((count, p) => (p && p.type === type ? count + 1 : count), 0);
    }

    canSpawnPowerupType(type) {
        const limit = this.getPowerupOnScreenLimit(type);
        if (!Number.isFinite(limit)) return true;
        return this.countPowerupsOnScreen(type) < limit;
    }

    getLissomePlainsItemIds() {
        // Common items as defined in the design doc.
        return [
            'cotton-fluff', 'egg', 'butter', 'cream', 'birch-syrup',
            'fractal-copper', 'flour', 'rock-salt', 'savour-herb',
            'sweetleaf', 'spring-water', 'barkgum', 'berrimaters'
        ];
    }

    queueEndRewards(rewards = []) {
        const aggregated = (rewards || [])
            .filter(r => r && r.id && (Number(r.amount) || 0) > 0)
            .map(r => ({ id: r.id, amount: Number(r.amount) || 1 }));
        if (!aggregated.length) return;
        if (!Array.isArray(this._queuedEndRewards)) this._queuedEndRewards = [];
        this._queuedEndRewards.push(...aggregated);
    }

    queueEndRewardItem(id, amount = 1) {
        if (!id) return;
        this.queueEndRewards([{ id, amount }]);
    }

    getLootBaseValue(round = this.round) {
        // Scale per-loot value from 100 (early) up to 10000 (late).
        const r = Math.max(1, Number(round) || 1);
        const t = Math.max(0, Math.min(1, (r - 1) / 39)); // round 1..40 => 0..1
        return Math.round(100 + (10000 - 100) * t);
    }

    pickTreasureTier() {
        // Order (common -> rare): bronze, silver, pamp ("diaper"), gold, scepter, chest, grimoire
        const tiers = [
            { tier: 'bronze', w: 5.0 },
            { tier: 'silver', w: 3.2 },
            { tier: 'pamp', w: 2.4 },
            { tier: 'gold', w: 1.8 },
            { tier: 'scepter', w: 1.0 },
            { tier: 'chest', w: 0.75 },
            { tier: 'grimoire', w: 0.35 }
        ];
        const totalW = tiers.reduce((sum, t) => sum + t.w, 0);
        let r = Math.random() * totalW;
        for (const t of tiers) {
            r -= t.w;
            if (r <= 0) return t.tier;
        }
        return 'bronze';
    }

    pickTreasureSpriteKeyForTier(tier) {
        const map = {
            bronze: ['bronzepile', 'bronzecrown'],
            silver: ['silverpile', 'silvercrown'],
            pamp: ['treasurepamp'],
            gold: ['goldpile', 'goldcrown'],
            scepter: ['rattlescepter'],
            chest: ['treasurechest'],
            grimoire: ['treasuregrimoire']
        };
        const options = map[tier] || map.bronze;
        return options[Math.floor(Math.random() * options.length)];
    }

    getTreasureTierValueMultiplier(tier) {
        return {
            bronze: 0.75,
            silver: 0.90,
            pamp: 1.00,
            gold: 1.05,
            scepter: 1.12,
            chest: 1.18,
            grimoire: 1.25
        }[tier] || 1.0;
    }

    spawnTreasureDrop(x, y, { countMin = 1, countMax = 1 } = {}) {
        const count = Math.max(1, Math.floor(countMin + Math.random() * (countMax - countMin + 1)));
        for (let i = 0; i < count; i++) {
            const tier = this.pickTreasureTier();
            const spriteKey = this.pickTreasureSpriteKeyForTier(tier);
            const base = this.getLootBaseValue();
            const mult = this.getTreasureTierValueMultiplier(tier);
            const jitter = 0.85 + Math.random() * 0.30;
            const value = Math.max(1, Math.min(10000, Math.round(base * mult * jitter)));

            const ox = (Math.random() - 0.5) * 240;
            const oy = (Math.random() - 0.5) * 60;
            this.loot.push(new Loot(this, x + ox, y + oy, spriteKey, value));
        }
    }

    pickWeightedPowerupType(weights) {
        const allowed = (weights || []).filter((item) => item && item.type && this.canSpawnPowerupType(item.type));
        if (!allowed.length) return null;

        const totalW = allowed.reduce((sum, item) => sum + (Number(item.w) || 0), 0);
        if (!(totalW > 0)) return null;

        let r = Math.random() * totalW;
        for (const item of allowed) {
            r -= (Number(item.w) || 0);
            if (r <= 0) return item.type;
        }
        return allowed[allowed.length - 1].type;
    }

    applyCanvasResolution() {
        // Backing-store pixels
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        this.dpr = dpr;

        this.canvas.width = Math.round(this.width * dpr);
        this.canvas.height = Math.round(this.height * dpr);

        // CSS size (actual on-screen size is controlled by CSS, but this is a sensible default)
        this.canvas.style.width = `${this.width}px`;
        this.canvas.style.height = `${this.height}px`;

        // Reset any prior transforms then scale so drawing uses logical pixels.
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.ctx.imageSmoothingEnabled = true;
        try {
            this.ctx.imageSmoothingQuality = 'high';
        } catch (_) {
            // ignore
        }
    }

    handleMouseUp(e) {
        if (e.button === 0) { // Left click
            this.isShooting = false;
        }

        if (e.button === 2) { // Right click release (charge shot)
            if (e && typeof e.preventDefault === 'function') e.preventDefault();
            if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
            if (this.gameState === 'playing' && this.player && typeof this.player.releaseChargeShot === 'function') {
                this.player.releaseChargeShot();
            }
        }
    }

    setupEventListeners() {
        document.addEventListener('keydown', this.handleKeyDown);
        document.addEventListener('keyup', this.handleKeyUp);
        this.canvas.addEventListener('mousemove', this.handleMouseMove);
        this.canvas.addEventListener('mousedown', this.handleMouseDown);
        this.canvas.addEventListener('mouseup', this.handleMouseUp);
        this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    }

    removeEventListeners() {
        document.removeEventListener('keydown', this.handleKeyDown);
        document.removeEventListener('keyup', this.handleKeyUp);
        if (this.canvas) {
            this.canvas.removeEventListener('mousemove', this.handleMouseMove);
            this.canvas.removeEventListener('mousedown', this.handleMouseDown);
            this.canvas.removeEventListener('mouseup', this.handleMouseUp);
            this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
        }
    }

    destroy() {
        if (this._isDestroyed) return;
        this._isDestroyed = true;
        if (this._rafId != null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
        this.removeEventListeners();
        if (this.container) {
            this.container.innerHTML = '';
        }
    }

    async loadAssets() {
        const imagesToLoad = {
            'playerLeft': './assets/images/darklings/dereleft.webp',
            'playerRight': './assets/images/darklings/dereright.webp',
            'playerHP1': './assets/images/darklings/derehp1.webp',
            'playerHP2': './assets/images/darklings/derehp2.webp',
            'playerHP3': './assets/images/darklings/derehp3.webp',
            'shot1': './assets/images/darklings/shot1.webp',
            'shot1a': './assets/images/darklings/shot1a.webp',
            'shot1b': './assets/images/darklings/shot1b.webp',
            'shotImpact1': './assets/images/darklings/shotimpact1.webp',
            'shotImpact2': './assets/images/darklings/shotimpact2.webp',
            'background': './assets/images/darklings/lissomeplainsBG.webp',
            'foreground': './assets/images/darklings/lissomeplainsFG.webp',
            'gameOver': './assets/images/darklings/deregameover.webp',
            // Aliza character sprites
            'alizaLeft': './assets/images/darklings/alizaleft.webp',
            'alizaRight': './assets/images/darklings/alizaright.webp',
            'alizaShot1': './assets/images/darklings/alizashot1.webp',
            'alizaShot2': './assets/images/darklings/alizashot2.webp',
            'alizaShot3': './assets/images/darklings/alizashot3.webp',
            'alizaShotImpact1': './assets/images/darklings/alizashotimpact1.webp',
            'alizaShotImpact2': './assets/images/darklings/alizashotimpact2.webp',
            // Character select images
            'dereharacterselect': './assets/images/darklings/dereharacterselect.webp',
            'alizacharacterselect': './assets/images/darklings/alizacharacterselect.webp',
            // Add potion images
            'healthPotion': './assets/images/darklings/health_potion.webp',
            'powerPotion': './assets/images/darklings/power_potion.webp',
            'shieldPotion': './assets/images/darklings/shield_potion.webp',
            'projectilePotion': './assets/images/darklings/projectile_potion.webp',
            'mysticTonic': './assets/images/Mystic Surge Tonic.webp',
            // Treasure (score loot)
            'bronzecrown': './assets/images/treasure/bronzecrown.webp',
            'bronzepile': './assets/images/treasure/bronzepile.webp',
            'silvercrown': './assets/images/treasure/silvercrown.webp',
            'silverpile': './assets/images/treasure/silverpile.webp',
            'goldcrown': './assets/images/treasure/goldcrown.webp',
            'goldpile': './assets/images/treasure/goldpile.webp',
            'rattlescepter': './assets/images/treasure/rattlescepter.webp',
            'treasurechest': './assets/images/treasure/treasurechest.webp',
            'treasuregrimoire': './assets/images/treasure/treasuregrimoire.webp',
            'treasurepamp': './assets/images/treasure/treasurepamp.webp',
            // Enemy sprites with correct paths using darklingmob filenames
            'darkling1': './assets/images/darklings/darklingmob1.webp',
            'darkling2': './assets/images/darklings/darklingmob2.webp',
            'darkling3': './assets/images/darklings/darklingmob3.webp',
            'darkling4': './assets/images/darklings/darklingmob4.webp',
            'darkling5': './assets/images/darklings/darklingmob5.webp',
            'darkling6': './assets/images/darklings/darklingmob6.webp',
            'darkling7': './assets/images/darklings/darklingmob7.webp',
            'darkling8': './assets/images/darklings/darklingmob8.webp',
            'darkling9': './assets/images/darklings/darklingmob9.webp',
            'darkling10': './assets/images/darklings/darklingmob10.webp',
            'darkling11': './assets/images/darklings/darklingmob11.webp',
            'darkling12': './assets/images/darklings/darklingmob12.webp',
            'darkling13': './assets/images/darklings/darklingmob13.webp',
            'darkling14': './assets/images/darklings/darklingmob14.webp',
            'darkling15': './assets/images/darklings/darklingmob15.webp',
            'darkling16': './assets/images/darklings/darklingmob16.webp',
            'darkling17': './assets/images/darklings/darklingmob17.webp',
            'darkling18': './assets/images/darklings/darklingmob18.webp',
            'darkling19': './assets/images/darklings/darklingmob19.webp',
            'darkling20': './assets/images/darklings/darklingmob20.webp',
            'darkling21': './assets/images/darklings/darklingmob21.webp',
            'darkling22': './assets/images/darklings/darklingmob22.webp',
            'darkling23': './assets/images/darklings/darklingmob23.webp',
            'darkling24': './assets/images/darklings/darklingmob24.webp',
            'darkling25': './assets/images/darklings/darklingmob25.webp',
            'darkling26': './assets/images/darklings/darklingmob26.webp',
            'darkling27': './assets/images/darklings/darklingmob27.webp',
            'darklingboss1': './assets/images/darklings/darklingboss1.webp',
            'darklingboss2': './assets/images/darklings/darklingboss2.webp',
            'darklingboss3': './assets/images/darklings/darklingboss3.webp',
            // New bosses / midbosses
            'darkempress1': './assets/images/darklings/darkempress1.webp',
            'darkempress2': './assets/images/darklings/darkempress2.webp',
            'darkempress3': './assets/images/darklings/darkempress3.webp',
            'darkempress4': './assets/images/darklings/darkempress4.webp',
            'darkempress5': './assets/images/darklings/darkempress5.webp',
            'darkempress6': './assets/images/darklings/darkempress6.webp',
            'darkempress7': './assets/images/darklings/darkempress7.webp',
            // Zone Patrol bosses (midboss set)
            'darkmidboss1': './assets/images/darklings/darkmidboss1.webp',
            'darkmidboss2': './assets/images/darklings/darkmidboss2.webp',
            'darkmidboss3': './assets/images/darklings/darkmidboss3.webp',
            'darkmidboss4': './assets/images/darklings/darkmidboss4.webp',
            'darkmidboss5': './assets/images/darklings/darkmidboss5.webp',
            'darkmidboss6': './assets/images/darklings/darkmidboss6.webp',
            'darkmidboss7': './assets/images/darklings/darkmidboss7.webp',
            'darkmidboss8': './assets/images/darklings/darkmidboss8.webp',
            'darkmidboss9': './assets/images/darklings/darkmidboss9.webp',
            'darkmidboss10': './assets/images/darklings/darkmidboss10.webp',
            'darkmidboss11': './assets/images/darklings/darkmidboss11.webp',
            'darkmidboss12': './assets/images/darklings/darkmidboss12.webp',
            'darkforgedtitans1': './assets/images/darklings/darkforgedtitans (1).webp',
            'darkforgedtitans2': './assets/images/darklings/darkforgedtitans (2).webp',
            'darkforgedtitans3': './assets/images/darklings/darkforgedtitans (3).webp',
            'darkforgedtitans4': './assets/images/darklings/darkforgedtitans (4).webp',
            'darkforgedtitans5': './assets/images/darklings/darkforgedtitans (5).webp',
            'darkforgedtitans6': './assets/images/darklings/darkforgedtitans (6).webp',
            'darklingcolossus': './assets/images/darklings/darklingcolossus.webp',
            'darklingcolossusascendant': './assets/images/darklings/darklingcolossusascendant.webp',
            // Enemy projectile sprites
            'darklingshot1': './assets/images/darklings/darklingshot1.webp',
            'darklingshot2': './assets/images/darklings/darklingshot2.webp',
            'darklingshot3': './assets/images/darklings/darklingshot3.webp',
            'darklingshot4': './assets/images/darklings/darklingshot4.webp',
            'darklingshot5': './assets/images/darklings/darklingshot5.webp',
            'darklingshot6': './assets/images/darklings/darklingshot6.webp',
            'darklingshot7': './assets/images/darklings/darklingshot7.webp',
            'darklingshotimpact': './assets/images/darklings/darklingshotimpact.webp',
            'deregameover': './assets/images/darklings/deregameover.webp',
            'alizagameover': './assets/images/darklings/alizagameover.webp',
        };

        // Print out all image paths to confirm they exist
        console.log("Loading the following image paths:", Object.values(imagesToLoad));

        const soundsToLoad = {
            hit1: 'hit1.wav',
            hit2: 'hit2.wav',
            shoot: 'shoot.wav',
            victory: 'victory.wav',
            victory1: 'victory1.wav',
            victory2: 'victory2.wav',
            gameOver: 'gameover.wav',
            gameOver1: 'gameover1.wav',
            spellfire: ['spellfire.wav', 'spellfire1.mp3', 'spellfire2.mp3', 'spellfire3.mp3'],
            // Add potion sounds
            potion1: 'potion1.wav',
            potion2: 'potion2.wav',
            potion3: 'potion3.wav',
            potion4: 'potion4.wav',
            // Add Aliza's sounds
            alizaVictory1: 'alizavictory1.wav',
            alizaVictory2: 'alizavictory2.wav',
            alizaGameOver1: 'alizagameover1.wav',
            alizaGameOver2: 'alizagameover2.wav',
            alizaHit1: 'alizahit1.wav',
            alizaHit2: 'alizahit2.wav'
        };

        this.assets.total = Object.keys(imagesToLoad).length + Object.keys(soundsToLoad).length;

        // Load images
        for (const [key, path] of Object.entries(imagesToLoad)) {
            this.loadImage(key, path);
        }

        // Load sounds
        for (const [key, path] of Object.entries(soundsToLoad)) {
            if (Array.isArray(path)) {
                this.assets.sounds[key] = path.map(p => this.loadSound(p));
            } else {
                this.assets.sounds[key] = this.loadSound(path);
            }
        }
    }

    loadImage(key, path) {
        const img = new Image();
        img.src = path;
        console.log(`Loading image: ${key} from path: ${path}`);
        img.onload = () => {
            console.log(`Successfully loaded image: ${key}`);
            this.assets.images[key] = img;
            this.assets.loaded++;
            this.checkAllAssetsLoaded();
        };
        img.onerror = (error) => {
            console.error(`Failed to load image: ${key} from path: ${path}`, error);
            this.assets.loaded++;
            this.checkAllAssetsLoaded();
        };
    }

    loadSound(path) {
        const fullPath = `assets/sounds/${path}`;
        const resolved = (window.__PORTABLE_ASSET_URLS && window.__PORTABLE_ASSET_URLS[fullPath]) ? window.__PORTABLE_ASSET_URLS[fullPath] : fullPath;
        const audio = new Audio(resolved);
        audio.oncanplaythrough = () => {
            this.assets.loaded++;
            this.checkAllAssetsLoaded();
        };
        audio.onerror = () => {
            console.error(`Failed to load sound: ${path}`);
            this.assets.loaded++;
            this.checkAllAssetsLoaded();
        };
        return audio;
    }

    checkAllAssetsLoaded() {
        if (this.assets.loaded === this.assets.total) {
            this.initGame();
        }
    }

    initGame() {
        this.gameState = 'menu';
        this.player = new Player(this);

        // Default menu stage when starting a new run.
        this.menuStage = 'mode';
        this.runMode = 'zonePatrol';
        this.bossRushBossIndex = 1;
        this._bossRushPendingRoundAdvance = false;
        this._bossRushLastAlchemyRewardScore = 0;

        // Reset formation state when (re)starting the game
        this.invaderFormation.dx = 0;
        this.invaderFormation.dy = -180;
        this.invaderFormation.dir = 1;
        this.invaderFormation.bounceCooldownMs = 0;

        this.startGameLoop();
    }

    startGameLoop() {
        const tick = () => {
            if (this._isDestroyed) return;
            this.update();
            this.draw();
            this._rafId = requestAnimationFrame(tick);
        };

        if (this._rafId != null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }

        tick();
    }

    closeEndScreen() {
        const parent = this.canvas && this.canvas.parentElement;
        if (!parent) return;
        const existing = parent.querySelectorAll('.game-over-screen');
        existing.forEach((el) => el && el.remove && el.remove());
    }

    escapeHtml(text) {
        return String(text)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    }

    getIngredientInfoById(id) {
        try {
            if (typeof ingredients !== 'undefined' && Array.isArray(ingredients)) {
                const found = ingredients.find(i => i && i.id === id);
                if (found) return found;
            }
        } catch (_) {
            // ignore
        }
        return null;
    }

    showEndScreen({ title, subtitle } = {}) {
        // Ensure we never stack multiple overlays.
        this.closeEndScreen();
        const rewards = arguments[0] && Array.isArray(arguments[0].rewardsOverride)
            ? arguments[0].rewardsOverride
            : this.distributeRewards();

        const endScreen = document.createElement('div');
        endScreen.className = 'game-over-screen';
        endScreen.style.maxHeight = 'calc(100% - 24px)';
        endScreen.style.overflow = 'hidden';
        // Make sure the overlay is actually on top (expedition.html doesn't define this CSS).
        endScreen.style.position = 'absolute';
        endScreen.style.top = '50%';
        endScreen.style.left = '50%';
        endScreen.style.transform = 'translate(-50%, -50%)';
        endScreen.style.zIndex = '2000';
        endScreen.style.minWidth = '320px';
        endScreen.style.maxWidth = 'min(560px, calc(100% - 16px))';
        endScreen.style.background = 'rgba(0, 0, 0, 0.9)';
        endScreen.style.borderRadius = '10px';
        endScreen.style.padding = '16px';

        const receivedItemsHTML = (rewards || [])
            .map((reward) => {
                const itemId = reward && reward.id ? reward.id : null;
                const amount = reward && typeof reward.amount === 'number' ? reward.amount : 0;
                if (!itemId || amount <= 0) return '';

                const meta = this.getIngredientInfoById(itemId);
                const name = meta && meta.name ? meta.name : itemId;
                const label = amount > 1 ? `${name} x${amount}` : name;
                const img = meta && meta.image ? meta.image : null;

                if (img) {
                    return `<div class="received-item"><img src="${this.escapeHtml(img)}" alt="${this.escapeHtml(name)}"><span>${this.escapeHtml(label)}</span></div>`;
                }
                return `<div class="received-item"><span>${this.escapeHtml(label)}</span></div>`;
            })
            .filter(Boolean)
            .join('');

        const safeTitle = title ? this.escapeHtml(title) : 'Run Complete';
        const safeSubtitle = subtitle ? this.escapeHtml(subtitle) : '';

        endScreen.innerHTML = `
            <div class="game-over-content">
                <div style="margin: 0 0 8px 0;">
                    <h2 style="margin: 0; font-size: 28px;">${safeTitle}</h2>
                    ${safeSubtitle ? `<p style="margin: 6px 0 0 0; opacity: 0.9;">${safeSubtitle}</p>` : ''}
                </div>
                <div style="margin: 6px 0 10px 0;">
                    <h3 style="margin: 0; font-size: 20px;">Final Score: ${this.score}</h3>
                    ${rewards.length > 0 ?
                        `<div class="received-items" style="display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin-top: 10px; max-height: 220px; overflow-y: auto; padding: 4px; border: 1px solid rgba(255,255,255,0.15); border-radius: 6px;">
                            ${receivedItemsHTML}
                        </div>`
                        : '<p style="margin: 10px 0 0 0;">No items were collected.</p>'
                    }
                </div>
                <div class="game-over-buttons" style="margin-top: 10px;">
                    <button class="retry-btn">Try Again</button>
                    <button class="menu-btn">Return to Menu</button>
                    <button class="exit-btn">Exit</button>
                </div>
            </div>
        `;

        // Add CSS for received items (once)
        if (!document.getElementById('expedition-received-items-style')) {
            const style = document.createElement('style');
            style.id = 'expedition-received-items-style';
            style.textContent = `
                .received-item {
                    display: inline-flex;
                    flex-direction: column;
                    align-items: center;
                    margin: 2px;
                    font-size: 10px;
                    color: #fff;
                }
                .received-item img {
                    width: 28px;
                    height: 28px;
                    object-fit: contain;
                }
                .received-item span {
                    margin-top: 2px;
                    white-space: nowrap;
                    max-width: 90px;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .received-items::-webkit-scrollbar {
                    width: 8px;
                }
                .received-items::-webkit-scrollbar-thumb {
                    background: rgba(255,255,255,0.25);
                    border-radius: 8px;
                }
                .received-items::-webkit-scrollbar-track {
                    background: rgba(0,0,0,0.2);
                }
            `;
            document.head.appendChild(style);
        }

        this.canvas.parentElement.appendChild(endScreen);

        const retryBtn = endScreen.querySelector('.retry-btn');
        const menuBtn = endScreen.querySelector('.menu-btn');
        const exitBtn = endScreen.querySelector('.exit-btn');

        if (retryBtn) {
            retryBtn.addEventListener('click', () => {
                this.closeEndScreen();
                this.resetGame();
            });
        }

        if (menuBtn) {
            menuBtn.addEventListener('click', () => {
                this.closeEndScreen();
                if (typeof this.onReturnToMenu === 'function') {
                    this.onReturnToMenu();
                } else {
                    this.gameState = 'menu';
                }
            });
        }

        if (exitBtn) {
            exitBtn.addEventListener('click', () => {
                this.closeEndScreen();
                if (typeof this.onExit === 'function') {
                    this.onExit();
                } else if (typeof this.onReturnToMenu === 'function') {
                    this.onReturnToMenu();
                }
            });
        }
    }

    update() {
        if (this.gameState !== 'playing' || this.isPaused) return;

        if (this.player) {
            this.player.update();
            this.updateProjectiles();
            this.updateEnemies();
            this.updateParticles();
            this.updateLoot();
            this.updatePowerups();
            this.checkCollisions();
            this.checkWaveProgress();
        }
    }

    draw() {
        // Clear canvas
        this.ctx.clearRect(0, 0, this.width, this.height);

        // Draw background
        if (this.assets.images.background) {
            this.ctx.drawImage(this.assets.images.background, 0, 0, this.width, this.height);
        }

        // Draw the game world (enemies/projectiles/powerups/player) for gameplay states
        if (this.gameState === 'playing' || this.gameState === 'paused' || this.gameState === 'powerChoice') {
            this.drawGameState();
        }

        // Draw foreground as a world overlay, but keep HUD/UI above it.
        if (this.assets.images.foreground && (this.gameState === 'playing' || this.gameState === 'paused' || this.gameState === 'powerChoice')) {
            this.ctx.drawImage(this.assets.images.foreground, 0, 0, this.width, this.height);
        }

        // Handle different game states (UI/overlays are always drawn last)
        switch(this.gameState) {
            case 'menu':
                // Draw mode selection, then character selection
                this.ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
                this.ctx.fillRect(0, 0, this.width, this.height);
                
                this.ctx.fillStyle = 'white';
                this.ctx.strokeStyle = 'black';
                this.ctx.lineWidth = 3;
                this.ctx.textAlign = 'center';
                this.ctx.font = 'bold 32px Arial';

                if (this.menuStage === 'mode') {
                    const title = 'Select Mode';
                    this.ctx.strokeText(title, this.width/2, 50);
                    this.ctx.fillText(title, this.width/2, 50);

                    this.ctx.font = '18px Arial';
                    this.ctx.strokeText('1) Zone Patrol', this.width / 2, 90);
                    this.ctx.fillText('1) Zone Patrol', this.width / 2, 90);
                    this.ctx.strokeText('2) Boss Rush', this.width / 2, 118);
                    this.ctx.fillText('2) Boss Rush', this.width / 2, 118);

                    const boxW = 440;
                    const boxH = 140;
                    const gap = 30;
                    const x = (this.width - boxW) / 2;
                    const y1 = 180;
                    const y2 = y1 + boxH + gap;

                    const drawModeBox = (label, desc, y, selected) => {
                        this.ctx.save();
                        this.ctx.fillStyle = selected ? 'rgba(40, 140, 255, 0.25)' : 'rgba(255,255,255,0.08)';
                        this.ctx.strokeStyle = selected ? 'rgba(160, 220, 255, 0.95)' : 'rgba(255,255,255,0.55)';
                        this.ctx.lineWidth = selected ? 4 : 2;
                        this.ctx.fillRect(x, y, boxW, boxH);
                        this.ctx.strokeRect(x, y, boxW, boxH);

                        this.ctx.fillStyle = '#ffffff';
                        this.ctx.strokeStyle = 'rgba(0,0,0,0.85)';
                        this.ctx.lineWidth = 3;
                        this.ctx.font = 'bold 26px Arial';
                        this.ctx.strokeText(label, this.width / 2, y + 42);
                        this.ctx.fillText(label, this.width / 2, y + 42);

                        this.ctx.font = '16px Arial';
                        this.ctx.lineWidth = 2;
                        this.ctx.strokeText(desc, this.width / 2, y + 88);
                        this.ctx.fillText(desc, this.width / 2, y + 88);
                        this.ctx.restore();
                    };

                    drawModeBox('Zone Patrol', 'Waves of mobs with a boss at the end of every round.', y1, this.runMode === 'zonePatrol');
                    drawModeBox('Boss Rush', 'Boss after boss. Starts at Power 10 with 2 lives.', y2, this.runMode === 'bossRush');
                } else {
                    const title = 'Select Your Character';
                    this.ctx.strokeText(title, this.width/2, 50);
                    this.ctx.fillText(title, this.width/2, 50);

                    // Draw character options
                    const charWidth = 200;
                    const charHeight = 300;
                    const spacing = 100;
                    const startX = (this.width - (2 * charWidth + spacing)) / 2;
                    const startY = 100;

                    // Draw Dere
                    if (this.assets.images.dereharacterselect) {
                        this.ctx.drawImage(this.assets.images.dereharacterselect,
                            startX, startY, charWidth, charHeight);
                    }

                    // Draw Aliza
                    if (this.assets.images.alizacharacterselect) {
                        this.ctx.drawImage(this.assets.images.alizacharacterselect,
                            startX + charWidth + spacing, startY, charWidth, charHeight);
                    }

                    // Draw selection boxes
                    this.ctx.strokeStyle = 'white';
                    this.ctx.lineWidth = 2;
                    this.ctx.strokeRect(startX, startY, charWidth, charHeight);
                    this.ctx.strokeRect(startX + charWidth + spacing, startY, charWidth, charHeight);

                    // Draw character names
                    this.ctx.font = 'bold 24px Arial';
                    this.ctx.fillText('Dere', startX + charWidth/2, startY + charHeight + 40);
                    this.ctx.fillText('Aliza', startX + charWidth + spacing + charWidth/2, startY + charHeight + 40);
                }

                // Draw a cursor/reticle in menu because the canvas cursor is hidden
                this.ctx.save();
                this.ctx.strokeStyle = 'rgba(255, 80, 80, 0.95)';
                this.ctx.lineWidth = 3;
                this.ctx.beginPath();
                this.ctx.arc(this.mousePosition.x, this.mousePosition.y, 16, 0, Math.PI * 2);
                this.ctx.stroke();

                this.ctx.beginPath();
                this.ctx.moveTo(this.mousePosition.x - 10, this.mousePosition.y);
                this.ctx.lineTo(this.mousePosition.x + 10, this.mousePosition.y);
                this.ctx.moveTo(this.mousePosition.x, this.mousePosition.y - 10);
                this.ctx.lineTo(this.mousePosition.x, this.mousePosition.y + 10);
                this.ctx.stroke();
                this.ctx.restore();
                break;

            case 'bossRushRewardChoice':
                // Freeze gameplay, show end-of-round boss rush choice overlay
                this.drawUI();

                this.ctx.save();
                this.ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
                this.ctx.fillRect(0, 0, this.width, this.height);

                this.ctx.textAlign = 'center';
                this.ctx.fillStyle = '#ffffff';
                this.ctx.strokeStyle = 'rgba(0,0,0,0.85)';
                this.ctx.lineWidth = 4;

                this.ctx.font = 'bold 32px Arial';
                this.ctx.strokeText('Boss Rush Reward', this.width / 2, this.height / 2 - 140);
                this.ctx.fillText('Boss Rush Reward', this.width / 2, this.height / 2 - 140);

                const boxW = 440;
                const boxH = 110;
                const gap = 26;
                const x = (this.width - boxW) / 2;
                const y1 = this.height / 2 - 70;
                const y2 = y1 + boxH + gap;

                const drawChoiceBox = (label, sub, y) => {
                    this.ctx.save();
                    this.ctx.fillStyle = 'rgba(255,255,255,0.08)';
                    this.ctx.strokeStyle = 'rgba(255,255,255,0.6)';
                    this.ctx.lineWidth = 2;
                    this.ctx.fillRect(x, y, boxW, boxH);
                    this.ctx.strokeRect(x, y, boxW, boxH);

                    this.ctx.fillStyle = '#ffffff';
                    this.ctx.strokeStyle = 'rgba(0,0,0,0.85)';
                    this.ctx.lineWidth = 3;
                    this.ctx.font = 'bold 22px Arial';
                    this.ctx.strokeText(label, this.width / 2, y + 42);
                    this.ctx.fillText(label, this.width / 2, y + 42);

                    this.ctx.font = '16px Arial';
                    this.ctx.lineWidth = 2;
                    this.ctx.strokeText(sub, this.width / 2, y + 78);
                    this.ctx.fillText(sub, this.width / 2, y + 78);
                    this.ctx.restore();
                };

                drawChoiceBox('1) Fill HP', 'Restore to full health.', y1);
                drawChoiceBox('2) +10 Power', 'Gain 10 green potion levels.', y2);

                this.ctx.font = '16px Arial';
                this.ctx.lineWidth = 3;
                this.ctx.strokeText('Press 1 or 2 (or click).', this.width / 2, y2 + boxH + 44);
                this.ctx.fillText('Press 1 or 2 (or click).', this.width / 2, y2 + boxH + 44);

                this.ctx.restore();
                break;

            case 'playing':
                // Draw targeting reticle
                if (this.selectedCharacter === 'aliza') {
                    // Aliza's targeting reticle - larger and more ornate
                    this.ctx.strokeStyle = '#ff69b4'; // Hot pink
                    this.ctx.lineWidth = 3;
                    
                    // Outer circle
                    this.ctx.beginPath();
                    this.ctx.arc(this.mousePosition.x, this.mousePosition.y, 25, 0, Math.PI * 2);
                    this.ctx.stroke();
                    
                    // Inner circle
                    this.ctx.beginPath();
                    this.ctx.arc(this.mousePosition.x, this.mousePosition.y, 12, 0, Math.PI * 2);
                    this.ctx.stroke();
                    
                    // Diagonal crosshairs
                    this.ctx.beginPath();
                    this.ctx.moveTo(this.mousePosition.x - 18, this.mousePosition.y - 18);
                    this.ctx.lineTo(this.mousePosition.x + 18, this.mousePosition.y + 18);
                    this.ctx.moveTo(this.mousePosition.x + 18, this.mousePosition.y - 18);
                    this.ctx.lineTo(this.mousePosition.x - 18, this.mousePosition.y + 18);
                    this.ctx.stroke();
                } else {
                    // Dere's original targeting reticle
                    this.ctx.strokeStyle = 'red';
                    this.ctx.lineWidth = 3;
                    this.ctx.beginPath();
                    this.ctx.arc(this.mousePosition.x, this.mousePosition.y, 18, 0, Math.PI * 2);
                    this.ctx.stroke();
                    
                    // Draw crosshair
                    this.ctx.beginPath();
                    this.ctx.moveTo(this.mousePosition.x - 12, this.mousePosition.y);
                    this.ctx.lineTo(this.mousePosition.x + 12, this.mousePosition.y);
                    this.ctx.moveTo(this.mousePosition.x, this.mousePosition.y - 12);
                    this.ctx.lineTo(this.mousePosition.x, this.mousePosition.y + 12);
                    this.ctx.stroke();
                }

                this.drawUI();
                break;

            case 'powerChoice':
                // Freeze gameplay, show upgrade choice overlay
                this.drawUI();
                this.drawPowerChoiceOverlay();
                break;

            case 'paused':
                // Draw pause overlay
                this.ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
                this.ctx.fillRect(0, 0, this.width, this.height);
                
                // Draw pause text
                this.ctx.fillStyle = 'white';
                this.ctx.strokeStyle = 'black';
                this.ctx.lineWidth = 3;
                this.ctx.font = 'bold 48px Arial';
                this.ctx.textAlign = 'center';
                this.ctx.textBaseline = 'middle';
                
                this.ctx.strokeText('PAUSED', this.width/2, this.height/2 - 30);
                this.ctx.fillText('PAUSED', this.width/2, this.height/2 - 30);
                
                this.ctx.font = 'bold 24px Arial';
                this.ctx.strokeText('Press SPACE or Middle Click to Resume', 
                    this.width/2, this.height/2 + 30);
                this.ctx.fillText('Press SPACE or Middle Click to Resume', 
                    this.width/2, this.height/2 + 30);

                this.ctx.font = 'bold 22px Arial';
                this.ctx.strokeText('Press ESC to Quit Run (claim items)', this.width/2, this.height/2 + 70);
                this.ctx.fillText('Press ESC to Quit Run (claim items)', this.width/2, this.height/2 + 70);
                break;

            case 'gameOver':
                // Use character-specific game over image
                const gameOverKey = this.selectedCharacter === 'aliza' ? 'alizagameover' : 'deregameover';
                const gameOverImage = this.assets.images[gameOverKey];
                
                if (gameOverImage) {
                    // Calculate dimensions to fit the screen while maintaining aspect ratio
                    const scale = Math.min(
                        this.width / gameOverImage.width,
                        this.height / gameOverImage.height
                    );
                    const scaledWidth = gameOverImage.width * scale;
                    const scaledHeight = gameOverImage.height * scale;
                    const x = (this.width - scaledWidth) / 2;
                    const y = (this.height - scaledHeight) / 2;

                    this.ctx.drawImage(gameOverImage, x, y, scaledWidth, scaledHeight);
                }
                break;
        }
    }

    getSpecialChargeRateMultiplier() {
        const power = this.player?.powerLevel || 1;
        return power >= 75 ? 1.5 : 1.0;
    }

    getMaxSpecialCharges() {
        const power = this.player?.powerLevel || 1;
        return power >= 100 ? 2 : 1;
    }

    addSpecialCharge(amount) {
        const power = this.player?.powerLevel || 1;
        if (power < 50) return;

        const maxCharges = this.getMaxSpecialCharges();
        if (this.specialChargesStored >= maxCharges) return;

        const scaled = amount * this.getSpecialChargeRateMultiplier();
        this.specialCharge = Math.min(this.specialChargeMax, this.specialCharge + scaled);

        if (this.specialCharge >= this.specialChargeMax) {
            this.specialCharge = 0;
            this.specialChargesStored = Math.min(maxCharges, this.specialChargesStored + 1);
        }
    }

    tryUseSpecialAttack() {
        const now = Date.now();
        if (now - (this._lastSpecialUseAt || 0) < 250) return false;
        if ((this.player?.powerLevel || 1) < 50) return false;
        if (this.specialChargesStored <= 0) return false;

        this._lastSpecialUseAt = now;
        this.specialChargesStored = Math.max(0, this.specialChargesStored - 1);

        const cleared = this.enemies.length;
        this.enemies = [];
        this.enemyProjectiles = [];

        this.score += cleared * 5;

        // Small flash feedback
        this.ctx.save();
        this.ctx.fillStyle = 'rgba(120, 220, 255, 0.25)';
        this.ctx.fillRect(0, 0, this.width, this.height);
        this.ctx.restore();

        return true;
    }

    drawPowerChoiceOverlay() {
        const w = this.width;
        const h = this.height;
        this.ctx.save();
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
        this.ctx.fillRect(0, 0, w, h);

        this.ctx.textAlign = 'center';
        this.ctx.fillStyle = '#ffffff';
        this.ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        this.ctx.lineWidth = 4;

        this.ctx.font = 'bold 32px Arial';
        this.ctx.strokeText('Power Level 30!', w / 2, h / 2 - 120);
        this.ctx.fillText('Power Level 30!', w / 2, h / 2 - 120);

        this.ctx.font = 'bold 20px Arial';
        this.ctx.strokeText('Choose an upgrade:', w / 2, h / 2 - 70);
        this.ctx.fillText('Choose an upgrade:', w / 2, h / 2 - 70);

        this.ctx.font = '18px Arial';
        this.ctx.strokeText('1) Persistent Beam', w / 2, h / 2 - 10);
        this.ctx.fillText('1) Persistent Beam', w / 2, h / 2 - 10);
        this.ctx.strokeText('2) 10-Pellet Spread', w / 2, h / 2 + 25);
        this.ctx.fillText('2) 10-Pellet Spread', w / 2, h / 2 + 25);

        this.ctx.font = '16px Arial';
        this.ctx.strokeText('Press 1 or 2 to select.', w / 2, h / 2 + 85);
        this.ctx.fillText('Press 1 or 2 to select.', w / 2, h / 2 + 85);

        this.ctx.restore();
    }

    drawGameState() {
        // Draw enemies, projectiles, particles, and UI
        this.drawEnemies();
        this.drawProjectiles();
        this.drawParticles();
        this.drawLoot();
        this.drawPowerups();
        
        // Draw player last (on top)
        if (this.player) {
            this.player.draw();
        }
    }

    updateProjectiles() {
        // Update player projectiles
        this.projectiles = this.projectiles.filter(proj => !proj.update());
        
        // Update enemy projectiles
        if (!this.enemyProjectiles) this.enemyProjectiles = [];
        this.enemyProjectiles = this.enemyProjectiles.filter(proj => !proj.update());
    }

    updateEnemies() {
        const time = Date.now();
        const dt = this._lastEnemyUpdateTime ? Math.min(60, Math.max(0, time - this._lastEnemyUpdateTime)) : 16;
        this._lastEnemyUpdateTime = time;

        if (this.enemyStyle === 'invaders') {
            this.updateInvaderFormation(dt);
        }

        this.enemies = this.enemies.filter(enemy => !enemy.update(time, dt));
    }

    updateInvaderFormation(dt) {
        const formationEnemies = this.enemies.filter(e => e && e.inFormation);
        if (formationEnemies.length === 0) return;

        const f = this.invaderFormation;
        if (f.bounceCooldownMs > 0) {
            f.bounceCooldownMs = Math.max(0, f.bounceCooldownMs - dt);
        }
        f.dx += f.dir * f.speedPxPerMs * dt;

        let left = Infinity;
        let right = -Infinity;
        let maxBaseBottom = -Infinity;

        for (const e of formationEnemies) {
            left = Math.min(left, (e.baseX - e.width / 2) + f.dx);
            right = Math.max(right, (e.baseX + e.width / 2) + f.dx);
            maxBaseBottom = Math.max(maxBaseBottom, e.baseY + e.height / 2);
        }

        const hitLeft = left <= f.paddingPx;
        const hitRight = right >= (this.width - f.paddingPx);
        if ((hitLeft || hitRight) && f.bounceCooldownMs === 0) {
            // Clamp back inside bounds to avoid rapid flip-flop jitter.
            if (hitLeft) {
                f.dx += (f.paddingPx - left);
            }
            if (hitRight) {
                f.dx -= (right - (this.width - f.paddingPx));
            }

            f.dir *= -1;
            f.bounceCooldownMs = 180;

            const maxBottom = this.height * f.maxBottomRatio;
            const maxDy = maxBottom - maxBaseBottom;
            f.dy = Math.min(f.dy + f.stepDownPx, maxDy);
        }

        // Always enforce the “stop at mid-screen” rule
        const maxBottom = this.height * f.maxBottomRatio;
        const maxDy = maxBottom - maxBaseBottom;
        if (f.dy > maxDy) {
            f.dy = maxDy;
        }
    }

    updateParticles() {
        this.particles = this.particles.filter(particle => !particle.update());
    }

    updatePowerups() {
        const kept = [];
        for (const powerup of this.powerups) {
            if (!powerup) continue;

            if (!powerup._comboEntered && powerup.y >= 0 && powerup.y <= this.height) {
                this.noteDropEnteredPlayfield(powerup);
            }

            const remove = powerup.update();
            if (remove) {
                this.noteDropMissed(powerup);
            } else {
                kept.push(powerup);
            }
        }
        this.powerups = kept;
    }

    updateLoot() {
        const kept = [];
        for (const loot of (this.loot || [])) {
            if (!loot) continue;

            if (!loot._comboEntered && loot.y >= 0 && loot.y <= this.height) {
                this.noteDropEnteredPlayfield(loot);
            }

            const remove = loot.update();
            if (remove) {
                this.noteDropMissed(loot);
            } else {
                kept.push(loot);
            }
        }
        this.loot = kept;
    }

    drawProjectiles() {
        this.projectiles.forEach(proj => proj.draw());
        if (this.enemyProjectiles) {
            this.enemyProjectiles.forEach(proj => proj.draw());
        }
    }

    drawEnemies() {
        this.enemies.forEach(enemy => enemy.draw());
    }

    drawParticles() {
        this.particles.forEach(particle => particle.draw());
    }

    drawPowerups() {
        this.powerups.forEach(powerup => powerup.draw());
    }

    drawLoot() {
        (this.loot || []).forEach(l => l.draw());
    }

    drawUI() {
        this.ctx.fillStyle = 'white';
        this.ctx.strokeStyle = 'black';
        this.ctx.lineWidth = 3;
        this.ctx.font = '24px Arial';
        
        // Draw score
        const scoreText = `Score: ${this.score}`;
        this.ctx.strokeText(scoreText, 10, 30);
        this.ctx.fillText(scoreText, 10, 30);

        // Lives indicator
        if (typeof this.lives === 'number' && this.lives > 0) {
            const livesText = `Lives: ${this.lives}/${this.maxLives || 3}`;
            this.ctx.strokeText(livesText, 10, 60);
            this.ctx.fillText(livesText, 10, 60);
        }
        
        // Draw round and wave info
        const waveText = `Round ${this.round} - Wave ${this.wave}`;
        this.ctx.strokeText(waveText, this.width - 200, 30);
        this.ctx.fillText(waveText, this.width - 200, 30);

        // Combo indicator
        const combo = Math.max(0, Number(this.comboCount) || 0);
        if (combo > 0) {
            const comboPct = (combo * 0.01).toFixed(2);
            const comboText = `Combo: ${combo} (+${comboPct}%)`;
            this.ctx.strokeText(comboText, 10, 90);
            this.ctx.fillText(comboText, 10, 90);
        }

        // Charge-shot indicator (requires projectile potion)
        if (this.player && this.player.isChargingShot && (Number(this.player.projectilePotionLevel) || 0) >= 1) {
            const ms = Math.max(0, Date.now() - (Number(this.player.chargeStartTime) || Date.now()));
            const sizePct = Math.min(100, Math.round((ms / 3000) * 100));
            const dmgPct = Math.min(500, Math.round((1 + 4 * Math.min(1, ms / 5000)) * 100));
            const chargeText = `Charge: ${sizePct}%  Dmg: ${dmgPct}%`;
            const y = combo > 0 ? 120 : 90;
            this.ctx.strokeText(chargeText, 10, y);
            this.ctx.fillText(chargeText, 10, y);
        }

        // Draw health as hearts
        const maxHp = (this.player && this.player.maxHealth) ? this.player.maxHealth : 10;
        const hp = (this.player && typeof this.player.health === 'number') ? this.player.health : 0;
        const shieldHp = (this.player && typeof this.player.shieldHp === 'number') ? this.player.shieldHp : 0;

        const baseX = 10;
        const baseY = this.height - 52;
        const size = 16;
        const gap = 4;

        const drawHeart = (x, y, filled) => {
            const cx = x + size / 2;
            const cy = y + size / 2;
            this.ctx.save();
            this.ctx.fillStyle = filled ? '#ff4d4d' : 'rgba(255,255,255,0.18)';
            this.ctx.strokeStyle = 'rgba(0,0,0,0.75)';
            this.ctx.lineWidth = 2;
            this.ctx.beginPath();
            const top = cy - 4;
            this.ctx.moveTo(cx, top + 6);
            this.ctx.bezierCurveTo(cx + 9, top - 2, cx + 16, top + 7, cx, top + 16);
            this.ctx.bezierCurveTo(cx - 16, top + 7, cx - 9, top - 2, cx, top + 6);
            this.ctx.closePath();
            this.ctx.fill();
            this.ctx.stroke();
            this.ctx.restore();
        };

        const drawStar = (x, y) => {
            const cx = x + size / 2;
            const cy = y + size / 2;
            const rOuter = size / 2;
            const rInner = rOuter * 0.45;
            this.ctx.save();
            this.ctx.fillStyle = 'rgba(80, 170, 255, 0.95)';
            this.ctx.strokeStyle = 'rgba(0,0,0,0.75)';
            this.ctx.lineWidth = 2;
            this.ctx.beginPath();
            for (let i = 0; i < 10; i++) {
                const a = (Math.PI / 5) * i - Math.PI / 2;
                const rr = (i % 2 === 0) ? rOuter : rInner;
                const px = cx + Math.cos(a) * rr;
                const py = cy + Math.sin(a) * rr;
                if (i === 0) this.ctx.moveTo(px, py);
                else this.ctx.lineTo(px, py);
            }
            this.ctx.closePath();
            this.ctx.fill();
            this.ctx.stroke();
            this.ctx.restore();
        };

        // Hearts: 5 per row
        const heartsPerRow = 5;
        for (let i = 0; i < maxHp; i++) {
            const row = Math.floor(i / heartsPerRow);
            const col = i % heartsPerRow;
            drawHeart(baseX + col * (size + gap), baseY + row * (size + gap), i < hp);
        }

        // Shield stars (1 per shield HP), shown above hearts
        const starsPerRow = 10;
        const starBaseY = baseY - (size + gap) - 2;
        for (let i = 0; i < Math.max(0, Math.floor(shieldHp)); i++) {
            const row = Math.floor(i / starsPerRow);
            const col = i % starsPerRow;
            drawStar(baseX + col * (size + gap), starBaseY - row * (size + gap));
        }
        
        // Draw power level UI (persistent; stacks 1-100)
        if (this.player && this.player.powerLevel && this.player.powerLevel > 1) {
            const circleX = 50;
            const circleY = 80;
            const radius = 17;

            // Draw background circle
            this.ctx.beginPath();
            this.ctx.arc(circleX, circleY, radius, 0, Math.PI * 2);
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            this.ctx.fill();

            // Draw outline
            this.ctx.beginPath();
            this.ctx.arc(circleX, circleY, radius, 0, Math.PI * 2);
            this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
            this.ctx.lineWidth = 2;
            this.ctx.stroke();

            // Draw power level label
            this.ctx.fillStyle = 'rgba(0, 255, 0, 0.9)';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.font = 'bold 12px Arial';
            this.ctx.fillText(`P${this.player.powerLevel}`, circleX, circleY);

            // Reset text alignment
            this.ctx.textAlign = 'start';
            this.ctx.textBaseline = 'alphabetic';
        }

        // Draw special charge meter (unlocks at power >= 50)
        if (this.player && (this.player.powerLevel || 1) >= 50) {
            // Place near the HP bar, on the right side (opposite the HP bar).
            const meterW = 220;
            const meterH = 12;
            const meterX = this.width - 10 - meterW;
            const meterY = this.height - 43;
            const frac = this.specialChargeMax > 0 ? (this.specialCharge / this.specialChargeMax) : 0;

            this.ctx.save();
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            this.ctx.fillRect(meterX, meterY - 18, meterW, 34);

            this.ctx.strokeStyle = 'rgba(255,255,255,0.85)';
            this.ctx.lineWidth = 2;
            this.ctx.strokeRect(meterX, meterY, meterW, meterH);

            this.ctx.fillStyle = '#77d1ff';
            this.ctx.fillRect(meterX, meterY, Math.round(meterW * Math.max(0, Math.min(1, frac))), meterH);

            this.ctx.fillStyle = 'white';
            this.ctx.strokeStyle = 'black';
            this.ctx.lineWidth = 3;
            this.ctx.font = 'bold 14px Arial';
            const maxCharges = this.getMaxSpecialCharges();
            const label = `Special: ${this.specialChargesStored}/${maxCharges} (X)`;
            this.ctx.strokeText(label, meterX + 8, meterY - 4);
            this.ctx.fillText(label, meterX + 8, meterY - 4);
            this.ctx.restore();
        }
        
        // (Shield timer UI removed; shield is a HP meter now.)
    }
    
    checkWaveProgress() {
        if (this.gameState !== 'playing' || this.isSpawningWave) return;

        // Initialize wave start time if not set
        if (!this.waveStartTime) {
            this.waveStartTime = Date.now();
        }

        const currentTime = Date.now();
        const waveElapsedTime = currentTime - this.waveStartTime;

        // For boss waves, wait for boss defeat
        if (this.isBossWave()) {
            const bossesRemaining = this.enemies.filter(e => e && e.isBoss).length;
            if (bossesRemaining === 0) {
                console.log(`Boss wave ${this.wave} completed in round ${this.round}`);
                this.advanceWave();
            }
            return;
        }

        // For mid-boss waves, wait for the mid-boss defeat
        if (this.enemies && this.enemies.some(e => e && e.isMidBoss)) {
            const midBossesRemaining = this.enemies.filter(e => e && e.isMidBoss).length;
            if (midBossesRemaining === 0) {
                console.log(`Mid-boss wave ${this.wave} completed in round ${this.round}`);
                this.advanceWave();
            }
            return;
        }

        // Invaders-style waves: the wave ends when all enemies are defeated.
        // (No timer-based wave advancing.)
        if (this.enemyStyle === 'invaders') {
            const remaining = this.enemies.filter(e => e && !e.isBoss && !e.isMidBoss).length;
            if (remaining === 0) {
                console.log(`Invaders wave ${this.wave} cleared in round ${this.round}`);
                this.advanceWave();
            }
            return;
        }

        // For normal waves, use 30 second timer
        if (waveElapsedTime >= 30000) {
            console.log(`Wave ${this.wave} time completed in round ${this.round}`);
            this.advanceWave();
        }
    }

    getInvaderEnemyTypesForWave() {
        // Keep formation enemies mostly low-HP so larger formations are actually finishable.
        if (this.round === 1) return ['darkling1', 'darkling2', 'darkling3', 'darkling11', 'darkling12'];
        if (this.round === 2) return ['darkling2', 'darkling3', 'darkling5', 'darkling6', 'darkling13', 'darkling14', 'darkling15'];
        return ['darkling5', 'darkling6', 'darkling8', 'darkling10', 'darkling16', 'darkling17', 'darkling18', 'darkling19'];
    }

    advanceWave() {
        this.isSpawningWave = false;

        // Boss Rush mode: at the end of each round, pause and offer a choice.
        if (this.runMode === 'bossRush' && this.wave >= this.getWavesInRound()) {
            this._bossRushPendingRoundAdvance = true;
            this.gameState = 'bossRushRewardChoice';
            // Reset wave start time while the choice is shown.
            this.waveStartTime = null;
            return;
        }
        
        if (this.wave < this.getWavesInRound()) {
            this.wave++;
            console.log(`Advancing to wave ${this.wave} in round ${this.round}`);
            this.showWaveDialog(`Get Ready for Wave ${this.wave}!`);
        } else {
            // Endless progression: keep advancing rounds forever.
            this.round++;
            this.wave = 1;
            console.log(`Advancing to round ${this.round}, wave 1`);
            this.showWaveDialog(`Round ${this.round} Start!`);
        }

        // Reset wave start time for next wave
        this.waveStartTime = null;
    }

    showWaveDialog(message) {
        const dialog = document.createElement('div');
        dialog.style.position = 'absolute';
        dialog.style.top = '50%';
        dialog.style.left = '50%';
        dialog.style.transform = 'translate(-50%, -50%)';
        dialog.style.backgroundColor = 'rgba(0, 0, 0, 0.8)';
        dialog.style.border = '2px solid #d4af37';
        dialog.style.borderRadius = '8px';
        dialog.style.padding = '20px';
        dialog.style.color = '#fff';
        dialog.style.textAlign = 'center';
        dialog.style.zIndex = '1000';
        dialog.style.fontSize = '24px';
        dialog.textContent = message;

        this.canvas.parentNode.appendChild(dialog);
        
        // Pause spawning until timer expires
        this.isSpawningWave = true;
        
        // Automatically remove dialog and start wave after 2 seconds
        setTimeout(() => {
            dialog.remove();
            this.spawnWave();
        }, 2000);
    }

    getWavesInRound() {
        // Boss Rush mode: fixed bosses-per-round cadence.
        if (this.runMode === 'bossRush') return (this.round <= 10 ? 1 : 4);
        // Endless: keep the wave count growing slowly, but cap it so rounds don't become unreasonably long.
        if (this.round <= 1) return 5;
        if (this.round <= 2) return 7;
        return Math.min(12, 8 + Math.floor((this.round - 3) / 3));
    }

    getBossRushBossType() {
        const idx = Math.max(1, Number(this.bossRushBossIndex) || 1);
        const pick = ((idx - 1) % 12) + 1;
        return `darkmidboss${pick}`;
    }

    advanceBossRushBossIndex() {
        this.bossRushBossIndex = (Number(this.bossRushBossIndex) || 1) + 1;
    }

    spawnBossPotionExplosion(x, y, { countMin = 7, countMax = 13 } = {}) {
        // Boss Rush mode: bosses explode into potions, favoring green (power).
        const count = Math.max(1, Math.floor(countMin + Math.random() * (countMax - countMin + 1)));
        for (let i = 0; i < count; i++) {
            const weights = [
                { type: 'power', w: 2.6 },
                { type: 'health', w: 1.0 },
                { type: 'shield', w: 0.9 },
                { type: 'life', w: 0.25 }
            ];
            const chosen = this.pickWeightedPowerupType(weights);
            if (!chosen) break;

            const ox = (Math.random() - 0.5) * 220;
            const oy = (Math.random() - 0.5) * 80;
            this.powerups.push(new Powerup(this, x + ox, y + oy, chosen));
        }
    }

    isBossRushRound(round = this.round) {
        // After round 15, every 4th round is a boss rush: 16, 20, 24, 28, ...
        return round >= 16 && round % 4 === 0;
    }

    getBossEncounterIndexForRound(round = this.round) {
        // Zone Patrol: a boss appears at the end of every round.
        if (round < 1) return -1;
        return Math.max(0, Math.floor(round - 1));
    }

    isBossWave(round = this.round, wave = this.wave) {
        // Boss is the final wave of every round.
        // Boss rush rounds: every wave is a boss.
        if (round < 1) return false;
        if (this.isBossRushRound(round)) return true;
        return wave === this.getWavesInRound();
    }

    getBossTypeForRound(round = this.round, wave = this.wave) {
        // Use darkmidboss1..12 for end-of-round bosses and boss rush.
        const idx0 = (Math.max(1, round) - 1) + (Math.max(1, wave) - 1);
        const pick = (idx0 % 12) + 1;
        return `darkmidboss${pick}`;
    }

    getMobInitialShotDelayMs(round = this.round) {
        // After round 3, mobs start firing earlier each round until they reach 0.5s at round 15.
        // This is the *initial delay before the first shot* after spawning.
        if (round <= 3) return null;
        if (round >= 15) return 500;

        const startRound = 4;
        const endRound = 15;
        const startDelay = 2000;
        const endDelay = 500;
        const t = Math.max(0, Math.min(1, (round - startRound) / (endRound - startRound)));
        return Math.round(startDelay + (endDelay - startDelay) * t);
    }

    getEnemyShotCooldownMult(isBoss = false) {
        // Mobs: start firing faster at round 3 and scale each round.
        // Bosses: keep a slightly later ramp (round 4+) to avoid early spikes.
        const startRound = isBoss ? 4 : 3;
        const roundsPast = Math.max(0, (this.round || 1) - startRound + 1);
        if (roundsPast <= 0) return 1;

        // Faster scaling for bosses.
        const step = isBoss ? 0.08 : 0.06;
        const min = isBoss ? 0.25 : 0.45;
        return Math.max(min, 1 - roundsPast * step);
    }

    getEnemyProjectileSpeedMult(isBoss = false) {
        const roundsPast = Math.max(0, (this.round || 1) - 4);
        const step = isBoss ? 0.05 : 0.035;
        return Math.min(isBoss ? 2.2 : 1.9, 1 + roundsPast * step);
    }

    shouldSpawnColossusThisWave(round = this.round, wave = this.wave) {
        // Mid-boss: starts showing up round 5+, not on boss waves, not in invaders formation mode.
        if (this.enemyStyle === 'invaders') return false;
        if (round < 5) return false;
        if (this.isBossWave(round, wave)) return false;

        // Midpoint wave (roughly), capped for early rounds.
        const midpoint = Math.min(4, Math.max(2, Math.ceil(this.getWavesInRound() / 2)));
        return wave === midpoint;
    }

    spawnWave() {
        this.isSpawningWave = true;
        const enemies = this.generateWaveEnemies();
        let spawned = 0;

        const isInvadersWave = this.enemyStyle === 'invaders' && enemies.some(e => e && e.inFormation);
        if (isInvadersWave) {
            // If a formation already exists on-screen, do not hard-reset it (avoids jerky motion).
            const hasExistingFormation = this.enemies.some(e => e && e.inFormation);
            if (!hasExistingFormation) {
                this.invaderFormation.dx = 0;
                this.invaderFormation.dy = -180;
                this.invaderFormation.dir = 1;
            }

            // Spawn the full formation at once so it reads as a single invaders group.
            for (const enemy of enemies) {
                const newEnemy = new Enemy(
                    this,
                    enemy.type,
                    enemy.x,
                    enemy.y,
                    {
                        inFormation: !!enemy.inFormation,
                        isBoss: !!enemy.isBoss,
                        isMidBoss: !!enemy.isMidBoss,
                        damageTakenMultiplier: enemy.damageTakenMultiplier,
                        healthOverride: enemy.healthOverride,
                        bossEncounterIndex: enemy.bossEncounterIndex
                    }
                );
                this.enemies.push(newEnemy);
            }
            this.isSpawningWave = false;
            return;
        }
        
        console.log(`Starting to spawn wave ${this.wave} of round ${this.round} with ${enemies.length} enemies`);
        
        // Store reference to this interval so we can clear it if needed
        this.spawnInterval = setInterval(() => {
            if (spawned >= enemies.length || this.gameState !== 'playing') {
                clearInterval(this.spawnInterval);
                this.isSpawningWave = false;
                console.log(`Finished spawning wave ${this.wave}, waiting for enemies to be defeated`);
                return;
            }

            const enemy = enemies[spawned];
            const newEnemy = new Enemy(
                this,
                enemy.type,
                enemy.x,
                enemy.y,
                {
                    inFormation: !!enemy.inFormation,
                    isBoss: !!enemy.isBoss,
                    isMidBoss: !!enemy.isMidBoss,
                    damageTakenMultiplier: enemy.damageTakenMultiplier,
                    healthOverride: enemy.healthOverride,
                    bossEncounterIndex: enemy.bossEncounterIndex,
                    spawnCenterX: enemy.spawnCenterX,
                    bossGroupIndex: enemy.bossGroupIndex,
                    bossGroupCount: enemy.bossGroupCount
                }
            );
            
            this.enemies.push(newEnemy);
            spawned++;
        }, 2000); // Increased from 1000 to 2000ms to space out enemy spawns more
    }

    generateWaveEnemies() {
        const enemies = [];
        const width = this.width;

        // Boss Rush mode: every wave is a boss, in strict order.
        if (this.runMode === 'bossRush') {
            const bossType = this.getBossRushBossType();
            const bossEncounterIndex = Math.max(0, (Number(this.bossRushBossIndex) || 1) - 1);
            enemies.push({
                type: bossType,
                x: width / 2,
                y: -120,
                isBoss: true,
                bossEncounterIndex
            });
            this.advanceBossRushBossIndex();
            return enemies;
        }

        // Boss rush rounds: every wave is a boss.
        if (this.isBossRushRound()) {
            const bossEncounterIndex = this.getBossEncounterIndexForRound(this.round);

            // Starting at round 28, later waves spawn multiple bosses.
            let bossesToSpawn = 1;
            if ((this.round || 1) >= 28) {
                bossesToSpawn = Math.min(4, 1 + Math.floor((Math.max(1, this.wave) - 1) / 2));
            }

            for (let i = 0; i < bossesToSpawn; i++) {
                const bossType = this.getBossTypeForRound(this.round, this.wave + i);
                const spread = bossesToSpawn === 1 ? 0 : ((i / (bossesToSpawn - 1)) - 0.5) * (this.width * 0.42);
                enemies.push({
                    type: bossType,
                    x: width / 2 + spread,
                    spawnCenterX: width / 2 + spread,
                    y: -120 - i * 40,
                    isBoss: true,
                    bossEncounterIndex,
                    bossGroupIndex: i,
                    bossGroupCount: bossesToSpawn
                });
            }
            return enemies;
        }

        // Boss at end of every round: final wave.
        if (this.isBossWave()) {
            const bossType = this.getBossTypeForRound(this.round, this.wave);
            const bossEncounterIndex = this.getBossEncounterIndexForRound(this.round);
            enemies.push({
                type: bossType,
                x: width / 2,
                y: -120,
                isBoss: true,
                bossEncounterIndex
            });
            return enemies;
        }
        
        // Enemy count
        const baseEnemyCount = this.round === 1 ? 3 + Math.min(2, this.wave) :
                               this.round === 2 ? 4 + Math.min(2, this.wave) :
                               5 + Math.min(2, this.wave);

        const types = this.getEnemyTypesForWave();

        // Space-invaders formation (including round 1 wave 1)
        if (this.enemyStyle === 'invaders') {
            const enemyCount = Math.min(60, 24 + (this.round - 1) * 12 + (this.wave - 1) * 6);
            const invaderTypes = this.getInvaderEnemyTypesForWave();
            const cols = 8;
            // Ensure the formation fits even for the widest invader sprite (darkling2 width ~= 126).
            const maxHalfWidth = 63;
            const leftMargin = 40 + maxHalfWidth;
            const rightMargin = (width - 40) - maxHalfWidth;
            const spacingX = (rightMargin - leftMargin) / (cols - 1);
            const spacingY = 70;
            const startX = leftMargin;
            const startY = 110;

            for (let i = 0; i < enemyCount; i++) {
                const type = invaderTypes[Math.floor(Math.random() * invaderTypes.length)];
                const row = Math.floor(i / cols);
                const col = i % cols;
                enemies.push({
                    type,
                    x: startX + col * spacingX,
                    y: startY + row * spacingY,
                    inFormation: true
                });
            }

            return enemies;
        }

        // First wave of round 1 - very few enemies
        if (this.round === 1 && this.wave === 1) {
            const maxEnemiesWave1 = 3;
            for (let i = 0; i < maxEnemiesWave1; i++) {
                const type = ['darkling1', 'darkling2', 'darkling3'][Math.floor(Math.random() * 3)];
                const x = width * (i + 1) / (maxEnemiesWave1 + 1);
                const yOffset = type === 'darkling1' ? -130 :
                              type === 'darkling2' ? -100 :
                              type === 'darkling3' ? -70 : -100;
                
                enemies.push({ type, x, y: -50 + yOffset });
            }
            return enemies;
        }

        // Mid-boss Colossus wave (extra threat mixed into a normal wave)
        if (this.shouldSpawnColossusThisWave()) {
            const isAscendant = this.round >= 10 && Math.random() < 0.55;
            const colossusType = isAscendant ? 'darklingcolossusascendant' : 'darklingcolossus';
            const baseHp = isAscendant ? 280 : 220;
            const hp = baseHp + Math.max(0, this.round - 5) * (isAscendant ? 22 : 16);
            enemies.push({
                type: colossusType,
                x: width / 2,
                y: -160,
                isMidBoss: true,
                damageTakenMultiplier: 0.4,
                healthOverride: hp
            });
        }

        // Other regular waves - reduced enemy counts
        const enemyCount = baseEnemyCount;

        for (let i = 0; i < enemyCount; i++) {
            const type = types[Math.floor(Math.random() * types.length)];
            const x = width * (i + 1) / (enemyCount + 1);
            const yOffset = type === 'darkling1' ? -130 :
                          type === 'darkling2' ? -100 :
                          type === 'darkling3' ? -70 : -100;
            
            enemies.push({ type, x, y: -50 + yOffset });
        }

        return enemies;
    }

    getEnemyTypesForWave() {
        // Debug the selected enemy types for current round and wave
        const types = this.round === 1 ? 
            ['darkling1', 'darkling2', 'darkling3', 'darkling11', 'darkling12', 'darkling13'] :
            this.round === 2 ? 
            ['darkling2', 'darkling3', 'darkling4', 'darkling5', 'darkling6', 'darkling14', 'darkling15', 'darkling16'] :
            // Later rounds: broaden the roster substantially.
            ['darkling4', 'darkling5', 'darkling6', 'darkling7', 'darkling8', 'darkling10',
             'darkling17', 'darkling18', 'darkling19', 'darkling20', 'darkling21', 'darkling22',
             'darkling23', 'darkling24', 'darkling25', 'darkling26', 'darkling27'];
        
        console.log(`Available enemy types for Round ${this.round}, Wave ${this.wave}:`, types);
        return types;
    }

    checkCollisions() {
        // Check player projectiles vs enemies
        for (const proj of this.projectiles) {
            for (const enemy of this.enemies) {
                if (this.checkCollision(proj, enemy)) {
                    // Beam shots can pierce; normal shots are removed on hit.
                    if (!proj.pierce) {
                        this.projectiles = this.projectiles.filter(p => p !== proj);
                    }
                    const defeated = enemy.takeDamage((proj && proj.damage != null) ? proj.damage : 1);
                    this.particles.push(new Particle(this, proj.x, proj.y, defeated ? 'defeat' : 'hit'));
                    if (defeated) {
                        this.enemies = this.enemies.filter(e => e !== enemy);
                        // Charge special on kills (unlocks at power >= 50).
                        this.addSpecialCharge(1);
                    }
                    break;
                }
            }
        }

        // Check enemy projectiles vs player
        for (const proj of this.enemyProjectiles || []) {
            if (this.checkCollision(proj, this.player)) {
                this.enemyProjectiles = this.enemyProjectiles.filter(p => p !== proj);
                this.player.takeDamage();
                this.particles.push(new Particle(this, proj.x, proj.y, 'hit'));
            }
        }

        // Check powerups vs player
        for (const powerup of this.powerups) {
            if (this.checkCollision(powerup, this.player)) {
                this.powerups = this.powerups.filter(p => p !== powerup);
                this.noteDropCollected(powerup, this.getPotionPickupScore(powerup.type));
                powerup.collect(this.player);
            }
        }

        // Check loot vs player
        for (const loot of this.loot || []) {
            if (this.checkCollision(loot, this.player)) {
                this.loot = this.loot.filter(l => l !== loot);
                this.noteDropCollected(loot, loot && typeof loot.value === 'number' ? loot.value : 0);
                loot.collect(this.player);
            }
        }
    }

    checkCollision(a, b) {
        // Many entities in this game store x/y as *center* coordinates (enemies, projectiles, powerups),
        // while the Player stores x/y as *top-left*. Use correct bounds for each.
        const getBounds = (obj, shrinkRatio = 0) => {
            const isCenterBased =
                obj instanceof Enemy ||
                obj instanceof Projectile ||
                (typeof EnemyProjectile !== 'undefined' && obj instanceof EnemyProjectile) ||
                (typeof Powerup !== 'undefined' && obj instanceof Powerup) ||
                (typeof Loot !== 'undefined' && obj instanceof Loot);

            let left;
            let top;
            let right;
            let bottom;

            if (isCenterBased) {
                left = obj.x - obj.width / 2;
                top = obj.y - obj.height / 2;
                right = obj.x + obj.width / 2;
                bottom = obj.y + obj.height / 2;
            } else {
                left = obj.x;
                top = obj.y;
                right = obj.x + obj.width;
                bottom = obj.y + obj.height;
            }

            const shrinkX = (right - left) * shrinkRatio * 0.5;
            const shrinkY = (bottom - top) * shrinkRatio * 0.5;

            return {
                left: left + shrinkX,
                top: top + shrinkY,
                right: right - shrinkX,
                bottom: bottom - shrinkY
            };
        };

        // Arcade-friendly tuning:
        // - Player shots should connect a bit more easily.
        // - Enemy shots should feel slightly more forgiving on the player.
        // Positive values shrink hitboxes; negative values expand them.
        let shrinkA = 0.04;
        let shrinkB = 0.04;

        const isPlayerProjectile = a instanceof Projectile && !(typeof EnemyProjectile !== 'undefined' && a instanceof EnemyProjectile);
        const isEnemyProjectile = (typeof EnemyProjectile !== 'undefined' && a instanceof EnemyProjectile);
        const isEnemy = b instanceof Enemy;
        const isPlayer = b instanceof Player;

        if (isPlayerProjectile && isEnemy) {
            shrinkA = -0.06;
            shrinkB = -0.02;
        } else if (isEnemyProjectile && isPlayer) {
            shrinkA = 0.08;
            shrinkB = 0.18;
        } else if ((typeof Powerup !== 'undefined' && a instanceof Powerup) && isPlayer) {
            shrinkA = 0;
            shrinkB = 0;
        } else if ((typeof Loot !== 'undefined' && a instanceof Loot) && isPlayer) {
            shrinkA = 0;
            shrinkB = 0;
        }

        const A = getBounds(a, shrinkA);
        const B = getBounds(b, shrinkB);

        return A.left < B.right &&
               A.right > B.left &&
               A.top < B.bottom &&
               A.bottom > B.top;
    }

    distributeRewards({ scoreOverride = null, callCallback = true } = {}) {
        const rewards = [];
        
        // Specific items for Lissome Plains as defined in design doc
        const lissomePlainsItems = (typeof this.getLissomePlainsItemIds === 'function') ? this.getLissomePlainsItemIds() : [];
        
        const scoreForRewards = (typeof scoreOverride === 'number') ? scoreOverride : this.score;

        // Calculate number of rewards based on score: 1 item per 1000 points
        const baseRewardCount = Math.floor(scoreForRewards / 1000);
        
        // Cap at 100 items maximum
        const rewardCount = Math.min(baseRewardCount, 100);
        
        console.log(`Distributing ${rewardCount} rewards based on score: ${scoreForRewards}`);
        
        // Randomly select rewards from possible items
        for (let i = 0; i < rewardCount; i++) {
            const randomIndex = Math.floor(Math.random() * lissomePlainsItems.length);
            rewards.push(lissomePlainsItems[randomIndex]);
        }

        // Milestone guarantee: for every 50,000 points, guarantee at least one "100vrp" item.
        // (10% chance the guaranteed milestone item is legendary.)
        const milestones = Math.floor(Math.max(0, Number(scoreForRewards) || 0) / 50000);
        if (milestones > 0) {
            const vrpPool = this.getVrp100RewardIds();
            const legendaryPool = this.getLegendaryRewardIds();
            const isIn = (id, pool) => Array.isArray(pool) && pool.includes(id);

            const alreadyCount = rewards.reduce((n, id) => n + (isIn(id, vrpPool) || isIn(id, legendaryPool) ? 1 : 0), 0);
            const need = Math.max(0, milestones - alreadyCount);

            for (let i = 0; i < need; i++) {
                const useLegendary = Math.random() < 0.10;
                const pool = useLegendary ? legendaryPool : vrpPool;
                if (Array.isArray(pool) && pool.length) {
                    rewards.push(pool[Math.floor(Math.random() * pool.length)]);
                }
            }
        }
        
        // Special reward for high score - Touch of Love (if score > 2000)
        if (scoreForRewards >= 2000) {
            const touchCount = Math.floor(Math.random() * 3) + 1; // 1-3 Touch of Love
            console.log(`Adding ${touchCount} potential Touch of Love items`);
            for (let i = 0; i < touchCount; i++) {
                if (Math.random() < 0.25) { // 25% chance per item
                    rewards.push('touch-of-love');
                    console.log("Added Touch of Love!");
                }
            }
        }
        
        // (Legendary ingredients are handled as rare boss drops instead.)

        // Aggregate duplicates into { id, amount } so UI and inventory can display "Egg x2".
        const counts = {};
        for (const id of rewards) {
            if (!id) continue;
            counts[id] = (counts[id] || 0) + 1;
        }

        // Merge in any queued end-of-run drops (earned during the run).
        if (Array.isArray(this._queuedEndRewards)) {
            for (const item of this._queuedEndRewards) {
                const id = item && item.id ? item.id : null;
                const amount = item && typeof item.amount === 'number' ? item.amount : 0;
                if (!id || amount <= 0) continue;
                counts[id] = (counts[id] || 0) + amount;
            }
        }

        const aggregatedRewards = Object.entries(counts)
            .map(([id, amount]) => ({ id, amount }))
            .sort((a, b) => String(a.id).localeCompare(String(b.id)));
        
        // Call callback with rewards if it exists
        if (callCallback && this.onRewardsCollected) {
            this.onRewardsCollected(aggregatedRewards);
        }
        
        console.log("Final rewards:", aggregatedRewards);
        return aggregatedRewards;
    }

    awardBossRushAlchemyRewardsIfAny() {
        if (this.runMode !== 'bossRush') return [];
        const last = Number(this._bossRushLastAlchemyRewardScore) || 0;
        const delta = Math.max(0, (Number(this.score) || 0) - last);
        if (delta <= 0) return [];

        const rewards = this.distributeRewards({ scoreOverride: delta, callCallback: true });
        this._bossRushLastAlchemyRewardScore = Number(this.score) || 0;
        return rewards;
    }

    gameOver() {
        // Prevent double-triggering (multiple bullets can collide in the same frame).
        if (this.gameState === 'gameOver' || this.gameState === 'endScreen') return;
        this.gameState = 'endScreen';
        
        // Use character-specific game over sound and image
        const gameOverKey = this.selectedCharacter === 'aliza' ? 'alizagameover' : 'deregameover';
        const gameOverImage = this.assets.images[gameOverKey];
        
        if (!gameOverImage) {
            console.error('Game over image not found:', gameOverKey);
            return;
        }

        // Play game over sound
        const gameoverSound = Math.random() < 0.5 ? 
            this.assets.sounds[this.selectedCharacter === 'aliza' ? 'alizaGameOver1' : 'gameOver'] : 
            this.assets.sounds[this.selectedCharacter === 'aliza' ? 'alizaGameOver2' : 'gameOver1'];
        
        if (gameoverSound) {
            gameoverSound.currentTime = 0;
            gameoverSound.play();
        }

        this.showEndScreen({ title: 'Game Over', subtitle: 'Better luck next time.' });
    }

    respawnPlayerAfterLifeLoss() {
        if (!this.player) return;

        // Full heal
        const maxHp = this.player.maxHealth || 10;
        this.player.health = maxHp;
        if (Array.isArray(this.player.healthOverlays)) {
            for (let i = 0; i < this.player.healthOverlays.length; i++) {
                this.player.healthOverlays[i].alpha = 1;
            }
        }

        // Clear shield HP on respawn (prevents confusing partial bars)
        if (typeof this.player.shieldHp === 'number') {
            this.player.shieldHp = 0;
        }

        // Reposition to a safe default
        this.player.x = this.width / 2 - this.player.width / 2;
        this.player.y = this.height - this.player.height - 60;

        // Clear enemy bullets so the respawn isn't instantly unfair
        if (this.enemyProjectiles) {
            this.enemyProjectiles = [];
        }

        // Brief invulnerability window
        this.player.invulnerableUntil = Date.now() + 2000;

        // Break combo on death
        if (typeof this.breakCombo === 'function') {
            this.breakCombo();
        }

        // Quick flash
        try {
            this.ctx.save();
            this.ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
            this.ctx.fillRect(0, 0, this.width, this.height);
            this.ctx.restore();
        } catch (_) {
            // ignore
        }
    }

    handleClick(e) {
        if (this.gameState === 'playing') {
            this.fireProjectile(e);
        }
    }

    takeDamage() {
        // Check for invincibility from shield potion
        if (this.shieldActive) {
            console.log("Shield active - damage prevented!");
            // Create a shield flash effect to show impact
            this.game.ctx.save();
            this.game.ctx.fillStyle = 'rgba(100, 200, 255, 0.5)';
            this.game.ctx.fillRect(0, 0, this.game.width, this.game.height);
            this.game.ctx.restore();
            
            // Play a shield block sound
            const hitSound = this.game.assets.sounds.hit1;
            if (hitSound) {
                hitSound.currentTime = 0;
                hitSound.volume = 0.3;
                hitSound.play();
            }
            
            return; // Prevent damage while shield is active
        }
        
        // Only reduce health and play damage sound if not shielded
        this.health--;
        const hitSound = Math.random() < 0.5 ? this.game.assets.sounds.hit1 : this.game.assets.sounds.hit2;
        hitSound.play();

        // Update health overlays regardless of shield status
        if (this.healthOverlays) {
            for (let i = 0; i < this.healthOverlays.length; i++) {
                this.healthOverlays[i].alpha = i < this.health ? 1 : Math.max(0, this.healthOverlays[i].alpha - this.fadeSpeed);
            }
        }

        if (this.health <= 0) {
            // Extra lives: continue where you left off
            if (this.game && typeof this.game.lives === 'number' && this.game.lives > 0) {
                this.game.lives = Math.max(0, this.game.lives - 1);

                // Restore health
                this.health = this.maxHealth || 10;
                if (this.healthOverlays) {
                    for (let i = 0; i < this.healthOverlays.length; i++) {
                        this.healthOverlays[i].alpha = i < this.health ? 1 : 0;
                    }
                }

                // Clear enemy bullets so the respawn isn't instantly unfair
                if (this.game.enemyProjectiles) {
                    this.game.enemyProjectiles = [];
                }

                // Brief invulnerability
                this.shieldActive = true;
                this.shieldEndTime = Date.now() + 2000;

                // Quick flash
                try {
                    this.game.ctx.save();
                    this.game.ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
                    this.game.ctx.fillRect(0, 0, this.game.width, this.game.height);
                    this.game.ctx.restore();
                } catch (_) {
                    // ignore
                }

                return;
            }

            this.game.gameOver();
        }
    }

    resetGame() {
        // Reset game state variables
        this.score = 0;
        this.round = 1;
        this.wave = 1;
        this.gameState = 'menu';
        this.isPaused = false;
        this.isSpawningWave = false;

        // Reset extra lives
        this.lives = 0;
        
        // Clear all game entities
        this.projectiles = [];
        this.enemies = [];
        this.particles = [];
        this.powerups = [];
        this.loot = [];
        this._queuedEndRewards = [];
        if (this.enemyProjectiles) {
            this.enemyProjectiles = [];
        }
        
        // Reset player position and health
        if (this.player) {
            this.player.x = this.width / 2 - this.player.width / 2;
            this.player.y = this.height - this.player.height - 60;
            this.player.health = this.player.maxHealth || 10;
            this.player.isLeft = false;
            this.player.lastShot = 0;

            // Clear temporary effects
            this.player.shieldHp = 0;
            this.player.bonusMaxShieldHp = 0;
            this.player.mysticSurgeTonicCount = 0;
            this.player.isChargingShot = false;
            this.player.chargeStartTime = 0;
            this.player.invulnerableUntil = 0;

            // Reset power progression for the new run
            if (typeof this.player.setPowerLevel === 'function') {
                this.player.setPowerLevel(1);
            } else {
                this.player.powerLevel = 1;
                if (typeof this.player.applyPowerLevel === 'function') this.player.applyPowerLevel();
            }

            this.player.powerChoice = null;
            this.specialCharge = 0;
            this.specialChargesStored = 0;
            
            // Reset health overlays
            for (const overlay of this.player.healthOverlays) {
                overlay.alpha = 1;
            }
        } else {
            // If player doesn't exist, create a new one
            this.player = new Player(this);
        }
        
        // Clear any active intervals or timeouts
        if (this.spawnInterval) {
            clearInterval(this.spawnInterval);
            this.spawnInterval = null;
        }
        
        // Clear the canvas
        if (this.ctx) {
            this.ctx.clearRect(0, 0, this.width, this.height);
        }

        // Clear UI timers (legacy shield UI still uses a timer)
        this.shieldUI = null;
        
        console.log('Game reset complete - starting new game');
        
        // Start a new game
        this.gameState = 'playing';
        this.spawnWave();
    }
}

class Player {
    constructor(game) {
        this.game = game;
        this.maxHealth = 10;
        this.width = 85;
        this.height = 200;
        this.x = game.width / 2 - this.width / 2;
        this.y = game.height - this.height - 60;
        this.speed = 5;
        this.health = this.maxHealth;
        this.isLeft = false;
        this.lastShot = 0;
        this.shotCooldown = 175; // milliseconds (a bit faster than before)
        this.fadeSpeed = 0.1;

        // Persistent power system (green potions stack): Power Level 1..100
        this.powerLevel = 1;
        this.powerChoice = null; // 'beam' | 'spread10'
        this.baseProjectileSize = 1.1;
        this.baseProjectileSpeed = 15;
        this.projectileSize = 1.1;
        this.projectileSpeed = 15;
        this.powerExtraProjectileChance = 0;

        // Burst-speed/slowdown mechanic: encourages controlled burst firing.
        // First 12 pellets travel faster, then speed ramps down quickly if you hold fire.
        this._burstPelletsFired = 0;
        this._wasShooting = false;

        // Health overlays will be set in initializeSelectedCharacter
        this.healthOverlays = [];

        // Shield-as-HP (blue stars)
        this.baseMaxShieldHp = 20;
        this.bonusMaxShieldHp = 0;
        this.shieldHp = 0;

        // Mystic Surge Tonic: every 3 increases max shield capacity by +4.
        this.mysticSurgeTonicCount = 0;

        // Projectile potion: unlocks charge-shot (levels 0..10)
        this.projectilePotionLevel = 0;
        this.isChargingShot = false;
        this.chargeStartTime = 0;

        // Brief invulnerability window (e.g., after spending a life)
        this.invulnerableUntil = 0;
    }

    update() {
        // Handle movement
        if (this.game.keys.left && this.x > 0) {
            this.x -= this.speed;
            this.isLeft = true;
        }
        if (this.game.keys.right && this.x < this.game.width - this.width) {
            this.x += this.speed;
            this.isLeft = false;
        }

        // Detect a new "shooting session" (mouse pressed this frame)
        const shootingNow = !!this.game.isShooting;
        if (shootingNow && !this._wasShooting) {
            this._burstPelletsFired = 0;
        }
        if (!shootingNow && this._wasShooting) {
            this._burstPelletsFired = 0;
        }
        this._wasShooting = shootingNow;

        // Handle shooting
        if (this.game.isShooting) {
            const now = Date.now();
            if (now - this.lastShot >= this.shotCooldown) {
                this.shoot();
                this.lastShot = now;
            }
        }
        
        // Update powerup effects
        this.updatePowerupEffects();
    }
    
    updatePowerupEffects() {
        // Legacy timed shield removed; shield is now HP-based.
    }
    
    draw() {
        // Use character-specific sprites
        const sprite = this.isLeft ? 
            this.game.assets.images[this.game.player.sprites.left] : 
            this.game.assets.images[this.game.player.sprites.right];

        if (sprite) {
            // Subtle shield aura based on shield HP
            if ((Number(this.shieldHp) || 0) > 0) {
                const maxShield = this.getMaxShieldHp();
                const frac = maxShield > 0 ? Math.min(1, (Number(this.shieldHp) || 0) / maxShield) : 0;
                const now = Date.now();
                const alpha = 0.10 + 0.22 * frac + Math.abs(Math.sin(now * 0.003)) * 0.05;
                const shieldRadius = this.width * (0.7 + 0.25 * frac);
                const centerX = Math.floor(this.x + this.width / 2);
                const centerY = Math.floor(this.y + this.height / 2);

                this.game.ctx.save();
                const gradient = this.game.ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, Math.floor(shieldRadius));
                gradient.addColorStop(0, 'rgba(100, 200, 255, 0)');
                gradient.addColorStop(0.65, `rgba(100, 200, 255, ${alpha})`);
                gradient.addColorStop(1, 'rgba(100, 200, 255, 0)');
                this.game.ctx.fillStyle = gradient;
                this.game.ctx.beginPath();
                this.game.ctx.arc(centerX, centerY, shieldRadius, 0, Math.PI * 2);
                this.game.ctx.fill();
                this.game.ctx.restore();
            }
            
            // Draw the player sprite
            this.game.ctx.drawImage(sprite, Math.round(this.x), Math.round(this.y), this.width, this.height);
            
            // Draw power level effect if boosted
            if (this.powerLevel && this.powerLevel > 1) {
                this.game.ctx.save();
                
                const now = Date.now();
                // Green glow effect around player
                this.game.ctx.shadowColor = 'rgba(0, 255, 0, 0.7)';
                const intensity = Math.min(1, (this.powerLevel - 1) / 99);
                this.game.ctx.shadowBlur = (15 + intensity * 15) + Math.sin(now * 0.01) * 5;
                
                // Show power particles occasionally
                if (Math.random() < 0.2) {
                    const particleX = this.x + Math.random() * this.width;
                    const particleY = this.y + Math.random() * this.height;
                    this.game.ctx.fillStyle = 'rgba(0, 255, 0, 0.7)';
                    this.game.ctx.beginPath();
                    this.game.ctx.arc(particleX, particleY, 3, 0, Math.PI * 2);
                    this.game.ctx.fill();
                }
                
                this.game.ctx.restore();
            }
        }

        // Only draw health overlays if not ignored
        if (!this.ignoreVisualOverlays && this.healthOverlays) {
            for (let i = 0; i < this.healthOverlays.length; i++) {
                const overlay = this.healthOverlays[i];
                overlay.alpha = i < this.health ? 1 : Math.max(0, overlay.alpha - this.fadeSpeed);
                if (overlay.alpha > 0) {
                    const healthSprite = this.game.assets.images[overlay.sprite];
                    if (healthSprite) {
                        this.game.ctx.globalAlpha = overlay.alpha;
                        this.game.ctx.drawImage(healthSprite, this.x, this.y, this.width, this.height);
                        this.game.ctx.globalAlpha = 1;
                    }
                }
            }
        }
    }

    getMaxShieldHp() {
        return Math.max(0, (Number(this.baseMaxShieldHp) || 0) + (Number(this.bonusMaxShieldHp) || 0));
    }

    addShieldHp(amount) {
        const add = Math.max(0, Number(amount) || 0);
        if (add <= 0) return;
        const max = this.getMaxShieldHp();
        this.shieldHp = Math.min(max, (Number(this.shieldHp) || 0) + add);
    }

    startChargeShot() {
        if ((Number(this.projectilePotionLevel) || 0) < 1) return;
        if (this.game && this.game.gameState !== 'playing') return;
        this.isChargingShot = true;
        this.chargeStartTime = Date.now();
    }

    releaseChargeShot() {
        if (!this.isChargingShot) return;
        this.isChargingShot = false;
        if ((Number(this.projectilePotionLevel) || 0) < 1) return;
        const elapsed = Math.max(0, Date.now() - (Number(this.chargeStartTime) || Date.now()));
        this.chargeStartTime = 0;
        this.shootCharged(elapsed);
    }

    getChargeSizeMultiplier(elapsedMs) {
        const lvl = Math.max(0, Math.min(10, Number(this.projectilePotionLevel) || 0));
        const t = Math.max(0, Math.min(1, (Number(elapsedMs) || 0) / 3000));
        return 1 + (lvl * 0.1) * t;
    }

    getChargeDamageMultiplier(elapsedMs) {
        const t = Math.max(0, Math.min(1, (Number(elapsedMs) || 0) / 5000));
        return 1 + 4 * t; // up to 500% at 5s
    }

    shootCharged(elapsedMs) {
        const sizeMult = this.getChargeSizeMultiplier(elapsedMs);
        const dmgMult = this.getChargeDamageMultiplier(elapsedMs);
        const offsetX = this.isLeft ? -10 : 10;
        const originX = this.x + this.width / 2 + offsetX;
        const originY = this.y;
        const targetX = this.game.mousePosition.x;
        const targetY = this.game.mousePosition.y;

        const powerLevel = this.powerLevel || 1;
        const isDere = (this.game.selectedCharacter !== 'aliza');

        const fire = (originOffsetX, targetOffsetX, { isBeam = false } = {}) => {
            const projectile = new Projectile(
                this.game,
                originX + originOffsetX,
                originY,
                targetX + targetOffsetX,
                targetY
            );

            if (isBeam) {
                projectile.pierce = true;
                // Match baseline beam feel
                projectile.width = Math.round(projectile.width * 1.8);
                projectile.height = Math.round(projectile.height * 2.6);
                projectile.dx *= 1.2;
                projectile.dy *= 1.2;
                const dist = Math.hypot(targetX - originX, targetY - originY);
                const approxFrames = dist / Math.max(1, (this.projectileSpeed || 15) * 1.2);
                const approxMs = (approxFrames * 1000) / 60;
                projectile.ttlMs = Math.max(520, Math.min(1900, Math.round(approxMs + 360)));
                projectile.createdAt = Date.now();
            }

            projectile.damage = (Number(projectile.damage) || 1) * dmgMult;
            projectile.width = Math.round(projectile.width * sizeMult * (isBeam ? 1.35 : 1));
            projectile.height = Math.round(projectile.height * sizeMult);

            this.game.projectiles.push(projectile);
        };

        if (powerLevel >= 30 && this.powerChoice === 'beam') {
            fire(0, 0, { isBeam: true });
        } else if (powerLevel >= 30 && this.powerChoice === 'spread10') {
            const pellets = 10;
            const targetSpread = 90;
            const originSpread = 26;
            for (let i = 0; i < pellets; i++) {
                const t = pellets === 1 ? 0 : (i / (pellets - 1)) * 2 - 1;
                fire(t * originSpread, t * targetSpread);
            }
        } else {
            if (isDere && powerLevel >= 20) {
                const originGaps = [-12, -4, 4, 12];
                const targetGaps = [-24, -8, 8, 24];
                for (let i = 0; i < 4; i++) fire(originGaps[i], targetGaps[i]);
            } else if (isDere && powerLevel >= 10) {
                fire(-6, -10);
                fire(6, 10);
            } else {
                fire(0, 0);
            }
        }

        if (this.powerExtraProjectileChance > 0 && Math.random() < this.powerExtraProjectileChance) {
            const jitterX = (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 14);
            fire(0, jitterX);
        }
    }

    shoot() {
        const offsetX = this.isLeft ? -10 : 10;
        const originX = this.x + this.width/2 + offsetX;
        const originY = this.y;
        const targetX = this.game.mousePosition.x;
        const targetY = this.game.mousePosition.y;

        const powerLevel = this.powerLevel || 1;
        const isDere = (this.game.selectedCharacter !== 'aliza');

        const getPelletSpeedMult = (pelletIndex) => {
            const idx = Math.max(1, Number(pelletIndex) || 1);
            if (idx <= 12) return 1.6;
            const over = idx - 12;
            // Fast ramp-down after 12 pellets; clamp so it never becomes unusably slow.
            return Math.max(0.75, 1.6 - over * 0.07);
        };

        const fire = (originOffsetX, targetOffsetX) => {
            const projectile = new Projectile(
                this.game,
                originX + originOffsetX,
                originY,
                targetX + targetOffsetX,
                targetY
            );

            const pelletIndex = (this._burstPelletsFired || 0) + 1;
            this._burstPelletsFired = pelletIndex;
            const mult = getPelletSpeedMult(pelletIndex);
            if (mult !== 1.0) {
                projectile.dx *= mult;
                projectile.dy *= mult;
            }
            this.game.projectiles.push(projectile);
        };

        // Level 30: choice-based firing mode
        if (powerLevel >= 30 && this.powerChoice === 'beam') {
            const projectile = new Projectile(
                this.game,
                originX,
                originY,
                targetX,
                targetY
            );
            projectile.pierce = true;
            // TTL is distance-based so the beam can actually reach enemies.
            // (Projectile speed is per-frame; TTL is real-time.)
            const dist = Math.hypot(targetX - originX, targetY - originY);
            const approxFrames = dist / Math.max(1, (this.projectileSpeed || 15) * 1.2);
            const approxMs = (approxFrames * 1000) / 60;
            projectile.ttlMs = Math.max(420, Math.min(1600, Math.round(approxMs + 260)));
            projectile.createdAt = Date.now();
            projectile.width = Math.round(projectile.width * 1.8);
            projectile.height = Math.round(projectile.height * 2.6);
            // Slightly faster beam feel
            projectile.dx *= 1.2;
            projectile.dy *= 1.2;

            const pelletIndex = (this._burstPelletsFired || 0) + 1;
            this._burstPelletsFired = pelletIndex;
            const mult = getPelletSpeedMult(pelletIndex);
            if (mult !== 1.0) {
                projectile.dx *= mult;
                projectile.dy *= mult;
            }
            this.game.projectiles.push(projectile);
        } else if (powerLevel >= 30 && this.powerChoice === 'spread10') {
            const pellets = 10;
            const targetSpread = 90;
            const originSpread = 26;
            for (let i = 0; i < pellets; i++) {
                const t = pellets === 1 ? 0 : (i / (pellets - 1)) * 2 - 1; // -1..1
                fire(t * originSpread, t * targetSpread);
            }
        } else {
            // Baseline progression:
            // - <10: single shot
            // - >=10: 2-shot
            // - >=20: 4-shot spread
            if (isDere && powerLevel >= 20) {
                const originGaps = [-12, -4, 4, 12];
                const targetGaps = [-24, -8, 8, 24];
                for (let i = 0; i < 4; i++) fire(originGaps[i], targetGaps[i]);
            } else if (isDere && powerLevel >= 10) {
                fire(-6, -10);
                fire(6, 10);
            } else {
                fire(0, 0);
            }
        }

        // Small bonus chance for an extra projectile at higher power.
        if (this.powerExtraProjectileChance > 0 && Math.random() < this.powerExtraProjectileChance) {
            const jitterX = (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 14);
            fire(0, jitterX);
        }
        
        // Play shoot sound with cooldown
        if (!this.lastSoundTime || Date.now() - this.lastSoundTime > 3000) {
            const spellSounds = this.game.assets.sounds.spellfire;
            const randomSound = spellSounds[Math.floor(Math.random() * spellSounds.length)];
            if (randomSound) {
                randomSound.currentTime = 0;
                randomSound.play().catch(() => {});
            }
            this.lastSoundTime = Date.now();
        }
    }

    takeDamage(amount = 1) {
        const now = Date.now();
        if (now < (Number(this.invulnerableUntil) || 0)) return;

        const dmg = Math.max(1, Number(amount) || 1);

        // Shield HP absorbs damage first
        if ((Number(this.shieldHp) || 0) > 0) {
            this.shieldHp = Math.max(0, (Number(this.shieldHp) || 0) - dmg);

            try {
                this.game.ctx.save();
                this.game.ctx.fillStyle = 'rgba(100, 200, 255, 0.22)';
                this.game.ctx.fillRect(0, 0, this.game.width, this.game.height);
                this.game.ctx.restore();
            } catch (_) {
                // ignore
            }

            const hitSound = this.game.assets.sounds.hit1;
            if (hitSound) {
                hitSound.currentTime = 0;
                hitSound.volume = 0.25;
                hitSound.play().catch(() => {});
            }
            return;
        }

        // Main HP
        this.health = (Number(this.health) || 0) - dmg;
        const hitSound = Math.random() < 0.5 ? this.game.assets.sounds.hit1 : this.game.assets.sounds.hit2;
        if (hitSound) hitSound.play().catch(() => {});

        if (this.healthOverlays) {
            for (let i = 0; i < this.healthOverlays.length; i++) {
                this.healthOverlays[i].alpha = i < this.health ? 1 : Math.max(0, this.healthOverlays[i].alpha - this.fadeSpeed);
            }
        }

        if (this.health <= 0) {
            // Extra lives: continue where you left off
            if (this.game && typeof this.game.lives === 'number' && this.game.lives > 0) {
                this.game.lives = Math.max(0, this.game.lives - 1);

                if (typeof this.game.respawnPlayerAfterLifeLoss === 'function') {
                    this.game.respawnPlayerAfterLifeLoss();
                } else {
                    this.health = this.maxHealth || 10;
                    if (this.healthOverlays) {
                        for (let i = 0; i < this.healthOverlays.length; i++) {
                            this.healthOverlays[i].alpha = i < this.health ? 1 : 0;
                        }
                    }
                    if (this.game.enemyProjectiles) {
                        this.game.enemyProjectiles = [];
                    }
                    this.invulnerableUntil = Date.now() + 2000;
                }
                return;
            }

            this.game.gameOver();
        }
    }

    setPowerLevel(level) {
        const clamped = Math.max(1, Math.min(100, Number(level) || 1));
        this.powerLevel = clamped;
        this.applyPowerLevel();

        // Level 30: offer the choice once.
        if (this.powerLevel >= 30 && !this.powerChoice && this.game.gameState === 'playing') {
            this.game.isShooting = false;
            this.game.gameState = 'powerChoice';
        }
    }

    applyPowerLevel() {
        const level = this.powerLevel || 1;
        const t = (level - 1) / 99; // 0..1 (levels 1..100)

        // Scale up to the previously requested buff at level 10: +20% size, +40% speed
        const sizeMult = 1 + 0.20 * t;
        const speedMult = 1 + 0.40 * t;
        this.projectileSize = (this.baseProjectileSize || 1) * sizeMult;
        this.projectileSpeed = (this.baseProjectileSpeed || 15) * speedMult;

        // Scale up to +5% extra projectiles at level 100
        this.powerExtraProjectileChance = 0.05 * t;
    }
}

class Projectile {
    constructor(game, x, y, targetX, targetY) {
        this.game = game;
        this.x = x;
        this.y = y;
        // Use character-specific settings
        let projectileSize = this.game.player.projectileSize || 1;
        
        // Handle Aliza's shot2 alternating size
        if (this.game.selectedCharacter === 'aliza' && 
            this.game.player.projectileSprites[Math.floor(Math.random() * this.game.player.projectileSprites.length)] === 'alizaShot2') {
            projectileSize = Math.random() < 0.5 ? 3 : 2;  // Alternate between extra large and large
        }
        
        this.width = 40 * projectileSize;
        this.height = 40 * projectileSize;
        this.speed = this.game.player.projectileSpeed || 15;
        this.damage = 1;
        
        const angle = Math.atan2(targetY - y, targetX - x);
        this.dx = Math.cos(angle) * this.speed;
        this.dy = Math.sin(angle) * this.speed;

        // Use character-specific projectile sprites
        if (this.game.player.projectileSprites) {
            const randomIndex = Math.floor(Math.random() * this.game.player.projectileSprites.length);
            this.sprite = this.game.player.projectileSprites[randomIndex];
        } else {
            this.sprite = 'shot1';
            const randomSprite = Math.random();
            if (randomSprite < 0.2) this.sprite = 'shot1a';
            else if (randomSprite < 0.4) this.sprite = 'shot1b';
        }
    }

    update() {
        if (this.ttlMs != null) {
            if (this.createdAt == null) this.createdAt = Date.now();
            if (Date.now() - this.createdAt >= this.ttlMs) return true;
        }
        this.x += this.dx;
        this.y += this.dy;
        return this.isOffscreen();
    }

    draw() {
        const sprite = this.game.assets.images[this.sprite];
        if (sprite) {
            const drawX = Math.round(this.x - this.width / 2);
            const drawY = Math.round(this.y - this.height / 2);
            this.game.ctx.drawImage(sprite, 
                drawX, 
                drawY, 
                this.width, 
                this.height 
            );
        }
    }

    isOffscreen() {
        return this.x < 0 || this.x > this.game.width || 
               this.y < 0 || this.y > this.game.height;
    }
}

class Enemy {
    constructor(game, type, x, y, options = {}) {
        this.game = game;
        this.type = type;
        this.x = x;
        this.y = y;
        console.log(`Creating enemy of type: ${type} at position (${x}, ${y})`);

        this.isBoss = !!options.isBoss || type.includes('boss') || type.startsWith('darkempress') || type.startsWith('darkforgedtitans') || type.startsWith('darkmidboss');
        this.isMidBoss = !!options.isMidBoss || type.startsWith('darklingcolossus');
        this.damageTakenMultiplier = (typeof options.damageTakenMultiplier === 'number') ? options.damageTakenMultiplier : 1;
        // Bosses and midbosses: 60% defense boost (take 40% damage).
        if ((this.isBoss || this.isMidBoss) && typeof options.damageTakenMultiplier !== 'number') {
            this.damageTakenMultiplier = 0.4;
        }
        this.bossEncounterIndex = (typeof options.bossEncounterIndex === 'number') ? options.bossEncounterIndex : this.game.getBossEncounterIndexForRound(this.game.round);
        this.spawnCenterX = (typeof options.spawnCenterX === 'number') ? options.spawnCenterX : null;
        this.bossGroupIndex = (typeof options.bossGroupIndex === 'number') ? options.bossGroupIndex : null;
        this.bossGroupCount = (typeof options.bossGroupCount === 'number') ? options.bossGroupCount : null;

        // Set dimensions based on enemy type
        if (type === 'darkling1') {
            this.width = 34;    // 20% smaller (from 42)
            this.height = 67;   // 20% smaller (from 84)
        } else if (type === 'darkling2') {
            this.width = 126;   // 20% larger (from 84)
            this.height = 126;  
        } else if (type.startsWith('darkempress')) {
            this.width = 168;
            this.height = 168;
        } else if (type.startsWith('darkmidboss')) {
            this.width = 176;
            this.height = 176;
        } else if (type.startsWith('darkforgedtitans')) {
            this.width = 190;
            this.height = 190;
        } else if (type.startsWith('darklingcolossus')) {
            this.width = 230;
            this.height = 230;
        } else {
            this.width = 84;    
            this.height = 84;   
        }
        this.reversePattern = Math.random() > 0.5;
        this.patternOffset = Math.random() * Math.PI * 2;
        this.health = (typeof options.healthOverride === 'number') ? options.healthOverride : this.getInitialHealth();
        this.maxHealth = this.health;

        this.inFormation = !!options.inFormation && !this.isBoss && !this.isMidBoss;
        if (this.inFormation) {
            this.baseX = x;
            this.baseY = y;
            const f = this.game.invaderFormation;
            this.x = this.baseX + (f ? f.dx : 0);
            this.y = this.baseY + (f ? f.dy : 0);
            this.pattern = null;

            // Make invaders formations less "paper thin" so they don't drop instantly.
            const minHp = this.game.round === 1 ? 2 : this.game.round === 2 ? 3 : 4;
            this.health = Math.max(this.health, minHp);
        } else {
            this.pattern = this.getMovementPattern();
        }

        this.shotCooldown = this.getShotCooldown();
        // De-sync and slow down shooting in formation mode so enemies don't fire in a perfect chorus.
        if (this.inFormation && this.game.enemyStyle === 'invaders') {
            this.shotCooldown = Math.round(this.shotCooldown * 1.8);
        }
        // Add per-enemy cooldown jitter to avoid synchronized volleys.
        const minCooldown = (this.isBoss || this.isMidBoss) ? 320 : 480;
        this.shotCooldown = Math.max(minCooldown, Math.round(this.shotCooldown * (0.8 + Math.random() * 0.6)));
        // Stagger initial shot timing.
        // For mobs (round 4+): control the initial delay so they start firing earlier each round,
        // down to 0.5s by round 15.
        const now = Date.now();
        if (!this.isBoss && !this.isMidBoss && this.game && typeof this.game.getMobInitialShotDelayMs === 'function') {
            const delayBase = this.game.getMobInitialShotDelayMs();
            if (typeof delayBase === 'number') {
                const jitter = Math.floor((Math.random() - 0.5) * 200);
                const delayMs = Math.max(0, delayBase + jitter);
                this.lastShot = now - Math.max(0, this.shotCooldown - delayMs);
            } else {
                this.lastShot = now + Math.floor(Math.random() * this.shotCooldown);
            }
        } else {
            this.lastShot = now + Math.floor(Math.random() * this.shotCooldown);
        }
        this.speed = this.getSpeed();
        this.points = this.getPoints();
        this.fadeAlpha = 1;
        this.shieldActive = false;
        this.shieldCooldown = 0;
        this.lastTeleport = 0;
        this.spawnTime = Date.now();
        this.isInvulnerable = false;
        this.isCharging = false;
        // Check if sprite is available and log result
        if (!this.game.assets.images[this.type]) {
            console.error(`ERROR: Sprite for ${this.type} not found! Available sprites:`, Object.keys(this.game.assets.images));
        } else {
            console.log(`Successfully created ${this.type} enemy with image:`, this.game.assets.images[this.type].src);
        }
    }

    getInitialHealth() {
        if (this.type === 'darklingboss1') return 25;
        if (this.type === 'darklingboss2') return 30;
        if (this.type === 'darklingboss3') return 40;
        if (this.type.startsWith('darkempress')) {
            const idx = Math.max(0, (this.bossEncounterIndex || 0) - 1);
            return 90 + idx * 18;
        }
        if (this.type.startsWith('darkmidboss')) {
            const idx = Math.max(0, (this.bossEncounterIndex || 0));
            return 18 + idx * 6;
        }
        if (this.type.startsWith('darkforgedtitans')) {
            const idx = Math.max(0, (this.bossEncounterIndex || 0) - 1);
            return 150 + idx * 24;
        }
        if (this.type === 'darklingcolossus') return 220;
        if (this.type === 'darklingcolossusascendant') return 280;
        if (this.type === 'darkling4') return 20;
        if (this.type === 'darkling7') return 10;
        if (['darkling6', 'darkling8'].includes(this.type)) return 2;
        return 1;
    }

    getMovementPattern() {
        const randomOffset = this.patternOffset;
        const reverseDirection = this.reversePattern ? -1 : 1;
        const phaseOffset = Math.random() * 1000;
        const verticalOffset = Math.random() * 50 - 25;
        const amplitudeVariation = 0.8 + Math.random() * 0.4;
        switch(this.type) {
            case 'darkling1':
                const gridSize = 120;
                const moveSpeed = 0.006;
                let initialX = this.x;
                let initialY = this.y;
                let lastChangeTime = 0;
                let isRandomMove = false;
                let randomAngle = 0;
                let randomDuration = 0;
                return t => {
                    // Check for random direction change (50% chance every 3 seconds)
                    if (!isRandomMove && t - lastChangeTime > 3000 && Math.random() < 0.5) {
                        isRandomMove = true;
                        randomAngle = Math.random() * Math.PI * 2;
                        randomDuration = 500; // Duration of random movement in ms
                        lastChangeTime = t;
                    }
                    // Handle random movement
                    if (isRandomMove) {
                        if (t - lastChangeTime < randomDuration) {
                            // Quick burst in random direction
                            return {
                                x: initialX + Math.cos(randomAngle) * ((t - lastChangeTime) / 100) * gridSize * 0.5,
                                y: initialY + Math.sin(randomAngle) * ((t - lastChangeTime) / 100) * gridSize * 0.5,
                            };
                        } else {
                            // Reset after random movement
                            isRandomMove = false;
                            initialX = this.x;
                            initialY = this.y;
                        }
                    }
                    // Normal movement pattern
                    const normalizedTime = t * moveSpeed;
                    const pattern = Math.floor(normalizedTime / 4) % 8;
                    const progress = (normalizedTime % 4) - 2;
                    let x, y;
                    switch(pattern) {
                        case 0: // Move right
                            x = initialX + progress * gridSize;
                            y = initialY;
                            break;
                        case 1: // Move diagonal down-right
                            x = initialX + progress * gridSize;
                            y = initialY + progress * gridSize;
                            break;
                        case 2: // Move down
                            x = initialX + gridSize;
                            y = initialY + progress * gridSize;
                            break;
                        case 3: // Move diagonal down-left
                            x = initialX + (2 - progress) * gridSize;
                            y = initialY + progress * gridSize;
                            break;
                        case 4: // Move left
                            x = initialX + (2 - progress) * gridSize;
                            y = initialY + gridSize;
                            break;
                        case 5: // Move diagonal up-left
                            x = initialX + (2 - progress) * gridSize;
                            y = initialY + (2 - progress) * gridSize;
                            break;
                        case 6: // Move up
                            x = initialX;
                            y = initialY + (2 - progress) * gridSize;
                            break;
                        case 7: // Move diagonal up-right
                            x = initialX + progress * gridSize;
                            y = initialY + (2 - progress) * gridSize;
                            break;
                    }
                    return {
                        x: x * reverseDirection,
                        y: y + 50 + (Math.sin(t * 0.001 + randomOffset) * 20)
                    };
                };
            case 'darkling2':
                return t => {
                    // Add random direction change similar to darkling1
                    if (!this.lastChangeTime) this.lastChangeTime = t;
                    if (!this.isRandomMove && t - this.lastChangeTime > 3000 && Math.random() < 0.5) {
                        this.isRandomMove = true;
                        this.randomAngle = Math.random() * Math.PI * 2;
                        this.randomDuration = 500;
                        this.initialX = this.x;
                        this.initialY = this.y;
                    }
                    if (this.isRandomMove) {
                        if (t - this.lastChangeTime < this.randomDuration) {
                            return {
                                x: this.initialX + Math.cos(this.randomAngle) * ((t - this.lastChangeTime) / 100) * 80,
                                y: this.initialY + Math.sin(this.randomAngle) * ((t - this.lastChangeTime) / 100) * 80,
                            };
                        } else {
                            this.isRandomMove = false;
                            this.initialX = this.x;
                            this.initialY = this.y;
                        }
                    }
                    // Normal snake-like pattern
                    const rowHeight = 80;
                    const width = this.game.width * 0.45;
                    const normalizedTime = t * 0.01;
                    const row = Math.floor(normalizedTime / width) % 4;
                    const xProgress = (normalizedTime % width);
                    let x = (row % 2 === 0) ? xProgress : (width - xProgress);
                    let y = row * rowHeight + 80 + Math.sin(t * 0.01 + randomOffset) * 40;
                    return {
                        x: x * reverseDirection,
                        y: y + verticalOffset + (Math.sin(t * 0.002 + randomOffset) * 15)
                    };
                };
            case 'darklingboss1':
                return t => ({
                    x: Math.sin(t * 0.0016) * (this.game.width * 0.42),
                    y: 70 + Math.sin(t * 0.0011) * 45
                });

            case 'darklingboss2':
                return t => ({
                    x: Math.sin(t * 0.00125) * (this.game.width * 0.40),
                    y: 85 + Math.cos(t * 0.00095) * 40
                });
            
            case 'darklingboss3':
                // Slow spiral drift + occasional "blink" re-center offset.
                if (!this.lastTeleport || Date.now() - this.lastTeleport > 10000) {
                    this._teleportOffsetX = (Math.random() * 2 - 1) * (this.game.width * 0.18);
                    this._teleportOffsetY = (Math.random() * 2 - 1) * 35;
                    this.lastTeleport = Date.now();
                }
                return {
                    x: (this._teleportOffsetX || 0) + Math.sin(t * 0.00135) * (this.game.width * 0.33),
                    y: 85 + (this._teleportOffsetY || 0) + Math.sin(t * 0.00105) * 40
                };
            default:
                if (this.type.startsWith('darkempress')) {
                    return t => ({
                        x: Math.sin(t * 0.004 + randomOffset) * (this.game.width * 0.36),
                        y: 85 + Math.sin(t * 0.0025 + randomOffset) * 45
                    });
                }
                if (this.type.startsWith('darkmidboss')) {
                    // Bosses should move around a little less.
                    return t => ({
                        x: Math.sin(t * 0.0032 + randomOffset) * (this.game.width * 0.22),
                        y: 95 + Math.sin(t * 0.0019 + randomOffset) * 28
                    });
                }
                if (this.type.startsWith('darkforgedtitans')) {
                    return t => ({
                        x: Math.sin(t * 0.0021 + randomOffset) * (this.game.width * 0.28),
                        // Avoid abs() cusps (looks jittery); use smooth 0..1 wave.
                        y: 110 + ((Math.sin(t * 0.0012 + randomOffset) + 1) * 0.5) * 70
                    });
                }
                if (this.type.startsWith('darklingcolossus')) {
                    return t => ({
                        x: Math.sin(t * 0.0025 + randomOffset) * (this.game.width * 0.24),
                        y: 130 + Math.sin(t * 0.0017 + randomOffset) * 30
                    });
                }
                return ['darkling2', 'darkling5', 'darkling6'].includes(this.type) ?
                    t => ({ 
                        x: Math.sin(t * 0.015) * (this.game.width * 0.4), 
                        y: Math.cos(t * 0.01) * (this.game.height * 0.2) 
                    }) : t => ({ 
                        x: Math.sin(t * 0.01) * (this.game.width * 0.35), 
                        y: Math.sin(t * 0.008) * (this.game.height * 0.15) 
                    });
        }
    }

    getShotCooldown() {
        if (this.type === 'darkling4') return 3000;

        // Legacy bosses
        if (this.type === 'darklingboss1') return Math.round(3200 * this.game.getEnemyShotCooldownMult(true));
        if (this.type === 'darklingboss2') return this.health > 25 ? Infinity : Math.round(2600 * this.game.getEnemyShotCooldownMult(true));
        if (this.type === 'darklingboss3') return Math.round(2800 * this.game.getEnemyShotCooldownMult(true));

        // New bosses / midboss
        if (this.type.startsWith('darkempress')) return Math.round(2200 * this.game.getEnemyShotCooldownMult(true));
        if (this.type.startsWith('darkmidboss')) return Math.round(2400 * this.game.getEnemyShotCooldownMult(true));
        if (this.type.startsWith('darkforgedtitans')) return Math.round(2400 * this.game.getEnemyShotCooldownMult(true));
        if (this.type.startsWith('darklingcolossus')) return Math.round(2600 * this.game.getEnemyShotCooldownMult(true));

        const base = {
            'darkling2': 6000,  // Increased from 5000
            'darkling3': 5000,  // Increased from 4000
            'darkling5': 5000,  // Increased from 4000
            'darkling6': 4000,  // Increased from 3000
            'darkling7': 6000,  // Increased from 5000
            'darkling8': 6000,  // Increased from 5000
            'darkling10': 6000  // Increased from 5000
        }[this.type] || 6000;  // Default increased from 5000

        return Math.round(base * this.game.getEnemyShotCooldownMult(false));
    }

    getSpeed() {
        if (this.type === 'darklingboss3' && this.health <= 20) return 2;
        if (this.isBoss) {
            const roundsPast = Math.max(0, (this.game.round || 1) - 4);
            return 1.05 + Math.min(1.1, roundsPast * 0.06);
        }
        if (this.isMidBoss) return 1.1;
        return 1.5;
    }

    getPoints() {
        if (this.isBoss) return 250;
        if (this.isMidBoss) return 150;
        return 10;
    }

    update(time, dt = 16) {
        // Check if darkling1 or darkling9 should flee
        if ((this.type === 'darkling1' && time - this.spawnTime > 15000) ||
            (this.type === 'darkling9' && time - this.spawnTime > 10000)) {
            this.fadeAlpha -= 0.05;
            if (this.fadeAlpha <= 0) {
                return true;  // Remove this enemy
            }
        }

        if (this.inFormation && this.game.enemyStyle === 'invaders') {
            const f = this.game.invaderFormation;
            const fx = this.baseX + (f ? f.dx : 0);
            const fy = this.baseY + (f ? f.dy : 0);

            this.x = Math.max(this.width / 2, Math.min(this.game.width - this.width / 2, fx));
            this.y = Math.min(this.game.height * 0.6, fy);
        } else {
            // Update position based on pattern
            const pos = this.pattern(time);
            const centerX = (typeof this.spawnCenterX === 'number') ? this.spawnCenterX : (this.game.width / 2);
            // Allow full vertical range with no top margin
            this.x = Math.max(this.width/2, Math.min(this.game.width - this.width/2,
                         centerX + pos.x));
            this.y = Math.min(this.game.height * 0.6, pos.y);
        }

        // Handle shield cooldown for darkling4
        if (this.type === 'darkling4' && this.shieldCooldown > 0) {
            this.shieldCooldown = Math.max(0, this.shieldCooldown - (time - this.lastShot));
            this.shieldActive = false;
        }

        // Handle shooting
        const elapsed = time - this.lastShot;

        // After round 1, normal mobs have a chance to shoot a bit early (or effectively get an extra shot).
        if (!this.isBoss && !this.isMidBoss && (this.game.round || 1) > 1 && !this.isInvulnerable) {
            const windowStart = this.shotCooldown * 0.6;
            if (elapsed >= windowStart && elapsed < this.shotCooldown) {
                // Chance is per-frame; tuned to be "sometimes" across the early-window duration.
                const p = 0.07 * (Math.max(0, dt) / 1000);
                if (Math.random() < p) {
                    this.shoot();
                    this.lastShot = time;
                    return false;
                }
            }
        }

        let effectiveCooldown = this.shotCooldown;
        // Boss Rush rounds can spawn 2+ bosses; slow down their firing so it's fair.
        if ((this.isBoss || this.isMidBoss) && this.game && typeof this.game.isBossRushRound === 'function' && this.game.isBossRushRound()) {
            const bossCount = (this.game.enemies || []).filter(e => e && (e.isBoss || e.isMidBoss)).length;
            const mult = bossCount >= 4 ? 1.9 : bossCount === 3 ? 1.6 : bossCount === 2 ? 1.35 : 1;
            effectiveCooldown = Math.round(effectiveCooldown * mult);
        }

        if (elapsed >= effectiveCooldown && !this.isInvulnerable) {
            this.shoot();
            this.lastShot = time;
        }
        return false;  // Keep this enemy
    }

    draw() {
        const sprite = this.game.assets.images[this.type];
        if (sprite && sprite.complete) {
            this.game.ctx.globalAlpha = this.fadeAlpha;
            if (this.shieldActive) {
                this.game.ctx.shadowColor = 'blue';
                this.game.ctx.shadowBlur = 10;
            }
            if (this.type === 'darklingboss3' && this.health <= 20) {
                this.game.ctx.shadowColor = 'red';
                this.game.ctx.shadowBlur = 15;
            }
            const drawX = Math.round(this.x - this.width/2);
            const drawY = Math.round(this.y - this.height/2);
            this.game.ctx.drawImage(sprite, drawX, drawY, this.width, this.height);

            // Boss / midboss HP bar
            if ((this.isBoss || this.isMidBoss) && this.maxHealth > 0) {
                const ratio = Math.max(0, Math.min(1, this.health / this.maxHealth));
                const barW = Math.min(240, Math.max(120, this.width));
                const barH = 10;
                const barX = Math.round(this.x - barW / 2);
                const barY = Math.round(drawY - 18);
                this.game.ctx.save();
                this.game.ctx.globalAlpha = 1;
                this.game.ctx.fillStyle = 'rgba(0,0,0,0.6)';
                this.game.ctx.fillRect(barX, barY, barW, barH);
                this.game.ctx.fillStyle = this.isMidBoss ? '#c9a3ff' : '#ff4d4d';
                this.game.ctx.fillRect(barX, barY, Math.round(barW * ratio), barH);
                this.game.ctx.strokeStyle = 'rgba(255,255,255,0.85)';
                this.game.ctx.lineWidth = 2;
                this.game.ctx.strokeRect(barX, barY, barW, barH);
                this.game.ctx.restore();
            }

            this.game.ctx.shadowBlur = 0;
            this.game.ctx.globalAlpha = 1;
        } else {
            console.error(`Failed to load sprite for enemy type: ${this.type}`);
            this.game.ctx.fillStyle = 'red';
            this.game.ctx.fillRect(this.x - this.width/2, this.y - this.height/2, this.width, this.height);
        }
    }

    shoot() {
        if (this.type === 'darkling1' || this.type === 'darkling9') return;
        const createProjectile = (angle, speed = 5, size = 1, spriteKey = null) => {
            const rad = angle * Math.PI / 180;
            const mult = this.game.getEnemyProjectileSpeedMult(this.isBoss || this.isMidBoss);
            const dx = Math.cos(rad) * speed * mult;
            const dy = Math.sin(rad) * speed * mult;
            const proj = new EnemyProjectile(this.game, this.x, this.y, dx, dy, spriteKey);
            proj.width *= size;
            proj.height *= size;
            return proj;
        };

        const bossShotSprites = ['darklingshot1', 'darklingshot2', 'darklingshot3', 'darklingshot4', 'darklingshot5', 'darklingshot6', 'darklingshot7'];
        const pickBossShotSprite = () => bossShotSprites[Math.floor(Math.random() * bossShotSprites.length)];

        // Play boss shooting sound
        if (this.isBoss || this.isMidBoss) {
            const spellSounds = this.game.assets.sounds.spellfire;
            if (Array.isArray(spellSounds) && spellSounds.length) {
                const randomSound = spellSounds[Math.floor(Math.random() * spellSounds.length)];
                if (randomSound) {
                    randomSound.currentTime = 0;
                    randomSound.play().catch(() => {});
                }
            }
        }
        // Match sprite names exactly with loaded assets
        switch(this.type) {
            case 'darkling4':
                if (!this.shieldActive && this.shieldCooldown === 0) {
                    this.shieldActive = true;
                    this.isInvulnerable = true;
                    setTimeout(() => {
                        for (let i = 0; i < 10; i++) {
                            setTimeout(() => {
                                const angle = 90 + (Math.random() * 20 - 10);
                                this.game.enemyProjectiles.push(createProjectile(angle));
                            }, i * 100);
                        }
                        this.shieldActive = false;
                        this.isInvulnerable = false;
                        this.shieldCooldown = 20000;
                    }, 1000);
                } 
                break;
            case 'darkling5':
            case 'darkling6':
                this.game.enemyProjectiles.push(createProjectile(45));
                this.game.enemyProjectiles.push(createProjectile(135));
                break;
            case 'darkling7':
                for (let angle = 75; angle <= 105; angle += 15) {
                    this.game.enemyProjectiles.push(createProjectile(angle));
                }
                break;
            case 'darkling8':
                if (Math.random() < 0.5) {
                    this.game.enemyProjectiles.push(createProjectile(90, 6.25));
                }
                break;
            case 'darkling10':
                const patterns = [
                    () => this.game.enemyProjectiles.push(createProjectile(90)),
                    () => {
                        this.game.enemyProjectiles.push(createProjectile(45));
                        this.game.enemyProjectiles.push(createProjectile(135));
                    },
                    () => {
                        for (let angle = 75; angle <= 105; angle += 15) {
                            this.game.enemyProjectiles.push(createProjectile(angle));
                        }
                    },
                ];
                patterns[Math.floor(Math.random() * patterns.length)]();
                break;
            case 'darklingboss1':
                this.isCharging = true;
                setTimeout(() => {
                    this.game.enemyProjectiles.push(createProjectile(90, 7.5, 1.25, pickBossShotSprite()));
                    this.isCharging = false;
                }, 500);
                break;
            case 'darklingboss2':
                if (this.health <= 25) {
                    this.isCharging = true;
                    setTimeout(() => {
                        for (let i = 0; i < 10; i++) {
                            this.game.enemyProjectiles.push(createProjectile(90, 6, 1.25, pickBossShotSprite()));
                        }
                        this.speed = 4;
                        this.isCharging = false;
                    }, 1000);
                }
                break;
            case 'darklingboss3':
                this.isCharging = true;
                this.isInvulnerable = true;
                setTimeout(() => {
                    if (Math.random() < 0.5) {
                        for (let i = 0; i < 20; i++) {
                            this.game.enemyProjectiles.push(createProjectile(90, 6.25, 1.15, pickBossShotSprite()));
                        }
                    } else {
                        for (let i = 0; i < 3; i++) {
                            for (let angle = 45; angle <= 135; angle += 15) {
                                this.game.enemyProjectiles.push(createProjectile(angle, 5.5, 1.1, pickBossShotSprite()));
                            }
                        }
                    }
                    this.isCharging = false;
                    this.isInvulnerable = false;
                }, 1000);
                break;
            default:
                if (this.type.startsWith('darkmidboss')) {
                    const base = 90;
                    for (const angle of [base - 15, base, base + 15]) {
                        this.game.enemyProjectiles.push(createProjectile(angle, 6.6, 1.2, pickBossShotSprite()));
                    }
                    if (Math.random() < 0.35) {
                        this.game.enemyProjectiles.push(createProjectile(75, 6.0, 1.05, pickBossShotSprite()));
                        this.game.enemyProjectiles.push(createProjectile(105, 6.0, 1.05, pickBossShotSprite()));
                    }
                    break;
                }
                if (this.type.startsWith('darkempress')) {
                    const base = 90;
                    for (const angle of [base - 15, base, base + 15]) {
                        this.game.enemyProjectiles.push(createProjectile(angle, 6.8, 1.2, pickBossShotSprite()));
                    }
                    if (Math.random() < 0.45) {
                        this.game.enemyProjectiles.push(createProjectile(60, 6.0, 1.05, pickBossShotSprite()));
                        this.game.enemyProjectiles.push(createProjectile(120, 6.0, 1.05, pickBossShotSprite()));
                    }
                    break;
                }
                if (this.type.startsWith('darkforgedtitans')) {
                    this.game.enemyProjectiles.push(createProjectile(90, 6.4, 1.35, pickBossShotSprite()));
                    if (Math.random() < 0.5) {
                        this.game.enemyProjectiles.push(createProjectile(70, 6.0, 1.15, pickBossShotSprite()));
                        this.game.enemyProjectiles.push(createProjectile(110, 6.0, 1.15, pickBossShotSprite()));
                    }
                    break;
                }
                if (this.type.startsWith('darklingcolossus')) {
                    for (let angle = 60; angle <= 120; angle += 15) {
                        this.game.enemyProjectiles.push(createProjectile(angle, 5.9, 1.25, pickBossShotSprite()));
                    }
                    break;
                }
                this.game.enemyProjectiles.push(createProjectile(90));
        }

        // After round 1, normal mobs can occasionally "double-tap" with an extra shot.
        if (!this.isBoss && !this.isMidBoss && (this.game.round || 1) > 1) {
            const excluded = ['darkling4', 'darkling5', 'darkling6', 'darkling7', 'darkling8', 'darkling10'];
            if (!excluded.includes(this.type) && Math.random() < 0.12) {
                const angle = 90 + (Math.random() * 18 - 9);
                this.game.enemyProjectiles.push(createProjectile(angle, 5.35));
            }
        }
    }

    takeDamage(amount = 1) {
        const scaled = (Number(amount) || 1) * (this.damageTakenMultiplier || 1);
        this.health -= scaled;
        
        // If defeated, potentially drop a powerup
        if (this.health <= 0) {
            // Bosses and midbosses drop treasure (score loot). Random mobs can rarely drop 1 treasure.
            if (this.game && typeof this.game.spawnTreasureDrop === 'function') {
                if (this.isBoss || this.isMidBoss) {
                    const r = Math.max(1, Number(this.game.round) || 1);
                    const extra = Math.min(6, Math.floor((r - 1) / 10));
                    this.game.spawnTreasureDrop(this.x, this.y, { countMin: 3 + extra, countMax: 6 + extra });
                } else if (Math.random() < 0.02) {
                    this.game.spawnTreasureDrop(this.x, this.y, { countMin: 1, countMax: 1 });
                }
            }

            // Legendary ingredient: very rare drop from Empress and Colossus style bosses.
            if (this.game && typeof this.game.queueEndRewardItem === 'function') {
                const isLegendaryBoss = this.type.startsWith('darkempress') || this.type.startsWith('darklingcolossus');
                if ((this.isBoss || this.isMidBoss) && isLegendaryBoss && Math.random() < 0.001) {
                    this.game.queueEndRewardItem('night-sky', 1);
                }

                // Random mobs: small chance to drop 1 common Lissome Plains item.
                if (!this.isBoss && !this.isMidBoss && (this.game.round || 1) > 1 && Math.random() < 0.02) {
                    const list = (typeof this.game.getLissomePlainsItemIds === 'function') ? this.game.getLissomePlainsItemIds() : [];
                    if (Array.isArray(list) && list.length) {
                        const id = list[Math.floor(Math.random() * list.length)];
                        if (id) this.game.queueEndRewardItem(id, 1);
                    }
                }
            }

            // Boss Rush mode: bosses explode into potions (favor green).
            if (this.game && this.game.runMode === 'bossRush' && (this.isBoss || this.isMidBoss)) {
                if (typeof this.game.spawnBossPotionExplosion === 'function') {
                    this.game.spawnBossPotionExplosion(this.x, this.y);
                }
            }

            // Random chance to drop a powerup (higher for bosses)
            const dropChance = (this.isBoss || this.isMidBoss) ? 0.5 : 0.1;
            if (Math.random() < dropChance) {
                // Weight green (power) potions ~10% more often than the others.
                const weights = (this.isBoss || this.isMidBoss)
                    ? [
                        { type: 'health', w: 1 },
                        { type: 'power', w: 1.1 },
                        // Blue (shield) potions appear 10% less often.
                        { type: 'shield', w: 0.9 },
                        // Rare upgrades
                        { type: 'projectile', w: 0.28 },
                        // Usually boss-awarded
                        { type: 'mystic', w: 0.40 }
                    ]
                    : [
                        { type: 'health', w: 1 },
                        { type: 'power', w: 1.1 },
                        { type: 'shield', w: 0.9 },
                        // Very rare from normal mobs
                        { type: 'projectile', w: 0.08 }
                    ];
                const randomType = (this.game && typeof this.game.pickWeightedPowerupType === 'function')
                    ? this.game.pickWeightedPowerupType(weights)
                    : 'health';
                if (randomType) {
                    this.game.powerups.push(new Powerup(this.game, this.x, this.y, randomType));
                }
            }

            // Extra-life drops (rounds 4+). Uses blended potion sprites.
            if ((this.game.round || 1) >= 4 && typeof this.game.lives === 'number' && this.game.lives < (this.game.maxLives || 3)) {
                // Extra lives should spawn less often and be capped to 1 on screen.
                const lifeChance = (this.isBoss || this.isMidBoss) ? 0.12 : 0.02;
                const canSpawnLife = this.game && typeof this.game.canSpawnPowerupType === 'function'
                    ? this.game.canSpawnPowerupType('life')
                    : true;
                if (canSpawnLife && Math.random() < lifeChance) {
                    this.game.powerups.push(new Powerup(this.game, this.x, this.y, 'life'));
                }
            }
            
            // Add points to score
            if (this.points) {
                this.game.score += this.points;
            }
            
            return true; // Enemy was defeated
        }
        
        return false; // Enemy survived
    }
}

class EnemyProjectile extends Projectile {
    constructor(game, x, y, dx, dy, spriteKey = null) {
        super(game, x, y, x + dx * 100, y + dy * 100);
        this.dx = dx * 0.7;
        this.dy = dy * 0.7;
        this.width = 38;
        this.height = 38;
        this.sprite = spriteKey || 'shot1';  // Enemy projectiles default to shot1 sprite
    }
}

class Loot {
    constructor(game, x, y, spriteKey, value = 100) {
        this.game = game;
        this.x = x;
        this.y = y;
        this.width = 42;
        this.height = 42;
        this.spriteKey = spriteKey;
        this.value = Math.max(1, Number(value) || 100);

        // Falls a bit faster than potions, but drifts less (straighter).
        this.fallSpeed = 2.25;
        this.driftAmount = 0.55;
        this.bobAmount = 2.5;
        this.bobSpeed = 0.0035;
        this.bobOffset = Math.random() * Math.PI * 2;
        this.angle = Math.random() * Math.PI * 2;
    }

    update() {
        this.y += this.fallSpeed;
        // Small lateral drift; much straighter than potions.
        this.x += Math.cos(this.angle) * this.driftAmount;
        this.x += Math.sin(Date.now() * 0.004 + this.bobOffset) * 0.12;

        const bobY = Math.sin(Date.now() * this.bobSpeed + this.bobOffset) * this.bobAmount;
        this.y += bobY * 0.08;

        // Remove if offscreen
        if (this.y > this.game.height + 60) return true;
        return false;
    }

    draw() {
        const sprite = this.game.assets.images[this.spriteKey];
        if (!sprite) return;

        const bob = Math.sin(Date.now() * 0.004 + this.bobOffset) * 2;
        const drawX = Math.round(this.x - this.width / 2);
        const drawY = Math.round(this.y - this.height / 2 + bob);

        this.game.ctx.save();
        this.game.ctx.shadowColor = 'rgba(255, 240, 180, 0.35)';
        this.game.ctx.shadowBlur = 10;
        this.game.ctx.drawImage(sprite, drawX, drawY, this.width, this.height);
        this.game.ctx.restore();
    }

    collect() {
        if (this.game && Array.isArray(this.game.particles)) {
            this.game.particles.push(new Particle(this.game, this.x, this.y, 'defeat'));
        }
    }
}

class Particle {
    constructor(game, x, y, type) {
        this.game = game;
        this.x = x;
        this.y = y;
        this.type = type;
        this.alpha = 1;
        this.scale = type === 'defeat' ? 2 : 1;
        this.fadeSpeed = type === 'defeat' ? 0.02 : 0.1;
    }

    update() {
        this.alpha -= this.fadeSpeed;
        return this.alpha <= 0;
    }

    draw() {
        // Get the correct impact sprite based on whether this is a hit or defeat particle
        // Also use character-specific impact sprites
        const character = this.game.selectedCharacter || 'dere';
        let spriteKey;
        
        if (this.type === 'hit') {
            // For hit particles, use character-specific impact sprites
            spriteKey = character === 'aliza' ? 'alizaShotImpact1' : 'alizaShotImpact2';
        } else if (this.type === 'defeat') {
            // For defeat particles, use character-specific larger impact sprites           
            spriteKey = character === 'aliza' ? 'alizaShotImpact2' : 'shotImpact2';
        }
        
        const sprite = this.game.assets.images[spriteKey];
        
        if (sprite) {
            this.game.ctx.save();
            this.game.ctx.globalAlpha = this.alpha;
            
            // Use a larger size for defeat particles
            const size = this.type === 'defeat' ? 80 * this.scale : 40 * this.scale;
            
            this.game.ctx.drawImage(
                sprite,
                this.x - size/2,
                this.y - size/2,
                size,
                size
            );
            
            this.game.ctx.restore();
        } else {
            // Fallback if sprite not found
            this.game.ctx.save();
            this.game.ctx.globalAlpha = this.alpha;
            this.game.ctx.fillStyle = this.type === 'defeat' ? 'orange' : 'yellow';
            const size = this.type === 'defeat' ? 40 : 20;
            this.game.ctx.beginPath();
            this.game.ctx.arc(this.x, this.y, size * this.scale / 2, 0, Math.PI * 2);
            this.game.ctx.fill();
            this.game.ctx.restore();
        }
    }
}

class Powerup {
    constructor(game, x, y, type) {
        this.game = game;
        this.x = x;
        this.y = y;
        this.width = 40;
        this.height = 40;
        this.type = type; // 'health', 'power', 'shield', 'life', 'projectile', or 'mystic'
        this.speed = 2;
        this.angle = Math.random() * Math.PI * 2; // Random drift angle
        this.driftAmount = 1.5;
        this.fallSpeed = 1.5;
        this.bobAmount = 5;
        this.bobSpeed = 0.05;
        this.bobOffset = Math.random() * Math.PI * 2;
        this.startTime = Date.now();
        
        // Set sprite based on type
        this.sprite = this.type === 'health' ? 'healthPotion' : 
              this.type === 'power' ? 'powerPotion' :
              this.type === 'shield' ? 'shieldPotion' :
              this.type === 'projectile' ? 'projectilePotion' :
              this.type === 'mystic' ? 'mysticTonic' : null;
    }

    update() {
        // Make the powerup fall downward with a slight bobbing motion
        this.y += this.fallSpeed;
        
        // Add a drifting motion (left/right)
        this.x += Math.cos(this.angle) * this.driftAmount * 
                Math.sin(Date.now() * 0.001 + this.bobOffset);
        
        // Add bobbing motion
        const bobY = Math.sin(Date.now() * this.bobSpeed + this.bobOffset) * this.bobAmount;
        this.y += bobY * 0.1; // Scale the bob amount
        
        // Remove if offscreen
        if (this.y > this.game.height + 50) { 
            return true; // Remove this powerup
        }
        
        return false; // Keep this powerup
    }

    draw() {
        if (this.type === 'life') {
            const hp = this.game.assets.images.healthPotion;
            const pp = this.game.assets.images.powerPotion;
            const sp = this.game.assets.images.shieldPotion;
            if (!hp || !pp || !sp) return;

            const bob = Math.sin(Date.now() * 0.005) * 3;
            const drawX = Math.round(this.x - this.width / 2);
            const drawY = Math.round(this.y - this.height / 2 + bob);

            this.game.ctx.save();
            this.game.ctx.shadowColor = 'rgba(255, 255, 255, 0.35)';
            this.game.ctx.shadowBlur = 14 + Math.sin(Date.now() * 0.005) * 5;
            // Three potions blended (requested)
            this.game.ctx.globalAlpha = 0.72;
            this.game.ctx.drawImage(hp, drawX - 6, drawY + 2, this.width, this.height);
            this.game.ctx.globalAlpha = 0.72;
            this.game.ctx.drawImage(pp, drawX + 6, drawY + 2, this.width, this.height);
            this.game.ctx.globalAlpha = 0.72;
            this.game.ctx.drawImage(sp, drawX, drawY - 6, this.width, this.height);
            this.game.ctx.restore();
            return;
        }

        const sprite = this.game.assets.images[this.sprite];
        if (sprite) {
            // Create a nice glowing effect for the potion
            this.game.ctx.save();
            // Add glow based on potion type
            const glowColor = this.type === 'health' ? 'rgba(255, 50, 50, 0.3)' : 
                             this.type === 'power' ? 'rgba(50, 255, 50, 0.3)' :
                             this.type === 'shield' ? 'rgba(50, 50, 255, 0.3)' :
                             this.type === 'projectile' ? 'rgba(170, 70, 255, 0.33)' :
                             'rgba(120, 255, 220, 0.28)';
            this.game.ctx.shadowColor = glowColor;
            this.game.ctx.shadowBlur = 10 + Math.sin(Date.now() * 0.005) * 5;
            // Draw the potion with a slight bobbing animation
            this.game.ctx.drawImage(
                sprite, 
                Math.round(this.x - this.width/2), 
                Math.round(this.y - this.height/2 + Math.sin(Date.now() * 0.005) * 3), 
                this.width, 
                this.height 
            );
            this.game.ctx.restore();
        }   
    }

    collect(player) {
        // Play a random potion sound
        this.playPotionSound();
        // Apply effect based on type
        switch(this.type) {
            case 'health':
                if (player.health < (player.maxHealth || 10)) {
                    player.health++;
                    console.log("Health potion collected! Health restored to:", player.health);
                    // Reset alpha for overlays that should be visible
                    for (let i = 0; i < player.healthOverlays.length; i++) {
                        if (i < player.health) {
                            player.healthOverlays[i].alpha = 1;
                        }
                    }
                }
                if (this.game && typeof this.game.addSpecialCharge === 'function') {
                    this.game.addSpecialCharge(1);
                }
                break;
            case 'power':
                if (typeof player.setPowerLevel === 'function') {
                    player.setPowerLevel((player.powerLevel || 1) + 1);
                } else {
                    player.powerLevel = Math.min(100, (player.powerLevel || 1) + 1);
                    if (typeof player.applyPowerLevel === 'function') player.applyPowerLevel();
                }
                // Potions contribute to special charge once unlocked.
                if (this.game && typeof this.game.addSpecialCharge === 'function') {
                    this.game.addSpecialCharge(1);
                }
                console.log(`Power potion collected! Power Level is now ${player.powerLevel}`);
                break;
            case 'shield':
                if (player && typeof player.addShieldHp === 'function') {
                    player.addShieldHp(4);
                } else if (player) {
                    player.shieldHp = Math.min((player.getMaxShieldHp ? player.getMaxShieldHp() : 20), (Number(player.shieldHp) || 0) + 4);
                }
                console.log("Shield potion collected! Shield HP is now:", player.shieldHp);
                if (this.game && typeof this.game.addSpecialCharge === 'function') {
                    this.game.addSpecialCharge(1);
                }
                break;
            case 'projectile':
                if (player) {
                    const current = Math.max(0, Math.min(10, Number(player.projectilePotionLevel) || 0));
                    if (current < 10) {
                        player.projectilePotionLevel = current + 1;
                    } else {
                        // At max level, converts to score.
                        const extra = 160;
                        const mult = (this.game && typeof this.game.getComboMultiplier === 'function') ? this.game.getComboMultiplier() : 1;
                        this.game.score += Math.round(extra * mult);
                    }
                    console.log("Projectile potion collected! Level:", player.projectilePotionLevel);
                }
                if (this.game && typeof this.game.addSpecialCharge === 'function') {
                    this.game.addSpecialCharge(1);
                }
                break;
            case 'mystic':
                if (player) {
                    // Increase shield level slightly on pickup
                    if (typeof player.addShieldHp === 'function') player.addShieldHp(1);
                    else player.shieldHp = (Number(player.shieldHp) || 0) + 1;

                    // Restore 1 HP
                    player.health = Math.min(player.maxHealth || 10, (Number(player.health) || 0) + 1);
                    if (Array.isArray(player.healthOverlays)) {
                        for (let i = 0; i < player.healthOverlays.length; i++) {
                            if (i < player.health) player.healthOverlays[i].alpha = 1;
                        }
                    }

                    // Add one green potion level
                    if (typeof player.setPowerLevel === 'function') {
                        player.setPowerLevel((player.powerLevel || 1) + 1);
                    } else {
                        player.powerLevel = Math.min(100, (player.powerLevel || 1) + 1);
                        if (typeof player.applyPowerLevel === 'function') player.applyPowerLevel();
                    }

                    // Every 3 Mystic Tonics: +4 max shield capacity
                    player.mysticSurgeTonicCount = (Number(player.mysticSurgeTonicCount) || 0) + 1;
                    while ((Number(player.mysticSurgeTonicCount) || 0) >= 3) {
                        player.mysticSurgeTonicCount -= 3;
                        player.bonusMaxShieldHp = (Number(player.bonusMaxShieldHp) || 0) + 4;
                    }
                }
                if (this.game && typeof this.game.addSpecialCharge === 'function') {
                    this.game.addSpecialCharge(1);
                }
                break;
            case 'life':
                if (this.game && typeof this.game.lives === 'number') {
                    const cap = this.game.maxLives || 3;
                    if (this.game.lives < cap) {
                        this.game.lives += 1;
                    }
                }
                if (this.game && typeof this.game.addSpecialCharge === 'function') {
                    this.game.addSpecialCharge(1);
                }
                break;
        }
    }

    playPotionSound() {
        // Define potential potion sounds
        const potionSounds = [
            this.game.assets.sounds.potion1,
            this.game.assets.sounds.potion2,
            this.game.assets.sounds.potion3,
            this.game.assets.sounds.potion4
        ].filter(Boolean);

        if (!potionSounds.length) return;
        // Check if any potion sound is currently playing
        const isSoundPlaying = potionSounds.some(sound =>
            sound && !sound.paused && sound.currentTime > 0 && sound.currentTime < sound.duration
        );
        // If no potion sound is playing, play a random one
        if (!isSoundPlaying) {
            const randomIndex = Math.floor(Math.random() * potionSounds.length);
            const sound = potionSounds[randomIndex];
            if (sound) {
                sound.currentTime = 0;
                sound.play().catch(() => {});
            }
        }
    }
}

// Add inputhandlers to AlchemyBlaster class
AlchemyBlaster.prototype.handleKeyDown = function(e) {
    // Boss Rush reward choice
    if (this.gameState === 'bossRushRewardChoice') {
        if (e.key === '1') {
            if (this.player) {
                const maxHp = this.player.maxHealth || 10;
                this.player.health = maxHp;
                if (Array.isArray(this.player.healthOverlays)) {
                    for (let i = 0; i < this.player.healthOverlays.length; i++) {
                        this.player.healthOverlays[i].alpha = 1;
                    }
                }
            }

            this._bossRushPendingRoundAdvance = false;
            this.round++;
            this.wave = 1;
            this.gameState = 'playing';
            this.showWaveDialog(`Boss Rush Round ${this.round} Start!`);
            return;
        }
        if (e.key === '2') {
            if (this.player) {
                const current = this.player.powerLevel || 1;
                const next = Math.min(100, current + 10);
                if (typeof this.player.setPowerLevel === 'function') {
                    this.player.setPowerLevel(next);
                } else {
                    this.player.powerLevel = next;
                    if (typeof this.player.applyPowerLevel === 'function') this.player.applyPowerLevel();
                }
            }

            this._bossRushPendingRoundAdvance = false;
            this.round++;
            this.wave = 1;
            this.gameState = 'playing';
            this.showWaveDialog(`Boss Rush Round ${this.round} Start!`);
            return;
        }
        return;
    }

    // Power choice screen: 1/2 to pick.
    if (this.gameState === 'powerChoice') {
        if (e.key === '1') {
            if (this.player) this.player.powerChoice = 'beam';
            this.gameState = 'playing';
            return;
        }
        if (e.key === '2') {
            if (this.player) this.player.powerChoice = 'spread10';
            this.gameState = 'playing';
            return;
        }
    }

    if (e.key === 'ArrowLeft' || e.key === 'a') this.keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd') this.keys.right = true;

    // Menu: mode selection shortcuts
    if (this.gameState === 'menu' && this.menuStage === 'mode') {
        if (e.key === '1') {
            this.runMode = 'zonePatrol';
            this.menuStage = 'character';
            return;
        }
        if (e.key === '2') {
            this.runMode = 'bossRush';
            this.menuStage = 'character';
            // Reset boss rush progression when entering character select.
            this.round = 1;
            this.wave = 1;
            this.bossRushBossIndex = 1;
            return;
        }
    }

    // Testing helpers
    // Q: instantly grant +10 green potions (power levels)
    if (e.key && e.key.toLowerCase && e.key.toLowerCase() === 'q') {
        if (this.player && (this.gameState === 'playing' || this.gameState === 'paused' || this.gameState === 'powerChoice')) {
            const current = this.player.powerLevel || 1;
            if (typeof this.player.setPowerLevel === 'function') {
                this.player.setPowerLevel(current + 10);
            } else {
                this.player.powerLevel = Math.min(100, current + 10);
                if (typeof this.player.applyPowerLevel === 'function') this.player.applyPowerLevel();
            }
        }
        return;
    }

    // P: instantly skip to next round
    if (e.key && e.key.toLowerCase && e.key.toLowerCase() === 'p') {
        if (this.gameState === 'playing') {
            // Clear current wave and force round advance
            if (this.spawnInterval) {
                clearInterval(this.spawnInterval);
                this.spawnInterval = null;
            }
            this.enemies = [];
            this.projectiles = [];
            this.enemyProjectiles = [];
            this.powerups = [];
            this.particles = [];
            this.isSpawningWave = false;
            this.waveStartTime = null;

            // Force end-of-round then advance
            this.wave = this.getWavesInRound();
            this.advanceWave();
        }
        return;
    }

    // Special attack (charge-based): X
    if (e.key && e.key.toLowerCase && e.key.toLowerCase() === 'x') {
        if (this.gameState === 'playing') {
            this.tryUseSpecialAttack();
        }
        return;
    }

    // Pause stays on Space (and middle click)
    if (e.key === ' ') this.togglePause();

    // Pause menu: quit run and grant currently owed items
    if (e.key === 'Escape' && this.gameState === 'paused') {
        if (typeof this.quitRun === 'function') {
            this.quitRun();
        }
        return;
    }
};

AlchemyBlaster.prototype.handleKeyUp = function(e) {
    if (e.key === 'ArrowLeft' || e.key === 'a') this.keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd') this.keys.right = false;
};

AlchemyBlaster.prototype.handleMouseMove = function(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = rect.width ? (this.width / rect.width) : 1;
    const scaleY = rect.height ? (this.height / rect.height) : 1;
    this.mousePosition.x = (e.clientX - rect.left) * scaleX;
    this.mousePosition.y = (e.clientY - rect.top) * scaleY;
};

AlchemyBlaster.prototype.handleMouseDown = function(e) {
    if (e.button === 0) { // Left click
        // In menu state, handle character selection
        if (this.gameState === 'menu') {
            const rect = this.canvas.getBoundingClientRect();
            const scaleX = rect.width ? (this.width / rect.width) : 1;
            const scaleY = rect.height ? (this.height / rect.height) : 1;
            const mouseX = (e.clientX - rect.left) * scaleX;
            const mouseY = (e.clientY - rect.top) * scaleY;

            // Mode selection hitboxes
            if (this.menuStage === 'mode') {
                const boxW = 440;
                const boxH = 140;
                const gap = 30;
                const x = (this.width - boxW) / 2;
                const y1 = 180;
                const y2 = y1 + boxH + gap;

                const inBox = (y) => mouseX >= x && mouseX <= x + boxW && mouseY >= y && mouseY <= y + boxH;
                if (inBox(y1)) {
                    this.runMode = 'zonePatrol';
                    this.menuStage = 'character';
                    return;
                }
                if (inBox(y2)) {
                    this.runMode = 'bossRush';
                    this.menuStage = 'character';
                    this.round = 1;
                    this.wave = 1;
                    this.bossRushBossIndex = 1;
                    return;
                }
            }

            // Character selection hitbox
            const charWidth = 200;
            const charHeight = 300;
            const spacing = 100;
            const startX = (this.width - (2 * charWidth + spacing)) / 2;
            const startY = 100;

            // Character selection is only active after mode selection.
            if (this.menuStage !== 'character') return;

            // Check if clicked on Dere
            if (mouseX >= startX && mouseX <= startX + charWidth &&
                mouseY >= startY && mouseY <= startY + charHeight) {
                this.selectedCharacter = 'dere';
                this.initializeSelectedCharacter();
                return;
            }
            
            // Check if clicked on Aliza
            if (mouseX >= startX + charWidth + spacing && mouseX <= startX + 2 * charWidth + spacing &&
                mouseY >= startY && mouseY <= startY + charHeight) {
                this.selectedCharacter = 'aliza';
                this.initializeSelectedCharacter();
                return;
            }
        }

        // Boss Rush reward choice click handling
        if (this.gameState === 'bossRushRewardChoice') {
            const rect = this.canvas.getBoundingClientRect();
            const scaleX = rect.width ? (this.width / rect.width) : 1;
            const scaleY = rect.height ? (this.height / rect.height) : 1;
            const mouseX = (e.clientX - rect.left) * scaleX;
            const mouseY = (e.clientY - rect.top) * scaleY;

            const boxW = 440;
            const boxH = 110;
            const gap = 26;
            const x = (this.width - boxW) / 2;
            const y1 = this.height / 2 - 70;
            const y2 = y1 + boxH + gap;

            const inBox = (y) => mouseX >= x && mouseX <= x + boxW && mouseY >= y && mouseY <= y + boxH;
            if (inBox(y1)) {
                // Fill HP
                if (this.player) {
                    const maxHp = this.player.maxHealth || 10;
                    this.player.health = maxHp;
                    if (Array.isArray(this.player.healthOverlays)) {
                        for (let i = 0; i < this.player.healthOverlays.length; i++) {
                            this.player.healthOverlays[i].alpha = 1;
                        }
                    }
                }
                this._bossRushPendingRoundAdvance = false;
                this.round++;
                this.wave = 1;
                this.gameState = 'playing';
                this.showWaveDialog(`Boss Rush Round ${this.round} Start!`);
                return;
            }
            if (inBox(y2)) {
                // +10 power
                if (this.player) {
                    const current = this.player.powerLevel || 1;
                    const next = Math.min(100, current + 10);
                    if (typeof this.player.setPowerLevel === 'function') {
                        this.player.setPowerLevel(next);
                    } else {
                        this.player.powerLevel = next;
                        if (typeof this.player.applyPowerLevel === 'function') this.player.applyPowerLevel();
                    }
                }
                this._bossRushPendingRoundAdvance = false;
                this.round++;
                this.wave = 1;
                this.gameState = 'playing';
                this.showWaveDialog(`Boss Rush Round ${this.round} Start!`);
                return;
            }
        }
        
        // If we're playing, handle shooting
        if (this.gameState === 'playing') {
            this.isShooting = true;
        }
    } else if (e.button === 2) { // Right click
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();

        if (this.gameState === 'playing' && this.player && typeof this.player.startChargeShot === 'function') {
            this.player.startChargeShot();
        }
    } else if (e.button === 1) { // Middle click
        e.preventDefault();
        this.togglePause();
    }
};

AlchemyBlaster.prototype.initializeSelectedCharacter = function() {
    // Ensure player exists first
    if (!this.player) {
        this.player = new Player(this);
    }

    // Configure character-specific properties
    if (this.selectedCharacter === 'aliza') {
        this.player.sprites = {
            left: 'alizaLeft',
            right: 'alizaRight'
        };
        this.player.projectileSprites = ['alizaShot1', 'alizaShot2', 'alizaShot3'];
        this.player.projectileSize = 2.75;
        this.player.projectileSpeed = 11.25;
        this.player.sounds = {
            hit: ['alizaHit1', 'alizaHit2'],
            victory: ['alizaVictory1', 'alizaVictory2'],
            gameOver: ['alizaGameOver1', 'alizaGameOver2']
        };
        this.player.ignoreVisualOverlays = true; // Flag to ignore HP overlays
        this.player.gameOverImage = 'alizagameover';
    } else {
        // Default Dere configuration 
        this.player.sprites = {
            left: 'playerLeft',
            right: 'playerRight'
        };
        this.player.gameOverImage = 'deregameover';
        this.player.projectileSprites = ['shot1', 'shot1a', 'shot1b'];
        this.player.projectileSize = 1.1;
        this.player.projectileSpeed = 15;
        this.player.sounds = {
            hit: ['hit1', 'hit2'],
            victory: ['victory', 'victory1', 'victory2'],
            gameOver: ['gameOver', 'gameOver1']
        };
        this.player.healthOverlays = [
            { sprite: 'playerHP3', alpha: 1 },
            { sprite: 'playerHP2', alpha: 1 },
            { sprite: 'playerHP1', alpha: 1 }
        ];
    }

    // Power system baseline depends on character
    this.player.baseProjectileSize = this.player.projectileSize;
    this.player.baseProjectileSpeed = this.player.projectileSpeed;
    if (typeof this.player.setPowerLevel === 'function') {
        this.player.setPowerLevel(1);
    }

    // Boss Rush mode: start bonuses
    if (this.runMode === 'bossRush') {
        this.maxLives = 2;
        this.lives = 2;
        if (typeof this.player.setPowerLevel === 'function') {
            this.player.setPowerLevel(10);
        } else {
            this.player.powerLevel = Math.min(100, 10);
            if (typeof this.player.applyPowerLevel === 'function') this.player.applyPowerLevel();
        }
        // Ensure the run starts at the beginning.
        this.round = 1;
        this.wave = 1;
        this.bossRushBossIndex = 1;
    } else {
        // Zone Patrol default
        this.maxLives = 3;
        this.lives = this.lives || 0;
    }

    // Reset advanced progression state for a fresh run
    this.player.powerChoice = null;
    this.specialCharge = 0;
    this.specialChargesStored = 0;

    this.player.shieldHp = 0;
    this.player.baseMaxShieldHp = 20;
    this.player.bonusMaxShieldHp = 0;
    this.player.mysticSurgeTonicCount = 0;

    this.player.projectilePotionLevel = 0;
    this.player.isChargingShot = false;
    this.player.chargeStartTime = 0;
    this.player.invulnerableUntil = 0;

    // Start the game
    this.gameState = 'playing';
    this.spawnWave();
};

AlchemyBlaster.prototype.togglePause = function() {
    if (this.gameState === 'playing') {
        this.gameState = 'paused';
        this.isPaused = true;
    } else if (this.gameState === 'paused') {
        this.gameState = 'playing';
        this.isPaused = false;
    }
};

AlchemyBlaster.prototype.quitRun = function() {
    // Only allow quitting a run that is currently active (paused or playing).
    if (!(this.gameState === 'playing' || this.gameState === 'paused')) return;

    // Stop spawning / input
    this.isShooting = false;
    this.isPaused = false;
    if (this.spawnInterval) {
        clearInterval(this.spawnInterval);
        this.spawnInterval = null;
    }
    this.isSpawningWave = false;
    this.waveStartTime = null;

    // Move into end screen state and award rewards exactly once.
    this.gameState = 'endScreen';
    const rewards = (typeof this.distributeRewards === 'function')
        ? this.distributeRewards({ scoreOverride: this.score, callCallback: true })
        : [];

    if (typeof this.showEndScreen === 'function') {
        this.showEndScreen({
            title: 'Run Quit',
            subtitle: 'Items granted from your current score.',
            rewardsOverride: rewards
        });
    }
};