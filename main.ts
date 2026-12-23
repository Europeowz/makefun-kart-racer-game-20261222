import { mkdirSync, readdirSync, statSync, copyFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

function ensureDirectory(dirPath: string): void {
  mkdirSync(dirPath, { recursive: true });
}

let copiedFiles = 0;
let copiedBytes = 0;

function copyDirectoryRecursive(srcDir: string, destDir: string): void {
  if (!existsSync(srcDir)) {
    return;
  }
  ensureDirectory(destDir);
  const entries = readdirSync(srcDir).sort();
  for (const entry of entries) {
    const srcPath = join(srcDir, entry);
    const destPath = join(destDir, entry);
    const stats = statSync(srcPath);
    if (stats.isDirectory()) {
      copyDirectoryRecursive(srcPath, destPath);
    } else if (stats.isFile()) {
      copyFileSync(srcPath, destPath);
      copiedFiles++;
      copiedBytes += stats.size;
    }
  }
}

function main(): void {
  const here = fileURLToPath(new URL('.', import.meta.url));
  const rootDir = here;
  const gameSrc = join(rootDir, 'game');
  const screenshotsSrc = join(rootDir, 'screenshots');

  const indexHtmlPath = join(gameSrc, 'index.html');
  if (!existsSync(indexHtmlPath)) {
    console.error(`Error: game/index.html does not exist at ${indexHtmlPath}`);
    process.exit(1);
  }

  if (!existsSync(screenshotsSrc)) {
    console.error(`Error: screenshots directory does not exist at ${screenshotsSrc}`);
    process.exit(1);
  }

  const screenshotEntries = readdirSync(screenshotsSrc, { withFileTypes: true })
    .filter(e => e.isFile() && !e.name.startsWith('.'));
  if (screenshotEntries.length < 3) {
    console.error(`Error: At least 3 screenshots are required in screenshots/, found ${screenshotEntries.length}`);
    process.exit(1);
  }

  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  ensureDirectory(outputDir);

  const gameDest = join(outputDir, 'game');
  const screenshotsDest = join(outputDir, 'screenshots');

  copyDirectoryRecursive(gameSrc, gameDest);
  copyDirectoryRecursive(screenshotsSrc, screenshotsDest);

  const dossierBytes = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });

  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossierBytes);

  console.log(`Build complete: game and screenshots copied to ${outputDir}, dossier.json generated.`);
  console.log(`Summary: Copied ${copiedFiles} files (${copiedBytes} bytes). Dossier size: ${dossierBytes.length} bytes.`);
}

main();
