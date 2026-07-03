import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')

const inputPath = process.argv[2]
  ? path.resolve(rootDir, process.argv[2])
  : path.join(rootDir, 'public', 'fullmap.png')
const outputDir = process.argv[3]
  ? path.resolve(rootDir, process.argv[3])
  : path.join(rootDir, 'public', 'worldmap')
const outputBasePath = path.join(outputDir, 'fullmap')
const outputDziPath = path.join(outputDir, 'fullmap.dzi')
const outputTileDir = path.join(outputDir, 'fullmap_files')
const legacyOutputDziPath = path.join(outputDir, 'fullmap.dzi.dzi')
const legacyOutputTileDir = path.join(outputDir, 'fullmap.dzi_files')

async function fileExists(targetPath) {
  try {
    await fs.access(targetPath)
    return true
  } catch {
    return false
  }
}

async function clearPreviousOutput() {
  if (await fileExists(outputDziPath)) {
    await fs.rm(outputDziPath, { force: true })
  }
  if (await fileExists(outputTileDir)) {
    await fs.rm(outputTileDir, { recursive: true, force: true })
  }
  if (await fileExists(legacyOutputDziPath)) {
    await fs.rm(legacyOutputDziPath, { force: true })
  }
  if (await fileExists(legacyOutputTileDir)) {
    await fs.rm(legacyOutputTileDir, { recursive: true, force: true })
  }
}

async function main() {
  if (!(await fileExists(inputPath))) {
    throw new Error(
      `Arquivo de entrada nao encontrado: ${inputPath}\nColoque o mapa em public/fullmap.png ou passe o caminho como 1o argumento.`,
    )
  }

  await fs.mkdir(outputDir, { recursive: true })
  await clearPreviousOutput()

  const inputMetadata = await sharp(inputPath, { limitInputPixels: false }).metadata()
  console.log(`[map:tiles] Gerando Deep Zoom de ${inputPath}`)
  console.log(`[map:tiles] Dimensoes originais: ${inputMetadata.width}x${inputMetadata.height}`)
  console.log(`[map:tiles] Saida: ${outputDziPath}`)

  await sharp(inputPath, { limitInputPixels: false })
    .tile({
      size: 512,
      overlap: 1,
      layout: 'dz',
      container: 'fs',
    })
    .toFile(outputBasePath)

  console.log('[map:tiles] Concluido. O viewer passara a carregar apenas os tiles visiveis.')
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`[map:tiles] Falha: ${message}`)
  process.exitCode = 1
})
