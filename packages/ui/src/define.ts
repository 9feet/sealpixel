/** Registers every Sealpixel element. Import once for side effects. */
import type { EditLog, ExportResult, SealpixelError, SourceDescriptor } from '@sealpixel/core';
import { SealpixelButton } from './components/sealpixel-button.js';
import { SealpixelEditor } from './components/sealpixel-editor.js';
import { SealpixelNav } from './components/sealpixel-nav.js';
import { SealpixelSlider } from './components/sealpixel-slider.js';
import { SealpixelStage } from './components/sealpixel-stage.js';
import { SealpixelStepper } from './components/sealpixel-stepper.js';
import { SealpixelToolbar } from './components/sealpixel-toolbar.js';

const elements: [string, CustomElementConstructor][] = [
  ['sealpixel-button', SealpixelButton],
  ['sealpixel-slider', SealpixelSlider],
  ['sealpixel-stepper', SealpixelStepper],
  ['sealpixel-stage', SealpixelStage],
  ['sealpixel-toolbar', SealpixelToolbar],
  ['sealpixel-nav', SealpixelNav],
  ['sealpixel-editor', SealpixelEditor],
];

export function defineSealpixelElements(): void {
  if (typeof customElements === 'undefined') return;
  for (const [name, ctor] of elements) {
    if (!customElements.get(name)) customElements.define(name, ctor);
  }
}

defineSealpixelElements();

declare global {
  interface HTMLElementTagNameMap {
    'sealpixel-editor': SealpixelEditor;
    'sealpixel-stage': SealpixelStage;
    'sealpixel-toolbar': SealpixelToolbar;
    'sealpixel-nav': SealpixelNav;
    'sealpixel-slider': SealpixelSlider;
    'sealpixel-stepper': SealpixelStepper;
    'sealpixel-button': SealpixelButton;
  }

  // The events of <sealpixel-editor>. They bubble, so a listener on any
  // element gets the typed `detail`.
  interface HTMLElementEventMap {
    'sealpixel:ready': CustomEvent<undefined>;
    'sealpixel:load': CustomEvent<SourceDescriptor>;
    'sealpixel:change': CustomEvent<{ log: EditLog; index: number }>;
    'sealpixel:process': CustomEvent<ExportResult>;
    // A SealpixelError when the editor knows the cause. Otherwise the error as
    // thrown, such as a failed import() of a plugin tool. Test with instanceof.
    'sealpixel:error': CustomEvent<SealpixelError | Error>;
  }
}
