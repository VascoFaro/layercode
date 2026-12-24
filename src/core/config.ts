import { isReservedIdentifier, isSafeIdentifier } from './security';
import { parseContract, resolvePropertyPath, type Contract } from './contract';
import {
  DEFAULT_INTERACTIONS,
  parseInteractions,
  type InteractionSettings,
} from './interactions/settings';

export const CONFIG_SCHEMA_VERSION = 1 as const;
/** Input names that would emit event handlers or raw markup attributes. */
/** Member names the generated component uses itself. */
export const GENERATED_MEMBERS: ReadonlySet<string> = new Set(['form', 'onSubmit', 'submitted']);
const FORBIDDEN_INPUTS =
  /^(on[a-z]|srcdoc$|href$|src$|action$|formaction$|style$|innerhtml$|outerhtml$|xlink)/i;
export const MAX_CONFIG_BYTES = 1024 * 1024;

/** Symbols generated files import from Angular; user mappings and generated types must not reuse them. */
export const GENERATED_SYMBOLS: ReadonlySet<string> = new Set([
  'ChangeDetectionStrategy',
  'CommonModule',
  'Component',
  'ComponentFixture',
  'EventEmitter',
  'FormControl',
  'FormGroup',
  'Input',
  'NgFor',
  'NgModule',
  'Output',
  'ReactiveFormsModule',
  'TestBed',
  'DestroyRef',
  'HttpClient',
  'HttpParams',
  'Injectable',
  'NgIf',
  'InjectionToken',
  'Observable',
  'HttpTestingController',
]);

/** Angular major versions the generator can target. */
export const ANGULAR_MAJORS = [18, 19, 20, 21, 22] as const;
export type AngularMajor = (typeof ANGULAR_MAJORS)[number];

export type Architecture = 'ngmodule' | 'standalone';
export type ProfileName = 'ngmodule' | 'standalone' | 'minimal' | 'custom';
export type InspectionMode = 'auto' | 'element' | 'component' | 'screen';

export interface MappingImport {
  symbol: string;
  from: string;
}

export interface ComponentMapping {
  /** Design component or layer name. A trailing `/*` matches every variant. */
  designComponent: string;
  selector: string;
  inputs: Record<string, string | number | boolean>;
  /** Child output name -> output name re-emitted by the generated component. */
  outputs: Record<string, string>;
  import?: MappingImport;
  /** Project the design's text content into the mapped component. */
  projectText: boolean;
}

/** Declarative binding of a repeated row (matched by its layer name) to a contract model. */
export interface ListBinding {
  /** Name of a model in `contract`. */
  model: string;
  /** Row field (text layer name) → model property path, e.g. { "title": "address.city" }. */
  fields: Record<string, string>;
  /** Top-level primitive model property used to track rows; index tracking when empty. */
  trackBy: string;
  /** What row buttons emit: the whole item, or one primitive property of it. */
  emit: 'item' | 'property';
  emitProperty: string;
}

export type IntegrationStrategy = 'presentation' | 'existing-service' | 'generated-service';

/** Optional data-loading container around a component whose list is bound to a model. */
export interface IntegrationConfig {
  /** presentation (default): no container; existing-service: call your service; generated-service: generate an HttpClient service. */
  strategy: IntegrationStrategy;
  /** Contract operation that loads the bound list (generated-service). */
  operation: string;
  /** Existing service class, module specifier and no-argument method (existing-service). */
  serviceClass: string;
  serviceImport: string;
  serviceMethod: string;
  /** Emit deterministic mock rows (and a mock service for generated-service). */
  mocks: boolean;
  /**
   * Module that exports the shared `API_BASE_URL` token (generated-service). Empty: a local
   * `api-config.ts` is generated. Set it (for example `../shared/api-config`) when several
   * generated components live in one application, so that they all use one token.
   */
  apiConfigImport: string;
  /** Visible, configurable state labels. */
  labels: { loading: string; empty: string; error: string; retry: string };
}

