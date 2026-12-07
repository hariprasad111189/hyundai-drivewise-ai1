/* global console process */
import { copyFile, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(FRONTEND_ROOT, '..');
const IMAGES_DIR = path.join(FRONTEND_ROOT, 'public', 'images');
const OPTIMIZED_DIR = path.join(IMAGES_DIR, 'optimized');
const INCOMING_DIR = path.join(PROJECT_ROOT, '_incoming_assets', 'images');
const MANIFEST_PATH = path.join(FRONTEND_ROOT, 'src', 'constants', 'image-manifest.json');

const SUPPORTED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);
const TARGET_WIDTHS = [320, 640, 960, 1280, 1920];
const SOURCE_ASSETS = [
  { prefix: '5Ydf', folder: 'Hyundai Aura', fileName: 'aura-rear.jpg', thumbnailOnly: true },
  { prefix: 'p6pok', folder: 'Hyundai Aura', fileName: 'aura-side.jpg', thumbnailOnly: true },
  { prefix: '2QV1', folder: 'Hyundai Aura', fileName: 'aura-front.jpg' },
  { prefix: 'gMcky', folder: 'Hyundai i20', fileName: 'i20-rear.jpg' },
  { prefix: 'wUBz', folder: 'Hyundai i20', fileName: 'i20-side.jpg' },
  {
    prefix: 'ocZR',
    folder: 'Hyundai i20',
    fileName: 'i20-front.jpg',
    blurRegion: { left: 270, top: 325, width: 170, height: 75 },
  },
  {
    prefix: '-Mfd3',
    folder: 'Hyundai Creta',
    fileName: 'creta-rear.jpg',
    blurRegion: { left: 570, top: 505, width: 210, height: 90 },
  },
  { prefix: 'FsQh', folder: 'Hyundai Creta', fileName: 'creta-front.jpg' },
  { prefix: 'mBYW', folder: 'Hyundai Alcazar', fileName: 'interior.jpg', thumbnailOnly: true },
  { prefix: '9PDT', folder: 'Hyundai Alcazar', fileName: 'alcazar-side.jpg' },
  { prefix: '54im', folder: 'Hyundai Alcazar', fileName: 'alcazar-front.jpg' },
];

async function findSource({ prefix, folder }) {
  const sourceDir = path.join(INCOMING_DIR, folder);
  const entries = await readdir(sourceDir);
  const matches = entries.filter(
    (name) => name.startsWith(prefix) && SUPPORTED_EXTS.has(path.extname(name).toLowerCase()),
  );
  if (matches.length !== 1) {
    throw new Error(
      `Expected exactly one source file with prefix "${prefix}" in "${folder}", found ${matches.length}.`,
    );
  }
  return path.join(sourceDir, matches[0]);
}

async function copySourceAsset(asset, sourcePath, outputPath) {
  if (!asset.blurRegion) {
    await copyFile(sourcePath, outputPath);
    return;
  }

  const metadata = await sharp(sourcePath).metadata();
  const { left, top, width, height } = asset.blurRegion;
  if (
    !metadata.width ||
    !metadata.height ||
    left + width > metadata.width ||
    top + height > metadata.height
  ) {
    throw new Error(`Plate blur region for ${asset.fileName} is outside the source image bounds.`);
  }

  const blurredPlate = await sharp(sourcePath).extract(asset.blurRegion).blur(24).toBuffer();
  await sharp(sourcePath)
    .composite([{ input: blurredPlate, left, top }])
    .jpeg({ quality: 90 })
    .toFile(outputPath);
}

function getVariantWidths(sourceWidth) {
  return [...new Set([...TARGET_WIDTHS.filter((width) => width < sourceWidth), sourceWidth])].sort(
    (a, b) => a - b,
  );
}

async function main() {
  await mkdir(IMAGES_DIR, { recursive: true });
  await mkdir(OPTIMIZED_DIR, { recursive: true });

  for (const asset of SOURCE_ASSETS) {
    const sourcePath = await findSource(asset);
    await copySourceAsset(asset, sourcePath, path.join(IMAGES_DIR, asset.fileName));
  }

  const entries = await readdir(IMAGES_DIR, { withFileTypes: true });
  const sourceFiles = entries
    .filter((entry) => entry.isFile() && SUPPORTED_EXTS.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort();
  const sourceMetadata = new Map(
    SOURCE_ASSETS.map((asset) => [asset.fileName, { thumbnailOnly: asset.thumbnailOnly ?? false }]),
  );
  const manifestImages = [];
  let optimizedBytes = 0;

  for (const fileName of sourceFiles) {
    const absInput = path.join(IMAGES_DIR, fileName);
    const slug = path.basename(fileName, path.extname(fileName)).toLowerCase();
    const meta = await sharp(absInput).metadata();
    if (!meta.width || !meta.height) {
      throw new Error(`Could not read image dimensions for ${fileName}.`);
    }

    const webpVariants = [];
    const avifVariants = [];

    for (const width of getVariantWidths(meta.width)) {
      const webpName = `${slug}-${width}.webp`;
      const avifName = `${slug}-${width}.avif`;
      const webpPath = path.join(OPTIMIZED_DIR, webpName);
      const avifPath = path.join(OPTIMIZED_DIR, avifName);

      await sharp(absInput)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 82 })
        .toFile(webpPath);
      await sharp(absInput)
        .resize({ width, withoutEnlargement: true })
        .avif({ quality: 55 })
        .toFile(avifPath);

      const [webpStat, avifStat] = await Promise.all([stat(webpPath), stat(avifPath)]);
      optimizedBytes += webpStat.size + avifStat.size;
      webpVariants.push({ width, src: `/images/optimized/${webpName}` });
      avifVariants.push({ width, src: `/images/optimized/${avifName}` });
    }

    manifestImages.push({
      fileName,
      slug,
      width: meta.width,
      height: meta.height,
      thumbnailOnly: sourceMetadata.get(fileName)?.thumbnailOnly ?? false,
      fallbackSrc: `/images/${fileName}`,
      webpSrcSet: webpVariants.map((variant) => `${variant.src} ${variant.width}w`).join(', '),
      avifSrcSet: avifVariants.map((variant) => `${variant.src} ${variant.width}w`).join(', '),
    });
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    images: manifestImages,
  };
  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const sourceBytes = await Promise.all(
    sourceFiles.map(async (fileName) => (await stat(path.join(IMAGES_DIR, fileName))).size),
  );
  console.log(
    `images:optimize — processed ${manifestImages.length} source image(s); ${sourceBytes.reduce((sum, size) => sum + size, 0)} source bytes, ${optimizedBytes} optimized bytes; wrote ${path.relative(FRONTEND_ROOT, MANIFEST_PATH)}`,
  );
}

main().catch((err) => {
  console.error('images:optimize failed:', err);
  process.exit(1);
});
