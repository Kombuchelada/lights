import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ControlService } from './control/control.service';
import { ThemeService, type ThemeMode } from './theme.service';
import { ViewService, type CardId } from './view.service';
import { QrCode } from './qr-code';
import { Icon, type IconName } from './icon';
import { RovingRadiogroup } from './radiogroup.directive';
import { TERMS, TERMS_VERSION } from './terms';
import {
  FLICKER_HIGH_RISK_BAND_HZ,
  LIMITS,
  EYE_GRID_CELLS,
  eyeGridOffset,
  wavelengthToRgb,
  type Rgb,
  type RenderMode,
  type SweepAxis,
  type LightState,
} from '@lumessa/protocol';

type Channel = 'r' | 'g' | 'b';
type Lock = 'none' | 'rg' | 'rb' | 'gb' | 'rgb';
type Eye = 'left' | 'right';

/** Where this browser records which {@link TERMS_VERSION} it accepted, and when. */
const TERMS_KEY = 'lumessa.termsAccepted';

function loadTermsAccepted(): boolean {
  try {
    const raw = localStorage.getItem(TERMS_KEY);
    return raw ? (JSON.parse(raw) as { version?: string }).version === TERMS_VERSION : false;
  } catch {
    return false; // storage blocked or corrupt: ask again
  }
}

function saveTermsAccepted(accepted: boolean): void {
  try {
    if (accepted) {
      localStorage.setItem(
        TERMS_KEY,
        JSON.stringify({ version: TERMS_VERSION, acceptedAt: new Date().toISOString() }),
      );
    } else {
      localStorage.removeItem(TERMS_KEY);
    }
  } catch {
    /* storage blocked: acceptance holds for this page only */
  }
}

/** Number of in-session color memory slots (M1–M4). */
const MEMORY_SLOTS = 4;

interface Preset {
  label: string;
  rgb: Rgb;
}

/** Height (px) of the preview box; the dot diameter is `radius` × this. */
const PREVIEW_H = 150;

/** Bitmask of the four cardinal clock positions (3/6/9/12 o'clock) — the ALIGN pattern. */
const ALIGN_MASK = (1 << 3) | (1 << 6) | (1 << 9) | (1 << 12);

/** Per-mode seed defaults. */
const MODE_PRESETS: Record<RenderMode, Partial<LightState>> = {
  mono: { mode: 'mono' },
  vergence: {
    mode: 'vergence',
    left: { positions: 1, rotationDeg: 0 },
    right: { positions: 1, rotationDeg: 0 },
    aperture: 0.18,
    eyeDistance: 0.1,
  },
  align: {
    mode: 'align',
    left: { positions: ALIGN_MASK, rotationDeg: 0 },
    right: { positions: ALIGN_MASK, rotationDeg: 0 },
    aperture: 0.1,
    eyeDistance: 0,
  },
  // Paired and manual start with a clear grid — the operator picks positions;
  // paired mirrors each pick to both eyes.
  paired: {
    mode: 'paired',
    left: { positions: 0, rotationDeg: 0 },
    right: { positions: 0, rotationDeg: 0 },
    aperture: 0.12,
    eyeDistance: 0,
  },
  manual: {
    mode: 'manual',
    left: { positions: 0, rotationDeg: 0 },
    right: { positions: 0, rotationDeg: 0 },
    aperture: 0.12,
    eyeDistance: 0,
  },
};

interface PreviewDot {
  left: number;
  top: number;
  size: number;
}

/** Which channels each lock setting binds together. */
const LOCK_SETS: Record<Lock, readonly Channel[]> = {
  none: [],
  rg: ['r', 'g'],
  rb: ['r', 'b'],
  gb: ['g', 'b'],
  rgb: ['r', 'g', 'b'],
};

const clampChannel = (n: number): number =>
  Math.max(0, Math.min(255, Math.round(Number.isFinite(n) ? n : 0)));

const rgbToHex = (c: Rgb): string =>
  '#' + [c.r, c.g, c.b].map((n) => n.toString(16).padStart(2, '0')).join('');

