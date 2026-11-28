/* ================================================================
   ПОДЗЕМЕЛЬЕ ТЕНЕЙ — карточный данжен-кроулер (Vanilla JS)
   ================================================================ */

const STORAGE_KEY = 'darkFantasyCrawlerRecord';

const AudioSynth = (() => {
    let ctx = null;
    function ensureCtx() {
        if (!ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            ctx = new AC();
        }
        return ctx;
    }
    function playTone(freq, type, duration, vol = 0.1, when = 0) {
        const c = ensureCtx();
        const t = c.currentTime + when;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(t);
        osc.stop(t + duration);
    }
    return {
        init: ensureCtx,
        playCard: () => { playTone(600, 'square', 0.08, 0.08); playTone(900, 'square', 0.08, 0.06, 0.05); },
        playHit: () => { playTone(150, 'sawtooth', 0.12, 0.12); playTone(100, 'square', 0.15, 0.08); },
        playCrit: () => { playTone(80, 'sawtooth', 0.25, 0.15); playTone(60, 'square', 0.3, 0.1, 0.1); },
        playBlock: () => { playTone(400, 'sine', 0.1, 0.08); playTone(600, 'sine', 0.1, 0.06, 0.05); },
        playHeal: () => { playTone(700, 'sine', 0.15, 0.1); playTone(900, 'sine', 0.15, 0.08, 0.1); },
        playPoison: () => { playTone(300, 'sawtooth', 0.1, 0.09); playTone(200, 'sawtooth', 0.15, 0.07, 0.1); },
        playDraw: () => { playTone(1000, 'sine', 0.06, 0.05); },
        playVictory: () => { const notes = [523, 659, 784, 1047]; notes.forEach((f, i) => playTone(f, 'square', 0.3, 0.1, i * 0.12)); },
        playGameOver: () => { playTone(200, 'sawtooth', 0.4, 0.15); playTone(150, 'sawtooth', 0.6, 0.15, 0.2); playTone(100, 'square', 0.8, 0.2, 0.4); },
        playFloorStart: () => { playTone(800, 'sine', 0.1, 0.08); playTone(1200, 'sine', 0.1, 0.06, 0.1); }
    };
})();

const MAX_FLOOR = 5;
const START_HP = 30;
const MAX_MANA = 3;
const HAND_SIZE = 5;

const BASE_DECK = [
    { id: 'strike', name: 'Удар мечом', cost: 1, type: 'attack', desc: 'Наносит 6–8 урона.', min: 6, max: 8 },
    { id: 'fireball', name: 'Огненный шар', cost: 2, type: 'attack', desc: 'Наносит 10–12 урона.', min: 10, max: 12 },
    { id: 'shield', name: 'Щит теней', cost: 1, type: 'block', desc: 'Даёт 5–7 блок.', min: 5, max: 7 },
    { id: 'vampire', name: 'Вампирическое прикосновение', cost: 2, type: 'attack', desc: 'Наносит 4–6 урона и лечит вас на то же значение.', min: 4, max: 6 },
    { id: 'poison', name: 'Проклятие яда', cost: 1, type: 'debuff', desc: 'Наносит 3 яда в ход в течение 3 ходов.', poison: 3, turns: 3 },
    { id: 'draw', name: 'Искажение реальности', cost: 0, type: 'utility', desc: 'Сбрасывает руку и берёт 3 новые карты.' }
];

const RARE_CARD = {
    id: 'void_rift',
    name: 'Разрыв Бездны',
    cost: 3,
    type: 'attack',
    desc: 'Наносит 15 урона.',
    min: 15,
    max: 15
};

const ENEMIES = [
    { name: 'Скелет-страж', hp: 25, dmg: 4, desc: 'Страж тёмных коридоров.', critChance: 0 },
    { name: 'Болотная ведьма', hp: 35, dmg: 6, desc: 'Ядовитая магия болот.', critChance: 0, poisonOnHit: 2 },
    { name: 'Огненный голем', hp: 50, dmg: 8, desc: 'Раскалённый камень и огонь.', critChance: 0, block: 3 },
    { name: 'Рыцарь Бездны', hp: 65, dmg: 10, desc: 'Призрачный воитель бездны.', critChance: 0.25 },
    { name: 'Архилич', hp: 120, dmg: 12, desc: 'Финальный босс подземелья.', critChance: 0.15, summon: true }
];

