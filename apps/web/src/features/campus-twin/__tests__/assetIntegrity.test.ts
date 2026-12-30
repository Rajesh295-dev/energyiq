import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB_ROOT = process.cwd();
const SRC_ROOT = path.join(WEB_ROOT, 'src');
const PUBLIC_ROOT = path.join(WEB_ROOT, 'public');

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      out.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes('.test.')) {
      out.push(full);
    }
  }
  return out;
}

function assertPublicAssetExists(publicRelPath: string, sourceRef: string): void {
  const diskPath = path.join(PUBLIC_ROOT, publicRelPath.replace(/^\//, ''));
  expect(fs.existsSync(diskPath), `Missing public asset ${publicRelPath} referenced by ${sourceRef}`).toBe(true);
  expect(fs.statSync(diskPath).size, `Empty public asset ${publicRelPath} referenced by ${sourceRef}`).toBeGreaterThan(0);
}

describe('Runtime public asset integrity', () => {
  it('resolves every literal /assets/* file path referenced in src/ to a non-empty file in public/assets/', () => {
    const assetLiteralRe = /['"](\/assets\/[A-Za-z0-9_./-]+\.(?:glb|hdr|webp|png|svg|jpg|jpeg|ktx2|wasm|json))['"]/g;
    const files = walkSourceFiles(SRC_ROOT);
    const checked = new Set<string>();

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      const relSource = path.relative(WEB_ROOT, file);
      let match: RegExpExecArray | null;
      while ((match = assetLiteralRe.exec(content)) !== null) {
        const assetPath = match[1];
        if (assetPath.includes('*')) continue;
        checked.add(assetPath);
        assertPublicAssetExists(assetPath, relSource);
      }
    }

    expect(checked.size).toBeGreaterThanOrEqual(20);
  });

  it('resolves every dynamically constructed PBR texture and foliage bundle referenced in src/', () => {
    const files = walkSourceFiles(SRC_ROOT);
    const cc0PbrRe = /loadCc0PbrBundle\(\s*['"]([a-z0-9_-]+)['"]/g;
    const demoPbrRe = /loadDemoPbrBundle\(\s*['"]([a-z0-9_/-]+)['"]/g;
    const prodFoliageRe = /loadFoliageAtlasBundle\(\s*['"]([a-z0-9_-]+)['"]/g;
    const demoFoliageRe = /loadDemoFoliageBundle\(\s*['"]([a-z0-9_-]+)['"]/g;

    let checkedBundles = 0;

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      const relSource = path.relative(WEB_ROOT, file);

      let m: RegExpExecArray | null;
      while ((m = cc0PbrRe.exec(content)) !== null) {
        const id = m[1];
        for (const mapName of ['albedo.webp', 'normal.webp', 'arm.webp']) {
          assertPublicAssetExists(`/assets/textures/${id}/${mapName}`, relSource);
          checkedBundles += 1;
        }
      }
      while ((m = demoPbrRe.exec(content)) !== null) {
        const subpath = m[1];
        for (const mapName of ['albedo.webp', 'normal.webp', 'arm.webp']) {
          assertPublicAssetExists(`/assets/demo_archviz/${subpath}/${mapName}`, relSource);
          checkedBundles += 1;
        }
      }
      while ((m = prodFoliageRe.exec(content)) !== null) {
        const id = m[1];
        assertPublicAssetExists(`/assets/textures/foliage/foliage_${id}.webp`, relSource);
        assertPublicAssetExists(`/assets/textures/foliage/foliage_${id}_n.webp`, relSource);
        checkedBundles += 1;
      }
      while ((m = demoFoliageRe.exec(content)) !== null) {
        const id = m[1];
        assertPublicAssetExists(`/assets/demo_archviz/foliage/foliage_${id}.webp`, relSource);
        assertPublicAssetExists(`/assets/demo_archviz/foliage/foliage_${id}_n.webp`, relSource);
        checkedBundles += 1;
      }
    }

    expect(checkedBundles).toBeGreaterThanOrEqual(20);
  });
});