export const DEFAULT_INTEGRATION: IntegrationConfig = {
  strategy: 'presentation',
  operation: '',
  serviceClass: '',
  serviceImport: '',
  serviceMethod: '',
  mocks: true,
  apiConfigImport: '',
  labels: {
    loading: 'Loading…',
    empty: 'Nothing to show',
    error: 'Something went wrong',
    retry: 'Retry',
  },
};

export interface GeneratorConfig {
  schemaVersion: typeof CONFIG_SCHEMA_VERSION;
  profile: ProfileName;
  architecture: Architecture;
  /** Angular major version the output targets (affects the `standalone` flag). */
  angularMajor: AngularMajor;
  prefix: string;
  styleFormat: 'scss' | 'css';
  indent: 2 | 4 | 'tab';
  quote: 'single' | 'double';
  changeDetection: 'onpush' | 'default';
  signals: boolean;
  reactiveForms: boolean;
  controlFlow: 'blocks' | 'directives';
  generateTests: boolean;
  fileNaming: 'suffixed' | 'plain';
  mode: InspectionMode;
  responsive: 'fixed' | 'fluid';
  inferLayout: boolean;
  designTokens: boolean;
  units: 'px' | 'rem';
  repeatThreshold: number;
  /** Field used to track repeated rows (e.g. a text layer named `id`); index tracking when empty. */
  trackBy: string;
  accessibilityChecks: boolean;
  /** Maps custom layer-name prefixes to built-in roles, e.g. { "Btn": "Button" }. */
  aliases: Record<string, string>;
  mappings: ComponentMapping[];
  /** Data contract used for models and bindings; null when none is configured. */
  contract: Contract | null;
  /** Existing project models: model name → module specifier (not regenerated). */
  modelImports: Record<string, string>;
  /** Row layer name → binding. */
  bindings: Record<string, ListBinding>;
  integration: IntegrationConfig;
  /** Optional generated behaviour (presentation only by default). */
  interactions: InteractionSettings;
  importPolicy: { allowedPrefixes: string[] };
}

export const DEFAULT_CONFIG: GeneratorConfig = {
  schemaVersion: CONFIG_SCHEMA_VERSION,
  profile: 'ngmodule',
  architecture: 'ngmodule',
  angularMajor: 18,
  prefix: 'app',
  styleFormat: 'scss',
  indent: 2,
  quote: 'single',
  changeDetection: 'onpush',
  signals: false,
  reactiveForms: false,
  controlFlow: 'blocks',
  generateTests: true,
  fileNaming: 'suffixed',
  mode: 'auto',
  responsive: 'fixed',
  inferLayout: true,
  designTokens: true,
  units: 'px',
  repeatThreshold: 3,
  trackBy: '',
  accessibilityChecks: true,
  aliases: {},
  mappings: [],
  contract: null,
  modelImports: {},
  bindings: {},
  integration: DEFAULT_INTEGRATION,
  interactions: DEFAULT_INTERACTIONS,
  importPolicy: { allowedPrefixes: ['./', '../', '@'] },
};

export function profileConfig(
  profile: ProfileName,
  base: GeneratorConfig = DEFAULT_CONFIG,
): GeneratorConfig {
  switch (profile) {
    case 'ngmodule':
      return { ...base, profile, architecture: 'ngmodule' };
    case 'standalone':
      return { ...base, profile, architecture: 'standalone' };
    case 'minimal':
      return {
        ...base,
        profile,
        architecture: 'standalone',
        styleFormat: 'css',
        generateTests: false,
        designTokens: false,
        signals: false,
        reactiveForms: false,
      };
    case 'custom':
      return { ...base, profile };
  }
}

export interface ConfigResult {
  config: GeneratorConfig;
  errors: string[];
  warnings: string[];
}

const SELECTOR_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/;
const PREFIX_RE = /^[a-z][a-z0-9]{0,15}(-[a-z0-9]{1,15})?$/;
const IMPORT_PATH_RE = /^[A-Za-z0-9@._/-]{1,200}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

type Obj = Record<string, unknown>;