const state = {
    floor: 1,
    maxHp: START_HP,
    hp: START_HP,
    maxMana: MAX_MANA,
    mana: MAX_MANA,
    damageBonus: 0,
    block: 0,
    drawPile: [],
    discardPile: [],
    hand: [],
    enemy: null,
    log: [],
    gameOver: false,
    victory: false,
    waitingForReward: false,
    turn: 'player',
    poisonTurns: 0,
    poisonPerTurn: 0
};

const els = {
    screens: document.querySelectorAll('.screen'),
    screenStart: document.getElementById('screen-start'),
    screenGame: document.getElementById('screen-game'),
    screenReward: document.getElementById('screen-reward'),
    screenGameover: document.getElementById('screen-gameover'),
    screenVictory: document.getElementById('screen-victory'),
    btnStart: document.getElementById('btn-start'),
    btnEndTurn: document.getElementById('btn-end-turn'),
    btnRestart: document.getElementById('btn-restart'),
    btnPlayAgain: document.getElementById('btn-play-again'),
    floorText: document.getElementById('floor-text'),
    turnPhase: document.getElementById('turn-phase'),
    enemyName: document.getElementById('enemy-name'),
    enemyHpFill: document.getElementById('enemy-hp-fill'),
    enemyHpText: document.getElementById('enemy-hp-text'),
    enemyDesc: document.getElementById('enemy-desc'),
    playerHpFill: document.getElementById('player-hp-fill'),
    playerHpText: document.getElementById('player-hp-text'),
    playerManaFill: document.getElementById('player-mana-fill'),
    playerManaText: document.getElementById('player-mana-text'),
    playerBlock: document.getElementById('player-block'),
    combatLog: document.getElementById('combat-log'),
    hand: document.getElementById('hand'),
    deckNum: document.getElementById('deck-num'),
    discardNum: document.getElementById('discard-num'),
    startRecord: document.getElementById('start-record'),
    gameoverFloor: document.getElementById('gameover-floor'),
    gameoverRecord: document.getElementById('gameover-record'),
    victoryRecord: document.getElementById('victory-record'),
    rewardOptions: document.getElementById('reward-options')
};

function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}
function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}
function log(msg, className = '') {
    const div = document.createElement('div');
    div.className = 'log-entry ' + className;
    div.textContent = msg;
    els.combatLog.appendChild(div);
    els.combatLog.scrollTop = els.combatLog.scrollHeight;
}
function clearLog() {
    els.combatLog.innerHTML = '';
}
function showScreen(id) {
    els.screens.forEach(s => s.classList.remove('active'));
    els.screens.forEach(s => s.classList.add('hidden'));
    const target = document.getElementById(id);
    target.classList.remove('hidden');
    target.classList.add('active');
}

