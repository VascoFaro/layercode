import type { GeneratorConfig } from '../src/core/config';
import type { IRDocument } from '../src/core/ir';
import { doc, flex, node, pad, resetIds, text } from './builders';

/** A toolbar whose design buttons are mapped to a custom component. */
export function mappedFixture(): IRDocument {
  resetIds();
  const btn = (label: string) =>
    node(
      'Button/Primary',
      'board',
      {
        w: 100,
        h: 40,
        fill: '#1a73e8',
        layout: flex({ justifyContent: 'center', alignItems: 'center' }),
      },
      [text('Label', label, { color: '#ffffff' })],
    );
  return doc(
    node('Toolbar', 'board', { w: 300, h: 56, layout: flex({ columnGap: 8, padding: pad(8) }) }, [
      btn('Save'),
      btn('Publish'),
    ]),
  );
}

mappedFixture.config = (base: GeneratorConfig): Partial<GeneratorConfig> => ({
  mappings: [
    {
      designComponent: 'Button/*',
      selector: 'app-button',
      inputs: { variant: 'primary', size: 2 },
      outputs: { clicked: 'action' },
      import: { symbol: 'ButtonComponent', from: '../ui/button.component' },
      projectText: true,
    },
  ],
  importPolicy: base.importPolicy,
});
