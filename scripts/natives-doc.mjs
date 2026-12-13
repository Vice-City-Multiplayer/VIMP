import { readFileSync, writeFileSync } from 'node:fs'

const nat = readFileSync('packages/apps/mod/src/nat.rs', 'utf8')
const block = nat.slice(nat.indexOf('mod id {'))
const rows = [...block.matchAll(/pub const (\w+): u64 = (0x[0-9A-Fa-f]+);/g)].map((m) => `| ${m[1]} | ${m[2]} |`)
const table = ['| Native | Hash |', '| --- | --- |', ...rows].join('\n')

const path = 'docs/hosts.md'
const doc = readFileSync(path, 'utf8')
const begin = '<!-- natives:begin -->'
const end = '<!-- natives:end -->'
const from = doc.indexOf(begin) + begin.length
const to = doc.indexOf(end)
writeFileSync(path, `${doc.slice(0, from)}\n${table}\n${doc.slice(to)}`)