function initDeck() {
    state.drawPile = BASE_DECK.map(c => ({ ...c }));
    shuffle(state.drawPile);
    state.discardPile = [];
    state.hand = [];
}
function drawCard() {
    if (state.hand.length >= HAND_SIZE) return null;
    if (state.drawPile.length === 0) {
        if (state.discardPile.length === 0) return null;
        state.drawPile = shuffle([...state.discardPile]);
        state.discardPile = [];
        log('Колода перетасована.');
    }
    const card = state.drawPile.pop();
    state.hand.push(card);
    AudioSynth.playDraw();
    return card;
}
function fillHand() {
    while (state.hand.length < HAND_SIZE) {
        drawCard();
    }
}
function renderHand() {
    els.hand.innerHTML = '';
    state.hand.forEach((card, index) => {
        const el = document.createElement('div');
        el.className = 'card' + (state.mana < card.cost ? ' disabled' : '');
        el.dataset.index = index;
        el.innerHTML = '<div class="cost">' + card.cost + '</div><div class="card-name">' + card.name + '</div><div class="card-desc">' + card.desc + '</div>';
        el.addEventListener('click', () => playCard(index));
        els.hand.appendChild(el);
    });
}
function renderStats() {
    const enemyHpPct = Math.max(0, (state.enemy.hp / state.enemy.maxHp) * 100);
    els.enemyHpFill.style.width = enemyHpPct + '%';
    els.enemyHpText.textContent = state.enemy.hp + '/' + state.enemy.maxHp;
    const hpPct = Math.max(0, (state.hp / state.maxHp) * 100);
    els.playerHpFill.style.width = hpPct + '%';
    els.playerHpFill.classList.toggle('critical', hpPct < 30);
    els.playerHpText.textContent = state.hp + '/' + state.maxHp;
    const manaPct = (state.mana / state.maxMana) * 100;
    els.playerManaFill.style.width = manaPct + '%';
    els.playerManaText.textContent = state.mana + '/' + state.maxMana;
    els.playerBlock.textContent = state.block;
    els.playerBlock.style.color = state.block > 0 ? '#d4af37' : '#888';
    els.deckNum.textContent = state.drawPile.length;
    els.discardNum.textContent = state.discardPile.length;
    els.floorText.textContent = state.floor;
    els.turnPhase.textContent = state.turn === 'player' ? 'Ход игрока' : 'Ход врага';
    els.turnPhase.style.color = state.turn === 'player' ? '#d4af37' : '#b0b0c8';
}
function spawnEnemy() {
    const data = ENEMIES[state.floor - 1];
    state.enemy = {
        name: data.name,
        hp: data.hp,
        maxHp: data.hp,
        dmg: data.dmg,
        desc: data.desc,
        critChance: data.critChance || 0,
        poisonOnHit: data.poisonOnHit || 0,
        block: data.block || 0,
        summon: !!data.summon
    };
    els.enemyName.textContent = state.enemy.name;
    els.enemyDesc.textContent = state.enemy.desc;
    renderStats();
    log('Вход на этаж ' + state.floor + ': ' + state.enemy.name + '. ' + state.enemy.desc);
    AudioSynth.playFloorStart();
}
function startFloor() {
    state.turn = 'player';
    state.mana = state.maxMana;
    state.block = 0;
    fillHand();
    renderStats();
    renderHand();
    // Кнопка «Завершить ход» всегда разблокирована в начале этажа/хода игрока,
    // чтобы не зависала после победы на прошлом этаже.
    els.btnEndTurn.disabled = false;
    els.btnEndTurn.textContent = 'Завершить ход';
    tryAutoEndTurn();
}

function playCard(index) {
    if (state.turn !== 'player' || state.waitingForReward) return;
    const card = state.hand[index];
    if (!card || state.mana < card.cost) return;
    state.mana -= card.cost;
    const played = state.hand.splice(index, 1)[0];
    state.discardPile.push(played);
    AudioSynth.playCard();
    applyCardEffect(card);
    renderStats();
    renderHand();
    if (state.enemy.hp <= 0) {
        enemyDefeated();
        return;
    }
    tryAutoEndTurn();
}
function applyCardEffect(card) {
    const dmgBonus = state.damageBonus;
    switch (card.id) {
        case 'strike': {
            const dmg = randInt(card.min, card.max) + dmgBonus;
            dealDamageToEnemy(dmg, false);
            break;
        }
        case 'fireball': {
            const dmg = randInt(card.min, card.max) + dmgBonus;
            dealDamageToEnemy(dmg, false);
            createFireball();
            break;
        }
        case 'shield': {
            const block = randInt(card.min, card.max);
            state.block += block;
            log('Получено блока: ' + block);
            AudioSynth.playBlock();
            break;
        }
        case 'vampire': {
            const dmg = randInt(card.min, card.max) + dmgBonus;
            dealDamageToEnemy(dmg, false);
            if (state.enemy.hp > 0) {
                const heal = dmg;
                state.hp = Math.min(state.maxHp, state.hp + heal);
                log('Лечение вампиризма: +' + heal + ' HP', 'heal');
                AudioSynth.playHeal();
            }
            break;
        }
        case 'poison': {
            state.poisonPerTurn = card.poison;
            state.poisonTurns = card.turns;
            log('Наложено проклятие яда: ' + card.poison + ' урона/ход на ' + card.turns + ' хода.', 'poison');
            AudioSynth.playPoison();
            break;
        }
        case 'draw': {
            const discarded = [...state.hand];
            state.discardPile.push(...discarded);
            state.hand = [];
            for (let i = 0; i < 3; i++) drawCard();
            log('Искажение реальности: перебор карт.');
            AudioSynth.playCard();
            break;
        }
        case 'void_rift': {
            const dmg = card.min + dmgBonus;
            dealDamageToEnemy(dmg, true);
            break;
        }
    }
}
function dealDamageToEnemy(dmg, isCrit = false) {
    state.enemy.hp = Math.max(0, state.enemy.hp - dmg);
    const cls = isCrit ? 'crit' : '';
    log('Вы наносите ' + dmg + ' урона ' + state.enemy.name + (isCrit ? ' (КРИТ!)' : ''), cls);
    if (isCrit) {
        AudioSynth.playCrit();
        screenShake();
        showCritPopup(dmg);
    } else {
        AudioSynth.playHit();
        showDamagePopup(dmg);
    }
    renderStats();
}
function createFireball() {
    const fb = document.createElement('div');
    fb.className = 'fireball-effect';
    fb.style.left = '45%';
    fb.style.top = '45%';
    document.body.appendChild(fb);
    setTimeout(() => fb.remove(), 650);
}
function showDamagePopup(dmg) {
    const p = document.createElement('div');
    p.className = 'damage-popup';
    p.textContent = '-' + dmg;
    p.style.left = '50%';
    p.style.top = '30%';
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 850);
}
function showCritPopup(dmg) {
    const p = document.createElement('div');
    p.className = 'damage-popup crit-popup';
    p.textContent = '-КРИТ ' + dmg;
    p.style.left = '50%';
    p.style.top = '25%';
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 900);
}
function screenShake() {
    document.body.classList.add('screen-shake');
    setTimeout(() => document.body.classList.remove('screen-shake'), 450);
}
function tryAutoEndTurn() {
    if (state.turn !== 'player' || state.waitingForReward) return;
    // Автозавершение хода: нет карт в руке или ни одна не оплачивается текущей манией.
    if (state.hand.length === 0 || state.hand.every((card) => state.mana < card.cost)) {
        setTimeout(endPlayerTurn, 800);
    }
}

