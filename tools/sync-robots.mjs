// Maintainer-only refresh of the offline CommonApi snapshot. Normal PsiDE
// builds use the checked-in ES module and need no checkout or npm install.
// Usage: node tools/sync-robots.mjs /path/to/psibase
// esbuild 0.28.2, hash.js 1.1.7, inherits 2.0.4, minimalistic-assert 1.0.1.
import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const { build } = await import(process.env.ESBUILD_MODULE || 'esbuild')
const rev = '6afecc2e62b4407041487a98641a3f7696f3f13a'
const lib = 'packages/user/CommonApi/common/packages/common-lib/src'
const root = fileURLToPath(new URL('../', import.meta.url))
const read = name => execFileSync('git',['-C',process.argv[2],'show',rev+':'+lib+'/'+name],{encoding:'utf8'})
const parts = read('robot-parts.ts')
const result = await build({
  absWorkingDir:root, bundle:true, write:false, format:'esm', target:'es2022',
  banner:{ js: '// Offline snapshot of Psibase CommonApi '+rev+' (see tools/sync-robots.mjs)\n'+parts.split('// THE MEASURE')[0].trimEnd() },
  stdin:{ contents: 'export {personCoin} from "./person-coin.ts"; export {ROBOT_PARTS} from "./robot-parts.ts";',resolveDir:root },
  plugins:[{ name:'common-api', setup(builder) {
    builder.onResolve({filter:/^\.\/(coin|person-coin|robot-parts)\.ts$/}, a => ({path:a.path.slice(2),namespace:'common'}))
    builder.onLoad({filter:/.*/,namespace:'common'}, ({path}) => ({
      contents:read(path).replace('import hashJs from "hash.js";',
        'import sha from "hash.js/lib/hash/sha/256.js"; const hashJs={sha256:sha};'),
      loader:'ts',resolveDir:root,
    }))
  }}],
})
// Keep the output independent of the directory in which npm resolved hash.js.
const js = result.outputFiles[0].text.replace(/(?:\.\.\/)*node_modules\//g,'node_modules/')
await writeFile(new URL('../src/account-robots.js',import.meta.url),js)