function isPlainObject(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hasForbiddenKey(v: unknown, depth = 0): boolean {
  if (depth > 128) return true;
  if (Array.isArray(v)) return v.some((x) => hasForbiddenKey(x, depth + 1));
  if (isPlainObject(v)) {
    return Object.keys(v).some((k) => FORBIDDEN_KEYS.has(k) || hasForbiddenKey(v[k], depth + 1));
  }
  return false;
}

export function isImportAllowed(from: string, policy: { allowedPrefixes: string[] }): boolean {
  if (!IMPORT_PATH_RE.test(from) || from.includes('//') || /(^|\/)\.\.(\/\.\.)*$/.test(from))
    return false;
  // Traversal is only allowed as a leading relative prefix.
  const inner = from.replace(/^(\.\.\/)+/, '');
  if (inner.split('/').includes('..')) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(from)) return false;
  return policy.allowedPrefixes.some((p) => from.startsWith(p));
}

function pickEnum<T extends string | number>(
  raw: Obj,
  key: string,
  allowed: readonly T[],
  fallback: T,
  errors: string[],
): T {
  const v = raw[key];
  if (v === undefined) return fallback;
  if ((allowed as readonly unknown[]).includes(v)) return v as T;
  errors.push(`"${key}" must be one of: ${allowed.join(', ')}.`);
  return fallback;
}

function pickBool(raw: Obj, key: string, fallback: boolean, errors: string[]): boolean {
  const v = raw[key];
  if (v === undefined) return fallback;
  if (typeof v === 'boolean') return v;
  errors.push(`"${key}" must be a boolean.`);
  return fallback;
}

function parseMapping(
  raw: unknown,
  index: number,
  policy: { allowedPrefixes: string[] },
  errors: string[],
): ComponentMapping | null {
  const at = `mappings[${index}]`;
  if (!isPlainObject(raw)) {
    errors.push(`${at} must be an object.`);
    return null;
  }
  const { designComponent, selector } = raw;
  if (
    typeof designComponent !== 'string' ||
    designComponent.length === 0 ||
    designComponent.length > 120
  ) {
    errors.push(`${at}.designComponent must be a non-empty string up to 120 characters.`);
    return null;
  }
  if (typeof selector !== 'string' || !SELECTOR_RE.test(selector)) {
    errors.push(
      `${at}.selector must be a kebab-case custom element selector such as "app-button".`,
    );
    return null;
  }
  const inputs: ComponentMapping['inputs'] = {};
  if (raw['inputs'] !== undefined) {
    if (!isPlainObject(raw['inputs'])) errors.push(`${at}.inputs must be an object.`);
    else {
      for (const [k, v] of Object.entries(raw['inputs'])) {
        if (!/^[a-z][A-Za-z0-9]*$/.test(k))
          errors.push(`${at}.inputs.${k} is not a valid input name.`);
        else if (FORBIDDEN_INPUTS.test(k))
          errors.push(
            `${at}.inputs.${k} is not allowed (event handlers and raw-markup attributes).`,
          );
        else if (typeof v === 'string' && v.length <= 200) inputs[k] = v;
        else if (typeof v === 'number' && /^-?\d+(\.\d+)?$/.test(String(v))) inputs[k] = v;
        else if (typeof v === 'boolean') inputs[k] = v;
        else errors.push(`${at}.inputs.${k} must be a string, plain decimal number or boolean.`);
      }
    }
  }
  const outputs: ComponentMapping['outputs'] = {};
  if (raw['outputs'] !== undefined) {
    if (!isPlainObject(raw['outputs'])) errors.push(`${at}.outputs must be an object.`);
    else {
      for (const [k, v] of Object.entries(raw['outputs'])) {
        if (!/^[a-z][A-Za-z0-9]*$/.test(k) || typeof v !== 'string' || !isSafeIdentifier(v)) {
          errors.push(`${at}.outputs.${k} must map an output name to a safe identifier.`);
        } else if (GENERATED_MEMBERS.has(v)) {
          errors.push(
            `${at}.outputs.${k} uses "${v}", which the generated component defines itself.`,
          );
        } else outputs[k] = v;
      }
    }
  }
  let imp: MappingImport | undefined;
  if (raw['import'] !== undefined) {
    const i = raw['import'];
    if (!isPlainObject(i) || typeof i['symbol'] !== 'string' || typeof i['from'] !== 'string') {
      errors.push(`${at}.import must be { "symbol": string, "from": string }.`);
    } else if (!/^[A-Z][A-Za-z0-9]*$/.test(i['symbol'])) {
      errors.push(`${at}.import.symbol must be a PascalCase identifier.`);
    } else if (GENERATED_SYMBOLS.has(i['symbol'])) {
      errors.push(`${at}.import.symbol clashes with a symbol the generated code imports.`);
    } else if (!isImportAllowed(i['from'], policy)) {
      errors.push(`${at}.import.from "${i['from']}" is rejected by the import policy.`);
    } else imp = { symbol: i['symbol'], from: i['from'] };
  }
  const projectText = raw['projectText'] === undefined ? true : raw['projectText'] === true;
  return {
    designComponent,
    selector,
    inputs,
    outputs,
    ...(imp ? { import: imp } : {}),
    projectText,
  };
}

