import { Builder, type BuildOutput, type ResolvedMode } from './build';
import type { GeneratorConfig } from './config';
import { emitHtml } from './emit-html';
import { emitStyles } from './emit-style';
import { emitModels } from './models';
import { emitIntegration } from './emit-integration';
import { emitComponent, emitModule, emitSpec, resolveNames, type Names } from './emit-ts';
import { dedupeFindings, sortFindings, type Finding } from './findings';
import type { IRDocument } from './ir';
import { analyzeQuality } from './quality';
import { applyInteractions, type InteractionCandidate } from './interactions';
import { safeBlockName } from './registry';

export type FileRole =
  | 'template'
  | 'style'
  | 'component'
  | 'module'
  | 'spec'
  | 'model'
  | 'integration'
  | 'integration-spec'
  | 'integration-template';

export interface GeneratedFile {
  path: string;
  content: string;
  language: 'html' | 'scss' | 'css' | 'typescript';
  role: FileRole;
}

export interface GenerationResult {
  names: Names;
  mode: ResolvedMode;
  files: GeneratedFile[];
  findings: Finding[];
  /** Interactions available for the selection and the ids that were generated. */
  interactions: {
    mode: GeneratorConfig['interactions']['mode'];
    candidates: InteractionCandidate[];
    applied: string[];
  };
  stats: { nodes: number; classes: number; inputs: number; outputs: number; hiddenSkipped: number };
}

export interface GenerateRequest {
  document: IRDocument;
  config: GeneratorConfig;
  /** Optional user-supplied component name; defaults to the root layer name. */
  componentName?: string;
}

function countNodes(n: IRDocument['root']): number {
  return 1 + n.children.reduce((a, c) => a + countNodes(c), 0);
}

export function defaultComponentName(doc: IRDocument): string {
  return safeBlockName(doc.root.name);
}

/** Pure, deterministic generation: same document and configuration always yield identical files. */
export function generate(req: GenerateRequest): GenerationResult {
  const { document, config } = req;
  const block = safeBlockName(req.componentName?.trim() || document.root.name);
  const names = resolveNames(block, config);
  const builder = new Builder(document, config, block, names.className);
  const out: BuildOutput = builder.build();
  const { code, candidates } = applyInteractions(document, out, config, names);
  out.rules.push(...code.rules);

  const integration = emitIntegration(out, names, config);
  const files: GeneratedFile[] = [
    {
      path: names.files.component,
      content: emitComponent(out, names, config, code),
      language: 'typescript',
      role: 'component',
    },
    {
      path: names.files.template,
      content: emitHtml(out.root, config),
      language: 'html',
      role: 'template',
    },
    {
      path: names.files.style,
      content: emitStyles(out.rules, out.tokens, block, config, { hidden: code.usesHidden }),
      language: config.styleFormat,
      role: 'style',
    },
  ];
  if (config.architecture === 'ngmodule') {
    files.push({
      path: names.files.module,
      content: emitModule(out, names, config, integration.container),
      language: 'typescript',
      role: 'module',
    });
  }
  if (config.generateTests) {
    files.push({
      path: names.files.spec,
      content: emitSpec(out, names, config, code),
      language: 'typescript',
      role: 'spec',
    });
  }
  const models = config.contract
    ? emitModels(config.contract, { imports: config.modelImports })
    : null;
  if (models) {
    files.push({ path: 'models.ts', content: models, language: 'typescript', role: 'model' });
  }
  for (const f of integration.files) {
    if (!config.generateTests && f.role === 'integration-spec') continue;
    files.push(f);
  }
  const extra: Finding[] = [...integration.findings];
  const requested = req.componentName?.trim();
  if (requested && requested !== block) {
    extra.push({
      rule: 'LC-NAME-002',
      severity: 'info',
      message: `The component name "${requested}" was normalised to "${block}".`,
      fix: 'Use lowercase letters, digits and hyphens, starting with a letter.',
      profile: 'all',
    });
  }
  const quality = analyzeQuality(document, out, config);
  const findings = sortFindings(
    dedupeFindings([...out.findings, ...code.findings, ...quality, ...extra]),
  );
  return {
    names,
    mode: out.mode,
    files,
    findings,
    interactions: { mode: config.interactions.mode, candidates, applied: code.applied },
    stats: {
      nodes: countNodes(document.root),
      classes: out.rules.length,
      inputs: out.inputs.length,
      outputs: out.outputs.length,
      hiddenSkipped: out.hiddenSkipped,
    },
  };
}
