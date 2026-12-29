import {
  DEFAULT_CONFIG,
  profileConfig,
  type AngularMajor,
  type GeneratorConfig,
} from '../src/core/config';
import { generate } from '../src/core/generate';
import { fixtureNames, fixtures } from '../tests/fixtures';
import { mappedFixture } from '../tests/mapped';
import { boundConfig } from '../tests/bound';
import { interactionFixtureNames, interactionFixtures } from '../tests/interaction-fixtures';
import { realWorldFixtureNames, realWorldFixtures } from '../tests/realworld-fixtures';

export interface CompatCase {
  id: string;
  files: { path: string; content: string }[];
}

const STUB_BUTTON = `import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-button',
  standalone: true,
  template: '<button type="button" (click)="clicked.emit()"><ng-content /></button>',
})
export class ButtonComponent {
  @Input() variant = 'primary';
  @Input() size = 1;
  @Output() readonly clicked = new EventEmitter<void>();
}
`;

const STUB_STOCK_SERVICE = `import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class StockService {
  list(): Observable<never[]> {
    return of([]);
  }
}
`;

const variants: { suffix: string; patch: Partial<GeneratorConfig> }[] = [
  { suffix: 'plain', patch: {} },
  { suffix: 'forms-signals', patch: { reactiveForms: true, signals: true } },
  {
    suffix: 'css-directives',
    patch: { styleFormat: 'css', controlFlow: 'directives', quote: 'double', indent: 4 },
  },
];

export function buildCases(angularMajor: AngularMajor = 18): {
  cases: CompatCase[];
  stubs: { path: string; content: string }[];
} {
  const cases: CompatCase[] = [];
  const skip = new Set(['empty-board']);
  for (const arch of ['ngmodule', 'standalone'] as const) {
    for (const v of variants) {
      const config: GeneratorConfig = {
        ...profileConfig(arch, DEFAULT_CONFIG),
        ...v.patch,
        angularMajor,
      };
      for (const name of fixtureNames) {
        if (skip.has(name) && v.suffix !== 'plain') continue;
        const r = generate({ document: fixtures[name]!(), config });
        const id = `${name}--${arch}--${v.suffix}`;
        cases.push({
          id,
          files: r.files.map((f) => ({ path: `${id}/${f.path}`, content: f.content })),
        });
      }
      const bound = generate({
        document: fixtures['inventory-list']!(),
        config: boundConfig(config),
      });
      const boundId = `bound-inventory--${arch}--${v.suffix}`;
      cases.push({
        id: boundId,
        files: bound.files.map((f) => ({ path: `${boundId}/${f.path}`, content: f.content })),
      });
      for (const [label, integration] of [
        ['generated', { strategy: 'generated-service', operation: 'listStock' }],
        [
          'existing',
          {
            strategy: 'existing-service',
            serviceClass: 'StockService',
            serviceImport: '../ui/stock.service',
            serviceMethod: 'list',
          },
        ],
      ] as const) {
        const cfg = boundConfig({ ...config, mode: 'component' }, { integration });
        const r = generate({ document: fixtures['inventory-list']!(), config: cfg });
        const cid = `integrated-${label}--${arch}--${v.suffix}`;
        cases.push({
          id: cid,
          files: r.files.map((f) => ({ path: `${cid}/${f.path}`, content: f.content })),
        });
      }
      // Interaction layer: the dedicated designs in both interactive modes, and every other
      // design in the functional mode, so that no recognised pattern breaks compilation.
      const interactive = (mode: 'functional' | 'events'): GeneratorConfig => ({
        ...config,
        interactions: { ...config.interactions, mode },
      });
      for (const name of interactionFixtureNames)
        for (const mode of ['functional', 'events'] as const) {
          const r = generate({ document: interactionFixtures[name]!(), config: interactive(mode) });
          const iid = `${name}-${mode}--${arch}--${v.suffix}`;
          cases.push({
            id: iid,
            files: r.files.map((f) => ({ path: `${iid}/${f.path}`, content: f.content })),
          });
        }
      // Designs shaped like real dashboards, in every interaction mode.
      for (const name of realWorldFixtureNames)
        for (const mode of ['presentation', 'events', 'functional'] as const) {
          const r = generate({
            document: realWorldFixtures[name]!(),
            config: { ...config, interactions: { ...config.interactions, mode } },
          });
          const rid = `${name}-${mode}--${arch}--${v.suffix}`;
          cases.push({
            id: rid,
            files: r.files.map((f) => ({ path: `${rid}/${f.path}`, content: f.content })),
          });
        }
      // Component mode: the collections arrive as inputs, so refreshes come from the host.
      for (const name of realWorldFixtureNames) {
        const r = generate({
          document: realWorldFixtures[name]!(),
          config: {
            ...config,
            mode: 'component',
            interactions: { ...config.interactions, mode: 'functional' },
          },
        });
        const rid = `${name}-component--${arch}--${v.suffix}`;
        cases.push({
          id: rid,
          files: r.files.map((f) => ({ path: `${rid}/${f.path}`, content: f.content })),
        });
      }
      // The same designs with the fluid layout, rendered on a narrow screen by the harness.
      for (const name of realWorldFixtureNames) {
        // Its own component name: Angular scopes styles by template, and the fixed twin of the
        // same design renders on the same page.
        const document = realWorldFixtures[name]!();
        const r = generate({
          document,
          componentName: `${document.root.name} fluid`,
          config: { ...interactive('functional'), responsive: 'fluid' },
        });
        const fid = `${name}-fluid--${arch}--${v.suffix}`;
        cases.push({
          id: fid,
          files: r.files.map((f) => ({ path: `${fid}/${f.path}`, content: f.content })),
        });
      }
      for (const name of fixtureNames) {
        if (skip.has(name)) continue;
        const r = generate({ document: fixtures[name]!(), config: interactive('functional') });
        const iid = `${name}-functional--${arch}--${v.suffix}`;
        cases.push({
          id: iid,
          files: r.files.map((f) => ({ path: `${iid}/${f.path}`, content: f.content })),
        });
      }
      const boundFunctional = generate({
        document: fixtures['inventory-list']!(),
        config: boundConfig(interactive('functional')),
      });
      const bfId = `bound-inventory-functional--${arch}--${v.suffix}`;
      cases.push({
        id: bfId,
        files: boundFunctional.files.map((f) => ({
          path: `${bfId}/${f.path}`,
          content: f.content,
        })),
      });
      const mapped = generate({
        document: mappedFixture(),
        config: { ...config, ...mappedFixture.config(config) },
      });
      const id = `mapped-button--${arch}--${v.suffix}`;
      cases.push({
        id,
        files: mapped.files.map((f) => ({ path: `${id}/${f.path}`, content: f.content })),
      });
    }
  }
  return {
    cases,
    stubs: [
      { path: 'ui/button.component.ts', content: STUB_BUTTON },
      { path: 'ui/stock.service.ts', content: STUB_STOCK_SERVICE },
    ],
  };
}
