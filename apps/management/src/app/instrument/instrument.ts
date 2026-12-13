import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import type { Rgb } from '@lumessa/protocol';
import { ControllerBase, type Channel, type Eye } from '../controller-base';
import { QrCode } from '../qr-code';
import { Icon } from '../icon';
import { RovingRadiogroup } from '../radiogroup.directive';
import { SpectrumRuler } from './spectrum-ruler';
import { RotaryKnob } from './rotary-knob';
import { Eyepieces } from './eyepieces';
import { PositionPlate } from './position-plate';
import { LookNotice } from './look-notice';

type Region = 'color' | 'light' | 'position' | 'stereo' | 'effects';

/**
 * The instrument look (the default): a light machined-aluminum instrument face
 * with a graduated spectrum ruler, a binocular eyepiece preview, engraved
 * control regions instead of cards, and small black dot-matrix displays.
 * Shares every state read and action with the classic look via ControllerBase.
 */
@Component({
  selector: 'app-instrument',
  imports: [
    QrCode,
    Icon,
    RovingRadiogroup,
    SpectrumRuler,
    RotaryKnob,
    Eyepieces,
    PositionPlate,
    LookNotice,
  ],
  templateUrl: './instrument.html',
  styleUrl: './instrument.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstrumentView extends ControllerBase {
  protected readonly channels: readonly { key: Channel; letter: string; name: string }[] = [
    { key: 'r', letter: 'R', name: 'Red' },
    { key: 'g', letter: 'G', name: 'Green' },
    { key: 'b', letter: 'B', name: 'Blue' },
  ];

  protected readonly eyeNames: readonly Eye[] = ['left', 'right'];

  protected readonly regions: readonly { id: Region; label: string }[] = [
    { id: 'color', label: 'Color' },
    { id: 'light', label: 'Light' },
    { id: 'position', label: 'Position' },
    { id: 'stereo', label: 'Stereo' },
    { id: 'effects', label: 'Effects' },
  ];

  /** Where the high-risk band sits on a 0–60 Hz scale, as fractions for the hatching. */
  protected readonly bandStart = this.riskBand.min / this.limits.flickerHz.max;
  protected readonly bandEnd = this.riskBand.max / this.limits.flickerHz.max;

  protected readonly qrOpen = signal(false);

  protected readonly modeLabel = computed(
    () => this.modeOptions.find((o) => o.value === this.mode())?.label ?? 'Mono',
  );

  isPreset(rgb: Rgb): boolean {
    const c = this.color();
    return c.r === rgb.r && c.g === rgb.g && c.b === rgb.b;
  }

  hzLabel(hz: number): string {
    return hz > 0 ? `${hz} Hz` : 'Off';
  }

  setPosition(pos: { x: number; y: number }): void {
    this.control.update({ shape: { ...this.state().shape, ...pos } });
  }

  toggleQr(): void {
    this.qrOpen.update((v) => !v);
  }

  /** Phone jump row: bring a control region into view below the pinned preview. */
  jump(id: Region): void {
    const reduceMotion =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById(`region-${id}`)
      ?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  hourLabel(index: number): string {
    return index === 0 ? 'center' : `${index} o'clock`;
  }
}