function hasControlChars(v: string): boolean {
  for (let i = 0; i < v.length; i++) if (v.charCodeAt(i) < 32) return true;
  return false;
}

function parseIntegration(
  raw: unknown,
  base: IntegrationConfig,
  contract: Contract | null,
  policy: { allowedPrefixes: string[] },
  errors: string[],
): IntegrationConfig {
  if (raw === undefined) return base;
  if (!isPlainObject(raw)) {
    errors.push('"integration" must be an object.');
    return base;
  }
  const out: IntegrationConfig = { ...base, labels: { ...base.labels } };
  const known = new Set([
    'strategy',
    'operation',
    'serviceClass',
    'serviceImport',
    'serviceMethod',
    'mocks',
    'labels',
    'apiConfigImport',
  ]);
  for (const k of Object.keys(raw))
    if (!known.has(k)) errors.push(`integration.${k} is not a known setting.`);
  out.strategy = pickEnum(
    raw,
    'strategy',
    ['presentation', 'existing-service', 'generated-service'],
    base.strategy,
    errors,
  );
  out.mocks = pickBool(raw, 'mocks', base.mocks, errors);
  const operation = raw['operation'];
  if (operation !== undefined) {
    if (
      typeof operation === 'string' &&
      (operation === '' || contract?.operations.some((o) => o.id === operation))
    )
      out.operation = operation;
    else errors.push('integration.operation must name an operation of the contract.');
  }
  const cls = raw['serviceClass'];
  if (cls !== undefined) {
    if (
      typeof cls === 'string' &&
      (cls === '' || (/^[A-Z][A-Za-z0-9]{0,60}$/.test(cls) && !GENERATED_SYMBOLS.has(cls)))
    )
      out.serviceClass = cls;
    else errors.push('integration.serviceClass must be a PascalCase class name.');
  }
  const method = raw['serviceMethod'];
  if (method !== undefined) {
    if (
      typeof method === 'string' &&
      (method === '' || (isSafeIdentifier(method) && /^[a-z]/.test(method)))
    )
      out.serviceMethod = method;
    else errors.push('integration.serviceMethod must be a camelCase method name.');
  }
  const from = raw['serviceImport'];
  if (from !== undefined) {
    if (typeof from === 'string' && (from === '' || isImportAllowed(from, policy)))
      out.serviceImport = from;
    else errors.push('integration.serviceImport is rejected by the import policy.');
  }
  const shared = raw['apiConfigImport'];
  if (shared !== undefined) {
    if (typeof shared === 'string' && (shared === '' || isImportAllowed(shared, policy)))
      out.apiConfigImport = shared;
    else errors.push('integration.apiConfigImport is rejected by the import policy.');
  }
  if (raw['labels'] !== undefined) {
    if (!isPlainObject(raw['labels'])) errors.push('integration.labels must be an object.');
    else {
      for (const [k, v] of Object.entries(raw['labels'])) {
        if (!(k in base.labels)) errors.push(`integration.labels.${k} is not a known label.`);
        else if (typeof v !== 'string' || v.trim() === '' || v.length > 80 || hasControlChars(v))
          errors.push(`integration.labels.${k} must be 1-80 characters of plain text.`);
        else (out.labels as Record<string, string>)[k] = v;
      }
    }
  }
  if (
    out.strategy === 'existing-service' &&
    (!out.serviceClass || !out.serviceImport || !out.serviceMethod)
  )
    errors.push(
      'integration "existing-service" needs serviceClass, serviceImport and serviceMethod.',
    );
  if (out.strategy === 'generated-service' && !out.operation)
    errors.push('integration "generated-service" needs an operation from the contract.');
  return out;
}

