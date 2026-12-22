import type { GeneratorConfig } from './config';
import { serializeConfig } from './config';
import type { GenerationResult } from './generate';
import { buildManifest, manifestJson, MANIFEST_FILE } from './manifest';
import { qualityReportJson, qualityReportMarkdown } from './report';
import { isSafeFileName } from './security';
import { createZip, type ZipEntry } from './zip';

export type ExportMode = 'component' | 'component-with-reports';

/** Files placed in the ZIP archive. Everything lives in one folder named after the component. */
export function exportEntries(
  result: GenerationResult,
  config: GeneratorConfig,
  mode: ExportMode,
): ZipEntry[] {
  const dir = result.names.block;
  const entries: ZipEntry[] = result.files.map((f) => {
    if (!isSafeFileName(f.path)) throw new Error(`Unsafe generated file name: ${f.path}`);
    return { path: `${dir}/${f.path}`, content: f.content };
  });
  if (mode === 'component-with-reports') {
    const configText = serializeConfig(config);
    entries.push(
      { path: `${dir}/layercode.config.json`, content: configText },
      {
        path: `${dir}/${MANIFEST_FILE}`,
        content: manifestJson(buildManifest(result.files, config, configText)),
      },
      { path: `${dir}/quality-report.json`, content: qualityReportJson(result) },
      { path: `${dir}/quality-report.md`, content: qualityReportMarkdown(result) },
    );
  }
  return entries;
}

export function exportZip(
  result: GenerationResult,
  config: GeneratorConfig,
  mode: ExportMode,
): Uint8Array {
  return createZip(exportEntries(result, config, mode));
}