function endPlayerTurn() {
    if (state.turn !== 'player') return;
    state.turn = 'enemy';
    while (state.hand.length > 0) {
        state.discardPile.push(state.hand.pop());
    }
    state.block = 0;
    renderStats();
    renderHand();
    els.btnEndTurn.disabled = true;
    els.btnEndTurn.textContent = 'Ход врага...';
    setTimeout(enemyTurn, 1000);
}

function enemyTurn() {
    if (state.enemy && state.enemy.hp <= 0) {
        enemyDefeated();
        return;
    }
    const e = state.enemy;
    let dmg = e.dmg;
    let isCrit = false;
    if (Math.random() < e.critChance) {
        dmg = Math.floor(dmg * 1.5);
        isCrit = true;
    }
    let actualDmg = dmg - state.block;
    const blocked = dmg - actualDmg;
    if (blocked > 0) {
        log(state.enemy.name + ' наносит ' + dmg + ' урона, но ' + blocked + ' поглощено блоком.');
        AudioSynth.playBlock();
    } else {
        log(state.enemy.name + ' наносит ' + dmg + ' урона.', isCrit ? 'crit' : '');
        if (isCrit) {
            AudioSynth.playCrit();
            screenShake();
        } else {
            AudioSynth.playHit();
        }
    }
    state.hp = Math.max(0, state.hp - Math.max(0, actualDmg));
    state.block = 0;
    if (state.poisonTurns > 0) {
        const pDmg = state.poisonPerTurn;
        state.enemy.hp = Math.max(0, state.enemy.hp - pDmg);
        state.poisonTurns--;
        log('Яд наносит ' + pDmg + ' урона ' + state.enemy.name + '. Осталось ходов: ' + state.poisonTurns, 'poison');
        AudioSynth.playPoison();
        if (state.enemy.hp <= 0) {
            renderStats();
            enemyDefeated();
            return;
        }
    }
    renderStats();
    if (state.hp <= 0) {
        gameOver();
        return;
    }
    setTimeout(() => {
        state.turn = 'player';
        state.mana = state.maxMana;
        state.block = 0;
        fillHand();
        renderStats();
        renderHand();
        els.btnEndTurn.disabled = false;
        els.btnEndTurn.textContent = 'Завершить ход';
    }, 800);
}
function enemyDefeated() {
    state.turn = 'player';
    els.btnEndTurn.disabled = true;
    log(state.enemy.name + ' повержен!');
    AudioSynth.playHit();
    if (state.floor >= MAX_FLOOR) {
        state.victory = true;
        showVictory();
    } else {
        state.waitingForReward = true;
        showRewardScreen();
    }
}
function showRewardScreen() {
    showScreen('screen-reward');
    els.rewardOptions.innerHTML = '';
    const rewards = generateRewards();
    rewards.forEach((reward) => {
        const el = document.createElement('div');
        el.className = 'reward-option';
        el.innerHTML = '<h3>' + reward.title + '</h3><p>' + reward.desc + '</p>';
        el.onclick = () => applyReward(reward);
        els.rewardOptions.appendChild(el);
    });
}
function generateRewards() {
    const rewards = [];
    rewards.push({ type: 'card', title: 'Новая редкая карта', desc: 'Добавить «' + RARE_CARD.name + '» в колоду.' });
    rewards.push({ type: 'hp', title: '+20 к макс. HP', desc: 'Увеличить максимальное здоровье и исцелиться.' });
    rewards.push({ type: 'dmg', title: '+2 к урону', desc: 'Постоянно усилить все атакующие карты.' });
    return shuffle(rewards);
}
function applyReward(reward) {
    if (reward.type === 'card') {
        state.drawPile.push({ ...RARE_CARD });
        state.discardPile.push({ ...RARE_CARD });
        log('Добавлена редкая карта: ' + RARE_CARD.name);
        AudioSynth.playCard();
    } else if (reward.type === 'hp') {
        state.maxHp += 20;
        state.hp += 20;
        log('Максимальное HP увеличено на 20.', 'heal');
        AudioSynth.playHeal();
    } else if (reward.type === 'dmg') {
        state.damageBonus += 2;
        log('Базовый урон увеличен на +2.');
    }
    state.waitingForReward = false;
    state.floor++;
    // Очистка состояния прошлого боя перед новым этажом
    clearLog();
    state.block = 0;
    state.poisonTurns = 0;
    state.poisonPerTurn = 0;
    spawnEnemy(); // новый враг этажа; старые статы прошлого врага заменяются
    startFloor();
    showScreen('screen-game');
}
function showVictory() {
    state.victory = true;
    const record = localStorage.getItem(STORAGE_KEY);
    const currentRecord = record ? parseInt(record, 10) : 0;
    if (state.floor > currentRecord) {
        localStorage.setItem(STORAGE_KEY, state.floor);
    }
    els.victoryRecord.textContent = state.floor;
    AudioSynth.playVictory();
    showScreen('screen-victory');
}
function gameOver() {
    state.gameOver = true;
    const record = localStorage.getItem(STORAGE_KEY);
    const currentRecord = record ? parseInt(record, 10) : 0;
    if (state.floor > currentRecord) {
        localStorage.setItem(STORAGE_KEY, state.floor);
    }
    els.gameoverFloor.textContent = state.floor;
    els.gameoverRecord.textContent = Math.max(currentRecord, state.floor);
    AudioSynth.playGameOver();
    showScreen('screen-gameover');
}
function startGame() {
    state.floor = 1;
    state.maxHp = START_HP;
    state.hp = START_HP;
    state.maxMana = MAX_MANA;
    state.mana = MAX_MANA;
    state.damageBonus = 0;
    state.block = 0;
    state.poisonTurns = 0;
    state.poisonPerTurn = 0;
    state.gameOver = false;
    state.victory = false;
    state.waitingForReward = false;
    state.log = [];
    initDeck();
    clearLog();
    const record = localStorage.getItem(STORAGE_KEY);
    els.startRecord.textContent = record ? record : 0;
    spawnEnemy();
    startFloor();
    showScreen('screen-game');
    AudioSynth.init();
}

els.btnStart.addEventListener('click', () => { AudioSynth.init(); startGame(); });
els.btnEndTurn.addEventListener('click', endPlayerTurn);
els.btnRestart.addEventListener('click', startGame);
els.btnPlayAgain.addEventListener('click', startGame);
document.addEventListener('DOMContentLoaded', () => {
    const record = localStorage.getItem(STORAGE_KEY);
    els.startRecord.textContent = record ? record : 0;
});