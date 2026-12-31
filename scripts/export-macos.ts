import fs from 'node:fs';
import path from 'node:path';
import { MAC_SWIFT_FILES } from '../src/data/presets';

const outRoot = path.resolve(process.cwd(), 'macos');

for (const file of MAC_SWIFT_FILES) {
  const targetPath = path.join(outRoot, file.path);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, file.content, 'utf8');
  if (file.path.endsWith('.sh')) {
    fs.chmodSync(targetPath, 0o755);
  }
}

console.log(`Exported ${MAC_SWIFT_FILES.length} macOS files to ${outRoot}`);