const PRIMITIVE_KINDS = new Set(['string', 'number', 'boolean']);

function parseBinding(
  layer: string,
  raw: unknown,
  contract: Contract | null,
  errors: string[],
): ListBinding | null {
  const at = `bindings["${layer.slice(0, 40)}"]`;
  if (layer.length === 0 || layer.length > 120) {
    errors.push(`${at}: the layer name must be 1-120 characters.`);
    return null;
  }
  if (!isPlainObject(raw) || typeof raw['model'] !== 'string') {
    errors.push(`${at} must be an object with a "model".`);
    return null;
  }
  if (!contract) {
    errors.push(`${at} needs a data contract.`);
    return null;
  }
  const model = raw['model'];
  if (!contract.models.some((m) => m.name === model)) {
    errors.push(`${at}.model "${model.slice(0, 40)}" is not in the contract.`);
    return null;
  }
  const fields: Record<string, string> = {};
  const rawFields = raw['fields'] ?? {};
  if (!isPlainObject(rawFields)) {
    errors.push(`${at}.fields must be an object.`);
    return null;
  }
  for (const [f, path] of Object.entries(rawFields)) {
    if (typeof path !== 'string' || !resolvePropertyPath(contract, model, path)) {
      errors.push(`${at}.fields.${f.slice(0, 40)} must be a property path of "${model}".`);
      return null;
    }
    fields[f] = path;
  }
  const primitiveProp = (name: unknown, what: string, allowBoolean = true): string | null => {
    if (name === undefined || name === '') return '';
    const r = typeof name === 'string' ? resolvePropertyPath(contract, model, name) : null;
    if (!r || name === null || typeof name !== 'string' || name.includes('.')) {
      errors.push(`${at}.${what} must be a top-level property of "${model}".`);
      return null;
    }
    if (
      !PRIMITIVE_KINDS.has(r.type.kind) ||
      (!allowBoolean && r.type.kind === 'boolean') ||
      r.type.nullable ||
      r.maybeMissing
    ) {
      errors.push(
        `${at}.${what} must be a required, non-null ${allowBoolean ? 'string, number or boolean' : 'string or number'}.`,
      );
      return null;
    }
    return name;
  };
  const trackBy = primitiveProp(raw['trackBy'], 'trackBy', false);
  if (trackBy === null) return null;
  const emit = raw['emit'] === undefined ? 'item' : raw['emit'];
  if (emit !== 'item' && emit !== 'property') {
    errors.push(`${at}.emit must be "item" or "property".`);
    return null;
  }
  const emitProperty = primitiveProp(raw['emitProperty'], 'emitProperty');
  if (emitProperty === null) return null;
  if (emit === 'property' && emitProperty === '') {
    errors.push(`${at}.emitProperty is required when emit is "property".`);
    return null;
  }
  return { model, fields, trackBy, emit, emitProperty };
}

/**
 * Validates untrusted configuration. Unknown keys produce warnings, invalid values produce
 * errors and fall back to defaults; the returned config is always safe to use.
 */
