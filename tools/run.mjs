// Runs a tool written in TypeScript with the same settings as the game: node tools/run.mjs check p08
import { runnerImport } from 'vite'

const [name, ...args] = process.argv.slice(2)
const { module } = await runnerImport(new URL(`./commands/${name}.ts`, import.meta.url).pathname, { logLevel: 'error' })
process.exitCode = (await module.default(args)) ?? 0
