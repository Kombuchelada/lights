import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { App } from './app';
import { ClassicView } from './classic/classic';
import { InstrumentView } from './instrument/instrument';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear(); // each test starts as a first visit in a fresh browser
    await TestBed.configureTestingModule({
      imports: [App, ClassicView, InstrumentView],
      providers: [provideHttpClient()],
    }).compileComponents();
  });

  it('opens in the instrument look with a one-time notice, and remembers a switch to classic', async () => {
    // A page load: a fresh root injector, so LookService re-reads localStorage.
    const load = async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [App],
        providers: [provideHttpClient()],
      }).compileComponents();
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    };
    const press = (el: HTMLElement, name: string) =>
      Array.from(el.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === name)!
        .click();
    const look = (el: HTMLElement) =>
      el.querySelector('app-classic')
        ? 'classic'
        : el.querySelector('app-instrument') && 'instrument';
    const noticeShown = (el: HTMLElement) => el.querySelector('app-look-notice') !== null;

    // "Keep the new look" closes the notice for good.
    let el = await load();
    expect([look(el), noticeShown(el)]).toEqual(['instrument', true]);
    press(el, 'Keep the new look');
    el = await load();
    expect([look(el), noticeShown(el)]).toEqual(['instrument', false]);

    // "Switch to classic" swaps the look, and the choice survives a reload.
    localStorage.clear();
    el = await load();
    press(el, 'Switch to classic');
    el = await load();
    expect([look(el), noticeShown(el)]).toEqual(['classic', false]);
  });

  it('starts a session only once the current terms are accepted, remembered per browser', async () => {
    localStorage.removeItem('lumessa.termsAccepted');
    let el!: HTMLElement;
    const render = async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      fixture.detectChanges();
      el = fixture.nativeElement as HTMLElement;
      return fixture;
    };
    const startButton = () =>
      Array.from(el.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Start session',
      )!;

    const fixture = await render();
    expect(startButton().disabled).toBe(true);

    el.querySelector<HTMLInputElement>('.terms-accept input')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(startButton().disabled).toBe(false);

    await render(); // a reload in the same browser
    expect(startButton().disabled).toBe(false);

    // Acceptance of an older terms version doesn't carry over.
    localStorage.setItem('lumessa.termsAccepted', JSON.stringify({ version: '2000-01-01' }));
    await render();
    expect(startButton().disabled).toBe(true);
  });

  it('reflects the compact toggle onto the shell class', async () => {
    const fixture = TestBed.createComponent(ClassicView);
    await fixture.whenStable();
    const shell = (fixture.nativeElement as HTMLElement).querySelector('.shell')!;
    expect(shell.classList.contains('compact')).toBe(false);

    (fixture.componentInstance as unknown as { toggleCompact(): void }).toggleCompact();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(shell.classList.contains('compact')).toBe(true);
  });

  it('gives a radiogroup a single tab stop and moves selection with arrow keys', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const group = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="radiogroup"][aria-label="Theme"]',
    )!;
    const radios = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'));
    // Theme defaults to "system" (first option): it is the lone tab stop.
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);

    radios[0].focus();
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await fixture.whenStable();
    fixture.detectChanges();

    // Selection followed focus to the second option ("light").
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
  });

  it('classifies flicker risk by frequency band', () => {
    const fixture = TestBed.createComponent(InstrumentView);
    const app = fixture.componentInstance as unknown as {
      onFlicker(v: string): void;
      flickerRisk(): 'none' | 'caution' | 'high';
    };
    app.onFlicker('0');
    expect(app.flickerRisk()).toBe('none');
    app.onFlicker('8');
    expect(app.flickerRisk()).toBe('caution');
    app.onFlicker('20');
    expect(app.flickerRisk()).toBe('high');
  });

  it('toggles eye-grid cells as a bitmask, independently per eye in manual mode', () => {
    const fixture = TestBed.createComponent(InstrumentView);
    const app = fixture.componentInstance as unknown as {
      setMode(m: string): void;
      toggleCell(eye: 'left' | 'right', i: number): void;
      isCellOn(eye: 'left' | 'right', i: number): boolean;
      leftPositions(): number;
    };
    app.setMode('manual');
    app.toggleCell('left', 0); // center
    app.toggleCell('left', 3); // 3 o'clock
    expect(app.isCellOn('left', 0)).toBe(true);
    expect(app.isCellOn('left', 3)).toBe(true);
    expect(app.isCellOn('right', 3)).toBe(false); // right eye untouched
    expect(app.leftPositions()).toBe((1 << 0) | (1 << 3));

    app.toggleCell('left', 0); // toggling off clears just that bit
    expect(app.isCellOn('left', 0)).toBe(false);
    expect(app.isCellOn('left', 3)).toBe(true);
  });

  it('mirrors eye-grid toggles to both eyes in paired mode', () => {
    const fixture = TestBed.createComponent(InstrumentView);
    const app = fixture.componentInstance as unknown as {
      setMode(m: string): void;
      toggleCell(eye: 'left' | 'right', i: number): void;
      isCellOn(eye: 'left' | 'right', i: number): boolean;
    };
    app.setMode('paired');
    app.toggleCell('right', 6); // 6 o'clock, clicked on the right grid
    expect(app.isCellOn('right', 6)).toBe(true);
    expect(app.isCellOn('left', 6)).toBe(true); // mirrored to the left eye
  });

  it('moves locked channels together, including on a ±1 fine-step', () => {
    const fixture = TestBed.createComponent(InstrumentView);
    const app = fixture.componentInstance as unknown as {
      setPreset(rgb: { r: number; g: number; b: number }): void;
      setLock(l: string): void;
      stepChannel(c: string, d: number): void;
      control: { state(): { color: { r: number; g: number; b: number } } };
    };
    app.setPreset({ r: 100, g: 50, b: 10 });
    app.stepChannel('r', 1);
    expect(app.control.state().color.r).toBe(101);

    app.setLock('rg');
    app.stepChannel('r', -1); // both R and G move with the lock
    const color = app.control.state().color;
    expect(color.r).toBe(100);
    expect(color.g).toBe(100);
    expect(color.b).toBe(10); // blue unlocked
  });

  it('stashes and recalls colors in round-robin memory slots', () => {
    const fixture = TestBed.createComponent(InstrumentView);
    const app = fixture.componentInstance as unknown as {
      setPreset(rgb: { r: number; g: number; b: number }): void;
      saveColor(): void;
      recallSlot(i: number): void;
      memory(): readonly ({ r: number; g: number; b: number } | null)[];
      control: { state(): { color: { r: number; g: number; b: number } } };
    };
    app.setPreset({ r: 10, g: 20, b: 30 });
    app.saveColor(); // → slot 0
    app.setPreset({ r: 200, g: 0, b: 0 });
    expect(app.memory()[0]).toEqual({ r: 10, g: 20, b: 30 });
    expect(app.memory()[1]).toBeNull();

    app.recallSlot(0); // restores the stashed color
    expect(app.control.state().color).toEqual({ r: 10, g: 20, b: 30 });

    app.recallSlot(1); // empty slot is a no-op
    expect(app.control.state().color).toEqual({ r: 10, g: 20, b: 30 });

    for (const r of [1, 2, 3]) {
      app.setPreset({ r, g: 0, b: 0 });
      app.saveColor(); // → slots 1, 2, 3
    }
    app.setPreset({ r: 4, g: 0, b: 0 });
    app.saveColor(); // fifth save wraps and overwrites slot 0
    expect(app.memory().map((c) => c?.r)).toEqual([4, 1, 2, 3]);
  });

  it('converts a picked wavelength to Bruton/Noah RGB, with falloff at the visible edges', () => {
    const fixture = TestBed.createComponent(InstrumentView);
    const app = fixture.componentInstance as unknown as {
      onWavelength(v: string): void;
      control: { state(): { source: string; color: { r: number; g: number; b: number } } };
    };
    // Expected values hand-derived from the published algorithm (gamma 0.8).
    const cases: [string, { r: number; g: number; b: number }][] = [
      ['380', { r: 97, g: 0, b: 97 }], // violet edge: 0.3 intensity falloff
      ['460', { r: 0, g: 123, b: 255 }], // blue
      ['520', { r: 54, g: 255, b: 0 }], // green
      ['700', { r: 168, g: 0, b: 0 }], // red, before the far-red falloff
      ['780', { r: 2, g: 0, b: 0 }], // red edge: 0.3 intensity falloff
    ];
    for (const [nm, rgb] of cases) {
      app.onWavelength(nm);
      expect(app.control.state().source).toBe('wavelength');
      expect(app.control.state().color, `${nm} nm`).toEqual(rgb);
    }
  });

  it('drives the KITT sweep and stops it without losing axis/range', () => {
    const fixture = TestBed.createComponent(InstrumentView);
    const app = fixture.componentInstance as unknown as {
      onSweepHz(v: string): void;
      setSweepAxis(a: 'x' | 'y'): void;
      onSweepRange(v: string): void;
      stopSweep(): void;
      sweeping(): boolean;
      sweepAxis(): 'x' | 'y';
      sweepRangePct(): number;
    };
    app.onSweepHz('2');
    app.setSweepAxis('y');
    app.onSweepRange('40');
    expect(app.sweeping()).toBe(true);
    expect(app.sweepAxis()).toBe('y');
    expect(app.sweepRangePct()).toBe(40);

    app.stopSweep(); // rate → 0, but axis/range persist for a quick restart
    expect(app.sweeping()).toBe(false);
    expect(app.sweepAxis()).toBe('y');
    expect(app.sweepRangePct()).toBe(40);
  });
});
