import type { Game, GameEvent } from '../game/game';
import { MILESTONES } from '../game/game';
import { ABILITY_INFO, forkQuestion, TRAITS, TRAIT_BY_ID, wayPast, type AbilityId, type Archetype, type Offer } from '../game/traits';
import { ARCHETYPE_INFO, ERAS, FORMS, FORM_BY_ID, FORM_GIFTS, MAX_PLAYABLE_ERA, formFor, type FormDef } from '../game/eras';
import { buildPlayerLook, type Player } from '../game/player';
import { SPECIES, SPECIES_BY_ID, type SpeciesDef } from '../sim/species';
import { zoneInfo, ZONES, type ZoneId } from '../sim/environment';
import { HeroCell } from './heroCell';
import { PreviewCanvas, previewScale, staticPreview } from './preview';
import { fmtAgo } from '../game/descent';
import { FOSSIL_HINT, livesAgo, readable, type Fossil } from '../game/fossils';
import { prepareFossil } from '../render/fossilStone';
import { behaviour, characteristics, cladeOf, habitat, relations, specimenNo } from '../game/codex';
import type { Audio } from '../engine/audio';
import type { Input } from '../engine/input';
import type { RunSnapshot } from '../game/save';
import { icon } from './icons';
import { buzz } from '../engine/haptics';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const h = (tag: string, cls = '', html = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

let carving: Promise<void> = Promise.resolve();
/** The stone a past life was found in, as a picture. */
function stonePicture(f: Fossil, size: number, wet = f.era < 6): HTMLCanvasElement {
  const c = document.createElement('canvas'), dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.className = 'fs-stone'; c.width = c.height = size * dpr;
  c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Fossil of a ${FORM_BY_ID[f.form].name}`);
  c.style.width = c.style.height = size + 'px';
  // carving takes a few frames: until then there is an empty place for it
  carving = carving.then(() => new Promise((done) => {
    const step = () => {
      const s = prepareFossil(f, wet);
      if (!s) { requestAnimationFrame(step); return; }
      c.getContext('2d')!.drawImage(s.open, 0, 0, c.width, c.height);
      done();
    };
    step();
  }));
  return c;
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const CATEGORY_LABEL: Record<string, string> = { harmless: 'Harmless', prey: 'Prey', competitor: 'Competitor', predator: 'Predator', rare: 'Rare' };
const ARCH_ORDER: Archetype[] = ['predator', 'defender', 'opportunist', 'phototroph'];
const ARCH_SHORT: Record<Archetype, string> = { predator: 'Predator', defender: 'Defender', opportunist: 'Forager', phototroph: 'Phototroph' };
/** micrometres per world unit at each era (bodies are measured in world units) */
// Era IX survivors are rat- to badger-sized; Era X mammals grow back to the size of tapirs and rhinoceroses
const UM_PER_UNIT = [0.25, 0.6, 3, 40, 400, 1500, 2500, 4500, 300, 900];

function fmtLength(um: number) {
  if (um < 1000) return `${um} µm`;
  if (um < 10000) return `${um / 1000} mm`;
  if (um < 1e6) return `${um / 10000} cm`;
  return `${um / 1e6} m`;
}

/** Look of the player's lineage at the end of each era of this life. */
function lineageLooks(p: Player) {
  const traits: Record<string, number> = {};
  return p.history.map((h) => {
    for (const id of h.traits) traits[id] = (traits[id] || 0) + 1;
    const form = FORM_BY_ID[h.formId] || formFor(1, 'opportunist');
    return { h, form, look: buildPlayerLook({ ...traits }, h.era, form) };
  });
}

export interface UiCallbacks {
  onStart: () => void;
  onContinue: () => void;
  savedRun: () => RunSnapshot | null;
  onRestart: () => void;
  /** a finished lineage chooses to look back */
  onLookBack: () => void;
  onQuitToTitle: () => void;
  onSaveAndExit: () => void;
}

export class UI {
  private hud = $('hud');
  private screens = $('screens');
  private energyFill = $('energy-fill');
  private hpFill = $('hp-fill');
  private growthFill = $('growth-fill');
  private breathBar = $('breath-bar');
  private onLand = false;
  private breathFill = $('breath-fill');
  private growthLabel = $('growth-label');
  private dnaCount = $('dna-count');
  private dnaBtn = $('dna-btn');
  private formName = $('form-name');
  private eraChip = $('era-chip');
  private pips = $('mut-pips');
  private pipKey = '';
  private leapShown = false;
  private dnaReady = document.querySelector('#dna-btn .dna-ready') as HTMLElement;
  private abilityWrap = $('ability-btns');
  private burstBtn = $('burst-btn');
  private hintEl = $('hint');
  private toasts = $('toasts');
  private zoneLabel = $('zone-label');
  private abilityBtns = new Map<AbilityId, HTMLButtonElement>();
  private abilityKey = '';
  private previews: (PreviewCanvas | HeroCell)[] = [];
  private toastPreviews: PreviewCanvas[] = [];
  private scaleEl = $('scalebar');
  private eraCard = $('era-card');
  private scaleKey = '';
  private fall = $('descent');
  private fallKey = '';
  private hintTimer = 0;
  private hintQueue: string[] = [];
  private last = { e: -1, hp: -1, g: -1, dna: -1, form: '', era: -1, evolve: false, zone: '' };
  current: string | null = null;

  constructor(private game: Game, private audio: Audio, private input: Input, private cb: UiCallbacks) {
    // static HUD icons (GITCRAFT VectorCraft set)
    document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon!); });
    this.burstBtn.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.input.pressBurst(); this.pressFx(this.burstBtn); }, { passive: false });
    this.burstBtn.addEventListener('mousedown', (e) => { e.stopPropagation(); this.input.pressBurst(); this.pressFx(this.burstBtn); });
    const openEvolve = (e: Event) => {
      e.preventDefault(); e.stopPropagation();
      if (this.game.state !== 'playing') return;
      this.tapHelix();
    };
    this.dnaBtn.addEventListener('touchstart', openEvolve, { passive: false });
    this.dnaBtn.addEventListener('mousedown', openEvolve);
    const pause = (e: Event) => { e.preventDefault(); e.stopPropagation(); this.togglePause(); };
    $('pause-btn').addEventListener('touchstart', pause, { passive: false });
    $('pause-btn').addEventListener('mousedown', pause);
    this.input.onPause = () => { if (this.game.state === 'descent') this.game.skipDescent(); else this.togglePause(); };
    // a tap anywhere hurries the fall home (not in its first moments: thumbs are still fighting for the last life)
    this.fall.addEventListener('click', () => { if (this.game.state === 'descent' && this.fallAge > 0.5) this.game.skipDescent(); });
    this.input.onEvolveKey = () => { if (this.game.state === 'playing') this.tapHelix(); };
  }

  /** The helix does the largest thing it can: leap, evolve, or look back over a finished lineage. */
  private tapHelix() {
    const g = this.game;
    if (g.leapAvailable) g.openLeap();
    else if (g.summitAvailable && !g.evolveAvailable) g.openSummit();
    else if (g.offers.length) g.openEvolve();
  }

  private pressFx(el: HTMLElement) {
    el.classList.remove('pressed');
    void el.offsetWidth;
    el.classList.add('pressed');
  }

  togglePause() {
    if (this.game.state === 'playing') { this.game.pause(); this.showPause(); }
    else if (this.game.state === 'paused') { this.game.resume(); this.closeScreen(); }
  }

  // ───────────────────────── HUD ─────────────────────────
  showHud(on: boolean) { this.hud.hidden = !on; }

  /** Micrograph-style scale bar: a round length that spans ~70px at the current zoom. */
  setScale(pxPerUnit: number, era: number) {
    const umPerPx = (UM_PER_UNIT[era - 1] ?? 1) / Math.max(0.0001, pxPerUnit);
    const raw = 70 * umPerPx;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const nice = [1, 2, 5, 10].map((k) => k * mag).reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a));
    const px = Math.round(nice / umPerPx);
    const key = `${px}|${nice}`;
    if (key === this.scaleKey) return;
    this.scaleKey = key;
    (this.scaleEl.firstElementChild as HTMLElement).style.width = px + 'px';
    this.scaleEl.lastElementChild!.textContent = fmtLength(+nice.toPrecision(3));
  }

  private showEraCard(era: number) {
    const e = ERAS[era - 1];
    if (!e) return;
    this.eraCard.innerHTML = `<div class="ec-k">Era ${e.numeral}</div><div class="ec-t">${e.name}</div><div class="ec-s">${e.subtitle}</div>`;
    this.eraCard.classList.remove('show'); void this.eraCard.offsetWidth; this.eraCard.classList.add('show');
  }

  updateHud(dt: number) {
    if (this.game.state === 'descent') { this.followDescent(dt); return; }
    if (this.game.state === 'playing' && !this.fall.hidden) this.fall.hidden = true;
    const g = this.game, p = g.player, L = this.last;
    const e = Math.round((p.energy / p.maxEnergy) * 200) / 2;
    if (e !== L.e) { L.e = e; this.energyFill.style.transform = `scaleX(${e / 100})`; this.energyFill.parentElement!.classList.toggle('low', e < 22); }
    const hp = Math.round((p.hp / p.maxHp) * 200) / 2;
    if (hp !== L.hp) { L.hp = hp; this.hpFill.style.transform = `scaleX(${Math.max(0, hp) / 100})`; this.hpFill.parentElement!.classList.toggle('low', hp < 30); }
    const showBreath = g.env.land;
    if (p.onLand !== this.onLand) { this.onLand = p.onLand; this.hud.classList.toggle('on-land', p.onLand); }
    if (this.breathBar.hidden === showBreath) { this.breathBar.hidden = !showBreath; this.hud.classList.toggle('has-breath', showBreath); }
    if (showBreath) {
      this.breathFill.style.transform = `scaleX(${Math.max(0, p.breath)})`;
      this.breathBar.classList.toggle('low', p.breath < 0.35);
    }
    const gf = Math.round(p.growthFrac * 200) / 2;
    if (gf !== L.g || p.eraIndex !== L.era) {
      L.g = gf;
      this.growthFill.style.transform = `scaleX(${gf / 100})`;
      const next = ERAS[p.eraIndex];
      if (p.eraIndex < MAX_PLAYABLE_ERA && next) {
        const need = p.era.mutationsToLeap - p.mutationCount;
        this.growthLabel.textContent = gf >= 100 ? (need > 0 ? `Fully grown · ${need} more mutation${need > 1 ? 's' : ''} to leap` : `Ready for Era ${next.numeral}`) : `Grow ${Math.floor(gf)}% → Era ${next.numeral} · ${next.name}`;
        this.growthFill.parentElement!.classList.toggle('full', gf >= 100);
      } else {
        this.growthLabel.textContent = gf >= 100 ? 'Fully grown · look back whenever you are ready' : `Grow ${Math.floor(gf)}% → full size`;
      }
    }
    // mutations toward the next leap, as pips beside the growth bar
    const needM = p.eraIndex < MAX_PLAYABLE_ERA ? p.era.mutationsToLeap : 0;
    const haveM = Math.min(needM, p.mutationCount);
    const pk = `${needM}|${haveM}`;
    if (pk !== this.pipKey) {
      this.pipKey = pk;
      // a handful of pips reads at a glance; longer requirements become a count
      this.pips.innerHTML = needM <= 5
        ? Array.from({ length: needM }, (_, i) => `<i class="${i < haveM ? 'on' : ''}"></i>`).join('')
        : `<i class="${haveM >= needM ? 'on' : ''}"></i><b class="${haveM >= needM ? 'on' : ''}">${haveM}/${needM}</b>`;
      this.pips.title = `${haveM}/${needM} mutations for the next leap`;
    }
    if (p.dna !== L.dna) {
      const gained = L.dna >= 0 && p.dna > L.dna;
      L.dna = p.dna; this.dnaCount.textContent = String(p.dna);
      if (gained) { this.dnaBtn.classList.remove('gain'); void this.dnaBtn.offsetWidth; this.dnaBtn.classList.add('gain'); }
    }
    const leap = g.leapAvailable;
    const home = g.summitAvailable && !g.evolveAvailable;
    const evolve = g.evolveAvailable || leap || home;
    const ready = leap ? 'Leap' : home ? 'Look back' : 'Evolve';
    if (evolve !== L.evolve || leap !== this.leapShown || this.dnaReady.textContent !== ready) {
      L.evolve = evolve; this.leapShown = leap;
      this.dnaBtn.classList.toggle('ready', evolve);
      this.dnaBtn.classList.toggle('leap', leap);
      this.dnaReady.textContent = ready;
    }
    if (p.form.name !== L.form || p.eraIndex !== L.era) {
      L.form = p.form.name; L.era = p.eraIndex;
      this.formName.textContent = p.form.name;
      this.eraChip.textContent = `Era ${p.era.numeral} · ${p.era.name}`;
    }
    const zn = zoneInfo(g.currentZone, p.eraIndex).name;
    if (zn !== L.zone) { L.zone = zn; this.zoneLabel.textContent = zn; this.zoneLabel.classList.remove('flash'); void this.zoneLabel.offsetWidth; this.zoneLabel.classList.add('flash'); }

    // abilities
    const key = p.stats.abilities.join(',');
    if (key !== this.abilityKey) { this.abilityKey = key; this.buildAbilities(p.stats.abilities); }
    for (const [id, btn] of this.abilityBtns) {
      const cd = Math.max(0, p.cooldowns[id]);
      const info = ABILITY_INFO[id];
      const frac = cd > 0 ? cd / info.cooldown : 0;
      btn.style.setProperty('--cd', String(frac));
      btn.classList.toggle('cooling', cd > 0);
    }
    this.burstBtn.style.setProperty('--cd', String(Math.max(0, p.burstCd / 0.85)));

    // hints
    if (this.game.fossil?.k && this.hintEl.textContent === FOSSIL_HINT) this.hintTimer = Math.min(this.hintTimer, 0.01); // done as asked: out of the way
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) { this.hintEl.classList.remove('show'); }
    } else if (this.hintQueue.length) {
      this.hintEl.textContent = this.hintQueue.shift()!;
      this.hintEl.classList.add('show');
      this.hintTimer = 4.8;
    }
  }

  private buildAbilities(ids: AbilityId[]) {
    this.abilityWrap.innerHTML = '';
    this.abilityBtns.clear();
    this.input.slots = ids.slice();
    ids.forEach((id, i) => {
      const info = ABILITY_INFO[id];
      const b = h('button', `act ability a-${id}`, `<span class="ic">${icon(id) || info.icon}</span><span class="lb">${info.name}</span>`) as HTMLButtonElement;
      // arrange in two arcs around the Burst button (centre 42px from the corner)
      // (inner arc holds three; the outer arc spreads however many are left, up to five)
      // (inner arc three, middle arc up to five, a third arc for anything beyond eight)
      const ring = i < 3 ? 0 : i < 8 ? 1 : 2;
      const R = [96, 160, 222][ring];
      const outer = Math.max(1, Math.min(5, ids.length - 3));
      const deg = ring === 0 ? [8, 50, 92][i] : ring === 2 ? 40 + (i - 8) * 22 : outer <= 3 ? [16, 42, 68][i - 3] : 4 + (i - 3) * (88 / (outer - 1));
      const a = (deg * Math.PI) / 180;
      b.style.right = `${42 + Math.cos(a) * R - 29}px`;
      b.style.bottom = `${42 + Math.sin(a) * R - 29}px`;
      const fire = (e: Event) => { e.preventDefault(); e.stopPropagation(); this.input.pressAbility(id); this.pressFx(b); };
      b.addEventListener('touchstart', fire, { passive: false });
      b.addEventListener('mousedown', fire);
      this.abilityWrap.appendChild(b);
      this.abilityBtns.set(id, b);
    });
  }

  hint(text: string) {
    if (this.hintQueue.includes(text) || this.hintEl.textContent === text && this.hintTimer > 0) return;
    this.hintQueue.push(text);
    if (this.hintQueue.length > 3) this.hintQueue.shift();
  }

  /** A new species: a specimen card with the living organism inside. */
  private specimenToast(sp: SpeciesDef, dna: number) {
    const t = h('div', 'toast specimen');
    t.innerHTML = `<div class="sp-art"></div><div class="sp-txt"><div class="t-k">New species${dna ? ` · <b>+${dna} DNA</b>` : ''}</div><div class="t-t">${sp.name}</div><div class="t-l">${sp.latin} · No. ${specimenNo(sp)}</div></div>`;
    const pc = new PreviewCanvas(sp.look, 'sp-canvas', previewScale(sp.look) * 0.85);
    t.querySelector('.sp-art')!.appendChild(pc.canvas);
    this.toastPreviews.push(pc);
    this.toasts.appendChild(t);
    while (this.toasts.children.length > 2) this.toasts.firstElementChild?.remove();
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => { t.remove(); this.toastPreviews = this.toastPreviews.filter((x) => x !== pc); }, 3800);
  }

  toast(title: string, sub: string, kind: string, dna: number) {
    const compact = kind === 'species';
    const t = h('div', `toast ${kind} ${compact ? 'compact' : ''}`);
    const label = kind === 'species' ? 'New species' : kind === 'zone' ? 'Region discovered' : kind === 'milestone' ? 'Milestone' : 'Discovery';
    t.innerHTML = compact
      ? `<span class="t-k">${label}</span><span class="t-t">${title}</span>${dna ? `<b class="t-d">+${dna}</b>` : ''}`
      : `<div class="t-k">${label}${dna ? ` · <b>+${dna} DNA</b>` : ''}</div><div class="t-t">${title}</div><div class="t-s">${sub}</div>`;
    this.toasts.appendChild(t);
    while (this.toasts.children.length > 2) this.toasts.firstElementChild?.remove();
    const life = compact ? 2400 : 3600;
    setTimeout(() => t.classList.add('out'), life);
    setTimeout(() => t.remove(), life + 600);
  }

  /** One of your own past lives, read off the stone. It stays longer than other notices: there is something to take in. */
  private fossilToast(f: Fossil, ago: string, dna: number, wet: boolean) {
    const t = h('div', 'toast fossil');
    t.append(stonePicture(f, 92, wet), h('div', 'fs-txt', `<div class="t-k">${ago} · <b>+${dna} DNA</b></div><div class="t-t">${FORM_BY_ID[f.form].name}</div><div class="t-s">${f.fate}</div>`));
    this.toasts.innerHTML = '';
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), 7000);
    setTimeout(() => t.remove(), 7600);
  }

  handleEvent(e: GameEvent) {
    if (e.type === 'hint') this.hint(e.text);
    else if (e.type === 'fossil') this.fossilToast(e.fossil, e.ago, e.dna, !this.game.env.isLand(e.x, e.y));
    else if (e.type === 'discover') {
      const sp = e.speciesId ? SPECIES_BY_ID[e.speciesId] : undefined;
      if (sp) this.specimenToast(sp, e.dna); else this.toast(e.title, e.sub, e.kind, e.dna);
    }
    else if (e.type === 'leap') this.showEraCard(e.era);
    else if (e.type === 'grow') { const g = this.growthFill.parentElement!; g.classList.remove('stage'); void g.offsetWidth; g.classList.add('stage'); }
  }

  // ───────────────────────── screens ─────────────────────────
  private open(name: string, el: HTMLElement) {
    this.screens.innerHTML = '';
    this.current = name;
    el.classList.add('screen', `s-${name}`);
    this.screens.appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));
  }
  closeScreen() {
    this.previews = [];
    this.screens.innerHTML = '';
    this.current = null;
  }

  /** animate menu previews */
  tick(t: number) {
    for (const p of this.previews) p.draw(t);
    for (const p of this.toastPreviews) p.draw(t, 0.4);
  }

  /** This life's evolutionary path: one node per era with the mutations chosen in it. */
  private lineageRibbon(p: Player): HTMLElement {
    const wrap = h('div', 'ribbon');
    const steps = lineageLooks(p);
    steps.forEach(({ h: st, form, look }, i) => {
      const node = h('div', `rb-node ${i === steps.length - 1 ? 'now' : ''}`);
      const art = h('div', 'rb-art');
      art.appendChild(staticPreview(look, 58, look.body === 'swimmer' ? 0.24 : 0.3));
      node.appendChild(art);
      const genes = st.traits.map((id) => `<span title="${TRAIT_BY_ID[id].name}">${TRAIT_BY_ID[id].icon}</span>`).join('');
      node.appendChild(h('div', 'rb-txt', `<div class="rb-era">Era ${ERAS[st.era - 1].numeral}</div><div class="rb-name">${form.name}</div><div class="rb-genes">${genes || '<i>—</i>'}</div>`));
      wrap.appendChild(node);
      if (i < steps.length - 1) wrap.appendChild(h('div', 'rb-link'));
    });
    return wrap;
  }

  showTitle() {
    this.previews = [];
    this.fall.hidden = true;
    this.showHud(false);
    const d = this.game.progress.data;
    const saved = this.cb.savedRun();
    const savedForm = saved ? (FORM_BY_ID[saved.player.formId]?.name ?? 'Your lineage') : '';
    const el = h('div', 'title-screen');
    el.innerHTML = `
      <div class="title-wrap">
        <div class="title-hero">
          <div class="logo-cell"><div class="reticle"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="98" pathLength="360" stroke-width="2.6" stroke-dasharray=".35 2.65"/><circle cx="100" cy="100" r="96.6" pathLength="360" stroke-width="5.4" stroke-dasharray=".5 29.5"/></svg></div></div>
          <h1 class="logo">PRIMORDIA</h1>
          <p class="tagline">Begin as a single cell. Become whatever survives.</p>
        </div>
        <div class="title-actions">
        ${saved ? `<div class="continue-card"><div class="cc-art"></div><div class="cc-body"><div class="cc-name">${savedForm}</div><div class="cc-meta">Era ${ERAS[saved.player.eraIndex - 1].numeral} · ${fmtTime(saved.run.time)} alive · ${Object.values(saved.player.traits).reduce((a, b) => a + b, 0)} mutations</div></div></div>
        <button class="btn primary" id="t-continue">Continue</button>` : ''}
        <button class="btn ${saved ? 'ghost' : 'primary'}" id="t-start">${d.records.runs ? 'Begin a New Life' : 'Begin Life'}</button>
        <div class="title-links"><button id="t-codex">Codex</button><button id="t-settings">Settings</button></div>
        ${d.records.runs ? `<div class="title-stats"><span>Lives <b>${d.records.runs}</b></span><span>Best <b>${fmtTime(d.records.bestTime)}</b></span><span>Furthest <b>Era ${ERAS[d.maxEra - 1].numeral}</b></span></div>` : ''}
        </div>
      </div>`;
    this.open('title', el);
    const pc = new HeroCell('logo-canvas');
    el.querySelector('.logo-cell')!.appendChild(pc.canvas);
    this.previews.push(pc);
    if (saved) {
      const f = FORM_BY_ID[saved.player.formId] ?? formFor(saved.player.eraIndex, 'opportunist');
      const cc = new PreviewCanvas(buildPlayerLook(saved.player.traits, saved.player.eraIndex, f), 'cc-canvas', 0.3);
      el.querySelector('.cc-art')!.appendChild(cc.canvas);
      this.previews.push(cc);
      el.querySelector('#t-continue')!.addEventListener('click', () => { this.audio.unlock(); this.audio.ui(); this.cb.onContinue(); });
    }
    let armed = false;
    el.querySelector('#t-start')!.addEventListener('click', (ev) => {
      this.audio.unlock(); this.audio.ui();
      if (saved && !armed) { armed = true; (ev.currentTarget as HTMLElement).textContent = 'Tap again — your saved life will end'; return; }
      this.cb.onStart();
    });
    el.querySelector('#t-codex')!.addEventListener('click', () => { this.audio.unlock(); this.audio.ui(); this.showCodex(() => this.showTitle()); });
    el.querySelector('#t-settings')!.addEventListener('click', () => { this.audio.unlock(); this.audio.ui(); this.showSettings(() => this.showTitle()); });
  }

  showSettings(back: () => void) {
    this.previews = [];
    const s = this.game.progress.data.settings;
    const el = h('div', 'panel-screen');
    el.innerHTML = `
      <div class="panel">
        <h2>Settings</h2>
        <div class="setting"><div><b>Sound</b><small>Ambience and feedback</small></div><button class="toggle ${s.sound ? 'on' : ''}" id="st-sound" aria-label="Sound"><i></i></button></div>
        <div class="setting"><div><b>Music</b><small>A score that evolves with each era</small></div><button class="toggle ${s.music ? 'on' : ''}" id="st-music" aria-label="Music"><i></i></button></div>
        <div class="setting"><div><b>Controls</b><small>Joystick: drag on the left side. Follow: touch anywhere and the cell swims toward your finger.</small></div>
          <div class="seg" id="st-ctrl"><button data-v="joystick" class="${s.controls === 'joystick' ? 'on' : ''}">Joystick</button><button data-v="drag" class="${s.controls === 'drag' ? 'on' : ''}">Follow</button></div></div>
        <div class="setting"><div><b>Vibration</b><small>A short buzz when you are bitten, leap or die (on supported phones)</small></div><button class="toggle ${s.haptics ? 'on' : ''}" id="st-haptics" aria-label="Vibration"><i></i></button></div>
        <div class="setting"><div><b>Gentle Tides</b><small>An easier sea: 40% less damage and 20% slower hunger. Discoveries count the same.</small></div><button class="toggle ${s.assist ? 'on' : ''}" id="st-assist" aria-label="Gentle Tides"><i></i></button></div>
        <div class="setting"><div><b>Keyboard</b><small>WASD / arrows to swim · Space to burst · Q E R F T G C X Z abilities · V evolve · Esc pause</small></div></div>
        <div class="setting danger"><div><b>Erase discoveries</b><small>Clears the Codex and records</small></div><button class="btn small ghost" id="st-reset">Erase</button></div>
        <button class="btn primary" id="st-back">Done</button>
      </div>`;
    this.open('settings', el);
    el.querySelector('#st-sound')!.addEventListener('click', (ev) => {
      s.sound = !s.sound; (ev.currentTarget as HTMLElement).classList.toggle('on', s.sound);
      this.audio.setEnabled(s.sound); this.game.progress.flush();
    });
    el.querySelector('#st-haptics')!.addEventListener('click', (ev) => {
      s.haptics = !s.haptics; (ev.currentTarget as HTMLElement).classList.toggle('on', s.haptics);
      if (s.haptics) buzz(25);
      this.game.progress.flush();
    });
    el.querySelector('#st-assist')!.addEventListener('click', (ev) => {
      s.assist = !s.assist; (ev.currentTarget as HTMLElement).classList.toggle('on', s.assist);
      this.game.progress.flush();
    });
    el.querySelector('#st-music')!.addEventListener('click', (ev) => {
      s.music = !s.music; (ev.currentTarget as HTMLElement).classList.toggle('on', s.music);
      this.audio.setMusic(s.music); this.game.progress.flush();
    });
    el.querySelectorAll<HTMLButtonElement>('#st-ctrl button').forEach((b) => b.addEventListener('click', () => {
      s.controls = b.dataset.v as 'joystick' | 'drag';
      this.input.mode = s.controls;
      el.querySelectorAll('#st-ctrl button').forEach((x) => x.classList.toggle('on', x === b));
      this.game.progress.flush();
      this.audio.ui();
    }));
    let armed = false;
    el.querySelector('#st-reset')!.addEventListener('click', (ev) => {
      const b = ev.currentTarget as HTMLButtonElement;
      if (!armed) { armed = true; b.textContent = 'Tap again'; return; }
      this.game.progress.reset(); b.textContent = 'Erased'; b.disabled = true;
    });
    el.querySelector('#st-back')!.addEventListener('click', () => { this.audio.ui(); back(); });
  }

  showPause() {
    this.previews = [];
    const g = this.game, p = g.player;
    const el = h('div', 'panel-screen');
    const traits = p.traitOrder.map((id) => `<span class="chip">${TRAIT_BY_ID[id].icon} ${TRAIT_BY_ID[id].levels[p.traits[id] - 1].name}</span>`).join('') || '<span class="muted">No mutations yet</span>';
    el.innerHTML = `
      <div class="panel">
        <h2>Paused</h2>
        <div class="pause-org"></div>
        <div class="pause-name">${p.form.name} <span class="muted">Era ${p.era.numeral} · ${ARCHETYPE_INFO[p.archetype].name}</span></div>
        <h3>This lineage</h3>
        <div class="pause-ribbon"></div>
        <div class="chips">${traits}</div>
        <div class="statline"><span>Alive <b>${fmtTime(g.run.time)}</b></span><span>Eaten <b>${g.run.eaten}</b></span><span>DNA <b>${g.run.dna}</b></span></div>
        <button class="btn primary" id="p-resume">Resume</button>
        <div class="row">
          <button class="btn ghost" id="p-codex">Codex</button>
          <button class="btn ghost" id="p-settings">Settings</button>
        </div>
        <button class="btn ghost" id="p-save">Save &amp; exit to title</button>
        <button class="btn ghost small" id="p-quit">Abandon this life</button>
      </div>`;
    this.open('pause', el);
    const pc = new PreviewCanvas(p.look, 'pause-canvas', 0.26);
    el.querySelector('.pause-org')!.appendChild(pc.canvas);
    this.previews.push(pc);
    el.querySelector('.pause-ribbon')!.appendChild(this.lineageRibbon(p));
    el.querySelector('#p-resume')!.addEventListener('click', () => { this.audio.ui(); this.togglePause(); });
    el.querySelector('#p-codex')!.addEventListener('click', () => { this.audio.ui(); this.showCodex(() => this.showPause()); });
    el.querySelector('#p-settings')!.addEventListener('click', () => { this.audio.ui(); this.showSettings(() => this.showPause()); });
    el.querySelector('#p-save')!.addEventListener('click', () => { this.audio.ui(); this.cb.onSaveAndExit(); });
    let armed = false;
    el.querySelector('#p-quit')!.addEventListener('click', (ev) => {
      const b = ev.currentTarget as HTMLButtonElement;
      if (!armed) { armed = true; b.textContent = 'Tap again to end this life'; return; }
      this.cb.onQuitToTitle();
    });
  }

  // ───────────────────────── evolution chamber ─────────────────────────
  showEvolve() {
    this.previews = [];
    const g = this.game, p = g.player;
    const el = h('div', 'evolve-screen');
    const first = p.mutationCount === 0;
    const ask = forkQuestion(g.offers);
    el.innerHTML = `
      <div class="evolve-head">
        <div class="ev-k">${ask ? 'A fork in the lineage' : first ? 'Your first mutation' : 'Evolution'}</div>
        <h2>${ask ?? 'Choose an adaptation'}</h2>
        <div class="ev-dna"><span class="helix-ic"></span><b>${p.dna}</b> DNA</div>
      </div>
      <div class="offers scroll"></div>
      <div class="evolve-foot">
        <button class="btn ghost" id="ev-later">Not yet — keep collecting</button>
      </div>`;
    const wrap = el.querySelector('.offers')!;
    const fork = h('div', 'fork');
    if (ask) wrap.appendChild(fork);
    g.offers.forEach((o: Offer, i) => {
      const side = !!ask && i < 2;
      if (ask && i === 2) wrap.appendChild(h('div', 'fork-else', 'or leave it open for now'));
      const lv = o.trait.levels[o.level - 1];
      const afford = p.dna >= o.cost;
      const card = h('button', `offer ${side ? 'side' : ''} ${afford ? '' : 'locked'} cat-${o.trait.category.toLowerCase()}`) as HTMLButtonElement;
      const traits = { ...p.traits, [o.trait.id]: o.level };
      const look = buildPlayerLook(traits, p.eraIndex, p.form);
      const discovered = (g.progress.data.mutations[o.trait.id] || 0) >= o.level;
      card.innerHTML = `
        <div class="o-art"></div>
        <div class="o-body">
          <div class="o-top"><span class="o-cat">${icon('cat' + o.trait.category, 'ico cat-ic')}${o.trait.category}</span>${o.level > 1 ? `<span class="o-lv">Level ${o.level}</span>` : ''}${!discovered ? '<span class="o-new">New</span>' : ''}</div>
          <div class="o-name">${lv.name}</div>
          <div class="o-bio">${o.trait.bio}</div>
          <ul class="o-pros">${lv.pros.map((x) => `<li>${x}</li>`).join('')}</ul>
          <ul class="o-cons">${lv.cons.map((x) => `<li>${x}</li>`).join('')}</ul>
          ${side ? `<div class="o-shut">${g.offers[1 - i].trait.levels[0].name} will never grow</div>` : ''}
          ${afford ? '' : `<div class="o-need">${o.cost - p.dna} more DNA needed</div>`}
          <div class="o-cost ${afford ? '' : 'short'}" aria-label="Costs ${o.cost} DNA"><span class="helix-ic"></span>${o.cost}</div>
        </div>`;
      const pc = new PreviewCanvas(look, 'o-canvas', 0.27);
      card.querySelector('.o-art')!.appendChild(pc.canvas);
      this.previews.push(pc);
      card.addEventListener('click', () => {
        if (!afford) { card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); return; }
        if (g.chooseMutation(i)) this.closeScreen();
      });
      (side ? fork : wrap).appendChild(card);
    });
    el.querySelector('#ev-later')!.addEventListener('click', () => { this.audio.ui(); g.closeEvolve(true); this.closeScreen(); });
    this.open('evolve', el);
  }

  showLeap() {
    this.previews = [];
    const g = this.game, p = g.player;
    const next = ERAS[p.eraIndex];
    const impact = next.index === 9;
    const options = g.leapOptions.length ? g.leapOptions : [g.pendingLeapForm!];
    let pick = 0;
    const el = h('div', 'leap-screen');
    el.innerHTML = `
      <div class="leap-inner">
        <div class="ev-k">${impact ? 'The end of an age' : `Evolutionary leap · Era ${next.numeral}`}</div>
        <h2>${next.name}</h2>
        <p class="leap-sub">${impact ? 'A mountain of rock is falling out of the sky. Nothing as large as you will survive what comes next. Choose the survivors your lineage continues through.' : `${next.subtitle}. Your lineage can branch two ways.`}</p>
        <div class="leap-now"><div class="leap-from"></div><span>Your ${p.form.name} today</span></div>
        <div class="branches"></div>
        <button class="btn primary big" id="lp-go">${impact ? 'Endure' : 'Transform'}</button>
        <p class="leap-note">${impact ? 'Fire, ash and a long winter follow the impact. Small, insulated, burrowing and adaptable bodies will be rewarded.' : next.worldScale > p.era.worldScale ? 'The sea opens up around your larger body.' : next.index === 10 ? 'The ash is clearing. Forests, rivers and new kinds of life return.' : 'New life will fill the sea around you.'} New mutations become possible.</p>
      </div>`;
    const from = new PreviewCanvas(p.look, 'leap-canvas small', 0.26);
    el.querySelector('.leap-from')!.appendChild(from.canvas);
    this.previews.push(from);
    const wrap = el.querySelector('.branches')!;
    const cards: HTMLElement[] = [];
    options.forEach((form, i) => {
      const arch = form.archetype ?? p.archetype;
      const gift = FORM_GIFTS[arch];
      const card = h('button', `branch ${i === 0 ? 'on' : ''} arch-${arch}`);
      card.innerHTML = `
        <div class="br-art"></div>
        <div class="br-body">
          <div class="br-tag">${impact ? (i === 0 ? 'The survivors your mutations favour' : 'Another way through') : i === 0 ? 'Where your mutations lead' : 'An unexpected branch'}</div>
          <div class="br-name">${form.name}</div>
          <div class="br-arch">${ARCHETYPE_INFO[arch].name}</div>
          <p class="br-desc">${form.desc}</p>
          <div class="br-gift"><b>${gift.name}</b>${gift.lines.map((x) => `<span>${x}</span>`).join('')}</div>
        </div>`;
      const pc = new PreviewCanvas(buildPlayerLook(p.traits, p.eraIndex + 1, form), 'leap-canvas', 0.25);
      card.querySelector('.br-art')!.appendChild(pc.canvas);
      this.previews.push(pc);
      card.addEventListener('click', () => {
        pick = i; this.audio.ui();
        cards.forEach((c, k) => c.classList.toggle('on', k === i));
      });
      cards.push(card);
      wrap.appendChild(card);
    });
    el.querySelector('#lp-go')!.addEventListener('click', () => { g.confirmLeap(pick, true); this.closeScreen(); });
    this.open('leap', el);
  }

  // ───────────────────────── the way home ─────────────────────────
  private fallAge = 0;
  /** What happened, written over the place it happened. */
  showEpitaph() {
    this.fall.hidden = false;
    this.fall.className = 'epitaph';
    this.caption('', this.game.run.causeDetail, '', '');
    this.fallCap.style.opacity = '1';
  }
  showDescent() {
    this.closeScreen();
    this.showHud(true); // only the scale bar shows: it runs from metres to micrometres on the way down
    this.fall.hidden = false;
    this.fallKey = ''; this.fallAge = 0;
    // nothing said to the last life is left over for the next one
    this.hintQueue.length = 0; this.hintTimer = 0; this.hintEl.classList.remove('show');
    this.toasts.replaceChildren();
  }
  private fallCap = document.querySelector('#descent .dc-cap') as HTMLElement;
  private caption(ago: string, form: string, era: string, genes: string) {
    const [a, f, e, g] = Array.from(this.fallCap.children) as HTMLElement[];
    a.textContent = ago; f.textContent = form; e.textContent = era; g.innerHTML = genes;
  }
  /** Each frame of the fall: the clock runs back, the names of the ancestors pass, and home brings the summary. */
  private followDescent(dt: number) {
    const d = this.game.descent!;
    if (this.current === 'home' || this.current === 'codex') return;
    this.fallAge += dt;
    if (d.settled) { this.showSummary(); return; }
    const s = d.stop, key = String(d.i);
    this.fallCap.style.opacity = d.caption.toFixed(2);
    if (!d.i && !d.full) return; // the epitaph is still up
    if (key !== this.fallKey) {
      this.fallKey = key;
      this.fall.className = '';
      const first = d.last && !s.gained.length;
      const count = new Map<string, number>();
      for (const id of s.gained) count.set(id, (count.get(id) || 0) + 1);
      this.caption('', d.last ? 'One cell' : s.form.name, first ? 'Where every life begins' : `Era ${ERAS[s.era - 1].numeral} · ${ERAS[s.era - 1].name}`,
        d.full ? [...count.keys()].map((id) => `<span>${TRAIT_BY_ID[id].name}</span>`).join('') : '');
    }
    (this.fallCap.firstElementChild as HTMLElement).textContent = fmtAgo(d.mya);
  }

  /** Fully grown in the last era: go on living, or follow the whole lineage home. */
  showSummit() {
    this.previews = [];
    const g = this.game, p = g.player;
    const el = h('div', 'leap-screen summit');
    el.innerHTML = `
      <div class="leap-inner">
        <div class="ev-k">Fully grown · Era ${p.era.numeral}</div>
        <h2>You came a long way</h2>
        <div class="sm-org"></div>
        <p class="leap-sub">Somewhere in the branches a primate is turning its hand over, looking at it. Behind both of you is the same single cell.</p>
        <button class="btn primary big" id="sm-back">Look back</button>
        <button class="btn ghost" id="sm-stay">Keep living</button>
        <p class="leap-note">Looking back completes this life. If you stay, the helix will bring you here again.</p>
      </div>`;
    const pc = new PreviewCanvas(p.look, 'pause-canvas', 0.26);
    el.querySelector('.sm-org')!.appendChild(pc.canvas);
    this.previews.push(pc);
    el.querySelector('#sm-back')!.addEventListener('click', () => { this.audio.ui(); this.cb.onLookBack(); });
    el.querySelector('#sm-stay')!.addEventListener('click', () => { this.audio.ui(); g.stay(); this.closeScreen(); });
    this.open('leap', el);
  }

  /** The life just lived, told beside the cell that is about to live the next one. */
  private showSummary() {
    const { player: p, run: r, best, complete } = this.game.ended!;
    this.fall.hidden = true;
    this.showHud(false);
    const el = h('div', 'home');
    const chips = (list: string[], cls = '') => list.map((x) => `<span class="chip ${cls}">${x}</span>`).join('');
    const block = (title: string, body: string) => (body ? `<h3>${title}</h3><div class="chips left">${body}</div>` : '');
    const tip = complete ? '' : this.deathTip(r.cause, p);
    const fig = (n: string, label: string, isBest: boolean) => `<div><b>${n}</b><small>${label}</small>${isBest ? '<em>Best yet</em>' : ''}</div>`;
    el.innerHTML = `
      <div class="hm-sheet">
        <div class="hm-scroll scroll">
          <div class="ev-k">Your ${p.form.name} · ${complete ? 'Eras I to X' : `Era ${p.era.numeral}`}</div>
          <h2>${r.causeDetail}</h2>
          <div class="hm-figs">${fig(fmtTime(r.time), 'lived', best.time)}${fig(String(r.eaten), 'eaten', best.eaten)}${fig(String(r.dna), 'DNA', best.dna)}</div>
          ${tip ? `<p class="tip">${tip}</p>` : ''}
          <div class="hm-ribbon"></div>
          <details class="hm-more"><summary>What this life found</summary>
            ${block('New species', chips(r.discoveries, 'gold'))}
            ${block('Milestones', chips(r.milestones.filter((m) => MILESTONES[m]).map((m) => MILESTONES[m].name)))}
            ${block('Mutations', chips(p.traitOrder.map((id) => TRAIT_BY_ID[id].levels[p.traits[id] - 1].name)))}
          </details>
        </div>
        <div class="hm-foot">
          <button class="btn primary" id="d-again">Begin again</button>
          <div class="hm-links"><button id="d-codex">Codex</button><button id="d-title">Title</button></div>
        </div>
      </div>`;
    this.previews = [];
    this.open('home', el);
    const ribbon = this.lineageRibbon(p);
    el.querySelector('.hm-ribbon')!.appendChild(ribbon);
    ribbon.scrollLeft = ribbon.scrollWidth;
    el.querySelector('#d-again')!.addEventListener('click', () => { this.audio.ui(); this.cb.onRestart(); });
    el.querySelector('#d-codex')!.addEventListener('click', () => { this.audio.ui(); this.showCodex(() => { this.closeScreen(); this.current = 'home'; this.screens.appendChild(el); }); });
    el.querySelector('#d-title')!.addEventListener('click', () => { this.audio.ui(); this.cb.onQuitToTitle(); });
  }

  private deathTip(cause: string, p: Player) {
    switch (cause) {
      case 'predator': return 'A red halo is something hunting you, and it flares just before the strike. Burst sideways, not away.';
      case 'starved': return p.eraIndex <= 5 ? 'Every movement burns energy. The Thermal Vents and the Biofilm Thicket are the richest waters.' : 'Every movement burns energy. Rest where nothing hunts you, and move only toward food.';
      case 'heat': return 'Vent cores are scalding. A Protective Membrane or a Contractile Vacuole lets you feed there safely.';
      case 'spines': return `Barbs hurt until you are twice the size of whatever carries them. ${wayPast(['membrane', 'pseudopods'], p.traits, p.eraIndex, 'Until then, go around')}.`;
      case 'toxin': return 'Some prey is poison. Chemoreceptors blunt it; Pellicle Plates, grown from a Protective Membrane, make you immune.';
      case 'fire': return 'Wildfires drift with the wind and burn out. Their glow and smoke give you warning — keep clear, or evolve Digging Claws and Burrow until the front has passed.';
      case 'suffocated': return 'Dry land is safe from sea hunters, but you can only hold your breath so long. Lungs and Keratin Skin let you stay ashore.';
      default: return '';
    }
  }

  // ───────────────────────── codex: a field journal ─────────────────────────
  showCodex(back: () => void, tab = 'species') {
    this.previews = [];
    const el = h('div', 'panel-screen codex');
    const tabs: [string, string][] = [['species', 'Specimens'], ['lineage', 'Tree of Life'], ['mutations', 'Mutations'], ['eras', 'Eras'], ['records', 'Records']];
    el.innerHTML = `
      <div class="panel codex-panel journal">
        <div class="codex-head">
          <div><div class="ev-k">Field Journal</div><h2>Codex of the Primordial Sea</h2></div>
          <button class="btn small ghost" id="cx-back">Close</button>
        </div>
        <div class="tabs">${tabs.map(([t, n]) => `<button data-t="${t}" class="${t === tab ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div class="codex-body scroll"></div>
      </div>`;
    const body = el.querySelector('.codex-body') as HTMLElement;
    const render = (t: string) => {
      this.previews = [];
      body.innerHTML = '';
      body.scrollTop = 0;
      if (t === 'species') this.renderSpecimens(body);
      else if (t === 'lineage') this.renderTree(body);
      else if (t === 'mutations') this.renderMutations(body);
      else if (t === 'eras') this.renderEras(body);
      else this.renderRecords(body);
    };
    el.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => b.addEventListener('click', () => {
      el.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
      this.audio.ui();
      render(b.dataset.t!);
    }));
    el.querySelector('#cx-back')!.addEventListener('click', () => { this.audio.ui(); back(); });
    this.open('codex', el);
    render(tab);
  }

  private renderSpecimens(body: HTMLElement) {
    const d = this.game.progress.data;
    const seen = SPECIES.filter((s) => d.species[s.id]).length;
    const frac = seen / SPECIES.length;
    const C = 2 * Math.PI * 26;
    const head = h('div', 'cx-summary');
    head.innerHTML = `
      <svg viewBox="0 0 64 64" class="cx-ring"><circle cx="32" cy="32" r="26" class="bgc"/><circle cx="32" cy="32" r="26" class="fgc" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}"/></svg>
      <div><div class="cx-count"><b>${seen}</b> of ${SPECIES.length} species catalogued</div>
      <div class="cx-eras">${ERAS.map((e) => {
        const all = SPECIES.filter((s) => s.eras[0] === e.index);
        const got = all.filter((s) => d.species[s.id]).length;
        return `<span class="${got === all.length && all.length ? 'done' : ''}"><em>${e.numeral}</em><i style="--f:${all.length ? got / all.length : 0}"></i></span>`;
      }).join('')}</div></div>`;
    body.appendChild(head);
    for (const e of ERAS) {
      const list = SPECIES.filter((s) => s.eras[0] === e.index);
      if (!list.length) continue;
      const got = list.filter((s) => d.species[s.id]).length;
      body.appendChild(h('div', 'cx-era', `<span>Era ${e.numeral} · ${e.name}</span><b>${got}/${list.length}</b>`));
      const grid = h('div', 'plates');
      for (const sp of list) {
        const known = !!d.species[sp.id];
        const tile = h('button', `plate ${known ? '' : 'unknown'} cat-${sp.category}`) as HTMLButtonElement;
        tile.appendChild(staticPreview(sp.look, 84, previewScale(sp.look), 'preview', !known));
        tile.appendChild(h('div', 'pl-no', `No. ${specimenNo(sp)}`));
        tile.appendChild(h('div', 'pl-name', known ? sp.name : 'Unidentified'));
        tile.addEventListener('click', () => {
          if (known) { this.audio.ui(); this.renderSpecimen(body, sp); return; }
          tile.classList.remove('shake'); void tile.offsetWidth; tile.classList.add('shake');
          const zones = habitat(sp).slice(0, 1).map((z) => z.name).join('');
          this.hint(`Not yet observed — look in ${zones || 'the sea'} during Era ${ERAS[sp.eras[0] - 1].numeral}${sp.category === 'rare' ? ' (rare)' : ''}`);
          tile.querySelector('.pl-name')!.textContent = zones ? `Seen in ${zones}?` : 'Unidentified';
        });
        grid.appendChild(tile);
      }
      body.appendChild(grid);
    }
  }

  /** A full journal entry for one species. */
  private renderSpecimen(body: HTMLElement, sp: SpeciesDef) {
    this.previews = [];
    const d = this.game.progress.data;
    const e = d.species[sp.id];
    const clade = cladeOf(sp);
    const rel = relations(sp);
    const known = (s: SpeciesDef) => !!d.species[s.id];
    const date = e?.seen ? new Date(e.seen).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
    body.innerHTML = '';
    body.scrollTop = 0;
    const el = h('div', 'specimen');
    el.innerHTML = `
      <button class="sp-back">‹ All specimens</button>
      <div class="slide">
        <div class="slide-art"></div>
        <div class="slide-meta"><span>No. ${specimenNo(sp)}</span><span>${clade.path.join(' › ')}</span></div>
      </div>
      <div class="sp-title">
        <h3 class="sp-name">${sp.name}</h3>
        <div class="sp-latin">${sp.latin}</div>
        <div class="sp-tags"><span class="tag cat-${sp.category}">${CATEGORY_LABEL[sp.category]}</span><span class="tag">Era ${sp.eras.map((x) => ERAS[x - 1].numeral).join('–')}</span><span class="tag">${clade.name}</span></div>
      </div>
      <p class="sp-desc">${sp.desc}</p>
      <h4>Characteristics</h4>
      <div class="chips left">${characteristics(sp).map((c) => `<span class="chip">${c}</span>`).join('')}</div>
      <h4>Behaviour</h4>
      <ul class="notes">${behaviour(sp).map((b) => `<li>${b}</li>`).join('')}</ul>
      <h4>Habitat</h4>
      <div class="habitat">${habitat(sp).map((z) => `<div class="hb"><span>${d.zones[z.zone] ? z.name : 'Unexplored region'}</span><i style="--f:${z.w.toFixed(2)}"></i></div>`).join('')}</div>
      <h4>Evolutionary relationships</h4>
      <p class="muted small">${clade.name}: ${clade.blurb}</p>
      <div class="rel"></div>
      <h4>Observation record</h4>
      <div class="stat-grid three">
        <div><small>First observed</small><b class="sm">${date}</b></div>
        <div><small>Consumed</small><b>${e?.eaten ?? 0}</b></div>
        <div><small>Killed you</small><b>${e?.killedBy ?? 0}</b></div>
      </div>`;
    const pc = new PreviewCanvas(sp.look, 'slide-canvas', previewScale(sp.look) * 1.1);
    el.querySelector('.slide-art')!.appendChild(pc.canvas);
    this.previews.push(pc);
    const relEl = el.querySelector('.rel')!;
    const group = (label: string, list: SpeciesDef[]) => {
      if (!list.length) return;
      const g = h('div', 'rel-group', `<div class="rel-k">${label}</div>`);
      const row = h('div', 'rel-row');
      for (const s of list) {
        const k = known(s);
        const b = h('button', `rel-sp ${k ? '' : 'unknown'}`) as HTMLButtonElement;
        b.appendChild(staticPreview(s.look, 46, previewScale(s.look), 'preview', !k));
        b.appendChild(h('span', '', k ? s.name : '?'));
        if (k) b.addEventListener('click', () => { this.audio.ui(); this.renderSpecimen(body, s); });
        row.appendChild(b);
      }
      g.appendChild(row);
      relEl.appendChild(g);
    };
    group('Closest relatives', rel.relatives);
    group('Preys upon', rel.preysOn);
    group('Hunted by', rel.huntedBy);
    if (!relEl.children.length) relEl.appendChild(h('p', 'muted small', 'No known relatives — a lineage of one.'));
    el.querySelector('.sp-back')!.addEventListener('click', () => { this.audio.ui(); this.previews = []; body.innerHTML = ''; this.renderSpecimens(body); });
    body.appendChild(el);
  }

  /** The Tree of Life: every form a lineage can take, era by era. */
  private renderTree(body: HTMLElement) {
    const d = this.game.progress.data;
    const discovered = FORMS.filter((f) => d.forms[f.id]).length;
    body.appendChild(h('p', 'muted small', `Every life begins as a Protocell. The mutations you favour decide which branch it grows along at each leap. <b>${discovered}</b> of ${FORMS.length} forms discovered.`));
    const W = Math.max(300, Math.min(520, body.clientWidth || 340));
    const left = 26, colW = (W - left) / 4, rowH = 112, node = 54, top = 60;
    const maxEra = ERAS.length;
    const H = top + (maxEra - 1) * rowH + node + 34;
    const tree = h('div', 'tree');
    tree.style.width = W + 'px';
    tree.style.height = H + 'px';
    const pos = (f: FormDef): [number, number] => {
      if (!f.archetype) return [left + (W - left) / 2, top];
      return [left + colW * (ARCH_ORDER.indexOf(f.archetype) + 0.5), top + (f.era - 1) * rowH];
    };
    const path = d.lastLineage || [];
    const onPath = (a: FormDef, b: FormDef) => { const i = path.indexOf(a.id); return i >= 0 && path[i + 1] === b.id; };
    let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
    // archetype columns
    ARCH_ORDER.forEach((a, i) => { svg += `<text x="${left + colW * (i + 0.5)}" y="14" class="col">${ARCH_SHORT[a]}</text>`; });
    for (let e = 1; e <= maxEra; e++) svg += `<text x="4" y="${top + (e - 1) * rowH + 4}" class="eran">${ERAS[e - 1].numeral}</text>`;
    const links: string[] = [], gold: string[] = [];
    for (const f of FORMS) {
      if (f.era <= 1) continue;
      const prev = FORMS.filter((p) => p.era === f.era - 1);
      for (const p of prev) {
        const [x1, y1] = pos(p), [x2, y2] = pos(f);
        const main = !p.archetype || p.archetype === f.archetype;
        const reached = !!d.forms[p.id] && !!d.forms[f.id];
        const dpath = `M${x1},${y1 + node / 2} C${x1},${(y1 + y2) / 2 + 8} ${x2},${(y1 + y2) / 2 - 8} ${x2},${y2 - node / 2}`;
        if (onPath(p, f)) gold.push(`<path d="${dpath}" class="ln gold"/>`);
        else if (main || reached) links.push(`<path d="${dpath}" class="ln ${main ? 'main' : 'cross'} ${reached ? 'lit' : ''}"/>`);
      }
    }
    svg += links.join('') + gold.join('') + '</svg>';
    tree.innerHTML = svg;
    const info = h('div', 'tree-info', '<span class="muted small">Tap a form to read about it.</span>');
    for (const f of FORMS) {
      const n = d.forms[f.id] || 0;
      const [x, y] = pos(f);
      const b = h('button', `tnode ${n ? '' : 'unknown'} ${path.includes(f.id) ? 'path' : ''}`) as HTMLButtonElement;
      b.style.left = x - node / 2 + 'px';
      b.style.top = y - node / 2 + 'px';
      const traits: Record<string, number> = {};
      const sample: Record<string, string[]> = { predator: ['flagellum', 'pseudopods'], defender: ['membrane'], opportunist: ['cilia'], phototroph: ['photosynthesis'] };
      if (f.archetype) for (const id of sample[f.archetype]) traits[id] = 1;
      const look = buildPlayerLook(traits, f.era, f);
      b.appendChild(staticPreview(look, node, look.body === 'swimmer' ? 0.22 : 0.3, 'preview', !n));
      b.appendChild(h('span', 'tn-name', n ? f.name : '?'));
      b.addEventListener('click', () => {
        this.audio.ui();
        tree.querySelectorAll('.tnode').forEach((x) => x.classList.toggle('sel', x === b));
        info.innerHTML = n
          ? `<div class="ti-k">Era ${ERAS[f.era - 1].numeral}${f.archetype ? ' · ' + ARCHETYPE_INFO[f.archetype].name : ' · The common ancestor'}</div><div class="ti-t">${f.name}</div><p>${f.desc}</p><div class="muted small">Reached ${n}×${path.includes(f.id) ? ' · on your most recent lineage' : ''}</div>`
          : `<div class="ti-k">Era ${ERAS[f.era - 1].numeral}${f.archetype ? ' · ' + ARCHETYPE_INFO[f.archetype].name : ''}</div><div class="ti-t">Undiscovered form</div><p class="muted">Lead a lineage into Era ${ERAS[f.era - 1].numeral} favouring ${f.archetype ? ARCHETYPE_INFO[f.archetype].name.toLowerCase() + ' mutations' : 'any path'} to reveal it.</p>`;
      });
      tree.appendChild(b);
    }
    const scroller = h('div', 'tree-wrap');
    scroller.appendChild(tree);
    body.appendChild(scroller);
    if (path.length) body.appendChild(h('div', 'tree-legend', '<i></i> Your most recent lineage'));
    body.appendChild(info);
  }

  private renderMutations(body: HTMLElement) {
    const d = this.game.progress.data;
    const grid = h('div', 'list');
    for (const tr of TRAITS) {
      const lv = d.mutations[tr.id] || 0;
      const row = h('div', `row-item ${lv ? '' : 'unknown'}`);
      row.innerHTML = lv
        ? `<div class="ri-ic">${icon('cat' + tr.category) || tr.icon}</div><div><div class="c-name">${tr.name} <span class="muted">· ${tr.category} · Era ${ERAS[tr.era - 1].numeral}</span></div><div class="c-desc">${tr.bio}</div><div class="levels">${tr.levels.map((l, i) => `<span class="chip ${i < lv ? '' : 'dim'}">${l.name}</span>`).join('')}</div></div>`
        : `<div class="ri-ic">?</div><div><div class="c-name">Undiscovered mutation</div><div class="c-desc">${tr.category} · becomes possible in Era ${ERAS[tr.era - 1].numeral}${tr.requires ? ` · requires ${tr.requires.map((r) => TRAIT_BY_ID[r].name).join(', ')}` : ''}</div></div>`;
      grid.appendChild(row);
    }
    body.appendChild(grid);
  }

  private renderEras(body: HTMLElement) {
    const d = this.game.progress.data;
    const list = h('div', 'timeline');
    for (const e of ERAS) {
      const reached = d.maxEra >= e.index;
      const item = h('div', `tl ${reached ? 'reached' : ''} ${e.playable ? '' : 'future'}`);
      const scale = fmtLength(+(e.minR * 2 * (UM_PER_UNIT[e.index - 1] ?? 1)).toPrecision(2));
      item.innerHTML = `<div class="tl-n">${e.numeral}</div><div><div class="c-name">${e.name}</div><div class="c-desc">${e.subtitle}</div><div class="c-tag">${reached ? 'Reached' : e.playable ? 'Not yet reached' : 'Uncharted'} · bodies ~${scale}</div></div>`;
      list.appendChild(item);
    }
    body.appendChild(list);
    const zl = h('div', 'list');
    zl.appendChild(h('h4', '', 'Regions of the Primordial Sea'));
    for (const z of Object.keys(ZONES) as ZoneId[]) {
      const known = d.zones[z];
      zl.appendChild(h('div', `row-item ${known ? '' : 'unknown'}`, `<div class="ri-ic">${known ? '◈' : '?'}</div><div><div class="c-name">${known ? ZONES[z].name : 'Unexplored region'}</div><div class="c-desc">${known ? ZONES[z].blurb : 'Somewhere out in the sea…'}</div></div>`));
    }
    body.appendChild(zl);
  }

  private renderRecords(body: HTMLElement) {
    const d = this.game.progress.data, r = d.records;
    const found = (d.fossils || []).filter((f) => readable(f) && f.found).reverse();
    const deaths = Object.entries(r.deaths).map(([k, v]) => `<span class="chip">${({ predator: 'Eaten', starved: 'Starved', heat: 'Boiled', spines: 'Shredded', toxin: 'Poisoned', suffocated: 'Suffocated', fire: 'Burned' } as Record<string, string>)[k] || k} ×${v}</span>`).join('') || '<span class="muted">—</span>';
    body.innerHTML = `
      <div class="stat-grid">
        <div><small>Lives lived</small><b>${r.runs}</b></div>
        <div><small>Longest life</small><b>${fmtTime(r.bestTime)}</b></div>
        <div><small>Most DNA</small><b>${r.bestDna}</b></div>
        <div><small>Most eaten</small><b>${r.mostEaten}</b></div>
        <div><small>Total eaten</small><b>${r.totalEaten}</b></div>
        <div><small>Furthest era</small><b>${ERAS[d.maxEra - 1].numeral}</b></div>
        ${r.completed ? `<div><small>Lineages completed</small><b>${r.completed}</b></div>` : ''}
      </div>
      <h4>Fates</h4><div class="chips left">${deaths}</div>
      ${found.length ? '<h4>Your fossils</h4><div class="fs-shelf"></div>' : ''}
      <h4>Milestones</h4>
      <div class="list">${Object.entries(MILESTONES).map(([id, m]) => `<div class="row-item ${d.milestones[id] ? '' : 'unknown'}"><div class="ri-ic">${d.milestones[id] ? '★' : '☆'}</div><div><div class="c-name">${m.name}</div><div class="c-desc">${m.desc}</div></div></div>`).join('')}</div>`;
    const shelf = body.querySelector('.fs-shelf');
    for (const f of found) {
      const row = h('div', 'fs-row');
      row.append(stonePicture(f, 84), h('div', '', `<div class="c-tag">Era ${ERAS[f.era - 1].numeral} · ${livesAgo(f, r.runs + 1)} · ${fmtTime(f.time)}</div><div class="c-name">${FORM_BY_ID[f.form].name}</div><div class="c-desc">${f.fate}</div>`));
      shelf!.appendChild(row);
    }
  }
}