export function parseConfig(input: unknown, base: GeneratorConfig = DEFAULT_CONFIG): ConfigResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isPlainObject(input)) {
    return { config: base, errors: ['Configuration must be a JSON object.'], warnings };
  }
  if (hasForbiddenKey(input)) {
    return {
      config: base,
      errors: ['Configuration contains forbidden keys or is nested too deeply.'],
      warnings,
    };
  }
  const raw = input;
  const version = raw['schemaVersion'];
  if (version === undefined) warnings.push('Missing "schemaVersion"; assuming version 1.');
  else if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { config: base, errors: ['"schemaVersion" must be a positive integer.'], warnings };
  } else if (version > CONFIG_SCHEMA_VERSION) {
    return {
      config: base,
      errors: [
        `Configuration schema version ${version} is newer than supported (${CONFIG_SCHEMA_VERSION}).`,
      ],
      warnings,
    };
  }

  const known = new Set(Object.keys(DEFAULT_CONFIG));
  for (const k of Object.keys(raw))
    if (!known.has(k)) warnings.push(`Unknown setting "${k}" was ignored.`);

  const b = base;
  let prefix = b.prefix;
  if (raw['prefix'] !== undefined) {
    if (typeof raw['prefix'] === 'string' && PREFIX_RE.test(raw['prefix'])) prefix = raw['prefix'];
    else errors.push('"prefix" must be lowercase letters/digits, optionally with one hyphen.');
  }
  let repeatThreshold = b.repeatThreshold;
  if (raw['repeatThreshold'] !== undefined) {
    const v = raw['repeatThreshold'];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 2 && v <= 20) repeatThreshold = v;
    else errors.push('"repeatThreshold" must be an integer between 2 and 20.');
  }
  let trackBy = b.trackBy;
  if (raw['trackBy'] !== undefined) {
    const v = raw['trackBy'];
    if (
      typeof v === 'string' &&
      (v === '' || /^[a-z][A-Za-z0-9]{0,39}$/.test(v)) &&
      !isReservedIdentifier(v)
    )
      trackBy = v;
    else errors.push('"trackBy" must be empty or a camelCase field name.');
  }
  const aliases: Record<string, string> = {};
  const rawAliases = raw['aliases'] ?? b.aliases;
  if (isPlainObject(rawAliases)) {
    for (const [k, v] of Object.entries(rawAliases)) {
      if (
        /^[A-Za-z][A-Za-z0-9 _-]{0,40}$/.test(k) &&
        typeof v === 'string' &&
        /^[A-Za-z]{2,20}$/.test(v)
      )
        aliases[k] = v;
      else errors.push(`aliases.${k} must map a layer-name prefix to a built-in role name.`);
    }
  } else errors.push('"aliases" must be an object.');

  let allowedPrefixes = b.importPolicy.allowedPrefixes;
  const rawPolicy = raw['importPolicy'];
  if (rawPolicy !== undefined) {
    const p = isPlainObject(rawPolicy) ? rawPolicy['allowedPrefixes'] : undefined;
    if (
      Array.isArray(p) &&
      p.every(
        (x) =>
          typeof x === 'string' && x.length > 0 && x.length < 60 && !/^[a-z][a-z0-9+.-]*:/i.test(x),
      )
    ) {
      allowedPrefixes = p as string[];
    } else
      errors.push(
        '"importPolicy.allowedPrefixes" must be an array of path prefixes (no URL schemes).',
      );
  }
  const policy = { allowedPrefixes };

  const mappings: ComponentMapping[] = [];
  const rawMappings = raw['mappings'] ?? b.mappings;
  if (Array.isArray(rawMappings)) {
    if (rawMappings.length > 200) errors.push('At most 200 component mappings are supported.');
    rawMappings.slice(0, 200).forEach((m, i) => {
      const parsed = parseMapping(m, i, policy, errors);
      if (parsed) mappings.push(parsed);
    });
  } else errors.push('"mappings" must be an array.');

  let contract: Contract | null = b.contract;
  if (raw['contract'] !== undefined) {
    if (raw['contract'] === null) contract = null;
    else {
      const r = parseContract(raw['contract']);
      if (r.errors.length > 0) errors.push(...r.errors.slice(0, 10).map((e) => `contract: ${e}`));
      else contract = r.contract;
    }
  }
  const modelImports: Record<string, string> = {};
  const rawImports = raw['modelImports'] ?? b.modelImports;
  if (isPlainObject(rawImports)) {
    for (const [k, v] of Object.entries(rawImports)) {
      if (!/^[A-Z][A-Za-z0-9]*$/.test(k) || GENERATED_SYMBOLS.has(k))
        errors.push(`modelImports.${k} is not a valid model name.`);
      else if (typeof v !== 'string' || !isImportAllowed(v, policy))
        errors.push(`modelImports.${k} is rejected by the import policy.`);
      else modelImports[k] = v;
    }
  } else errors.push('"modelImports" must be an object.');
  const bindings: Record<string, ListBinding> = {};
  const rawBindings = raw['bindings'] ?? b.bindings;
  if (isPlainObject(rawBindings)) {
    if (Object.keys(rawBindings).length > 100) errors.push('At most 100 bindings are supported.');
    for (const [k, v] of Object.entries(rawBindings).slice(0, 100)) {
      const parsed = parseBinding(k, v, contract, errors);
      if (parsed) bindings[k] = parsed;
    }
  } else errors.push('"bindings" must be an object.');

  const integration = parseIntegration(raw['integration'], b.integration, contract, policy, errors);

  const config: GeneratorConfig = {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    profile: pickEnum(
      raw,
      'profile',
      ['ngmodule', 'standalone', 'minimal', 'custom'],
      b.profile,
      errors,
    ),
    architecture: pickEnum(raw, 'architecture', ['ngmodule', 'standalone'], b.architecture, errors),
    angularMajor: pickEnum(raw, 'angularMajor', [...ANGULAR_MAJORS], b.angularMajor, errors),
    prefix,
    styleFormat: pickEnum(raw, 'styleFormat', ['scss', 'css'], b.styleFormat, errors),
    indent: pickEnum(raw, 'indent', [2, 4, 'tab'], b.indent, errors),
    quote: pickEnum(raw, 'quote', ['single', 'double'], b.quote, errors),
    changeDetection: pickEnum(
      raw,
      'changeDetection',
      ['onpush', 'default'],
      b.changeDetection,
      errors,
    ),
    signals: pickBool(raw, 'signals', b.signals, errors),
    reactiveForms: pickBool(raw, 'reactiveForms', b.reactiveForms, errors),
    controlFlow: pickEnum(raw, 'controlFlow', ['blocks', 'directives'], b.controlFlow, errors),
    generateTests: pickBool(raw, 'generateTests', b.generateTests, errors),
    fileNaming: pickEnum(raw, 'fileNaming', ['suffixed', 'plain'], b.fileNaming, errors),
    mode: pickEnum(raw, 'mode', ['auto', 'element', 'component', 'screen'], b.mode, errors),
    responsive: pickEnum(raw, 'responsive', ['fixed', 'fluid'], b.responsive, errors),
    inferLayout: pickBool(raw, 'inferLayout', b.inferLayout, errors),
    designTokens: pickBool(raw, 'designTokens', b.designTokens, errors),
    units: pickEnum(raw, 'units', ['px', 'rem'], b.units, errors),
    repeatThreshold,
    trackBy,
    accessibilityChecks: pickBool(raw, 'accessibilityChecks', b.accessibilityChecks, errors),
    aliases,
    mappings,
    contract,
    modelImports,
    bindings,
    integration,
    interactions: parseInteractions(raw['interactions'], b.interactions, errors),
    importPolicy: policy,
  };
  return { config, errors, warnings };
}

export function parseConfigJson(
  text: string,
  base: GeneratorConfig = DEFAULT_CONFIG,
): ConfigResult {
  if (text.length > MAX_CONFIG_BYTES) {
    return { config: base, errors: ['Configuration file is too large.'], warnings: [] };
  }
  try {
    return parseConfig(JSON.parse(text) as unknown, base);
  } catch {
    return { config: base, errors: ['Configuration is not valid JSON.'], warnings: [] };
  }
}

export function serializeConfig(config: GeneratorConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}
