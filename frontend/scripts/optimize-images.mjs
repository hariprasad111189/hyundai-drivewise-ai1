/* global console process */
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');
const IMAGES_DIR = path.join(FRONTEND_ROOT, 'public', 'images');
const OPTIMIZED_DIR = path.join(IMAGES_DIR, 'optimized');
const MANIFEST_PATH = path.join(FRONTEND_ROOT, 'src', 'constants', 'image-manifest.json');

const SUPPORTED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);
const TARGET_WIDTHS = [640, 1280, 1920];

function toSlug(filename) {
  const base = path.basename(filename, path.extname(filename));
  return base.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'image';
}

async function main() {
  await mkdir(IMAGES_DIR, { recursive: true });
  await mkdir(OPTIMIZED_DIR, { recursive: true });

  const entries = await readdir(IMAGES_DIR, { withFileTypes: true });
  const sourceFiles = entries
    .filter((entry) => entry.isFile() && SUPPORTED_EXTS.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort();

  const manifestImages = [];

  for (const fileName of sourceFiles) {
    const absInput = path.join(IMAGES_DIR, fileName);
    const slug = toSlug(fileName);
    const meta = await sharp(absInput).metadata();
    const origWidth = meta.width ?? 1920;
    const origHeight = meta.height ?? 1080;

    const webpVariants = [];
    const avifVariants = [];

    for (const width of TARGET_WIDTHS) {
      const resizeWidth = Math.min(width, origWidth);
      const webpName = `${slug}-${width}.webp`;
      const avifName = `${slug}-${width}.avif`;

      await sharp(absInput)
        .resize({ width: resizeWidth, withoutEnlargement: true })
        .webp({ quality: 82 })
        .toFile(path.join(OPTIMIZED_DIR, webpName));

      await sharp(absInput)
        .resize({ width: resizeWidth, withoutEnlargement: true })
        .avif({ quality: 55 })
        .toFile(path.join(OPTIMIZED_DIR, avifName));

      webpVariants.push({ width: resizeWidth, src: `/images/optimized/${webpName}` });
      avifVariants.push({ width: resizeWidth, src: `/images/optimized/${avifName}` });
    }

    manifestImages.push({
      fileName,
      slug,
      width: origWidth,
      height: origHeight,
      fallbackSrc: webpVariants[webpVariants.length - 1]?.src ?? `/images/${fileName}`,
      webpSrcSet: webpVariants.map((v) => `${v.src} ${v.width}w`).join(', '),
      avifSrcSet: avifVariants.map((v) => `${v.src} ${v.width}w`).join(', '),
    });
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    images: manifestImages,
  };

  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(
    `images:optimize — processed ${manifestImages.length} source image(s) into ${path.relative(FRONTEND_ROOT, MANIFEST_PATH)}`,
  );
}

main().catch((err) => {
  console.error('images:optimize failed:', err);
  process.exit(1);
});