const hexToRgb = (value: string): Rgb | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(value.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

@Component({
  selector: 'app-root',
  imports: [QrCode, RovingRadiogroup, Icon],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly control = inject(ControlService);
  protected readonly theme = inject(ThemeService);
  protected readonly view = inject(ViewService);
  protected readonly state = this.control.state;

  protected readonly limits = LIMITS;
  protected readonly riskBand = FLICKER_HIGH_RISK_BAND_HZ;

  protected readonly presets: readonly Preset[] = [
    { label: 'Far Red', rgb: { r: 100, g: 0, b: 0 } },
    { label: 'Red', rgb: { r: 255, g: 0, b: 0 } },
    { label: 'Red-Orange', rgb: { r: 255, g: 69, b: 0 } },
    { label: 'Orange', rgb: { r: 255, g: 128, b: 0 } },
    { label: 'Yellow', rgb: { r: 255, g: 255, b: 0 } },
    { label: 'Yellow-Green', rgb: { r: 154, g: 205, b: 50 } },
    { label: 'Green', rgb: { r: 0, g: 255, b: 0 } },
    { label: 'Cyan', rgb: { r: 0, g: 255, b: 255 } },
    { label: 'Blue', rgb: { r: 0, g: 0, b: 255 } },
    { label: 'Indigo', rgb: { r: 75, g: 0, b: 130 } },
    { label: 'Violet', rgb: { r: 128, g: 0, b: 255 } },
    { label: 'Magenta', rgb: { r: 255, g: 0, b: 255 } },
    { label: 'White', rgb: { r: 255, g: 255, b: 255 } },
    { label: 'Black', rgb: { r: 0, g: 0, b: 0 } },
  ];

  protected readonly axisOptions: readonly { value: SweepAxis; label: string }[] = [
    { value: 'x', label: 'Horizontal' },
    { value: 'y', label: 'Vertical' },
  ];

  /** Ephemeral, controller-local color memory: stash/recall up to four colors mid-session. */
  protected readonly memory = signal<readonly (Rgb | null)[]>(Array(MEMORY_SLOTS).fill(null));
  private nextSlot = 0;

  protected readonly lockOptions: readonly { value: Lock; label: string }[] = [
    { value: 'none', label: 'None' },
    { value: 'rg', label: 'R+G' },
    { value: 'rb', label: 'R+B' },
    { value: 'gb', label: 'G+B' },
    { value: 'rgb', label: 'All' },
  ];

  protected readonly themeOptions: readonly { value: ThemeMode; label: string; icon: IconName }[] =
    [
      { value: 'system', label: 'System', icon: 'monitor' },
      { value: 'light', label: 'Light', icon: 'sun' },
      { value: 'dark', label: 'Dark', icon: 'moon' },
    ];

  protected readonly modeOptions: readonly { value: RenderMode; label: string }[] = [
    { value: 'mono', label: 'Mono' },
    { value: 'vergence', label: 'Vergence' },
    { value: 'align', label: 'Align' },
    { value: 'paired', label: 'Paired' },
    { value: 'manual', label: 'Manual' },
  ];

  /** Static layout (percent within a square box) of the 13 clock-grid cells. */
  protected readonly gridCells: readonly {
    index: number;
    left: number;
    top: number;
    label: string;
  }[] = Array.from({ length: EYE_GRID_CELLS }, (_, i) => {
    const o = eyeGridOffset(i, 38, 0);
    return { index: i, left: 50 + o.dx, top: 50 + o.dy, label: i === 0 ? 'C' : String(i) };
  });

  protected readonly lock = signal<Lock>('none');
  protected readonly rotationLock = signal(false);

  protected readonly color = computed(() => this.state().color);
  protected readonly hex = computed(() => rgbToHex(this.color()));
  protected readonly brightnessPct = computed(() => Math.round(this.state().brightness * 100));
  protected readonly radiusPct = computed(() => Math.round(this.state().shape.radius * 100));
  protected readonly xPct = computed(() => Math.round(this.state().shape.x * 100));
  protected readonly yPct = computed(() => Math.round(this.state().shape.y * 100));
  protected readonly wavelength = computed(() => Math.round(this.state().wavelengthNm ?? 580));
  protected readonly usingWavelength = computed(() => this.state().source === 'wavelength');
  protected readonly flickerHz = computed(() => this.state().flickerHz);
  protected readonly flickerRisk = computed<'none' | 'caution' | 'high'>(() => {
    const hz = this.flickerHz();
    if (hz <= 0) return 'none';
    if (hz >= this.riskBand.min && hz <= this.riskBand.max) return 'high';
    return 'caution';
  });
  protected readonly previewDiameterPx = computed(() =>
    Math.round(this.state().shape.radius * PREVIEW_H),
  );

  // ---- v2 stimulus-depth reads ----
  protected readonly mode = computed<RenderMode>(() => this.state().mode ?? 'mono');
  protected readonly isStereo = computed(() => this.mode() !== 'mono');
  protected readonly leftPositions = computed(() => this.state().left?.positions ?? 0);
  protected readonly rightPositions = computed(() => this.state().right?.positions ?? 0);
  protected readonly leftRotation = computed(() => Math.round(this.state().left?.rotationDeg ?? 0));
  protected readonly rightRotation = computed(() =>
    Math.round(this.state().right?.rotationDeg ?? 0),
  );
  protected readonly aperturePct = computed(() =>
    Math.round((this.state().aperture ?? 0.12) * 100),
  );
  protected readonly eyeDistancePct = computed(() =>
    Math.round((this.state().eyeDistance ?? 0) * 100),
  );

  protected readonly abColor = computed<Rgb>(
    () => this.state().background?.color ?? { r: 0, g: 0, b: 0 },
  );
  protected readonly abHex = computed(() => rgbToHex(this.abColor()));
  protected readonly abHz = computed(() => this.state().background?.hz ?? 0);
  protected readonly abRisk = computed<'none' | 'caution' | 'high'>(() => {
    const hz = this.abHz();
    if (hz <= 0) return 'none';
    if (hz >= this.riskBand.min && hz <= this.riskBand.max) return 'high';
    return 'caution';
  });

  // ---- KITT sweep reads ----
  protected readonly sweepHz = computed(() => this.state().sweep?.hz ?? 0);
  protected readonly sweepAxis = computed<SweepAxis>(() => this.state().sweep?.axis ?? 'x');
  protected readonly sweepRangePct = computed(() =>
    Math.round((this.state().sweep?.range ?? 0.3) * 100),
  );
  protected readonly sweeping = computed(() => this.sweepHz() > 0);

  // ---- Echo-back delivery confirmation ----
  /** The headset has confirmed rendering at least as recent a frame as we last sent. */
  protected readonly rendered = computed(
    () =>
      this.control.lastRenderedTs() > 0 &&
      this.control.lastRenderedTs() >= this.control.lastSentTs(),
  );
  protected readonly roundTripMs = computed(() => this.control.roundTripMs());
  protected readonly hasRenderConfirmation = computed(() => this.control.lastRenderedTs() > 0);

  /** Two-pane preview dots, mirroring the client renderer's stereo geometry. */
  protected readonly previewPanes = computed<{ left: PreviewDot[]; right: PreviewDot[] } | null>(
    () => {
      if (!this.isStereo()) return null;
      const ring = this.state().shape.radius * 38;
      const size = Math.max(4, (this.state().aperture ?? 0.12) * PREVIEW_H);
      const shift = (this.state().eyeDistance ?? 0) * 25;
      const build = (positions: number, rot: number, dir: number): PreviewDot[] => {
        const dots: PreviewDot[] = [];
        for (let i = 0; i < EYE_GRID_CELLS; i++) {
          if ((positions & (1 << i)) === 0) continue;
          const o = eyeGridOffset(i, ring, rot);
          dots.push({ left: 50 + dir * shift + o.dx, top: 50 + o.dy, size });
        }
        return dots;
      };
      return {
        left: build(this.leftPositions(), this.leftRotation(), -1),
        right: build(this.rightPositions(), this.rightRotation(), 1),
      };
    },
  );

  // ---- Terms of use: a click-through the operator accepts before the first
  //      session, remembered per browser until TERMS_VERSION changes. ----
  protected readonly terms = TERMS;
  protected readonly termsAccepted = signal(loadTermsAccepted());

  setTermsAccepted(accepted: boolean): void {
    this.termsAccepted.set(accepted);
    saveTermsAccepted(accepted);
  }

  start(): void {
    if (!this.termsAccepted()) return;
    void this.control.startSession();
  }

  // ---- Session badge: collapse the connect card into the header badge once a
  //      client connects; the badge then opens a popover with session details. ----
  protected readonly sessionInfoOpen = signal(false);
  /** open → collapsing (suck-into-badge animation) → collapsed (card unmounted). */
  protected readonly cardPhase = signal<'open' | 'collapsing' | 'collapsed'>('open');
  private collapseTimer?: ReturnType<typeof setTimeout>;
  private readonly cardEl = viewChild<ElementRef<HTMLElement>>('cardEl');
  private readonly badgeEl = viewChild<ElementRef<HTMLElement>>('badgeEl');
  private readonly previewEl = viewChild<ElementRef<HTMLElement>>('previewEl');
  /** Keep the collapse animation duration in one place (CSS + the unmount timer). */
  private static readonly COLLAPSE_MS = 480;

  private readonly _collapseOnConnect = effect(() => {
    const connected = this.control.clientConnected();
    if (!connected) {
      // Client gone (or new/ended session): bring the card back, close popover.
      clearTimeout(this.collapseTimer);
      if (this.cardPhase() === 'collapsed') {
        // Smoothly shrink the preview back as the card re-expands beside it.
        this.flipPreview(() => this.cardPhase.set('open'));
      } else {
        this.cardPhase.set('open');
      }
      this.sessionInfoOpen.set(false);
      return;
    }
    if (this.cardPhase() !== 'open') return; // already collapsing/collapsed
    const reduceMotion =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      this.cardPhase.set('collapsed'); // skip the animation entirely
      return;
    }
    this.aimCardAtBadge();
    this.cardPhase.set('collapsing');
    clearTimeout(this.collapseTimer);
    // After the card finishes flying into the badge, unmount it and let the
    // preview grow smoothly into the freed space (FLIP).
    this.collapseTimer = setTimeout(
      () => this.flipPreview(() => this.cardPhase.set('collapsed')),
      App.COLLAPSE_MS,
    );
  });

  /**
   * FLIP the preview around a layout change: measure its box, run `mutate`
   * (which unmounts/remounts the card and reflows the preview), then play the
   * preview from its old box to the new one so it expands/shrinks smoothly
   * instead of snapping. Works for both the side-by-side and stacked layouts.
   */
  private flipPreview(mutate: () => void): void {
    const el = this.previewEl()?.nativeElement;
    const reduceMotion =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!el || reduceMotion) {
      mutate();
      return;
    }
    const first = el.getBoundingClientRect();
    mutate();
    // Two frames so Angular's zoneless render has flushed before we measure.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const last = el.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        const sx = last.width ? first.width / last.width : 1;
        const sy = last.height ? first.height / last.height : 1;
        if (
          Math.abs(dx) < 1 &&
          Math.abs(dy) < 1 &&
          Math.abs(sx - 1) < 0.01 &&
          Math.abs(sy - 1) < 0.01
        ) {
          return; // nothing actually moved
        }
        el.style.transformOrigin = 'top left';
        el.style.transition = 'none';
        el.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
        const cleanup = () => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.transformOrigin = '';
          el.removeEventListener('transitionend', cleanup);
        };
        requestAnimationFrame(() => {
          el.style.transition = 'transform 0.4s cubic-bezier(0.22, 1, 0.36, 1)';
          el.style.transform = '';
          el.addEventListener('transitionend', cleanup);
        });
      }),
    );
  }

  /**
   * Point the collapse straight at the header badge (FLIP-style): measure the
   * card→badge center delta and expose it as CSS vars the keyframe consumes, so
   * the card shrinks to a point *at the badge* rather than a fixed guess.
   */
  private aimCardAtBadge(): void {
    const card = this.cardEl()?.nativeElement;
    const badge = this.badgeEl()?.nativeElement;
    if (!card || !badge) return;
    const c = card.getBoundingClientRect();
    const b = badge.getBoundingClientRect();
    const dx = b.left + b.width / 2 - (c.left + c.width / 2);
    const dy = b.top + b.height / 2 - (c.top + c.height / 2);
    card.style.setProperty('--suck-x', `${Math.round(dx)}px`);
    card.style.setProperty('--suck-y', `${Math.round(dy)}px`);
  }

  toggleSessionInfo(): void {
    this.sessionInfoOpen.update((v) => !v);
  }

  closeSessionInfo(): void {
    this.sessionInfoOpen.set(false);
  }

  /** Host the client is served from (e.g. `join.lumessa.xyz`), derived from the
      server-issued join URL so dev and prod each show the right address. */
  protected readonly joinHost = computed(() => {
    const url = this.control.session()?.joinUrl;
    if (!url) return '';
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  });

  /** Pre-filled "email the join link" mailto, so an operator can send the
      client device a one-tap invite (link + code + a line of instructions). */
  protected readonly mailtoHref = computed(() => {
    const s = this.control.session();
    if (!s) return '';
    const subject = 'Join my Lumessa session';
    const body =
      `Open this link on the device you'll use as the screen:\n\n${s.joinUrl}\n\n` +
      `Or go to ${this.joinHost()} and enter this code: ${s.code}`;
    return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });

  /** Transient "Copied ✓" feedback on the join-link copy button. */
  protected readonly copied = signal(false);
  private copiedTimer?: ReturnType<typeof setTimeout>;

  async copyLink(): Promise<void> {
    const url = this.control.session()?.joinUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.copied.set(true);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(false), 2000);
    } catch {
      // Clipboard blocked (e.g. non-secure context) — link stays selectable.
    }
  }

  setTheme(mode: ThemeMode): void {
    this.theme.set(mode);
  }

  setLock(lock: Lock): void {
    this.lock.set(lock);
  }

  setPreset(rgb: Rgb): void {
    this.control.update({ color: rgb, source: 'rgb', wavelengthNm: undefined });
  }

  onHexInput(value: string): void {
    const rgb = hexToRgb(value);
    if (rgb) this.control.update({ color: rgb, source: 'rgb', wavelengthNm: undefined });
  }

  onChannel(ch: Channel, value: string): void {
    const v = clampChannel(Number(value));
    const linked = LOCK_SETS[this.lock()];
    const next: Rgb = { ...this.color() };
    if (linked.includes(ch)) {
      for (const k of linked) next[k] = v;
    } else {
      next[ch] = v;
    }
    this.control.update({ color: next, source: 'rgb', wavelengthNm: undefined });
  }

  /** ±1 nudge on an RGB channel, honoring the active channel lock. */
  stepChannel(ch: Channel, delta: number): void {
    this.onChannel(ch, String(this.color()[ch] + delta));
  }

  onWavelength(value: string): void {
    const nm = Number(value);
    this.control.update({ source: 'wavelength', wavelengthNm: nm, color: wavelengthToRgb(nm) });
  }

  /** ±1 nm nudge on the wavelength, clamped to the visible band. */
  stepWavelength(delta: number): void {
    const nm = Math.max(
      this.limits.wavelengthNm.min,
      Math.min(this.limits.wavelengthNm.max, this.wavelength() + delta),
    );
    this.onWavelength(String(nm));
  }

  // ---- In-session color memory slots ----

  /** Stash the current color into the next slot (round-robin over M1–M4). */
  saveColor(): void {
    const slots = this.memory().slice();
    slots[this.nextSlot] = { ...this.color() };
    this.memory.set(slots);
    this.nextSlot = (this.nextSlot + 1) % MEMORY_SLOTS;
  }

  /** Recall a stored slot as the current color (no-op for an empty slot). */
  recallSlot(index: number): void {
    const rgb = this.memory()[index];
    if (rgb) this.setPreset(rgb);
  }

  onBrightness(value: string): void {
    this.control.update({ brightness: Number(value) / 100 });
  }

  onRadius(value: string): void {
    this.control.update({ shape: { ...this.state().shape, radius: Number(value) / 100 } });
  }

  onX(value: string): void {
    this.control.update({ shape: { ...this.state().shape, x: Number(value) / 100 } });
  }

  onY(value: string): void {
    this.control.update({ shape: { ...this.state().shape, y: Number(value) / 100 } });
  }

  center(): void {
    this.control.update({ shape: { ...this.state().shape, x: 0.5, y: 0.5 } });
  }

  onFlicker(value: string): void {
    this.control.update({ flickerHz: Number(value) });
  }

  stopFlicker(): void {
    this.control.update({ flickerHz: 0 });
  }

  // ---- v2 stimulus-depth handlers ----

  setMode(mode: RenderMode): void {
    this.control.update(MODE_PRESETS[mode]);
  }

  isCellOn(eye: Eye, index: number): boolean {
    const positions = eye === 'left' ? this.leftPositions() : this.rightPositions();
    return (positions & (1 << index)) !== 0;
  }

  toggleCell(eye: Eye, index: number): void {
    const bit = 1 << index;
    // Paired mode mirrors every toggle to both eyes.
    if (this.mode() === 'paired') {
      const next = this.leftPositions() ^ bit;
      this.control.update({
        left: { positions: next, rotationDeg: this.leftRotation() },
        right: { positions: next, rotationDeg: this.rightRotation() },
      });
      return;
    }
    const cur = eye === 'left' ? this.leftPositions() : this.rightPositions();
    const field = {
      positions: cur ^ bit,
      rotationDeg: eye === 'left' ? this.leftRotation() : this.rightRotation(),
    };
    this.control.update(eye === 'left' ? { left: field } : { right: field });
  }

  onRotation(eye: Eye, value: string): void {
    const deg = Number(value);
    if (this.rotationLock()) {
      this.control.update({
        left: { positions: this.leftPositions(), rotationDeg: deg },
        right: { positions: this.rightPositions(), rotationDeg: deg },
      });
      return;
    }
    const field = {
      positions: eye === 'left' ? this.leftPositions() : this.rightPositions(),
      rotationDeg: deg,
    };
    this.control.update(eye === 'left' ? { left: field } : { right: field });
  }

  setRotationLock(on: boolean): void {
    this.rotationLock.set(on);
    if (on) {
      // Snap the left eye to the right eye's rotation when locking.
      this.control.update({
        left: { positions: this.leftPositions(), rotationDeg: this.rightRotation() },
      });
    }
  }

  onAperture(value: string): void {
    this.control.update({ aperture: Number(value) / 100 });
  }

  onEyeDistance(value: string): void {
    this.control.update({ eyeDistance: Number(value) / 100 });
  }

  onAbColor(value: string): void {
    const rgb = hexToRgb(value);
    if (rgb) this.control.update({ background: { color: rgb, hz: this.abHz() } });
  }

  onAbHz(value: string): void {
    this.control.update({ background: { color: this.abColor(), hz: Number(value) } });
  }

  stopAb(): void {
    this.control.update({ background: { color: this.abColor(), hz: 0 } });
  }

  // ---- KITT sweep handlers ----

  onSweepHz(value: string): void {
    this.control.update({
      sweep: { hz: Number(value), axis: this.sweepAxis(), range: this.sweepRangePct() / 100 },
    });
  }

  setSweepAxis(axis: SweepAxis): void {
    this.control.update({
      sweep: { hz: this.sweepHz(), axis, range: this.sweepRangePct() / 100 },
    });
  }

  onSweepRange(value: string): void {
    this.control.update({
      sweep: { hz: this.sweepHz(), axis: this.sweepAxis(), range: Number(value) / 100 },
    });
  }

  stopSweep(): void {
    this.control.update({
      sweep: { hz: 0, axis: this.sweepAxis(), range: this.sweepRangePct() / 100 },
    });
  }

  // ---- View density / collapse (delegates to ViewService) ----

  toggleCompact(): void {
    this.view.toggleCompact();
  }

  toggleCard(id: CardId): void {
    this.view.toggleCard(id);
  }

  collapseAll(): void {
    this.view.collapseAll();
  }

  expandAll(): void {
    this.view.expandAll();
  }
}
